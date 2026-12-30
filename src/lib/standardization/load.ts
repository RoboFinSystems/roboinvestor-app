/**
 * Reads behind the standardized comparison. Every call is a read through the
 * SDK facades; nothing on these pages records a mapping, an adjustment, a
 * review or an acceptance. Those happen in a chat, and the page shows them.
 */

import type {
  InvestorCheckDispositions,
  InvestorFramework,
  InvestorReportMapping,
  InvestorStandardization,
} from '@robosystems/client/investor'
import { clients } from '@robosystems/core'
import type { BlockLike, CompanyColumn, FactNode, FrameworkRow } from './model'
import {
  applyAdjusted,
  frameworkRows,
  indexReceived,
  indexStandardized,
  itemTypesOf,
} from './model'

/** A standardized report a company has in a framework, by the period it states. */
export interface ReportChoice {
  reportId: string
  periodEnd: string | null
}

export interface Company {
  entityId: string
  name: string
  /** The standardized report: the company in the framework's names. */
  reportId: string
  /** Every standardized report the company has in this framework, newest first. */
  reports: ReportChoice[]
  /** The report as the company sent it. */
  sourceReportId: string
  sourceReportName: string | null
  /**
   * The received report was replaced or deleted since. The standardized values
   * stand as they were made; the trail cannot reach past them.
   */
  sourceMissing: boolean
  mappingId: string
  mappingVersion: number
  mappingReviewed: boolean
  /** Checks of the newest period: how many held, of how many. */
  checks: [number, number]
  /** Values on the face of the received statements that no framework line takes. */
  left: InvestorStandardization['left']
  column: CompanyColumn
  /**
   * Period ends whose adjustments could not be read. Those periods hold the
   * reported values alone, which is not the same as having no adjustment.
   */
  adjustmentsUnread: string[]
}

/** The most companies shown side by side; past this a table stops reading. */
export const MAX_COMPANIES = 8

/** The most years of a report the page offers, newest first. */
export const YEARS_SHOWN = 3

export interface Comparison {
  frameworks: InvestorFramework[]
  framework: InvestorFramework | null
  rows: FrameworkRow[]
  /** Every company standardized into the framework, by name: what can be picked. */
  available: Array<{ entityId: string; name: string }>
  /** The companies picked, and only these are read. */
  companies: Company[]
  /** Companies picked whose report could not be read; the others still show. */
  unread: string[]
  facts: Record<string, FactNode>
}

/** A standardized report as its mapping names it. */
export interface Made {
  reportId: string
  entityId: string
  entityName: string | null
  targetTaxonomyId: string
  mappingId: string
  /** The mapping as it stands now: its version, and whether that one is reviewed. */
  mappingVersion: number
  mappingStatus: string
  sourceReportId: string | null
  periodEnd: string | null
}

/**
 * Every standardized report in the graph, from the mappings that made them:
 * one read, however many reports the graph holds.
 */
export async function listStandardized(graphId: string): Promise<Made[]> {
  const list = await clients.investor.listReportMappings(graphId)
  return (list?.mappings ?? []).flatMap((mapping) =>
    (mapping.standardizedReports ?? []).map((made) => ({
      reportId: made.reportId,
      entityId: mapping.entityId,
      entityName: mapping.entityName ?? null,
      targetTaxonomyId: mapping.targetTaxonomyId,
      mappingId: mapping.mappingId,
      mappingVersion: mapping.version,
      mappingStatus: mapping.status,
      sourceReportId: made.sourceReportId ?? null,
      periodEnd: made.periodEnd ? String(made.periodEnd) : null,
    }))
  )
}

/**
 * Which reports were made by standardization, by report id. For a page that
 * only marks them: a read that fails, or a server that predates it, reads as
 * "none" and the page shows its reports unmarked.
 */
export async function findStandardized(
  graphId: string
): Promise<Map<string, Made>> {
  const made = await listStandardized(graphId).catch(() => [])
  return new Map(made.map((m) => [m.reportId, m]))
}

