'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Film,
  Maximize,
  Minimize,
  MonitorPlay,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  LIVE_DEMO_DUB_LOCALE_IDS,
  LIVE_FEATURE_DEMOS,
  getLiveDemoAudioMixPath,
  getLiveDemoLocalizedAudioMixPath,
  getLiveDemoMp4Path,
  getLiveDemoPosterPath,
  getLiveDemoWebmPath,
  resolveLiveDemoDubLocale,
  type LiveDemoDubLocaleId,
  type LiveFeatureDemoChapter,
  type LiveFeatureDemoId,
} from '@/config/landing/liveFeatureDemos'
import { LIVE_FEATURE_DEMOS_MANIFEST } from '@/config/landing/liveFeatureDemosManifest'
import { VideoGlobeLanguageSelector } from '@/components/landing/VideoGlobeLanguageSelector'
import {
  getKeyFeatureScreenshot,
  keyFeatureScreenshotSrcForLocale,
} from '@/config/landing/keyFeatureScreenshots'
import {
  enterPhoneVideoFullscreen,
  isCoarsePointer,
  isNativeVideoFullscreen,
} from '@/lib/landing/phoneVideoFullscreen'

function formatTimeSec(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec))
  const m = Math.floor(clamped / 60)
  const s = clamped % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export interface LiveFeatureDemosShowcaseProps {
  locale?: string
  onExploreCapability?: (featureIcon: string) => void
}

