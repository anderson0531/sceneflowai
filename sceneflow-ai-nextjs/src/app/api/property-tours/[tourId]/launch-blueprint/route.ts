import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { resolveUser } from '@/lib/userHelper'
import { ensurePropertyToursSchema } from '@/lib/database/migratePropertyTours'
import { normalizeWorkflowStep } from '@/constants/workflowSteps'
import { Project, PropertyTour } from '@/models'
import { buildPropertyShowcaseBlueprintPrompt } from '@/lib/propertyTours/blueprintTemplate'
import {
  COMPASS_DIRECTIONS,
  type PropertyRoom,
  type PropertySpecs,
} from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

interface BlueprintLocationReference {
  roomId: string
  roomName: string
  roomType: string
  imageUrl: string
  source: 'decluttered_360' | 'staged_360' | 'as_is_360' | 'original_photo'
  label: string
}

function collectLocationReferencesFromRooms(rooms: PropertyRoom[]): BlueprintLocationReference[] {
  const refs: BlueprintLocationReference[] = []
  const seen = new Set<string>()
  const pushRef = (ref: BlueprintLocationReference) => {
    if (!ref.imageUrl || seen.has(ref.imageUrl)) return
    seen.add(ref.imageUrl)
    refs.push(ref)
  }

  for (const room of rooms) {
    // Prefer clean decluttered / staged room visuals first so unprepped seller clutter doesn't enter Blueprint
    for (const layer of room.room360?.decorLayers ?? []) {
      if (!layer.panoramaUrl) continue
      const source =
        layer.tier === 'declutter'
          ? 'decluttered_360'
          : layer.tier === 'as_is'
            ? 'as_is_360'
            : 'staged_360'
      pushRef({
        roomId: room.id,
        roomName: room.name,
        roomType: room.roomType,
        imageUrl: layer.panoramaUrl,
        source,
        label: `${room.name} — ${layer.label}`,
      })
    }
    for (const dir of COMPASS_DIRECTIONS) {
      const orig = room.perspectives?.[dir]?.originalImageUrl
      if (orig) {
        pushRef({
          roomId: room.id,
          roomName: room.name,
          roomType: room.roomType,
          imageUrl: orig,
          source: 'original_photo',
          label: `${room.name} (${dir} Original Photo)`,
        })
      }
    }
  }
  return refs
}

