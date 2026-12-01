#!/usr/bin/env tsx
/**
 * SceneFlow Immersive Tour™ — Local Stitch & Vercel Blob CDN Publisher (Zero AI Spend)
 *
 * Companion to `docs/IMMERSIVE_TOUR_PRODUCTION_SCRIPT.md`.
 * After generating video/audio/plate assets manually in Google Flow, Veo 3, Whisk,
 * or ElevenLabs and dropping them into `public/media/property-tours/demo/` (or `demo/plates/`):
 *
 *   1. Automatically detects multi-part clips named `*-part1.mp4`, `*-part2.mp4`, `*-part3.mp4`...
 *      and stitches them into `<base>.mp4` via bundled `ffmpeg-static` (H.264 + AAC + faststart).
 *   2. Scans all final `.mp4`, `.mp3`, and `plate-*.jpg` assets in `public/media/property-tours/demo/`.
 *   3. Uploads any new (or `--force` overwritten) files to Vercel Blob CDN (`property-tours/demo/...`).
 *   4. Auto-updates `src/lib/propertyTours/demoMediaUrls.ts` so the live player immediately
 *      streams your new 30s-60s clips, plates, and narrations with zero manual edits.
 *
 * Usage:
 *   npm run tour:publish-local -- --dry-run
 *   npm run tour:publish-local
 *   npm run tour:publish-local -- --filter=office --force
 *   npm run tour:publish-local -- --stitch-only
 */

import * as dotenv from 'dotenv'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DEMO_MEDIA_URLS } from '../src/lib/propertyTours/demoMediaUrls'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env.development.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env.production.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env.vercel.local') })

const ROOT = process.cwd()
const MEDIA_DIR = path.resolve(ROOT, 'public/media/property-tours/demo')
const PLATES_DIR = path.join(MEDIA_DIR, 'plates')
const FFMPEG_BIN = fs.existsSync(path.join(ROOT, 'node_modules/ffmpeg-static/ffmpeg'))
  ? path.join(ROOT, 'node_modules/ffmpeg-static/ffmpeg')
  : 'ffmpeg'

function getFlag(argv: string[], name: string): string | undefined {
  const prefix = `--${name}=`
  const found = argv.find((a) => a.startsWith(prefix))
  return found ? found.slice(prefix.length) : undefined
}

function convertWavToMp3(wavPath: string, mp3Path: string): void {
  execFileSync(
    FFMPEG_BIN,
    [
      '-y',
      '-i',
      wavPath,
      '-vn',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '128k',
      '-ar',
      '44100',
      '-ac',
      '2',
      mp3Path,
    ],
    { stdio: 'pipe' }
  )
}

function stitchVideoParts(partFiles: string[], outPath: string): void {
  // Single-pass filter_complex concat at native 24fps / 48kHz PCM -> single continuous AAC encode.
  // Eliminates cumulative per-part AAC priming drift and 24->30fps judder so Agent Sync lip-sync
  // stays sample-accurate across all parts.
  const inputArgs: string[] = ['-y']
  const filterParts: string[] = []
  const concatInputs: string[] = []

  for (let i = 0; i < partFiles.length; i++) {
    inputArgs.push('-i', partFiles[i])
    filterParts.push(
      `[${i}:v]fps=24,scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,setpts=PTS-STARTPTS[v${i}]`
    )
    filterParts.push(
      `[${i}:a]aresample=48000:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS[a${i}]`
    )
    concatInputs.push(`[v${i}][a${i}]`)
  }

  const filterComplex = `${filterParts.join(';')};${concatInputs.join('')}concat=n=${partFiles.length}:v=1:a=1[vout][aout]`

  execFileSync(
    FFMPEG_BIN,
    [
      ...inputArgs,
      '-filter_complex',
      filterComplex,
      '-map',
      '[vout]',
      '-map',
      '[aout]',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p',
      '-r',
      '24',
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
      outPath,
    ],
    { stdio: 'pipe' }
  )
}

