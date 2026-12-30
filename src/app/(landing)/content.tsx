'use client'

import ContrastSection from '@/components/landing/ContrastSection'
import EvaluationSection from '@/components/landing/EvaluationSection'
import FinalCTA from '@/components/landing/FinalCTA'
import Footer from '@/components/landing/Footer'
import Header from '@/components/landing/Header'
import HeroSection from '@/components/landing/HeroSection'
import InvestorSchemaSection from '@/components/landing/InvestorSchemaSection'
import OwnershipSection from '@/components/landing/OwnershipSection'
import ResearchSection from '@/components/landing/ResearchSection'
import Spotlights from '@/components/landing/Spotlights'
import {
  fundSpotlights,
  researchSpotlights,
} from '@/components/landing/spotlightContent'
import { NodeGlow } from '@robosystems/core/graph-stage'

export default function LandingPageContent() {
  return (
    <div className="min-h-screen bg-black">
      <NodeGlow />
      <Header />

      <main>
        <HeroSection />
        <ContrastSection />
        <Spotlights
          id="features"
          eyebrow="From outside the company"
          heading="The reports companies send you, in your own graph"
          intro="Read what borrowers and portfolio companies send or share, keep it beside the positions you hold, and ask about both from the AI chat you already use."
          spotlights={fundSpotlights}
        />
        <EvaluationSection />
        <Spotlights
          id="public-companies"
          eyebrow="Public-company research"
          heading="Research any public company"
          intro="Every listed filer's statements, a console that answers in plain English, and search across the filings. No fund required."
          spotlights={researchSpotlights}
        />
        <InvestorSchemaSection />
        <OwnershipSection />
        <ResearchSection />
        <FinalCTA />
      </main>

      <Footer />
    </div>
  )
}
