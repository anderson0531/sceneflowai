/**
 * Live Vercel Blob CDN manifest for Episode 1 of the SceneFlow Founder Avatar Podcast
 * and its 50-second 9:16 vertical YouTube Shorts promo.
 *
 * Auto-updated by `scripts/publish-founder-podcast-media.ts` with VP9/Opus `.webm`,
 * `+faststart` `.mp4`, `.webp` posters, `.vtt` captions, and exact probed runtimes.
 */

export interface FounderAvatarPodcastAsset {
  mp4Url: string
  webmUrl: string
  posterUrl: string
  captionsVttUrl: string
  durationSec: number
  width: number
  height: number
}

export interface FounderAvatarPodcastManifest {
  publishedAt: string
  includesMidRollPromo: boolean
  fullEpisode: FounderAvatarPodcastAsset
  verticalPromo: FounderAvatarPodcastAsset
  youtube: {
    channelUrl: string
    /** Drop in the live YouTube watch URL once Episode 1 is published. */
    episodeUrl: string
    /** Drop in the live YouTube Shorts URL once the 50s vertical promo is published. */
    shortUrl: string
  }
}

export const FOUNDER_AVATAR_PODCAST_MANIFEST: FounderAvatarPodcastManifest = {
  "publishedAt": "2026-12-31T10:28:00.314Z",
  "includesMidRollPromo": true,
  "fullEpisode": {
    "mp4Url": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/sceneflow-podcast-ep01.mp4",
    "webmUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/sceneflow-podcast-ep01.webm",
    "posterUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/poster-16x9.webp",
    "captionsVttUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/captions-en.vtt",
    "durationSec": 900.07,
    "width": 1280,
    "height": 720
  },
  "verticalPromo": {
    "mp4Url": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/sceneflow-podcast-promo-9x16.mp4",
    "webmUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/sceneflow-podcast-promo-9x16.webm",
    "posterUrl": "https://xxavfkdhdebrqida.public.blob.vercel-storage.com/landing/podcast/ep01/poster-9x16.webp",
    "captionsVttUrl": "",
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
