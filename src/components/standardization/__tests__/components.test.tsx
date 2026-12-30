import type { Company } from '@/lib/standardization/load'
import type { FactNode, FrameworkRow } from '@/lib/standardization/model'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ChecksList } from '../ChecksList'
import { CompanyPicker } from '../CompanyPicker'
import { ComparisonTable } from '../ComparisonTable'
import { MappingSheet } from '../MappingSheet'
import { Trail } from '../Trail'

const loadMapping = vi.hoisted(() => vi.fn())
const reviewMapping = vi.hoisted(() => vi.fn())
const MappingChangedError = vi.hoisted(() => class extends Error {})
const loadChecks = vi.hoisted(() => vi.fn())

// The page drawing has its own tests; here it is a mark of what it was given.
vi.mock('@/components/evidence/PagePlace', () => ({
  PagePlace: ({
    graphId,
    place,
  }: {
    graphId: string
    place: { document: string; page: number }
  }) => (
    <div data-testid="page-place">
      {graphId} {place.document} {place.page}
    </div>
  ),
}))

vi.mock('@/lib/standardization/load', () => ({
  MAX_COMPANIES: 8,
  loadMapping,
  loadChecks,
  reviewMapping,
  MappingChangedError,
}))

const node = (over: Partial<FactNode> & { id: string }): FactNode => ({
  qname: 'fw:Revenue',
  name: 'Revenue',
  value: 0,
  unit: 'USD',
  periodEnd: '2024-12-31',
  layer: 'standardized',
  itemType: null,
  isTotal: false,
  formula: null,
  from: [],
  weights: null,
  place: null,
  ...over,
})

const facts: Record<string, FactNode> = {
  'f-rev': node({
    id: 'f-rev',
    value: 100e6,
    formula: '+1*co:Sales',
    from: ['r-sales'],
    weights: [1],
  }),
  'f-rev-23': node({ id: 'f-rev-23', value: 90e6, periodEnd: '2023-12-31' }),
  'x-rev-23': node({
    id: 'x-rev-23',
    value: 95e6,
    periodEnd: '2023-12-31',
    layer: 'adjusted',
  }),
  'f-cost': node({
    id: 'f-cost',
    qname: 'fw:Cost',
    name: 'Cost of revenue',
    value: 60e6,
  }),
  'x-cost': node({
    id: 'x-cost',
    qname: 'fw:Cost',
    name: 'Cost of revenue',
    value: 50e6,
    layer: 'adjusted',
    from: ['f-cost', 'a-1'],
    weights: [1, 1],
  }),
  'a-1': node({
    id: 'a-1',
    qname: 'fw:Cost',
    name: 'Adjustment: non recurring',
    value: -10e6,
    layer: 'adjustment',
    adjustment: {
      reason: 'One-off restructuring charge removed',
      category: 'non_recurring',
      createdBy: 'user-1',
      createdAt: '2026-12-09T10:00:00Z',
      suggested: true,
      acceptedBy: null,
      acceptedAt: null,
      replaces: null,
    },
  }),
  'm-gm': node({
    id: 'm-gm',
    qname: 'fw:GrossMargin',
    name: 'Gross margin',
    value: 0.4,
    unit: 'pure',
    layer: 'metric',
    itemType: 'percent',
  }),
  'r-sales': node({
    id: 'r-sales',
    qname: 'co:Sales',
    name: 'Sales',
    value: 100e6,
    layer: 'reported',
    place: {
      document: 'https://example.com/ar.pdf',
      page: 6,
      box: [0.79, 0.29, 0.82, 0.3],
    },
  }),
}

const rows: FrameworkRow[] = [
  {
    qname: 'fw:Revenue',
    label: 'Revenue',
    section: 'Income statement',
    kind: 'line',
    itemType: null,
  },
  {
    qname: 'fw:Cost',
    label: 'Cost of revenue',
    section: 'Income statement',
    kind: 'line',
    itemType: null,
  },
  {
    qname: 'fw:GrossMargin',
    label: 'Gross margin',
    section: 'Measures and ratios',
    kind: 'metric',
    itemType: 'percent',
  },
]

