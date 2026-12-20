import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { PropertyTour } from '@/models'
import { resolveUser } from '@/lib/userHelper'
import { ensurePropertyToursSchema } from '@/lib/database/migratePropertyTours'
import { executeMeteredProviderCall } from '@/lib/credits/meteredGateway'
import { IMAGE_CREDITS } from '@/lib/credits/creditCosts'
import { GEMINI_NANO_BANANA_STILL_MODEL_ID } from '@/lib/credits/quoteGenerationCredits'
import { resolveNanoBanana3Model } from '@/lib/config/modelConfig'
import { resolveVertexCredentialForUser } from '@/lib/byok/resolveProviderCredential'
import { generateVertexGeminiImage } from '@/lib/vertexai/vertexImageClient'
import { fetchReferenceImageAsBase64 } from '@/lib/storage/fetchReferenceImage'
import { uploadImageToBlob } from '@/lib/storage/blob'
import {
  COMPASS_DIRECTIONS,
  PROPERTY_AUTO_PREP_PRESETS,
  type CompassDirection,
  type PropertyAutoPrepPresetId,
  type PropertyAutoPreppedPhoto,
  type PropertyRoom360Pack,
} from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const VALID_PRESETS = new Map(PROPERTY_AUTO_PREP_PRESETS.map((p) => [p.id, p]))

