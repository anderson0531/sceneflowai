#!/usr/bin/env npx tsx
/**
 * Generate broadcast-quality 7-language Guided Tour narration for the SceneFlow
 * Interactive Studio Atlas (`/walkthrough`), stitch per-sub-screen chapter MP3s
 * with exact per-hotspot cue timestamps, upload to Vercel Blob CDN, and emit
 * `src/config/walkthrough/walkthroughAudioManifest.ts`.
 *
 * Target 7 languages: en, es, pt, hi, zh, ar, th
 * Voice: Google Cloud Chirp 3: HD (`<bcp47>-Chirp3-HD-Charon`) Studio Narrator
 *        with automatic fallback to Gemini Flash TTS (`gemini-Charon`) / ElevenLabs.
 *
 * Usage:
 *   npx tsx scripts/generate-walkthrough-narration-7lang.ts
 *   npx tsx scripts/generate-walkthrough-narration-7lang.ts --locale en,es
 *   npx tsx scripts/generate-walkthrough-narration-7lang.ts --skip-upload
 */

import * as dotenv from 'dotenv'
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { put } from '@vercel/blob'
import {
  buildHotspotNarrationScript,
  WALKTHROUGH_SCREENS,
} from '../src/config/walkthrough/catalog'
import { getVertexAIAuthToken } from '../src/lib/vertexai/client'
import { synthesizeGeminiFlashMp3 } from '../src/lib/tts/geminiFlashTts'
import { resolveGeminiTtsLanguageCode } from '../src/lib/tts/googleTtsLocale'
import { synthesizeElevenLabsMp3 } from '../src/lib/elevenlabs/textToSpeech'
import { finalizeTextForGeminiTts } from '../src/lib/tts/textOptimizer'

const execFileAsync = promisify(execFile)
const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

dotenv.config({ path: join(ROOT, '.env.local') })
dotenv.config({ path: join(ROOT, '.env.vercel.local') })

export type WalkthroughAudioLocale = 'en' | 'es' | 'pt' | 'hi' | 'zh' | 'ar' | 'th'

const ALL_LOCALES: readonly WalkthroughAudioLocale[] = [
  'en',
  'es',
  'pt',
  'hi',
  'zh',
  'ar',
  'th',
] as const

const LOCALE_NAMES: Record<WalkthroughAudioLocale, string> = {
  en: 'English',
  es: 'Spanish (neutral Latin American / global Spanish)',
  pt: 'Brazilian Portuguese',
  hi: 'Hindi (natural conversational studio Hindi)',
  zh: 'Simplified Chinese (Mandarin)',
  ar: 'Modern Standard Arabic (clear broadcast narration)',
  th: 'Thai (clear natural studio Thai)',
}

const CHIRP3_VOICE_BY_LOCALE: Record<
  WalkthroughAudioLocale,
  { languageCode: string; name: string }
> = {
  en: { languageCode: 'en-US', name: 'en-US-Chirp3-HD-Charon' },
  es: { languageCode: 'es-US', name: 'es-US-Chirp3-HD-Charon' },
  pt: { languageCode: 'pt-BR', name: 'pt-BR-Chirp3-HD-Charon' },
  hi: { languageCode: 'hi-IN', name: 'hi-IN-Chirp3-HD-Charon' },
  zh: { languageCode: 'cmn-CN', name: 'cmn-CN-Chirp3-HD-Charon' },
  ar: { languageCode: 'ar-XA', name: 'ar-XA-Chirp3-HD-Charon' },
  th: { languageCode: 'th-TH', name: 'th-TH-Chirp3-HD-Charon' },
}

const FALLBACK_ELEVENLABS_VOICE_ID = 'EXAVITQu4vr4xnSDxMaL' // Ana canonical multilingual voice
const FFMPEG_BIN = join(ROOT, 'node_modules', 'ffmpeg-static', 'ffmpeg')
const BUILD_DIR = join(ROOT, 'tmp', 'walkthrough-audio-build')
const CLIPS_DIR = join(BUILD_DIR, 'clips')
const CHAPTERS_DIR = join(BUILD_DIR, 'chapters')
const SILENCE_MP3 = join(BUILD_DIR, 'silence-500ms.mp3')
const SCRIPTS_JSON_PATH = join(
  ROOT,
  'src',
  'config',
  'walkthrough',
  'walkthroughNarrationScripts.json'
)
const MANIFEST_TS_PATH = join(
  ROOT,
  'src',
  'config',
  'walkthrough',
  'walkthroughAudioManifest.ts'
)
const UPLOAD_CACHE_PATH = join(BUILD_DIR, 'uploaded-manifest.json')
const GAP_SEC = 0.5

