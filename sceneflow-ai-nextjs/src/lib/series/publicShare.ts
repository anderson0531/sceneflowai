/**
 * Public Series Bible & Premiere Hub payload.
 * Project ids, voice ids, OAuth tokens, subscriber emails, and production notes stay off the link.
 */
import {
  buildSeriesJoinUrl,
  getSeriesPublishingConfig,
  normalizeSeriesJoinCode,
} from '@/lib/series/seriesPublishing'
import type {
  SeriesChapterTimestamp,
  SeriesPlaylistBinding,
  SeriesPublishingBranding,
  SeriesPublishingMode,
} from '@/types/seriesPublishing'

export interface PublicSeriesBeat {
  beatNumber: number
  title: string
  description?: string
  act?: number
}

export interface PublicSeriesEpisode {
  episodeNumber: number
  title: string
  logline?: string
  synopsis?: string
  hook?: string
  beats: PublicSeriesBeat[]
  /** Published Premiere Hub media fields (optional; safe public URLs only) */
  published?: boolean
  publishedAt?: string
  thumbnailUrl?: string
  youtubeVideoId?: string
  youtubeVideoUrl?: string
  watchUrlsByLanguage?: Record<string, string>
  chapters?: SeriesChapterTimestamp[]
  socialPostCopy?: string
}

export interface PublicSeriesCharacter {
  name: string
  role: string
  description?: string
}

export interface PublicSeriesPublishingSummary {
  mode: SeriesPublishingMode
  premierePageEnabled: boolean
  searchEngineNoIndex: boolean
  allowPublicSubscriptions: boolean
  showUpcomingEpisodes: boolean
  defaultLanguages: string[]
  branding?: SeriesPublishingBranding
  playlists: Array<{
    key: string
    label: string
    category: SeriesPlaylistBinding['category']
    url?: string
  }>
  joinCode?: string
  joinUrl?: string
  joinCtaText?: string
  dedicationFooter?: string
}

export interface PublicSeriesShare {
  title: string
  logline?: string
  genre?: string
  synopsis?: string
  setting?: string
  protagonist?: { name: string; goal?: string }
  characters: PublicSeriesCharacter[]
  episodes: PublicSeriesEpisode[]
  publishing?: PublicSeriesPublishingSummary
}

function text(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed || undefined
}

function safeHttpUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) {
    return trimmed
  }
  return undefined
}

