/**
 * The standardized comparison as a view model: companies side by side in one
 * framework, and for every number the facts it was made from.
 *
 * Pure functions over what the reads return. Each fact carries its own lineage
 * in `provenance` (the ids and weights of what it was made from, a formula, or
 * for a value read from a document the address with its page), so a trail is
 * built by following ids; nothing here recomputes a number.
 */

/** The parts of a block read this model uses. */
export interface BlockLike {
  blockType?: string | null
  name?: string | null
  elements: Array<{
    id: string
    qname?: string | null
    name?: string | null
    isAbstract?: boolean | null
  }>
  connections?: Array<{
    fromElementId: string
    toElementId: string
    associationType?: string | null
  }> | null
  facts: FactLike[]
  view?: {
    rendering?: {
      rows: Array<{ elementQname?: string | null; itemType?: string | null }>
    } | null
  } | null
}

export interface FactLike {
  id: string
  elementId: string
  value?: number | null
  unit?: string | null
  periodEnd?: string | null
  provenance?: unknown
}

export interface PackageLike {
  name?: string | null
  items: Array<{ block: BlockLike }>
}

export interface AdjustedLike {
  adjustments: Array<{
    id: string
    element: string
    amount: number
    reason?: string | null
    category?: string | null
    createdBy?: string | null
    createdAt?: string | null
    suggestedBy?: string | null
    supersedes?: string | null
    supersededBy?: string | null
    withdrawnAt?: string | null
    acceptedBy?: string | null
    acceptedAt?: string | null
  }>
  lines: Array<{
    element: string
    adjusted: number
    factId?: string | null
    reportedFactId?: string | null
    adjustmentIds: string[]
    weights: number[]
  }>
  metrics: Array<{
    element?: string | null
    reported?: number | null
    adjusted?: number | null
    factId?: string | null
    reportedFactId?: string | null
    sourceFactIds: string[]
  }>
}

/** Where a value was read in a document: the address, the page, the box. */
export interface Place {
  /** The document as the source names it: a web address, or a file's name. */
  document: string
  page: number
  /** Left, top, right, bottom as fractions of the page; null when not given. */
  box: [number, number, number, number] | null
}

export type Layer =
  'metric' | 'standardized' | 'reported' | 'adjusted' | 'adjustment'

export interface FactNode {
  id: string
  qname: string
  name: string
  value: number | null
  unit: string | null
  periodEnd: string | null
  layer: Layer
  /** `percent`, `multiple`, `days`, `monetary`; null when the framework does not say. */
  itemType: string | null
  /** A total the framework computes, where the layer is `standardized`. */
  isTotal: boolean
  formula: string | null
  from: string[]
  weights: number[] | null
  place: Place | null
  /** A metric the adjustments moved. */
  moved?: boolean
  adjustment?: {
    reason: string
    category: string | null
    createdBy: string | null
    createdAt: string | null
    suggested: boolean
    acceptedBy: string | null
    acceptedAt: string | null
    /** The amount of the entry this one replaced. */
    replaces: number | null
  }
}

export type RowKind = 'line' | 'total' | 'metric'

export interface FrameworkRow {
  qname: string
  label: string
  section: string
  kind: RowKind
  itemType: string | null
}

export interface CompanyColumn {
  /** Period ends the standardized report states, newest first. */
  periods: string[]
  /** Fact id by framework line, for each period end. */
  byPeriod: Record<string, Record<string, string>>
  /** Adjusted fact id by framework line, newest period only. */
  adjusted: Record<string, string>
  /** Adjustments standing: neither replaced nor withdrawn. */
  adjustmentCount: number
  currency: string | null
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

const asStrings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v) => typeof v === 'string') : []

const asNumbers = (value: unknown): number[] | null =>
  Array.isArray(value) && value.every((v) => typeof v === 'number')
    ? (value as number[])
    : null

