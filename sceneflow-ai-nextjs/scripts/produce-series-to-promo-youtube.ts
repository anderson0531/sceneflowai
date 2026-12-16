#!/usr/bin/env npx tsx
/**
 * Automated 7-Language YouTube Multi-Language Audio (MLA) Master & Upload Pack Producer:
 *   Series Concept ("The Meridian Protocol") -> Broadcast Promo Master Walkthrough
 *
 * Consumes raw 1080p30 captures from `tmp/series-to-promo-walkthrough/raw/` +
 * `promo-master.mp4`, translates & synthesizes studio voiceovers across 7 languages
 * (`en, es, pt, hi, zh, ar, th`), computes a single zero-drift unified chapter timeline,
 * masters ONE 1920x1080 H.264 YouTube Master MP4 (English audio + ducked score + uncut
 * full-volume Promo Master segments), renders 6 time-locked alternate `.m4a` MLA audio
 * tracks, generates 7 time-synced `.srt` caption files, and builds a ready-to-upload
 * YouTube Studio MLA pack in `content/youtube-series-to-promo-walkthrough/`.
 *
 * Usage:
 *   npx tsx scripts/produce-series-to-promo-youtube.ts
 *   npx tsx scripts/produce-series-to-promo-youtube.ts --audio-only
 *   npx tsx scripts/produce-series-to-promo-youtube.ts --locales en,es,pt
 *   npx tsx scripts/produce-series-to-promo-youtube.ts --force-audio --force-video
 */

import * as dotenv from 'dotenv'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ffmpegStatic from 'ffmpeg-static'
import sharp from 'sharp'
import {
  buildChapterSrtCues,
  buildUnifiedMlaTimeline,
  buildYoutubeDescription,
  computeLocaleTempoRatio,
  formatYoutubeChapterTimestamp,
  renderSrtDocument,
  renderVttDocument,
  WALKTHROUGH_CHAPTERS,
  WALKTHROUGH_LOCALE_META,
  WALKTHROUGH_MLA_LOCALES,
  WALKTHROUGH_SERIES_CONCEPT,
  WALKTHROUGH_YOUTUBE_BASE_META,
  type ChapterTimelineSlot,
  type WalkthroughChapterSpec,
  type WalkthroughMlaLocaleId,
  type WalkthroughRoomTag,
} from '../src/config/walkthrough/seriesToPromoWalkthrough'
import { synthesizeGeminiFlashMp3 } from '../src/lib/tts/geminiFlashTts'
import { translateWithVertexAI } from '../src/lib/vertexai/translate'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

dotenv.config({ path: join(ROOT, '.env.local') })
dotenv.config({ path: join(ROOT, '.env.vercel.local') })

const FFMPEG = ffmpegStatic && existsSync(ffmpegStatic) ? ffmpegStatic : 'ffmpeg'
const WORK_DIR = join(ROOT, 'tmp', 'series-to-promo-walkthrough')
const RAW_DIR = join(WORK_DIR, 'raw')
const VO_DIR = join(WORK_DIR, 'vo')
const SEG_DIR = join(WORK_DIR, 'segments')
const OVERLAY_DIR = join(WORK_DIR, 'overlays')
const TRANSLATIONS_CACHE_PATH = join(WORK_DIR, 'translations.json')

const OUT_DIR = join(ROOT, 'content', 'youtube-series-to-promo-walkthrough')
const OUT_MLA_DIR = join(OUT_DIR, 'mla-audio')
const OUT_CAPTIONS_DIR = join(OUT_DIR, 'captions')
const OUT_META_DIR = join(OUT_DIR, 'metadata')

const DEFAULT_MUSIC_BEDS = [
  join(ROOT, 'tmp', 'customer-portal-build', 'music.mp3'),
  join(ROOT, 'tmp', 'video-services-build', 'training', 'music.mp3'),
]

const DIRECTOR_NOTES =
  'Confident, warm, grounded film producer giving an authentic live studio walkthrough. Crisp diction, natural pacing with brief pauses between ideas, authoritative yet approachable, zero sales hype.'

const MIN_VIDEO_SPEED = 0.65
const LEAD_IN_SEC = 0.5
const POST_NARRATION_LAG_SEC = 5.0

interface TranslationsStore {
  chapters: Record<string, Record<string, string>>
  youtubeMeta: Record<
    string,
    {
      title?: string
      descriptionIntro?: string
      chapterTitles?: Record<string, string>
    }
  >
}

function parseArgs(argv: string[]) {
  const get = (flag: string) => {
    const idx = argv.indexOf(flag)
    return idx >= 0 ? argv[idx + 1] : undefined
  }
  const has = (flag: string) => argv.includes(flag)

  const rawLocales = get('--locales')
  const locales: WalkthroughMlaLocaleId[] = rawLocales
    ? (rawLocales
        .split(',')
        .map((s) => s.trim())
        .filter((s): s is WalkthroughMlaLocaleId =>
          (WALKTHROUGH_MLA_LOCALES as readonly string[]).includes(s)
        ))
    : [...WALKTHROUGH_MLA_LOCALES]

  if (!locales.includes('en')) {
    locales.unshift('en')
  }

  return {
    locales,
    musicPath: get('--music'),
    musicVol: Number(get('--music-vol') ?? '0.14'),
    customEnVoDir: get('--custom-en-vo'),
    audioOnly: has('--audio-only'),
    forceAudio: has('--force-audio'),
    forceVideo: has('--force-video'),
  }
}

function runFfmpeg(args: string[], label: string): void {
  const res = spawnSync(FFMPEG, args, { stdio: 'pipe', encoding: 'utf8' })
  if (res.status !== 0) {
    console.error(`[ffmpeg:${label}] failed (exit ${res.status}):\n${res.stderr?.slice(-1800)}`)
    throw new Error(`ffmpeg failed during ${label}`)
  }
}

