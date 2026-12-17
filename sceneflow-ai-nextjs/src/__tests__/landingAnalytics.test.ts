import { describe, expect, it } from 'vitest'
import {
  LANDING_SECTIONS,
  LANDING_SECTION_ID_SET,
  MAX_TELEMETRY_BATCH_SIZE,
  detectDeviceTypeFromUserAgent,
  isLikelyBotUserAgent,
  sanitizeLandingLocale,
  sanitizeReferrerHost,
  sanitizeTelemetryBatch,
  sanitizeTelemetryEvent,
} from '@/lib/analytics/landingTelemetry'
import { buildLandingAnalyticsReport } from '@/lib/analytics/landingAnalyticsStore'

describe('landingTelemetry validation & sanitization', () => {
  it('defines a unique, monotonically ordered canonical section registry covering key landing anchors', () => {
    const ids = LANDING_SECTIONS.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (let i = 0; i < LANDING_SECTIONS.length; i++) {
      expect(LANDING_SECTIONS[i].order).toBe(i + 1)
    }
    expect(LANDING_SECTION_ID_SET.has('imagine-possibilities')).toBe(true)
    expect(LANDING_SECTION_ID_SET.has('full-walkthrough-proof')).toBe(true)
    expect(LANDING_SECTION_ID_SET.has('pricing')).toBe(true)
    expect(LANDING_SECTION_ID_SET.has('final-cta')).toBe(true)
  })

  it('filters known bots & empty UAs while admitting real browsers', () => {
    expect(isLikelyBotUserAgent(null)).toBe(true)
    expect(isLikelyBotUserAgent('')).toBe(true)
    expect(isLikelyBotUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1)')).toBe(true)
    expect(isLikelyBotUserAgent('HeadlessChrome/128.0.0.0')).toBe(true)
    expect(isLikelyBotUserAgent('curl/8.4.0')).toBe(true)
    expect(
      isLikelyBotUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
      )
    ).toBe(false)
    expect(
      isLikelyBotUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
      )
    ).toBe(false)
  })

  it('detects device types from User-Agent accurately', () => {
    expect(detectDeviceTypeFromUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile')).toBe('mobile')
    expect(detectDeviceTypeFromUserAgent('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe('tablet')
    expect(detectDeviceTypeFromUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0')).toBe('desktop')
  })

  it('normalizes supported landing locales and falls back safely to en', () => {
    expect(sanitizeLandingLocale('es')).toBe('es')
    expect(sanitizeLandingLocale('zh-CN')).toBe('zh-CN')
    expect(sanitizeLandingLocale('zh')).toBe('zh-CN')
    expect(sanitizeLandingLocale('pt-BR')).toBe('pt')
    expect(sanitizeLandingLocale('hi')).toBe('hi')
    expect(sanitizeLandingLocale('ar')).toBe('ar')
    expect(sanitizeLandingLocale('th')).toBe('th')
    expect(sanitizeLandingLocale('xx-UNKNOWN')).toBe('en')
    expect(sanitizeLandingLocale(undefined)).toBe('en')
  })

  it('strips self-referrers and normalizes external referrer hosts', () => {
    expect(sanitizeReferrerHost('https://www.google.com/search?q=sceneflow')).toBe('google.com')
    expect(sanitizeReferrerHost('https://sceneflowai.studio/es')).toBeNull()
    expect(sanitizeReferrerHost('https://www.sceneflowai.studio/')).toBeNull()
    expect(sanitizeReferrerHost('https://t.co/abc123')).toBe('t.co')
  })

  it('rejects unknown sections, invalid walkthrough tracks, short session IDs, and sub-500ms dwell', () => {
    expect(
      sanitizeTelemetryEvent(
        { eventType: 'section_view', sessionId: 'sess-12345678', locale: 'es', sectionId: 'not-a-real-section' },
        'desktop'
      )
    ).toBeNull()

    expect(
      sanitizeTelemetryEvent(
        { eventType: 'section_dwell', sessionId: 'sess-12345678', locale: 'en', sectionId: 'pricing', dwellMs: 250 },
        'desktop'
      )
    ).toBeNull()

    expect(
      sanitizeTelemetryEvent(
        { eventType: 'walkthrough_play', sessionId: 'sess-12345678', locale: 'en', trackId: 'invalid-track' },
        'desktop'
      )
    ).toBeNull()

    expect(
      sanitizeTelemetryEvent({ eventType: 'page_view', sessionId: 'short', locale: 'en' }, 'desktop')
    ).toBeNull()
  })

  it('sanitizes valid events, clamps dwellMs, and caps batch size at MAX_TELEMETRY_BATCH_SIZE', () => {
    const dwell = sanitizeTelemetryEvent(
      {
        eventType: 'section_dwell',
        sessionId: 'sess-abcdef12',
        locale: 'hi',
        path: '/hi?utm_source=google',
        sectionId: 'full-walkthrough-proof',
        dwellMs: 9_999_999,
      },
      'mobile'
    )
    expect(dwell).not.toBeNull()
    expect(dwell?.path).toBe('/hi')
    expect(dwell?.locale).toBe('hi')
    expect(dwell?.dwellMs).toBe(1_800_000)

    const wt = sanitizeTelemetryEvent(
      {
        eventType: 'walkthrough_play',
        sessionId: 'sess-abcdef12',
        locale: 'es',
        trackId: 'review',
        chapterId: 'rev-ch02-ar-production-writers-room',
        audioLocale: 'es',
        milestonePct: 50,
      },
      'desktop'
    )
    expect(wt).toMatchObject({
      eventType: 'walkthrough_play',
      sectionId: 'full-walkthrough-proof',
      trackId: 'review',
      audioLocale: 'es',
      milestonePct: 50,
    })

    const oversized = Array.from({ length: 40 }, () => ({
      eventType: 'page_view',
      sessionId: 'sess-abcdef12',
      locale: 'en',
    }))
    expect(sanitizeTelemetryBatch(oversized, 'desktop')).toHaveLength(MAX_TELEMETRY_BATCH_SIZE)
  })
})

describe('buildLandingAnalyticsReport aggregation', () => {
  it('computes section funnel, language shares, section x language matrix, and walkthrough milestones accurately', () => {
    const report = buildLandingAnalyticsReport({
      rangeDays: 7,
      localeFilter: 'all',
      now: new Date('2026-12-17T12:00:00Z'),
      totalsRow: {
        total_page_views: 120,
        unique_sessions: 100,
        total_section_session_pairs: 450,
        walkthrough_section_sessions: 64,
        pricing_section_sessions: 38,
        walkthrough_plays: 42,
        walkthrough_unique_viewers: 31,
      },
      dailyRows: [
        { day: '2026-12-16', page_views: 50, unique_sessions: 42, walkthrough_plays: 18 },
        { day: '2026-12-17', page_views: 70, unique_sessions: 58, walkthrough_plays: 24 },
      ],
      languageRows: [
        {
          locale: 'en',
          page_views: 70,
          unique_sessions: 60,
          section_sessions_sum: 270,
          walkthrough_sessions: 42,
          pricing_sessions: 24,
        },
        {
          locale: 'es',
          page_views: 30,
          unique_sessions: 25,
          section_sessions_sum: 125,
          walkthrough_sessions: 15,
          pricing_sessions: 10,
        },
        {
          locale: 'hi',
          page_views: 20,
          unique_sessions: 15,
          section_sessions_sum: 55,
          walkthrough_sessions: 7,
          pricing_sessions: 4,
        },
      ],
      sectionRows: [
        { section_id: 'imagine-possibilities', views: 110, unique_sessions: 98, avg_dwell_ms: 14500 },
        { section_id: 'full-walkthrough-proof', views: 80, unique_sessions: 64, avg_dwell_ms: 48200 },
        { section_id: 'pricing', views: 44, unique_sessions: 38, avg_dwell_ms: 21000 },
      ],
      matrixRows: [
        { section_id: 'full-walkthrough-proof', locale: 'en', views: 50, unique_sessions: 42 },
        { section_id: 'full-walkthrough-proof', locale: 'es', views: 20, unique_sessions: 15 },
        { section_id: 'full-walkthrough-proof', locale: 'hi', views: 10, unique_sessions: 7 },
      ],
      walkthroughRows: [
        {
          track_id: 'overview',
          plays: 22,
          unique_viewers: 19,
          reached_25: 14,
          reached_50: 10,
          reached_75: 7,
          reached_100: 5,
        },
        {
          track_id: 'review',
          plays: 12,
          unique_viewers: 10,
          reached_25: 8,
          reached_50: 6,
          reached_75: 5,
          reached_100: 4,
        },
      ],
      walkthroughAudioRows: [
        { track_id: 'overview', audio_locale: 'en', events: 14 },
        { track_id: 'overview', audio_locale: 'es', events: 5 },
      ],
      countryRows: [
        { key: 'US', sessions: 55, views: 64 },
        { key: 'IN', sessions: 18, views: 22 },
      ],
      referrerRows: [{ key: 'google.com', sessions: 40, views: 45 }],
      utmRows: [{ key: 'google_startups', sessions: 12, views: 15 }],
      deviceRows: [
        { device: 'desktop', sessions: 75 },
        { device: 'mobile', sessions: 20 },
        { device: 'tablet', sessions: 5 },
      ],
    })

    expect(report.dailySeries).toHaveLength(7)
    expect(report.dailySeries[6]).toEqual({
      date: '2026-12-17',
      pageViews: 70,
      uniqueSessions: 58,
      walkthroughPlays: 24,
    })

    expect(report.summary.totalPageViews).toBe(120)
    expect(report.summary.uniqueSessions).toBe(100)
    expect(report.summary.activeLanguages).toBe(3)
    expect(report.summary.avgSectionsPerSession).toBe(4.5)
    expect(report.summary.walkthroughReachPct).toBe(64)
    expect(report.summary.pricingReachPct).toBe(38)
    expect(report.summary.topLocale).toBe('en')
    expect(report.summary.topCountry).toBe('US')

    expect(report.byLanguage[0]).toMatchObject({
      locale: 'en',
      sharePct: 60,
      avgSectionsViewed: 4.5,
      walkthroughReachPct: 70,
      pricingReachPct: 40,
    })
    expect(report.matrixLocales).toEqual(['en', 'es', 'hi'])
    expect(report.sectionByLanguage['full-walkthrough-proof'].es).toEqual({
      views: 20,
      uniqueSessions: 15,
    })

    const walkthroughSection = report.bySection.find((s) => s.sectionId === 'full-walkthrough-proof')
    expect(walkthroughSection).toMatchObject({
      uniqueSessions: 64,
      reachPct: 64,
      avgDwellSec: 48.2,
    })

    const overviewTrack = report.walkthroughTracks.find((t) => t.trackId === 'overview')
    expect(overviewTrack).toMatchObject({
      plays: 22,
      uniqueViewers: 19,
      reached100: 5,
      audioLocales: { en: 14, es: 5 },
    })

    expect(report.deviceSplit).toEqual([
      { device: 'desktop', sessions: 75, sharePct: 75 },
      { device: 'mobile', sessions: 20, sharePct: 20 },
      { device: 'tablet', sessions: 5, sharePct: 5 },
    ])
  })
})
