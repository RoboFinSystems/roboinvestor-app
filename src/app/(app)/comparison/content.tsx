'use client'

/**
 * Companies standardized into one of the fund's frameworks, side by side.
 *
 * A view beside a chat: the framework, the mappings, the adjustments and the
 * judgements on failing totals are all made by asking, and this page reads
 * them back. The one thing it records is a mapping's review. While it is on
 * screen it reads again every few seconds, and at once when the window or the
 * tab comes back, so what was just said in a chat beside it shows without a
 * click.
 */

import DocsLink from '@/components/DocsLink'
import { ChecksList } from '@/components/standardization/ChecksList'
import { CompanyPicker } from '@/components/standardization/CompanyPicker'
import { ComparisonTable } from '@/components/standardization/ComparisonTable'
import { MappingSheet } from '@/components/standardization/MappingSheet'
import { Segmented } from '@/components/standardization/Segmented'
import { Trail } from '@/components/standardization/Trail'
import { useInvestorGraph } from '@/hooks/useInvestorGraph'
import type { Company, Comparison } from '@/lib/standardization/load'
import {
  loadComparison,
  loadReceivedFacts,
  YEARS_SHOWN,
} from '@/lib/standardization/load'
import type { FactNode } from '@/lib/standardization/model'
import { missingSources } from '@/lib/standardization/model'
import {
  EmptyState,
  LoadingState,
  PageHeader,
  PageLayout,
  useGraphContext,
} from '@robosystems/core'
import { Alert, Card } from '@robosystems/core/ui'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HiExclamationCircle, HiRefresh, HiTable } from 'react-icons/hi'

type View = 'comparison' | 'mappings' | 'checks'

/** The least time between two reads coming back to the page sets off. */
const REFOCUS_MS = 2_000
/** How often the page reads again while it is on screen. */
const WATCH_MS = 10_000
/** How often it looks at the clock: often enough that a read is never a tick late. */
const TICK_MS = 2_500
/** How long a read may take before a refresh stops waiting for it. */
const STALLED_MS = 60_000

