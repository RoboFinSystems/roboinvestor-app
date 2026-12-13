import { describe, expect, it } from 'vitest'
import { parsePlace, placeFileName, placeHref } from '../place'

describe('parsePlace', () => {
  it('reads the page and the box from a document address', () => {
    expect(
      parsePlace('https://example.com/ar.pdf#page=9&box=0.79,0.29,0.82,0.3')
    ).toEqual({
      document: 'https://example.com/ar.pdf',
      page: 9,
      box: [0.79, 0.29, 0.82, 0.3],
    })
  })

  it('keeps a page with no box, and links to the page only', () => {
    const place = parsePlace('https://example.com/ar.pdf#page=12')
    expect(place).toEqual({
      document: 'https://example.com/ar.pdf',
      page: 12,
      box: null,
    })
    expect(placeHref(place!)).toBe('https://example.com/ar.pdf#page=12')
  })

  it('keeps a file named without an address, and offers no link to it', () => {
    const place = parsePlace('board-pack.pdf#page=3')
    expect(place).toEqual({ document: 'board-pack.pdf', page: 3, box: null })
    expect(placeHref(place!)).toBeNull()
  })

  it('is null without a page, and for an address a browser must not open', () => {
    expect(parsePlace('https://example.com/ar.pdf')).toBeNull()
    expect(parsePlace('https://example.com/ar.pdf#box=1,2,3,4')).toBeNull()
    expect(parsePlace('javascript:alert(1)#page=1')).toBeNull()
    expect(parsePlace('file:///etc/passwd#page=1')).toBeNull()
    expect(parsePlace('Stated on the balance sheet#page=1')).toBeNull()
    expect(parsePlace('Stated on the balance sheet')).toBeNull()
    expect(parsePlace(null)).toBeNull()
  })
})

describe('placeFileName', () => {
  it('is the last part of the path, without a query, decoded', () => {
    const named = (document: string) =>
      placeFileName({ document, page: 1, box: null })
    expect(named('https://example.com/a/b/ar%202024.pdf?sig=x')).toBe(
      'ar 2024.pdf'
    )
    expect(named('board-pack.pdf')).toBe('board-pack.pdf')
    expect(named('https://example.com/a/100%.pdf')).toBe('100%.pdf')
  })
})
