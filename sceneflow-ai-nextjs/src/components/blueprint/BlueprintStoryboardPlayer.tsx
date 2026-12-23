'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Clock,
  Film,
  Globe,
  Loader2,
  Maximize2,
  Minimize2,
  Move,
  Music,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Subtitles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { BlueprintProseText } from './BlueprintProseText'
import { GroupedLanguageSelector } from '@/components/vision/GroupedLanguageSelector'
import { toGoogleTranslateCode } from '@/constants/veoLanguages'
import { getLocaleDirection } from '@/i18n/locale'
import { DEFAULT_BLUEPRINT_GEMINI_VOICE } from '@/lib/tts/blueprintTtsConstants'
import {
  abortableSleep,
  BLUEPRINT_TTS_RATE_LIMIT_COOLDOWN_MS,
  isTtsRateLimitError,
} from '@/lib/blueprint/blueprintAudioPacer'
import {
  CHAPTER_MUSIC_MOOD_ORDER,
  resolveShareChapterMusicSource,
  type ChapterMusicMood,
} from '@/lib/blueprint/chapterBackgroundMusic'
import { ChapterMusicPlayer } from '@/lib/blueprint/chapterMusicPlayer'
import {
  analyzeBeatEmotion,
  buildBlueprintNarrationPromptParts,
} from '@/lib/blueprint/blueprintEmotionalDirection'
import type { BlueprintBeatAudioMap } from '@/lib/blueprint/shareTypes'
import { isSameShareAudioLanguage } from '@/lib/blueprint/shareAudioPayload'
import { resolveBeatIllustrationUrl } from '@/lib/blueprint/mergeBeatIllustrations'
import {
  buildChapterSpokenScript,
  formatPlayerClock,
  getKenBurnsMotionForChapter,
  getNextChapterIndex,
  getPreviousChapterIndex,
  KEN_BURNS_PRESETS,
  matchPublishedAudioLanguage,
  normalizeAudioLanguageCodes,
  normalizeStoryboardPlayerBeats,
} from '@/lib/blueprint/storyboardPlayerHelpers'
import {
  formatStoryboardCopy,
  getLocalizedMusicMoodLabel,
  getStoryboardPlayerCopy,
  hasBuiltInStoryboardPlayerLocale,
  STORYBOARD_PLAYER_COPY,
  STORYBOARD_PLAYER_COPY_KEYS,
  type StoryboardPlayerStrings,
} from '@/lib/blueprint/storyboardPlayerCopy'

const SILENT_SLIDE_DURATION_SEC = 8
/** Module-level cache for dynamically translated UI labels (for languages beyond the 14 built-in locales). */
const dynamicUiCopyCache = new Map<string, StoryboardPlayerStrings>()

/** GPU-composited Ken Burns keyframes (also loaded statically in globals.css for portal/fullscreen reliability). */
const KEN_BURNS_KEYFRAMES_CSS = [
  ...KEN_BURNS_PRESETS.map(
    (p) =>
      `@keyframes ${p.keyframeName} { 0% { transform: ${p.fromTransform}; } 100% { transform: ${p.toTransform}; } }`
  ),
  '@media (prefers-reduced-motion: reduce) { .sf-ken-burns-img[data-ken-burns-motion="off"] { animation: none !important; transform: none !important; } .sf-ken-burns-img[data-ken-burns-motion="on"] { animation-duration: 36s !important; } }',
].join('\n')

interface TranslatedStudioContent {
  title: string
  genre?: string
  chapters: Array<{ title: string; intent: string; eraOrAge: string; synopsis: string }>
}

export interface BlueprintStoryboardPlayerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 'studio' synthesizes cached sequential TTS on demand; 'share' plays pre-generated creator audio only. */
  mode: 'studio' | 'share'
  title: string
  genre?: string
  variant?: Record<string, unknown> | null
  /** Original untranslated treatment so default music stays matched to the story across UI languages. */
  sourceTreatment?: Record<string, unknown> | null
  heroImageUrl?: string
  beats: Array<Record<string, unknown>>
  initialChapterIndex?: number
  /** Open directly in full-screen image mode (e.g. when clicking Full Screen on a chapter image). */
  initialFullscreen?: boolean
  language: string
  onLanguageChange: (code: string) => void
  /** Pre-generated chapter audio map (used in 'share' mode). */
  beatAudioMap?: BlueprintBeatAudioMap
  /** Pre-translated chapter narration copy (used in 'share' mode). */
  beatTranslationMap?: Record<string, string>
  /** Creator-published audio language codes (used in 'share' mode). */
  availableAudioLanguages?: string[]
  allowTts?: boolean
  /** Studio TTS configuration (used in 'studio' mode). */
  voiceId?: string
  voiceName?: string
  directorNotes?: string
  /** Optional creator-generated instrumental underscore URL & mood. */
  chapterMusicUrl?: string
  chapterMusicMood?: string
}

