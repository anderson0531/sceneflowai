import { NextRequest, NextResponse } from 'next/server'
import { getAuthenticatedUserId } from '@/lib/projectAccess'
import { requireAdminSession } from '@/lib/admin/requireAdmin'
import {
  isNetworkWatchEnabled,
  recordQualifiedHeartbeat,
} from '@/lib/network/networkCatalogService'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  if (!isNetworkWatchEnabled()) {
    const admin = await requireAdminSession()
    if (!admin.authorized) {
      return NextResponse.json({ error: 'SceneFlow Network is not enabled' }, { status: 404 })
    }
  }

  const accountId = await getAuthenticatedUserId(req)
  if (!accountId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await req.json().catch(() => ({}))
  const titleId = typeof body?.titleId === 'string' ? body.titleId.trim() : ''
  const creatorUserId =
    typeof body?.creatorUserId === 'string' ? body.creatorUserId.trim() : ''

  if (!titleId || !creatorUserId) {
    return NextResponse.json(
      { error: 'titleId and creatorUserId are required' },
      { status: 400 }
    )
  }

  const result = await recordQualifiedHeartbeat({
    titleId,
    accountId,
    creatorUserId,
    atMs: Date.now(),
    deltaSeconds: Number(body?.deltaSeconds ?? 0),
    isSubscriber: Boolean(body?.isSubscriber),
    isTrailer: Boolean(body?.isTrailer),
    isVisible: body?.isVisible !== false,
    titleElapsedSeconds: Number(body?.titleElapsedSeconds ?? 0),
  })

  return NextResponse.json(result)
}
