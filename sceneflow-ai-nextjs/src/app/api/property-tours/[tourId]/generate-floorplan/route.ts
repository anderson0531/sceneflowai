import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { PropertyTour } from '@/models'
import { resolveUser } from '@/lib/userHelper'
import { ensurePropertyToursSchema } from '@/lib/database/migratePropertyTours'
import { generateText } from '@/lib/vertexai/gemini'
import { buildDeterministicFloorPlan } from '@/lib/propertyTours/floorPlanEngine'
import type { PropertyFloorPlan, PropertyFloorPlanRoomNode } from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim()
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  return match ? match[1].trim() : trimmed
}

/**
 * POST /api/property-tours/[tourId]/generate-floorplan
 *
 * Uses Gemini architectural reasoning across the tour's room specs and 360° doorway
 * portals to produce an architecturally proportioned interactive 2D floor plan schematic
 * (with automatic deterministic fallback so every tour succeeds reliably at $0 extra risk).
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

    const dto = tour.toDTO()
    const fallbackPlan = buildDeterministicFloorPlan(dto)
    let floorPlan: PropertyFloorPlan = fallbackPlan
    let usedAi = false

    const body = (await request.json().catch(() => ({}))) as { preferAi?: boolean }

    if (body.preferAi !== false && dto.rooms.length > 0) {
      try {
        const roomBrief = dto.rooms.map((r) => ({
          roomId: r.id,
          name: r.name,
          roomType: r.roomType,
          description: r.description || '',
          portalsTo: (r.room360?.hotspots ?? [])
            .filter((h) => h.type === 'portal' && h.targetRoomId)
            .map((h) => h.targetRoomId),
        }))

        const prompt = [
          'You are an Architectural Floor Plan Schematic Designer.',
          'Arrange the rooms below into a clean, non-overlapping 2D schematic layout on a 0..100 coordinate grid (x, y, w, h where x+w <= 94 and y+h <= 92, min x=6, min y=8).',
          'Keep rooms linked by portals physically adjacent to each other. Size living/great rooms larger than balconies/kitchens.',
          `Property: ${dto.title} | Total Sq Ft: ${dto.propertySpecs?.sqft || 1600}`,
          `Rooms JSON: ${JSON.stringify(roomBrief)}`,
          'Return ONLY JSON matching: { "levelLabel": "Main Level · ...", "rooms": [{ "roomId": "...", "label": "...", "x": 8, "y": 10, "w": 42, "h": 40, "approxSqft": 380 }] }',
        ].join('\n')

        const aiRes = await generateText(prompt, {
          temperature: 0.15,
          maxOutputTokens: 900,
          timeoutMs: 18000,
        })
        const parsed = JSON.parse(stripJsonFence(aiRes.text || '')) as {
          levelLabel?: string
          rooms?: Array<{
            roomId: string
            label?: string
            x: number
            y: number
            w: number
            h: number
            approxSqft?: number
          }>
        }

        if (Array.isArray(parsed.rooms) && parsed.rooms.length > 0) {
          const roomMap = new Map(dto.rooms.map((r) => [r.id, r]))
          const validNodes: PropertyFloorPlanRoomNode[] = []
          for (const node of parsed.rooms) {
            const match = roomMap.get(node.roomId)
            if (!match) continue
            const x = Math.max(4, Math.min(82, Number(node.x) || 8))
            const y = Math.max(6, Math.min(80, Number(node.y) || 10))
            const w = Math.max(14, Math.min(92 - x, Number(node.w) || 34))
            const h = Math.max(14, Math.min(90 - y, Number(node.h) || 28))
            validNodes.push({
              roomId: match.id,
              label: (node.label || match.name).slice(0, 60),
              roomType: match.roomType,
              x: Number(x.toFixed(1)),
              y: Number(y.toFixed(1)),
              w: Number(w.toFixed(1)),
              h: Number(h.toFixed(1)),
              approxSqft:
                Number.isFinite(Number(node.approxSqft)) && Number(node.approxSqft) > 40
                  ? Math.round(Number(node.approxSqft))
                  : null,
              level: dto.propertySpecs?.floorLevel || 'Main Level',
            })
          }

          if (validNodes.length === dto.rooms.length) {
            floorPlan = {
              levelLabel:
                parsed.levelLabel?.trim() ||
                fallbackPlan.levelLabel,
              isIllustrative: true,
              disclosureLabel: 'Illustrative Architectural Schematic · Not a Licensed Survey',
              rooms: validNodes,
              connections: fallbackPlan.connections,
              source: 'ai_vision',
              generatedAt: new Date().toISOString(),
            }
            usedAi = true
          }
        }
      } catch (aiErr) {
        console.warn('[generate-floorplan] AI layout fallback to deterministic blueprint:', aiErr)
      }
    }

    tour.property_specs = {
      ...(tour.property_specs || {}),
      floorPlan,
    }
    tour.changed('property_specs', true)
    await tour.save()

    return NextResponse.json({
      tour: tour.toDTO(),
      floorPlan,
      usedAi,
    })
  } catch (error: any) {
    console.error('[POST /api/property-tours/[tourId]/generate-floorplan] Error:', error)
    return NextResponse.json(
      { error: error?.message || 'Failed to generate floor plan' },
      { status: 500 }
    )
  }
}