const acme: Company = {
  entityId: 'ent-acme',
  name: 'Acme, Inc.',
  reportId: 'rpt-std',
  reports: [{ reportId: 'rpt-std', periodEnd: '2024-12-31' }],
  sourceReportId: 'rpt-src',
  sourceReportName: 'Acme annual report 2024',
  sourceMissing: false,
  adjustmentsUnread: [],
  mappingId: 'map-acme',
  mappingVersion: 3,
  mappingReviewed: false,
  checks: [11, 12],
  left: [
    { element: 'co:Subtotal', name: 'A subtotal', value: 9e9, isTotal: true },
    { element: 'co:Small', name: 'Small item', value: 1e6, isTotal: false },
    { element: 'co:Large', name: 'Large item', value: -7e6, isTotal: false },
  ],
  column: {
    periods: ['2024-12-31', '2023-12-31'],
    byPeriod: {
      '2024-12-31': {
        'fw:Revenue': 'f-rev',
        'fw:Cost': 'f-cost',
        'fw:GrossMargin': 'm-gm',
      },
      '2023-12-31': { 'fw:Revenue': 'f-rev-23' },
    },
    adjusted: {
      '2024-12-31': { 'fw:Cost': 'x-cost' },
      '2023-12-31': { 'fw:Revenue': 'x-rev-23' },
    },
    adjustmentCount: 2,
    currency: 'USD',
  },
} as Company

describe('ComparisonTable', () => {
  const table = (over: Partial<Parameters<typeof ComparisonTable>[0]> = {}) =>
    render(
      <ComparisonTable
        rows={rows}
        companies={[acme]}
        facts={facts}
        year={0}
        adjusted={false}
        pickedId={null}
        onPick={vi.fn()}
        {...over}
      />
    )

  it('states each line for the company, with its draft mapping marked', () => {
    table()
    expect(
      screen.getByRole('columnheader', { name: /Acme/ })
    ).toHaveTextContent('mapping draft')
    expect(
      screen.getByRole('columnheader', { name: /Acme/ })
    ).toHaveTextContent('checks 11/12')
    const revenue = screen.getByRole('row', { name: /^Revenue/ })
    expect(within(revenue).getByRole('button')).toHaveTextContent('100')
    const margin = screen.getByRole('row', { name: /^Gross margin/ })
    expect(within(margin).getByRole('button')).toHaveTextContent('40.0%')
  })

  it('opens the trail of the number chosen', () => {
    const onPick = vi.fn()
    table({ onPick })
    fireEvent.click(
      within(screen.getByRole('row', { name: /^Revenue/ })).getByRole('button')
    )
    expect(onPick).toHaveBeenCalledWith('f-rev', acme)
  })

  it('shows the adjusted value, marked, only where an adjustment moved it', () => {
    const onPick = vi.fn()
    table({ adjusted: true, onPick })
    const cost = within(
      screen.getByRole('row', { name: /^Cost of revenue/ })
    ).getByRole('button')
    expect(cost).toHaveTextContent('50*')
    fireEvent.click(cost)
    expect(onPick).toHaveBeenCalledWith('x-cost', acme)
    expect(
      within(screen.getByRole('row', { name: /^Revenue/ })).getByRole('button')
    ).toHaveTextContent(/^100$/)
  })

  it('shows an earlier year as reported, and n/a where the report is silent', () => {
    table({ year: 1 })
    expect(
      within(screen.getByRole('row', { name: /^Revenue/ })).getByRole('button')
    ).toHaveTextContent(/^90$/)
    const cost = screen.getByRole('row', { name: /^Cost of revenue/ })
    expect(within(cost).queryByRole('button')).not.toBeInTheDocument()
    expect(within(cost).getByText('n/a')).toBeInTheDocument()
  })
})

describe('ComparisonTable on an earlier year', () => {
  it("shows that year's own adjustment, not the latest year's", () => {
    render(
      <ComparisonTable
        rows={rows}
        companies={[acme]}
        facts={facts}
        year={1}
        adjusted
        pickedId={null}
        onPick={vi.fn()}
      />
    )
    expect(
      within(screen.getByRole('row', { name: /^Revenue/ })).getByRole('button')
    ).toHaveTextContent('95*')
    expect(
      within(screen.getByRole('row', { name: /^Cost of revenue/ })).queryByRole(
        'button'
      )
    ).not.toBeInTheDocument()
  })
})

