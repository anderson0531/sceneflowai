import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const readSource = (relPath: string) => readFileSync(join(ROOT, relPath), 'utf8')

describe('Landing Page 4-Act Narrative Flow & Two-Perspective Clarity Architecture', () => {
  it('follows Hero -> Act 1 (2-Perspective Anchor + 6 Playable Formats, zero White-Label leakage) -> Act 2 (3-Step Flow -> Live Walkthrough -> Blueprint) -> Act 3 (How to Monetize) -> Pricing -> Trust', () => {
    const landing = readSource('src/app/LandingPageClient.tsx')

    const orderedMarkers = [
      '<ImaginePossibilitiesHero />',
      'id="what-is-sceneflow"',
      '<PerspectiveIdentityStrip',
      '<ProductionExamplesSection />',
      'id="how-it-works"',
      '<HowItWorksThreeStepSection',
      '<SeriesToPromoWalkthroughSection',
      '<BlueprintStoryboardSpotlight />',
      '<StudioGuidedTourSection />',
      '<SceneProductionLineSection',
      '<KeyFeaturesSection />',
      '<StudioAcademyGuaranteeStrip />',
      '<DualTrackGatewayStrip',
      '<IndieCreatorMonetizationSection />',
      '<VideoServicesSpotlightSection />',
      '<PricingCredits />',
      '<TrustSafeguardSection />',
    ]

    let lastIdx = -1
    for (const marker of orderedMarkers) {
      const idx = landing.indexOf(marker)
      expect(idx, `expected ${marker} in LandingPageClient.tsx`).toBeGreaterThan(lastIdx)
      lastIdx = idx
    }

    // Streamlined homepage defaults: deep-dive breakdown collapsed & single active monetization track ('whitelabel' primary B2B VSP track)
    expect(landing).toContain("useState<MonetizeTrackFilter>('whitelabel')")
    expect(landing).toContain('useState(false)')
    expect(landing).not.toContain('<ImmersiveTourSpotlightSection')
    // LongformCinemaCraftShowcase (Memoir + Real Estate Underwriting) belongs in Path 2 White-Label, NOT Act 1
    expect(landing).not.toContain('<LongformCinemaCraftShowcase')

    // Legacy hash anchors preserved when studio deep-dive or Path 2 are collapsed
    expect(landing).toContain('<span id="studio-tour" />')
    expect(landing).toContain('<span id="scene-production-line" />')
    expect(landing).toContain('<span id="key-features" />')
    expect(landing).toContain('<span id="longform-differentiation" />')
  })

  it('presents a 3-Step Autopilot + Director Control flow, keeps vertical hubs & Longform Craft inside Path 2, and moves 8K 360° orbiter to /for/real-estate', () => {
    const threeStep = readSource('src/components/landing/HowItWorksThreeStepSection.tsx')
    expect(threeStep).toContain('Blueprint & Continuity Lock')
    expect(threeStep).toContain('Automated Scene Production')
    expect(threeStep).toContain('Review, Dub & Deliver 4K Masters')
    expect(threeStep).toContain('href="/walkthrough"')
    expect(threeStep).toContain('data-testid="toggle-studio-deep-dive"')

    const vsp = readSource('src/components/landing/VideoServicesSpotlightSection.tsx')
    expect(vsp).toContain('id="immersive-tour"')
    expect(vsp).toContain('id="longform-differentiation"')
    expect(vsp).toContain('<LongformCinemaCraftShowcase')
    expect(vsp).toContain('href="/for/real-estate"')
    expect(vsp).toContain('href="/for/funeral-homes"')
    expect(vsp).toContain('href="/for/indie-studios"')
    // Non-colliding example client offer ladder ($49 / $129 / $750) firewalled from SaaS ($149 / $599)
    expect(vsp).toContain("price: '$49'")
    expect(vsp).toContain("price: '$129'")
    expect(vsp).toContain("price: '$750'")

    const realEstate = readSource('src/components/marketing/RealEstateVerticalPage.tsx')
    expect(realEstate).toContain('Room360Viewer')
    expect(realEstate).toContain('data-testid="real-estate-360-orbiter-section"')
  })

  it('organizes PerspectiveIdentityStrip & DualTrackGatewayStrip cleanly into Creators vs White-Label Video Service Providers without top-level Real Estate leakage', () => {
    const strip = readSource('src/components/landing/PerspectiveIdentityStrip.tsx')
    expect(strip).toContain('data-testid="perspective-identity-strip"')
    expect(strip).toContain('Independent Creators & Filmmakers')
    expect(strip).toContain('White-Label Video Service Providers')

    const hub = readSource('src/components/landing/DualTrackGatewayStrip.tsx')

    // Zero decorative placeholder images in the Two Ways to Build / How to Monetize hub
    expect(hub).not.toContain('<img')
    expect(hub).not.toContain('indie-smart-tv-studio.jpg')
    expect(hub).not.toContain('portal-poster.webp')

    // Act 03 How to Monetize framing + clean 2-perspective taxonomy
    expect(hub).toContain('id="monetize"')
    expect(hub).toContain('How to Monetize SceneFlow')
    expect(hub).toContain('Cinematic Series & Movies')
    expect(hub).toContain('Documentary Series')
    expect(hub).toContain('Automated Podcast Series')
    expect(hub).toContain('White-Label Video Service Providers')
    expect(hub).toContain('Branded Client Production Studio')
    expect(hub).toContain('Video Memoirs')
    expect(hub).toContain('Brand & Promo Films')
    expect(hub).not.toContain('href="/tour/demo"')
    expect(hub).not.toContain('Path 2: White-Label & Real Estate')
  })

  it('covers Cinematic, Documentary, and Automated Podcast Series in Path 1 Creator Monetization', () => {
    const social = readSource('src/components/landing/IndieCreatorMonetizationSection.tsx')
    expect(social).toContain('Path 1 · Social Media &amp; Smart TV Monetization · With Automation')
    expect(social).toContain('Lane 1 · Cinematic Series')
    expect(social).toContain('Lane 2 · Documentary Series')
    expect(social).toContain('Lane 3 · Podcast Series')
    expect(social).toContain('Automated Video Podcast &amp; Visual-Essay Series')
  })

  it('synchronizes Header navigation in exact 5-Act reading order and removes end-customer Immersive Tour from primary Header & Footer', () => {
    const header = readSource('src/app/components/Header.tsx')
    const footer = readSource('src/app/components/Footer.tsx')

    const whatIdx = header.indexOf("scrollToSection('what-is-sceneflow')")
    const howIdx = header.indexOf("scrollToSection('how-it-works')")
    const monetizeIdx = header.indexOf("scrollToSection('monetize')")
    const pricingIdx = header.indexOf("scrollToSection('credit-pricing')")
    const trustIdx = header.indexOf("scrollToSection('trust-safety')")

    expect(whatIdx).toBeGreaterThan(-1)
    expect(howIdx).toBeGreaterThan(whatIdx)
    expect(monetizeIdx).toBeGreaterThan(howIdx)
    expect(pricingIdx).toBeGreaterThan(monetizeIdx)
    expect(trustIdx).toBeGreaterThan(pricingIdx)

    expect(header).toContain('/for/real-estate')
    expect(header).not.toContain('Immersive Tour™')
    expect(footer).not.toContain('immersiveTourFull')
    expect(footer).toContain('/for/real-estate')
  })
})
