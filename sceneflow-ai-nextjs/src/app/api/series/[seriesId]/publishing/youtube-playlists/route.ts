import { NextRequest, NextResponse } from 'next/server'
import { authorizeSeriesPublishingRequest } from '@/lib/series/seriesPublishingServer'
import { getSeriesPublishingConfig } from '@/lib/series/seriesPublishing'
import {
  addVideoToYouTubePlaylist,
  createYouTubePlaylist,
  listYouTubePlaylists,
} from '@/lib/publish/youtubeClient'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

interface RouteParams {
  params: Promise<{ seriesId: string }>
}

/**
 * POST /api/series/[seriesId]/publishing/youtube-playlists
 *
 * Provisions missing YouTube playlists configured for this Series (Master + Branch/Era playlists)
 * on the connected YouTube channel, reusing existing channel playlists with matching titles
 * when `reuseExistingByTitle` is true, and optionally attaches already-published episode videos.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params
    const auth = await authorizeSeriesPublishingRequest(request, seriesId, 'write')
    if (!auth.ok) return auth.response

    const { series, actorUserId } = auth.data
    const body = (await request.json().catch(() => ({}))) as {
      playlistKeys?: string[]
      reuseExistingByTitle?: boolean
      syncPublishedEpisodes?: boolean
    }

    const metadata = { ...(series.metadata || {}) } as Record<string, unknown>
    const publishing = getSeriesPublishingConfig(metadata, series.title)
    const targetKeys =
      Array.isArray(body.playlistKeys) && body.playlistKeys.length > 0
        ? new Set(body.playlistKeys)
        : null

    const existingByTitle = new Map<string, { playlistId: string; url: string }>()
    if (body.reuseExistingByTitle !== false) {
      try {
        const channelLists = await listYouTubePlaylists(actorUserId)
        for (const pl of channelLists) {
          existingByTitle.set(pl.title.trim().toLowerCase(), {
            playlistId: pl.playlistId,
            url: pl.url,
          })
        }
      } catch (listErr) {
        console.warn('[Series YouTube Playlists] Existing playlist list warning:', listErr)
      }
    }

    const created: Array<{ key: string; playlistId: string; url: string; reused: boolean }> = []
    const warnings: Array<{ key: string; error: string }> = []

    const updatedPlaylists = [...publishing.youtube.playlists]
    for (let i = 0; i < updatedPlaylists.length; i++) {
      const binding = updatedPlaylists[i]
      if (targetKeys && !targetKeys.has(binding.key)) continue
      if (binding.youtubePlaylistId && binding.youtubePlaylistUrl) continue

      const matched = existingByTitle.get(binding.label.trim().toLowerCase())
      if (matched) {
        updatedPlaylists[i] = {
          ...binding,
          youtubePlaylistId: matched.playlistId,
          youtubePlaylistUrl: matched.url,
        }
        created.push({
          key: binding.key,
          playlistId: matched.playlistId,
          url: matched.url,
          reused: true,
        })
        continue
      }

      try {
        const res = await createYouTubePlaylist(actorUserId, {
          title: binding.label,
          description: binding.description || `${series.title} — ${binding.label}`,
          privacyStatus: binding.privacyStatus || publishing.youtube.defaultPrivacy,
          defaultLanguage: publishing.defaultLanguages[0] || 'en',
        })
        updatedPlaylists[i] = {
          ...binding,
          youtubePlaylistId: res.playlistId,
          youtubePlaylistUrl: res.url,
        }
        created.push({
          key: binding.key,
          playlistId: res.playlistId,
          url: res.url,
          reused: false,
        })
      } catch (err) {
        warnings.push({
          key: binding.key,
          error: err instanceof Error ? err.message : 'Failed to create playlist',
        })
      }
    }

    publishing.youtube = {
      ...publishing.youtube,
      playlists: updatedPlaylists,
    }

    // Optionally attach already-published episode YouTube videos into their assigned playlists
    const syncedItems: Array<{ episodeId: string; playlistKey: string; playlistItemId: string }> = []
    if (body.syncPublishedEpisodes) {
      const playlistByKey = new Map(updatedPlaylists.map((p) => [p.key, p]))
      const orderedEpisodes = [...(series.episode_blueprints || [])].sort(
        (a, b) => a.episodeNumber - b.episodeNumber
      )

      for (const bp of orderedEpisodes) {
        const epRec = publishing.episodes[bp.id]
        const videoId = epRec?.youtube?.videoId
        if (!videoId) continue

        const keys = new Set<string>(['all_chapters', ...(epRec.assignedPlaylistKeys || [])])
        const existingMap = { ...(epRec.youtube?.playlistItemIds || {}) }

        for (const key of keys) {
          if (existingMap[key]) continue
          const pl = playlistByKey.get(key)
          if (!pl?.youtubePlaylistId) continue
          try {
            const added = await addVideoToYouTubePlaylist(actorUserId, {
              playlistId: pl.youtubePlaylistId,
              videoId,
            })
            existingMap[key] = added.playlistItemId
            syncedItems.push({
              episodeId: bp.id,
              playlistKey: key,
              playlistItemId: added.playlistItemId,
            })
          } catch (err) {
            warnings.push({
              key: `${bp.id}:${key}`,
              error: err instanceof Error ? err.message : 'Failed to append video to playlist',
            })
          }
        }

        publishing.episodes[bp.id] = {
          ...epRec,
          youtube: {
            ...epRec.youtube!,
            playlistItemIds: existingMap,
          },
        }
      }
    }

    metadata.publishing = publishing
    await series.update({ metadata })

    return NextResponse.json({
      success: true,
      playlists: updatedPlaylists,
      created,
      syncedItems,
      ...(warnings.length > 0 ? { warnings } : {}),
    })
  } catch (error) {
    console.error('[Series YouTube Playlists POST]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Playlist sync failed' },
      { status: 500 }
    )
  }
}