function probeDurationSec(filePath: string): number {
  const res = spawnSync(FFMPEG, ['-i', filePath], { encoding: 'utf8' })
  const stderr = res.stderr || ''
  const match = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/)
  if (!match) return 0
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
}

function probeDecodedDurationSec(filePath: string): number {
  const res = spawnSync(FFMPEG, ['-i', filePath, '-f', 'null', '-'], { encoding: 'utf8' })
  const stderr = res.stderr || ''
  const matches = stderr.match(/time=(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/g)
  if (matches && matches.length > 0) {
    const last = matches[matches.length - 1]
    const m = last.match(/time=(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/)
    if (m) {
      const val = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
      if (val > 0.3) return val
    }
  }
  return probeDurationSec(filePath)
}

function hasAudioStream(filePath: string): boolean {
  const res = spawnSync(FFMPEG, ['-i', filePath], { encoding: 'utf8' })
  return /Stream #\d+:\d+.*Audio:/.test(res.stderr || '')
}

function resolveMusicBed(customPath?: string): string {
  if (customPath) {
    const resolved = resolve(customPath)
    if (!existsSync(resolved)) throw new Error(`Custom music bed not found: ${resolved}`)
    return resolved
  }
  for (const candidate of DEFAULT_MUSIC_BEDS) {
    if (existsSync(candidate) && statSync(candidate).size > 50_000) {
      return candidate
    }
  }
  const synthPath = join(WORK_DIR, '_ambient-bed.wav')
  if (!existsSync(synthPath)) {
    mkdirSync(WORK_DIR, { recursive: true })
    const expr =
      '0.15*sin(2*PI*130.81*t)+0.11*sin(2*PI*196.00*t)+0.08*sin(2*PI*246.94*t)+0.06*sin(2*PI*293.66*t)*(0.85+0.15*sin(2*PI*0.12*t))'
    runFfmpeg(
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `aevalsrc=${expr}:s=48000:d=120`,
        '-af',
        'lowpass=f=900,stereotools=mlev=0.9,afade=t=in:st=0:d=2,afade=t=out:st=117:d=3',
        '-c:a',
        'pcm_s16le',
        synthPath,
      ],
      'synth-ambient-bed'
    )
  }
  return synthPath
}

function loadTranslations(): TranslationsStore {
  if (existsSync(TRANSLATIONS_CACHE_PATH)) {
    try {
      const parsed = JSON.parse(readFileSync(TRANSLATIONS_CACHE_PATH, 'utf8')) as TranslationsStore
      return {
        chapters: parsed.chapters || {},
        youtubeMeta: parsed.youtubeMeta || {},
      }
    } catch {
      // Fresh cache
    }
  }
  return { chapters: {}, youtubeMeta: {} }
}

function saveTranslations(store: TranslationsStore): void {
  mkdirSync(dirname(TRANSLATIONS_CACHE_PATH), { recursive: true })
  writeFileSync(TRANSLATIONS_CACHE_PATH, JSON.stringify(store, null, 2), 'utf8')
}

async function translateCached(
  text: string,
  targetLocale: WalkthroughMlaLocaleId
): Promise<string> {
  if (targetLocale === 'en') return text
  const res = await translateWithVertexAI({
    text,
    sourceLanguage: 'en',
    targetLanguage: targetLocale,
  })
  const cleaned = res.translatedText.replace(/[*_`#]+/g, '').trim()
  if (!cleaned) {
    throw new Error(`Empty translation returned for locale=${targetLocale}`)
  }
  return cleaned
}

async function getChapterNarrationText(
  chapter: WalkthroughChapterSpec,
  locale: WalkthroughMlaLocaleId,
  store: TranslationsStore
): Promise<string> {
  if (locale === 'en') return chapter.narrationScript
  if (!store.chapters[chapter.id]) store.chapters[chapter.id] = {}
  if (store.chapters[chapter.id][locale]?.trim().length > 15) {
    return store.chapters[chapter.id][locale]
  }
  console.log(`  Translating [${chapter.id}] -> ${locale}...`)
  const translated = await translateCached(chapter.narrationScript, locale)
  store.chapters[chapter.id][locale] = translated
  saveTranslations(store)
  return translated
}

async function ensureLocalizedYoutubeMeta(
  locale: WalkthroughMlaLocaleId,
  store: TranslationsStore
): Promise<{
  title: string
  descriptionIntro: string
  chapterTitles: Record<string, string>
}> {
  if (locale === 'en') {
    const chapterTitles: Record<string, string> = {}
    for (const ch of WALKTHROUGH_CHAPTERS) chapterTitles[ch.id] = ch.youtubeChapterTitle
    return {
      title: WALKTHROUGH_YOUTUBE_BASE_META.title,
      descriptionIntro: WALKTHROUGH_YOUTUBE_BASE_META.descriptionIntro,
      chapterTitles,
    }
  }

  if (!store.youtubeMeta[locale]) store.youtubeMeta[locale] = { chapterTitles: {} }
  const entry = store.youtubeMeta[locale]
  if (!entry.chapterTitles) entry.chapterTitles = {}

  if (!entry.title) {
    entry.title = await translateCached(WALKTHROUGH_YOUTUBE_BASE_META.title, locale)
    saveTranslations(store)
  }
  if (!entry.descriptionIntro) {
    entry.descriptionIntro = await translateCached(
      WALKTHROUGH_YOUTUBE_BASE_META.descriptionIntro,
      locale
    )
    saveTranslations(store)
  }
  for (const ch of WALKTHROUGH_CHAPTERS) {
    if (!entry.chapterTitles[ch.id]) {
      entry.chapterTitles[ch.id] = await translateCached(ch.youtubeChapterTitle, locale)
      saveTranslations(store)
    }
  }

  return {
    title: entry.title,
    descriptionIntro: entry.descriptionIntro,
    chapterTitles: entry.chapterTitles,
  }
}

async function ensureChapterVoiceover(args: {
  chapter: WalkthroughChapterSpec
  locale: WalkthroughMlaLocaleId
  text: string
  forceAudio: boolean
  customEnVoDir?: string
}): Promise<string> {
  const { chapter, locale, text, forceAudio, customEnVoDir } = args

  if (locale === 'en' && customEnVoDir) {
    for (const ext of ['.wav', '.mp3', '.m4a']) {
      const customCandidate = join(resolve(customEnVoDir), `${chapter.id}${ext}`)
      if (existsSync(customCandidate) && statSync(customCandidate).size > 2000) {
        return customCandidate
      }
    }
  }

  const localeDir = join(VO_DIR, locale)
  mkdirSync(localeDir, { recursive: true })
  const outMp3 = join(localeDir, `${chapter.id}.mp3`)

  if (!forceAudio && existsSync(outMp3) && statSync(outMp3).size > 4000) {
    return outMp3
  }

  const meta = WALKTHROUGH_LOCALE_META[locale]
  console.log(`  Synthesizing VO [${chapter.id}] (${locale} · ${meta.geminiVoiceId})...`)
  const audioBuffer = await synthesizeGeminiFlashMp3({
    text,
    voiceId: meta.geminiVoiceId,
    languageCode: meta.bcp47,
    directorNotes: DIRECTOR_NOTES,
  })
  writeFileSync(outMp3, audioBuffer)
  return outMp3
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function roomAccentHex(room: WalkthroughRoomTag): { stroke: string; pill: string; badge: string } {
  switch (room) {
    case 'series':
      return { stroke: '#f59e0b', pill: 'rgba(245, 158, 11, 0.20)', badge: 'SERIES ROOM' }
    case 'blueprint':
      return { stroke: '#22d3ee', pill: 'rgba(34, 211, 238, 0.20)', badge: 'BLUEPRINT ROOM' }
    case 'production':
      return { stroke: '#818cf8', pill: 'rgba(129, 140, 248, 0.22)', badge: 'PRODUCTION STAGE' }
    case 'promo':
      return { stroke: '#e879f9', pill: 'rgba(232, 121, 249, 0.20)', badge: 'PROMO BUILDER' }
    case 'finale':
      return { stroke: '#34d399', pill: 'rgba(52, 211, 153, 0.20)', badge: 'PROMO MASTER' }
    default:
      return { stroke: '#22d3ee', pill: 'rgba(34, 211, 238, 0.20)', badge: 'WALKTHROUGH' }
  }
}

async function ensureLowerThirdPng(chapter: WalkthroughChapterSpec): Promise<string> {
  mkdirSync(OVERLAY_DIR, { recursive: true })
  const outPng = join(OVERLAY_DIR, `${chapter.id}-lower-third.png`)
  const accent = roomAccentHex(chapter.room)
  const stepLabel = `${String(chapter.order).padStart(2, '0')} · ${accent.badge}`

  const svg = `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="130%">
      <feDropShadow dx="0" dy="8" stdDeviation="14" flood-color="#000000" flood-opacity="0.55" />
    </filter>
  </defs>
  <g filter="url(#shadow)">
    <rect x="64" y="902" width="880" height="118" rx="18" fill="#020617" fill-opacity="0.90" stroke="${accent.stroke}" stroke-opacity="0.65" stroke-width="2" />
    <rect x="64" y="902" width="8" height="118" rx="4" fill="${accent.stroke}" />
    <rect x="92" y="918" width="210" height="26" rx="13" fill="${accent.pill}" stroke="${accent.stroke}" stroke-opacity="0.5" stroke-width="1" />
    <text x="108" y="936" fill="${accent.stroke}" font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif" font-size="13" font-weight="700" letter-spacing="1.2">${escapeXml(stepLabel)}</text>
    <text x="92" y="974" fill="#F8FAFC" font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif" font-size="28" font-weight="700">${escapeXml(chapter.lowerThirdTitle)}</text>
    <text x="92" y="1003" fill="#94A3B8" font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif" font-size="17" font-weight="500">${escapeXml(chapter.lowerThirdSubtitle)}</text>
  </g>
</svg>`

  await sharp(Buffer.from(svg)).png().toFile(outPng)
  return outPng
}

async function ensureOutroCardPng(): Promise<string> {
  mkdirSync(OVERLAY_DIR, { recursive: true })
  const outPng = join(OVERLAY_DIR, 'outro-endcard-1080p.png')
  const svg = `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#020617" />
      <stop offset="55%" stop-color="#0f172a" />
      <stop offset="100%" stop-color="#082f49" />
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#22d3ee" />
      <stop offset="50%" stop-color="#818cf8" />
      <stop offset="100%" stop-color="#e879f9" />
    </linearGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#bg)" />
  <rect x="160" y="180" width="1600" height="720" rx="32" fill="#020617" fill-opacity="0.72" stroke="#1e293b" stroke-width="2" />
  <rect x="760" y="255" width="400" height="44" rx="22" fill="#083344" stroke="#22d3ee" stroke-opacity="0.6" stroke-width="1.5" />
  <text x="960" y="283" text-anchor="middle" fill="#67e8f9" font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif" font-size="18" font-weight="700" letter-spacing="2">SCENEFLOW AI STUDIO</text>
  <text x="960" y="420" text-anchor="middle" fill="#F8FAFC" font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif" font-size="66" font-weight="800">From Series Concept to Promo Master</text>
  <text x="960" y="492" text-anchor="middle" fill="#94A3B8" font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif" font-size="28" font-weight="500">Series Room · Blueprint Room · Production Stage · Promo Builder</text>
  <rect x="660" y="575" width="600" height="84" rx="42" fill="url(#accent)" />
  <text x="960" y="628" text-anchor="middle" fill="#020617" font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif" font-size="34" font-weight="800">sceneflowai.studio</text>
  <text x="960" y="750" text-anchor="middle" fill="#CBD5E1" font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif" font-size="22" font-weight="500">Switch YouTube Audio Track for 7 Languages: EN · ES · PT · HI · ZH · AR · TH</text>
</svg>`
  await sharp(Buffer.from(svg)).png().toFile(outPng)
  return outPng
}

/**
 * Builds a single exact-duration 48kHz stereo WAV audio track for one chapter slot & locale.
 * Preserves 100% original cinema audio during uncut Promo segments and applies sidechain-ducked
 * background music under spoken narration with zero FFmpeg buffer truncation.
 */
function buildChapterAudioWav(args: {
  slot: ChapterTimelineSlot
  voPath: string
  tempoRatio: number
  promoMasterPath: string | null
  musicPath: string
  musicVol: number
  outWavPath: string
}): void {
  const { slot, voPath, tempoRatio, promoMasterPath, musicPath, musicVol, outWavPath } = args
  mkdirSync(dirname(outWavPath), { recursive: true })

  const narrWav = outWavPath.replace(/\.wav$/, '.narr.wav')
  const narrDur = slot.narrationSegmentSec
  const fadeOutStart = Math.max(0.5, narrDur - 2.2)
  const tempoChain =
    tempoRatio > 1.008 ? `atempo=${Math.min(1.65, tempoRatio).toFixed(4)},asetpts=PTS-STARTPTS,` : ''

  // Pad delayed VO stream BEFORE asplit=2 to guarantee zero truncation across all 7 languages.
  // Music swells gently during the exact 5.0s post-narration lag and fades smoothly into the next chapter.
  const filterComplex = [
    `[0:a]aresample=48000,aformat=channel_layouts=stereo,${tempoChain}adelay=${Math.round(LEAD_IN_SEC * 1000)}|${Math.round(LEAD_IN_SEC * 1000)},asetpts=PTS-STARTPTS,volume=1.35,apad=whole_dur=${narrDur.toFixed(3)},atrim=duration=${narrDur.toFixed(3)},asetpts=PTS-STARTPTS,asplit=2[vo_mix][vo_sc]`,
    `[1:a]aresample=48000,aformat=channel_layouts=stereo,atrim=duration=${narrDur.toFixed(3)},asetpts=PTS-STARTPTS,volume=${musicVol.toFixed(3)},afade=t=in:st=0:d=0.8,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=2.2[mus_base]`,
    `[mus_base][vo_sc]sidechaincompress=threshold=0.03:ratio=3.5:attack=40:release=350:makeup=1[mus_ducked]`,
    `[vo_mix][mus_ducked]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95,apad=whole_dur=${narrDur.toFixed(3)},atrim=duration=${narrDur.toFixed(3)},asetpts=PTS-STARTPTS[aout]`,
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
      narrDur.toFixed(3),
      '-ar',
      '48000',
      '-ac',
      '2',
      '-c:a',
      'pcm_s16le',
      slot.promoSegmentSec > 0 ? narrWav : outWavPath,
    ],
    `audio-narr-${slot.id}`
  )

  if (slot.promoSegmentSec <= 0) {
    return
  }

  // Extract uncut full-volume Promo Master audio (or clean ambient music if silent) for Part A
  const promoWav = outWavPath.replace(/\.wav$/, '.promo.wav')
  const promoDurStr = slot.promoSegmentSec.toFixed(3)
  if (promoMasterPath && existsSync(promoMasterPath) && hasAudioStream(promoMasterPath)) {
    runFfmpeg(
      [
        '-y',
        '-i',
        promoMasterPath,
        '-t',
        promoDurStr,
        '-af',
        `aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${promoDurStr},atrim=0:${promoDurStr},afade=t=out:st=${Math.max(0.2, slot.promoSegmentSec - 0.35).toFixed(3)}:d=0.35`,
        '-ar',
        '48000',
        '-ac',
        '2',
        '-c:a',
        'pcm_s16le',
        promoWav,
      ],
      `audio-promo-${slot.id}`
    )
  } else {
    runFfmpeg(
      [
        '-y',
        '-stream_loop',
        '-1',
        '-i',
        musicPath,
        '-t',
        promoDurStr,
        '-af',
        `aresample=48000,aformat=channel_layouts=stereo,volume=0.45,afade=t=in:st=0:d=0.5,afade=t=out:st=${Math.max(0.2, slot.promoSegmentSec - 0.5).toFixed(3)}:d=0.5`,
        '-ar',
        '48000',
        '-ac',
        '2',
        '-c:a',
        'pcm_s16le',
        promoWav,
      ],
      `audio-promo-fallback-${slot.id}`
    )
  }

  // Concatenate Part A (uncut promo audio) + Part B (narrated segment) cleanly
  runFfmpeg(
    [
      '-y',
      '-i',
      promoWav,
      '-i',
      narrWav,
      '-filter_complex',
      `[0:a][1:a]concat=n=2:v=0:a=1[aout]`,
      '-map',
      '[aout]',
      '-t',
      slot.durationSec.toFixed(3),
      '-ar',
      '48000',
      '-ac',
      '2',
      '-c:a',
      'pcm_s16le',
      outWavPath,
    ],
    `audio-concat-${slot.id}`
  )
}

/**
 * Builds one exact-duration 1920x1080 30fps silent H.264 video segment matching `slot.durationSec`.
 */
async function buildChapterVideoSegment(args: {
  chapter: WalkthroughChapterSpec
  slot: ChapterTimelineSlot
  rawVideoPath: string | null
  promoMasterPath: string | null
  outVideoPath: string
}): Promise<void> {
  const { chapter, slot, rawVideoPath, promoMasterPath, outVideoPath } = args
  mkdirSync(dirname(outVideoPath), { recursive: true })

  const overlayPng = await ensureLowerThirdPng(chapter)

  const renderPacedScreenCapture = (inPath: string, targetSec: number, destPath: string) => {
    const rawDur = Math.max(1, probeDurationSec(inPath))
    const maxSlowPts = 1 / MIN_VIDEO_SPEED
    const ptsScale = Math.min(maxSlowPts, Math.max(1.0, targetSec / rawDur))
    const scaledDur = rawDur * ptsScale
    const freezeSec = Math.max(0, targetSec - scaledDur)

    const vFilters: string[] = []
    if (ptsScale > 1.005) vFilters.push(`setpts=${ptsScale.toFixed(4)}*PTS`)
    vFilters.push(`tpad=stop_mode=clone:stop_duration=${(freezeSec + 0.5).toFixed(2)}`)
    vFilters.push(
      'scale=1920:1080:force_original_aspect_ratio=decrease:flags=lanczos',
      'pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=#020617',
      'fps=30',
      'format=yuv420p'
    )

    // Overlay sleek lower-third chapter card during 0.4s..4.2s
    const filterComplex = [
      `[0:v]${vFilters.join(',')}[base]`,
      `[1:v]format=rgba,fade=t=in:st=0.35:d=0.35:alpha=1,fade=t=out:st=4.0:d=0.45:alpha=1[ov]`,
      `[base][ov]overlay=0:0:enable='between(t,0.35,4.50)',format=yuv420p[vout]`,
    ].join(';')

    runFfmpeg(
      [
        '-y',
        '-i',
        inPath,
        '-loop',
        '1',
        '-t',
        '5',
        '-i',
        overlayPng,
        '-filter_complex',
        filterComplex,
        '-map',
        '[vout]',
        '-an',
        '-t',
        targetSec.toFixed(3),
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '18',
        '-r',
        '30',
        '-pix_fmt',
        'yuv420p',
        destPath,
      ],
      `video-screen-${chapter.id}`
    )
  }

  if (slot.kind === 'screen-capture') {
    if (!rawVideoPath || !existsSync(rawVideoPath)) {
      throw new Error(`Missing raw screen capture for ${chapter.id}: ${rawVideoPath}`)
    }
    renderPacedScreenCapture(rawVideoPath, slot.durationSec, outVideoPath)
    return
  }

  // Promo-Tease (Chapter 01) or Promo-Finale (Chapter 11): Part A (Promo Master) + Part B (UI or End Card)
  const partA = outVideoPath.replace(/\.mp4$/, '.partA.mp4')
  const partB = outVideoPath.replace(/\.mp4$/, '.partB.mp4')

  if (promoMasterPath && existsSync(promoMasterPath)) {
    runFfmpeg(
      [
        '-y',
        '-i',
        promoMasterPath,
        '-vf',
        `scale=1920:1080:force_original_aspect_ratio=decrease:flags=lanczos,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=#020617,tpad=stop_mode=clone:stop_duration=${Math.ceil(slot.promoSegmentSec + 2).toFixed(1)},fps=30,format=yuv420p`,
        '-t',
        slot.promoSegmentSec.toFixed(3),
        '-an',
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '18',
        '-r',
        '30',
        '-pix_fmt',
        'yuv420p',
        partA,
      ],
      `video-promo-partA-${chapter.id}`
    )
  } else {
    // Graceful title slate if promo-master.mp4 has not been generated yet
    const outroPng = await ensureOutroCardPng()
    runFfmpeg(
      [
        '-y',
        '-loop',
        '1',
        '-i',
        outroPng,
        '-t',
        slot.promoSegmentSec.toFixed(3),
        '-vf',
        'fps=30,format=yuv420p',
        '-an',
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '18',
        '-r',
        '30',
        '-pix_fmt',
        'yuv420p',
        partA,
      ],
      `video-promo-fallback-${chapter.id}`
    )
  }

  if (slot.kind === 'promo-tease' && rawVideoPath && existsSync(rawVideoPath)) {
    renderPacedScreenCapture(rawVideoPath, slot.narrationSegmentSec, partB)
  } else {
    const endCardPng = await ensureOutroCardPng()
    runFfmpeg(
      [
        '-y',
        '-loop',
        '1',
        '-i',
        endCardPng,
        '-t',
        slot.narrationSegmentSec.toFixed(3),
        '-vf',
        'fade=t=in:st=0:d=0.45,fps=30,format=yuv420p',
        '-an',
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '18',
        '-r',
        '30',
        '-pix_fmt',
        'yuv420p',
        partB,
      ],
      `video-outro-${chapter.id}`
    )
  }

  const concatList = outVideoPath.replace(/\.mp4$/, '.concat.txt')
  writeFileSync(concatList, `file '${partA}'\nfile '${partB}'\n`, 'utf8')
  runFfmpeg(
    [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatList,
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      outVideoPath,
    ],
    `video-join-${chapter.id}`
  )
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function writeYoutubeUploadHtml(
  bundles: Array<{
    locale: WalkthroughMlaLocaleId
    title: string
    description: string
    tags: readonly string[]
    audioFile: string
    srtFile: string
    audioDurationSec: number
  }>,
  masterDurationSec: number
): void {
  const cards = bundles
    .map((b) => {
      const meta = WALKTHROUGH_LOCALE_META[b.locale]
      const isPrimary = b.locale === 'en'
      const driftMs = Math.round(Math.abs(b.audioDurationSec - masterDurationSec) * 1000)
      return `
<section class="card" id="loc-${b.locale}">
  <div class="row">
    <h2>${meta.nativeLabel} (${b.locale.toUpperCase()} — ${meta.youtubeLanguageName}) ${isPrimary ? '<span class="badge primary">PRIMARY MASTER</span>' : '<span class="badge mla">YOUTUBE MLA AUDIO TRACK</span>'}</h2>
    <span class="sync">Duration: ${b.audioDurationSec.toFixed(2)}s (sync Δ ${driftMs}ms)</span>
  </div>
  <p class="files">
    ${isPrimary ? `<strong>Master Video:</strong> <code>master-en-1080p.mp4</code> · ` : `<strong>MLA Audio Track:</strong> <code>mla-audio/${b.audioFile}</code> · `}
    <strong>Captions:</strong> <code>captions/${b.srtFile}</code>
  </p>
  <label>Title <button type="button" onclick="copyField('t-${b.locale}')">Copy</button></label>
  <textarea id="t-${b.locale}" rows="2" readonly>${escapeHtml(b.title)}</textarea>
  <label>Description + Chapters <button type="button" onclick="copyField('d-${b.locale}')">Copy</button></label>
  <textarea id="d-${b.locale}" rows="14" readonly>${escapeHtml(b.description)}</textarea>
  <label>Tags <button type="button" onclick="copyField('g-${b.locale}')">Copy</button></label>
  <textarea id="g-${b.locale}" rows="2" readonly>${escapeHtml(b.tags.join(', '))}</textarea>
</section>`
    })
    .join('\n')

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SceneFlow AI Walkthrough — YouTube Multi-Language Audio Upload Pack</title>
  <style>
    body { font-family: Inter, system-ui, sans-serif; background: #020617; color: #e2e8f0; max-width: 980px; margin: 2rem auto; padding: 0 1.25rem; line-height: 1.5; }
    h1 { color: #f8fafc; font-size: 1.75rem; margin-bottom: 0.25rem; }
    .sub { color: #94a3b8; margin-top: 0; }
    .checklist { background: #0f172a; border: 1px solid #1e293b; border-radius: 12px; padding: 1rem 1.25rem; margin: 1.25rem 0 2rem; }
    .card { background: #0f172a; border: 1px solid #1e293b; border-radius: 12px; padding: 1.25rem; margin-bottom: 1.25rem; }
    .row { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
    h2 { margin: 0; font-size: 1.1rem; color: #f8fafc; }
    .badge { font-size: 0.7rem; padding: 0.2rem 0.55rem; border-radius: 999px; margin-left: 0.5rem; vertical-align: middle; }
    .badge.primary { background: rgba(34,211,238,0.18); color: #67e8f9; border: 1px solid rgba(34,211,238,0.4); }
    .badge.mla { background: rgba(129,140,248,0.18); color: #c7d2fe; border: 1px solid rgba(129,140,248,0.4); }
    .sync { font-size: 0.8rem; color: #34d399; font-weight: 600; }
    .files { font-size: 0.85rem; color: #cbd5e1; margin: 0.6rem 0 0.9rem; }
    code { background: #1e293b; padding: 0.15rem 0.4rem; border-radius: 4px; color: #67e8f9; }
    label { display: flex; justify-content: space-between; font-size: 0.8rem; color: #94a3b8; margin: 0.65rem 0 0.25rem; }
    textarea { width: 100%; box-sizing: border-box; background: #020617; color: #f1f5f9; border: 1px solid #334155; border-radius: 8px; padding: 0.6rem; font: 13px/1.45 ui-monospace, SFMono-Regular, monospace; }
    button { background: #0891b2; color: white; border: none; border-radius: 6px; padding: 0.25rem 0.75rem; font-size: 0.75rem; font-weight: 600; cursor: pointer; }
    button:hover { background: #06b6d4; }
  </style>
</head>
<body>
  <h1>SceneFlow AI Walkthrough — YouTube Multi-Language Audio (MLA) Pack</h1>
  <p class="sub">Example Series: <strong>${escapeHtml(WALKTHROUGH_SERIES_CONCEPT.title)}</strong> · Master Length: <strong>${formatYoutubeChapterTimestamp(masterDurationSec)}</strong> (${masterDurationSec.toFixed(2)}s)</p>
  <div class="checklist">
    <strong>YouTube Studio Multi-Language Audio Upload Checklist:</strong>
    <ol>
      <li>Upload <code>master-en-1080p.mp4</code> in YouTube Studio, paste English Title, Description (includes auto-synced Chapters), and Tags.</li>
      <li>Open <strong>Languages</strong> (formerly Subtitles) in YouTube Studio for the uploaded video.</li>
      <li>Upload English captions: <code>captions/walkthrough-en.srt</code>.</li>
      <li>For each additional language (<code>ES, PT, HI, ZH, AR, TH</code>): click <strong>Add Language</strong> → upload <strong>Audio track</strong> (<code>mla-audio/walkthrough-{lang}.m4a</code>), upload <strong>Subtitles</strong> (<code>captions/walkthrough-{lang}.srt</code>), and paste the localized <strong>Title &amp; Description</strong> below.</li>
    </ol>
  </div>
  ${cards}
  <script>
    function copyField(id) {
      const el = document.getElementById(id);
      el.select();
      navigator.clipboard.writeText(el.value);
    }
  </script>
</body>
</html>`

  writeFileSync(join(OUT_DIR, 'youtube-upload-pack.html'), html, 'utf8')
}

async function run(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  mkdirSync(WORK_DIR, { recursive: true })
  mkdirSync(SEG_DIR, { recursive: true })
  mkdirSync(OUT_MLA_DIR, { recursive: true })
  mkdirSync(OUT_CAPTIONS_DIR, { recursive: true })
  mkdirSync(OUT_META_DIR, { recursive: true })

  const musicPath = resolveMusicBed(args.musicPath)
  const promoMasterPath = existsSync(join(RAW_DIR, 'promo-master.mp4'))
    ? join(RAW_DIR, 'promo-master.mp4')
    : null
  const promoMasterDur = promoMasterPath ? Math.max(8, probeDurationSec(promoMasterPath)) : 35

  console.log(`\n🎙  SceneFlow Walkthrough MLA Producer`)
  console.log(`   Locales:      ${args.locales.join(', ')}`)
  console.log(`   Music bed:    ${musicPath}`)
  console.log(`   Promo master: ${promoMasterPath ? `${promoMasterPath} (${promoMasterDur.toFixed(1)}s)` : 'not yet downloaded (using 35s placeholder duration)'}`)

  // ── STAGE 1: Translations + 7-Language Studio Voiceover Synthesis ──
  const translations = loadTranslations()
  const voPaths: Record<string, Partial<Record<WalkthroughMlaLocaleId, string>>> = {}
  const voDurations: Record<string, Partial<Record<WalkthroughMlaLocaleId, number>>> = {}
  const localizedTexts: Record<string, Partial<Record<WalkthroughMlaLocaleId, string>>> = {}

  for (const ch of WALKTHROUGH_CHAPTERS) {
    voPaths[ch.id] = {}
    voDurations[ch.id] = {}
    localizedTexts[ch.id] = {}
    for (const locale of args.locales) {
      const text = await getChapterNarrationText(ch, locale, translations)
      localizedTexts[ch.id][locale] = text
      const voPath = await ensureChapterVoiceover({
        chapter: ch,
        locale,
        text,
        forceAudio: args.forceAudio,
        customEnVoDir: args.customEnVoDir,
      })
      const dur = probeDecodedDurationSec(voPath)
      voPaths[ch.id][locale] = voPath
      voDurations[ch.id][locale] = dur
    }
  }

  // Probe raw screen capture durations if present
  const rawVideoDurs: Record<string, number> = {}
  for (const ch of WALKTHROUGH_CHAPTERS) {
    const rawPath = join(RAW_DIR, `${ch.id}.mp4`)
    if (existsSync(rawPath) && statSync(rawPath).size > 10_000) {
      rawVideoDurs[ch.id] = probeDurationSec(rawPath)
    }
  }

  // ── STAGE 2: Unified Zero-Drift MLA Timeline (English-Anchored + 5.0s Breather) ──
  const { slots, totalDurationSec } = buildUnifiedMlaTimeline({
    chapters: WALKTHROUGH_CHAPTERS,
    voDurationsByChapter: voDurations,
    rawVideoDurationsByChapter: rawVideoDurs,
    promoMasterDurationSec: promoMasterDur,
    leadInSec: LEAD_IN_SEC,
    postNarrationLagSec: POST_NARRATION_LAG_SEC,
  })

  writeFileSync(
    join(OUT_DIR, 'timeline-manifest.json'),
    JSON.stringify({ totalDurationSec, locales: args.locales, slots, voDurations }, null, 2),
    'utf8'
  )

  console.log(`\n📐 Unified Zero-Drift MLA Timeline (${formatYoutubeChapterTimestamp(totalDurationSec)} · ${totalDurationSec.toFixed(2)}s · 5.0s breather):`)
  for (const s of slots) {
    console.log(
      `   ${formatYoutubeChapterTimestamp(s.startSec).padStart(5)} -> ${formatYoutubeChapterTimestamp(s.endSec).padStart(5)} (${s.durationSec.toFixed(1)}s) | ${s.id}`
    )
  }

  // ── STAGE 3: Render Per-Locale Time-Locked MLA Audio Tracks + SRT/VTT Captions ──
  const audioTrackDurs: Partial<Record<WalkthroughMlaLocaleId, number>> = {}
  const uploadBundles: Array<{
    locale: WalkthroughMlaLocaleId
    title: string
    description: string
    tags: readonly string[]
    audioFile: string
    srtFile: string
    audioDurationSec: number
  }> = []

  for (const locale of args.locales) {
    console.log(`\n🔊 Mastering MLA Audio Track + SRT/VTT [${locale.toUpperCase()}]...`)
    const localeSegDir = join(SEG_DIR, 'audio', locale)
    mkdirSync(localeSegDir, { recursive: true })
    const wavFiles: string[] = []
    const allCues: Array<{ startSec: number; endSec: number; text: string }> = []

    for (const slot of slots) {
      const voPath = voPaths[slot.id][locale]!
      const rawVoDur = voDurations[slot.id][locale]!
      // Reserve lead-in + >= 1.2s smooth musical tail inside every chapter slot for non-EN dubs
      const availableSpokenSec = Math.max(4, slot.narrationSegmentSec - LEAD_IN_SEC - 1.2)
      const tempoRatio = locale === 'en' ? 1.0 : computeLocaleTempoRatio(rawVoDur, availableSpokenSec)
      const effectiveVoDur = rawVoDur / tempoRatio
      const outWav = join(localeSegDir, `${slot.id}.wav`)
      buildChapterAudioWav({
        slot,
        voPath,
        tempoRatio,
        promoMasterPath,
        musicPath,
        musicVol: args.musicVol,
        outWavPath: outWav,
      })
      wavFiles.push(outWav)

      const cues = buildChapterSrtCues({
        text: localizedTexts[slot.id][locale]!,
        voStartSec: slot.startSec + slot.voOffsetWithinChapterSec,
        voDurationSec: effectiveVoDur,
      })
      allCues.push(...cues)
    }

    const concatAudioList = join(localeSegDir, 'concat.txt')
    writeFileSync(concatAudioList, wavFiles.map((f) => `file '${f}'`).join('\n') + '\n', 'utf8')
    const outM4a = join(OUT_MLA_DIR, `walkthrough-${locale}.m4a`)
    runFfmpeg(
      [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        concatAudioList,
        '-t',
        totalDurationSec.toFixed(3),
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ar',
        '48000',
        '-ac',
        '2',
        '-movflags',
        '+faststart',
        outM4a,
      ],
      `mla-m4a-${locale}`
    )

    const actualDur = probeDecodedDurationSec(outM4a)
    audioTrackDurs[locale] = actualDur
    console.log(
      `   ✅ ${outM4a} (${actualDur.toFixed(2)}s, Δ=${Math.round(Math.abs(actualDur - totalDurationSec) * 1000)}ms)`
    )

    // Write SRT (YouTube Studio) + WebVTT (Landing Page HTML5 video) subtitles
    const srtFilename = `walkthrough-${locale}.srt`
    const vttFilename = `walkthrough-${locale}.vtt`
    writeFileSync(join(OUT_CAPTIONS_DIR, srtFilename), renderSrtDocument(allCues), 'utf8')
    writeFileSync(join(OUT_CAPTIONS_DIR, vttFilename), renderVttDocument(allCues), 'utf8')

    // Write localized YouTube metadata
    const locMeta = await ensureLocalizedYoutubeMeta(locale, translations)
    const description = buildYoutubeDescription({
      intro: locMeta.descriptionIntro,
      slots,
      chapterTitleOverrides: locMeta.chapterTitles,
    })

    writeFileSync(
      join(OUT_META_DIR, `metadata-${locale}.json`),
      JSON.stringify(
        {
          locale,
          youtubeLanguageName: WALKTHROUGH_LOCALE_META[locale].youtubeLanguageName,
          title: locMeta.title,
          description,
          tags: WALKTHROUGH_YOUTUBE_BASE_META.tags,
          categoryId: WALKTHROUGH_YOUTUBE_BASE_META.categoryId,
          audioFile: `mla-audio/walkthrough-${locale}.m4a`,
          captionsFile: `captions/${srtFilename}`,
          durationSec: actualDur,
        },
        null,
        2
      ),
      'utf8'
    )

    uploadBundles.push({
      locale,
      title: locMeta.title,
      description,
      tags: WALKTHROUGH_YOUTUBE_BASE_META.tags,
      audioFile: `walkthrough-${locale}.m4a`,
      srtFile: srtFilename,
      audioDurationSec: actualDur,
    })
  }

  writeYoutubeUploadHtml(uploadBundles, totalDurationSec)
  console.log(`\n📋 Wrote YouTube Studio MLA upload dashboard -> ${join(OUT_DIR, 'youtube-upload-pack.html')}`)

  if (args.audioOnly) {
    console.log('\n✅ --audio-only finished cleanly (all MLA tracks, SRT captions & localized metadata ready).')
    return
  }

  // ── STAGE 4: Build Single 1080p30 Master Video & Mux English Master MP4 ──
  const missingRaw = WALKTHROUGH_CHAPTERS.filter(
    (c) => c.kind === 'screen-capture' && !existsSync(join(RAW_DIR, `${c.id}.mp4`))
  )
  if (missingRaw.length > 0) {
    console.warn(
      `\n⚠ Missing ${missingRaw.length} raw screen capture(s) (${missingRaw.map((c) => c.id).join(', ')}).`
    )
    console.warn('  Run live capture first: npx tsx scripts/capture-series-to-promo-walkthrough.ts')
    console.warn('  (All 7 MLA audio tracks, SRT captions, and localized YouTube metadata are already built!)')
    return
  }

  console.log('\n🎞  Rendering 1920x1080 30fps master video chapters...')
  const videoSegDir = join(SEG_DIR, 'video')
  mkdirSync(videoSegDir, { recursive: true })
  const videoSegPaths: string[] = []

  for (const ch of WALKTHROUGH_CHAPTERS) {
    const slot = slots.find((s) => s.id === ch.id)!
    const rawPath = existsSync(join(RAW_DIR, `${ch.id}.mp4`)) ? join(RAW_DIR, `${ch.id}.mp4`) : null
    const segOut = join(videoSegDir, `${ch.id}.mp4`)
    if (args.forceVideo || !existsSync(segOut) || statSync(segOut).size < 10_000) {
      console.log(`   Rendering video segment [${ch.id}] (${slot.durationSec.toFixed(2)}s)...`)
      await buildChapterVideoSegment({
        chapter: ch,
        slot,
        rawVideoPath: rawPath,
        promoMasterPath,
        outVideoPath: segOut,
      })
    }
    videoSegPaths.push(segOut)
  }

  const videoConcatList = join(videoSegDir, 'concat.txt')
  writeFileSync(videoConcatList, videoSegPaths.map((f) => `file '${f}'`).join('\n') + '\n', 'utf8')
  const silentMasterPath = join(WORK_DIR, 'master-video-silent.mp4')
  runFfmpeg(
    [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      videoConcatList,
      '-c',
      'copy',
      silentMasterPath,
    ],
    'video-concat-master'
  )

  const enAudioPath = join(OUT_MLA_DIR, 'walkthrough-en.m4a')
  const finalMasterMp4 = join(OUT_DIR, 'master-en-1080p.mp4')
  runFfmpeg(
    [
      '-y',
      '-i',
      silentMasterPath,
      '-i',
      enAudioPath,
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
      finalMasterMp4,
    ],
    'mux-master-mp4'
  )

  // Extract crisp 1920x1080 WebP poster thumbnail from Promo Master hero frame for Landing Page Proof Player
  const posterPng = join(WORK_DIR, 'poster-1080p.png')
  const posterWebp = join(OUT_DIR, 'poster-1080p.webp')
  const posterSource = promoMasterPath && existsSync(promoMasterPath) ? promoMasterPath : finalMasterMp4
  runFfmpeg(
    ['-y', '-ss', '12', '-i', posterSource, '-frames:v', '1', posterPng],
    'extract-poster-png'
  )
  await sharp(posterPng).resize(1920, 1080, { fit: 'cover' }).webp({ quality: 86 }).toFile(posterWebp)

  const masterDur = probeDurationSec(finalMasterMp4)
  const masterMb = (statSync(finalMasterMp4).size / (1024 * 1024)).toFixed(1)
  console.log(`\n🎉 MASTER COMPLETE -> ${finalMasterMp4} (${masterDur.toFixed(2)}s · ${masterMb} MB)`)
  console.log(`   Poster thumbnail:      ${posterWebp}`)
  console.log(`   Open upload dashboard: ${join(OUT_DIR, 'youtube-upload-pack.html')}`)
}

run().catch((err) => {
  console.error('\n❌ Walkthrough mastering failed:', err)
  process.exit(1)
})
