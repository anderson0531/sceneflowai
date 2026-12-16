import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildChapterSrtCues,
  buildUnifiedMlaTimeline,
  buildYoutubeDescription,
  computeLocaleTempoRatio,
  formatSrtTimestamp,
  formatVttTimestamp,
  formatYoutubeChapterTimestamp,
  renderSrtDocument,
  renderVttDocument,
  WALKTHROUGH_CHAPTERS,
  WALKTHROUGH_LOCALE_META,
  WALKTHROUGH_MLA_LOCALES,
  WALKTHROUGH_SEGMENTS,
  WALKTHROUGH_SERIES_CONCEPT,
  WALKTHROUGH_YOUTUBE_BASE_META,
} from '@/config/walkthrough/seriesToPromoWalkthrough'
import { SERIES_TO_PROMO_WALKTHROUGH_MANIFEST } from '@/config/landing/seriesToPromoWalkthroughManifest'

describe('Series-to-Promo Full Walkthrough Spec, 5-Stage Scene Pipeline & YouTube MLA', () => {
  it('defines a coherent 11-chapter progression covering 5-stage Scene Pipeline & standardized terminology', () => {
    expect(WALKTHROUGH_CHAPTERS).toHaveLength(11)
    expect(WALKTHROUGH_CHAPTERS.map((c) => c.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    expect(WALKTHROUGH_SERIES_CONCEPT.title).toBe('The Meridian Protocol')
    expect(WALKTHROUGH_SERIES_CONCEPT.episodeCount).toBe(5)

    const fullScript = WALKTHROUGH_CHAPTERS.map((c) => c.narrationScript).join('\n')
    expect(fullScript).toContain('Series Room')
    expect(fullScript).toContain('Blueprint Room')
    expect(fullScript).toContain('Production Stage')
    expect(fullScript).toContain('Story Consistency')
    expect(fullScript).toContain('Visual Continuity')
    expect(fullScript).toContain('Audience Resonance')
    expect(fullScript).toContain('FlowDirector')
    expect(fullScript).toContain('Promo Builder')
    expect(fullScript).toContain('Multi-Language Agent')
    expect(fullScript).toContain('Screening Room')

    // Chapter 08 explicitly walks through the 5-stage Scene Pipeline + 3 automation tiers
    const ch08 = WALKTHROUGH_CHAPTERS.find((c) => c.id === 'ch08-scene-shots-audio-multilang')!
    expect(ch08.narrationScript).toContain('Prep')
    expect(ch08.narrationScript).toContain('Sound')
    expect(ch08.narrationScript).toContain('Visuals')
    expect(ch08.narrationScript).toContain('Review')
    expect(ch08.narrationScript).toContain('Deliver')
    expect(ch08.narrationScript).toContain('Scene Agent')
    expect(ch08.narrationScript).toContain('Production Agent')
    expect(ch08.narrationScript.toLowerCase()).toContain('twenty-six')
    expect(ch08.narrationScript.toLowerCase()).toContain('promo itself')
  })

  it('partitions all 11 chapters cleanly across the 5 Landing Page macro segments', () => {
    expect(WALKTHROUGH_SEGMENTS).toHaveLength(5)
    const flattened = WALKTHROUGH_SEGMENTS.flatMap((s) => s.chapterIds)
    expect(flattened).toEqual(WALKTHROUGH_CHAPTERS.map((c) => c.id))
  })

  it('configures all 7 YouTube Multi-Language Audio locales completely', () => {
    expect(WALKTHROUGH_MLA_LOCALES).toEqual(['en', 'es', 'pt', 'hi', 'zh', 'ar', 'th'])
    for (const locale of WALKTHROUGH_MLA_LOCALES) {
      const meta = WALKTHROUGH_LOCALE_META[locale]
      expect(meta.code).toBe(locale)
      expect(meta.bcp47).toMatch(/^[a-z]{2,3}-[A-Z]{2}$/)
      expect(meta.youtubeLanguageName.length).toBeGreaterThan(2)
    }
  })

  it('anchors chapter durations tightly to English narration + exact 5.0s lag and tempo-matches longer dubs', () => {
    const voDurationsByChapter: Record<
      string,
      Partial<Record<(typeof WALKTHROUGH_MLA_LOCALES)[number], number>>
    > = {}
    for (const ch of WALKTHROUGH_CHAPTERS) {
      voDurationsByChapter[ch.id] = {
        en: 50,
        es: 60,
        th: 75,
      }
    }

    const { slots, totalDurationSec } = buildUnifiedMlaTimeline({
      chapters: WALKTHROUGH_CHAPTERS,
      voDurationsByChapter,
      promoMasterDurationSec: 60,
      leadInSec: 0.5,
      postNarrationLagSec: 5.0,
    })

    expect(slots).toHaveLength(11)
    expect(slots[0].startSec).toBe(0)
    expect(slots[0].promoSegmentSec).toBe(10)
    expect(slots[0].voOffsetWithinChapterSec).toBe(10.5)

    // Every chapter slot is tightly sized to EN (50s) + 0.5s lead-in + 5.0s lag = 55.5s (NOT 77s!)
    for (let i = 0; i < slots.length; i++) {
      expect(slots[i].narrationSegmentSec).toBeCloseTo(55.5, 2)
      if (i > 0) {
        expect(slots[i].startSec).toBeCloseTo(slots[i - 1].endSec, 2)
      }
    }

    // Tempo helper leaves EN untouched (1.0) and smoothly accelerates longer dubs to fit inside slot
    expect(computeLocaleTempoRatio(50, 53.8)).toBe(1.0)
    expect(computeLocaleTempoRatio(60, 53.8)).toBeCloseTo(60 / 53.8, 3)
    expect(computeLocaleTempoRatio(75, 53.8)).toBeCloseTo(75 / 53.8, 3)

    const finale = slots[slots.length - 1]
    expect(finale.promoSegmentSec).toBe(60)
    expect(finale.voOffsetWithinChapterSec).toBe(60.5)
    expect(totalDurationSec).toBeCloseTo(finale.endSec, 2)
  })

  it('formats YouTube chapter timestamps, SRT/WebVTT subtitles, and descriptions cleanly', () => {
    expect(formatYoutubeChapterTimestamp(0)).toBe('0:00')
    expect(formatYoutubeChapterTimestamp(65)).toBe('1:05')
    expect(formatYoutubeChapterTimestamp(3661)).toBe('1:01:01')
    expect(formatSrtTimestamp(65.432)).toBe('00:01:05,432')
    expect(formatVttTimestamp(65.432)).toBe('00:01:05.432')

    const cues = buildChapterSrtCues({
      text: 'Welcome to SceneFlow AI. Today we go from series concept to broadcast promo.',
      voStartSec: 10.5,
      voDurationSec: 8.0,
    })
    expect(cues.length).toBeGreaterThanOrEqual(2)
    expect(cues[0].startSec).toBeCloseTo(10.5, 2)
    expect(cues[cues.length - 1].endSec).toBeCloseTo(18.5, 2)

    const srt = renderSrtDocument(cues)
    expect(srt).toContain('00:00:10,500 -->')
    const vtt = renderVttDocument(cues)
    expect(vtt.startsWith('WEBVTT')).toBe(true)
    expect(vtt).toContain('00:00:10.500 -->')

    const { slots } = buildUnifiedMlaTimeline({
      chapters: WALKTHROUGH_CHAPTERS,
      voDurationsByChapter: {},
      promoMasterDurationSec: 60,
    })
    const desc = buildYoutubeDescription({
      intro: WALKTHROUGH_YOUTUBE_BASE_META.descriptionIntro,
      slots,
    })
    expect(desc).toContain('CHAPTERS:\n0:00 Cold Open')
  })

  it('wires SeriesToPromoWalkthroughSection onto LandingPageClient and guards no-localhost capture', () => {
    const landingSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/LandingPageClient.tsx'),
      'utf8'
    )
    expect(landingSrc).toContain('SeriesToPromoWalkthroughSection')
    expect(landingSrc).toContain('full-walkthrough-proof')

    const captureSrc = fs.readFileSync(
      path.join(process.cwd(), 'scripts/capture-series-to-promo-walkthrough.ts'),
      'utf8'
    )
    expect(captureSrc).toContain('https://www.sceneflowai.studio')
    expect(captureSrc).toContain('Refusing to run browser capture against local server')
    expect(captureSrc).toContain('scene-stage-prep')
    expect(captureSrc).toContain('scene-stage-deliver')

    // Published Vercel Blob CDN manifest is populated for Landing Page Proof Player
    expect(SERIES_TO_PROMO_WALKTHROUGH_MANIFEST.masterVideoUrl).toMatch(/^https:\/\//)
    expect(SERIES_TO_PROMO_WALKTHROUGH_MANIFEST.posterUrl).toMatch(/^https:\/\//)
    expect(SERIES_TO_PROMO_WALKTHROUGH_MANIFEST.chapters).toHaveLength(11)
    for (const loc of WALKTHROUGH_MLA_LOCALES) {
      expect(SERIES_TO_PROMO_WALKTHROUGH_MANIFEST.audioUrls[loc]).toMatch(/^https:\/\//)
      expect(SERIES_TO_PROMO_WALKTHROUGH_MANIFEST.captionVttUrls[loc]).toMatch(/^https:\/\//)
    }
  })
})
