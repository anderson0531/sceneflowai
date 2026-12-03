import { NextRequest, NextResponse } from 'next/server'
import '@/models'
import { assertProjectAccess, getAuthenticatedUserId } from '@/lib/projectAccess'
import { buildRemasterPlan } from '@/lib/projects/remasterProject'
import {
  getVideoProviderCapabilities,
  type VideoGenerationMode,
  type VideoGenerationQuality,
} from '@/lib/video/videoGenerationPolicy'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteCtx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, ctx: RouteCtx) {
  const actorUserId = await getAuthenticatedUserId(req)
  if (!actorUserId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await ctx.params
  const access = await assertProjectAccess(id, actorUserId)
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status })
  }

  const meta = (access.project.metadata || {}) as Record<string, any>
  return NextResponse.json({
    projectId: access.project.id,
    activeRemaster: meta.activeRemaster || null,
    remasterHistory: Array.isArray(meta.remasterHistory) ? meta.remasterHistory : [],
    capabilities: {
      vertex: getVideoProviderCapabilities('vertex'),
      kling: getVideoProviderCapabilities('kling'),
    },
  })
}

export async function POST(req: NextRequest, ctx: RouteCtx) {
  const actorUserId = await getAuthenticatedUserId(req)
  if (!actorUserId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await ctx.params
  const access = await assertProjectAccess(id, actorUserId)
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status })
  }

  const body = await req.json().catch(() => ({}))
  const targetMode: VideoGenerationMode =
    body?.targetMode === 'creative' ? 'creative' : 'standard'
  const targetQuality: VideoGenerationQuality =
    body?.targetQuality === 'draft' ? 'draft' : 'final'
  const targetResolution = body?.targetResolution === '1080p' ? '1080p' : '4k'
  const targetLanguages = Array.isArray(body?.targetLanguages)
    ? (body.targetLanguages as unknown[]).filter((l): l is string => typeof l === 'string')
    : undefined

  const { remaster, nextMetadata } = buildRemasterPlan({
    projectMetadata: access.project.metadata,
    requestedBy: actorUserId,
    targetMode,
    targetQuality,
    targetResolution,
    enableTensorRtVsr: body?.enableTensorRtVsr !== false,
    enableAudio2FaceLipSync: Boolean(body?.enableAudio2FaceLipSync),
    targetLanguages,
  })

  await access.project.update({ metadata: nextMetadata })

  return NextResponse.json({
    success: true,
    projectId: access.project.id,
    remaster,
  })
}
