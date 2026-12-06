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

describe('liveFeatureDemos config & manifest', () => {
  it('defines 6 ordered chapters with unique IDs and matching manifest entries', () => {
    expect(LIVE_FEATURE_DEMOS).toHaveLength(6)
    const ids = LIVE_FEATURE_DEMOS.map((c) => c.id)
    expect(new Set(ids).size).toBe(6)
    expect(LIVE_FEATURE_DEMOS.map((c) => c.order)).toEqual([1, 2, 3, 4, 5, 6])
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