/**
 * POST /api/property-tours/[tourId]/launch-blueprint
 *
 * Bridges an Interactive 360° Property Tour directly into SceneFlow's
 * Blueprint -> Production Stage -> Final Cut workflow so VSPs can direct and render:
 *   1. The ~15-minute multilingual Master Social Video (YouTube / Facebook / Zillow)
 *   2. Active Living Experience motion vignettes (family, parties, private enjoyment)
 *   3. Deep-dive feature & community segments
 * and sync those rendered clips non-destructively back into the True-Space 360° tour.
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
    if (!user?.id) {
      return NextResponse.json({ error: 'User account not found' }, { status: 404 })
    }

    const { tourId } = await context.params
    const body = (await request.json().catch(() => ({}))) as {
      forceNew?: boolean
      targetMinutes?: number
      includeEvents?: boolean
      includeCommunity?: boolean
    }

    await ensurePropertyToursSchema()
    const tour = await PropertyTour.findOne({ where: { id: tourId, user_id: user.id } })
    if (!tour) {
      return NextResponse.json({ error: 'Property tour not found' }, { status: 404 })
    }

    const specs = (tour.property_specs || {}) as PropertySpecs
    const existingProjectId = specs.linkedBlueprintProjectId
    if (existingProjectId && !body.forceNew) {
      const existingProj = await Project.findOne({
        where: { id: existingProjectId, user_id: user.id },
      }).catch(() => null)
      if (existingProj) {
        return NextResponse.json({
          success: true,
          alreadyLinked: true,
          projectId: existingProj.id,
          studioUrl: `/dashboard/studio/${existingProj.id}`,
        })
      }
    }

    const rooms = Array.isArray(tour.blueprint_rooms) ? (tour.blueprint_rooms as PropertyRoom[]) : []
    const branding = (tour.branding || {}) as Record<string, any>
    const priceDisplay =
      typeof specs.priceUsd === 'number' && specs.priceUsd > 0
        ? `$${Math.round(specs.priceUsd).toLocaleString('en-US')}`
        : typeof specs.priceAmount === 'number' && specs.priceAmount > 0
          ? `${specs.currency || 'USD'} ${Math.round(specs.priceAmount).toLocaleString('en-US')}`
          : 'Listing Price Available Upon Request'

    const baseSpaces =
      rooms.length > 0
        ? rooms.map((r) => r.name)
        : ['Living / Great Room', 'Kitchen & Dining', 'Primary Bedroom Suite', 'Outdoor Balcony / Patio']
    const spaces =
      body.includeCommunity !== false &&
      !baseSpaces.some((s) => /neighborhood|community|amenity|schools/i.test(s))
        ? [...baseSpaces, 'Walkable Community & Local Amenities']
        : baseSpaces

    const blueprintPrompt = buildPropertyShowcaseBlueprintPrompt({
      propertyTitle: tour.title,
      propertyAddress: tour.property_address || tour.title,
      priceDisplay,
      beds: specs.beds != null ? String(specs.beds) : '2',
      baths: specs.baths != null ? String(specs.baths) : '2',
      sqft: specs.sqft != null ? specs.sqft.toLocaleString('en-US') : '1,200',
      agentName: String(branding.agentName || 'Listing Advisor'),
      agencyName: String(branding.agencyName || 'White-Label Property Studio'),
      spaces,
      targetBuyer:
        'Domestic and international property buyers seeking a 15-minute multilingual YouTube/Facebook/Zillow tour plus living-experience motion visualizations (EN / ES / JA / TH)',
      includeEvents: body.includeEvents !== false,
      includeRedesigns: true,
      includeAdditions: specs.complianceMode !== 'mls_strict',
      includeMultilingual: true,
    })

    const locationReferences = collectLocationReferencesFromRooms(rooms)
    const targetDurationSec = Math.max(300, Math.min(3600, (body.targetMinutes || 15) * 60))

    const createdProject = await Project.create({
      user_id: user.id,
      title: `${tour.title} — 15-Min Video & Living Tour`,
      description: `Blueprint & Production Stage project linked to True-Space 360° tour /tour/${tour.slug}. Renders the multilingual YouTube/Facebook/Zillow Master Video and Living Experience motion vignettes.`,
      genre: 'real_estate',
      duration: targetDurationSec,
      concept: blueprintPrompt,
      status: 'draft',
      current_step: normalizeWorkflowStep('blueprint'),
      step_progress: {},
      metadata: {
        initialPrompt: blueprintPrompt,
        propertyTourLink: {
          tourId: tour.id,
          tourSlug: tour.slug,
          propertyAddress: tour.property_address || null,
          targetMinutes: body.targetMinutes || 15,
          targetDeliverables: [
            '15_min_multilingual_social_video',
            'living_experience_motion_vignettes',
            'true_space_360_sync',
          ],
          roomIds: rooms.map((r) => ({ id: r.id, name: r.name, roomType: r.roomType })),
          locationReferences,
        },
      },
    } as any)

    const updatedSpecs: PropertySpecs = {
      ...specs,
      linkedBlueprintProjectId: createdProject.id,
    }
    await tour.update({ property_specs: updatedSpecs })

    return NextResponse.json(
      {
        success: true,
        alreadyLinked: false,
        projectId: createdProject.id,
        studioUrl: `/dashboard/studio/${createdProject.id}`,
        locationReferenceCount: locationReferences.length,
        blueprintPrompt,
      },
      { status: 201 }
    )
  } catch (error: any) {
    console.error('[POST /api/property-tours/[tourId]/launch-blueprint] Error:', error)
    return NextResponse.json(
      { error: error?.message || 'Failed to launch Blueprint project from Property Tour' },
      { status: 500 }
    )
  }
}
