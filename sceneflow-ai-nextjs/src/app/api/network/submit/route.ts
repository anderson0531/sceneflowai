import { NextRequest, NextResponse } from 'next/server'
import '@/models'
import { assertProjectAccess, getAuthenticatedUserId } from '@/lib/projectAccess'
import { submitTitleForNetwork } from '@/lib/network/networkCatalogService'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const actorUserId = await getAuthenticatedUserId(req)
  if (!actorUserId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await req.json().catch(() => ({}))
  const projectId = typeof body?.projectId === 'string' ? body.projectId.trim() : ''
  if (!projectId) {
    return NextResponse.json({ error: 'projectId is required' }, { status: 400 })
  }

  const access = await assertProjectAccess(projectId, actorUserId)
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status })
  }

  const title =
    typeof body?.title === 'string' && body.title.trim()
      ? body.title.trim()
      : access.project.title
  const logline =
    typeof body?.logline === 'string' && body.logline.trim()
      ? body.logline.trim()
      : access.project.description || ''

  if (!logline) {
    return NextResponse.json({ error: 'logline is required' }, { status: 400 })
  }

  const locales = Array.isArray(body?.locales)
    ? (body.locales as unknown[]).filter((l): l is string => typeof l === 'string')
    : undefined

  const record = await submitTitleForNetwork({
    creatorUserId: actorUserId,
    creatorName: typeof body?.creatorName === 'string' ? body.creatorName : undefined,
    projectId: access.project.id,
    seriesId: access.project.series_id || null,
    title,
    logline,
    slug: typeof body?.slug === 'string' ? body.slug : undefined,
    mezzanineUri: typeof body?.mezzanineUri === 'string' ? body.mezzanineUri : undefined,
    exclusivePremiereUntil:
      typeof body?.exclusivePremiereUntil === 'string' ? body.exclusivePremiereUntil : undefined,
    locales,
  })

  return NextResponse.json({ ok: true, title: record }, { status: 201 })
}
