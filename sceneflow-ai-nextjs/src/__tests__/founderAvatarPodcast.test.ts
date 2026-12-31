import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it } from 'vitest'
import enMessages from '../../messages/en.json'
import esMessages from '../../messages/es.json'
import zhMessages from '../../messages/zh-CN.json'
import thMessages from '../../messages/th.json'
import {
  buildFounderPodcastTimeline,
  findActivePodcastChapter,
  findActivePodcastClip,
  formatPodcastTimestamp,
  FOUNDER_PODCAST_PROMO_CLIPS,
  generatePodcastWebVtt,
  generatePromoWebVtt,
  generateYoutubeChaptersText,
} from '@/config/landing/founderAvatarPodcast'
import { FOUNDER_AVATAR_PODCAST_MANIFEST } from '@/config/landing/founderAvatarPodcastManifest'
import { FounderAvatarPodcastTheater } from '@/components/landing/FounderAvatarPodcastTheater'
import { HostAvatarContinuitySpotlight } from '@/components/landing/HostAvatarContinuitySpotlight'
import { FounderSection } from '@/app/components/FounderSection'
import {
  LANDING_SECTION_ID_SET,
  VALID_WALKTHROUGH_TRACK_IDS,
  sanitizeTelemetryEvent,
} from '@/lib/analytics/landingTelemetry'

const ROOT = process.cwd()
const readSource = (relPath: string) => readFileSync(join(ROOT, relPath), 'utf8')

describe('Founder Avatar Podcast timeline & metadata', () => {
  it('builds an exact 90-clip (900s) modular timeline without mid-roll promo', () => {
    const tl = buildFounderPodcastTimeline({ includesMidRollPromo: false })
    expect(tl.stats.totalClips).toBe(90)
    expect(tl.stats.avatarClips).toBe(31)
    expect(tl.stats.brollClips).toBe(59)
    expect(tl.totalDurationSec).toBe(900)
    expect(tl.chapters).toHaveLength(14)
    expect(tl.proofJumps).toHaveLength(5)

    // Verify exact clip timings & key proof jump timestamps
    const clip01 = findActivePodcastClip(tl.clips, 2)
    expect(clip01?.clipLabel).toBe('CLIP 01')
    expect(clip01?.kind).toBe('avatar')

    const clip02 = findActivePodcastClip(tl.clips, 12)
    expect(clip02?.clipLabel).toBe('CLIP 02')
    expect(clip02?.kind).toBe('broll')

    const chuckle = findActivePodcastClip(tl.clips, 333)
    expect(chuckle?.clipLabel).toBe('CLIP 34')
    expect(chuckle?.kind).toBe('avatar')

    const archClip = findActivePodcastClip(tl.clips, 825)
    expect(archClip?.clipLabel).toBe('CLIP 83')
    expect(archClip?.chapterId).toBe('behind-architecture')

    const archChapter = findActivePodcastChapter(tl.chapters, 825)
    expect(archChapter?.id).toBe('behind-architecture')
  })

  it('splices the 30s mid-roll cleanly at 6:00 and offsets Clips 37-90 when includesMidRollPromo is true', () => {
    const tl = buildFounderPodcastTimeline({ includesMidRollPromo: true })
    expect(tl.stats.totalClips).toBe(93)
    expect(tl.stats.avatarClips).toBe(32)
    expect(tl.stats.brollClips).toBe(61)
    expect(tl.totalDurationSec).toBe(930)
    expect(tl.chapters).toHaveLength(15)

    const promoA = findActivePodcastClip(tl.clips, 362)
    expect(promoA?.id).toBe('promo-a')
    expect(promoA?.kind).toBe('promo-avatar')

    const clip37 = findActivePodcastClip(tl.clips, 392)
    expect(clip37?.clipLabel).toBe('CLIP 37')
    expect(clip37?.startSec).toBe(390)

    const behindJump = tl.proofJumps.find((j) => j.id === 'behind-architecture')
    expect(behindJump?.startSec).toBe(850)
  })

  it('generates valid WebVTT captions and YouTube chapter timestamps', () => {
    const vtt = generatePodcastWebVtt({ includesMidRollPromo: false })
    expect(vtt.startsWith('WEBVTT')).toBe(true)
    expect(vtt).toContain('00:00:00.150 --> 00:00:09.650')
    expect(vtt).toContain('Welcome to the SceneFlow Podcast')
    expect(vtt).toContain('CLIP 90')

    const yt = generateYoutubeChaptersText({ includesMidRollPromo: false })
    expect(yt.startsWith('0:00 Cold Open')).toBe(true)
    expect(yt).toContain('1:10 #10 · Generative Enzyme')
    expect(yt).toContain('13:40 Behind This Episode')
    expect(formatPodcastTimestamp(900)).toBe('15:00')
    expect(formatPodcastTimestamp(930)).toBe('15:30')

    expect(FOUNDER_PODCAST_PROMO_CLIPS).toHaveLength(5)
    const promoVttEn = generatePromoWebVtt()
    expect(promoVttEn.startsWith('WEBVTT')).toBe(true)
    expect(promoVttEn).toContain('PROMO 01')
    expect(promoVttEn).toContain('PROMO 05')
    expect(promoVttEn).toContain('sceneflowai.studio')

    const promoVttEs = generatePromoWebVtt({
      spokenTextByClipId: { 'promo-short-01': '2026 rompió el techo del razonamiento.' },
    })
    expect(promoVttEs).toContain('2026 rompió el techo del razonamiento.')
  })
})

