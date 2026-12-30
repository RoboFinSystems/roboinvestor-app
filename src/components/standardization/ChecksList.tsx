'use client'

import type { Company, CompanyChecks } from '@/lib/standardization/load'
import { loadChecks } from '@/lib/standardization/load'
import { shortName } from '@/lib/standardization/model'
import { Alert, Spinner } from '@robosystems/core/ui'
import { useEffect, useRef, useState } from 'react'

const words = (qname: string): string =>
  (qname.split(':').pop() ?? qname).replace(/([a-z])([A-Z])/g, '$1 $2')

/**
 * A difference as it reads: millions for a large amount, in full below that,
 * and points for a rate. The read carries no unit, so only a value under 1 is
 * taken for a rate; from there up the number stands as it is.
 */
function difference(value: unknown): string {
  if (typeof value !== 'number') return ''
  const size = Math.abs(value)
  if (size >= 1e6) return `${Math.round(value / 1e6).toLocaleString('en-US')}m`
  if (size >= 1)
    return value.toLocaleString('en-US', {
      maximumFractionDigits: size >= 1e3 ? 0 : 2,
    })
  return `${(value * 100).toFixed(1)} pts`
}

const day = (value: string | null | undefined): string =>
  value ? value.slice(0, 10) : ''

/**
 * Totals a received report states that do not foot, each with the judgement
 * recorded on it. A disposition changes no number: the total still fails, and
 * reads as looked at. Recording and accepting one happen in a chat.
 */
export function ChecksList({
  graphId,
  companies,
}: {
  graphId: string
  companies: Company[]
}) {
  // The reports the list is about. The page hands over a new array at every
  // refresh; the same reports read again keep their list up meanwhile, and
  // another set's list never shows in its place.
  const about = [graphId, ...companies.map((c) => c.sourceReportId)].join(' ')
  const [held, setHeld] = useState<{
    about: string
    checks: CompanyChecks[]
  } | null>(null)
  const asked = useRef(0)
  const answered = useRef(0)

  useEffect(() => {
    const read = ++asked.current
    void loadChecks(graphId, companies).then((checks) => {
      // Only an older answer is dropped. Dropping any that a refresh overtook
      // would leave a read slower than the refresh never shown.
      if (read < answered.current) return
      answered.current = read
      setHeld({ about, checks })
    })
  }, [graphId, companies, about])

  const checks = held?.about === about ? held.checks : null

  if (!checks) {
    return (
      <div className="flex items-center gap-3 py-8">
        <Spinner />
        <span className="text-sm text-gray-500 dark:text-gray-400">
          Loading checks…
        </span>
      </div>
    )
  }

  const unread = checks.filter((c) => c.failed)
  const failing = checks.flatMap(({ company, result }) =>
    (result?.checks ?? []).map((check) => ({ company, check }))
  )

  return (
    <div className="flex flex-col gap-3">
      {unread.length > 0 && (
        <Alert color="warning">
          Checks could not be read for{' '}
          {unread.map((c) => shortName(c.company.name)).join(', ')}.
        </Alert>
      )}
      {failing.length === 0 && unread.length < checks.length && (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Every total these reports state foots.
        </p>
      )}
      <ul className="divide-y divide-gray-200 dark:divide-gray-700">
        {failing.map(({ company, check }) => {
          const disposition = check.disposition
          const accepted = !!disposition?.acceptedBy
          const state = !check.holds
            ? {
                text: 'open',
                tone: 'border-red-300 text-red-700 dark:border-red-700 dark:text-red-400',
              }
            : accepted
              ? {
                  text: 'accepted',
                  tone: 'border-green-300 text-green-700 dark:border-green-700 dark:text-green-400',
                }
              : {
                  text: 'drafted, awaiting acceptance',
                  tone: 'border-amber-300 text-amber-700 dark:border-amber-700 dark:text-amber-400',
                }
          const category = (disposition?.category ?? '').replace(/_/g, ' ')
          const differences = Object.entries(
            (check.differences ?? {}) as Record<string, unknown>
          )
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([end, value]) => `${end.slice(0, 4)}: ${difference(value)}`)
            .join(' · ')
          return (
            <li
              key={`${company.entityId}-${check.calcGroup}-${check.total}`}
              className="py-3 text-sm"
            >
              <p className="text-gray-900 dark:text-gray-100">
                <span className="font-semibold">
                  {shortName(company.name)} · {words(check.total ?? '')}
                </span>{' '}
                <span
                  className={`rounded-full border px-1.5 text-[11px] whitespace-nowrap ${state.tone}`}
                >
                  {state.text}
                  {check.holds && category ? ` · ${category}` : ''}
                </span>
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {(check.section ?? '').split(': ').slice(1).join(': ') ||
                  check.section}
                {differences ? ` · off by ${differences}` : ''}
              </p>
              {disposition?.reason && (
                <>
                  <p className="mt-1 text-gray-700 dark:text-gray-300">
                    {disposition.reason}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {disposition.suggestedBy === 'ai'
                      ? 'drafted by an AI operator'
                      : 'recorded'}{' '}
                    on {day(disposition.createdAt)}
                    {accepted
                      ? ` · accepted on ${day(disposition.acceptedAt)}`
                      : ''}
                    {!check.holds
                      ? ' · the difference has changed since; it needs another look'
                      : ''}
                  </p>
                </>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
