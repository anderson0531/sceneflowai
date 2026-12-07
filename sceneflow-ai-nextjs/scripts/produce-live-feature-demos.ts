#!/usr/bin/env npx tsx
/**
 * Automated Studio Voiceover, Multilingual Dubbing (7 Locales), Background Score &
 * Screen-Capture Mastering Pipeline for the Landing Page Live Walkthroughs (`#key-features`).
 *
 * Guarantees ZERO audio cutoffs across all 7 supported languages (`en, es, pt, hi, zh, ar, th`):
 *  - Pads VO cleanly before sidechain splitting (eliminating the FFmpeg 2.25s loudnorm/asplit drop).
 *  - Slows raw screen captures down to as slow as 70% speed (`setpts=1.4286*PTS`) and freezes the
 *    last frame via `tpad=stop_mode=clone` whenever needed so the video exceeds the longest
 *    localized audio track.
 *  - Publishes lightweight 128kbps localized mix MP3s (`{id}-{locale}-mix.mp3`) for instant
 *    in-player language switching without bloating the repo with 7× duplicate videos.
 *
 * Usage:
 *   npx tsx scripts/produce-live-feature-demos.ts --all --force-mix --force-video
 *   npx tsx scripts/produce-live-feature-demos.ts --id blueprint-lock --force-mix --force-video
 *   npx tsx scripts/produce-live-feature-demos.ts --audio-only
 */

import * as dotenv from 'dotenv'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ffmpegStatic from 'ffmpeg-static'
import {
  LIVE_DEMO_DUB_LOCALE_IDS,
  LIVE_FEATURE_DEMOS,
  type LiveDemoDubLocaleId,
  type LiveFeatureDemoChapter,
  type LiveFeatureDemoId,
} from '../src/config/landing/liveFeatureDemos'
import {
  LIVE_FEATURE_DEMOS_MANIFEST,
  type LiveFeatureDemoMediaStatus,
} from '../src/config/landing/liveFeatureDemosManifest'
import { synthesizeGeminiFlashMp3 } from '../src/lib/tts/geminiFlashTts'
import { translateWithVertexAI } from '../src/lib/vertexai/translate'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

dotenv.config({ path: join(ROOT, '.env.local') })
dotenv.config({ path: join(ROOT, '.env.vercel.local') })

const FFMPEG = ffmpegStatic && existsSync(ffmpegStatic) ? ffmpegStatic : 'ffmpeg'
const RAW_CAPTURES_DIR = join(ROOT, 'scripts', 'raw-feature-captures')
const TRANSLATIONS_CACHE_PATH = join(RAW_CAPTURES_DIR, 'translations.json')
const OUT_DIR = join(ROOT, 'public', 'landing', 'live-demos')
const OUT_AUDIO_DIR = join(OUT_DIR, 'audio')
const MANIFEST_PATH = join(ROOT, 'src', 'config', 'landing', 'liveFeatureDemosManifest.ts')
const DEFAULT_MUSIC_BED = join(ROOT, 'tmp', 'video-services-build', 'training', 'music.mp3')

const VOICE_ID = 'gemini-Algenib'
const DIRECTOR_NOTES =
  'Confident, warm, grounded film producer giving a real live product walkthrough. Clear crisp diction, natural pacing with brief pauses between ideas, zero sales hype.'

const LOCALE_TTS_BCP47: Record<LiveDemoDubLocaleId, string> = {
  en: 'en-US',
  es: 'es-US',
  pt: 'pt-BR',
  hi: 'hi-IN',
  zh: 'cmn-CN',
  ar: 'ar-EG',
  th: 'th-TH',
}

const NON_EN_LOCALES: readonly Exclude<LiveDemoDubLocaleId, 'en'>[] = [
  'es',
  'pt',
  'hi',
  'zh',
  'ar',
  'th',
] as const

const RAW_EXTS = ['.mov', '.mp4', '.webm', '.mkv'] as const

/** Minimum playback speed ratio for screen captures (70% = 0.70x => 1.4286x duration). */
const MIN_VIDEO_SPEED = 0.70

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
    enOnly: has('--en-only'),
    forceAudio: has('--force-audio'),
    forceMix: has('--force-mix') || has('--force-audio'),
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

