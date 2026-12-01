/**
 * Series Publishing & Premiere Hub — Shared Type Definitions
 *
 * Stored under `Series.metadata.publishing` (JSONB) and shared across
 * Series Studio, YouTube multi-playlist orchestration, Series Join Code
 * referral routing, and Client Publish Handoff flows.
 */

export type SeriesPublishingMode = 'family_legacy' | 'creator_public' | 'brand_studio'

export type SeriesPlaylistTaxonomy = 'single' | 'family_branch' | 'time_period' | 'custom'

export type SeriesPublishOwnershipMode =
  | 'creator_direct'
  | 'client_handoff'
  | 'steward_authorized_pm'

export type YouTubePrivacyStatus = 'unlisted' | 'private' | 'public'

export interface SeriesChapterTimestamp {
  startSec: number
  label: string
}

export interface SeriesPlaylistBinding {
  /** Stable local key, e.g. 'all_chapters', 'grandparents', '1960s_1970s' */
  key: string
  /** Display title on YouTube and in Series Studio UI */
  label: string
  category: 'master' | 'branch' | 'era' | 'custom'
  description?: string
  youtubePlaylistId?: string
  youtubePlaylistUrl?: string
  privacyStatus: YouTubePrivacyStatus
}

export interface SeriesJoinCodeConfig {
  /** Human-friendly uppercase code, e.g. 'ANDERSON-4821' */
  code: string
  enabled: boolean
  /** Optional white-label intake token for `/intake/[studioIntakeToken]?seriesCode=...` */
  studioIntakeToken?: string
  /** Optional custom CTA line appended before the join link in video descriptions */
  customCtaText?: string
  createdAt?: string
}

export interface SeriesBumperConfig {
  introVideoUrl?: string
  introDurationSec?: number
  outroVideoUrl?: string
  outroDurationSec?: number
  autoApplyOnRender?: boolean
}

export interface SeriesArchivalAsset {
  id: string
  label: string
  mediaType: 'photo' | 'video' | 'audio'
  url: string
  era?: string
  uploadedAt: string
}

export interface SeriesPublishingBranding {
  studioName?: string
  logoUrl?: string
  accentColor?: string
  hideSceneFlowBadge?: boolean
}

export interface SeriesEpisodeLocalizedMetadata {
  title: string
  youtubeDescription: string
  socialPostCopy: string
  tiktokCaption: string
  tags: string[]
}

export interface SeriesEpisodePublicationRecord {
  episodeId: string
  episodeNumber: number
  projectId?: string
  publishedToPremierePage: boolean
  publishedAt?: string
  thumbnailUrl?: string
  /** Keys from `SeriesPublishingConfig.youtube.playlists` assigned to this episode */
  assignedPlaylistKeys?: string[]
  chapters?: SeriesChapterTimestamp[]
  watchUrlsByLanguage?: Record<string, string>
  metadataByLanguage?: Record<string, SeriesEpisodeLocalizedMetadata>
  youtube?: {
    videoId: string
    videoUrl: string
    privacyStatus: YouTubePrivacyStatus
    /** Map of playlistKey -> YouTube playlistItemId */
    playlistItemIds?: Record<string, string>
    publishedBy: 'creator' | 'steward_handoff' | 'pm_delegated'
    publishedAt: string
    languagesSynced?: string[]
  }
  facebook?: {
    videoId: string
    postUrl?: string
    pageId: string
    publishedAt: string
  }
  tiktok?: {
    publishId: string
    mode: 'direct_post' | 'draft_inbox'
    publishedAt: string
  }
  lastNotificationDispatchId?: string
  lastNotifiedAt?: string
  lastNotifiedCount?: number
}

export interface SeriesPublishingConfig {
  mode: SeriesPublishingMode
  ownershipMode: SeriesPublishOwnershipMode
  premierePageEnabled: boolean
  /** Default true for `family_legacy` (`noindex, nofollow`) */
  searchEngineNoIndex: boolean
  accessPasscodeHash?: string
  showUpcomingEpisodes: boolean
  allowPublicSubscriptions: boolean
  defaultLanguages: string[]
  dedicationFooter?: string
  joinCode?: SeriesJoinCodeConfig
  bumpers?: SeriesBumperConfig
  archivalAssets?: SeriesArchivalAsset[]
  branding?: SeriesPublishingBranding
  youtube: {
    taxonomy: SeriesPlaylistTaxonomy
    defaultPrivacy: YouTubePrivacyStatus
    categoryId?: string
    playlists: SeriesPlaylistBinding[]
    autoBackfillEpisodeLinks: boolean
    /** When true (default for creator_public), Episode Premiere Alerts include a 7-day YouTube Hype CTA */
    hypeCtaEnabled?: boolean
    /** Surfaces YouTube's Altered/Synthetic Media disclosure & advertiser-safe RPM checklist in Series Studio */
    syntheticMediaDisclosureReminder?: boolean
  }
  facebook?: {
    defaultPageId?: string
    defaultPageName?: string
  }
  tiktok?: {
    defaultMode: 'direct_post' | 'draft_inbox'
  }
  /** Per-episode publication ledger keyed by episodeBlueprint.id */
  episodes: Record<string, SeriesEpisodePublicationRecord>
}

export interface SeriesEpisodeLinkRef {
  episodeNumber: number
  title: string
  url: string
}

export interface SeriesMetadataContext {
  seriesTitle: string
  episodeNumber: number
  totalEpisodes?: number
  publishingMode: SeriesPublishingMode
  playlists?: Array<{ label: string; url: string }>
  previousEpisode?: SeriesEpisodeLinkRef
  nextEpisode?: SeriesEpisodeLinkRef
  chapters?: SeriesChapterTimestamp[]
  premiereHubUrl?: string
  joinCode?: string
  joinUrl?: string
  joinCtaText?: string
  dedicationFooter?: string
  studioName?: string
}

/** Public allowlist DTO returned by `GET /api/series/join/[code]` (zero PII / internal IDs) */
export interface PublicSeriesJoinResolution {
  code: string
  seriesTitle: string
  mode: SeriesPublishingMode
  studioName?: string
  logoUrl?: string
  accentColor?: string
  customCtaText?: string
  studioIntakeToken?: string
  intakeUrl?: string
  premiereHubUrl?: string
  playlists: Array<{ key: string; label: string; category: SeriesPlaylistBinding['category'] }>
}
