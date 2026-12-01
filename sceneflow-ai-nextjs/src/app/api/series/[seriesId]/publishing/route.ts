import { NextRequest, NextResponse } from 'next/server'
import { authorizeSeriesPublishingRequest } from '@/lib/series/seriesPublishingServer'
import {
  buildSeriesJoinUrl,
  buildSeriesPremiereHubUrl,
  generateSeriesJoinCode,
  getSeriesPublishingConfig,
  mergeSeriesPublishingConfig,
} from '@/lib/series/seriesPublishing'
import type {
  SeriesPlaylistTaxonomy,
  SeriesPublishingConfig,
} from '@/types/seriesPublishing'

export const dynamic = 'force-dynamic'

interface RouteParams {
  params: Promise<{ seriesId: string }>
}

/**
 * GET /api/series/[seriesId]/publishing
 * Returns normalized Series Publishing configuration + computed URLs.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params
    const auth = await authorizeSeriesPublishingRequest(request, seriesId, 'read')
    if (!auth.ok) return auth.response

    const { series } = auth.data
    const metadata = (series.metadata || {}) as Record<string, unknown>
    const publishing = getSeriesPublishingConfig(metadata, series.title)
    const shareToken = typeof metadata.shareToken === 'string' ? metadata.shareToken : undefined

    return NextResponse.json({
      success: true,
      seriesId: series.id,
      seriesTitle: series.title,
      publishing,
      premiereHubUrl: publishing.premierePageEnabled
        ? buildSeriesPremiereHubUrl(shareToken, request.nextUrl.origin)
        : undefined,
      joinUrl:
        publishing.joinCode?.enabled && publishing.joinCode.code
          ? buildSeriesJoinUrl(publishing.joinCode.code, {
              studioIntakeToken: publishing.joinCode.studioIntakeToken,
              appOrigin: request.nextUrl.origin,
            })
          : undefined,
    })
  } catch (error) {
    console.error('[Series Publishing GET]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Failed to load publishing config' },
      { status: 500 }
    )
  }
}

/**
 * PATCH /api/series/[seriesId]/publishing
 * Updates `Series.metadata.publishing` (mode preset, multi-playlist taxonomy, Join Code, bumpers, episode ledger).
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params
    const auth = await authorizeSeriesPublishingRequest(request, seriesId, 'write')
    if (!auth.ok) return auth.response

    const { series } = auth.data
    const body = (await request.json()) as Partial<SeriesPublishingConfig> & {
      applyTaxonomyPreset?: SeriesPlaylistTaxonomy
      generateJoinCode?: boolean
    }

    const metadata = { ...(series.metadata || {}) } as Record<string, unknown>
    const current = getSeriesPublishingConfig(metadata, series.title)

    const patch: Partial<SeriesPublishingConfig> & {
      applyTaxonomyPreset?: SeriesPlaylistTaxonomy
      seriesTitle?: string
    } = {
      ...body,
      seriesTitle: series.title,
    }

    if (body.generateJoinCode) {
      patch.joinCode = {
        ...(current.joinCode || {}),
        ...(body.joinCode || {}),
        code: body.joinCode?.code?.trim() || generateSeriesJoinCode(series.title),
        enabled: body.joinCode?.enabled ?? true,
        createdAt: current.joinCode?.createdAt || new Date().toISOString(),
      }
    }

    const nextPublishing = mergeSeriesPublishingConfig(current, patch)
    metadata.publishing = nextPublishing
    await series.update({ metadata })

    const shareToken = typeof metadata.shareToken === 'string' ? metadata.shareToken : undefined

    return NextResponse.json({
      success: true,
      seriesId: series.id,
      publishing: nextPublishing,
      premiereHubUrl: nextPublishing.premierePageEnabled
        ? buildSeriesPremiereHubUrl(shareToken, request.nextUrl.origin)
        : undefined,
      joinUrl:
        nextPublishing.joinCode?.enabled && nextPublishing.joinCode.code
          ? buildSeriesJoinUrl(nextPublishing.joinCode.code, {
              studioIntakeToken: nextPublishing.joinCode.studioIntakeToken,
              appOrigin: request.nextUrl.origin,
            })
          : undefined,
    })
  } catch (error) {
    console.error('[Series Publishing PATCH]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Failed to update publishing config' },
      { status: 500 }
    )
  }
}
