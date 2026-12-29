'use client'

/**
 * Viewer for a report a portfolio company shared with this fund.
 *
 * Renders the **holon** — the report as scene/boundary/projection named graphs
 * — rather than re-deriving a view from the copied rows. The share carries the
 * issuer's own published artifact into this graph's bundle prefix, so what the
 * fund reads is the publication the issuer actually made, byte for byte.
 *
 * That is also why this needs no RoboLedger: a holon is self-contained.
 * `parseJsonld` normalizes it and the shared `<ReportView>` reconstructs the
 * statement tables, exactly as the SEC filing viewer does from its own adapter.
 *
 * The bundle is fetched through the same-origin `/api/reports/holon` proxy —
 * the presigned S3 URL is an attachment from a bucket with no CORS, so a direct
 * browser fetch is blocked. The proxy requires the session bearer token.
 */

import { PagePlace } from '@/components/evidence/PagePlace'
import { useInvestorGraph } from '@/hooks/useInvestorGraph'
import { parsePlace, placeFileName, placeHref } from '@/lib/evidence/place'
import {
  reportAnchorNote,
  reportExampleQuestions,
  reportFocus,
} from '@/lib/reports/chat'
import { findStandardized } from '@/lib/standardization/load'
import type { Report } from '@robosystems/client/clients'
import {
  clients,
  getValidToken,
  PageHeader,
  PageLayout,
  ReportChat,
  useGraphContext,
} from '@robosystems/core'
import { Alert, Card, Spinner } from '@robosystems/core/ui'
import type { Fact, NormalizedReport } from '@robosystems/report-components'
import {
  reportSections,
  ReportView,
  sliceReportSection,
} from '@robosystems/report-components'
import { parseJsonld } from '@robosystems/report-components/adapters'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  HiDocumentReport,
  HiExclamationCircle,
  HiShare,
  HiTable,
  HiUpload,
} from 'react-icons/hi'

const formatDate = (value: string | null | undefined): string | null => {
  if (!value) return null
  const date = new Date(value.includes('T') ? value : `${value}T00:00:00`)
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
}

