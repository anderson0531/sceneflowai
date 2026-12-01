import { NextRequest, NextResponse } from 'next/server'
import {
  buildClientDeliveryPayload,
  findActiveHandoffByRawToken,
} from '@/lib/series/seriesPublishHandoff'

export const dynamic = 'force-dynamic'

interface RouteParams {
  params: Promise<{ handoffToken: string }>
}

/**
 * GET /api/deliver/[handoffToken]
 * Public zero-login endpoint powering the white-label Client Delivery & Publish Handoff page.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { handoffToken } = await params
    const resolved = await findActiveHandoffByRawToken(handoffToken)
    if (!resolved) {
      return NextResponse.json(
        { success: false, error: 'Delivery link not found, revoked, or expired' },
        { status: 404 }
      )
    }

    const payload = buildClientDeliveryPayload({
      handoff: resolved.handoff,
      seriesTitle: resolved.series.title,
      seriesMetadata: (resolved.series.metadata || {}) as Record<string, unknown>,
      episodeBlueprint: resolved.blueprint,
      binding: resolved.binding,
      appOrigin: request.nextUrl.origin,
    })

    return NextResponse.json({ success: true, delivery: payload })
  } catch (error) {
    console.error('[Client Deliver GET]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Failed to load delivery' },
      { status: 500 }
    )
  }
}
