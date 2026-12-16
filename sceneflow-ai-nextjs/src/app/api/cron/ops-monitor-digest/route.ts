import { NextRequest, NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin/requireAdmin'
import { runOpsDailyDigest } from '@/lib/monitoring/opsMonitorRunner'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

/**
 * GET /api/cron/ops-monitor-digest
 *
 * Scheduled once daily via Vercel Cron (13:00 UTC).
 * Runs a fresh scan and sends a concise Daily Digest email to brian@sceneflowai.studio
 * summarizing open P0/P1 reminders, queued P2 support emails, non-spiking runtime warnings,
 * and open in-app creator tickets.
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
    const force = searchParams.get('force') === '1'
    const result = await runOpsDailyDigest({ dryRun, force })

    return NextResponse.json({ ok: true, ...result }, { status: 200 })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[Cron:OpsMonitorDigest] Failed:', message)
    return NextResponse.json(
      { ok: false, error: 'Ops daily digest failed', details: message },
      { status: 500 }
    )
  }
}
