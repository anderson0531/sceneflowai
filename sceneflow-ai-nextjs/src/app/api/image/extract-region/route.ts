/**
 * Master Plate 8K Upscale & Region Crop-to-Reference API
 *
 * Implements the "1 Master Plate → Zoom & Extract References" continuity workflow:
 * 1. Optionally upscales the source plate to 4K or 8K via Nano Banana 3 (`task: 'UPSCALE'`)
 *    and persists the high-res master to Vercel Blob for `$0` reuse on future crops.
 * 2. Extracts the requested normalized region (`{ x, y, width, height }`) server-side with `sharp`.
 * 3. Uploads the cropped reference plate to Vercel Blob and returns both URLs + pixel dimensions.
 */

import { NextRequest, NextResponse } from 'next/server'
import { upscaleVertexImage } from '@/lib/vertexai/vertexImageClient'
import {
  cropMasterPlateBuffer,
  type NormalizedCropRegion,
} from '@/lib/imagen/masterPlateCrop'
import { uploadImageToBlob } from '@/lib/storage/blob'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

interface ExtractRegionRequestBody {
  /** Source master image (HTTPS URL or base64 data URL) */
  sourceImage: string
  /** Normalized [0, 1] crop region */
  region: NormalizedCropRegion
  /** Optional Nano Banana 3 direct upscale prior to cropping */
  upscaleBeforeCrop?: 'none' | '4K' | '8K'
  /** Optional descriptive label for blob filename */
  label?: string
  blobPrefix?: string
}

async function resolveSourceImageBuffer(sourceImage: string): Promise<Buffer> {
  const trimmed = sourceImage.trim()
  if (trimmed.startsWith('data:')) {
    const match = trimmed.match(/^data:[^;]+;base64,(.+)$/)
    if (!match?.[1]) {
      throw new Error('Invalid base64 data URL for sourceImage')
    }
    return Buffer.from(match[1], 'base64')
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('sourceImage must be an HTTP(S) URL or base64 data URL')
  }
  const resp = await fetch(trimmed)
  if (!resp.ok) {
    throw new Error(`Failed to fetch source image (${resp.status})`)
  }
  const arrayBuf = await resp.arrayBuffer()
  return Buffer.from(arrayBuf)
}

function sanitizeSlug(raw?: string): string {
  const cleaned = (raw || 'region')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return cleaned || 'region'
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as ExtractRegionRequestBody
    const {
      sourceImage,
      region,
      upscaleBeforeCrop = 'none',
      label,
      blobPrefix = 'master-crop',
    } = body

    if (!sourceImage?.trim()) {
      return NextResponse.json({ error: 'Missing required field: sourceImage' }, { status: 400 })
    }
    if (
      !region ||
      typeof region.x !== 'number' ||
      typeof region.y !== 'number' ||
      typeof region.width !== 'number' ||
      typeof region.height !== 'number' ||
      region.width <= 0 ||
      region.height <= 0
    ) {
      return NextResponse.json(
        { error: 'Invalid region. Provide normalized { x, y, width, height } in (0, 1].' },
        { status: 400 }
      )
    }

    const slug = sanitizeSlug(label)
    const timestamp = Date.now()

    let masterBuffer: Buffer
    let masterImageUrl = sourceImage
    let wasUpscaled = false
    let upscaleModelId: string | undefined

    if (upscaleBeforeCrop === '4K' || upscaleBeforeCrop === '8K') {
      console.log(`[Extract Region API] Upscaling master plate to ${upscaleBeforeCrop} via Nano Banana 3...`)
      const upscaled = await upscaleVertexImage({
        sourceImage,
        targetSize: upscaleBeforeCrop,
      })
      upscaleModelId = upscaled.modelId
      wasUpscaled = true
      masterBuffer = Buffer.from(upscaled.imageBase64, 'base64')
      const masterFilename = `${blobPrefix}-master-${upscaleBeforeCrop.toLowerCase()}-${timestamp}.png`
      masterImageUrl = await uploadImageToBlob(upscaled.imageBase64, masterFilename)
      console.log(`[Extract Region API] Saved ${upscaleBeforeCrop} master plate to blob: ${masterImageUrl}`)
    } else {
      masterBuffer = await resolveSourceImageBuffer(sourceImage)
    }

    const cropped = await cropMasterPlateBuffer(masterBuffer, region)
    const croppedFilename = `${blobPrefix}-${slug}-${cropped.cropDimensions.width}x${cropped.cropDimensions.height}-${timestamp}.png`
    const croppedImageUrl = await uploadImageToBlob(
      cropped.buffer.toString('base64'),
      croppedFilename
    )

    console.log(
      `[Extract Region API] Extracted ${cropped.cropDimensions.width}x${cropped.cropDimensions.height} crop from ${cropped.masterDimensions.width}x${cropped.masterDimensions.height} master`
    )

    return NextResponse.json({
      success: true,
      croppedImageUrl,
      masterImageUrl,
      wasUpscaled,
      upscaleTarget: wasUpscaled ? upscaleBeforeCrop : undefined,
      model: upscaleModelId,
      masterDimensions: cropped.masterDimensions,
      cropDimensions: cropped.cropDimensions,
    })
  } catch (error: unknown) {
    console.error('[Extract Region API] Failed:', error)
    const message = error instanceof Error ? error.message : 'Failed to extract region from master plate'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
