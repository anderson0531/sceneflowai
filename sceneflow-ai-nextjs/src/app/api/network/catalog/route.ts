import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin/requireAdmin'
import {
  isNetworkWatchEnabled,
  listLiveWatchCatalog,
} from '@/lib/network/networkCatalogService'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  if (!isNetworkWatchEnabled()) {
    const admin = await requireAdminSession()
    if (!admin.authorized) {
      return NextResponse.json({ enabled: false, titles: [] }, { status: 404 })
    }
  }

  const titles = await listLiveWatchCatalog()
  return NextResponse.json({
    enabled: isNetworkWatchEnabled(),
    titles,
  })
}
