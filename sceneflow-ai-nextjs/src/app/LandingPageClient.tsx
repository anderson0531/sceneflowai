'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useLocale, useTranslations } from 'next-intl'
import { Header } from './components/Header'
import { ImaginePossibilitiesHero } from '@/components/landing/ImaginePossibilitiesHero'
import { LandingActDivider } from '@/components/landing/LandingActDivider'
import {
  DualTrackGatewayStrip,
  type MonetizeTrackFilter,
} from '@/components/landing/DualTrackGatewayStrip'
import { PerspectiveIdentityStrip } from '@/components/landing/PerspectiveIdentityStrip'
import { BlueprintStoryboardSpotlight } from '@/components/landing/BlueprintStoryboardSpotlight'
import { SeriesToPromoWalkthroughSection } from '@/components/landing/SeriesToPromoWalkthroughSection'
import { HowItWorksThreeStepSection } from '@/components/landing/HowItWorksThreeStepSection'
import StudioGuidedTourSection from '@/components/landing/StudioGuidedTourSection'
import {
  FOCUS_PIPELINE_STAGE_EVENT,
  SceneProductionLineSection,
} from '@/components/landing/SceneProductionLineSection'
import type { ProductionStageId } from '@/config/landing/sceneProductionLine'
import ProductionExamplesSection from '@/components/landing/ProductionExamplesSection'
import { IndieCreatorMonetizationSection } from '@/components/landing/IndieCreatorMonetizationSection'
import { VideoServicesSpotlightSection } from '@/components/landing/VideoServicesSpotlightSection'
import KeyFeaturesSection from '@/components/landing/KeyFeaturesSection'
import StudioAcademyGuaranteeStrip from '@/components/landing/StudioAcademyGuaranteeStrip'
import PricingCredits from '@/components/landing/PricingCredits'
import { TrustSafeguardSection } from '@/components/landing/TrustSafeguardSection'
import { ForFilmmakersSection } from '@/components/landing/ForFilmmakersSection'
import { PersistLandingLocale } from '@/components/i18n/PersistLandingLocale'
import { AttributionCapture } from '@/components/marketing/AttributionCapture'
import { LandingAnalyticsTracker } from '@/components/landing/LandingAnalyticsTracker'
import { FounderSection } from './components/FounderSection'
import { FinalCTA } from './components/FinalCTA'
import { Footer } from './components/Footer'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'

const FloatingCTA = dynamic(() => import('@/components/landing/FloatingCTA'), { ssr: false })
const ExitIntentPopup = dynamic(() => import('@/components/landing/ExitIntentPopup'), { ssr: false })
const PrelaunchAccessModal = dynamic(
  () => import('@/components/landing/PrelaunchAccessModal'),
  { ssr: false }
)

