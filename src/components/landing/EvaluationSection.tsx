import { Dust } from '@robosystems/core/graph-stage'

/** The first paid step for a firm that receives reports, sold and delivered by Harbinger FinLab. */
export default function EvaluationSection() {
  return (
    <section id="evaluation" className="relative bg-black py-16 sm:py-24">
      <Dust />
      <div className="relative mx-auto max-w-3xl px-4 text-center sm:px-6 lg:px-8">
        <div className="bg-primary-500/20 text-primary-400 mb-4 inline-block rounded-full px-4 py-1 text-sm font-semibold">
          Start with your own reports
        </div>
        <h2 className="font-heading mb-6 text-3xl font-bold text-white sm:text-4xl">
          A paid evaluation, on your reports and your framework
        </h2>
        <p className="text-base text-gray-300 sm:text-lg">
          A representative set of the reports you receive goes through one of
          your own taxonomy frameworks. Your analysts review the result against
          today&apos;s process. We measure what was captured, what needed
          correcting, how long review took and what it would cost to run. You
          keep the implementation.
        </p>
        <p className="mt-6 text-sm text-gray-400 sm:text-base">
          The work is done by Harbinger FinLab&apos;s forward-deployed engineer,
          at a fixed fee quoted on a call.
        </p>
        <a
          href="https://robosystems.ai/book"
          className="mt-8 inline-flex items-center justify-center rounded-lg border border-gray-600 px-8 py-4 text-lg font-medium text-white transition-all duration-300 hover:border-gray-500 hover:bg-white/5"
        >
          Book 20 minutes
        </a>
      </div>
    </section>
  )
}
