import { NextRequest, NextResponse } from 'next/server'
import { sequelize } from '@/config/database'
import CollabSession from '@/models/CollabSession'
import RenderJob from '@/models/RenderJob'
import { resolveBlueprintShareByToken } from '@/lib/blueprint/shareSession'
import { sessionDbId } from '@/lib/blueprint/shareAuth'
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

export async function POST(req: NextRequest, ctx: RouteCtx) {
  try {
    const { token } = await ctx.params
    await sequelize.authenticate()

    const resolved = await resolveBlueprintShareByToken(token)
    if (!resolved) {
      return NextResponse.json({ success: false, error: 'Blueprint session not found' }, { status: 404 })
    }

    const { session, payload } = resolved
    const body = (await req.json().catch(() => ({}))) as {
      language?: string
      action?: 'render' | 'unlock_addon'
    }

    const lang = (body.language || payload.sectionAudioLanguage || 'en').trim().toLowerCase()
    const origin = new URL(req.url).origin

    // Allow primary customer to confirm standalone Storyboard MP4 add-on unlock when no external checkout URL is forced
    let effectivePayload = payload
    if (body.action === 'unlock_addon') {
      if (resolved.accessRole === 'guest_reviewer') {
        return NextResponse.json(
          { success: false, error: 'GUEST_READ_ONLY: Only the primary customer can unlock downloads.' },
          { status: 403 }
        )
      }
      effectivePayload = {
        ...payload,
        shareSettings: {
          ...(payload.shareSettings || {}),
          storyboardMp4Unlocked: true,
        },
      }
      await CollabSession.update(
        { payload: effectivePayload as unknown as Record<string, unknown> },
        { where: { id: sessionDbId(session) } }
      )
    }

    const result = await enqueueBlueprintStoryboardMp4Render({
      session,
      payload: effectivePayload,
      language: lang,
      origin,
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
