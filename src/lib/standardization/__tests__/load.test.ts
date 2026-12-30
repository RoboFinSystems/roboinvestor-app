import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  findStandardized,
  loadChecks,
  loadComparison,
  loadMapping,
  MappingChangedError,
  MAX_COMPANIES,
  reviewMapping,
} from '../load'

const investor = vi.hoisted(() => ({
  listFrameworks: vi.fn(),
  listReportMappings: vi.fn(),
  getReportMapping: vi.fn(),
  getStandardization: vi.fn(),
  getAdjustedReport: vi.fn(),
  getCheckDispositions: vi.fn(),
  reviewReportMapping: vi.fn(),
}))
const ledger = vi.hoisted(() => ({
  listReports: vi.fn(),
  getInformationBlock: vi.fn(),
  getReportPackage: vi.fn(),
}))

vi.mock('@robosystems/core', () => ({ clients: { investor, ledger } }))

const framework = {
  id: 'tax-fw',
  name: 'House framework',
  statements: [{ id: 'struct-income' }],
  metricBlocks: [{ id: 'struct-metric' }],
}

const report = (id: string, origin: string, entityName = 'Acme, Inc.') => ({
  id,
  name: id,
  origin,
  entityName,
})

const record = (
  reportId: string,
  entityId: string,
  periodEnd: string,
  sourceReportId: string
) => ({
  reportId,
  entityId,
  periodEnd,
  sourceReportId,
  mappingId: `map-${entityId}`,
  mappingVersion: 2,
  mappingStatus: 'draft',
  targetTaxonomyId: 'tax-fw',
  checks: [{ ok: true }, { ok: false }],
  left: [],
})

/** The mappings as the list reads them: each names the reports it made. */
const mappingsOf = (
  records: Array<ReturnType<typeof record>>,
  named: Record<string, string> = names,
  now: { version: number; status: string } = { version: 2, status: 'draft' }
) => {
  const byEntity = new Map<string, Array<ReturnType<typeof record>>>()
  for (const r of records)
    byEntity.set(r.entityId, [...(byEntity.get(r.entityId) ?? []), r])
  return {
    mappings: [...byEntity.entries()].map(([entityId, made]) => ({
      mappingId: `map-${entityId}`,
      entityId,
      entityName: named[entityId] ?? `Company ${entityId.replace('ent-', '')}`,
      targetTaxonomyId: 'tax-fw',
      version: now.version,
      status: now.status,
      standardizedReports: made.map((r) => ({
        reportId: r.reportId,
        sourceReportId: r.sourceReportId,
        periodEnd: r.periodEnd,
        mappingVersion: r.mappingVersion,
      })),
    })),
  }
}
const names: Record<string, string> = {
  'ent-1': 'Acme, Inc.',
  'ent-2': 'Beta S.A.',
}

const incomeBlock = {
  blockType: 'income_statement',
  elements: [{ id: 'e-rev', qname: 'fw:Revenue', name: 'Revenue' }],
  connections: [],
  facts: [],
}

const packageFor = (factId: string, periodEnd: string) => ({
  items: [
    {
      block: {
        ...incomeBlock,
        facts: [
          {
            id: factId,
            elementId: 'e-rev',
            value: 5e6,
            unit: 'USD',
            periodEnd,
            provenance: {},
          },
        ],
      },
    },
  ],
})

describe('findStandardized', () => {
  beforeEach(() => vi.clearAllMocks())

  it('names every standardized report from one read of the mappings', async () => {
    investor.listReportMappings.mockResolvedValue(
      mappingsOf([
        record('rpt-std-23', 'ent-1', '2023-12-31', 'rpt-src-23'),
        record('rpt-std-24', 'ent-1', '2024-12-31', 'rpt-src-24'),
        record('rpt-b-std', 'ent-2', '2024-06-30', 'rpt-b-src'),
      ])
    )

    const found = await findStandardized('kg-fund')

    expect([...found.keys()]).toEqual(['rpt-std-23', 'rpt-std-24', 'rpt-b-std'])
    expect(found.get('rpt-b-std')).toMatchObject({
      entityId: 'ent-2',
      targetTaxonomyId: 'tax-fw',
      sourceReportId: 'rpt-b-src',
    })
    expect(investor.listReportMappings).toHaveBeenCalledTimes(1)
    expect(investor.getStandardization).not.toHaveBeenCalled()
  })

  it('reads a failed read, or a server without the field, as none', async () => {
    investor.listReportMappings.mockRejectedValue(
      new Error('Cannot query field "standardizedReports"')
    )
    expect((await findStandardized('kg-fund')).size).toBe(0)

    investor.listReportMappings.mockResolvedValue({
      mappings: [{ mappingId: 'map-1', entityId: 'ent-1' }],
    })
    expect((await findStandardized('kg-fund')).size).toBe(0)
  })
})

