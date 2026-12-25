import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { isPublicRoute } from '@/constants/publicRoutes'
import {
  OMNI_MODEL_ID,
  quoteGenerationCredits,
} from '@/lib/credits/quoteGenerationCredits'

const ROOT = process.cwd()

function readRepo(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

describe('P0 VSP Wholesale Video Upscale Fix', () => {
  it('passes userId: dbUserId to resolveGenerationQuote in /api/segments/[segmentId]/upscale-video', () => {
    const src = readRepo('src/app/api/segments/[segmentId]/upscale-video/route.ts')
    expect(src).toContain('resolveGenerationQuote({')
    expect(src).toContain('userId: dbUserId')
  })

  it('discounts Omni 360p -> 1080p and 360p -> 720p upscales for VSP subscribers vs retail', () => {
    const retail1080 = quoteGenerationCredits({
      kind: 'clip',
      provider: 'google_vertex',
      model: OMNI_MODEL_ID,
      resolution: '1080p',
      operationOverride: 'omni_upscale_360p_to_1080p',
      units: 15,
      durationSeconds: 15,
      tierName: 'explorer',
    })
    const pro1080 = quoteGenerationCredits({
      kind: 'clip',
      provider: 'google_vertex',
      model: OMNI_MODEL_ID,
      resolution: '1080p',
      operationOverride: 'omni_upscale_360p_to_1080p',
      units: 15,
      durationSeconds: 15,
      tierName: 'pro',
    })
    const scale1080 = quoteGenerationCredits({
      kind: 'clip',
      provider: 'google_vertex',
      model: OMNI_MODEL_ID,
      resolution: '1080p',
      operationOverride: 'omni_upscale_360p_to_1080p',
      units: 15,
      durationSeconds: 15,
      tierName: 'studio',
    })

    expect(pro1080.credits).toBeLessThan(retail1080.credits)
    expect(scale1080.credits).toBeLessThan(pro1080.credits)
    // 15s * $0.0695/s = $1.0425 COGS => Pro 1.35x = 141 cr, Scale 1.30x = 136 cr, Retail 2.0x = 209 cr
    expect(pro1080.credits).toBeLessThanOrEqual(150)
    expect(retail1080.credits).toBeGreaterThanOrEqual(200)
  })
})

describe('3-Button Navigation, Decluttered Homepage & 3 Dedicated Persona Sub-Pages', () => {
  it('treats /for/vsp, /for/creators, and /for/filmmakers as public routes without studio sidebar', () => {
    expect(isPublicRoute('/for/vsp')).toBe(true)
    expect(isPublicRoute('/for/creators')).toBe(true)
    expect(isPublicRoute('/for/filmmakers')).toBe(true)
  })

  it('publishes the 3 persona navigation buttons (VSP, Social Creators, Filmmakers) in Header.tsx', () => {
    const header = readRepo('src/app/components/Header.tsx')
    expect(header).toContain('href="/for/vsp"')
    expect(header).toContain('href="/for/creators"')
    expect(header).toContain('href="/for/filmmakers"')
    expect(header).toContain('data-testid="nav-btn-vsp"')
    expect(header).toContain('data-testid="nav-btn-creators"')
    expect(header).toContain('data-testid="nav-btn-filmmakers"')
  })

  it('keeps the Hero uncluttered without early jump buttons so it flows cleanly into AudiencePathwaysSection, and clears the tablet quick-nav rail', () => {
    const landing = readRepo('src/app/LandingPageClient.tsx')
    const hero = readRepo('src/components/landing/ImaginePossibilitiesHero.tsx')
    const pathways = readRepo('src/components/landing/AudiencePathwaysSection.tsx')
    const i18nCopy = readRepo('src/config/landing/landingSectionsI18nCopy.ts')
    const footer = readRepo('src/app/components/Footer.tsx')
    const finalCta = readRepo('src/app/components/FinalCTA.tsx')

    // Hero flows cleanly into the 3 audience cards with zero premature CTA / jump button walls
    expect(hero).not.toContain('data-testid="hero-solutions-router"')
    expect(hero).not.toContain('View Credit Pricing')
    expect(hero).not.toContain('Request Pre-Launch Access')
    expect(hero).toContain('data-testid="hero-scroll-to-solutions"')
    expect(hero).toContain('min-h-[88dvh] sm:min-h-[92dvh]')
    // Tablet (md..lg) top controls offset clears the ~105px two-row tablet header
    expect(hero).toContain('top-14 sm:top-16 md:top-28 xl:top-20')

    // Homepage flows directly from Hero -> AudiencePathwaysSection -> ProductionExamples -> HowItWorks -> Pricing
    expect(landing).toContain('<AudiencePathwaysSection />')
    expect(landing).not.toContain('<VideoServicesSpotlightSection')
    expect(landing).not.toContain('<IndieCreatorMonetizationSection')
    expect(landing).not.toContain('<ForFilmmakersSection')

    expect(pathways).toContain("href: '/for/vsp'")
    expect(pathways).toContain("href: '/for/creators'")
    expect(pathways).toContain("href: '/for/filmmakers'")
    expect(pathways).toContain("useTranslations('audienceSolutions')")
    expect(pathways).toContain('mx-auto max-w-2xl lg:max-w-none')
    expect(i18nCopy).toContain('Up to 75%')
    expect(i18nCopy).toContain('Engineered to Power')
    expect(i18nCopy).toContain('Intelligent Automated Video Production Platform · Concept to Publishing')
    expect(i18nCopy).toContain('automated script generation and optimization')
    expect(i18nCopy).toContain('automated visual review and editing')
    expect(i18nCopy).toContain('automated publishing')
    expect(pathways).not.toContain('Built First for')
    expect(pathways).not.toContain('Primary Focus')
    expect(i18nCopy).not.toContain('Built First for')
    expect(i18nCopy).not.toContain('Primary Focus')

    // Footer & FinalCTA support cross-page fallback routing from /for/* sub-pages
    expect(footer).toContain("href: '/for/vsp'")
    expect(footer).toContain("href: '/for/creators'")
    expect(footer).toContain("href: '/for/filmmakers'")
    expect(footer).toContain('window.location.href = `${base}/#${sectionId}`')
    expect(finalCta).toContain('window.location.href = `${base}/#how-it-works`')
  })

  it('mounts each refocused persona sub-page cleanly with NextIntlClientProvider and mobile summary cards', () => {
    const vspRoute = readRepo('src/app/for/vsp/page.tsx')
    const creatorsRoute = readRepo('src/app/for/creators/page.tsx')
    const filmmakersRoute = readRepo('src/app/for/filmmakers/page.tsx')

    for (const route of [vspRoute, creatorsRoute, filmmakersRoute]) {
      expect(route).toContain('NextIntlClientProvider')
      expect(route).toContain('loadLandingPageMessages')
    }

    const vspPage = readRepo('src/components/marketing/VspSolutionPage.tsx')
    const creatorsPage = readRepo('src/components/marketing/SocialCreatorsSolutionPage.tsx')
    const filmmakersPage = readRepo('src/components/marketing/FilmmakersSolutionPage.tsx')
    const i18nCopy = readRepo('src/config/landing/landingSectionsI18nCopy.ts')

    expect(vspPage).toContain('<VideoServicesSpotlightSection />')
    expect(vspPage).toContain("useTranslations('solutionPages.vsp')")
    expect(vspPage).toContain('data-testid="vsp-rate-cards-mobile"')
    expect(vspPage).not.toContain('py-18')
    expect(creatorsPage).toContain('<IndieCreatorMonetizationSection />')
    expect(creatorsPage).toContain("useTranslations('solutionPages.creators')")
    expect(filmmakersPage).toContain('<ForFilmmakersSection />')
    expect(filmmakersPage).toContain("useTranslations('solutionPages.filmmakers')")
    expect(filmmakersPage).toContain('data-testid="filmmaker-cost-cards-mobile"')
    expect(filmmakersPage).not.toContain('py-18')
    expect(i18nCopy).toContain('$699')
    expect(i18nCopy).toContain('$20.86')
    expect(i18nCopy).toContain('75%')
  })
})
