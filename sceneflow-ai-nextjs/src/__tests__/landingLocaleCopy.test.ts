import { readFileSync, readdirSync } from 'fs'
import { join } from 'path'
import { describe, it, expect } from 'vitest'
import enMessages from '../../messages/en.json'
import zhCNMessages from '../../messages/zh-CN.json'
import { LANDING_TRANSLATE_LANGUAGES } from '@/config/landingTranslateLanguages'
import { WORLD_CLASS_LANDING_TRANSLATIONS } from '@/config/landing/worldClassLandingCopy'
import { icuArgumentsMatch } from '@/lib/i18n/glossary'
import { flattenMessages, shouldSkipTranslation } from '../../scripts/lib/landingMessageTranslate'

const ROOT = join(process.cwd(), 'messages')

const REQUIRED_LANDING_KEYS = [
  'hero.ctaPrimaryLaunch',
  'hero.ctaSecondary',
  'hero.ctaSupportingLine',
  'hero.ctaNetworkInvite',
  'hero.chips.0.label',
  'hero.chips.0.detail',
  'twoModes.title',
  'twoModes.cta',
  'pricing.title',
  'pricing.subtitle',
  'pricing.explorerHighlight',
  'exitIntent.startNow',
  'finalCta.cta',
  'finalCta.subtitle',
  'finalCta.ctaSecondary',
  'notify.heading',
  'notify.submit',
  'forFilmmakers.badge',
  'forFilmmakers.heading',
  'forFilmmakers.submit',
] as const

const EXPLORER_PRICE_KEYS = [
  'twoModes.cta',
  'pricing.title',
  'pricing.subtitle',
  'exitIntent.startNow',
  'finalCta.subtitle',
] as const

const OUTDATED_PATTERNS = [
  'August 2026',
  'Summer of Production',
  'July 15',
  'July 22',
  'August 1',
  'Application Window Closes',
  'September cohort',
  'Early Access cohort',
  '/early-access',
  'November 2026',
]

const FOUNDING_CREATOR_BANNED_NAMESPACES = ['hero', 'pricing', 'finalCta', 'notify', 'twoModes'] as const

function hasExplorerPrice(text: string): boolean {
  // ASCII 9, Arabic-Indic ٩, and Bengali ৯.
  return /[9۹৯]/.test(text)
}

function getAtPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, part) => {
    if (current == null || typeof current !== 'object') return undefined
    return (current as Record<string, unknown>)[part]
  }, obj)
}

