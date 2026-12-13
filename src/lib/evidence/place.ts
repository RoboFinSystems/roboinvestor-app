/**
 * Where a value was read in a document, as a fact's source states it:
 * `<document>#page=N&box=l,t,r,b`. Pages count from 1; the box is fractions of
 * the page from its top-left corner.
 */

/** Where a value was read in a document: the address, the page, the box. */
export interface Place {
  /** The document as the source names it: a web address, or a file's name. */
  document: string
  page: number
  /** Left, top, right, bottom as fractions of the page; null when not given. */
  box: [number, number, number, number] | null
}

/**
 * Read a source of the form `https://…/report.pdf#page=9&box=l,t,r,b`, or the
 * same with a file's name in place of the address. Null for anything without
 * a page: a filed fact has no place in a document.
 */
export function parsePlace(locator: unknown): Place | null {
  if (typeof locator !== 'string' || !locator.includes('#')) return null
  const [document, tail] = [
    locator.slice(0, locator.indexOf('#')),
    locator.slice(locator.indexOf('#') + 1),
  ]
  // A web address or a bare name; never another scheme.
  if (!document || /\s/.test(document)) return null
  if (/^[a-z][a-z0-9+.-]*:/i.test(document) && !isWebAddress(document))
    return null
  const params = new URLSearchParams(tail)
  const page = Number(params.get('page'))
  if (!Number.isInteger(page) || page < 1) return null
  const parts = (params.get('box') ?? '').split(',').map(Number)
  const box =
    parts.length === 4 && parts.every((n) => Number.isFinite(n))
      ? (parts as [number, number, number, number])
      : null
  return { document, page, box }
}

const isWebAddress = (document: string): boolean =>
  /^https?:\/\//i.test(document)

/**
 * The address a browser opens at the page the value was read from. Null when
 * the source names a file and not an address: only a web address is ever
 * offered as a link.
 */
export function placeHref(place: Place): string | null {
  return isWebAddress(place.document)
    ? `${place.document}#page=${place.page}`
    : null
}

/** The file's name in a source: the last part of its path, without a query. */
export function placeFileName(place: Place): string {
  const path = place.document.split(/[?#]/)[0]
  const name = path.slice(path.lastIndexOf('/') + 1)
  try {
    return decodeURIComponent(name)
  } catch {
    return name
  }
}
