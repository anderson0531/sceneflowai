#!/usr/bin/env tsx
/**
 * SceneFlow Immersive Tour™ — Thai Voice Quality Review & 20-Slot Multilingual Agent Sync Pipeline
 *
 * Completes full EN / ES / JA / TH In-Scene Agent Sync coverage across all 5 demo rooms (20 clips total):
 *   - Existing (6):  aerial(en), great-room(en,es,ja), kitchen(en), terrace(en)
 *   - Missing (14):  great-room(th), aerial(es,ja,th), kitchen(es,ja,th),
 *                    primary-suite(en,es,ja,th), terrace(es,ja,th)
 *
 * Modes:
 *   1. --mode=thai-samples
 *      Generates 3 short Thai review MP3s (Gemini Studio TTS, Google Chirp 3 HD, Edge PremwadeeNeural)
 *      in `public/media/property-tours/demo/thai-samples/` so you can audition and pick the best Thai voice.
 *
 *   2. --mode=thai-audio --engine=gemini|chirp3|edge [--upload-blob]
 *      Synthesizes all 5 Thai room narration & advisor MP3 tracks with the chosen voice engine,
 *      optionally uploads them to Vercel Blob CDN, and updates `src/lib/propertyTours/demoMediaUrls.ts`.
 *
 *   3. --mode=agent-sync [--langs=en,es,ja,th] [--rooms=aerial,great-room,kitchen,primary-suite,terrace] [--engine=gemini] [--upload-blob] [--dry-run]
 *      Generates missing In-Scene Agent Sync videos:
 *      - Uses audio-driven lip-sync (`fal-ai/sync-lipsync/v2`) onto each room's base EN presenter video
 *        so Thai / Spanish / Japanese speech uses 100% native approved studio TTS tones while keeping
 *        Elena Vance's face, wardrobe, and room lighting identical across all 4 languages.
 *      - For `primary-suite` (which has no base EN presenter clip yet), upload a base Veo 3 presenter clip
 *        `agent-sync-primary-suite-en.mp4` to Vercel Blob & `demoMediaUrls.ts` first, then run this script to
 *        lip-sync ES/JA/TH automatically.
 *
 * Usage:
 *   npx tsx scripts/generate-tour-agent-sync.ts --mode=thai-samples
 *   npx tsx scripts/generate-tour-agent-sync.ts --mode=thai-audio --engine=gemini --upload-blob
 *   npx tsx scripts/generate-tour-agent-sync.ts --mode=agent-sync --dry-run
 *   npx tsx scripts/generate-tour-agent-sync.ts --mode=agent-sync --langs=th --rooms=great-room --upload-blob
 */

import * as dotenv from 'dotenv'
import fs from 'node:fs'
import path from 'node:path'
import { DEMO_MEDIA_URLS, getOptionalDemoMediaUrl } from '../src/lib/propertyTours/demoMediaUrls'
import { buildPublicDemoPropertyTourDTO } from '../src/lib/propertyTours/hostingPolicy'
import { DEMO_ROOM_KEY_TO_ID, type DemoRoomKey } from '../src/lib/propertyTours/tourNarration'
import { synthesizeGeminiFlashMp3 } from '../src/lib/tts/geminiFlashTts'
import { getVertexAIAuthToken } from '../src/lib/vertexai/client'
import type { PropertyLanguageCode } from '../src/lib/propertyTours/types'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env.development.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env.production.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env.vercel.local') })

const ALL_ROOMS: readonly DemoRoomKey[] = [
  'aerial',
  'great-room',
  'kitchen',
  'primary-suite',
  'terrace',
] as const
const ALL_LANGS: readonly PropertyLanguageCode[] = ['en', 'es', 'ja', 'th'] as const

type RunMode = 'thai-samples' | 'thai-audio' | 'agent-sync'
type ThaiEngine = 'gemini' | 'chirp3' | 'edge'

function getFlag(argv: string[], name: string): string | undefined {
  const prefix = `--${name}=`
  const found = argv.find((a) => a.startsWith(prefix))
  return found ? found.slice(prefix.length) : undefined
}