/**
 * Read a source of the form `https://…/report.pdf#page=9&box=l,t,r,b`, or the
 * same with a file's name in place of the address. Null for anything without
 * a page: a filed fact has no place in a document.
 */
export function parsePlace(locator: unknown): Place | null {
  if (typeof locator !== 'string' || !locator.includes('#')) return null
  const [document, tail] = [
    locator.slice(0, locator.indexOf('#')),
    locator.slice(locator.indexOf('#') + 1),
  ]
  // A web address or a bare name; never another scheme.
  if (!document || /\s/.test(document)) return null
  if (/^[a-z][a-z0-9+.-]*:/i.test(document) && !isWebAddress(document))
    return null
  const params = new URLSearchParams(tail)
  const page = Number(params.get('page'))
  if (!Number.isInteger(page) || page < 1) return null
  const parts = (params.get('box') ?? '').split(',').map(Number)
  const box =
    parts.length === 4 && parts.every((n) => Number.isFinite(n))
      ? (parts as [number, number, number, number])
      : null
  return { document, page, box }
}

const isWebAddress = (document: string): boolean =>
  /^https?:\/\//i.test(document)

/**
 * The address a browser opens at the page the value was read from. Null when
 * the source names a file and not an address: only a web address is ever
 * offered as a link.
 */
export function placeHref(place: Place): string | null {
  return isWebAddress(place.document)
    ? `${place.document}#page=${place.page}`
    : null
}

