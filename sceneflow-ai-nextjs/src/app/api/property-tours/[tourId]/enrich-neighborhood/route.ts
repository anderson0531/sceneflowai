import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { PropertyTour } from '@/models'
import { resolveUser } from '@/lib/userHelper'
import { ensurePropertyToursSchema } from '@/lib/database/migratePropertyTours'
import { generateText } from '@/lib/vertexai/gemini'
import type {
  PropertyNeighborhoodCategory,
  PropertyNeighborhoodPlace,
  PropertyNeighborhoodProfile,
} from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const VALID_CATEGORIES = new Set<PropertyNeighborhoodCategory>([
  'schools',
  'transit',
  'dining',
  'parks',
  'healthcare',
  'lifestyle',
])

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim()
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  return match ? match[1].trim() : trimmed
}

function buildFallbackNeighborhood(address: string, title: string): PropertyNeighborhoodProfile {
  const area = address.split(',')[1]?.trim() || title
  return {
    headline: `${area} · Local Schools, Parks, Dining & Commute Access`,
    summary: `Convenient access to ${area} parks, neighborhood cafés, transit corridors, and everyday conveniences. Verify exact travel times and school district boundaries with the listing brokerage.`,
    walkScore: 76,
    transitScore: 64,
    diningScore: 82,
    schoolsScore: 80,
    generatedAt: new Date().toISOString(),
    places: [
      {
        id: 'nb-parks',
        name: `${area} Neighborhood Park & Trails`,
        category: 'parks',
        distanceLabel: '~0.5 mi',
        walkMinutes: 8,
        driveMinutes: 3,
        note: 'Nearby green space and walking loops for daily outdoor recreation.',
      },
      {
        id: 'nb-dining',
        name: 'Local Coffee, Grocery & Dining Corridor',
        category: 'dining',
        distanceLabel: '~0.6 mi',
        walkMinutes: 10,
        driveMinutes: 3,
        note: 'Everyday neighborhood dining, cafés, and fresh groceries.',
      },
      {
        id: 'nb-transit',
        name: 'Primary Commute & Transit Access',
        category: 'transit',
        distanceLabel: '~0.8 mi',
        walkMinutes: 12,
        driveMinutes: 4,
        note: 'Direct arterial & transit connectivity to major employment hubs.',
      },
      {
        id: 'nb-schools',
        name: `${area} Local School District`,
        category: 'schools',
        distanceLabel: '~1.2 mi',
        walkMinutes: null,
        driveMinutes: 5,
        note: 'Nearby K-12 campus options; confirm assigned attendance zone with local district.',
      },
    ],
  }
}

/**
 * POST /api/property-tours/[tourId]/enrich-neighborhood
 *
 * Auto-populates AI Neighborhood & Commute Intelligence cards (Walk/Transit/Dining/Schools
 * scores + categorized nearby landmarks with walk/drive minutes) directly from the listing address.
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
      addressOverride?: string
      localNotes?: string
    }
    const address = (body.addressOverride || tour.property_address || tour.title || '').trim()
    let profile = buildFallbackNeighborhood(address || 'Local Area', tour.title)
    let usedAi = false

    if (address.length >= 4) {
      try {
        const prompt = [
          'You are a Real Estate Location & Neighborhood Intelligence Researcher.',
          `Property Address / Area: ${address}`,
          body.localNotes ? `Agent Local Notes: ${body.localNotes.slice(0, 400)}` : '',
          'Produce realistic, accurate, conservative neighborhood commute & lifestyle cards (4 to 6 real nearby landmarks/districts such as parks, transit, dining corridors, schools, beaches/cultural anchors). Never invent fake business names; use real well-known local districts/parks/transit/schools near this address.',
          'Return ONLY valid JSON matching:',
          JSON.stringify({
            headline: 'Concise location headline',
            summary: '2-sentence buyer-friendly location summary',
            summaryByLanguage: {
              en: 'English summary',
              es: 'Spanish summary',
              ja: 'Japanese summary',
              th: 'Thai summary',
              zh: 'Simplified Chinese summary',
              ar: 'Arabic summary',
            },
            walkScore: 80,
            transitScore: 68,
            diningScore: 86,
            schoolsScore: 84,
            places: [
              {
                name: 'Real local landmark/district',
                category: 'parks',
                distanceLabel: '0.5 mi',
                walkMinutes: 8,
                driveMinutes: 3,
                note: '1-sentence factual buyer highlight',
              },
            ],
          }),
        ]
          .filter(Boolean)
          .join('\n')

        const res = await generateText(prompt, {
          temperature: 0.25,
          maxOutputTokens: 1200,
          timeoutMs: 22000,
        })
        const parsed = JSON.parse(stripJsonFence(res.text || '')) as Partial<PropertyNeighborhoodProfile>
        if (parsed.headline && Array.isArray(parsed.places) && parsed.places.length >= 2) {
          const clampScore = (v: unknown, fb: number) => {
            const n = Number(v)
            return Number.isFinite(n) ? Math.max(10, Math.min(100, Math.round(n))) : fb
          }
          const places: PropertyNeighborhoodPlace[] = parsed.places.slice(0, 6).map((p, idx) => ({
            id: `nb-ai-${idx + 1}`,
            name: String(p.name || 'Local Amenity').slice(0, 90),
            category: VALID_CATEGORIES.has(p.category as PropertyNeighborhoodCategory)
              ? (p.category as PropertyNeighborhoodCategory)
              : 'lifestyle',
            distanceLabel: String(p.distanceLabel || 'Nearby').slice(0, 24),
            walkMinutes:
              p.walkMinutes != null && Number.isFinite(Number(p.walkMinutes))
                ? Math.max(1, Math.min(90, Math.round(Number(p.walkMinutes))))
                : null,
            driveMinutes:
              p.driveMinutes != null && Number.isFinite(Number(p.driveMinutes))
                ? Math.max(1, Math.min(90, Math.round(Number(p.driveMinutes))))
                : null,
            note: String(p.note || '').slice(0, 200),
          }))

          profile = {
            headline: String(parsed.headline).slice(0, 140),
            summary: String(parsed.summary || profile.summary).slice(0, 420),
            summaryByLanguage: parsed.summaryByLanguage,
            walkScore: clampScore(parsed.walkScore, 76),
            transitScore: clampScore(parsed.transitScore, 64),
            diningScore: clampScore(parsed.diningScore, 82),
            schoolsScore: clampScore(parsed.schoolsScore, 80),
            places,
            generatedAt: new Date().toISOString(),
          }
          usedAi = true
        }
      } catch (err) {
        console.warn('[enrich-neighborhood] AI fallback:', err)
      }
    }

    tour.property_specs = {
      ...(tour.property_specs || {}),
      neighborhoodProfile: profile,
    }
    tour.changed('property_specs', true)
    await tour.save()

    return NextResponse.json({
      tour: tour.toDTO(),
      neighborhoodProfile: profile,
      usedAi,
    })
  } catch (error: any) {
    console.error('[POST /api/property-tours/[tourId]/enrich-neighborhood] Error:', error)
    return NextResponse.json(
      { error: error?.message || 'Neighborhood enrichment failed' },
      { status: 500 }
    )
  }
}
