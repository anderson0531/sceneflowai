'use client'

import dynamic from 'next/dynamic'
import { useLocale } from 'next-intl'
import { Header } from './components/Header'
import { ImaginePossibilitiesHero } from '@/components/landing/ImaginePossibilitiesHero'
import { DualTrackGatewayStrip } from '@/components/landing/DualTrackGatewayStrip'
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

export default function LandingPageClient() {
  const locale = useLocale()
  const prelaunchOnly = isPrelaunchAccessModeEnabled()

  return (
    <div id="main-content" className="min-h-screen bg-gray-950 text-white overflow-x-clip">
      <PersistLandingLocale />
      <AttributionCapture vertical="general" />
      <Header />
      <FloatingCTA />
      {prelaunchOnly ? <PrelaunchAccessModal /> : null}
      {prelaunchOnly ? <ExitIntentPopup /> : null}

      {/* 1. Full-Bleed Cinematic 6-Genre Dubbed Trailer Showcase */}
      <ImaginePossibilitiesHero />

      {/* 1b. Dual-Track Self-Selection Strip (Global Creators vs. White-Label VSPs) */}
      <DualTrackGatewayStrip />

      {/* 1c. Shared Blueprint & 15-Chapter Storyboard Player (< 30 Min vs Full 4K Production) */}
      <BlueprintStoryboardSpotlight />

      {/* 2. Guided 4-Room Studio Visual Tour (Creator / Business Lens) */}
      <StudioGuidedTourSection />

      {/* 2b. Interactive 10-Station Scene Production Line (Expert Baseline + Voice/Text Directing) */}
      <SceneProductionLineSection />

      {/* 3. Playable Production Examples Across 6 Genres */}
      <ProductionExamplesSection />

      {/* 4. Featured Interactive Longform Blueprint · 1-Hour+ Feature OR Multi-Episode Series */}
      <LongformCinemaCraftShowcase
        variant="studio"
        locale={resolveClientPortalLocale(locale)}
      />

      {/* 4b. Solo AI Film Studio & Living-Room Smart TV Indie Monetization */}
      <IndieCreatorMonetizationSection />

      {/* 5. Video Business Engine & Monthly Profit Estimator */}
      <VideoServicesSpotlightSection />

      {/* 5b. SceneFlow Immersive Tour — 60+ Min Agent-Directed Living Property Explorer */}
      <ImmersiveTourSpotlightSection />

      {/* 6. Curated Studio Capabilities Explorer */}
      <KeyFeaturesSection />

      {/* 7. Zero-Learning-Curve Studio Academy Onboarding + Pricing */}
      <StudioAcademyGuaranteeStrip />
      <PricingCredits />

      {/* 8. Trust, IP Safeguard & Google Cloud Infrastructure + Originals Seed */}
      <TrustSafeguardSection />
      <ForFilmmakersSection />

      {/* 8b. Founding Team & Leadership */}
      <FounderSection />

      {/* 9. High-Contrast Final CTA & Footer */}
      <FinalCTA />
      <Footer />
    </div>
  )
}
