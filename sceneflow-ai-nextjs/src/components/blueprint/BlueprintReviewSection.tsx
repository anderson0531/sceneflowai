'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Camera,
  ChevronDown,
  ChevronRight,
  Clock,
  Film,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Maximize2,
  Music,
  Pause,
  Play,
  Sparkles,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { DictationTextarea } from '@/components/ui/DictationTextarea'
import { getLocaleDirection } from '@/i18n/locale'
import {
  formatPortalCopy,
  getPortalLocaleLabel,
  getSpeechLangForPortalLocale,
  type ClientPortalLocale,
} from '@/lib/intake/clientPortalCopy'
import { getStoryboardPlayerCopy } from '@/lib/blueprint/storyboardPlayerCopy'
import { getBlueprintShareFieldCopy } from '@/lib/blueprint/blueprintShareFieldCopy'
import {
  BlueprintSectionAudioPlayer,
  type BlueprintSectionAudioPlayerStatus,
} from './BlueprintSectionAudioPlayer'
import {
  chipsForSection,
  applyChipToSection,
  type FeedbackChip,
} from '@/lib/blueprint/feedbackChips'
import type { BlueprintFixSection } from '@/lib/types/audienceResonance'
import type {
  BlueprintBeatAudioMap,
  BlueprintFeedbackSection,
  BlueprintSectionAudioEntry,
} from '@/lib/blueprint/shareTypes'
import { BLUEPRINT_REVIEW_SECTION_THEME } from '@/lib/blueprint/blueprintReviewTheme'
import { BlueprintCoreContent } from '@/components/blueprint/BlueprintCoreContent'
import { BlueprintFieldCard } from '@/components/blueprint/BlueprintFieldCard'
import { BlueprintProseText } from '@/components/blueprint/BlueprintProseText'
import {
  formatChapterNumber,
  stripLeadingChapterNumber,
} from '@/lib/blueprint/beatFormatting'
import { resolveBlueprintToneSummary } from '@/lib/blueprint/formatBlueprintTone'
import { resolveShareChapterMusicSource } from '@/lib/blueprint/chapterBackgroundMusic'
import { ChapterMusicPlayer } from '@/lib/blueprint/chapterMusicPlayer'
import { analyzeBeatEmotion } from '@/lib/blueprint/blueprintEmotionalDirection'
import { resolveBeatIllustrationUrl } from '@/lib/blueprint/mergeBeatIllustrations'
import { getKenBurnsMotionForChapter } from '@/lib/blueprint/storyboardPlayerHelpers'

interface NormalizedReviewBeat {
  title?: string
  eraOrAge?: string
  characters?: string[]
  synopsis?: string
  intent?: string
  impact?: string
  minutes?: number | string
  imageUrl?: string
  storyboardStillUrl?: string
  stillUrl?: string
  imageUrlsByLanguage?: Record<string, string>
  imageHasText?: boolean
  deliveryFormat?: string
  deliveryFormatHint?: string
  settingHint?: string
}

function normalizeBeats(variant: Record<string, unknown>): NormalizedReviewBeat[] {
  const beats = variant.beats as NormalizedReviewBeat[]
  if (Array.isArray(beats) && beats.length > 0) return beats
  const outline = variant.beat_outline as Array<{ beat_title?: string; beat_description?: string }>
  if (Array.isArray(outline)) {
    return outline.map((b) => ({ title: b.beat_title, synopsis: b.beat_description }))
  }
  return []
}

function normalizeCharacters(variant: Record<string, unknown>) {
  const rich = variant.character_descriptions as Array<{
    name?: string
    role?: string
    description?: string
    impact?: string
    externalGoal?: string
    internalNeed?: string
    referenceImage?: string
    imageUrl?: string
    needsClientPhoto?: boolean
  }>
  if (Array.isArray(rich) && rich.length > 0) return rich
  const simple = variant.characters as Array<{
    name?: string
    role?: string
    description?: string
    impact?: string
    needsClientPhoto?: boolean
  }>
  return Array.isArray(simple) ? simple : []
}

