'use client'

import { MAX_COMPANIES } from '@/lib/standardization/load'
import { useMemo, useState } from 'react'
import { HiChevronDown } from 'react-icons/hi'

interface CompanyPickerProps {
  /** Every company standardized into the framework. */
  available: Array<{ entityId: string; name: string }>
  /** The companies on screen now. */
  selected: string[]
  onApply: (entityIds: string[]) => void
}

/**
 * Choose which companies stand side by side. The choice is kept in the page
 * address, so a link is the comparison; nothing is saved on the graph.
 */
export function CompanyPicker({
  available,
  selected,
  onApply,
}: CompanyPickerProps) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Set<string>>(new Set(selected))
  const [filter, setFilter] = useState('')

  // Opening starts from what is on screen, not from an abandoned draft. Only
  // opening does: the page behind reads itself again every few seconds, and
  // what is ticked here has to outlast that.
  const toggleOpen = () => {
    if (!open) {
      setDraft(new Set(selected))
      setFilter('')
    }
    setOpen(!open)
  }

  const matches = useMemo(() => {
    const needle = filter.trim().toLowerCase()
    return needle
      ? available.filter((c) => c.name.toLowerCase().includes(needle))
      : available
  }, [available, filter])

  const full = draft.size >= MAX_COMPANIES
  const toggle = (entityId: string) =>
    setDraft((held) => {
      const next = new Set(held)
      if (next.has(entityId)) next.delete(entityId)
      else if (next.size < MAX_COMPANIES) next.add(entityId)
      return next
    })

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={toggleOpen}
        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
      >
        Companies · {selected.length} of {available.length}
        <HiChevronDown className="h-4 w-4" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Choose companies"
          className="absolute z-20 mt-1 w-80 rounded-lg border border-gray-200 bg-white p-3 shadow-lg dark:border-gray-700 dark:bg-gray-800"
        >
          {available.length > 10 && (
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Find a company"
              aria-label="Find a company"
              className="mb-2 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-900"
            />
          )}
          <ul className="max-h-72 overflow-y-auto">
            {matches.map((company) => {
              const checked = draft.has(company.entityId)
              return (
                <li key={company.entityId}>
                  <label
                    className={`flex items-center gap-2 rounded px-1 py-1 text-sm ${
                      !checked && full
                        ? 'text-gray-400 dark:text-gray-500'
                        : 'cursor-pointer text-gray-900 hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!checked && full}
                      onChange={() => toggle(company.entityId)}
                    />
                    {company.name}
                  </label>
                </li>
              )
            })}
            {matches.length === 0 && (
              <li className="px-1 py-1 text-sm text-gray-500 dark:text-gray-400">
                No company by that name.
              </li>
            )}
          </ul>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
            {draft.size} chosen, up to {MAX_COMPANIES} side by side.
          </p>
          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={draft.size === 0}
              onClick={() => {
                // In the list's own order, so the address reads the same
                // whatever order the boxes were ticked in.
                onApply(
                  available
                    .filter((c) => draft.has(c.entityId))
                    .map((c) => c.entityId)
                )
                setOpen(false)
              }}
              className="bg-primary-500 hover:bg-primary-600 rounded-lg px-3 py-1.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              Show
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
