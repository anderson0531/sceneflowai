import { NextRequest, NextResponse } from 'next/server'
import {
  addVideoToYouTubePlaylist,
  createYouTubePlaylist,
  listYouTubePlaylists,
  uploadVideoToYouTube,
} from '@/lib/publish/youtubeClient'
import { getSeriesPublishingConfig } from '@/lib/series/seriesPublishing'
import {
  findActiveHandoffByRawToken,
  getValidSeriesYouTubeAccessToken,
} from '@/lib/series/seriesPublishHandoff'
import { dispatchSeriesEpisodePremiereAlerts } from '@/lib/series/seriesSubscribers'
import type { YouTubePrivacyStatus } from '@/types/seriesPublishing'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

interface RouteParams {
  params: Promise<{ handoffToken: string }>
}

/**
 * POST /api/deliver/[handoffToken]/publish
 *
 * Server-side 1-click client publish: streams the finished 4K master directly from
 * GCS / Vercel Blob into the Family Steward's bound YouTube Brand Account, provisions
 * and attaches all selected playlists (`All Chapters` + Branch/Era), updates the Series
 * publication ledger, and optionally notifies subscribed family members.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { handoffToken } = await params
    const resolved = await findActiveHandoffByRawToken(handoffToken)
    if (!resolved) {
      return NextResponse.json(
        { success: false, error: 'Delivery link not found, revoked, or expired' },
        { status: 404 }
      )
    }

    if (!resolved.handoff.allowed_actions.includes('publish_youtube')) {
      return NextResponse.json(
        { success: false, error: 'Publishing to YouTube is not permitted on this link' },
        { status: 403 }
      )
    }

    const body = (await request.json().catch(() => ({}))) as {
      title?: string
      description?: string
      privacyStatus?: YouTubePrivacyStatus
      playlistKeys?: string[]
      allowPmPublish?: boolean
      notifySubscribers?: boolean
      personalNote?: string
    }

    const { accessToken, binding } = await getValidSeriesYouTubeAccessToken(resolved.series.id)
    if (typeof body.allowPmPublish === 'boolean' && resolved.handoff.recipient_role === 'steward') {
      await binding.update({ allow_pm_publish: body.allowPmPublish })
    }

    const metadata = { ...(resolved.series.metadata || {}) } as Record<string, unknown>
    const publishing = getSeriesPublishingConfig(metadata, resolved.series.title)
    const epRec = publishing.episodes[resolved.blueprint.id]
    const primaryLang = publishing.defaultLanguages[0] || 'en'
    const locMeta = epRec?.metadataByLanguage?.[primaryLang]
    const watchUrls = epRec?.watchUrlsByLanguage || {}
    const videoUrl = watchUrls[primaryLang] || Object.values(watchUrls)[0]

    if (!videoUrl) {
      return NextResponse.json(
        {
          success: false,
          error: 'No rendered video stream URL is attached to this episode yet. Contact your producer.',
        },
        { status: 400 }
      )
    }

    const title =
      body.title?.trim() ||
      locMeta?.title ||
      `${resolved.series.title} · Ep. ${resolved.blueprint.episodeNumber}: ${resolved.blueprint.title}`
    const description =
      body.description?.trim() ||
      locMeta?.youtubeDescription ||
      resolved.blueprint.synopsis ||
      resolved.blueprint.logline ||
      resolved.blueprint.title
    const privacyStatus: YouTubePrivacyStatus =
      body.privacyStatus || publishing.youtube.defaultPrivacy || 'unlisted'

    const authTarget = { accessToken }
    const uploadResult = await uploadVideoToYouTube(authTarget, {
      videoUrl,
      title,
      description,
      privacyStatus,
      language: primaryLang,
      tags: locMeta?.tags,
      categoryId: publishing.youtube.categoryId || '22',
      thumbnailUrl: epRec?.thumbnailUrl,
    })

    // Provision any missing selected playlists on the Steward's channel and attach video
    const requestedKeys = new Set<string>([
      'all_chapters',
      ...(Array.isArray(body.playlistKeys) && body.playlistKeys.length > 0
        ? body.playlistKeys
        : epRec?.assignedPlaylistKeys || []),
    ])

    const existingChannelPlaylists = new Map<string, { playlistId: string; url: string }>()
    try {
      const lists = await listYouTubePlaylists(authTarget)
      for (const l of lists) {
        existingChannelPlaylists.set(l.title.trim().toLowerCase(), {
          playlistId: l.playlistId,
          url: l.url,
        })
      }
    } catch {
      /* proceed with creation */
    }

    const updatedPlaylists = [...publishing.youtube.playlists]
    const playlistItemIds: Record<string, string> = {
      ...(epRec?.youtube?.playlistItemIds || {}),
    }
    const playlistWarnings: Array<{ key: string; error: string }> = []

    for (let i = 0; i < updatedPlaylists.length; i++) {
      const pl = updatedPlaylists[i]
      if (!requestedKeys.has(pl.key)) continue

      let playlistId = pl.youtubePlaylistId
      let playlistUrl = pl.youtubePlaylistUrl

      if (!playlistId) {
        const matched = existingChannelPlaylists.get(pl.label.trim().toLowerCase())
        if (matched) {
          playlistId = matched.playlistId
          playlistUrl = matched.url
        } else {
          try {
            const created = await createYouTubePlaylist(authTarget, {
              title: pl.label,
              description: pl.description || `${resolved.series.title} — ${pl.label}`,
              privacyStatus: pl.privacyStatus || privacyStatus,
              defaultLanguage: primaryLang,
            })
            playlistId = created.playlistId
            playlistUrl = created.url
          } catch (err) {
            playlistWarnings.push({
              key: pl.key,
              error: err instanceof Error ? err.message : 'Failed to create playlist',
            })
            continue
          }
        }
        updatedPlaylists[i] = {
          ...pl,
          youtubePlaylistId: playlistId,
          youtubePlaylistUrl: playlistUrl,
        }
      }

      if (playlistId) {
        try {
          const item = await addVideoToYouTubePlaylist(authTarget, {
            playlistId,
            videoId: uploadResult.videoId,
          })
          playlistItemIds[pl.key] = item.playlistItemId
        } catch (err) {
          playlistWarnings.push({
            key: pl.key,
            error: err instanceof Error ? err.message : 'Failed to add video to playlist',
          })
        }
      }
    }

    const nowIso = new Date().toISOString()
    publishing.youtube = {
      ...publishing.youtube,
      playlists: updatedPlaylists,
    }
    publishing.episodes[resolved.blueprint.id] = {
      ...(epRec || {
        episodeId: resolved.blueprint.id,
        episodeNumber: resolved.blueprint.episodeNumber,
        projectId: resolved.blueprint.projectId,
        publishedToPremierePage: true,
      }),
      publishedToPremierePage: true,
      publishedAt: epRec?.publishedAt || nowIso,
      assignedPlaylistKeys: Array.from(requestedKeys),
      youtube: {
        videoId: uploadResult.videoId,
        videoUrl: uploadResult.url,
        privacyStatus,
        playlistItemIds,
        publishedBy: 'steward_handoff',
        publishedAt: nowIso,
      },
    }

    metadata.publishing = publishing
    await resolved.series.update({ metadata })

    await resolved.handoff.update({
      status: 'published',
      approved_at: resolved.handoff.approved_at || new Date(),
      published_at: new Date(),
    })

    let notificationResult: { recipientCount: number; sentCount: number } | undefined
    if (body.notifySubscribers && resolved.handoff.allowed_actions.includes('notify_subscribers')) {
      try {
        const res = await dispatchSeriesEpisodePremiereAlerts({
          series: resolved.series,
          episodeId: resolved.blueprint.id,
          triggeredByUserId: null,
          personalNote: body.personalNote,
          appOrigin: request.nextUrl.origin,
        })
        notificationResult = {
          recipientCount: res.recipientCount,
          sentCount: res.sentCount,
        }
      } catch (notifyErr) {
        console.warn('[Client Deliver Publish] Notification warning:', notifyErr)
      }
    }

    return NextResponse.json({
      success: true,
      videoId: uploadResult.videoId,
      videoUrl: uploadResult.url,
      thumbnailUploaded: uploadResult.thumbnailUploaded,
      playlistItemIds,
      ...(playlistWarnings.length > 0 ? { playlistWarnings } : {}),
      ...(notificationResult ? { notificationResult } : {}),
    })
  } catch (error) {
    console.error('[Client Deliver Publish POST]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Publish failed' },
      { status: 500 }
    )
  }
}
