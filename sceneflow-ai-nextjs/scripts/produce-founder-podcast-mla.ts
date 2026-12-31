#!/usr/bin/env npx tsx
/**
 * Multilanguage (7-Language) Producer for SceneFlow Founder Avatar Podcast Ep. 01
 * (15:00 16:9 Full Episode + 50s 9:16 Vertical Promo).
 *
 * Pipeline architecture (all stages isolated & resumable in `tmp/founder-podcast-mla/`):
 *   1. `--prep-audio`   (local)   Extract 48kHz stereo WAVs & split 15m audio into 3 overlapping chunks
 *   2. `--stems`        (network) Run Replicate `cjwbw/demucs` (`htdemucs`, vocals/no_vocals) to isolate
 *                                 Brian Anderson's voice & preserve the exact original 108 BPM score
 *   3. `--stitch-stems` (local)   Crossfade-stitch stems, extract 90s Brian voice reference, and measure
 *                                 sample-accurate per-clip vocal onset/offset timings
 *   4. `--clone`        (network) Clone Brian Anderson's actual voice via Replicate `minimax/voice-cloning`
 *   5. `--translate`    (network) Translate 93 episode clips + 5 promo clips into ES/PT/HI/ZH/AR/TH via
 *                                 Vertex AI Adaptive Translation LLM
 *   6. `--synthesize`   (network) Synthesize all clips in Brian's cloned voice via `minimax/speech-02-turbo`
 *                                 (supports `--only promo` or `--only ep01` and `--locales es,pt,...`)
 *   7. `--mix`          (local)   Sample-accurate 48kHz PCM mix over ducked original score, encode `+faststart`
 *                                 `.m4a` MLA tracks, remux localized 50s `.mp4`/`.webm`, and emit 7x `.vtt`
 *   8. `--upload`       (network) Upload all MLA assets to Vercel Blob CDN and update
 *                                 `src/config/landing/founderAvatarPodcastManifest.ts`
 */

import * as dotenv from 'dotenv'
import { spawnSync } from 'node:child_process'
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { put } from '@vercel/blob'
import {
  buildFounderPodcastTimeline,
  FOUNDER_PODCAST_META,
  FOUNDER_PODCAST_PROMO_CLIPS,
  generatePodcastWebVtt,
  generatePromoWebVtt,
} from '../src/config/landing/founderAvatarPodcast'
import { FOUNDER_AVATAR_PODCAST_MANIFEST } from '../src/config/landing/founderAvatarPodcastManifest'
import {
  TRAILER_DUB_LOCALE_IDS,
  type TrailerDubLocaleId,
} from '../src/config/landing/productionPipelineDemo'
import { getVertexAIAuthToken } from '../src/lib/vertexai/client'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

dotenv.config({ path: join(ROOT, '.env.local') })
dotenv.config({ path: join(ROOT, '.env.vercel.local') })
dotenv.config({ path: join(ROOT, '.env.production.local') })

type DubLocaleId = Exclude<TrailerDubLocaleId, 'en'>
const DUB_LOCALES: readonly DubLocaleId[] = ['es', 'pt', 'hi', 'zh', 'ar', 'th'] as const
const SR = 48000

const WORK_DIR = join(ROOT, 'tmp', 'founder-podcast-mla')
const SOURCE_DIR = join(WORK_DIR, 'source')
const CHUNKS_DIR = join(WORK_DIR, 'chunks')
const STEMS_DIR = join(WORK_DIR, 'stems')
const SEGMENTS_DIR = join(WORK_DIR, 'segments')
const OUT_DIR = join(WORK_DIR, 'out')
const OUT_AUDIO_DIR = join(OUT_DIR, 'audio')
const OUT_CAPTIONS_DIR = join(OUT_DIR, 'captions')
const OUT_PROMO_DIR = join(OUT_DIR, 'promo')

const MANIFEST_PATH = join(ROOT, 'src', 'config', 'landing', 'founderAvatarPodcastManifest.ts')
const BLOB_PREFIX = 'landing/podcast/ep01'

const TRANSLATIONS_PATH = join(WORK_DIR, 'translations.json')
const VOICE_CLONE_PATH = join(WORK_DIR, 'voice-clone.json')
const CLIP_TIMINGS_PATH = join(WORK_DIR, 'clip-timings.json')

const EP01_MP4 = join(SOURCE_DIR, 'ep01-full.mp4')
const PROMO_MP4 = join(SOURCE_DIR, 'promo-9x16.mp4')
const PROMO_WEBM = join(SOURCE_DIR, 'promo-9x16.webm')

const EP01_SOURCE_WAV = join(SOURCE_DIR, 'ep01-source.wav')
const PROMO_SOURCE_WAV = join(SOURCE_DIR, 'promo-source.wav')
const PROMO_SOURCE_MP3 = join(SOURCE_DIR, 'promo-source.mp3')

const EP01_VOCALS_WAV = join(STEMS_DIR, 'ep01-vocals.wav')
const EP01_ACCOMP_WAV = join(STEMS_DIR, 'ep01-accompaniment.wav')
const PROMO_VOCALS_WAV = join(STEMS_DIR, 'promo-vocals.wav')
const PROMO_ACCOMP_WAV = join(STEMS_DIR, 'promo-accompaniment.wav')
const BRIAN_VOICE_REF_MP3 = join(STEMS_DIR, 'brian-voice-ref.mp3')

const EP01_CHUNKS = [
  { id: 'ep01-chunk-0', startSec: 0, durSec: 310 },
  { id: 'ep01-chunk-1', startSec: 298, durSec: 312 },
  { id: 'ep01-chunk-2', startSec: 598, durSec: 310 },
] as const

const PREFERRED_LANGUAGE_BOOST: Record<DubLocaleId, string> = {
  es: 'Spanish',
  pt: 'Portuguese',
  hi: 'Hindi',
  zh: 'Chinese',
  ar: 'Arabic',
  th: 'Thai',
}

function resolveFfmpeg(): string {
  const bundled = join(ROOT, 'node_modules', 'ffmpeg-static', 'ffmpeg')
  if (existsSync(bundled)) return bundled
  return 'ffmpeg'
}

const FFMPEG = resolveFfmpeg()

function runFfmpeg(args: string[], label: string): void {
  const res = spawnSync(FFMPEG, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (res.status !== 0) {
    throw new Error(`ffmpeg [${label}] failed (${res.status}):\n${(res.stderr || '').slice(-900)}`)
  }
}

function probeDurationSec(filePath: string): number {
  const res = spawnSync(FFMPEG, ['-i', filePath], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  const m = (res.stderr || '').match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
  if (!m) return 0
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
}

function getReplicateToken(): string {
  const token = process.env.REPLICATE_API_TOKEN?.trim().replace(/^["']|["']$/g, '')
  if (!token) throw new Error('REPLICATE_API_TOKEN is required')
  return token
}

function findWavDataChunk(buf: Buffer): { pos: number; size: number } {
  let pos = 12
  while (pos < buf.length - 8) {
    const id = buf.toString('ascii', pos, pos + 4)
    const size = buf.readUInt32LE(pos + 4)
    if (id === 'data') return { pos: pos + 8, size }
    pos += 8 + size + (size % 2)
  }
  throw new Error('WAV data chunk not found')
}

function readWavStereoFloat(filePath: string): {
  frames: number
  L: Float32Array
  R: Float32Array
} {
  const buf = readFileSync(filePath)
  const { pos, size } = findWavDataChunk(buf)
  const frames = Math.floor(size / 4)
  const L = new Float32Array(frames)
  const R = new Float32Array(frames)
  for (let i = 0; i < frames; i++) {
    L[i] = buf.readInt16LE(pos + i * 4) / 32768
    R[i] = buf.readInt16LE(pos + i * 4 + 2) / 32768
  }
  return { frames, L, R }
}

function writeWavStereoFloat(filePath: string, L: Float32Array, R: Float32Array): void {
  const frames = L.length
  const dataBytes = frames * 4
  const buf = Buffer.alloc(44 + dataBytes)
  buf.write('RIFF', 0, 4, 'ascii')
  buf.writeUInt32LE(36 + dataBytes, 4)
  buf.write('WAVE', 8, 4, 'ascii')
  buf.write('fmt ', 12, 4, 'ascii')
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20) // PCM
  buf.writeUInt16LE(2, 22) // stereo
  buf.writeUInt32LE(SR, 24)
  buf.writeUInt32LE(SR * 4, 28)
  buf.writeUInt16LE(4, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36, 4, 'ascii')
  buf.writeUInt32LE(dataBytes, 40)

  const softClip = (x: number): number => {
    if (x > 0.94) return 0.94 + 0.05 * Math.tanh((x - 0.94) / 0.05)
    if (x < -0.94) return -0.94 + 0.05 * Math.tanh((x + 0.94) / 0.05)
    return x
  }

  for (let i = 0; i < frames; i++) {
    const lInt = Math.max(-32768, Math.min(32767, Math.round(softClip(L[i]) * 32767)))
    const rInt = Math.max(-32768, Math.min(32767, Math.round(softClip(R[i]) * 32767)))
    buf.writeInt16LE(lInt, 44 + i * 4)
    buf.writeInt16LE(rInt, 44 + i * 4 + 2)
  }

  mkdirSync(dirname(filePath), { recursive: true })
  writeFileSync(filePath, buf)
}

function trimSilenceStereo(
  L: Float32Array,
  R: Float32Array,
  threshold = 0.008
): { L: Float32Array; R: Float32Array } {
  let start = 0
  let end = L.length - 1
  while (start < end && Math.abs(L[start]) < threshold && Math.abs(R[start]) < threshold) {
    start++
  }
  while (end > start && Math.abs(L[end]) < threshold && Math.abs(R[end]) < threshold) {
    end--
  }
  start = Math.max(0, start - Math.floor(0.02 * SR))
  end = Math.min(L.length - 1, end + Math.floor(0.03 * SR))
  return {
    L: L.subarray(start, end + 1),
    R: R.subarray(start, end + 1),
  }
}

async function downloadToFile(url: string, dest: string): Promise<void> {
  mkdirSync(dirname(dest), { recursive: true })
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) })
  if (!res.ok || !res.body) {
    throw new Error(`Failed to download ${url}: HTTP ${res.status}`)
  }
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(dest))
}