export function buildPublicSeriesShare(input: {
  title?: string | null
  logline?: string | null
  genre?: string | null
  bible?: Record<string, unknown> | null
  episodes?: unknown[] | null
  metadata?: Record<string, unknown> | null
  appOrigin?: string
}): PublicSeriesShare {
  const bible = input.bible || {}
  const hasPublishingMetadata =
    Boolean(
      input.metadata &&
        typeof input.metadata.publishing === 'object' &&
        input.metadata.publishing !== null
    )
  const publishingCfg = hasPublishingMetadata
    ? getSeriesPublishingConfig(input.metadata, text(input.title) || 'Series')
    : null
  const protagonistRaw =
    bible.protagonist && typeof bible.protagonist === 'object'
      ? (bible.protagonist as Record<string, unknown>)
      : null
  const protagonistName = text(protagonistRaw?.name)
  const protagonist = protagonistName
    ? { name: protagonistName, goal: text(protagonistRaw?.goal) }
    : undefined

  const characters = Array.isArray(bible.characters)
    ? bible.characters.flatMap((raw) => {
        if (!raw || typeof raw !== 'object') return []
        const character = raw as Record<string, unknown>
        const name = text(character.name)
        if (!name) return []
        return [
          {
            name,
            role: text(character.role) || 'cast',
            description: text(character.description),
          },
        ]
      })
    : []

  const episodes = (input.episodes || []).flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return []
    const episode = raw as Record<string, unknown>
    const episodeNumber =
      typeof episode.episodeNumber === 'number' && Number.isFinite(episode.episodeNumber)
        ? episode.episodeNumber
        : null
    const title = text(episode.title)
    if (episodeNumber == null || !title) return []
    const beats = Array.isArray(episode.beats)
      ? episode.beats.flatMap((beatRaw) => {
          if (!beatRaw || typeof beatRaw !== 'object') return []
          const beat = beatRaw as Record<string, unknown>
          const beatTitle = text(beat.title)
          if (!beatTitle) return []
          const beatNumber =
            typeof beat.beatNumber === 'number' && Number.isFinite(beat.beatNumber)
              ? beat.beatNumber
              : 0
          return [
            {
              beatNumber,
              title: beatTitle,
              description: text(beat.description),
              act: typeof beat.act === 'number' ? beat.act : undefined,
            },
          ]
        })
      : []
    const episodeId = text(episode.id)
    const pubRecord =
      publishingCfg && episodeId ? publishingCfg.episodes[episodeId] : undefined

    const watchUrlsByLanguage: Record<string, string> = {}
    if (pubRecord?.watchUrlsByLanguage) {
      for (const [lang, rawUrl] of Object.entries(pubRecord.watchUrlsByLanguage)) {
        const cleanUrl = safeHttpUrl(rawUrl)
        if (cleanUrl) watchUrlsByLanguage[lang] = cleanUrl
      }
    }

    const youtubeVideoId = text(pubRecord?.youtube?.videoId)
    const youtubeVideoUrl = safeHttpUrl(pubRecord?.youtube?.videoUrl)
    const published = Boolean(
      pubRecord?.publishedToPremierePage ||
        youtubeVideoId ||
        Object.keys(watchUrlsByLanguage).length > 0
    )

    const primaryLang = publishingCfg?.defaultLanguages?.[0] || 'en'
    const socialPostCopy = text(pubRecord?.metadataByLanguage?.[primaryLang]?.socialPostCopy)

    return [
      {
        episodeNumber,
        title,
        logline: text(episode.logline),
        synopsis: text(episode.synopsis),
        hook: text(episode.episodeHook),
        beats,
        ...(published ? { published: true } : {}),
        ...(pubRecord?.publishedAt ? { publishedAt: pubRecord.publishedAt } : {}),
        ...(safeHttpUrl(pubRecord?.thumbnailUrl)
          ? { thumbnailUrl: safeHttpUrl(pubRecord?.thumbnailUrl) }
          : {}),
        ...(youtubeVideoId ? { youtubeVideoId } : {}),
        ...(youtubeVideoUrl ? { youtubeVideoUrl } : {}),
        ...(Object.keys(watchUrlsByLanguage).length > 0 ? { watchUrlsByLanguage } : {}),
        ...(Array.isArray(pubRecord?.chapters) && pubRecord.chapters.length > 0
          ? { chapters: pubRecord.chapters }
          : {}),
        ...(socialPostCopy ? { socialPostCopy } : {}),
      },
    ]
  })

  episodes.sort((a, b) => a.episodeNumber - b.episodeNumber)

  const publishing: PublicSeriesPublishingSummary | undefined = publishingCfg
    ? {
        mode: publishingCfg.mode,
        premierePageEnabled: publishingCfg.premierePageEnabled,
        searchEngineNoIndex: publishingCfg.searchEngineNoIndex,
        allowPublicSubscriptions: publishingCfg.allowPublicSubscriptions,
        showUpcomingEpisodes: publishingCfg.showUpcomingEpisodes,
        defaultLanguages: publishingCfg.defaultLanguages,
        branding: publishingCfg.branding
          ? {
              studioName: text(publishingCfg.branding.studioName),
              logoUrl: safeHttpUrl(publishingCfg.branding.logoUrl),
              accentColor: text(publishingCfg.branding.accentColor),
              hideSceneFlowBadge: Boolean(publishingCfg.branding.hideSceneFlowBadge),
            }
          : undefined,
        playlists: publishingCfg.youtube.playlists.map((pl) => ({
          key: pl.key,
          label: pl.label,
          category: pl.category,
          url: safeHttpUrl(pl.youtubePlaylistUrl),
        })),
        ...(publishingCfg.joinCode?.enabled && publishingCfg.joinCode.code
          ? {
              joinCode: normalizeSeriesJoinCode(publishingCfg.joinCode.code),
              joinUrl: buildSeriesJoinUrl(publishingCfg.joinCode.code, {
                studioIntakeToken: publishingCfg.joinCode.studioIntakeToken,
                appOrigin: input.appOrigin,
              }),
              joinCtaText: text(publishingCfg.joinCode.customCtaText),
            }
          : {}),
        dedicationFooter: text(publishingCfg.dedicationFooter),
      }
    : undefined

  return {
    title: text(input.title) || 'Series',
    logline: text(input.logline) || text(bible.logline),
    genre: text(input.genre),
    synopsis: text(bible.synopsis),
    setting: text(bible.setting),
    protagonist,
    characters,
    episodes,
    ...(publishing ? { publishing } : {}),
  }
}

