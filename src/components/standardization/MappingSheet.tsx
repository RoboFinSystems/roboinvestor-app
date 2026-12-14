'use client'

import type { Company } from '@/lib/standardization/load'
import {
  loadMapping,
  MappingChangedError,
  reviewMapping,
} from '@/lib/standardization/load'
import {
  formatMillions,
  groupRules,
  shortName,
  valueAt,
} from '@/lib/standardization/model'
import type { InvestorReportMapping } from '@robosystems/client/investor'
import { Alert, Button, Spinner, TextInput } from '@robosystems/core/ui'
import { useEffect, useRef, useState } from 'react'
import { Segmented } from './Segmented'

type Rule = InvestorReportMapping['rules'][number]

const local = (qname: string): string => qname.split(':').pop() ?? qname

function reasonOf(rule: Rule): string | null {
  if (rule.note) return rule.note
  if (rule.absent === 'none') return 'Marked: the company has none.'
  if (rule.absent === 'elsewhere')
    return 'Marked: stated somewhere not read yet (a note).'
  if (rule.remainder)
    return `A remainder: ${local(rule.remainder.reported)} less the other lines of ${local(rule.remainder.of)}.`
  return null
}

function RuleRows({ rule, periods }: { rule: Rule; periods: string[] }) {
  const total = rule.kind === 'total'
  const made = total
    ? '  =  ' +
      (rule.computedFrom ?? [])
        .map((f) => `${f.weight < 0 ? '−' : '+'} ${local(f.element)}`)
        .join(' ')
        .replace(/^\+ /, '')
    : ''
  const reason = total ? null : reasonOf(rule)
  return (
    <>
      <tr
        className={`border-t border-gray-200 font-semibold dark:border-gray-700 ${
          total ? 'bg-gray-50 dark:bg-gray-900/40' : ''
        }`}
      >
        <th
          scope="row"
          className="px-2 py-1 text-left text-gray-900 dark:text-gray-100"
        >
          {rule.name}
          {made}
        </th>
        {periods.map((p) => (
          <td
            key={p}
            className="px-2 py-1 text-right text-gray-900 dark:text-gray-100"
          >
            {formatMillions(valueAt(rule.values, p))}
          </td>
        ))}
      </tr>
      {rule.terms.map((term, i) => (
        <tr
          key={`${term.element}-${i}`}
          className="text-gray-500 dark:text-gray-400"
        >
          <th scope="row" className="py-0.5 pr-2 pl-7 text-left font-normal">
            {term.weight < 0 ? '− ' : '+ '}
            {term.name}
            <code className="ml-2 text-[11px] text-gray-400 dark:text-gray-500">
              {term.element}
            </code>
          </th>
          {periods.map((p) => (
            <td key={p} className="px-2 py-0.5 text-right">
              {formatMillions(valueAt(term.values, p))}
            </td>
          ))}
        </tr>
      ))}
      {reason && (
        <tr>
          <th
            colSpan={periods.length + 1}
            className="pr-2 pb-1.5 pl-7 text-left text-xs font-normal text-amber-700 dark:text-amber-400"
          >
            {reason}
          </th>
        </tr>
      )}
    </>
  )
}

function SectionHead({
  title,
  hint,
  span,
}: {
  title: string
  hint: string
  span: number
}) {
  return (
    <tr>
      <th
        colSpan={span}
        scope="colgroup"
        className="border-b-2 border-gray-900 px-2 pt-5 pb-1 text-left text-xs font-bold text-gray-900 dark:border-gray-100 dark:text-gray-100"
      >
        {title}
        <span className="ml-2 font-normal text-gray-500 dark:text-gray-400">
          {hint}
        </span>
      </th>
    </tr>
  )
}

/**
 * One company's mapping, in the order a reviewer decides, and the one thing a
 * reader does to it here: mark it reviewed, or take that back. The review is a
 * person's word that they read it, so it is their own click and not something
 * asked of a chat. Changing the mapping itself still happens in a chat.
 */
