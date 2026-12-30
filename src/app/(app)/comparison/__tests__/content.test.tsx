import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ComparisonContent from '../content'

// The page over a mocked SDK, with the clock driven by hand: these cover what
// its own refresh does to what a reader has on screen.
const sdk = vi.hoisted(() => ({
  listFrameworks: vi.fn(),
  listReportMappings: vi.fn(),
  listReports: vi.fn(),
  getInformationBlock: vi.fn(),
  getStandardization: vi.fn(),
  getReportPackage: vi.fn(),
  getAdjustedReport: vi.fn(),
  getCheckDispositions: vi.fn(),
}))
const graphs = vi.hoisted(() => ({
  state: { graphs: [{ graphId: 'g' }], currentGraphId: 'g', isLoading: false },
}))
const nav = vi.hoisted(() => ({
  params: new URLSearchParams(),
  router: { replace: () => {} },
}))

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/comparison',
  useSearchParams: () => nav.params,
}))
vi.mock('@robosystems/core', async () => ({
  ...(await vi.importActual<object>('@robosystems/core')),
  GraphFilters: { roboinvestor: () => true },
  useGraphContext: () => graphs,
  clients: { investor: sdk, ledger: sdk },
}))

const YEAR_END = '2025-12-31'
const statement = (factId: string, value: number) => ({
  block: {
    blockType: 'income_statement',
    name: 'Income statement',
    elements: [{ id: 'e', qname: 'fw:Rev', name: 'Revenue' }],
    connections: [],
    facts: [
      {
        id: factId,
        elementId: 'e',
        value,
        unit: 'USD',
        periodEnd: YEAR_END,
        provenance: {},
      },
    ],
  },
})
const failingCheck = {
  total: 'co:Assets',
  calcGroup: 'role/BalanceSheet',
  section: 'Balance sheet',
  differences: { [YEAR_END]: 10e6 },
  holds: null,
  disposition: null,
}

const pass = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
/** Every whole read of the page takes this long. */
let readMs = 0