const SOCIAL_MONETIZE_HASHES = new Set(['indie-creator-monetization'])
const WHITE_LABEL_MONETIZE_HASHES = new Set([
  'white-label-studios',
  'white-label-studio',
  'video-services',
  'immersive-tour',
  'longform-differentiation',
])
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
  // Default to Path 2 (White-Label Video Service Providers — primary global B2B revenue track & Real Estate 360° hub)
  const [monetizeTrack, setMonetizeTrack] = useState<MonetizeTrackFilter>('whitelabel')
  // Deep-dive 4-room tour, 5-stage pipeline console & Studio Atlas collapse behind a clean toggle + /walkthrough CTA
  const [showStudioDeepDive, setShowStudioDeepDive] = useState(false)
  const [selectedPipelineStage, setSelectedPipelineStage] = useState<ProductionStageId>('prep')

  const handleSelectPerspective = (track: 'social' | 'whitelabel', targetId?: string) => {
    setMonetizeTrack(track)
    if (typeof window !== 'undefined' && targetId) {
      window.history.replaceState(null, '', `#${targetId}`)
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' })
        })
      })
    }
  }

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

  // Automatically reveal the corresponding monetization track or studio deep-dive when deep-linking via hash or header nav
  useEffect(() => {
    const scrollAfterReveal = (targetId: string) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' })
        })
      })
    }
    const syncTrackFromHash = () => {
      const hash = window.location.hash.replace(/^#/, '')
      if (!hash) return
      if (SOCIAL_MONETIZE_HASHES.has(hash)) {
        setMonetizeTrack('social')
        scrollAfterReveal(hash)
      } else if (WHITE_LABEL_MONETIZE_HASHES.has(hash)) {
        setMonetizeTrack('whitelabel')
        scrollAfterReveal(hash)
      }
      if (STUDIO_DEEP_DIVE_HASHES.has(hash)) {
        setShowStudioDeepDive(true)
        scrollAfterReveal(hash)
      }
    }
    syncTrackFromHash()
    window.addEventListener('hashchange', syncTrackFromHash)
    return () => window.removeEventListener('hashchange', syncTrackFromHash)
  }, [])

  const showSocialMonetize = monetizeTrack === 'all' || monetizeTrack === 'social'
  const showWhiteLabelMonetize = monetizeTrack === 'all' || monetizeTrack === 'whitelabel'

  return (
    <div id="main-content" className="landing-surface min-h-screen bg-gray-950 text-white overflow-x-clip">
      <PersistLandingLocale />
      <AttributionCapture vertical="general" />
      <LandingAnalyticsTracker locale={locale} />
      <Header />
      <FloatingCTA />
      {prelaunchOnly ? <PrelaunchAccessModal /> : null}
      {prelaunchOnly ? <ExitIntentPopup /> : null}

      {/* ACT 0 · HERO ("WOW") — Full-Bleed Cinematic 6-Genre Dubbed Trailer Showcase */}
      <ImaginePossibilitiesHero />

      {/* ACT 1 · WHAT SCENEFLOW IS — Immediate 2-Perspective Identity Anchor + Playable 6-Format Proof */}
      <LandingActDivider
        id="what-is-sceneflow"
        actNumber={trAct('whatIs.actNumber', 'Act 01')}
        eyebrow={trAct('whatIs.eyebrow', 'What SceneFlow Is')}
        headline={trAct(
          'whatIs.headline',
          'One AI Film & Video Production Studio — Built for Long-Form Continuity.'
        )}
        summary={trAct(
          'whatIs.summary',
          'Not a 10-second prompt clip app. Lock characters, locations, props, and 70+ language voices across entire films and series—used directly by Creators or white-labeled by Video Service Providers.'
        )}
        accent="cyan"
        showNvidiaBadge
        quickLinks={[
          { id: 'perspective-anchor', label: trAct('whatIs.quickLinks.perspectives', '2 Perspectives') },
          { id: 'production-examples', label: trAct('whatIs.quickLinks.formats', '6 Playable Formats') },
          { id: 'how-it-works', label: trAct('whatIs.quickLinks.howItWorks', 'Jump to How It Works') },
          { id: 'monetize', label: trAct('whatIs.quickLinks.monetize', 'Jump to How to Monetize') },
        ]}
      />
      <PerspectiveIdentityStrip
        activeTrack={monetizeTrack}
        onSelectPerspective={handleSelectPerspective}
      />
      <ProductionExamplesSection />

      {/* ACT 2 · HOW SCENEFLOW WORKS — 3-Step Visual Flow First, Then Uncut Concept → Promo Proof & 30-Min Blueprint */}
      <LandingActDivider
        id="how-it-works"
        actNumber={trAct('howItWorks.actNumber', 'Act 02')}
        eyebrow={trAct('howItWorks.eyebrow', 'How SceneFlow Works')}
        headline={trAct(
          'howItWorks.headline',
          'Autopilot From Script to 4K Master — With Shot-by-Shot Director Control.'
        )}
        summary={trAct(
          'howItWorks.summary',
          'Go from concept to a shareable 16:9 storyboard in under 30 minutes, run automated scene production, and refine any shot whenever you want precision.'
        )}
        accent="violet"
        quickLinks={[
          { id: 'how-it-works-steps', label: trAct('howItWorks.quickLinks.threeSteps', '3-Step Workflow') },
          { id: 'scene-production-line', label: trAct('howItWorks.quickLinks.productionLine', '5-Stage Pipeline') },
          { id: 'full-walkthrough-proof', label: trAct('howItWorks.quickLinks.fullWalkthrough', 'Live Concept → Promo Proof') },
          { id: 'shared-blueprint-player', label: trAct('howItWorks.quickLinks.storyboard', '30-Min Storyboard') },
          { id: 'studio-tour', label: trAct('howItWorks.quickLinks.studioTour', 'Full Studio Tour') },
        ]}
      />
      <HowItWorksThreeStepSection
        showDeepDive={showStudioDeepDive}
        onToggleDeepDive={() => setShowStudioDeepDive((prev) => !prev)}
        onSelectPipelineStage={handleSelectPipelineStage}
      />
      <SeriesToPromoWalkthroughSection locale={locale} />
      <BlueprintStoryboardSpotlight />

      {/* Legacy hash anchors preserved cleanly even while deep-dive or Path 2 sections are collapsed */}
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
      <StudioAcademyGuaranteeStrip />

      {/* ACT 3 · HOW TO MONETIZE SCENEFLOW — Unified 2-Perspective Gateway (1 Active Deep-Dive Track at a Time) */}
      <DualTrackGatewayStrip
        activeTrack={monetizeTrack}
        onSelectTrack={setMonetizeTrack}
      />

      {/* Path 1 · Independent Creators & Filmmakers (Cinematic, Documentary & Automated Podcast Series) */}
      {showSocialMonetize ? <IndieCreatorMonetizationSection /> : null}

      {/* Path 2 · White-Label Video Service Providers (Branded Intake, Quote Gate, Vertical Playbooks & Longform Craft) */}
      {showWhiteLabelMonetize ? (
        <VideoServicesSpotlightSection />
      ) : (
        <div aria-hidden className="sr-only">
          <span id="white-label-studios" />
          <span id="white-label-studio" />
          <span id="video-services" />
          <span id="immersive-tour" />
          <span id="longform-differentiation" />
        </div>
      )}

      {/* ACT 4 · CREDIT PRICING, TRUST & ACTION */}
      <PricingCredits />
      <TrustSafeguardSection />
      <ForFilmmakersSection />
      <FounderSection />
      <FinalCTA />
      <Footer />
    </div>
  )
}
