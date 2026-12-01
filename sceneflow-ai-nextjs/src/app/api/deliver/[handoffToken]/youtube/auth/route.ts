import { NextRequest, NextResponse } from 'next/server'
import {
  getYouTubeAuthUrl,
  resolveYouTubeOAuthCredentials,
  youtubeRedirectUri,
} from '@/lib/publish/youtubeClient'
import {
  findActiveHandoffByRawToken,
  hashHandoffToken,
  isClientOAuthHandoffEnabled,
  signSeriesOAuthState,
} from '@/lib/series/seriesPublishHandoff'

export const dynamic = 'force-dynamic'

interface RouteParams {
  params: Promise<{ handoffToken: string }>
}

/**
 * POST /api/deliver/[handoffToken]/youtube/auth
 * Generates a Google OAuth URL scoped to `series_channel_bindings` via HMAC-signed state
 * so a Family Steward can bind their Family YouTube Brand Account with zero SceneFlow login.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    if (!isClientOAuthHandoffEnabled()) {
      return NextResponse.json(
        {
          success: false,
          code: 'CLIENT_OAUTH_DISABLED',
          error:
            'Direct client YouTube OAuth handoff is awaiting Google OAuth App Verification. Use the 1-Click Delivery Pack or YouTube Brand Account Manager bridge below.',
        },
        { status: 503 }
      )
    }

    const { handoffToken } = await params
    const resolved = await findActiveHandoffByRawToken(handoffToken)
    if (!resolved) {
      return NextResponse.json(
        { success: false, error: 'Delivery link not found, revoked, or expired' },
        { status: 404 }
      )
    }

    if (!resolved.handoff.allowed_actions.includes('connect_youtube')) {
      return NextResponse.json(
        { success: false, error: 'Connecting a YouTube channel is not permitted on this link' },
        { status: 403 }
      )
    }

    const body = (await request.json().catch(() => ({}))) as { popup?: boolean }
    const creds = await resolveYouTubeOAuthCredentials()
    const redirectUri = youtubeRedirectUri(request.nextUrl.origin)
    const signedState = signSeriesOAuthState({
      seriesId: resolved.series.id,
      handoffTokenHash: hashHandoffToken(handoffToken),
      returnTo: `/deliver/${encodeURIComponent(handoffToken)}`,
      redirectUri,
      openerOrigin: request.nextUrl.origin,
      popup: Boolean(body.popup),
    })

    const authUrl = getYouTubeAuthUrl(signedState, request.nextUrl.origin, creds)
    return NextResponse.json({ success: true, authUrl })
  } catch (error) {
    console.error('[Client Deliver YouTube Auth POST]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Failed to start YouTube OAuth' },
      { status: 500 }
    )
  }
}
