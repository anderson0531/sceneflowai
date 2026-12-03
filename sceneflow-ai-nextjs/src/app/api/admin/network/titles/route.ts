import { NextRequest, NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin/requireAdmin'
import {
  decideNetworkTitle,
  listNetworkTitles,
} from '@/lib/network/networkCatalogService'
import type { NetworkProgrammingDecision, NetworkTitleStatus } from '@/lib/network/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const VALID_DECISIONS = new Set(['accepted', 'hold', 'rejected', 'live'])

export async function GET(req: NextRequest) {
  const session = await requireAdminSession()
  if (!session.authorized) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 401 })
  }

  const statusParam = req.nextUrl.searchParams.get('status') as NetworkTitleStatus | null
  const titles = await listNetworkTitles(statusParam || undefined)
  return NextResponse.json({ titles })
}

export async function POST(req: NextRequest) {
  const session = await requireAdminSession()
  if (!session.authorized) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 401 })
  }

  const body = await req.json().catch(() => ({}))
  const titleId = typeof body?.titleId === 'string' ? body.titleId.trim() : ''
  const decision = typeof body?.decision === 'string' ? body.decision.trim() : ''

  if (!titleId || !VALID_DECISIONS.has(decision)) {
    return NextResponse.json(
      { error: 'titleId and valid decision (accepted | hold | rejected | live) are required' },
      { status: 400 }
    )
  }

  try {
    const result = await decideNetworkTitle({
      titleId,
      decision: decision as NetworkProgrammingDecision | 'live',
      adminEmail: session.email || 'admin',
      notes: typeof body?.notes === 'string' ? body.notes : undefined,
      packageHls: Boolean(body?.packageHls),
      hlsOutputPrefix:
        typeof body?.hlsOutputPrefix === 'string' ? body.hlsOutputPrefix : undefined,
    })
    return NextResponse.json({ ok: true, ...result })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update network title' },
      { status: 404 }
    )
  }
}
