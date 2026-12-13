'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  getWalkthroughChapterAudio,
  type WalkthroughAudioLocaleId,
  type WalkthroughChapterAudio,
} from '@/config/walkthrough/walkthroughAudioManifest'

export type NarrationSpeed = 1 | 1.15 | 1.3
export type WalkthroughPlaybackMode = 'off' | 'tour' | 'single'

export interface UseWalkthroughNarrationOptions {
  subScreenId: string
  nextSubScreenId?: string
  hotspotId: string
  audioLocale: WalkthroughAudioLocaleId
  playbackMode: WalkthroughPlaybackMode
  speed: NarrationSpeed
  /** Increment when user explicitly selects a pin, steps Prev/Next, or replays */
  seekNonce: number
  /** Fired during continuous Guided Tour playback when audio crosses into the next pin */
  onCueHotspotChange?: (hotspotId: string) => void
  /** Fired when a full sub-screen chapter finishes in Guided Tour mode */
  onChapterEnded?: () => void
  /** Fired when a single-control listen clip finishes */
  onSingleEnded?: () => void
}

export interface UseWalkthroughNarrationResult {
  isLoading: boolean
  isSpeaking: boolean
  /** 0–100 progress within the active hotspot's cue window */
  progressPct: number
  hasAudio: boolean
  chapterAudio: WalkthroughChapterAudio | null
  stop: () => void
}

function findHotspotForTime(
  chapter: WalkthroughChapterAudio,
  timeSec: number
): string | null {
  let matchedId: string | null = null
  let bestStart = -1
  for (const [id, cue] of Object.entries(chapter.cues)) {
    // Allow a small 0.12s lookahead so the spotlight leads the narrator naturally
    if (timeSec + 0.12 >= cue.startSec && cue.startSec >= bestStart) {
      bestStart = cue.startSec
      matchedId = id
    }
  }
  return matchedId
}

/**
 * Instant, CDN-backed 7-language Guided Tour audio player.
 * Streams pre-rendered Chirp 3: HD (`Charon`) chapter MP3s directly from Vercel Blob
 * with millisecond-accurate cue syncing and next-chapter preloading.
 */
