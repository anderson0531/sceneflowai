#!/usr/bin/env npx tsx
/**
 * Automated Studio Voiceover, Background Score & Screen-Capture Mastering Pipeline
 * for the Landing Page Live Walkthroughs (`#key-features`).
 *
 * Workflow:
 *  1. Generate automated studio narration + ducked background music mixes first
 *     (you can listen to the audio mixes as a pacing guide while recording):
 *       npx tsx scripts/produce-live-feature-demos.ts --audio-only
 *
 *  2. Record silent 16:9 screen captures (no mic needed!) following
 *     `docs/LANDING_FEATURES_SCREEN_CAPTURE_SCRIPT.md` and drop them into:
 *       scripts/raw-feature-captures/<id>.mov   (or .mp4 / .webm / .mkv)
 *
 *  3. Master & publish all captured demos (1080p MP4 + WebM + WebP poster + manifest):
 *       npx tsx scripts/produce-live-feature-demos.ts --all
 *       npx tsx scripts/produce-live-feature-demos.ts --id continuity-library
 *
 * Options:
 *   --audio-only       Synthesize VO + mixed background music MP3s only (skip video)
 *   --id <chapter-id>  Process a single chapter
 *   --all              Process all 6 chapters (default when --id omitted)
 *   --music <path>     Custom background score MP3/WAV (defaults to studio score bed)
 *   --music-vol <num>  Background music gain under VO (default 0.14 / ~-17 dB)
 *   --force-audio      Re-synthesize VO MP3s even if already cached
 *   --force-video      Re-encode MP4/WebM even if already built
 *   --dry-run          Print detected captures and planned operations without encoding
 */

import * as dotenv from 'dotenv'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ffmpegStatic from 'ffmpeg-static'
import {
  LIVE_FEATURE_DEMOS,
  type LiveFeatureDemoChapter,
  type LiveFeatureDemoId,
} from '../src/config/landing/liveFeatureDemos'
import {
  LIVE_FEATURE_DEMOS_MANIFEST,
  type LiveFeatureDemoMediaStatus,
} from '../src/config/landing/liveFeatureDemosManifest'
import { synthesizeGeminiFlashMp3 } from '../src/lib/tts/geminiFlashTts'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

dotenv.config({ path: join(ROOT, '.env.local') })
dotenv.config({ path: join(ROOT, '.env.vercel.local') })

const FFMPEG = ffmpegStatic && existsSync(ffmpegStatic) ? ffmpegStatic : 'ffmpeg'
const RAW_CAPTURES_DIR = join(ROOT, 'scripts', 'raw-feature-captures')
const OUT_DIR = join(ROOT, 'public', 'landing', 'live-demos')
const OUT_AUDIO_DIR = join(OUT_DIR, 'audio')
const MANIFEST_PATH = join(ROOT, 'src', 'config', 'landing', 'liveFeatureDemosManifest.ts')
const DEFAULT_MUSIC_BED = join(ROOT, 'tmp', 'video-services-build', 'training', 'music.mp3')

const VOICE_ID = 'gemini-Algenib'
const DIRECTOR_NOTES =
  'Confident, warm, grounded film producer giving a real live product walkthrough. Clear crisp diction, natural pacing with brief pauses between ideas, zero sales hype.'

const RAW_EXTS = ['.mov', '.mp4', '.webm', '.mkv'] as const

function parseArgs(argv: string[]) {
  const get = (flag: string) => {
    const idx = argv.indexOf(flag)
    return idx >= 0 ? argv[idx + 1] : undefined
  }
  const has = (flag: string) => argv.includes(flag)
  return {
    id: get('--id') as LiveFeatureDemoId | undefined,
    music: get('--music'),
    musicVol: Number(get('--music-vol') ?? '0.14'),
    audioOnly: has('--audio-only'),
    forceAudio: has('--force-audio'),
    forceVideo: has('--force-video'),
    dryRun: has('--dry-run'),
  }
}

