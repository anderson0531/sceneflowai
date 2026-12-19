import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import { authOptions } from '@/lib/auth'
import { PropertyTour } from '@/models'
import { resolveUser } from '@/lib/userHelper'
import { ensurePropertyToursSchema } from '@/lib/database/migratePropertyTours'
import {
  generateVertexGeminiImage,
  generateVertexImageDepthMap,
  inpaintVertexImageWithMask,
  upscaleVertexImage,
} from '@/lib/vertexai/vertexImageClient'
import { uploadImageToBlob } from '@/lib/storage/blob'
import { executeMeteredProviderCall } from '@/lib/credits/meteredGateway'
import { IMAGE_CREDITS } from '@/lib/credits/creditCosts'
import { GEMINI_NANO_BANANA_STILL_MODEL_ID } from '@/lib/credits/quoteGenerationCredits'
import { resolveNanoBanana3Model } from '@/lib/config/modelConfig'
import { resolveVertexCredentialForUser } from '@/lib/byok/resolveProviderCredential'
import {
  buildProperty360EquirectangularPrompt,
  buildPropertyPerspectivePrompt,
} from '@/lib/propertyTours/hostingPolicy'
import { formatEquirectangular2To1Webp } from '@/lib/propertyTours/panorama360Pipeline'
import {
  COMPASS_DIRECTIONS,
  type CompassDirection,
  type PropertyLifestyleId,
  type PropertyLightingId,
  type PropertyStyleId,
  type PropertyVariantAsset,
} from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