describe('ComparisonTable with more than one report for a company', () => {
  const twoReports: Company = {
    ...acme,
    reports: [
      { reportId: 'rpt-std', periodEnd: '2024-12-31' },
      { reportId: 'rpt-std-22', periodEnd: '2022-12-31' },
    ],
  }
  const table = (company: Company, onReport = vi.fn()) => {
    render(
      <ComparisonTable
        rows={rows}
        companies={[company]}
        facts={facts}
        year={0}
        adjusted={false}
        pickedId={null}
        onPick={vi.fn()}
        onReport={onReport}
      />
    )
    return onReport
  }

  it('offers the other report, and says which one was chosen', () => {
    const onReport = table(twoReports)
    const select = screen.getByRole('combobox', {
      name: 'Report shown for Acme, Inc.',
    })
    expect(select).toHaveValue('rpt-std')
    fireEvent.change(select, { target: { value: 'rpt-std-22' } })
    expect(onReport).toHaveBeenCalledWith(twoReports, 'rpt-std-22')
  })

  it('offers nothing when the company has one report', () => {
    table(acme)
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('marks a column whose received report is gone', () => {
    table({ ...acme, sourceMissing: true })
    expect(
      screen.getByRole('columnheader', { name: /Acme/ })
    ).toHaveTextContent('source replaced')
  })
})

describe('Trail', () => {
  it('asks for a number before anything is chosen', () => {
    render(
      <Trail
        graphId="g1"
        facts={facts}
        rootId={null}
        company={null}
        loading={false}
      />
    )
    expect(
      screen.getByText('Choose a number in the table.')
    ).toBeInTheDocument()
  })

  it('walks from a framework line to the page it was read from', () => {
    render(
      <Trail
        graphId="g1"
        facts={facts}
        rootId="f-rev"
        company={acme}
        loading={false}
      />
    )

    expect(
      screen.getByText(/Acme annual report 2024 · mapping v3 \(draft/)
    ).toBeInTheDocument()
    expect(screen.getByText('+1*co:Sales')).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: /Sales.*reported · p\.6/ })
    )

    expect(
      screen.getByRole('link', { name: 'Open the report as received' })
    ).toHaveAttribute('href', `/reports/${acme.sourceReportId}`)

    // The page opens over the comparison, and only when asked for.
    expect(screen.queryByTestId('page-place')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show the page' }))
    expect(screen.getByTestId('page-place')).toHaveTextContent(
      'g1 https://example.com/ar.pdf 6'
    )
  })

  it('offers no link to a report that was replaced since', () => {
    render(
      <Trail
        graphId="g1"
        facts={facts}
        rootId="f-rev"
        company={{ ...acme, sourceMissing: true }}
        loading={false}
      />
    )
    fireEvent.click(
      screen.getByRole('button', { name: /Sales.*reported · p\.6/ })
    )

    expect(
      screen.getByText(/Read from page 6 of the document/)
    ).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('shows an adjustment with its reason and that it awaits acceptance', () => {
    render(
      <Trail
        graphId="g1"
        facts={facts}
        rootId="x-cost"
        company={acme}
        loading={false}
      />
    )

    expect(
      screen.getByText('One-off restructuring charge removed')
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        /proposed by an AI operator on 2026-12-09 · awaiting acceptance/
      )
    ).toBeInTheDocument()
  })

  it('says so while the received report is still being read', () => {
    render(
      <Trail graphId="g1" facts={facts} rootId="f-rev" company={acme} loading />
    )
    expect(
      screen.getByText('Reading the report as received…')
    ).toBeInTheDocument()
  })

  it('says the trail stops when the received report is gone', () => {
    render(
      <Trail
        graphId="g1"
        facts={facts}
        rootId="f-rev"
        company={{ ...acme, sourceMissing: true }}
        loading={false}
      />
    )
    expect(
      screen.getByText(/was replaced or deleted since/)
    ).toBeInTheDocument()
  })
})

describe('CompanyPicker', () => {
  const available = Array.from({ length: 12 }, (_, i) => ({
    entityId: `ent-${i}`,
    name: `Company ${String(i).padStart(2, '0')}`,
  }))

  it('applies the pick in the list order, whatever order it was ticked in', () => {
    const onApply = vi.fn()
    render(
      <CompanyPicker
        available={available}
        selected={['ent-0']}
        onApply={onApply}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Companies · 1 of 12/ }))
    fireEvent.click(screen.getByLabelText('Company 05'))
    fireEvent.click(screen.getByLabelText('Company 02'))
    fireEvent.click(screen.getByLabelText('Company 00'))
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))

    expect(onApply).toHaveBeenCalledWith(['ent-2', 'ent-5'])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('stops at eight, and narrows a long list by name', () => {
    render(
      <CompanyPicker
        available={available}
        selected={available.slice(0, 8).map((c) => c.entityId)}
        onApply={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Companies · 8 of 12/ }))
    expect(screen.getByLabelText('Company 09')).toBeDisabled()
    expect(screen.getByLabelText('Company 03')).not.toBeDisabled()

    fireEvent.change(screen.getByLabelText('Find a company'), {
      target: { value: 'company 11' },
    })
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
  })

  it('will not apply an empty pick', () => {
    render(
      <CompanyPicker
        available={available}
        selected={['ent-0']}
        onApply={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Companies ·/ }))
    fireEvent.click(screen.getByLabelText('Company 00'))
    expect(screen.getByRole('button', { name: 'Show' })).toBeDisabled()
  })
})