function findRawCapture(stem: string): string | null {
  for (const ext of RAW_EXTS) {
    const candidate = join(RAW_CAPTURES_DIR, `${stem}${ext}`)
    if (existsSync(candidate) && statSync(candidate).size > 10_000) {
      return candidate
    }
  }
  return null
}

/** Probe duration in seconds using ffmpeg stderr (works with ffmpeg-static without ffprobe). */
function probeDurationSec(filePath: string): number {
  const res = spawnSync(FFMPEG, ['-i', filePath], { encoding: 'utf8' })
  const stderr = res.stderr || ''
  const match = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/)
  if (!match) return 0
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
}

function runFfmpeg(args: string[], label: string): void {
  const res = spawnSync(FFMPEG, args, { stdio: 'pipe', encoding: 'utf8' })
  if (res.status !== 0) {
    console.error(`[ffmpeg:${label}] failed (exit ${res.status}):\n${res.stderr?.slice(-1500)}`)
    throw new Error(`ffmpeg failed during ${label}`)
  }
}

/**
 * Resolve or synthesize a warm cinema ambient music bed if no custom score MP3 exists.
 */
function ensureMusicBed(customMusicPath?: string): { path: string; isTemp: boolean } {
  if (customMusicPath) {
    const resolved = resolve(customMusicPath)
    if (!existsSync(resolved)) {
      throw new Error(`Custom music bed not found: ${resolved}`)
    }
    return { path: resolved, isTemp: false }
  }
  if (existsSync(DEFAULT_MUSIC_BED) && statSync(DEFAULT_MUSIC_BED).size > 50_000) {
    return { path: DEFAULT_MUSIC_BED, isTemp: false }
  }

  // Synthesize a clean, warm, subtle 90-second ambient chord pad (C-maj9 / A-min9) as fallback
  const fallbackBed = join(OUT_AUDIO_DIR, '_ambient-bed.wav')
  if (!existsSync(fallbackBed)) {
    console.log('No studio score MP3 found — synthesizing warm ambient underscore bed...')
    const expr =
      '0.16*sin(2*PI*130.81*t)+0.12*sin(2*PI*196.00*t)+0.09*sin(2*PI*246.94*t)+0.07*sin(2*PI*293.66*t)*(0.85+0.15*sin(2*PI*0.12*t))'
    runFfmpeg(
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `aevalsrc=${expr}:s=48000:d=90`,
        '-af',
        'lowpass=f=900,stereotools=mlev=0.9,afade=t=in:st=0:d=2,afade=t=out:st=87:d=3',
        '-c:a',
        'pcm_s16le',
        fallbackBed,
      ],
      'synth-ambient-bed'
    )
  }
  return { path: fallbackBed, isTemp: false }
}

/**
 * Mix VO + subtly ducked background music into broadcast-leveled MP3.
 * Adds 0.6s gentle music intro and 1.6s smooth music outro.
 */
function buildNarratedAudioMix(args: {
  voPath: string
  musicPath: string
  outMixPath: string
  musicVol: number
}): number {
  const { voPath, musicPath, outMixPath, musicVol } = args
  const voDur = probeDurationSec(voPath)
  if (voDur <= 0.5) {
    throw new Error(`Invalid voiceover duration (${voDur}s) for ${voPath}`)
  }

  const leadInSec = 0.6
  const tailOutSec = 1.6
  const totalSec = voDur + leadInSec + tailOutSec
  const fadeOutStart = Math.max(0.5, totalSec - 2.4)

  // Delay VO by 600ms, normalize speech loudness, gently duck music via sidechaincompress,
  // and fade music cleanly in/out.
  const filterComplex = [
    `[0:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(leadInSec * 1000)}|${Math.round(leadInSec * 1000)},loudnorm=I=-16:TP=-1.5:LRA=11,asplit=2[vo_mix][vo_sc]`,
    `[1:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${totalSec.toFixed(2)},volume=${musicVol.toFixed(3)},afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=2.4[mus_base]`,
    `[mus_base][vo_sc]sidechaincompress=threshold=0.04:ratio=3.5:attack=40:release=350:makeup=1[mus_ducked]`,
    `[vo_mix][mus_ducked]amix=inputs=2:duration=longest:dropout_transition=2:normalize=0,alimiter=limit=0.95[aout]`,
  ].join(';')

  runFfmpeg(
    [
      '-y',
      '-i',
      voPath,
      '-stream_loop',
      '-1',
      '-i',
      musicPath,
      '-filter_complex',
      filterComplex,
      '-map',
      '[aout]',
      '-t',
      totalSec.toFixed(2),
      '-c:a',
      'libmp3lame',
      '-b:a',
      '192k',
      outMixPath,
    ],
    `audio-mix-${outMixPath}`
  )

  return Number(totalSec.toFixed(1))
}

