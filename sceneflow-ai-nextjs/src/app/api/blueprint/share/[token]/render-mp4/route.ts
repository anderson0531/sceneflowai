import { NextRequest, NextResponse } from 'next/server'
import { sequelize } from '@/config/database'
import RenderJob from '@/models/RenderJob'
import { getPayload, resolveBlueprintShareByToken } from '@/lib/blueprint/shareSession'
import { requireOwnerForSession, sessionDbId } from '@/lib/blueprint/shareAuth'
import {
  enqueueBlueprintStoryboardMp4Render,
  handleBlueprintStoryboardRenderCallback,
  resolveStoryboardMp4AccessPolicy,
} from '@/lib/blueprint/blueprintStoryboardMp4'

export const runtime = 'nodejs'
export const maxDuration = 60

type RouteCtx = { params: Promise<{ token: string }> }

export async function GET(req: NextRequest, ctx: RouteCtx) {
  try {
    const { token } = await ctx.params
    await sequelize.authenticate()

    const resolved = await resolveBlueprintShareByToken(token)
    if (!resolved) {
      return NextResponse.json({ success: false, error: 'Blueprint session not found' }, { status: 404 })
    }

    const { session, payload } = resolved
    const lang = (
      req.nextUrl.searchParams.get('lang') ||
      payload.sectionAudioLanguage ||
      'en'
    )
      .trim()
      .toLowerCase()
    const access = resolveStoryboardMp4AccessPolicy(payload.shareSettings)
    let entry = payload.storyboardMp4ByLanguage?.[lang] || null

    // Sync live status from RenderJob if currently queued/processing
    if (entry && (entry.status === 'queued' || entry.status === 'processing') && entry.jobId) {
      const job = await RenderJob.findByPk(entry.jobId).catch(() => null)
      if (job) {
        if (job.status === 'COMPLETED' && job.download_url) {
          await handleBlueprintStoryboardRenderCallback({
            sessionId: sessionDbId(session),
            jobId: job.id,
            status: 'COMPLETED',
            downloadUrl: job.download_url,
            language: lang,
          })
          entry = {
            ...entry,
            status: 'completed',
            downloadUrl: job.download_url,
            completedAt: job.completed_at?.toISOString() || new Date().toISOString(),
          }
        } else if (job.status === 'FAILED') {
          entry = {
            ...entry,
            status: 'failed',
            error: job.error || 'Render failed',
          }
        } else if (job.status === 'PROCESSING') {
          entry = { ...entry, status: 'processing' }
        }
      }
    }

    return NextResponse.json({
      success: true,
      language: lang,
      access,
      render: entry,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch Storyboard MP4 status'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

/**
 * Creator-only Storyboard 1080p MP4 render trigger.
 *
 * Rendering is initiated intentionally by the Blueprint creator in Studio so
 * share-link viewers cannot trigger Cloud Run FFmpeg jobs. Once rendered, the
 * completed MP4 download appears automatically on the shared Blueprint screen.
 */
export async function POST(req: NextRequest, ctx: RouteCtx) {
  try {
    const { token } = await ctx.params
    await sequelize.authenticate()

    const ownerAuth = await requireOwnerForSession(token)
    if (!ownerAuth.ok || !ownerAuth.session) {
      const isNotFound = !ownerAuth.ok && ownerAuth.status === 404
      return NextResponse.json(
        {
          success: false,
          error: isNotFound
            ? 'Blueprint session not found'
            : 'Storyboard MP4 rendering is restricted to the Blueprint creator in Studio.',
        },
        { status: isNotFound ? 404 : 403 }
      )
    }

    const session = ownerAuth.session
    const payload = getPayload(session)
    if (!payload) {
      return NextResponse.json({ success: false, error: 'Blueprint session payload missing' }, { status: 404 })
    }

    const body = (await req.json().catch(() => ({}))) as {
      language?: string
    }

    const lang = (body.language || payload.sectionAudioLanguage || 'en').trim().toLowerCase()
    const origin = new URL(req.url).origin

    const result = await enqueueBlueprintStoryboardMp4Render({
      session,
      payload,
      language: lang,
      origin,
      ownerBypass: true,
    })

    if (!result.ok) {
      return NextResponse.json(
        {
          success: false,
          error: result.error,
          access: result.access,
        },
        { status: result.status }
      )
    }

    return NextResponse.json({
      success: true,
      cached: result.cached,
      access: result.access,
      render: result.entry,
    })
  } catch (err: unknown) {
    console.error('[blueprint/share/render-mp4] POST Error:', err)
    const message = err instanceof Error ? err.message : 'Failed to enqueue Storyboard MP4 render'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
