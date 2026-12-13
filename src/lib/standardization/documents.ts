/**
 * The document a value was read from, where the graph keeps a copy.
 *
 * A fact's source names its document by address or by file name. A copy stored
 * on the graph is found by that file name, and its bytes come from a
 * short-lived link, so the page can be drawn here with the box around the
 * value. Reads only.
 */

import { getDocumentFile, listDocuments } from '@robosystems/client'
import type { Place } from './model'
import { placeFileName } from './model'

export interface StoredDocument {
  id: string
  fileName: string
}

interface ListedDocument {
  id: string
  created_at?: string
  file?: { file_name?: string; content_type?: string } | null
}

const failure = (label: string, error: unknown): Error =>
  new Error(`${label} failed: ${JSON.stringify(error ?? {})}`)

const listed = new Map<string, Promise<ListedDocument[]>>()
const bytes = new Map<string, Promise<Uint8Array>>()

function storedPdfs(graphId: string): Promise<ListedDocument[]> {
  let pending = listed.get(graphId)
  if (!pending) {
    pending = listDocuments({ path: { graph_id: graphId } }).then((res) => {
      if (res.error) throw failure('List documents', res.error)
      const documents = (res.data?.documents ?? []) as ListedDocument[]
      return documents.filter(
        (d) => d.file?.content_type === 'application/pdf' && d.file.file_name
      )
    })
    // A failed read is not kept: the next trail asks again.
    pending.catch(() => listed.delete(graphId))
    listed.set(graphId, pending)
  }
  return pending
}

/**
 * The stored PDF a place names, or null when the graph keeps no copy. Where
 * several stored files carry the name, the newest.
 */
export async function storedDocumentFor(
  graphId: string,
  place: Place
): Promise<StoredDocument | null> {
  const wanted = placeFileName(place).toLowerCase()
  if (!wanted) return null
  const matches = (await storedPdfs(graphId))
    .filter((d) => d.file?.file_name?.toLowerCase() === wanted)
    .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
  const match = matches[0]
  return match ? { id: match.id, fileName: match.file?.file_name ?? '' } : null
}

/** A stored document's file, read once and kept while the page is open. */
export function documentBytes(
  graphId: string,
  documentId: string
): Promise<Uint8Array> {
  const key = `${graphId}:${documentId}`
  let pending = bytes.get(key)
  if (!pending) {
    pending = (async () => {
      const res = await getDocumentFile({
        path: { graph_id: graphId, document_id: documentId },
      })
      if (res.error) throw failure('Open document', res.error)
      const url = res.data?.download_url
      if (!url)
        throw failure('Open document', {
          detail: 'The response carried no link.',
        })
      const file = await fetch(url)
      if (!file.ok)
        throw failure('Open document', {
          detail: `The file did not load (${file.status}).`,
        })
      return new Uint8Array(await file.arrayBuffer())
    })()
    pending.catch(() => bytes.delete(key))
    bytes.set(key, pending)
  }
  return pending
}

/** Forget what was read: for tests, and for a graph switched under the page. */
export function forgetDocuments(): void {
  listed.clear()
  bytes.clear()
}
