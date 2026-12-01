import { NextRequest, NextResponse } from 'next/server'
import { resolveSeriesByJoinCode } from '@/lib/series/seriesPublishingServer'
import { normalizeSeriesJoinCode } from '@/lib/series/seriesPublishing'

export const dynamic = 'force-dynamic'

interface RouteParams {
  params: Promise<{ code: string }>
}

/**
 * GET /api/series/join/[code]
 *
 * Public allowlist endpoint that resolves a Series Join Code (e.g., `ANDERSON-4821`)
 * embedded in YouTube video descriptions into safe white-label intake metadata.
 * Never exposes internal IDs, emails, or OAuth credentials.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { code } = await params
    const normalized = normalizeSeriesJoinCode(code)
    if (!normalized) {
      return NextResponse.json(
        { success: false, error: 'Invalid series join code' },
        { status: 400 }
      )
    }

    const resolved = await resolveSeriesByJoinCode(normalized, request.nextUrl.origin)
    if (!resolved) {
      return NextResponse.json(
        { success: false, error: 'Series join code not found or disabled' },
        { status: 404 }
      )
    }

    return NextResponse.json({
      success: true,
      series: resolved,
    })
  } catch (error) {
    console.error('[Series Join Code GET]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Failed to resolve join code' },
      { status: 500 }
    )
  }
}
