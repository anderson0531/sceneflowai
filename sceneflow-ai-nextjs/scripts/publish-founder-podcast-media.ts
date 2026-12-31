#!/usr/bin/env npx tsx
/**
 * Downloads the Founder Avatar Podcast (15-min 16:9) & Vertical Promo (50s 9:16) MP4s
 * from Vercel Blob, probes exact runtimes/dimensions, encodes VP9/Opus `.webm`
 * (with `-cues_to_front 1` for instant chapter seeking), ensures `+faststart` `.mp4`,
 * extracts crisp `.webp` posters, generates a synced WebVTT caption file from the
 * canonical 90-clip script, uploads to Vercel Blob (`landing/podcast/ep01/...`), and
 * writes `src/config/landing/founderAvatarPodcastManifest.ts`.
 *
 * Supports isolated stages so network steps stay minimal:
 *   npx tsx scripts/publish-founder-podcast-media.ts --download
 *   npx tsx scripts/publish-founder-podcast-media.ts --encode
 *   npx tsx scripts/publish-founder-podcast-media.ts --upload
 *   npx tsx scripts/publish-founder-podcast-media.ts           (runs all 3 stages)
 */

import * as dotenv from 'dotenv'
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { put } from '@vercel/blob'
import {
  FOUNDER_PODCAST_META,
  generatePodcastWebVtt,
  generateYoutubeChaptersText,
} from '../src/config/landing/founderAvatarPodcast'
import { FOUNDER_AVATAR_PODCAST_MANIFEST } from '../src/config/landing/founderAvatarPodcastManifest'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

dotenv.config({ path: join(ROOT, '.env.local') })
dotenv.config({ path: join(ROOT, '.env.vercel.local') })
dotenv.config({ path: join(ROOT, '.env.production.local') })

const WORK_DIR = join(ROOT, 'tmp', 'founder-podcast')
const MANIFEST_PATH = join(ROOT, 'src', 'config', 'landing', 'founderAvatarPodcastManifest.ts')
const PROBE_META_PATH = join(WORK_DIR, 'probe-meta.json')

const SOURCE_URLS = {
  fullMp4:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/SceneFlow%20Studio%20Podcast.mp4',
  promoMp4:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/SceneFlow_Podcast_Promo_20261231163541.mp4',
}

const BLOB_PREFIX = 'landing/podcast/ep01'

const LOCAL_PATHS = {
  fullSourceMp4: join(WORK_DIR, 'source-full.mp4'),
  promoSourceMp4: join(WORK_DIR, 'source-promo.mp4'),
  fullFaststartMp4: join(WORK_DIR, 'sceneflow-podcast-ep01.mp4'),
  promoFaststartMp4: join(WORK_DIR, 'sceneflow-podcast-promo-9x16.mp4'),
  fullWebm: join(WORK_DIR, 'sceneflow-podcast-ep01.webm'),
  promoWebm: join(WORK_DIR, 'sceneflow-podcast-promo-9x16.webm'),
  fullPosterWebp: join(WORK_DIR, 'poster-16x9.webp'),
  promoPosterWebp: join(WORK_DIR, 'poster-9x16.webp'),
  captionsVtt: join(WORK_DIR, 'captions-en.vtt'),
  youtubeChaptersTxt: join(WORK_DIR, 'youtube-chapters.txt'),
}

function resolveFfmpeg(): string {
  const bundled = join(ROOT, 'node_modules', 'ffmpeg-static', 'ffmpeg')
  if (existsSync(bundled)) return bundled
  return 'ffmpeg'
}

const FFMPEG = resolveFfmpeg()

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

interface ProbeInfo {
  durationSec: number
  width: number
  height: number
  videoCodec: string
  audioCodec: string
  sizeBytes: number
}

function probeMedia(filePath: string): ProbeInfo {
  const res = spawnSync(FFMPEG, ['-i', filePath], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  const stderr = res.stderr || ''
  const durMatch = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
  const durationSec = durMatch
    ? Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3])
    : 0
  const videoLine = stderr.split('\n').find((line) => line.includes('Video:')) || ''
  const audioLine = stderr.split('\n').find((line) => line.includes('Audio:')) || ''
  const dimMatch = videoLine.match(/,\s*(\d{3,4})x(\d{3,4})(?:[\s,\[]|$)/)
  const videoCodecMatch = videoLine.match(/Video:\s*([a-zA-Z0-9_]+)/)
  const audioCodecMatch = audioLine.match(/Audio:\s*([a-zA-Z0-9_]+)/)
  return {
    durationSec: Number(durationSec.toFixed(2)),
    width: dimMatch ? Number(dimMatch[1]) : 1920,
    height: dimMatch ? Number(dimMatch[2]) : 1080,
    videoCodec: videoCodecMatch ? videoCodecMatch[1] : 'unknown',
    audioCodec: audioCodecMatch ? audioCodecMatch[1] : 'unknown',
    sizeBytes: statSync(filePath).size,
  }
}

