#!/usr/bin/env npx tsx
/**
 * Automated 7-Language YouTube Multi-Language Audio (MLA) Master, Upload Pack & Vercel Blob CDN Publisher
 * for the 3 SceneFlow AI Deep-Dive Walkthroughs:
 *   1. `automation` — Baseline Automation & 4x Concurrent Agents (75% Faster Production)
 *   2. `review`     — Audience Resonance, FlowDirector Visual Review & Collaboration
 *   3. `director`   — Interactive Directors (Voice/Text) & Scene Production Mixer
 *
 * Uses the exact English-anchored zero-drift timing engine (LEAD_IN_SEC = 0.5, POST_NARRATION_LAG_SEC = 5.0,
 * pitch-preserving `atempo=...,asetpts=PTS-STARTPTS`) so every single MLA audio track locks to Δ <= 30ms
 * against its 1080p30 H.264 master MP4.
 *
 * Usage:
 *   npx tsx scripts/produce-deep-dive-walkthroughs.ts --audio-only
 *   npx tsx scripts/produce-deep-dive-walkthroughs.ts
 *   npx tsx scripts/produce-deep-dive-walkthroughs.ts --publish-blob
 *   npx tsx scripts/produce-deep-dive-walkthroughs.ts --publish-only
 *   npx tsx scripts/produce-deep-dive-walkthroughs.ts --tracks automation,review --force-video
 */

import * as dotenv from 'dotenv'
import { spawnSync } from 'node:child_process'
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { put } from '@vercel/blob'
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
  WALKTHROUGH_LOCALE_META,
  WALKTHROUGH_MLA_LOCALES,
  WALKTHROUGH_SERIES_CONCEPT,
  type ChapterTimelineSlot,
  type WalkthroughChapterSpec,
  type WalkthroughMlaLocaleId,
} from '../src/config/walkthrough/seriesToPromoWalkthrough'
import {
  DEEP_DIVE_TRACKS,
  type DeepDiveTrackId,
  type DeepDiveTrackSpec,
} from '../src/config/walkthrough/deepDiveWalkthroughs'
import { synthesizeGeminiFlashMp3 } from '../src/lib/tts/geminiFlashTts'
import { translateWithVertexAI } from '../src/lib/vertexai/translate'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

dotenv.config({ path: join(ROOT, '.env.local') })
dotenv.config({ path: join(ROOT, '.env.vercel.local') })

const FFMPEG = ffmpegStatic && existsSync(ffmpegStatic) ? ffmpegStatic : 'ffmpeg'
const WORK_DIR = join(ROOT, 'tmp', 'deep-dive-walkthroughs')
const TRANSLATIONS_CACHE_PATH = join(WORK_DIR, 'translations.json')
const MANIFEST_PATH = join(ROOT, 'src', 'config', 'landing', 'deepDiveWalkthroughsManifest.ts')
const BLOB_ROOT_PREFIX = 'landing/walkthrough/deep-dives'

const DEFAULT_MUSIC_BEDS = [
  join(ROOT, 'tmp', 'customer-portal-build', 'music.mp3'),
  join(ROOT, 'tmp', 'video-services-build', 'training', 'music.mp3'),
]

const DIRECTOR_NOTES =
  'Confident, warm, grounded film director and studio producer giving a crisp technical walkthrough. Clear diction, energetic yet poised cadence with brief pauses between concepts, zero hype.'

const MIN_VIDEO_SPEED = 0.65
const LEAD_IN_SEC = 0.5
const POST_NARRATION_LAG_SEC = 5.0

const TRACK_POSTER_CHAPTER: Record<DeepDiveTrackId, { chapterId: string; seekSec: number }> = {
  automation: { chapterId: 'auto-ch02-production-agent', seekSec: 21.0 },
  review: { chapterId: 'rev-ch03-flowdirector-visual-review', seekSec: 18.0 },
  director: { chapterId: 'dir-ch03-production-mixer', seekSec: 23.0 },
}

interface TranslationsStore {
  chapters: Record<string, Record<string, string>>
  youtubeMeta: Record<
    string,
    Record<
      string,
      {
        title?: string
        descriptionIntro?: string
        chapterTitles?: Record<string, string>
      }
    >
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
    ? rawLocales
        .split(',')
        .map((s) => s.trim())
        .filter((s): s is WalkthroughMlaLocaleId =>
          (WALKTHROUGH_MLA_LOCALES as readonly string[]).includes(s)
        )
    : [...WALKTHROUGH_MLA_LOCALES]