/** Each company's standardized reports, newest period first. */
function byCompany(made: Made[]): Map<string, Made[]> {
  const grouped = new Map<string, Made[]>()
  for (const report of made) {
    const held = grouped.get(report.entityId)
    if (held) held.push(report)
    else grouped.set(report.entityId, [report])
  }
  for (const reports of grouped.values())
    reports.sort((a, b) =>
      String(b.periodEnd ?? '').localeCompare(String(a.periodEnd ?? ''))
    )
  return grouped
}

async function blocks(
  graphId: string,
  ids: string[],
  entityId?: string
): Promise<BlockLike[]> {
  const read = await Promise.all(
    ids.map((id) =>
      clients.ledger.getInformationBlock(
        graphId,
        id,
        entityId ? { entityId } : undefined
      )
    )
  )
  return read.filter((b) => b !== null) as BlockLike[]
}

/**
 * Everything the comparison table shows for one framework: its lines, and for
 * each company picked its standardized report, its measures and its adjusted
 * view. With no pick, or one that names nobody here, the first few by name.
 * A company shows its newest standardized report unless `reportIds` names
 * another of its own.
 */
export async function loadComparison(
  graphId: string,
  frameworkId?: string | null,
  entityIds?: string[] | null,
  reportIds?: string[] | null
): Promise<Comparison> {
  const [list, all, reports] = await Promise.all([
    clients.investor.listFrameworks(graphId),
    listStandardized(graphId),
    clients.ledger.listReports(graphId),
  ])
  const frameworks = list?.frameworks ?? []
  const empty: Comparison = {
    frameworks,
    framework: null,
    rows: [],
    available: [],
    companies: [],
    unread: [],
    facts: {},
  }
  if (!frameworks.length) return empty

  // The framework asked for; otherwise the first one anything was made in.
  const framework =
    frameworks.find((f) => f.id === frameworkId) ??
    frameworks.find((f) => all.some((r) => r.targetTaxonomyId === f.id)) ??
    frameworks[0]
  const metricIds = framework.metricBlocks.map((b) => b.id)
  const names = new Map((reports ?? []).map((r) => [r.id, r]))
  const made = byCompany(all.filter((r) => r.targetTaxonomyId === framework.id))
  const nameOf = (entityId: string): string => {
    const held = made.get(entityId) ?? []
    return (
      held[0]?.entityName ??
      names.get(held[0]?.reportId ?? '')?.entityName ??
      entityId
    )
  }
  const available = [...made.keys()]
    .map((entityId) => ({ entityId, name: nameOf(entityId) }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const asked = new Set(entityIds ?? [])
  const picked = available.filter((c) => asked.has(c.entityId))
  const shown = (picked.length ? picked : available).slice(0, MAX_COMPANIES)
  const askedReports = new Set(reportIds ?? [])
  const chosen = shown.map(({ entityId, name }) => {
    const held = made.get(entityId) ?? []
    return {
      name,
      held,
      report: held.find((r) => askedReports.has(r.reportId)) ?? held[0],
    }
  })

  const [statements, metrics, loaded] = await Promise.all([
    blocks(
      graphId,
      framework.statements.map((s) => s.id)
    ),
    blocks(graphId, metricIds),
    Promise.all(
      chosen.map(async ({ name, held, report }) => {
        // One company that cannot be read does not take the table down.
        const read = await Promise.all([
          clients.investor.getStandardization(graphId, report.reportId),
          clients.ledger.getReportPackage(graphId, report.reportId),
          blocks(graphId, metricIds, report.entityId),
        ]).catch(() => null)
        const [record, pkg, own] = read ?? [null, null, []]
        // Adjustments are kept by period, so each year shown is asked for.
        const indexed = pkg ? indexStandardized(pkg, own) : null
        const views = await Promise.all(
          (indexed?.column.periods ?? [])
            .slice(0, YEARS_SHOWN)
            // A period with no adjustments answers with an empty view, so an
            // error here is a read that failed and never "there are none".
            .map((periodEnd) =>
              clients.investor
                .getAdjustedReport(graphId, report.reportId, { periodEnd })
                .then((view) => ({ periodEnd, view, failed: false }))
                .catch(() => ({ periodEnd, view: null, failed: true }))
            )
        )
        return { name, held, report, record, indexed, own, views }
      })
    ),
  ])

  const facts: Record<string, FactNode> = {}
  const itemTypes: Record<string, string | null> = {}
  const companies: Company[] = []
  const unread: string[] = []
  for (const { name, held, report, record, indexed, own, views } of loaded) {
    // Not read, or deleted between the two reads: named, not dropped unseen.
    if (!indexed || !record) {
      unread.push(name)
      continue
    }
    for (const { periodEnd, view } of views)
      if (view) applyAdjusted(indexed.column, indexed.facts, view, periodEnd)
    Object.assign(facts, indexed.facts)
    own.forEach((block) => Object.assign(itemTypes, itemTypesOf(block)))
    const sourceReportId = record.sourceReportId ?? report.sourceReportId ?? ''
    companies.push({
      entityId: report.entityId,
      name,
      reportId: report.reportId,
      reports: held.map((r) => ({
        reportId: r.reportId,
        periodEnd: r.periodEnd,
      })),
      sourceReportId,
      sourceReportName: names.get(sourceReportId)?.name ?? null,
      sourceMissing: !!record.sourceMissing || !sourceReportId,
      mappingId: record.mappingId ?? report.mappingId,
      mappingVersion: record.mappingVersion ?? 0,
      // A report records the state its mapping was in when it was made. A
      // review comes after, so where the mapping is still the version the
      // report was made with, the mapping's own state is the one to show.
      mappingReviewed:
        (report.mappingVersion === (record.mappingVersion ?? 0)
          ? report.mappingStatus
          : record.mappingStatus) === 'reviewed',
      checks: [record.checks.filter((c) => c.ok).length, record.checks.length],
      left: record.left,
      column: indexed.column,
      adjustmentsUnread: views.filter((v) => v.failed).map((v) => v.periodEnd),
    })
  }
  return {
    frameworks,
    framework,
    rows: frameworkRows(statements, metrics, itemTypes),
    available,
    companies,
    unread,
    facts,
  }
}

/** A received report's facts, read when a trail first reaches into it. */
export async function loadReceivedFacts(
  graphId: string,
  reportId: string
): Promise<Record<string, FactNode>> {
  const pkg = await clients.ledger.getReportPackage(graphId, reportId)
  return pkg ? indexReceived(pkg) : {}
}

/**
 * A company's mapping with its values and checks against the received report.
 * With the received report gone there is nothing to run it against, so the
 * mapping comes back as its rules alone.
 */
export function loadMapping(
  graphId: string,
  company: Pick<Company, 'mappingId' | 'sourceReportId' | 'sourceMissing'>
): Promise<InvestorReportMapping | null> {
  return clients.investor.getReportMapping(
    graphId,
    company.mappingId,
    company.sourceMissing ? undefined : { reportId: company.sourceReportId }
  )
}

/** The mapping was changed after the reader's copy of it was read. */
export class MappingChangedError extends Error {}

/**
 * Record a person's review of a mapping, or take one back, under whoever is
 * signed in. The review is of a version: the mapping is read again first, and
 * where it is no longer the version the reader had on screen nothing is
 * recorded, since they would be vouching for rules they did not read.
 */
export async function reviewMapping(
  graphId: string,
  mappingId: string,
  version: number,
  status: 'reviewed' | 'draft',
  note?: string
): Promise<void> {
  const stored = await clients.investor.getReportMapping(graphId, mappingId)
  if (!stored || stored.version !== version) throw new MappingChangedError()
  await clients.investor.reviewReportMapping(graphId, {
    mapping_id: mappingId,
    status,
    ...(note?.trim() ? { note: note.trim() } : {}),
  })
}

export interface CompanyChecks {
  company: Company
  /** Null when the report has no totals to check here, or the read failed. */
  result: InvestorCheckDispositions | null
  /** The read failed for this report; the others still show. */
  failed: boolean
}

/** Totals each company's received report states that do not foot. */
export function loadChecks(
  graphId: string,
  companies: Company[]
): Promise<CompanyChecks[]> {
  return Promise.all(
    companies.map((company) =>
      // A received report that is gone has no totals left to read.
      company.sourceMissing
        ? Promise.resolve({ company, result: null, failed: false })
        : clients.investor
            .getCheckDispositions(graphId, company.sourceReportId)
            .then((result) => ({ company, result, failed: false }))
            .catch(() => ({ company, result: null, failed: true }))
    )
  )
}
