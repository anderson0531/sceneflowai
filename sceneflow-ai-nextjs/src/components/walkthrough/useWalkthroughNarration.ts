'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export type NarrationSpeed = 1 | 1.15 | 1.3

export interface UseWalkthroughNarrationOptions {
  /** Spoken-first narration script for the currently focused control */
  script: string
  /** Stable cache key for this control + locale */
  cacheKey: string
  /** Optional next control script/cacheKey to warm-cache seamlessly */
  nextScript?: string
  nextCacheKey?: string
  /** Active BCP-47 / landing locale (defaults to 'en') */
  locale?: string
  /** True when Guided Tour is running OR user clicked Play Narration on current pin */
  shouldSpeak: boolean
  /** Playback rate multiplier */
  speed: NarrationSpeed
  /** Fired shortly after narration finishes speaking the current control */
  onNarrationEnded?: () => void
}

export interface UseWalkthroughNarrationResult {
  isLoading: boolean
  isSpeaking: boolean
  progressPct: number
  usingBrowserFallback: boolean
  errorMessage: string | null
  replay: () => void
  stop: () => void
}

const MAX_CACHE_ENTRIES = 36

/**
 * Studio-voiced Guided Tour narration hook backed by `/api/tts/edge` (cached
 * neural voiceover with lookahead pre-fetching) plus graceful Web Speech fallback.
 */
