'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import {
  ChevronDown,
  ChevronUp,
  Clapperboard,
  ExternalLink,
  Film,
  Globe,
  Layers,
  Maximize,
  Mic,
  Minimize,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Smartphone,
  Sparkles,
  Subtitles,
  Volume2,
  VolumeX,
  Youtube,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  buildFounderPodcastTimeline,
  findActivePodcastChapter,
  findActivePodcastClip,
  formatPodcastTimestamp,
  FOUNDER_PODCAST_META,
  type PodcastChapterAccent,
} from '@/config/landing/founderAvatarPodcast'
import { FOUNDER_AVATAR_PODCAST_MANIFEST } from '@/config/landing/founderAvatarPodcastManifest'
import { HOST_AVATAR_SPOTLIGHT_COPY } from '@/config/landing/landingSectionsI18nCopy'
import {
  resolveTrailerDubLocale,
  TRAILER_DUB_LOCALE_IDS,
  type TrailerDubLocaleId,
} from '@/config/landing/productionPipelineDemo'
import { WALKTHROUGH_LOCALE_META } from '@/config/walkthrough/seriesToPromoWalkthrough'
import { VideoGlobeLanguageSelector } from '@/components/landing/VideoGlobeLanguageSelector'
import {
  enterPhoneVideoFullscreen,
  isCoarsePointer,
  isNativeVideoFullscreen,
} from '@/lib/landing/phoneVideoFullscreen'
import { emitWalkthroughTelemetry } from '@/lib/analytics/landingTelemetry'

const ACCENT_STYLES: Record<
  PodcastChapterAccent,
  {
    barFill: string
    barBg: string
    dot: string
    pillActive: string
    badge: string
  }
> = {
  cyan: {
    barFill: 'bg-cyan-400',
    barBg: 'bg-cyan-500/25',
    dot: 'bg-cyan-400',
    pillActive: 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100',
    badge: 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200',
  },
  emerald: {
    barFill: 'bg-emerald-400',
    barBg: 'bg-emerald-500/25',
    dot: 'bg-emerald-400',
    pillActive: 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100',
    badge: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
  },
  amber: {
    barFill: 'bg-amber-400',
    barBg: 'bg-amber-500/25',
    dot: 'bg-amber-400',
    pillActive: 'border-amber-400/70 bg-amber-500/20 text-amber-100',
    badge: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
  },
  indigo: {
    barFill: 'bg-indigo-400',
    barBg: 'bg-indigo-500/25',
    dot: 'bg-indigo-400',
    pillActive: 'border-indigo-400/70 bg-indigo-500/20 text-indigo-100',
    badge: 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200',
  },
  violet: {
    barFill: 'bg-violet-400',
    barBg: 'bg-violet-500/25',
    dot: 'bg-violet-400',
    pillActive: 'border-violet-400/70 bg-violet-500/20 text-violet-100',
    badge: 'border-violet-400/40 bg-violet-500/15 text-violet-200',
  },
  sky: {
    barFill: 'bg-sky-400',
    barBg: 'bg-sky-500/25',
    dot: 'bg-sky-400',
    pillActive: 'border-sky-400/70 bg-sky-500/20 text-sky-100',
    badge: 'border-sky-400/40 bg-sky-500/15 text-sky-200',
  },
}

function withVersion(url: string, version?: string): string {
  if (!url || !version) return url
  const sep = url.includes('?') ? '&' : '?'
  return `${url}${sep}v=${encodeURIComponent(version)}`
}

export interface FounderAvatarPodcastTheaterProps {
  context?: 'home' | 'creators' | 'vsp'
}

