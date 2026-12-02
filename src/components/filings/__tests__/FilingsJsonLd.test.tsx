import type { CompanyCatalog } from '@/lib/filings/types'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DATASET_LICENSE, FilingsJsonLd } from '../FilingsJsonLd'

// Search Console flagged every Dataset on the research pages with a missing
// `license` (2026-11-21 inspection). Each filing's Dataset must carry one.

const company = {
  ticker: 'TRLV',
  name: 'Trilogy Ventures',
  cik: '0000000001',
  filings: [
    {
      accession: '0000000001-26-000001',
      form: '10-K',
      fiscal_period: 'FY',
      fiscal_year: 2025,
      filing_date: '2026-02-20',
      report_date: '2025-12-31',
      representations: [
        {
          name: 'holon',
          media_type: 'application/ld+json',
          url: 'https://assets.robosystems.ai/x.holon.jsonld',
          bytes: 1024,
        },
      ],
    },
    {
      accession: '0000000001-26-000002',
      form: '10-Q',
      fiscal_period: 'Q1',
      fiscal_year: 2026,
      filing_date: '2026-05-01',
      report_date: '2026-03-31',
      representations: [
        {
          name: 'holon',
          media_type: 'application/ld+json',
          url: 'https://assets.robosystems.ai/y.holon.jsonld',
          bytes: 2048,
        },
      ],
    },
  ],
} as unknown as CompanyCatalog

function jsonLdBlocks(markup: string): Record<string, unknown>[] {
  const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g
  return Array.from(markup.matchAll(re), (m) => JSON.parse(m[1]))
}

describe('FilingsJsonLd', () => {
  const blocks = jsonLdBlocks(
    renderToStaticMarkup(<FilingsJsonLd company={company} />)
  )
  const datasets = blocks.filter((b) => b['@type'] === 'Dataset')

  it('emits one Dataset per filing with files', () => {
    expect(datasets).toHaveLength(2)
  })

  it('gives every Dataset the CC BY 4.0 license', () => {
    for (const d of datasets) expect(d.license).toBe(DATASET_LICENSE)
    expect(DATASET_LICENSE).toBe('https://creativecommons.org/licenses/by/4.0/')
  })
})