function IllustratedBeatsList({
  beats,
  variant,
  sourceTreatment,
  beatAudioMap,
  beatTranslationMap,
  chapterMusicUrl,
  chapterMusicMood,
  onOpenStoryboardPlayer,
  allowTts,
  audioGenerating = false,
  locale = 'en',
  reviewLanguage,
}: {
  beats: NormalizedReviewBeat[]
  variant: Record<string, unknown>
  sourceTreatment?: Record<string, unknown> | null
  beatAudioMap?: BlueprintBeatAudioMap
  beatTranslationMap?: Record<string, string>
  chapterMusicUrl?: string
  chapterMusicMood?: string
  onOpenStoryboardPlayer?: (startIndex: number, opts?: { fullscreen?: boolean }) => void
  allowTts?: boolean
  audioGenerating?: boolean
  locale?: ClientPortalLocale
  reviewLanguage?: string
}) {
  const [playingIdx, setPlayingIdx] = useState<number | null>(null)
  const [sequenceMode, setSequenceMode] = useState(false)
  const [musicEnabled, setMusicEnabled] = useState(true)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const musicPlayerRef = useRef<ChapterMusicPlayer | null>(null)
  const beatAudioMapRef = useRef<BlueprintBeatAudioMap | undefined>(beatAudioMap)
  const playingIdxRef = useRef<number | null>(null)
  const sequenceModeRef = useRef(false)
  const prevAudioSignatureRef = useRef<string>('')

  const musicSource = useMemo(
    () =>
      resolveShareChapterMusicSource({
        chapterMusicUrl,
        chapterMusicMood,
        treatment: sourceTreatment ?? variant,
      }),
    [chapterMusicUrl, chapterMusicMood, sourceTreatment, variant]
  )

  useEffect(() => {
    if (!musicPlayerRef.current) {
      musicPlayerRef.current = new ChapterMusicPlayer(musicSource)
    } else {
      musicPlayerRef.current.updateSource(musicSource)
    }
  }, [musicSource])

  useEffect(() => {
    musicPlayerRef.current?.setMuted(!musicEnabled)
  }, [musicEnabled])

  const playableIndices = beats
    .map((_, idx) => idx)
    .filter((idx) => Boolean(beatAudioMap?.[String(idx)]?.url))

  beatAudioMapRef.current = beatAudioMap
  playingIdxRef.current = playingIdx
  sequenceModeRef.current = sequenceMode

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.onended = null
      audioRef.current.onerror = null
      audioRef.current.ontimeupdate = null
      audioRef.current.pause()
      audioRef.current.currentTime = 0
      audioRef.current = null
    }
    musicPlayerRef.current?.fadeOutAndStop()
    setPlayingIdx(null)
    setSequenceMode(false)
  }

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current = null
      }
      musicPlayerRef.current?.dispose()
      musicPlayerRef.current = null
    }
  }, [])

  const playBeatAtIndex = (idx: number, autoAdvance: boolean) => {
    const activeMap = beatAudioMapRef.current
    const entry = activeMap?.[String(idx)]
    if (!entry?.url) return

    if (audioRef.current) {
      audioRef.current.onended = null
      audioRef.current.onerror = null
      audioRef.current.ontimeupdate = null
      audioRef.current.pause()
    }

    const el = new Audio(entry.url)
    audioRef.current = el
    setPlayingIdx(idx)
    setSequenceMode(autoAdvance)

    const beatDynamics = analyzeBeatEmotion(beats[idx], idx, beats.length, variant).musicDynamics

    if (!musicPlayerRef.current) {
      musicPlayerRef.current = new ChapterMusicPlayer(musicSource)
      musicPlayerRef.current.setMuted(!musicEnabled)
    }
    musicPlayerRef.current.setSceneDynamics(beatDynamics)
    musicPlayerRef.current.start(beatDynamics)

    document
      .getElementById(`share-beat-card-${idx}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })

    el.ontimeupdate = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        musicPlayerRef.current?.setChapterProgress(el.currentTime / el.duration)
      }
    }

    el.onended = () => {
      if (autoAdvance) {
        const latestMap = beatAudioMapRef.current
        const latestPlayable = beats
          .map((_, i) => i)
          .filter((i) => Boolean(latestMap?.[String(i)]?.url))
        const nextIdx = latestPlayable.find((candidate) => candidate > idx)
        if (nextIdx !== undefined) {
          playBeatAtIndex(nextIdx, true)
          return
        }
      }
      musicPlayerRef.current?.fadeOutAndStop()
      setPlayingIdx(null)
      setSequenceMode(false)
    }

    el.onerror = () => {
      musicPlayerRef.current?.fadeOutAndStop()
      setPlayingIdx(null)
      setSequenceMode(false)
    }

    void el.play().catch(() => {
      musicPlayerRef.current?.fadeOutAndStop()
      setPlayingIdx(null)
      setSequenceMode(false)
    })
  }

  // Keep chapter audio strictly synchronized when the viewer switches language
  const beatAudioSignature = useMemo(() => {
    const urls = beatAudioMap
      ? Object.entries(beatAudioMap)
          .sort(([a], [b]) => Number(a) - Number(b))
          .map(([k, v]) => `${k}:${v?.url || ''}`)
          .join('|')
      : ''
    return `${locale}::${urls}`
  }, [beatAudioMap, locale])

  useEffect(() => {
    if (!prevAudioSignatureRef.current) {
      prevAudioSignatureRef.current = beatAudioSignature
      return
    }
    if (prevAudioSignatureRef.current === beatAudioSignature) return
    prevAudioSignatureRef.current = beatAudioSignature

    const activeIdx = playingIdxRef.current
    if (activeIdx === null) return

    const newUrl = beatAudioMap?.[String(activeIdx)]?.url
    if (newUrl) {
      playBeatAtIndex(activeIdx, sequenceModeRef.current)
    } else {
      stopAudio()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beatAudioSignature])

  const toggleSingleBeat = (idx: number) => {
    if (playingIdx === idx) {
      stopAudio()
      return
    }
    playBeatAtIndex(idx, false)
  }

  const toggleStoryboardSequence = () => {
    if (sequenceMode && playingIdx !== null) {
      stopAudio()
      return
    }
    if (playableIndices.length > 0) {
      playBeatAtIndex(playableIndices[0]!, true)
    }
  }

  if (beats.length === 0) {
    return <p className="sf-review-body-muted">No beats listed.</p>
  }

  const totalMinutes = beats.reduce((sum, b) => {
    const m = typeof b.minutes === 'number' ? b.minutes : Number.parseFloat(String(b.minutes ?? ''))
    return Number.isFinite(m) && m > 0 ? sum + m : sum
  }, 0)

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-700/60 bg-slate-900/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
          <span className="font-semibold text-white">
            {beats.length} {beats.length === 1 ? 'Chapter' : 'Chapters'}
          </span>
          {totalMinutes > 0 && (
            <>
              <span className="text-slate-600" aria-hidden>•</span>
              <span className="inline-flex items-center gap-1 text-slate-300">
                <Clock className="h-3.5 w-3.5 text-emerald-400" />
                ~{Math.round(totalMinutes * 10) / 10} min
              </span>
            </>
          )}
          {allowTts && playableIndices.length > 0 && (
            <>
              <span className="text-slate-600" aria-hidden>•</span>
              <span className="inline-flex items-center gap-1.5 text-emerald-300">
                <Volume2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                {playableIndices.length}/{beats.length} narrated
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onOpenStoryboardPlayer ? (
            <button
              type="button"
              onClick={() => {
                stopAudio()
                onOpenStoryboardPlayer(0)
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition"
              title="Open full 16:9 Storyboard Player with narration, background score, and chapter navigation"
            >
              <Film className="h-3.5 w-3.5 text-cyan-300" />
              <span>{getStoryboardPlayerCopy(locale).playerTitle}</span>
            </button>
          ) : null}
          {allowTts && playableIndices.length > 0 ? (
            <>
              <button
                type="button"
                onClick={() => setMusicEnabled((v) => !v)}
                title={`${musicSource.label} — click to ${musicEnabled ? 'mute' : 'enable'} background underscore`}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition',
                  musicEnabled
                    ? 'border-purple-500/35 bg-purple-500/12 text-purple-200 hover:bg-purple-500/20'
                    : 'border-slate-700 bg-slate-800/70 text-slate-400 hover:text-slate-200'
                )}
                aria-pressed={musicEnabled}
              >
                {musicEnabled ? (
                  <Music className="h-3.5 w-3.5 text-purple-300" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 text-slate-400" />
                )}
                <span>{musicEnabled ? 'Score On' : 'Score Off'}</span>
              </button>
              <button
                type="button"
                onClick={toggleStoryboardSequence}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                  sequenceMode && playingIdx !== null
                    ? 'bg-amber-500 text-gray-950 hover:bg-amber-400'
                    : 'bg-emerald-600 text-white hover:bg-emerald-500'
                )}
              >
                {sequenceMode && playingIdx !== null ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    {formatPortalCopy(locale, 'stopStoryboardPlayback')}
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    {formatPortalCopy(locale, 'playNarratedStoryboard')}
                  </>
                )}
              </button>
            </>
          ) : allowTts && audioGenerating ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/25 bg-purple-500/10 px-3 py-1.5 text-xs font-medium text-purple-300/80">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Preparing chapter narration…
            </span>
          ) : null}
        </div>
      </div>

      <div className="space-y-3.5">
        {beats.map((b, i) => {
          const beatEra = typeof b.eraOrAge === 'string' ? b.eraOrAge.trim() : ''
          const beatImpact = typeof b.impact === 'string' ? b.impact.trim() : ''
          const beatSetting = typeof b.settingHint === 'string' ? b.settingHint.trim() : ''
          const beatIntent = typeof b.intent === 'string' ? b.intent.trim() : ''
          const beatImage = resolveBeatIllustrationUrl(b, reviewLanguage || locale)
          const formatRaw = b.deliveryFormat || b.deliveryFormatHint || ''
          const isArchival = formatRaw === 'archival_photo'
          const isAiVideo = formatRaw === 'ai_reenactment'
          const beatChars = Array.isArray(b.characters)
            ? b.characters.map((ch) => String(ch || '').trim()).filter(Boolean)
            : []
          const beatAudio = beatAudioMap?.[String(i)]
          const beatTrans = beatTranslationMap?.[String(i)]
          const isPlayingThis = playingIdx === i
          const chapterNum = formatChapterNumber(i)
          const cleanTitle = stripLeadingChapterNumber(b.title) || `Chapter ${i + 1}`
          const hasMinutes = b.minutes != null && b.minutes !== ''
          const hasMetaChips = Boolean(
            beatIntent || beatEra || beatSetting || (!beatImage && (isArchival || isAiVideo))
          )

          return (
            <article
              key={i}
              id={`share-beat-card-${i}`}
              className={cn(
                'rounded-xl border overflow-hidden transition-all',
                isPlayingThis
                  ? 'border-emerald-400/60 bg-emerald-950/25 ring-1 ring-emerald-400/30 shadow-lg shadow-emerald-950/30'
                  : 'border-slate-700/60 bg-slate-900/75 hover:border-emerald-500/35'
              )}
            >
              {beatImage ? (
                <div className="relative w-full aspect-[16/9] max-h-72 bg-gray-950 border-b border-slate-800 overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={beatImage}
                    alt={cleanTitle}
                    data-ken-burns={isPlayingThis ? getKenBurnsMotionForChapter(i).id : undefined}
                    data-ken-burns-motion={isPlayingThis ? 'on' : 'off'}
                    className={cn(
                      'h-full w-full object-cover object-center will-change-transform',
                      isPlayingThis && 'sf-ken-burns-img'
                    )}
                    style={
                      isPlayingThis
                        ? (() => {
                            const kb = getKenBurnsMotionForChapter(
                              i,
                              beatAudio?.durationMs ? beatAudio.durationMs / 1000 : undefined
                            )
                            const sweepSec = Math.min(18, Math.max(10, kb.durationSec))
                            return {
                              animationName: kb.keyframeName,
                              animationDuration: `${sweepSec}s`,
                              animationTimingFunction: 'linear',
                              animationFillMode: 'both',
                              animationIterationCount: 'infinite',
                              animationDirection: 'alternate',
                              animationPlayState: 'running',
                            }
                          })()
                        : undefined
                    }
                    loading="lazy"
                    decoding="async"
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/60 to-transparent"
                    aria-hidden
                  />
                  <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-black/70 backdrop-blur-md border border-white/15 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-white">
                      Chapter {chapterNum}
                    </span>
                    {isArchival && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-950/80 backdrop-blur-md border border-amber-400/30 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                        <ImageIcon className="h-3 w-3" />
                        Archival Photo
                      </span>
                    )}
                    {isAiVideo && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-purple-950/80 backdrop-blur-md border border-purple-400/30 px-2 py-0.5 text-[11px] font-medium text-purple-200">
                        <Film className="h-3 w-3" />
                        Cinematic Scene
                      </span>
                    )}
                  </div>
                  {onOpenStoryboardPlayer ? (
                    <button
                      type="button"
                      onClick={() => {
                        stopAudio()
                        onOpenStoryboardPlayer(i, { fullscreen: true })
                      }}
                      className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-md bg-black/70 hover:bg-black/90 backdrop-blur-md border border-white/20 px-2 py-1 text-[11px] font-medium text-white transition"
                      title={getStoryboardPlayerCopy(locale).fullscreen}
                      aria-label={getStoryboardPlayerCopy(locale).fullscreen}
                    >
                      <Maximize2 className="h-3 w-3" />
                      <span className="hidden sm:inline">
                        {getStoryboardPlayerCopy(locale).fullscreen}
                      </span>
                    </button>
                  ) : null}
                </div>
              ) : null}

              <div className="p-3.5 sm:p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 sm:gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {!beatImage && (
                      <span
                        className="mt-0.5 inline-flex items-center justify-center rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-xs font-mono font-semibold text-emerald-300 shrink-0"
                        aria-label={`Chapter ${i + 1}`}
                      >
                        {chapterNum}
                      </span>
                    )}
                    <h3 className="text-base sm:text-[17px] font-semibold text-white leading-snug break-words">
                      {cleanTitle}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {hasMinutes ? (
                      <span className="inline-flex items-center rounded-md border border-slate-700/80 bg-slate-800/70 px-2 py-0.5 text-xs font-medium text-slate-300 tabular-nums">
                        {b.minutes} min
                      </span>
                    ) : null}

                    {allowTts && beatAudio?.url ? (
                      <button
                        type="button"
                        onClick={() => toggleSingleBeat(i)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition',
                          isPlayingThis
                            ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-700 bg-slate-800/80 text-gray-200 hover:border-emerald-500/40 hover:text-white'
                        )}
                      >
                        {isPlayingThis ? (
                          <>
                            <Pause className="h-3.5 w-3.5 text-emerald-300" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5 text-emerald-400" />
                            {formatPortalCopy(locale, 'listenButtonLabel')}
                          </>
                        )}
                      </button>
                    ) : null}
                  </div>
                </div>

                {hasMetaChips ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {beatIntent ? (
                      <span className="inline-flex items-center rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-200">
                        {beatIntent}
                      </span>
                    ) : null}
                    {beatEra ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-200">
                        <Clock className="h-3 w-3 shrink-0" />
                        {beatEra}
                      </span>
                    ) : null}
                    {beatSetting ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-slate-800/60 px-2 py-0.5 text-xs text-slate-300">
                        <MapPin className="h-3 w-3 text-emerald-400/80 shrink-0" />
                        {beatSetting}
                      </span>
                    ) : null}
                    {!beatImage && isArchival ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-200">
                        <ImageIcon className="h-3 w-3" />
                        Archival Photo
                      </span>
                    ) : null}
                    {!beatImage && isAiVideo ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-purple-500/25 bg-purple-500/10 px-2 py-0.5 text-xs font-medium text-purple-200">
                        <Film className="h-3 w-3" />
                        Cinematic Scene
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {b.synopsis ? (
                  <BlueprintProseText text={b.synopsis} />
                ) : null}

                {beatImpact ? (
                  <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2.5 text-xs sm:text-sm text-emerald-100 flex items-start gap-2 leading-relaxed">
                    <Sparkles className="h-3.5 w-3.5 text-emerald-300 shrink-0 mt-1" />
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold text-emerald-300">
                        {formatPortalCopy(locale, 'beatImpactLabel')}{' '}
                      </span>
                      {beatImpact}
                    </div>
                  </div>
                ) : null}

                {isPlayingThis && beatTrans ? (
                  <div className="pt-2.5 border-t border-slate-800">
                    <BlueprintProseText
                      text={beatTrans}
                      size="compact"
                      className="text-purple-200/90"
                      paragraphClassName="italic"
                    />
                  </div>
                ) : null}

                {beatChars.length > 0 ? (
                  <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300/80 mr-1">
                      {formatPortalCopy(locale, 'beatKeyPeopleLabel')}:
                    </span>
                    {beatChars.map((charName, cIdx) => (
                      <span
                        key={`${charName}-${cIdx}`}
                        className="inline-flex items-center gap-1 rounded-md border border-cyan-500/25 bg-cyan-500/10 px-2 py-0.5 text-xs font-medium text-cyan-200"
                      >
                        <User className="h-3 w-3 text-cyan-400" />
                        {charName}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}

function SectionContent({
  sectionId,
  variant,
  sourceTreatment,
  omitLoglineInCore,
  omitTitleInCore,
  beatAudioMap,
  beatTranslationMap,
  chapterMusicUrl,
  chapterMusicMood,
  onOpenStoryboardPlayer,
  allowTts,
  audioGenerating,
  clientMode,
  locale = 'en',
  reviewLanguage,
}: {
  sectionId: BlueprintFixSection
  variant: Record<string, unknown>
  sourceTreatment?: Record<string, unknown> | null
  omitLoglineInCore?: boolean
  omitTitleInCore?: boolean
  beatAudioMap?: BlueprintBeatAudioMap
  beatTranslationMap?: Record<string, string>
  chapterMusicUrl?: string
  chapterMusicMood?: string
  onOpenStoryboardPlayer?: (startIndex: number, opts?: { fullscreen?: boolean }) => void
  allowTts?: boolean
  audioGenerating?: boolean
  clientMode?: boolean
  locale?: ClientPortalLocale
  reviewLanguage?: string
}) {
  const fieldStack = sectionId === 'story' ? 'space-y-4' : 'space-y-3'
  const fieldLabels = getBlueprintShareFieldCopy(locale)

  switch (sectionId) {
    case 'core':
      return (
        <BlueprintCoreContent
          variant={variant}
          omitTitleInCore={omitTitleInCore}
          omitLoglineInCore={omitLoglineInCore}
          locale={locale}
        />
      )
    case 'story':
      return (
        <div className={fieldStack}>
          <BlueprintFieldCard
            sectionId="story"
            label={fieldLabels.synopsis}
            value={String(variant.synopsis || variant.content || '')}
          />
          <BlueprintFieldCard
            sectionId="story"
            label={fieldLabels.setting}
            value={String(variant.setting || '')}
          />
          <BlueprintFieldCard
            sectionId="story"
            label={fieldLabels.protagonist}
            value={String(variant.protagonist || '')}
          />
          <BlueprintFieldCard
            sectionId="story"
            label={fieldLabels.antagonist}
            value={String(variant.antagonist || '')}
          />
        </div>
      )
    case 'characters': {
      const chars = normalizeCharacters(variant)
      const scenes = Array.isArray(variant.scene_descriptions)
        ? (variant.scene_descriptions as Array<{
            name?: string
            type?: string
            location?: string
            description?: string
            atmosphere?: string
            furniture_props?: string
            needsClientPhoto?: boolean
          }>)
        : []
      const props = Array.isArray(variant.prop_descriptions)
        ? (variant.prop_descriptions as Array<{
            name?: string
            category?: string
            description?: string
            significance?: string
            needsClientPhoto?: boolean
          }>)
        : []
      if (chars.length === 0 && scenes.length === 0 && props.length === 0) {
        return <p className="sf-review-body-muted">{fieldLabels.noContinuityAssets}</p>
      }
      return (
        <div className="space-y-5">
          {chars.length > 0 && (
            <div className="space-y-3">
              <div className="sf-review-field-label text-amber-300/90">
                {formatPortalCopy(locale, 'charactersHeading')} ({chars.length})
              </div>
              {chars.map((c, i) => {
                const portrait =
                  (c as { referenceImage?: string; imageUrl?: string }).referenceImage ||
                  (c as { imageUrl?: string }).imageUrl
                const impact = (c as { impact?: string }).impact
                const needsPhoto = Boolean((c as { needsClientPhoto?: boolean }).needsClientPhoto)
                return (
                  <div
                    key={i}
                    className="rounded-lg border border-amber-500/15 bg-amber-500/5 px-3.5 py-3.5 border-l-2 border-l-amber-500/40 space-y-2.5"
                  >
                    <div className="flex items-center gap-3">
                      {portrait ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={portrait}
                          alt={c.name || fieldLabels.characterFallback}
                          className="h-12 w-12 sm:h-14 sm:w-14 rounded-lg object-cover border border-amber-500/30 shrink-0"
                          loading="lazy"
                        />
                      ) : null}
                      <div className="min-w-0 flex-1 flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[15px] sm:text-base font-semibold text-white leading-snug break-words">
                          {c.name || fieldLabels.characterFallback}
                          {c.role ? (
                            <span className="text-sm text-gray-400 font-normal"> — {c.role}</span>
                          ) : null}
                        </div>
                        {clientMode && needsPhoto && !portrait && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-200">
                            <Camera className="h-3 w-3" />
                            {formatPortalCopy(locale, 'photoRequestedBadge')}
                          </span>
                        )}
                      </div>
                    </div>
                    {c.description ? (
                      <BlueprintProseText text={c.description} />
                    ) : null}
                    {impact ? (
                      <p className="text-xs sm:text-sm text-amber-200/90 leading-relaxed">
                        <span className="font-semibold text-amber-300">
                          {formatPortalCopy(locale, 'characterImpactLabel')}{' '}
                        </span>
                        {impact}
                      </p>
                    ) : null}
                    {(c as { externalGoal?: string }).externalGoal ? (
                      <p className="sf-review-body-muted">
                        <span className="sf-review-field-label normal-case tracking-normal text-amber-200/80">
                          {fieldLabels.goal}{' '}
                        </span>
                        {(c as { externalGoal?: string }).externalGoal}
                      </p>
                    ) : null}
                    {(c as { internalNeed?: string }).internalNeed ? (
                      <p className="sf-review-body-muted">
                        <span className="sf-review-field-label normal-case tracking-normal text-amber-200/80">
                          {fieldLabels.need}{' '}
                        </span>
                        {(c as { internalNeed?: string }).internalNeed}
                      </p>
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}

          {scenes.length > 0 && (
            <div className="space-y-3">
              <div className="sf-review-field-label text-emerald-300/90">
                {formatPortalCopy(locale, 'locationsHeading')} ({scenes.length})
              </div>
              {scenes.map((loc, i) => (
                <div
                  key={i}
                  className="rounded-lg border border-emerald-500/15 bg-emerald-500/5 px-3.5 py-3.5 border-l-2 border-l-emerald-500/40 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[15px] sm:text-base font-semibold text-white leading-snug break-words">
                      {loc.name || fieldLabels.locationFallback}
                      {loc.type ? (
                        <span className="text-sm text-gray-400 font-normal"> ({loc.type})</span>
                      ) : null}
                    </div>
                    {clientMode && loc.needsClientPhoto && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200">
                        <Camera className="h-3 w-3" />
                        {formatPortalCopy(locale, 'photoOptionalBadge')}
                      </span>
                    )}
                  </div>
                  {loc.location || loc.description ? (
                    <BlueprintProseText text={loc.location || loc.description} />
                  ) : null}
                  {loc.atmosphere ? (
                    <p className="sf-review-body-muted">
                      <span className="sf-review-field-label normal-case tracking-normal text-emerald-200/80">
                        {fieldLabels.atmosphere}{' '}
                      </span>
                      {loc.atmosphere}
                    </p>
                  ) : null}
                  {loc.furniture_props ? (
                    <p className="sf-review-body-muted">
                      <span className="sf-review-field-label normal-case tracking-normal text-emerald-200/80">
                        {fieldLabels.props}{' '}
                      </span>
                      {loc.furniture_props}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}

          {props.length > 0 && (
            <div className="space-y-3">
              <div className="sf-review-field-label text-cyan-300/90">
                {formatPortalCopy(locale, 'propsHeading')} ({props.length})
              </div>
              {props.map((prop, i) => (
                <div
                  key={i}
                  className="rounded-lg border border-cyan-500/15 bg-cyan-500/5 px-3.5 py-3.5 border-l-2 border-l-cyan-500/40 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[15px] sm:text-base font-semibold text-white leading-snug break-words">
                      {prop.name || fieldLabels.propFallback}
                      {prop.category ? (
                        <span className="text-sm text-gray-400 font-normal"> — {prop.category}</span>
                      ) : null}
                    </div>
                    {clientMode && prop.needsClientPhoto && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-medium text-cyan-200">
                        <Camera className="h-3 w-3" />
                        {formatPortalCopy(locale, 'photoRequestedBadge')}
                      </span>
                    )}
                  </div>
                  {prop.description ? (
                    <BlueprintProseText text={prop.description} />
                  ) : null}
                  {prop.significance ? (
                    <p className="sf-review-body-muted">
                      <span className="sf-review-field-label normal-case tracking-normal text-cyan-200/80">
                        {fieldLabels.significance}{' '}
                      </span>
                      {prop.significance}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      )
    }
    case 'beats': {
      const beats = normalizeBeats(variant)
      return (
        <IllustratedBeatsList
          beats={beats}
          variant={variant}
          sourceTreatment={sourceTreatment}
          beatAudioMap={beatAudioMap}
          beatTranslationMap={beatTranslationMap}
          chapterMusicUrl={chapterMusicUrl}
          chapterMusicMood={chapterMusicMood}
          onOpenStoryboardPlayer={onOpenStoryboardPlayer}
          allowTts={allowTts}
          audioGenerating={audioGenerating}
          locale={locale}
          reviewLanguage={reviewLanguage}
        />
      )
    }
    case 'tone': {
      const toneSummary = resolveBlueprintToneSummary(variant)
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <BlueprintFieldCard
            sectionId="tone"
            label={fieldLabels.artStyle}
            value={toneSummary.artStyleLabel}
          />
          <BlueprintFieldCard
            sectionId="tone"
            label={fieldLabels.aspectRatio}
            value={toneSummary.aspectRatio}
          />
          <BlueprintFieldCard
            sectionId="tone"
            label={fieldLabels.toneAndAtmosphere}
            value={toneSummary.toneSummary}
            className="sm:col-span-2"
          />
          <BlueprintFieldCard
            sectionId="tone"
            label={fieldLabels.visualStyleAndCinematography}
            value={toneSummary.visualStyleDescription}
            className="sm:col-span-2"
          />
          {toneSummary.paletteAndLighting ? (
            <BlueprintFieldCard
              sectionId="tone"
              label={fieldLabels.paletteAndLighting}
              value={toneSummary.paletteAndLighting}
              className="sm:col-span-2"
            />
          ) : null}
          {toneSummary.themes.length > 0 ? (
            <BlueprintFieldCard
              sectionId="tone"
              label={fieldLabels.themes}
              className="sm:col-span-2"
            >
              <div className="flex flex-wrap gap-2">
                {toneSummary.themes.map((themeLabel, idx) => (
                  <span
                    key={`${themeLabel}-${idx}`}
                    className="px-2.5 py-0.5 rounded-full border border-violet-500/30 bg-violet-500/10 text-violet-200 text-xs"
                  >
                    {themeLabel}
                  </span>
                ))}
              </div>
            </BlueprintFieldCard>
          ) : null}
          {toneSummary.moodReferences.length > 0 ? (
            <BlueprintFieldCard
              sectionId="tone"
              label={fieldLabels.moodReferences}
              className="sm:col-span-2"
            >
              <div className="flex flex-wrap gap-2">
                {toneSummary.moodReferences.map((mood, idx) => (
                  <span
                    key={`${mood}-${idx}`}
                    className="px-2.5 py-0.5 rounded-full border border-slate-600/70 bg-slate-800/70 text-slate-200 text-xs"
                  >
                    {mood}
                  </span>
                ))}
              </div>
            </BlueprintFieldCard>
          ) : null}
          {toneSummary.scriptCraftNotes ? (
            <BlueprintFieldCard
              sectionId="tone"
              label={fieldLabels.scriptCraftDirection}
              value={toneSummary.scriptCraftNotes}
              className="sm:col-span-2"
            />
          ) : null}
        </div>
      )
    }
    default:
      return null
  }
}

type Props = {
  sectionId: BlueprintFixSection
  title: string
  variant: Record<string, unknown>
  sourceTreatment?: Record<string, unknown> | null
  expanded: boolean
  onToggle: () => void
  audio?: BlueprintSectionAudioEntry | null
  beatAudioMap?: BlueprintBeatAudioMap
  beatTranslationMap?: Record<string, string>
  chapterMusicUrl?: string
  chapterMusicMood?: string
  onOpenStoryboardPlayer?: (startIndex: number, opts?: { fullscreen?: boolean }) => void
  audioPlayerStatus?: BlueprintSectionAudioPlayerStatus
  allowTts?: boolean
  clientMode?: boolean
  canFeedback: boolean
  feedback?: BlueprintFeedbackSection
  onFeedbackChange?: (next: BlueprintFeedbackSection) => void
  omitLoglineInCore?: boolean
  omitTitleInCore?: boolean
  translationNarration?: string
  locale?: ClientPortalLocale
  reviewLanguage?: string
}

export function BlueprintReviewSection({
  sectionId,
  title,
  variant,
  sourceTreatment,
  expanded,
  onToggle,
  audio,
  beatAudioMap,
  beatTranslationMap,
  chapterMusicUrl,
  chapterMusicMood,
  onOpenStoryboardPlayer,
  audioPlayerStatus,
  allowTts = true,
  clientMode = false,
  canFeedback,
  feedback = {},
  onFeedbackChange,
  omitLoglineInCore,
  omitTitleInCore,
  translationNarration,
  locale = 'en',
  reviewLanguage,
}: Props) {
  const theme = BLUEPRINT_REVIEW_SECTION_THEME[sectionId]
  const SectionIcon = theme.Icon
  const chips = chipsForSection(sectionId)
  const selectedTags = new Set(feedback.tags || [])

  const toggleChip = (chip: FeedbackChip) => {
    if (!onFeedbackChange) return
    const isOn = selectedTags.has(chip.id)
    onFeedbackChange(applyChipToSection(feedback, chip, !isOn))
  }

  const setScore = (n: number) => {
    onFeedbackChange?.({ ...feedback, score: n })
  }

  return (
    <section
      id={`section-${sectionId}`}
      className={cn(
        'rounded-xl border border-slate-700/40 bg-slate-900/50 overflow-hidden scroll-mt-28',
        'border-l-4 shadow-lg shadow-black/20',
        theme.borderL
      )}
    >
      <div
        className={cn(
          'flex items-center gap-2 px-3 sm:px-4 py-3 border-b bg-gradient-to-r to-transparent',
          theme.headerGradient,
          theme.headerBorder
        )}
      >
        <button
          type="button"
          className="min-w-0 flex-1 flex items-center gap-2 text-left hover:bg-white/5 -mx-1 px-1 py-0.5 rounded-lg transition-colors"
          onClick={onToggle}
        >
          {expanded ? (
            <ChevronDown className={cn('h-5 w-5 shrink-0', theme.iconClass)} />
          ) : (
            <ChevronRight className={cn('h-5 w-5 shrink-0', theme.iconClass)} />
          )}
          <SectionIcon className={cn('h-4 w-4 shrink-0', theme.iconClass)} aria-hidden />
          <span className={cn('sf-section-title text-base sm:text-lg truncate', theme.iconClass)}>
            {title}
          </span>
          {canFeedback && feedback.score ? (
            <span className="text-xs font-medium text-amber-400/90 ml-1 shrink-0">{feedback.score}/5</span>
          ) : null}
        </button>
        {allowTts && (
          <BlueprintSectionAudioPlayer
            sectionId={sectionId}
            label={formatPortalCopy(locale, 'listenButtonLabel')}
            audio={audio}
            status={audioPlayerStatus}
            locale={locale}
            compact
            className="shrink-0"
          />
        )}
      </div>

      {expanded && (
        <div className="px-3 sm:px-4 pb-4 pt-3.5 space-y-4">
          {translationNarration?.trim() ? (
            <div className="rounded-lg border border-purple-500/25 bg-purple-500/8 px-3.5 py-3 space-y-1.5">
              <div className="sf-review-field-label text-purple-300/90">
                Narration ({title})
              </div>
              <BlueprintProseText text={translationNarration} />
            </div>
          ) : null}
          <SectionContent
            sectionId={sectionId}
            variant={variant}
            sourceTreatment={sourceTreatment}
            omitLoglineInCore={omitLoglineInCore}
            omitTitleInCore={omitTitleInCore}
            beatAudioMap={beatAudioMap}
            beatTranslationMap={beatTranslationMap}
            chapterMusicUrl={chapterMusicUrl}
            chapterMusicMood={chapterMusicMood}
            onOpenStoryboardPlayer={onOpenStoryboardPlayer}
            allowTts={allowTts}
            audioGenerating={audioPlayerStatus === 'preparing'}
            clientMode={clientMode}
            locale={locale}
            reviewLanguage={reviewLanguage}
          />

          {canFeedback && onFeedbackChange && (
            <div className="rounded-lg border border-purple-500/25 bg-purple-500/8 p-4 space-y-3">
              <p className="sf-section-title text-base text-purple-200/95">
                {formatPortalCopy(locale, 'sectionFeedbackHeading', { section: title })}
              </p>
              <div>
                <span className="sf-review-field-label">
                  {formatPortalCopy(locale, 'overallRatingLabel')}
                </span>
                <div className="flex gap-1.5 mt-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setScore(n)}
                      className={cn(
                        'w-9 h-9 rounded-md text-sm font-medium transition-colors',
                        feedback.score === n
                          ? 'bg-amber-500 text-gray-950'
                          : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
                      )}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {chips.map((chip) => {
                  const on = selectedTags.has(chip.id)
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => toggleChip(chip)}
                      className={cn(
                        'text-xs px-2.5 py-1 rounded-full border transition-colors',
                        on
                          ? 'bg-purple-600/30 border-purple-500/50 text-purple-200'
                          : 'bg-gray-800/80 border-gray-700 text-gray-400 hover:border-gray-600'
                      )}
                    >
                      {chip.label}
                    </button>
                  )
                })}
              </div>
              <DictationTextarea
                lang={getSpeechLangForPortalLocale(locale)}
                dir={getLocaleDirection(locale)}
                startLabel={formatPortalCopy(locale, 'tapMicToSpeak')}
                stopLabel={formatPortalCopy(locale, 'stopRecording')}
                listeningHint={formatPortalCopy(locale, 'listeningInLanguage', {
                  lang: getPortalLocaleLabel(locale),
                })}
                placeholder={formatPortalCopy(locale, 'sectionNotesPlaceholder')}
                value={feedback.suggestions || ''}
                onChange={(val) => onFeedbackChange({ ...feedback, suggestions: val })}
                rows={2}
                className="bg-gray-900 border-gray-700 text-sm"
              />
            </div>
          )}
        </div>
      )}
    </section>
  )
}
