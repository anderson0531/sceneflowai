import { NextRequest, NextResponse } from 'next/server'
import { findSeriesByShareToken } from '@/lib/series/findSeriesByShareToken'
import { getSeriesPublishingConfig } from '@/lib/series/seriesPublishing'
import {
  isValidSubscriberEmail,
  requestSeriesSubscription,
} from '@/lib/series/seriesSubscribers'

export const dynamic = 'force-dynamic'

interface RouteParams {
  params: Promise<{ token: string }>
}

/**
 * POST /api/series/share/[token]/subscribe
 * Public double-opt-in subscription endpoint on `/s/series/[token]`.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { token } = await params
    const series = await findSeriesByShareToken(token)
    if (!series) {
      return NextResponse.json(
        { success: false, error: 'Series share link not found' },
        { status: 404 }
      )
    }

    const publishing = getSeriesPublishingConfig(
      (series.metadata || {}) as Record<string, unknown>,
      series.title
    )
    if (!publishing.allowPublicSubscriptions) {
      return NextResponse.json(
        { success: false, error: 'Subscriptions are currently closed for this series' },
        { status: 403 }
      )
    }

    const body = (await request.json().catch(() => ({}))) as {
      email?: string
      displayName?: string
      preferredLanguage?: string
    }

    if (!body.email || !isValidSubscriberEmail(body.email)) {
      return NextResponse.json(
        { success: false, error: 'Please enter a valid email address' },
        { status: 400 }
      )
    }

    const result = await requestSeriesSubscription({
      series,
      email: body.email,
      displayName: body.displayName,
      preferredLanguage: body.preferredLanguage || publishing.defaultLanguages[0] || 'en',
      source: 'premiere_page',
      appOrigin: request.nextUrl.origin,
    })

    if (result.status === 'cooldown') {
      return NextResponse.json(
        {
          success: false,
          status: 'cooldown',
          retryAfterSec: result.retryAfterSec,
          error: `Confirmation email already sent. Please check your inbox or retry in ${result.retryAfterSec}s.`,
        },
        { status: 429 }
      )
    }

    return NextResponse.json({
      success: true,
      status: result.status,
      message:
        result.status === 'already_confirmed'
          ? 'You are already subscribed to episode alerts for this series.'
          : 'Check your inbox and click the confirmation link to start receiving episode alerts.',
    })
  } catch (error) {
    console.error('[Series Public Subscribe POST]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Subscription failed' },
      { status: 500 }
    )
  }
}
