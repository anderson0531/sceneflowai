import { NextRequest, NextResponse } from 'next/server'
import { authorizeSeriesPublishingRequest } from '@/lib/series/seriesPublishingServer'
import {
  buildSeriesEpisodeNavigationContext,
  getSeriesPublishingConfig,
} from '@/lib/series/seriesPublishing'
import { refreshSeriesDescriptionBlock } from '@/lib/publish/youtubeMetadataGenerator'
import { updateYouTubeVideoSnippet } from '@/lib/publish/youtubeClient'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

interface RouteParams {
  params: Promise<{ seriesId: string }>
}

/**
 * POST /api/series/[seriesId]/publishing/backfill-links
 *
 * Refreshes the deterministic Series Navigation / Playlist / Prev-Next / Join Code block
 * on all previously published YouTube videos in the Series via `videos.update`.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params
    const auth = await authorizeSeriesPublishingRequest(request, seriesId, 'write')
    if (!auth.ok) return auth.response

    const { series, actorUserId } = auth.data
    const body = (await request.json().catch(() => ({}))) as {
      episodeIds?: string[]
      dryRun?: boolean
    }

    const metadata = { ...(series.metadata || {}) } as Record<string, unknown>
    const publishing = getSeriesPublishingConfig(metadata, series.title)
    const targetIds =
      Array.isArray(body.episodeIds) && body.episodeIds.length > 0
        ? new Set(body.episodeIds)
        : null

    const primaryLang = publishing.defaultLanguages[0] || 'en'
    const includeCta =
      !publishing.branding?.hideSceneFlowBadge && publishing.mode !== 'family_legacy'

    const updated: Array<{ episodeId: string; videoId: string; description: string }> = []
    const warnings: Array<{ episodeId: string; videoId: string; error: string }> = []

    const ordered = [...(series.episode_blueprints || [])].sort(
      (a, b) => a.episodeNumber - b.episodeNumber
    )

    for (const bp of ordered) {
      if (targetIds && !targetIds.has(bp.id)) continue
      const epRec = publishing.episodes[bp.id]
      const videoId = epRec?.youtube?.videoId
      if (!videoId) continue

      const seriesContext = buildSeriesEpisodeNavigationContext({
        seriesTitle: series.title,
        metadata,
        episodeBlueprints: ordered,
        episodeId: bp.id,
        chapters: epRec.chapters,
        appOrigin: request.nextUrl.origin,
      })
      if (!seriesContext) continue

      const existingMeta = epRec.metadataByLanguage?.[primaryLang]
      const title = existingMeta?.title || `${series.title} · Ep. ${bp.episodeNumber}: ${bp.title}`
      const baseDescription =
        existingMeta?.youtubeDescription || bp.synopsis || bp.logline || bp.title
      const refreshedDescription = refreshSeriesDescriptionBlock(
        baseDescription,
        seriesContext,
        primaryLang,
        includeCta
      )

      if (body.dryRun) {
        updated.push({ episodeId: bp.id, videoId, description: refreshedDescription })
        continue
      }

      try {
        await updateYouTubeVideoSnippet(actorUserId, {
          videoId,
          title,
          description: refreshedDescription,
          tags: existingMeta?.tags,
          categoryId: publishing.youtube.categoryId,
          defaultLanguage: primaryLang,
        })

        publishing.episodes[bp.id] = {
          ...epRec,
          metadataByLanguage: {
            ...(epRec.metadataByLanguage || {}),
            [primaryLang]: {
              title,
              youtubeDescription: refreshedDescription,
              socialPostCopy: existingMeta?.socialPostCopy || '',
              tiktokCaption: existingMeta?.tiktokCaption || '',
              tags: existingMeta?.tags || [],
            },
          },
        }
        updated.push({ episodeId: bp.id, videoId, description: refreshedDescription })
      } catch (err) {
        warnings.push({
          episodeId: bp.id,
          videoId,
          error: err instanceof Error ? err.message : 'Failed to update YouTube video description',
        })
      }
    }

    if (!body.dryRun && updated.length > 0) {
      metadata.publishing = publishing
      await series.update({ metadata })
    }

    return NextResponse.json({
      success: true,
      dryRun: Boolean(body.dryRun),
      updatedCount: updated.length,
      updated,
      ...(warnings.length > 0 ? { warnings } : {}),
    })
  } catch (error) {
    console.error('[Series Publishing Backfill Links POST]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Backfill failed' },
      { status: 500 }
    )
  }
}
