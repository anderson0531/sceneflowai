import { NextRequest, NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin/requireAdmin'
import { runMonthlyPoolSettlement } from '@/lib/network/networkCatalogService'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const session = await requireAdminSession()
  if (!session.authorized) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 401 })
  }

  const body = await req.json().catch(() => ({}))
  const monthKey = typeof body?.monthKey === 'string' ? body.monthKey.trim() : ''
  if (!/^\d{4}-\d{2}$/.test(monthKey)) {
    return NextResponse.json(
      { error: 'monthKey in YYYY-MM format is required' },
      { status: 400 }
    )
  }

  const result = await runMonthlyPoolSettlement({
    monthKey,
    grossWatchRevenue: Number(body?.grossWatchRevenue ?? 0),
    paymentGatewayFees: Number(body?.paymentGatewayFees ?? 0),
    hostingAndCdnCost: Number(body?.hostingAndCdnCost ?? 0),
    transcodeCost: Number(body?.transcodeCost ?? 0),
    settledBy: session.email || 'admin',
    persist: Boolean(body?.persist),
  })

  return NextResponse.json({ ok: true, ...result })
}
