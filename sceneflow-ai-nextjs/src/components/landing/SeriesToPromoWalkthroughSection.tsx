'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Film,
  Maximize,
  Minimize,
  Pause,
  Play,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  formatYoutubeChapterTimestamp,
  WALKTHROUGH_CHAPTERS,
  WALKTHROUGH_LOCALE_META,
  WALKTHROUGH_MLA_LOCALES,
  WALKTHROUGH_SEGMENTS,
  WALKTHROUGH_SERIES_CONCEPT,
  type WalkthroughMlaLocaleId,
  type WalkthroughSegmentId,
  type WalkthroughSegmentSpec,
} from '@/config/walkthrough/seriesToPromoWalkthrough'
import {
  DEEP_DIVE_TRACKS,
  type DeepDiveTrackId,
  type ProofSuiteTrackId,
} from '@/config/walkthrough/deepDiveWalkthroughs'
import {
  SERIES_TO_PROMO_WALKTHROUGH_MANIFEST,
  type SeriesToPromoWalkthroughManifest,
} from '@/config/landing/seriesToPromoWalkthroughManifest'
import { DEEP_DIVE_WALKTHROUGHS_MANIFEST } from '@/config/landing/deepDiveWalkthroughsManifest'
import { VideoGlobeLanguageSelector } from '@/components/landing/VideoGlobeLanguageSelector'
import {
  enterPhoneVideoFullscreen,
  isCoarsePointer,
  isNativeVideoFullscreen,
} from '@/lib/landing/phoneVideoFullscreen'
import { emitWalkthroughTelemetry } from '@/lib/analytics/landingTelemetry'

function resolveMlaLocale(rawLocale?: string): WalkthroughMlaLocaleId {
  const normalized = (rawLocale || 'en').split('-')[0].toLowerCase()
  if ((WALKTHROUGH_MLA_LOCALES as readonly string[]).includes(normalized)) {
    return normalized as WalkthroughMlaLocaleId
  }
  return 'en'
}

function withAssetVersion(url: string, version?: string): string {
  if (!url || !version) return url
  const sep = url.includes('?') ? '&' : '?'
  return `${url}${sep}v=${encodeURIComponent(version)}`
}

type AccentKey = WalkthroughSegmentSpec['accent'] | 'emerald'

const ACCENT_STYLES: Record<
  AccentKey,
  {
    activePill: string
    barFill: string
    barBg: string
    dot: string
    badge: string
    trackCardActive: string
    iconBg: string
  }
> = {
  cyan: {
    activePill: 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100 shadow-sm shadow-cyan-950/50',
    barFill: 'bg-cyan-400',
    barBg: 'bg-cyan-500/25',
    dot: 'bg-cyan-400',
    badge: 'text-cyan-300 border-cyan-500/35 bg-cyan-500/10',
    trackCardActive: 'border-cyan-400/70 bg-cyan-500/15 shadow-lg shadow-cyan-950/50',
    iconBg: 'bg-cyan-500/20 text-cyan-300',
  },
  amber: {
    activePill: 'border-amber-400/70 bg-amber-500/20 text-amber-100 shadow-sm shadow-amber-950/50',
    barFill: 'bg-amber-400',
    barBg: 'bg-amber-500/25',
    dot: 'bg-amber-400',
    badge: 'text-amber-300 border-amber-500/35 bg-amber-500/10',
    trackCardActive: 'border-amber-400/70 bg-amber-500/15 shadow-lg shadow-amber-950/50',
    iconBg: 'bg-amber-500/20 text-amber-300',
  },
  sky: {
    activePill: 'border-sky-400/70 bg-sky-500/20 text-sky-100 shadow-sm shadow-sky-950/50',
    barFill: 'bg-sky-400',
    barBg: 'bg-sky-500/25',
    dot: 'bg-sky-400',
    badge: 'text-sky-300 border-sky-500/35 bg-sky-500/10',
    trackCardActive: 'border-sky-400/70 bg-sky-500/15 shadow-lg shadow-sky-950/50',
    iconBg: 'bg-sky-500/20 text-sky-300',
  },
  indigo: {
    activePill: 'border-indigo-400/70 bg-indigo-500/20 text-indigo-100 shadow-sm shadow-indigo-950/50',
    barFill: 'bg-indigo-400',
    barBg: 'bg-indigo-500/25',
    dot: 'bg-indigo-400',
    badge: 'text-indigo-300 border-indigo-500/35 bg-indigo-500/10',
    trackCardActive: 'border-indigo-400/70 bg-indigo-500/15 shadow-lg shadow-indigo-950/50',
    iconBg: 'bg-indigo-500/20 text-indigo-300',
  },
  fuchsia: {
    activePill: 'border-fuchsia-400/70 bg-fuchsia-500/20 text-fuchsia-100 shadow-sm shadow-fuchsia-950/50',
    barFill: 'bg-fuchsia-400',
    barBg: 'bg-fuchsia-500/25',
    dot: 'bg-fuchsia-400',
    badge: 'text-fuchsia-300 border-fuchsia-500/35 bg-fuchsia-500/10',
    trackCardActive: 'border-fuchsia-400/70 bg-fuchsia-500/15 shadow-lg shadow-fuchsia-950/50',
    iconBg: 'bg-fuchsia-500/20 text-fuchsia-300',
  },
  emerald: {
    activePill: 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100 shadow-sm shadow-emerald-950/50',
    barFill: 'bg-emerald-400',
    barBg: 'bg-emerald-500/25',
    dot: 'bg-emerald-400',
    badge: 'text-emerald-300 border-emerald-500/35 bg-emerald-500/10',
    trackCardActive: 'border-emerald-400/70 bg-emerald-500/15 shadow-lg shadow-emerald-950/50',
    iconBg: 'bg-emerald-500/20 text-emerald-300',
  },
}

