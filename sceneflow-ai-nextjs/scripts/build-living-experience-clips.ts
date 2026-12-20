#!/usr/bin/env npx tsx
/**
 * Generate Room-Grounded Living Experience Motion Vignettes (Veo 3.1 I2V)
 * Anchored directly to the real source room photos of:
 *   1. $185K 4-Room Urban Condo (/tour/condo)
 *   2. $2.45M Santa Barbara Architectural Residence (/tour/flagship)
 *
 * Uploads finished 16:9 MP4 clips to Vercel Blob CDN and saves URLs to
 * tmp/living-experience-manifest.json so both showcases prove:
 *   "True 360° Room + Virtual Declutter/Decor + Living Experience Motion Visualizations"
 */

import * as dotenv from 'dotenv'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { put } from '@vercel/blob'
import {
  downloadVideoFile,
  generateVideoWithVeo,
  waitForVideoCompletion,
} from '../src/lib/gemini/videoClient'
import { CONDO_SHOWCASE_MANIFEST } from '../src/lib/propertyTours/condoMediaManifest'
import { FLAGSHIP_SHOWCASE_MANIFEST } from '../src/lib/propertyTours/flagshipMediaManifest'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
dotenv.config({ path: join(ROOT, '.env.local') })
dotenv.config({ path: join(ROOT, '.env.vercel.local') })

interface ClipSpec {
  key: string
  blobPath: string
  startFrameUrl: string
  prompt: string
}

const CLIPS: ClipSpec[] = [
  {
    key: 'condo-living-family',
    blobPath: 'property-tours/condo/01-living/living-family-evening.mp4',
    startFrameUrl: CONDO_SHOWCASE_MANIFEST.rooms['condo-living'].sourcePhotos.N,
    prompt:
      'Smooth slow cinematic architectural camera glide inside this exact sunlit 2-bedroom apartment living room, keeping the exact white sliding glass balcony door, vertical blinds, honey-oak floors, beige walls, and right-side window with blinds 100% locked. A warm, smiling young couple in casual weekend clothes relaxes comfortably on the living room sofa enjoying coffee and conversation while warm afternoon sunlight streams through the balcony slider. Natural handheld-free gimbal motion, lifelike architectural lifestyle film, zero text, zero watermarks.',
  },
  {
    key: 'condo-balcony-morning',
    blobPath: 'property-tours/condo/04-balcony/living-morning-coffee.mp4',
    startFrameUrl: CONDO_SHOWCASE_MANIFEST.rooms['condo-balcony'].sourcePhotos.N,
    prompt:
      'Smooth gentle architectural camera drift on this exact covered 3rd-floor apartment balcony, keeping the exact dark metal railing, poured concrete deck, brick neighboring buildings, and lush green courtyard trees 100% identical. A person sits peacefully at a small bistro table sipping warm morning coffee as a soft breeze gently sways the green maple leaves outside in golden morning sunlight. Calm private enjoyment lifestyle visualization, zero text, zero watermarks.',
  },
  {
    key: 'flagship-living-family',
    blobPath: 'property-tours/flagship/01-living/living-family-gathering.mp4',
    startFrameUrl: FLAGSHIP_SHOWCASE_MANIFEST.rooms['flagship-living'].sourcePhotos.N,
    prompt:
      'Smooth cinematic architectural gimbal glide inside this exact vaulted Great Room, keeping the exact pale white-oak ceiling beams, matte-black tri-panel glass sliders opening to the limestone courtyard and live oak trees, and wide-plank white oak flooring 100% unchanged. A joyful multi-generational adult family gathers comfortably across the living area and patio doorway, laughing and sharing a relaxed Sunday afternoon together in warm natural California daylight. Photorealistic architectural lifestyle cinema, zero text, zero watermarks.',
  },
  {
    key: 'flagship-living-cocktail',
    blobPath: 'property-tours/flagship/01-living/living-cocktail-party.mp4',
    startFrameUrl: FLAGSHIP_SHOWCASE_MANIFEST.rooms['flagship-living'].sourcePhotos.N,
    prompt:
      'Smooth cinematic camera glide inside this exact vaulted Great Room transitioning into warm golden-hour entertaining ambiance, keeping the exact white oak ceiling beams, matte-black tri-panel glass sliders, built-in oak shelving, and courtyard live oaks 100% locked. Well-dressed adult friends mingle warmly with wine and cocktail glasses indoors and flowing out through the open sliders onto the limestone terrace at sunset. Natural candid entertaining motion, photorealistic real estate cinema, zero text, zero watermarks.',
  },
  {
    key: 'flagship-kitchen-dinner',
    blobPath: 'property-tours/flagship/02-kitchen/living-private-dinner.mp4',
    startFrameUrl: FLAGSHIP_SHOWCASE_MANIFEST.rooms['flagship-kitchen'].sourcePhotos.N,
    prompt:
      'Smooth cinematic architectural gimbal glide inside this exact bright kitchen, keeping the exact rift-cut white oak cabinetry, honed light quartzite center island, stainless range, and black-framed garden sink window 100% identical. A private chef and smiling adult hosts prepare fresh coastal Mediterranean dinner dishes and pour wine around the quartzite island in warm late-afternoon sunlight. Candid joyful culinary lifestyle film, zero text, zero watermarks.',
  },
  {
    key: 'flagship-courtyard-enjoyment',
    blobPath: 'property-tours/flagship/04-courtyard/living-private-enjoyment.mp4',
    startFrameUrl: FLAGSHIP_SHOWCASE_MANIFEST.rooms['flagship-courtyard'].sourcePhotos.N,
    prompt:
      'Smooth serene architectural camera drift beneath this exact covered western red cedar loggia and pale limestone courtyard, keeping the exact cedar beams, limestone pavers, and mature California live oaks 100% locked. A couple relaxes peacefully on outdoor teak lounge seating reading and enjoying a quiet sunlit morning breeze through the live oak canopy. High-craft tranquil private enjoyment visualization, zero text, zero watermarks.',
  },
]