/**
 * POST /api/property-tours/[tourId]/generate-room
 *
 * Cross-Angle Locked N/E/S/W Blueprint Generator:
 * 1. Generates the room's Anchor direction (default 'N') first via Gemini 3 Pro Image (2K).
 * 2. Generates E, S, W sequentially passing [Original Wall Photo, Anchor Plate] as interleaved
 *    reference images so flooring, cabinetry, wall paint, and sunlight match seamlessly across all 4 walls.
 * 3. Every plate is escrow-metered via `executeMeteredProviderCall` and persisted immediately to Vercel Blob + Postgres.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ tourId: string }> }
) {
  try {
    const session = (await getServerSession(authOptions as any)) as {
      user?: { id?: string; email?: string | null }
    } | null
    const rawId = session?.user?.id || session?.user?.email
    if (!rawId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const user = await resolveUser(rawId)
    const { tourId } = await context.params
    await ensurePropertyToursSchema()

    const tour = await PropertyTour.findOne({ where: { id: tourId, user_id: user.id } })
    if (!tour) {
      return NextResponse.json({ error: 'Property tour not found' }, { status: 404 })
    }

    const body = (await request.json().catch(() => ({}))) as {
      roomId?: string
      style?: PropertyStyleId
      lighting?: PropertyLightingId
      lifestyle?: PropertyLifestyleId
      directions?: CompassDirection[]
      customInstructions?: string
      /** Optional binary mask (white=edit, black=pixel-lock) for Nano Banana 3 masked virtual staging */
      maskImage?: string
      /** Optional Nano Banana 3 seamless 2:1 equirectangular 360° room panorama generation */
      generate360Panorama?: boolean
      /** Target resolution for the 360° room panorama ('2K' native, or '4K'/'8K' direct NB3 upscale) */
      panoramaResolution?: '2K' | '4K' | '8K'
      /** Optional Nano Banana 3 pixel-aligned metric depth map for 2.5D/3D parallax */
      generateDepthMap?: boolean
    }

    const roomId = String(body.roomId || '').trim()
    const style: PropertyStyleId = body.style || 'modern_coastal'
    const lighting: PropertyLightingId = body.lighting || 'daylight'
    const lifestyle: PropertyLifestyleId = body.lifestyle || 'architectural'

    const rooms = Array.isArray(tour.blueprint_rooms) ? [...tour.blueprint_rooms] : []
    const roomIdx = rooms.findIndex((r) => r.id === roomId)
    if (roomIdx === -1) {
      return NextResponse.json({ error: 'Room not found' }, { status: 404 })
    }

    const room = { ...rooms[roomIdx], perspectives: { ...rooms[roomIdx].perspectives } }
    const anchorDir: CompassDirection = room.anchorDirection || 'N'

    const requestedDirs: CompassDirection[] =
      Array.isArray(body.directions) && body.directions.length > 0
        ? body.directions.filter((d): d is CompassDirection => COMPASS_DIRECTIONS.includes(d))
        : [...COMPASS_DIRECTIONS]

    // Ensure Anchor direction ALWAYS runs first so E/S/W lock to it!
    const orderedDirs = [
      ...requestedDirs.filter((d) => d === anchorDir),
      ...requestedDirs.filter((d) => d !== anchorDir),
    ]

    const vertexCred = await resolveVertexCredentialForUser(user.id)
    const credentialSource = vertexCred.source

    // Check if an anchor variant already exists for this exact style+lighting+lifestyle
    let anchorImageUrl: string | null =
      room.perspectives[anchorDir]?.variants.find(
        (v) => v.style === style && v.lighting === lighting && v.lifestyle === lifestyle
      )?.imageUrl ?? null

    const rawCustomInstructions =
      typeof body.customInstructions === 'string'
        ? body.customInstructions.trim().slice(0, 400)
        : undefined
    const { storyLocale } = await resolveRequestStoryLocale(request, { userId: user.id })
    const customInstructions = rawCustomInstructions
      ? await englishForModel(rawCustomInstructions, storyLocale)
      : undefined

    const generatedDirections: CompassDirection[] = []
    const errors: string[] = []
    let totalCreditsCharged = 0

    for (const dir of orderedDirs) {
      const perspective = room.perspectives[dir]
      if (!perspective) continue

      const isAnchor = dir === anchorDir
      const originalPhoto = perspective.originalImageUrl
      const isHttpPhoto = Boolean(originalPhoto && /^https?:\/\//i.test(originalPhoto))
      const hasAnchorRef = Boolean(!isAnchor && anchorImageUrl && /^https?:\/\//i.test(anchorImageUrl))

      const referenceImages: Array<{ imageUrl: string; name: string }> = []
      if (isHttpPhoto && originalPhoto) {
        referenceImages.push({
          imageUrl: originalPhoto,
          name: `Original ${room.name} (${dir} wall architecture)`,
        })
      }
      if (hasAnchorRef && anchorImageUrl) {
        referenceImages.push({
          imageUrl: anchorImageUrl,
          name: `Approved ${room.name} (${anchorDir} Anchor style & materials lock)`,
        })
      }

      const prompt = buildPropertyPerspectivePrompt({
        room,
        direction: dir,
        style,
        lighting,
        lifestyle,
        isAnchor,
        hasOriginalPhoto: isHttpPhoto,
        hasAnchorReference: hasAnchorRef,
        customInstructions,
      })

      try {
        const nanoBanana3Model = resolveNanoBanana3Model()
        const useMaskStaging = Boolean(body.maskImage?.trim() && isHttpPhoto && originalPhoto)

        const metered = await executeMeteredProviderCall({
          userId: user.id,
          projectId: null,
          route: '/api/property-tours/[tourId]/generate-room',
          provider: 'vertex',
          model: GEMINI_NANO_BANANA_STILL_MODEL_ID,
          operation: 'gemini_nano_banana_still_2k',
          credentialSource,
          ref: `property_tour:${tour.id}:${room.id}:${dir}`,
          quoteInput: {
            kind: 'still',
            provider: 'google_vertex',
            model: GEMINI_NANO_BANANA_STILL_MODEL_ID,
            resolution: '2k',
            imageCount: 1,
            floorCredits: IMAGE_CREDITS.SCENE_REFERENCE,
          },
          meta: {
            tourId: tour.id,
            roomId: room.id,
            direction: dir,
            style,
            lighting,
            lifestyle,
            maskedStaging: useMaskStaging,
          },
          execute: async () => {
            const imgResult = useMaskStaging && originalPhoto && body.maskImage
              ? await inpaintVertexImageWithMask({
                  sourceImage: originalPhoto,
                  maskImage: body.maskImage,
                  instruction: prompt,
                  referenceImages: hasAnchorRef && anchorImageUrl
                    ? [{ imageUrl: anchorImageUrl, name: `Approved ${room.name} style lock` }]
                    : undefined,
                  aspectRatio: '16:9',
                  imageSize: '2K',
                  thinkingLevel: 'medium',
                  byokCredential: vertexCred,
                  bucketNamespace: vertexCred.bucketNamespace,
                })
              : await generateVertexGeminiImage({
                  prompt,
                  aspectRatio: '16:9',
                  imageSize: '2K',
                  modelTier: 'designer',
                  modelOverride: nanoBanana3Model,
                  thinkingLevel: 'medium',
                  referenceImages: referenceImages.length > 0 ? referenceImages : undefined,
                  byokCredential: vertexCred,
                  bucketNamespace: vertexCred.bucketNamespace,
                })
            const dataUrl = `data:${imgResult.mimeType};base64,${imgResult.imageBase64}`
            const blobUrl = await uploadImageToBlob(
              dataUrl,
              `property-tours/${tour.id}/${room.id}/${dir.toLowerCase()}-${style}-${lighting}-${lifestyle}-${Date.now()}.png`
            )
            return { blobUrl, modelId: imgResult.modelId }
          },
        })

        const newVariant: PropertyVariantAsset = {
          id: `var-${crypto.randomUUID().slice(0, 8)}`,
          style,
          lighting,
          lifestyle,
          imageUrl: metered.result.blobUrl,
          motionVideoUrl: null,
          isVirtuallyModified: style !== 'as_is' || lighting !== 'daylight' || lifestyle !== 'architectural',
          promptSummary: `${style} · ${lighting} · ${lifestyle}`,
          generatedAt: new Date().toISOString(),
          creditsUsed: metered.creditsCharged,
        }

        // Replace existing matching style+lighting+lifestyle variant or append
        const filtered = perspective.variants.filter(
          (v) => !(v.style === style && v.lighting === lighting && v.lifestyle === lifestyle)
        )
        room.perspectives[dir] = {
          ...perspective,
          variants: [newVariant, ...filtered],
        }

        if (isAnchor) {
          anchorImageUrl = metered.result.blobUrl
        }

        generatedDirections.push(dir)
        totalCreditsCharged += metered.creditsCharged

        // Persist incrementally after each wall so partial progress survives any timeout/429
        rooms[roomIdx] = room
        tour.blueprint_rooms = rooms
        tour.total_generation_credits =
          Number(tour.total_generation_credits || 0) + metered.creditsCharged
        tour.changed('blueprint_rooms', true)
        await tour.save()
      } catch (err: any) {
        if (err?.message === 'INSUFFICIENT_CREDITS') {
          if (generatedDirections.length === 0) {
            return NextResponse.json(
              {
                error: 'INSUFFICIENT_CREDITS',
                message: 'Insufficient credits to generate property perspective plates.',
              },
              { status: 402 }
            )
          }
          errors.push(`${dir}: Stopped early — insufficient credits for remaining walls.`)
          break
        }
        const msg = err instanceof Error ? err.message : 'Generation failed'
        console.error(`[PropertyTour generate-room] Wall ${dir} failed:`, msg)
        errors.push(`${dir}: ${msg}`)
      }
    }

    // -------------------------------------------------------------------------
    // OPTIONAL NANO BANANA 3 SPATIAL PACK: 360° Equirectangular Panorama + Metric Depth Map
    // -------------------------------------------------------------------------
    let panorama360Url: string | null = room.panorama360Url ?? null
    let depthMapUrl: string | null = room.depthMapUrl ?? null

    if (body.generate360Panorama) {
      const panoRefs: Array<{ imageUrl: string; name: string }> = []
      if (anchorImageUrl && /^https?:\/\//i.test(anchorImageUrl)) {
        panoRefs.push({
          imageUrl: anchorImageUrl,
          name: `Approved ${room.name} (${anchorDir} primary view)`,
        })
      }
      for (const dir of COMPASS_DIRECTIONS) {
        if (dir === anchorDir) continue
        const variantUrl = room.perspectives[dir]?.variants.find(
          (v) => v.style === style && v.lighting === lighting && v.lifestyle === lifestyle
        )?.imageUrl
        const candidateUrl = variantUrl || room.perspectives[dir]?.originalImageUrl
        if (candidateUrl && /^https?:\/\//i.test(candidateUrl) && panoRefs.length < 4) {
          panoRefs.push({
            imageUrl: candidateUrl,
            name: `${room.name} (${dir} wall reference)`,
          })
        }
      }

      const panoPrompt = buildProperty360EquirectangularPrompt({
        room,
        style,
        lighting,
        lifestyle,
        hasReferencePlates: panoRefs.length > 0,
        customInstructions,
      })
      const targetPanoRes: '2K' | '4K' | '8K' =
        body.panoramaResolution === '8K' || body.panoramaResolution === '4K'
          ? body.panoramaResolution
          : '4K'

      try {
        const nanoBanana3Model = resolveNanoBanana3Model()
        const panoMetered = await executeMeteredProviderCall({
          userId: user.id,
          projectId: null,
          route: '/api/property-tours/[tourId]/generate-room',
          provider: 'vertex',
          model: GEMINI_NANO_BANANA_STILL_MODEL_ID,
          operation:
            targetPanoRes === '8K'
              ? 'gemini_nano_banana_still_8k'
              : targetPanoRes === '4K'
                ? 'gemini_nano_banana_still_4k'
                : 'gemini_nano_banana_still_2k',
          credentialSource,
          ref: `property_tour:${tour.id}:${room.id}:360_${targetPanoRes.toLowerCase()}`,
          quoteInput: {
            kind: 'still',
            provider: 'google_vertex',
            model: GEMINI_NANO_BANANA_STILL_MODEL_ID,
            resolution: targetPanoRes.toLowerCase(),
            imageCount: 1,
            floorCredits: IMAGE_CREDITS.SCENE_REFERENCE,
          },
          meta: {
            tourId: tour.id,
            roomId: room.id,
            kind: 'panorama_360',
            targetResolution: targetPanoRes,
          },
          execute: async () => {
            const basePano = await generateVertexGeminiImage({
              prompt: panoPrompt,
              // Vertex Gemini Image accepts '21:9' (not '2:1'); Room360Viewer maps NPOT panoramas cleanly
              aspectRatio: '21:9',
              imageSize: '2K',
              modelTier: 'designer',
              modelOverride: nanoBanana3Model,
              thinkingLevel: 'high',
              referenceImages: panoRefs.length > 0 ? panoRefs : undefined,
              byokCredential: vertexCred,
              bucketNamespace: vertexCred.bucketNamespace,
            })

            let finalBuf = Buffer.from(basePano.imageBase64, 'base64')

            if (targetPanoRes === '4K' || targetPanoRes === '8K') {
              const upscaled = await upscaleVertexImage({
                sourceImage: `data:${basePano.mimeType};base64,${basePano.imageBase64}`,
                targetSize: targetPanoRes,
                byokCredential: vertexCred,
                bucketNamespace: vertexCred.bucketNamespace,
              })
              finalBuf = Buffer.from(upscaled.imageBase64, 'base64')
            }

            // Format cleanly to exact 2:1 WebGL-safe equirectangular WebP without cropping horizontal wrap edges
            const formatted = await formatEquirectangular2To1Webp(finalBuf, 4096, 88)
            const blobUrl = await uploadImageToBlob(
              `data:image/webp;base64,${formatted.webpBuffer.toString('base64')}`,
              `property-tours/${tour.id}/${room.id}/panorama-360-${targetPanoRes.toLowerCase()}-${style}-${Date.now()}.webp`
            )
            return { blobUrl, modelId: basePano.modelId }
          },
        })

        panorama360Url = panoMetered.result.blobUrl
        room.panorama360Url = panorama360Url
        const anchorPerspective = room.perspectives[anchorDir]
        if (anchorPerspective?.variants.length) {
          anchorPerspective.variants[0] = {
            ...anchorPerspective.variants[0],
            panorama360Url,
          }
        }
        totalCreditsCharged += panoMetered.creditsCharged
        rooms[roomIdx] = room
        tour.blueprint_rooms = rooms
        tour.total_generation_credits =
          Number(tour.total_generation_credits || 0) + panoMetered.creditsCharged
        tour.changed('blueprint_rooms', true)
        await tour.save()
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : '360° panorama generation failed'
        console.error('[PropertyTour generate-room] 360° panorama failed:', msg)
        errors.push(`360° Panorama: ${msg}`)
      }
    }

    if (body.generateDepthMap && (anchorImageUrl || panorama360Url)) {
      const depthSourceUrl = anchorImageUrl || panorama360Url!
      try {
        const depthMetered = await executeMeteredProviderCall({
          userId: user.id,
          projectId: null,
          route: '/api/property-tours/[tourId]/generate-room',
          provider: 'vertex',
          model: GEMINI_NANO_BANANA_STILL_MODEL_ID,
          operation: 'gemini_nano_banana_still_2k',
          credentialSource,
          ref: `property_tour:${tour.id}:${room.id}:depth_map`,
          quoteInput: {
            kind: 'still',
            provider: 'google_vertex',
            model: GEMINI_NANO_BANANA_STILL_MODEL_ID,
            resolution: '2k',
            imageCount: 1,
            floorCredits: IMAGE_CREDITS.SCENE_REFERENCE,
          },
          meta: {
            tourId: tour.id,
            roomId: room.id,
            kind: 'metric_depth_map',
          },
          execute: async () => {
            const depthRes = await generateVertexImageDepthMap({
              sourceImage: depthSourceUrl,
              mapType: 'depth',
              imageSize: '2K',
              aspectRatio: '16:9',
              byokCredential: vertexCred,
              bucketNamespace: vertexCred.bucketNamespace,
            })
            const blobUrl = await uploadImageToBlob(
              `data:${depthRes.mimeType};base64,${depthRes.imageBase64}`,
              `property-tours/${tour.id}/${room.id}/depth-map-${style}-${Date.now()}.png`
            )
            return { blobUrl, modelId: depthRes.modelId }
          },
        })

        depthMapUrl = depthMetered.result.blobUrl
        room.depthMapUrl = depthMapUrl
        const anchorPerspective = room.perspectives[anchorDir]
        if (anchorPerspective?.variants.length) {
          anchorPerspective.variants[0] = {
            ...anchorPerspective.variants[0],
            depthMapUrl,
          }
        }
        totalCreditsCharged += depthMetered.creditsCharged
        rooms[roomIdx] = room
        tour.blueprint_rooms = rooms
        tour.total_generation_credits =
          Number(tour.total_generation_credits || 0) + depthMetered.creditsCharged
        tour.changed('blueprint_rooms', true)
        await tour.save()
      } catch (err: any) {
        const msg = err instanceof Error ? err.message : 'Metric depth map generation failed'
        console.error('[PropertyTour generate-room] Depth map failed:', msg)
        errors.push(`Depth Map: ${msg}`)
      }
    }

    // Ensure style/lighting/lifestyle are listed in tour's available toggle menus
    const nextStyles = Array.from(new Set([...(tour.available_styles || ['as_is']), style]))
    const nextLighting = Array.from(new Set([...(tour.available_lighting || ['daylight']), lighting]))
    const nextLifestyles = Array.from(
      new Set([...(tour.available_lifestyles || ['architectural']), lifestyle])
    )
    tour.available_styles = nextStyles as PropertyStyleId[]
    tour.available_lighting = nextLighting as PropertyLightingId[]
    tour.available_lifestyles = nextLifestyles as PropertyLifestyleId[]
    await tour.save()

    return NextResponse.json({
      tour: tour.toDTO(),
      generatedDirections,
      panorama360Url,
      depthMapUrl,
      totalCreditsCharged,
      errors: errors.length > 0 ? errors : undefined,
    })
  } catch (error: any) {
    console.error('[POST /api/property-tours/[tourId]/generate-room] Error:', error)
    return NextResponse.json(
      { error: 'Failed to generate room perspectives', message: error?.message },
      { status: 500 }
    )
  }
}