describe('loadComparison', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    investor.listFrameworks.mockResolvedValue({ frameworks: [framework] })
    investor.getAdjustedReport.mockResolvedValue(null)
    ledger.getInformationBlock.mockImplementation((_g: string, id: string) =>
      Promise.resolve(
        id === 'struct-income'
          ? incomeBlock
          : { blockType: 'metric', elements: [], facts: [] }
      )
    )
  })

  it('is empty, and asks nothing more, when the graph has no framework', async () => {
    investor.listFrameworks.mockResolvedValue({ frameworks: [] })
    ledger.listReports.mockResolvedValue([report('rpt-1', 'uploaded')])
    investor.listReportMappings.mockResolvedValue({ mappings: [] })

    const result = await loadComparison('kg-fund')

    expect(result.framework).toBeNull()
    expect(result.companies).toEqual([])
    expect(investor.getStandardization).not.toHaveBeenCalled()
  })

  it('shows one column per company, from its newest standardized report', async () => {
    ledger.listReports.mockResolvedValue([
      report('rpt-std-23', 'uploaded'),
      report('rpt-std-24', 'uploaded'),
      report('rpt-src', 'uploaded'),
      report('rpt-b-std', 'uploaded', 'Beta S.A.'),
    ])
    const records: Record<string, ReturnType<typeof record>> = {
      'rpt-std-23': record('rpt-std-23', 'ent-1', '2023-12-31', 'rpt-src'),
      'rpt-std-24': record('rpt-std-24', 'ent-1', '2024-12-31', 'rpt-src'),
      'rpt-b-std': record('rpt-b-std', 'ent-2', '2024-06-30', 'rpt-b-src'),
    }
    investor.listReportMappings.mockResolvedValue(
      mappingsOf(Object.values(records) as never)
    )
    investor.getStandardization.mockImplementation((_g: string, id: string) =>
      Promise.resolve(records[id] ?? null)
    )
    ledger.getReportPackage.mockImplementation((_g: string, id: string) =>
      Promise.resolve(
        id === 'rpt-std-24'
          ? packageFor('f-acme', '2024-12-31')
          : packageFor('f-beta', '2024-06-30')
      )
    )
    // Adjustments that cannot be read are named, and do not take the page down.
    investor.getAdjustedReport.mockRejectedValue(new Error('no adjusted view'))

    const result = await loadComparison('kg-fund')

    expect(result.framework?.id).toBe('tax-fw')
    expect(result.rows.map((r) => r.qname)).toEqual(['fw:Revenue'])
    expect(result.companies.map((c) => [c.name, c.reportId])).toEqual([
      ['Acme, Inc.', 'rpt-std-24'],
      ['Beta S.A.', 'rpt-b-std'],
    ])
    expect(ledger.getReportPackage).not.toHaveBeenCalledWith(
      'kg-fund',
      'rpt-std-23'
    )
    // Only the reports shown are asked about, not every report in the graph.
    expect(investor.getStandardization).toHaveBeenCalledTimes(2)
    const acme = result.companies[0]
    expect(acme.reports).toEqual([
      { reportId: 'rpt-std-24', periodEnd: '2024-12-31' },
      { reportId: 'rpt-std-23', periodEnd: '2023-12-31' },
    ])
    expect(investor.getAdjustedReport).toHaveBeenCalledWith(
      'kg-fund',
      'rpt-std-24',
      { periodEnd: '2024-12-31' }
    )
    expect(acme.sourceMissing).toBe(false)
    expect(acme.adjustmentsUnread).toEqual(['2024-12-31'])
    expect(acme.checks).toEqual([1, 2])
    expect(acme.mappingReviewed).toBe(false)
    expect(acme.sourceReportName).toBe('rpt-src')
    expect(acme.column.byPeriod['2024-12-31']['fw:Revenue']).toBe('f-acme')
    expect(result.facts['f-beta'].value).toBe(5e6)
  })

  it.each([
    // A review recorded after the report was made, on the version it was made with.
    [{ version: 2, status: 'reviewed' }, 'draft', true],
    // The mapping changed since: the report keeps what its own version was.
    [{ version: 3, status: 'reviewed' }, 'draft', false],
    [{ version: 3, status: 'draft' }, 'reviewed', true],
    // A review taken back on the version the report was made with.
    [{ version: 2, status: 'draft' }, 'reviewed', false],
  ])(
    'reads a column as reviewed from the mapping as it stands (%o, made as %s)',
    async (now, madeAs, reviewed) => {
      ledger.listReports.mockResolvedValue([
        report('rpt-std-24', 'uploaded'),
        report('rpt-src', 'uploaded'),
      ])
      const made = {
        ...record('rpt-std-24', 'ent-1', '2024-12-31', 'rpt-src'),
        mappingStatus: madeAs,
      }
      investor.listReportMappings.mockResolvedValue(
        mappingsOf([made] as never, names, now)
      )
      investor.getStandardization.mockResolvedValue(made)
      ledger.getReportPackage.mockResolvedValue(
        packageFor('f-acme', '2024-12-31')
      )
      investor.getAdjustedReport.mockRejectedValue(new Error('none'))

      const result = await loadComparison('kg-fund')

      expect(result.companies[0].mappingReviewed).toBe(reviewed)
    }
  )

  it("shows another of a company's reports when the address names it", async () => {
    ledger.listReports.mockResolvedValue([])
    const records: Record<string, ReturnType<typeof record>> = {
      'rpt-std-23': record('rpt-std-23', 'ent-1', '2023-12-31', 'rpt-src-23'),
      'rpt-std-24': record('rpt-std-24', 'ent-1', '2024-12-31', 'rpt-src-24'),
      'rpt-b-std': record('rpt-b-std', 'ent-2', '2024-06-30', 'rpt-b-src'),
    }
    investor.listReportMappings.mockResolvedValue(
      mappingsOf(Object.values(records))
    )
    investor.getStandardization.mockImplementation((_g: string, id: string) =>
      Promise.resolve(records[id] ?? null)
    )
    ledger.getReportPackage.mockImplementation((_g: string, id: string) =>
      Promise.resolve(packageFor(`f-${id}`, records[id].periodEnd))
    )

    // A report id that belongs to nobody here changes nothing.
    const result = await loadComparison('kg-fund', null, null, [
      'rpt-std-23',
      'rpt-gone',
    ])

    expect(result.companies.map((c) => c.reportId)).toEqual([
      'rpt-std-23',
      'rpt-b-std',
    ])
    expect(result.companies[0].sourceReportId).toBe('rpt-src-23')
    expect(result.companies[0].reports).toHaveLength(2)
  })

  it('marks a company whose received report is gone', async () => {
    ledger.listReports.mockResolvedValue([])
    const made = record('rpt-std', 'ent-1', '2024-12-31', 'rpt-src')
    investor.listReportMappings.mockResolvedValue(mappingsOf([made]))
    investor.getStandardization.mockResolvedValue({
      ...made,
      sourceMissing: true,
    })
    ledger.getReportPackage.mockResolvedValue(
      packageFor('f-acme', '2024-12-31')
    )

    const result = await loadComparison('kg-fund')

    expect(result.companies[0].sourceMissing).toBe(true)
  })

  it('names a company that cannot be read and keeps the others', async () => {
    ledger.listReports.mockResolvedValue([])
    const records: Record<string, ReturnType<typeof record>> = {
      'rpt-a-std': record('rpt-a-std', 'ent-1', '2024-12-31', 'rpt-a-src'),
      'rpt-b-std': record('rpt-b-std', 'ent-2', '2024-06-30', 'rpt-b-src'),
    }
    investor.listReportMappings.mockResolvedValue(
      mappingsOf(Object.values(records))
    )
    investor.getStandardization.mockImplementation((_g: string, id: string) =>
      Promise.resolve(records[id])
    )
    ledger.getReportPackage.mockImplementation((_g: string, id: string) =>
      id === 'rpt-a-std'
        ? Promise.reject(new Error('timed out'))
        : Promise.resolve(packageFor('f-beta', '2024-06-30'))
    )

    const result = await loadComparison('kg-fund')

    expect(result.companies.map((c) => c.name)).toEqual(['Beta S.A.'])
    expect(result.unread).toEqual(['Acme, Inc.'])
  })

  it('fails loudly when the mappings cannot be read', async () => {
    ledger.listReports.mockResolvedValue([])
    investor.listReportMappings.mockRejectedValue(new Error('timed out'))

    await expect(loadComparison('kg-fund')).rejects.toThrow('timed out')
  })
})

