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
    hasVideo: true,
    hasPoster: true,
    durationSec: 46,
    updatedAt: '2026-12-07',
  },
  'blueprint-lock': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    durationSec: 44,
    updatedAt: '2026-12-07',
  },
  'continuity-library': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    durationSec: 63,
    updatedAt: '2026-12-07',
  },
  'beat-first-production': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    durationSec: 52,
    updatedAt: '2026-12-07',
  },
  'clips-flowdirector': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    durationSec: 46,
    updatedAt: '2026-12-07',
  },
  'mixer-screening': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    durationSec: 51,
    updatedAt: '2026-12-07',
  },
  'producer-ops': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    durationSec: 58,
    updatedAt: '2026-12-07',
  },
  'studio-academy': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    durationSec: 51,
    updatedAt: '2026-12-07',
  },
  'global-localization': {
    hasAudioMix: true,
    hasVideo: true,
    hasPoster: true,
    durationSec: 50,
    updatedAt: '2026-12-07',
  },
}
