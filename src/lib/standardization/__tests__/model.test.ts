import { describe, expect, it } from 'vitest'
import type { AdjustedLike, BlockLike, PackageLike } from '../model'
import {
  applyAdjusted,
  formatFact,
  formatMillions,
  frameworkRows,
  groupRules,
  indexReceived,
  indexStandardized,
  missingSources,
  parsePlace,
  placeFileName,
  placeHref,
  shortName,
  valueAt,
} from '../model'

const income: BlockLike = {
  blockType: 'income_statement',
  name: 'Income statement',
  elements: [
    { id: 'e-head', qname: 'fw:Heading', name: 'Income', isAbstract: true },
    { id: 'e-rev', qname: 'fw:Revenue', name: 'Revenue' },
    { id: 'e-cost', qname: 'fw:Cost', name: 'Cost of revenue' },
    { id: 'e-gp', qname: 'fw:GrossProfit', name: 'Gross profit' },
  ],
  connections: [
    {
      fromElementId: 'e-gp',
      toElementId: 'e-rev',
      associationType: 'calculation',
    },
    {
      fromElementId: 'e-gp',
      toElementId: 'e-cost',
      associationType: 'calculation',
    },
    {
      fromElementId: 'e-head',
      toElementId: 'e-rev',
      associationType: 'presentation',
    },
  ],
  facts: [],
}

const standardized: PackageLike = {
  items: [
    {
      block: {
        ...income,
        facts: [
          {
            id: 'f-rev-24',
            elementId: 'e-rev',
            value: 100e6,
            unit: 'USD',
            periodEnd: '2024-12-31',
            provenance: {
              formula: '+1*co:Sales',
              source_fact_ids: ['r-sales'],
              source_weights: [1],
            },
          },
          {
            id: 'f-cost-24',
            elementId: 'e-cost',
            value: 60e6,
            unit: 'USD',
            periodEnd: '2024-12-31',
            provenance: { source_fact_ids: ['r-cogs'], source_weights: [1] },
          },
          {
            id: 'f-gp-24',
            elementId: 'e-gp',
            value: 40e6,
            unit: 'USD',
            periodEnd: '2024-12-31',
            provenance: {
              source_fact_ids: ['f-rev-24', 'f-cost-24'],
              source_weights: [1, -1],
            },
          },
          {
            id: 'f-rev-23',
            elementId: 'e-rev',
            value: 90e6,
            unit: 'USD',
            periodEnd: '2023-12-31',
            provenance: {},
          },
        ],
      },
    },
  ],
}

const metrics: BlockLike = {
  blockType: 'metric',
  name: 'Measures',
  elements: [{ id: 'e-gm', qname: 'fw:GrossMargin', name: 'Gross margin' }],
  facts: [
    {
      id: 'm-gm-24',
      elementId: 'e-gm',
      value: 0.4,
      unit: 'pure',
      periodEnd: '2024-12-31',
      provenance: {
        formula: '$GrossMargin = ($GrossProfit / $Revenue)',
        source_fact_ids: ['f-gp-24', 'f-rev-24'],
      },
    },
    {
      id: 'm-gm-19',
      elementId: 'e-gm',
      value: 0.1,
      unit: 'pure',
      periodEnd: '2019-12-31',
      provenance: {},
    },
  ],
  view: {
    rendering: {
      rows: [{ elementQname: 'fw:GrossMargin', itemType: 'percent' }],
    },
  },
}

describe('parsePlace', () => {
  it('reads the page and the box from a document address', () => {
    expect(
      parsePlace('https://example.com/ar.pdf#page=9&box=0.79,0.29,0.82,0.3')
    ).toEqual({
      document: 'https://example.com/ar.pdf',
      page: 9,
      box: [0.79, 0.29, 0.82, 0.3],
    })
  })

  it('keeps a page with no box, and links to the page only', () => {
    const place = parsePlace('https://example.com/ar.pdf#page=12')
    expect(place).toEqual({
      document: 'https://example.com/ar.pdf',
      page: 12,
      box: null,
    })
    expect(placeHref(place!)).toBe('https://example.com/ar.pdf#page=12')
  })

  it('keeps a file named without an address, and offers no link to it', () => {
    const place = parsePlace('board-pack.pdf#page=3')
    expect(place).toEqual({ document: 'board-pack.pdf', page: 3, box: null })
    expect(placeHref(place!)).toBeNull()
  })

  it('is null without a page, and for an address a browser must not open', () => {
    expect(parsePlace('https://example.com/ar.pdf')).toBeNull()
    expect(parsePlace('https://example.com/ar.pdf#box=1,2,3,4')).toBeNull()
    expect(parsePlace('javascript:alert(1)#page=1')).toBeNull()
    expect(parsePlace('file:///etc/passwd#page=1')).toBeNull()
    expect(parsePlace('Stated on the balance sheet#page=1')).toBeNull()
    expect(parsePlace('Stated on the balance sheet')).toBeNull()
    expect(parsePlace(null)).toBeNull()
  })
})

