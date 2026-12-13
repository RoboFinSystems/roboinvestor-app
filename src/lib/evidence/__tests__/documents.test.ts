import { beforeEach, describe, expect, it, vi } from 'vitest'
import { documentBytes, forgetDocuments, storedDocumentFor } from '../documents'

const listDocuments = vi.hoisted(() => vi.fn())
const getDocumentFile = vi.hoisted(() => vi.fn())

vi.mock('@robosystems/client', () => ({ listDocuments, getDocumentFile }))

const pdf = (id: string, file_name: string, created_at: string) => ({
  id,
  created_at,
  file: { file_name, content_type: 'application/pdf' },
})

const at = (document: string) => ({ document, page: 4, box: null })

describe('storedDocumentFor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    forgetDocuments()
  })

  it('finds the stored PDF by the file name in the source, newest first', async () => {
    listDocuments.mockResolvedValue({
      data: {
        documents: [
          pdf('doc_old', 'AR-2024.pdf', '2026-12-01T00:00:00'),
          pdf('doc_new', 'ar-2024.pdf', '2026-12-09T00:00:00'),
          pdf('doc_other', 'other.pdf', '2026-12-10T00:00:00'),
          {
            id: 'doc_png',
            file: { file_name: 'ar-2024.pdf', content_type: 'image/png' },
          },
          { id: 'doc_note', file: null },
        ],
      },
    })

    expect(
      await storedDocumentFor('g1', at('https://example.com/x/ar-2024.pdf?s=1'))
    ).toEqual({ id: 'doc_new', fileName: 'ar-2024.pdf' })
    expect(await storedDocumentFor('g1', at('ar-2024.pdf'))).toEqual({
      id: 'doc_new',
      fileName: 'ar-2024.pdf',
    })
    expect(await storedDocumentFor('g1', at('missing.pdf'))).toBeNull()
    // One list read serves every lookup on the graph.
    expect(listDocuments).toHaveBeenCalledTimes(1)
    expect(listDocuments).toHaveBeenCalledWith({ path: { graph_id: 'g1' } })
  })

  it('asks again after a list read that failed', async () => {
    listDocuments.mockResolvedValueOnce({ error: { detail: 'no' } })
    await expect(storedDocumentFor('g1', at('ar.pdf'))).rejects.toThrow(
      /List documents failed/
    )
    listDocuments.mockResolvedValueOnce({
      data: { documents: [pdf('doc_1', 'ar.pdf', '2026-12-09T00:00:00')] },
    })
    expect(await storedDocumentFor('g1', at('ar.pdf'))).toEqual({
      id: 'doc_1',
      fileName: 'ar.pdf',
    })
  })
})

describe('documentBytes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    forgetDocuments()
    vi.unstubAllGlobals()
  })

  it('reads the file from its link once and keeps it', async () => {
    getDocumentFile.mockResolvedValue({
      data: { download_url: 'https://bucket.example/ar.pdf?sig=1' },
    })
    const fetched = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: async () => new Uint8Array([7, 8]).buffer,
    })
    vi.stubGlobal('fetch', fetched)

    expect(Array.from(await documentBytes('g1', 'doc_1'))).toEqual([7, 8])
    await documentBytes('g1', 'doc_1')
    expect(getDocumentFile).toHaveBeenCalledTimes(1)
    expect(getDocumentFile).toHaveBeenCalledWith({
      path: { graph_id: 'g1', document_id: 'doc_1' },
    })
    expect(fetched).toHaveBeenCalledWith('https://bucket.example/ar.pdf?sig=1')
  })

  it('fails when the file does not load, and tries again next time', async () => {
    getDocumentFile.mockResolvedValue({
      data: { download_url: 'https://bucket.example/ar.pdf' },
    })
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 403 })
    )

    await expect(documentBytes('g1', 'doc_1')).rejects.toThrow(/403/)
    await expect(documentBytes('g1', 'doc_1')).rejects.toThrow(/403/)
    expect(getDocumentFile).toHaveBeenCalledTimes(2)
  })
})
