'use client'

import type { Company } from '@/lib/standardization/load'
import type { FactNode, FrameworkRow } from '@/lib/standardization/model'
import { formatFact, shortName } from '@/lib/standardization/model'
import { Fragment } from 'react'

interface ComparisonTableProps {
  rows: FrameworkRow[]
  companies: Company[]
  facts: Record<string, FactNode>
  /** 0 is each company's newest period, 1 the one before, and so on. */
  year: number
  adjusted: boolean
  pickedId: string | null
  onPick: (factId: string, company: Company) => void
  /** Show another of a company's standardized reports in its column. */
  onReport?: (company: Company, reportId: string) => void
}

/**
 * Companies side by side in one framework. Each company is stated in its own
 * currency and its own fiscal year; a cell opens the trail of its number.
 */
export function ComparisonTable({
  rows,
  companies,
  facts,
  year,
  adjusted,
  pickedId,
  onPick,
  onReport,
}: ComparisonTableProps) {
  const cellFor = (row: FrameworkRow, company: Company) => {
    const period = company.column.periods[year]
    // Adjustments are recorded on the newest period; earlier ones are as reported.
    const moved =
      adjusted && year === 0 ? company.column.adjusted[row.qname] : undefined
    const id = moved ?? company.column.byPeriod[period ?? '']?.[row.qname]
    return { id, moved: !!moved, node: id ? facts[id] : undefined }
  }

  let section: string | null = null
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm tabular-nums">
        <thead>
          <tr className="align-bottom">
            <th className="px-2 py-1 text-left font-normal text-gray-500 dark:text-gray-400">
              In millions, each in its own currency
            </th>
            {companies.map((company) => {
              const period = company.column.periods[year]
              return (
                <th
                  key={company.entityId}
                  scope="col"
                  className="px-2 py-1 text-right font-semibold whitespace-nowrap text-gray-900 dark:text-white"
                >
                  {shortName(company.name)}
                  <span className="block text-xs font-normal whitespace-nowrap text-gray-500 dark:text-gray-400">
                    {company.column.currency ?? ''}
                    {period ? ` · to ${period}` : ' · not in the report'}
                  </span>
                  {year === 0 && (
                    <span className="block text-xs font-normal whitespace-nowrap text-gray-500 dark:text-gray-400">
                      checks {company.checks[0]}/{company.checks[1]}
                    </span>
                  )}
                  {onReport && company.reports.length > 1 && (
                    <select
                      aria-label={`Report shown for ${company.name}`}
                      value={company.reportId}
                      onChange={(e) => onReport(company, e.target.value)}
                      className="mt-0.5 ml-auto block rounded border border-gray-200 bg-white py-0.5 pr-6 pl-1 text-xs font-normal text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
                    >
                      {company.reports.map((r) => (
                        <option key={r.reportId} value={r.reportId}>
                          {r.periodEnd
                            ? `report to ${r.periodEnd.slice(0, 10)}`
                            : 'report, undated'}
                        </option>
                      ))}
                    </select>
                  )}
                  {company.sourceMissing && (
                    <span
                      className="block text-xs font-normal whitespace-nowrap text-amber-700 dark:text-amber-400"
                      title="The report this was made from was replaced or deleted since; these are the values as they were made"
                    >
                      source replaced
                    </span>
                  )}
                  <span
                    className={`block text-xs font-normal whitespace-nowrap ${
                      company.mappingReviewed
                        ? 'text-green-700 dark:text-green-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    mapping {company.mappingReviewed ? 'reviewed' : 'draft'}
                  </span>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const heading = row.section !== section
            section = row.section
            return (
              <Fragment key={row.qname}>
                {heading && (
                  <tr>
                    <th
                      colSpan={companies.length + 1}
                      scope="colgroup"
                      className="px-2 pt-4 pb-1 text-left text-xs font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400"
                    >
                      {row.section}
                    </th>
                  </tr>
                )}
                <tr
                  className={
                    row.kind === 'total'
                      ? 'border-t border-gray-200 font-semibold dark:border-gray-700'
                      : ''
                  }
                >
                  <th
                    scope="row"
                    className="min-w-48 px-2 py-1 text-left font-normal text-gray-900 dark:text-gray-100"
                  >
                    {row.label}
                  </th>
                  {companies.map((company) => {
                    const { id, moved, node } = cellFor(row, company)
                    if (!id || !node) {
                      return (
                        <td
                          key={company.entityId}
                          className="px-2 py-1 text-right text-gray-400 dark:text-gray-500"
                          title={
                            year === 0
                              ? 'An input is not on the face of the statements'
                              : 'The report does not state this for the earlier year'
                          }
                        >
                          n/a
                        </td>
                      )
                    }
                    const picked = id === pickedId
                    return (
                      <td key={company.entityId} className="p-0 text-right">
                        <button
                          type="button"
                          onClick={() => onPick(id, company)}
                          aria-pressed={picked}
                          title={
                            moved
                              ? 'Adjusted by an analyst; open to see the adjustment'
                              : 'Open what this number was made from'
                          }
                          className={`w-full rounded px-2 py-1 text-right ${
                            picked
                              ? 'bg-amber-100 dark:bg-amber-900/40'
                              : 'hover:bg-gray-100 dark:hover:bg-gray-700'
                          } ${
                            moved
                              ? 'font-semibold text-amber-700 dark:text-amber-400'
                              : row.kind === 'metric' &&
                                  row.itemType !== 'monetary'
                                ? 'text-primary-600 dark:text-primary-400 font-medium'
                                : 'text-gray-900 dark:text-gray-100'
                          }`}
                        >
                          {formatFact({
                            ...node,
                            itemType: node.itemType ?? row.itemType,
                          })}
                          {moved && <sup aria-hidden="true">*</sup>}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