/** Decode actual stream duration (accurate even on VBR/32kbps MP3s). */
function probeDecodedDurationSec(filePath: string): number {
  const res = spawnSync(FFMPEG, ['-i', filePath, '-f', 'null', '-'], { encoding: 'utf8' })
  const stderr = res.stderr || ''
  const matches = stderr.match(/time=(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/g)
  if (matches && matches.length > 0) {
    const last = matches[matches.length - 1]
    const m = last.match(/time=(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/)
    if (m) {
      const val = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
      if (val > 0.5) return val
    }
  }
  return probeDurationSec(filePath)
}

function runFfmpeg(args: string[], label: string): void {
  const res = spawnSync(FFMPEG, args, { stdio: 'pipe', encoding: 'utf8' })
  if (res.status !== 0) {
    console.error(`[ffmpeg:${label}] failed (exit ${res.status}):\n${res.stderr?.slice(-1500)}`)
    throw new Error(`ffmpeg failed during ${label}`)
  }
}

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

type TranslationsCache = Record<string, Record<string, string>>

function loadTranslationsCache(): TranslationsCache {
  if (!existsSync(TRANSLATIONS_CACHE_PATH)) return {}
  try {
    return JSON.parse(readFileSync(TRANSLATIONS_CACHE_PATH, 'utf8')) as TranslationsCache
  } catch {
    return {}
  }
}

function saveTranslationsCache(cache: TranslationsCache): void {
  writeFileSync(TRANSLATIONS_CACHE_PATH, JSON.stringify(cache, null, 2), 'utf8')
}

async function getLocalizedScript(
  chapter: LiveFeatureDemoChapter,
  locale: LiveDemoDubLocaleId,
  cache: TranslationsCache
): Promise<string> {
  if (locale === 'en') return chapter.narrationScript
  if (!cache[chapter.id]) cache[chapter.id] = {}
  if (cache[chapter.id][locale] && cache[chapter.id][locale].trim().length > 20) {
    return cache[chapter.id][locale]
  }
  console.log(`    Translating narration script (${chapter.id} -> ${locale})...`)
  const res = await translateWithVertexAI({
    text: chapter.narrationScript,
    sourceLanguage: 'en',
    targetLanguage: locale,
  })
  const translated = res.translatedText.replace(/[*_`#]+/g, '').trim()
  if (!translated) {
    throw new Error(`Empty translation returned for ${chapter.id} -> ${locale}`)
  }
  cache[chapter.id][locale] = translated
  saveTranslationsCache(cache)
  return translated
}

/**
 * Mix VO + subtly ducked background music into broadcast-leveled MP3.
 *
 * CRITICAL: Pads the delayed VO stream to `totalSec` BEFORE `asplit=2` and avoids
 * single-pass `loudnorm` buffer truncation so 100% of spoken narration completes cleanly,
 * followed by a smooth 2.0s musical outro fade-out.
 */
function buildNarratedAudioMix(args: {
  voPath: string
  musicPath: string
  outMixPath: string
  musicVol: number
  bitrateKbps?: number
}): number {
  const { voPath, musicPath, outMixPath, musicVol, bitrateKbps = 128 } = args
  const voDur = probeDecodedDurationSec(voPath)
  if (voDur <= 0.5) {
    throw new Error(`Invalid voiceover duration (${voDur}s) for ${voPath}`)
  }

  const leadInSec = 0.6
  const tailOutSec = 2.0
  const totalSec = voDur + leadInSec + tailOutSec
  const fadeOutStart = Math.max(0.5, totalSec - 2.2)

  const filterComplex = [
    `[0:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(leadInSec * 1000)}|${Math.round(leadInSec * 1000)},volume=1.35,apad=whole_dur=${totalSec.toFixed(2)},atrim=0:${totalSec.toFixed(2)},asplit=2[vo_mix][vo_sc]`,
    `[1:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${totalSec.toFixed(2)},volume=${musicVol.toFixed(3)},afade=t=in:st=0:d=1.0,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=2.2[mus_base]`,
    `[mus_base][vo_sc]sidechaincompress=threshold=0.03:ratio=3.5:attack=40:release=350:makeup=1[mus_ducked]`,
    `[vo_mix][mus_ducked]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[aout]`,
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
      `${bitrateKbps}k`,
      outMixPath,
    ],
    `audio-mix-${outMixPath}`
  )

  return Number(probeDecodedDurationSec(outMixPath).toFixed(1)) || Number(totalSec.toFixed(1))
}

/**
 * Master a raw silent screen capture with the English narrated + scored audio mix into
 * 1920x1080 MP4 (+faststart), VP9/Opus WebM, and a crisp WebP poster thumbnail.
 *
 * Video pacing strategy (guarantees audio NEVER cuts off in ANY language version):
 *  - Target video duration covers the longest localized audio track across all 7 languages (`videoTargetDurSec`).
 *  - Slows the screen capture down to as low as 70% speed (`0.70x` => `setpts=1.4286*PTS`) so viewers
 *    can comfortably read every studio UI step.
 *  - If 70% speed is still shorter than `videoTargetDurSec`, freezes cleanly on the final UI frame via
 *    `tpad=stop_mode=clone` so every language version completes its narration and musical outro cleanly.
 *  - Pads the baked-in English audio with clean silence past English's smooth outro fade when another
 *    language track runs longer.
 */
function masterScreenCaptureVideo(args: {
  chapter: LiveFeatureDemoChapter
  rawVideoPath: string
  enAudioMixPath: string
  videoTargetDurSec: number
  outMp4: string
  outWebm: string
  outPoster: string
}): number {
  const { chapter, rawVideoPath, enAudioMixPath, videoTargetDurSec, outMp4, outWebm, outPoster } = args
  const rawDur = probeDurationSec(rawVideoPath)
  if (rawDur <= 0.5) {
    throw new Error(`Could not read video duration for ${rawVideoPath}`)
  }

  const maxSlowPts = 1 / MIN_VIDEO_SPEED // 1.4286 (70% speed)
  const slowedAt70Dur = rawDur * maxSlowPts

  // Never speed up UI captures (> 100%). Slow smoothly to cover videoTargetDurSec up to 70% speed,
  // and freeze the last frame via tpad if 70% speed is still shorter than the longest language audio.
  const ptsScale = Math.min(maxSlowPts, Math.max(1.0, videoTargetDurSec / rawDur))
  const effectiveSpeedPct = Math.round((1 / ptsScale) * 100)
  const scaledDur = rawDur * ptsScale
  const finalTargetDur = Math.max(videoTargetDurSec, scaledDur)

  const filters: string[] = []
  if (ptsScale > 1.005) {
    filters.push(`setpts=${ptsScale.toFixed(4)}*PTS`)
  }
  const freezeSec = Math.max(0, finalTargetDur - scaledDur)
  if (freezeSec > 0.08) {
    filters.push(`tpad=stop_mode=clone:stop_duration=${(freezeSec + 0.5).toFixed(2)}`)
  } else {
    // Always add tiny 0.4s safety clone tail so -t never hits early video EOF
    filters.push('tpad=stop_mode=clone:stop_duration=0.40')
  }

  filters.push(
    'scale=1920:1080:force_original_aspect_ratio=decrease:flags=lanczos',
    'pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=#020617',
    'fps=30',
    'format=yuv420p'
  )

  const vf = filters.join(',')
  const targetDurStr = finalTargetDur.toFixed(2)

  console.log(
    `  Mastering MP4 (1080p30, raw ${rawDur.toFixed(1)}s @ ${effectiveSpeedPct}% speed` +
      `${freezeSec > 0.08 ? ` + ${freezeSec.toFixed(1)}s final-frame freeze` : ''} -> ${finalTargetDur.toFixed(1)}s, 70%-cap=${slowedAt70Dur.toFixed(1)}s)...`
  )
  runFfmpeg(
    [
      '-y',
      '-i',
      rawVideoPath,
      '-i',
      enAudioMixPath,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-vf',
      vf,
      '-af',
      `apad=whole_dur=${targetDurStr},atrim=0:${targetDurStr}`,
      '-t',
      targetDurStr,
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '21',
      '-maxrate',
      '5M',
      '-bufsize',
      '10M',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '144k',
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
      '32',
      '-row-mt',
      '1',
      '-cpu-used',
      '5',
      '-deadline',
      'good',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'libopus',
      '-b:a',
      '112k',
      outWebm,
    ],
    `webm-${chapter.id}`
  )

  const posterAt = Math.min(2.5, Math.max(0.5, finalTargetDur * 0.15))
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

  return Number(probeDurationSec(outMp4).toFixed(1)) || Number(finalTargetDur.toFixed(1))
}

function writeManifest(manifest: Record<LiveFeatureDemoId, LiveFeatureDemoMediaStatus>): void {
  const entries = LIVE_FEATURE_DEMOS.map((chapter) => {
    const status = manifest[chapter.id]
    const locEntries = status.localeDurationsSec
      ? `\n    localeDurationsSec: {\n` +
        LIVE_DEMO_DUB_LOCALE_IDS.map(
          (loc) => `      ${loc}: ${status.localeDurationsSec?.[loc] ?? status.durationSec},`
        ).join('\n') +
        `\n    },`
      : ''
    return `  '${chapter.id}': {
    hasAudioMix: ${status.hasAudioMix},
    hasVideo: ${status.hasVideo},
    hasPoster: ${status.hasPoster},
    hasMultilingualDubs: ${Boolean(status.hasMultilingualDubs)},
    durationSec: ${status.durationSec},${locEntries}${status.updatedAt ? `\n    updatedAt: '${status.updatedAt}',` : ''}
  },`
  }).join('\n')

  const fileContent = `/**
 * Auto-updated by \`scripts/produce-live-feature-demos.ts\`.
 *
 * Tracks which Live App Walkthrough chapters have produced:
 *  - \`hasAudioMix\`: Automated studio voiceover + ducked background score MP3
 *  - \`hasVideo\`: Real screen-capture MP4 + WebM mastered with the audio mix
 *  - \`hasPoster\`: Extracted crisp WebP poster frame from the real screen capture
 *  - \`hasMultilingualDubs\`: Localized audio mixes across all 7 landing dub locales
 *  - \`durationSec\`: Mastered video duration in seconds (covers all language versions)
 *  - \`localeDurationsSec\`: Exact audio mix duration in seconds per locale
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

  console.log(`\nSceneFlow Live Feature Demos Pipeline (70%-speed + freeze-frame + 7-locale audio)`)
  console.log(`  Raw captures folder: ${RAW_CAPTURES_DIR}`)
  console.log(`  Output folder:       ${OUT_DIR}`)
  console.log(
    `  Mode:                ${args.dryRun ? 'DRY RUN' : args.audioOnly ? 'AUDIO ONLY' : 'FULL (7-LOCALE AUDIO + VIDEO)'}\n`
  )

  if (args.dryRun) {
    for (const chapter of targets) {
      const raw = findRawCapture(chapter.rawCaptureStem)
      const voExists = existsSync(join(OUT_AUDIO_DIR, `${chapter.id}-vo.mp3`))
      const mixExists = existsSync(join(OUT_AUDIO_DIR, `${chapter.id}-mix.mp3`))
      const mp4Exists = existsSync(join(OUT_DIR, `${chapter.id}.mp4`))
      console.log(
        `  [${chapter.order}] ${chapter.id.padEnd(22)} | raw: ${raw ? 'FOUND' : 'missing'} | vo: ${voExists ? 'yes' : 'no'} | mix: ${mixExists ? 'yes' : 'no'} | mp4: ${mp4Exists ? 'yes' : 'no'}`
      )
    }
    return
  }

  const musicBed = ensureMusicBed(args.music)
  console.log(`  Background music bed: ${musicBed.path} (vol=${(args.musicVol * 100).toFixed(0)}%)\n`)

  const translationsCache = loadTranslationsCache()
  const nextManifest: Record<LiveFeatureDemoId, LiveFeatureDemoMediaStatus> = {
    ...LIVE_FEATURE_DEMOS_MANIFEST,
  }

  const localesToBuild: readonly LiveDemoDubLocaleId[] = args.enOnly
    ? ['en']
    : LIVE_DEMO_DUB_LOCALE_IDS

  for (const chapter of targets) {
    console.log(`━━━ [${chapter.order}/${LIVE_FEATURE_DEMOS.length}] ${chapter.id} — ${chapter.title}`)
    const outMp4 = join(OUT_DIR, `${chapter.id}.mp4`)
    const outWebm = join(OUT_DIR, `${chapter.id}.webm`)
    const outPoster = join(OUT_DIR, `${chapter.id}-poster.webp`)
    const enMixPath = join(OUT_AUDIO_DIR, `${chapter.id}-mix.mp3`)

    const localeDurationsSec: Partial<Record<LiveDemoDubLocaleId, number>> = {
      ...(nextManifest[chapter.id]?.localeDurationsSec ?? {}),
    }

    // Step 1 & 2: Synthesize VO & mix audio across all target locales in parallel (with timeout retry)
    await Promise.all(
      localesToBuild.map(async (locale) => {
        const suffix = locale === 'en' ? '' : `-${locale}`
        const voPath = join(OUT_AUDIO_DIR, `${chapter.id}${suffix}-vo.mp3`)
        const mixPath = join(OUT_AUDIO_DIR, `${chapter.id}${suffix}-mix.mp3`)

        if (args.forceAudio || !existsSync(voPath) || statSync(voPath).size < 10_000) {
          const scriptText = await getLocalizedScript(chapter, locale, translationsCache)
          console.log(
            `  [${chapter.id}:${locale}] Synthesizing studio voiceover (${VOICE_ID}, ${LOCALE_TTS_BCP47[locale]})...`
          )
          let mp3Buffer: Buffer | null = null
          let lastErr: unknown
          for (let attempt = 1; attempt <= 3; attempt++) {
            try {
              mp3Buffer = await synthesizeGeminiFlashMp3({
                text: scriptText,
                voiceId: VOICE_ID,
                languageCode: LOCALE_TTS_BCP47[locale],
                directorNotes: DIRECTOR_NOTES,
                timeoutMs: 120_000,
              })
              break
            } catch (err) {
              lastErr = err
              console.warn(
                `  [${chapter.id}:${locale}] TTS attempt ${attempt}/3 failed: ${err instanceof Error ? err.message : err}`
              )
              await new Promise((r) => setTimeout(r, 3000 * attempt))
            }
          }
          if (!mp3Buffer) throw lastErr
          writeFileSync(voPath, mp3Buffer)
          console.log(`    → Saved VO (${chapter.id}:${locale}): ${Math.round(mp3Buffer.length / 1024)} KB`)
        }

        const voDur = probeDecodedDurationSec(voPath)
        let mixDur = existsSync(mixPath) ? probeDecodedDurationSec(mixPath) : 0
        const mixLooksTruncated = mixDur < voDur + 1.5
        if (args.forceMix || !existsSync(mixPath) || mixDur <= 0.5 || mixLooksTruncated) {
          mixDur = buildNarratedAudioMix({
            voPath,
            musicPath: musicBed.path,
            outMixPath: mixPath,
            musicVol: args.musicVol,
            bitrateKbps: locale === 'en' ? 160 : 128,
          })
          console.log(`  [${chapter.id}:${locale}] Mixed audio -> ${mixDur.toFixed(1)}s (zero cutoff)`)
        } else {
          console.log(`  [${chapter.id}:${locale}] [cached] Mixed audio (${mixDur.toFixed(1)}s)`)
        }
        localeDurationsSec[locale] = Math.round(mixDur * 10) / 10
      })
    )

    const allDurs = Object.values(localeDurationsSec).filter(
      (n): n is number => typeof n === 'number' && n > 0
    )
    const maxAudioDurSec = Math.max(...allDurs, 10)
    const videoTargetDurSec = maxAudioDurSec + 0.6

    let hasVideo = existsSync(outMp4) && existsSync(outWebm)
    let hasPoster = existsSync(outPoster)
    let finalDuration = Math.ceil(videoTargetDurSec)

    // Step 3: Master 70%-speed (+ last-frame freeze if needed) video covering ALL language versions
    if (!args.audioOnly) {
      const rawCapture = findRawCapture(chapter.rawCaptureStem)
      if (!rawCapture) {
        console.log(
          `  [waiting] Drop silent capture at scripts/raw-feature-captures/${chapter.rawCaptureStem}.mp4`
        )
      } else if (args.forceVideo || !hasVideo || !hasPoster) {
        const masteredSec = masterScreenCaptureVideo({
          chapter,
          rawVideoPath: rawCapture,
          enAudioMixPath: enMixPath,
          videoTargetDurSec,
          outMp4,
          outWebm,
          outPoster,
        })
        hasVideo = true
        hasPoster = true
        finalDuration = Math.round(masteredSec)
        console.log(
          `  ✅ Mastered ${chapter.id} (video ${masteredSec.toFixed(1)}s >= max locale audio ${maxAudioDurSec.toFixed(1)}s)`
        )
      } else {
        console.log(`  [cached] Mastered video already built for ${chapter.id}`)
        finalDuration = Math.round(probeDurationSec(outMp4) || videoTargetDurSec)
      }
    }

    const allDubsPresent = NON_EN_LOCALES.every((loc) =>
      existsSync(join(OUT_AUDIO_DIR, `${chapter.id}-${loc}-mix.mp3`))
    )

    nextManifest[chapter.id] = {
      hasAudioMix: existsSync(enMixPath),
      hasVideo,
      hasPoster,
      hasMultilingualDubs: allDubsPresent,
      durationSec: finalDuration,
      localeDurationsSec,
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