async function synthChirp3Thai(script: string): Promise<Buffer> {
  let accessToken: string | null = null
  try {
    accessToken = await getVertexAIAuthToken()
  } catch {
    /* fallback to API key */
  }
  const apiKey = process.env.GOOGLE_API_KEY?.trim() || null
  if (!accessToken && !apiKey) {
    throw new Error('Google Cloud TTS auth unavailable (need Vertex service account or GOOGLE_API_KEY)')
  }
  const url = accessToken
    ? 'https://texttospeech.googleapis.com/v1beta1/text:synthesize'
    : `https://texttospeech.googleapis.com/v1beta1/text:synthesize?key=${apiKey}`
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      input: { text: script },
      voice: { languageCode: 'th-TH', name: 'th-TH-Chirp3-HD-Aoede' },
      audioConfig: { audioEncoding: 'MP3', speakingRate: 0.96 },
    }),
  })
  if (!res.ok) {
    throw new Error(`Google Chirp3-HD HTTP ${res.status}: ${(await res.text()).slice(0, 240)}`)
  }
  const data = (await res.json()) as { audioContent?: string }
  if (!data.audioContent) throw new Error('Google Chirp3-HD returned empty audioContent')
  return Buffer.from(data.audioContent, 'base64')
}

async function synthEdgeThai(script: string): Promise<Buffer> {
  const { EdgeTTS } = await import('edge-tts-universal')
  const tts = new EdgeTTS(script, 'th-TH-PremwadeeNeural')
  const result = await tts.synthesize()
  return Buffer.from(await result.audio.arrayBuffer())
}

async function synthGeminiThai(script: string, isAgent: boolean): Promise<Buffer> {
  return synthesizeGeminiFlashMp3({
    text: script,
    voiceId: isAgent ? 'gemini-Aoede' : 'gemini-Kore',
    languageCode: 'th-TH',
    audioType: isAgent ? 'dialogue' : 'narration',
    directorNotes:
      'Speak as a refined, warm native Bangkok Thai luxury real estate advisor (female). Natural polite Thai prosody, crisp authentic Thai five-tone pronunciation, unhurried welcoming pace, zero foreign accent.',
  })
}

async function synthesizeThai(script: string, engine: ThaiEngine, isAgent: boolean): Promise<Buffer> {
  if (engine === 'chirp3') return synthChirp3Thai(script)
  if (engine === 'edge') return synthEdgeThai(script)
  return synthGeminiThai(script, isAgent)
}

async function uploadBufferToVercelBlob(
  filename: string,
  buffer: Buffer,
  contentType: string
): Promise<string> {
  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    throw new Error('BLOB_READ_WRITE_TOKEN is not set')
  }
  const { put } = await import('@vercel/blob')
  const blob = await put(`property-tours/demo/${filename}`, buffer, {
    access: 'public',
    contentType,
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60 * 60 * 24 * 365,
  })
  return blob.url
}

function registerDemoMediaUrls(entries: Record<string, string>): void {
  const filePath = path.resolve(process.cwd(), 'src/lib/propertyTours/demoMediaUrls.ts')
  const merged: Record<string, string> = { ...DEMO_MEDIA_URLS, ...entries }
  const sortedKeys = Object.keys(merged).sort()
  const lines = sortedKeys.map((k) => `  '${k}': '${merged[k]}',`).join('\n')
  const content = `/**
 * Public Vercel Blob CDN URLs for SceneFlow Immersive Tour™ Demo Media
 *
 * Hosted on Vercel Blob CDN (100% Vercel-native, zero git repo bloat, zero marginal AI playback cost).
 */
export const DEMO_MEDIA_URLS: Record<string, string> = {
${lines}
}

export function getDemoMediaUrl(filename: string): string {
  return DEMO_MEDIA_URLS[filename] || \`/media/property-tours/demo/\${filename}\`
}

/**
 * Returns the live Vercel Blob CDN URL if the asset has been pre-rendered and registered
 * in \`DEMO_MEDIA_URLS\`, or \`null\` otherwise (allowing clean fallback to portrait + TTS audio).
 */
export function getOptionalDemoMediaUrl(filename: string): string | null {
  return DEMO_MEDIA_URLS[filename] ?? null
}
`
  fs.writeFileSync(filePath, content, 'utf8')
  console.log(`  ✓ Updated ${filePath} (${sortedKeys.length} registered CDN assets)`)
}

