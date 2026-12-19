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
import { generateDecorLayer360 } from '@/lib/propertyTours/panorama360Pipeline'
import {
  PROPERTY_STYLE_PRESETS,
  getPropertyStyleTier,
  type Property360LayerTier,
  type PropertyLightingId,
  type PropertyRoom360DecorLayer,
  type PropertyRoom360Pack,
  type PropertyStyleId,
} from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const VALID_STYLE_IDS = new Set<PropertyStyleId>(PROPERTY_STYLE_PRESETS.map((p) => p.id))

/**
 * POST /api/property-tours/[tourId]/rooms/[roomId]/generate-decor-360
 *
 * Generates one or more pixel-locked 360° Virtual Staging / Declutter / Remodel layers
 * strictly derived FROM the room's As-Is 360° Reality Master (zero geometry drift).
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
      style?: PropertyStyleId
      styles?: PropertyStyleId[]
      lighting?: PropertyLightingId
      tier?: Property360LayerTier
      structuralMaskImage?: string
      targetResolution?: '2K' | '4K'
      customInstructions?: string
    }

    const requestedStylesRaw: PropertyStyleId[] = Array.isArray(body.styles) && body.styles.length > 0
      ? body.styles
      : body.style
        ? [body.style]
        : ['modern_coastal']

    const requestedStyles = Array.from(
      new Set(
        requestedStylesRaw.filter(
          (s): s is PropertyStyleId => VALID_STYLE_IDS.has(s) && s !== 'as_is'
        )
      )
    ).slice(0, 6)

    if (requestedStyles.length === 0) {
      return NextResponse.json(
        { error: 'Select at least one decor style (e.g. vacant_declutter, modern_coastal, japandi_zen).' },
        { status: 400 }
      )
    }

    const room = { ...rooms[roomIdx] }
    const existingPack: PropertyRoom360Pack = room.room360 ?? {
      captureMode: 'four_photo_nb3',
      asIsMasterUrl: room.panorama360Url ?? null,
      decorLayers: [],
      hotspots: [],
    }

    const asIsMasterUrl = existingPack.asIsMasterUrl || room.panorama360Url
    if (!asIsMasterUrl || !/^https?:\/\//i.test(asIsMasterUrl)) {
      return NextResponse.json(
        {
          error:
            'Synthesize or upload the room As-Is 360° Reality Master first so decor styles lock pixel-for-pixel to the real room.',
        },
        { status: 400 }
      )
    }

    const lighting: PropertyLightingId = body.lighting || 'daylight'
    const targetRes: '2K' | '4K' = body.targetResolution === '2K' ? '2K' : '4K'
    const rawCustomInstructions =
      typeof body.customInstructions === 'string'
        ? body.customInstructions.trim().slice(0, 400)
        : undefined
    const { storyLocale } = await resolveRequestStoryLocale(request, { userId: user.id })
    const customInstructions = rawCustomInstructions
      ? await englishForModel(rawCustomInstructions, storyLocale)
      : undefined

    const vertexCred = await resolveVertexCredentialForUser(user.id)

    const generatedLayers: PropertyRoom360DecorLayer[] = []
    const errors: string[] = []
    let totalCreditsCharged = 0

    for (const style of requestedStyles) {
      const stylePreset = PROPERTY_STYLE_PRESETS.find((p) => p.id === style)
      const resolvedTier = body.tier ?? getPropertyStyleTier(style)

      try {
        const metered = await executeMeteredProviderCall({
          userId: user.id,
          projectId: null,
          route: '/api/property-tours/[tourId]/rooms/[roomId]/generate-decor-360',
          provider: 'vertex',
          model: GEMINI_NANO_BANANA_STILL_MODEL_ID,
          operation:
            targetRes === '4K' ? 'gemini_nano_banana_still_4k' : 'gemini_nano_banana_still_2k',
          credentialSource: vertexCred.source,
          ref: `property_tour:${tour.id}:${room.id}:decor_360_${style}_${lighting}`,
          quoteInput: {
            kind: 'still',
            provider: 'google_vertex',
            model: GEMINI_NANO_BANANA_STILL_MODEL_ID,
            resolution: targetRes.toLowerCase(),
            imageCount: 1,
            floorCredits: IMAGE_CREDITS.SCENE_REFERENCE,
          },
          meta: {
            tourId: tour.id,
            roomId: room.id,
            kind: 'true_space_decor_360',
            style,
            lighting,
            tier: resolvedTier,
            maskedLock: Boolean(body.structuralMaskImage?.trim()),
          },
          execute: async () =>
            generateDecorLayer360({
              tourId: tour.id,
              room,
              asIsMasterUrl,
              style,
              lighting,
              tier: resolvedTier,
              structuralMaskImage: body.structuralMaskImage,
              targetResolution: targetRes,
              customInstructions,
              vertexCred,
            }),
        })

        const newLayer: PropertyRoom360DecorLayer = {
          id: `layer-${style}-${lighting}-${crypto.randomUUID().slice(0, 6)}`,
          style,
          lighting,
          tier: metered.result.tier,
          label: stylePreset?.label || style,
          panoramaUrl: metered.result.panoramaUrl,
          seamHealed: metered.result.seamHealed,
          seamL1Delta: metered.result.seamL1Delta,
          isVirtuallyModified: true,
          disclosureLabel: metered.result.disclosureLabel,
          customPrompt: rawCustomInstructions ?? null,
          creditsUsed: metered.creditsCharged,
          generatedAt: new Date().toISOString(),
        }

        const existingLayers = room.room360?.decorLayers ?? existingPack.decorLayers
        const filtered = existingLayers.filter(
          (l) => !(l.style === style && l.lighting === lighting)
        )

        room.room360 = {
          ...existingPack,
          ...(room.room360 ?? {}),
          asIsMasterUrl,
          decorLayers: [...filtered, newLayer],
        }

        generatedLayers.push(newLayer)
        totalCreditsCharged += metered.creditsCharged

        // Persist incrementally after each decor layer so partial batches survive timeouts
        rooms[roomIdx] = room
        tour.blueprint_rooms = rooms
        tour.total_generation_credits =
          Number(tour.total_generation_credits || 0) + metered.creditsCharged
        tour.available_styles = Array.from(
          new Set(['as_is', ...(tour.available_styles || []), style])
        ) as PropertyStyleId[]
        tour.available_lighting = Array.from(
          new Set([...(tour.available_lighting || ['daylight']), lighting])
        ) as PropertyLightingId[]
        tour.changed('blueprint_rooms', true)
        await tour.save()
      } catch (err: any) {
        if (err?.message === 'INSUFFICIENT_CREDITS') {
          if (generatedLayers.length === 0) {
            return NextResponse.json(
              {
                error: 'INSUFFICIENT_CREDITS',
                message: 'Insufficient credits to generate 360° decor layer.',
              },
              { status: 402 }
            )
          }
          errors.push(`${style}: Stopped early — insufficient credits for remaining styles.`)
          break
        }
        const msg = err instanceof Error ? err.message : 'Decor layer generation failed'
        console.error(`[True-Space 360 Decor] ${style} failed:`, msg)
        errors.push(`${style}: ${msg}`)
      }
    }

    return NextResponse.json({
      tour: tour.toDTO(),
      room,
      generatedLayers,
      totalCreditsCharged,
      errors: errors.length > 0 ? errors : undefined,
    })
  } catch (error: any) {
    console.error(
      '[POST /api/property-tours/[tourId]/rooms/[roomId]/generate-decor-360] Error:',
      error
    )
    return NextResponse.json(
      { error: 'Failed to generate 360° decor styles', message: error?.message },
      { status: 500 }
    )
  }
}
