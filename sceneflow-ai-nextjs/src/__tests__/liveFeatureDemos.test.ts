import { describe, expect, it } from 'vitest'
import {
  LIVE_FEATURE_DEMOS,
  getLiveDemoAudioMixPath,
  getLiveDemoMp4Path,
  getLiveDemoPosterPath,
  getLiveDemoWebmPath,
} from '@/config/landing/liveFeatureDemos'
import { LIVE_FEATURE_DEMOS_MANIFEST } from '@/config/landing/liveFeatureDemosManifest'
import { FEATURE_ICONS } from '@/components/landing/keyFeatureIcons'
import { getKeyFeatureScreenshot } from '@/config/landing/keyFeatureScreenshots'

import {
  PLATFORM_SUITE_PILLARS,
  PRODUCER_OPS_ACADEMY_ROOM,
  EN_FEATURE_FRESHNESS_OVERRIDES,
} from '@/config/landing/platformFeatureCatalog'

describe('liveFeatureDemos config & manifest', () => {
  it('defines 8 ordered chapters with unique IDs and matching manifest entries', () => {
    expect(LIVE_FEATURE_DEMOS).toHaveLength(8)
    const ids = LIVE_FEATURE_DEMOS.map((c) => c.id)
    expect(new Set(ids).size).toBe(8)
    expect(LIVE_FEATURE_DEMOS.map((c) => c.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    for (const chapter of LIVE_FEATURE_DEMOS) {
      expect(LIVE_FEATURE_DEMOS_MANIFEST[chapter.id]).toBeDefined()
      expect(FEATURE_ICONS[chapter.relatedFeatureIcon]).toBeDefined()
      expect(getLiveDemoMp4Path(chapter.id)).toBe(`/landing/live-demos/${chapter.id}.mp4`)
      expect(getLiveDemoWebmPath(chapter.id)).toBe(`/landing/live-demos/${chapter.id}.webm`)
      expect(getLiveDemoPosterPath(chapter.id)).toBe(
        `/landing/live-demos/${chapter.id}-poster.webp`
      )
      expect(getLiveDemoAudioMixPath(chapter.id)).toBe(
        `/landing/live-demos/audio/${chapter.id}-mix.mp3`
      )
    }
  })

  it('has strictly increasing cue timestamps and clean public narration scripts', () => {
    for (const chapter of LIVE_FEATURE_DEMOS) {
      expect(chapter.narrationScript.trim().length).toBeGreaterThan(180)
      expect(chapter.narrationScript).not.toMatch(/\b(kling|veo|imagen|elevenlabs|hive)\b/i)
      expect(chapter.cues.length).toBeGreaterThanOrEqual(4)
      let prev = -1
      for (const cue of chapter.cues) {
        expect(cue.atSec).toBeGreaterThan(prev)
        expect(cue.atSec).toBeLessThan(chapter.targetDurationSec)
        prev = cue.atSec
      }
    }
  })
})

describe('inclusive platformFeatureCatalog (Producer Hub, Client Ops, Studio Academy & Freshness)', () => {
  it('exposes all 6 platform pillars and a 5th Producer, Ops & Academy room with valid icons and screenshots', () => {
    expect(PLATFORM_SUITE_PILLARS).toHaveLength(6)
    expect(PRODUCER_OPS_ACADEMY_ROOM.id).toBe('producer-ops')
    expect(PRODUCER_OPS_ACADEMY_ROOM.features.map((f) => f.icon)).toEqual([
      'producerStudio',
      'clientOps',
      'studioAcademy',
      'continuityQuarantine',
      'byokSecurity',
    ])

    for (const feature of PRODUCER_OPS_ACADEMY_ROOM.features) {
      expect(FEATURE_ICONS[feature.icon]).toBeDefined()
      expect(getKeyFeatureScreenshot(feature.icon)).not.toBeNull()
      expect(feature.learnMore?.items.length).toBeGreaterThanOrEqual(4)
    }

    expect(EN_FEATURE_FRESHNESS_OVERRIDES.newSeries?.title).toContain('Multi-Season')
    expect(EN_FEATURE_FRESHNESS_OVERRIDES.continuity?.title).toContain('Prop Variations')
    expect(EN_FEATURE_FRESHNESS_OVERRIDES.productionAgent?.description).toContain('429')
  })
})