export function BlueprintStoryboardPlayer({
  open,
  onOpenChange,
  mode,
  title,
  genre,
  variant,
  sourceTreatment,
  heroImageUrl,
  beats: rawBeats,
  initialChapterIndex = 0,
  initialFullscreen = false,
  language,
  onLanguageChange,
  beatAudioMap,
  beatTranslationMap,
  availableAudioLanguages = [],
  allowTts = true,
  voiceId = DEFAULT_BLUEPRINT_GEMINI_VOICE,
  voiceName,
  directorNotes,
  chapterMusicUrl,
  chapterMusicMood,
}: BlueprintStoryboardPlayerProps) {
  const chapters = useMemo(() => normalizeStoryboardPlayerBeats(rawBeats), [rawBeats])
  const totalChapters = chapters.length

  const [currentIndex, setCurrentIndex] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isLoadingAudio, setIsLoadingAudio] = useState(false)
  const [narrationMuted, setNarrationMuted] = useState(false)
  const [musicEnabled, setMusicEnabled] = useState(true)
  const [selectedMusicMoodOverride, setSelectedMusicMoodOverride] = useState<ChapterMusicMood | null>(null)
  const [showCaptions, setShowCaptions] = useState(true)
  const [kenBurnsEnabled, setKenBurnsEnabled] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [fsControlsVisible, setFsControlsVisible] = useState(true)
  const fsHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [currentTimeSec, setCurrentTimeSec] = useState(0)
  const [durationSec, setDurationSec] = useState(0)
  const [audioNotice, setAudioNotice] = useState<string | null>(null)
  const [autoplayBlocked, setAutoplayBlocked] = useState(false)
  const [translatedStudioCaptions, setTranslatedStudioCaptions] = useState<Record<string, string>>({})
  const [dynamicUiCopy, setDynamicUiCopy] = useState<Record<string, StoryboardPlayerStrings>>({})
  const [translatedStudioContentByKey, setTranslatedStudioContentByKey] = useState<
    Record<string, TranslatedStudioContent>
  >({})

  const normalizedLangKey = (language || 'en').trim().toLowerCase()
  const baseLangCode = normalizedLangKey.startsWith('zh')
    ? 'zh'
    : normalizedLangKey.split('-')[0] || 'en'
  const textDirection = getLocaleDirection(baseLangCode)

  const uiCopy: StoryboardPlayerStrings = useMemo(() => {
    if (hasBuiltInStoryboardPlayerLocale(language)) {
      return getStoryboardPlayerCopy(language)
    }
    return (
      dynamicUiCopy[normalizedLangKey] ||
      dynamicUiCopyCache.get(normalizedLangKey) ||
      STORYBOARD_PLAYER_COPY.en
    )
  }, [language, normalizedLangKey, dynamicUiCopy])

  const uiCopyRef = useRef(uiCopy)
  useEffect(() => {
    uiCopyRef.current = uiCopy
  }, [uiCopy])

  // Batch-translate static player controls once for languages beyond the 14 built-in locales
  useEffect(() => {
    if (!open || hasBuiltInStoryboardPlayerLocale(language)) return
    if (dynamicUiCopyCache.has(normalizedLangKey) || dynamicUiCopy[normalizedLangKey]) return

    let cancelled = false
    const controller = new AbortController()
    const targetCode = toGoogleTranslateCode(language)
    const sourceValues = STORYBOARD_PLAYER_COPY_KEYS.map((k) => STORYBOARD_PLAYER_COPY.en[k])

    ;(async () => {
      try {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            texts: sourceValues,
            targetLanguage: targetCode,
            sourceLanguage: 'en',
          }),
        })
        if (!res.ok || cancelled) return
        const data = await res.json().catch(() => ({}))
        const translated = Array.isArray(data?.translatedTexts) ? data.translatedTexts : null
        if (!translated || translated.length !== STORYBOARD_PLAYER_COPY_KEYS.length || cancelled) {
          return
        }
        const dict = { ...STORYBOARD_PLAYER_COPY.en }
        STORYBOARD_PLAYER_COPY_KEYS.forEach((key, i) => {
          const val = translated[i]
          if (typeof val === 'string' && val.trim()) {
            dict[key] = val.trim()
          }
        })
        dynamicUiCopyCache.set(normalizedLangKey, dict)
        setDynamicUiCopy((prev) => ({ ...prev, [normalizedLangKey]: dict }))
      } catch {
        // Keep English fallback on transient translation errors
      }
    })()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [open, language, normalizedLangKey, dynamicUiCopy])

  // In Studio mode, batch-translate film title, genre, and all chapter cards/badges when switching languages
  const studioContentSig = useMemo(() => {
    if (mode !== 'studio' || baseLangCode === 'en') return ''
    const beatSig = chapters.map((c) => `${c.title}|${c.intent}|${c.eraOrAge}`).join('§')
    return `${normalizedLangKey}::${title}::${genre || ''}::${beatSig}`
  }, [mode, baseLangCode, normalizedLangKey, title, genre, chapters])

  useEffect(() => {
    if (!open || mode !== 'studio' || baseLangCode === 'en' || !studioContentSig) return
    if (translatedStudioContentByKey[studioContentSig]) return

    let cancelled = false
    const controller = new AbortController()
    const targetCode = toGoogleTranslateCode(language)

    const payloadTexts: string[] = [title, genre || '']
    for (const ch of chapters) {
      payloadTexts.push(ch.title, ch.intent, ch.eraOrAge, ch.synopsis)
    }

    ;(async () => {
      try {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            texts: payloadTexts,
            targetLanguage: targetCode,
            sourceLanguage: 'en',
          }),
        })
        if (!res.ok || cancelled) return
        const data = await res.json().catch(() => ({}))
        const translated = Array.isArray(data?.translatedTexts) ? data.translatedTexts : null
        if (!translated || translated.length < 2 || cancelled) return

        const translatedChapters = chapters.map((ch, i) => {
          const base = 2 + i * 4
          return {
            title:
              typeof translated[base] === 'string' && translated[base].trim()
                ? translated[base].trim()
                : ch.title,
            intent:
              typeof translated[base + 1] === 'string' && translated[base + 1].trim()
                ? translated[base + 1].trim()
                : ch.intent,
            eraOrAge:
              typeof translated[base + 2] === 'string' && translated[base + 2].trim()
                ? translated[base + 2].trim()
                : ch.eraOrAge,
            synopsis:
              typeof translated[base + 3] === 'string' && translated[base + 3].trim()
                ? translated[base + 3].trim()
                : ch.synopsis,
          }
        })

        setTranslatedStudioContentByKey((prev) => ({
          ...prev,
          [studioContentSig]: {
            title:
              typeof translated[0] === 'string' && translated[0].trim()
                ? translated[0].trim()
                : title,
            genre:
              genre && typeof translated[1] === 'string' && translated[1].trim()
                ? translated[1].trim()
                : genre,
            chapters: translatedChapters,
          },
        }))
      } catch {
        // Fallback cleanly to source English metadata
      }
    })()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [open, mode, baseLangCode, language, studioContentSig, translatedStudioContentByKey, title, genre, chapters])

  const containerRef = useRef<HTMLDivElement | null>(null)
  const audioElRef = useRef<HTMLAudioElement | null>(null)
  const musicPlayerRef = useRef<ChapterMusicPlayer | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const prefetchAbortRef = useRef<AbortController | null>(null)
  const silentTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const studioAudioCacheRef = useRef<Map<string, string>>(new Map())
  const studioObjectUrlsRef = useRef<string[]>([])
  const stripRef = useRef<HTMLDivElement | null>(null)
  const isPlayingRef = useRef(false)
  const playRequestSeqRef = useRef(0)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    isPlayingRef.current = isPlaying
  }, [isPlaying])

  const musicSource = useMemo(
    () =>
      resolveShareChapterMusicSource({
        chapterMusicUrl: selectedMusicMoodOverride ? undefined : chapterMusicUrl,
        chapterMusicMood,
        explicitMoodOverride: selectedMusicMoodOverride,
        treatment: sourceTreatment ?? variant ?? { title, genre },
      }),
    [
      chapterMusicUrl,
      chapterMusicMood,
      selectedMusicMoodOverride,
      sourceTreatment,
      variant,
      title,
      genre,
    ]
  )

  const chapterEmotionProfiles = useMemo(
    () =>
      chapters.map((beat, idx) =>
        analyzeBeatEmotion(beat, idx, chapters.length, variant ?? { title, genre })
      ),
    [chapters, variant, title, genre]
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

  useEffect(() => {
    if (audioElRef.current) {
      audioElRef.current.muted = narrationMuted
    }
  }, [narrationMuted])

  const clearSilentTimer = useCallback(() => {
    if (silentTimerRef.current) {
      clearInterval(silentTimerRef.current)
      silentTimerRef.current = null
    }
  }, [])

  const stopNarrationElement = useCallback(() => {
    clearSilentTimer()
    abortRef.current?.abort()
    abortRef.current = null
    prefetchAbortRef.current?.abort()
    prefetchAbortRef.current = null
    if (audioElRef.current) {
      audioElRef.current.onended = null
      audioElRef.current.onerror = null
      audioElRef.current.ontimeupdate = null
      audioElRef.current.onloadedmetadata = null
      audioElRef.current.pause()
      audioElRef.current = null
    }
    setIsLoadingAudio(false)
  }, [clearSilentTimer])

  const stopAllPlayback = useCallback(() => {
    playRequestSeqRef.current += 1
    stopNarrationElement()
    musicPlayerRef.current?.fadeOutAndStop()
    setIsPlaying(false)
    setCurrentTimeSec(0)
  }, [stopNarrationElement])

  // Cleanup object URLs & music player on unmount
  useEffect(() => {
    return () => {
      stopNarrationElement()
      musicPlayerRef.current?.dispose()
      musicPlayerRef.current = null
      for (const url of studioObjectUrlsRef.current) {
        try {
          URL.revokeObjectURL(url)
        } catch {
          /* ignore */
        }
      }
      studioObjectUrlsRef.current = []
    }
  }, [stopNarrationElement])

  /**
   * Studio-only sequential TTS synthesis (cached per chapter + language + voice).
   * Never invoked in 'share' mode so viewers cannot trigger generations or drain tokens.
   */
  const synthesizeStudioChapterUrl = useCallback(
    async (chapterIdx: number, signal: AbortSignal): Promise<{ url: string; caption: string } | null> => {
      if (mode !== 'studio' || !allowTts) return null
      const beat = chapters[chapterIdx]
      if (!beat) return null

      const baseScript = buildChapterSpokenScript(beat)
      if (!baseScript) return null

      const cacheKey = `${chapterIdx}:${language}:${voiceId}:${(directorNotes || '').trim()}`
      const existingUrl = studioAudioCacheRef.current.get(cacheKey)
      if (existingUrl) {
        return {
          url: existingUrl,
          caption: translatedStudioCaptions[cacheKey] || baseScript,
        }
      }

      let spokenText = baseScript
      if (language !== 'en') {
        try {
          const transRes = await fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal,
            body: JSON.stringify({
              texts: [baseScript],
              targetLanguage: toGoogleTranslateCode(language),
              sourceLanguage: 'en',
            }),
          })
          if (transRes.ok) {
            const transData = await transRes.json().catch(() => ({}))
            const translated = Array.isArray(transData?.translatedTexts)
              ? transData.translatedTexts[0]
              : null
            if (typeof translated === 'string' && translated.trim()) {
              spokenText = translated.trim()
            }
          }
        } catch {
          if (signal.aborted) return null
        }
      }

      setTranslatedStudioCaptions((prev) =>
        prev[cacheKey] === spokenText ? prev : { ...prev, [cacheKey]: spokenText }
      )

      const beatDirection = buildBlueprintNarrationPromptParts({
        text: baseScript,
        beatContext: {
          title: beat.title,
          synopsis: beat.synopsis,
          intent: beat.intent,
          impact: beat.impact,
          eraOrAge: beat.eraOrAge,
          settingHint: beat.settingHint,
          index: chapterIdx,
          totalBeats: chapters.length,
        },
        treatment: variant ?? { title, genre },
        userDirectorNotes: directorNotes,
      })

      const maxAttempts = 3
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (signal.aborted) return null
        const res = await fetch('/api/tts/blueprint', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            text: spokenText,
            voiceId,
            language,
            directorNotes: beatDirection.directorNotes,
            sceneDirection: beatDirection.sceneDirection,
            deliveryCues: beatDirection.deliveryCues,
          }),
        })

        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}))
          const errMsg = typeof errBody?.error === 'string' ? errBody.error : `TTS failed (${res.status})`
          const rateLimited = errBody?.retryable === true || isTtsRateLimitError(res.status, errMsg)
          if (rateLimited && attempt < maxAttempts - 1) {
            const waitMs =
              typeof errBody?.retryAfterMs === 'number' && errBody.retryAfterMs > 0
                ? errBody.retryAfterMs
                : BLUEPRINT_TTS_RATE_LIMIT_COOLDOWN_MS * (attempt + 1)
            await abortableSleep(waitMs, signal)
            continue
          }
          throw new Error(errMsg)
        }

        let audioUrl: string
        if (res.headers.get('content-type')?.includes('application/json')) {
          const data = await res.json()
          if (typeof data?.url !== 'string' || !data.url) {
            throw new Error('TTS response missing audio URL')
          }
          audioUrl = data.url
        } else {
          audioUrl = URL.createObjectURL(await res.blob())
          studioObjectUrlsRef.current.push(audioUrl)
        }

        studioAudioCacheRef.current.set(cacheKey, audioUrl)
        return { url: audioUrl, caption: spokenText }
      }

      return null
    },
    [mode, allowTts, chapters, language, voiceId, directorNotes, translatedStudioCaptions, variant, title, genre]
  )

  const playChapterAtIndex = useCallback(
    async (idx: number) => {
      if (idx < 0 || idx >= totalChapters) {
        stopAllPlayback()
        return
      }

      const reqSeq = ++playRequestSeqRef.current
      stopNarrationElement()
      setCurrentIndex(idx)
      setCurrentTimeSec(0)
      setDurationSec(0)
      setAudioNotice(null)
      setAutoplayBlocked(false)
      setIsPlaying(true)

      const chapterDynamics = chapterEmotionProfiles[idx]?.musicDynamics
      if (!musicPlayerRef.current) {
        musicPlayerRef.current = new ChapterMusicPlayer(musicSource)
        musicPlayerRef.current.setMuted(!musicEnabled)
      }
      if (chapterDynamics) {
        musicPlayerRef.current.setSceneDynamics(chapterDynamics)
      }
      musicPlayerRef.current.start(chapterDynamics)

      const advanceToNext = () => {
        if (reqSeq !== playRequestSeqRef.current) return
        const nextIdx = getNextChapterIndex(idx, totalChapters)
        if (nextIdx !== null) {
          void playChapterAtIndex(nextIdx)
        } else {
          musicPlayerRef.current?.fadeOutAndStop()
          setIsPlaying(false)
        }
      }

      const startSilentSlideTimer = (notice?: string) => {
        if (notice) setAudioNotice(notice)
        setDurationSec(SILENT_SLIDE_DURATION_SEC)
        setCurrentTimeSec(0)
        const startedAt = Date.now()
        clearSilentTimer()
        silentTimerRef.current = setInterval(() => {
          if (reqSeq !== playRequestSeqRef.current) {
            clearSilentTimer()
            return
          }
          const elapsed = (Date.now() - startedAt) / 1000
          musicPlayerRef.current?.setChapterProgress(
            Math.min(1, elapsed / SILENT_SLIDE_DURATION_SEC)
          )
          if (elapsed >= SILENT_SLIDE_DURATION_SEC) {
            clearSilentTimer()
            setCurrentTimeSec(SILENT_SLIDE_DURATION_SEC)
            advanceToNext()
          } else {
            setCurrentTimeSec(elapsed)
          }
        }, 120)
      }

      // Resolve audio URL: pre-generated in 'share' mode; sequential cached TTS in 'studio' mode
      let audioUrl: string | undefined
      if (mode === 'share') {
        audioUrl = allowTts ? beatAudioMap?.[String(idx)]?.url : undefined
      } else if (allowTts) {
        const controller = new AbortController()
        abortRef.current = controller
        setIsLoadingAudio(true)
        try {
          const synth = await synthesizeStudioChapterUrl(idx, controller.signal)
          if (reqSeq !== playRequestSeqRef.current || controller.signal.aborted) return
          audioUrl = synth?.url
        } catch (err) {
          if (reqSeq !== playRequestSeqRef.current || controller.signal.aborted) return
          setIsLoadingAudio(false)
          startSilentSlideTimer(
            err instanceof Error && err.message
              ? `${uiCopyRef.current.noticeNarrationUnavailable} (${err.message})`
              : uiCopyRef.current.noticeNarrationUnavailable
          )
          return
        } finally {
          if (reqSeq === playRequestSeqRef.current) {
            setIsLoadingAudio(false)
          }
        }
      }

      if (reqSeq !== playRequestSeqRef.current) return

      if (!audioUrl) {
        const hasOtherPublishedLang =
          mode === 'share' &&
          availableAudioLanguages.length > 0 &&
          !availableAudioLanguages.some((code) => isSameShareAudioLanguage(code, language))
        const hasAnyBeatInSelectedLang =
          mode === 'share' &&
          Boolean(beatAudioMap && Object.values(beatAudioMap).some((entry) => Boolean(entry?.url)))

        startSilentSlideTimer(
          mode === 'share' && allowTts
            ? hasOtherPublishedLang
              ? formatStoryboardCopy(uiCopyRef.current.noticeNotPublishedInLang, {
                  lang: language.toUpperCase(),
                })
              : hasAnyBeatInSelectedLang
                ? uiCopyRef.current.noticeBeatNotGenerated
                : uiCopyRef.current.noticeNotPublishedYet
            : undefined
        )
        return
      }

      const el = new Audio(audioUrl)
      el.preload = 'auto'
      el.muted = narrationMuted
      audioElRef.current = el

      el.onloadedmetadata = () => {
        if (reqSeq !== playRequestSeqRef.current) return
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setDurationSec(el.duration)
        }
      }

      el.ontimeupdate = () => {
        if (reqSeq !== playRequestSeqRef.current) return
        setCurrentTimeSec(el.currentTime)
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setDurationSec(el.duration)
          musicPlayerRef.current?.setChapterProgress(el.currentTime / el.duration)
        }
      }

      el.onended = () => {
        advanceToNext()
      }

      el.onerror = () => {
        if (reqSeq !== playRequestSeqRef.current) return
        startSilentSlideTimer(uiCopyRef.current.noticeAudioUnavailable)
      }

      try {
        await el.play()
        setAutoplayBlocked(false)
      } catch {
        if (reqSeq !== playRequestSeqRef.current) return
        musicPlayerRef.current?.fadeOutAndStop()
        setIsPlaying(false)
        setAutoplayBlocked(true)
        setAudioNotice(uiCopyRef.current.noticeTapPlay)
        return
      }

      // Studio-only sequential look-ahead: quietly warm ONLY the single next chapter
      // while the current chapter plays so transitions stay gapless without 429 bursts.
      if (mode === 'studio' && allowTts) {
        const nextIdx = getNextChapterIndex(idx, totalChapters)
        if (nextIdx !== null) {
          const pfController = new AbortController()
          prefetchAbortRef.current = pfController
          void synthesizeStudioChapterUrl(nextIdx, pfController.signal).catch(() => {})
        }
      }
    },
    [
      totalChapters,
      stopAllPlayback,
      stopNarrationElement,
      musicSource,
      chapterEmotionProfiles,
      musicEnabled,
      clearSilentTimer,
      mode,
      allowTts,
      beatAudioMap,
      availableAudioLanguages,
      language,
      synthesizeStudioChapterUrl,
      narrationMuted,
    ]
  )

  const exitNativeFullscreenIfActive = useCallback(() => {
    if (typeof document === 'undefined') return
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null
      webkitExitFullscreen?: () => Promise<void> | void
    }
    try {
      if (doc.fullscreenElement && doc.exitFullscreen) {
        void doc.exitFullscreen()
      } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
        void doc.webkitExitFullscreen()
      }
    } catch {
      /* ignore fullscreen exit error */
    }
  }, [])

  // Reset and auto-start when opening the player modal
  useEffect(() => {
    if (!open) {
      stopAllPlayback()
      setIsFullscreen(false)
      exitNativeFullscreenIfActive()
      return
    }
    setSelectedMusicMoodOverride(null)
    setIsFullscreen(Boolean(initialFullscreen))
    const clamped = Math.max(0, Math.min(initialChapterIndex, Math.max(0, totalChapters - 1)))
    setCurrentIndex(clamped)
    if (totalChapters > 0) {
      void playChapterAtIndex(clamped)
    }
    // Only trigger on open/initialChapterIndex/initialFullscreen transition
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialChapterIndex, initialFullscreen])

  // Reload active chapter cleanly when switching language while player is open
  const prevLangRef = useRef(language)
  useEffect(() => {
    if (prevLangRef.current === language) return
    prevLangRef.current = language
    if (!open) return
    setAudioNotice(null)
    setAutoplayBlocked(false)
    if (isPlayingRef.current) {
      void playChapterAtIndex(currentIndex)
    } else {
      stopNarrationElement()
      setCurrentTimeSec(0)
      setDurationSec(0)
    }
  }, [language, open, currentIndex, playChapterAtIndex, stopNarrationElement])

  // Auto-scroll active chapter thumbnail into view
  useEffect(() => {
    if (!open) return
    const thumb = stripRef.current?.querySelector(`[data-chapter-thumb="${currentIndex}"]`)
    if (thumb && 'scrollIntoView' in thumb) {
      ;(thumb as HTMLElement).scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      })
    }
  }, [currentIndex, open])

  const handleTogglePlayPause = useCallback(() => {
    if (totalChapters === 0) return

    if (isPlaying) {
      clearSilentTimer()
      if (audioElRef.current && !audioElRef.current.paused) {
        audioElRef.current.pause()
      } else {
        // Paused while loading or on a silent slide
        playRequestSeqRef.current += 1
        abortRef.current?.abort()
        setIsLoadingAudio(false)
      }
      musicPlayerRef.current?.fadeOutAndStop(0.5)
      setIsPlaying(false)
      return
    }

    // Resume existing audio element if paused mid-chapter or after autoplay prompt
    if (audioElRef.current && audioElRef.current.src && !audioElRef.current.ended) {
      setAutoplayBlocked(false)
      setAudioNotice(null)
      setIsPlaying(true)
      musicPlayerRef.current?.start(chapterEmotionProfiles[currentIndex]?.musicDynamics)
      void audioElRef.current.play().catch(() => {
        void playChapterAtIndex(currentIndex)
      })
      return
    }

    void playChapterAtIndex(currentIndex)
  }, [totalChapters, isPlaying, clearSilentTimer, currentIndex, playChapterAtIndex, chapterEmotionProfiles])

  const handlePrevChapter = useCallback(() => {
    const prevIdx = getPreviousChapterIndex(currentIndex, totalChapters)
    void playChapterAtIndex(prevIdx)
  }, [currentIndex, totalChapters, playChapterAtIndex])

  const handleNextChapter = useCallback(() => {
    const nextIdx = getNextChapterIndex(currentIndex, totalChapters)
    if (nextIdx !== null) {
      void playChapterAtIndex(nextIdx)
    }
  }, [currentIndex, totalChapters, playChapterAtIndex])

  const handleRestart = useCallback(() => {
    if (totalChapters > 0) {
      void playChapterAtIndex(0)
    }
  }, [totalChapters, playChapterAtIndex])

  const handleScrub = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const nextSec = Number(e.target.value)
    if (!Number.isFinite(nextSec)) return
    setCurrentTimeSec(nextSec)
    if (audioElRef.current && Number.isFinite(audioElRef.current.duration)) {
      audioElRef.current.currentTime = Math.min(nextSec, audioElRef.current.duration)
    }
  }, [])

  const revealFsControls = useCallback(() => {
    setFsControlsVisible(true)
    if (fsHideTimerRef.current) {
      clearTimeout(fsHideTimerRef.current)
      fsHideTimerRef.current = null
    }
    if (isPlayingRef.current) {
      fsHideTimerRef.current = setTimeout(() => {
        setFsControlsVisible(false)
      }, 2500)
    }
  }, [])

  useEffect(() => {
    if (!isFullscreen) {
      if (fsHideTimerRef.current) {
        clearTimeout(fsHideTimerRef.current)
        fsHideTimerRef.current = null
      }
      setFsControlsVisible(true)
      return
    }
    if (!isPlaying) {
      if (fsHideTimerRef.current) {
        clearTimeout(fsHideTimerRef.current)
        fsHideTimerRef.current = null
      }
      setFsControlsVisible(true)
      return
    }
    revealFsControls()
    return () => {
      if (fsHideTimerRef.current) {
        clearTimeout(fsHideTimerRef.current)
        fsHideTimerRef.current = null
      }
    }
  }, [isFullscreen, isPlaying, revealFsControls])

  const handleToggleFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') {
      setIsFullscreen((v) => !v)
      return
    }
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null
      webkitExitFullscreen?: () => Promise<void> | void
    }
    const el = containerRef.current as (HTMLDivElement & {
      webkitRequestFullscreen?: () => Promise<void> | void
    }) | null

    const hasNativeFs = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement)
    if (isFullscreen || hasNativeFs) {
      setIsFullscreen(false)
      try {
        if (doc.fullscreenElement && doc.exitFullscreen) {
          await doc.exitFullscreen()
        } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen()
        }
      } catch {
        /* ignore fullscreen exit error */
      }
      return
    }

    setIsFullscreen(true)
    try {
      if (el?.requestFullscreen) {
        await el.requestFullscreen()
      } else if (el?.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen()
      }
    } catch {
      /* gracefully remain in CSS full-viewport fullscreen */
    }
  }, [isFullscreen])

  useEffect(() => {
    if (typeof document === 'undefined') return
    const onFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null }
      if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
        setIsFullscreen(false)
      } else {
        setIsFullscreen(true)
      }
    }
    document.addEventListener('fullscreenchange', onFsChange)
    document.addEventListener('webkitfullscreenchange', onFsChange)
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange)
      document.removeEventListener('webkitfullscreenchange', onFsChange)
    }
  }, [])

  // Keyboard shortcuts while theatre is open
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        if (isFullscreen) {
          void handleToggleFullscreen()
          return
        }
        stopAllPlayback()
        onOpenChange(false)
      } else if (e.key === ' ') {
        e.preventDefault()
        handleTogglePlayPause()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        handleNextChapter()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        handlePrevChapter()
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault()
        setMusicEnabled((v) => !v)
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault()
        void handleToggleFullscreen()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    open,
    isFullscreen,
    handleToggleFullscreen,
    stopAllPlayback,
    onOpenChange,
    handleTogglePlayPause,
    handleNextChapter,
    handlePrevChapter,
  ])

  if (!open || totalChapters === 0) return null

  const translatedStudioContent = studioContentSig
    ? translatedStudioContentByKey[studioContentSig]
    : undefined
  const displayTitle = translatedStudioContent?.title || title
  const displayGenre = translatedStudioContent?.genre || genre
  const displayChapters = translatedStudioContent
    ? chapters.map((ch, idx) => {
        const tr = translatedStudioContent.chapters[idx]
        return tr
          ? {
              ...ch,
              title: tr.title,
              intent: tr.intent,
              eraOrAge: tr.eraOrAge,
              synopsis: tr.synopsis,
            }
          : ch
      })
    : chapters

  const activeBeat = displayChapters[currentIndex] || displayChapters[0]!
  const activeImage = resolveBeatIllustrationUrl(activeBeat, language) || heroImageUrl
  const kenBurns = getKenBurnsMotionForChapter(activeBeat.index, durationSec)
  const seededDurationSec =
    durationSec > 0
      ? durationSec
      : mode === 'share' &&
          beatAudioMap?.[String(activeBeat.index)]?.durationMs &&
          Number.isFinite(beatAudioMap[String(activeBeat.index)]!.durationMs)
        ? Math.round((beatAudioMap[String(activeBeat.index)]!.durationMs! / 1000) * 10) / 10
        : kenBurns.durationSec
  // Cap the live sweep pacing at 18s so Ken Burns pan/zoom feels lush and immediately visible
  // even on long 30-45s narrated chapters.
  const kenBurnsSweepSec = Math.min(18, Math.max(10, Math.round(seededDurationSec)))
  const studioCaptionKey = `${activeBeat.index}:${language}:${voiceId}:${(directorNotes || '').trim()}`
  const activeCaption =
    mode === 'share'
      ? beatTranslationMap?.[String(activeBeat.index)] || activeBeat.synopsis
      : translatedStudioCaptions[studioCaptionKey] || activeBeat.synopsis
  const localizedMoodLabel = getLocalizedMusicMoodLabel(uiCopy, musicSource.mood, musicSource.label)
  const shareAudioFilterCodes = normalizeAudioLanguageCodes(availableAudioLanguages)
  const normalizedShareLangValue = normalizeAudioLanguageCodes([language])[0] || language
  const progressPct = durationSec > 0 ? Math.min(100, (currentTimeSec / durationSec) * 100) : 0
  const hasPrev = currentIndex > 0
  const hasNext = currentIndex < totalChapters - 1

  const playerContent = (
    <div
      ref={containerRef}
      dir={textDirection}
      role="dialog"
      aria-modal="true"
      aria-label={`${displayTitle} — ${uiCopy.playerTitle}`}
      onMouseMove={isFullscreen ? revealFsControls : undefined}
      onTouchStart={isFullscreen ? revealFsControls : undefined}
      className={cn(
        'fixed inset-0 z-[100] flex flex-col text-slate-100',
        isFullscreen
          ? 'w-screen h-[100dvh] bg-black overflow-hidden'
          : 'bg-slate-950/95 backdrop-blur-md'
      )}
    >
      <style>{KEN_BURNS_KEYFRAMES_CSS}</style>

      {/* Top Cinema Header Bar (hidden in fullscreen so still fills viewport) */}
      {!isFullscreen ? (
      <header className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-slate-800/80 bg-slate-950/90">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
            <Film className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-white truncate">{displayTitle}</h2>
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span>
                {formatStoryboardCopy(uiCopy.chapterOf, {
                  current: activeBeat.chapterNumber,
                  total: String(totalChapters).padStart(2, '0'),
                })}
              </span>
              {displayGenre ? (
                <>
                  <span aria-hidden>•</span>
                  <span className="truncate">{displayGenre}</span>
                </>
              ) : null}
              <span aria-hidden>•</span>
              <span className="text-purple-300/90 truncate">{localizedMoodLabel}</span>
            </div>
          </div>
        </div>

        {/* Language Controls + Fullscreen + Close */}
        <div className="flex items-center gap-2 flex-wrap">
          {mode === 'studio' ? (
            <div className="inline-flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-purple-400 shrink-0" />
              <GroupedLanguageSelector
                value={language}
                onValueChange={onLanguageChange}
                size="xs"
                intent="navigate"
                className="min-w-[130px]"
              />
            </div>
          ) : shareAudioFilterCodes.length > 0 ? (
            <div className="inline-flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-purple-400 shrink-0" />
              <GroupedLanguageSelector
                value={
                  shareAudioFilterCodes.includes(normalizedShareLangValue)
                    ? normalizedShareLangValue
                    : shareAudioFilterCodes[0]!
                }
                onValueChange={(code) =>
                  onLanguageChange(matchPublishedAudioLanguage(code, availableAudioLanguages))
                }
                filterCodes={shareAudioFilterCodes}
                size="xs"
                intent="navigate"
                className="min-w-[130px]"
              />
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/80 hover:border-cyan-500/50 hover:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-white transition"
            title={`${isFullscreen ? uiCopy.exitFullscreen : uiCopy.fullscreen} (F)`}
            aria-label={isFullscreen ? uiCopy.exitFullscreen : uiCopy.fullscreen}
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">
              {isFullscreen ? uiCopy.exitFullscreen : uiCopy.fullscreen}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              stopAllPlayback()
              onOpenChange(false)
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/80 hover:border-rose-500/50 hover:text-rose-200 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition"
            aria-label={uiCopy.closePlayerAria}
          >
            <X className="h-4 w-4" />
            <span className="hidden sm:inline">{uiCopy.close}</span>
          </button>
        </div>
      </header>
      ) : null}

      {/* Main 16:9 Stage + Caption Area (expands still edge-to-edge with no caption in fullscreen) */}
      <div
        className={cn(
          'flex-1 min-h-0 flex flex-col items-center justify-center',
          isFullscreen
            ? 'relative w-full h-full overflow-hidden p-0'
            : 'px-4 sm:px-6 py-3 sm:py-4 overflow-y-auto'
        )}
      >
        <div
          className={cn(
            isFullscreen ? 'w-full h-full' : 'w-full max-w-4xl space-y-3'
          )}
        >
          {/* Cinema Still Frame with Ken Burns Pan & Zoom */}
          <div
            data-fullscreen-frame={isFullscreen ? 'true' : 'false'}
            onDoubleClick={() => void handleToggleFullscreen()}
            className={cn(
              'group relative overflow-hidden bg-black',
              isFullscreen
                ? 'fixed inset-0 w-screen h-[100dvh]'
                : 'w-full aspect-[16/9] rounded-xl border border-slate-700/70 bg-slate-900 shadow-2xl shadow-black/70'
            )}
          >
            {activeImage ? (
              <div
                key={`kb-stage-${activeBeat.index}-${activeImage}`}
                className="sf-ken-burns-stage h-full w-full overflow-hidden"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  key={`${activeBeat.index}-${activeImage}-${kenBurnsEnabled ? 'kb' : 'static'}`}
                  src={activeImage}
                  alt={activeBeat.title}
                  data-ken-burns={kenBurns.id}
                  data-ken-burns-motion={kenBurnsEnabled ? 'on' : 'off'}
                  className="sf-ken-burns-img h-full w-full object-cover object-center will-change-transform"
                  style={
                    kenBurnsEnabled
                      ? {
                          animationName: kenBurns.keyframeName,
                          animationDuration: `${kenBurnsSweepSec}s`,
                          animationTimingFunction: 'linear',
                          animationFillMode: 'both',
                          animationIterationCount: 'infinite',
                          animationDirection: 'alternate',
                          animationPlayState: isPlaying ? 'running' : 'paused',
                        }
                      : undefined
                  }
                />
              </div>
            ) : (
              <div className="h-full w-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-900 via-indigo-950/50 to-slate-950">
                <span className="text-xs font-mono uppercase tracking-widest text-cyan-400 mb-2">
                  {uiCopy.chapter} {activeBeat.chapterNumber}
                </span>
                <h3 className="text-2xl sm:text-3xl font-bold text-white max-w-xl">
                  {activeBeat.title}
                </h3>
                {activeBeat.intent ? (
                  <p className="text-sm text-slate-300 mt-2 max-w-lg">{activeBeat.intent}</p>
                ) : null}
              </div>
            )}

            {/* Subtle top vignette + chapter metadata overlay (hidden on small mobile non-fullscreen stills so artwork stays clear; auto-hides in fullscreen) */}
            <div
              className={cn(
                'pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/70 to-transparent transition-opacity duration-300',
                !isFullscreen && 'hidden sm:block',
                isFullscreen && !fsControlsVisible ? 'opacity-0' : 'opacity-100'
              )}
              aria-hidden
            />
            <div
              className={cn(
                'absolute top-3 left-3 right-3 items-center justify-between gap-2 transition-opacity duration-300',
                isFullscreen ? 'flex' : 'hidden sm:flex',
                isFullscreen && !fsControlsVisible ? 'opacity-0 pointer-events-none' : 'opacity-100'
              )}
            >
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <span className="rounded-md bg-black/75 backdrop-blur-md border border-white/15 px-2.5 py-1 text-xs font-semibold text-white truncate max-w-[65vw] sm:max-w-md">
                  {uiCopy.chapter} {activeBeat.chapterNumber} · {activeBeat.title}
                </span>
                {activeBeat.eraOrAge ? (
                  <span className="hidden sm:inline-flex items-center gap-1 rounded-md bg-amber-950/80 backdrop-blur-md border border-amber-400/30 px-2 py-1 text-[11px] font-medium text-amber-200">
                    <Clock className="h-3 w-3" />
                    {activeBeat.eraOrAge}
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {activeBeat.minutes ? (
                  <span className="rounded-md bg-black/75 backdrop-blur-md border border-white/15 px-2 py-1 text-xs font-medium text-emerald-300 tabular-nums shrink-0">
                    {activeBeat.minutes} {uiCopy.minutesUnit}
                  </span>
                ) : null}
                {isFullscreen ? (
                  <button
                    type="button"
                    onClick={() => void handleToggleFullscreen()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-black/75 hover:bg-black/90 backdrop-blur-md border border-white/20 px-2.5 py-1 text-xs font-medium text-white transition"
                    title={uiCopy.exitFullscreen}
                    aria-label={uiCopy.exitFullscreen}
                  >
                    <Minimize2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{uiCopy.exitFullscreen}</span>
                  </button>
                ) : null}
              </div>
            </div>

            {/* Loading audio spinner badge */}
            {isLoadingAudio ? (
              <div className="absolute inset-0 flex items-center justify-center bg-black/35 backdrop-blur-[1px]">
                <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/40 bg-slate-950/90 px-4 py-2 text-xs font-medium text-cyan-200 shadow-lg">
                  <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                  <span>
                    {formatStoryboardCopy(uiCopy.preparingChapterNarration, {
                      chapter: activeBeat.chapterNumber,
                    })}
                  </span>
                </div>
              </div>
            ) : null}

            {/* Tap-to-start overlay when browser autoplay policy blocks initial playback */}
            {autoplayBlocked && !isPlaying ? (
              <div className="absolute inset-0 flex items-center justify-center bg-black/45 backdrop-blur-[1px]">
                <button
                  type="button"
                  onClick={handleTogglePlayPause}
                  className="inline-flex items-center gap-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 px-6 py-3 text-sm font-bold text-slate-950 shadow-xl shadow-black/60 transition"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>
                    {formatStoryboardCopy(uiCopy.startChapterNarration, {
                      chapter: activeBeat.chapterNumber,
                    })}
                  </span>
                </button>
              </div>
            ) : null}

            {/* Corner Full Screen button directly on the storyboard image when not in fullscreen */}
            {!isFullscreen ? (
              <button
                type="button"
                data-testid="storyboard-image-fullscreen-btn"
                onClick={() => void handleToggleFullscreen()}
                className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg bg-black/70 hover:bg-black/90 backdrop-blur-md border border-white/20 px-2.5 py-1.5 text-xs font-medium text-white shadow-lg transition opacity-90 sm:opacity-75 sm:group-hover:opacity-100 focus:opacity-100"
                title={`${uiCopy.fullscreen} (F)`}
                aria-label={uiCopy.fullscreen}
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>{uiCopy.fullscreen}</span>
              </button>
            ) : null}

            {/* Auto-hiding floating transport overlay in fullscreen mode (no caption) */}
            {isFullscreen ? (
              <div
                className={cn(
                  'absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent px-4 sm:px-8 pt-10 pb-4 transition-opacity duration-300',
                  fsControlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                )}
              >
                <div className="max-w-3xl mx-auto space-y-2">
                  <div dir="ltr" className="flex items-center gap-3">
                    <span className="text-[11px] font-mono text-slate-300 tabular-nums w-9 text-right">
                      {formatPlayerClock(currentTimeSec)}
                    </span>
                    <div className="relative flex-1 flex items-center">
                      <input
                        type="range"
                        min={0}
                        max={durationSec > 0 ? durationSec : 1}
                        step={0.1}
                        value={Math.min(currentTimeSec, durationSec > 0 ? durationSec : 1)}
                        onChange={handleScrub}
                        aria-label={uiCopy.narrationProgressAria}
                        className="w-full h-1.5 accent-emerald-400 cursor-pointer bg-slate-800 rounded-lg"
                        style={{
                          background: `linear-gradient(to right, rgb(52 211 153) ${progressPct}%, rgb(30 41 59) ${progressPct}%)`,
                        }}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-slate-300 tabular-nums w-9">
                      {formatPlayerClock(durationSec)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setNarrationMuted((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-black/60 hover:bg-black/80 px-2.5 py-1.5 text-xs font-medium text-white transition"
                        aria-pressed={!narrationMuted}
                        title={narrationMuted ? uiCopy.unmuteNarration : uiCopy.muteNarration}
                      >
                        {narrationMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                        <span className="hidden sm:inline">{narrationMuted ? uiCopy.voiceOff : uiCopy.voiceOn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMusicEnabled((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-black/60 hover:bg-black/80 px-2.5 py-1.5 text-xs font-medium text-white transition"
                        aria-pressed={musicEnabled}
                        title={`${localizedMoodLabel} (M)`}
                      >
                        {musicEnabled ? <Music className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                        <span className="hidden sm:inline">{musicEnabled ? uiCopy.scoreOn : uiCopy.scoreOff}</span>
                      </button>
                      {musicEnabled && (
                        <select
                          aria-label="Background score style"
                          value={chapterMusicUrl && !selectedMusicMoodOverride ? '__custom__' : musicSource.mood}
                          onChange={(e) => {
                            const val = e.target.value
                            setSelectedMusicMoodOverride(val === '__custom__' ? null : (val as ChapterMusicMood))
                          }}
                          className="hidden sm:inline-block rounded-lg border border-white/20 bg-black/70 px-2 py-1.5 text-xs text-white hover:border-white/40 focus:border-purple-400 focus:outline-none max-w-[180px] truncate"
                          title={localizedMoodLabel}
                        >
                          {chapterMusicUrl ? (
                            <option value="__custom__">Custom Score</option>
                          ) : null}
                          {CHAPTER_MUSIC_MOOD_ORDER.map((moodId) => (
                            <option key={moodId} value={moodId} className="bg-slate-900 text-white">
                              {getLocalizedMusicMoodLabel(uiCopy, moodId)}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div dir="ltr" className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handlePrevChapter}
                        disabled={!hasPrev}
                        className="inline-flex items-center justify-center rounded-lg border border-white/20 bg-black/60 hover:bg-black/80 disabled:opacity-40 p-2 text-white transition"
                        aria-label={uiCopy.previousChapter}
                      >
                        <SkipBack className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={handleTogglePlayPause}
                        className={cn(
                          'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition shadow-md',
                          isPlaying
                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                            : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                        )}
                        aria-label={isPlaying ? uiCopy.pauseStoryboardAria : uiCopy.playStoryboardAria}
                      >
                        {isLoadingAudio ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : isPlaying ? (
                          <Pause className="h-4 w-4" />
                        ) : (
                          <Play className="h-4 w-4" />
                        )}
                        <span>{isPlaying ? uiCopy.pause : uiCopy.play}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleNextChapter}
                        disabled={!hasNext}
                        className="inline-flex items-center justify-center rounded-lg border border-white/20 bg-black/60 hover:bg-black/80 disabled:opacity-40 p-2 text-white transition"
                        aria-label={uiCopy.nextChapter}
                      >
                        <SkipForward className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setKenBurnsEnabled((v) => !v)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition',
                          kenBurnsEnabled
                            ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30'
                            : 'border-white/20 bg-black/60 text-slate-300 hover:bg-black/80'
                        )}
                        aria-pressed={kenBurnsEnabled}
                        title={kenBurnsEnabled ? 'Disable Ken Burns motion' : 'Enable Ken Burns motion'}
                      >
                        <Move className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Ken Burns</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleFullscreen()}
                        className="inline-flex items-center justify-center rounded-lg border border-white/20 bg-black/60 hover:bg-black/80 p-2 text-white transition"
                        title={uiCopy.exitFullscreen}
                        aria-label={uiCopy.exitFullscreen}
                      >
                        <Minimize2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {/* Persistent audio / language notice (hidden in fullscreen cinema mode) */}
          {!isFullscreen && audioNotice ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-950/40 px-3.5 py-2 text-xs text-amber-200">
              <span>{audioNotice}</span>
              {mode === 'share' &&
              availableAudioLanguages.length > 0 &&
              !availableAudioLanguages.some((code) =>
                isSameShareAudioLanguage(code, language)
              ) ? (
                <div className="flex items-center gap-1.5">
                  {availableAudioLanguages.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => onLanguageChange(code)}
                      className="rounded-md border border-emerald-400/50 bg-emerald-500/20 hover:bg-emerald-500/30 px-2 py-0.5 text-[11px] font-semibold uppercase text-emerald-100 transition"
                    >
                      {formatStoryboardCopy(uiCopy.switchToLang, { lang: code.toUpperCase() })}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Caption / Narration Copy Panel (seated below artwork; hidden in fullscreen) */}
          {!isFullscreen && showCaptions ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/85 px-3.5 sm:px-4 py-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-semibold text-cyan-300 leading-snug">
                  <span className="sm:hidden text-slate-400 font-mono mr-1.5">
                    {activeBeat.chapterNumber}
                  </span>
                  {activeBeat.title}
                  {activeBeat.intent ? (
                    <span className="text-slate-400 font-normal"> — {activeBeat.intent}</span>
                  ) : null}
                </span>
                {mode === 'studio' && voiceName ? (
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {uiCopy.voiceLabel} {voiceName}
                  </span>
                ) : null}
              </div>
              {activeCaption ? (
                <div className="max-h-40 overflow-y-auto pr-1 custom-scrollbar">
                  <BlueprintProseText text={activeCaption} size="compact" />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* Bottom Transport Controls + Chapter Filmstrip (hidden in fullscreen) */}
      {!isFullscreen ? (
      <footer className="shrink-0 border-t border-slate-800/80 bg-slate-950/95 px-4 sm:px-6 py-3 space-y-3">
        <div className="max-w-4xl mx-auto space-y-2.5">
          {/* Progress Scrubber (kept LTR so timeline progresses left-to-right cleanly) */}
          <div dir="ltr" className="flex items-center gap-3">
            <span className="text-[11px] font-mono text-slate-400 tabular-nums w-9 text-right">
              {formatPlayerClock(currentTimeSec)}
            </span>
            <div className="relative flex-1 flex items-center">
              <input
                type="range"
                min={0}
                max={durationSec > 0 ? durationSec : 1}
                step={0.1}
                value={Math.min(currentTimeSec, durationSec > 0 ? durationSec : 1)}
                onChange={handleScrub}
                aria-label={uiCopy.narrationProgressAria}
                className="w-full h-1.5 accent-emerald-400 cursor-pointer bg-slate-800 rounded-lg"
                style={{
                  background: `linear-gradient(to right, rgb(52 211 153) ${progressPct}%, rgb(30 41 59) ${progressPct}%)`,
                }}
              />
            </div>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums w-9">
              {formatPlayerClock(durationSec)}
            </span>
          </div>

          {/* Transport Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Left: Audio & Score Controls */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setNarrationMuted((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition',
                  narrationMuted
                    ? 'border-slate-700 bg-slate-900 text-slate-400'
                    : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'
                )}
                aria-pressed={!narrationMuted}
                title={narrationMuted ? uiCopy.unmuteNarration : uiCopy.muteNarration}
              >
                {narrationMuted ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">
                  {narrationMuted ? uiCopy.voiceOff : uiCopy.voiceOn}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMusicEnabled((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition',
                  musicEnabled
                    ? 'border-purple-500/35 bg-purple-500/12 text-purple-200 hover:bg-purple-500/20'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                )}
                aria-pressed={musicEnabled}
                title={`${localizedMoodLabel} (M)`}
              >
                {musicEnabled ? <Music className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">
                  {musicEnabled ? uiCopy.scoreOn : uiCopy.scoreOff}
                </span>
              </button>

              {musicEnabled && (
                <select
                  aria-label="Background score style"
                  value={chapterMusicUrl && !selectedMusicMoodOverride ? '__custom__' : musicSource.mood}
                  onChange={(e) => {
                    const val = e.target.value
                    setSelectedMusicMoodOverride(val === '__custom__' ? null : (val as ChapterMusicMood))
                  }}
                  className="inline-block rounded-lg border border-purple-500/30 bg-slate-900/90 px-2 py-1.5 text-xs text-purple-100 hover:border-purple-400/60 focus:border-purple-400 focus:outline-none max-w-[140px] sm:max-w-[195px] truncate"
                  title={localizedMoodLabel}
                >
                  {chapterMusicUrl ? (
                    <option value="__custom__">Custom Score</option>
                  ) : null}
                  {CHAPTER_MUSIC_MOOD_ORDER.map((moodId) => (
                    <option key={moodId} value={moodId}>
                      {getLocalizedMusicMoodLabel(uiCopy, moodId)}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Center: Chapter Transport (LTR icon ordering for familiar media controls) */}
            <div dir="ltr" className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRestart}
                className="inline-flex items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 hover:bg-slate-800 p-2 text-slate-300 hover:text-white transition"
                title={uiCopy.restartFromChapter1}
                aria-label={uiCopy.restartFromChapter1}
              >
                <RotateCcw className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={handlePrevChapter}
                disabled={!hasPrev}
                className="inline-flex items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 p-2 text-slate-200 hover:text-white transition"
                title={uiCopy.previousChapter}
                aria-label={uiCopy.previousChapter}
              >
                <SkipBack className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={handleTogglePlayPause}
                className={cn(
                  'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition shadow-md',
                  isPlaying
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                )}
                title={isPlaying ? `${uiCopy.pause} (Space)` : `${uiCopy.play} (Space)`}
                aria-label={isPlaying ? uiCopy.pauseStoryboardAria : uiCopy.playStoryboardAria}
              >
                {isLoadingAudio ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                <span>{isPlaying ? uiCopy.pause : uiCopy.play}</span>
              </button>

              <button
                type="button"
                onClick={handleNextChapter}
                disabled={!hasNext}
                className="inline-flex items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 p-2 text-slate-200 hover:text-white transition"
                title={uiCopy.nextChapter}
                aria-label={uiCopy.nextChapter}
              >
                <SkipForward className="h-4 w-4" />
              </button>
            </div>

            {/* Right: Ken Burns, Captions & Full Screen Toggles */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="storyboard-ken-burns-toggle"
                onClick={() => setKenBurnsEnabled((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition',
                  kenBurnsEnabled
                    ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                )}
                aria-pressed={kenBurnsEnabled}
                title={kenBurnsEnabled ? 'Disable Ken Burns motion' : 'Enable Ken Burns motion'}
              >
                <Move className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Ken Burns</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCaptions((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition',
                  showCaptions
                    ? 'border-cyan-500/35 bg-cyan-500/12 text-cyan-200 hover:bg-cyan-500/20'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                )}
                aria-pressed={showCaptions}
                title={uiCopy.toggleCaptions}
              >
                <Subtitles className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{uiCopy.captions}</span>
              </button>
              <button
                type="button"
                data-testid="storyboard-transport-fullscreen-btn"
                onClick={() => void handleToggleFullscreen()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:border-cyan-500/45 hover:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-white transition"
                title={`${uiCopy.fullscreen} (F)`}
                aria-label={uiCopy.fullscreen}
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{uiCopy.fullscreen}</span>
              </button>
            </div>
          </div>

          {/* Scrollable Chapter Navigation Filmstrip */}
          <div
            ref={stripRef}
            className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar"
            aria-label={uiCopy.chapterStripAria}
          >
            {displayChapters.map((chapter) => {
              const isActive = chapter.index === currentIndex
              const hasShareAudio =
                mode === 'share' ? Boolean(beatAudioMap?.[String(chapter.index)]?.url) : true
              const thumbImg = resolveBeatIllustrationUrl(chapter, language) || heroImageUrl
              return (
                <button
                  key={chapter.index}
                  type="button"
                  data-chapter-thumb={chapter.index}
                  onClick={() => void playChapterAtIndex(chapter.index)}
                  className={cn(
                    'group shrink-0 w-32 sm:w-36 rounded-lg border overflow-hidden text-start transition',
                    isActive
                      ? 'border-emerald-400 ring-1 ring-emerald-400/50 bg-emerald-950/40'
                      : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
                  )}
                >
                  <div className="relative aspect-[16/9] w-full bg-slate-950 overflow-hidden">
                    {thumbImg ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumbImg}
                        alt={chapter.title}
                        className="h-full w-full object-cover opacity-90 group-hover:opacity-100 transition"
                        loading="lazy"
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-xs font-mono text-slate-500">
                        {chapter.chapterNumber}
                      </div>
                    )}
                    <span className="absolute top-1 left-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-white">
                      {chapter.chapterNumber}
                    </span>
                    {hasShareAudio ? (
                      <span
                        className="absolute top-1 right-1 h-2 w-2 rounded-full bg-emerald-400 shadow"
                        title={uiCopy.narrationAvailable}
                      />
                    ) : null}
                  </div>
                  <div className="px-2 py-1">
                    <div
                      className={cn(
                        'text-[11px] font-medium truncate',
                        isActive ? 'text-emerald-200' : 'text-slate-300'
                      )}
                    >
                      {chapter.title}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </footer>
      ) : null}
    </div>
  )

  if (mounted && typeof document !== 'undefined' && document.body) {
    return createPortal(playerContent, document.body)
  }
  return playerContent
}