describe('loadComparison with a pick', () => {
  const many = Array.from({ length: 10 }, (_, i) => `ent-${i}`)

  beforeEach(() => {
    vi.clearAllMocks()
    investor.listFrameworks.mockResolvedValue({ frameworks: [framework] })
    investor.getAdjustedReport.mockResolvedValue(null)
    ledger.getInformationBlock.mockResolvedValue(incomeBlock)
    ledger.listReports.mockResolvedValue([])
    investor.listReportMappings.mockResolvedValue(
      mappingsOf(
        many.map((id) =>
          record(`rpt-${id}`, id, '2024-12-31', `rpt-${id}-src`)
        ),
        {}
      )
    )
    investor.getStandardization.mockImplementation((_g: string, id: string) =>
      Promise.resolve(
        record(id, id.replace('rpt-', ''), '2024-12-31', `${id}-src`)
      )
    )
    ledger.getReportPackage.mockImplementation((_g: string, id: string) =>
      Promise.resolve(packageFor(`f-${id}`, '2024-12-31'))
    )
  })

  it('lists every company and reads only the ones picked', async () => {
    const result = await loadComparison('kg-fund', null, ['ent-7', 'ent-2'])

    expect(result.available).toHaveLength(10)
    expect(result.companies.map((c) => c.entityId)).toEqual(['ent-2', 'ent-7'])
    expect(ledger.getReportPackage).toHaveBeenCalledTimes(2)
  })

  it('shows the first few by name when nothing is picked', async () => {
    const result = await loadComparison('kg-fund')

    expect(result.companies).toHaveLength(MAX_COMPANIES)
    expect(result.companies[0].name).toBe('Company 0')
    expect(ledger.getReportPackage).toHaveBeenCalledTimes(MAX_COMPANIES)
  })

  it('falls back to the default when the pick names nobody here', async () => {
    const result = await loadComparison('kg-fund', null, ['ent-gone'])

    expect(result.companies).toHaveLength(MAX_COMPANIES)
  })

  it('never reads more than the cap, however long the pick', async () => {
    const result = await loadComparison('kg-fund', null, many)

    expect(result.companies).toHaveLength(MAX_COMPANIES)
  })
})

