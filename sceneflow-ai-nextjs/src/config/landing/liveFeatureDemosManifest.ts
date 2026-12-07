/**
 * Auto-updated by `scripts/produce-live-feature-demos.ts`.
 *
 * Tracks which Live App Walkthrough chapters have produced:
 *  - `hasAudioMix`: Automated studio voiceover + ducked background score MP3
 *  - `hasVideo`: Real screen-capture MP4 + WebM mastered with the audio mix
 *  - `hasPoster`: Extracted crisp WebP poster frame from the real screen capture
 *  - `hasMultilingualDubs`: Localized audio mixes across all 7 landing dub locales
 *  - `durationSec`: Mastered video duration in seconds (covers all language versions)
 *  - `localeDurationsSec`: Exact audio mix duration in seconds per locale
 */

import type { LiveDemoDubLocaleId, LiveFeatureDemoId } from './liveFeatureDemos'

export interface LiveFeatureDemoMediaStatus {
  hasAudioMix: boolean
  hasVideo: boolean
  hasPoster: boolean
  hasMultilingualDubs?: boolean
  durationSec: number
  localeDurationsSec?: Partial<Record<LiveDemoDubLocaleId, number>>
  updatedAt?: string
}

export const LIVE_FEATURE_DEMOS_MANIFEST: Record<
  LiveFeatureDemoId,
  LiveFeatureDemoMediaStatus
> = {
  'series-bible': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    hasMultilingualDubs: true,
    durationSec: 78,
    localeDurationsSec: {
      en: 50.7,
      es: 60.6,
      pt: 58.4,
      hi: 53.9,
      zh: 59.1,
      ar: 77.5,
      th: 63.6,
    },
    updatedAt: '2026-12-07',
  },
  'blueprint-lock': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    hasMultilingualDubs: true,
    durationSec: 78,
    localeDurationsSec: {
      en: 49.2,
      es: 53.4,
      pt: 61.9,
      hi: 50.3,
      zh: 60.8,
      ar: 67.2,
      th: 77.6,
    },
    updatedAt: '2026-12-07',
  },
  'continuity-library': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    hasMultilingualDubs: true,
    durationSec: 99,
    localeDurationsSec: {
      en: 67.8,
      es: 87,
      pt: 82,
      hi: 68.5,
      zh: 88.6,
      ar: 98.4,
      th: 97,
    },
    updatedAt: '2026-12-07',
  },
  'beat-first-production': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    hasMultilingualDubs: true,
    durationSec: 75,
    localeDurationsSec: {
      en: 57,
      es: 61.8,
      pt: 64.3,
      hi: 54.7,
      zh: 63,
      ar: 74.6,
      th: 68.5,
    },
    updatedAt: '2026-12-07',
  },
  'clips-flowdirector': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    hasMultilingualDubs: true,
    durationSec: 73,
    localeDurationsSec: {
      en: 50.6,
      es: 65.3,
      pt: 60.9,
      hi: 51.9,
      zh: 59.8,
      ar: 72.6,
      th: 72.5,
    },
    updatedAt: '2026-12-07',
  },
  'mixer-screening': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    hasMultilingualDubs: true,
    durationSec: 78,
    localeDurationsSec: {
      en: 56.1,
      es: 60.4,
      pt: 59.1,
      hi: 60.6,
      zh: 58.7,
      ar: 77.5,
      th: 72.3,
    },
    updatedAt: '2026-12-07',
  },
  'producer-ops': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    hasMultilingualDubs: true,
    durationSec: 83,
    localeDurationsSec: {
      en: 62.4,
      es: 72.5,
      pt: 70.9,
      hi: 61.8,
      zh: 79.8,
      ar: 79.5,
      th: 82.3,
    },
    updatedAt: '2026-12-07',
  },
  'studio-academy': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    hasMultilingualDubs: true,
    durationSec: 80,
    localeDurationsSec: {
      en: 55.9,
      es: 63.6,
      pt: 61.1,
      hi: 56.1,
      zh: 77.7,
      ar: 79.1,
      th: 76.1,
    },
    updatedAt: '2026-12-07',
  },
  'global-localization': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    hasMultilingualDubs: true,
    durationSec: 79,
    localeDurationsSec: {
      en: 54.3,
      es: 63.2,
      pt: 63.2,
      hi: 59.4,
      zh: 64.8,
      ar: 68.8,
      th: 78.1,
    },
    updatedAt: '2026-12-07',
  },
}
