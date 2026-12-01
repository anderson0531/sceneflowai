import { NextRequest, NextResponse } from 'next/server'
import { authorizeSeriesPublishingRequest } from '@/lib/series/seriesPublishingServer'
import { ensureSeriesPublishingSchema } from '@/lib/database/migrateSeriesPublishing'
import { SeriesChannelBinding } from '@/models/SeriesChannelBinding'
import {
  SeriesPublishHandoff,
  type SeriesHandoffAction,
  type SeriesHandoffRecipientRole,
} from '@/models/SeriesPublishHandoff'
import {
  DEFAULT_HANDOFF_TTL_DAYS,
  generateHandoffToken,
  hashHandoffToken,
  isClientOAuthHandoffEnabled,
  revokeSeriesChannelBinding,
} from '@/lib/series/seriesPublishHandoff'

export const dynamic = 'force-dynamic'

interface RouteParams {
  params: Promise<{ seriesId: string }>
}

/**
 * GET /api/series/[seriesId]/publishing/handoff
 * Lists recent client delivery/publish handoff links and the series-scoped YouTube channel binding.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params
    const auth = await authorizeSeriesPublishingRequest(request, seriesId, 'read')
    if (!auth.ok) return auth.response

    await ensureSeriesPublishingSchema()
    const [handoffs, binding] = await Promise.all([
      SeriesPublishHandoff.findAll({
        where: { series_id: auth.data.series.id },
        order: [['created_at', 'DESC']],
        limit: 30,
      }),
      SeriesChannelBinding.findOne({
        where: { series_id: auth.data.series.id, provider: 'youtube' },
      }),
    ])

    const activeBinding = binding && !binding.revoked_at ? binding : null

    return NextResponse.json({
      success: true,
      clientOAuthEnabled: isClientOAuthHandoffEnabled(),
      channelBinding: activeBinding
        ? {
            id: activeBinding.id,
            provider: activeBinding.provider,
            channelId: activeBinding.external_channel_id,
            channelTitle: activeBinding.external_channel_title,
            channelUrl: activeBinding.external_channel_url,
            stewardName: activeBinding.steward_name,
            stewardEmail: activeBinding.steward_email,
            allowPmPublish: activeBinding.allow_pm_publish,
            createdAt: activeBinding.created_at,
          }
        : null,
      handoffs: handoffs.map((h) => ({
        id: h.id,
        episodeId: h.episode_id,
        episodeNumber: h.episode_number,
        recipientRole: h.recipient_role,
        recipientName: h.recipient_name,
        recipientEmail: h.recipient_email,
        allowedActions: h.allowed_actions,
        status: h.status,
        approvedAt: h.approved_at,
        publishedAt: h.published_at,
        expiresAt: h.expires_at,
        createdAt: h.created_at,
      })),
    })
  } catch (error) {
    console.error('[Series Publishing Handoff GET]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Failed to load handoffs' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/series/[seriesId]/publishing/handoff
 * Mints a zero-login white-label `/deliver/[handoffToken]` approval & publish link for an episode.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params
    const auth = await authorizeSeriesPublishingRequest(request, seriesId, 'write')
    if (!auth.ok) return auth.response

    const body = (await request.json().catch(() => ({}))) as {
      episodeId?: string
      recipientRole?: SeriesHandoffRecipientRole
      recipientName?: string
      recipientEmail?: string
      expiresInDays?: number
      allowedActions?: SeriesHandoffAction[]
    }

    if (!body.episodeId) {
      return NextResponse.json(
        { success: false, error: 'episodeId is required' },
        { status: 400 }
      )
    }

    const blueprint = (auth.data.series.episode_blueprints || []).find(
      (ep) => ep.id === body.episodeId
    )
    if (!blueprint) {
      return NextResponse.json(
        { success: false, error: 'Episode not found in series' },
        { status: 404 }
      )
    }

    await ensureSeriesPublishingSchema()

    const recipientRole: SeriesHandoffRecipientRole =
      body.recipientRole === 'contributor' ? 'contributor' : 'steward'
    const defaultActions: SeriesHandoffAction[] =
      recipientRole === 'steward'
        ? ['preview', 'approve', 'connect_youtube', 'publish_youtube', 'notify_subscribers']
        : ['preview', 'approve']

    const ttlDays =
      typeof body.expiresInDays === 'number' && Number.isFinite(body.expiresInDays)
        ? Math.max(1, Math.min(90, Math.round(body.expiresInDays)))
        : DEFAULT_HANDOFF_TTL_DAYS

    const rawToken = generateHandoffToken()
    const tokenHash = hashHandoffToken(rawToken)
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000)

    const handoff = await SeriesPublishHandoff.create({
      series_id: auth.data.series.id,
      episode_id: blueprint.id,
      episode_number: blueprint.episodeNumber,
      token_hash: tokenHash,
      recipient_role: recipientRole,
      recipient_name: body.recipientName?.trim() || null,
      recipient_email: body.recipientEmail?.trim() || null,
      allowed_actions:
        Array.isArray(body.allowedActions) && body.allowedActions.length > 0
          ? body.allowedActions
          : defaultActions,
      status: 'active',
      expires_at: expiresAt,
      created_by_user_id: auth.data.actorUserId,
    })

    const origin = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/$/, '')
    const deliverUrl = `${origin}/deliver/${encodeURIComponent(rawToken)}`

    return NextResponse.json({
      success: true,
      handoffId: handoff.id,
      episodeId: blueprint.id,
      episodeNumber: blueprint.episodeNumber,
      recipientRole,
      expiresAt: expiresAt.toISOString(),
      deliverUrl,
    })
  } catch (error) {
    console.error('[Series Publishing Handoff POST]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Failed to create handoff link' },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/series/[seriesId]/publishing/handoff
 * Revokes either a specific `?handoffId=...` OR disconnects the series channel binding (`?revokeChannel=1`).
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params
    const auth = await authorizeSeriesPublishingRequest(request, seriesId, 'write')
    if (!auth.ok) return auth.response

    await ensureSeriesPublishingSchema()
    const sp = request.nextUrl.searchParams
    const revokeChannel = sp.get('revokeChannel') === '1'
    const handoffId = sp.get('handoffId')?.trim()

    if (revokeChannel) {
      const revoked = await revokeSeriesChannelBinding(auth.data.series.id)
      return NextResponse.json({ success: true, channelRevoked: revoked })
    }

    if (!handoffId) {
      return NextResponse.json(
        { success: false, error: 'handoffId or revokeChannel=1 is required' },
        { status: 400 }
      )
    }

    const row = await SeriesPublishHandoff.findOne({
      where: { id: handoffId, series_id: auth.data.series.id },
    })
    if (!row) {
      return NextResponse.json({ success: false, error: 'Handoff not found' }, { status: 404 })
    }
    await row.update({ status: 'revoked' })
    return NextResponse.json({ success: true, revoked: true })
  } catch (error) {
    console.error('[Series Publishing Handoff DELETE]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Revoke failed' },
      { status: 500 }
    )
  }
}
