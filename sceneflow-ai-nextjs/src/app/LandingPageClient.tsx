'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useLocale } from 'next-intl'
import { Header } from './components/Header'
import { ImaginePossibilitiesHero } from '@/components/landing/ImaginePossibilitiesHero'
import { AudiencePathwaysSection } from '@/components/landing/AudiencePathwaysSection'
import { LongformOrchestrationSpotlight } from '@/components/landing/LongformOrchestrationSpotlight'
import { SeriesToPromoWalkthroughSection } from '@/components/landing/SeriesToPromoWalkthroughSection'
import { HowItWorksThreeStepSection } from '@/components/landing/HowItWorksThreeStepSection'
import StudioGuidedTourSection from '@/components/landing/StudioGuidedTourSection'
import {
  FOCUS_PIPELINE_STAGE_EVENT,
  SceneProductionLineSection,
} from '@/components/landing/SceneProductionLineSection'
import type { ProductionStageId } from '@/config/landing/sceneProductionLine'
import ProductionExamplesSection from '@/components/landing/ProductionExamplesSection'
import KeyFeaturesSection from '@/components/landing/KeyFeaturesSection'
import { HostAvatarContinuitySpotlight } from '@/components/landing/HostAvatarContinuitySpotlight'
import { StudioAcademyGuaranteeStrip } from '@/components/landing/StudioAcademyGuaranteeStrip'
import PricingCredits from '@/components/landing/PricingCredits'
import { TrustSafeguardSection } from '@/components/landing/TrustSafeguardSection'
import { PersistLandingLocale } from '@/components/i18n/PersistLandingLocale'
import { AttributionCapture } from '@/components/marketing/AttributionCapture'
import { LandingAnalyticsTracker } from '@/components/landing/LandingAnalyticsTracker'
import { FinalCTA } from './components/FinalCTA'
import { Footer } from './components/Footer'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'

const FloatingCTA = dynamic(() => import('@/components/landing/FloatingCTA'), { ssr: false })
const PrelaunchAccessModal = dynamic(
  () => import('@/components/landing/PrelaunchAccessModal'),
  { ssr: false }
)

const STUDIO_DEEP_DIVE_HASHES = new Set([
  'studio-tour',
  'scene-production-line',
  'key-features',
])

export default function LandingPageClient() {
  const locale = useLocale()
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const [showStudioDeepDive, setShowStudioDeepDive] = useState(false)
  const [selectedPipelineStage, setSelectedPipelineStage] = useState<ProductionStageId>('prep')

  const handleSelectPipelineStage = (stageId: ProductionStageId) => {
    setSelectedPipelineStage(stageId)
    setShowStudioDeepDive(true)
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(FOCUS_PIPELINE_STAGE_EVENT, { detail: { stageId } })
      )
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          document
            .getElementById('scene-production-line')
            ?.scrollIntoView({ behavior: 'smooth' })
        })
      })
    }
  }

  useEffect(() => {
    const syncFromHash = () => {
      const hash = window.location.hash.replace(/^#/, '')
      if (!hash) return
      if (STUDIO_DEEP_DIVE_HASHES.has(hash)) {
        setShowStudioDeepDive(true)
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth' })
          })
        })
      }
    }
    syncFromHash()
    window.addEventListener('hashchange', syncFromHash)
    return () => window.removeEventListener('hashchange', syncFromHash)
  }, [])

  return (
    <div id="main-content" className="landing-surface min-h-screen bg-gray-950 text-white overflow-x-clip">
      <PersistLandingLocale />
      <AttributionCapture vertical="general" />
      <LandingAnalyticsTracker locale={locale} />
      <Header />
      <FloatingCTA />
      {prelaunchOnly ? <PrelaunchAccessModal /> : null}

      {/* HERO — Full-Bleed 7-Genre Dubbed Showcase Flowing Directly Into Audience Focus Cards */}
      <ImaginePossibilitiesHero />

      {/* THREE SOLUTIONS GATEWAY — VSPs, Social Media Creators, Independent Filmmakers */}
      <div id="what-is-sceneflow" className="scroll-mt-24">
        <AudiencePathwaysSection />
      </div>

      {/* Legacy anchors preserved cleanly for deep links into persona tracks */}
      <div aria-hidden className="sr-only">
        <span id="perspective-anchor" />
        <span id="monetize" />
        <span id="white-label-studios" />
        <span id="white-label-studio" />
        <span id="video-services" />
        <span id="indie-creator-monetization" />
        <span id="for-filmmakers" />
      </div>

      {/* PLAYABLE PROOF — 6 Formats Built on One Continuity Engine + 15-Min Founder Avatar Podcast Proof */}
      <ProductionExamplesSection />
      <HostAvatarContinuitySpotlight context="home" />

      {/* HOW SCENEFLOW WORKS — Longform 200-300 Shot Orchestration, 3-Step Engine & Live Walkthrough Proof */}
      <div id="how-it-works" className="scroll-mt-24 md:scroll-mt-28">
        <LongformOrchestrationSpotlight />
      </div>
      <HowItWorksThreeStepSection
        showDeepDive={showStudioDeepDive}
        onToggleDeepDive={() => setShowStudioDeepDive((prev) => !prev)}
        onSelectPipelineStage={handleSelectPipelineStage}
      />
      <SeriesToPromoWalkthroughSection locale={locale} />

      {!showStudioDeepDive ? (
        <div aria-hidden className="sr-only">
          <span id="studio-tour" />
          <span id="scene-production-line" />
          <span id="key-features" />
        </div>
      ) : (
        <div data-testid="studio-deep-dive-container">
          <StudioGuidedTourSection />
          <SceneProductionLineSection initialStageId={selectedPipelineStage} />
          <KeyFeaturesSection />
        </div>
      )}

      {/* SCENEFLOW STUDIO ACADEMY — AI Help Assistant, Visual Screen Maps, 6 Tutorials & VSP Playbooks */}
      <StudioAcademyGuaranteeStrip />

      {/* UNBUNDLED PRICING, TRUST & ACTION */}
      <PricingCredits />
      <TrustSafeguardSection />
      <FinalCTA />
      <Footer />
    </div>
  )
}
