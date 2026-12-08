import { Dust, GridFloor } from '@robosystems/core/graph-stage'
import Link from 'next/link'

export default function FinalCTA() {
  return (
    <section className="relative overflow-hidden bg-black pt-24 pb-48">
      <Dust />
      {/* The brand film's floor: a grid running to the horizon. */}
      <GridFloor />
      <div className="relative mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
        <h2 className="font-heading mb-6 text-4xl font-bold text-white md:text-5xl">
          Your portfolio, from their books
        </h2>
        <p className="mb-12 text-xl text-gray-300">
          Create an account to read the research and track your fund&apos;s
          positions, or book 20 minutes about putting your portfolio on one
          graph.
        </p>
        <div className="flex flex-col gap-4 sm:flex-row sm:justify-center">
          <Link
            href="/register"
            className="group from-primary-500 to-secondary-500 shadow-primary-500/25 hover:shadow-primary-500/40 relative overflow-hidden rounded-lg bg-linear-to-r px-8 py-4 text-lg font-medium text-white shadow-2xl transition-all duration-300"
          >
            <span className="relative z-10">Create an account</span>
            <div className="absolute inset-0 -translate-y-full bg-white/20 transition-transform duration-500 group-hover:translate-y-0"></div>
          </Link>
          <a
            href="https://robosystems.ai/book"
            className="inline-flex items-center justify-center rounded-lg border border-gray-600 px-8 py-4 text-lg font-medium text-white transition-all duration-300 hover:border-gray-500 hover:bg-white/5"
          >
            Book 20 minutes
          </a>
          <a
            href="https://github.com/RoboFinSystems/roboinvestor-app"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-600 px-8 py-4 text-lg font-medium text-white transition-all duration-300 hover:border-gray-500 hover:bg-white/5"
          >
            <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" />
            </svg>
            Read the code
          </a>
        </div>
        <p className="mt-8 text-sm text-gray-500">
          Research is free to read. A portfolio runs on its own graph, a
          subscription you start at robosystems.ai.
        </p>
        <p className="mt-3 text-sm text-gray-500">
          Building next: positions linked to the ledger, brokerage sync, and
          portfolio analytics.
        </p>
        <p className="mt-3 text-gray-400">
          Already have an account?{' '}
          <Link
            href="/login"
            className="text-primary-400 hover:text-primary-300"
          >
            Login
          </Link>
        </p>
      </div>
    </section>
  )
}
