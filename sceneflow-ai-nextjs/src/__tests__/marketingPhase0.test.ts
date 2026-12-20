/**
 * @vitest-environment jsdom
 */

import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { existsSync } from 'fs'
import path from 'path'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { isPublicRoute } from '@/constants/publicRoutes'
import sitemap from '@/app/sitemap'
import {
  ATTRIBUTION_STORAGE_KEY,
  MARKETING_EVENT_DOM_NAME,
  captureMarketingAttribution,
  formatAttributionTag,
  parseAttributionFromSearchParams,
  readMarketingAttribution,
  trackMarketingEvent,
} from '@/lib/marketing/attribution'
import {
  COMPLIANCE_ADDRESS_LINE,
  VERTICAL_NURTURE_SEQUENCES,
  renderNurtureEmail,
  type NurtureVerticalId,
} from '@/lib/marketing/nurtureTemplates'
import {
  DAY_ONE_NEGATIVE_KEYWORDS,
  DIRECT_OUTBOUND_SEQUENCES,
  FUNERAL_HOME_QR_POSTCARD_SPEC,
  SEARCH_KEYWORD_CLUSTERS,
  YOUTUBE_AD_SCRIPTS,
  YOUTUBE_MANAGED_PLACEMENT_CATEGORIES,
} from '@/config/marketing/campaignPlaybooks'
import { RealEstateVerticalPage } from '@/components/marketing/RealEstateVerticalPage'
import { FuneralHomesVerticalPage } from '@/components/marketing/FuneralHomesVerticalPage'
import { IndieStudiosVerticalPage } from '@/components/marketing/IndieStudiosVerticalPage'

const ROOT = path.resolve(__dirname, '../..')

let container: HTMLDivElement | null = null
let reactRoot: Root | null = null

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  window.localStorage?.clear()
  window.sessionStorage?.clear()
  Object.defineProperty(HTMLMediaElement.prototype, 'play', {
    configurable: true,
    value: () => Promise.resolve(),
  })
  Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
    configurable: true,
    value: () => {},
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  reactRoot = createRoot(container)
})

afterEach(() => {
  if (reactRoot) {
    act(() => {
      reactRoot?.unmount()
    })
    reactRoot = null
  }
  container?.remove()
  container = null
  vi.restoreAllMocks()
})