describe('placeFileName', () => {
  it('is the last part of the path, without a query, decoded', () => {
    const named = (document: string) =>
      placeFileName({ document, page: 1, box: null })
    expect(named('https://example.com/a/b/ar%202024.pdf?sig=x')).toBe(
      'ar 2024.pdf'
    )
    expect(named('board-pack.pdf')).toBe('board-pack.pdf')
    expect(named('https://example.com/a/100%.pdf')).toBe('100%.pdf')
  })
})

describe('frameworkRows', () => {
  it('lists lines in the framework order, marks totals, and skips headings', () => {
    const rows = frameworkRows([income], [metrics], {
      'fw:GrossMargin': 'percent',
    })
    expect(rows.map((r) => [r.qname, r.kind, r.section])).toEqual([
      ['fw:Revenue', 'line', 'Income statement'],
      ['fw:Cost', 'line', 'Income statement'],
      ['fw:GrossProfit', 'total', 'Income statement'],
      ['fw:GrossMargin', 'metric', 'Measures and ratios'],
    ])
    expect(rows[3].itemType).toBe('percent')
  })
})

describe('indexStandardized', () => {
  it('orders periods newest first and finds the fact behind each line', () => {
    const { column, facts } = indexStandardized(standardized, [metrics])
    expect(column.periods).toEqual(['2024-12-31', '2023-12-31'])
    expect(column.currency).toBe('USD')
    expect(column.byPeriod['2024-12-31']['fw:GrossProfit']).toBe('f-gp-24')
    expect(column.byPeriod['2023-12-31']['fw:Revenue']).toBe('f-rev-23')
    expect(facts['f-gp-24']).toMatchObject({
      layer: 'standardized',
      isTotal: true,
      from: ['f-rev-24', 'f-cost-24'],
      weights: [1, -1],
    })
  })

  it('types a measure and drops one for a period the report does not state', () => {
    const { column, facts } = indexStandardized(standardized, [metrics])
    expect(facts['m-gm-24']).toMatchObject({
      layer: 'metric',
      itemType: 'percent',
    })
    expect(facts['m-gm-19']).toBeUndefined()
    expect(column.byPeriod['2024-12-31']['fw:GrossMargin']).toBe('m-gm-24')
  })
})

describe('applyAdjusted', () => {
  const view: AdjustedLike = {
    adjustments: [
      {
        id: 'a-old',
        element: 'fw:Cost',
        amount: -5e6,
        reason: 'First pass',
        supersededBy: 'a-new',
      },
      {
        id: 'a-new',
        element: 'fw:Cost',
        amount: -10e6,
        reason: 'One-off restructuring charge removed',
        category: 'non_recurring',
        suggestedBy: 'ai',
        supersedes: 'a-old',
        acceptedBy: 'user-1',
        acceptedAt: '2026-12-09T00:00:00Z',
      },
    ],
    lines: [
      {
        element: 'fw:Cost',
        adjusted: 50e6,
        factId: 'x-cost',
        reportedFactId: 'f-cost-24',
        adjustmentIds: ['a-new'],
        weights: [1],
      },
    ],
    metrics: [
      {
        element: 'fw:GrossMargin',
        reported: 0.4,
        adjusted: 0.5,
        factId: 'x-gm',
        reportedFactId: 'm-gm-24',
        sourceFactIds: ['x-gp', 'f-rev-24'],
      },
    ],
  }

  it('lays the adjusted values beside the reported ones', () => {
    const { column, facts } = indexStandardized(standardized, [metrics])
    applyAdjusted(column, facts, view)

    expect(column.adjusted).toEqual({
      'fw:Cost': 'x-cost',
      'fw:GrossMargin': 'x-gm',
    })
    // Only the entry that stands is counted; the replaced one is kept.
    expect(column.adjustmentCount).toBe(1)
    expect(facts['x-cost']).toMatchObject({
      layer: 'adjusted',
      value: 50e6,
      from: ['f-cost-24', 'a-new'],
      weights: [1, 1],
    })
    expect(facts['a-new']).toMatchObject({
      layer: 'adjustment',
      name: 'Adjustment: non recurring',
      unit: 'USD',
    })
    expect(facts['a-new'].adjustment).toMatchObject({
      suggested: true,
      acceptedBy: 'user-1',
      replaces: -5e6,
    })
    expect(facts['x-gm']).toMatchObject({ moved: true, value: 0.5 })
    // What was reported is untouched.
    expect(facts['f-cost-24'].value).toBe(60e6)
    expect(facts['m-gm-24'].value).toBe(0.4)
  })

  it('keeps a measure the adjustments did not move out of the adjusted view', () => {
    const { column, facts } = indexStandardized(standardized, [metrics])
    applyAdjusted(column, facts, {
      adjustments: [],
      lines: [],
      metrics: [
        {
          element: 'fw:GrossMargin',
          reported: 0.4,
          adjusted: 0.4,
          factId: 'x-gm',
          reportedFactId: 'm-gm-24',
          sourceFactIds: [],
        },
      ],
    })
    expect(column.adjusted).toEqual({})
    expect(facts['x-gm'].moved).toBe(false)
  })
})

