/**
 * Live Vercel Blob CDN manifest for Episode 1 of the SceneFlow Founder Avatar Podcast
 * and its 50-second 9:16 vertical YouTube Shorts promo — including 7-language dubbed
 * audio tracks (EN, ES, PT, HI, ZH, AR, TH), synced WebVTT captions, and localized
 * 9:16 vertical promo masters.
 *
 * Auto-updated by `scripts/publish-founder-podcast-media.ts` and
 * `scripts/produce-founder-podcast-mla.ts`.
 */
import type { TrailerDubLocaleId } from '@/config/landing/productionPipelineDemo'

export interface FounderAvatarPodcastLocaleVideo {
  mp4Url: string
  webmUrl: string
}

export interface FounderAvatarPodcastAsset {
  mp4Url: string
  webmUrl: string
  posterUrl: string
  captionsVttUrl: string
  /** Time-locked alternate-language AAC (.m4a) tracks for live synced dub playback. */
  audioUrls?: Partial<Record<TrailerDubLocaleId, string>>
  /** Time-synced WebVTT subtitle tracks per supported landing video locale. */
  captionVttUrls?: Partial<Record<TrailerDubLocaleId, string>>
  /** Optional muxed per-locale video URLs (used on 50s vertical promo for native fullscreen audio). */
  videoUrlsByLocale?: Partial<Record<TrailerDubLocaleId, FounderAvatarPodcastLocaleVideo>>
  durationSec: number
  width: number
  height: number
}

export interface FounderAvatarPodcastManifest {
  publishedAt: string
  includesMidRollPromo: boolean
  availableLocales: readonly TrailerDubLocaleId[]
  fullEpisode: FounderAvatarPodcastAsset
  verticalPromo: FounderAvatarPodcastAsset
  youtube: {
    channelUrl: string
    episodeUrl: string
    shortUrl: string
  }
}

export const FOUNDER_AVATAR_PODCAST_MANIFEST: FounderAvatarPodcastManifest = {
  "publishedAt": "2026-12-31T21:22:46.164Z",
  "includesMidRollPromo": true,
  "availableLocales": [
    "en",
    "es",
    "pt",
    "hi",
    "zh",
    "ar",
    "th"
  ],
  "fullEpisode": {
    "mp4Url": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/sceneflow-podcast-ep01.mp4",
    "webmUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/sceneflow-podcast-ep01.webm",
    "posterUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/poster-16x9.webp",
    "captionsVttUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions-en.vtt",
    "audioUrls": {
      "es": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/audio/ep01-es.m4a",
      "pt": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/audio/ep01-pt.m4a",
      "hi": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/audio/ep01-hi.m4a",
      "zh": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/audio/ep01-zh.m4a",
      "ar": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/audio/ep01-ar.m4a"
    },
    "captionVttUrls": {
      "en": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions/ep01-en.vtt",
      "es": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions/ep01-es.vtt",
      "pt": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions/ep01-pt.vtt",
      "hi": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions/ep01-hi.vtt",
      "zh": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions/ep01-zh.vtt",
      "ar": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions/ep01-ar.vtt",
      "th": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions/ep01-th.vtt"
    },
    "durationSec": 900.07,
    "width": 1280,
    "height": 720
  },
  "verticalPromo": {
    "mp4Url": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/sceneflow-podcast-promo-9x16.mp4",
    "webmUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/sceneflow-podcast-promo-9x16.webm",
    "posterUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/poster-9x16.webp",
    "captionsVttUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions/promo-en.vtt",
    "audioUrls": {
      "es": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/audio/promo-es.m4a",
      "pt": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/audio/promo-pt.m4a",
      "hi": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/audio/promo-hi.m4a",
      "zh": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/audio/promo-zh.m4a",
      "ar": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/audio/promo-ar.m4a",
      "th": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/audio/promo-th.m4a"
    },
    "captionVttUrls": {
      "en": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions/promo-en.vtt",
      "es": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions/promo-es.vtt",
      "pt": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions/promo-pt.vtt",
      "hi": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions/promo-hi.vtt",
      "zh": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions/promo-zh.vtt",
      "ar": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions/promo-ar.vtt",
      "th": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions/promo-th.vtt"
    },
    "videoUrlsByLocale": {
      "en": {
        "mp4Url": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/sceneflow-podcast-promo-9x16.mp4",
        "webmUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/sceneflow-podcast-promo-9x16.webm"
      },
      "es": {
        "mp4Url": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/promo/sceneflow-podcast-promo-9x16-es.mp4",
        "webmUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/promo/sceneflow-podcast-promo-9x16-es.webm"
      },
      "pt": {
        "mp4Url": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/promo/sceneflow-podcast-promo-9x16-pt.mp4",
        "webmUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/promo/sceneflow-podcast-promo-9x16-pt.webm"
      },
      "hi": {
        "mp4Url": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/promo/sceneflow-podcast-promo-9x16-hi.mp4",
        "webmUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/promo/sceneflow-podcast-promo-9x16-hi.webm"
      },
      "zh": {
        "mp4Url": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/promo/sceneflow-podcast-promo-9x16-zh.mp4",
        "webmUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/promo/sceneflow-podcast-promo-9x16-zh.webm"
      },
      "ar": {
        "mp4Url": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/promo/sceneflow-podcast-promo-9x16-ar.mp4",
        "webmUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/promo/sceneflow-podcast-promo-9x16-ar.webm"
      },
      "th": {
        "mp4Url": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/promo/sceneflow-podcast-promo-9x16-th.mp4",
        "webmUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/promo/sceneflow-podcast-promo-9x16-th.webm"
      }
    },
    "durationSec": 50,
    "width": 720,
    "height": 1280
  },
  "youtube": {
    "channelUrl": "https://www.youtube.com/channel/UCSXGf2gMfCRtktBCrFBDc0g/",
    "episodeUrl": "https://youtu.be/PA9o9Ror2zo",
    "shortUrl": "https://youtube.com/shorts/WOufWa-kaWg"
  }
}