/** The file's name in a source: the last part of its path, without a query. */
export function placeFileName(place: Place): string {
  const path = place.document.split(/[?#]/)[0]
  const name = path.slice(path.lastIndexOf('/') + 1)
  try {
    return decodeURIComponent(name)
  } catch {
    return name
  }
}

const SECTION_NAMES: Record<string, string> = {
  income_statement: 'Income statement',
  balance_sheet: 'Balance sheet',
  cash_flow_statement: 'Cash flow',
  metric: 'Measures and ratios',
}

/**
 * The framework's lines in its own order: each statement's elements, then the
 * measures. A line is a total when the statement computes it from others.
 * `itemTypes` says how a measure is stated (a percent, a multiple), by line.
 */
export function frameworkRows(
  statements: BlockLike[],
  metrics: BlockLike[],
  itemTypes: Record<string, string | null> = {}
): FrameworkRow[] {
  const rows: FrameworkRow[] = []
  const seen = new Set<string>()
  const add = (block: BlockLike, metric: boolean) => {
    const totals = new Set(
      (block.connections ?? [])
        .filter((c) => c.associationType === 'calculation')
        .map((c) => c.fromElementId)
    )
    const section =
      SECTION_NAMES[block.blockType ?? ''] ?? block.name ?? 'Other'
    for (const element of block.elements) {
      if (element.isAbstract || !element.qname || seen.has(element.qname))
        continue
      seen.add(element.qname)
      rows.push({
        qname: element.qname,
        label: element.name ?? element.qname,
        section,
        kind: metric ? 'metric' : totals.has(element.id) ? 'total' : 'line',
        itemType: itemTypes[element.qname] ?? null,
      })
    }
  }
  statements.forEach((block) => add(block, false))
  metrics.forEach((block) => add(block, true))
  return rows
}

/** How each line of a block is stated, from the rows the read renders. */
export function itemTypesOf(block: BlockLike): Record<string, string | null> {
  const out: Record<string, string | null> = {}
  for (const row of block.view?.rendering?.rows ?? []) {
    if (row.elementQname) out[row.elementQname] = row.itemType ?? null
  }
  return out
}

function nodesOf(
  block: BlockLike,
  layer: Layer,
  itemTypes: Record<string, string | null>
): FactNode[] {
  const elements = new Map(block.elements.map((e) => [e.id, e]))
  const totals = new Set(
    (block.connections ?? [])
      .filter((c) => c.associationType === 'calculation')
      .map((c) => c.fromElementId)
  )
  const nodes: FactNode[] = []
  for (const fact of block.facts) {
    const element = elements.get(fact.elementId)
    if (!element?.qname) continue
    const provenance = asRecord(fact.provenance)
    nodes.push({
      id: fact.id,
      qname: element.qname,
      name: element.name ?? element.qname,
      value: fact.value ?? null,
      unit: fact.unit ?? null,
      periodEnd: fact.periodEnd ?? null,
      layer,
      itemType: itemTypes[element.qname] ?? null,
      isTotal: layer === 'standardized' && totals.has(element.id),
      formula:
        layer !== 'reported' && typeof provenance.formula === 'string'
          ? provenance.formula
          : null,
      from: asStrings(provenance.source_fact_ids),
      weights: asNumbers(provenance.source_weights),
      place: layer === 'reported' ? parsePlace(provenance.basis_note) : null,
    })
  }
  return nodes
}

/**
 * One company's standardized report and its measures, indexed for the table:
 * the periods the report states, and for each the fact behind every line.
 */
export function indexStandardized(
  standardized: PackageLike,
  metrics: BlockLike[]
): { column: CompanyColumn; facts: Record<string, FactNode> } {
  const facts: Record<string, FactNode> = {}
  const byPeriod: Record<string, Record<string, string>> = {}
  let currency: string | null = null
  const put = (node: FactNode) => {
    if (!node.periodEnd) return
    facts[node.id] = node
    ;(byPeriod[node.periodEnd] ??= {})[node.qname] = node.id
  }
  for (const item of standardized.items) {
    for (const node of nodesOf(item.block, 'standardized', {})) {
      put(node)
      currency ??= node.unit
    }
  }
  const periods = Object.keys(byPeriod).sort().reverse()
  for (const block of metrics) {
    for (const node of nodesOf(block, 'metric', itemTypesOf(block))) {
      // A measure for a period the report no longer states is not shown.
      if (node.periodEnd && periods.includes(node.periodEnd)) put(node)
    }
  }
  return {
    column: { periods, byPeriod, adjusted: {}, adjustmentCount: 0, currency },
    facts,
  }
}

/**
 * Lay the adjusted view over a company's newest period: the adjustments as
 * records of their own, each adjusted line made of the reported line and its
 * adjustments, and the measures computed over them. Nothing reported changes.
 */
export function applyAdjusted(
  column: CompanyColumn,
  facts: Record<string, FactNode>,
  view: AdjustedLike
): void {
  const latest = column.byPeriod[column.periods[0] ?? ''] ?? {}
  const held = new Map(view.adjustments.map((e) => [e.id, e]))
  for (const entry of view.adjustments) {
    const base = facts[latest[entry.element] ?? '']
    facts[entry.id] = {
      id: entry.id,
      qname: entry.element,
      name: `Adjustment: ${(entry.category ?? 'uncategorized').replace(/_/g, ' ')}`,
      value: entry.amount,
      unit: base?.unit ?? null,
      periodEnd: column.periods[0] ?? null,
      layer: 'adjustment',
      itemType: null,
      isTotal: false,
      formula: null,
      from: [],
      weights: null,
      place: null,
      adjustment: {
        reason: entry.reason ?? '',
        category: entry.category ?? null,
        createdBy: entry.createdBy ?? null,
        createdAt: entry.createdAt ?? null,
        suggested: entry.suggestedBy === 'ai',
        acceptedBy: entry.acceptedBy ?? null,
        acceptedAt: entry.acceptedAt ?? null,
        replaces: held.get(entry.supersedes ?? '')?.amount ?? null,
      },
    }
  }
  for (const line of view.lines) {
    const base = facts[line.reportedFactId ?? '']
    if (!base || !line.factId) continue
    facts[line.factId] = {
      ...base,
      id: line.factId,
      value: line.adjusted,
      layer: 'adjusted',
      formula: 'Reported, with the adjustments beneath',
      from: [base.id, ...line.adjustmentIds],
      weights: [1, ...line.weights],
    }
    column.adjusted[line.element] = line.factId
  }
  for (const metric of view.metrics) {
    const base = facts[metric.reportedFactId ?? '']
    if (!base || !metric.factId) continue
    // A measure the adjustments do not move is still an input to ones they
    // do, so it is kept for the trail and not marked.
    const moved = metric.adjusted !== metric.reported
    facts[metric.factId] = {
      ...base,
      id: metric.factId,
      value: metric.adjusted ?? null,
      moved,
      from: moved ? metric.sourceFactIds : base.from,
      weights: null,
    }
    if (moved && metric.element) column.adjusted[metric.element] = metric.factId
  }
  column.adjustmentCount = view.adjustments.filter(
    (e) => !e.supersededBy && !e.withdrawnAt
  ).length
}

/** A received report's facts, each with the place it was read from if any. */
export function indexReceived(received: PackageLike): Record<string, FactNode> {
  const facts: Record<string, FactNode> = {}
  for (const item of received.items) {
    for (const node of nodesOf(item.block, 'reported', {}))
      facts[node.id] = node
  }
  return facts
}

/** Ids a trail from `id` reaches that are not in `facts` yet. */
export function missingSources(
  facts: Record<string, FactNode>,
  id: string
): string[] {
  const missing = new Set<string>()
  const seen = new Set<string>()
  const stack = [id]
  while (stack.length) {
    const next = stack.pop() as string
    if (seen.has(next)) continue
    seen.add(next)
    const node = facts[next]
    if (!node) {
      missing.add(next)
      continue
    }
    stack.push(...node.from)
  }
  return [...missing]
}

const grouped = (value: number, digits = 0): string =>
  value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })

