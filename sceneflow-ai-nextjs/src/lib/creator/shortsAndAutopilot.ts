/**
 * Pillars 6 & 7: 1-Click Viral Shorts 9:16 Reframing Strategy & Global Channel Autopilot
 *
 * Technical Ground Truth (Omni vs FFmpeg):
 *  - Vertex Omni 1.2 Flash `task: 'edit'` & `task: 'upscale'` require omitting `aspect_ratio`
 *    (they strictly preserve the input clip's aspect ratio).
 *  - Fresh Omni / Veo generation (`I2V`/`REF`/`T2V`) natively supports `aspectRatio: '9:16'`.
 *  - Therefore, EVERY shot in an episode can be converted into crisp `1080×1920` 9:16 Shorts
 *    via 4 creator-grade modes:
 *      1. `crop_fill`      — FFmpeg Cloud Run subject-anchored vertical crop (0 AI credits)
 *      2. `split_screen`   — Top wide 16:9 demo/B-roll + Bottom zoomed host (0 AI credits)
 *      3. `blur_pillarbox` — Full uncropped 16:9 cinema shot over soft dark blur + captions
 *      4. `native_9x16`    — Nano Banana 3 outpaints 2K start frame to 9:16 for native vertical render
 */

import type { KineticCaptionStyleId } from './kineticCaptionsEngine'
import type { YoutubePublishBundle } from '@/types/publishingAssets'

export type ShortsReframeMode = 'crop_fill' | 'split_screen' | 'blur_pillarbox' | 'native_9x16'

export interface ViralShortCandidate {
  id: string
  title: string
  hookBanner: string
  hookScore: number
  rationale: string
  sceneIndex: number
  sceneId?: string
  startSec: number
  endSec: number
  durationSec: number
  reframeMode: ShortsReframeMode
  captionStyle: KineticCaptionStyleId
  spokenExcerpt: string
  platforms: Array<'youtube-shorts' | 'instagram-reels' | 'tiktok'>
  hashtags: string[]
  renderedMp4Url?: string
  renderJobId?: string
  status?: 'draft' | 'rendering' | 'ready' | 'error'
}

export function recommendShortsReframeMode(params: {
  isTalkingHead: boolean
  hasScreenRecording?: boolean
  isWideAction?: boolean
}): ShortsReframeMode {
  if (params.hasScreenRecording) return 'split_screen'
  if (params.isTalkingHead) return 'crop_fill'
  if (params.isWideAction) return 'blur_pillarbox'
  return 'crop_fill'
}

export interface GlobalLanguageChannelStatus {
  language: string
  languageName: string
  hasAudioDub: boolean
  hasLipSyncedHost: boolean
  hasRenderedStream: boolean
  hasLocalizedMetadata: boolean
  hasLocalizedThumbnail: boolean
  localizedTitle?: string
  localizedThumbnailHeadline?: string
  thumbnailUrl?: string
  readinessPct: number
}

export const GLOBAL_AUTOPILOT_LANGUAGES: Array<{ code: string; name: string; native: string }> = [
  { code: 'es', name: 'Spanish', native: 'Español' },
  { code: 'pt', name: 'Portuguese', native: 'Português' },
  { code: 'fr', name: 'French', native: 'Français' },
  { code: 'de', name: 'German', native: 'Deutsch' },
  { code: 'ja', name: 'Japanese', native: '日本語' },
  { code: 'ko', name: 'Korean', native: '한국어' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
  { code: 'it', name: 'Italian', native: 'Italiano' },
  { code: 'ar', name: 'Arabic', native: 'العربية' },
  { code: 'zh', name: 'Chinese', native: '中文' },
]

export function computeGlobalAutopilotMatrix(params: {
  targetLanguages: string[]
  youtubeByLanguage: Record<string, YoutubePublishBundle | undefined>
  availableStreamLanguages: string[]
  renderedStreamLanguages: string[]
  audioDubLanguages: string[]
  lipSyncedLanguages: string[]
}): GlobalLanguageChannelStatus[] {
  const unique = Array.from(
    new Set(params.targetLanguages.map((l) => l.toLowerCase()).filter((l) => l && l !== 'en'))
  )
  const streamSet = new Set(params.availableStreamLanguages.map((l) => l.toLowerCase()))
  const renderedSet = new Set(params.renderedStreamLanguages.map((l) => l.toLowerCase()))
  const dubSet = new Set(params.audioDubLanguages.map((l) => l.toLowerCase()))
  const lipSet = new Set(params.lipSyncedLanguages.map((l) => l.toLowerCase()))

  return unique.map((lang) => {
    const meta = GLOBAL_AUTOPILOT_LANGUAGES.find((l) => l.code === lang)
    const bundle = params.youtubeByLanguage[lang]
    const hasAudioDub = dubSet.has(lang) || streamSet.has(lang)
    const hasLipSyncedHost = lipSet.has(lang)
    const hasRenderedStream = renderedSet.has(lang)
    const hasLocalizedMetadata = Boolean(bundle?.title?.trim() && bundle?.description?.trim())
    const hasLocalizedThumbnail = Boolean(bundle?.thumbnailUrl?.trim())

    const checks = [
      hasAudioDub,
      hasLipSyncedHost,
      hasRenderedStream,
      hasLocalizedMetadata,
      hasLocalizedThumbnail,
    ]
    const readinessPct = Math.round((checks.filter(Boolean).length / checks.length) * 100)

    return {
      language: lang,
      languageName: meta ? `${meta.name} (${meta.native})` : lang.toUpperCase(),
      hasAudioDub,
      hasLipSyncedHost,
      hasRenderedStream,
      hasLocalizedMetadata,
      hasLocalizedThumbnail,
      localizedTitle: bundle?.title,
      localizedThumbnailHeadline: bundle?.thumbnailPrompt,
      thumbnailUrl: bundle?.thumbnailUrl,
      readinessPct,
    }
  })
}