export function useWalkthroughNarration({
  subScreenId,
  nextSubScreenId,
  hotspotId,
  audioLocale,
  playbackMode,
  speed,
  seekNonce,
  onCueHotspotChange,
  onChapterEnded,
  onSingleEnded,
}: UseWalkthroughNarrationOptions): UseWalkthroughNarrationResult {
  const chapterAudio = useMemo(
    () => getWalkthroughChapterAudio(subScreenId, audioLocale),
    [subScreenId, audioLocale]
  )
  const nextChapterAudio = useMemo(
    () => (nextSubScreenId ? getWalkthroughChapterAudio(nextSubScreenId, audioLocale) : null),
    [nextSubScreenId, audioLocale]
  )

  const [isLoading, setIsLoading] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [progressPct, setProgressPct] = useState(0)

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const preloaderRef = useRef<HTMLAudioElement | null>(null)
  const loadedUrlRef = useRef<string>('')
  const activeHotspotRef = useRef<string>(hotspotId)
  const playbackModeRef = useRef<WalkthroughPlaybackMode>(playbackMode)
  const chapterRef = useRef<WalkthroughChapterAudio | null>(chapterAudio)
  const speedRef = useRef<NarrationSpeed>(speed)
  const onCueChangeRef = useRef(onCueHotspotChange)
  const onChapterEndedRef = useRef(onChapterEnded)
  const onSingleEndedRef = useRef(onSingleEnded)
  const chapterEndTimerRef = useRef<number | null>(null)

  activeHotspotRef.current = hotspotId
  playbackModeRef.current = playbackMode
  chapterRef.current = chapterAudio
  speedRef.current = speed
  onCueChangeRef.current = onCueHotspotChange
  onChapterEndedRef.current = onChapterEnded
  onSingleEndedRef.current = onSingleEnded

  const clearEndTimer = useCallback(() => {
    if (chapterEndTimerRef.current !== null) {
      window.clearTimeout(chapterEndTimerRef.current)
      chapterEndTimerRef.current = null
    }
  }, [])

  const stop = useCallback(() => {
    clearEndTimer()
    if (audioRef.current) {
      audioRef.current.pause()
    }
    setIsLoading(false)
    setIsSpeaking(false)
    setProgressPct(0)
  }, [clearEndTimer])

  // Initialize reusable HTMLAudioElement once on client
  useEffect(() => {
    if (typeof window === 'undefined') return
    const audio = new Audio()
    audio.preload = 'auto'
    audioRef.current = audio

    const handleWaiting = () => {
      if (playbackModeRef.current !== 'off') setIsLoading(true)
    }
    const handlePlaying = () => {
      setIsLoading(false)
      setIsSpeaking(true)
    }
    const handlePause = () => {
      setIsSpeaking(false)
    }
    const handleError = () => {
      setIsLoading(false)
      setIsSpeaking(false)
    }
    const handleTimeUpdate = () => {
      const chap = chapterRef.current
      const mode = playbackModeRef.current
      if (!chap || mode === 'off') return
      const t = audio.currentTime

      // Single-pin mode: pause cleanly right at the pin's cue end
      if (mode === 'single') {
        const cue = chap.cues[activeHotspotRef.current]
        if (cue) {
          const span = Math.max(0.25, cue.endSec - cue.startSec)
          const pct = Math.min(100, Math.max(0, ((t - cue.startSec) / span) * 100))
          setProgressPct(pct)
          if (t >= cue.endSec - 0.04) {
            audio.pause()
            setProgressPct(100)
            setIsSpeaking(false)
            onSingleEndedRef.current?.()
          }
        }
        return
      }

      // Guided Tour mode: drive spotlight & inspector directly from audio time
      if (mode === 'tour') {
        const cuePin = findHotspotForTime(chap, t)
        if (cuePin && cuePin !== activeHotspotRef.current) {
          activeHotspotRef.current = cuePin
          onCueChangeRef.current?.(cuePin)
        }
        const activeCue = chap.cues[activeHotspotRef.current]
        if (activeCue) {
          const span = Math.max(0.25, activeCue.endSec - activeCue.startSec)
          const pct = Math.min(100, Math.max(0, ((t - activeCue.startSec) / span) * 100))
          setProgressPct(pct)
        }
      }
    }
    const handleEnded = () => {
      setProgressPct(100)
      setIsSpeaking(false)
      if (playbackModeRef.current === 'tour') {
        clearEndTimer()
        chapterEndTimerRef.current = window.setTimeout(() => {
          if (playbackModeRef.current === 'tour') {
            onChapterEndedRef.current?.()
          }
        }, 650)
      } else if (playbackModeRef.current === 'single') {
        onSingleEndedRef.current?.()
      }
    }

    audio.addEventListener('waiting', handleWaiting)
    audio.addEventListener('playing', handlePlaying)
    audio.addEventListener('pause', handlePause)
    audio.addEventListener('error', handleError)
    audio.addEventListener('timeupdate', handleTimeUpdate)
    audio.addEventListener('ended', handleEnded)

    return () => {
      clearEndTimer()
      audio.pause()
      audio.removeEventListener('waiting', handleWaiting)
      audio.removeEventListener('playing', handlePlaying)
      audio.removeEventListener('pause', handlePause)
      audio.removeEventListener('error', handleError)
      audio.removeEventListener('timeupdate', handleTimeUpdate)
      audio.removeEventListener('ended', handleEnded)
      audio.src = ''
      audioRef.current = null
      if (preloaderRef.current) {
        preloaderRef.current.src = ''
        preloaderRef.current = null
      }
    }
  }, [clearEndTimer])

  // Apply playback rate live
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = speed
    }
  }, [speed])

  // Warm-preload the current & upcoming sub-screen chapter MP3s in the background
  useEffect(() => {
    if (typeof window === 'undefined') return
    const audio = audioRef.current
    if (audio && chapterAudio?.url && loadedUrlRef.current !== chapterAudio.url) {
      loadedUrlRef.current = chapterAudio.url
      audio.src = chapterAudio.url
      audio.load()
    }
    if (nextChapterAudio?.url && nextChapterAudio.url !== chapterAudio?.url) {
      if (!preloaderRef.current) {
        preloaderRef.current = new Audio()
        preloaderRef.current.preload = 'auto'
      }
      if (preloaderRef.current.src !== nextChapterAudio.url) {
        preloaderRef.current.src = nextChapterAudio.url
        preloaderRef.current.load()
      }
    }
  }, [chapterAudio?.url, nextChapterAudio?.url])

  // Start / seek playback whenever mode, chapter URL, or explicit seekNonce changes
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return

    clearEndTimer()

    if (playbackMode === 'off' || !chapterAudio?.url) {
      audio.pause()
      setIsLoading(false)
      setIsSpeaking(false)
      setProgressPct(0)
      return
    }

    let cancelled = false
    const targetCue = chapterAudio.cues[activeHotspotRef.current]
    const targetSec = targetCue ? targetCue.startSec : 0

    const seekAndPlay = async () => {
      if (loadedUrlRef.current !== chapterAudio.url) {
        loadedUrlRef.current = chapterAudio.url
        audio.src = chapterAudio.url
        audio.load()
      }

      audio.playbackRate = speedRef.current
      setIsLoading(true)
      setProgressPct(0)

      const performSeek = () => {
        try {
          audio.currentTime = targetSec
        } catch {
          // Ignore seek before metadata; will retry on loadedmetadata
        }
      }

      if (audio.readyState >= 1) {
        performSeek()
      } else {
        await new Promise<void>((resolve) => {
          const onReady = () => {
            audio.removeEventListener('loadedmetadata', onReady)
            audio.removeEventListener('error', onReady)
            resolve()
          }
          audio.addEventListener('loadedmetadata', onReady, { once: true })
          audio.addEventListener('error', onReady, { once: true })
        })
        if (cancelled) return
        performSeek()
      }

      if (cancelled) return
      try {
        await audio.play()
        if (!cancelled) {
          setIsLoading(false)
          setIsSpeaking(true)
        }
      } catch {
        if (!cancelled) {
          setIsLoading(false)
          setIsSpeaking(false)
        }
      }
    }

    void seekAndPlay()

    return () => {
      cancelled = true
    }
  }, [playbackMode, chapterAudio, seekNonce, clearEndTimer])

  return {
    isLoading,
    isSpeaking,
    progressPct,
    hasAudio: Boolean(chapterAudio?.url),
    chapterAudio,
    stop,
  }
}