  if (!locales.includes('en')) locales.unshift('en')

  const rawTracks = get('--tracks')
  const trackIds: DeepDiveTrackId[] = rawTracks
    ? rawTracks
        .split(',')
        .map((s) => s.trim())
        .filter((s): s is DeepDiveTrackId => ['automation', 'review', 'director'].includes(s))
    : ['automation', 'review', 'director']

  return {
    locales,
    trackIds,
    musicPath: get('--music'),
    musicVol: Number(get('--music-vol') ?? '0.14'),
    audioOnly: has('--audio-only'),
    publishBlob: has('--publish-blob'),
    publishOnly: has('--publish-only'),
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

async function translateCached(text: string, targetLocale: WalkthroughMlaLocaleId): Promise<string> {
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
  track: DeepDiveTrackSpec,
  locale: WalkthroughMlaLocaleId,
  store: TranslationsStore
): Promise<{
  title: string
  descriptionIntro: string
  chapterTitles: Record<string, string>
}> {
  if (locale === 'en') {
    const chapterTitles: Record<string, string> = {}
    for (const ch of track.chapters) chapterTitles[ch.id] = ch.youtubeChapterTitle
    return {
      title: track.youtubeTitle,
      descriptionIntro: track.youtubeDescriptionIntro,
      chapterTitles,
    }
  }

  if (!store.youtubeMeta[track.id]) store.youtubeMeta[track.id] = {}
  if (!store.youtubeMeta[track.id][locale]) {
    store.youtubeMeta[track.id][locale] = { chapterTitles: {} }
  }
  const entry = store.youtubeMeta[track.id][locale]
  if (!entry.chapterTitles) entry.chapterTitles = {}

  if (!entry.title) {
    entry.title = await translateCached(track.youtubeTitle, locale)
    saveTranslations(store)
  }
  if (!entry.descriptionIntro) {
    entry.descriptionIntro = await translateCached(track.youtubeDescriptionIntro, locale)
    saveTranslations(store)
  }
  for (const ch of track.chapters) {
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
  trackId: DeepDiveTrackId
  chapter: WalkthroughChapterSpec
  locale: WalkthroughMlaLocaleId
  text: string
  forceAudio: boolean
}): Promise<string> {
  const { trackId, chapter, locale, text, forceAudio } = args
  const localeDir = join(WORK_DIR, trackId, 'vo', locale)
  mkdirSync(localeDir, { recursive: true })
  const outMp3 = join(localeDir, `${chapter.id}.mp3`)

  if (!forceAudio && existsSync(outMp3) && statSync(outMp3).size > 4000) {
    return outMp3
  }

  const meta = WALKTHROUGH_LOCALE_META[locale]
  console.log(`  Synthesizing VO [${trackId}/${chapter.id}] (${locale} · ${meta.geminiVoiceId})...`)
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

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function trackAccentHex(accent: DeepDiveTrackSpec['accent']): { stroke: string; pill: string } {
  switch (accent) {
    case 'indigo':
      return { stroke: '#818cf8', pill: 'rgba(129, 140, 248, 0.22)' }
    case 'emerald':
      return { stroke: '#34d399', pill: 'rgba(52, 211, 153, 0.22)' }
    case 'cyan':
      return { stroke: '#22d3ee', pill: 'rgba(34, 211, 238, 0.22)' }
  }
}

async function ensureLowerThirdPng(
  track: DeepDiveTrackSpec,
  chapter: WalkthroughChapterSpec,
  overlayDir: string
): Promise<string> {
  mkdirSync(overlayDir, { recursive: true })
  const outPng = join(overlayDir, `${chapter.id}-lower-third.png`)
  const accent = trackAccentHex(track.accent)
  const stepLabel = `${String(chapter.order).padStart(2, '0')} · ${track.badge}`

  const svg = `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="130%">
      <feDropShadow dx="0" dy="8" stdDeviation="14" flood-color="#000000" flood-opacity="0.55" />
    </filter>
  </defs>
  <g filter="url(#shadow)">
    <rect x="64" y="902" width="960" height="118" rx="18" fill="#020617" fill-opacity="0.90" stroke="${accent.stroke}" stroke-opacity="0.65" stroke-width="2" />
    <rect x="64" y="902" width="8" height="118" rx="4" fill="${accent.stroke}" />
    <rect x="92" y="918" width="320" height="26" rx="13" fill="${accent.pill}" stroke="${accent.stroke}" stroke-opacity="0.5" stroke-width="1" />
    <text x="108" y="936" fill="${accent.stroke}" font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif" font-size="13" font-weight="700" letter-spacing="1.2">${escapeXml(stepLabel)}</text>
    <text x="92" y="974" fill="#F8FAFC" font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif" font-size="27" font-weight="700">${escapeXml(chapter.lowerThirdTitle)}</text>
    <text x="92" y="1003" fill="#94A3B8" font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif" font-size="17" font-weight="500">${escapeXml(chapter.lowerThirdSubtitle)}</text>
  </g>
</svg>`

  await sharp(Buffer.from(svg)).png().toFile(outPng)
  return outPng
}

/**
 * Exact-duration 48kHz stereo WAV chapter audio with zero FFmpeg atempo PTS drift.
 */
function buildChapterAudioWav(args: {
  slot: ChapterTimelineSlot
  voPath: string
  tempoRatio: number
  musicPath: string
  musicVol: number
  outWavPath: string
}): void {
  const { slot, voPath, tempoRatio, musicPath, musicVol, outWavPath } = args
  mkdirSync(dirname(outWavPath), { recursive: true })

  const narrDur = slot.narrationSegmentSec
  const fadeOutStart = Math.max(0.5, narrDur - 2.2)
  // Always reset PTS right after atempo so zero ~0.46s/chapter drift can accumulate
  const tempoChain =
    tempoRatio > 1.008 ? `atempo=${Math.min(1.65, tempoRatio).toFixed(4)},asetpts=PTS-STARTPTS,` : ''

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
      outWavPath,
    ],
    `audio-narr-${slot.id}`
  )
}

async function buildChapterVideoSegment(args: {
  track: DeepDiveTrackSpec
  chapter: WalkthroughChapterSpec
  slot: ChapterTimelineSlot
  rawVideoPath: string
  overlayDir: string
  outVideoPath: string
}): Promise<void> {
  const { track, chapter, slot, rawVideoPath, overlayDir, outVideoPath } = args
  mkdirSync(dirname(outVideoPath), { recursive: true })
  const overlayPng = await ensureLowerThirdPng(track, chapter, overlayDir)

  const targetSec = slot.durationSec
  const rawDur = Math.max(1, probeDurationSec(rawVideoPath))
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

  const filterComplex = [
    `[0:v]${vFilters.join(',')}[base]`,
    `[1:v]format=rgba,fade=t=in:st=0.35:d=0.35:alpha=1,fade=t=out:st=4.0:d=0.45:alpha=1[ov]`,
    `[base][ov]overlay=0:0:enable='between(t,0.35,4.50)',format=yuv420p[vout]`,
  ].join(';')

  runFfmpeg(
    [
      '-y',
      '-i',
      rawVideoPath,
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
      outVideoPath,
    ],
    `video-screen-${chapter.id}`
  )
}

function writeYoutubeUploadHtml(
  track: DeepDiveTrackSpec,
  outDir: string,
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
  <textarea id="d-${b.locale}" rows="12" readonly>${escapeHtml(b.description)}</textarea>
  <label>Tags <button type="button" onclick="copyField('g-${b.locale}')">Copy</button></label>
  <textarea id="g-${b.locale}" rows="2" readonly>${escapeHtml(b.tags.join(', '))}</textarea>
</section>`
    })
    .join('\n')

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(track.title)} — YouTube Multi-Language Audio Upload Pack</title>
  <style>
    body { font-family: Inter, system-ui, sans-serif; background: #020617; color: #e2e8f0; max-width: 980px; margin: 2rem auto; padding: 0 1.25rem; line-height: 1.5; }
    h1 { color: #f8fafc; font-size: 1.65rem; margin-bottom: 0.25rem; }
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
  <h1>${escapeHtml(track.title)} — YouTube MLA Pack</h1>
  <p class="sub">Example Series: <strong>${escapeHtml(WALKTHROUGH_SERIES_CONCEPT.title)}</strong> · Master Length: <strong>${formatYoutubeChapterTimestamp(masterDurationSec)}</strong> (${masterDurationSec.toFixed(2)}s)</p>
  <div class="checklist">
    <strong>YouTube Studio Multi-Language Audio Upload Checklist:</strong>
    <ol>
      <li>Upload <code>master-en-1080p.mp4</code> in YouTube Studio and paste the English Title, Description (auto-synced chapters), and Tags.</li>
      <li>Open <strong>Languages</strong> in YouTube Studio and upload <code>captions/walkthrough-en.srt</code>.</li>
      <li>For <code>ES, PT, HI, ZH, AR, TH</code>: click <strong>Add Language</strong> → upload <code>mla-audio/walkthrough-{lang}.m4a</code>, <code>captions/walkthrough-{lang}.srt</code>, and localized Title &amp; Description.</li>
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

  writeFileSync(join(outDir, 'youtube-upload-pack.html'), html, 'utf8')
}

async function produceTrack(args: {
  track: DeepDiveTrackSpec
  locales: WalkthroughMlaLocaleId[]
  musicPath: string
  musicVol: number
  audioOnly: boolean
  forceAudio: boolean
  forceVideo: boolean
  translations: TranslationsStore
}): Promise<void> {
  const { track, locales, musicPath, musicVol, audioOnly, forceAudio, forceVideo, translations } = args
  const trackWorkDir = join(WORK_DIR, track.id)
  const rawDir = join(trackWorkDir, 'raw')
  const segDir = join(trackWorkDir, 'segments')
  const overlayDir = join(trackWorkDir, 'overlays')

  const outDir = join(ROOT, 'content', `youtube-deep-dive-${track.id}`)
  const outMlaDir = join(outDir, 'mla-audio')
  const outCaptionsDir = join(outDir, 'captions')
  const outMetaDir = join(outDir, 'metadata')

  mkdirSync(segDir, { recursive: true })
  mkdirSync(outMlaDir, { recursive: true })
  mkdirSync(outCaptionsDir, { recursive: true })
  mkdirSync(outMetaDir, { recursive: true })

  console.log(`\n════════════════════════════════════════════════════════════════════`)
  console.log(`🎬 DEEP DIVE TRACK: [${track.id}] ${track.title}`)
  console.log(`════════════════════════════════════════════════════════════════════`)

  // ── STAGE 1: Translations + 7-Language Studio VO ──
  const voPaths: Record<string, Partial<Record<WalkthroughMlaLocaleId, string>>> = {}
  const voDurations: Record<string, Partial<Record<WalkthroughMlaLocaleId, number>>> = {}
  const localizedTexts: Record<string, Partial<Record<WalkthroughMlaLocaleId, string>>> = {}

  for (const ch of track.chapters) {
    voPaths[ch.id] = {}
    voDurations[ch.id] = {}
    localizedTexts[ch.id] = {}
    for (const locale of locales) {
      const text = await getChapterNarrationText(ch, locale, translations)
      localizedTexts[ch.id][locale] = text
      const voPath = await ensureChapterVoiceover({
        trackId: track.id,
        chapter: ch,
        locale,
        text,
        forceAudio,
      })
      const dur = probeDecodedDurationSec(voPath)
      voPaths[ch.id][locale] = voPath
      voDurations[ch.id][locale] = dur
    }
  }

  // Probe raw captures if available
  const rawVideoDurs: Record<string, number> = {}
  for (const ch of track.chapters) {
    const rawPath = join(rawDir, `${ch.id}.mp4`)
    if (existsSync(rawPath) && statSync(rawPath).size > 10_000) {
      rawVideoDurs[ch.id] = probeDurationSec(rawPath)
    }
  }

  // ── STAGE 2: English-Anchored Zero-Drift Unified Timeline (5.0s Breather) ──
  const { slots, totalDurationSec } = buildUnifiedMlaTimeline({
    chapters: track.chapters,
    voDurationsByChapter: voDurations,
    rawVideoDurationsByChapter: rawVideoDurs,
    promoMasterDurationSec: 0,
    leadInSec: LEAD_IN_SEC,
    postNarrationLagSec: POST_NARRATION_LAG_SEC,
  })

  writeFileSync(
    join(outDir, 'timeline-manifest.json'),
    JSON.stringify({ trackId: track.id, totalDurationSec, locales, slots, voDurations }, null, 2),
    'utf8'
  )

  console.log(
    `\n📐 [${track.id}] Unified Zero-Drift Timeline (${formatYoutubeChapterTimestamp(totalDurationSec)} · ${totalDurationSec.toFixed(2)}s · 5.0s breather):`
  )
  for (const s of slots) {
    console.log(
      `   ${formatYoutubeChapterTimestamp(s.startSec).padStart(5)} -> ${formatYoutubeChapterTimestamp(s.endSec).padStart(5)} (${s.durationSec.toFixed(1)}s) | ${s.id}`
    )
  }

  // ── STAGE 3: Render Per-Locale Time-Locked MLA Audio Tracks + SRT/VTT + Metadata ──
  const uploadBundles: Array<{
    locale: WalkthroughMlaLocaleId
    title: string
    description: string
    tags: readonly string[]
    audioFile: string
    srtFile: string
    audioDurationSec: number
  }> = []

  for (const locale of locales) {
    console.log(`🔊 [${track.id}] Mastering MLA Audio + SRT/VTT [${locale.toUpperCase()}]...`)
    const localeSegDir = join(segDir, 'audio', locale)
    mkdirSync(localeSegDir, { recursive: true })
    const wavFiles: string[] = []
    const allCues: Array<{ startSec: number; endSec: number; text: string }> = []

    for (const slot of slots) {
      const voPath = voPaths[slot.id][locale]!
      const rawVoDur = voDurations[slot.id][locale]!
      const availableSpokenSec = Math.max(4, slot.narrationSegmentSec - LEAD_IN_SEC - 1.2)
      const tempoRatio = locale === 'en' ? 1.0 : computeLocaleTempoRatio(rawVoDur, availableSpokenSec)
      const effectiveVoDur = rawVoDur / tempoRatio
      const outWav = join(localeSegDir, `${slot.id}.wav`)

      buildChapterAudioWav({
        slot,
        voPath,
        tempoRatio,
        musicPath,
        musicVol,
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
    const outM4a = join(outMlaDir, `walkthrough-${locale}.m4a`)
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
      `mla-m4a-${track.id}-${locale}`
    )

    const actualDur = probeDecodedDurationSec(outM4a)
    const driftMs = Math.round(Math.abs(actualDur - totalDurationSec) * 1000)
    console.log(`   ✅ ${outM4a} (${actualDur.toFixed(2)}s, Δ=${driftMs}ms)`)

    const srtFilename = `walkthrough-${locale}.srt`
    const vttFilename = `walkthrough-${locale}.vtt`
    writeFileSync(join(outCaptionsDir, srtFilename), renderSrtDocument(allCues), 'utf8')
    writeFileSync(join(outCaptionsDir, vttFilename), renderVttDocument(allCues), 'utf8')

    const locMeta = await ensureLocalizedYoutubeMeta(track, locale, translations)
    const description = buildYoutubeDescription({
      intro: locMeta.descriptionIntro,
      slots,
      chapterTitleOverrides: locMeta.chapterTitles,
    })

    writeFileSync(
      join(outMetaDir, `metadata-${locale}.json`),
      JSON.stringify(
        {
          trackId: track.id,
          locale,
          youtubeLanguageName: WALKTHROUGH_LOCALE_META[locale].youtubeLanguageName,
          title: locMeta.title,
          description,
          tags: track.youtubeTags,
          categoryId: '28',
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
      tags: track.youtubeTags,
      audioFile: `walkthrough-${locale}.m4a`,
      srtFile: srtFilename,
      audioDurationSec: actualDur,
    })
  }

  writeYoutubeUploadHtml(track, outDir, uploadBundles, totalDurationSec)
  console.log(`📋 [${track.id}] Wrote YouTube Studio MLA dashboard -> ${join(outDir, 'youtube-upload-pack.html')}`)

  if (audioOnly) return

  // ── STAGE 4: Build 1080p30 Master Video & Mux English Master MP4 ──
  const missingRaw = track.chapters.filter((c) => !existsSync(join(rawDir, `${c.id}.mp4`)))
  if (missingRaw.length > 0) {
    console.warn(
      `\n⚠ [${track.id}] Missing ${missingRaw.length} raw capture(s): ${missingRaw.map((c) => c.id).join(', ')}`
    )
    console.warn(`   Run: npx tsx scripts/capture-deep-dive-walkthroughs.ts --tracks ${track.id}`)
    return
  }

  console.log(`\n🎞  [${track.id}] Rendering 1920x1080 30fps master video chapters...`)
  const videoSegDir = join(segDir, 'video')
  mkdirSync(videoSegDir, { recursive: true })
  const videoSegPaths: string[] = []

  for (const ch of track.chapters) {
    const slot = slots.find((s) => s.id === ch.id)!
    const rawPath = join(rawDir, `${ch.id}.mp4`)
    const segOut = join(videoSegDir, `${ch.id}.mp4`)
    if (forceVideo || !existsSync(segOut) || statSync(segOut).size < 10_000) {
      console.log(`   Rendering segment [${ch.id}] (${slot.durationSec.toFixed(2)}s)...`)
      await buildChapterVideoSegment({
        track,
        chapter: ch,
        slot,
        rawVideoPath: rawPath,
        overlayDir,
        outVideoPath: segOut,
      })
    }
    videoSegPaths.push(segOut)
  }

  const videoConcatList = join(videoSegDir, 'concat.txt')
  writeFileSync(videoConcatList, videoSegPaths.map((f) => `file '${f}'`).join('\n') + '\n', 'utf8')
  const silentMasterPath = join(trackWorkDir, 'master-video-silent.mp4')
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
    `video-concat-${track.id}`
  )

  const enAudioPath = join(outMlaDir, 'walkthrough-en.m4a')
  const finalMasterMp4 = join(outDir, 'master-en-1080p.mp4')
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
    `mux-master-${track.id}`
  )

  // Extract signature 1920x1080 WebP poster thumbnail from each track's hero UI chapter
  const posterPick = TRACK_POSTER_CHAPTER[track.id]
  const preferredSegPath = join(videoSegDir, `${posterPick.chapterId}.mp4`)
  const posterSource = existsSync(preferredSegPath) ? preferredSegPath : finalMasterMp4
  const posterSourceDur = Math.max(1, probeDurationSec(posterSource))
  const seekAt = Math.min(Math.max(1.5, posterPick.seekSec), Math.max(1.0, posterSourceDur - 1.0))
  const posterPng = join(trackWorkDir, 'poster-1080p.png')
  const posterWebp = join(outDir, 'poster-1080p.webp')
  runFfmpeg(
    ['-y', '-ss', seekAt.toFixed(2), '-i', posterSource, '-frames:v', '1', posterPng],
    `extract-poster-${track.id}`
  )
  await sharp(posterPng).resize(1920, 1080, { fit: 'cover' }).webp({ quality: 86 }).toFile(posterWebp)

  const masterDur = probeDurationSec(finalMasterMp4)
  const masterMb = (statSync(finalMasterMp4).size / (1024 * 1024)).toFixed(1)
  console.log(`\n🎉 [${track.id}] MASTER COMPLETE -> ${finalMasterMp4} (${masterDur.toFixed(2)}s · ${masterMb} MB)`)
  console.log(`   Poster thumbnail: ${posterWebp}`)
}

async function uploadBlobFile(args: {
  localPath: string
  blobPath: string
  contentType: string
  token: string
  multipart?: boolean
}): Promise<string> {
  const { localPath, blobPath, contentType, token, multipart = false } = args
  if (!existsSync(localPath)) {
    throw new Error(`Missing local asset to upload: ${localPath}`)
  }
  const sizeMb = (statSync(localPath).size / (1024 * 1024)).toFixed(2)
  console.log(`  ⬆ Uploading ${blobPath} (${sizeMb} MB)...`)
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

async function publishAllDeepDivesToBlob(): Promise<void> {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim()
  if (!token) {
    throw new Error('BLOB_READ_WRITE_TOKEN is not set in .env.local or .env.vercel.local')
  }

  console.log('\n☁️  Publishing All 3 Deep-Dive Walkthroughs to Vercel Blob CDN...')
  const tracksManifest: Record<string, unknown> = {}

  for (const track of DEEP_DIVE_TRACKS) {
    const outDir = join(ROOT, 'content', `youtube-deep-dive-${track.id}`)
    const timelinePath = join(outDir, 'timeline-manifest.json')
    if (!existsSync(timelinePath)) {
      throw new Error(`Missing ${timelinePath}. Produce track "${track.id}" before publishing.`)
    }
    const timeline = JSON.parse(readFileSync(timelinePath, 'utf8')) as {
      totalDurationSec: number
      slots: ChapterTimelineSlot[]
    }

    const prefix = `${BLOB_ROOT_PREFIX}/${track.id}`
    const masterVideoUrl = await uploadBlobFile({
      localPath: join(outDir, 'master-en-1080p.mp4'),
      blobPath: `${prefix}/master-en-1080p.mp4`,
      contentType: 'video/mp4',
      token,
      multipart: true,
    })

    const posterUrl = await uploadBlobFile({
      localPath: join(outDir, 'poster-1080p.webp'),
      blobPath: `${prefix}/poster-1080p.webp`,
      contentType: 'image/webp',
      token,
    })

    const audioUrls: Partial<Record<WalkthroughMlaLocaleId, string>> = {}
    const captionVttUrls: Partial<Record<WalkthroughMlaLocaleId, string>> = {}

    for (const locale of WALKTHROUGH_MLA_LOCALES) {
      audioUrls[locale] = await uploadBlobFile({
        localPath: join(outDir, 'mla-audio', `walkthrough-${locale}.m4a`),
        blobPath: `${prefix}/audio/walkthrough-${locale}.m4a`,
        contentType: 'audio/mp4',
        token,
        multipart: true,
      })
      const vttPath = join(outDir, 'captions', `walkthrough-${locale}.vtt`)
      if (existsSync(vttPath)) {
        captionVttUrls[locale] = await uploadBlobFile({
          localPath: vttPath,
          blobPath: `${prefix}/captions/walkthrough-${locale}.vtt`,
          contentType: 'text/vtt; charset=utf-8',
          token,
        })
      }
    }

    tracksManifest[track.id] = {
      id: track.id,
      publishedAt: new Date().toISOString(),
      totalDurationSec: timeline.totalDurationSec,
      masterVideoUrl,
      posterUrl,
      audioUrls,
      captionVttUrls,
      chapters: timeline.slots.map((s) => ({
        id: s.id,
        order: s.order,
        youtubeChapterTitle: s.youtubeChapterTitle,
        kind: s.kind,
        startSec: s.startSec,
        endSec: s.endSec,
        durationSec: s.durationSec,
        promoSegmentSec: s.promoSegmentSec,
      })),
    }
  }

  const fileContents = `/**
 * Auto-generated by \`scripts/produce-deep-dive-walkthroughs.ts --publish-blob\`.
 * Live Vercel Blob CDN manifest for the 3 Deep-Dive Proof Tracks:
 *   - automation (Baseline Automation & 4x Concurrent Agents)
 *   - review     (Audience Resonance, FlowDirector & Collaboration)
 *   - director   (Interactive Directors & Scene Production Mixer)
 */
import type { DeepDiveTrackId } from '@/config/walkthrough/deepDiveWalkthroughs'
import type {
  SeriesToPromoWalkthroughManifest,
} from '@/config/landing/seriesToPromoWalkthroughManifest'

export interface DeepDivePublishedTrackManifest extends SeriesToPromoWalkthroughManifest {
  id: DeepDiveTrackId
}

export type DeepDiveWalkthroughsManifest = Record<
  DeepDiveTrackId,
  DeepDivePublishedTrackManifest
>

export const DEEP_DIVE_WALKTHROUGHS_MANIFEST: DeepDiveWalkthroughsManifest = ${JSON.stringify(
    tracksManifest,
    null,
    2
  )} as const
`

  mkdirSync(dirname(MANIFEST_PATH), { recursive: true })
  writeFileSync(MANIFEST_PATH, fileContents, 'utf8')
  console.log(`\n✅ Wrote Landing Page Deep-Dive CDN manifest -> ${MANIFEST_PATH}`)
}

async function run(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))

  if (args.publishOnly) {
    await publishAllDeepDivesToBlob()
    return
  }

  mkdirSync(WORK_DIR, { recursive: true })
  const musicPath = resolveMusicBed(args.musicPath)
  const translations = loadTranslations()

  console.log(`\n🎙  SceneFlow Deep-Dive Walkthroughs MLA Producer`)
  console.log(`   Tracks:    ${args.trackIds.join(', ')}`)
  console.log(`   Locales:   ${args.locales.join(', ')}`)
  console.log(`   Music bed: ${musicPath}`)

  for (const trackId of args.trackIds) {
    const track = DEEP_DIVE_TRACKS.find((t) => t.id === trackId)
    if (!track) continue
    await produceTrack({
      track,
      locales: args.locales,
      musicPath,
      musicVol: args.musicVol,
      audioOnly: args.audioOnly,
      forceAudio: args.forceAudio,
      forceVideo: args.forceVideo,
      translations,
    })
  }

  if (args.publishBlob && !args.audioOnly) {
    await publishAllDeepDivesToBlob()
  }
}

run().catch((err) => {
  console.error('\n❌ Deep-dive walkthrough production failed:', err)
  process.exit(1)
})
