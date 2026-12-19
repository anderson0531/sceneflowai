import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import { authOptions } from '@/lib/auth'
import { PropertyTour } from '@/models'
import { resolveUser } from '@/lib/userHelper'
import { ensurePropertyToursSchema } from '@/lib/database/migratePropertyTours'
import { executeMeteredProviderCall } from '@/lib/credits/meteredGateway'
import { IMAGE_CREDITS } from '@/lib/credits/creditCosts'
import { GEMINI_NANO_BANANA_STILL_MODEL_ID } from '@/lib/credits/quoteGenerationCredits'
import { resolveVertexCredentialForUser } from '@/lib/byok/resolveProviderCredential'
import {
  analyzeRoomSourcePhotosWithGemini,
  synthesizeAsIsRoom360,
} from '@/lib/propertyTours/panorama360Pipeline'
import {
  getDefaultDisclosureForTier,
  getRoomSourcePhotos,
  type PropertyRoom360DecorLayer,
  type PropertyRoom360Pack,
} from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

/**
 * POST /api/property-tours/[tourId]/rooms/[roomId]/synthesize-360
 *
 * True-Space 360° Reality Master Synthesizer:
 * - action = 'vision_qa_only': Runs pre-flight Gemini Vision QA across the 4 uploaded real room
 *   photos to verify they depict the same physical room and extract an Architectural Room Ledger.
 * - action = 'approve_master': Stamps the room's As-Is 360° Master as approved for decor staging.
 * - default ('synthesize'): Synthesizes a zero-seam 2:1 As-Is 360° Reality Master strictly from
 *   the customer's real uploaded photos via Nano Banana 3 + Roll-and-Mask Seam Healer + 4K WebP.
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
      action?: 'synthesize' | 'vision_qa_only' | 'approve_master'
      targetResolution?: '2K' | '4K' | '8K'
      forceSeamHeal?: boolean
      runVisionQa?: boolean
      customInstructions?: string
    }

    const room = { ...rooms[roomIdx] }
    const existingPack: PropertyRoom360Pack = room.room360 ?? {
      captureMode: 'four_photo_nb3',
      asIsMasterUrl: room.panorama360Url ?? null,
      decorLayers: [],
      hotspots: [],
    }

    if (body.action === 'approve_master') {
      if (!existingPack.asIsMasterUrl) {
        return NextResponse.json(
          { error: 'Generate or upload an As-Is 360° Master before approving.' },
          { status: 400 }
        )
      }
      room.room360 = {
        ...existingPack,
        asIsApprovedAt: new Date().toISOString(),
      }
      rooms[roomIdx] = room
      tour.blueprint_rooms = rooms
      tour.changed('blueprint_rooms', true)
      await tour.save()
      return NextResponse.json({ tour: tour.toDTO(), room })
    }

    const sourcePhotos = getRoomSourcePhotos(room).filter((p) => /^https?:\/\//i.test(p.url))
    if (sourcePhotos.length === 0) {
      return NextResponse.json(
        {
          error:
            'Upload at least 1 real room photo (4 clockwise photos recommended: Front 0°, Right 90°, Rear 180°, Left 270°) before synthesizing a True-Space 360° room.',
        },
        { status: 400 }
      )
    }

    if (body.action === 'vision_qa_only') {
      const ledger = await analyzeRoomSourcePhotosWithGemini({
        roomName: room.name,
        sourcePhotos,
      })
      room.room360 = {
        ...existingPack,
        architecturalLedger: ledger,
      }
      rooms[roomIdx] = room
      tour.blueprint_rooms = rooms
      tour.changed('blueprint_rooms', true)
      await tour.save()
      return NextResponse.json({ tour: tour.toDTO(), ledger, sourcePhotoCount: sourcePhotos.length })
    }

    const targetRes: '2K' | '4K' | '8K' =
      body.targetResolution === '2K' || body.targetResolution === '8K'
        ? body.targetResolution
        : '4K'

    const rawCustomInstructions =
      typeof body.customInstructions === 'string'
        ? body.customInstructions.trim().slice(0, 400)
        : undefined
    const { storyLocale } = await resolveRequestStoryLocale(request, { userId: user.id })
    const customInstructions = rawCustomInstructions
      ? await englishForModel(rawCustomInstructions, storyLocale)
      : undefined

    const vertexCred = await resolveVertexCredentialForUser(user.id)

    const metered = await executeMeteredProviderCall({
      userId: user.id,
      projectId: null,
      route: '/api/property-tours/[tourId]/rooms/[roomId]/synthesize-360',
      provider: 'vertex',
      model: GEMINI_NANO_BANANA_STILL_MODEL_ID,
      operation:
        targetRes === '8K'
          ? 'gemini_nano_banana_still_8k'
          : targetRes === '4K'
            ? 'gemini_nano_banana_still_4k'
            : 'gemini_nano_banana_still_2k',
      credentialSource: vertexCred.source,
      ref: `property_tour:${tour.id}:${room.id}:as_is_360_${targetRes.toLowerCase()}`,
      quoteInput: {
        kind: 'still',
        provider: 'google_vertex',
        model: GEMINI_NANO_BANANA_STILL_MODEL_ID,
        resolution: targetRes.toLowerCase(),
        imageCount: 2, // Covers base 2K synthesis + seam heal / 4K upscale
        floorCredits: IMAGE_CREDITS.SCENE_REFERENCE * 2,
      },
      meta: {
        tourId: tour.id,
        roomId: room.id,
        kind: 'true_space_as_is_360',
        sourcePhotoCount: sourcePhotos.length,
        targetResolution: targetRes,
      },
      execute: async () =>
        synthesizeAsIsRoom360({
          tourId: tour.id,
          room,
          sourcePhotos,
          targetResolution: targetRes,
          runVisionQa: body.runVisionQa !== false,
          forceSeamHeal: Boolean(body.forceSeamHeal),
          customInstructions,
          vertexCred,
        }),
    })

    const result = metered.result
    const now = new Date().toISOString()

    const asIsLayer: PropertyRoom360DecorLayer = {
      id: `layer-as-is-${crypto.randomUUID().slice(0, 8)}`,
      style: 'as_is',
      lighting: 'daylight',
      tier: 'as_is',
      label: 'Real Room (As-Is)',
      panoramaUrl: result.panoramaUrl,
      master8kUrl: result.master8kUrl,
      seamHealed: result.seamHealed,
      seamL1Delta: result.seamL1Delta,
      isVirtuallyModified: false,
      disclosureLabel: getDefaultDisclosureForTier('as_is'),
      creditsUsed: metered.creditsCharged,
      generatedAt: now,
    }

    const otherLayers = existingPack.decorLayers.filter(
      (l) => l.tier !== 'as_is' && l.style !== 'as_is'
    )

    room.panorama360Url = result.panoramaUrl
    room.room360 = {
      ...existingPack,
      captureMode: 'four_photo_nb3',
      asIsMasterUrl: result.panoramaUrl,
      asIsApprovedAt: null, // Producer explicitly approves after inspecting 180° seam
      seamHealed: result.seamHealed,
      seamL1Delta: result.seamL1Delta,
      architecturalLedger: result.ledger,
      decorLayers: [asIsLayer, ...otherLayers],
    }

    rooms[roomIdx] = room
    tour.blueprint_rooms = rooms
    tour.total_generation_credits =
      Number(tour.total_generation_credits || 0) + metered.creditsCharged
    const nextStyles = Array.from(new Set(['as_is', ...(tour.available_styles || [])]))
    tour.available_styles = nextStyles as typeof tour.available_styles
    tour.changed('blueprint_rooms', true)
    await tour.save()

    return NextResponse.json({
      tour: tour.toDTO(),
      room,
      panoramaUrl: result.panoramaUrl,
      master8kUrl: result.master8kUrl,
      seamHealed: result.seamHealed,
      seamL1Delta: result.seamL1Delta,
      ledger: result.ledger,
      creditsCharged: metered.creditsCharged,
    })
  } catch (error: any) {
    if (error?.message === 'INSUFFICIENT_CREDITS') {
      return NextResponse.json(
        {
          error: 'INSUFFICIENT_CREDITS',
          message: 'Insufficient credits to synthesize True-Space 360° Reality Master.',
        },
        { status: 402 }
      )
    }
    console.error('[POST /api/property-tours/[tourId]/rooms/[roomId]/synthesize-360] Error:', error)
    return NextResponse.json(
      { error: 'Failed to synthesize 360° room', message: error?.message },
      { status: 500 }
    )
  }
}