export function MappingSheet({
  graphId,
  companies,
  onReviewed,
}: {
  graphId: string
  companies: Company[]
  /** A review was recorded or taken back: what shows the mapping's state is stale. */
  onReviewed?: () => void
}) {
  const [entityId, setEntityId] = useState(companies[0]?.entityId ?? '')
  const [mapping, setMapping] = useState<InvestorReportMapping | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [note, setNote] = useState('')
  const [recording, setRecording] = useState(false)
  const [reviewError, setReviewError] = useState<string | null>(null)
  // Counts reviews recorded here, so the mapping is read again after each.
  const [reviews, setReviews] = useState(0)
  // The mapping the sheet is showing, or about to.
  const shown = useRef<string | null>(null)
  const company =
    companies.find((c) => c.entityId === entityId) ?? companies[0] ?? null

  const mappingId = company?.mappingId
  const sourceReportId = company?.sourceReportId ?? ''
  const sourceMissing = company?.sourceMissing ?? false
  useEffect(() => {
    if (!mappingId || (!sourceReportId && !sourceMissing)) return
    let cancelled = false
    setIsLoading(true)
    setError(null)
    // The same mapping read again (after a review) stays up while it is read;
    // another company's never shows under this one's name.
    if (shown.current !== mappingId) setMapping(null)
    shown.current = mappingId
    loadMapping(graphId, { mappingId, sourceReportId, sourceMissing })
      .then((result) => {
        if (cancelled) return
        if (!result) setError('This mapping is no longer available.')
        setMapping(result)
      })
      .catch(() => {
        if (!cancelled) setError('Could not load this mapping.')
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [graphId, mappingId, sourceReportId, sourceMissing, reviews])

  // Another company's mapping starts with nothing typed and nothing failed.
  useEffect(() => {
    setNote('')
    setReviewError(null)
  }, [mappingId])

  const record = async (status: 'reviewed' | 'draft') => {
    if (!mappingId || !mapping) return
    setRecording(true)
    setReviewError(null)
    try {
      await reviewMapping(graphId, mappingId, mapping.version, status, note)
      setNote('')
      setReviews((n) => n + 1)
      onReviewed?.()
    } catch (err) {
      if (err instanceof MappingChangedError) {
        // Show what is stored now, so the next click is on rules that were read.
        setReviewError(
          'This mapping was changed after it was shown here, so nothing was recorded. It has been read again: read it, then mark it.'
        )
        setReviews((n) => n + 1)
      } else
        setReviewError(
          status === 'reviewed'
            ? 'The review was not recorded. Try again.'
            : 'The review was not taken back. Try again.'
        )
    } finally {
      setRecording(false)
    }
  }

  if (!company) return null
  const periods = mapping?.periods ?? []
  const groups = groupRules(mapping?.rules ?? [])
  const left = company.left
    .filter((x) => !x.isTotal)
    .sort((a, b) => Math.abs(b.value ?? 0) - Math.abs(a.value ?? 0))
  const span = periods.length + 1

  return (
    <div className="flex flex-col gap-3">
      <Segmented
        label="Company"
        value={company.entityId}
        onChange={setEntityId}
        options={companies.map((c) => ({
          value: c.entityId,
          label: shortName(c.name),
        }))}
      />
      {error && <Alert color="failure">{error}</Alert>}
      {company.sourceMissing && (
        <Alert color="warning">
          The report {shortName(company.name)} sent was replaced or deleted
          after this was standardized. The mapping shows as its rules alone:
          there is no received report to run it against. Standardize the current
          report in a chat to bring the values back.
        </Alert>
      )}
      {isLoading && (
        <div className="flex items-center gap-3 py-8">
          <Spinner />
          <span className="text-sm text-gray-500 dark:text-gray-400">
            Loading mapping…
          </span>
        </div>
      )}
      {mapping && (
        <>
          <p className="text-sm text-gray-700 dark:text-gray-300">
            {company.name}
            {company.sourceReportName ? ` · ${company.sourceReportName}` : ''}
            {` · mapping v${mapping.version} · `}
            <span
              className={`font-semibold ${
                mapping.status === 'reviewed'
                  ? 'text-green-700 dark:text-green-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {mapping.status === 'reviewed'
                ? `reviewed on ${(mapping.reviewedAt ?? '').slice(0, 10)}`
                : `draft${
                    mapping.suggestedBy === 'ai' ? ' by an AI operator' : ''
                  }, not reviewed`}
            </span>
            {mapping.reviewNote ? ` · “${mapping.reviewNote}”` : ''}
            <span className="block text-xs text-gray-500 dark:text-gray-400">
              Checks held by year:{' '}
              {mapping.byPeriod
                .map(
                  (p) =>
                    `${String(p.periodEnd).slice(0, 4)}: ${
                      p.checks.filter((c) => c.ok).length
                    }/${p.checks.length}`
                )
                .join(' · ')}
            </span>
          </p>
          <div
            className="flex flex-wrap items-center gap-3 rounded-md border border-gray-200 px-3 py-2 dark:border-gray-700"
            aria-label="Review"
          >
            {mapping.status === 'reviewed' ? (
              <>
                <span className="text-sm text-gray-700 dark:text-gray-300">
                  Version {mapping.version} is marked reviewed. Changing the
                  mapping makes a new version, which starts as a draft.
                </span>
                <Button
                  size="xs"
                  color="gray"
                  disabled={recording}
                  onClick={() => void record('draft')}
                >
                  {recording ? 'Recording…' : 'Back to draft'}
                </Button>
              </>
            ) : (
              <>
                <span className="text-sm text-gray-700 dark:text-gray-300">
                  Read the rules below. Marking version {mapping.version}{' '}
                  reviewed records that you did, under your account, with the
                  time.
                </span>
                <TextInput
                  sizing="sm"
                  aria-label="A note for the record (optional)"
                  placeholder="A note for the record (optional)"
                  value={note}
                  maxLength={500}
                  onChange={(event) => setNote(event.target.value)}
                  className="min-w-56 flex-1"
                />
                <Button
                  size="xs"
                  disabled={recording || company.sourceMissing}
                  onClick={() => void record('reviewed')}
                >
                  {recording ? 'Recording…' : 'Mark reviewed'}
                </Button>
              </>
            )}
          </div>
          {reviewError && <Alert color="failure">{reviewError}</Alert>}
          {mapping.problems.length > 0 && (
            <Alert color="warning">{mapping.problems.join(' ')}</Alert>
          )}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm tabular-nums">
              <thead>
                <tr>
                  <th className="px-2 py-1 text-left font-normal text-gray-500 dark:text-gray-400">
                    Framework line, and the reported lines that fill it (in
                    millions
                    {company.column.currency
                      ? `, ${company.column.currency}`
                      : ''}
                    )
                  </th>
                  {periods.map((p) => (
                    <th
                      key={p}
                      scope="col"
                      className="px-2 py-1 text-right font-semibold whitespace-nowrap text-gray-900 dark:text-white"
                    >
                      to {p}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <SectionHead
                  span={span}
                  title={`1 · Decisions the mapping makes (${groups.judged.length})`}
                  hint="A framework line filled from several reported lines, or with a note, or marked as none or not read. Is each grouping right, and is each note true?"
                />
                {groups.judged.map((rule) => (
                  <RuleRows key={rule.target} rule={rule} periods={periods} />
                ))}
                <SectionHead
                  span={span}
                  title={`2 · On the face of the statements and not in the framework (${left.length})`}
                  hint="Newest year, largest first. Should any of these be feeding a framework line?"
                />
                {left.map((item) => (
                  <tr
                    key={item.element}
                    className="text-gray-500 dark:text-gray-400"
                  >
                    <th
                      scope="row"
                      className="py-0.5 pr-2 pl-7 text-left font-normal"
                    >
                      {item.name}
                      <code className="ml-2 text-[11px] text-gray-400 dark:text-gray-500">
                        {item.element}
                      </code>
                    </th>
                    <td className="px-2 py-0.5 text-right">
                      {formatMillions(item.value)}
                    </td>
                    {periods.slice(1).map((p) => (
                      <td key={p} />
                    ))}
                  </tr>
                ))}
                <SectionHead
                  span={span}
                  title={`3 · One reported line to one framework line (${groups.plain.length})`}
                  hint="Is it the right line? Usually yes at a glance."
                />
                {groups.plain.map((rule) => (
                  <RuleRows key={rule.target} rule={rule} periods={periods} />
                ))}
                <SectionHead
                  span={span}
                  title={`4 · Computed by the framework, never mapped (${groups.totals.length})`}
                  hint="Each ties to the total the company reported, or the check above fails."
                />
                {groups.totals.map((rule) => (
                  <RuleRows key={rule.target} rule={rule} periods={periods} />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
