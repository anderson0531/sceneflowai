import { NextRequest, NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin/requireAdmin'
import { sendOpsTestAlertEmail } from '@/lib/monitoring/opsEscalationEmailer'
import {
  listOpsIncidents,
  loadOpsMonitorState,
  updateOpsIncidentStatus,
} from '@/lib/monitoring/opsIncidentStore'
import { getOpsMonitorIntegrationStatus } from '@/lib/monitoring/opsMonitorConfig'
import { runOpsDailyDigest, runOpsMonitorScan } from '@/lib/monitoring/opsMonitorRunner'
import type { OpsIncidentSource, OpsIncidentStatus } from '@/lib/monitoring/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

const VALID_STATUSES = new Set<OpsIncidentStatus>(['open', 'acknowledged', 'resolved', 'muted'])

export async function GET(request: NextRequest) {
  const admin = await requireAdminSession()
  if (!admin.authorized) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { searchParams } = request.nextUrl
  const limitParam = Number(searchParams.get('limit') || '100')
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 100
  const statusParam = (searchParams.get('status') || 'all') as OpsIncidentStatus | 'all'
  const sourceParam = (searchParams.get('source') || 'all') as OpsIncidentSource | 'all'

  const [state, incidents] = await Promise.all([
    loadOpsMonitorState(),
    listOpsIncidents({ limit, status: statusParam, source: sourceParam }),
  ])

  return NextResponse.json({
    success: true,
    integrations: getOpsMonitorIntegrationStatus(),
    state,
    incidents,
  })
}

export async function POST(request: NextRequest) {
  const admin = await requireAdminSession()
  if (!admin.authorized) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = (await request.json().catch(() => ({}))) as {
    action?: 'scan' | 'digest' | 'test-alert'
    force?: boolean
    dryRun?: boolean
  }

  if (body.action === 'scan') {
    const summary = await runOpsMonitorScan({ dryRun: body.dryRun === true })
    return NextResponse.json({ success: true, action: 'scan', summary })
  }

  if (body.action === 'digest') {
    const digest = await runOpsDailyDigest({
      dryRun: body.dryRun === true,
      force: body.force !== false,
    })
    return NextResponse.json({ success: true, action: 'digest', digest })
  }

  if (body.action === 'test-alert') {
    const outcome = await sendOpsTestAlertEmail(admin.email || undefined)
    if (!outcome.sent) {
      return NextResponse.json(
        { success: false, error: outcome.error || 'Failed to send test alert' },
        { status: 500 }
      )
    }
    return NextResponse.json({ success: true, action: 'test-alert', outcome })
  }

  return NextResponse.json(
    { error: 'Invalid action. Use "scan", "digest", or "test-alert".' },
    { status: 400 }
  )
}

export async function PATCH(request: NextRequest) {
  const admin = await requireAdminSession()
  if (!admin.authorized) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = (await request.json().catch(() => ({}))) as {
    id?: string
    fingerprint?: string
    status?: OpsIncidentStatus
    note?: string
  }

  const key = (body.fingerprint || body.id || '').trim()
  if (!key) {
    return NextResponse.json({ error: 'id or fingerprint is required' }, { status: 400 })
  }
  if (!body.status || !VALID_STATUSES.has(body.status)) {
    return NextResponse.json(
      { error: 'Valid status is required (open | acknowledged | resolved | muted)' },
      { status: 400 }
    )
  }

  const updated = await updateOpsIncidentStatus(
    key,
    body.status,
    admin.email || undefined,
    body.note
  )

  if (!updated) {
    return NextResponse.json({ error: 'Incident not found' }, { status: 404 })
  }

  return NextResponse.json({ success: true, incident: updated })
}
