'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, Pause, Play } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import type { BlueprintSectionAudioEntry } from '@/lib/blueprint/shareTypes'
import { getBlueprintShareFieldCopy } from '@/lib/blueprint/blueprintShareFieldCopy'

export type BlueprintSectionAudioPlayerStatus =
  | 'idle'
  | 'jit'
  | 'preparing'
  | 'ready'
  | 'unavailable'

type Props = {
  sectionId: string
  label?: string
  audio?: BlueprintSectionAudioEntry | null
  status?: BlueprintSectionAudioPlayerStatus
  onRequestAudio?: () => void
  compact?: boolean
  className?: string
  locale?: string
}

export function BlueprintSectionAudioPlayer({
  sectionId,
  label,
  audio,
  status: statusProp,
  onRequestAudio,
  compact = false,
  className,
  locale = 'en',
}: Props) {
  const labels = getBlueprintShareFieldCopy(locale)
  const resolvedLabel = label || labels.listen
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)

  const status: BlueprintSectionAudioPlayerStatus =
    statusProp ?? (audio?.url ? 'ready' : 'unavailable')

  const stop = useCallback(() => {
    const el = audioRef.current
    if (el) {
      el.pause()
      el.currentTime = 0
    }
    setPlaying(false)
    setLoading(false)
  }, [])

  useEffect(() => {
    return () => stop()
  }, [stop, audio?.url])

  const toggle = useCallback(async () => {
    if (!audio?.url || status !== 'ready') return
    const el = audioRef.current
    if (!el) return
    if (playing) {
      el.pause()
      setPlaying(false)
      return
    }
    setLoading(true)
    try {
      if (el.getAttribute('src') !== audio.url) {
        el.src = audio.url
        el.load()
      }
      await el.play()
      setPlaying(true)
    } catch {
      setPlaying(false)
      toast.error('Audio file missing or unavailable. Ask the owner to regenerate section audio.')
    } finally {
      setLoading(false)
    }
  }, [audio?.url, playing, status])

  if (status === 'unavailable' || status === 'idle') return null
  if (status === 'jit' && !onRequestAudio) return null

  const isPreparing = status === 'preparing'
  const isJit = status === 'jit'
  const buttonLabel = isPreparing ? labels.preparing : playing ? labels.pause : resolvedLabel

  return (
    <div className={cn('inline-flex items-center gap-1', className)}>
      {status === 'ready' && audio?.url ? (
        <audio
          key={audio.url}
          ref={audioRef}
          src={audio.url}
          preload="metadata"
          onEnded={() => setPlaying(false)}
          onPause={() => setPlaying(false)}
          className="hidden"
          data-section={sectionId}
        />
      ) : null}
      <button
        type="button"
        disabled={isPreparing}
        onClick={(e) => {
          e.stopPropagation()
          if (isPreparing) return
          if (isJit) {
            onRequestAudio?.()
            return
          }
          void toggle()
        }}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-lg border transition-colors',
          compact ? 'px-2.5 py-1 text-xs font-medium' : 'px-3 py-1.5 text-sm font-medium',
          isPreparing
            ? 'border-purple-500/25 bg-purple-500/5 text-purple-300/70 cursor-wait'
            : isJit
              ? 'border-purple-500/30 bg-purple-500/10 text-purple-200 hover:bg-purple-500/20 hover:border-purple-400/50'
              : 'border-purple-500/40 bg-purple-500/15 text-purple-200 hover:bg-purple-500/25'
        )}
        title={isJit ? 'Generate audio for this language on demand' : undefined}
        aria-label={isPreparing ? `${labels.preparing} ${resolvedLabel}` : playing ? `${labels.pause} ${resolvedLabel}` : resolvedLabel}
        aria-busy={isPreparing || loading}
      >
        {isPreparing || loading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : playing ? (
          <Pause className="h-3.5 w-3.5" />
        ) : (
          <Play className="h-3.5 w-3.5" />
        )}
        <span>{buttonLabel}</span>
      </button>
    </div>
  )
}
