import { Dust, GraphGalaxies } from '@robosystems/core/graph-stage'
import { LiveDemo } from '@robosystems/core/ui-components'
import Link from 'next/link'

// A PDF update keeps the numbers and loses everything behind them, and the fund retypes it
// into a tracker. A report shared from the company's ledger arrives as data the fund can ask
// about. The demo (public/demos/contrast.js) plays both sides; the file a company still sends
// has its own spotlight (public/demos/ingest.js).

export default function ContrastSection() {
  return (
    <section id="why" className="relative bg-black py-16 sm:py-24">
      <Dust />
      <GraphGalaxies count={2} />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-12 text-center">
          <div className="bg-primary-500/20 text-primary-400 mb-4 inline-block rounded-full px-4 py-1 text-sm font-semibold">
            Off the PDF chain
          </div>
          <h2 className="font-heading mb-6 text-3xl font-bold text-white sm:text-4xl md:text-5xl">
            Stop retyping the reports you receive
          </h2>
          <p className="mx-auto max-w-3xl text-base text-gray-300 sm:text-lg md:text-xl">
            Borrowers and portfolio companies send PDFs and workbooks, and
            someone retypes them into a tracker.{' '}
            <Link
              href="/docs/reports-from-a-file"
              className="text-primary-400 hover:text-primary-300 underline"
            >
              Your AI assistant loads the file as a report
            </Link>{' '}
            instead: each value keeps the page or cell it came from, and every
            total is checked before it is saved. A company that keeps its books
            on{' '}
            <a
              href="https://roboledger.ai"
              className="text-primary-400 hover:text-primary-300 underline"
            >
              RoboLedger
            </a>{' '}
            can share the report as data.
          </p>
        </div>

        <LiveDemo
          name="contrast"
          aspect={1600 / 720}
          phoneAspect={720 / 1100}
          label="Last year's investor update is retyped by hand into a tracker while it ages, beside this year's report arriving in RoboInvestor as data and answering a question about monthly burn."
        />
      </div>
    </section>
  )
}
