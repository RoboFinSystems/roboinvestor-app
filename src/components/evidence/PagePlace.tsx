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

/** One thing a fact states about itself: `Concept`, `acme:Sales`. */
export type Aspect = [label: string, value: string]

/** Room the aspects need beside or beneath the value, in pixels. */
const ASPECTS_WIDTH = 320
const ASPECTS_HEIGHT = 240

interface Opening {
  /** Opens above the value: there is not the room beneath it in the frame. */
  up: boolean
  /** Opens to the left of the value: there is not the room to its right. */
  left: boolean
}

const BOX = 'absolute rounded-sm border-2 border-amber-500 bg-amber-300/25'

/** The box around the value, with a little room, as shares of the page. */
const boxStyle = (
  left: number,
  top: number,
  right: number,
  bottom: number
): React.CSSProperties => ({
  left: `${clamp(left - PAD) * 100}%`,
  top: `${clamp(top - PAD) * 100}%`,
  width: `${(clamp(right + PAD) - clamp(left - PAD)) * 100}%`,
  height: `${(clamp(bottom + PAD) - clamp(top - PAD)) * 100}%`,
})

/**
 * The page a value was read from, drawn from the copy of the document the
 * graph keeps, with a box around the value. Without a stored copy it says the
 * page and, for a web address, links to it.
 */
export function PagePlace({
  graphId,
  place,
  roomy = false,
  aspects,
}: {
  graphId: string
  place: Place
  /**
   * What the fact states about itself. Given, the box around the value is a
   * button that shows them beside it.
   */
  aspects?: Aspect[]
  /** Where the page has a window of its own: a taller frame, the whole page. */
  roomy?: boolean
}) {
  const [state, setState] = useState<State>('looking')
  // A window of its own is wide enough to read the whole page at once.
  const [whole, setWhole] = useState(roomy)
  const [opening, setOpening] = useState<Opening | null>(null)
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

  // The aspects open where the frame has room for them: beneath the value and
  // to its right unless the value sits near the frame's bottom or right edge,
  // measured where the value is on screen when it is clicked.
  const toggleAspects = (button: HTMLButtonElement) => {
    if (opening) return setOpening(null)
    const view = frame.current?.getBoundingClientRect()
    const value = button.getBoundingClientRect()
    if (!view) return setOpening({ up: false, left: false })
    setOpening({
      up:
        view.bottom - value.bottom < ASPECTS_HEIGHT &&
        value.top - view.top > view.bottom - value.bottom,
      left:
        view.right - value.left < ASPECTS_WIDTH &&
        value.right - view.left > view.right - value.left,
    })
  }
  // Another value, or another view of the page, starts closed.
  useEffect(() => setOpening(null), [left, top, right, bottom, whole, page])
  // Escape closes the aspects before it closes anything around them.
  const open = opening !== null
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpening(null)
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open])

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
    <div className="mt-1 text-sm text-gray-700 dark:text-gray-300">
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
          {state === 'drawn' && box && !aspects?.length && (
            <div
              data-testid="value-box"
              className={`pointer-events-none ${BOX}`}
              style={boxStyle(left, top, right, bottom)}
            />
          )}
          {state === 'drawn' && box && !!aspects?.length && (
            <>
              <button
                type="button"
                data-testid="value-box"
                aria-label="What this value states"
                aria-expanded={opening !== null}
                onClick={(event) => toggleAspects(event.currentTarget)}
                className={`cursor-pointer hover:bg-amber-300/40 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none ${BOX}`}
                style={boxStyle(left, top, right, bottom)}
              />
              {opening && (
                <dl
                  data-testid="value-aspects"
                  className="absolute z-10 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-md border border-gray-300 bg-white p-3 text-xs text-gray-900 shadow-lg dark:border-gray-600 dark:bg-zinc-900 dark:text-gray-100"
                  style={{
                    width: ASPECTS_WIDTH,
                    maxWidth: '90%',
                    ...(opening.up
                      ? { bottom: `${(1 - clamp(top - PAD)) * 100 + 0.4}%` }
                      : { top: `${clamp(bottom + PAD) * 100 + 0.4}%` }),
                    ...(opening.left
                      ? { right: `${(1 - clamp(right + PAD)) * 100}%` }
                      : { left: `${clamp(left - PAD) * 100}%` }),
                  }}
                >
                  {aspects.map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className="text-gray-500 dark:text-gray-400">
                        {label}
                      </dt>
                      <dd className="font-mono break-all">{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </>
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