const chirpUnsupportedLocales = new Set<WalkthroughAudioLocale>()

type ScriptsMap = Record<WalkthroughAudioLocale, Record<string, string>>

interface ChapterCue {
  startSec: number
  endSec: number
}

interface ChapterEntry {
  url: string
  durationSec: number
  cues: Record<string, ChapterCue>
}

type ManifestMap = Record<WalkthroughAudioLocale, Record<string, ChapterEntry>>

function parseArgs(argv: string[]) {
  const get = (flag: string) => {
    const idx = argv.indexOf(flag)
    return idx >= 0 ? argv[idx + 1] : undefined
  }
  const localeArg = get('--locale')
  const locales = localeArg
    ? (localeArg
        .split(',')
        .map((s) => s.trim())
        .filter((s): s is WalkthroughAudioLocale =>
          (ALL_LOCALES as readonly string[]).includes(s)
        ))
    : [...ALL_LOCALES]
  return {
    locales,
    forceTranslate: argv.includes('--force-translate'),
    forceSynth: argv.includes('--force-synth'),
    forceUpload: argv.includes('--force-upload'),
    skipUpload: argv.includes('--skip-upload'),
  }
}

async function runPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>
) {
  let idx = 0
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (idx < items.length) {
        const currentIdx = idx++
        const item = items[currentIdx]
        if (item !== undefined) {
          await worker(item, currentIdx)
        }
      }
    })
  )
}

function buildEnglishScripts(): Record<string, string> {
  const map: Record<string, string> = {}
  for (const screen of WALKTHROUGH_SCREENS) {
    for (const sub of screen.subScreens) {
      for (const pin of sub.hotspots) {
        map[pin.id] = buildHotspotNarrationScript(screen, sub, pin)
      }
    }
  }
  return map
}

async function translateBatchViaGemini(
  entries: Record<string, string>,
  targetLocale: Exclude<WalkthroughAudioLocale, 'en'>
): Promise<Record<string, string>> {
  const apiKey =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim()

  if (!apiKey) {
    throw new Error('Missing GEMINI_API_KEY / GOOGLE_API_KEY for narration translation')
  }

  const prompt = [
    `You are the executive film studio narrator for SceneFlow Studio.`,
    `Translate the following JSON object of interactive studio walkthrough voiceover scripts from English into ${LOCALE_NAMES[targetLocale]}.`,
    `Rules:`,
    `- Keep every JSON key EXACTLY identical.`,
    `- Make the spoken phrasing warm, crisp, engaging, and natural when read aloud by a broadcast voiceover narrator.`,
    `- Keep brand & product terms intact where natural: SceneFlow, Blueprint Room, Production Stage, Screening Room, Series Room, FlowDirector, BYOK, EXIF, Kanban, QR.`,
    `- Do NOT add markdown fences, commentary, or extra keys — output ONLY valid JSON.`,
    ``,
    JSON.stringify(entries, null, 2),
  ].join('\n')

  const model = 'gemini-2.5-flash'
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`

  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.25,
            responseMimeType: 'application/json',
          },
        }),
      })
      if (!res.ok) {
        const errText = await res.text().catch(() => '')
        throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 220)}`)
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
      }
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || ''
      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim()
      const parsed = JSON.parse(cleaned) as Record<string, string>
      const out: Record<string, string> = {}
      for (const key of Object.keys(entries)) {
        const val = parsed[key]
        if (typeof val !== 'string' || val.trim().length < 8) {
          throw new Error(`Missing/short translation for key "${key}"`)
        }
        out[key] = val.trim()
      }
      return out
    } catch (err) {
      if (attempt === 4) throw err
      console.warn(
        `  [translate retry ${attempt}/4 ${targetLocale}]`,
        err instanceof Error ? err.message : err
      )
      await new Promise((r) => setTimeout(r, 1500 * attempt))
    }
  }
  throw new Error(`Translation failed for ${targetLocale}`)
}