function getSegmentForChapter(chapterId: string): WalkthroughSegmentSpec {
  return (
    WALKTHROUGH_SEGMENTS.find((seg) => seg.chapterIds.includes(chapterId)) ??
    WALKTHROUGH_SEGMENTS[0]
  )
}

interface ResolvedProofTrack {
  id: ProofSuiteTrackId
  shortTabLabel: string
  cardSubtitle: string
  badge: string
  heading: string
  tagline: string
  personaHighlight: string
  accent: AccentKey
  manifest: SeriesToPromoWalkthroughManifest
  isOverview: boolean
}

function getTrackIcon(id: ProofSuiteTrackId) {
  switch (id) {
    case 'overview':
      return Clapperboard
    case 'automation':
      return Bot
    case 'review':
      return ShieldCheck
    case 'director':
      return Sliders
  }
}

export interface SeriesToPromoWalkthroughSectionProps {
  locale?: string
}

export function SeriesToPromoWalkthroughSection({
  locale = 'en',
}: SeriesToPromoWalkthroughSectionProps) {
  const t = useTranslations('proofWalkthrough')
  const tr = useCallback(
    (key: string, fallback: string, values?: Record<string, string | number>) => {
      if (t.has(key)) {
        return values ? t(key, values) : t(key)
      }
      if (!values) return fallback
      return Object.entries(values).reduce(
        (acc, [k, v]) => acc.replaceAll(`{${k}}`, String(v)),
        fallback
      )
    },
    [t]
  )

  const availableTracks = useMemo<ResolvedProofTrack[]>(() => {
    const tracks: ResolvedProofTrack[] = []

    if (
      SERIES_TO_PROMO_WALKTHROUGH_MANIFEST.masterVideoUrl &&
      SERIES_TO_PROMO_WALKTHROUGH_MANIFEST.chapters.length > 0
    ) {
      tracks.push({
        id: 'overview',
        shortTabLabel: tr('tracks.overview.shortTabLabel', 'End-to-End Proof'),
        cardSubtitle: tr('tracks.overview.cardSubtitle', 'Series Concept → 60-Second Promo Master'),
        badge: tr('tracks.overview.badge', 'Live End-to-End Proof · Real First-Take Production'),
        heading: tr(
          'tracks.overview.heading',
          'From Series Concept to 60-Second Broadcast Promo — Uncut.'
        ),
        tagline: tr(
          'tracks.overview.tagline',
          `Watch ${WALKTHROUGH_SERIES_CONCEPT.title} built live across Series Room, Blueprint Room, the 5-Stage Scene Pipeline (Prep · Sound · Visuals · Review · Deliver), and Promo Builder — finishing with the cloud-rendered 60-second Theatrical Promo Master.`
        ),
        personaHighlight: tr(
          'tracks.overview.personaHighlight',
          'One studio balancing Social Creator speed (automated baselines + 4× agents) with Cinematic Creator precision (Shot Director + Production Mixer).'
        ),
        accent: 'cyan',
        manifest: SERIES_TO_PROMO_WALKTHROUGH_MANIFEST,
        isOverview: true,
      })
    }

    for (const spec of DEEP_DIVE_TRACKS) {
      const m = DEEP_DIVE_WALKTHROUGHS_MANIFEST[spec.id as DeepDiveTrackId]
      if (m && m.masterVideoUrl && m.chapters.length > 0) {
        const defaultCardSub =
          spec.id === 'automation'
            ? 'Baselines + 4× Agents (75% Faster)'
            : spec.id === 'review'
              ? 'Audience Resonance · FlowDirector · Share'
              : 'Voice/Text Directors · Production Mixer'

        tracks.push({
          id: spec.id,
          shortTabLabel: tr(`tracks.${spec.id}.shortTabLabel`, spec.shortTabLabel),
          cardSubtitle: tr(`tracks.${spec.id}.cardSubtitle`, defaultCardSub),
          badge: tr(`tracks.${spec.id}.badge`, spec.badge),
          heading: tr(`tracks.${spec.id}.heading`, spec.title),
          tagline: tr(`tracks.${spec.id}.tagline`, spec.tagline),
          personaHighlight: tr(`tracks.${spec.id}.personaHighlight`, spec.personaHighlight),
          accent: spec.accent,
          manifest: m,
          isOverview: false,
        })
      }
    }

    return tracks
  }, [tr])

  const [activeTrackId, setActiveTrackId] = useState<ProofSuiteTrackId>('overview')
  const [audioLocale, setAudioLocale] = useState<WalkthroughMlaLocaleId>(() =>
    resolveMlaLocale(locale)
  )
  const [isPlaying, setIsPlaying] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [captionsEnabled, setCaptionsEnabled] = useState(false)
  const [currentSec, setCurrentSec] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [segmentFilter, setSegmentFilter] = useState<'all' | WalkthroughSegmentId>('all')
  const [audioLoading, setAudioLoading] = useState(false)

  const stageRef = useRef<HTMLDivElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const reportedMilestonesRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    setAudioLocale(resolveMlaLocale(locale))
  }, [locale])

  const activeTrack = useMemo(
    () => availableTracks.find((tItem) => tItem.id === activeTrackId) ?? availableTracks[0],
    [availableTracks, activeTrackId]
  )

  const rawManifest = activeTrack?.manifest ?? SERIES_TO_PROMO_WALKTHROUGH_MANIFEST

  const manifest = useMemo<SeriesToPromoWalkthroughManifest>(() => {
    const v = rawManifest.publishedAt
    if (!v) return rawManifest
    const versionMap = (
      map: Record<WalkthroughMlaLocaleId, string>
    ): Record<WalkthroughMlaLocaleId, string> =>
      Object.fromEntries(
        Object.entries(map).map(([loc, url]) => [loc, withAssetVersion(url, v)])
      ) as Record<WalkthroughMlaLocaleId, string>
    return {
      ...rawManifest,
      masterVideoUrl: withAssetVersion(rawManifest.masterVideoUrl, v),
      posterUrl: withAssetVersion(rawManifest.posterUrl, v),
      audioUrls: versionMap(rawManifest.audioUrls),
      captionVttUrls: versionMap(rawManifest.captionVttUrls),
    }
  }, [rawManifest])

  const chapters = useMemo(() => {
    if (!activeTrack) return []
    const deepSpec = !activeTrack.isOverview
      ? DEEP_DIVE_TRACKS.find((tItem) => tItem.id === activeTrack.id)
      : undefined

    return manifest.chapters.map((published) => {
      if (activeTrack.isOverview) {
        const spec = WALKTHROUGH_CHAPTERS.find((c) => c.id === published.id)
        const segment = getSegmentForChapter(published.id)
        return {
          ...published,
          youtubeChapterTitle: tr(
            `chapters.${published.id}.title`,
            published.youtubeChapterTitle
          ),
          lowerThirdTitle: tr(
            `chapters.${published.id}.lowerThirdTitle`,
            spec?.lowerThirdTitle ?? published.youtubeChapterTitle
          ),
          lowerThirdSubtitle: tr(
            `chapters.${published.id}.lowerThirdSubtitle`,
            spec?.lowerThirdSubtitle ?? ''
          ),
          accent: segment.accent as AccentKey,
          groupLabel: tr(`segments.${segment.id}.label`, segment.label),
          segmentId: segment.id as WalkthroughSegmentId | null,
        }
      }

      const spec = deepSpec?.chapters.find((c) => c.id === published.id)
      return {
        ...published,
        youtubeChapterTitle: tr(
          `chapters.${published.id}.title`,
          published.youtubeChapterTitle
        ),
        lowerThirdTitle: tr(
          `chapters.${published.id}.lowerThirdTitle`,
          spec?.lowerThirdTitle ?? published.youtubeChapterTitle
        ),
        lowerThirdSubtitle: tr(
          `chapters.${published.id}.lowerThirdSubtitle`,
          spec?.lowerThirdSubtitle ?? ''
        ),
        accent: activeTrack.accent,
        groupLabel: activeTrack.shortTabLabel,
        segmentId: null as WalkthroughSegmentId | null,
      }
    })
  }, [activeTrack, manifest.chapters, tr])

  const totalDurationSec = manifest.totalDurationSec || 1
  const useSeparateDubAudio =
    audioLocale !== 'en' && Boolean(manifest.audioUrls[audioLocale])

  const activeChapterIndex = useMemo(() => {
    if (chapters.length === 0) return 0
    for (let i = chapters.length - 1; i >= 0; i--) {
      if (currentSec >= chapters[i].startSec - 0.15) return i
    }
    return 0
  }, [chapters, currentSec])

  const activeChapter = chapters[activeChapterIndex] ?? chapters[0]

  const finaleChapter = useMemo(() => {
    if (!activeTrack?.isOverview) return undefined
    return chapters.find((c) => c.kind === 'promo-finale') ?? chapters[chapters.length - 1]
  }, [activeTrack?.isOverview, chapters])

  const visibleChapters = useMemo(() => {
    if (!activeTrack?.isOverview || segmentFilter === 'all') return chapters
    return chapters.filter((c) => c.segmentId === segmentFilter)
  }, [activeTrack?.isOverview, chapters, segmentFilter])

  // Sync mute & external audio src whenever track, locale, or mute changes
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = useSeparateDubAudio ? true : isMuted
    }
    if (audioRef.current) {
      audioRef.current.muted = isMuted
    }
  }, [useSeparateDubAudio, isMuted, activeTrackId])

  // Keep external <audio> pre-pointed to the active track's alternate language track
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    if (audioLocale === 'en') {
      audio.pause()
      audio.removeAttribute('src')
      return
    }
    const targetUrl = manifest.audioUrls[audioLocale]
    if (targetUrl && audio.src !== targetUrl) {
      audio.pause()
      audio.src = targetUrl
      audio.load()
    }
  }, [activeTrackId, audioLocale, manifest.audioUrls])

  // Sync WebVTT text tracks when captionsEnabled, audioLocale, or activeTrackId changes
  useEffect(() => {
    const video = videoRef.current
    if (!video || !video.textTracks) return
    for (let i = 0; i < video.textTracks.length; i++) {
      const track = video.textTracks[i]
      track.mode = captionsEnabled && track.language === audioLocale ? 'showing' : 'hidden'
    }
  }, [captionsEnabled, audioLocale, activeTrackId])

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      const video = videoRef.current
      setIsFullscreen(Boolean(document.fullscreenElement || (video && isNativeVideoFullscreen(video))))
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  const syncExternalAudioToVideo = useCallback(
    (targetTime: number, shouldPlay: boolean) => {
      const audio = audioRef.current
      if (!audio) return
      if (!useSeparateDubAudio) {
        audio.pause()
        return
      }
      const expectedSrc = manifest.audioUrls[audioLocale]
      if (expectedSrc && audio.src !== expectedSrc) {
        audio.src = expectedSrc
        audio.load()
      }
      try {
        if (Math.abs(audio.currentTime - targetTime) > 0.25) {
          audio.currentTime = targetTime
        }
      } catch {
        // Ignore seek before metadata ready
      }
      if (shouldPlay) {
        void audio.play().catch(() => undefined)
      } else {
        audio.pause()
      }
    },
    [useSeparateDubAudio, manifest.audioUrls, audioLocale]
  )

  const handleSelectTrack = useCallback(
    (nextTrackId: ProofSuiteTrackId) => {
      if (nextTrackId === activeTrackId) return
      videoRef.current?.pause()
      audioRef.current?.pause()
      setIsPlaying(false)
      setCurrentSec(0)
      setSegmentFilter('all')
      setAudioLoading(false)
      setActiveTrackId(nextTrackId)
    },
    [activeTrackId]
  )

  const seekTo = useCallback(
    (targetSec: number, autoPlay = true) => {
      const clamped = Math.max(0, Math.min(totalDurationSec - 0.1, targetSec))
      setCurrentSec(clamped)
      const video = videoRef.current
      if (video) {
        try {
          video.currentTime = clamped
        } catch {
          // Ignore seek before metadata
        }
        if (autoPlay) {
          void video.play().then(() => setIsPlaying(true)).catch(() => undefined)
        }
      }
      syncExternalAudioToVideo(clamped, autoPlay)
    },
    [totalDurationSec, syncExternalAudioToVideo]
  )

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      void video.play().then(() => {
        setIsPlaying(true)
        syncExternalAudioToVideo(video.currentTime, true)
      }).catch(() => undefined)
    } else {
      video.pause()
      audioRef.current?.pause()
      setIsPlaying(false)
    }
  }, [syncExternalAudioToVideo])

  const handleSelectLocale = useCallback(
    (nextLocale: WalkthroughMlaLocaleId) => {
      if (nextLocale === audioLocale) return
      const video = videoRef.current
      const resumeTime = video?.currentTime ?? currentSec
      const wasPlaying = video ? !video.paused : isPlaying

      setAudioLocale(nextLocale)
      if (nextLocale === 'en') {
        audioRef.current?.pause()
        if (video) {
          video.muted = isMuted
          if (wasPlaying) void video.play().catch(() => undefined)
        }
        return
      }

      setAudioLoading(true)
      const nextUrl = manifest.audioUrls[nextLocale]
      const audio = audioRef.current
      if (audio && nextUrl) {
        if (video) video.muted = true
        audio.src = nextUrl
        audio.load()
        const onReady = () => {
          setAudioLoading(false)
          try {
            audio.currentTime = video?.currentTime ?? resumeTime
          } catch {
            // Ignore seek race
          }
          if (wasPlaying && video && !video.paused) {
            void audio.play().catch(() => undefined)
          }
          audio.removeEventListener('canplay', onReady)
        }
        audio.addEventListener('canplay', onReady)
      } else {
        setAudioLoading(false)
      }
    },
    [audioLocale, currentSec, isPlaying, isMuted, manifest.audioUrls]
  )

  const handleSelectSegment = useCallback(
    (seg: WalkthroughSegmentSpec) => {
      setSegmentFilter(seg.id)
      const firstChapter = chapters.find((c) => c.id === seg.chapterIds[0])
      if (firstChapter) {
        seekTo(firstChapter.startSec, true)
      }
    },
    [chapters, seekTo]
  )

  const handleStepChapter = useCallback(
    (delta: -1 | 1) => {
      const nextIdx = Math.max(0, Math.min(chapters.length - 1, activeChapterIndex + delta))
      const target = chapters[nextIdx]
      if (target) {
        seekTo(target.startSec, true)
      }
    },
    [chapters, activeChapterIndex, seekTo]
  )

  const toggleFullscreen = useCallback(async () => {
    const video = videoRef.current
    if (isCoarsePointer() && video) {
      enterPhoneVideoFullscreen(video)
      return
    }
    const container = stageRef.current
    if (!container) return
    try {
      if (!document.fullscreenElement) {
        await container.requestFullscreen()
      } else {
        await document.exitFullscreen()
      }
    } catch {
      if (video) enterPhoneVideoFullscreen(video)
    }
  }, [])

  if (availableTracks.length === 0 || !activeTrack) {
    return null
  }

  const trackAccentStyle = ACCENT_STYLES[activeTrack.accent]
  const ActiveTrackIcon = getTrackIcon(activeTrack.id)
  const activeSegmentSpec =
    segmentFilter !== 'all'
      ? WALKTHROUGH_SEGMENTS.find((s) => s.id === segmentFilter)
      : undefined
  const activeSegmentLabel = activeSegmentSpec
    ? tr(`segments.${activeSegmentSpec.id}.label`, activeSegmentSpec.label)
    : undefined

  return (
    <section
      id="full-walkthrough-proof"
      aria-labelledby="full-walkthrough-proof-heading"
      className="relative scroll-mt-20 border-y border-slate-800/80 bg-slate-950 py-16 md:py-24"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(34,211,238,0.09),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(129,140,248,0.08),transparent_50%)]"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* 4-Track Live Studio Proof Suite Switcher */}
        {availableTracks.length > 1 ? (
          <div
            role="tablist"
            aria-label={tr('ui.tracksAriaLabel', 'Live Studio Proof Walkthrough Tracks')}
            className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            {availableTracks.map((track) => {
              const Icon = getTrackIcon(track.id)
              const isSelected = track.id === activeTrack.id
              const style = ACCENT_STYLES[track.accent]
              return (
                <button
                  key={track.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleSelectTrack(track.id)}
                  className={cn(
                    'group flex flex-col justify-between rounded-2xl border p-4 text-start transition-all',
                    isSelected
                      ? style.trackCardActive
                      : 'border-slate-800/90 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-900'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        'inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors',
                        isSelected
                          ? style.iconBg
                          : 'bg-slate-800 text-slate-400 group-hover:text-slate-200'
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="rounded-full border border-slate-700/80 bg-slate-950/70 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-300">
                      {formatYoutubeChapterTimestamp(track.manifest.totalDurationSec)} ·{' '}
                      {tr('ui.chaptersUnit', '{count} ch', {
                        count: track.manifest.chapters.length,
                      })}
                    </span>
                  </div>
                  <div className="mt-3">
                    <p
                      className={cn(
                        'text-sm font-bold tracking-tight',
                        isSelected ? 'text-white' : 'text-slate-200 group-hover:text-white'
                      )}
                    >
                      {track.shortTabLabel}
                    </p>
                    <p className="mt-0.5 text-xs leading-snug text-slate-400">
                      {track.cardSubtitle}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>
        ) : null}

        {/* Dynamic Section Header */}
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <div
              className={cn(
                'mb-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wider',
                trackAccentStyle.badge
              )}
            >
              <ActiveTrackIcon className="h-3.5 w-3.5" />
              {activeTrack.badge}
            </div>
            <h2
              id="full-walkthrough-proof-heading"
              className="text-3xl font-bold tracking-tight text-white sm:text-4xl"
            >
              {activeTrack.heading}
            </h2>
            <p className="mt-3 text-base leading-relaxed text-slate-300">
              {activeTrack.tagline}{' '}
              <span className="text-slate-400">
                {tr('ui.switchAudioHint', 'Switch audio tracks live in 7 languages.')}
              </span>
            </p>
          </div>

          {finaleChapter ? (
            <button
              type="button"
              onClick={() => {
                setSegmentFilter('promo-master')
                seekTo(finaleChapter.startSec, true)
              }}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-2.5 text-sm font-semibold text-emerald-200 shadow-lg shadow-emerald-950/40 transition-all hover:border-emerald-300 hover:bg-emerald-500/25 hover:text-white"
            >
              <Sparkles className="h-4 w-4 text-emerald-300" />
              {tr('ui.watchPromoMasterCta', 'Watch Uncut 60-Second Promo Master ({timestamp})', {
                timestamp: formatYoutubeChapterTimestamp(finaleChapter.startSec),
              })}
            </button>
          ) : null}
        </div>

        {/* Creator Persona Equilibrium Banner */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-slate-900/65 px-4 py-2.5">
          <p className="text-xs font-medium text-slate-200 sm:text-sm">
            <span
              className={cn(
                'me-2 inline-block h-2 w-2 rounded-full align-middle',
                trackAccentStyle.dot
              )}
            />
            {activeTrack.personaHighlight}
          </p>
          <span className="shrink-0 font-mono text-[11px] text-slate-400">
            {tr('ui.exampleSeriesLabel', 'Example Series: {title}', {
              title: WALKTHROUGH_SERIES_CONCEPT.title,
            })}
          </span>
        </div>

        {/* Macro Segment Navigation Bar (Overview Track) or Quick-Jump Chapter Pills (Deep-Dive Tracks) */}
        {activeTrack.isOverview ? (
          <div
            role="tablist"
            aria-label={tr('ui.segmentsAriaLabel', 'Walkthrough workflow segments')}
            className="mb-5 flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={segmentFilter === 'all'}
              onClick={() => setSegmentFilter('all')}
              className={cn(
                'rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all',
                segmentFilter === 'all'
                  ? 'border-white/30 bg-white/10 text-white'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              )}
            >
              {tr('ui.allChaptersTab', 'All Chapters ({count})', { count: chapters.length })}
            </button>

            {WALKTHROUGH_SEGMENTS.map((seg, idx) => {
              const accent = ACCENT_STYLES[seg.accent]
              const isSelected =
                segmentFilter === seg.id ||
                (segmentFilter === 'all' && activeChapter?.segmentId === seg.id)
              const firstChapter = chapters.find((c) => c.id === seg.chapterIds[0])
              const segLabel = tr(`segments.${seg.id}.label`, seg.label)
              const segDesc = tr(`segments.${seg.id}.description`, seg.description)
              return (
                <button
                  key={seg.id}
                  type="button"
                  role="tab"
                  aria-selected={segmentFilter === seg.id}
                  onClick={() => handleSelectSegment(seg)}
                  title={segDesc}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all',
                    isSelected
                      ? accent.activePill
                      : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  )}
                >
                  <span className={cn('h-2 w-2 rounded-full', accent.dot)} />
                  <span>
                    {idx + 1}. {segLabel}
                  </span>
                  {firstChapter ? (
                    <span className="font-mono text-[10px] opacity-75">
                      {formatYoutubeChapterTimestamp(firstChapter.startSec)}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        ) : (
          <div
            role="group"
            aria-label={tr('ui.trackChaptersHeading', '{track} Chapters', {
              track: activeTrack.shortTabLabel,
            })}
            className="mb-5 flex flex-wrap items-center gap-2"
          >
            {chapters.map((ch) => {
              const isSelected = ch.id === activeChapter?.id
              const accent = ACCENT_STYLES[ch.accent]
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => seekTo(ch.startSec, true)}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all',
                    isSelected
                      ? accent.activePill
                      : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  )}
                >
                  <span className={cn('h-2 w-2 rounded-full', accent.dot)} />
                  <span>
                    {String(ch.order).padStart(2, '0')}. {ch.lowerThirdTitle}
                  </span>
                  <span className="font-mono text-[10px] opacity-75">
                    {formatYoutubeChapterTimestamp(ch.startSec)}
                  </span>
                </button>
              )
            })}
          </div>
        )}

        {/* Main Cinema Stage + Interactive Chapter Navigation Rail */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left 8 Cols: 16:9 Cinema Video Player + Segmented Scrubber + Transport */}
          <div className="lg:col-span-8">
            <div
              ref={stageRef}
              className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/90 shadow-2xl shadow-black/60"
            >
              {/* 16:9 Video Frame */}
              <div className="relative aspect-video w-full bg-slate-950">
                <video
                  key={activeTrack.id}
                  ref={videoRef}
                  src={manifest.masterVideoUrl}
                  poster={manifest.posterUrl}
                  playsInline
                  preload="metadata"
                  crossOrigin="anonymous"
                  onClick={togglePlay}
                  onTimeUpdate={(e) => {
                    const tNow = e.currentTarget.currentTime
                    setCurrentSec(tNow)
                    if (totalDurationSec > 0) {
                      const pctNow = (tNow / totalDurationSec) * 100
                      for (const milestone of [25, 50, 75] as const) {
                        const key = `${activeTrack.id}:${milestone}`
                        if (pctNow >= milestone && !reportedMilestonesRef.current.has(key)) {
                          reportedMilestonesRef.current.add(key)
                          emitWalkthroughTelemetry({
                            trackId: activeTrack.id,
                            chapterId: activeChapter?.id,
                            audioLocale,
                            milestonePct: milestone,
                          })
                        }
                      }
                    }
                    if (useSeparateDubAudio && audioRef.current && !e.currentTarget.paused) {
                      if (Math.abs(audioRef.current.currentTime - tNow) > 0.35) {
                        try {
                          audioRef.current.currentTime = tNow
                        } catch {
                          // Ignore seek race
                        }
                      }
                    }
                  }}
                  onPlay={() => {
                    setIsPlaying(true)
                    const startKey = `${activeTrack.id}:${audioLocale}:0`
                    if (!reportedMilestonesRef.current.has(startKey)) {
                      reportedMilestonesRef.current.add(startKey)
                      emitWalkthroughTelemetry({
                        trackId: activeTrack.id,
                        chapterId: activeChapter?.id,
                        audioLocale,
                        milestonePct: 0,
                      })
                    }
                    if (videoRef.current) {
                      syncExternalAudioToVideo(videoRef.current.currentTime, true)
                    }
                  }}
                  onPause={() => {
                    setIsPlaying(false)
                    audioRef.current?.pause()
                  }}
                  onEnded={() => {
                    setIsPlaying(false)
                    audioRef.current?.pause()
                    const endKey = `${activeTrack.id}:100`
                    if (!reportedMilestonesRef.current.has(endKey)) {
                      reportedMilestonesRef.current.add(endKey)
                      emitWalkthroughTelemetry({
                        trackId: activeTrack.id,
                        chapterId: activeChapter?.id,
                        audioLocale,
                        milestonePct: 100,
                      })
                    }
                  }}
                  className="h-full w-full cursor-pointer object-contain"
                >
                  {WALKTHROUGH_MLA_LOCALES.map((loc) =>
                    manifest.captionVttUrls[loc] ? (
                      <track
                        key={`${activeTrack.id}-${loc}`}
                        kind="subtitles"
                        src={manifest.captionVttUrls[loc]}
                        srcLang={loc}
                        label={WALKTHROUGH_LOCALE_META[loc].nativeLabel}
                        default={false}
                      />
                    ) : null
                  )}
                </video>

                {/* Synced Alternate-Language Audio Element (EN uses embedded video track) */}
                <audio
                  ref={audioRef}
                  preload="none"
                  crossOrigin="anonymous"
                  className="hidden"
                />

                {/* Center Play Overlay when Paused */}
                {!isPlaying ? (
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={tr('ui.playTrackCta', 'Play {track} · {duration} · 7 Languages', {
                      track: activeTrack.shortTabLabel,
                      duration: formatYoutubeChapterTimestamp(totalDurationSec),
                    })}
                    className="group absolute inset-0 flex flex-col items-center justify-center bg-slate-950/35 transition-colors hover:bg-slate-950/20"
                  >
                    <span className="flex h-20 w-20 items-center justify-center rounded-full border border-cyan-400/60 bg-slate-950/85 text-cyan-300 shadow-2xl shadow-cyan-950/70 backdrop-blur-md transition-transform group-hover:scale-105 group-hover:bg-cyan-500 group-hover:text-slate-950">
                      <Play className="ms-1 h-9 w-9 fill-current" />
                    </span>
                    <span className="mt-3 rounded-full border border-white/15 bg-slate-950/80 px-4 py-1 text-xs font-semibold text-slate-100 backdrop-blur-sm">
                      {tr('ui.playTrackCta', 'Play {track} · {duration} · 7 Languages', {
                        track: activeTrack.shortTabLabel,
                        duration: formatYoutubeChapterTimestamp(totalDurationSec),
                      })}
                    </span>
                  </button>
                ) : null}

                {/* Top-Left Live Chapter Indicator Badge */}
                {activeChapter ? (
                  <div className="pointer-events-none absolute start-3 top-3 flex items-center gap-2 rounded-lg border border-white/10 bg-slate-950/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 backdrop-blur-md">
                    <span
                      className={cn(
                        'h-2 w-2 rounded-full',
                        ACCENT_STYLES[activeChapter.accent].dot
                      )}
                    />
                    <span className="font-mono text-slate-400">
                      {String(activeChapter.order).padStart(2, '0')}/{chapters.length}
                    </span>
                    <span className="max-w-[260px] truncate sm:max-w-[420px]">
                      {activeChapter.youtubeChapterTitle}
                    </span>
                  </div>
                ) : null}
              </div>

              {/* Segmented Interactive Chapter Timeline Scrubber */}
              <div className="border-t border-slate-800 bg-slate-950/95 px-4 pt-3 pb-2">
                <div
                  className="flex h-3 w-full items-center gap-1"
                  role="group"
                  aria-label={tr('ui.scrubberAriaLabel', 'Chapter timeline scrubber')}
                >
                  {chapters.map((ch) => {
                    const widthPct = Math.max(2, (ch.durationSec / totalDurationSec) * 100)
                    const accent = ACCENT_STYLES[ch.accent]
                    const isCompleted = currentSec >= ch.endSec
                    const isCurrent = ch.id === activeChapter?.id
                    const fillPct = isCompleted
                      ? 100
                      : isCurrent
                        ? Math.max(
                            0,
                            Math.min(
                              100,
                              ((currentSec - ch.startSec) / Math.max(0.1, ch.durationSec)) * 100
                            )
                          )
                        : 0

                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => seekTo(ch.startSec, true)}
                        style={{ width: `${widthPct}%` }}
                        title={`${formatYoutubeChapterTimestamp(ch.startSec)} — ${ch.youtubeChapterTitle}`}
                        aria-label={`${formatYoutubeChapterTimestamp(ch.startSec)} — ${ch.youtubeChapterTitle}`}
                        className={cn(
                          'group relative h-2 overflow-hidden rounded-full transition-all hover:h-3',
                          accent.barBg,
                          isCurrent && 'h-2.5 ring-1 ring-white/40'
                        )}
                      >
                        <span
                          className={cn('block h-full rounded-full transition-all', accent.barFill)}
                          style={{ width: `${fillPct}%` }}
                        />
                      </button>
                    )
                  })}
                </div>

                {/* Transport & 7-Language Controls */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pb-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={isPlaying ? tr('ui.pause', 'Pause') : tr('ui.play', 'Play')}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500 text-slate-950 transition-colors hover:bg-cyan-400"
                    >
                      {isPlaying ? (
                        <Pause className="h-4 w-4" />
                      ) : (
                        <Play className="ms-0.5 h-4 w-4 fill-current" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleStepChapter(-1)}
                      disabled={activeChapterIndex <= 0}
                      title={tr('ui.previousChapter', 'Previous Chapter')}
                      aria-label={tr('ui.previousChapter', 'Previous Chapter')}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 transition-colors hover:border-slate-700 hover:text-white disabled:opacity-35"
                    >
                      <SkipBack className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleStepChapter(1)}
                      disabled={activeChapterIndex >= chapters.length - 1}
                      title={tr('ui.nextChapter', 'Next Chapter')}
                      aria-label={tr('ui.nextChapter', 'Next Chapter')}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 transition-colors hover:border-slate-700 hover:text-white disabled:opacity-35"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                    </button>

                    <span className="ms-1.5 font-mono text-xs text-slate-300">
                      {formatYoutubeChapterTimestamp(currentSec)}{' '}
                      <span className="text-slate-600">/</span>{' '}
                      {formatYoutubeChapterTimestamp(totalDurationSec)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsMuted((m) => !m)}
                      aria-label={isMuted ? tr('ui.unmute', 'Unmute') : tr('ui.mute', 'Mute')}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 hover:text-white"
                    >
                      {isMuted ? (
                        <VolumeX className="h-4 w-4 text-rose-400" />
                      ) : (
                        <Volume2 className="h-4 w-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setCaptionsEnabled((v) => !v)}
                      title={tr('ui.toggleCaptions', 'Toggle Closed Captions (7 Languages)')}
                      aria-label={tr('ui.toggleCaptions', 'Toggle Closed Captions (7 Languages)')}
                      aria-pressed={captionsEnabled}
                      className={cn(
                        'inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition-colors',
                        captionsEnabled
                          ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-white'
                      )}
                    >
                      <Subtitles className="h-3.5 w-3.5" />
                      {tr('ui.ccLabel', 'CC')}
                    </button>

                    <VideoGlobeLanguageSelector
                      activeLocale={audioLocale}
                      onSelectLocale={handleSelectLocale}
                      availableLocales={WALKTHROUGH_MLA_LOCALES}
                      isLoading={audioLoading}
                      variant="card"
                    />

                    <button
                      type="button"
                      onClick={() => void toggleFullscreen()}
                      aria-label={
                        isFullscreen
                          ? tr('ui.exitFullscreen', 'Exit fullscreen')
                          : tr('ui.enterFullscreen', 'Enter fullscreen')
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 hover:text-white"
                    >
                      {isFullscreen ? (
                        <Minimize className="h-4 w-4" />
                      ) : (
                        <Maximize className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Active Chapter Summary Footer */}
            {activeChapter ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-900/60 px-4 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                        ACCENT_STYLES[activeChapter.accent].badge
                      )}
                    >
                      {activeChapter.groupLabel}
                    </span>
                    <span className="font-mono text-xs text-slate-400">
                      {tr('ui.chapterOf', 'Chapter {current} of {total}', {
                        current: activeChapter.order,
                        total: chapters.length,
                      })}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-white">
                    {activeChapter.youtubeChapterTitle}
                  </p>
                  {activeChapter.lowerThirdSubtitle ? (
                    <p className="text-xs text-slate-400">{activeChapter.lowerThirdSubtitle}</p>
                  ) : null}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleStepChapter(-1)}
                    disabled={activeChapterIndex <= 0}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35"
                  >
                    <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                    {tr('ui.prev', 'Prev')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStepChapter(1)}
                    disabled={activeChapterIndex >= chapters.length - 1}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35"
                  >
                    {tr('ui.next', 'Next')}
                    <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Right 4 Cols: Interactive Chapter Navigation Rail */}
          <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75 lg:col-span-4">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div className="flex items-center gap-2">
                <Film className="h-4 w-4 text-cyan-400" />
                <h3 className="text-sm font-semibold text-white">
                  {activeTrack.isOverview
                    ? activeSegmentLabel ??
                      tr('ui.allWalkthroughChapters', 'All Walkthrough Chapters')
                    : tr('ui.trackChaptersHeading', '{track} Chapters', {
                        track: activeTrack.shortTabLabel,
                      })}
                </h3>
              </div>
              {activeTrack.isOverview && segmentFilter !== 'all' ? (
                <button
                  type="button"
                  onClick={() => setSegmentFilter('all')}
                  className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
                >
                  {tr('ui.showAll', 'Show all ({count})', { count: chapters.length })}
                </button>
              ) : (
                <span className="font-mono text-xs text-slate-500">
                  {formatYoutubeChapterTimestamp(totalDurationSec)}
                </span>
              )}
            </div>

            <div className="custom-scrollbar max-h-[480px] flex-1 space-y-1.5 overflow-y-auto p-3 lg:max-h-[540px]">
              {visibleChapters.map((ch) => {
                const isActive = ch.id === activeChapter?.id
                const accent = ACCENT_STYLES[ch.accent]
                const progressPct = isActive
                  ? Math.max(
                      0,
                      Math.min(
                        100,
                        ((currentSec - ch.startSec) / Math.max(0.1, ch.durationSec)) * 100
                      )
                    )
                  : 0

                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => seekTo(ch.startSec, true)}
                    className={cn(
                      'w-full rounded-xl border p-3 text-start transition-all',
                      isActive
                        ? 'border-cyan-500/50 bg-slate-800/90 shadow-md shadow-black/30'
                        : 'border-slate-800/80 bg-slate-950/60 hover:border-slate-700 hover:bg-slate-800/50'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={cn('h-2 w-2 shrink-0 rounded-full', accent.dot)} />
                        <span className="font-mono text-[11px] font-semibold text-slate-400">
                          {String(ch.order).padStart(2, '0')} ·{' '}
                          {formatYoutubeChapterTimestamp(ch.startSec)}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-slate-500">
                        {Math.round(ch.durationSec)}s
                      </span>
                    </div>
                    <p
                      className={cn(
                        'mt-1 text-xs font-semibold leading-snug',
                        isActive ? 'text-white' : 'text-slate-200'
                      )}
                    >
                      {ch.youtubeChapterTitle}
                    </p>
                    {ch.lowerThirdSubtitle && !activeTrack.isOverview ? (
                      <p className="mt-1 text-[11px] leading-snug text-slate-400">
                        {ch.lowerThirdSubtitle}
                      </p>
                    ) : null}
                    {isActive ? (
                      <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-950">
                        <div
                          className={cn('h-full rounded-full transition-all', accent.barFill)}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    ) : null}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
