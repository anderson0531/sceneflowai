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
import { BlueprintStoryboardSpotlight } from '@/components/landing/BlueprintStoryboardSpotlight'
import StudioGuidedTourSection from '@/components/landing/StudioGuidedTourSection'
import { SceneProductionLineSection } from '@/components/landing/SceneProductionLineSection'
import ProductionExamplesSection from '@/components/landing/ProductionExamplesSection'
import { LongformCinemaCraftShowcase } from '@/components/showcase/LongformCinemaCraftShowcase'
import { IndieCreatorMonetizationSection } from '@/components/landing/IndieCreatorMonetizationSection'
import { VideoServicesSpotlightSection } from '@/components/landing/VideoServicesSpotlightSection'
import { ImmersiveTourSpotlightSection } from '@/components/landing/ImmersiveTourSpotlightSection'
import KeyFeaturesSection from '@/components/landing/KeyFeaturesSection'
import StudioAcademyGuaranteeStrip from '@/components/landing/StudioAcademyGuaranteeStrip'
import PricingCredits from '@/components/landing/PricingCredits'
import { TrustSafeguardSection } from '@/components/landing/TrustSafeguardSection'
import { ForFilmmakersSection } from '@/components/landing/ForFilmmakersSection'
import { PersistLandingLocale } from '@/components/i18n/PersistLandingLocale'
import { AttributionCapture } from '@/components/marketing/AttributionCapture'
import { FounderSection } from './components/FounderSection'
import { FinalCTA } from './components/FinalCTA'
import { Footer } from './components/Footer'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { resolveClientPortalLocale } from '@/lib/intake/clientPortalCopy'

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
])

export default function LandingPageClient() {
  const locale = useLocale()
  const tActs = useTranslations('landingActs')
  const trAct = (key: string, fallback: string) => (tActs.has(key) ? tActs(key) : fallback)
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const [monetizeTrack, setMonetizeTrack] = useState<MonetizeTrackFilter>('all')

  // Automatically reveal the corresponding monetization track when deep-linking via hash or header nav
  useEffect(() => {
    const syncTrackFromHash = () => {
      const hash = window.location.hash.replace(/^#/, '')
      if (!hash) return
      if (SOCIAL_MONETIZE_HASHES.has(hash)) {
        setMonetizeTrack((prev) => (prev === 'whitelabel' ? 'all' : prev))
      } else if (WHITE_LABEL_MONETIZE_HASHES.has(hash)) {
        setMonetizeTrack((prev) => (prev === 'social' ? 'all' : prev))
      }
    }
    syncTrackFromHash()
    window.addEventListener('hashchange', syncTrackFromHash)
    return () => window.removeEventListener('hashchange', syncTrackFromHash)
  }, [])

  const showSocialMonetize = monetizeTrack === 'all' || monetizeTrack === 'social'
  const showWhiteLabelMonetize = monetizeTrack === 'all' || monetizeTrack === 'whitelabel'

  return (
    <div id="main-content" className="min-h-screen bg-gray-950 text-white overflow-x-clip">
      <PersistLandingLocale />
      <AttributionCapture vertical="general" />
      <Header />
      <FloatingCTA />
      {prelaunchOnly ? <PrelaunchAccessModal /> : null}
      {prelaunchOnly ? <ExitIntentPopup /> : null}

      {/* ACT 0 · HERO ("WOW") — Full-Bleed Cinematic 6-Genre Dubbed Trailer Showcase */}
      <ImaginePossibilitiesHero />

      {/* ACT 1 · WHAT SCENEFLOW IS — Playable 6-Format Proof + Longform Continuity Craft */}
      <LandingActDivider
        id="what-is-sceneflow"
        actNumber={trAct('whatIs.actNumber', 'Act 01')}
        eyebrow={trAct('whatIs.eyebrow', 'What SceneFlow Is')}
        headline={trAct(
          'whatIs.headline',
          'An Automated AI Film Studio for Continuity-Locked Long-Form Cinema — Not 10-Second Clips.'
        )}
        summary={trAct(
          'whatIs.summary',
          'Inspect live 6-genre productions and see how SceneFlow locks characters, locations, wardrobe, and 70+ language narration across 1-hour+ features and multi-episode series.'
        )}
        accent="cyan"
        showNvidiaBadge
        quickLinks={[
          { id: 'production-examples', label: trAct('whatIs.quickLinks.formats', '6 Playable Formats') },
          { id: 'longform-differentiation', label: trAct('whatIs.quickLinks.continuity', 'Longform Continuity Craft') },
          { id: 'how-it-works', label: trAct('whatIs.quickLinks.howItWorks', 'Jump to How It Works') },
          { id: 'monetize', label: trAct('whatIs.quickLinks.monetize', 'Jump to How to Monetize') },
        ]}
      />
      <ProductionExamplesSection />
      <LongformCinemaCraftShowcase
        variant="studio"
        locale={resolveClientPortalLocale(locale)}
      />

      {/* ACT 2 · HOW SCENEFLOW WORKS — 30-Min Blueprint -> 4-Room Studio -> 10-Station Line -> Studio Atlas */}
      <LandingActDivider
        id="how-it-works"
        actNumber={trAct('howItWorks.actNumber', 'Act 02')}
        eyebrow={trAct('howItWorks.eyebrow', 'How SceneFlow Works')}
        headline={trAct(
          'howItWorks.headline',
          'From Concept to Shareable Storyboard in Under 30 Minutes — Then Automated 4K Master Production.'
        )}
        summary={trAct(
          'howItWorks.summary',
          'Walk through the 2-stage Blueprint workflow, the 4 studio rooms, the 10-station directed production line, and the interactive Studio Atlas.'
        )}
        accent="violet"
        quickLinks={[
          { id: 'shared-blueprint-player', label: trAct('howItWorks.quickLinks.storyboard', '30-Min Storyboard') },
          { id: 'studio-tour', label: trAct('howItWorks.quickLinks.studioTour', '4-Room Studio Tour') },
          { id: 'scene-production-line', label: trAct('howItWorks.quickLinks.productionLine', '10-Station Line') },
          { id: 'key-features', label: trAct('howItWorks.quickLinks.studioAtlas', 'Interactive Studio Atlas') },
        ]}
      />
      <BlueprintStoryboardSpotlight />
      <StudioGuidedTourSection />
      <SceneProductionLineSection />
      <KeyFeaturesSection />
      <StudioAcademyGuaranteeStrip />

      {/* ACT 3 · HOW TO MONETIZE SCENEFLOW — Unified Dual-Path Revenue Chapter */}
      <DualTrackGatewayStrip
        activeTrack={monetizeTrack}
        onSelectTrack={setMonetizeTrack}
      />

      {/* Path 1 · Social Media & Smart TV Monetization (Cinematic, Documentary & Automated Podcast Series) */}
      {showSocialMonetize ? <IndieCreatorMonetizationSection /> : null}

      {/* Path 2 · White-Label Client Studios (Video Memoirs, Real Estate + 8K 360° Tours, Training & Brand) */}
      {showWhiteLabelMonetize ? (
        <>
          <VideoServicesSpotlightSection />
          <ImmersiveTourSpotlightSection />
        </>
      ) : null}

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