describe('with the received report gone', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reads the mapping as its rules alone, and asks for no checks', async () => {
    investor.getReportMapping.mockResolvedValue({ rules: [] })
    await loadMapping('kg-fund', {
      mappingId: 'map-1',
      sourceReportId: 'rpt-gone',
      sourceMissing: true,
    })
    expect(investor.getReportMapping).toHaveBeenCalledWith(
      'kg-fund',
      'map-1',
      undefined
    )

    const result = await loadChecks('kg-fund', [
      { sourceReportId: 'rpt-gone', sourceMissing: true },
    ] as never)
    expect(result.map((r) => [r.result, r.failed])).toEqual([[null, false]])
    expect(investor.getCheckDispositions).not.toHaveBeenCalled()
  })
})

describe('loadChecks', () => {
  it('keeps the other companies when one report cannot be read', async () => {
    investor.getCheckDispositions.mockImplementation(
      (_g: string, id: string) =>
        id === 'rpt-a'
          ? Promise.resolve({ checks: [] })
          : id === 'rpt-b'
            ? Promise.reject(new Error('timed out'))
            : // A report the read does not apply to answers null: not a failure.
              Promise.resolve(null)
    )
    const result = await loadChecks('kg-fund', [
      { sourceReportId: 'rpt-a' },
      { sourceReportId: 'rpt-b' },
      { sourceReportId: 'rpt-c' },
    ] as never)

    expect(result.map((r) => [r.result, r.failed])).toEqual([
      [{ checks: [] }, false],
      [null, true],
      [null, false],
    ])
  })
})

describe('reviewMapping', () => {
  beforeEach(() => vi.clearAllMocks())

  it('records a review of the version the reader had on screen', async () => {
    investor.getReportMapping.mockResolvedValue({ version: 3 })
    investor.reviewReportMapping.mockResolvedValue({})

    await reviewMapping('kg-fund', 'map-1', 3, 'reviewed', '  Read it.  ')

    expect(investor.getReportMapping).toHaveBeenCalledWith('kg-fund', 'map-1')
    expect(investor.reviewReportMapping).toHaveBeenCalledWith('kg-fund', {
      mapping_id: 'map-1',
      status: 'reviewed',
      note: 'Read it.',
    })
  })

  it('sends no note when none was typed', async () => {
    investor.getReportMapping.mockResolvedValue({ version: 3 })
    investor.reviewReportMapping.mockResolvedValue({})

    await reviewMapping('kg-fund', 'map-1', 3, 'draft', '   ')

    expect(investor.reviewReportMapping).toHaveBeenCalledWith('kg-fund', {
      mapping_id: 'map-1',
      status: 'draft',
    })
  })

  it.each([{ version: 4 }, null])(
    'records nothing when the mapping is no longer that version (%o)',
    async (stored) => {
      investor.getReportMapping.mockResolvedValue(stored)

      await expect(
        reviewMapping('kg-fund', 'map-1', 3, 'reviewed')
      ).rejects.toBeInstanceOf(MappingChangedError)
      expect(investor.reviewReportMapping).not.toHaveBeenCalled()
    }
  )
})
