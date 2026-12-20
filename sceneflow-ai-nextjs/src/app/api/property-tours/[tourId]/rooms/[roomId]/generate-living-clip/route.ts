import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import sharp from 'sharp'
import { put } from '@vercel/blob'
import { authOptions } from '@/lib/auth'
import { PropertyTour } from '@/models'
import { resolveUser } from '@/lib/userHelper'
import { ensurePropertyToursSchema } from '@/lib/database/migratePropertyTours'
import { CreditService } from '@/services/CreditService'
import {
  downloadVideoFile,
  generateVideoWithVeo,
  waitForVideoCompletion,
} from '@/lib/gemini/videoClient'
import { TOUR_PRICING_UNIT_CREDITS } from '@/lib/propertyTours/tourPricingCalculator'
import {
  PROPERTY_LIVING_EXPERIENCE_PRESETS,
  type PropertyLivingExperiencePresetId,
  type PropertyRoom360LivingExperience,
  type PropertyRoom360Pack,
} from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const PRESET_MAP = new Map(PROPERTY_LIVING_EXPERIENCE_PRESETS.map((p) => [p.id, p]))

/**
 * POST /api/property-tours/[tourId]/rooms/[roomId]/generate-living-clip
 *
 * 1-Click Studio "Generate Living Motion Clip" (Veo 3.1 I2V):
 * Anchors a 6–8s HD lifestyle motion vignette directly onto the room's verified
 * source photograph (Family Gathering, Sunset Cocktail Party, Private Dinner,
 * Morning Coffee, Work From Home, or custom vision), uploads to Vercel Blob CDN,
 * meters credits cleanly, and attaches directly to `room.room360.livingExperiences`.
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
      preset?: PropertyLivingExperiencePresetId
      customPrompt?: string
      customLabel?: string
    }

    const presetSpec = PRESET_MAP.get(body.preset ?? 'family_gathering') ?? PROPERTY_LIVING_EXPERIENCE_PRESETS[0]
    const room = { ...rooms[roomIdx] }

    const startFrameUrl =
      room.perspectives?.[room.anchorDirection ?? 'N']?.originalImageUrl ||
      room.perspectives?.N?.originalImageUrl ||
      room.room360?.asIsMasterUrl ||
      null

    if (!startFrameUrl || !/^https?:\/\//i.test(startFrameUrl)) {
      return NextResponse.json(
        { error: 'Upload at least 1 real room photo before generating a Living Experience clip.' },
        { status: 400 }
      )
    }

    const unitCredits = TOUR_PRICING_UNIT_CREDITS.motionClip4k
    const hasCredits = await CreditService.ensureCredits(user.id, unitCredits)
    if (!hasCredits) {
      return NextResponse.json(
        { error: `Insufficient credits (${unitCredits} credits required for a Veo 3.1 Living Motion clip).` },
        { status: 402 }
      )
    }

    const imgRes = await fetch(startFrameUrl, { signal: AbortSignal.timeout(20_000) })
    if (!imgRes.ok) {
      throw new Error(`Could not fetch room source frame (${imgRes.status})`)
    }
    const rawBuf = Buffer.from(await imgRes.arrayBuffer())
    const pngBuf = await sharp(rawBuf).resize(1280, 720, { fit: 'cover' }).png().toBuffer()
    const startFrameBase64 = pngBuf.toString('base64')

    const customDetail =
      typeof body.customPrompt === 'string' && body.customPrompt.trim()
        ? ` Specific lifestyle direction: ${body.customPrompt.trim().slice(0, 260)}`
        : ''
    const prompt = `${presetSpec.veoPrompt} Room context: ${room.name}.${customDetail}`

    const startRes = await generateVideoWithVeo(prompt, {
      aspectRatio: '16:9',
      durationSeconds: 8,
      quality: 'fast',
      startFrame: startFrameBase64,
      personGeneration: 'allow_adult',
    })

    let finalRes = startRes
    if (startRes.status !== 'COMPLETED' && startRes.operationName) {
      finalRes = await waitForVideoCompletion(startRes.operationName, 240, 8, {
        initialDelaySeconds: 15,
      })
    }

    if (finalRes.status !== 'COMPLETED' || !finalRes.videoUrl) {
      throw new Error(finalRes.error || `Veo generation did not complete (status=${finalRes.status})`)
    }

    const mp4Buf = await downloadVideoFile(finalRes.videoUrl)
    if (!mp4Buf || mp4Buf.length < 40_000) {
      throw new Error('Generated MP4 clip was empty')
    }

    const blobPath = `property-tours/${tour.slug}/living-${roomId}-${presetSpec.id}-${Date.now()}.mp4`
    const uploaded = await put(blobPath, mp4Buf, {
      access: 'public',
      contentType: 'video/mp4',
      addRandomSuffix: false,
      allowOverwrite: true,
    })

    await CreditService.charge(
      user.id,
      unitCredits,
      'ai_usage',
      tourId,
      {
        operation: 'property_tour_living_experience_veo',
        roomId,
        preset: presetSpec.id,
      }
    )

    const label =
      typeof body.customLabel === 'string' && body.customLabel.trim()
        ? body.customLabel.trim().slice(0, 48)
        : presetSpec.label

    const newExp: PropertyRoom360LivingExperience = {
      id: `living-${presetSpec.id}-${crypto.randomBytes(4).toString('hex')}`,
      category: presetSpec.category,
      eventId: presetSpec.eventId,
      label,
      summary:
        typeof body.customPrompt === 'string' && body.customPrompt.trim()
          ? body.customPrompt.trim().slice(0, 180)
          : presetSpec.summary,
      videoUrl: uploaded.url,
      posterUrl: startFrameUrl,
      disclosureLabel: 'Living Experience · Illustrative Lifestyle Motion',
    }

    const existingPack: PropertyRoom360Pack = room.room360 ?? {
      captureMode: 'four_photo_nb3',
      asIsMasterUrl: room.panorama360Url ?? null,
      decorLayers: [],
      hotspots: [],
    }
    room.room360 = {
      ...existingPack,
      livingExperiences: [...(existingPack.livingExperiences ?? []), newExp],
    }

    rooms[roomIdx] = room
    tour.blueprint_rooms = rooms
    tour.changed('blueprint_rooms', true)
    tour.total_generation_credits = (tour.total_generation_credits || 0) + unitCredits
    await tour.save()

    return NextResponse.json({
      tour: tour.toDTO(),
      room,
      livingExperience: newExp,
      creditsCharged: unitCredits,
    })
  } catch (error: any) {
    console.error('[POST /api/property-tours/[tourId]/rooms/[roomId]/generate-living-clip] Error:', error)
    return NextResponse.json(
      { error: error?.message || 'Living Experience clip generation failed' },
      { status: 500 }
    )
  }
}
