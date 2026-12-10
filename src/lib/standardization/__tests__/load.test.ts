import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  findStandardized,
  loadChecks,
  loadComparison,
  MAX_COMPANIES,
} from '../load'

const investor = vi.hoisted(() => ({
  listFrameworks: vi.fn(),
  getStandardization: vi.fn(),
  getAdjustedReport: vi.fn(),
  getCheckDispositions: vi.fn(),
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

  it('asks only reports loaded as files, and reads an error as none', async () => {
    investor.getStandardization.mockImplementation((_g: string, id: string) =>
      id === 'rpt-std'
        ? Promise.resolve(record('rpt-std', 'ent-1', '2024-12-31', 'rpt-src'))
        : id === 'rpt-old-server'
          ? Promise.reject(new Error('Cannot query field "standardization"'))
          : Promise.resolve(null)
    )
    const found = await findStandardized('kg-fund', [
      report('rpt-std', 'uploaded'),
      report('rpt-src', 'uploaded'),
      report('rpt-old-server', 'uploaded'),
      report('rpt-shared', 'shared'),
    ] as never)

    expect([...found.keys()]).toEqual(['rpt-std'])
    expect(investor.getStandardization).toHaveBeenCalledTimes(3)
    expect(investor.getStandardization).not.toHaveBeenCalledWith(
      'kg-fund',
      'rpt-shared'
    )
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
    const records: Record<string, unknown> = {
      'rpt-std-23': record('rpt-std-23', 'ent-1', '2023-12-31', 'rpt-src'),
      'rpt-std-24': record('rpt-std-24', 'ent-1', '2024-12-31', 'rpt-src'),
      'rpt-b-std': record('rpt-b-std', 'ent-2', '2024-06-30', 'rpt-b-src'),
    }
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
    // A company with no adjusted view must not take the page down.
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
    const acme = result.companies[0]
    expect(acme.checks).toEqual([1, 2])
    expect(acme.mappingReviewed).toBe(false)
    expect(acme.sourceReportName).toBe('rpt-src')
    expect(acme.column.byPeriod['2024-12-31']['fw:Revenue']).toBe('f-acme')
    expect(result.facts['f-beta'].value).toBe(5e6)
  })
})

describe('loadComparison with a pick', () => {
  const many = Array.from({ length: 10 }, (_, i) => `ent-${i}`)

  beforeEach(() => {
    vi.clearAllMocks()
    investor.listFrameworks.mockResolvedValue({ frameworks: [framework] })
    investor.getAdjustedReport.mockResolvedValue(null)
    ledger.getInformationBlock.mockResolvedValue(incomeBlock)
    ledger.listReports.mockResolvedValue(
      many.map((id, i) => report(`rpt-${id}`, 'uploaded', `Company ${i}`))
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