/**
 * Master a raw silent screen capture with the narrated + scored audio mix into
 * 1920x1080 MP4 (+faststart), VP9/Opus WebM, and a crisp WebP poster thumbnail.
 */
function masterScreenCaptureVideo(args: {
  chapter: LiveFeatureDemoChapter
  rawVideoPath: string
  audioMixPath: string
  audioDurSec: number
  outMp4: string
  outWebm: string
  outPoster: string
}): number {
  const { chapter, rawVideoPath, audioMixPath, audioDurSec, outMp4, outWebm, outPoster } = args
  const rawDur = probeDurationSec(rawVideoPath)
  if (rawDur <= 0.5) {
    throw new Error(`Could not read video duration for ${rawVideoPath}`)
  }

  // Fit raw capture duration smoothly to audio duration:
  // - Within 0.78x..1.28x -> subtle setpts tempo fit so the entire walkthrough lands right on cue
  // - Much shorter -> freeze cleanly on final UI frame via tpad
  // - Much longer -> trim cleanly to audioDurSec
  const ratio = audioDurSec / rawDur
  const filters: string[] = []

  if (ratio >= 0.78 && ratio <= 1.28) {
    filters.push(`setpts=${ratio.toFixed(4)}*PTS`)
  } else if (rawDur < audioDurSec) {
    const padSec = Math.max(0.5, audioDurSec - rawDur + 0.25)
    filters.push(`tpad=stop_mode=clone:stop_duration=${padSec.toFixed(2)}`)
  }

  // Crisp 1080p scaling preserving exact UI sharpness + dark studio pillarbox/letterbox if needed
  filters.push(
    'scale=1920:1080:force_original_aspect_ratio=decrease:flags=lanczos',
    'pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=#020617',
    'fps=30',
    'format=yuv420p'
  )

  const vf = filters.join(',')
  const targetDur = audioDurSec.toFixed(2)

  console.log(
    `  Mastering MP4 (1080p30, raw ${rawDur.toFixed(1)}s -> audio ${audioDurSec.toFixed(1)}s)...`
  )
  runFfmpeg(
    [
      '-y',
      '-i',
      rawVideoPath,
      '-i',
      audioMixPath,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-vf',
      vf,
      '-t',
      targetDur,
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '20',
      '-maxrate',
      '6M',
      '-bufsize',
      '12M',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-movflags',
      '+faststart',
      outMp4,
    ],
    `mp4-${chapter.id}`
  )

  console.log(`  Mastering WebM (VP9/Opus)...`)
  runFfmpeg(
    [
      '-y',
      '-i',
      outMp4,
      '-c:v',
      'libvpx-vp9',
      '-b:v',
      '0',
      '-crf',
      '30',
      '-row-mt',
      '1',
      '-cpu-used',
      '4',
      '-deadline',
      'good',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'libopus',
      '-b:a',
      '128k',
      outWebm,
    ],
    `webm-${chapter.id}`
  )

  // Extract a crisp WebP poster frame at ~2.5s (or 20% into clip)
  const posterAt = Math.min(2.5, Math.max(0.5, audioDurSec * 0.15))
  runFfmpeg(
    [
      '-y',
      '-ss',
      posterAt.toFixed(2),
      '-i',
      outMp4,
      '-vframes',
      '1',
      '-c:v',
      'libwebp',
      '-quality',
      '84',
      outPoster,
    ],
    `poster-${chapter.id}`
  )

  return Number(probeDurationSec(outMp4).toFixed(1)) || audioDurSec
}

