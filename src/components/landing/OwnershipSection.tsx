import { Dust } from '@robosystems/core/graph-stage'

/** Why a firm should own its knowledge layer; the same message as robosystems.ai's. */
export default function OwnershipSection() {
  return (
    <section className="relative bg-black py-16 sm:py-24">
      <Dust />
      <div className="relative mx-auto max-w-3xl px-4 text-center sm:px-6 lg:px-8">
        <h2 className="font-heading mb-6 text-3xl font-bold text-white sm:text-4xl">
          Own your intelligence
        </h2>
        <p className="text-base text-gray-300 sm:text-lg">
          Sovereign AI needs a knowledge layer you own: your taxonomy
          frameworks, your mappings and your analysts&apos; judgment, on code
          and databases that are yours to run.
        </p>
        <p className="mt-6 text-sm text-gray-400 sm:text-base">
          RoboInvestor and RoboSystems are open source (Apache 2.0 and MIT), and
          so are the databases under them: LadybugDB, DuckDB and PostgreSQL.
          There is no license to renew. Host it yourself and it keeps running
          whatever happens to any vendor, including us. You can change models
          without starting over, and when you host it yourself, an open-weight
          model is an option.{' '}
          <a
            href="https://robosystems.ai/enterprise"
            className="text-primary-400 hover:text-primary-300 font-medium"
          >
            Ways to run it
          </a>
        </p>
      </div>
    </section>
  )
}
