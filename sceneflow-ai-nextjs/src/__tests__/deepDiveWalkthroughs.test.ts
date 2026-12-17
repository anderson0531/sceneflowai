import { describe, expect, it } from 'vitest'
import {
  DEEP_DIVE_TRACKS,
  getDeepDiveTrack,
  type DeepDiveTrackId,
} from '@/config/walkthrough/deepDiveWalkthroughs'
import {
  buildUnifiedMlaTimeline,
  computeLocaleTempoRatio,
  WALKTHROUGH_MLA_LOCALES,
} from '@/config/walkthrough/seriesToPromoWalkthrough'
import { DEEP_DIVE_WALKTHROUGHS_MANIFEST } from '@/config/landing/deepDiveWalkthroughsManifest'

describe('Deep-Dive Proof Suite walkthrough specifications', () => {
  it('defines 3 deep-dive tracks (automation, review, director) with 4 chapters each', () => {
    expect(DEEP_DIVE_TRACKS.map((t) => t.id)).toEqual(['automation', 'review', 'director'])
    for (const track of DEEP_DIVE_TRACKS) {
      expect(track.chapters).toHaveLength(4)
      expect(track.chapters.map((c) => c.order)).toEqual([1, 2, 3, 4])
      for (const ch of track.chapters) {
        expect(ch.narrationScript.length).toBeGreaterThan(220)
        expect(ch.lowerThirdTitle.length).toBeGreaterThan(5)
        expect(ch.lowerThirdSubtitle.length).toBeGreaterThan(10)
      }
    }
  })

  it('covers all requested Automation, Review, and Director Control capabilities in scripts', () => {
    const autoText = getDeepDiveTrack('automation')
      .chapters.map((c) => c.narrationScript)
      .join(' ')
    expect(autoText).toMatch(/blank page/i)
    expect(autoText).toMatch(/Film Treatment/i)
    expect(autoText).toMatch(/still prompts/i)
    expect(autoText).toMatch(/clip prompts/i)
    expect(autoText).toMatch(/Production Agent/i)
    expect(autoText).toMatch(/Scene Agent/i)
    expect(autoText).toMatch(/Audio Agent/i)
    expect(autoText).toMatch(/Stills Agent/i)
    expect(autoText).toMatch(/Clips Agent/i)
    expect(autoText).toMatch(/Draft/i)
    expect(autoText).toMatch(/Final/i)
    expect(autoText).toMatch(/Standard/i)
    expect(autoText).toMatch(/Creative/i)
    expect(autoText).toMatch(/seventy-five percent/i)

    const reviewText = getDeepDiveTrack('review')
      .chapters.map((c) => c.narrationScript)
      .join(' ')
    expect(reviewText).toMatch(/Audience Resonance/i)
    expect(reviewText).toMatch(/one-click/i)
    expect(reviewText).toMatch(/Target Audience/i)
    expect(reviewText).toMatch(/Global Filming Style/i)
    expect(reviewText).toMatch(/Scene Breakdown/i)
    expect(reviewText).toMatch(/Global Director Note/i)
    expect(reviewText).toMatch(/inexperienced and experienced/i)
    expect(reviewText).toMatch(/FlowDirector/i)
    expect(reviewText).toMatch(/Shot Director/i)
    expect(reviewText).toMatch(/Screening Room/i)
    expect(reviewText).toMatch(/preview tool/i)
    expect(reviewText).toMatch(/Collaborate/i)

    const directorText = getDeepDiveTrack('director')
      .chapters.map((c) => c.narrationScript)
      .join(' ')
    expect(directorText).toMatch(/Series Director/i)
    expect(directorText).toMatch(/Blueprint Director/i)
    expect(directorText).toMatch(/Scene Director/i)
    expect(directorText).toMatch(/Shot Director/i)
    expect(directorText).toMatch(/Voice Dictation/i)
    expect(directorText).toMatch(/lighting/i)
    expect(directorText).toMatch(/emotion/i)
    expect(directorText).toMatch(/Production Mixer/i)
    expect(directorText).toMatch(/Score Director/i)
  })

  it('computes exact English-anchored 5.0s breather timelines cleanly for every deep dive', () => {
    for (const track of DEEP_DIVE_TRACKS) {
      const voDurs: Record<string, Record<string, number>> = {}
      for (const ch of track.chapters) {
        voDurs[ch.id] = { en: 40.0, es: 46.0, th: 52.0 }
      }
      const { slots, totalDurationSec } = buildUnifiedMlaTimeline({
        chapters: track.chapters,
        voDurationsByChapter: voDurs,
        promoMasterDurationSec: 0,
        leadInSec: 0.5,
        postNarrationLagSec: 5.0,
      })

      expect(slots).toHaveLength(4)
      expect(slots[0].startSec).toBe(0)
      for (const s of slots) {
        // 0.5 lead-in + 40.0 EN VO + 5.0 breather = 45.5s
        expect(s.durationSec).toBeCloseTo(45.5, 2)
        expect(s.promoSegmentSec).toBe(0)
      }
      expect(totalDurationSec).toBeCloseTo(182.0, 2)
      expect(computeLocaleTempoRatio(52.0, 45.5 - 0.5 - 1.2)).toBeGreaterThan(1.15)
    }
  })

  it('publishes live HTTPS Vercel Blob CDN assets for all 3 deep-dive tracks across all 7 languages', () => {
    const ids: DeepDiveTrackId[] = ['automation', 'review', 'director']
    for (const id of ids) {
      const m = DEEP_DIVE_WALKTHROUGHS_MANIFEST[id]
      expect(m.id).toBe(id)
      expect(m.masterVideoUrl).toMatch(/^https:\/\//)
      expect(m.posterUrl).toMatch(/^https:\/\//)
      expect(m.totalDurationSec).toBeGreaterThan(120)
      expect(m.chapters).toHaveLength(4)
      for (const loc of WALKTHROUGH_MLA_LOCALES) {
        expect(m.audioUrls[loc]).toMatch(/^https:\/\//)
        expect(m.captionVttUrls[loc]).toMatch(/^https:\/\//)
      }
    }
  })
})
