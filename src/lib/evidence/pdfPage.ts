/**
 * One page of a PDF drawn to a canvas, in the browser.
 *
 * The library is loaded on first use, so a reader who never opens a trail to a
 * document never downloads it.
 */

import type * as PdfModule from 'pdfjs-dist'

/** The width a page is drawn at, in canvas pixels: sharp when zoomed in. */
const PAGE_PIXELS = 2000

type Pdf = typeof PdfModule

let library: Promise<Pdf> | null = null

function pdfjs(): Promise<Pdf> {
  library ??= import('pdfjs-dist').then((pdf) => {
    pdf.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString()
    return pdf
  })
  return library
}

export class PageOutOfRangeError extends Error {}

/**
 * Draw `page` (from 1) of the file onto `canvas`. The bytes are copied first:
 * the library takes ownership of what it is given, and the caller keeps its
 * own for the next page.
 *
 * The page is drawn off screen and copied over when done, so a second draw
 * asked of the same canvas before the first finishes cannot collide with it.
 * `wanted` is asked just before the copy: a draw that was overtaken leaves the
 * canvas alone.
 */
export async function drawPdfPage(
  file: Uint8Array,
  page: number,
  canvas: HTMLCanvasElement,
  wanted: () => boolean = () => true
): Promise<void> {
  const pdf = await pdfjs()
  const loading = pdf.getDocument({ data: file.slice() })
  const document = await loading.promise
  try {
    if (page > document.numPages)
      throw new PageOutOfRangeError(
        `The document has ${document.numPages} pages.`
      )
    const sheet = await document.getPage(page)
    const natural = sheet.getViewport({ scale: 1 })
    const viewport = sheet.getViewport({ scale: PAGE_PIXELS / natural.width })
    const drawn = canvas.ownerDocument.createElement('canvas')
    drawn.width = Math.round(viewport.width)
    drawn.height = Math.round(viewport.height)
    await sheet.render({ canvas: drawn, viewport }).promise
    if (!wanted()) return
    canvas.width = drawn.width
    canvas.height = drawn.height
    canvas.getContext('2d')?.drawImage(drawn, 0, 0)
  } finally {
    await loading.destroy()
  }
}
