import { NextRequest, NextResponse } from 'next/server'
import { authorizeSeriesPublishingRequest } from '@/lib/series/seriesPublishingServer'
import { ensureSeriesPublishingSchema } from '@/lib/database/migrateSeriesPublishing'
import { SeriesNotificationDispatch } from '@/models/SeriesNotificationDispatch'
import { dispatchSeriesEpisodePremiereAlerts } from '@/lib/series/seriesSubscribers'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

interface RouteParams {
  params: Promise<{ seriesId: string }>
}

/**
 * GET /api/series/[seriesId]/notifications/send
 * Returns recent episode premiere dispatch history for the series.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params
    const auth = await authorizeSeriesPublishingRequest(request, seriesId, 'read')
    if (!auth.ok) return auth.response

    await ensureSeriesPublishingSchema()
    const dispatches = await SeriesNotificationDispatch.findAll({
      where: { series_id: auth.data.series.id },
      order: [['created_at', 'DESC']],
      limit: 25,
    })

    return NextResponse.json({
      success: true,
      dispatches: dispatches.map((d) => ({
        id: d.id,
        episodeId: d.episode_id,
        episodeNumber: d.episode_number,
        recipientCount: d.recipient_count,
        sentCount: d.sent_count,
        failedCount: d.failed_count,
        languagesBreakdown: d.languages_breakdown,
        status: d.status,
        personalNote: d.personal_note,
        createdAt: d.created_at,
        completedAt: d.completed_at,
      })),
    })
  } catch (error) {
    console.error('[Series Notifications GET]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Failed to load dispatches' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/series/[seriesId]/notifications/send
 * Previews (`dryRun: true`) or sends localized Episode Premiere Alerts to all confirmed subscribers
 * and returns a 1-tap WhatsApp / Private Facebook Group share announcement.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params
    const auth = await authorizeSeriesPublishingRequest(request, seriesId, 'write')
    if (!auth.ok) return auth.response

    const body = (await request.json().catch(() => ({}))) as {
      episodeId?: string
      personalNote?: string
      dryRun?: boolean
      force?: boolean
    }

    if (!body.episodeId) {
      return NextResponse.json(
        { success: false, error: 'episodeId is required' },
        { status: 400 }
      )
    }

    const result = await dispatchSeriesEpisodePremiereAlerts({
      series: auth.data.series,
      episodeId: body.episodeId,
      triggeredByUserId: auth.data.actorUserId,
      personalNote: body.personalNote,
      dryRun: Boolean(body.dryRun),
      force: Boolean(body.force),
      appOrigin: request.nextUrl.origin,
    })

    return NextResponse.json({
      success: true,
      ...result,
    })
  } catch (error) {
    console.error('[Series Notifications Send POST]', error)
    const message = error instanceof Error ? error.message : 'Failed to send notifications'
    const status = /last 5 minutes/i.test(message) ? 429 : /not found/i.test(message) ? 404 : 500
    return NextResponse.json({ success: false, error: message }, { status })
  }
}