describe('landing locale copy', () => {
  const localeCodes = LANDING_TRANSLATE_LANGUAGES.map((l) => l.code).filter((c) => c !== 'en')
  const localeFiles = readdirSync(ROOT).filter((f) => f.endsWith('.json') && f !== 'en.json')

  it('includes a messages file for every selector locale', () => {
    for (const code of localeCodes) {
      expect(localeFiles).toContain(`${code}.json`)
    }
  })

  it('mirrors launch-critical landing keys in English messages', () => {
    for (const path of REQUIRED_LANDING_KEYS) {
      const value = getAtPath(enMessages, path)
      expect(typeof value).toBe('string')
    }
    for (const path of EXPLORER_PRICE_KEYS) {
      expect(hasExplorerPrice(String(getAtPath(enMessages, path)))).toBe(true)
    }
    expect(String(enMessages.hero.ctaPrimaryLaunch)).toBe('Launch Studio ($9)')
    expect(String(enMessages.finalCta.cta)).toBe('Explore plans')
    expect(String(enMessages.finalCta.subtitle)).toContain('$9')
    expect(enMessages.hero).not.toHaveProperty('availabilityBadge')
    expect(String(enMessages.forFilmmakers.badge)).toContain('Originals Seed Program')
  })

  it('keeps Founding Creator out of hero, pricing, and Final CTA', () => {
    for (const namespace of FOUNDING_CREATOR_BANNED_NAMESPACES) {
      expect(JSON.stringify((enMessages as Record<string, unknown>)[namespace])).not.toContain(
        'Founding Creator'
      )
    }
    expect(String(enMessages.forFilmmakers.subtitle)).toContain('Founding Creator')
  })

  it('uses Bilibili and Douyin as mainland destinations via placeholders', () => {
    expect(String(enMessages.hero.ctaSupportingLine)).toContain('{longForm}')
    expect(String(zhCNMessages.hero.ctaSupportingLine)).toContain('{longForm}')
    expect(String(enMessages.publishCut.subtitle)).toContain('{longForm}')
  })

  it('translates current hero and Key Features copy in priority locales', () => {
    const paths = [
      'imaginePossibilities.headline',
      'imaginePossibilities.subheadline',
      'imaginePossibilities.categories.drama',
      'imaginePossibilities.categories.podcast',
      'imaginePossibilities.categories.memoir',
      'hero.headline',
      'hero.ctaPrimaryLaunch',
      'keyFeatures.title',
      'keyFeatures.featuresListLabel',
      'keyFeatures.rooms.0.features.0.description',
      'keyFeatures.rooms.0.features.0.learnMore.items.0.title',
      'keyFeatures.rooms.0.features.0.learnMore.items.0.description',
      'keyFeatures.rooms.2.groups.1.features.0.description',
      'keyFeatures.rooms.2.groups.1.features.0.learnMore.items.0.description',
      'productionShowcase.showDetail',
      'productionShowcase.cards.4.title',
      'productionShowcase.cards.5.title',
      'productionShowcase.seriesPanel.headerLabel',
      'productionShowcase.seriesPanel.inputs.drama.seriesSynopsis',
      'productionShowcase.seriesPanel.inputs.podcast.seriesSynopsis',
      'productionShowcase.seriesPanel.inputs.memoir.seriesSynopsis',
      'forFilmmakers.heading',
      'productionAgent.title',
      'productionAgent.scriptBlocks.0.narration',
      'studioAcademy.title',
      'studioAcademy.jitMap.title',
      'studioAcademy.scriptBlocks.0.narration',
      'landingActs.howItWorks.quickLinks.fullWalkthrough',
      'proofWalkthrough.tracks.overview.heading',
      'proofWalkthrough.tracks.automation.shortTabLabel',
      'proofWalkthrough.tracks.review.heading',
      'proofWalkthrough.tracks.director.heading',
      'proofWalkthrough.ui.watchPromoMasterCta',
      'videoServicesExtras.modularAddons.heading',
      'videoServicesExtras.trustStrip.photosNeverTrainAi',
      'nav.vspSolutionNav',
      'nav.creatorsSolutionNav',
      'hero.scrollToSolutions',
      'audienceSolutions.eyebrow',
      'audienceSolutions.headlineAccent',
      'audienceSolutions.subtitle',
      'solutionPages.vsp.headlineAccent',
      'solutionPages.creators.headlineAccent',
      'solutionPages.filmmakers.headlineAccent',
      'hero.subheadline',
      'landingActs.howItWorks.headline',
      'landingActs.howItWorks.quickLinks.longformOrchestration',
      'longformOrchestration.headlineAccent',
      'longformOrchestration.manualTitle',
      'longformOrchestration.platformTitle',
      'longformOrchestration.ctaStart',
    ] as const
    for (const code of ['es', 'pt', 'hi', 'zh-CN', 'ar', 'th', 'ja', 'ko', 'de', 'fr', 'it', 'nl', 'ru']) {
      const localeMessages = JSON.parse(readFileSync(join(ROOT, `${code}.json`), 'utf8')) as Record<
        string,
        unknown
      >
      for (const path of paths) {
        const value = String(getAtPath(localeMessages, path))
        const source = String(getAtPath(enMessages, path))
        expect(value.length, `${code} ${path}`).toBeGreaterThanOrEqual(2)
        expect(value, `${code} ${path} is still English`).not.toBe(source)
      }
    }
  })

  it('names the footer trust section Trust & Safety in English', () => {
    const footer = enMessages.footer as { legal?: string; links?: { trustSafety?: string } }
    expect(footer.legal).toBe('Trust & Safety')
    expect(footer.legal).not.toBe('Legal')
    expect(footer.links?.trustSafety).toBe('Trust & Safety')
  })

  for (const code of localeCodes) {
    it(`syncs September landing keys for ${code}`, () => {
      const localeMessages = JSON.parse(
        readFileSync(join(ROOT, `${code}.json`), 'utf8')
      ) as Record<string, unknown>

      for (const path of REQUIRED_LANDING_KEYS) {
        const value = getAtPath(localeMessages, path)
        expect(typeof value, `${code} missing ${path}`).toBe('string')
      }

      for (const path of EXPLORER_PRICE_KEYS) {
        expect(hasExplorerPrice(String(getAtPath(localeMessages, path)))).toBe(true)
      }

      const ctaPrimary = String(getAtPath(localeMessages, 'hero.ctaPrimaryLaunch'))
      const finalSubtitle = String(getAtPath(localeMessages, 'finalCta.subtitle'))
      const pricingSubtitle = String(getAtPath(localeMessages, 'pricing.subtitle'))

      expect(ctaPrimary.length).toBeGreaterThan(4)
      expect(finalSubtitle.length).toBeGreaterThan(20)
      expect(pricingSubtitle.length).toBeGreaterThan(20)

      const allStrings = REQUIRED_LANDING_KEYS.map((path) =>
        String(getAtPath(localeMessages, path))
      ).join('\n')
      for (const pattern of OUTDATED_PATTERNS) {
        expect(allStrings).not.toContain(pattern)
      }

      for (const namespace of FOUNDING_CREATOR_BANNED_NAMESPACES) {
        expect(JSON.stringify(localeMessages[namespace] ?? {})).not.toContain('Founding Creator')
      }

      const footer = localeMessages.footer as { legal?: string; links?: { trustSafety?: string } }
      expect(footer.legal, `${code} footer.legal`).toBeTruthy()
      expect(footer.links?.trustSafety, `${code} footer.links.trustSafety`).toBeTruthy()
      expect(footer.legal).toBe(footer.links?.trustSafety)
    })

    it(`enforces zero missing keys, structural parity, ICU validity, and zero SFAI leaks for ${code}`, () => {
      const enFlat = flattenMessages(enMessages)
      const localeMessages = JSON.parse(
        readFileSync(join(ROOT, `${code}.json`), 'utf8')
      ) as Record<string, unknown>
      const locFlat = flattenMessages(localeMessages)

      // 1. Zero missing keys vs en.json
      const missingKeys = Object.keys(enFlat).filter((k) => locFlat[k] === undefined)
      expect(missingKeys, `${code} missing keys vs en.json`).toEqual([])

      // 2. Structural leaves (IDs, hrefs, hashes, icons) match en.json byte-for-byte
      const structuralMismatches: string[] = []
      const icuMismatches: string[] = []
      const sfaiLeaks: string[] = []
      const leakRe = /sfa[ia][a-z0-9_]|sfa[a-z_]*term|\bSFAI\b|एसएफएआई|مصطلح غرفة الفحص|ข้อกำหนดห้องพัก/i

      for (const [k, enVal] of Object.entries(enFlat)) {
        const locVal = locFlat[k]
        if (shouldSkipTranslation(k, enVal)) {
          if (locVal !== enVal) {
            structuralMismatches.push(`${k}: expected "${enVal}", got "${locVal}"`)
          }
          continue
        }
        if (k === 'hero.videoLanguageCount') {
          if (!locVal.startsWith('{count, plural,') || !locVal.includes('other {')) {
            icuMismatches.push(`${k}: "${locVal}"`)
          }
        } else if (!icuArgumentsMatch(enVal, locVal)) {
          icuMismatches.push(`${k}: en="${enVal}" vs ${code}="${locVal}"`)
        }
        if (leakRe.test(locVal)) {
          sfaiLeaks.push(`${k}: "${locVal}"`)
        }
      }

      expect(structuralMismatches, `${code} structural mismatches`).toEqual([])
      expect(icuMismatches, `${code} ICU mismatches`).toEqual([])
      expect(sfaiLeaks, `${code} SFAI glossary leaks`).toEqual([])

      // 3. Pricing tier subscription IDs and feature counts align with PricingTierGrid
      const subs = getAtPath(localeMessages, 'pricing.plans.subscriptions') as Array<{
        id: string
        features: string[]
      }>
      expect(subs.map((s) => s.id)).toEqual(['hobbyist', 'express', 'starter', 'pro', 'studio'])
      expect(subs[3].features.length).toBe(8)
      expect(getAtPath(localeMessages, 'trustSafeguard.ctaPolicyHref')).toBe('/trust-safety')

      // 4. Canonical TypeScript studioLanding copy mirrors JSON catalog 100%
      const tsStudioKey = code as keyof typeof WORLD_CLASS_LANDING_TRANSLATIONS
      if (tsStudioKey in WORLD_CLASS_LANDING_TRANSLATIONS) {
        const tsFlat = flattenMessages({ studioLanding: WORLD_CLASS_LANDING_TRANSLATIONS[tsStudioKey] })
        for (const [sk, sv] of Object.entries(tsFlat)) {
          expect(locFlat[sk], `${code} ${sk}`).toBe(sv)
        }
      }
    })
  }
})
