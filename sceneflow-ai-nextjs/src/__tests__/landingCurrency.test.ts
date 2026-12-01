/**
 * @vitest-environment jsdom
 */
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { readFileSync } from 'fs'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextIntlClientProvider } from 'next-intl'

vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: null, status: 'unauthenticated' }),
}))
import {
  convertUsdToLocale,
  formatLandingCurrency,
  getLandingCurrencyConfig,
  localizeUsdText,
} from '@/lib/i18n/landingCurrency'
import PricingCredits from '@/components/landing/PricingCredits'
import { VideoServicesSpotlightSection } from '@/components/landing/VideoServicesSpotlightSection'
import { StudioGuidedTourSection } from '@/components/landing/StudioGuidedTourSection'
import ProductionExamplesSection from '@/components/landing/ProductionExamplesSection'
import { IndieCreatorMonetizationSection } from '@/components/landing/IndieCreatorMonetizationSection'
import { ImmersiveTourSpotlightSection } from '@/components/landing/ImmersiveTourSpotlightSection'
import { StudioAcademyGuaranteeStrip } from '@/components/landing/StudioAcademyGuaranteeStrip'
import { ImaginePossibilitiesHero } from '@/components/landing/ImaginePossibilitiesHero'
import { DualTrackGatewayStrip } from '@/components/landing/DualTrackGatewayStrip'
import { LongformCinemaCraftShowcase } from '@/components/showcase/LongformCinemaCraftShowcase'
import KeyFeaturesSection from '@/components/landing/KeyFeaturesSection'
import { TrustSafeguardSection } from '@/components/landing/TrustSafeguardSection'
import { ForFilmmakersSection } from '@/components/landing/ForFilmmakersSection'
import { FinalCTA } from '@/app/components/FinalCTA'
import { Footer } from '@/app/components/Footer'
import { resolveClientPortalLocale } from '@/lib/intake/clientPortalCopy'

const ROOT = path.resolve(__dirname, '../..')

function loadMessages(locale: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path.join(ROOT, 'messages', `${locale}.json`), 'utf8'))
}

const RAW_USD_PATTERN = /(?<![A-Za-z])\$\d/g

describe('landingCurrency — locale-matched currency conversion', () => {
  it('converts USD amounts to THB (฿) for Thai locale', () => {
    expect(getLandingCurrencyConfig('th').code).toBe('THB')
    expect(convertUsdToLocale(599, 'th')).toBe(20366)
    expect(formatLandingCurrency(349, 'th')).toBe('฿11,866')
    expect(formatLandingCurrency(599, 'th')).toBe('฿20,366')
    expect(formatLandingCurrency(1250, 'th')).toBe('฿42,500')
    expect(formatLandingCurrency(9, 'th')).toBe('฿306')
  })

  it('preserves 2 decimals for sub-unit converted prices instead of rounding to 0', () => {
    expect(formatLandingCurrency(0.01, 'th')).toBe('฿0.34')
    expect(formatLandingCurrency(0.012, 'th')).toBe('฿0.41')
    expect(formatLandingCurrency(0.01, 'de')).toBe('0,01 €')
    expect(localizeUsdText('($0.01/เครดิต)', 'th')).toBe('(฿0.34/เครดิต)')
    expect(localizeUsdText('750 cr ($0.0120/cr · 90 days)', 'th')).toBe('750 cr (฿0.41/cr · 90 days)')
  })

  it('converts inline USD strings, ranges, and K/M suffixes cleanly for prefix & suffix currencies', () => {
    expect(localizeUsdText('$1,200–$4,500+', 'th')).toBe('฿40,800–฿153,000+')
    expect(localizeUsdText('แพ็กเกจ Pro ($149/เดือน)', 'th')).toBe('แพ็กเกจ Pro (฿5,066/เดือน)')
    expect(localizeUsdText('เวลาผู้ดูแล / PM (@$50/ชม.)', 'th')).toBe('เวลาผู้ดูแล / PM (@฿1,700/ชม.)')
    expect(localizeUsdText('เปิดสตูดิโอ ($9)', 'th')).toBe('เปิดสตูดิโอ (฿306)')
    expect(localizeUsdText('$8.45M Malibu estate', 'th')).toBe('฿287M Malibu estate')
    expect(localizeUsdText('$8.45M Malibu estate', 'de')).toBe('8M € Malibu estate')
    expect(localizeUsdText('$5K–$15K+ sponsored episodes', 'th')).toBe('฿170K–฿510K+ sponsored episodes')
    expect(localizeUsdText('$5K–$15K+ sponsored episodes', 'de')).toBe('5K €–14K €+ sponsored episodes')
  })

  it('preserves USD untouched for English locale', () => {
    expect(formatLandingCurrency(599, 'en')).toBe('$599')
    expect(localizeUsdText('$1,200–$4,500+', 'en')).toBe('$1,200–$4,500+')
  })

  it('formats all 14 supported landing locales consistently', () => {
    expect(formatLandingCurrency(100, 'es')).toBe('MX$1,885')
    expect(formatLandingCurrency(100, 'pt')).toBe('R$586')
    expect(formatLandingCurrency(100, 'hi')).toBe('₹9,380')
    expect(formatLandingCurrency(100, 'zh-CN')).toBe('¥665')
    expect(formatLandingCurrency(100, 'ar')).toBe('375 ر.س')
    expect(formatLandingCurrency(100, 'th')).toBe('฿3,400')
    expect(formatLandingCurrency(100, 'ja')).toBe('¥15,500')
    expect(formatLandingCurrency(100, 'ko')).toBe('₩140,000')
    expect(formatLandingCurrency(100, 'de')).toBe('92 €')
    expect(formatLandingCurrency(100, 'fr')).toBe('92 €')
    expect(formatLandingCurrency(100, 'it')).toBe('92 €')
    expect(formatLandingCurrency(100, 'nl')).toBe('€92')
    expect(formatLandingCurrency(100, 'ru')).toBe('9\u00a0600 ₽')
  })

  it('does not double-convert already-prefixed MX$ or R$ strings', () => {
    expect(localizeUsdText('MX$547', 'es')).toBe('MX$547')
    expect(localizeUsdText('R$170', 'pt')).toBe('R$170')
  })
})