describe('Phase 0 Marketing Infrastructure — Routes, Attribution, Nurture & Playbooks', () => {
  it('registers /for/* vertical landing pages as public routes and includes them in sitemap()', () => {
    for (const route of ['/for/real-estate', '/for/funeral-homes', '/for/indie-studios']) {
      expect(isPublicRoute(route), `${route} should be public`).toBe(true)
    }

    const entries = sitemap()
    const urls = entries.map((e) => e.url)
    expect(urls.some((u) => u.endsWith('/for/real-estate'))).toBe(true)
    expect(urls.some((u) => u.endsWith('/for/funeral-homes'))).toBe(true)
    expect(urls.some((u) => u.endsWith('/for/indie-studios'))).toBe(true)
  })

  it('captures UTM attribution cleanly, preserves first-touch metadata, and dispatches conversion events', () => {
    const parsed = parseAttributionFromSearchParams(
      '?utm_source=youtube&utm_medium=paid_video&utm_campaign=re_tour_feb27&utm_content=15s_hook',
      '/for/real-estate',
      'https://youtube.com/watch?v=abc'
    )
    expect(parsed.utm_source).toBe('youtube')
    expect(parsed.utm_medium).toBe('paid_video')
    expect(parsed.utm_campaign).toBe('re_tour_feb27')
    expect(parsed.utm_content).toBe('15s_hook')
    expect(parsed.vertical).toBe('real-estate')
    expect(parsed.referrer).toBe('youtube.com')

    window.history.pushState(
      {},
      '',
      '/for/funeral-homes?utm_source=direct_mail&utm_medium=postcard&utm_campaign=fh_postcard_feb27'
    )
    const captured = captureMarketingAttribution('funeral-homes')
    expect(captured?.vertical).toBe('funeral-homes')
    expect(captured?.utm_source).toBe('direct_mail')
    expect(readMarketingAttribution()?.utm_campaign).toBe('fh_postcard_feb27')
    expect(window.localStorage.getItem(ATTRIBUTION_STORAGE_KEY)).toContain('fh_postcard_feb27')

    const tag = formatAttributionTag(captured, 'for-funeral-homes')
    expect(tag).toContain('for-funeral-homes')
    expect(tag).toContain('vertical=funeral-homes')
    expect(tag).toContain('utm_source=direct_mail')

    const gtagSpy = vi.fn()
    const fbqSpy = vi.fn()
    const dataLayer: Array<Record<string, unknown>> = []
    const domEvents: Array<CustomEvent> = []
    ;(window as unknown as Record<string, unknown>).gtag = gtagSpy
    ;(window as unknown as Record<string, unknown>).fbq = fbqSpy
    ;(window as unknown as Record<string, unknown>).dataLayer = dataLayer
    const listener = (e: Event) => domEvents.push(e as CustomEvent)
    window.addEventListener(MARKETING_EVENT_DOM_NAME, listener)

    trackMarketingEvent('lead_submitted', { vertical: 'funeral-homes', tier: 'pro' })
    window.removeEventListener(MARKETING_EVENT_DOM_NAME, listener)

    expect(gtagSpy).toHaveBeenCalledWith(
      'event',
      'sf_lead_submitted',
      expect.objectContaining({ vertical: 'funeral-homes', utm_source: 'direct_mail' })
    )
    expect(fbqSpy).toHaveBeenCalledWith(
      'track',
      'Lead',
      expect.objectContaining({ vertical: 'funeral-homes' })
    )
    expect(dataLayer).toHaveLength(1)
    expect(domEvents).toHaveLength(1)
  })

  it('ships complete 5-touch CAN-SPAM compliant Resend nurture templates for all 3 verticals', () => {
    const verticals: NurtureVerticalId[] = ['real-estate', 'funeral-homes', 'indie-studios']
    for (const vertical of verticals) {
      const seq = VERTICAL_NURTURE_SEQUENCES[vertical]
      expect(seq).toHaveLength(5)
      for (const step of seq) {
        const rendered = renderNurtureEmail(vertical, step.stepNumber, {
          firstName: 'Jordan',
          appUrl: 'https://sceneflowai.studio',
        })
        expect(rendered.subject.length).toBeGreaterThan(15)
        expect(rendered.text).toContain('Hi Jordan,')
        expect(rendered.text).toContain(COMPLIANCE_ADDRESS_LINE)
        expect(rendered.text.toLowerCase()).toContain('unsubscribe')
        expect(rendered.html).toContain('https://sceneflowai.studio')
        expect(rendered.html).toContain(COMPLIANCE_ADDRESS_LINE)
      }
    }
  })

  it('includes all 9 YouTube ad scripts, Google Search keyword clusters, QR postcard spec, and 4-step outbound sequences', () => {
    expect(YOUTUBE_AD_SCRIPTS).toHaveLength(9)
    expect(SEARCH_KEYWORD_CLUSTERS).toHaveLength(3)
    expect(DAY_ONE_NEGATIVE_KEYWORDS.length).toBeGreaterThanOrEqual(10)
    expect(FUNERAL_HOME_QR_POSTCARD_SPEC.qrTargetUrl).toContain('/for/funeral-homes')
    expect(FUNERAL_HOME_QR_POSTCARD_SPEC.returnAddress).toContain('SceneFlow LLC')

    for (const vertical of ['real-estate', 'funeral-homes', 'indie-studios'] as const) {
      expect(YOUTUBE_AD_SCRIPTS.filter((s) => s.vertical === vertical)).toHaveLength(3)
      expect(YOUTUBE_MANAGED_PLACEMENT_CATEGORIES[vertical].length).toBeGreaterThanOrEqual(3)
      expect(DIRECT_OUTBOUND_SEQUENCES[vertical]).toHaveLength(4)
    }
  })

  it('renders all 3 vertical landing pages cleanly with verified media assets and attributed lead submission', async () => {
    const mediaToVerify = [
      'public/media/property-tours/demo/clip-aerial-approach-golden.mp4',
      'public/media/property-tours/demo/narration-neighborhood-en.mp3',
      'public/media/property-tours/demo/narration-neighborhood-es.mp3',
      'public/media/property-tours/demo/narration-neighborhood-ja.mp3',
      'public/media/property-tours/demo/narration-neighborhood-th.mp3',
      'public/images/property-tours/demo/aerial-coastal-approach.jpg',
      'public/videos/chapter2-fullmotion-en.mp4',
      'public/videos/chapter2-express-en.mp4',
      'public/videos/chapter2-poster.webp',
      'public/videos/cinematic-drama-trailer.mp4',
      'public/images/trailers/cinematic-drama-poster.webp',
      'public/images/landing/indie-smart-tv-studio.jpg',
      'public/images/landing/continuity-age-lock-proof.jpg',
    ]
    for (const rel of mediaToVerify) {
      expect(existsSync(path.join(ROOT, rel)), `missing vertical asset ${rel}`).toBe(true)
    }

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, message: 'Submitted' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    window.history.pushState(
      {},
      '',
      '/for/real-estate?utm_source=youtube&utm_campaign=re_tour_feb27'
    )

    act(() => {
      reactRoot?.render(React.createElement(RealEstateVerticalPage))
    })
    expect(container?.querySelector('[data-testid="vertical-landing-real-estate"]')).toBeTruthy()
    expect(container?.querySelector('[data-testid="tour-pricing-calculator"]')).toBeTruthy()
    expect(container?.textContent).toContain('$150K Condo')
    expect(container?.textContent).toContain('0% revenue share')

    const emailInput = container?.querySelector('input[type="email"]') as HTMLInputElement | null
    const form = container?.querySelector('form') as HTMLFormElement | null
    expect(emailInput).toBeTruthy()
    expect(form).toBeTruthy()

    const nativeSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value'
    )?.set
    act(() => {
      nativeSetter?.call(emailInput, 'broker@malibuluxury.com')
      emailInput?.dispatchEvent(new Event('input', { bubbles: true }))
    })

    await act(async () => {
      form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/access-requests',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"vertical":"real-estate"'),
      })
    )
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/access-requests',
      expect.objectContaining({
        body: expect.stringContaining('utm_source=youtube'),
      })
    )
    expect(container?.querySelector('[data-testid="vertical-lead-success"]')).toBeTruthy()

    act(() => {
      reactRoot?.render(React.createElement(FuneralHomesVerticalPage))
    })
    expect(container?.querySelector('[data-testid="vertical-landing-funeral-homes"]')).toBeTruthy()
    expect(container?.textContent).toContain('Heirloom 4K Tribute Film')

    act(() => {
      reactRoot?.render(React.createElement(IndieStudiosVerticalPage))
    })
    expect(container?.querySelector('[data-testid="vertical-landing-indie-studios"]')).toBeTruthy()
    expect(container?.textContent).toContain('Smart TV')
  })
})
