import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { isPublicDemoTourSlug } from '@/lib/propertyTours/hostingPolicy'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 15

const ALLOWED_EVENT_TYPES = new Set([
  'tour_view',
  'room_dwell',
  'decor_toggle',
  'living_clip_play',
  'language_switch',
  'floorplan_click',
  'concierge_question',
  'design_my_room',
])

/**
 * POST /api/tour/[slug]/track
 *
 * Lightweight public fire-and-forget buyer engagement beacon feeding the
 * Seller & Agent Buyer-Intent Analytics Dashboard. Gracefully no-ops if the
 * tour is a bundled public showcase or Postgres is temporarily unavailable.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params
    const body = (await request.json().catch(() => ({}))) as {
      sessionId?: string
      eventType?: string
      roomId?: string | null
      roomName?: string | null
      styleId?: string | null
      language?: string | null
      dwellSec?: number | null
      meta?: Record<string, unknown> | null
    }

    const eventType = String(body.eventType || '').trim()
    if (!ALLOWED_EVENT_TYPES.has(eventType)) {
      return NextResponse.json({ ok: false, ignored: true }, { status: 200 })
    }

    // Public bundled demo slugs accept telemetry cleanly without writing DB noise
    if (isPublicDemoTourSlug(slug)) {
      return NextResponse.json({ ok: true, demo: true }, { status: 200 })
    }

    const sessionId = String(body.sessionId || crypto.randomBytes(8).toString('hex')).slice(0, 120)
    const dwellSec =
      body.dwellSec != null && Number.isFinite(Number(body.dwellSec))
        ? Math.max(0, Math.min(600, Math.round(Number(body.dwellSec))))
        : 0

    try {
      const [{ ensurePropertyToursSchema }, { PropertyTour, sequelize }] = await Promise.all([
        import('@/lib/database/migratePropertyTours'),
        import('@/models'),
      ])
      await ensurePropertyToursSchema()
      const tour = await PropertyTour.findOne({ where: { slug }, attributes: ['id'] })
      await sequelize.query(
        `INSERT INTO property_tour_events
          (id, tour_id, slug, session_id, event_type, room_id, room_name, style_id, language, dwell_sec, meta)
         VALUES
          (:id, :tourId, :slug, :sessionId, :eventType, :roomId, :roomName, :styleId, :language, :dwellSec, :meta::jsonb)`,
        {
          replacements: {
            id: crypto.randomUUID(),
            tourId: tour?.id ?? null,
            slug: slug.slice(0, 120),
            sessionId,
            eventType,
            roomId: body.roomId ? String(body.roomId).slice(0, 120) : null,
            roomName: body.roomName ? String(body.roomName).slice(0, 160) : null,
            styleId: body.styleId ? String(body.styleId).slice(0, 80) : null,
            language: body.language ? String(body.language).slice(0, 16) : 'en',
            dwellSec,
            meta: body.meta ? JSON.stringify(body.meta).slice(0, 1000) : null,
          },
        }
      )
    } catch {
      // Never surface telemetry DB errors to public buyers
    }

    return NextResponse.json({ ok: true }, { status: 200 })
  } catch {
    return NextResponse.json({ ok: true }, { status: 200 })
  }
}