async function ensureAllScripts(
  locales: WalkthroughAudioLocale[],
  forceTranslate: boolean
): Promise<ScriptsMap> {
  const enScripts = buildEnglishScripts()
  let existing: Partial<ScriptsMap> = {}
  if (existsSync(SCRIPTS_JSON_PATH)) {
    try {
      existing = JSON.parse(readFileSync(SCRIPTS_JSON_PATH, 'utf8')) as Partial<ScriptsMap>
    } catch {
      existing = {}
    }
  }

  const scripts: ScriptsMap = {
    en: enScripts,
    es: existing.es ?? {},
    pt: existing.pt ?? {},
    hi: existing.hi ?? {},
    zh: existing.zh ?? {},
    ar: existing.ar ?? {},
    th: existing.th ?? {},
  }

  const nonEn = locales.filter((l): l is Exclude<WalkthroughAudioLocale, 'en'> => l !== 'en')
  const jobs: Array<{
    locale: Exclude<WalkthroughAudioLocale, 'en'>
    screenId: string
    entries: Record<string, string>
  }> = []

  for (const locale of nonEn) {
    for (const screen of WALKTHROUGH_SCREENS) {
      const missing: Record<string, string> = {}
      for (const sub of screen.subScreens) {
        for (const pin of sub.hotspots) {
          if (forceTranslate || !scripts[locale][pin.id] || scripts[locale][pin.id].length < 8) {
            missing[pin.id] = enScripts[pin.id]
          }
        }
      }
      if (Object.keys(missing).length > 0) {
        jobs.push({ locale, screenId: screen.id, entries: missing })
      }
    }
  }

  if (jobs.length > 0) {
    console.log(`\nStage 1: Translating ${jobs.length} screen packs into target languages via Gemini Flash…`)
    await runPool(jobs, 6, async (job) => {
      const translated = await translateBatchViaGemini(job.entries, job.locale)
      Object.assign(scripts[job.locale], translated)
      console.log(
        `  [translated] ${job.locale}/${job.screenId} (${Object.keys(translated).length} controls)`
      )
    })
  } else {
    console.log('\nStage 1: All 7-language narration scripts already cached.')
  }

  writeFileSync(SCRIPTS_JSON_PATH, JSON.stringify(scripts, null, 2) + '\n', 'utf8')
  console.log(`Saved localized scripts -> ${SCRIPTS_JSON_PATH}`)
  return scripts
}

let cachedVertexToken: { token: string | null; fetchedAt: number } = {
  token: null,
  fetchedAt: 0,
}

async function getGoogleTtsHeadersAndUrl(): Promise<{ url: string; headers: Record<string, string> }> {
  const now = Date.now()
  if (now - cachedVertexToken.fetchedAt > 20 * 60 * 1000) {
    try {
      cachedVertexToken = { token: await getVertexAIAuthToken(), fetchedAt: now }
    } catch {
      cachedVertexToken = { token: null, fetchedAt: now }
    }
  }
  const apiKey = process.env.GOOGLE_API_KEY?.trim() || null
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  let url = 'https://texttospeech.googleapis.com/v1/text:synthesize'
  if (cachedVertexToken.token) {
    headers.Authorization = `Bearer ${cachedVertexToken.token}`
  } else if (apiKey) {
    url += `?key=${apiKey}`
  } else {
    throw new Error('No Google TTS credentials available')
  }
  return { url, headers }
}

