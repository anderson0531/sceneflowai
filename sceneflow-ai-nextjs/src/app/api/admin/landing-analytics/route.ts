import { NextRequest, NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin/requireAdmin'
import { getLandingAnalyticsReport } from '@/lib/analytics/landingAnalyticsStore'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdminSession()
    if (!admin.authorized) {
      return NextResponse.json(
        { error: 'Forbidden', message: 'Admin privileges required' },
        { status: 403 }
      )
    }

    const { searchParams } = request.nextUrl
    const daysParam = Number(searchParams.get('days') || '30')
    const rangeDays = Number.isFinite(daysParam) ? Math.min(Math.max(Math.round(daysParam), 1), 90) : 30
    const localeFilter = (searchParams.get('locale') || 'all').trim() || 'all'

    const report = await getLandingAnalyticsReport({
      rangeDays,
      localeFilter,
    })

    return NextResponse.json({
      success: true,
      report,
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unexpected error'
    console.error('[GET /api/admin/landing-analytics] Error:', error)
    return NextResponse.json(
      { error: 'Failed to load landing page analytics', message },
      { status: 500 }
    )
  }
}
