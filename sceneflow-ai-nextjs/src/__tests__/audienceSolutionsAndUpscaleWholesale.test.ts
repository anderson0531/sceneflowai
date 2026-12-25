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

  it('declutters LandingPageClient.tsx onto AudiencePathwaysSection and offloads deep-dive walls to sub-pages', () => {
    const landing = readRepo('src/app/LandingPageClient.tsx')
    const hero = readRepo('src/components/landing/ImaginePossibilitiesHero.tsx')
    const pathways = readRepo('src/components/landing/AudiencePathwaysSection.tsx')

    expect(hero).toContain('data-testid="hero-solutions-router"')
    expect(hero).toContain('href="/for/vsp"')
    expect(hero).toContain('href="/for/creators"')
    expect(hero).toContain('href="/for/filmmakers"')

    expect(landing).toContain('<AudiencePathwaysSection />')
    expect(landing).not.toContain('<VideoServicesSpotlightSection')
    expect(landing).not.toContain('<IndieCreatorMonetizationSection')
    expect(landing).not.toContain('<ForFilmmakersSection')

    expect(pathways).toContain('href: \'/for/vsp\'')
    expect(pathways).toContain('href: \'/for/creators\'')
    expect(pathways).toContain('href: \'/for/filmmakers\'')
    expect(pathways).toContain('Up to 75%')
  })

  it('mounts each refocused persona sub-page cleanly with NextIntlClientProvider', () => {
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

    expect(vspPage).toContain('<VideoServicesSpotlightSection />')
    expect(vspPage).toContain('$699')
    expect(creatorsPage).toContain('<IndieCreatorMonetizationSection />')
    expect(creatorsPage).toContain('$20.86')
    expect(filmmakersPage).toContain('<ForFilmmakersSection />')
    expect(filmmakersPage).toContain('75%')
  })
})
