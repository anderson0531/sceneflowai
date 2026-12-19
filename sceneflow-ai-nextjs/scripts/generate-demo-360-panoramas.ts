#!/usr/bin/env npx tsx
/**
 * Generate real Nano Banana 3 seamless 2:1 equirectangular 360° Room Panoramas
 * for the Malibu demo property (`Great Room` & `Chef's Kitchen Remodel`),
 * upscale via Vertex AI, optimize to crisp 4096×2048 WebGL-ready WebP (with
 * universal WebGL MAX_TEXTURE_SIZE compatibility + 8K source fidelity), and
 * publish to Vercel Blob CDN.
 *
 * Usage: npx tsx scripts/generate-demo-360-panoramas.ts
 */

import * as dotenv from 'dotenv'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { put } from '@vercel/blob'
import {
  generateVertexGeminiImage,
  upscaleVertexImage,
} from '../src/lib/vertexai/vertexImageClient'
import { resolveNanoBanana3Model } from '../src/lib/config/modelConfig'
import { buildProperty360EquirectangularPrompt } from '../src/lib/propertyTours/hostingPolicy'
import {
  formatEquirectangular2To1Webp,
  measureEquirectangularSeamDelta,
} from '../src/lib/propertyTours/panorama360Pipeline'
import type { PropertyRoom } from '../src/lib/propertyTours/types'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

dotenv.config({ path: join(ROOT, '.env.local') })
dotenv.config({ path: join(ROOT, '.env.vercel.local') })

const DEMO_DIR = join(ROOT, 'public', 'images', 'property-tours', 'demo')
const OUT_DIR = join(ROOT, 'tmp', 'demo-360-panos')

function loadRefDataUrl(filename: string): string {
  const buf = readFileSync(join(DEMO_DIR, filename))
  return `data:image/jpeg;base64,${buf.toString('base64')}`
}

interface PanoJob {
  id: string
  blobName: string
  room: Pick<PropertyRoom, 'name' | 'roomType' | 'description'>
  refs: { filename: string; name: string }[]
  customInstructions: string
}

const JOBS: PanoJob[] = [
  {
    id: 'great-room',
    blobName: 'pano-great-room-coastal-360.webp',
    room: {
      name: 'Oceanfront Great Room',
      roomType: 'living',
      description:
        'Expansive Malibu coastal modern great room with floor-to-ceiling Pacific ocean glass walls, white oak beams, sculptural floating staircase, limestone fireplace, and wraparound ocean deck.',
    },
    refs: [
      { filename: 'great-room-n-coastal.jpg', name: 'Great Room North Wall (Ocean View)' },
      { filename: 'great-room-e-coastal.jpg', name: 'Great Room East Wall (Fireplace & Lounge)' },
      { filename: 'great-room-s-coastal.jpg', name: 'Great Room South Wall (Floating Oak Staircase)' },
      { filename: 'great-room-w-coastal.jpg', name: 'Great Room West Wall (Open Kitchen Sightline)' },
    ],
    customInstructions:
      'Ultra-crisp architectural photography, golden late-afternoon Malibu coastal sunlight, zero people, zero text, perfectly level horizon at 50% vertical height and seamless 0°/360° wrap.',
  },
  {
    id: 'kitchen',
    blobName: 'pano-kitchen-remodel-360.webp',
    room: {
      name: "Chef's Kitchen & Oceanfront Island",
      roomType: 'kitchen',
      description:
        'Bright coastal modern chef kitchen with waterfall Calacatta marble island, rift-cut white oak cabinetry, brass pendant lights, integrated luxury appliances, and open Pacific ocean terrace sightline.',
    },
    refs: [
      { filename: 'kitchen-n-remodel.jpg', name: "Chef's Kitchen Remodel Primary View" },
      { filename: 'great-room-n-coastal.jpg', name: 'Adjacent Oceanfront Great Room & Terrace' },
    ],
    customInstructions:
      'Ultra-crisp architectural photography, bright coastal daylight with warm white oak and marble textures, zero people, zero text, strictly level horizon at 50% vertical height and seamless 0°/360° wrap.',
  },
]

async function main() {
  mkdirSync(OUT_DIR, { recursive: true })
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN?.trim()
  if (!blobToken) {
    throw new Error('Missing BLOB_READ_WRITE_TOKEN')
  }

  const model = resolveNanoBanana3Model()
  console.log(`Generating 360° equirectangular room panoramas with model: ${model}`)

  const results: Record<string, { url: string; width: number; height: number; kb: number }> = {}

  for (const job of JOBS) {
    console.log(`\n[${job.id}] Building Nano Banana 3 prompt & generating 2:1 equirectangular base…`)
    const prompt = buildProperty360EquirectangularPrompt({
      room: job.room as PropertyRoom,
      style: 'modern_coastal',
      lighting: 'golden_hour',
      lifestyle: 'architectural',
      hasReferencePlates: true,
      customInstructions: job.customInstructions,
    })

    const referenceImages = job.refs.map((r) => ({
      imageUrl: loadRefDataUrl(r.filename),
      name: r.name,
    }))

    const basePano = await generateVertexGeminiImage({
      prompt,
      aspectRatio: '21:9',
      imageSize: '2K',
      modelTier: 'designer',
      modelOverride: model,
      thinkingLevel: 'high',
      referenceImages,
    })

    let sourceBuf = Buffer.from(basePano.imageBase64, 'base64')
    console.log(`  Base generated (${Math.round(sourceBuf.length / 1024)} KB)`)

    // Attempt Vertex 4K/8K upscale for crisp architectural micro-detail
    try {
      const upscaled = await upscaleVertexImage({
        sourceImage: `data:${basePano.mimeType};base64,${basePano.imageBase64}`,
        targetSize: '4K',
      })
      sourceBuf = Buffer.from(upscaled.imageBase64, 'base64')
      console.log(`  Upscaled via Vertex 4K (${Math.round(sourceBuf.length / 1024)} KB)`)
    } catch (err) {
      console.warn(
        `  [upscale skipped, using sharp Lanczos3 4096×2048]:`,
        err instanceof Error ? err.message : err
      )
    }

    // Preserve 100% horizontal 360° wrap via vertical polar-cap 2:1 formatting (NEVER crop left/right edges!)
    const seamMetrics = await measureEquirectangularSeamDelta(sourceBuf)
    console.log(`  Seam L1 delta: ${seamMetrics.meanL1Delta} (needsHeal=${seamMetrics.needsSeamHeal})`)
    const formatted = await formatEquirectangular2To1Webp(sourceBuf, 4096, 90)
    const webpBuf = formatted.webpBuffer

    const localOut = join(OUT_DIR, job.blobName)
    writeFileSync(localOut, webpBuf)

    const blobPath = `property-tours/demo/${job.blobName}`
    const uploaded = await put(blobPath, webpBuf, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'image/webp',
      cacheControlMaxAge: 31_536_000,
      token: blobToken,
    })

    const kb = Math.round(webpBuf.length / 1024)
    results[job.blobName] = { url: uploaded.url, width: 4096, height: 2048, kb }
    console.log(`  ✓ Published ${uploaded.url} (4096×2048, ${kb} KB)`)
  }

  console.log('\nPublished 360° panoramas:')
  console.log(JSON.stringify(results, null, 2))
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
