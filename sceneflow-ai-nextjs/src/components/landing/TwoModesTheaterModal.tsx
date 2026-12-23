'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, Pause, Play, Volume2, VolumeX, X } from 'lucide-react'
import { VideoControlTooltip } from '@/components/landing/VideoControlTooltip'
import { VideoLanguageControl } from '@/components/landing/VideoLanguagePicker'
import { getModalVideoPreload } from '@/lib/landing/videoPreload'
import {
  enterPhoneVideoFullscreen,
  isPhoneViewport,
} from '@/lib/landing/phoneVideoFullscreen'
import { cn } from '@/lib/utils'
import type { TwoModesMediaEntry, TwoModesVideoLocale } from '@/config/landing/twoModesMedia'
import type { VideoLocaleId } from '@/config/landing/videoLocales'

/** Phones play the inline video natively so it can rotate to landscape. */
export function openTwoModesOnPhoneOrTheater(
  video: HTMLVideoElement | null,
  openModal: () => void
): boolean {
  if (video && isPhoneViewport()) {
    video.muted = false
    if (enterPhoneVideoFullscreen(video)) return true
  }
  if (video) video.muted = true
  openModal()
  return false
}

type TwoModesTheaterModalProps = {
  open: boolean
  onClose: () => void
  media: TwoModesMediaEntry
  caption: string
  pauseLabel: string
  playLabel: string
  muteLabel: string
  unmuteLabel: string
  videoLocales?: TwoModesVideoLocale[]
  activeLocaleId?: VideoLocaleId
  onSelectLocale?: (id: VideoLocaleId) => void
  soonLabel?: string
  languageControl?: React.ReactNode
}

export function TwoModesTheaterModal({
  open,
  onClose,
  media,
  caption,
  pauseLabel,
  playLabel,
  muteLabel,
  unmuteLabel,
  videoLocales,
  activeLocaleId,
  onSelectLocale,
  soonLabel,
  languageControl,
}: TwoModesTheaterModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const prevSourceRef = useRef<string | null>(null)
  const [isPlaying, setIsPlaying] = useState(true)
  const [isMuted, setIsMuted] = useState(false)
  const [isBuffering, setIsBuffering] = useState(true)

  const playModalVideo = useCallback((video: HTMLVideoElement) => {
    void video.play().catch((err: unknown) => {
      const errName =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name?: unknown }).name)
          : ''
      if (!video.muted && errName === 'NotAllowedError') {
        video.muted = true
        setIsMuted(true)
        void video.play().catch(() => {})
      }
    })
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    if (open) {
      document.addEventListener('keydown', onKey)
      document.body.style.overflow = 'hidden'
      setIsMuted(false)
      setIsPlaying(true)
      setIsBuffering(true)
    } else {
      prevSourceRef.current = null
      document.body.style.overflow = 'unset'
      const video = videoRef.current
      if (video) {
        video.pause()
        video.muted = true
      }
    }
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = 'unset'
    }
  }, [open, onClose])

  useEffect(() => {
    if (!open) return
    const video = videoRef.current
    if (!video) return
    const sourceKey = `${activeLocaleId ?? ''}|${media.webmUrl ?? ''}|${media.mp4Url ?? ''}`
    if (prevSourceRef.current !== null && prevSourceRef.current !== sourceKey) {
      setIsBuffering(true)
      video.load()
    }
    prevSourceRef.current = sourceKey
    video.muted = isMuted
    playModalVideo(video)
  }, [open, isMuted, activeLocaleId, media.mp4Url, media.webmUrl, playModalVideo])

  const toggleMute = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    const next = !video.muted
    video.muted = next
    setIsMuted(next)
  }, [])

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      void video.play().catch(() => {})
      setIsPlaying(true)
    } else {
      video.pause()
      setIsPlaying(false)
    }
  }, [])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[60] bg-black"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="relative h-full w-full"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <video
              ref={videoRef}
              poster={media.posterUrl || undefined}
              loop
              playsInline
              preload={open ? 'auto' : getModalVideoPreload(open)}
              muted={isMuted}
              autoPlay
              aria-label={caption}
              className="absolute inset-0 h-full w-full object-contain"
              onClick={(event) => event.stopPropagation()}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onWaiting={() => setIsBuffering(true)}
              onLoadedData={() => setIsBuffering(false)}
              onCanPlay={() => setIsBuffering(false)}
              onPlaying={() => setIsBuffering(false)}
              onTimeUpdate={(event) => {
                if (isBuffering && event.currentTarget.readyState >= 2) {
                  setIsBuffering(false)
                }
              }}
              onError={() => setIsBuffering(false)}
            >
              {media.webmUrl ? <source key="webm" src={media.webmUrl} type="video/webm" /> : null}
              {media.mp4Url ? <source key="mp4" src={media.mp4Url} type="video/mp4" /> : null}
            </video>

            {isBuffering && (
              <div
                className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/50"
                aria-hidden
              >
                <Loader2 className="h-12 w-12 animate-spin text-cyan-400/80" />
              </div>
            )}

            {languageControl ? (
              <div
                className="absolute top-4 start-4 z-20"
                onClick={(event) => event.stopPropagation()}
              >
                {languageControl}
              </div>
            ) : videoLocales && activeLocaleId && onSelectLocale && soonLabel ? (
              <VideoLanguageControl
                locales={videoLocales}
                activeLocaleId={activeLocaleId}
                onSelect={onSelectLocale}
                soonLabel={soonLabel}
                variant="overlay"
                align="start"
              />
            ) : null}

            <VideoControlTooltip label="Close fullscreen video">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  onClose()
                }}
                className="absolute top-4 end-4 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/65 text-gray-200 backdrop-blur-sm transition-colors hover:border-cyan-400/50 hover:bg-black/85 hover:text-white"
                aria-label="Close fullscreen video"
              >
                <X className="h-5 w-5" />
              </button>
            </VideoControlTooltip>

            <div
              className={cn(
                'absolute inset-x-0 bottom-0 flex items-center gap-2.5',
                'bg-gradient-to-t from-black/80 to-transparent px-4 pb-4 pt-10'
              )}
              onClick={(event) => event.stopPropagation()}
            >
              <VideoControlTooltip label={isPlaying ? pauseLabel : playLabel} side="top">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white backdrop-blur-sm transition-colors hover:border-cyan-400/50 hover:text-cyan-300"
                  aria-label={isPlaying ? pauseLabel : playLabel}
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </button>
              </VideoControlTooltip>
              <VideoControlTooltip label={isMuted ? unmuteLabel : muteLabel} side="top">
                <button
                  type="button"
                  onClick={toggleMute}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white backdrop-blur-sm transition-colors hover:border-cyan-400/50 hover:text-cyan-300"
                  aria-label={isMuted ? unmuteLabel : muteLabel}
                >
                  {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
              </VideoControlTooltip>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