function runFfmpeg(args: string[], label: string): void {
  console.log(`  ▶ ffmpeg ${label}...`)
  const start = Date.now()
  const res = spawnSync(FFMPEG, args, { stdio: 'inherit' })
  if (res.status !== 0) {
    throw new Error(`ffmpeg ${label} failed with exit code ${res.status}`)
  }
  const elapsed = ((Date.now() - start) / 1000).toFixed(1)
  console.log(`    ✓ ${label} done in ${elapsed}s`)
}

async function downloadFile(url: string, destPath: string): Promise<void> {
  mkdirSync(dirname(destPath), { recursive: true })
  if (existsSync(destPath) && statSync(destPath).size > 500_000 && !process.argv.includes('--force-download')) {
    console.log(`  ✓ Reusing downloaded ${destPath} (${formatMb(statSync(destPath).size)})`)
    return
  }
  console.log(`  ⬇ Downloading ${url}`)
  const res = await fetch(url)
  if (!res.ok || !res.body) {
    throw new Error(`Download failed (${res.status}): ${url}`)
  }
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(destPath))
  console.log(`    ✓ Saved ${destPath} (${formatMb(statSync(destPath).size)})`)
}

async function stageDownload(): Promise<void> {
  console.log('\n[1/3] Downloading source MP4 masters from Vercel Blob...')
  await downloadFile(SOURCE_URLS.fullMp4, LOCAL_PATHS.fullSourceMp4)
  await downloadFile(SOURCE_URLS.promoMp4, LOCAL_PATHS.promoSourceMp4)
}

