import type { Place } from '@/lib/evidence/place'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PagePlace } from '../PagePlace'

const storedDocumentFor = vi.hoisted(() => vi.fn())
const documentBytes = vi.hoisted(() => vi.fn())
const drawPdfPage = vi.hoisted(() => vi.fn())

vi.mock('@/lib/evidence/documents', () => ({
  storedDocumentFor,
  documentBytes,
}))
vi.mock('@/lib/evidence/pdfPage', () => ({ drawPdfPage }))

const boxed: Place = {
  document: 'https://example.com/ar.pdf',
  page: 6,
  box: [0.79, 0.29, 0.82, 0.3],
}

describe('PagePlace', () => {
  beforeEach(() => vi.clearAllMocks())

  const aspects: Array<[string, string]> = [
    ['Concept', 'acme:Sales'],
    ['Value', '-13769000000'],
  ]

  /** Where the frame and the value sit on screen when the value is clicked. */
  function place(
    frame: { top: number; bottom: number; left: number; right: number },
    value: { top: number; bottom: number; left: number; right: number }
  ) {
    screen.getByTestId('page-frame').getBoundingClientRect = () =>
      frame as DOMRect
    screen.getByTestId('value-box').getBoundingClientRect = () =>
      value as DOMRect
  }

  async function drawn() {
    storedDocumentFor.mockResolvedValue({ id: 'doc_1', fileName: 'ar.pdf' })
    documentBytes.mockResolvedValue(new Uint8Array([1]))
    drawPdfPage.mockResolvedValue(undefined)
    render(<PagePlace graphId="g1" place={boxed} aspects={aspects} />)
    return screen.findByTestId('value-box')
  }

  it('shows what the value states when its box is clicked, and hides it again', async () => {
    const box = await drawn()
    expect(box.tagName).toBe('BUTTON')
    expect(screen.queryByTestId('value-aspects')).not.toBeInTheDocument()

    place(
      { top: 0, bottom: 800, left: 0, right: 1000 },
      { top: 100, bottom: 120, left: 200, right: 260 }
    )
    fireEvent.click(box)
    const shown = screen.getByTestId('value-aspects')
    expect(shown).toHaveTextContent('acme:Sales')
    expect(shown).toHaveTextContent('-13769000000')
    // Room beneath and to the right: it hangs from the value's lower left.
    expect(shown.style.top).not.toBe('')
    expect(shown.style.left).not.toBe('')
    expect(shown.style.bottom).toBe('')
    expect(shown.style.right).toBe('')

    fireEvent.click(box)
    expect(screen.queryByTestId('value-aspects')).not.toBeInTheDocument()
  })

  it('closes on Escape', async () => {
    const box = await drawn()
    place(
      { top: 0, bottom: 800, left: 0, right: 1000 },
      { top: 100, bottom: 120, left: 200, right: 260 }
    )
    fireEvent.click(box)
    expect(screen.getByTestId('value-aspects')).toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('value-aspects')).not.toBeInTheDocument()
  })

  it('opens above a value near the bottom of the frame, and leftward near its right edge', async () => {
    const box = await drawn()
    place(
      { top: 0, bottom: 800, left: 0, right: 1000 },
      { top: 740, bottom: 760, left: 900, right: 960 }
    )
    fireEvent.click(box)
    const shown = screen.getByTestId('value-aspects')
    expect(shown.style.bottom).not.toBe('')
    expect(shown.style.right).not.toBe('')
    expect(shown.style.top).toBe('')
    expect(shown.style.left).toBe('')
  })

  it('keeps the box a plain mark when there is nothing to state', async () => {
    storedDocumentFor.mockResolvedValue({ id: 'doc_1', fileName: 'ar.pdf' })
    documentBytes.mockResolvedValue(new Uint8Array([1]))
    drawPdfPage.mockResolvedValue(undefined)
    render(<PagePlace graphId="g1" place={boxed} />)
    expect((await screen.findByTestId('value-box')).tagName).toBe('DIV')
  })

  it('draws the page from the stored copy, with the box around the value', async () => {
    const file = new Uint8Array([1, 2, 3])
    storedDocumentFor.mockResolvedValue({ id: 'doc_1', fileName: 'ar.pdf' })
    documentBytes.mockResolvedValue(file)
    drawPdfPage.mockResolvedValue(undefined)
    render(<PagePlace graphId="g1" place={boxed} />)

    const box = await screen.findByTestId('value-box')
    expect(documentBytes).toHaveBeenCalledWith('g1', 'doc_1')
    expect(drawPdfPage).toHaveBeenCalledWith(
      file,
      6,
      screen.getByRole('img', { name: 'Page 6 of the document' }),
      expect.any(Function)
    )
    // The box as fractions of the page, with a little room around the value.
    expect(parseFloat(box.style.left)).toBeCloseTo(78.6)
    expect(parseFloat(box.style.top)).toBeCloseTo(28.6)
    expect(parseFloat(box.style.width)).toBeCloseTo(3.8)
    expect(parseFloat(box.style.height)).toBeCloseTo(1.8)

    fireEvent.click(screen.getByRole('button', { name: 'Show the whole page' }))
    expect(
      screen.getByRole('button', { name: 'Zoom to the value' })
    ).toBeInTheDocument()
  })

  it('draws the page and says so when the source gives no box', async () => {
    storedDocumentFor.mockResolvedValue({ id: 'doc_1', fileName: 'ar.pdf' })
    documentBytes.mockResolvedValue(new Uint8Array([1]))
    drawPdfPage.mockResolvedValue(undefined)
    render(<PagePlace graphId="g1" place={{ ...boxed, box: null }} />)

    expect(
      await screen.findByText(/The source gives the page, not a box\./)
    ).toBeInTheDocument()
    expect(screen.queryByTestId('value-box')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('links to a web address when no copy is stored', async () => {
    storedDocumentFor.mockResolvedValue(null)
    render(<PagePlace graphId="g1" place={boxed} />)

    expect(
      await screen.findByRole('link', { name: 'Open the document at page 6' })
    ).toHaveAttribute('href', 'https://example.com/ar.pdf#page=6')
    expect(drawPdfPage).not.toHaveBeenCalled()
  })

  it('falls back to the link when the stored page cannot be drawn', async () => {
    storedDocumentFor.mockResolvedValue({ id: 'doc_1', fileName: 'ar.pdf' })
    documentBytes.mockRejectedValue(new Error('gone'))
    render(<PagePlace graphId="g1" place={boxed} />)

    expect(
      await screen.findByText(/The page could not be drawn\./)
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Open the document at page 6' })
    ).toBeInTheDocument()
    expect(screen.queryByTestId('value-box')).not.toBeInTheDocument()
  })

  it('says so for a file with no address and no stored copy', async () => {
    storedDocumentFor.mockResolvedValue(null)
    render(
      <PagePlace
        graphId="g1"
        place={{ document: 'board-pack.pdf', page: 6, box: null }}
      />
    )

    expect(
      await screen.findByText(/No copy of the document is stored here/)
    ).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('link')).toBeNull())
  })
})
