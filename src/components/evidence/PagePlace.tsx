'use client'

import { documentBytes, storedDocumentFor } from '@/lib/evidence/documents'
import { drawPdfPage } from '@/lib/evidence/pdfPage'
import type { Place } from '@/lib/evidence/place'
import { placeHref } from '@/lib/evidence/place'
import { useEffect, useRef, useState } from 'react'

type State = 'looking' | 'none' | 'drawing' | 'drawn' | 'failed'

/**
 * The page's width when zoomed to the value: wider than the panel, and never so
 * narrow in a small panel that its figures cannot be read.
 */
const ZOOMED_WIDTH = 'max(170%, 56rem)'
/** Room left around the printed value inside the box, as a share of the page. */
const PAD = 0.004

const clamp = (n: number): number => Math.min(1, Math.max(0, n))

/**
 * The page a value was read from, drawn from the copy of the document the
 * graph keeps, with a box around the value. Without a stored copy it says the
 * page and, for a web address, links to it.
 */
export function PagePlace({
  graphId,
  place,
  roomy = false,
}: {
  graphId: string
  place: Place
  /** Where the page has a window of its own: a taller frame, the whole page. */
  roomy?: boolean
}) {
  const [state, setState] = useState<State>('looking')
  // A window of its own is wide enough to read the whole page at once.
  const [whole, setWhole] = useState(roomy)
  const canvas = useRef<HTMLCanvasElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const { document: source, page, box } = place

  useEffect(() => {
    let stale = false
    setState('looking')
    ;(async () => {
      const stored = await storedDocumentFor(graphId, {
        document: source,
        page,
        box: null,
      })
      if (stale) return
      if (!stored) return setState('none')
      setState('drawing')
      const file = await documentBytes(graphId, stored.id)
      if (stale) return
      if (!canvas.current) return setState('failed')
      await drawPdfPage(file, page, canvas.current, () => !stale)
      if (!stale) setState('drawn')
    })().catch(() => {
      if (!stale) setState('failed')
    })
    return () => {
      stale = true
    }
  }, [graphId, source, page])

  // Once the page is drawn, bring the value into the frame: level with the
  // middle, and toward the right edge so the line's wording beside it shows.
  const [left, top, right, bottom] = box ?? [0, 0, 0, 0]
  useEffect(() => {
    const view = frame.current
    if (state !== 'drawn' || !view || !box) return
    view.scrollLeft = right * view.scrollWidth - 0.92 * view.clientWidth
    view.scrollTop =
      ((top + bottom) / 2) * view.scrollHeight - view.clientHeight / 2
    // `box` is a new array on every parse; its four numbers are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, whole, left, top, right, bottom])

  const href = placeHref(place)
  const link = href && (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary-500 hover:text-primary-400 break-all underline"
    >
      Open the document at page {page}
    </a>
  )
  const showing = state === 'drawing' || state === 'drawn'

  return (
    <div className="mt-1 text-sm">
      <p>
        Read from page {page} of the document the company sent.
        {state === 'none' && (
          <>
            {' '}
            {link ?? 'No copy of the document is stored here to show the page.'}
          </>
        )}
        {state === 'failed' && <> The page could not be drawn. {link}</>}
        {state === 'drawn' && !box && ' The source gives the page, not a box.'}
      </p>
      {/* Kept mounted, so a file already read has its canvas to draw on. */}
      <div
        ref={frame}
        data-testid="page-frame"
        hidden={!showing}
        className={`mt-2 overflow-auto rounded border border-gray-300 bg-white dark:border-gray-600 ${
          roomy ? 'max-h-[62vh]' : 'max-h-[28rem]'
        }`}
      >
        <div
          className="relative"
          style={{ width: whole || !box ? '100%' : ZOOMED_WIDTH }}
        >
          <canvas
            ref={canvas}
            role="img"
            aria-label={`Page ${page} of the document`}
            className="block h-auto w-full"
          />
          {state === 'drawn' && box && (
            <div
              data-testid="value-box"
              className="pointer-events-none absolute rounded-sm border-2 border-amber-500 bg-amber-300/25"
              style={{
                left: `${clamp(left - PAD) * 100}%`,
                top: `${clamp(top - PAD) * 100}%`,
                width: `${(clamp(right + PAD) - clamp(left - PAD)) * 100}%`,
                height: `${(clamp(bottom + PAD) - clamp(top - PAD)) * 100}%`,
              }}
            />
          )}
        </div>
      </div>
      {showing && (
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-gray-500 dark:text-gray-400">
          {state === 'drawing' && <span>Reading the page…</span>}
          {state === 'drawn' && box && (
            <button
              type="button"
              onClick={() => setWhole((w) => !w)}
              className="text-primary-500 hover:text-primary-400 underline"
            >
              {whole ? 'Zoom to the value' : 'Show the whole page'}
            </button>
          )}
          {link}
        </p>
      )}
    </div>
  )
}