/** A monetary amount in millions, negatives in parentheses. */
export function formatMillions(value: number | null | undefined): string {
  if (value == null) return '–'
  const text = grouped(Math.round(Math.abs(value) / 1e6))
  return value < 0 ? `(${text})` : text
}

/** A fact's value as the table states it. */
export function formatFact(
  node: Pick<FactNode, 'value' | 'itemType' | 'unit'>
): string {
  const { value } = node
  if (value == null) return ''
  if (node.itemType === 'percent') return `${grouped(value * 100, 1)}%`
  if (node.itemType === 'multiple') return `${grouped(value, 2)}x`
  if (node.itemType === 'days') return `${grouped(value, 0)} days`
  // A ratio the framework did not type: state it plainly.
  if (node.unit === 'pure') return grouped(value, 2)
  return formatMillions(value)
}

/** A company's name without its legal form, for a column heading. */
export function shortName(name: string): string {
  return (
    name
      .replace(/,? (Inc\.?|S\.A\.|Corp\.?|Corporation|Ltd\.?|plc|N\.V\.)$/i, '')
      .replace(/^The /, '')
      .replace(/ (Company|International)$/, '')
      .trim() || name
  )
}

export interface MappingRuleLike {
  kind: string
  note?: string | null
  absent?: string | null
  remainder?: unknown
  terms: unknown[]
}

/**
 * A mapping's rules in the order a reviewer decides: the judgements first (a
 * line filled from several reported lines, or with a note, or marked absent),
 * then the one-to-one lines, then the totals the framework computes.
 */
export function groupRules<T extends MappingRuleLike>(
  rules: T[]
): { judged: T[]; plain: T[]; totals: T[] } {
  const lines = rules.filter((r) => r.kind === 'line')
  const isJudged = (r: T) =>
    !!r.note || !!r.absent || !!r.remainder || r.terms.length > 1
  return {
    judged: lines.filter(isJudged),
    plain: lines.filter((r) => !isJudged(r)),
    totals: rules.filter((r) => r.kind === 'total'),
  }
}

/** A period's value from a `{ periodEnd: value }` map the reads return untyped. */
export function valueAt(values: unknown, periodEnd: string): number | null {
  const value = asRecord(values)[periodEnd]
  return typeof value === 'number' ? value : null
}