async function synthesizeChirp3HdCharonMp3(
  text: string,
  locale: WalkthroughAudioLocale
): Promise<Buffer> {
  const { url, headers } = await getGoogleTtsHeadersAndUrl()
  const voiceSpec = CHIRP3_VOICE_BY_LOCALE[locale]
  const sanitized = finalizeTextForGeminiTts(text)

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      input: { text: sanitized },
      voice: {
        languageCode: voiceSpec.languageCode,
        name: voiceSpec.name,
      },
      audioConfig: {
        audioEncoding: 'MP3',
        speakingRate: 1.0,
      },
    }),
  })
  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Chirp3-HD HTTP ${res.status}: ${errText.slice(0, 240)}`)
  }
  const data = (await res.json()) as { audioContent?: string }
  if (!data.audioContent) {
    throw new Error('Chirp3-HD returned empty audioContent')
  }
  return Buffer.from(data.audioContent, 'base64')
}

async function synthesizeClip(args: {
  locale: WalkthroughAudioLocale
  hotspotId: string
  text: string
  outPath: string
  force: boolean
}): Promise<'cached' | 'chirp3' | 'gemini' | '11labs'> {
  if (!args.force && existsSync(args.outPath) && statSync(args.outPath).size >= 3000) {
    return 'cached'
  }
  mkdirSync(dirname(args.outPath), { recursive: true })

  // 1. Primary: Google Cloud Chirp 3: HD (`Charon` Studio Narrator)
  if (!chirpUnsupportedLocales.has(args.locale)) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const buf = await synthesizeChirp3HdCharonMp3(args.text, args.locale)
        if (buf.length >= 2500) {
          writeFileSync(args.outPath, buf)
          return 'chirp3'
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        if (/does not exist|not supported|INVALID_ARGUMENT|400|404/i.test(msg)) {
          console.warn(`  [chirp3 unsupported for ${args.locale} -> fallback]`)
          chirpUnsupportedLocales.add(args.locale)
          break
        }
        await new Promise((r) => setTimeout(r, 1200 * attempt))
      }
    }
  }

  // 2. Fallback: Gemini Flash TTS (`gemini-Charon`)
  const languageCode = resolveGeminiTtsLanguageCode(args.locale)
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const buf = await synthesizeGeminiFlashMp3({
        text: args.text,
        voiceId: 'gemini-Charon',
        languageCode,
        directorNotes: 'Warm, engaging, confident studio product narrator.',
      })
      if (buf.length >= 2500) {
        writeFileSync(args.outPath, buf)
        return 'gemini'
      }
    } catch {
      await new Promise((r) => setTimeout(r, 1500 * attempt))
    }
  }

  // 3. Final fallback: ElevenLabs Multilingual v2
  const buf = await synthesizeElevenLabsMp3({
    text: args.text,
    voiceId: FALLBACK_ELEVENLABS_VOICE_ID,
    stability: 0.5,
  })
  writeFileSync(args.outPath, buf)
  return '11labs'
}

async function probeDurationSec(filePath: string): Promise<number> {
  // ffmpeg prints `Duration: HH:MM:SS.xx` to stderr even when exiting with code 1 (no output file)
  try {
    await execFileAsync(FFMPEG_BIN, ['-i', filePath])
  } catch (err: any) {
    const stderr = String(err?.stderr || '')
    const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
    if (match) {
      const h = Number(match[1])
      const m = Number(match[2])
      const s = Number(match[3])
      return Number((h * 3600 + m * 60 + s).toFixed(3))
    }
  }
  throw new Error(`Unable to probe duration for ${filePath}`)
}

async function ensureSilenceFile() {
  mkdirSync(BUILD_DIR, { recursive: true })
  if (existsSync(SILENCE_MP3) && statSync(SILENCE_MP3).size > 500) return
  await execFileAsync(FFMPEG_BIN, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'anullsrc=r=24000:cl=mono',
    '-t',
    String(GAP_SEC),
    '-c:a',
    'libmp3lame',
    '-b:a',
    '64k',
    '-ar',
    '24000',
    '-ac',
    '1',
    SILENCE_MP3,
  ])
}

async function stitchChapterMp3(
  clipPaths: { hotspotId: string; path: string }[],
  outPath: string
): Promise<{ durationSec: number; cues: Record<string, ChapterCue> }> {
  mkdirSync(dirname(outPath), { recursive: true })
  const cues: Record<string, ChapterCue> = {}
  const inputs: string[] = []
  const filterInputs: string[] = []
  let cursorSec = 0

  for (let i = 0; i < clipPaths.length; i++) {
    const { hotspotId, path } = clipPaths[i]
    const dur = await probeDurationSec(path)
    const startSec = Number(cursorSec.toFixed(2))
    const endSec = Number((cursorSec + dur).toFixed(2))
    cues[hotspotId] = { startSec, endSec }

    const inputIdx = inputs.length / 2
    inputs.push('-i', path)
    filterInputs.push(`[${inputIdx}:a]`)
    cursorSec += dur

    if (i < clipPaths.length - 1) {
      const gapIdx = inputs.length / 2
      inputs.push('-i', SILENCE_MP3)
      filterInputs.push(`[${gapIdx}:a]`)
      cursorSec += GAP_SEC
    }
  }

  const filterComplex = `${filterInputs.join('')}concat=n=${filterInputs.length}:v=0:a=1[out]`
  await execFileAsync(FFMPEG_BIN, [
    '-y',
    ...inputs,
    '-filter_complex',
    filterComplex,
    '-map',
    '[out]',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '64k',
    '-ar',
    '24000',
    '-ac',
    '1',
    outPath,
  ])

  const finalDur = await probeDurationSec(outPath)
  return { durationSec: Number(finalDur.toFixed(2)), cues }
}

function writeManifestTs(manifest: ManifestMap) {
  const content = `/**
 * Auto-generated by \`scripts/generate-walkthrough-narration-7lang.ts\`.
 * Pre-rendered 7-language Studio Narrator (Chirp 3: HD Charon) chapter MP3s
 * hosted on Vercel Blob CDN with exact per-hotspot cue timestamps.
 */