/**
 * POST /api/property-tours/[tourId]/rooms/[roomId]/auto-prep-photos
 *
 * AI "Auto-Prep Raw Agent Photos" Pass:
 * Solves unprepped/cluttered/dark agent smartphone photos by producing MLS-ready
 * 2D enhancements (Auto-HDR & Cleanup, Sunny Blue Sky, Day-to-Dusk Twilight, or
 * 2D Virtual Declutter) while preserving the original unedited photos intact for
 * AB 723 / MLS provenance compliance.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ tourId: string; roomId: string }> }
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
    const { tourId, roomId } = await context.params
    await ensurePropertyToursSchema()

    const tour = await PropertyTour.findOne({ where: { id: tourId, user_id: user.id } })
    if (!tour) {
      return NextResponse.json({ error: 'Property tour not found' }, { status: 404 })
    }

    const rooms = Array.isArray(tour.blueprint_rooms) ? [...tour.blueprint_rooms] : []
    const roomIdx = rooms.findIndex((r) => r.id === roomId)
    if (roomIdx === -1) {
      return NextResponse.json({ error: 'Room not found' }, { status: 404 })
    }

    const body = (await request.json().catch(() => ({}))) as {
      preset?: PropertyAutoPrepPresetId
      directions?: CompassDirection[]
      customInstructions?: string
    }

    const presetSpec = VALID_PRESETS.get(body.preset ?? 'mls_hdr_prep')
    if (!presetSpec) {
      return NextResponse.json({ error: 'Invalid Auto-Prep preset.' }, { status: 400 })
    }

    const room = { ...rooms[roomIdx] }
    const requestedDirs: CompassDirection[] =
      Array.isArray(body.directions) && body.directions.length > 0
        ? body.directions.filter((d): d is CompassDirection => COMPASS_DIRECTIONS.includes(d))
        : [...COMPASS_DIRECTIONS]

    const candidates = requestedDirs
      .map((dir) => ({
        dir,
        originalUrl: room.perspectives?.[dir]?.originalImageUrl ?? null,
      }))
      .filter((c): c is { dir: CompassDirection; originalUrl: string } =>
        Boolean(c.originalUrl && /^https?:\/\//i.test(c.originalUrl))
      )

    if (candidates.length === 0) {
      return NextResponse.json(
        {
          error:
            'Upload at least 1 raw room photo (N/E/S/W) before running AI Auto-Prep photo enhancement.',
        },
        { status: 400 }
      )
    }

    const vertexCred = await resolveVertexCredentialForUser(user.id)
    const modelId = resolveNanoBanana3Model()
    const customNote =
      typeof body.customInstructions === 'string' && body.customInstructions.trim()
        ? ` Additional photographer instruction: ${body.customInstructions.trim().slice(0, 260)}`
        : ''

    const existingPack: PropertyRoom360Pack = room.room360 ?? {
      captureMode: 'four_photo_nb3',
      asIsMasterUrl: room.panorama360Url ?? null,
      decorLayers: [],
      hotspots: [],
    }
    const nextPrepped: PropertyAutoPreppedPhoto[] = [...(existingPack.autoPreppedPhotos ?? [])]
    const created: PropertyAutoPreppedPhoto[] = []
    let totalCreditsCharged = 0

    for (const candidate of candidates) {
      const refBase64 = await fetchReferenceImageAsBase64(candidate.originalUrl)
      const prompt = [
        `ROOM: ${room.name} (${candidate.dir} camera angle).`,
        presetSpec.promptGuidance,
        customNote,
        'OUTPUT QUALITY: Crisp photorealistic architectural real estate photography, sharp edges, natural light, zero text, zero watermarks.',
      ]
        .filter(Boolean)
        .join('\n')

      const metered = await executeMeteredProviderCall({
        userId: user.id,
        category: 'image_gen',
        operation: 'property_tour_auto_prep_photo',
        modelId: GEMINI_NANO_BANANA_STILL_MODEL_ID,
        credentialSource: vertexCred.source,
        floorCredits: IMAGE_CREDITS.SCENE_REFERENCE,
        metadata: {
          tourId,
          roomId,
          direction: candidate.dir,
          preset: presetSpec.id,
        },
        execute: async () => {
          const dataUrl = await generateVertexGeminiImage(prompt, {
            model: modelId,
            aspectRatio: '16:9',
            imageSize: '2K',
            referenceImages: [
              {
                referenceId: 1,
                base64Image: refBase64,
                mimeType: 'image/jpeg',
                subjectDescription: `Raw agent smartphone photo of ${room.name} (${candidate.dir} angle)`,
              },
            ],
            credential: vertexCred,
          })
          return {
            result: dataUrl,
            usage: { modelId: GEMINI_NANO_BANANA_STILL_MODEL_ID, images: 1 },
          }
        },
      })

      const enhancedUrl = await uploadImageToBlob(
        metered.result,
        `property-tours/${tour.slug}/auto-prep-${roomId}-${candidate.dir.toLowerCase()}-${presetSpec.id}-${Date.now()}.png`
      )

      const entry: PropertyAutoPreppedPhoto = {
        id: `prep-${crypto.randomBytes(5).toString('hex')}`,
        direction: candidate.dir,
        preset: presetSpec.id,
        label: `${presetSpec.shortLabel} (${candidate.dir})`,
        originalUrl: candidate.originalUrl,
        enhancedUrl,
        disclosureLabel: presetSpec.disclosureLabel,
        isVirtuallyModified: presetSpec.isVirtuallyModified,
        creditsUsed: metered.creditsCharged,
        generatedAt: new Date().toISOString(),
      }

      const replaceIdx = nextPrepped.findIndex(
        (p) => p.direction === candidate.dir && p.preset === presetSpec.id
      )
      if (replaceIdx >= 0) nextPrepped[replaceIdx] = entry
      else nextPrepped.unshift(entry)

      created.push(entry)
      totalCreditsCharged += metered.creditsCharged
    }

    room.room360 = {
      ...existingPack,
      autoPreppedPhotos: nextPrepped,
    }
    rooms[roomIdx] = room
    tour.blueprint_rooms = rooms
    tour.changed('blueprint_rooms', true)
    tour.total_generation_credits = (tour.total_generation_credits || 0) + totalCreditsCharged
    await tour.save()

    return NextResponse.json({
      tour: tour.toDTO(),
      room,
      preppedPhotos: created,
      creditsCharged: totalCreditsCharged,
    })
  } catch (error: any) {
    console.error('[POST /api/property-tours/[tourId]/rooms/[roomId]/auto-prep-photos] Error:', error)
    const msg = error?.message || 'Auto-Prep photo enhancement failed'
    const status = /insufficient credits/i.test(msg) ? 402 : 500
    return NextResponse.json({ error: msg }, { status })
  }
}