async function runFalSyncLipSync(args: {
  baseVideoUrl: string
  audioUrl: string
}): Promise<Buffer> {
  const falKey = process.env.FAL_API_KEY?.trim()
  if (!falKey) {
    throw new Error('FAL_API_KEY is not set — required for audio-driven lip-sync')
  }
  const { fal } = await import('@fal-ai/client')
  fal.config({ credentials: falKey })

  const result = (await fal.subscribe('fal-ai/sync-lipsync/v2', {
    input: {
      video_url: args.baseVideoUrl,
      audio_url: args.audioUrl,
      sync_mode: 'cut_off',
    },
    logs: true,
  })) as { data?: { video?: { url?: string } }; video?: { url?: string } }

  const outUrl = result?.data?.video?.url || result?.video?.url
  if (!outUrl) {
    throw new Error(`fal-ai/sync-lipsync/v2 returned no video URL: ${JSON.stringify(result).slice(0, 300)}`)
  }
  const res = await fetch(outUrl)
  if (!res.ok) throw new Error(`Failed to download lip-sync video HTTP ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

async function main() {
  const argv = process.argv.slice(2)
  const mode = (getFlag(argv, 'mode') as RunMode) || 'agent-sync'
  const engine = (getFlag(argv, 'engine') as ThaiEngine) || 'gemini'
  const uploadBlob = argv.includes('--upload-blob')
  const dryRun = argv.includes('--dry-run')
  const force = argv.includes('--force')

  const rawRooms = (getFlag(argv, 'rooms') || ALL_ROOMS.join(','))
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is DemoRoomKey => (ALL_ROOMS as readonly string[]).includes(s))
  const rawLangs = (getFlag(argv, 'langs') || ALL_LANGS.join(','))
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is PropertyLanguageCode => (ALL_LANGS as readonly string[]).includes(s))

  const tour = buildPublicDemoPropertyTourDTO('demo')
  const outDir = path.resolve(process.cwd(), 'public/media/property-tours/demo')
  fs.mkdirSync(outDir, { recursive: true })

  // --------------------------------------------------------------------------
  // MODE 1: Generate 3 side-by-side Thai voice review samples
  // --------------------------------------------------------------------------
  if (mode === 'thai-samples') {
    const samplesDir = path.join(outDir, 'thai-samples')
    fs.mkdirSync(samplesDir, { recursive: true })
    const greatRoom = tour.rooms.find((r) => r.id === DEMO_ROOM_KEY_TO_ID['great-room'])!
    const sampleScript = greatRoom.narrationByLanguage?.th?.script || ''
    console.log('====================================================================')
    console.log(' Generating 3 Thai Voice Quality Comparison Samples (Great Room)')
    console.log('====================================================================')
    console.log(`Script: ${sampleScript}\n`)

    for (const eng of ['gemini', 'chirp3', 'edge'] as const) {
      const target = path.join(samplesDir, `great-room-th-${eng}.mp3`)
      if (dryRun) {
        console.log(`  [DRY-RUN] Would write ${target}`)
        continue
      }
      try {
        const buf = await synthesizeThai(sampleScript, eng, false)
        fs.writeFileSync(target, buf)
        console.log(`  ✓ ${path.basename(target)} (${Math.round(buf.length / 1024)} KB)`)
      } catch (err: unknown) {
        console.warn(`  ⚠ ${eng} failed:`, err instanceof Error ? err.message : err)
      }
    }
    console.log(`\nAudition samples in: ${samplesDir}`)
    return
  }

  // --------------------------------------------------------------------------
  // MODE 2: Generate all 5 Thai room narration & advisor MP3 tracks
  // --------------------------------------------------------------------------
  if (mode === 'thai-audio') {
    console.log(`Generating Thai audio tracks (${engine}) for rooms: ${rawRooms.join(', ')}`)
    const uploaded: Record<string, string> = {}

    for (const roomKey of rawRooms) {
      const room = tour.rooms.find((r) => r.id === DEMO_ROOM_KEY_TO_ID[roomKey])
      if (!room) continue

      const pairs: Array<{ filename: string; script: string; isAgent: boolean }> = [
        {
          filename: `narration-${roomKey}-th.mp3`,
          script: room.narrationByLanguage?.th?.script || '',
          isAgent: false,
        },
        {
          filename: `agent-${roomKey}-th.mp3`,
          script: room.agentSyncByLanguage?.th?.script || '',
          isAgent: true,
        },
      ]

      for (const item of pairs) {
        if (!item.script) continue
        const localPath = path.join(outDir, item.filename)
        if (dryRun) {
          console.log(`  [DRY-RUN ${engine}] ${item.filename} -> "${item.script.slice(0, 60)}..."`)
          continue
        }
        const buf = await synthesizeThai(item.script, engine, item.isAgent)
        fs.writeFileSync(localPath, buf)
        console.log(`  ✓ Synthesized ${item.filename} (${Math.round(buf.length / 1024)} KB)`)
        if (uploadBlob) {
          const url = await uploadBufferToVercelBlob(item.filename, buf, 'audio/mpeg')
          uploaded[item.filename] = url
          console.log(`    ↳ Uploaded -> ${url}`)
        }
      }
    }

    if (uploadBlob && Object.keys(uploaded).length > 0) {
      registerDemoMediaUrls(uploaded)
    }
    return
  }

  // --------------------------------------------------------------------------
  // MODE 3: Complete the 20-slot (5 rooms × EN/ES/JA/TH) Agent Sync Matrix
  // --------------------------------------------------------------------------
  console.log('====================================================================')
  console.log(' SceneFlow Immersive Tour™ — 20-Slot Multilingual Agent Sync Matrix')
  console.log('====================================================================')

  const missing: Array<{ roomKey: DemoRoomKey; lang: PropertyLanguageCode; filename: string }> = []
  for (const roomKey of rawRooms) {
    for (const lang of rawLangs) {
      const filename = `agent-sync-${roomKey}-${lang}.mp4`
      const existing = getOptionalDemoMediaUrl(filename)
      if (!existing || force) {
        missing.push({ roomKey, lang, filename })
      } else {
        console.log(`  [EXISTS] ${filename}`)
      }
    }
  }

  console.log(`\nMissing Agent Sync clips to produce: ${missing.length}`)
  for (const job of missing) {
    const baseEnUrl = getOptionalDemoMediaUrl(`agent-sync-${job.roomKey}-en.mp4`)
    const audioFilename =
      job.lang === 'th' ? `agent-${job.roomKey}-th.mp3` : `narration-${job.roomKey}-${job.lang}.mp3`
    const audioUrl = getOptionalDemoMediaUrl(audioFilename) || getOptionalDemoMediaUrl(`narration-${job.roomKey}-${job.lang}.mp3`)
    console.log(
      `  • ${job.filename} | baseEN: ${baseEnUrl ? 'READY' : 'NEEDS BASE VEO CLIP'} | audio: ${audioUrl ? 'CDN READY' : `WILL SYNTH (${job.lang})`}`
    )
  }

  if (dryRun) {
    console.log('\n[DRY-RUN] No API calls executed. Re-run without --dry-run (and with --upload-blob) to render.')
    return
  }

  const uploadedVideos: Record<string, string> = {}
  for (const job of missing) {
    const baseEnUrl = getOptionalDemoMediaUrl(`agent-sync-${job.roomKey}-en.mp4`)
    if (!baseEnUrl) {
      console.warn(
        `  ⚠ Skipping ${job.filename}: base presenter clip agent-sync-${job.roomKey}-en.mp4 not yet uploaded to Vercel Blob.`
      )
      continue
    }

    let audioUrl =
      getOptionalDemoMediaUrl(`agent-${job.roomKey}-${job.lang}.mp3`) ||
      getOptionalDemoMediaUrl(`narration-${job.roomKey}-${job.lang}.mp3`)

    if (!audioUrl && job.lang === 'th') {
      const room = tour.rooms.find((r) => r.id === DEMO_ROOM_KEY_TO_ID[job.roomKey])
      const script = room?.agentSyncByLanguage?.th?.script || room?.narrationByLanguage?.th?.script
      if (script) {
        console.log(`  ↳ Synthesizing Thai audio (${engine}) for ${job.filename}...`)
        const mp3Buf = await synthesizeThai(script, engine, true)
        audioUrl = await uploadBufferToVercelBlob(`agent-${job.roomKey}-th.mp3`, mp3Buf, 'audio/mpeg')
        uploadedVideos[`agent-${job.roomKey}-th.mp3`] = audioUrl
      }
    }

    if (!audioUrl) {
      console.warn(`  ⚠ Skipping ${job.filename}: no CDN audio URL found for ${job.roomKey} (${job.lang})`)
      continue
    }

    console.log(`  ▶ Lip-syncing ${job.filename} via fal-ai/sync-lipsync/v2...`)
    const mp4Buffer = await runFalSyncLipSync({ baseVideoUrl: baseEnUrl, audioUrl })
    const localMp4Path = path.join(outDir, job.filename)
    fs.writeFileSync(localMp4Path, mp4Buffer)
    console.log(`  ✓ Rendered ${job.filename} (${(mp4Buffer.length / (1024 * 1024)).toFixed(2)} MB)`)

    if (uploadBlob) {
      const cdnUrl = await uploadBufferToVercelBlob(job.filename, mp4Buffer, 'video/mp4')
      uploadedVideos[job.filename] = cdnUrl
      console.log(`    ↳ Uploaded -> ${cdnUrl}`)
    }
  }

  if (uploadBlob && Object.keys(uploadedVideos).length > 0) {
    registerDemoMediaUrls(uploadedVideos)
  }
}

main().catch((err) => {
  console.error('[generate-tour-agent-sync] Fatal error:', err)
  process.exit(1)
})
