import { NextRequest, NextResponse } from 'next/server'
import { authorizeSeriesPublishingRequest } from '@/lib/series/seriesPublishingServer'
import { ensureSeriesPublishingSchema } from '@/lib/database/migrateSeriesPublishing'
import { SeriesSubscriber } from '@/models/SeriesSubscriber'
import {
  isValidSubscriberEmail,
  normalizeSubscriberLanguage,
  requestSeriesSubscription,
} from '@/lib/series/seriesSubscribers'

export const dynamic = 'force-dynamic'

const MAX_INVITES_PER_REQUEST = 50

interface RouteParams {
  params: Promise<{ seriesId: string }>
}

/**
 * GET /api/series/[seriesId]/subscribers
 * Returns subscriber counts by status/language + subscriber roster for the series owner/PM.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params
    const auth = await authorizeSeriesPublishingRequest(request, seriesId, 'read')
    if (!auth.ok) return auth.response

    await ensureSeriesPublishingSchema()
    const rows = await SeriesSubscriber.findAll({
      where: { series_id: auth.data.series.id },
      order: [['created_at', 'DESC']],
    })

    const counts = { total: rows.length, confirmed: 0, pending: 0, unsubscribed: 0 }
    const confirmedByLanguage: Record<string, number> = {}

    for (const row of rows) {
      if (row.status === 'confirmed') {
        counts.confirmed += 1
        const lang = normalizeSubscriberLanguage(row.preferred_language)
        confirmedByLanguage[lang] = (confirmedByLanguage[lang] || 0) + 1
      } else if (row.status === 'pending') {
        counts.pending += 1
      } else if (row.status === 'unsubscribed') {
        counts.unsubscribed += 1
      }
    }

    return NextResponse.json({
      success: true,
      counts,
      confirmedByLanguage,
      subscribers: rows.map((row) => ({
        id: row.id,
        email: row.email,
        displayName: row.display_name,
        preferredLanguage: row.preferred_language,
        source: row.source,
        status: row.status,
        confirmedAt: row.confirmed_at,
        createdAt: row.created_at,
      })),
    })
  } catch (error) {
    console.error('[Series Subscribers GET]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Failed to load subscribers' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/series/[seriesId]/subscribers
 * Sends double-opt-in invitation emails to a creator/steward-provided batch of emails (max 50).
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params
    const auth = await authorizeSeriesPublishingRequest(request, seriesId, 'write')
    if (!auth.ok) return auth.response

    const body = (await request.json().catch(() => ({}))) as {
      inviterName?: string
      invites?: Array<{
        email: string
        displayName?: string
        preferredLanguage?: string
      }>
    }

    const invites = Array.isArray(body.invites) ? body.invites : []
    if (invites.length === 0) {
      return NextResponse.json(
        { success: false, error: 'At least one invite email is required' },
        { status: 400 }
      )
    }
    if (invites.length > MAX_INVITES_PER_REQUEST) {
      return NextResponse.json(
        {
          success: false,
          error: `Maximum ${MAX_INVITES_PER_REQUEST} invites per request`,
        },
        { status: 400 }
      )
    }

    const results: Array<{
      email: string
      status: 'confirmation_sent' | 'already_confirmed' | 'cooldown' | 'invalid' | 'error'
      error?: string
    }> = []

    for (const item of invites) {
      if (!item?.email || !isValidSubscriberEmail(item.email)) {
        results.push({ email: item?.email || '', status: 'invalid', error: 'Invalid email' })
        continue
      }
      try {
        const outcome = await requestSeriesSubscription({
          series: auth.data.series,
          email: item.email,
          displayName: item.displayName,
          preferredLanguage: item.preferredLanguage || 'en',
          source: 'creator_invite',
          invitedByUserId: auth.data.actorUserId,
          inviterName: body.inviterName,
          appOrigin: request.nextUrl.origin,
        })
        results.push({ email: item.email, status: outcome.status })
      } catch (err) {
        results.push({
          email: item.email,
          status: 'error',
          error: err instanceof Error ? err.message : 'Invite failed',
        })
      }
    }

    const sentCount = results.filter((r) => r.status === 'confirmation_sent').length
    return NextResponse.json({
      success: true,
      sentCount,
      results,
    })
  } catch (error) {
    console.error('[Series Subscribers POST]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Invite batch failed' },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/series/[seriesId]/subscribers?subscriberId=...
 * Removes a subscriber from the series roster.
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params
    const auth = await authorizeSeriesPublishingRequest(request, seriesId, 'write')
    if (!auth.ok) return auth.response

    const subscriberId = request.nextUrl.searchParams.get('subscriberId')?.trim()
    if (!subscriberId) {
      return NextResponse.json(
        { success: false, error: 'subscriberId query param is required' },
        { status: 400 }
      )
    }

    await ensureSeriesPublishingSchema()
    const deleted = await SeriesSubscriber.destroy({
      where: { id: subscriberId, series_id: auth.data.series.id },
    })

    return NextResponse.json({ success: true, deleted: deleted > 0 })
  } catch (error) {
    console.error('[Series Subscribers DELETE]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Delete failed' },
      { status: 500 }
    )
  }
}