export default function ComparisonContent() {
  const graphId = useInvestorGraph()?.graphId
  const graphsLoading = useGraphContext().state.isLoading

  // The framework and the companies picked live in the address, so a link is
  // the comparison. Nothing about a pick is saved on the graph.
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const frameworkId = params.get('framework')
  const companiesParam = params.get('companies') ?? ''
  const reportsParam = params.get('reports') ?? ''
  const setParams = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString())
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value)
        else next.delete(key)
      }
      const query = next.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      })
    },
    [params, pathname, router]
  )

  const [data, setData] = useState<Comparison | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [asOf, setAsOf] = useState<Date | null>(null)

  const [view, setView] = useState<View>('comparison')
  const [year, setYear] = useState(0)
  const [adjusted, setAdjusted] = useState(false)
  const [picked, setPicked] = useState<{ id: string; company: Company } | null>(
    null
  )
  // Received reports are large and read only when a trail reaches into one.
  const [received, setReceived] = useState<Record<string, FactNode>>({})
  const [trailLoading, setTrailLoading] = useState(false)
  const receivedReports = useRef(new Set<string>())

  const loadSeq = useRef(0)
  const lastLoad = useRef(0)
  const reading = useRef(false)
  // Whether the framework and companies now asked for have been shown.
  const settled = useRef(false)

  const load = useCallback(
    async (quiet: boolean) => {
      const seq = ++loadSeq.current
      if (!graphId) {
        reading.current = false
        setData(null)
        setIsLoading(graphsLoading)
        return
      }
      if (!quiet) {
        settled.current = false
        setIsLoading(true)
      }
      reading.current = true
      lastLoad.current = Date.now()
      try {
        const result = await loadComparison(
          graphId,
          frameworkId,
          companiesParam ? companiesParam.split(',') : null,
          reportsParam ? reportsParam.split(',') : null
        )
        if (seq !== loadSeq.current) return
        settled.current = true
        setData(result)
        setError(null)
        setAsOf(new Date())
      } catch (err) {
        if (seq !== loadSeq.current) return
        console.error('Error loading the comparison:', err)
        // A quiet read that fails leaves what is on screen in place. With
        // nothing on screen yet there is nothing to leave, so it says so.
        if (!settled.current) {
          setData(null)
          setError('Could not load the comparison. Please try again.')
        }
      } finally {
        if (seq === loadSeq.current) {
          reading.current = false
          lastLoad.current = Date.now()
          setIsLoading(false)
        }
      }
    },
    [graphId, graphsLoading, frameworkId, companiesParam, reportsParam]
  )

  useEffect(() => {
    setPicked(null)
    setReceived({})
    receivedReports.current = new Set()
    void load(false)
  }, [load])

  useEffect(() => {
    // Coming back to the window or the tab reads at once; a page left on
    // screen beside a chat reads on a timer. A hidden tab reads nothing, and
    // a read under way is left to finish: starting over at every tick would
    // mean one slower than the timer never shows.
    const readAgain = (after: number) => {
      const wait = reading.current ? STALLED_MS : after
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastLoad.current >= wait
      )
        void load(true)
    }
    const onReturn = () => readAgain(REFOCUS_MS)
    const watch = window.setInterval(() => readAgain(WATCH_MS), TICK_MS)
    window.addEventListener('focus', onReturn)
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      window.clearInterval(watch)
      window.removeEventListener('focus', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [load])

  const facts = useMemo(
    () => ({ ...received, ...(data?.facts ?? {}) }),
    [received, data]
  )

  // A column shows the company's newest report unless the address names
  // another; choosing the newest again takes the company out of the address.
  const showReport = useCallback(
    (company: Company, reportId: string) => {
      const own = new Set(company.reports.map((r) => r.reportId))
      const kept = (reportsParam ? reportsParam.split(',') : []).filter(
        (id) => !own.has(id)
      )
      if (reportId !== company.reports[0]?.reportId) kept.push(reportId)
      setParams({ reports: kept.join(',') || null })
    },
    [reportsParam, setParams]
  )

  const pick = useCallback(
    (id: string, company: Company) => {
      setPicked({ id, company })
      if (!graphId || !data || company.sourceMissing) return
      const reportId = company.sourceReportId
      if (receivedReports.current.has(reportId)) return
      if (!missingSources(data.facts, id).length) return
      receivedReports.current.add(reportId)
      setTrailLoading(true)
      loadReceivedFacts(graphId, reportId)
        .then((more) => setReceived((held) => ({ ...held, ...more })))
        .catch((err) => {
          receivedReports.current.delete(reportId)
          console.error('Error loading the received report:', err)
        })
        .finally(() => setTrailLoading(false))
    },
    [graphId, data]
  )

  const header = (
    <PageHeader
      icon={HiTable}
      title="Comparison"
      subtitle={
        <>
          {data?.framework
            ? `Companies standardized into ${data.framework.name}.`
            : 'Companies standardized into one of your frameworks.'}{' '}
          <DocsLink href="/docs/your-own-framework" />
        </>
      }
    />
  )

  if (isLoading) {
    return (
      <PageLayout>
        {header}
        <LoadingState />
      </PageLayout>
    )
  }

  const companies = data?.companies ?? []
  const years = Math.max(0, ...companies.map((c) => c.column.periods.length))
  const anyAdjusted = companies.some((c) => c.column.adjustmentCount > 0)
  const unread = data?.unread ?? []
  const adjustmentsUnread = companies.filter((c) => c.adjustmentsUnread.length)
  // A pick or a reload can leave fewer years than the one that was showing.
  const shownYear = Math.min(year, Math.max(0, years - 1))
  const yearAdjusted = companies.some(
    (c) => c.column.adjusted[c.column.periods[shownYear] ?? '']
  )
  const yearUnread = companies.some((c) =>
    c.adjustmentsUnread.includes(c.column.periods[shownYear] ?? '')
  )

  return (
    <PageLayout variant="full-width">
      {header}

      {error && (
        <Alert color="failure" icon={HiExclamationCircle}>
          {error}
        </Alert>
      )}

      {!error && !graphId && (
        <EmptyState
          icon={HiTable}
          title="No investor graph selected"
          description="Choose an investor graph to see its comparison."
        />
      )}

      {unread.length > 0 && (
        <Alert color="warning" icon={HiExclamationCircle}>
          Could not read {unread.join(', ')}. Refresh to try again.
        </Alert>
      )}

      {adjustmentsUnread.length > 0 && (
        <Alert color="warning" icon={HiExclamationCircle}>
          Could not read the adjustments for{' '}
          {adjustmentsUnread
            .map(
              (c) =>
                `${c.name} (${c.adjustmentsUnread.map((p) => p.slice(0, 10)).join(', ')})`
            )
            .join(', ')}
          . Reported values are shown there until they can be read.
        </Alert>
      )}

      {!error && data && !data.framework && (
        <EmptyState
          icon={HiTable}
          title="No framework yet"
          description={
            'A framework is the set of statements and measures you read every ' +
            'company in. Define one in a chat with this graph, map a company ' +
            "into it and standardize the company's report; the result shows here."
          }
        />
      )}

      {!error &&
        data?.framework &&
        companies.length === 0 &&
        unread.length === 0 && (
          <EmptyState
            icon={HiTable}
            title="No company standardized yet"
            description={`${data.framework.name} has no standardized report. Map a company's received report into it in a chat, then standardize the report.`}
          />
        )}

      {data?.framework && companies.length > 0 && graphId && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented
              label="View"
              value={view}
              onChange={setView}
              options={[
                { value: 'comparison', label: 'Comparison' },
                { value: 'mappings', label: 'Mappings' },
                { value: 'checks', label: 'Checks' },
              ]}
            />
            {data.frameworks.length > 1 && (
              <label className="text-sm text-gray-600 dark:text-gray-300">
                <span className="sr-only">Framework</span>
                <select
                  value={data.framework.id}
                  onChange={(e) =>
                    // Another framework has its own companies.
                    setParams({
                      framework: e.target.value,
                      companies: null,
                      reports: null,
                    })
                  }
                  className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-800"
                >
                  {data.frameworks.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {data.available.length > 1 && (
              <CompanyPicker
                available={data.available}
                selected={companies.map((c) => c.entityId)}
                onApply={(ids) => setParams({ companies: ids.join(',') })}
              />
            )}
            <span className="flex-1" />
            {view === 'comparison' && years > 1 && (
              <Segmented
                label="Year"
                value={String(shownYear)}
                onChange={(v) => {
                  setYear(Number(v))
                  setPicked(null)
                }}
                options={['Latest year', 'Year before', 'Two before']
                  .slice(0, Math.min(years, YEARS_SHOWN))
                  .map((label, i) => ({ value: String(i), label }))}
              />
            )}
            {view === 'comparison' && (anyAdjusted || adjusted) && (
              <Segmented
                label="Values"
                value={adjusted ? 'adjusted' : 'reported'}
                onChange={(v) => {
                  setAdjusted(v === 'adjusted')
                  setPicked(null)
                }}
                options={[
                  { value: 'reported', label: 'Reported' },
                  { value: 'adjusted', label: 'Adjusted' },
                ]}
              />
            )}
            <button
              type="button"
              onClick={() => void load(true)}
              className="text-primary-500 hover:text-primary-400 inline-flex items-center gap-1 text-sm"
            >
              <HiRefresh className="h-4 w-4" />
              {asOf ? `as of ${asOf.toLocaleTimeString('en-US')}` : 'Refresh'}
            </button>
          </div>

          {view === 'comparison' && (
            <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(20rem,1fr)]">
              <Card>
                <ComparisonTable
                  rows={data.rows}
                  companies={companies}
                  facts={facts}
                  year={shownYear}
                  adjusted={adjusted}
                  pickedId={picked?.id ?? null}
                  onPick={pick}
                  onReport={showReport}
                />
                {adjusted && (
                  <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
                    Adjusted values are marked *. An adjustment is a record of
                    its own: nothing reported or standardized is changed.
                    {!yearAdjusted &&
                      !yearUnread &&
                      ' None is recorded on this year, so it shows as reported.'}
                  </p>
                )}
              </Card>
              <div className="xl:sticky xl:top-4">
                <Card>
                  <Trail
                    graphId={graphId}
                    facts={facts}
                    rootId={picked?.id ?? null}
                    company={picked?.company ?? null}
                    loading={trailLoading}
                  />
                </Card>
              </div>
            </div>
          )}

          {view === 'mappings' && (
            <Card>
              <MappingSheet
                graphId={graphId}
                companies={companies}
                onReviewed={() => void load(true)}
              />
            </Card>
          )}

          {view === 'checks' && (
            <Card>
              <h2 className="mb-1 text-xs font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400">
                Totals that do not foot in a report as received
              </h2>
              <ChecksList graphId={graphId} companies={companies} />
            </Card>
          )}
        </>
      )}
    </PageLayout>
  )
}