function joinSentences(parts: Array<string | undefined>): string {
  return parts
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join(' ')
}

/** Spoken copy for one share section. Callers cannot supply their own text. */
export function seriesShareNarrationText(
  share: PublicSeriesShare,
  section: 'overview' | 'episode' | 'cast',
  episodeNumber?: number
): string {
  if (section === 'overview') {
    return joinSentences([
      share.title,
      share.logline,
      share.synopsis,
      share.setting ? `Setting. ${share.setting}` : undefined,
      share.protagonist?.name
        ? `Protagonist. ${share.protagonist.name}${share.protagonist.goal ? `. ${share.protagonist.goal}` : ''}`
        : undefined,
    ])
  }

  if (section === 'cast') {
    if (!share.characters.length) return ''
    const entries = share.characters.map((ch) =>
      joinSentences([`${ch.name}, ${ch.role}.`, ch.description])
    )
    return joinSentences([`${share.title}. Cast.`, ...entries])
  }

  const episode = share.episodes.find((item) => item.episodeNumber === episodeNumber)
  if (!episode) return ''
  const beats = episode.beats
    .map((beat) => joinSentences([beat.title, beat.description]))
    .filter(Boolean)
    .join(' ')
  return joinSentences([
    `Episode ${episode.episodeNumber}. ${episode.title}`,
    episode.logline,
    episode.synopsis,
    beats || undefined,
    episode.hook ? `Hook. ${episode.hook}` : undefined,
  ])
}

/**
 * Compelling, actor-facing Gemini-TTS voice direction for Series share sections.
 * Always kept in English so it steers vocal dynamics consistently across every
 * target narration language.
 */
export function buildSeriesShareVoiceDirection(
  share: PublicSeriesShare,
  section: 'overview' | 'episode' | 'cast'
): string {
  const genreContext = share.genre
    ? ` Honor the emotional texture and pacing of a ${share.genre} production.`
    : ''

  if (section === 'overview') {
    return (
      'Speak as a charismatic, prestige showrunner pitching a breakout series to a captivated audience. ' +
      'Open with warm intrigue, vary your cadence with natural breaths, bring vivid emphasis to the world and stakes, ' +
      'and land the protagonist’s drive with magnetic conviction—never flat or robotic.' +
      genreContext
    )
  }

  if (section === 'cast') {
    return (
      'Introduce the ensemble with vibrant, engaging storytelling presence. ' +
      'Give each character crisp vocal warmth and lively emphasis on what makes them compelling, ' +
      'pausing naturally between characters so every portrait lands clearly.' +
      genreContext
    )
  }

  return (
    'Perform as an evocative, cinematic storyteller guiding the listener through an unmissable episode. ' +
    'Build rising momentum across each story beat—leaning in with intimate focus on quiet or tense turns, ' +
    'lifting energy as conflict escalates, and letting the closing hook land with irresistible intrigue.' +
    genreContext
  )
}