export default function ReceivedReportContent({
  reportId,
}: {
  reportId: string
}) {
  // The graph the Reports list read from. The raw selection can be a shared
  // repository, where this fund's reports do not exist.
  const graphId = useInvestorGraph()?.graphId
  const graphsLoading = useGraphContext().state.isLoading

  const [meta, setMeta] = useState<Report | null>(null)
  const [report, setReport] = useState<NormalizedReport | null>(null)
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(
    null
  )
  // A report this fund made by standardizing one it received has no bundle
  // to render; it is read in the comparison. Holds the address to send to.
  const [comparisonHref, setComparisonHref] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const sections = useMemo(
    () => (report ? reportSections(report) : []),
    [report]
  )

  const activeSlice = useMemo(() => {
    if (!report) return null
    if (!selectedSectionId) return report
    return sliceReportSection(report, selectedSectionId)
  }, [report, selectedSectionId])

  useEffect(() => {
    if (report) setSelectedSectionId(reportSections(report)[0]?.id ?? null)
  }, [report])

  // The documents this report's values were read from, by how many values each
  // gave: named at the top, so the reader knows a value can show its page.
  const sourceDocuments = useMemo(() => {
    const found = new Map<
      string,
      { id: string; name: string; href: string | null; values: number }
    >()
    for (const fact of report?.facts ?? []) {
      const place = parsePlace(fact.provenance?.source)
      if (!place) continue
      const held = found.get(place.document)
      if (held) held.values += 1
      else
        found.set(place.document, {
          id: place.document,
          name: placeFileName(place),
          href: placeHref({ ...place, page: 1 }),
          values: 1,
        })
    }
    return [...found.values()].sort((a, b) => b.values - a.values)
  }, [report])

  // A value read from a document names its page, and often the box around it:
  // the inspector draws that page from the copy of the document stored here.
  const renderEvidence = useCallback(
    (fact: Fact) => {
      const place = parsePlace(fact.provenance?.source)
      return graphId && place ? (
        <PagePlace graphId={graphId} place={place} />
      ) : null
    },
    [graphId]
  )

  // Each load gets a sequence number; a load that is no longer the latest (the
  // graph or report changed underneath it) drops its results.
  const loadSeq = useRef(0)

  const load = useCallback(async () => {
    const seq = ++loadSeq.current
    const stale = () => seq !== loadSeq.current
    // Nothing from the previous graph or report may stay on screen, or anchor
    // the chat, while this one loads.
    setReport(null)
    setMeta(null)
    setComparisonHref(null)
    setSelectedSectionId(null)
    if (!graphId) {
      // Once the graphs have loaded, no RoboInvestor graph means there is
      // nowhere this report could be; say so rather than spin.
      if (graphsLoading) {
        setError(null)
        setIsLoading(true)
      } else {
        setError('This report is no longer available.')
        setIsLoading(false)
      }
      return
    }
    setIsLoading(true)
    setError(null)
    try {
      // Metadata first: it drives the header, and it is also how a report that
      // was revoked after the link to this page was made surfaces as a clean
      // miss (the read answers null). This report alone, by its id: the list
      // carries every report the graph holds, and a fund's graph holds many.
      const found = await clients.ledger.getReport(graphId, reportId)
      if (stale()) return
      setMeta(found)
      if (!found) {
        setError('This report is no longer available.')
        return
      }

      // Only a report loaded as a file can have been made by standardization.
      const made =
        found.origin === 'uploaded'
          ? (await findStandardized(graphId)).get(reportId)
          : undefined
      if (stale()) return
      if (made) {
        const query = new URLSearchParams()
        if (made.targetTaxonomyId) query.set('framework', made.targetTaxonomyId)
        if (made.entityId) query.set('companies', made.entityId)
        setComparisonHref(`/comparison?${query.toString()}`)
        return
      }

      const resp = await clients.ledger.getReportDownloadUrl(
        graphId,
        reportId,
        {
          format: 'HOLON_JSONLD',
        }
      )
      if (stale()) return
      if (!resp) {
        setError('This report has no published bundle to render.')
        return
      }

      // The proxy only answers a caller that presents its session token.
      const token = await getValidToken()
      const proxied = await fetch('/api/reports/holon', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ url: resp.downloadUrl }),
      })
      if (!proxied.ok) {
        const detail = (await proxied.json().catch(() => null)) as {
          error?: string
        } | null
        throw new Error(detail?.error ?? `Proxy returned ${proxied.status}`)
      }

      const parsed = await parseJsonld(await proxied.text())
      if (stale()) return
      if (!parsed.informationBlocks.length) {
        setError('No statements found in this report.')
        return
      }
      setReport(parsed)
    } catch (err) {
      if (stale()) return
      setError(
        `Could not load this report: ${
          err instanceof Error ? err.message : String(err)
        }`
      )
    } finally {
      if (!stale()) setIsLoading(false)
    }
  }, [graphId, graphsLoading, reportId])

  useEffect(() => {
    void load()
  }, [load])

  const uploaded = meta?.origin === 'uploaded' && !comparisonHref
  const received = formatDate(
    meta?.sharedAt ?? (uploaded ? meta?.createdAt : null)
  )
  const provenance = meta?.entityName
    ? `${meta.entityName} ${uploaded ? 'sent' : 'shared'}`
    : 'you received'

  return (
    <PageLayout>
      <PageHeader
        icon={HiDocumentReport}
        title={meta?.name ?? 'Report'}
        subtitle={
          meta
            ? [meta.entityName, formatDate(meta.periodEnd)]
                .filter(Boolean)
                .join(' — ')
            : undefined
        }
      />

      {(meta?.sourceGraphId || uploaded) && (
        <Card>
          <span className="text-primary-500 flex items-center gap-1 text-sm">
            {uploaded ? (
              <HiUpload className="h-4 w-4 shrink-0" />
            ) : (
              <HiShare className="h-4 w-4 shrink-0" />
            )}
            {uploaded ? 'Report loaded from a file' : 'Shared report'}
            {meta.entityName ? ` from ${meta.entityName}` : ''}
            {received ? ` — received ${received}` : ''}
          </span>
          {sourceDocuments.map((document) => (
            <p
              key={document.id}
              className="mt-2 text-sm text-gray-700 dark:text-gray-300"
            >
              {document.values} {document.values === 1 ? 'value' : 'values'}{' '}
              read from{' '}
              {document.href ? (
                <a
                  href={document.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary-500 hover:text-primary-400 font-medium break-all underline"
                >
                  {document.name}
                </a>
              ) : (
                <span className="font-medium break-all">{document.name}</span>
              )}
              . Click a value in a statement to see where on the page it was
              read.
            </p>
          ))}
        </Card>
      )}

      {comparisonHref && (
        <Card>
          <p className="flex flex-wrap items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
            <HiTable className="text-primary-500 h-4 w-4 shrink-0" />
            This report was made here, by standardizing a report
            {meta?.entityName ? ` ${meta.entityName} sent` : ' you received'}
            {' into one of your frameworks. It is read in the comparison.'}
            <Link
              href={comparisonHref}
              className="text-primary-500 hover:text-primary-400 font-medium"
            >
              Open the comparison
            </Link>
          </p>
        </Card>
      )}

      {error && (
        <Alert color="failure" icon={HiExclamationCircle}>
          {error}
        </Alert>
      )}

      {isLoading && (
        <Card>
          <div className="flex items-center justify-center gap-3 py-12">
            <Spinner size="lg" />
            <span className="text-gray-500 dark:text-gray-400">
              Loading report…
            </span>
          </div>
        </Card>
      )}

      {/* Ask about this report: the operator on this fund's graph, anchored on
          the received report by its identifier and period. The share copies
          the issuer's facts into this graph, so the operator answers from the
          same numbers the page renders. It spends this graph's credits; the
          report itself stays free to read. Keyed per report so a different
          report starts a fresh thread. */}
      {graphId && meta && (
        <ReportChat
          key={reportId}
          graphId={graphId}
          title="Ask about this report"
          hint="Answers from this graph. Uses credits."
          anchorNote={reportAnchorNote({
            reportId,
            name: meta.name,
            entityName: meta.entityName,
            periodStart: meta.periodStart,
            periodEnd: meta.periodEnd,
          })}
          focus={reportFocus({
            reportId,
            name: meta.name,
            entityName: meta.entityName,
            periodStart: meta.periodStart,
            periodEnd: meta.periodEnd,
          })}
          intro={`Ask anything about ${meta.name}. The operator reads this graph — the report ${provenance} and its periods — and answers from the numbers.`}
          examples={reportExampleQuestions({ reportId, name: meta.name })}
          placeholder="Ask about this report…"
        />
      )}

      {report && (
        <div className="flex flex-col gap-4 lg:flex-row">
          {sections.length > 1 && (
            <aside className="lg:w-64 lg:shrink-0">
              <nav className="flex flex-col gap-1 lg:sticky lg:top-4">
                {sections.map((section) => {
                  const active = section.id === selectedSectionId
                  return (
                    <button
                      key={section.id}
                      type="button"
                      onClick={() => setSelectedSectionId(section.id)}
                      aria-current={active}
                      className={`rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                        active
                          ? 'bg-primary-500 font-medium text-white'
                          : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
                      }`}
                    >
                      {section.title}
                    </button>
                  )
                })}
              </nav>
            </aside>
          )}
          <div className="rs-report-scope min-w-0 flex-1">
            {activeSlice && (
              <ReportView
                report={activeSlice}
                renderEvidence={renderEvidence}
              />
            )}
          </div>
        </div>
      )}
    </PageLayout>
  )
}