export function useWalkthroughNarration({
  script,
  cacheKey,
  nextScript,
  nextCacheKey,
  locale = 'en',
  shouldSpeak,
  speed,
  onNarrationEnded,
}: UseWalkthroughNarrationOptions): UseWalkthroughNarrationResult {
  const [isLoading, setIsLoading] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [progressPct, setProgressPct] = useState(0)
  const [usingBrowserFallback, setUsingBrowserFallback] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [replayNonce, setReplayNonce] = useState(0)

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const cacheRef = useRef<Map<string, string>>(new Map())
  const inflightRef = useRef<Map<string, Promise<string>>>(new Map())
  const endDelayTimerRef = useRef<number | null>(null)
  const onEndedRef = useRef(onNarrationEnded)
  const speedRef = useRef(speed)

  onEndedRef.current = onNarrationEnded
  speedRef.current = speed

  const clearEndTimer = useCallback(() => {
    if (endDelayTimerRef.current !== null) {
      window.clearTimeout(endDelayTimerRef.current)
      endDelayTimerRef.current = null
    }
  }, [])

  const stop = useCallback(() => {
    clearEndTimer()
    if (audioRef.current) {
      audioRef.current.pause()
      try {
        audioRef.current.currentTime = 0
      } catch {
        // ignore before load
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
      } catch {
        // ignore
      }
    }
    setIsLoading(false)
    setIsSpeaking(false)
    setProgressPct(0)
  }, [clearEndTimer])

  const fetchAudioUrl = useCallback(
    async (key: string, text: string, lang: string): Promise<string> => {
      const existing = cacheRef.current.get(key)
      if (existing) return existing

      const inflight = inflightRef.current.get(key)
      if (inflight) return inflight

      const promise = (async () => {
        const res = await fetch('/api/tts/edge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            language: lang || 'en',
          }),
        })
        if (!res.ok) {
          throw new Error(`TTS HTTP ${res.status}`)
        }
        const blob = await res.blob()
        const blobUrl = URL.createObjectURL(blob)

        // Evict oldest entry when cache exceeds limit
        if (cacheRef.current.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = cacheRef.current.keys().next().value
          if (oldestKey) {
            const oldUrl = cacheRef.current.get(oldestKey)
            if (oldUrl) URL.revokeObjectURL(oldUrl)
            cacheRef.current.delete(oldestKey)
          }
        }
        cacheRef.current.set(key, blobUrl)
        return blobUrl
      })().finally(() => {
        inflightRef.current.delete(key)
      })

      inflightRef.current.set(key, promise)
      return promise
    },
    []
  )

  // Live speed update without restarting audio
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = speed
    }
  }, [speed])

  // Clean up object URLs and playback on unmount
  useEffect(() => {
    const cache = cacheRef.current
    return () => {
      clearEndTimer()
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current.src = ''
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel()
        } catch {
          // ignore
        }
      }
      for (const url of cache.values()) {
        URL.revokeObjectURL(url)
      }
      cache.clear()
    }
  }, [clearEndTimer])

  // Speak current script whenever active
  useEffect(() => {
    if (!shouldSpeak || !script.trim()) {
      stop()
      return
    }

    let cancelled = false
    setErrorMessage(null)
    setUsingBrowserFallback(false)
    setProgressPct(0)

    const scheduleAdvance = () => {
      clearEndTimer()
      endDelayTimerRef.current = window.setTimeout(() => {
        if (!cancelled) {
          onEndedRef.current?.()
        }
      }, 950)
    }

    const speakWithBrowserFallback = () => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setIsLoading(false)
        setIsSpeaking(false)
        setErrorMessage('Audio narration unavailable in this browser.')
        return
      }
      try {
        window.speechSynthesis.cancel()
        const utterance = new SpeechSynthesisUtterance(script)
        utterance.lang = locale || 'en-US'
        utterance.rate = speedRef.current
        setUsingBrowserFallback(true)
        setIsLoading(false)

        const estimatedMs = Math.max(3500, (script.length / 15) * 1000 / speedRef.current)
        const startedAt = Date.now()
        const ticker = window.setInterval(() => {
          if (cancelled) {
            window.clearInterval(ticker)
            return
          }
          const pct = Math.min(98, ((Date.now() - startedAt) / estimatedMs) * 100)
          setProgressPct(pct)
        }, 120)

        utterance.onstart = () => {
          if (!cancelled) setIsSpeaking(true)
        }
        utterance.onend = () => {
          window.clearInterval(ticker)
          if (!cancelled) {
            setProgressPct(100)
            setIsSpeaking(false)
            scheduleAdvance()
          }
        }
        utterance.onerror = () => {
          window.clearInterval(ticker)
          if (!cancelled) {
            setIsSpeaking(false)
          }
        }
        window.speechSynthesis.speak(utterance)
      } catch {
        setIsLoading(false)
        setIsSpeaking(false)
      }
    }

    const run = async () => {
      stop()
      setIsLoading(true)
      try {
        const blobUrl = await fetchAudioUrl(cacheKey, script, locale)
        if (cancelled) return

        // Warm-cache the upcoming hotspot in the background
        if (nextCacheKey && nextScript) {
          void fetchAudioUrl(nextCacheKey, nextScript, locale).catch(() => {})
        }

        if (!audioRef.current) {
          audioRef.current = new Audio()
        }
        const audio = audioRef.current
        audio.pause()
        audio.src = blobUrl
        audio.playbackRate = speedRef.current

        audio.ontimeupdate = () => {
          if (cancelled) return
          if (audio.duration && Number.isFinite(audio.duration) && audio.duration > 0) {
            setProgressPct(Math.min(100, (audio.currentTime / audio.duration) * 100))
          }
        }
        audio.onplaying = () => {
          if (cancelled) return
          setIsLoading(false)
          setIsSpeaking(true)
        }
        audio.onended = () => {
          if (cancelled) return
          setProgressPct(100)
          setIsSpeaking(false)
          scheduleAdvance()
        }
        audio.onerror = () => {
          if (cancelled) return
          speakWithBrowserFallback()
        }

        await audio.play()
      } catch {
        if (!cancelled) {
          speakWithBrowserFallback()
        }
      }
    }

    void run()

    return () => {
      cancelled = true
      clearEndTimer()
      if (audioRef.current) {
        audioRef.current.pause()
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel()
        } catch {
          // ignore
        }
      }
    }
  }, [
    shouldSpeak,
    script,
    cacheKey,
    nextScript,
    nextCacheKey,
    locale,
    replayNonce,
    fetchAudioUrl,
    stop,
    clearEndTimer,
  ])

  const replay = useCallback(() => {
    setReplayNonce((n) => n + 1)
  }, [])

  return {
    isLoading,
    isSpeaking,
    progressPct,
    usingBrowserFallback,
    errorMessage,
    replay,
    stop,
  }
}
