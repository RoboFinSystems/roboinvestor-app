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
import type { ReportListItem } from '@robosystems/client/ledger'
import { clients } from '@robosystems/core'
import type { BlockLike, CompanyColumn, FactNode, FrameworkRow } from './model'
import {
  applyAdjusted,
  frameworkRows,
  indexReceived,
  indexStandardized,
  itemTypesOf,
} from './model'

export interface Company {
  entityId: string
  name: string
  /** The standardized report: the company in the framework's names. */
  reportId: string
  /** The report as the company sent it. */
  sourceReportId: string
  sourceReportName: string | null
  mappingId: string
  mappingVersion: number
  mappingReviewed: boolean
  /** Checks of the newest period: how many held, of how many. */
  checks: [number, number]
  /** Values on the face of the received statements that no framework line takes. */
  left: InvestorStandardization['left']
  column: CompanyColumn
}

/** The most companies shown side by side; past this a table stops reading. */
export const MAX_COMPANIES = 8

export interface Comparison {
  frameworks: InvestorFramework[]
  framework: InvestorFramework | null
  rows: FrameworkRow[]
  /** Every company standardized into the framework, by name: what can be picked. */
  available: Array<{ entityId: string; name: string }>
  /** The companies picked, and only these are read. */
  companies: Company[]
  facts: Record<string, FactNode>
}

/**
 * Which of these reports were made by standardization, by report id.
 *
 * No read lists a framework's standardized reports yet, so each received
 * report is asked. A report that was not standardized answers null; a server
 * that predates the read answers with an error, which reads as "none".
 */
export async function findStandardized(
  graphId: string,
  reports: ReportListItem[]
): Promise<Map<string, InvestorStandardization>> {
  const candidates = reports.filter((r) => r.origin === 'uploaded')
  const answers = await Promise.all(
    candidates.map((r) =>
      clients.investor.getStandardization(graphId, r.id).catch(() => null)
    )
  )
  const found = new Map<string, InvestorStandardization>()
  answers.forEach((answer, i) => {
    if (answer) found.set(candidates[i].id, answer)
  })
  return found
}

/** A standardization record that names everything the comparison follows. */
type Made = InvestorStandardization & {
  reportId: string
  entityId: string
  sourceReportId: string
  mappingId: string
  mappingVersion: number
  targetTaxonomyId: string
}

const isMade = (record: InvestorStandardization): record is Made =>
  !!record.reportId &&
  !!record.entityId &&
  !!record.sourceReportId &&
  !!record.mappingId &&
  !!record.targetTaxonomyId &&
  record.mappingVersion != null

/** One standardized report per company: the one stating the newest period. */
function newestPerCompany(records: Made[]): Made[] {
  const newest = new Map<string, Made>()
  for (const record of records) {
    const held = newest.get(record.entityId)
    if (!held || String(record.periodEnd) > String(held.periodEnd))
      newest.set(record.entityId, record)
  }
  return [...newest.values()]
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
 */
export async function loadComparison(
  graphId: string,
  frameworkId?: string | null,
  entityIds?: string[] | null
): Promise<Comparison> {
  const [list, reports] = await Promise.all([
    clients.investor.listFrameworks(graphId),
    clients.ledger.listReports(graphId),
  ])
  const frameworks = list?.frameworks ?? []
  const empty: Comparison = {
    frameworks,
    framework: null,
    rows: [],
    available: [],
    companies: [],
    facts: {},
  }
  if (!frameworks.length) return empty

  const reportList = reports ?? []
  const standardized = await findStandardized(graphId, reportList)
  const records = [...standardized.values()].filter(isMade)
  // The framework asked for; otherwise the first one anything was made in.
  const framework =
    frameworks.find((f) => f.id === frameworkId) ??
    frameworks.find((f) => records.some((r) => r.targetTaxonomyId === f.id)) ??
    frameworks[0]
  const metricIds = framework.metricBlocks.map((b) => b.id)
  const names = new Map(reportList.map((r) => [r.id, r]))
  const made = newestPerCompany(
    records.filter((r) => r.targetTaxonomyId === framework.id)
  )
  const available = made
    .map((r) => ({
      entityId: r.entityId,
      name: names.get(r.reportId)?.entityName ?? r.entityId,
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const asked = new Set(entityIds ?? [])
  const picked = available.filter((c) => asked.has(c.entityId))
  const shown = new Set(
    (picked.length ? picked : available)
      .slice(0, MAX_COMPANIES)
      .map((c) => c.entityId)
  )
  const chosen = made.filter((r) => shown.has(r.entityId))

  const [statements, metrics, loaded] = await Promise.all([
    blocks(
      graphId,
      framework.statements.map((s) => s.id)
    ),
    blocks(graphId, metricIds),
    Promise.all(
      chosen.map(async (record) => {
        const [pkg, own, adjusted] = await Promise.all([
          clients.ledger.getReportPackage(graphId, record.reportId),
          blocks(graphId, metricIds, record.entityId),
          // A company with no adjustments has no adjusted view to read.
          clients.investor
            .getAdjustedReport(graphId, record.reportId)
            .catch(() => null),
        ])
        return { record, pkg, own, adjusted }
      })
    ),
  ])

  const facts: Record<string, FactNode> = {}
  const itemTypes: Record<string, string | null> = {}
  const companies: Company[] = []
  for (const { record, pkg, own, adjusted } of loaded) {
    if (!pkg) continue
    const indexed = indexStandardized(pkg, own)
    if (adjusted) applyAdjusted(indexed.column, indexed.facts, adjusted)
    Object.assign(facts, indexed.facts)
    own.forEach((block) => Object.assign(itemTypes, itemTypesOf(block)))
    const report = names.get(record.reportId)
    companies.push({
      entityId: record.entityId,
      name: report?.entityName ?? record.entityId,
      reportId: record.reportId,
      sourceReportId: record.sourceReportId,
      sourceReportName: names.get(record.sourceReportId)?.name ?? null,
      mappingId: record.mappingId,
      mappingVersion: record.mappingVersion,
      mappingReviewed: record.mappingStatus === 'reviewed',
      checks: [record.checks.filter((c) => c.ok).length, record.checks.length],
      left: record.left,
      column: indexed.column,
    })
  }
  companies.sort((a, b) => a.name.localeCompare(b.name))
  return {
    frameworks,
    framework,
    rows: frameworkRows(statements, metrics, itemTypes),
    available,
    companies,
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

/** A company's mapping with its values and checks against the received report. */
export function loadMapping(
  graphId: string,
  company: Pick<Company, 'mappingId' | 'sourceReportId'>
): Promise<InvestorReportMapping | null> {
  return clients.investor.getReportMapping(graphId, company.mappingId, {
    reportId: company.sourceReportId,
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
      clients.investor
        .getCheckDispositions(graphId, company.sourceReportId)
        .then((result) => ({ company, result, failed: false }))
        .catch(() => ({ company, result: null, failed: true }))
    )
  )
}
