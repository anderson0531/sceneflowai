import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { put } from '@vercel/blob'
import { authOptions } from '@/lib/auth'
import { PropertyTour } from '@/models'
import { resolveUser } from '@/lib/userHelper'
import { ensurePropertyToursSchema } from '@/lib/database/migratePropertyTours'
import {
  formatEquirectangular2To1Webp,
  measureEquirectangularSeamDelta,
} from '@/lib/propertyTours/panorama360Pipeline'
import {
  COMPASS_DIRECTIONS,
  getDefaultDisclosureForTier,
  type CompassDirection,
  type PropertyRoom360DecorLayer,
} from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

const MAX_IMAGE_BYTES = 20 * 1024 * 1024 // 20MB (supports high-res Insta360/Ricoh Theta 2:1 panos)
const MAX_VIDEO_BYTES = 50 * 1024 * 1024 // 50MB (real exterior/walkthrough/agent clips)

type UploadAssetKind =
  | 'wall_photo'
  | 'native_360'
  | 'real_agent_video'
  | 'real_intro_video'
  | 'portal_transition_video'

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

    const formData = await request.formData()
    const file = formData.get('file') as File | null
    const roomId = String(formData.get('roomId') || '').trim()
    const direction = String(formData.get('direction') || 'N').trim().toUpperCase() as CompassDirection
    const assetKind = String(formData.get('assetKind') || 'wall_photo').trim() as UploadAssetKind
    const hotspotId = String(formData.get('hotspotId') || '').trim()

    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json({ error: 'Media file is required' }, { status: 400 })
    }

    const rooms = Array.isArray(tour.blueprint_rooms) ? [...tour.blueprint_rooms] : []
    const roomIdx = rooms.findIndex((r) => r.id === roomId)
    if (roomIdx === -1) {
      return NextResponse.json({ error: 'Room not found on this tour' }, { status: 404 })
    }

    const isVideoKind =
      assetKind === 'real_agent_video' ||
      assetKind === 'real_intro_video' ||
      assetKind === 'portal_transition_video'
    const contentType = file.type || (isVideoKind ? 'video/mp4' : 'image/jpeg')

    if (isVideoKind) {
      if (!contentType.startsWith('video/')) {
        return NextResponse.json({ error: 'Only MP4/WebM/MOV video uploads are supported' }, { status: 400 })
      }
      if (file.size > MAX_VIDEO_BYTES) {
        return NextResponse.json({ error: 'Video exceeds 50MB limit' }, { status: 400 })
      }
      const ext = contentType.split('/')[1]?.replace('quicktime', 'mov') || 'mp4'
      const buffer = Buffer.from(await file.arrayBuffer())
      const blobPath = `property-tours/${tour.id}/${roomId}/${assetKind}-${Date.now()}.${ext}`
      const blob = await put(blobPath, buffer, {
        access: 'public',
        contentType,
        addRandomSuffix: true,
      })

      const targetRoom = { ...rooms[roomIdx] }
      if (assetKind === 'real_agent_video') {
        targetRoom.realAgentVideoUrl = blob.url
      } else if (assetKind === 'real_intro_video') {
        targetRoom.realIntroVideoUrl = blob.url
      } else if (assetKind === 'portal_transition_video' && hotspotId && targetRoom.room360) {
        targetRoom.room360 = {
          ...targetRoom.room360,
          hotspots: targetRoom.room360.hotspots.map((h) =>
            h.id === hotspotId ? { ...h, transitionVideoUrl: blob.url } : h
          ),
        }
      }

      rooms[roomIdx] = targetRoom
      tour.blueprint_rooms = rooms
      tour.changed('blueprint_rooms', true)
      await tour.save()

      return NextResponse.json({ mediaUrl: blob.url, imageUrl: blob.url, tour: tour.toDTO() })
    }

    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json({ error: 'Image exceeds 20MB limit' }, { status: 400 })
    }
    if (!contentType.startsWith('image/')) {
      return NextResponse.json({ error: 'Only image uploads are supported' }, { status: 400 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())

    // Native 2:1 360° camera upload bypass (Insta360 / Ricoh Theta / Matterport export)
    if (assetKind === 'native_360') {
      const seam = await measureEquirectangularSeamDelta(buffer)
      const formatted = await formatEquirectangular2To1Webp(buffer, 4096, 88)
      const blobPath = `property-tours/${tour.id}/${roomId}/native-360-as-is-${Date.now()}.webp`
      const blob = await put(blobPath, formatted.webpBuffer, {
        access: 'public',
        contentType: 'image/webp',
        addRandomSuffix: true,
      })

      const now = new Date().toISOString()
      const existingPack = rooms[roomIdx].room360
      const asIsLayer: PropertyRoom360DecorLayer = {
        id: `layer-as-is-${crypto.randomUUID().slice(0, 8)}`,
        style: 'as_is',
        lighting: 'daylight',
        tier: 'as_is',
        label: 'Real Room (As-Is)',
        panoramaUrl: blob.url,
        seamHealed: false,
        seamL1Delta: seam.meanL1Delta,
        isVirtuallyModified: false,
        disclosureLabel: getDefaultDisclosureForTier('as_is'),
        generatedAt: now,
      }
      const otherLayers = (existingPack?.decorLayers ?? []).filter(
        (l) => l.tier !== 'as_is' && l.style !== 'as_is'
      )

      rooms[roomIdx] = {
        ...rooms[roomIdx],
        panorama360Url: blob.url,
        room360: {
          captureMode: 'native_360_upload',
          asIsMasterUrl: blob.url,
          asIsApprovedAt: now,
          seamHealed: false,
          seamL1Delta: seam.meanL1Delta,
          architecturalLedger: existingPack?.architecturalLedger ?? null,
          initialYawDeg: existingPack?.initialYawDeg ?? 0,
          decorLayers: [asIsLayer, ...otherLayers],
          hotspots: existingPack?.hotspots ?? [],
          tourKeyframes: existingPack?.tourKeyframes ?? [],
        },
      }
      tour.blueprint_rooms = rooms
      tour.changed('blueprint_rooms', true)
      await tour.save()

      return NextResponse.json({
        imageUrl: blob.url,
        panoramaUrl: blob.url,
        width: formatted.width,
        height: formatted.height,
        kb: formatted.kb,
        tour: tour.toDTO(),
      })
    }

    if (!COMPASS_DIRECTIONS.includes(direction)) {
      return NextResponse.json({ error: 'Invalid direction (must be N, E, S, or W)' }, { status: 400 })
    }

    const ext = contentType.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg'
    const blobPath = `property-tours/${tour.id}/${roomId || 'room'}/${direction.toLowerCase()}-orig-${Date.now()}.${ext}`

    const blob = await put(blobPath, buffer, {
      access: 'public',
      contentType,
      addRandomSuffix: true,
    })

    const targetRoom = {
      ...rooms[roomIdx],
      perspectives: {
        ...rooms[roomIdx].perspectives,
        [direction]: {
          ...rooms[roomIdx].perspectives[direction],
          direction,
          originalImageUrl: blob.url,
        },
      },
    }
    rooms[roomIdx] = targetRoom
    tour.blueprint_rooms = rooms
    tour.changed('blueprint_rooms', true)
    await tour.save()

    return NextResponse.json({
      imageUrl: blob.url,
      tour: tour.toDTO(),
    })
  } catch (error: any) {
    console.error('[POST /api/property-tours/[tourId]/upload-photo] Error:', error)
    return NextResponse.json(
      { error: 'Photo upload failed', message: error?.message },
      { status: 500 }
    )
  }
}