describe('MappingSheet', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lays a mapping out in the order a reviewer decides', async () => {
    loadMapping.mockResolvedValue({
      version: 3,
      status: 'draft',
      suggestedBy: 'ai',
      reviewedAt: null,
      reviewNote: null,
      periods: ['2024-12-31'],
      problems: [],
      byPeriod: [
        { periodEnd: '2024-12-31', checks: [{ ok: true }, { ok: false }] },
      ],
      rules: [
        {
          target: 'fw:Revenue',
          name: 'Revenue',
          kind: 'line',
          values: { '2024-12-31': 100e6 },
          terms: [
            {
              element: 'co:Sales',
              name: 'Sales',
              weight: 1,
              values: { '2024-12-31': 100e6 },
            },
          ],
        },
        {
          target: 'fw:Other',
          name: 'Other items',
          kind: 'line',
          values: { '2024-12-31': -5e6 },
          note: 'Impairment is shown here.',
          terms: [
            {
              element: 'co:Impairment',
              name: 'Impairment',
              weight: -1,
              values: { '2024-12-31': 5e6 },
            },
          ],
        },
        {
          target: 'fw:GrossProfit',
          name: 'Gross profit',
          kind: 'total',
          values: { '2024-12-31': 40e6 },
          terms: [],
          computedFrom: [
            { element: 'fw:Revenue', weight: 1 },
            { element: 'fw:Cost', weight: -1 },
          ],
        },
      ],
    })

    render(<MappingSheet graphId="kg-fund" companies={[acme]} />)

    expect(
      await screen.findByText('draft by an AI operator, not reviewed')
    ).toBeInTheDocument()
    expect(loadMapping).toHaveBeenCalledWith('kg-fund', {
      mappingId: 'map-acme',
      sourceReportId: 'rpt-src',
      sourceMissing: false,
    })
    expect(
      screen.getByText(/Checks held by year: 2024: 1\/2/)
    ).toBeInTheDocument()
    const heads = screen
      .getAllByRole('columnheader')
      .map((h) => h.textContent ?? '')
      .filter((t) => /^\d · /.test(t))
    expect(heads.map((t) => t.slice(0, 4))).toEqual([
      '1 · ',
      '2 · ',
      '3 · ',
      '4 · ',
    ])
    expect(heads[0]).toContain('Decisions the mapping makes (1)')
    expect(heads[2]).toContain('One reported line to one framework line (1)')
    expect(heads[3]).toContain('Computed by the framework, never mapped (1)')
    expect(screen.getByText('Impairment is shown here.')).toBeInTheDocument()
    expect(
      screen.getByRole('rowheader', {
        name: /Gross profit\s+=\s+Revenue − Cost/,
      })
    ).toBeInTheDocument()
    // Face values left out: totals dropped, largest first.
    const left = screen
      .getAllByRole('rowheader')
      .map((h) => h.textContent ?? '')
      .filter((t) => /item/.test(t) && !/Other/.test(t))
    expect(left).toEqual(['Large itemco:Large', 'Small itemco:Small'])
  })

  const stored = (over: Record<string, unknown> = {}) => ({
    version: 3,
    status: 'draft',
    suggestedBy: 'ai',
    reviewedAt: null,
    reviewNote: null,
    periods: ['2024-12-31'],
    problems: [],
    byPeriod: [],
    rules: [],
    ...over,
  })

  it("marks a draft reviewed on the reader's own click, with their note", async () => {
    loadMapping
      .mockResolvedValueOnce(stored())
      .mockResolvedValueOnce(
        stored({ status: 'reviewed', reviewedAt: '2026-12-13T10:00:00Z' })
      )
    reviewMapping.mockResolvedValue(undefined)
    const onReviewed = vi.fn()
    render(
      <MappingSheet
        graphId="kg-fund"
        companies={[acme]}
        onReviewed={onReviewed}
      />
    )

    fireEvent.change(
      await screen.findByLabelText('A note for the record (optional)'),
      { target: { value: 'Debt lines checked against page 7.' } }
    )
    fireEvent.click(screen.getByRole('button', { name: 'Mark reviewed' }))

    await waitFor(() =>
      expect(reviewMapping).toHaveBeenCalledWith(
        'kg-fund',
        'map-acme',
        3,
        'reviewed',
        'Debt lines checked against page 7.'
      )
    )
    expect(
      await screen.findByText('reviewed on 2026-12-13')
    ).toBeInTheDocument()
    expect(onReviewed).toHaveBeenCalledTimes(1)
    expect(loadMapping).toHaveBeenCalledTimes(2)
    expect(
      screen.getByRole('button', { name: 'Back to draft' })
    ).toBeInTheDocument()
  })

  it('takes a review back', async () => {
    loadMapping
      .mockResolvedValueOnce(
        stored({ status: 'reviewed', reviewedAt: '2026-12-13T10:00:00Z' })
      )
      .mockResolvedValueOnce(stored({ suggestedBy: null }))
    reviewMapping.mockResolvedValue(undefined)
    render(<MappingSheet graphId="kg-fund" companies={[acme]} />)

    fireEvent.click(
      await screen.findByRole('button', { name: 'Back to draft' })
    )

    await waitFor(() =>
      expect(reviewMapping).toHaveBeenCalledWith(
        'kg-fund',
        'map-acme',
        3,
        'draft',
        ''
      )
    )
    expect(await screen.findByText('draft, not reviewed')).toBeInTheDocument()
  })

  it('says so when a review is not recorded, and leaves the mapping a draft', async () => {
    loadMapping.mockResolvedValue(stored())
    reviewMapping.mockRejectedValue(new Error('boom'))
    const onReviewed = vi.fn()
    render(
      <MappingSheet
        graphId="kg-fund"
        companies={[acme]}
        onReviewed={onReviewed}
      />
    )

    fireEvent.click(
      await screen.findByRole('button', { name: 'Mark reviewed' })
    )

    expect(
      await screen.findByText('The review was not recorded. Try again.')
    ).toBeInTheDocument()
    expect(onReviewed).not.toHaveBeenCalled()
    expect(loadMapping).toHaveBeenCalledTimes(1)
  })

  it('records nothing when the mapping changed after it was shown, and reads it again', async () => {
    loadMapping
      .mockResolvedValueOnce(stored())
      .mockResolvedValueOnce(stored({ version: 4 }))
    reviewMapping.mockRejectedValue(new MappingChangedError())
    const onReviewed = vi.fn()
    render(
      <MappingSheet
        graphId="kg-fund"
        companies={[acme]}
        onReviewed={onReviewed}
      />
    )

    fireEvent.click(
      await screen.findByRole('button', { name: 'Mark reviewed' })
    )

    expect(
      await screen.findByText(/was changed after it was shown here/)
    ).toBeInTheDocument()
    expect(onReviewed).not.toHaveBeenCalled()
    // The sheet now shows what is stored, still a draft, for the reader to read.
    expect(await screen.findByText(/Marking version 4/)).toBeInTheDocument()
    expect(loadMapping).toHaveBeenCalledTimes(2)
  })

  it('says so when the mapping cannot be read', async () => {
    loadMapping.mockRejectedValue(new Error('boom'))
    render(<MappingSheet graphId="kg-fund" companies={[acme]} />)
    expect(
      await screen.findByText('Could not load this mapping.')
    ).toBeInTheDocument()
  })
})

