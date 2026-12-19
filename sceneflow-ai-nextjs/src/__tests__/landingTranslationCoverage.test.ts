import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import enMessages from '../../messages/en.json'
import { LANDING_TRANSLATE_LANGUAGES } from '@/config/landingTranslateLanguages'
import { mergeMessages } from '@/i18n/mergeMessages'
import { Header } from '@/app/components/Header'
import { Footer } from '@/app/components/Footer'
import { BlueprintStoryboardSpotlight } from '@/components/landing/BlueprintStoryboardSpotlight'
import { HowItWorksThreeStepSection } from '@/components/landing/HowItWorksThreeStepSection'
import { SceneProductionLineSection } from '@/components/landing/SceneProductionLineSection'
import { DualTrackGatewayStrip } from '@/components/landing/DualTrackGatewayStrip'
import { PerspectiveIdentityStrip } from '@/components/landing/PerspectiveIdentityStrip'
import { IndieCreatorMonetizationSection } from '@/components/landing/IndieCreatorMonetizationSection'
import { ImmersiveTourSpotlightSection } from '@/components/landing/ImmersiveTourSpotlightSection'
import { FounderSection } from '@/app/components/FounderSection'
import KeyFeaturesSection from '@/components/landing/KeyFeaturesSection'
import PricingCredits from '@/components/landing/PricingCredits'
import { TrustSafeguardSection } from '@/components/landing/TrustSafeguardSection'

vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: null, status: 'unauthenticated' }),
  signOut: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}))

const MESSAGES_DIR = join(process.cwd(), 'messages')

function loadMergedMessages(locale: string): Record<string, unknown> {
  if (locale === 'en') return enMessages as unknown as Record<string, unknown>
  const loc = JSON.parse(readFileSync(join(MESSAGES_DIR, `${locale}.json`), 'utf8')) as Record<
    string,
    unknown
  >
  return mergeMessages(enMessages as unknown as Record<string, unknown>, loc)
}

function renderInLocale(locale: string, element: React.ReactElement): string {
  const messages = loadMergedMessages(locale)
  return renderToStaticMarkup(
    React.createElement(NextIntlClientProvider, { locale, messages }, element)
  )
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&rsquo;/g, '’')
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
}

