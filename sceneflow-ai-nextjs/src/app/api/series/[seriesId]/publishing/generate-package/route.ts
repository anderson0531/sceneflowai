import { NextRequest, NextResponse } from 'next/server'
import { Project } from '@/models/Project'
import { authorizeSeriesPublishingRequest } from '@/lib/series/seriesPublishingServer'
import {
  buildSeriesEpisodeNavigationContext,
  getSeriesPublishingConfig,
  resolveEpisodeChaptersFromProjectMetadata,
} from '@/lib/series/seriesPublishing'
import { generateYouTubeMetadata } from '@/lib/publish/youtubeMetadataGenerator'
import type {
  SeriesChapterTimestamp,
  SeriesEpisodeLocalizedMetadata,
} from '@/types/seriesPublishing'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

interface RouteParams {
  params: Promise<{ seriesId: string }>
}

/**
 * POST /api/series/[seriesId]/publishing/generate-package
 *
 * Generates series-aware localized metadata (YouTube title, chaptered description with
 * playlists + Prev/Next links + Series Join Code, Facebook/WhatsApp post copy, TikTok caption)
 * for a specific episode and persists it onto `Series.metadata.publishing.episodes[episodeId]`.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params
    const auth = await authorizeSeriesPublishingRequest(request, seriesId, 'write')
    if (!auth.ok) return auth.response

    const { series } = auth.data
    const body = (await request.json()) as {
      episodeId?: string
      locale?: string
      targetLanguages?: string[]
      chapters?: SeriesChapterTimestamp[]
      assignedPlaylistKeys?: string[]
      includeSceneFlowCta?: boolean
      persist?: boolean
    }

    if (!body.episodeId) {
      return NextResponse.json(
        { success: false, error: 'episodeId is required' },
        { status: 400 }
      )
    }

    const blueprint = (series.episode_blueprints || []).find(
      (ep) => ep.id === body.episodeId
    )
    if (!blueprint) {
      return NextResponse.json(
        { success: false, error: 'Episode not found in series' },
        { status: 404 }
      )
    }

    const metadata = { ...(series.metadata || {}) } as Record<string, unknown>
    const publishing = getSeriesPublishingConfig(metadata, series.title)

    // Pull deterministic chapter timestamps & scene headings from linked Project if available
    let derivedChapters: SeriesChapterTimestamp[] = body.chapters || []
    let sceneHeadings: string[] = []
    if (blueprint.projectId) {
      const project = await Project.findByPk(blueprint.projectId, {
        attributes: ['id', 'title', 'metadata'],
      })
      const projMeta = (project?.metadata || {}) as Record<string, unknown>
      if (derivedChapters.length === 0) {
        derivedChapters = resolveEpisodeChaptersFromProjectMetadata(projMeta)
      }
      sceneHeadings = derivedChapters.map((c) => c.label).slice(0, 8)
    }

    if (body.assignedPlaylistKeys && body.assignedPlaylistKeys.length > 0) {
      publishing.episodes[blueprint.id] = {
        ...(publishing.episodes[blueprint.id] || {
          episodeId: blueprint.id,
          episodeNumber: blueprint.episodeNumber,
          projectId: blueprint.projectId,
          publishedToPremierePage: false,
        }),
        assignedPlaylistKeys: body.assignedPlaylistKeys,
      }
    }

    const seriesContext = buildSeriesEpisodeNavigationContext({
      seriesTitle: series.title,
      metadata: { ...metadata, publishing },
      episodeBlueprints: series.episode_blueprints || [],
      episodeId: blueprint.id,
      chapters: derivedChapters,
      appOrigin: request.nextUrl.origin,
    })

    const primaryLocale = (body.locale || publishing.defaultLanguages[0] || 'en').trim()
    const targetLanguages =
      Array.isArray(body.targetLanguages) && body.targetLanguages.length > 0
        ? body.targetLanguages
        : publishing.defaultLanguages

    const generated = await generateYouTubeMetadata({
      projectTitle: blueprint.title,
      synopsis: blueprint.synopsis || blueprint.logline,
      genre: series.genre || undefined,
      unitKind: 'master',
      sceneHeadings,
      locale: primaryLocale,
      targetLanguages,
      includeSceneFlowCta:
        body.includeSceneFlowCta !== undefined
          ? body.includeSceneFlowCta
          : !publishing.branding?.hideSceneFlowBadge && publishing.mode !== 'family_legacy',
      seriesContext: seriesContext || undefined,
    })

    const metadataByLanguage: Record<string, SeriesEpisodeLocalizedMetadata> = {}
    for (const [lang, item] of Object.entries(generated.translations)) {
      metadataByLanguage[lang] = {
        title: item.title,
        youtubeDescription: item.description,
        socialPostCopy: item.socialPostCopy || '',
        tiktokCaption: item.tiktokCaption || '',
        tags: item.tags,
      }
    }

    if (body.persist !== false) {
      const existingEp = publishing.episodes[blueprint.id]
      publishing.episodes[blueprint.id] = {
        ...(existingEp || {
          episodeId: blueprint.id,
          episodeNumber: blueprint.episodeNumber,
          projectId: blueprint.projectId,
          publishedToPremierePage: false,
        }),
        episodeNumber: blueprint.episodeNumber,
        projectId: blueprint.projectId || existingEp?.projectId,
        chapters: derivedChapters.length > 0 ? derivedChapters : existingEp?.chapters,
        metadataByLanguage: {
          ...(existingEp?.metadataByLanguage || {}),
          ...metadataByLanguage,
        },
      }
      metadata.publishing = publishing
      await series.update({ metadata })
    }

    return NextResponse.json({
      success: true,
      episodeId: blueprint.id,
      episodeNumber: blueprint.episodeNumber,
      usedAi: generated.usedAi,
      chapters: derivedChapters,
      primary: generated.primary,
      metadataByLanguage,
      seriesContext,
    })
  } catch (error) {
    console.error('[Series Publishing Generate Package POST]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Package generation failed' },
      { status: 500 }
    )
  }
}