function optimizeMp4ForWeb(mp4Path: string, opts: { isMutedStageClip: boolean }): { beforeBytes: number; afterBytes: number; replaced: boolean } {
  const beforeBytes = fs.statSync(mp4Path).size
  const tmpPath = `${mp4Path}.opt-tmp.mp4`
  const vf = 'fps=24,scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p'
  const args: string[] = [
    '-y',
    '-i',
    mp4Path,
    '-vf',
    vf,
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    opts.isMutedStageClip ? '23' : '22',
    '-pix_fmt',
    'yuv420p',
    '-r',
    '24',
  ]

  if (opts.isMutedStageClip) {
    args.push('-an')
  } else {
    args.push(
      '-af',
      'aresample=48000:async=1:first_pts=0',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ar',
      '48000',
      '-ac',
      '2'
    )
  }
  args.push('-movflags', '+faststart', tmpPath)

  try {
    execFileSync(FFMPEG_BIN, args, { stdio: 'pipe' })
    const afterBytes = fs.statSync(tmpPath).size
    if (afterBytes > 0 && afterBytes < beforeBytes) {
      fs.renameSync(tmpPath, mp4Path)
      return { beforeBytes, afterBytes, replaced: true }
    }
    fs.rmSync(tmpPath, { force: true })
    return { beforeBytes, afterBytes: beforeBytes, replaced: false }
  } catch (err) {
    fs.rmSync(tmpPath, { force: true })
    throw err
  }
}

const HEAVY_MP4_THRESHOLD_BYTES = 8 * 1024 * 1024 // 8 MB — auto-optimize oversized raw MP4s for fast mobile playback