export function LiveFeatureDemosShowcase({
  locale = 'en',
  onExploreCapability,
}: LiveFeatureDemosShowcaseProps) {
  const [selectedId, setSelectedId] = useState<LiveFeatureDemoId>(LIVE_FEATURE_DEMOS[0].id)
  const [audioLocale, setAudioLocale] = useState<LiveDemoDubLocaleId>(() =>
    resolveLiveDemoDubLocale(locale)
  )
  const [isPlaying, setIsPlaying] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [currentSec, setCurrentSec] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [videoFailed, setVideoFailed] = useState(false)

  const stageRef = useRef<HTMLDivElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    setAudioLocale(resolveLiveDemoDubLocale(locale))
  }, [locale])

  const selected: LiveFeatureDemoChapter = useMemo(
    () => LIVE_FEATURE_DEMOS.find((c) => c.id === selectedId) ?? LIVE_FEATURE_DEMOS[0],
    [selectedId]
  )

  const mediaStatus = LIVE_FEATURE_DEMOS_MANIFEST[selected.id]
  const hasRealVideo = Boolean(mediaStatus?.hasVideo) && !videoFailed
  const hasMultilingualDubs = Boolean(mediaStatus?.hasMultilingualDubs)
  const useSeparateDubAudio = hasRealVideo && hasMultilingualDubs && audioLocale !== 'en'
  const hasAudioPreview = !hasRealVideo && Boolean(mediaStatus?.hasAudioMix)
  const durationSec =
    (hasMultilingualDubs ? mediaStatus?.localeDurationsSec?.[audioLocale] : undefined) ||
    mediaStatus?.localeDurationsSec?.en ||
    mediaStatus?.durationSec ||
    selected.targetDurationSec

  const fallbackScreenshot = useMemo(() => {
    const shot = getKeyFeatureScreenshot(selected.relatedFeatureIcon)
    return shot ? keyFeatureScreenshotSrcForLocale(shot, locale, true) : ''
  }, [selected.relatedFeatureIcon, locale])

  // Active cue based on current playback time
  const activeCueIndex = useMemo(() => {
    let idx = 0
    for (let i = 0; i < selected.cues.length; i++) {
      if (currentSec >= selected.cues[i].atSec - 0.35) {
        idx = i
      }
    }
    return idx
  }, [selected.cues, currentSec])

  // Reset playback state when switching chapters
  useEffect(() => {
    setCurrentSec(0)
    setVideoFailed(false)
    if (videoRef.current) {
      videoRef.current.pause()
      try {
        videoRef.current.currentTime = 0
      } catch {
        // Ignore before metadata
      }
    }
    if (audioRef.current) {
      audioRef.current.pause()
      try {
        audioRef.current.currentTime = 0
      } catch {
        // Ignore before metadata
      }
    }
    setIsPlaying(false)
  }, [selected.id])

  // Sync mute state (mute video track whenever a separate localized dub audio track is active)
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = useSeparateDubAudio ? true : isMuted
    }
    if (audioRef.current) {
      audioRef.current.muted = isMuted
    }
  }, [isMuted, selected.id, hasRealVideo, useSeparateDubAudio])

  // Track fullscreen changes
  useEffect(() => {
    if (typeof document === 'undefined') return
    const vid = videoRef.current
    const onFs = () => {
      setIsFullscreen(
        document.fullscreenElement === stageRef.current ||
          document.fullscreenElement === vid ||
          (vid ? isNativeVideoFullscreen(vid) : false)
      )
    }
    document.addEventListener('fullscreenchange', onFs)
    vid?.addEventListener('webkitbeginfullscreen', onFs)
    vid?.addEventListener('webkitendfullscreen', onFs)
    return () => {
      document.removeEventListener('fullscreenchange', onFs)
      vid?.removeEventListener('webkitbeginfullscreen', onFs)
      vid?.removeEventListener('webkitendfullscreen', onFs)
    }
  }, [hasRealVideo, selected.id])

  const handleSelectAudioLocale = useCallback(
    (nextLocale: LiveDemoDubLocaleId) => {
      if (nextLocale === audioLocale) return
      const wasPlaying = isPlaying
      const resumeAt = Math.max(0, currentSec)
      if (videoRef.current) videoRef.current.pause()
      if (audioRef.current) audioRef.current.pause()
      setAudioLocale(nextLocale)

      if (wasPlaying) {
        window.setTimeout(() => {
          const vid = videoRef.current
          const aud = audioRef.current
          const nextUsesDub = hasRealVideo && hasMultilingualDubs && nextLocale !== 'en'
          if (vid) {
            vid.muted = nextUsesDub ? true : isMuted
            try {
              vid.currentTime = Math.min(resumeAt, Number.isFinite(vid.duration) ? vid.duration : resumeAt)
            } catch {
              // Ignore
            }
            void vid.play().catch(() => undefined)
          }
          if (nextUsesDub && aud) {
            aud.muted = isMuted
            try {
              aud.currentTime = resumeAt
            } catch {
              // Ignore
            }
            void aud.play().catch(() => undefined)
          }
          setIsPlaying(true)
        }, 60)
      }
    },
    [audioLocale, isPlaying, currentSec, hasRealVideo, hasMultilingualDubs, isMuted]
  )

  const togglePlay = useCallback(() => {
    const vid = hasRealVideo ? videoRef.current : null
    const aud = useSeparateDubAudio || hasAudioPreview ? audioRef.current : null
    const primary = useSeparateDubAudio ? aud : vid ?? aud
    if (!primary) return

    if (primary.paused) {
      // Restart from 0 if already finished at active locale's duration
      if (currentSec >= durationSec - 0.35) {
        try {
          if (vid) vid.currentTime = 0
          if (aud) aud.currentTime = 0
        } catch {
          // Ignore
        }
        setCurrentSec(0)
      }
      if (vid) {
        vid.muted = useSeparateDubAudio ? true : isMuted
        const p = vid.play()
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            vid.muted = true
            if (!useSeparateDubAudio) setIsMuted(true)
            void vid.play().catch(() => undefined)
          })
        }
      }
      if (aud) {
        aud.muted = isMuted
        if (vid && Math.abs(aud.currentTime - vid.currentTime) > 0.3) {
          try {
            aud.currentTime = vid.currentTime
          } catch {
            // Ignore
          }
        }
        const p = aud.play()
        if (p && typeof p.catch === 'function') {
          p.catch(() => undefined)
        }
      }
      setIsPlaying(true)
    } else {
      vid?.pause()
      aud?.pause()
      setIsPlaying(false)
    }
  }, [hasRealVideo, hasAudioPreview, useSeparateDubAudio, isMuted, currentSec, durationSec])

  const restartPlayback = useCallback(() => {
    const vid = hasRealVideo ? videoRef.current : null
    const aud = useSeparateDubAudio || hasAudioPreview ? audioRef.current : null
    if (!vid && !aud) return
    try {
      if (vid) vid.currentTime = 0
      if (aud) aud.currentTime = 0
    } catch {
      // Ignore
    }
    setCurrentSec(0)
    if (vid) {
      vid.muted = useSeparateDubAudio ? true : isMuted
      void vid.play().catch(() => undefined)
    }
    if (aud) {
      aud.muted = isMuted
      void aud.play().catch(() => undefined)
    }
    setIsPlaying(true)
  }, [hasRealVideo, hasAudioPreview, useSeparateDubAudio, isMuted])

  const seekToSec = useCallback(
    (targetSec: number) => {
      const clamped = Math.max(0, Math.min(durationSec, targetSec))
      setCurrentSec(clamped)
      const vid = hasRealVideo ? videoRef.current : null
      const aud = useSeparateDubAudio || hasAudioPreview ? audioRef.current : null
      try {
        if (vid) vid.currentTime = Math.min(clamped, Number.isFinite(vid.duration) ? vid.duration : clamped)
        if (aud) aud.currentTime = clamped
      } catch {
        // Ignore before metadata
      }
      if (vid && vid.paused) {
        vid.muted = useSeparateDubAudio ? true : isMuted
        void vid.play().catch(() => undefined)
      }
      if (aud && aud.paused) {
        aud.muted = isMuted
        void aud.play().catch(() => undefined)
      }
      setIsPlaying(true)
    },
    [durationSec, hasRealVideo, hasAudioPreview, useSeparateDubAudio, isMuted]
  )

  const toggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return
    if (isFullscreen) {
      void document.exitFullscreen?.().catch(() => undefined)
      return
    }
    const vid = videoRef.current
    if (vid && isCoarsePointer()) {
      void enterPhoneVideoFullscreen(vid)
      return
    }
    const el = stageRef.current as (HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void
    }) | null
    if (el?.requestFullscreen) {
      void el.requestFullscreen().catch(() => undefined)
    } else if (el?.webkitRequestFullscreen) {
      void el.webkitRequestFullscreen()
    }
  }, [isFullscreen])

  const progressPct = durationSec > 0 ? Math.min(100, (currentSec / durationSec) * 100) : 0
  const readyVideoCount = LIVE_FEATURE_DEMOS.filter(
    (d) => LIVE_FEATURE_DEMOS_MANIFEST[d.id]?.hasVideo
  ).length

  return (
    <div className="space-y-5">
      {/* Context Lead */}
      <div className="flex flex-col gap-2 border-l-2 border-emerald-400/70 pl-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-white sm:text-lg">
              Unedited In-App Walkthroughs — Real SceneFlow Studio UI
            </h3>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
              <MonitorPlay className="h-3 w-3" aria-hidden />
              {readyVideoCount > 0
                ? `${readyVideoCount}/${LIVE_FEATURE_DEMOS.length} Live Captures`
                : `${LIVE_FEATURE_DEMOS.length} Real-App Walkthroughs`}
            </span>
          </div>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-gray-400 sm:text-sm">
            No concept mockups or simulated slides. Watch the live production workspace run end to end—from Multi-Season Series Bibles and Blueprint Lock through Continuity Library, Beat-First Directing, Clips &amp; FlowDirector, Mixer &amp; Multi-Language Dubs, Producer Hub &amp; Client Ops, Studio Academy, and our 14-Language Native Studio UI.
          </p>
        </div>
      </div>

      {/* Master-Detail Proof Stage */}
      <div
        id="key-features-feature-stage"
        className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)] lg:gap-8"
      >
        {/* Left: 6 Walkthrough Chapters */}
        <div className="flex flex-col gap-2" role="tablist" aria-label="Live app walkthrough chapters">
          {LIVE_FEATURE_DEMOS.map((chapter) => {
            const isSelected = chapter.id === selected.id
            const status = LIVE_FEATURE_DEMOS_MANIFEST[chapter.id]
            return (
              <button
                key={chapter.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedId(chapter.id)}
                className={cn(
                  'group flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-all cursor-pointer',
                  isSelected
                    ? 'border-emerald-400/50 bg-slate-800/95 text-white shadow-lg shadow-black/30'
                    : 'border-slate-800/70 bg-slate-900/45 text-gray-300 hover:border-slate-700 hover:bg-slate-800/60 hover:text-white'
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-xs font-bold text-white shadow-sm',
                    chapter.gradient
                  )}
                >
                  {chapter.order}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {chapter.roomLabel}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400">
                      <Clock className="h-2.5 w-2.5" aria-hidden />
                      {formatTimeSec(status?.durationSec || chapter.targetDurationSec)}
                    </span>
                    {status?.hasVideo ? (
                      <span className="ml-auto inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-emerald-300 border border-emerald-500/30">
                        Live Capture
                      </span>
                    ) : status?.hasAudioMix ? (
                      <span className="ml-auto inline-flex items-center gap-1 rounded bg-cyan-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-cyan-300 border border-cyan-500/30">
                        Audio Ready
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-sm font-semibold leading-snug text-white">
                    {chapter.title}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-400">
                    {chapter.badge}
                  </p>
                </div>
                <ChevronRight
                  className={cn(
                    'mt-1 h-4 w-4 shrink-0 transition-transform',
                    isSelected
                      ? 'translate-x-0.5 text-emerald-300'
                      : 'text-slate-600 group-hover:text-slate-400'
                  )}
                  aria-hidden
                />
              </button>
            )
          })}
        </div>

        {/* Right: Cinema Proof Player + Clickable Timestamped Proof Checklist */}
        <div className="lg:sticky lg:top-24 w-full min-w-0 rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4 shadow-2xl sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                    selected.accentClass
                  )}
                >
                  {selected.roomLabel} · {selected.badge}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                  <Film className="h-3.5 w-3.5 text-emerald-400" aria-hidden />
                  {hasRealVideo
                    ? 'Real Screen Capture · Unedited UI'
                    : hasAudioPreview
                      ? 'Studio Narration Ready · Real UI Preview'
                      : 'Live App Walkthrough'}
                </span>
              </div>
              <h4 className="mt-2 text-lg font-bold text-white sm:text-xl">
                {selected.title}
              </h4>
              <p className="mt-1 text-sm leading-relaxed text-gray-300">
                {selected.subtitle}
              </p>
            </div>
            {onExploreCapability && (
              <button
                type="button"
                onClick={() => onExploreCapability(selected.relatedFeatureIcon)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-emerald-400/50 hover:text-white transition-colors shrink-0 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" aria-hidden />
                Capability details
              </button>
            )}
          </div>

          {/* 16:9 Video / Preview Stage */}
          <div
            ref={stageRef}
            data-testid="feature-animatic-stage"
            className="relative mt-4 aspect-video w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-950 shadow-inner group"
          >
            {hasRealVideo ? (
              <>
                <video
                  key={selected.id}
                  ref={videoRef}
                  className="h-full w-full object-contain bg-black"
                  poster={mediaStatus?.hasPoster ? getLiveDemoPosterPath(selected.id) : fallbackScreenshot || undefined}
                  playsInline
                  preload="metadata"
                  muted={useSeparateDubAudio ? true : isMuted}
                  onTimeUpdate={(e) => {
                    if (useSeparateDubAudio) return
                    const t = e.currentTarget.currentTime
                    setCurrentSec(t)
                    // When baked-in English audio finishes before a longer dubbed tail, pause cleanly on the final UI frame
                    if (durationSec > 0 && t >= durationSec && durationSec < e.currentTarget.duration - 0.6) {
                      e.currentTarget.pause()
                      setIsPlaying(false)
                    }
                  }}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => {
                    if (!useSeparateDubAudio) setIsPlaying(false)
                  }}
                  onEnded={() => {
                    if (!useSeparateDubAudio) setIsPlaying(false)
                  }}
                  onError={() => setVideoFailed(true)}
                >
                  <source src={getLiveDemoWebmPath(selected.id)} type="video/webm" />
                  <source src={getLiveDemoMp4Path(selected.id)} type="video/mp4" />
                </video>
                {useSeparateDubAudio && (
                  <audio
                    key={`${selected.id}-${audioLocale}`}
                    ref={audioRef}
                    src={getLiveDemoLocalizedAudioMixPath(selected.id, audioLocale)}
                    preload="auto"
                    onTimeUpdate={(e) => {
                      const t = e.currentTarget.currentTime
                      setCurrentSec(t)
                      const vid = videoRef.current
                      if (vid && !vid.paused && Number.isFinite(vid.duration) && t < vid.duration - 0.25) {
                        if (Math.abs(vid.currentTime - t) > 0.45) {
                          try {
                            vid.currentTime = t
                          } catch {
                            // Ignore
                          }
                        }
                      }
                    }}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onEnded={() => {
                      videoRef.current?.pause()
                      setIsPlaying(false)
                    }}
                  />
                )}
              </>
            ) : (
              <>
                {fallbackScreenshot ? (
                  <img
                    src={fallbackScreenshot}
                    alt={`${selected.title} — real SceneFlow Studio interface`}
                    className="h-full w-full object-cover object-top"
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-slate-950 text-slate-500">
                    <MonitorPlay className="h-10 w-10" />
                  </div>
                )}
                {hasAudioPreview && (
                  <audio
                    key={selected.id}
                    ref={audioRef}
                    src={getLiveDemoAudioMixPath(selected.id)}
                    preload="metadata"
                    onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onEnded={() => setIsPlaying(false)}
                  />
                )}
              </>
            )}

            {/* Top-left authenticity badge */}
            <div className="pointer-events-none absolute top-3 left-3 z-10 flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/80 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
              <span
                className={cn(
                  'h-2 w-2 rounded-full',
                  hasRealVideo ? 'bg-emerald-400 animate-pulse' : 'bg-cyan-400'
                )}
              />
              <span>
                {hasRealVideo
                  ? 'Real App Capture · Unedited UI'
                  : hasAudioPreview
                    ? 'Studio Narrated Walkthrough'
                    : 'Real Studio Interface'}
              </span>
            </div>

            {/* Center Play Button Overlay when paused */}
            {!isPlaying && (hasRealVideo || hasAudioPreview) && (
              <button
                type="button"
                onClick={togglePlay}
                aria-label={hasRealVideo ? `Play ${selected.title}` : `Listen to ${selected.title} walkthrough`}
                className="absolute inset-0 z-10 flex items-center justify-center bg-black/30 transition-colors hover:bg-black/40 cursor-pointer"
              >
                <span className="flex items-center gap-2 rounded-full border border-emerald-400/50 bg-slate-950/90 px-5 py-3 text-sm font-semibold text-white shadow-xl backdrop-blur-md transition-transform group-hover:scale-105">
                  <Play className="h-5 w-5 fill-emerald-400 text-emerald-400" />
                  <span>
                    {hasRealVideo ? 'Watch Real Walkthrough' : 'Play Narrated Walkthrough'}
                  </span>
                  <span className="text-xs font-normal text-slate-400">
                    ({formatTimeSec(durationSec)})
                  </span>
                </span>
              </button>
            )}

            {/* Bottom Control Bar */}
            {(hasRealVideo || hasAudioPreview) && (
              <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-3 pt-6 pb-2.5">
                {/* Clickable progress bar */}
                <button
                  type="button"
                  aria-label="Seek walkthrough timeline"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect()
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
                    seekToSec(ratio * durationSec)
                  }}
                  className="mb-2 block h-1.5 w-full overflow-hidden rounded-full bg-white/20 cursor-pointer"
                >
                  <div
                    className={cn('h-full rounded-full bg-gradient-to-r transition-all', selected.gradient)}
                    style={{ width: `${progressPct}%` }}
                  />
                </button>

                <div className="flex items-center justify-between gap-2 text-xs text-white">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={togglePlay}
                      className="rounded-md p-1.5 hover:bg-white/15 transition-colors cursor-pointer"
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                    >
                      {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={restartPlayback}
                      className="rounded-md p-1.5 hover:bg-white/15 transition-colors cursor-pointer"
                      aria-label="Restart"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsMuted((m) => !m)}
                      className="rounded-md p-1.5 hover:bg-white/15 transition-colors cursor-pointer"
                      aria-label={isMuted ? 'Unmute' : 'Mute'}
                    >
                      {isMuted ? (
                        <VolumeX className="h-4 w-4 text-amber-300" />
                      ) : (
                        <Volume2 className="h-4 w-4 text-emerald-300" />
                      )}
                    </button>
                    <span className="ml-1 font-mono text-[11px] text-slate-300">
                      {formatTimeSec(currentSec)} / {formatTimeSec(durationSec)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {hasMultilingualDubs && (
                      <VideoGlobeLanguageSelector
                        activeLocale={audioLocale}
                        onSelectLocale={handleSelectAudioLocale}
                        availableLocales={LIVE_DEMO_DUB_LOCALE_IDS}
                        variant="card"
                        align="end"
                      />
                    )}
                    {hasRealVideo && (
                      <button
                        type="button"
                        onClick={toggleFullscreen}
                        className="rounded-md p-1.5 hover:bg-white/15 transition-colors cursor-pointer"
                        aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                      >
                        {isFullscreen ? (
                          <Minimize className="h-4 w-4" />
                        ) : (
                          <Maximize className="h-4 w-4" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Interactive Timestamped Proof Checklist */}
          <div className="mt-4">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Live UI Moments Shown in This Walkthrough (Click to Jump)
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {selected.cues.map((cue, idx) => {
                const isActiveCue = idx === activeCueIndex && (isPlaying || currentSec > 0)
                return (
                  <button
                    key={`${selected.id}-cue-${cue.atSec}`}
                    type="button"
                    onClick={() => seekToSec(cue.atSec)}
                    className={cn(
                      'flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition-all cursor-pointer',
                      isActiveCue
                        ? 'border-emerald-400/50 bg-emerald-500/10 text-white'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800/50'
                    )}
                  >
                    <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                      {formatTimeSec(cue.atSec)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1 text-xs font-semibold text-white">
                        <CheckCircle2
                          className={cn(
                            'h-3.5 w-3.5 shrink-0',
                            isActiveCue ? 'text-emerald-400' : 'text-slate-500'
                          )}
                          aria-hidden
                        />
                        <span className="truncate">{cue.label}</span>
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                        {cue.proofDetail}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
