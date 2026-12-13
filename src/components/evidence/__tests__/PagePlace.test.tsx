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