function writeDemoMediaUrlsRegistry(merged: Record<string, string>): void {
  const filePath = path.resolve(ROOT, 'src/lib/propertyTours/demoMediaUrls.ts')
  const sortedKeys = Object.keys(merged).sort()
  const lines = sortedKeys.map((k) => `  '${k}': '${merged[k]}',`).join('\n')
  const content = `/**
 * Public Vercel Blob CDN URLs for SceneFlow Immersive Tour™ Demo Media
 *
 * Includes:
 * - In-Scene Agent Sync presenter videos across spaces & languages (EN / ES / JA / TH)
 * - Veo 3 / Flow architectural aerial, N->E->S->W pan, 30s-60s overview, redesign, event & addition clips
 * - Studio EN / ES / JA / TH room narrations, 27 deep-dive feature chapters & cardinal walls
 * - Bespoke 2K plates, buyer lifestyle recommendations & ambient background music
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
  console.log(`\n✓ Updated src/lib/propertyTours/demoMediaUrls.ts (${sortedKeys.length} registered CDN assets)`)
}

async function main() {
  const argv = process.argv.slice(2)
  const dryRun = argv.includes('--dry-run')
  const force = argv.includes('--force')
  const stitchOnly = argv.includes('--stitch-only')
  const optimizeHeavy = argv.includes('--optimize-heavy')
  const filter = (getFlag(argv, 'filter') || '').trim().toLowerCase()

  fs.mkdirSync(MEDIA_DIR, { recursive: true })

  console.log('======================================================================')
  console.log(' SceneFlow Immersive Tour™ — Local Stitch & Vercel Blob CDN Publisher')
  console.log('======================================================================')

  const registryPath = path.resolve(ROOT, 'src/lib/propertyTours/demoMediaUrls.ts')
  const registryMtime = fs.existsSync(registryPath) ? fs.statSync(registryPath).mtimeMs : 0
  const refreshedFiles = new Set<string>()

  // 1. Discover & stitch any *-part1.mp4, *-part2.mp4, ... groups
  const topFiles = fs.readdirSync(MEDIA_DIR)
  const partGroups = new Map<string, Array<{ part: number; fullPath: string }>>()
  const partRegex = /^(.+)-part(\d+)\.mp4$/i

  for (const name of topFiles) {
    const match = name.match(partRegex)
    if (!match) continue
    const base = `${match[1]}.mp4`
    if (filter && !base.toLowerCase().includes(filter)) continue
    const list = partGroups.get(base) || []
    list.push({ part: Number(match[2]), fullPath: path.join(MEDIA_DIR, name) })
    partGroups.set(base, list)
  }

  if (partGroups.size > 0) {
    console.log(`\nMulti-part video groups detected: ${partGroups.size}`)
    for (const [targetName, parts] of partGroups.entries()) {
      parts.sort((a, b) => a.part - b.part)
      const outPath = path.join(MEDIA_DIR, targetName)
      const latestPartMtime = Math.max(...parts.map((p) => fs.statSync(p.fullPath).mtimeMs))
      const outExists = fs.existsSync(outPath)
      const outMtime = outExists ? fs.statSync(outPath).mtimeMs : 0

      if ((outExists && outMtime >= latestPartMtime && !force) || (DEMO_MEDIA_URLS[targetName] && latestPartMtime <= registryMtime && !outExists && !force)) {
        console.log(`  [UP-TO-DATE] ${targetName} (${parts.length} parts · already published)`)
        continue
      }

      if (dryRun) {
        console.log(
          `  [DRY-RUN STITCH] ${targetName} <- ${parts.map((p) => path.basename(p.fullPath)).join(' + ')}`
        )
        refreshedFiles.add(targetName)
        continue
      }

      console.log(`  ▶ Stitching ${targetName} from ${parts.length} parts...`)
      stitchVideoParts(
        parts.map((p) => p.fullPath),
        outPath
      )
      refreshedFiles.add(targetName)
      const sizeMb = (fs.statSync(outPath).size / (1024 * 1024)).toFixed(2)
      console.log(`  ✓ Stitched ${targetName} (${sizeMb} MB)`)
    }
  }

  // 1b. Auto-convert any new or updated .wav audio files into web-ready 128 kbps .mp3
  const wavFiles = fs.readdirSync(MEDIA_DIR).filter((n) => n.toLowerCase().endsWith('.wav'))
  const wavToConvert: Array<{ wavName: string; mp3Name: string; wavPath: string; mp3Path: string; isOverwrite: boolean }> = []
  for (const wavName of wavFiles) {
    if (filter && !wavName.toLowerCase().includes(filter)) continue
    const mp3Name = wavName.replace(/\.wav$/i, '.mp3')
    const wavPath = path.join(MEDIA_DIR, wavName)
    const mp3Path = path.join(MEDIA_DIR, mp3Name)
    const wavMtime = fs.statSync(wavPath).mtimeMs
    const alreadyRegistered = Boolean(DEMO_MEDIA_URLS[mp3Name])
    const isNewerThanRegistry = wavMtime > registryMtime
    if (!alreadyRegistered || isNewerThanRegistry || force) {
      wavToConvert.push({
        wavName,
        mp3Name,
        wavPath,
        mp3Path,
        isOverwrite: alreadyRegistered,
      })
    }
  }

  if (wavToConvert.length > 0) {
    console.log(`\nWAV -> MP3 audio conversions queued: ${wavToConvert.length}`)
    for (const item of wavToConvert) {
      if (dryRun) {
        console.log(
          `  [DRY-RUN WAV->MP3] ${item.wavName} -> ${item.mp3Name}${item.isOverwrite ? ' (UPGRADED OVERWRITE)' : ''}`
        )
        refreshedFiles.add(item.mp3Name)
        continue
      }
      const mp3Exists = fs.existsSync(item.mp3Path)
      const mp3Mtime = mp3Exists ? fs.statSync(item.mp3Path).mtimeMs : 0
      const wavMtime = fs.statSync(item.wavPath).mtimeMs
      if (!mp3Exists || wavMtime > mp3Mtime || force) {
        convertWavToMp3(item.wavPath, item.mp3Path)
        const kb = Math.round(fs.statSync(item.mp3Path).size / 1024)
        console.log(`  ✓ Converted ${item.wavName} -> ${item.mp3Name} (${kb} KB)`)
      }
      refreshedFiles.add(item.mp3Name)
    }
  }

  // 1c. Optimize heavy (>8 MB) raw MP4s into fast-streaming 720p H.264 (+faststart, -an for muted stage clips)
  const mp4ForOpt = fs
    .readdirSync(MEDIA_DIR)
    .filter((n) => n.endsWith('.mp4') && !partRegex.test(n) && !n.includes('agent-elena-presenter'))
    .filter((n) => !filter || n.toLowerCase().includes(filter))
    .filter((n) => {
      const fullPath = path.join(MEDIA_DIR, n)
      if (!fs.statSync(fullPath).isFile()) return false
      const size = fs.statSync(fullPath).size
      const isNewOrUntracked = !DEMO_MEDIA_URLS[n] || fs.statSync(fullPath).mtimeMs > registryMtime
      return size > HEAVY_MP4_THRESHOLD_BYTES && (optimizeHeavy || isNewOrUntracked)
    })

  if (mp4ForOpt.length > 0) {
    console.log(`\nHeavy MP4 web optimizations queued (>8 MB): ${mp4ForOpt.length}`)
    for (const name of mp4ForOpt) {
      const fullPath = path.join(MEDIA_DIR, name)
      const isMutedStageClip = /^clip-/i.test(name)
      const beforeMb = (fs.statSync(fullPath).size / (1024 * 1024)).toFixed(2)
      if (dryRun) {
        console.log(
          `  [DRY-RUN OPTIMIZE] ${name} (${beforeMb} MB -> 720p H.264${isMutedStageClip ? ' muted' : ' + 48kHz AAC'})`
        )
        refreshedFiles.add(name)
        continue
      }
      console.log(`  ▶ Optimizing ${name} (${beforeMb} MB)...`)
      const res = optimizeMp4ForWeb(fullPath, { isMutedStageClip })
      const afterMb = (res.afterBytes / (1024 * 1024)).toFixed(2)
      const pct = Math.round((1 - res.afterBytes / res.beforeBytes) * 100)
      console.log(
        `  ✓ Optimized ${name}: ${beforeMb} MB -> ${afterMb} MB (-${pct}%)`
      )
      if (res.replaced) {
        refreshedFiles.add(name)
      }
    }
  }

  if (stitchOnly) {
    console.log('\nDone (--stitch-only).')
    return
  }

  // 2. Collect publishable media files (skip intermediate *-partN.mp4 and temporary files)
  const candidates: Array<{ filename: string; fullPath: string; contentType: string; isOverwrite: boolean }> = []
  const refreshedTop = fs.readdirSync(MEDIA_DIR)
  for (const name of refreshedTop) {
    if (partRegex.test(name)) continue
    if (name.includes('agent-elena-presenter')) continue
    if (filter && !name.toLowerCase().includes(filter)) continue
    const fullPath = path.join(MEDIA_DIR, name)
    if (!fs.statSync(fullPath).isFile()) continue

    const isOverwrite = Boolean(DEMO_MEDIA_URLS[name])
    if (name.endsWith('.mp4')) {
      candidates.push({ filename: name, fullPath, contentType: 'video/mp4', isOverwrite })
    } else if (name.endsWith('.mp3')) {
      candidates.push({ filename: name, fullPath, contentType: 'audio/mpeg', isOverwrite })
    } else if (/^plate-.*\.jpe?g$/i.test(name)) {
      candidates.push({ filename: name, fullPath, contentType: 'image/jpeg', isOverwrite })
    }
  }

  if (fs.existsSync(PLATES_DIR)) {
    for (const name of fs.readdirSync(PLATES_DIR)) {
      if (!/^plate-.*\.jpe?g$/i.test(name)) continue
      if (filter && !name.toLowerCase().includes(filter)) continue
      const fullPath = path.join(PLATES_DIR, name)
      if (!fs.statSync(fullPath).isFile()) continue
      if (!candidates.some((c) => c.filename === name)) {
        candidates.push({
          filename: name,
          fullPath,
          contentType: 'image/jpeg',
          isOverwrite: Boolean(DEMO_MEDIA_URLS[name]),
        })
      }
    }
  }

  // In dry-run, also include planned stitched/converted files so preview reflects full upload count
  if (dryRun) {
    for (const planned of refreshedFiles) {
      if (!candidates.some((c) => c.filename === planned)) {
        candidates.push({
          filename: planned,
          fullPath: path.join(MEDIA_DIR, planned),
          contentType: planned.endsWith('.mp4') ? 'video/mp4' : 'audio/mpeg',
          isOverwrite: Boolean(DEMO_MEDIA_URLS[planned]),
        })
      }
    }
  }

  const toUpload = candidates.filter(
    (c) =>
      force ||
      refreshedFiles.has(c.filename) ||
      !DEMO_MEDIA_URLS[c.filename] ||
      (fs.existsSync(c.fullPath) && fs.statSync(c.fullPath).mtimeMs > registryMtime)
  )
  console.log(
    `\nPublishable local assets: ${candidates.length} total · ${toUpload.length} pending upload (${candidates.length - toUpload.length} already registered)`
  )

  if (toUpload.length === 0) {
    console.log('Nothing new to upload. Use --force to re-upload modified files.')
    return
  }

  if (dryRun) {
    for (const item of toUpload) {
      const kb = fs.existsSync(item.fullPath) ? Math.round(fs.statSync(item.fullPath).size / 1024) : 0
      console.log(
        `  [DRY-RUN UPLOAD] ${item.filename} (${kb > 0 ? `${kb} KB` : 'pending build'}, ${item.contentType})${item.isOverwrite ? ' [OVERWRITE + CACHE-BUST]' : ''}`
      )
    }
    return
  }

  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    throw new Error('BLOB_READ_WRITE_TOKEN is not set in .env.local')
  }
  const { put } = await import('@vercel/blob')
  const merged: Record<string, string> = { ...DEMO_MEDIA_URLS }
  const cacheBustTag = String(Math.floor(Date.now() / 1000))

  for (const item of toUpload) {
    const buf = fs.readFileSync(item.fullPath)
    const blob = await put(`property-tours/demo/${item.filename}`, buf, {
      access: 'public',
      contentType: item.contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60 * 60 * 24 * 365,
    })
    const finalUrl = item.isOverwrite ? `${blob.url}?v=${cacheBustTag}` : blob.url
    merged[item.filename] = finalUrl
    writeDemoMediaUrlsRegistry(merged)
    console.log(`  ✓ Uploaded ${item.filename} (${Math.round(buf.length / 1024)} KB) -> ${finalUrl}`)
  }
}

main().catch((err) => {
  console.error('[publish-tour-local-media] Fatal error:', err)
  process.exit(1)
})
