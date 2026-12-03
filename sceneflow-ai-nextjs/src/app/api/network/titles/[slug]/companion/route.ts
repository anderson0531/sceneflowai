import { NextRequest, NextResponse } from 'next/server'
import '@/models'
import Project from '@/models/Project'
import Series from '@/models/Series'
import { requireAdminSession } from '@/lib/admin/requireAdmin'
import {
  buildCompanionWorldVaultDto,
  getNetworkTitleBySlug,
  isNetworkWatchEnabled,
} from '@/lib/network/networkCatalogService'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteCtx = { params: Promise<{ slug: string }> }

export async function GET(_req: NextRequest, ctx: RouteCtx) {
  if (!isNetworkWatchEnabled()) {
    const admin = await requireAdminSession()
    if (!admin.authorized) {
      return NextResponse.json({ error: 'SceneFlow Network is not enabled' }, { status: 404 })
    }
  }

  const { slug } = await ctx.params
  const titleRecord = await getNetworkTitleBySlug(slug)
  if (!titleRecord) {
    return NextResponse.json({ error: 'Title not found' }, { status: 404 })
  }

  const [project, series] = await Promise.all([
    Project.findByPk(titleRecord.projectId).catch(() => null),
    titleRecord.seriesId ? Series.findByPk(titleRecord.seriesId).catch(() => null) : Promise.resolve(null),
  ])

  const companion = buildCompanionWorldVaultDto({
    titleRecord,
    projectMetadata: project?.metadata || null,
    seriesMetadata: (series as any)?.metadata || null,
  })

  return NextResponse.json({ ok: true, companion })
}
