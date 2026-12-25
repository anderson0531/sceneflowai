import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const readSource = (relPath: string) => readFileSync(join(ROOT, relPath), 'utf8')

describe('Landing Page 4-Act Narrative Flow & Three-Audience Solution Architecture', () => {
  it('follows Hero -> Act 1 (3 Audience Focus Cards: VSP, Social Creators, Filmmakers) -> Act 2 (6 Playable Formats) -> Act 3 (How It Works + Walkthrough) -> Pricing -> Trust', () => {
    const landing = readSource('src/app/LandingPageClient.tsx')

    const orderedMarkers = [
      '<ImaginePossibilitiesHero />',
      'id="what-is-sceneflow"',
      '<AudiencePathwaysSection />',
      '<ProductionExamplesSection />',
      'id="how-it-works"',
      '<HowItWorksThreeStepSection',
      '<SeriesToPromoWalkthroughSection',
      '<StudioGuidedTourSection />',
      '<SceneProductionLineSection',
      '<KeyFeaturesSection />',
      '<PricingCredits />',
      '<TrustSafeguardSection />',
    ]

    let lastIdx = -1
    for (const marker of orderedMarkers) {
      const idx = landing.indexOf(marker)
      expect(idx, `expected ${marker} in LandingPageClient.tsx`).toBeGreaterThan(lastIdx)
      lastIdx = idx
    }

    // Streamlined homepage defaults: deep-dive breakdown collapsed & heavy persona walls offloaded to /for/*
    expect(landing).toContain('useState(false)')
    expect(landing).not.toContain('<ImmersiveTourSpotlightSection')
    expect(landing).not.toContain('<LongformCinemaCraftShowcase')
    expect(landing).not.toContain('<VideoServicesSpotlightSection')
    expect(landing).not.toContain('<IndieCreatorMonetizationSection')
    expect(landing).not.toContain('<ForFilmmakersSection')

    // Legacy hash anchors preserved cleanly for deep links
    expect(landing).toContain('<span id="studio-tour" />')
    expect(landing).toContain('<span id="scene-production-line" />')
    expect(landing).toContain('<span id="key-features" />')
    expect(landing).toContain('<span id="white-label-studios" />')
  })

  it('presents a 3-Step Autopilot + Director Control flow, keeps vertical hubs & Longform Craft inside VideoServicesSpotlightSection (/for/vsp), and moves 8K 360° orbiter to /for/real-estate', () => {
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
    // Unbundled Operator Pro / Agency Scale economics aligned with $149/$349/$699 packages
    expect(vsp).toContain('$149')
    expect(vsp).toContain('$699')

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

  it('synchronizes Header 3-button persona navigation (VSP, Social Creators, Filmmakers) + How It Works + Pricing and wires Footer solution links cleanly', () => {
    const header = readSource('src/app/components/Header.tsx')
    const footer = readSource('src/app/components/Footer.tsx')

    const vspIdx = header.indexOf('data-testid="nav-btn-vsp"')
    const creatorsIdx = header.indexOf('data-testid="nav-btn-creators"')
    const filmmakersIdx = header.indexOf('data-testid="nav-btn-filmmakers"')
    const howIdx = header.indexOf("scrollToSection('how-it-works')")
    const pricingIdx = header.indexOf("scrollToSection('credit-pricing')")

    expect(vspIdx).toBeGreaterThan(-1)
    expect(creatorsIdx).toBeGreaterThan(vspIdx)
    expect(filmmakersIdx).toBeGreaterThan(creatorsIdx)
    expect(howIdx).toBeGreaterThan(filmmakersIdx)
    expect(pricingIdx).toBeGreaterThan(howIdx)

    expect(header).not.toContain('Immersive Tour™')
    expect(footer).not.toContain('immersiveTourFull')
    expect(footer).toContain('/for/vsp')
    expect(footer).toContain('/for/creators')
    expect(footer).toContain('/for/filmmakers')
    expect(footer).toContain('/for/real-estate')
  })
})