export type WalkthroughAudioLocaleId = 'en' | 'es' | 'pt' | 'hi' | 'zh' | 'ar' | 'th'

export const WALKTHROUGH_AUDIO_LOCALES: readonly {
  id: WalkthroughAudioLocaleId
  code: string
  nativeLabel: string
}[] = [
  { id: 'en', code: 'EN', nativeLabel: 'English' },
  { id: 'es', code: 'ES', nativeLabel: 'Español' },
  { id: 'pt', code: 'PT', nativeLabel: 'Português' },
  { id: 'hi', code: 'HI', nativeLabel: 'हिन्दी' },
  { id: 'zh', code: 'ZH', nativeLabel: '中文' },
  { id: 'ar', code: 'AR', nativeLabel: 'العربية' },
  { id: 'th', code: 'TH', nativeLabel: 'ไทย' },
] as const

export interface WalkthroughHotspotAudioCue {
  startSec: number
  endSec: number
}

export interface WalkthroughChapterAudio {
  url: string
  durationSec: number
  cues: Record<string, WalkthroughHotspotAudioCue>
}

export function normalizeWalkthroughAudioLocale(locale?: string | null): WalkthroughAudioLocaleId {
  if (!locale) return 'en'
  const lower = locale.trim().toLowerCase()
  if (lower.startsWith('zh')) return 'zh'
  const base = lower.split(/[-_]/)[0]
  if (
    base === 'en' ||
    base === 'es' ||
    base === 'pt' ||
    base === 'hi' ||
    base === 'zh' ||
    base === 'ar' ||
    base === 'th'
  ) {
    return base
  }
  return 'en'
}

export const WALKTHROUGH_AUDIO_MANIFEST: Record<
  WalkthroughAudioLocaleId,
  Record<string, WalkthroughChapterAudio>
> = ${JSON.stringify(manifest, null, 2)}