function stageEncode(): {
  full: ProbeInfo
  promo: ProbeInfo
  includesMidRollPromo: boolean
} {
  console.log('\n[2/3] Probing MP4s & encoding WebM (VP9/Opus) + Posters + WebVTT...')
  if (!existsSync(LOCAL_PATHS.fullSourceMp4) || !existsSync(LOCAL_PATHS.promoSourceMp4)) {
    throw new Error('Missing downloaded MP4 files. Run with --download first.')
  }

  const full = probeMedia(LOCAL_PATHS.fullSourceMp4)
  const promo = probeMedia(LOCAL_PATHS.promoSourceMp4)
  // Visually verified: the 3×10s SceneFlow Studio mid-roll (Promo A/B/C) is spliced into
  // Episode 1 at ~05:48–06:17 (93 total clips proportionally scaled to exact 900.07s runtime).
  const includesMidRollPromo = !process.argv.includes('--no-midroll')

  console.log(
    `  ℹ Full episode: ${full.durationSec}s · ${full.width}×${full.height} (${full.videoCodec}/${full.audioCodec}) · ${formatMb(full.sizeBytes)} · includesMidRoll=${includesMidRollPromo}`
  )
  console.log(
    `  ℹ Vertical promo: ${promo.durationSec}s · ${promo.width}×${promo.height} (${promo.videoCodec}/${promo.audioCodec}) · ${formatMb(promo.sizeBytes)}`
  )

  writeFileSync(
    PROBE_META_PATH,
    JSON.stringify({ full, promo, includesMidRollPromo }, null, 2),
    'utf8'
  )

  // Generate WebVTT captions & YouTube chapters from canonical 90-clip script
  const vtt = generatePodcastWebVtt({
    includesMidRollPromo,
    actualDurationSec: full.durationSec,
  })
  writeFileSync(LOCAL_PATHS.captionsVtt, vtt, 'utf8')
  const ytChapters = generateYoutubeChaptersText({
    includesMidRollPromo,
    actualDurationSec: full.durationSec,
  })
  writeFileSync(LOCAL_PATHS.youtubeChaptersTxt, ytChapters, 'utf8')
  console.log(`  ✓ Wrote captions (${LOCAL_PATHS.captionsVtt}) & YouTube chapters`)

  // Extract crisp WebP posters from clean host avatar frames
  const fullPosterTs = process.argv.find((a) => a.startsWith('--full-poster-ts='))?.split('=')[1] || '00:00:03.2'
  const promoPosterTs = process.argv.find((a) => a.startsWith('--promo-poster-ts='))?.split('=')[1] || '00:00:02.5'

  runFfmpeg(
    [
      '-y',
      '-ss',
      fullPosterTs,
      '-i',
      LOCAL_PATHS.fullSourceMp4,
      '-frames:v',
      '1',
      '-vf',
      'scale=1280:-2',
      '-c:v',
      'libwebp',
      '-quality',
      '84',
      LOCAL_PATHS.fullPosterWebp,
    ],
    'poster-16x9.webp'
  )

  runFfmpeg(
    [
      '-y',
      '-ss',
      promoPosterTs,
      '-i',
      LOCAL_PATHS.promoSourceMp4,
      '-frames:v',
      '1',
      '-vf',
      'scale=720:-2',
      '-c:v',
      'libwebp',
      '-quality',
      '84',
      LOCAL_PATHS.promoPosterWebp,
    ],
    'poster-9x16.webp'
  )

  // Web-streaming MP4 (+faststart for instant Safari/iOS chapter seeking)
  // Re-encode when the source is > 200 MB (e.g. raw 4K / high-bitrate master) so visitors never buffer.
  if (!existsSync(LOCAL_PATHS.promoFaststartMp4) || process.argv.includes('--force-encode')) {
    const promoNeedsCompress = promo.sizeBytes > 25 * 1024 * 1024 || promo.width > 1080
    if (promoNeedsCompress) {
      runFfmpeg(
        [
          '-y',
          '-i',
          LOCAL_PATHS.promoSourceMp4,
          '-vf',
          'scale=min(1080\\,iw):-2',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '23',
          '-maxrate',
          '3.5M',
          '-bufsize',
          '7M',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-ar',
          '48000',
          '-ac',
          '2',
          '-movflags',
          '+faststart',
          LOCAL_PATHS.promoFaststartMp4,
        ],
        'promo web mp4'
      )
    } else {
      runFfmpeg(
        [
          '-y',
          '-i',
          LOCAL_PATHS.promoSourceMp4,
          '-c',
          'copy',
          '-movflags',
          '+faststart',
          LOCAL_PATHS.promoFaststartMp4,
        ],
        'promo faststart mp4'
      )
    }
    console.log(`    -> promo MP4 size: ${formatMb(statSync(LOCAL_PATHS.promoFaststartMp4).size)}`)
  }

  if (!existsSync(LOCAL_PATHS.fullFaststartMp4) || process.argv.includes('--force-encode')) {
    const fullNeedsCompress = full.sizeBytes > 220 * 1024 * 1024 || full.height > 1080
    if (fullNeedsCompress) {
      runFfmpeg(
        [
          '-y',
          '-i',
          LOCAL_PATHS.fullSourceMp4,
          '-vf',
          'scale=-2:min(1080\\,ih)',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '23',
          '-maxrate',
          '3.5M',
          '-bufsize',
          '7M',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-ar',
          '48000',
          '-ac',
          '2',
          '-movflags',
          '+faststart',
          LOCAL_PATHS.fullFaststartMp4,
        ],
        'full web 1080p mp4'
      )
    } else {
      runFfmpeg(
        [
          '-y',
          '-i',
          LOCAL_PATHS.fullSourceMp4,
          '-c',
          'copy',
          '-movflags',
          '+faststart',
          LOCAL_PATHS.fullFaststartMp4,
        ],
        'full faststart mp4'
      )
    }
    console.log(`    -> full MP4 size: ${formatMb(statSync(LOCAL_PATHS.fullFaststartMp4).size)}`)
  }

  // Encode 50s vertical promo WebM (VP9 + Opus + cues_to_front)
  const skipFullWebm = process.argv.includes('--skip-full-webm')
  if (!existsSync(LOCAL_PATHS.promoWebm) || process.argv.includes('--force-encode')) {
    runFfmpeg(
      [
        '-y',
        '-i',
        LOCAL_PATHS.promoSourceMp4,
        '-c:v',
        'libvpx-vp9',
        '-crf',
        '31',
        '-b:v',
        '0',
        '-row-mt',
        '1',
        '-tile-columns',
        '2',
        '-threads',
        '4',
        '-deadline',
        'good',
        '-cpu-used',
        '4',
        '-g',
        '150',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'libopus',
        '-b:a',
        '128k',
        '-ar',
        '48000',
        '-ac',
        '2',
        '-cues_to_front',
        '1',
        LOCAL_PATHS.promoWebm,
      ],
      'promo-9x16.webm'
    )
    console.log(`    -> promo WebM size: ${formatMb(statSync(LOCAL_PATHS.promoWebm).size)}`)
  } else {
    console.log(`  ✓ Reusing ${LOCAL_PATHS.promoWebm} (${formatMb(statSync(LOCAL_PATHS.promoWebm).size)})`)
  }

  // Encode 15-min full episode WebM (VP9 + Opus + cues_to_front)
  // Scale to max 1080p if source is higher; use cpu-used 5 + row-mt + tile-columns 2 for fast crisp VP9.
  if (!skipFullWebm) {
    if (!existsSync(LOCAL_PATHS.fullWebm) || process.argv.includes('--force-encode')) {
      const vfArgs = full.height > 1080 ? ['-vf', 'scale=-2:1080'] : []
      runFfmpeg(
        [
          '-y',
          '-i',
          LOCAL_PATHS.fullSourceMp4,
          ...vfArgs,
          '-c:v',
          'libvpx-vp9',
          '-crf',
          '33',
          '-b:v',
          '0',
          '-row-mt',
          '1',
          '-tile-columns',
          '2',
          '-threads',
          '4',
          '-deadline',
          'good',
          '-cpu-used',
          '5',
          '-g',
          '150',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'libopus',
          '-b:a',
          '128k',
          '-ar',
          '48000',
          '-ac',
          '2',
          '-cues_to_front',
          '1',
          LOCAL_PATHS.fullWebm,
        ],
        'full-ep01.webm'
      )
      console.log(`    -> full WebM size: ${formatMb(statSync(LOCAL_PATHS.fullWebm).size)}`)
    } else {
      console.log(`  ✓ Reusing ${LOCAL_PATHS.fullWebm} (${formatMb(statSync(LOCAL_PATHS.fullWebm).size)})`)
    }
  }

  return { full, promo, includesMidRollPromo }
}