describe('landingCurrency — rendered DOM regression (zero raw USD leaks in non-USD locales)', () => {
  let container: HTMLDivElement | null = null
  let reactRoot: Root | null = null

  beforeEach(() => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    Object.defineProperty(HTMLMediaElement.prototype, 'play', {
      configurable: true,
      value: () => Promise.resolve(),
    })
    Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
      configurable: true,
      value: () => {},
    })
    if (!window.matchMedia) {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: (query: string) => ({
          matches: false,
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }),
      })
    }
    if (!window.IntersectionObserver) {
      class StubIntersectionObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
      ;(window as unknown as Record<string, unknown>).IntersectionObserver = StubIntersectionObserver
    }
    container = document.createElement('div')
    document.body.appendChild(container)
    reactRoot = createRoot(container)
  })

  afterEach(() => {
    if (reactRoot) {
      act(() => {
        reactRoot?.unmount()
      })
    }
    container?.remove()
    container = null
    reactRoot = null
  })

  function renderInLocale(locale: string, element: React.ReactElement) {
    const messages = loadMessages(locale)
    act(() => {
      reactRoot?.render(
        React.createElement(NextIntlClientProvider, {
          locale,
          messages,
          children: element,
        })
      )
    })
    return container?.textContent ?? ''
  }

  for (const locale of ['th', 'de', 'ja', 'es', 'pt', 'ar'] as const) {
    it(`renders zero raw USD ($N) tokens across all landing sections in locale="${locale}"`, () => {
      const sections: Array<[string, React.ReactElement]> = [
        ['ImaginePossibilitiesHero', React.createElement(ImaginePossibilitiesHero)],
        ['DualTrackGatewayStrip', React.createElement(DualTrackGatewayStrip)],
        ['StudioGuidedTourSection', React.createElement(StudioGuidedTourSection)],
        ['ProductionExamplesSection', React.createElement(ProductionExamplesSection)],
        [
          'LongformCinemaCraftShowcase',
          React.createElement(LongformCinemaCraftShowcase, {
            variant: 'studio',
            locale: resolveClientPortalLocale(locale),
          }),
        ],
        ['IndieCreatorMonetizationSection', React.createElement(IndieCreatorMonetizationSection)],
        ['VideoServicesSpotlightSection', React.createElement(VideoServicesSpotlightSection)],
        ['ImmersiveTourSpotlightSection', React.createElement(ImmersiveTourSpotlightSection)],
        ['KeyFeaturesSection', React.createElement(KeyFeaturesSection)],
        ['StudioAcademyGuaranteeStrip', React.createElement(StudioAcademyGuaranteeStrip)],
        ['PricingCredits', React.createElement(PricingCredits)],
        ['TrustSafeguardSection', React.createElement(TrustSafeguardSection)],
        ['ForFilmmakersSection', React.createElement(ForFilmmakersSection)],
        ['FinalCTA', React.createElement(FinalCTA)],
        ['Footer', React.createElement(Footer)],
      ]

      for (const [name, el] of sections) {
        const text = renderInLocale(locale, el)
        const leaks = Array.from(text.matchAll(RAW_USD_PATTERN)).map((m) => {
          const idx = m.index ?? 0
          return text.slice(Math.max(0, idx - 20), Math.min(text.length, idx + 30))
        })
        expect(leaks, `${name} (${locale}) leaked raw USD strings`).toEqual([])
      }
    })
  }

  it('removes the distracting mobile scrolled Pricing button from Header', () => {
    const headerSrc = readFileSync(path.join(ROOT, 'src/app/components/Header.tsx'), 'utf8')
    expect(headerSrc).not.toContain("{isScrolled && !isAuthenticated && (")
    expect(headerSrc).toContain('data-testid="mobile-section-quick-nav"')
  })
})
