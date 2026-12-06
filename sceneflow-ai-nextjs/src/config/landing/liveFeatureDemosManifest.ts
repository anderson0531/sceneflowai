/**
 * Auto-updated by `scripts/produce-live-feature-demos.ts`.
 *
 * Tracks which Live App Walkthrough chapters have produced:
 *  - `hasAudioMix`: Automated studio voiceover + ducked background score MP3
 *  - `hasVideo`: Real screen-capture MP4 + WebM mastered with the audio mix
 *  - `hasPoster`: Extracted crisp WebP poster frame from the real screen capture
 *  - `durationSec`: Exact duration in seconds of the mastered track/video
 */

import type { LiveFeatureDemoId } from './liveFeatureDemos'

export interface LiveFeatureDemoMediaStatus {
  hasAudioMix: boolean
  hasVideo: boolean
  hasPoster: boolean
  durationSec: number
  updatedAt?: string
}

export const LIVE_FEATURE_DEMOS_MANIFEST: Record<
  LiveFeatureDemoId,
  LiveFeatureDemoMediaStatus
> = {
  'series-bible': {
    hasAudioMix: true,
    hasVideo: false,
    hasPoster: false,
    durationSec: 46,
    updatedAt: '2026-12-06',
  },
  'blueprint-lock': {
    hasAudioMix: true,
    hasVideo: false,
    hasPoster: false,
    durationSec: 44,
    updatedAt: '2026-12-06',
  },
  'continuity-library': {
    hasAudioMix: true,
    hasVideo: false,
    hasPoster: false,
    durationSec: 63,
    updatedAt: '2026-12-06',
  },
  'beat-first-production': {
    hasAudioMix: true,
    hasVideo: false,
    hasPoster: false,
    durationSec: 52,
    updatedAt: '2026-12-06',
  },
  'clips-flowdirector': {
    hasAudioMix: true,
    hasVideo: false,
    hasPoster: false,
    durationSec: 46,
    updatedAt: '2026-12-06',
  },
  'mixer-screening': {
    hasAudioMix: true,
    hasVideo: false,
    hasPoster: false,
    durationSec: 51,
    updatedAt: '2026-12-06',
  },
  'producer-ops': {
    hasAudioMix: true,
    hasVideo: false,
    hasPoster: false,
    durationSec: 62,
    updatedAt: '2026-12-06',
  },
  'studio-academy': {
    hasAudioMix: true,
    hasVideo: false,
    hasPoster: false,
    durationSec: 56,
    updatedAt: '2026-12-06',
  },
}
