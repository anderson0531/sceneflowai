import { NextRequest, NextResponse } from 'next/server'
import {
  findActiveHandoffByRawToken,
  revokeSeriesChannelBinding,
} from '@/lib/series/seriesPublishHandoff'

export const dynamic = 'force-dynamic'

interface RouteParams {
  params: Promise<{ handoffToken: string }>
}

/**
 * POST /api/deliver/[handoffToken]/approve
 * Allows the Family Steward or contributor to approve the final cut, toggle
 * Steward-Authorized PM Publish (`allowPmPublish`), or disconnect their bound YouTube channel.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { handoffToken } = await params
    const resolved = await findActiveHandoffByRawToken(handoffToken)
    if (!resolved) {
      return NextResponse.json(
        { success: false, error: 'Delivery link not found, revoked, or expired' },
        { status: 404 }
      )
    }

    const body = (await request.json().catch(() => ({}))) as {
      action?: 'approve' | 'set_pm_publish' | 'disconnect_youtube'
      allowPmPublish?: boolean
    }

    const action = body.action || 'approve'

    if (action === 'disconnect_youtube') {
      if (resolved.handoff.recipient_role !== 'steward') {
        return NextResponse.json(
          { success: false, error: 'Only the Series Steward can disconnect the YouTube channel' },
          { status: 403 }
        )
      }
      await revokeSeriesChannelBinding(resolved.series.id)
      return NextResponse.json({ success: true, disconnected: true })
    }

    if (action === 'set_pm_publish') {
      if (resolved.handoff.recipient_role !== 'steward' || !resolved.binding || resolved.binding.revoked_at) {
        return NextResponse.json(
          { success: false, error: 'Connect a YouTube channel as Steward before changing PM publish permissions' },
          { status: 400 }
        )
      }
      await resolved.binding.update({ allow_pm_publish: Boolean(body.allowPmPublish) })
      return NextResponse.json({
        success: true,
        allowPmPublish: Boolean(body.allowPmPublish),
      })
    }

    if (!resolved.handoff.allowed_actions.includes('approve')) {
      return NextResponse.json(
        { success: false, error: 'Approval action is not permitted on this link' },
        { status: 403 }
      )
    }

    const approvedAt = new Date()
    if (resolved.handoff.status === 'active') {
      await resolved.handoff.update({
        status: 'approved',
        approved_at: approvedAt,
      })
    }

    return NextResponse.json({
      success: true,
      status: resolved.handoff.status,
      approvedAt: (resolved.handoff.approved_at || approvedAt).toISOString(),
    })
  } catch (error) {
    console.error('[Client Deliver Approve POST]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Action failed' },
      { status: 500 }
    )
  }
}