async function fetchAsRawPngBase64(url: string): Promise<string> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to fetch startFrame (${res.status}): ${url}`)
  const buf = Buffer.from(await res.arrayBuffer())
  const pngBuf = await sharp(buf).resize(1280, 720, { fit: 'cover' }).png().toBuffer()
  return pngBuf.toString('base64')
}

async function runOne(spec: ClipSpec): Promise<{ key: string; url: string | null; error?: string }> {
  console.log(`[LivingExp] Starting ${spec.key}...`)
  try {
    const startFrameBase64 = await fetchAsRawPngBase64(spec.startFrameUrl)
    const startRes = await generateVideoWithVeo(spec.prompt, {
      aspectRatio: '16:9',
      durationSeconds: 8,
      quality: 'fast',
      startFrame: startFrameBase64,
      personGeneration: 'allow_adult',
    })

    let finalRes = startRes
    if (startRes.status !== 'COMPLETED' && startRes.operationName) {
      finalRes = await waitForVideoCompletion(startRes.operationName, 360, 10, {
        initialDelaySeconds: 18,
      })
    }

    if (finalRes.status !== 'COMPLETED' || !finalRes.videoUrl) {
      throw new Error(finalRes.error || `Veo status=${finalRes.status}`)
    }

    const buf = await downloadVideoFile(finalRes.videoUrl)
    if (!buf || buf.length < 50_000) {
      throw new Error(`Downloaded MP4 too small (${buf?.length ?? 0} bytes)`)
    }

    const uploaded = await put(spec.blobPath, buf, {
      access: 'public',
      contentType: 'video/mp4',
      addRandomSuffix: false,
      allowOverwrite: true,
    })

    console.log(`[LivingExp] ✓ ${spec.key} -> ${uploaded.url} (${(buf.length / 1024 / 1024).toFixed(2)} MB)`)
    return { key: spec.key, url: uploaded.url }
  } catch (err: any) {
    console.error(`[LivingExp] ✗ ${spec.key} failed:`, err?.message || err, err?.cause || '')
    return { key: spec.key, url: null, error: err?.message || String(err) }
  }
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length)
  const targets = onlyArg ? CLIPS.filter((c) => c.key === onlyArg) : CLIPS
  const outDir = join(ROOT, 'tmp')
  mkdirSync(outDir, { recursive: true })
  const outPath = join(outDir, 'living-experience-manifest.json')

  // Run 2 at a time to stay respectful of Vertex Veo concurrency limits
  const results: Record<string, string> = {}
  const errors: Record<string, string> = {}

  for (let i = 0; i < targets.length; i += 2) {
    const batch = targets.slice(i, i + 2)
    const batchRes = await Promise.all(batch.map(runOne))
    for (const r of batchRes) {
      if (r.url) results[r.key] = r.url
      else errors[r.key] = r.error || 'unknown error'
    }
    writeFileSync(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), clips: results, errors }, null, 2))
  }

  console.log(`\nDone! ${Object.keys(results).length}/${targets.length} clips published -> ${outPath}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
