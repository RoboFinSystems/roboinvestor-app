'use client'

import type { Aspect } from '@/components/evidence/PagePlace'
import { PagePlace } from '@/components/evidence/PagePlace'
import { placeFileName } from '@/lib/evidence/place'
import type { Company } from '@/lib/standardization/load'
import type { FactNode } from '@/lib/standardization/model'
import { formatFact, formatStored } from '@/lib/standardization/model'
import { Modal, ModalBody, ModalHeader } from '@robosystems/core/ui'
import Link from 'next/link'
import { useEffect, useState } from 'react'

interface TrailProps {
  graphId: string
  facts: Record<string, FactNode>
  rootId: string | null
  company: Company | null
  /** The received report is still being read; reported lines are not in yet. */
  loading: boolean
}

const day = (value: string | null): string => (value ? value.slice(0, 10) : '')

/** What a reported fact states about itself: the value in full, never scaled. */
function factAspects(node: FactNode, company: Company | null): Aspect[] {
  const place = node.place
  const rows: Array<[string, string | null]> = [
    ['Concept', node.qname],
    ['Label', node.name],
    ['Value', formatStored(node.value, node.unit) || null],
    ['Unit', node.unit],
    ['Period end', day(node.periodEnd) || null],
    ['Entity', company?.name ?? null],
    ['Page', place ? String(place.page) : null],
    ['Box', place?.box ? place.box.map((n) => n.toFixed(4)).join(', ') : null],
    ['Document', place ? placeFileName(place) : null],
    ['Fact', node.id],
  ]
  return rows.filter((row): row is Aspect => !!row[1])
}

function tagOf(node: FactNode): { text: string; tone: string } {
  const amber =
    'border-amber-300 text-amber-700 dark:border-amber-700 dark:text-amber-400'
  const blue =
    'border-primary-300 text-primary-600 dark:border-primary-700 dark:text-primary-400'
  const green =
    'border-green-300 text-green-700 dark:border-green-700 dark:text-green-400'
  const gray =
    'border-gray-300 text-gray-500 dark:border-gray-600 dark:text-gray-400'
  switch (node.layer) {
    case 'adjustment':
      return { text: 'analyst adjustment', tone: amber }
    case 'adjusted':
      return { text: 'adjusted', tone: amber }
    case 'metric':
      return node.moved
        ? { text: 'adjusted ratio or measure', tone: amber }
        : { text: 'ratio or measure', tone: blue }
    case 'standardized':
      return {
        text: node.isTotal ? 'framework total' : 'framework line',
        tone: gray,
      }
    default:
      return {
        text: node.place ? `reported · p.${node.place.page}` : 'reported',
        tone: green,
      }
  }
}