describe('ChecksList', () => {
  beforeEach(() => vi.clearAllMocks())

  const check = (over: Record<string, unknown>) => ({
    total: 'us-gaap:NetCashFromOperations',
    calcGroup: 'role/CashFlows',
    section: 'Acme 10-K: Statements of Cash Flows',
    differences: { '2024-12-31': 10e6, '2023-12-31': 14e6 },
    holds: true,
    disposition: null,
    ...over,
  })

  it.each([
    [0.017, '1.7 pts'],
    [-0.5, '-50.0 pts'],
    [1.727, '1.73'],
    [5000, '5,000'],
    [-88000, '-88,000'],
    [250000, '250,000'],
    [14e6, '14m'],
  ])('states a difference of %s as %s', async (value, reads) => {
    loadChecks.mockResolvedValue([
      {
        company: acme,
        result: { checks: [check({ differences: { '2024-12-31': value } })] },
        failed: false,
      },
    ])
    render(<ChecksList graphId="kg-fund" companies={[acme]} />)
    expect(
      await screen.findByText((text) =>
        text.endsWith(` · off by 2024: ${reads}`)
      )
    ).toBeInTheDocument()
  })

  it('states each failing total and where its disposition stands', async () => {
    loadChecks.mockResolvedValue([
      {
        company: acme,
        failed: false,
        result: {
          checks: [
            check({
              disposition: {
                category: 'source_calculation',
                reason: 'The printed lines sum to the total.',
                suggestedBy: 'ai',
                createdAt: '2026-12-09T00:00:00Z',
                acceptedBy: 'user-1',
                acceptedAt: '2026-12-10T00:00:00Z',
              },
            }),
            check({
              total: 'us-gaap:TaxRate',
              calcGroup: 'role/Tax',
              holds: false,
            }),
          ],
        },
      },
    ])

    render(<ChecksList graphId="kg-fund" companies={[acme]} />)

    expect(
      await screen.findByText('Acme · Net Cash From Operations')
    ).toBeInTheDocument()
    expect(
      screen.getByText('accepted · source calculation')
    ).toBeInTheDocument()
    // Both totals sit in the same section, with the years in order.
    expect(
      screen.getAllByText(
        /Statements of Cash Flows · off by 2023: 14m · 2024: 10m/
      )
    ).toHaveLength(2)
    expect(
      screen.getByText(
        /drafted by an AI operator on 2026-12-09 · accepted on 2026-12-10/
      )
    ).toBeInTheDocument()
    expect(screen.getByText('open')).toBeInTheDocument()
  })

  it('says every total foots when none fails', async () => {
    loadChecks.mockResolvedValue([
      { company: acme, failed: false, result: { checks: [] } },
      // A report with no totals to check here answers null: not a failure.
      { company: { ...acme, entityId: 'ent-b' }, failed: false, result: null },
    ])
    render(<ChecksList graphId="kg-fund" companies={[acme]} />)
    expect(
      await screen.findByText('Every total these reports state foots.')
    ).toBeInTheDocument()
    expect(screen.queryByText(/could not be read/)).not.toBeInTheDocument()
  })

  it('names the company whose checks could not be read', async () => {
    loadChecks.mockResolvedValue([
      { company: acme, failed: true, result: null },
    ])
    render(<ChecksList graphId="kg-fund" companies={[acme]} />)
    expect(
      await screen.findByText(/Checks could not be read for Acme/)
    ).toBeInTheDocument()
  })
})