function writeManifest(manifest: Record<LiveFeatureDemoId, LiveFeatureDemoMediaStatus>): void {
  const entries = LIVE_FEATURE_DEMOS.map((chapter) => {
    const status = manifest[chapter.id]
    return `  '${chapter.id}': {
    hasAudioMix: ${status.hasAudioMix},
    hasVideo: ${status.hasVideo},
    hasPoster: ${status.hasPoster},
    durationSec: ${status.durationSec},${status.updatedAt ? `\n    updatedAt: '${status.updatedAt}',` : ''}
  },`
  }).join('\n')

  const fileContent = `/**
 * Auto-updated by \`scripts/produce-live-feature-demos.ts\`.
 *
 * Tracks which Live App Walkthrough chapters have produced:
 *  - \`hasAudioMix\`: Automated studio voiceover + ducked background score MP3
 *  - \`hasVideo\`: Real screen-capture MP4 + WebM mastered with the audio mix
 *  - \`hasPoster\`: Extracted crisp WebP poster frame from the real screen capture
 *  - \`durationSec\`: Exact duration in seconds of the mastered track/video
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
${entries}
}
`
  writeFileSync(MANIFEST_PATH, fileContent, 'utf8')
}

async function main() {
  const args = parseArgs(process.argv.slice(2))

  mkdirSync(RAW_CAPTURES_DIR, { recursive: true })
  mkdirSync(OUT_DIR, { recursive: true })
  mkdirSync(OUT_AUDIO_DIR, { recursive: true })

  const targets = args.id
    ? LIVE_FEATURE_DEMOS.filter((c) => c.id === args.id)
    : [...LIVE_FEATURE_DEMOS]

  if (targets.length === 0) {
    console.error(
      `Unknown chapter id "${args.id}". Valid IDs: ${LIVE_FEATURE_DEMOS.map((c) => c.id).join(', ')}`
    )
    process.exit(1)
  }

  console.log(`\nSceneFlow Live Feature Demos Pipeline`)
  console.log(`  Raw captures folder: ${RAW_CAPTURES_DIR}`)
  console.log(`  Output folder:       ${OUT_DIR}`)
  console.log(`  Mode:                ${args.dryRun ? 'DRY RUN' : args.audioOnly ? 'AUDIO ONLY' : 'FULL (AUDIO + VIDEO)'}\n`)

  if (args.dryRun) {
    for (const chapter of targets) {
      const raw = findRawCapture(chapter.rawCaptureStem)
      const voExists = existsSync(join(OUT_AUDIO_DIR, `${chapter.id}-vo.mp3`))
      const mixExists = existsSync(join(OUT_AUDIO_DIR, `${chapter.id}-mix.mp3`))
      const mp4Exists = existsSync(join(OUT_DIR, `${chapter.id}.mp4`))
      console.log(
        `  [${chapter.order}] ${chapter.id.padEnd(22)} | raw: ${raw ? 'FOUND' : 'missing (drop .mov/.mp4)'} | vo: ${voExists ? 'yes' : 'no'} | mix: ${mixExists ? 'yes' : 'no'} | mp4: ${mp4Exists ? 'yes' : 'no'}`
      )
    }
    return
  }

  const musicBed = ensureMusicBed(args.music)
  console.log(`  Background music bed: ${musicBed.path} (vol=${(args.musicVol * 100).toFixed(0)}%)\n`)

  const nextManifest: Record<LiveFeatureDemoId, LiveFeatureDemoMediaStatus> = {
    ...LIVE_FEATURE_DEMOS_MANIFEST,
  }

  for (const chapter of targets) {
    console.log(`━━━ [${chapter.order}/${LIVE_FEATURE_DEMOS.length}] ${chapter.id} — ${chapter.title}`)
    const voPath = join(OUT_AUDIO_DIR, `${chapter.id}-vo.mp3`)
    const mixPath = join(OUT_AUDIO_DIR, `${chapter.id}-mix.mp3`)
    const outMp4 = join(OUT_DIR, `${chapter.id}.mp4`)
    const outWebm = join(OUT_DIR, `${chapter.id}.webm`)
    const outPoster = join(OUT_DIR, `${chapter.id}-poster.webp`)

    // Step 1: Synthesize automated studio voiceover (cached unless --force-audio)
    if (args.forceAudio || !existsSync(voPath) || statSync(voPath).size < 10_000) {
      console.log(`  Synthesizing studio voiceover (${VOICE_ID})...`)
      const mp3Buffer = await synthesizeGeminiFlashMp3({
        text: chapter.narrationScript,
        voiceId: VOICE_ID,
        directorNotes: DIRECTOR_NOTES,
      })
      writeFileSync(voPath, mp3Buffer)
      console.log(`  → Saved VO: ${voPath} (${Math.round(mp3Buffer.length / 1024)} KB)`)
    } else {
      console.log(`  [cached] VO: ${voPath}`)
    }

    // Step 2: Mix voiceover + ducked background score
    let audioDurSec = probeDurationSec(mixPath)
    if (args.forceAudio || !existsSync(mixPath) || audioDurSec <= 0.5) {
      console.log(`  Mixing VO + ducked studio background score...`)
      audioDurSec = buildNarratedAudioMix({
        voPath,
        musicPath: musicBed.path,
        outMixPath: mixPath,
        musicVol: args.musicVol,
      })
      console.log(`  → Saved Audio Mix: ${mixPath} (${audioDurSec.toFixed(1)}s)`)
    } else {
      console.log(`  [cached] Audio Mix: ${mixPath} (${audioDurSec.toFixed(1)}s)`)
    }

    let hasVideo = existsSync(outMp4) && existsSync(outWebm)
    let hasPoster = existsSync(outPoster)
    let finalDuration = Math.round(audioDurSec)

    // Step 3: If not audio-only and a raw screen capture exists, master MP4 + WebM + Poster
    if (!args.audioOnly) {
      const rawCapture = findRawCapture(chapter.rawCaptureStem)
      if (!rawCapture) {
        console.log(
          `  [waiting] Drop silent capture at scripts/raw-feature-captures/${chapter.rawCaptureStem}.mov (target ~${Math.round(audioDurSec)}s)`
        )
      } else if (args.forceVideo || !hasVideo || !hasPoster) {
        const masteredSec = masterScreenCaptureVideo({
          chapter,
          rawVideoPath: rawCapture,
          audioMixPath: mixPath,
          audioDurSec,
          outMp4,
          outWebm,
          outPoster,
        })
        hasVideo = true
        hasPoster = true
        finalDuration = Math.round(masteredSec)
        console.log(`  ✅ Mastered ${chapter.id} (${masteredSec.toFixed(1)}s)`)
      } else {
        console.log(`  [cached] Mastered video already built for ${chapter.id}`)
        finalDuration = Math.round(probeDurationSec(outMp4) || audioDurSec)
      }
    }

    nextManifest[chapter.id] = {
      hasAudioMix: existsSync(mixPath),
      hasVideo,
      hasPoster,
      durationSec: finalDuration,
      updatedAt: new Date().toISOString().slice(0, 10),
    }
  }

  writeManifest(nextManifest)
  console.log(`\n✅ Updated manifest: ${MANIFEST_PATH}`)

  if (musicBed.isTemp && existsSync(musicBed.path)) {
    unlinkSync(musicBed.path)
  }
}

main().catch((err) => {
  console.error('\n[produce-live-feature-demos] Failed:', err)
  process.exit(1)
})