describe('Founder Avatar Podcast landing page integration & rendering', () => {
  it('renders the Dual-Format Avatar Proof Theater with MP4/WebM sources, Beat X-Ray HUD, Proof Jumps, and YouTube CTA', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        NextIntlClientProvider,
        { locale: 'en', messages: enMessages },
        React.createElement(FounderAvatarPodcastTheater, { context: 'home' })
      )
    )

    expect(html).toContain('data-testid="founder-avatar-podcast-theater"')
    expect(html).toContain('data-testid="podcast-beat-xray-hud"')
    expect(html).toContain('data-testid="podcast-proof-jumps"')
    expect(FOUNDER_AVATAR_PODCAST_MANIFEST.includesMidRollPromo).toBe(true)
    expect(FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.webmUrl).toContain('sceneflow-podcast-ep01.webm')
    expect(FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.posterUrl).toContain('poster-16x9.webp')
    expect(FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.captionsVttUrl).toContain('captions-en.vtt')
    expect(FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.webmUrl).toContain('sceneflow-podcast-promo-9x16.webm')
    expect(FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.posterUrl).toContain('poster-9x16.webp')

    expect(html).toContain('type="video/webm"')
    expect(html).toContain('type="video/mp4"')
    expect(html).toContain('kind="subtitles"')
    expect(html).toContain(FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.webmUrl)
    expect(html).toContain(FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.mp4Url)
    expect(html).toContain(FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.webmUrl)
    expect(html).toContain(FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.mp4Url)
    expect(html).toContain('https://youtu.be/PA9o9Ror2zo')
    expect(html).toContain('https://youtube.com/shorts/WOufWa-kaWg')
    expect(html).toContain('CLIP 01')
    expect(html).toContain('Face &amp; Voice Lock')
    expect(html).toContain('30s Studio Mid-Roll')
    expect(html).toContain('How This Was Made')
    expect(html).toContain('data-testid="podcast-multilanguage-badge"')
    expect(html).toContain('7 Languages')
    expect(html).toContain('ep01-es.vtt')
    expect(html).toContain('ep01-th.vtt')
    expect(html).toContain('promo-en.vtt')
    expect(html).toContain('promo-th.vtt')
  })

  it('publishes multilanguage audio, caption, and localized 9:16 promo tracks and auto-selects visitor locale', () => {
    expect(FOUNDER_AVATAR_PODCAST_MANIFEST.availableLocales).toEqual([
      'en',
      'es',
      'pt',
      'hi',
      'zh',
      'ar',
      'th',
    ])

    for (const loc of ['en', 'es', 'pt', 'hi', 'zh', 'ar', 'th'] as const) {
      expect(FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.captionVttUrls?.[loc]).toContain(
        `ep01-${loc}.vtt`
      )
      expect(FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.captionVttUrls?.[loc]).toContain(
        `promo-${loc}.vtt`
      )
      expect(FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.videoUrlsByLocale?.[loc]?.mp4Url).toBeTruthy()
      expect(FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.videoUrlsByLocale?.[loc]?.webmUrl).toBeTruthy()
    }

    for (const loc of ['es', 'pt', 'hi', 'zh', 'ar'] as const) {
      expect(FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.audioUrls?.[loc]).toContain(
        `ep01-${loc}.m4a`
      )
    }
    for (const loc of ['es', 'pt', 'hi', 'zh', 'ar', 'th'] as const) {
      expect(FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.audioUrls?.[loc]).toContain(
        `promo-${loc}.m4a`
      )
    }

    // Verify visitor locale auto-resolves the localized muxed 9:16 promo sources (including zh-CN -> zh)
    const esHtml = renderToStaticMarkup(
      React.createElement(
        NextIntlClientProvider,
        { locale: 'es', messages: esMessages },
        React.createElement(FounderAvatarPodcastTheater, { context: 'home' })
      )
    )
    expect(esHtml).toContain('sceneflow-podcast-promo-9x16-es.webm')
    expect(esHtml).toContain('sceneflow-podcast-promo-9x16-es.mp4')

    const zhHtml = renderToStaticMarkup(
      React.createElement(
        NextIntlClientProvider,
        { locale: 'zh-CN', messages: zhMessages },
        React.createElement(FounderAvatarPodcastTheater, { context: 'home' })
      )
    )
    expect(zhHtml).toContain('sceneflow-podcast-promo-9x16-zh.webm')
    expect(zhHtml).toContain('sceneflow-podcast-promo-9x16-zh.mp4')

    const thHtml = renderToStaticMarkup(
      React.createElement(
        NextIntlClientProvider,
        { locale: 'th', messages: thMessages },
        React.createElement(FounderAvatarPodcastTheater, { context: 'home' })
      )
    )
    expect(thHtml).toContain('sceneflow-podcast-promo-9x16-th.webm')
    expect(thHtml).toContain('sceneflow-podcast-promo-9x16-th.mp4')
    // Auto-enables Thai closed captions on initial /th load whenever ep01-th.m4a is not yet published
    if (!FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.audioUrls?.th) {
      expect(thHtml).toContain('aria-pressed="true"')
    }
  })

  it('embeds the theater inside HostAvatarContinuitySpotlight and promotes it right after ProductionExamplesSection on home', () => {
    const spotlightHtml = renderToStaticMarkup(
      React.createElement(
        NextIntlClientProvider,
        { locale: 'en', messages: enMessages },
        React.createElement(HostAvatarContinuitySpotlight, { context: 'home' })
      )
    )
    expect(spotlightHtml).toContain('data-testid="host-avatar-continuity-spotlight"')
    expect(spotlightHtml).toContain('data-testid="founder-avatar-podcast-theater"')

    const landing = readSource('src/app/LandingPageClient.tsx')
    const examplesIdx = landing.indexOf('<ProductionExamplesSection />')
    const avatarIdx = landing.indexOf('<HostAvatarContinuitySpotlight context="home" />')
    const howItWorksIdx = landing.indexOf('id="how-it-works"')
    expect(examplesIdx).toBeGreaterThan(-1)
    expect(avatarIdx).toBeGreaterThan(examplesIdx)
    expect(avatarIdx).toBeLessThan(howItWorksIdx)

    const cardSrc = readSource('src/components/landing/ProductionStyleCard.tsx')
    expect(cardSrc).toContain('data-testid="podcast-card-founder-proof-link"')
    expect(cardSrc).toContain('#host-avatar-continuity')
  })

  it('adds the live Founder Avatar Podcast callout inside FounderSection (/about)', () => {
    const founderHtml = renderToStaticMarkup(
      React.createElement(
        NextIntlClientProvider,
        { locale: 'en', messages: enMessages },
        React.createElement(FounderSection)
      )
    )
    expect(founderHtml).toContain('data-testid="founder-avatar-podcast-callout"')
    expect(founderHtml).toContain('/#host-avatar-continuity')
    expect(founderHtml).toContain('https://youtu.be/PA9o9Ror2zo')
  })

  it('registers host-avatar-continuity and podcast telemetry tracks cleanly', () => {
    expect(LANDING_SECTION_ID_SET.has('host-avatar-continuity')).toBe(true)
    expect(VALID_WALKTHROUGH_TRACK_IDS.has('avatar-podcast-full')).toBe(true)
    expect(VALID_WALKTHROUGH_TRACK_IDS.has('avatar-podcast-promo')).toBe(true)

    const fullEvent = sanitizeTelemetryEvent(
      {
        eventType: 'walkthrough_play',
        sessionId: 'sess-podcast-9999',
        locale: 'en',
        trackId: 'avatar-podcast-full',
        chapterId: 'behind-architecture',
        audioLocale: 'en',
        milestonePct: 50,
      },
      'desktop'
    )
    expect(fullEvent).toMatchObject({
      eventType: 'walkthrough_play',
      sectionId: 'host-avatar-continuity',
      trackId: 'avatar-podcast-full',
      chapterId: 'behind-architecture',
      milestonePct: 50,
    })

    const promoEvent = sanitizeTelemetryEvent(
      {
        eventType: 'walkthrough_play',
        sessionId: 'sess-podcast-9999',
        locale: 'en',
        trackId: 'avatar-podcast-promo',
        chapterId: 'vertical-promo-50s',
        audioLocale: 'en',
        milestonePct: 100,
      },
      'mobile'
    )
    expect(promoEvent).toMatchObject({
      eventType: 'walkthrough_play',
      sectionId: 'host-avatar-continuity',
      trackId: 'avatar-podcast-promo',
      milestonePct: 100,
    })
  })
})
