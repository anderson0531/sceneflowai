'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useLocale, useTranslations } from 'next-intl'
import { Header } from './components/Header'
import { ImaginePossibilitiesHero } from '@/components/landing/ImaginePossibilitiesHero'
import { AudiencePathwaysSection } from '@/components/landing/AudiencePathwaysSection'
import { LandingActDivider } from '@/components/landing/LandingActDivider'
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
import { DesktopCameraStudioSpotlightStrip } from '@/components/landing/DesktopCameraStudioSpotlightStrip'
import { HostAvatarContinuitySpotlight } from '@/components/landing/HostAvatarContinuitySpotlight'
import { CreatorAutomationSuiteSpotlight } from '@/components/landing/CreatorAutomationSuiteSpotlight'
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
const ExitIntentPopup = dynamic(() => import('@/components/landing/ExitIntentPopup'), { ssr: false })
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
  const tActs = useTranslations('landingActs')
  const trAct = (key: string, fallback: string) => (tActs.has(key) ? tActs(key) : fallback)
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
      {prelaunchOnly ? <ExitIntentPopup /> : null}

      {/* ACT 0 · HERO — Full-Bleed 7-Genre Dubbed Showcase Flowing Directly Into Audience Focus Cards */}
      <ImaginePossibilitiesHero />

      {/* ACT 1 · THREE SOLUTIONS GATEWAY — VSPs, Social Media Creators, Independent Filmmakers */}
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

      {/* ACT 2 · PLAYABLE PROOF — 6 Formats Built on One Continuity Engine */}
      <ProductionExamplesSection />

      {/* ACT 3 · HOW SCENEFLOW AUTOMATION WORKS — Longform 200-300 Shot Orchestration, Audience Resonance, Production Agent, Flow Director & Screening Room */}
      <LandingActDivider
        id="how-it-works"
        actNumber={trAct('howItWorks.actNumber', 'How It Works')}
        eyebrow={trAct('howItWorks.eyebrow', 'Longform Production Orchestration & Automation')}
        headline={trAct(
          'howItWorks.headline',
          'Orchestrate 200–300 Shots Automatically — With Shot-by-Shot Director Control.'
        )}
        summary={trAct(
          'howItWorks.summary',
          'Move beyond one-off clip prompting. Manage full series, optimize concepts in Blueprint, validate pacing with Audience Resonance, run concurrent Production Agent waves, audit continuity in Flow Director, and review in Screening Room.'
        )}
        accent="violet"
        showNvidiaBadge
        quickLinks={[
          { id: 'longform-orchestration', label: trAct('howItWorks.quickLinks.longformOrchestration', '200–300 Shot Orchestration') },
          { id: 'how-it-works-steps', label: trAct('howItWorks.quickLinks.threeSteps', '3-Step Workflow') },
          { id: 'full-walkthrough-proof', label: trAct('howItWorks.quickLinks.fullWalkthrough', 'Live Concept → Promo Proof') },
          { id: 'desktop-camera-studio', label: trAct('howItWorks.quickLinks.recordingStudio', 'Recording & 2K Host') },
          { id: 'host-avatar-continuity', label: trAct('howItWorks.quickLinks.hostAvatars', 'Host & Agent Avatars') },
          { id: 'creator-automation-suite', label: trAct('howItWorks.quickLinks.creatorAutomation', 'Creator Automation') },
          { id: 'credit-pricing', label: trAct('howItWorks.quickLinks.creditPricing', 'Credit Pricing') },
        ]}
      />
      <LongformOrchestrationSpotlight />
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

      {/* BUILT-IN DESKTOP CAMERA, TELEPROMPTER & 2K HOST STUDIO — 1080p WebGL Recording + Zero-Retake Host Plates */}
      <DesktopCameraStudioSpotlightStrip />

      {/* GROOM ONCE, FILM FOREVER — Digital Host & Agent Avatar Continuity (Live QR 3-Angle + Coming Soon Vertex Avatar Preview) */}
      <HostAvatarContinuitySpotlight context="home" />

      {/* 8-PILLAR CREATOR AUTOMATION SUITE — Anti-Slop 2K Packaging Lab, 3-Cam Virtual Studio, Retention Director, Rough-Cut, Captions, 9:16 Shorts & Global Autopilot */}
      <CreatorAutomationSuiteSpotlight />

      {/* SCENEFLOW STUDIO ACADEMY — AI Help Assistant, Visual Screen Maps, 6 Tutorials, VSP Playbooks & Credit Calculator */}
      <StudioAcademyGuaranteeStrip />

      {/* ACT 4 · UNBUNDLED PRICING, TRUST & ACTION */}
      <PricingCredits />
      <TrustSafeguardSection />
      <FinalCTA />
      <Footer />
    </div>
  )
}
