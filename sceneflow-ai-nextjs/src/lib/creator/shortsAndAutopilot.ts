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
import {
  isCompositeHostLayout,
  resolvePortraitReframeForUploadedLayout,
  type UploadedClipLayout,
} from './uploadedClipLayout'

export type ShortsReframeMode =
  | 'crop_fill'
  | 'split_screen'
  | 'split_lr_stack'
  | 'pip_br_stack'
  | 'pip_bl_stack'
  | 'pip_tr_stack'
  | 'pip_tl_stack'
  | 'blur_pillarbox'
  | 'native_9x16'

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

/**
 * Framing directive injected into 16:9 podcast host masters when vertical Shorts/Reels
 * derivation is enabled (T4 benchmark: 16:9 renders studio backdrops at 5/5 while native
 * 9:16 can drop the prompted studio set; single 16:9 master -> FFmpeg crop_fill cuts GPU COGS 50%).
 */
export const HOST_SHORTS_SAFE_ZONE_PROMPT_HINT =
  'Keep head and shoulders cleanly centered with generous horizontal margins on left and right for crisp vertical 9:16 crop.'

export function recommendShortsReframeMode(params: {
  isTalkingHead: boolean
  isAvatarHost?: boolean
  hasScreenRecording?: boolean
  isWideAction?: boolean
  /** Phase 2C: Uploaded live/OBS/StreamYard split-screen or corner-PiP clip layout */
  uploadedClipLayout?: UploadedClipLayout | null
}): ShortsReframeMode {
  if (isCompositeHostLayout(params.uploadedClipLayout)) {
    const mapped = resolvePortraitReframeForUploadedLayout(params.uploadedClipLayout)
    if (mapped !== 'letterbox') return mapped
  }
  if (params.hasScreenRecording) return 'split_screen'
  if (params.isAvatarHost || params.isTalkingHead) return 'crop_fill'
  if (params.isWideAction) return 'blur_pillarbox'
  return 'crop_fill'
}

export function shouldRenderHostMasterIn16x9(params: {
  isAvatarHost: boolean
  hasVerified9x16StudioRef?: boolean
}): {
  render16x9Master: boolean
  reframeMode: ShortsReframeMode
  rationale: string
} {
  if (params.isAvatarHost && !params.hasVerified9x16StudioRef) {
    return {
      render16x9Master: true,
      reframeMode: 'crop_fill',
      rationale:
        'Render one 16:9 master (5/5 studio fidelity, avoids native 9:16 backdrop drop) and derive 9:16 via zero-credit FFmpeg crop_fill (50% GPU COGS savings).',
    }
  }
  return {
    render16x9Master: false,
    reframeMode: 'native_9x16',
    rationale: 'Verified 9:16 studio reference supplied for native vertical host render.',
  }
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