async function uploadBlob(args: {
  localPath: string
  blobPath: string
  contentType: string
  token: string
  multipart?: boolean
}): Promise<string> {
  const { localPath, blobPath, contentType, token, multipart = false } = args
  if (!existsSync(localPath)) {
    throw new Error(`Missing local asset: ${localPath}`)
  }
  const size = statSync(localPath).size
  console.log(`  ⬆ Uploading ${blobPath} (${formatMb(size)})...`)
  const body = multipart ? createReadStream(localPath) : readFileSync(localPath)
  const res = await put(blobPath, body, {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType,
    cacheControlMaxAge: 31_536_000,
    multipart,
    token,
  })
  console.log(`    ✓ ${res.url}`)
  return res.url
}

async function stageUpload(): Promise<void> {
  console.log('\n[3/3] Uploading assets to Vercel Blob CDN & writing manifest...')
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim()
  if (!token) {
    throw new Error('BLOB_READ_WRITE_TOKEN is not set in .env.local/.env.vercel.local/.env.production.local')
  }
  if (!existsSync(PROBE_META_PATH)) {
    throw new Error(`Missing ${PROBE_META_PATH}. Run --encode first.`)
  }
  const meta = JSON.parse(readFileSync(PROBE_META_PATH, 'utf8')) as {
    full: ProbeInfo
    promo: ProbeInfo
    includesMidRollPromo: boolean
  }

  const fullPosterUrl = await uploadBlob({
    localPath: LOCAL_PATHS.fullPosterWebp,
    blobPath: `${BLOB_PREFIX}/poster-16x9.webp`,
    contentType: 'image/webp',
    token,
  })

  const promoPosterUrl = await uploadBlob({
    localPath: LOCAL_PATHS.promoPosterWebp,
    blobPath: `${BLOB_PREFIX}/poster-9x16.webp`,
    contentType: 'image/webp',
    token,
  })

  const captionsVttUrl = await uploadBlob({
    localPath: LOCAL_PATHS.captionsVtt,
    blobPath: `${BLOB_PREFIX}/captions-en.vtt`,
    contentType: 'text/vtt; charset=utf-8',
    token,
  })

  const promoWebmUrl = existsSync(LOCAL_PATHS.promoWebm)
    ? await uploadBlob({
        localPath: LOCAL_PATHS.promoWebm,
        blobPath: `${BLOB_PREFIX}/sceneflow-podcast-promo-9x16.webm`,
        contentType: 'video/webm',
        token,
        multipart: true,
      })
    : ''

  const promoMp4Url = existsSync(LOCAL_PATHS.promoFaststartMp4)
    ? await uploadBlob({
        localPath: LOCAL_PATHS.promoFaststartMp4,
        blobPath: `${BLOB_PREFIX}/sceneflow-podcast-promo-9x16.mp4`,
        contentType: 'video/mp4',
        token,
        multipart: true,
      })
    : SOURCE_URLS.promoMp4

  const fullWebmUrl = existsSync(LOCAL_PATHS.fullWebm)
    ? await uploadBlob({
        localPath: LOCAL_PATHS.fullWebm,
        blobPath: `${BLOB_PREFIX}/sceneflow-podcast-ep01.webm`,
        contentType: 'video/webm',
        token,
        multipart: true,
      })
    : ''

  const fullMp4Url = existsSync(LOCAL_PATHS.fullFaststartMp4)
    ? await uploadBlob({
        localPath: LOCAL_PATHS.fullFaststartMp4,
        blobPath: `${BLOB_PREFIX}/sceneflow-podcast-ep01.mp4`,
        contentType: 'video/mp4',
        token,
        multipart: true,
      })
    : SOURCE_URLS.fullMp4

  const existing = FOUNDER_AVATAR_PODCAST_MANIFEST
  const manifestObj = {
    publishedAt: new Date().toISOString(),
    includesMidRollPromo: meta.includesMidRollPromo,
    ...(existing.availableLocales ? { availableLocales: existing.availableLocales } : {}),
    fullEpisode: {
      mp4Url: fullMp4Url,
      webmUrl: fullWebmUrl,
      posterUrl: fullPosterUrl,
      captionsVttUrl,
      ...(existing.fullEpisode.audioUrls ? { audioUrls: existing.fullEpisode.audioUrls } : {}),
      ...(existing.fullEpisode.captionVttUrls
        ? { captionVttUrls: existing.fullEpisode.captionVttUrls }
        : {}),
      durationSec: meta.full.durationSec,
      width: meta.full.width,
      height: meta.full.height,
    },
    verticalPromo: {
      mp4Url: promoMp4Url,
      webmUrl: promoWebmUrl,
      posterUrl: promoPosterUrl,
      captionsVttUrl: existing.verticalPromo.captionsVttUrl || '',
      ...(existing.verticalPromo.audioUrls ? { audioUrls: existing.verticalPromo.audioUrls } : {}),
      ...(existing.verticalPromo.captionVttUrls
        ? { captionVttUrls: existing.verticalPromo.captionVttUrls }
        : {}),
      ...(existing.verticalPromo.videoUrlsByLocale
        ? { videoUrlsByLocale: existing.verticalPromo.videoUrlsByLocale }
        : {}),
      durationSec: meta.promo.durationSec,
      width: meta.promo.width,
      height: meta.promo.height,
    },
    youtube: {
      channelUrl: FOUNDER_PODCAST_META.youtubeChannelUrl,
      episodeUrl: existing.youtube.episodeUrl || 'https://youtu.be/PA9o9Ror2zo',
      shortUrl: existing.youtube.shortUrl || 'https://youtube.com/shorts/WOufWa-kaWg',
    },
  }

  const contents = `/**
 * Live Vercel Blob CDN manifest for Episode 1 of the SceneFlow Founder Avatar Podcast
 * and its 50-second 9:16 vertical YouTube Shorts promo — including 7-language dubbed
 * audio tracks (EN, ES, PT, HI, ZH, AR, TH), synced WebVTT captions, and localized
 * 9:16 vertical promo masters.
 *
 * Auto-updated by \`scripts/publish-founder-podcast-media.ts\` and
 * \`scripts/produce-founder-podcast-mla.ts\`.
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
  availableLocales?: readonly TrailerDubLocaleId[]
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

export const FOUNDER_AVATAR_PODCAST_MANIFEST: FounderAvatarPodcastManifest = ${JSON.stringify(
    manifestObj,
    null,
    2
  )}
`

  writeFileSync(MANIFEST_PATH, contents, 'utf8')
  console.log(`\n✅ Wrote manifest -> ${MANIFEST_PATH}`)
}

async function main(): Promise<void> {
  mkdirSync(WORK_DIR, { recursive: true })
  const doDownload = process.argv.includes('--download')
  const doEncode = process.argv.includes('--encode')
  const doUpload = process.argv.includes('--upload')
  const runAll = !doDownload && !doEncode && !doUpload

  if (runAll || doDownload) {
    await stageDownload()
  }
  if (runAll || doEncode) {
    stageEncode()
  }
  if (runAll || doUpload) {
    await stageUpload()
  }
}

main().catch((err) => {
  console.error('\n❌ Founder podcast media publish failed:', err)
  process.exit(1)
})