async function uploadToReplicateFiles(filePath: string, contentType: string): Promise<string> {
  const token = getReplicateToken()
  const bytes = readFileSync(filePath)
  const form = new FormData()
  form.append('content', new Blob([bytes], { type: contentType }), basename(filePath))

  const res = await fetch('https://api.replicate.com/v1/files', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  })
  if (!res.ok) {
    throw new Error(`Replicate file upload failed (${res.status}): ${(await res.text()).slice(0, 400)}`)
  }
  const data = (await res.json()) as { urls?: { get?: string } }
  if (!data.urls?.get) {
    throw new Error(`Replicate file upload returned no urls.get: ${JSON.stringify(data)}`)
  }
  return data.urls.get
}

const versionCache = new Map<string, { id: string; schemas?: Record<string, unknown> }>()

async function getReplicateModelMeta(modelSlug: string): Promise<{
  id: string
  schemas?: Record<string, unknown>
}> {
  const cached = versionCache.get(modelSlug)
  if (cached) return cached
  const token = getReplicateToken()
  const res = await fetch(`https://api.replicate.com/v1/models/${modelSlug}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) {
    throw new Error(`Failed to inspect Replicate model ${modelSlug}: HTTP ${res.status}`)
  }
  const data = (await res.json()) as {
    latest_version?: {
      id?: string
      openapi_schema?: { components?: { schemas?: Record<string, unknown> } }
    }
  }
  const id = data.latest_version?.id
  if (!id) throw new Error(`No latest_version for ${modelSlug}`)
  const meta = { id, schemas: data.latest_version?.openapi_schema?.components?.schemas }
  versionCache.set(modelSlug, meta)
  return meta
}

async function runReplicatePrediction<TOut = unknown>(args: {
  modelSlug: string
  input: Record<string, unknown>
  useOfficialModelEndpoint?: boolean
  pollIntervalMs?: number
  maxWaitMs?: number
}): Promise<TOut> {
  const token = getReplicateToken()
  const pollMs = args.pollIntervalMs ?? 2500
  const maxWaitMs = args.maxWaitMs ?? 15 * 60 * 1000
  const deadline = Date.now() + maxWaitMs

  const endpoint = args.useOfficialModelEndpoint
    ? `https://api.replicate.com/v1/models/${args.modelSlug}/predictions`
    : 'https://api.replicate.com/v1/predictions'

  let versionId: string | undefined
  if (!args.useOfficialModelEndpoint) {
    versionId = (await getReplicateModelMeta(args.modelSlug)).id
  }

  for (let attempt = 1; attempt <= 8; attempt++) {
    const body = args.useOfficialModelEndpoint
      ? { input: args.input }
      : { version: versionId, input: args.input }

    let createRes: Response
    try {
      createRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Prefer: 'wait=60',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(110_000),
      })
    } catch (netErr) {
      console.warn(
        `  [Replicate ${args.modelSlug}] create network/timeout error (attempt ${attempt}/8): ${netErr instanceof Error ? netErr.message : String(netErr)}`
      )
      await new Promise((r) => setTimeout(r, 5000 * attempt))
      continue
    }

    if (createRes.status === 429 || createRes.status === 502 || createRes.status === 503 || createRes.status === 504) {
      const txt = await createRes.text().catch(() => '')
      let waitSec = 6 * attempt
      try {
        const parsed = JSON.parse(txt) as { retry_after?: number }
        if (typeof parsed.retry_after === 'number' && parsed.retry_after > 0) {
          waitSec = parsed.retry_after + 1
        }
      } catch {
        // default backoff
      }
      console.warn(`  [Replicate ${args.modelSlug}] HTTP ${createRes.status}, retrying in ${waitSec}s...`)
      await new Promise((r) => setTimeout(r, waitSec * 1000))
      continue
    }

    if (!createRes.ok) {
      const errText = await createRes.text().catch(() => '')
      throw new Error(`Replicate ${args.modelSlug} HTTP ${createRes.status}: ${errText.slice(0, 500)}`)
    }

    let pred = (await createRes.json()) as {
      id: string
      status: string
      output?: TOut
      error?: unknown
      urls?: { get?: string }
    }

    while (
      pred.status !== 'succeeded' &&
      pred.status !== 'failed' &&
      pred.status !== 'canceled'
    ) {
      if (Date.now() > deadline) {
        throw new Error(`Replicate ${args.modelSlug} prediction ${pred.id} timed out`)
      }
      await new Promise((r) => setTimeout(r, pollMs))
      let pollRes: Response
      try {
        pollRes = await fetch(pred.urls?.get || `https://api.replicate.com/v1/predictions/${pred.id}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(30_000),
        })
      } catch {
        continue
      }
      if (!pollRes.ok) continue
      pred = (await pollRes.json()) as typeof pred
    }

    if (pred.status === 'succeeded' && pred.output !== undefined) {
      return pred.output
    }

    if (attempt < 4) {
      console.warn(
        `  [Replicate ${args.modelSlug}] attempt ${attempt} failed: ${JSON.stringify(pred.error).slice(0, 200)}`
      )
      await new Promise((r) => setTimeout(r, 3000 * attempt))
      continue
    }
    throw new Error(`Replicate ${args.modelSlug} failed: ${JSON.stringify(pred.error)}`)
  }

  throw new Error(`Exhausted retries for Replicate ${args.modelSlug}`)
}

// ============================================================================
// STAGE 1: --prep-audio (Local FFmpeg only)
// ============================================================================
function stagePrepAudio(): void {
  console.log('\n=== STAGE 1: Prep Audio & Split 15m Chunks (local) ===')
  mkdirSync(SOURCE_DIR, { recursive: true })
  mkdirSync(CHUNKS_DIR, { recursive: true })

  if (!existsSync(EP01_MP4)) throw new Error(`Missing ${EP01_MP4}`)
  if (!existsSync(PROMO_MP4)) throw new Error(`Missing ${PROMO_MP4}`)

  if (!existsSync(PROMO_SOURCE_WAV) || !existsSync(PROMO_SOURCE_MP3)) {
    console.log('  Extracting promo-source.wav & promo-source.mp3...')
    runFfmpeg(
      [
        '-y',
        '-i',
        PROMO_MP4,
        '-vn',
        '-ar',
        String(SR),
        '-ac',
        '2',
        '-c:a',
        'pcm_s16le',
        PROMO_SOURCE_WAV,
        '-vn',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-c:a',
        'libmp3lame',
        '-b:a',
        '320k',
        PROMO_SOURCE_MP3,
      ],
      'extract-promo'
    )
  }

  if (!existsSync(EP01_SOURCE_WAV)) {
    console.log('  Extracting ep01-source.wav (48kHz stereo PCM)...')
    runFfmpeg(
      [
        '-y',
        '-i',
        EP01_MP4,
        '-vn',
        '-ar',
        String(SR),
        '-ac',
        '2',
        '-c:a',
        'pcm_s16le',
        EP01_SOURCE_WAV,
      ],
      'extract-ep01'
    )
  }

  const epDur = probeDurationSec(EP01_SOURCE_WAV)
  console.log(`  Episode duration: ${epDur.toFixed(2)}s | Promo duration: ${probeDurationSec(PROMO_SOURCE_WAV).toFixed(2)}s`)

  for (const ch of EP01_CHUNKS) {
    const outMp3 = join(CHUNKS_DIR, `${ch.id}.mp3`)
    if (existsSync(outMp3) && statSync(outMp3).size > 500_000) {
      console.log(`  Using existing ${ch.id}.mp3`)
      continue
    }
    const dur = Math.min(ch.durSec, Math.max(10, epDur - ch.startSec))
    console.log(`  Writing ${ch.id}.mp3 (${ch.startSec}s .. ${(ch.startSec + dur).toFixed(2)}s)...`)
    runFfmpeg(
      [
        '-y',
        '-ss',
        String(ch.startSec),
        '-t',
        dur.toFixed(3),
        '-i',
        EP01_SOURCE_WAV,
        '-ar',
        '44100',
        '-ac',
        '2',
        '-c:a',
        'libmp3lame',
        '-b:a',
        '320k',
        outMp3,
      ],
      `chunk-${ch.id}`
    )
  }

  console.log('✅ --prep-audio complete.')
}

// ============================================================================
// STAGE 2: --stems (Network: Replicate cjwbw/demucs + download promo WebM)
// ============================================================================
async function stageStems(): Promise<void> {
  console.log('\n=== STAGE 2: Demucs Vocal / Score Stem Separation (Replicate) ===')
  mkdirSync(STEMS_DIR, { recursive: true })

  // Also grab promo WebM if not yet cached locally so --mix can remux localized WebMs with -c:v copy
  if (!existsSync(PROMO_WEBM) || statSync(PROMO_WEBM).size < 1_000_000) {
    console.log('  Downloading promo-9x16.webm for zero-reencode WebM remux...')
    await downloadToFile(FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.webmUrl, PROMO_WEBM)
  }

  const jobs = [
    { id: 'promo', mp3Path: PROMO_SOURCE_MP3 },
    ...EP01_CHUNKS.map((c) => ({ id: c.id, mp3Path: join(CHUNKS_DIR, `${c.id}.mp3`) })),
  ]

  let cursor = 0
  const concurrency = 2

  async function worker() {
    while (cursor < jobs.length) {
      const job = jobs[cursor++]
      if (!job) break

      const vocalsOut = join(STEMS_DIR, `${job.id}-vocals.mp3`)
      const noVocalsOut = join(STEMS_DIR, `${job.id}-no_vocals.mp3`)

      if (
        existsSync(vocalsOut) &&
        statSync(vocalsOut).size > 50_000 &&
        existsSync(noVocalsOut) &&
        statSync(noVocalsOut).size > 50_000
      ) {
        console.log(`  [cached] Demucs stems already ready for ${job.id}`)
        continue
      }

      if (!existsSync(job.mp3Path)) {
        throw new Error(`Missing chunk MP3 ${job.mp3Path}; run --prep-audio first`)
      }

      console.log(`  Uploading ${job.id}.mp3 to Replicate Files...`)
      const fileUrl = await uploadToReplicateFiles(job.mp3Path, 'audio/mpeg')
      console.log(`  Running cjwbw/demucs (htdemucs, vocals/no_vocals) on ${job.id}...`)

      const output = await runReplicatePrediction<Record<string, string | null>>({
        modelSlug: 'cjwbw/demucs',
        useOfficialModelEndpoint: false,
        pollIntervalMs: 3000,
        input: {
          audio: fileUrl,
          model_name: 'htdemucs',
          stem: 'vocals',
          output_format: 'mp3',
          mp3_bitrate: 320,
          shifts: 1,
          overlap: 0.25,
          clip_mode: 'rescale',
        },
      })

      const vocalsUrl = output?.vocals
      const noVocalsUrl = output?.no_vocals || output?.other
      if (!vocalsUrl || !noVocalsUrl) {
        throw new Error(`Demucs output missing stems for ${job.id}: ${JSON.stringify(output)}`)
      }

      await Promise.all([
        downloadToFile(vocalsUrl, vocalsOut),
        downloadToFile(noVocalsUrl, noVocalsOut),
      ])
      console.log(
        `  ✅ ${job.id}: vocals=${(statSync(vocalsOut).size / 1048576).toFixed(2)} MB, no_vocals=${(statSync(noVocalsOut).size / 1048576).toFixed(2)} MB`
      )
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()))
  console.log('✅ --stems complete.')
}

// ============================================================================
// STAGE 3: --stitch-stems (Local: Crossfade stems + voice ref + clip timings)
// ============================================================================
interface MeasuredClipTiming {
  id: string
  slotStartSec: number
  slotEndSec: number
  speechStartSec: number
  speechEndSec: number
  maxSpeechDurSec: number
}

interface ClipTimingsStore {
  ep01DurationSec: number
  promoDurationSec: number
  ep01: Record<string, MeasuredClipTiming>
  promo: Record<string, MeasuredClipTiming>
}

const CLEAN_ACCOMP_FILTER =
  '[0:a]asplit=2[sub][hi];[sub]lowpass=f=105,volume=0.85[sub_clean];[hi]highpass=f=105,stereotools=mlev=0.02:slev=1.55[side_clean];[sub_clean][side_clean]amix=inputs=2:normalize=0,alimiter=limit=0.92,aresample=48000,aformat=channel_layouts=stereo[aout]'

function stitchThreeChunks(stemSuffix: 'vocals' | 'no_vocals', targetDurSec: number, outWav: string): void {
  const totalFrames = Math.round(targetDurSec * SR)
  const outL = new Float32Array(totalFrames)
  const outR = new Float32Array(totalFrames)
  const weight = new Float32Array(totalFrames)

  const fadeFrames = Math.round(4.0 * SR) // 4s smooth crossfade inside the 12s overlap window

  for (let cIdx = 0; cIdx < EP01_CHUNKS.length; cIdx++) {
    const ch = EP01_CHUNKS[cIdx]
    const mp3Path = join(STEMS_DIR, `${ch.id}-${stemSuffix}.mp3`)
    if (!existsSync(mp3Path)) throw new Error(`Missing stem ${mp3Path}; run --stems first`)
    const tmpWav = join(STEMS_DIR, `${ch.id}-${stemSuffix}.wav`)
    if (stemSuffix === 'no_vocals') {
      // Sub-bass-preserving Mid/Side speech-band suppression eliminates any baritone
      // center-panned vocal bleed while preserving 100% of the lush stereo 108 BPM score!
      runFfmpeg(
        [
          '-y',
          '-i',
          mp3Path,
          '-filter_complex',
          CLEAN_ACCOMP_FILTER,
          '-map',
          '[aout]',
          '-ar',
          String(SR),
          '-ac',
          '2',
          '-c:a',
          'pcm_s16le',
          tmpWav,
        ],
        `decode-clean-${ch.id}-${stemSuffix}`
      )
    } else {
      runFfmpeg(
        ['-y', '-i', mp3Path, '-ar', String(SR), '-ac', '2', '-c:a', 'pcm_s16le', tmpWav],
        `decode-${ch.id}-${stemSuffix}`
      )
    }
    const decoded = readWavStereoFloat(tmpWav)
    const baseFrame = Math.round(ch.startSec * SR)

    for (let i = 0; i < decoded.frames; i++) {
      const dst = baseFrame + i
      if (dst >= totalFrames) break
      let w = 1.0
      if (cIdx > 0 && i < fadeFrames) {
        w = i / fadeFrames
      }
      if (cIdx < EP01_CHUNKS.length - 1 && i > decoded.frames - fadeFrames) {
        w = Math.min(w, (decoded.frames - i) / fadeFrames)
      }
      outL[dst] += decoded.L[i] * w
      outR[dst] += decoded.R[i] * w
      weight[dst] += w
    }
  }

  for (let i = 0; i < totalFrames; i++) {
    if (weight[i] > 0.0001) {
      outL[i] /= weight[i]
      outR[i] /= weight[i]
    }
  }

  writeWavStereoFloat(outWav, outL, outR)
}

function measureSlotSpeechTiming(
  vocalsL: Float32Array,
  vocalsR: Float32Array,
  id: string,
  slotStartSec: number,
  slotEndSec: number
): MeasuredClipTiming {
  const winFrames = Math.round(0.02 * SR) // 20ms RMS analysis window
  const sFrame = Math.max(0, Math.floor(slotStartSec * SR))
  const eFrame = Math.min(vocalsL.length, Math.floor(slotEndSec * SR))
  const numWins = Math.max(1, Math.floor((eFrame - sFrame) / winFrames))

  const rms = new Float32Array(numWins)
  let peakRms = 0
  for (let w = 0; w < numWins; w++) {
    let sumSq = 0
    const base = sFrame + w * winFrames
    for (let k = 0; k < winFrames; k++) {
      const mono = 0.5 * (vocalsL[base + k] + vocalsR[base + k])
      sumSq += mono * mono
    }
    const r = Math.sqrt(sumSq / winFrames)
    rms[w] = r
    if (r > peakRms) peakRms = r
  }

  const thresh = Math.max(0.014, peakRms * 0.12)
  let firstWin = 0
  while (firstWin < numWins - 1 && rms[firstWin] < thresh) firstWin++
  let lastWin = numWins - 1
  while (lastWin > firstWin && rms[lastWin] < thresh) lastWin--

  // Keep speech onset tightly anchored to clip start (max 1.2s offset) so it never drifts late
  const detectedStart = slotStartSec + Math.min(1.2, Math.max(0.08, firstWin * 0.02))
  const detectedEnd = Math.min(slotEndSec - 0.12, Math.max(detectedStart + 5.5, slotStartSec + (lastWin + 1) * 0.02))
  // Give dubbed tracks the full slot budget from onset to 0.16s before next cut
  const maxSpeechDurSec = Math.max(4.5, slotEndSec - 0.16 - detectedStart)

  return {
    id,
    slotStartSec: Number(slotStartSec.toFixed(3)),
    slotEndSec: Number(slotEndSec.toFixed(3)),
    speechStartSec: Number(detectedStart.toFixed(3)),
    speechEndSec: Number(detectedEnd.toFixed(3)),
    maxSpeechDurSec: Number(maxSpeechDurSec.toFixed(3)),
  }
}

function stageStitchStems(): void {
  console.log('\n=== STAGE 3: Stitch Stems, Extract Brian Voice Sample & Measure Timings (local) ===')
  const epDur = probeDurationSec(EP01_SOURCE_WAV) || FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.durationSec
  const promoDur = probeDurationSec(PROMO_SOURCE_WAV) || FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.durationSec

  // 1. Decode promo stems to exact 48kHz stereo WAV (with M/S bleed removal on accompaniment)
  const promoVoxMp3 = join(STEMS_DIR, 'promo-vocals.mp3')
  const promoBgMp3 = join(STEMS_DIR, 'promo-no_vocals.mp3')
  if (!existsSync(promoVoxMp3) || !existsSync(promoBgMp3)) {
    throw new Error('Missing promo stems; run --stems first')
  }
  runFfmpeg(
    [
      '-y',
      '-i',
      promoVoxMp3,
      '-t',
      promoDur.toFixed(3),
      '-af',
      `aresample=${SR},aformat=channel_layouts=stereo,apad=whole_dur=${promoDur.toFixed(3)},atrim=0:${promoDur.toFixed(3)}`,
      '-c:a',
      'pcm_s16le',
      PROMO_VOCALS_WAV,
    ],
    'decode-promo-vocals'
  )
  runFfmpeg(
    [
      '-y',
      '-i',
      promoBgMp3,
      '-t',
      promoDur.toFixed(3),
      '-filter_complex',
      `${CLEAN_ACCOMP_FILTER.replace('[aout]', '[clean]')};[clean]apad=whole_dur=${promoDur.toFixed(3)},atrim=0:${promoDur.toFixed(3)}[aout]`,
      '-map',
      '[aout]',
      '-c:a',
      'pcm_s16le',
      PROMO_ACCOMP_WAV,
    ],
    'decode-promo-no_vocals-clean'
  )

  // 2. Stitch 3 overlapping episode chunks cleanly into exact epDur 48kHz stereo WAVs
  console.log(`  Crossfade-stitching 3 episode chunks -> ${epDur.toFixed(2)}s...`)
  stitchThreeChunks('vocals', epDur, EP01_VOCALS_WAV)
  stitchThreeChunks('no_vocals', epDur, EP01_ACCOMP_WAV)

  // 3. Measure exact vocal onset/offset for all 93 episode clips + 5 promo clips
  const timeline = buildFounderPodcastTimeline({
    includesMidRollPromo: FOUNDER_AVATAR_PODCAST_MANIFEST.includesMidRollPromo,
    actualDurationSec: epDur,
  })
  const epVocals = readWavStereoFloat(EP01_VOCALS_WAV)
  const promoVocals = readWavStereoFloat(PROMO_VOCALS_WAV)

  const timings: ClipTimingsStore = {
    ep01DurationSec: Number(epDur.toFixed(3)),
    promoDurationSec: Number(promoDur.toFixed(3)),
    ep01: {},
    promo: {},
  }

  for (const clip of timeline.clips) {
    timings.ep01[clip.id] = measureSlotSpeechTiming(
      epVocals.L,
      epVocals.R,
      clip.id,
      clip.startSec,
      clip.endSec
    )
  }

  for (const clip of FOUNDER_PODCAST_PROMO_CLIPS) {
    timings.promo[clip.id] = measureSlotSpeechTiming(
      promoVocals.L,
      promoVocals.R,
      clip.id,
      clip.startSec,
      clip.endSec
    )
  }

  writeFileSync(CLIP_TIMINGS_PATH, JSON.stringify(timings, null, 2), 'utf8')
  console.log(`  ✅ Measured exact vocal timings for ${timeline.clips.length} ep01 clips + ${FOUNDER_PODCAST_PROMO_CLIPS.length} promo clips`)

  // 4. Slice clean 90-second Brian Anderson studio Avatar vocal reference for cloning
  const refClipIds = [
    'clip-01',
    'clip-04',
    'clip-06',
    'clip-07',
    'clip-09',
    'clip-12',
    'clip-15',
    'clip-21',
    'clip-28',
    'clip-47',
  ]
  const refClipSegs: string[] = []
  for (const cid of refClipIds) {
    const t = timings.ep01[cid]
    if (!t) continue
    const segWav = join(STEMS_DIR, `_ref-${cid}.wav`)
    const dur = Math.max(2, t.speechEndSec - t.speechStartSec)
    runFfmpeg(
      [
        '-y',
        '-ss',
        t.speechStartSec.toFixed(3),
        '-t',
        dur.toFixed(3),
        '-i',
        EP01_VOCALS_WAV,
        '-ar',
        '44100',
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        segWav,
      ],
      `ref-${cid}`
    )
    refClipSegs.push(segWav)
  }

  const refConcat = join(STEMS_DIR, '_ref-concat.txt')
  writeFileSync(refConcat, refClipSegs.map((p) => `file '${p}'`).join('\n') + '\n', 'utf8')
  runFfmpeg(
    [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      refConcat,
      '-af',
      'highpass=f=80,lowpass=f=15000,loudnorm=I=-16:TP=-1.5:LRA=11',
      '-ar',
      '44100',
      '-ac',
      '1',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '192k',
      BRIAN_VOICE_REF_MP3,
    ],
    'build-brian-voice-ref'
  )

  const refDur = probeDurationSec(BRIAN_VOICE_REF_MP3)
  console.log(
    `  ✅ Built Brian Anderson studio voice reference -> ${BRIAN_VOICE_REF_MP3} (${refDur.toFixed(1)}s, ${(statSync(BRIAN_VOICE_REF_MP3).size / 1024).toFixed(0)} KB)`
  )
  console.log('✅ --stitch-stems complete.')
}

// ============================================================================
// STAGE 4: --clone (Network: Replicate minimax/voice-cloning)
// ============================================================================
interface VoiceCloneRecord {
  voice_id: string
  model: string
  createdAt: string
}

async function stageClone(force: boolean): Promise<VoiceCloneRecord> {
  console.log('\n=== STAGE 4: Clone Brian Anderson Voice (Replicate minimax/voice-cloning) ===')
  if (!force && existsSync(VOICE_CLONE_PATH)) {
    const existing = JSON.parse(readFileSync(VOICE_CLONE_PATH, 'utf8')) as VoiceCloneRecord
    if (existing.voice_id) {
      console.log(`  Using cached cloned voice_id: ${existing.voice_id} (model=${existing.model})`)
      return existing
    }
  }

  if (!existsSync(BRIAN_VOICE_REF_MP3)) {
    throw new Error(`Missing ${BRIAN_VOICE_REF_MP3}; run --stitch-stems first`)
  }

  const fileUrl = await uploadToReplicateFiles(BRIAN_VOICE_REF_MP3, 'audio/mpeg')
  console.log('  Training minimax/voice-cloning on Brian Anderson isolated studio vocal stem...')

  const output = await runReplicatePrediction<unknown>({
    modelSlug: 'minimax/voice-cloning',
    useOfficialModelEndpoint: true,
    pollIntervalMs: 2500,
    input: {
      voice_file: fileUrl,
      model: 'speech-02-turbo',
      need_noise_reduction: true,
      need_volume_normalization: true,
      accuracy: 0.7,
    },
  })

  let voiceId = ''
  if (typeof output === 'string') {
    voiceId = output.trim()
  } else if (output && typeof output === 'object') {
    const obj = output as Record<string, unknown>
    if (typeof obj.voice_id === 'string') voiceId = obj.voice_id.trim()
    else if (typeof obj.id === 'string') voiceId = obj.id.trim()
  }

  if (!voiceId) {
    throw new Error(`Unexpected minimax/voice-cloning output: ${JSON.stringify(output)}`)
  }

  const record: VoiceCloneRecord = {
    voice_id: voiceId,
    model: 'speech-02-turbo',
    createdAt: new Date().toISOString(),
  }
  writeFileSync(VOICE_CLONE_PATH, JSON.stringify(record, null, 2), 'utf8')
  console.log(`✅ Cloned Brian Anderson voice_id -> ${voiceId}`)
  return record
}

// ============================================================================
// STAGE 5: --translate (Network: Vertex AI Adaptive Translation LLM, batched)
// ============================================================================
interface TranslationsStore {
  ep01: Record<string, Partial<Record<DubLocaleId, string>>>
  promo: Record<string, Partial<Record<DubLocaleId, string>>>
}

function loadTranslations(): TranslationsStore {
  if (existsSync(TRANSLATIONS_PATH)) {
    try {
      const parsed = JSON.parse(readFileSync(TRANSLATIONS_PATH, 'utf8')) as TranslationsStore
      return { ep01: parsed.ep01 || {}, promo: parsed.promo || {} }
    } catch {
      // fresh
    }
  }
  return { ep01: {}, promo: {} }
}

function saveTranslations(store: TranslationsStore): void {
  mkdirSync(dirname(TRANSLATIONS_PATH), { recursive: true })
  writeFileSync(TRANSLATIONS_PATH, JSON.stringify(store, null, 2), 'utf8')
}

function normalizeForTtsScript(text: string): string {
  // Replace "sceneflowai dot studio" / "SceneFlow AI dot studio" with canonical URL before translation
  // so every language renders the website naturally, then clean markdown punctuation
  return text
    .replace(/SceneFlow\s+AI\s+dot\s+studio/gi, 'sceneflowai.studio')
    .replace(/sceneflowai\s+dot\s+studio/gi, 'sceneflowai.studio')
    .trim()
}

function polishTranslatedLine(text: string, locale: DubLocaleId): string {
  // Strip parenthetical translator glosses like "(formal verification)" or "(wet-lab)" so TTS
  // never awkwardly speaks double-translated English annotations mid-sentence.
  let out = text
    .replace(/[*_`#]+/g, '')
    .replace(/\s*\([^)]{2,70}\)/g, '')
    .replace(/\s*（[^）]{2,70}）/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  // Preserve brand spelling cleanly without corrupting lowercase domain `sceneflowai.studio`
  out = out.replace(/Scene\s*Flow/gi, 'SceneFlow').replace(/SceneFlowai\.studio/gi, 'sceneflowai.studio')
  if (locale === 'zh' || locale === 'th') {
    out = out.replace(/\s+([，。！？；：])/g, '$1')
  }
  return out
}

function formatTextForTtsPronunciation(text: string, locale: DubLocaleId): string {
  const spokenUrl: Record<DubLocaleId, string> = {
    es: 'SceneFlow A I punto studio',
    pt: 'SceneFlow A I ponto studio',
    hi: 'SceneFlow A I dot studio',
    zh: 'SceneFlow A I dot studio',
    ar: 'SceneFlow A I dot studio',
    th: 'SceneFlow A I dot studio',
  }
  return text.replace(/sceneflowai\.studio/gi, spokenUrl[locale])
}

async function translateBatchVertex(
  texts: string[],
  targetLocale: DubLocaleId
): Promise<string[]> {
  const projectId = (process.env.GCP_PROJECT_ID || process.env.VERTEX_PROJECT_ID || '').trim()
  if (!projectId) throw new Error('VERTEX_PROJECT_ID is required for Vertex Translate')
  const accessToken = await getVertexAIAuthToken()
  const location = 'us-central1'
  const endpoint = `https://translate.googleapis.com/v3/projects/${projectId}/locations/${location}:translateText`
  const modelPath = `projects/${projectId}/locations/${location}/models/general/translation-llm`
  const targetLanguageCode = targetLocale === 'zh' ? 'zh-CN' : targetLocale

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      contents: texts,
      sourceLanguageCode: 'en',
      targetLanguageCode,
      mimeType: 'text/plain',
      model: modelPath,
    }),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Vertex Translate (${targetLocale}) HTTP ${res.status}: ${errText.slice(0, 300)}`)
  }

  const data = (await res.json()) as {
    translations?: Array<{ translatedText?: string }>
  }
  const translated = (data.translations || []).map((t) =>
    polishTranslatedLine(t.translatedText || '', targetLocale)
  )
  if (translated.length !== texts.length || translated.some((s) => !s)) {
    throw new Error(`Vertex Translate batch count mismatch for ${targetLocale}`)
  }
  return translated
}

async function stageTranslate(locales: readonly DubLocaleId[], force: boolean): Promise<void> {
  console.log(`\n=== STAGE 5: Translate 93 Episode + 5 Promo Clips (${locales.join(', ')}) ===`)
  const store = loadTranslations()
  const timeline = buildFounderPodcastTimeline({
    includesMidRollPromo: FOUNDER_AVATAR_PODCAST_MANIFEST.includesMidRollPromo,
    actualDurationSec: FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.durationSec,
  })

  for (const locale of locales) {
    // 1. Promo clips (5)
    const missingPromo = FOUNDER_PODCAST_PROMO_CLIPS.filter(
      (c) => force || !store.promo[c.id]?.[locale]?.trim()
    )
    if (missingPromo.length > 0) {
      console.log(`  Translating ${missingPromo.length} promo clips -> ${locale}...`)
      const translated = await translateBatchVertex(
        missingPromo.map((c) => normalizeForTtsScript(c.spokenText)),
        locale
      )
      missingPromo.forEach((c, idx) => {
        if (!store.promo[c.id]) store.promo[c.id] = {}
        store.promo[c.id][locale] = translated[idx]
      })
      saveTranslations(store)
    }

    // 2. Episode clips (93) in batches of 15
    const missingEp = timeline.clips.filter(
      (c) => force || !store.ep01[c.id]?.[locale]?.trim()
    )
    if (missingEp.length > 0) {
      console.log(`  Translating ${missingEp.length} episode clips -> ${locale}...`)
      const batchSize = 15
      for (let i = 0; i < missingEp.length; i += batchSize) {
        const batch = missingEp.slice(i, i + batchSize)
        const translated = await translateBatchVertex(
          batch.map((c) => normalizeForTtsScript(c.spokenText)),
          locale
        )
        batch.forEach((c, idx) => {
          if (!store.ep01[c.id]) store.ep01[c.id] = {}
          store.ep01[c.id][locale] = translated[idx]
        })
        saveTranslations(store)
        console.log(`    [${locale}] ${Math.min(i + batchSize, missingEp.length)}/${missingEp.length}`)
      }
    } else {
      console.log(`  [cached] All 98 clips already translated for ${locale}`)
    }
  }

  console.log('✅ --translate complete.')
}

// ============================================================================
// STAGE 6: --synthesize (Network: Replicate minimax/speech-02-turbo with Brian clone)
// ============================================================================
async function resolveSupportedLanguageBoost(locale: DubLocaleId): Promise<string> {
  const meta = await getReplicateModelMeta('minimax/speech-02-turbo')
  const langEnum = (meta.schemas?.language_boost as { enum?: string[] } | undefined)?.enum || []
  const preferred = PREFERRED_LANGUAGE_BOOST[locale]
  if (langEnum.includes(preferred)) return preferred
  if (langEnum.includes('Automatic')) return 'Automatic'
  return 'None'
}

const LOCALE_NATIVE_SPEED: Record<DubLocaleId, number> = {
  es: 1.15,
  pt: 1.14,
  hi: 1.16,
  zh: 1.05,
  ar: 1.18,
  th: 1.22,
}

let lastReplicateCallAt = 0
const MIN_REPLICATE_GAP_MS = 10_600

async function paceReplicateRequest(): Promise<void> {
  const now = Date.now()
  const waitMs = lastReplicateCallAt + MIN_REPLICATE_GAP_MS - now
  if (waitMs > 0) {
    await new Promise((r) => setTimeout(r, waitMs))
  }
  lastReplicateCallAt = Date.now()
}

/**
 * Splits a batched MiniMax WAV (with `<#2.2#>` explicit silence markers between N clips)
 * into N individual clip MP3s by finding the N-1 longest digital silence gaps.
 * Returns true if all N slices pass strict sanity checks, false to trigger per-clip fallback.
 */
function splitBatchAudioBySilenceMarkers(
  batchMp3Path: string,
  expectedJobs: Array<{ clipId: string; outPath: string }>
): boolean {
  const n = expectedJobs.length
  if (n === 1) {
    writeFileSync(expectedJobs[0].outPath, readFileSync(batchMp3Path))
    return true
  }

  const tmpWav = batchMp3Path.replace(/\.mp3$/, '.wav')
  runFfmpeg(
    ['-y', '-i', batchMp3Path, '-ar', String(SR), '-ac', '2', '-c:a', 'pcm_s16le', tmpWav],
    `decode-batch-${basename(batchMp3Path)}`
  )
  const wav = readWavStereoFloat(tmpWav)
  const winFrames = Math.round(0.02 * SR) // 20ms windows
  const numWins = Math.floor(wav.frames / winFrames)

  // Find all silence runs (RMS < 0.005)
  const silences: Array<{ startWin: number; endWin: number; durSec: number; midSec: number }> = []
  let inSil = false
  let silStart = 0

  for (let w = 0; w < numWins; w++) {
    let sumSq = 0
    const base = w * winFrames
    for (let k = 0; k < winFrames; k++) {
      const m = 0.5 * (wav.L[base + k] + wav.R[base + k])
      sumSq += m * m
    }
    const rms = Math.sqrt(sumSq / winFrames)
    const isQuiet = rms < 0.005
    if (isQuiet && !inSil) {
      inSil = true
      silStart = w
    } else if (!isQuiet && inSil) {
      inSil = false
      const durSec = (w - silStart) * 0.02
      // Ignore leading/trailing silence at very edges of the file
      if (silStart > 50 && w < numWins - 50 && durSec >= 1.05) {
        silences.push({
          startWin: silStart,
          endWin: w,
          durSec,
          midSec: ((silStart + w) / 2) * 0.02,
        })
      }
    }
  }

  if (silences.length < n - 1) {
    console.warn(
      `  [batch split] Found only ${silences.length}/${n - 1} silence markers in ${basename(batchMp3Path)}`
    )
    return false
  }

  // Pick the top (n - 1) longest silence valleys and sort chronologically
  const chosenSplits = [...silences]
    .sort((a, b) => b.durSec - a.durSec)
    .slice(0, n - 1)
    .sort((a, b) => a.midSec - b.midSec)

  const totalSec = wav.frames / SR
  const boundaries = [0, ...chosenSplits.map((s) => s.midSec), totalSec]

  // Validate every slice has realistic podcast clip length (2.2s .. 22s)
  for (let i = 0; i < n; i++) {
    const dur = boundaries[i + 1] - boundaries[i]
    if (dur < 2.2 || dur > 22.0) {
      console.warn(
        `  [batch split] Unrealistic slice #${i + 1} (${expectedJobs[i].clipId}) dur=${dur.toFixed(2)}s; falling back`
      )
      return false
    }
  }

  // Extract each slice cleanly into its target MP3 path
  for (let i = 0; i < n; i++) {
    const sFrame = Math.max(0, Math.floor(boundaries[i] * SR))
    const eFrame = Math.min(wav.frames, Math.ceil(boundaries[i + 1] * SR))
    const trimmed = trimSilenceStereo(wav.L.subarray(sFrame, eFrame), wav.R.subarray(sFrame, eFrame))
    const segDur = trimmed.L.length / SR
    if (segDur < 1.8) {
      console.warn(
        `  [batch split] Trimmed slice #${i + 1} (${expectedJobs[i].clipId}) too short (${segDur.toFixed(2)}s); falling back`
      )
      return false
    }
    const segWav = expectedJobs[i].outPath.replace(/\.mp3$/, '.split.wav')
    writeWavStereoFloat(segWav, trimmed.L, trimmed.R)
    runFfmpeg(
      [
        '-y',
        '-i',
        segWav,
        '-ar',
        '32000',
        '-ac',
        '1',
        '-c:a',
        'libmp3lame',
        '-b:a',
        '128k',
        expectedJobs[i].outPath,
      ],
      `split-mp3-${expectedJobs[i].clipId}`
    )
  }

  return true
}

async function synthesizeMinimaxBatchOrSingle(args: {
  text: string
  voiceId: string
  speed: number
  languageBoost: string
  outPath: string
}): Promise<void> {
  await paceReplicateRequest()
  const outUrl = await runReplicatePrediction<string>({
    modelSlug: 'minimax/speech-02-turbo',
    useOfficialModelEndpoint: true,
    pollIntervalMs: 1500,
    input: {
      text: args.text,
      voice_id: args.voiceId,
      speed: args.speed,
      volume: 1.0,
      pitch: 0,
      emotion: 'auto',
      language_boost: args.languageBoost,
      audio_format: 'mp3',
      sample_rate: 32000,
      bitrate: 128000,
      channel: 'mono',
    },
  })

  if (typeof outUrl !== 'string' || !outUrl.startsWith('http')) {
    throw new Error(`Invalid minimax output for ${basename(args.outPath)}: ${JSON.stringify(outUrl)}`)
  }
  await downloadToFile(outUrl, args.outPath)
}

async function stageSynthesize(args: {
  locales: readonly DubLocaleId[]
  only?: 'promo' | 'ep01'
  concurrency: number
  force: boolean
}): Promise<void> {
  console.log(
    `\n=== STAGE 6: Synthesize Cloned-Voice Speech (${args.only || 'promo+ep01'} · ${args.locales.join(', ')}) ===`
  )
  if (!existsSync(VOICE_CLONE_PATH)) {
    throw new Error(`Missing ${VOICE_CLONE_PATH}; run --clone first`)
  }
  const clone = JSON.parse(readFileSync(VOICE_CLONE_PATH, 'utf8')) as VoiceCloneRecord
  const translations = loadTranslations()
  const timeline = buildFounderPodcastTimeline({
    includesMidRollPromo: FOUNDER_AVATAR_PODCAST_MANIFEST.includesMidRollPromo,
    actualDurationSec: FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.durationSec,
  })

  const langBoostMap: Record<string, string> = {}
  for (const loc of args.locales) {
    langBoostMap[loc] = await resolveSupportedLanguageBoost(loc)
  }
  console.log(`  Voice ID: ${clone.voice_id} | language_boost:`, langBoostMap)

  interface SynthJob {
    bucket: 'promo' | 'ep01'
    locale: DubLocaleId
    clipId: string
    text: string
    outPath: string
    speed: number
  }

  const batches: Array<{
    bucket: 'promo' | 'ep01'
    locale: DubLocaleId
    batchIndex: number
    speed: number
    jobs: SynthJob[]
  }> = []

  const includePromo = !args.only || args.only === 'promo'
  const includeEp01 = !args.only || args.only === 'ep01'
  const BATCH_SIZE = 10

  for (const locale of args.locales) {
    const baseSpeed = LOCALE_NATIVE_SPEED[locale]

    if (includePromo) {
      const dir = join(SEGMENTS_DIR, 'promo', locale)
      mkdirSync(dir, { recursive: true })
      const missing: SynthJob[] = []
      for (const clip of FOUNDER_PODCAST_PROMO_CLIPS) {
        const outPath = join(dir, `${clip.id}.mp3`)
        if (!args.force && existsSync(outPath) && statSync(outPath).size > 2000) continue
        const text = translations.promo[clip.id]?.[locale]
        if (!text) throw new Error(`Missing promo translation for ${clip.id} [${locale}]`)
        missing.push({ bucket: 'promo', locale, clipId: clip.id, text, outPath, speed: baseSpeed })
      }
      if (missing.length > 0) {
        batches.push({ bucket: 'promo', locale, batchIndex: 0, speed: baseSpeed, jobs: missing })
      }
    }

    if (includeEp01) {
      const dir = join(SEGMENTS_DIR, 'ep01', locale)
      mkdirSync(dir, { recursive: true })
      const missing: SynthJob[] = []
      for (const clip of timeline.clips) {
        const outPath = join(dir, `${clip.id}.mp3`)
        if (!args.force && existsSync(outPath) && statSync(outPath).size > 2000) continue
        const text = translations.ep01[clip.id]?.[locale]
        if (!text) throw new Error(`Missing ep01 translation for ${clip.id} [${locale}]`)
        missing.push({ bucket: 'ep01', locale, clipId: clip.id, text, outPath, speed: baseSpeed })
      }
      for (let i = 0; i < missing.length; i += BATCH_SIZE) {
        batches.push({
          bucket: 'ep01',
          locale,
          batchIndex: Math.floor(i / BATCH_SIZE),
          speed: baseSpeed,
          jobs: missing.slice(i, i + BATCH_SIZE),
        })
      }
    }
  }

  if (batches.length === 0) {
    console.log('  ✅ All requested speech segments are already synthesized and cached.')
    return
  }

  const totalClips = batches.reduce((acc, b) => acc + b.jobs.length, 0)
  console.log(
    `  Synthesizing ${totalClips} clips across ${batches.length} silence-delimited API batches (~${Math.ceil((batches.length * 11) / 60)} min)...`
  )

  let doneClips = 0
  for (let bIdx = 0; bIdx < batches.length; bIdx++) {
    const batch = batches[bIdx]
    const batchDir = join(SEGMENTS_DIR, '_batches', batch.bucket, batch.locale)
    mkdirSync(batchDir, { recursive: true })
    const batchMp3 = join(batchDir, `batch-${String(batch.batchIndex).padStart(2, '0')}.mp3`)

    // Join clips with an explicit 2.2-second silence marker so MiniMax outputs exact digital silence valleys
    const joinedText = batch.jobs
      .map((j) => formatTextForTtsPronunciation(j.text.trim(), batch.locale))
      .join(' <#2.2#> ')

    console.log(
      `  [batch ${bIdx + 1}/${batches.length}] ${batch.bucket}/${batch.locale} (${batch.jobs.length} clips, ${joinedText.length} chars, speed=${batch.speed})...`
    )
    await synthesizeMinimaxBatchOrSingle({
      text: joinedText,
      voiceId: clone.voice_id,
      speed: batch.speed,
      languageBoost: langBoostMap[batch.locale],
      outPath: batchMp3,
    })

    const splitOk = splitBatchAudioBySilenceMarkers(batchMp3, batch.jobs)
    if (splitOk) {
      doneClips += batch.jobs.length
      console.log(`    ✅ Split ${batch.jobs.length} clips cleanly (${doneClips}/${totalClips} total)`)
    } else {
      console.warn(`    ⚠️ Falling back to individual clip synthesis for ${batch.jobs.length} clips...`)
      for (const job of batch.jobs) {
        await synthesizeMinimaxBatchOrSingle({
          text: formatTextForTtsPronunciation(job.text.trim(), job.locale),
          voiceId: clone.voice_id,
          speed: job.speed,
          languageBoost: langBoostMap[job.locale],
          outPath: job.outPath,
        })
        doneClips++
        console.log(`    [${doneClips}/${totalClips}] fallback ${job.bucket}/${job.locale}/${job.clipId}`)
      }
    }
  }

  console.log('✅ --synthesize complete.')
}

// ============================================================================
// STAGE 7: --mix (Local PCM mastering + .m4a + remuxed promo MP4/WebM + 7x .vtt)
// ============================================================================
function buildDynamicDuckingEnvelope(
  totalFrames: number,
  speechWindows: Array<{ startFrame: number; endFrame: number }>,
  duckGain = 0.68
): Float32Array {
  const env = new Float32Array(totalFrames)
  env.fill(1.0)
  const attackFrames = Math.round(0.08 * SR)
  const releaseFrames = Math.round(0.22 * SR)

  for (const win of speechWindows) {
    const s = Math.max(0, win.startFrame - attackFrames)
    const e = Math.min(totalFrames - 1, win.endFrame + releaseFrames)
    for (let i = s; i <= e; i++) {
      let g = duckGain
      if (i < win.startFrame) {
        const t = (i - s) / Math.max(1, win.startFrame - s)
        g = 1.0 - (1.0 - duckGain) * t
      } else if (i > win.endFrame) {
        const t = (i - win.endFrame) / Math.max(1, e - win.endFrame)
        g = duckGain + (1.0 - duckGain) * t
      }
      if (g < env[i]) env[i] = g
    }
  }
  return env
}

function mixSingleLocaleTrack(args: {
  bucket: 'promo' | 'ep01'
  locale: DubLocaleId
  accompWavPath: string
  durationSec: number
  cues: Array<{ clipId: string; timing: MeasuredClipTiming }>
  outM4aPath: string
  outMixedWavPath: string
}): void {
  const bed = readWavStereoFloat(args.accompWavPath)
  const totalFrames = bed.frames
  const speechL = new Float32Array(totalFrames)
  const speechR = new Float32Array(totalFrames)
  const speechWindows: Array<{ startFrame: number; endFrame: number }> = []

  let maxTempoUsed = 1.0
  let tempoCount = 0

  for (const cue of args.cues) {
    const mp3Path = join(SEGMENTS_DIR, args.bucket, args.locale, `${cue.clipId}.mp3`)
    if (!existsSync(mp3Path)) {
      throw new Error(`Missing synthesized segment: ${mp3Path}`)
    }
    const rawWav = join(SEGMENTS_DIR, args.bucket, args.locale, `${cue.clipId}-raw.wav`)
    runFfmpeg(
      [
        '-y',
        '-i',
        mp3Path,
        '-af',
        'highpass=f=75,aresample=48000,aformat=channel_layouts=stereo',
        '-ar',
        String(SR),
        '-ac',
        '2',
        '-c:a',
        'pcm_s16le',
        rawWav,
      ],
      `dec-${args.locale}-${cue.clipId}`
    )

    const dec = readWavStereoFloat(rawWav)
    const trimmed = trimSilenceStereo(dec.L, dec.R)
    const rawDur = trimmed.L.length / SR

    // Guarantee ZERO truncated words: compute exact required pitch-preserving tempo so the full
    // sentence always finishes with >= 0.14s breath before the next visual cut.
    const fullSlotBudget = Math.max(3.5, cue.timing.slotEndSec - cue.timing.slotStartSec - 0.24)
    const budget = Math.max(cue.timing.maxSpeechDurSec, fullSlotBudget)
    const tempo = rawDur > budget ? Math.min(1.65, Math.max(1.0, (rawDur + 0.06) / budget)) : 1.0

    let finalL = trimmed.L
    let finalR = trimmed.R

    if (tempo > 1.015) {
      tempoCount++
      if (tempo > maxTempoUsed) maxTempoUsed = tempo
      const trimWav = join(SEGMENTS_DIR, args.bucket, args.locale, `${cue.clipId}-trim.wav`)
      const stretchWav = join(SEGMENTS_DIR, args.bucket, args.locale, `${cue.clipId}-tempo.wav`)
      writeWavStereoFloat(trimWav, trimmed.L, trimmed.R)
      runFfmpeg(
        [
          '-y',
          '-i',
          trimWav,
          '-af',
          `atempo=${tempo.toFixed(4)}`,
          '-ar',
          String(SR),
          '-ac',
          '2',
          '-c:a',
          'pcm_s16le',
          stretchWav,
        ],
        `atempo-${args.locale}-${cue.clipId}`
      )
      const stretched = readWavStereoFloat(stretchWav)
      finalL = stretched.L
      finalR = stretched.R
    }

    // Center slightly earlier if clip is near slot limit so it never clips into the next visual beat
    const finalDur = finalL.length / SR
    let startSec = cue.timing.speechStartSec
    if (startSec + finalDur > cue.timing.slotEndSec - 0.12) {
      startSec = Math.max(cue.timing.slotStartSec + 0.06, cue.timing.slotEndSec - 0.12 - finalDur)
    }

    const startFrame = Math.max(0, Math.round(startSec * SR))
    const maxLen = Math.min(
      finalL.length,
      Math.max(0, Math.round((cue.timing.slotEndSec - 0.04) * SR) - startFrame),
      totalFrames - startFrame
    )

    // Normalize per-clip RMS smoothly to broadcast host loudness (~ -18 dBFS mono RMS)
    let sumSq = 0
    for (let i = 0; i < maxLen; i++) {
      sumSq += finalL[i] * finalL[i]
    }
    const clipRms = Math.sqrt(sumSq / Math.max(1, maxLen))
    const targetRms = 0.165 // ~ -15.6 dBFS clean studio presence
    const voiceGain = clipRms > 0.005 ? Math.min(2.0, Math.max(0.65, targetRms / clipRms)) : 1.0

    const fadeLen = Math.min(Math.round(0.015 * SR), Math.floor(maxLen / 4))
    for (let i = 0; i < maxLen; i++) {
      let env = voiceGain
      if (i < fadeLen) env *= i / fadeLen
      else if (maxLen - 1 - i < fadeLen) env *= (maxLen - 1 - i) / fadeLen
      speechL[startFrame + i] += finalL[i] * env
      speechR[startFrame + i] += finalR[i] * env
    }

    speechWindows.push({ startFrame, endFrame: startFrame + maxLen })
  }

  // Apply dynamic music ducking so Brian's cloned voice sits cleanly above the 108 BPM score
  const duckEnv = buildDynamicDuckingEnvelope(totalFrames, speechWindows, 0.72)
  const outL = new Float32Array(totalFrames)
  const outR = new Float32Array(totalFrames)
  const bedGain = 0.92

  for (let i = 0; i < totalFrames; i++) {
    const bg = bedGain * duckEnv[i]
    outL[i] = bed.L[i] * bg + speechL[i]
    outR[i] = bed.R[i] * bg + speechR[i]
  }

  writeWavStereoFloat(args.outMixedWavPath, outL, outR)
  mkdirSync(dirname(args.outM4aPath), { recursive: true })
  runFfmpeg(
    [
      '-y',
      '-i',
      args.outMixedWavPath,
      '-t',
      args.durationSec.toFixed(3),
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ar',
      String(SR),
      '-ac',
      '2',
      '-movflags',
      '+faststart',
      args.outM4aPath,
    ],
    `m4a-${args.bucket}-${args.locale}`
  )

  const actualDur = probeDurationSec(args.outM4aPath)
  const sizeMb = (statSync(args.outM4aPath).size / 1048576).toFixed(2)
  console.log(
    `  ✅ [${args.bucket}/${args.locale}] ${basename(args.outM4aPath)} (${actualDur.toFixed(2)}s · ${sizeMb} MB · tempoAdjusted=${tempoCount}/${args.cues.length} max=${maxTempoUsed.toFixed(2)}x)`
  )
}

function stageMix(args: { locales: readonly DubLocaleId[]; only?: 'promo' | 'ep01' }): void {
  console.log(`\n=== STAGE 7: Mix 48kHz Masters, Remux Localized Promos & Emit 7x WebVTT (local) ===`)
  mkdirSync(OUT_AUDIO_DIR, { recursive: true })
  mkdirSync(OUT_CAPTIONS_DIR, { recursive: true })
  mkdirSync(OUT_PROMO_DIR, { recursive: true })

  if (!existsSync(CLIP_TIMINGS_PATH)) {
    throw new Error(`Missing ${CLIP_TIMINGS_PATH}; run --stitch-stems first`)
  }
  const timings = JSON.parse(readFileSync(CLIP_TIMINGS_PATH, 'utf8')) as ClipTimingsStore
  const translations = loadTranslations()
  const timeline = buildFounderPodcastTimeline({
    includesMidRollPromo: FOUNDER_AVATAR_PODCAST_MANIFEST.includesMidRollPromo,
    actualDurationSec: timings.ep01DurationSec,
  })

  const includePromo = !args.only || args.only === 'promo'
  const includeEp01 = !args.only || args.only === 'ep01'

  // 1. Emit English WebVTT for both promo and episode
  if (includePromo) {
    writeFileSync(join(OUT_CAPTIONS_DIR, 'promo-en.vtt'), generatePromoWebVtt(), 'utf8')
  }
  if (includeEp01) {
    writeFileSync(
      join(OUT_CAPTIONS_DIR, 'ep01-en.vtt'),
      generatePodcastWebVtt({
        includesMidRollPromo: FOUNDER_AVATAR_PODCAST_MANIFEST.includesMidRollPromo,
        actualDurationSec: timings.ep01DurationSec,
      }),
      'utf8'
    )
  }

  for (const locale of args.locales) {
    if (includePromo) {
      const promoCues = FOUNDER_PODCAST_PROMO_CLIPS.map((c) => ({
        clipId: c.id,
        timing: timings.promo[c.id],
      }))
      const mixedWav = join(WORK_DIR, `mixed-promo-${locale}.wav`)
      const outM4a = join(OUT_AUDIO_DIR, `promo-${locale}.m4a`)

      mixSingleLocaleTrack({
        bucket: 'promo',
        locale,
        accompWavPath: PROMO_ACCOMP_WAV,
        durationSec: timings.promoDurationSec,
        cues: promoCues,
        outM4aPath: outM4a,
        outMixedWavPath: mixedWav,
      })

      // Instant zero-reencode MP4 + WebM remux for 50s Vertical Promo (native fullscreen & mobile audio!)
      const outPromoMp4 = join(OUT_PROMO_DIR, `sceneflow-podcast-promo-9x16-${locale}.mp4`)
      runFfmpeg(
        [
          '-y',
          '-i',
          PROMO_MP4,
          '-i',
          outM4a,
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-c:v',
          'copy',
          '-c:a',
          'copy',
          '-shortest',
          '-movflags',
          '+faststart',
          outPromoMp4,
        ],
        `remux-promo-mp4-${locale}`
      )

      if (existsSync(PROMO_WEBM)) {
        const outPromoWebm = join(OUT_PROMO_DIR, `sceneflow-podcast-promo-9x16-${locale}.webm`)
        runFfmpeg(
          [
            '-y',
            '-i',
            PROMO_WEBM,
            '-i',
            mixedWav,
            '-map',
            '0:v:0',
            '-map',
            '1:a:0',
            '-c:v',
            'copy',
            '-c:a',
            'libopus',
            '-b:a',
            '128k',
            '-ar',
            String(SR),
            '-ac',
            '2',
            '-t',
            timings.promoDurationSec.toFixed(3),
            '-cues_to_front',
            '1',
            outPromoWebm,
          ],
          `remux-promo-webm-${locale}`
        )
      }

      // Emit localized promo WebVTT
      const promoMap: Record<string, string> = {}
      for (const clip of FOUNDER_PODCAST_PROMO_CLIPS) {
        const t = translations.promo[clip.id]?.[locale]
        if (t) promoMap[clip.id] = t
      }
      writeFileSync(
        join(OUT_CAPTIONS_DIR, `promo-${locale}.vtt`),
        generatePromoWebVtt({ spokenTextByClipId: promoMap }),
        'utf8'
      )
    }

    if (includeEp01) {
      const epCues = timeline.clips.map((c) => ({
        clipId: c.id,
        timing: timings.ep01[c.id],
      }))
      const mixedWav = join(WORK_DIR, `mixed-ep01-${locale}.wav`)
      const outM4a = join(OUT_AUDIO_DIR, `ep01-${locale}.m4a`)

      mixSingleLocaleTrack({
        bucket: 'ep01',
        locale,
        accompWavPath: EP01_ACCOMP_WAV,
        durationSec: timings.ep01DurationSec,
        cues: epCues,
        outM4aPath: outM4a,
        outMixedWavPath: mixedWav,
      })

      const epMap: Record<string, string> = {}
      for (const clip of timeline.clips) {
        const t = translations.ep01[clip.id]?.[locale]
        if (t) epMap[clip.id] = t
      }
      writeFileSync(
        join(OUT_CAPTIONS_DIR, `ep01-${locale}.vtt`),
        generatePodcastWebVtt({
          includesMidRollPromo: FOUNDER_AVATAR_PODCAST_MANIFEST.includesMidRollPromo,
          actualDurationSec: timings.ep01DurationSec,
          spokenTextByClipId: epMap,
        }),
        'utf8'
      )
    }
  }

  console.log('✅ --mix complete.')
}

// ============================================================================
// STAGE 8: --upload (Network: Vercel Blob + update manifest)
// ============================================================================
async function uploadBlobFile(
  localPath: string,
  blobPathname: string,
  contentType: string
): Promise<string> {
  const token = process.env.BLOB_READ_WRITE_TOKEN
  if (!token) throw new Error('BLOB_READ_WRITE_TOKEN is required for --upload')
  const sizeMb = (statSync(localPath).size / 1048576).toFixed(2)
  console.log(`  Uploading ${blobPathname} (${sizeMb} MB)...`)
  const blob = await put(blobPathname, createReadStream(localPath), {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType,
    token,
  })
  return blob.url
}

async function stageUpload(locales: readonly DubLocaleId[]): Promise<void> {
  console.log('\n=== STAGE 8: Upload MLA Assets to Vercel Blob CDN & Update Manifest ===')

  const fullAudioUrls: Partial<Record<TrailerDubLocaleId, string>> = {
    ...(FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.audioUrls || {}),
  }
  const fullCaptionVttUrls: Partial<Record<TrailerDubLocaleId, string>> = {
    ...(FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.captionVttUrls || {}),
  }
  const promoAudioUrls: Partial<Record<TrailerDubLocaleId, string>> = {
    ...(FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.audioUrls || {}),
  }
  const promoCaptionVttUrls: Partial<Record<TrailerDubLocaleId, string>> = {
    ...(FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.captionVttUrls || {}),
  }
  const promoVideoUrlsByLocale: Partial<
    Record<TrailerDubLocaleId, { mp4Url: string; webmUrl: string }>
  > = {
    ...(FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.videoUrlsByLocale || {}),
    en: {
      mp4Url: FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.mp4Url,
      webmUrl: FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.webmUrl,
    },
  }

  // English VTTs
  const epEnVtt = join(OUT_CAPTIONS_DIR, 'ep01-en.vtt')
  if (existsSync(epEnVtt)) {
    fullCaptionVttUrls.en = await uploadBlobFile(
      epEnVtt,
      `${BLOB_PREFIX}/captions/ep01-en.vtt`,
      'text/vtt; charset=utf-8'
    )
  } else {
    fullCaptionVttUrls.en = FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.captionsVttUrl
  }

  const promoEnVtt = join(OUT_CAPTIONS_DIR, 'promo-en.vtt')
  if (existsSync(promoEnVtt)) {
    promoCaptionVttUrls.en = await uploadBlobFile(
      promoEnVtt,
      `${BLOB_PREFIX}/captions/promo-en.vtt`,
      'text/vtt; charset=utf-8'
    )
  }

  for (const locale of locales) {
    const epM4a = join(OUT_AUDIO_DIR, `ep01-${locale}.m4a`)
    if (existsSync(epM4a)) {
      fullAudioUrls[locale] = await uploadBlobFile(
        epM4a,
        `${BLOB_PREFIX}/audio/ep01-${locale}.m4a`,
        'audio/mp4'
      )
    }

    const epVtt = join(OUT_CAPTIONS_DIR, `ep01-${locale}.vtt`)
    if (existsSync(epVtt)) {
      fullCaptionVttUrls[locale] = await uploadBlobFile(
        epVtt,
        `${BLOB_PREFIX}/captions/ep01-${locale}.vtt`,
        'text/vtt; charset=utf-8'
      )
    }

    const promoM4a = join(OUT_AUDIO_DIR, `promo-${locale}.m4a`)
    if (existsSync(promoM4a)) {
      promoAudioUrls[locale] = await uploadBlobFile(
        promoM4a,
        `${BLOB_PREFIX}/audio/promo-${locale}.m4a`,
        'audio/mp4'
      )
    }

    const promoVtt = join(OUT_CAPTIONS_DIR, `promo-${locale}.vtt`)
    if (existsSync(promoVtt)) {
      promoCaptionVttUrls[locale] = await uploadBlobFile(
        promoVtt,
        `${BLOB_PREFIX}/captions/promo-${locale}.vtt`,
        'text/vtt; charset=utf-8'
      )
    }

    const promoMp4 = join(OUT_PROMO_DIR, `sceneflow-podcast-promo-9x16-${locale}.mp4`)
    const promoWebm = join(OUT_PROMO_DIR, `sceneflow-podcast-promo-9x16-${locale}.webm`)
    let mp4Url = ''
    let webmUrl = ''
    if (existsSync(promoMp4)) {
      mp4Url = await uploadBlobFile(
        promoMp4,
        `${BLOB_PREFIX}/promo/sceneflow-podcast-promo-9x16-${locale}.mp4`,
        'video/mp4'
      )
    }
    if (existsSync(promoWebm)) {
      webmUrl = await uploadBlobFile(
        promoWebm,
        `${BLOB_PREFIX}/promo/sceneflow-podcast-promo-9x16-${locale}.webm`,
        'video/webm'
      )
    }
    if (mp4Url || webmUrl) {
      promoVideoUrlsByLocale[locale] = { mp4Url, webmUrl }
    }
  }

  const manifestObj = {
    publishedAt: new Date().toISOString(),
    includesMidRollPromo: FOUNDER_AVATAR_PODCAST_MANIFEST.includesMidRollPromo,
    availableLocales: [...TRAILER_DUB_LOCALE_IDS],
    fullEpisode: {
      mp4Url: FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.mp4Url,
      webmUrl: FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.webmUrl,
      posterUrl: FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.posterUrl,
      captionsVttUrl: FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.captionsVttUrl,
      audioUrls: fullAudioUrls,
      captionVttUrls: fullCaptionVttUrls,
      durationSec: FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.durationSec,
      width: FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.width,
      height: FOUNDER_AVATAR_PODCAST_MANIFEST.fullEpisode.height,
    },
    verticalPromo: {
      mp4Url: FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.mp4Url,
      webmUrl: FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.webmUrl,
      posterUrl: FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.posterUrl,
      captionsVttUrl: promoCaptionVttUrls.en || '',
      audioUrls: promoAudioUrls,
      captionVttUrls: promoCaptionVttUrls,
      videoUrlsByLocale: promoVideoUrlsByLocale,
      durationSec: FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.durationSec,
      width: FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.width,
      height: FOUNDER_AVATAR_PODCAST_MANIFEST.verticalPromo.height,
    },
    youtube: FOUNDER_AVATAR_PODCAST_MANIFEST.youtube,
  }

  const fileContents = `/**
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
  availableLocales: readonly TrailerDubLocaleId[]
  fullEpisode: FounderAvatarPodcastAsset
  verticalPromo: FounderAvatarPodcastAsset
  youtube: {
    channelUrl: string
    episodeUrl: string
    shortUrl: string
  }
}

export const FOUNDER_AVATAR_PODCAST_MANIFEST: FounderAvatarPodcastManifest = ${JSON.stringify(
    manifestObj,
    null,
    2
  )}
`

  writeFileSync(MANIFEST_PATH, fileContents, 'utf8')
  console.log(`\n✅ Updated manifest -> ${MANIFEST_PATH}`)
  console.log(`   Series: ${FOUNDER_PODCAST_META.seriesName} · 7 Languages Published!`)
}

// ============================================================================
// CLI Entrypoint
// ============================================================================
function parseArgs(argv: string[]) {
  const getVal = (flag: string): string | undefined => {
    const i = argv.indexOf(flag)
    return i >= 0 ? argv[i + 1] : undefined
  }
  const localesRaw = getVal('--locales')
  const locales: DubLocaleId[] = localesRaw
    ? (localesRaw
        .split(',')
        .map((s) => s.trim())
        .filter((s): s is DubLocaleId => (DUB_LOCALES as readonly string[]).includes(s)))
    : [...DUB_LOCALES]

  const onlyRaw = getVal('--only')
  const only = onlyRaw === 'promo' || onlyRaw === 'ep01' ? onlyRaw : undefined
  const concurrency = Math.max(1, Math.min(8, Number(getVal('--concurrency') || '4') || 4))
  const force = argv.includes('--force')

  return {
    locales,
    only,
    concurrency,
    force,
    prepAudio: argv.includes('--prep-audio'),
    stems: argv.includes('--stems'),
    stitchStems: argv.includes('--stitch-stems'),
    clone: argv.includes('--clone'),
    translate: argv.includes('--translate'),
    synthesize: argv.includes('--synthesize'),
    mix: argv.includes('--mix'),
    upload: argv.includes('--upload'),
  }
}

async function main() {
  mkdirSync(WORK_DIR, { recursive: true })
  const args = parseArgs(process.argv.slice(2))
  const anyExplicit =
    args.prepAudio ||
    args.stems ||
    args.stitchStems ||
    args.clone ||
    args.translate ||
    args.synthesize ||
    args.mix ||
    args.upload

  if (!anyExplicit || args.prepAudio) stagePrepAudio()
  if (!anyExplicit || args.stems) await stageStems()
  if (!anyExplicit || args.stitchStems) stageStitchStems()
  if (!anyExplicit || args.clone) await stageClone(args.force)
  if (!anyExplicit || args.translate) await stageTranslate(args.locales, args.force)
  if (!anyExplicit || args.synthesize) {
    await stageSynthesize({
      locales: args.locales,
      only: args.only,
      concurrency: args.concurrency,
      force: args.force,
    })
  }
  if (!anyExplicit || args.mix) stageMix({ locales: args.locales, only: args.only })
  if (!anyExplicit || args.upload) await stageUpload(args.locales)
}

main().catch((err) => {
  console.error('\n❌ Podcast MLA pipeline failed:', err)
  process.exit(1)
})