describe('ComparisonContent', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    readMs = 0
    sdk.listFrameworks.mockReset().mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                frameworks: [
                  {
                    id: 'fw',
                    name: 'House view',
                    statements: [{ id: 's' }],
                    metricBlocks: [],
                  },
                ],
              }),
            readMs
          )
        )
    )
    sdk.listReportMappings.mockResolvedValue({
      mappings: ['A', 'B', 'C'].map((n) => ({
        mappingId: `m${n}`,
        entityId: `e${n}`,
        entityName: `Co ${n}`,
        targetTaxonomyId: 'fw',
        version: 1,
        status: 'draft',
        standardizedReports: [
          {
            reportId: `r${n}`,
            sourceReportId: `src${n}`,
            periodEnd: YEAR_END,
          },
        ],
      })),
    })
    sdk.listReports.mockResolvedValue([])
    sdk.getInformationBlock.mockResolvedValue({
      ...statement('x', 1).block,
      facts: [],
    })
    sdk.getStandardization.mockResolvedValue({
      checks: [],
      left: [],
      mappingVersion: 1,
    })
    sdk.getReportPackage.mockImplementation(async (_g: string, r: string) => ({
      items: [statement(`f-${r}`, 100e6)],
    }))
    sdk.getAdjustedReport
      .mockReset()
      .mockImplementation(async (_g: string, r: string) => ({
        adjustments: [{ id: `a-${r}`, element: 'fw:Rev', amount: -40e6 }],
        lines: [
          {
            element: 'fw:Rev',
            adjusted: 60e6,
            factId: `x-${r}`,
            reportedFactId: `f-${r}`,
            adjustmentIds: [`a-${r}`],
            weights: [1],
          },
        ],
        metrics: [],
      }))
    sdk.getCheckDispositions.mockReset().mockResolvedValue({ checks: [] })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('shows a read that takes longer than the refresh', async () => {
    readMs = 11_000
    render(<ComparisonContent />)
    await pass(12_000)
    expect(screen.getAllByText('Co A').length).toBeGreaterThan(0)
    expect(sdk.listFrameworks).toHaveBeenCalledTimes(1)
  })

  it('gives up waiting on a read that never answers', async () => {
    sdk.listFrameworks.mockImplementationOnce(() => new Promise(() => {}))
    render(<ComparisonContent />)
    await pass(65_000)
    expect(screen.getAllByText('Co A').length).toBeGreaterThan(0)
  })

  it('still refreshes on its timer', async () => {
    render(<ComparisonContent />)
    await pass(100)
    await pass(13_000)
    expect(sdk.listFrameworks).toHaveBeenCalledTimes(2)
  })

  it('lets the first read finish when the window comes back', async () => {
    readMs = 5_000
    render(<ComparisonContent />)
    await pass(3_000)
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    await pass(2_500)
    expect(screen.getAllByText('Co A').length).toBeGreaterThan(0)
    expect(sdk.listFrameworks).toHaveBeenCalledTimes(1)
  })

  it('says so when nothing has been shown and a refresh fails too', async () => {
    sdk.listFrameworks
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockRejectedValueOnce(new Error('503'))
    render(<ComparisonContent />)
    await pass(61_000)
    expect(
      screen.getByText(/Could not load the comparison/)
    ).toBeInTheDocument()
  })

  it('keeps what is on screen when a later refresh fails', async () => {
    render(<ComparisonContent />)
    await pass(100)
    sdk.listFrameworks.mockRejectedValue(new Error('503'))
    await pass(13_000)
    expect(screen.getAllByText('Co A').length).toBeGreaterThan(0)
    expect(screen.queryByText(/Could not load the comparison/)).toBeNull()
  })

  it('names the company whose adjustments could not be read', async () => {
    render(<ComparisonContent />)
    await pass(100)
    fireEvent.click(screen.getByText('Adjusted'))
    expect(screen.getAllByText('60')).toHaveLength(3)

    const answers = sdk.getAdjustedReport.getMockImplementation()!
    sdk.getAdjustedReport.mockImplementation((g: string, r: string) =>
      r === 'rA' ? Promise.reject(new Error('429')) : answers(g, r)
    )
    await pass(13_000)
    expect(screen.getAllByText('60')).toHaveLength(2)
    expect(
      screen.getByText(/Could not read the adjustments for/)
    ).toHaveTextContent('Co A (2025-12-31)')
  })

  it('does not call adjustments it could not read "none recorded"', async () => {
    render(<ComparisonContent />)
    await pass(100)
    fireEvent.click(screen.getByText('Adjusted'))
    sdk.getAdjustedReport.mockRejectedValue(new Error('503'))
    await pass(13_000)
    expect(screen.queryByText(/None is recorded on this year/)).toBeNull()
    // The way back to the reported view stays.
    expect(screen.getByText('Reported')).toBeInTheDocument()
  })

  it('keeps what is ticked in the picker across a refresh', async () => {
    render(<ComparisonContent />)
    await pass(100)
    fireEvent.click(screen.getByText(/Companies · 3 of 3/))
    fireEvent.click(screen.getByLabelText('Co B'))
    await pass(13_000)
    expect(sdk.listFrameworks).toHaveBeenCalledTimes(2)
    expect(screen.getByLabelText('Co B')).not.toBeChecked()

    // An abandoned draft is not what the next opening starts from.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByText(/Companies · 3 of 3/))
    expect(screen.getByLabelText('Co B')).toBeChecked()
  })

  it('keeps the checks up while they are read again, then shows the new ones', async () => {
    render(<ComparisonContent />)
    await pass(100)
    fireEvent.click(screen.getByText('Checks'))
    await pass(100)
    expect(screen.getByText(/Every total/)).toBeInTheDocument()

    // Slower than the refresh, so each read is overtaken by the next.
    sdk.getCheckDispositions.mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(() => resolve({ checks: [failingCheck] }), 15_000)
        )
    )
    await pass(13_000)
    expect(screen.getByText(/Every total/)).toBeInTheDocument()
    await pass(15_000)
    expect(screen.getAllByText(/off by 2025: 10m/)).toHaveLength(3)
  })
})
