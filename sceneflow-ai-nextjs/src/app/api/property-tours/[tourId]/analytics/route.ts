import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { QueryTypes } from 'sequelize'
import { authOptions } from '@/lib/auth'
import { PropertyTour, PropertyTourLead, sequelize } from '@/models'
import { resolveUser } from '@/lib/userHelper'
import { ensurePropertyToursSchema } from '@/lib/database/migratePropertyTours'
import {
  PROPERTY_STYLE_PRESETS,
  type PropertyLanguageCode,
  type PropertyTourAnalyticsSummary,
} from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const STYLE_LABELS = new Map(PROPERTY_STYLE_PRESETS.map((s) => [s.id, s.shortLabel]))

/**
 * GET /api/property-tours/[tourId]/analytics
 *
 * Seller & Agent Buyer-Intent Analytics Report:
 * Aggregates live `property_tour_events` + `property_tour_leads` into a room dwell
 * heatmap, top Virtual Staging styles toggled, Living Motion plays, international
 * buyer language breakdown, and AI Concierge Q&A log.
 */
export async function GET(
  _request: NextRequest,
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
    const leads = await PropertyTourLead.findAll({
      where: { tour_id: tour.id },
      order: [['created_at', 'DESC']],
      limit: 50,
    })

    const rows = (await sequelize.query(
      `SELECT event_type, session_id, room_id, room_name, style_id, language, dwell_sec, meta, created_at
       FROM property_tour_events
       WHERE tour_id = :tourId OR slug = :slug
       ORDER BY created_at DESC
       LIMIT 2500`,
      {
        replacements: { tourId: tour.id, slug: tour.slug },
        type: QueryTypes.SELECT,
      }
    )) as Array<{
      event_type: string
      session_id: string
      room_id: string | null
      room_name: string | null
      style_id: string | null
      language: string | null
      dwell_sec: number | null
      meta: Record<string, unknown> | null
      created_at: string
    }>

    const sessionIds = new Set<string>()
    const roomStats = new Map<string, { roomId: string; roomName: string; views: number; dwellSum: number; dwellCount: number }>()
    const styleCounts = new Map<string, number>()
    const langSessions = new Map<PropertyLanguageCode, Set<string>>()
    const recentQuestions: Array<{ question: string; language: string; createdAt: string }> = []

    let livingClipsPlayed = 0
    let conciergeQuestionsCount = 0
    let designMyRoomCount = 0
    let totalDwellSum = 0
    let totalDwellEvents = 0

    // Seed rooms from tour so 0-view rooms still appear in the seller heatmap
    for (const r of dto.rooms) {
      roomStats.set(r.id, {
        roomId: r.id,
        roomName: r.name,
        views: 0,
        dwellSum: 0,
        dwellCount: 0,
      })
    }

    for (const ev of rows) {
      if (ev.session_id) sessionIds.add(ev.session_id)
      const lang = (ev.language || 'en').toLowerCase() as PropertyLanguageCode
      if (!langSessions.has(lang)) langSessions.set(lang, new Set())
      if (ev.session_id) langSessions.get(lang)!.add(ev.session_id)

      if (ev.room_id) {
        const current = roomStats.get(ev.room_id) ?? {
          roomId: ev.room_id,
          roomName: ev.room_name || ev.room_id,
          views: 0,
          dwellSum: 0,
          dwellCount: 0,
        }
        if (ev.event_type === 'room_dwell' || ev.event_type === 'tour_view' || ev.event_type === 'floorplan_click') {
          current.views += 1
        }
        if (ev.dwell_sec && ev.dwell_sec > 0) {
          const clamped = Math.min(600, ev.dwell_sec)
          current.dwellSum += clamped
          current.dwellCount += 1
          totalDwellSum += clamped
          totalDwellEvents += 1
        }
        roomStats.set(ev.room_id, current)
      }

      if (ev.event_type === 'decor_toggle' && ev.style_id && ev.style_id !== 'as_is') {
        styleCounts.set(ev.style_id, (styleCounts.get(ev.style_id) ?? 0) + 1)
      } else if (ev.event_type === 'living_clip_play') {
        livingClipsPlayed += 1
      } else if (ev.event_type === 'concierge_question') {
        conciergeQuestionsCount += 1
        const q = typeof ev.meta?.question === 'string' ? ev.meta.question.trim() : ''
        if (q && recentQuestions.length < 10) {
          recentQuestions.push({
            question: q,
            language: lang.toUpperCase(),
            createdAt: ev.created_at,
          })
        }
      } else if (ev.event_type === 'design_my_room') {
        designMyRoomCount += 1
      }
    }

    const totalLangSessions = Array.from(langSessions.values()).reduce((sum, s) => sum + s.size, 0) || 1
    const languageBreakdown = Array.from(langSessions.entries())
      .map(([language, s]) => ({
        language,
        sessions: s.size,
        pct: Math.round((s.size / totalLangSessions) * 100),
      }))
      .sort((a, b) => b.sessions - a.sessions)

    const summary: PropertyTourAnalyticsSummary = {
      totalViews: Math.max(dto.viewCount || 0, sessionIds.size),
      uniqueSessions: sessionIds.size,
      avgDwellSeconds: totalDwellEvents > 0 ? Math.round(totalDwellSum / totalDwellEvents) : 0,
      totalLeads: Math.max(dto.leadCount || 0, leads.length),
      conciergeQuestionsCount,
      designMyRoomCount,
      livingClipsPlayed,
      roomHeatmap: Array.from(roomStats.values())
        .map((r) => ({
          roomId: r.roomId,
          roomName: r.roomName,
          views: r.views,
          avgDwellSec: r.dwellCount > 0 ? Math.round(r.dwellSum / r.dwellCount) : 0,
        }))
        .sort((a, b) => b.views - a.views || b.avgDwellSec - a.avgDwellSec),
      topDecorStyles: Array.from(styleCounts.entries())
        .map(([styleId, toggles]) => ({
          styleId,
          label: STYLE_LABELS.get(styleId as any) || styleId.replace(/_/g, ' '),
          toggles,
        }))
        .sort((a, b) => b.toggles - a.toggles),
      languageBreakdown,
      recentQuestions,
    }

    return NextResponse.json({
      analytics: summary,
      leadsCount: leads.length,
    })
  } catch (error: any) {
    console.error('[GET /api/property-tours/[tourId]/analytics] Error:', error)
    return NextResponse.json(
      { error: error?.message || 'Failed to load buyer analytics' },
      { status: 500 }
    )
  }
}