export function FounderAvatarPodcastTheater({
  context = 'home',
}: FounderAvatarPodcastTheaterProps) {
  const siteLocale = useLocale()
  const t = useTranslations('hostAvatarSpotlight')
  const fb = HOST_AVATAR_SPOTLIGHT_COPY.podcastProof

  const tr = useCallback(
    (key: string, fallback: string, values?: Record<string, string | number>) => {
      const fullKey = `podcastProof.${key}`
      const raw = t.has(fullKey)
        ? values
          ? t(fullKey, values)
          : t(fullKey)
        : fallback
      if (!values || t.has(fullKey)) return raw
      return Object.entries(values).reduce(
        (acc, [k, v]) => acc.replaceAll(`{${k}}`, String(v)),
        raw
      )
    },
    [t]
  )

  const manifest = FOUNDER_AVATAR_PODCAST_MANIFEST
  const timeline = useMemo(
    () =>
      buildFounderPodcastTimeline({
        includesMidRollPromo: manifest.includesMidRollPromo,
        actualDurationSec: manifest.fullEpisode.durationSec,
      }),
    [manifest.includesMidRollPromo, manifest.fullEpisode.durationSec]
  )

  const availableLocales = useMemo<readonly TrailerDubLocaleId[]>(() => {
    if (manifest.availableLocales && manifest.availableLocales.length > 0) {
      return manifest.availableLocales
    }
    const found = TRAILER_DUB_LOCALE_IDS.filter(
      (loc) =>
        loc === 'en' ||
        Boolean(manifest.fullEpisode.audioUrls?.[loc]) ||
        Boolean(manifest.verticalPromo.videoUrlsByLocale?.[loc]?.mp4Url) ||
        Boolean(manifest.verticalPromo.audioUrls?.[loc])
    )
    return found.length > 0 ? found : ['en']
  }, [
    manifest.availableLocales,
    manifest.fullEpisode.audioUrls,
    manifest.verticalPromo.videoUrlsByLocale,
    manifest.verticalPromo.audioUrls,
  ])

  const resolveAvailableLocale = useCallback(
    (rawLocale?: string): TrailerDubLocaleId => {
      const candidate = resolveTrailerDubLocale(rawLocale)
      return availableLocales.includes(candidate) ? candidate : 'en'
    },
    [availableLocales]
  )

  // Shared audio/caption locale across both 16:9 Full Episode and 9:16 Vertical Promo
  const [audioLocale, setAudioLocale] = useState<TrailerDubLocaleId>(() =>
    resolveAvailableLocale(siteLocale)
  )
  const [fullAudioLoading, setFullAudioLoading] = useState(false)

  useEffect(() => {
    setAudioLocale(resolveAvailableLocale(siteLocale))
  }, [siteLocale, resolveAvailableLocale])

  // Mobile defaults to 50s Vertical Promo (9:16) for immediate portrait engagement;
  // Desktop shows both side-by-side with the Companion Rail defaulting to 50s Promo.
  const [mobileView, setMobileView] = useState<'promo' | 'full'>('promo')
  const [railTab, setRailTab] = useState<'promo' | 'chapters'>('promo')

  // Full Episode player state
  const [fullPlaying, setFullPlaying] = useState(false)
  const [fullMuted, setFullMuted] = useState(false)
  // Auto-enable localized captions on initial load when a non-English locale has synced
  // WebVTT subtitles for the full episode while its alternate audio track is pending (e.g. /th).
  const [captionsEnabled, setCaptionsEnabled] = useState<boolean>(() => {
    const initialLoc = resolveAvailableLocale(siteLocale)
    return (
      initialLoc !== 'en' &&
      !manifest.fullEpisode.audioUrls?.[initialLoc] &&
      Boolean(manifest.fullEpisode.captionVttUrls?.[initialLoc])
    )
  })
  const [currentSec, setCurrentSec] = useState(0)
  const [fullFullscreen, setFullFullscreen] = useState(false)
  const [showClipRecipe, setShowClipRecipe] = useState(false)

  // Vertical Promo player state
  const [promoPlaying, setPromoPlaying] = useState(false)
  const [promoMuted, setPromoMuted] = useState(false)
  const [promoCurrentSec, setPromoCurrentSec] = useState(0)

  const stageRef = useRef<HTMLDivElement | null>(null)
  const fullVideoRef = useRef<HTMLVideoElement | null>(null)
  const fullAudioRef = useRef<HTMLAudioElement | null>(null)
  const promoVideoRef = useRef<HTMLVideoElement | null>(null)
  const promoAudioRef = useRef<HTMLAudioElement | null>(null)
  const promoResumeRef = useRef<{ timeSec: number; shouldPlay: boolean } | null>(null)
  const reportedMilestonesRef = useRef<Set<string>>(new Set())

  const totalDurationSec = timeline.totalDurationSec || 900
  const promoDurationSec = manifest.verticalPromo.durationSec || 50

  const activeClip = useMemo(
    () => findActivePodcastClip(timeline.clips, currentSec) ?? timeline.clips[0],
    [timeline.clips, currentSec]
  )
  const activeChapter = useMemo(
    () => findActivePodcastChapter(timeline.chapters, currentSec) ?? timeline.chapters[0],
    [timeline.chapters, currentSec]
  )
  const activeChapterIndex = useMemo(
    () => Math.max(0, timeline.chapters.findIndex((c) => c.id === activeChapter?.id)),
    [timeline.chapters, activeChapter?.id]
  )

  const assetVersion = manifest.publishedAt ? manifest.publishedAt.slice(0, 10) : undefined
  const fullWebmUrl = withVersion(manifest.fullEpisode.webmUrl, assetVersion)
  const fullMp4Url = withVersion(manifest.fullEpisode.mp4Url, assetVersion)
  const fullPosterUrl = withVersion(manifest.fullEpisode.posterUrl, assetVersion)

  const fullAudioUrls = useMemo<Partial<Record<TrailerDubLocaleId, string>>>(() => {
    const raw = manifest.fullEpisode.audioUrls || {}
    return Object.fromEntries(
      Object.entries(raw)
        .filter(([, url]) => Boolean(url))
        .map(([loc, url]) => [loc, withVersion(url as string, assetVersion)])
    ) as Partial<Record<TrailerDubLocaleId, string>>
  }, [manifest.fullEpisode.audioUrls, assetVersion])

  const fullCaptionVttUrls = useMemo<Partial<Record<TrailerDubLocaleId, string>>>(() => {
    const raw = {
      ...(manifest.fullEpisode.captionsVttUrl
        ? { en: manifest.fullEpisode.captionsVttUrl }
        : {}),
      ...(manifest.fullEpisode.captionVttUrls || {}),
    }
    return Object.fromEntries(
      Object.entries(raw)
        .filter(([, url]) => Boolean(url))
        .map(([loc, url]) => [loc, withVersion(url as string, assetVersion)])
    ) as Partial<Record<TrailerDubLocaleId, string>>
  }, [manifest.fullEpisode.captionsVttUrl, manifest.fullEpisode.captionVttUrls, assetVersion])

  const promoAudioUrls = useMemo<Partial<Record<TrailerDubLocaleId, string>>>(() => {
    const raw = manifest.verticalPromo.audioUrls || {}
    return Object.fromEntries(
      Object.entries(raw)
        .filter(([, url]) => Boolean(url))
        .map(([loc, url]) => [loc, withVersion(url as string, assetVersion)])
    ) as Partial<Record<TrailerDubLocaleId, string>>
  }, [manifest.verticalPromo.audioUrls, assetVersion])

  const promoCaptionVttUrls = useMemo<Partial<Record<TrailerDubLocaleId, string>>>(() => {
    const raw = {
      ...(manifest.verticalPromo.captionsVttUrl
        ? { en: manifest.verticalPromo.captionsVttUrl }
        : {}),
      ...(manifest.verticalPromo.captionVttUrls || {}),
    }
    return Object.fromEntries(
      Object.entries(raw)
        .filter(([, url]) => Boolean(url))
        .map(([loc, url]) => [loc, withVersion(url as string, assetVersion)])
    ) as Partial<Record<TrailerDubLocaleId, string>>
  }, [manifest.verticalPromo.captionsVttUrl, manifest.verticalPromo.captionVttUrls, assetVersion])

  const useSeparateFullAudio = audioLocale !== 'en' && Boolean(fullAudioUrls[audioLocale])

  const localizedPromoVideo = manifest.verticalPromo.videoUrlsByLocale?.[audioLocale]
  const hasMuxedLocalizedPromo = Boolean(
    localizedPromoVideo && (localizedPromoVideo.mp4Url || localizedPromoVideo.webmUrl)
  )
  const useSeparatePromoAudio =
    audioLocale !== 'en' && !hasMuxedLocalizedPromo && Boolean(promoAudioUrls[audioLocale])

  const promoWebmUrl = withVersion(
    hasMuxedLocalizedPromo && localizedPromoVideo?.webmUrl
      ? localizedPromoVideo.webmUrl
      : manifest.verticalPromo.webmUrl,
    assetVersion
  )
  const promoMp4Url = withVersion(
    hasMuxedLocalizedPromo && localizedPromoVideo?.mp4Url
      ? localizedPromoVideo.mp4Url
      : manifest.verticalPromo.mp4Url,
    assetVersion
  )
  const promoPosterUrl = withVersion(manifest.verticalPromo.posterUrl, assetVersion)

  const hasAnyFullCaptions = Object.keys(fullCaptionVttUrls).length > 0
  const hasMultiLanguage = availableLocales.length > 1

  const youtubeFullHref = manifest.youtube.episodeUrl || manifest.youtube.channelUrl
  const youtubeShortHref = manifest.youtube.shortUrl || manifest.youtube.channelUrl

  // Sync mute state on both players (keep master <video> muted when external MLA <audio> is active)
  useEffect(() => {
    if (fullVideoRef.current) {
      fullVideoRef.current.muted = useSeparateFullAudio ? true : fullMuted
    }
    if (fullAudioRef.current) {
      fullAudioRef.current.muted = fullMuted
    }
  }, [useSeparateFullAudio, fullMuted])

  useEffect(() => {
    if (promoVideoRef.current) {
      promoVideoRef.current.muted = useSeparatePromoAudio ? true : promoMuted
    }
    if (promoAudioRef.current) {
      promoAudioRef.current.muted = promoMuted
    }
  }, [useSeparatePromoAudio, promoMuted])

  // Keep external <audio> pre-pointed to the active alternate language track
  useEffect(() => {
    const audio = fullAudioRef.current
    if (!audio) return
    if (!useSeparateFullAudio) {
      audio.pause()
      audio.removeAttribute('src')
      return
    }
    const targetUrl = fullAudioUrls[audioLocale]
    if (targetUrl && audio.src !== targetUrl) {
      audio.pause()
      audio.src = targetUrl
      audio.load()
    }
  }, [useSeparateFullAudio, audioLocale, fullAudioUrls])

  useEffect(() => {
    const audio = promoAudioRef.current
    if (!audio) return
    if (!useSeparatePromoAudio) {
      audio.pause()
      audio.removeAttribute('src')
      return
    }
    const targetUrl = promoAudioUrls[audioLocale]
    if (targetUrl && audio.src !== targetUrl) {
      audio.pause()
      audio.src = targetUrl
      audio.load()
    }
  }, [useSeparatePromoAudio, audioLocale, promoAudioUrls])

  // Auto-enable synced localized captions whenever an active non-English locale lacks a full dub track
  useEffect(() => {
    if (audioLocale !== 'en' && !fullAudioUrls[audioLocale] && fullCaptionVttUrls[audioLocale]) {
      setCaptionsEnabled(true)
    }
  }, [audioLocale, fullAudioUrls, fullCaptionVttUrls])

  // Sync WebVTT caption track visibility across both players to match active audioLocale
  useEffect(() => {
    const syncTracks = (video: HTMLVideoElement | null) => {
      if (!video || !video.textTracks) return
      let matched = false
      for (let i = 0; i < video.textTracks.length; i++) {
        const track = video.textTracks[i]
        const isMatch = captionsEnabled && track.language === audioLocale
        track.mode = isMatch ? 'showing' : 'hidden'
        if (isMatch) matched = true
      }
      if (captionsEnabled && !matched && video.textTracks.length > 0) {
        video.textTracks[0].mode = 'showing'
      }
    }
    syncTracks(fullVideoRef.current)
    syncTracks(promoVideoRef.current)
  }, [captionsEnabled, audioLocale])

  // Track fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      const video = fullVideoRef.current
      setFullFullscreen(
        Boolean(document.fullscreenElement || (video && isNativeVideoFullscreen(video)))
      )
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  const syncFullExternalAudio = useCallback(
    (targetTime: number, shouldPlay: boolean) => {
      const audio = fullAudioRef.current
      if (!audio) return
      if (!useSeparateFullAudio) {
        audio.pause()
        return
      }
      const expectedSrc = fullAudioUrls[audioLocale]
      if (expectedSrc && audio.src !== expectedSrc) {
        audio.src = expectedSrc
        audio.load()
      }
      audio.muted = fullMuted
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
    [useSeparateFullAudio, fullAudioUrls, audioLocale, fullMuted]
  )

  const syncPromoExternalAudio = useCallback(
    (targetTime: number, shouldPlay: boolean) => {
      const audio = promoAudioRef.current
      if (!audio) return
      if (!useSeparatePromoAudio) {
        audio.pause()
        return
      }
      const expectedSrc = promoAudioUrls[audioLocale]
      if (expectedSrc && audio.src !== expectedSrc) {
        audio.src = expectedSrc
        audio.load()
      }
      audio.muted = promoMuted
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
    [useSeparatePromoAudio, promoAudioUrls, audioLocale, promoMuted]
  )

  const pausePromo = useCallback(() => {
    const promo = promoVideoRef.current
    if (promo && !promo.paused) {
      promo.pause()
    }
    promoAudioRef.current?.pause()
    setPromoPlaying(false)
  }, [])

  const pauseFull = useCallback(() => {
    const full = fullVideoRef.current
    if (full && !full.paused) {
      full.pause()
    }
    fullAudioRef.current?.pause()
    setFullPlaying(false)
  }, [])

  const handleSelectAudioLocale = useCallback(
    (nextLocale: TrailerDubLocaleId) => {
      if (nextLocale === audioLocale) return
      const fullVideo = fullVideoRef.current
      const fullResumeTime = fullVideo?.currentTime ?? currentSec
      const fullWasPlaying = fullVideo ? !fullVideo.paused : fullPlaying

      const promoVideo = promoVideoRef.current
      const promoResumeTime = promoVideo?.currentTime ?? promoCurrentSec
      const promoWasPlaying = promoVideo ? !promoVideo.paused : promoPlaying

      // Preserve promo playback position across localized muxed video swap
      if (promoWasPlaying || promoResumeTime > 0.2) {
        promoResumeRef.current = {
          timeSec: promoResumeTime,
          shouldPlay: promoWasPlaying,
        }
      }

      setAudioLocale(nextLocale)

      if (nextLocale === 'en') {
        setFullAudioLoading(false)
        fullAudioRef.current?.pause()
        if (fullVideo) {
          fullVideo.muted = fullMuted
          if (fullWasPlaying) void fullVideo.play().catch(() => undefined)
        }
        return
      }

      const nextFullUrl = fullAudioUrls[nextLocale]
      const fullAudio = fullAudioRef.current
      if (fullAudio && nextFullUrl) {
        setFullAudioLoading(true)
        if (fullVideo) fullVideo.muted = true
        fullAudio.src = nextFullUrl
        fullAudio.muted = fullMuted
        fullAudio.load()
        const onReady = () => {
          setFullAudioLoading(false)
          try {
            fullAudio.currentTime = fullVideo?.currentTime ?? fullResumeTime
          } catch {
            // Ignore seek race
          }
          if (fullWasPlaying && fullVideo && !fullVideo.paused) {
            void fullAudio.play().catch(() => undefined)
          }
          fullAudio.removeEventListener('canplay', onReady)
        }
        fullAudio.addEventListener('canplay', onReady)
      } else {
        setFullAudioLoading(false)
        // If this locale has synced subtitles for the full episode while its dub track is
        // pending, keep native English audio unmuted and automatically show localized captions.
        fullAudioRef.current?.pause()
        if (fullVideo) {
          fullVideo.muted = fullMuted
          if (fullWasPlaying) void fullVideo.play().catch(() => undefined)
        }
        if (fullCaptionVttUrls[nextLocale]) {
          setCaptionsEnabled(true)
        }
      }
    },
    [
      audioLocale,
      currentSec,
      fullPlaying,
      promoCurrentSec,
      promoPlaying,
      fullMuted,
      fullAudioUrls,
      fullCaptionVttUrls,
    ]
  )

  const seekFullTo = useCallback(
    (targetSec: number, autoPlay = true) => {
      const clamped = Math.max(0, Math.min(totalDurationSec - 0.2, targetSec))
      setCurrentSec(clamped)
      setMobileView('full')
      pausePromo()
      const video = fullVideoRef.current
      if (video) {
        try {
          video.currentTime = clamped
        } catch {
          // Ignore seek before metadata loaded
        }
        if (autoPlay) {
          video.muted = useSeparateFullAudio ? true : fullMuted
          syncFullExternalAudio(clamped, true)
          void video
            .play()
            .then(() => {
              setFullPlaying(true)
              syncFullExternalAudio(video.currentTime, true)
            })
            .catch(() => {
              video.muted = true
              if (!useSeparateFullAudio) setFullMuted(true)
              void video.play().then(() => setFullPlaying(true)).catch(() => undefined)
            })
        } else {
          syncFullExternalAudio(clamped, false)
        }
      }
    },
    [totalDurationSec, pausePromo, fullMuted, useSeparateFullAudio, syncFullExternalAudio]
  )

  const toggleFullPlay = useCallback(() => {
    const video = fullVideoRef.current
    if (!video) return
    if (video.paused) {
      pausePromo()
      setMobileView('full')
      video.muted = useSeparateFullAudio ? true : fullMuted
      syncFullExternalAudio(video.currentTime, true)
      void video
        .play()
        .then(() => {
          setFullPlaying(true)
          syncFullExternalAudio(video.currentTime, true)
        })
        .catch(() => {
          video.muted = true
          if (!useSeparateFullAudio) setFullMuted(true)
          void video.play().then(() => setFullPlaying(true)).catch(() => undefined)
        })
    } else {
      video.pause()
      fullAudioRef.current?.pause()
      setFullPlaying(false)
    }
  }, [pausePromo, fullMuted, useSeparateFullAudio, syncFullExternalAudio])

  const togglePromoPlay = useCallback(() => {
    const video = promoVideoRef.current
    if (!video) return
    if (video.paused) {
      pauseFull()
      video.muted = useSeparatePromoAudio ? true : promoMuted
      syncPromoExternalAudio(video.currentTime, true)
      void video
        .play()
        .then(() => {
          setPromoPlaying(true)
          syncPromoExternalAudio(video.currentTime, true)
        })
        .catch(() => {
          video.muted = true
          if (!useSeparatePromoAudio) setPromoMuted(true)
          void video.play().then(() => setPromoPlaying(true)).catch(() => undefined)
        })
    } else {
      video.pause()
      promoAudioRef.current?.pause()
      setPromoPlaying(false)
    }
  }, [pauseFull, promoMuted, useSeparatePromoAudio, syncPromoExternalAudio])

  const handleStepChapter = useCallback(
    (delta: -1 | 1) => {
      const nextIdx = Math.max(
        0,
        Math.min(timeline.chapters.length - 1, activeChapterIndex + delta)
      )
      const target = timeline.chapters[nextIdx]
      if (target) seekFullTo(target.startSec, true)
    },
    [timeline.chapters, activeChapterIndex, seekFullTo]
  )

  const toggleFullFullscreen = useCallback(async () => {
    const video = fullVideoRef.current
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

  const openPromoFullscreen = useCallback(() => {
    const video = promoVideoRef.current
    if (!video) return
    if (isCoarsePointer()) {
      enterPhoneVideoFullscreen(video)
      return
    }
    void video.requestFullscreen?.().catch(() => {
      enterPhoneVideoFullscreen(video)
    })
  }, [])

  const isAvatarClip =
    activeClip?.kind === 'avatar' || activeClip?.kind === 'promo-avatar'
  const isPromoMidRollClip =
    activeClip?.kind === 'promo-avatar' || activeClip?.kind === 'promo-broll'

  return (
    <div
      data-testid="founder-avatar-podcast-theater"
      data-context={context}
      className="mt-6 overflow-hidden rounded-2xl border border-cyan-500/30 bg-slate-950/90 shadow-2xl shadow-black/50"
    >
      {/* Top Proof Banner Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 bg-gradient-to-r from-slate-900/95 via-slate-900/90 to-indigo-950/40 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden />
            <span>{tr('badge', fb.badge)}</span>
          </span>
          <span className="text-xs font-semibold text-white sm:text-sm">
            {tr('episodeHeader', fb.episodeHeader)}
          </span>
          <span className="hidden rounded-md border border-slate-700/80 bg-slate-950/80 px-2 py-0.5 font-mono text-[11px] text-cyan-200 sm:inline-block">
            {formatPodcastTimestamp(totalDurationSec)} · {timeline.stats.totalClips} × 10s
          </span>
          {hasMultiLanguage ? (
            <span
              data-testid="podcast-multilanguage-badge"
              className="hidden items-center gap-1 rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-semibold text-cyan-200 md:inline-flex"
            >
              <Globe className="h-3 w-3 shrink-0 text-cyan-300" aria-hidden />
              <span>
                {tr('multiLanguageBadge', fb.multiLanguageBadge, {
                  count: availableLocales.length,
                })}
              </span>
            </span>
          ) : null}
        </div>

        <a
          href={youtubeFullHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-100 transition hover:border-rose-400/60 hover:bg-rose-500/25 hover:text-white"
        >
          <Youtube className="h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden />
          <span>{tr('youtubeCta', fb.youtubeCta)}</span>
          <ExternalLink className="h-3 w-3 shrink-0 opacity-75" aria-hidden />
        </a>
      </div>

      {/* Mobile-Only Format Switcher (< lg): Defaults to 50s Vertical Promo for Instant Portrait Hook */}
      <div
        role="tablist"
        aria-label={tr('formatSwitcherAria', fb.formatSwitcherAria)}
        className="grid grid-cols-2 gap-2 border-b border-slate-800/80 bg-slate-900/70 p-2.5 lg:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobileView === 'promo'}
          onClick={() => {
            pauseFull()
            setMobileView('promo')
          }}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer',
            mobileView === 'promo'
              ? 'border-cyan-400/70 bg-cyan-500/20 text-white shadow-sm'
              : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200'
          )}
        >
          <Smartphone className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden />
          <span>{tr('mobilePromoTab', fb.mobilePromoTab)}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileView === 'full'}
          onClick={() => {
            pausePromo()
            setMobileView('full')
          }}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer',
            mobileView === 'full'
              ? 'border-emerald-400/70 bg-emerald-500/20 text-white shadow-sm'
              : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200'
          )}
        >
          <Clapperboard className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden />
          <span>
            {tr('mobileFullTab', fb.mobileFullTab, {
              duration: formatPodcastTimestamp(totalDurationSec),
            })}
          </span>
        </button>
      </div>

      {/* Main Responsive Split: Left 8 Cols (16:9 Full Episode) + Right 4 Cols (9:16 Promo / Chapters Rail) */}
      <div className="grid grid-cols-1 gap-5 p-4 sm:p-5 lg:grid-cols-12">
        {/* LEFT STAGE: 16:9 Full Episode Player + Segmented Scrubber + Curated Proof Jumps */}
        <div
          className={cn(
            'lg:col-span-8 flex flex-col gap-3',
            mobileView === 'full' ? 'flex' : 'hidden lg:flex'
          )}
        >
          <div
            ref={stageRef}
            className="overflow-hidden rounded-xl border border-slate-800 bg-black shadow-xl"
          >
            {/* 16:9 Video Canvas */}
            <div className="relative aspect-video w-full bg-slate-950">
              <video
                ref={fullVideoRef}
                poster={fullPosterUrl || undefined}
                playsInline
                preload="metadata"
                crossOrigin="anonymous"
                controlsList="nodownload"
                onClick={toggleFullPlay}
                onContextMenu={(e) => e.preventDefault()}
                onTimeUpdate={(e) => {
                  const tNow = e.currentTarget.currentTime
                  setCurrentSec(tNow)
                  if (useSeparateFullAudio && fullAudioRef.current && !e.currentTarget.paused) {
                    if (Math.abs(fullAudioRef.current.currentTime - tNow) > 0.35) {
                      try {
                        fullAudioRef.current.currentTime = tNow
                      } catch {
                        // Ignore seek race
                      }
                    }
                  }
                  if (totalDurationSec > 0) {
                    const pct = (tNow / totalDurationSec) * 100
                    for (const milestone of [25, 50, 75] as const) {
                      const key = `avatar-podcast-full:${audioLocale}:${milestone}`
                      if (pct >= milestone && !reportedMilestonesRef.current.has(key)) {
                        reportedMilestonesRef.current.add(key)
                        emitWalkthroughTelemetry({
                          trackId: 'avatar-podcast-full',
                          chapterId: activeChapter?.id,
                          audioLocale,
                          milestonePct: milestone,
                        })
                      }
                    }
                  }
                }}
                onPlay={() => {
                  pausePromo()
                  setFullPlaying(true)
                  if (fullVideoRef.current) {
                    syncFullExternalAudio(fullVideoRef.current.currentTime, true)
                  }
                  const startKey = `avatar-podcast-full:${audioLocale}:0`
                  if (!reportedMilestonesRef.current.has(startKey)) {
                    reportedMilestonesRef.current.add(startKey)
                    emitWalkthroughTelemetry({
                      trackId: 'avatar-podcast-full',
                      chapterId: activeChapter?.id,
                      audioLocale,
                      milestonePct: 0,
                    })
                  }
                }}
                onPause={() => {
                  setFullPlaying(false)
                  fullAudioRef.current?.pause()
                }}
                onEnded={() => {
                  setFullPlaying(false)
                  fullAudioRef.current?.pause()
                  const endKey = `avatar-podcast-full:${audioLocale}:100`
                  if (!reportedMilestonesRef.current.has(endKey)) {
                    reportedMilestonesRef.current.add(endKey)
                    emitWalkthroughTelemetry({
                      trackId: 'avatar-podcast-full',
                      chapterId: activeChapter?.id,
                      audioLocale,
                      milestonePct: 100,
                    })
                  }
                }}
                className="h-full w-full cursor-pointer object-contain"
                aria-label={`${FOUNDER_PODCAST_META.seriesName}: ${FOUNDER_PODCAST_META.episodeTitle}`}
              >
                {fullWebmUrl ? <source src={fullWebmUrl} type="video/webm" /> : null}
                <source src={fullMp4Url} type="video/mp4" />
                {TRAILER_DUB_LOCALE_IDS.map((loc) =>
                  fullCaptionVttUrls[loc] ? (
                    <track
                      key={`full-vtt-${loc}`}
                      kind="subtitles"
                      src={fullCaptionVttUrls[loc]}
                      srcLang={loc}
                      label={WALKTHROUGH_LOCALE_META[loc].nativeLabel}
                      default={captionsEnabled && loc === audioLocale}
                    />
                  ) : null
                )}
              </video>

              {/* Synced Alternate-Language Audio Element for 15:00 Full Episode (EN uses native track) */}
              <audio
                ref={fullAudioRef}
                preload="none"
                crossOrigin="anonymous"
                className="hidden"
              />

              {/* Center Play CTA Overlay when Paused */}
              {!fullPlaying ? (
                <button
                  type="button"
                  onClick={toggleFullPlay}
                  aria-label={tr('playEpisodeAria', fb.playEpisodeAria)}
                  className="group absolute inset-0 z-10 flex flex-col items-center justify-center bg-gradient-to-t from-slate-950/75 via-slate-950/30 to-slate-950/35 transition-colors hover:bg-slate-950/20 cursor-pointer"
                >
                  <span className="flex h-16 w-16 sm:h-20 sm:w-20 items-center justify-center rounded-full border border-cyan-400/65 bg-slate-950/85 text-cyan-300 shadow-2xl shadow-cyan-950/80 backdrop-blur-md transition-transform group-hover:scale-105 group-hover:bg-cyan-400 group-hover:text-slate-950">
                    <Play className="ms-1 h-7 w-7 sm:h-9 sm:w-9 fill-current" aria-hidden />
                  </span>
                  <span className="mt-3 rounded-full border border-white/15 bg-slate-950/85 px-4 py-1.5 text-xs font-semibold text-white backdrop-blur-md">
                    {tr('playFullCta', fb.playFullCta, {
                      duration: formatPodcastTimestamp(totalDurationSec),
                    })}
                  </span>
                  <span className="mt-1.5 text-[11px] font-medium text-slate-300 drop-shadow">
                    {tr('hostCaption', fb.hostCaption)}
                  </span>
                </button>
              ) : null}

              {/* Real-Time 10-Second Beat X-Ray HUD Pill */}
              {activeClip ? (
                <div
                  data-testid="podcast-beat-xray-hud"
                  className={cn(
                    'pointer-events-none absolute start-3 top-3 z-20 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-2 rounded-lg border px-2.5 py-1 text-[11px] font-semibold backdrop-blur-md shadow-lg',
                    isPromoMidRollClip
                      ? 'border-amber-400/50 bg-slate-950/85 text-amber-200'
                      : isAvatarClip
                        ? 'border-emerald-400/50 bg-slate-950/85 text-emerald-200'
                        : 'border-cyan-400/50 bg-slate-950/85 text-cyan-200'
                  )}
                >
                  <span
                    className={cn(
                      'h-2 w-2 shrink-0 rounded-full',
                      isPromoMidRollClip
                        ? 'bg-amber-400 animate-pulse'
                        : isAvatarClip
                          ? 'bg-emerald-400 animate-pulse'
                          : 'bg-cyan-400'
                    )}
                    aria-hidden
                  />
                  <span className="font-mono text-[10px] text-slate-300 shrink-0">
                    {activeClip.clipLabel}/{timeline.stats.totalClips}
                  </span>
                  <span className="truncate">
                    {isAvatarClip
                      ? tr('xrayAvatarLabel', fb.xrayAvatarLabel)
                      : tr('xrayBrollLabel', fb.xrayBrollLabel)}
                  </span>
                </div>
              ) : null}
            </div>

            {/* Segmented Chapter Scrubber + Transport Controls */}
            <div className="border-t border-slate-800 bg-slate-950 px-3.5 pt-3 pb-2.5">
              <div
                className="flex h-3 w-full items-center gap-1"
                role="group"
                aria-label={tr('scrubberAria', fb.scrubberAria)}
              >
                {timeline.chapters.map((ch) => {
                  const widthPct = Math.max(3, (ch.durationSec / totalDurationSec) * 100)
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
                      onClick={() => seekFullTo(ch.startSec, true)}
                      style={{ width: `${widthPct}%` }}
                      title={`${formatPodcastTimestamp(ch.startSec)} — ${ch.title}`}
                      aria-label={`${formatPodcastTimestamp(ch.startSec)} — ${ch.title}`}
                      className={cn(
                        'relative h-2 overflow-hidden rounded-full transition-all hover:h-3 cursor-pointer',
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

              {/* Transport Bar */}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleFullPlay}
                    aria-label={fullPlaying ? 'Pause' : 'Play'}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-400 text-slate-950 transition hover:bg-cyan-300 cursor-pointer"
                  >
                    {fullPlaying ? (
                      <Pause className="h-4 w-4" aria-hidden />
                    ) : (
                      <Play className="ms-0.5 h-4 w-4 fill-current" aria-hidden />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStepChapter(-1)}
                    disabled={activeChapterIndex <= 0}
                    aria-label={tr('prevChapter', fb.prevChapter)}
                    title={tr('prevChapter', fb.prevChapter)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 transition hover:border-slate-700 hover:text-white disabled:opacity-35 cursor-pointer"
                  >
                    <SkipBack className="h-3.5 w-3.5" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStepChapter(1)}
                    disabled={activeChapterIndex >= timeline.chapters.length - 1}
                    aria-label={tr('nextChapter', fb.nextChapter)}
                    title={tr('nextChapter', fb.nextChapter)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 transition hover:border-slate-700 hover:text-white disabled:opacity-35 cursor-pointer"
                  >
                    <SkipForward className="h-3.5 w-3.5" aria-hidden />
                  </button>
                  <span className="ms-1.5 font-mono text-xs text-slate-300 tabular-nums">
                    {formatPodcastTimestamp(currentSec)}{' '}
                    <span className="text-slate-600">/</span>{' '}
                    {formatPodcastTimestamp(totalDurationSec)}
                  </span>
                  {activeChapter ? (
                    <span className="hidden ms-2 max-w-[240px] truncate text-xs font-medium text-slate-400 xl:inline-block">
                      · {activeChapter.shortLabel}
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFullMuted((m) => !m)}
                    aria-label={fullMuted ? 'Unmute' : 'Mute'}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 hover:text-white cursor-pointer"
                  >
                    {fullMuted ? (
                      <VolumeX className="h-4 w-4 text-rose-400" aria-hidden />
                    ) : (
                      <Volume2 className="h-4 w-4" aria-hidden />
                    )}
                  </button>
                  {hasAnyFullCaptions ? (
                    <button
                      type="button"
                      onClick={() => setCaptionsEnabled((v) => !v)}
                      aria-pressed={captionsEnabled}
                      aria-label={tr('toggleCaptions', fb.toggleCaptions)}
                      title={tr('toggleCaptions', fb.toggleCaptions)}
                      className={cn(
                        'inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition cursor-pointer',
                        captionsEnabled
                          ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-white'
                      )}
                    >
                      <Subtitles className="h-3.5 w-3.5" aria-hidden />
                      <span>CC</span>
                    </button>
                  ) : null}
                  {hasMultiLanguage ? (
                    <VideoGlobeLanguageSelector
                      activeLocale={audioLocale}
                      onSelectLocale={handleSelectAudioLocale}
                      availableLocales={availableLocales}
                      isLoading={fullAudioLoading}
                      variant="card"
                      align="end"
                    />
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void toggleFullFullscreen()}
                    aria-label={fullFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 hover:text-white cursor-pointer"
                  >
                    {fullFullscreen ? (
                      <Minimize className="h-4 w-4" aria-hidden />
                    ) : (
                      <Maximize className="h-4 w-4" aria-hidden />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* 5 Curated 1-Click Proof Jumps */}
          <div
            data-testid="podcast-proof-jumps"
            className="rounded-xl border border-slate-800/90 bg-slate-900/70 p-3"
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>{tr('proofJumpsHeading', fb.proofJumpsHeading)}</span>
              </span>
              <button
                type="button"
                onClick={() => setShowClipRecipe((prev) => !prev)}
                aria-expanded={showClipRecipe}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-cyan-200 cursor-pointer"
              >
                <span>
                  {showClipRecipe
                    ? tr('hideClipRecipe', fb.hideClipRecipe)
                    : tr('inspectClipRecipe', fb.inspectClipRecipe)}
                </span>
                {showClipRecipe ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                )}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {timeline.proofJumps.map((jump) => {
                const isSelected = activeClip?.id === jump.clipId
                const accent = ACCENT_STYLES[jump.accent]
                return (
                  <button
                    key={jump.id}
                    type="button"
                    title={jump.description}
                    onClick={() => seekFullTo(jump.startSec, true)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer',
                      isSelected
                        ? accent.pillActive
                        : 'border-slate-800 bg-slate-950/80 text-slate-200 hover:border-slate-600 hover:text-white'
                    )}
                  >
                    <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', accent.dot)} aria-hidden />
                    <span className="font-mono text-[10px] opacity-80">
                      {formatPodcastTimestamp(jump.startSec)}
                    </span>
                    <span>{jump.label}</span>
                  </button>
                )
              })}
            </div>

            {/* Expandable Active 10-Second Clip Prompt Recipe */}
            {showClipRecipe && activeClip ? (
              <div
                data-testid="podcast-active-clip-recipe"
                className="mt-3 rounded-lg border border-slate-800 bg-slate-950/90 p-3 text-xs space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-cyan-300">
                    {activeClip.clipLabel} · {formatPodcastTimestamp(activeClip.startSec)}–
                    {formatPodcastTimestamp(activeClip.endSec)}
                  </span>
                  <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                    {activeClip.musicCue}
                  </span>
                </div>
                <p className="text-slate-300 leading-relaxed">
                  <strong className="text-white">{tr('recipeVisualLabel', fb.recipeVisualLabel)}</strong>{' '}
                  {activeClip.visualCue}
                </p>
                <p className="italic text-slate-200 leading-relaxed">
                  “{activeClip.spokenText}”
                </p>
              </div>
            ) : null}
          </div>
        </div>

        {/* RIGHT COMPANION RAIL: 50s Vertical Promo (9:16) & Interactive Chapters List */}
        <div
          className={cn(
            'lg:col-span-4 flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/75',
            mobileView === 'promo' ? 'flex' : 'hidden lg:flex'
          )}
        >
          {/* Desktop Companion Tab Switcher (50s Vertical Promo | All Chapters) */}
          <div
            role="tablist"
            aria-label={tr('companionTabsAria', fb.companionTabsAria)}
            className="hidden lg:grid grid-cols-2 gap-1.5 border-b border-slate-800 bg-slate-950/70 p-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={railTab === 'promo'}
              onClick={() => setRailTab('promo')}
              className={cn(
                'inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer',
                railTab === 'promo'
                  ? 'border-cyan-400/60 bg-cyan-500/20 text-white'
                  : 'border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
              )}
            >
              <Smartphone className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden />
              <span>{tr('railPromoTab', fb.railPromoTab)}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={railTab === 'chapters'}
              onClick={() => setRailTab('chapters')}
              className={cn(
                'inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer',
                railTab === 'chapters'
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-white'
                  : 'border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
              )}
            >
              <Film className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden />
              <span>
                {tr('railChaptersTab', fb.railChaptersTab, {
                  count: timeline.stats.chapterCount,
                })}
              </span>
            </button>
          </div>

          {/* TAB 1: 50-Second Vertical Promo (9:16) — always shown on mobile when mobileView === 'promo' */}
          <div
            className={cn(
              'flex flex-1 flex-col items-center justify-between gap-3 p-4',
              railTab === 'promo' ? 'flex' : 'flex lg:hidden'
            )}
          >
            <div className="w-full text-center">
              <p className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                {tr('promoTitle', fb.promoTitle)}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                {tr('promoSubtitle', fb.promoSubtitle)}
              </p>
            </div>

            {/* Sleek 9:16 Smartphone-Framed Vertical Video Stage */}
            <div className="relative mx-auto w-full max-w-[235px] sm:max-w-[250px] overflow-hidden rounded-[22px] border-2 border-slate-700/80 bg-black shadow-2xl shadow-cyan-950/40">
              <div className="relative aspect-[9/16] w-full bg-slate-950">
                <video
                  key={hasMuxedLocalizedPromo ? `promo-${audioLocale}` : 'promo-master'}
                  ref={promoVideoRef}
                  poster={promoPosterUrl || undefined}
                  playsInline
                  preload="metadata"
                  crossOrigin="anonymous"
                  controlsList="nodownload"
                  onClick={togglePromoPlay}
                  onContextMenu={(e) => e.preventDefault()}
                  onLoadedMetadata={(e) => {
                    const resume = promoResumeRef.current
                    if (!resume) return
                    promoResumeRef.current = null
                    const vid = e.currentTarget
                    try {
                      vid.currentTime = Math.min(resume.timeSec, Math.max(0, promoDurationSec - 0.5))
                    } catch {
                      // Ignore seek race
                    }
                    vid.muted = useSeparatePromoAudio ? true : promoMuted
                    if (resume.shouldPlay) {
                      void vid
                        .play()
                        .then(() => {
                          setPromoPlaying(true)
                          syncPromoExternalAudio(vid.currentTime, true)
                        })
                        .catch(() => undefined)
                    }
                  }}
                  onTimeUpdate={(e) => {
                    const tNow = e.currentTarget.currentTime
                    setPromoCurrentSec(tNow)
                    if (useSeparatePromoAudio && promoAudioRef.current && !e.currentTarget.paused) {
                      if (Math.abs(promoAudioRef.current.currentTime - tNow) > 0.35) {
                        try {
                          promoAudioRef.current.currentTime = tNow
                        } catch {
                          // Ignore seek race
                        }
                      }
                    }
                    if (promoDurationSec > 0) {
                      const pct = (tNow / promoDurationSec) * 100
                      for (const milestone of [25, 50, 75] as const) {
                        const key = `avatar-podcast-promo:${audioLocale}:${milestone}`
                        if (pct >= milestone && !reportedMilestonesRef.current.has(key)) {
                          reportedMilestonesRef.current.add(key)
                          emitWalkthroughTelemetry({
                            trackId: 'avatar-podcast-promo',
                            chapterId: 'vertical-promo-50s',
                            audioLocale,
                            milestonePct: milestone,
                          })
                        }
                      }
                    }
                  }}
                  onPlay={() => {
                    pauseFull()
                    setPromoPlaying(true)
                    if (promoVideoRef.current) {
                      syncPromoExternalAudio(promoVideoRef.current.currentTime, true)
                    }
                    const startKey = `avatar-podcast-promo:${audioLocale}:0`
                    if (!reportedMilestonesRef.current.has(startKey)) {
                      reportedMilestonesRef.current.add(startKey)
                      emitWalkthroughTelemetry({
                        trackId: 'avatar-podcast-promo',
                        chapterId: 'vertical-promo-50s',
                        audioLocale,
                        milestonePct: 0,
                      })
                    }
                  }}
                  onPause={() => {
                    setPromoPlaying(false)
                    promoAudioRef.current?.pause()
                  }}
                  onEnded={() => {
                    setPromoPlaying(false)
                    promoAudioRef.current?.pause()
                    const endKey = `avatar-podcast-promo:${audioLocale}:100`
                    if (!reportedMilestonesRef.current.has(endKey)) {
                      reportedMilestonesRef.current.add(endKey)
                      emitWalkthroughTelemetry({
                        trackId: 'avatar-podcast-promo',
                        chapterId: 'vertical-promo-50s',
                        audioLocale,
                        milestonePct: 100,
                      })
                    }
                  }}
                  className="h-full w-full cursor-pointer object-cover"
                  aria-label={tr('promoVideoAria', fb.promoVideoAria)}
                >
                  {promoWebmUrl ? <source src={promoWebmUrl} type="video/webm" /> : null}
                  <source src={promoMp4Url} type="video/mp4" />
                  {TRAILER_DUB_LOCALE_IDS.map((loc) =>
                    promoCaptionVttUrls[loc] ? (
                      <track
                        key={`promo-vtt-${loc}`}
                        kind="subtitles"
                        src={promoCaptionVttUrls[loc]}
                        srcLang={loc}
                        label={WALKTHROUGH_LOCALE_META[loc].nativeLabel}
                        default={false}
                      />
                    ) : null
                  )}
                </video>

                {/* Fallback Synced Alternate-Language Audio Element for 50s Promo */}
                <audio
                  ref={promoAudioRef}
                  preload="none"
                  crossOrigin="anonymous"
                  className="hidden"
                />

                {/* Top 9:16 Badge */}
                <span className="pointer-events-none absolute start-2.5 top-2.5 z-20 rounded-full border border-white/15 bg-black/70 px-2 py-0.5 font-mono text-[10px] font-bold text-cyan-200 backdrop-blur-sm">
                  9:16 · {formatPodcastTimestamp(promoDurationSec)}
                </span>

                {/* Top-Right Globe Language Switcher for 50s Vertical Promo */}
                {hasMultiLanguage ? (
                  <div className="absolute end-2 top-2 z-20">
                    <VideoGlobeLanguageSelector
                      activeLocale={audioLocale}
                      onSelectLocale={handleSelectAudioLocale}
                      availableLocales={availableLocales}
                      variant="card"
                      align="end"
                    />
                  </div>
                ) : null}

                {/* Center Play Overlay when Paused */}
                {!promoPlaying ? (
                  <button
                    type="button"
                    onClick={togglePromoPlay}
                    aria-label={tr('playPromoAria', fb.playPromoAria)}
                    className="group absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950/35 transition hover:bg-slate-950/20 cursor-pointer"
                  >
                    <span className="flex h-14 w-14 items-center justify-center rounded-full border border-cyan-400/70 bg-slate-950/85 text-cyan-300 shadow-xl backdrop-blur-md transition-transform group-hover:scale-105 group-hover:bg-cyan-400 group-hover:text-slate-950">
                      <Play className="ms-0.5 h-6 w-6 fill-current" aria-hidden />
                    </span>
                    <span className="mt-2 rounded-full border border-white/15 bg-black/75 px-3 py-1 text-[11px] font-semibold text-white">
                      {tr('playPromoCta', fb.playPromoCta)}
                    </span>
                  </button>
                ) : null}

                {/* Compact Bottom Controls Bar */}
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-2.5 pb-2.5 pt-6">
                  <button
                    type="button"
                    onClick={togglePromoPlay}
                    aria-label={promoPlaying ? 'Pause promo' : 'Play promo'}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-white hover:bg-cyan-400 hover:text-slate-950 cursor-pointer"
                  >
                    {promoPlaying ? (
                      <Pause className="h-3.5 w-3.5" aria-hidden />
                    ) : (
                      <Play className="ms-0.5 h-3.5 w-3.5 fill-current" aria-hidden />
                    )}
                  </button>
                  <span className="font-mono text-[10px] text-slate-200 tabular-nums">
                    {formatPodcastTimestamp(promoCurrentSec)} /{' '}
                    {formatPodcastTimestamp(promoDurationSec)}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPromoMuted((m) => !m)}
                      aria-label={promoMuted ? 'Unmute promo' : 'Mute promo'}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
                    >
                      {promoMuted ? (
                        <VolumeX className="h-3.5 w-3.5 text-rose-300" aria-hidden />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" aria-hidden />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={openPromoFullscreen}
                      aria-label="Fullscreen vertical promo"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
                    >
                      <Maximize className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Action Buttons Below Promo */}
            <div className="flex w-full flex-col gap-2">
              <button
                type="button"
                onClick={() => seekFullTo(0, true)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-500/25 hover:text-white cursor-pointer"
              >
                <Clapperboard className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden />
                <span>
                  {tr('switchToFullCta', fb.switchToFullCta, {
                    duration: formatPodcastTimestamp(totalDurationSec),
                  })}
                </span>
              </button>
              <a
                href={youtubeShortHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/75 px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-rose-400/50 hover:text-white"
              >
                <Youtube className="h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden />
                <span>{tr('youtubeShortsCta', fb.youtubeShortsCta)}</span>
              </a>
            </div>
          </div>

          {/* TAB 2: Interactive Chapters Rail (Desktop toggle) */}
          <div
            className={cn(
              'hidden flex-1 flex-col overflow-hidden',
              railTab === 'chapters' ? 'lg:flex' : 'lg:hidden'
            )}
          >
            <div className="custom-scrollbar max-h-[520px] flex-1 space-y-1.5 overflow-y-auto p-3">
              {timeline.chapters.map((ch) => {
                const isActive = ch.id === activeChapter?.id
                const accent = ACCENT_STYLES[ch.accent]
                const pct = isActive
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
                    onClick={() => seekFullTo(ch.startSec, true)}
                    className={cn(
                      'w-full rounded-xl border p-2.5 text-start transition cursor-pointer',
                      isActive
                        ? 'border-cyan-500/50 bg-slate-800/90 shadow-md'
                        : 'border-slate-800/80 bg-slate-950/65 hover:border-slate-700 hover:bg-slate-800/45'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className={cn('h-2 w-2 shrink-0 rounded-full', accent.dot)} aria-hidden />
                        <span className="font-mono text-[11px] font-semibold text-slate-400">
                          {formatPodcastTimestamp(ch.startSec)}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-slate-500">
                        {ch.avatarClipCount} Av · {ch.brollClipCount} B-Roll
                      </span>
                    </div>
                    <p
                      className={cn(
                        'mt-1 text-xs font-semibold leading-snug',
                        isActive ? 'text-white' : 'text-slate-200'
                      )}
                    >
                      {ch.title}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-400">{ch.subtitle}</p>
                    {isActive ? (
                      <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-950">
                        <div
                          className={cn('h-full rounded-full transition-all', accent.barFill)}
                          style={{ width: `${pct}%` }}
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

      {/* Bottom Production Architecture Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/90 bg-slate-900/60 px-4 py-2.5 text-[11px] text-slate-300 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
            <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
              {tr('statAvatarCuts', fb.statAvatarCuts, {
                count: timeline.stats.avatarClips,
              })}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-300">
            <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
              {tr('statBrollCuts', fb.statBrollCuts, {
                count: timeline.stats.brollClips,
              })}
            </span>
          </span>
          <span className="hidden text-slate-400 md:inline">
            {tr('statMusicBed', fb.statMusicBed)}
          </span>
        </div>
        <span className="font-mono text-[10px] text-slate-400">
          {tr('formatDeliveryNote', fb.formatDeliveryNote)}
        </span>
      </div>
    </div>
  )
}
