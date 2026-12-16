import { NextRequest, NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin/requireAdmin'
import { runOpsMonitorScan } from '@/lib/monitoring/opsMonitorRunner'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

/**
 * GET /api/cron/ops-monitor
 *
 * Scheduled every 15 minutes via Vercel Cron.
 * Scans support@sceneflowai.studio (Gmail API Inbox + VIP Spam rescue),
 * checks Postgres `provider_api_runs` failure/429 spikes and open support ticket SLAs,
 * and immediately escalates P0/P1 issues to brian@sceneflowai.studio.
 *
 * Fail-closed auth: requires `Authorization: Bearer <CRON_SECRET>` OR Admin session.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim()
  const authHeader = request.headers.get('authorization')

  let authorized = false
  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    authorized = true
  } else {
    const admin = await requireAdminSession().catch(() => ({ authorized: false }))
    if (admin.authorized) {
      authorized = true
    }
  }

  if (!authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { searchParams } = new URL(request.url)
    const dryRun = searchParams.get('dryRun') === '1'
    const summary = await runOpsMonitorScan({ dryRun })

    return NextResponse.json({ ok: true, ...summary }, { status: 200 })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[Cron:OpsMonitor] Scan failed:', message)
    return NextResponse.json(
      { ok: false, error: 'Ops monitor scan failed', details: message },
      { status: 500 }
    )
  }
}