function TrailNode({
  facts,
  id,
  weight,
  depth,
  seen,
  selectedId,
  onSelect,
}: {
  facts: Record<string, FactNode>
  id: string
  weight: number | null
  depth: number
  seen: ReadonlySet<string>
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  const node = facts[id]
  if (!node) return null
  const tag = tagOf(node)
  const next = new Set(seen).add(id)
  return (
    <li
      className={
        depth
          ? 'ml-1.5 border-l-2 border-gray-200 pl-2.5 dark:border-gray-700'
          : ''
      }
    >
      <button
        type="button"
        onClick={() => onSelect(id)}
        aria-pressed={selectedId === id}
        className={`flex w-full items-baseline gap-2 rounded px-1 py-0.5 text-left text-sm ${
          selectedId === id
            ? 'bg-amber-100 dark:bg-amber-900/40'
            : 'hover:bg-gray-100 dark:hover:bg-gray-700'
        }`}
      >
        <span className="w-3 shrink-0 text-center text-gray-400">
          {weight == null ? '' : weight < 0 ? '−' : '+'}
        </span>
        <span className="min-w-0 flex-1 text-gray-900 dark:text-gray-100">
          {node.name}
        </span>
        <span
          className={`shrink-0 rounded-full border px-1.5 text-[11px] whitespace-nowrap ${tag.tone}`}
        >
          {tag.text}
        </span>
        <span className="shrink-0 text-gray-900 tabular-nums dark:text-gray-100">
          {formatFact(node)}
        </span>
      </button>
      {node.formula && (
        <p className="mb-0.5 ml-6 font-mono text-xs break-words text-gray-500 dark:text-gray-400">
          {node.formula.replace(/\$/g, '')}
        </p>
      )}
      {node.adjustment && (
        <div className="mb-1 ml-6 text-xs text-gray-900 dark:text-gray-100">
          {node.adjustment.reason}
          <span className="block text-gray-500 dark:text-gray-400">
            {node.adjustment.suggested
              ? `proposed by an AI operator on ${day(node.adjustment.createdAt)}`
              : `recorded ${day(node.adjustment.createdAt)}`}
            {node.adjustment.acceptedBy
              ? ` · accepted on ${day(node.adjustment.acceptedAt)}`
              : node.adjustment.suggested
                ? ' · awaiting acceptance'
                : ''}
            {node.adjustment.replaces != null &&
              ' · replaces an earlier entry, kept in the register'}
          </span>
        </div>
      )}
      {!seen.has(id) && node.from.length > 0 && (
        <ul>
          {node.from.map((child, i) => (
            <TrailNode
              key={`${child}-${i}`}
              facts={facts}
              id={child}
              weight={node.weights?.[i] ?? null}
              depth={depth + 1}
              seen={next}
              selectedId={selectedId}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

/**
 * What a number was made from, down to the value the company reported, and
 * where that value was read: a page of a document, or the filing as tagged.
 */
export function Trail({
  graphId,
  facts,
  rootId,
  company,
  loading,
}: TrailProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  useEffect(() => setSelectedId(null), [rootId])
  // The page a value was read from opens over the comparison, and closes with
  // the line it belongs to.
  const [pageOpen, setPageOpen] = useState(false)
  useEffect(() => setPageOpen(false), [selectedId])

  const selected = selectedId ? facts[selectedId] : null

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Made from">
        <h2 className="mb-2 text-xs font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400">
          Made from
        </h2>
        {!rootId || !facts[rootId] ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Choose a number in the table.
          </p>
        ) : (
          <>
            {company && (
              <p className="mb-2 text-xs text-gray-500 dark:text-gray-400">
                {company.name}
                {company.sourceReportName
                  ? ` · ${company.sourceReportName}`
                  : ''}
                {` · mapping v${company.mappingVersion} (${
                  company.mappingReviewed ? 'reviewed' : 'draft, not reviewed'
                })`}
              </p>
            )}
            <ul>
              <TrailNode
                facts={facts}
                id={rootId}
                weight={null}
                depth={0}
                seen={new Set()}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />
            </ul>
            {loading && (
              <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                Reading the report as received…
              </p>
            )}
            {company?.sourceMissing && (
              <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                The report this was made from was replaced or deleted since.
                These values stand as they were made, and the trail stops at the
                framework lines.
              </p>
            )}
          </>
        )}
      </section>

      <section aria-label="Where it was read">
        <h2 className="mb-2 text-xs font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400">
          Where it was read
        </h2>
        {!selected ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Choose a line in the trail.
          </p>
        ) : (
          <div className="text-sm text-gray-700 dark:text-gray-300">
            <p className="font-mono text-xs break-all text-gray-900 dark:text-gray-100">
              {selected.qname}
            </p>
            {selected.place ? (
              <>
                <p className="mt-1">
                  Read from page {selected.place.page} of the document the
                  company sent.
                </p>
                <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                  <button
                    type="button"
                    onClick={() => setPageOpen(true)}
                    className="text-primary-500 hover:text-primary-400 underline"
                  >
                    Show the page
                  </button>
                  {company?.sourceReportId && !company.sourceMissing && (
                    <Link
                      href={`/reports/${company.sourceReportId}`}
                      className="text-primary-500 hover:text-primary-400 underline"
                    >
                      Open the report as received
                    </Link>
                  )}
                </p>
                <Modal
                  show={pageOpen}
                  dismissible
                  onClose={() => setPageOpen(false)}
                  size="5xl"
                >
                  <ModalHeader>
                    {selected.name} · {formatFact(selected)}
                    {company ? ` · ${company.name}` : ''}
                  </ModalHeader>
                  <ModalBody>
                    {pageOpen && (
                      <PagePlace
                        graphId={graphId}
                        place={selected.place}
                        roomy
                        aspects={factAspects(selected, company)}
                      />
                    )}
                  </ModalBody>
                </Modal>
              </>
            ) : (
              <p className="mt-1">
                {selected.layer === 'reported'
                  ? 'Taken from the report as tagged; it has no page to show.'
                  : selected.layer === 'adjustment'
                    ? 'An analyst’s adjustment: a record of its own, with its reason.'
                    : 'Computed here; open the lines beneath it.'}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