describe('Landing Page Multi-Language DOM Translation Coverage', () => {
  const nonEnLocales = LANDING_TRANSLATE_LANGUAGES.map((l) => l.code).filter((c) => c !== 'en')

  it('populates all newly localized landing namespaces across all 13 non-English UI locales', () => {
    const spotChecks: Array<{ path: string; enText: string }> = [
      { path: 'nav.whatItIs', enText: 'What It Is' },
      { path: 'nav.howItWorks', enText: 'How It Works' },
      { path: 'nav.howToMonetize', enText: 'How to Monetize' },
      { path: 'landingActs.whatIs.headline', enText: enMessages.landingActs.whatIs.headline },
      { path: 'perspectiveAnchor.headlineAccent', enText: enMessages.perspectiveAnchor.headlineAccent },
      { path: 'perspectiveAnchor.creator.title', enText: enMessages.perspectiveAnchor.creator.title },
      { path: 'perspectiveAnchor.provider.title', enText: enMessages.perspectiveAnchor.provider.title },
      { path: 'howItWorksSimple.step1.title', enText: 'Blueprint & Continuity Lock' },
      { path: 'howItWorksSimple.openAtlasCta', enText: 'Explore Full Studio Walkthrough' },
      { path: 'blueprintSpotlight.titleAccent', enText: 'Under 30 Minutes' },
      {
        path: 'sceneProductionLine.titleLead',
        enText: 'Start With an Expert Baseline.',
      },
      { path: 'monetizeHub.titleAccent', enText: 'Two Automated Revenue Models.' },
      { path: 'indieMonetization.titleAccent', enText: 'Own Smart TV & Social Reach.' },
      {
        path: 'videoServicesExtras.ladderTitle',
        enText: enMessages.videoServicesExtras.ladderTitle,
      },
      { path: 'immersiveTour.titleLead', enText: 'Elevate Real Estate Packages With' },
      { path: 'pricingExtras.tableTitle', enText: enMessages.pricingExtras.tableTitle },
      { path: 'founderSection.titleAccent', enText: 'Enterprise Cloud Veteran' },
    ]

    for (const locale of nonEnLocales) {
      const msgs = JSON.parse(readFileSync(join(MESSAGES_DIR, `${locale}.json`), 'utf8')) as Record<
        string,
        unknown
      >
      for (const { path, enText } of spotChecks) {
        const val = path.split('.').reduce<unknown>((cur, part) => {
          if (cur && typeof cur === 'object') return (cur as Record<string, unknown>)[part]
          return undefined
        }, msgs)
        expect(typeof val, `${locale}.${path} should exist`).toBe('string')
        expect(String(val).trim().length, `${locale}.${path} non-empty`).toBeGreaterThan(1)
        expect(val, `${locale}.${path} should not remain English`).not.toBe(enText)
      }
    }
  })

  for (const { locale, scriptRe } of [
    { locale: 'th', scriptRe: /[\u0E00-\u0E7F]/ },
    { locale: 'ja', scriptRe: /[\u3040-\u30FF\u4E00-\u9FFF]/ },
    { locale: 'zh-CN', scriptRe: /[\u4E00-\u9FFF]/ },
    { locale: 'ar', scriptRe: /[\u0600-\u06FF]/ },
    { locale: 'hi', scriptRe: /[\u0900-\u097F]/ },
    { locale: 'ko', scriptRe: /[\uAC00-\uD7AF]/ },
    { locale: 'ru', scriptRe: /[\u0400-\u04FF]/ },
  ]) {
    it(`renders localized native-script copy (with zero leaked English headlines) across Header, Footer & all core sections in ${locale}`, () => {
      const sections: Array<{
        name: string
        element: React.ReactElement
        forbiddenEnglish: string[]
      }> = [
        {
          name: 'Header',
          element: React.createElement(Header),
          forbiddenEnglish: ['What It Is', 'How It Works', 'How to Monetize'],
        },
        {
          name: 'Footer',
          element: React.createElement(Footer),
          forbiddenEnglish: ['What SceneFlow Is', 'How SceneFlow Works', 'About & Leadership'],
        },
        {
          name: 'HowItWorksThreeStepSection',
          element: React.createElement(HowItWorksThreeStepSection, {
            showDeepDive: false,
            onToggleDeepDive: () => {},
          }),
          forbiddenEnglish: [
            'Blueprint & Continuity Lock',
            'Automated Scene Production',
            'Explore Full Studio Walkthrough',
          ],
        },
        {
          name: 'BlueprintStoryboardSpotlight',
          element: React.createElement(BlueprintStoryboardSpotlight),
          forbiddenEnglish: [
            'Bring Your Vision to Life in',
            'Under 30 Minutes',
            'Full 4K Motion Production',
          ],
        },
        {
          name: 'SceneProductionLineSection',
          element: React.createElement(SceneProductionLineSection),
          forbiddenEnglish: [
            'Start With an Expert Baseline.',
            'Direct Every Detail in Plain Language.',
            'Speak or Type to Direct',
          ],
        },
        {
          name: 'PerspectiveIdentityStrip',
          element: React.createElement(PerspectiveIdentityStrip),
          forbiddenEnglish: [
            'Creators & White-Label Video Service Providers.',
            'Independent Creators & Filmmakers',
            'White-Label Video Service Providers',
          ],
        },
        {
          name: 'DualTrackGatewayStrip',
          element: React.createElement(DualTrackGatewayStrip),
          forbiddenEnglish: [
            'Turn One Production Engine Into',
            'Two Automated Revenue Models.',
            'Explore White-Label Studios',
          ],
        },
        {
          name: 'IndieCreatorMonetizationSection',
          element: React.createElement(IndieCreatorMonetizationSection),
          forbiddenEnglish: [
            'Own Smart TV & Social Reach.',
            'Automated Video Podcast & Visual-Essay Series',
            'The 5-Layer Indie AI Studio Revenue Stack',
          ],
        },
        {
          name: 'ImmersiveTourSpotlightSection',
          element: React.createElement(ImmersiveTourSpotlightSection),
          forbiddenEnglish: [
            'Elevate Real Estate Packages With',
            'Built for Video Service Providers (VSPs)',
            'AI Visualization & Property Accuracy Notice:',
          ],
        },
        {
          name: 'KeyFeaturesSection',
          element: React.createElement(KeyFeaturesSection),
          forbiddenEnglish: [
            'Explore every screen, tab, and control right here',
            'Show Interactive Studio Atlas',
          ],
        },
        {
          name: 'PricingCredits',
          element: React.createElement(PricingCredits),
          forbiddenEnglish: [
            'Compare All 5 Credit Tiers Side-by-Side',
            'Plain-English Credit Guide',
          ],
        },
        {
          name: 'TrustSafeguardSection',
          element: React.createElement(TrustSafeguardSection),
          forbiddenEnglish: ['SaaS Cloud & AI Infrastructure:'],
        },
        {
          name: 'FounderSection',
          element: React.createElement(FounderSection),
          forbiddenEnglish: ['Built by an', 'Enterprise Cloud Veteran'],
        },
      ]

      for (const { name, element, forbiddenEnglish } of sections) {
        const text = stripTags(renderInLocale(locale, element))
        expect(
          scriptRe.test(text),
          `${name} in ${locale} should contain native script characters`
        ).toBe(true)
        for (const leaked of forbiddenEnglish) {
          expect(
            text,
            `${name} in ${locale} leaked untranslated English: "${leaked}"`
          ).not.toContain(leaked)
        }
      }
    })
  }
})