describe('the trail into a received report', () => {
  const received: PackageLike = {
    items: [
      {
        block: {
          elements: [{ id: 'r-e', qname: 'co:Sales', name: 'Sales' }],
          facts: [
            {
              id: 'r-sales',
              elementId: 'r-e',
              value: 100e6,
              unit: 'USD',
              periodEnd: '2024-12-31',
              provenance: {
                basis_note: 'https://example.com/ar.pdf#page=4&box=0,0,1,1',
              },
            },
          ],
        },
      },
    ],
  }

  it('names the reported facts a number reaches that are not loaded yet', () => {
    const { facts } = indexStandardized(standardized, [metrics])
    expect(missingSources(facts, 'm-gm-24').sort()).toEqual([
      'r-cogs',
      'r-sales',
    ])
    Object.assign(facts, indexReceived(received))
    expect(missingSources(facts, 'f-rev-24')).toEqual([])
    expect(facts['r-sales']).toMatchObject({ layer: 'reported' })
    expect(facts['r-sales'].place?.page).toBe(4)
  })
})

describe('formatting', () => {
  it('states money in millions with negatives in parentheses', () => {
    expect(formatMillions(26_485_000_000)).toBe('26,485')
    expect(formatMillions(-3_669_000_000)).toBe('(3,669)')
    expect(formatMillions(null)).toBe('–')
  })

  it('states a measure by its type', () => {
    expect(
      formatFact({ value: 0.345, itemType: 'percent', unit: 'pure' })
    ).toBe('34.5%')
    expect(
      formatFact({ value: 3.156, itemType: 'multiple', unit: 'pure' })
    ).toBe('3.16x')
    expect(formatFact({ value: 1.5, itemType: null, unit: 'pure' })).toBe(
      '1.50'
    )
    expect(
      formatFact({ value: 2.6e9, itemType: 'monetary', unit: 'USD' })
    ).toBe('2,600')
    expect(formatFact({ value: null, itemType: null, unit: null })).toBe('')
  })

  it('shortens a company name for a column heading', () => {
    expect(shortName('The Kraft Heinz Company')).toBe('Kraft Heinz')
    expect(shortName('General Mills, Inc.')).toBe('General Mills')
    expect(shortName('Danone S.A.')).toBe('Danone')
    expect(shortName('Mondelez International, Inc.')).toBe('Mondelez')
  })
})

describe('groupRules', () => {
  it('puts the judgements first, then the plain lines, then the totals', () => {
    const rules = [
      { target: 'a', kind: 'line', terms: [1] },
      { target: 'b', kind: 'line', terms: [1, 2] },
      { target: 'c', kind: 'line', terms: [1], note: 'Includes leases' },
      { target: 'd', kind: 'line', terms: [], absent: 'none' },
      { target: 'e', kind: 'total', terms: [] },
    ]
    const groups = groupRules(rules)
    expect(groups.judged.map((r) => r.target)).toEqual(['b', 'c', 'd'])
    expect(groups.plain.map((r) => r.target)).toEqual(['a'])
    expect(groups.totals.map((r) => r.target)).toEqual(['e'])
  })
})

describe('valueAt', () => {
  it('reads a period from an untyped map', () => {
    expect(valueAt({ '2024-12-31': 5 }, '2024-12-31')).toBe(5)
    expect(valueAt({ '2024-12-31': 5 }, '2023-12-31')).toBeNull()
    expect(valueAt(null, '2024-12-31')).toBeNull()
  })
})
