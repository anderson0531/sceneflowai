import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const readSource = (relPath: string) => readFileSync(join(ROOT, relPath), 'utf8')

describe('Landing Page 4-Act Narrative Flow & How to Monetize Architecture', () => {
  it('follows Hero -> What SceneFlow Is -> How SceneFlow Works -> How to Monetize -> Pricing -> Trust', () => {
    const landing = readSource('src/app/LandingPageClient.tsx')

    const orderedMarkers = [
      '<ImaginePossibilitiesHero />',
      'id="what-is-sceneflow"',
      '<ProductionExamplesSection />',
      '<LongformCinemaCraftShowcase',
      'id="how-it-works"',
      '<BlueprintStoryboardSpotlight />',
      '<StudioGuidedTourSection />',
      '<SceneProductionLineSection />',
      '<KeyFeaturesSection />',
      '<StudioAcademyGuaranteeStrip />',
      '<DualTrackGatewayStrip',
      '<IndieCreatorMonetizationSection />',
      '<VideoServicesSpotlightSection />',
      '<ImmersiveTourSpotlightSection />',
      '<PricingCredits />',
      '<TrustSafeguardSection />',
    ]

    let lastIdx = -1
    for (const marker of orderedMarkers) {
      const idx = landing.indexOf(marker)
      expect(idx, `expected ${marker} in LandingPageClient.tsx`).toBeGreaterThan(lastIdx)
      lastIdx = idx
    }
  })

  it('removes placeholder images from DualTrackGatewayStrip and organizes How to Monetize into Social Media Automation vs White-Label', () => {
    const hub = readSource('src/components/landing/DualTrackGatewayStrip.tsx')

    // Zero decorative placeholder images in the Two Ways to Build / How to Monetize hub
    expect(hub).not.toContain('<img')
    expect(hub).not.toContain('indie-smart-tv-studio.jpg')
    expect(hub).not.toContain('portal-poster.webp')

    // Act 03 How to Monetize framing + taxonomy
    expect(hub).toContain('id="monetize"')
    expect(hub).toContain('How to Monetize SceneFlow')
    expect(hub).toContain('Social Media &amp; Smart TV Monetization')
    expect(hub).toContain('With Automation')
    expect(hub).toContain('Cinematic Series & Movies')
    expect(hub).toContain('Documentary Series')
    expect(hub).toContain('Automated Podcast Series')
    expect(hub).toContain('White-Label Client Studios')
    expect(hub).toContain('Video Memoirs')
    expect(hub).toContain('Real Estate + 8K 360° Tours™')
  })

  it('covers Cinematic, Documentary, and Automated Podcast Series in Path 1 Social Media Monetization', () => {
    const social = readSource('src/components/landing/IndieCreatorMonetizationSection.tsx')
    expect(social).toContain('Path 1 · Social Media &amp; Smart TV Monetization · With Automation')
    expect(social).toContain('Lane 1 · Cinematic Series')
    expect(social).toContain('Lane 2 · Documentary Series')
    expect(social).toContain('Lane 3 · Podcast Series')
    expect(social).toContain('Automated Video Podcast &amp; Visual-Essay Series')
  })

  it('synchronizes Header navigation in exact 5-Act reading order', () => {
    const header = readSource('src/app/components/Header.tsx')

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
  })
})
