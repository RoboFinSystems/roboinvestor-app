import type { DocsPage } from '@/lib/docs'
import {
  DOCS_SITE,
  getDocsCatalog,
  getDocsNav,
  orBuildFallback,
} from '@/lib/docs'
import { PRODUCT_PAGES, productPageUrl } from '@/lib/product-pages'
import { getAllCoverage } from '@/lib/research'
import { RESEARCH_IS_CANONICAL_HERE, SELF_ORIGIN } from '@/lib/research-site'
import { SITE_DESCRIPTION, SITE_NAME } from '@/lib/site'

// llms.txt (llmstxt.org): a plain-markdown map of the site for language models. Built from
// the same docs and research catalogs as the sitemap, and lists research only while those
// pages are canonical here, as the sitemap does.

export const revalidate = 300

function link(title: string, url: string, note?: string): string {
  const text = note?.replace(/\s+/g, ' ').trim()
  return text ? `- [${title}](${url}): ${text}` : `- [${title}](${url})`
}

function docsLinks(pages: DocsPage[]): string[] {
  return pages.map((p) =>
    link(p.title, `${SELF_ORIGIN}${p.path}`, p.description)
  )
}

export async function GET() {
  const [catalog, coverage] = await Promise.all([
    orBuildFallback(getDocsCatalog(), null),
    RESEARCH_IS_CANONICAL_HERE
      ? orBuildFallback(getAllCoverage(), [])
      : Promise.resolve([]),
  ])
  const docs = catalog
    ? (getDocsNav(catalog, DOCS_SITE, 'product')?.ordered ?? [])
    : []

  const research = RESEARCH_IS_CANONICAL_HERE
    ? [
        '## Research',
        link(
          'Research',
          `${SELF_ORIGIN}/research`,
          'equity research briefs on public companies, built from their SEC filings'
        ),
        ...coverage.map((item) =>
          link(
            item.title,
            `${SELF_ORIGIN}/research/${item.ticker.toLowerCase()}`,
            item.summary
          )
        ),
        '',
      ]
    : []

  const body = [
    `# ${SITE_NAME}`,
    '',
    `> ${SITE_DESCRIPTION}`,
    '',
    "RoboInvestor is for firms that receive other companies' reports. It runs on RoboSystems, the open-source knowledge graph for finance (https://robosystems.ai). It does today: borrower and portfolio-company reports, read by your AI assistant from the PDF or spreadsheet a company sends or shared from RoboLedger, with every total checked before it is saved; each company's report put into a taxonomy framework of your own, adjusted with a reason and traced to the page it came from; your fund's positions; and equity research on public companies. It serves firms that analyze companies from the outside: funds, lenders and research teams. RoboInvestor is open source under Apache 2.0, by RFS LLC.",
    '',
    'RoboInvestor runs on the RoboSystems managed platform, which has a SOC 2 Type II report on the Security criteria, issued by Sensiba LLP, an independent auditor, for the period August 15 to November 14, 2026. The report covers the service RFS LLC operates, not a self-hosted deployment, and is available under NDA through the Trust Center: https://trust.robosystems.ai',
    '',
    '## Product',
    ...PRODUCT_PAGES.map((page) =>
      link(page.navLabel, productPageUrl(page), page.description)
    ),
    '',
    '## Docs',
    ...docsLinks(docs),
    '',
    ...research,
    '## Company',
    link(
      'About RoboSystems',
      'https://robosystems.ai/about',
      'who builds RoboInvestor and the company behind it'
    ),
    '',
  ].join('\n')

  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