export function getWalkthroughChapterAudio(
  subScreenId: string,
  locale?: string | null
): WalkthroughChapterAudio | null {
  const norm = normalizeWalkthroughAudioLocale(locale)
  return (
    WALKTHROUGH_AUDIO_MANIFEST[norm]?.[subScreenId] ??
    WALKTHROUGH_AUDIO_MANIFEST.en?.[subScreenId] ??
    null
  )
}
`
  writeFileSync(MANIFEST_TS_PATH, content, 'utf8')
  console.log(`\nWrote manifest -> ${MANIFEST_TS_PATH}`)
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (!existsSync(FFMPEG_BIN)) {
    throw new Error(`ffmpeg-static binary missing at ${FFMPEG_BIN}`)
  }

  console.log(`Target locales: ${opts.locales.join(', ')}`)
  const scripts = await ensureAllScripts(opts.locales, opts.forceTranslate)
  await ensureSilenceFile()

  // Stage 2: Synthesize individual hotspot clips
  const clipJobs: Array<{
    locale: WalkthroughAudioLocale
    hotspotId: string
    text: string
    outPath: string
  }> = []

  for (const locale of opts.locales) {
    for (const screen of WALKTHROUGH_SCREENS) {
      for (const sub of screen.subScreens) {
        for (const pin of sub.hotspots) {
          const text = scripts[locale]?.[pin.id] || scripts.en[pin.id]
          clipJobs.push({
            locale,
            hotspotId: pin.id,
            text,
            outPath: join(CLIPS_DIR, locale, `${pin.id}.mp3`),
          })
        }
      }
    }
  }

  console.log(`\nStage 2: Synthesizing ${clipJobs.length} studio voiceover clips (Chirp 3: HD Charon)…`)
  let doneClips = 0
  let synthCount = 0
  const stats = { cached: 0, chirp3: 0, gemini: 0, '11labs': 0 }

  await runPool(clipJobs, 8, async (job) => {
    const mode = await synthesizeClip({ ...job, force: opts.forceSynth })
    stats[mode] += 1
    doneClips += 1
    if (mode !== 'cached') synthCount += 1
    if (doneClips % 50 === 0 || doneClips === clipJobs.length) {
      console.log(
        `  [progress] ${doneClips}/${clipJobs.length} clips (chirp3=${stats.chirp3}, gemini=${stats.gemini}, 11labs=${stats['11labs']}, cached=${stats.cached})`
      )
    }
  })

  // Load existing uploaded manifest cache so partial runs preserve other locales
  let manifest: ManifestMap = {
    en: {},
    es: {},
    pt: {},
    hi: {},
    zh: {},
    ar: {},
    th: {},
  }
  if (existsSync(UPLOAD_CACHE_PATH)) {
    try {
      const cached = JSON.parse(readFileSync(UPLOAD_CACHE_PATH, 'utf8')) as Partial<ManifestMap>
      for (const loc of ALL_LOCALES) {
        if (cached[loc]) manifest[loc] = cached[loc]!
      }
    } catch {
      // ignore
    }
  }

  // Stage 3: Stitch 40 chapter MP3s per locale & upload to Vercel Blob CDN
  const chapterJobs: Array<{
    locale: WalkthroughAudioLocale
    subScreenId: string
    clipPaths: { hotspotId: string; path: string }[]
    chapterPath: string
  }> = []

  for (const locale of opts.locales) {
    for (const screen of WALKTHROUGH_SCREENS) {
      for (const sub of screen.subScreens) {
        chapterJobs.push({
          locale,
          subScreenId: sub.id,
          clipPaths: sub.hotspots.map((pin) => ({
            hotspotId: pin.id,
            path: join(CLIPS_DIR, locale, `${pin.id}.mp3`),
          })),
          chapterPath: join(CHAPTERS_DIR, locale, `${sub.id}.mp3`),
        })
      }
    }
  }

  const blobToken = process.env.BLOB_READ_WRITE_TOKEN?.trim()
  if (!opts.skipUpload && !blobToken) {
    throw new Error('BLOB_READ_WRITE_TOKEN missing for Vercel Blob upload')
  }

  console.log(
    `\nStage 3: Stitching ${chapterJobs.length} chapter MP3s with exact cue timings${opts.skipUpload ? '' : ' & uploading to Vercel Blob CDN'}…`
  )
  let doneChapters = 0

  await runPool(chapterJobs, 6, async (job) => {
    const existingEntry = manifest[job.locale]?.[job.subScreenId]
    const needStitch =
      opts.forceSynth ||
      !existsSync(job.chapterPath) ||
      !existingEntry ||
      Object.keys(existingEntry.cues || {}).length !== job.clipPaths.length

    let durationSec = existingEntry?.durationSec ?? 0
    let cues = existingEntry?.cues ?? {}

    if (needStitch) {
      const stitched = await stitchChapterMp3(job.clipPaths, job.chapterPath)
      durationSec = stitched.durationSec
      cues = stitched.cues
    }

    let url = existingEntry?.url ?? ''
    if (!opts.skipUpload && (opts.forceUpload || !url || needStitch)) {
      const blobPath = `walkthrough-atlas-vo/${job.locale}/${job.subScreenId}.mp3`
      const fileBuf = readFileSync(job.chapterPath)
      const uploaded = await put(blobPath, fileBuf, {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'audio/mpeg',
        cacheControlMaxAge: 31_536_000,
        token: blobToken,
      })
      url = uploaded.url
    }

    manifest[job.locale][job.subScreenId] = { url, durationSec, cues }
    doneChapters += 1
    if (doneChapters % 20 === 0 || doneChapters === chapterJobs.length) {
      writeFileSync(UPLOAD_CACHE_PATH, JSON.stringify(manifest, null, 2), 'utf8')
      console.log(`  [chapters] ${doneChapters}/${chapterJobs.length} stitched & published`)
    }
  })

  writeFileSync(UPLOAD_CACHE_PATH, JSON.stringify(manifest, null, 2), 'utf8')
  writeManifestTs(manifest)
  console.log(
    `\nDone! Synthesized ${synthCount} new clips, published ${chapterJobs.length} chapter MP3s across ${opts.locales.join(', ')}.`
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
