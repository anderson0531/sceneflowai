'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  FlipHorizontal2,
  Grid,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Mic,
  Monitor,
  Palette,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  ScrollText,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  Volume2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import type { LiveShotDirection } from '@/lib/production/productionStrategy'
import type { SceneSegment } from './types'
import {
  DEFAULT_STUDIO_LOOK_SETTINGS,
  STUDIO_AI_BACKDROP_TEMPLATES,
  STUDIO_COLOR_PRESETS,
  STUDIO_COLOR_PRESET_LIST,
  STUDIO_VOICE_PRESET_LIST,
  buildBroadcastVoiceGraph,
  createSelfieSegmenter,
  loadSavedStudioLook,
  renderStudioVideoFrame,
  resolveCanvasSafeBackgroundUrl,
  saveStudioLook,
  type BroadcastVoiceGraph,
  type SelfieSegmentationInstance,
  type StudioBackgroundMode,
  type StudioCompositorBuffers,
  type StudioHostWardrobeHint,
  type StudioLocationOption,
  type StudioLookSettings,
} from '@/lib/vision/desktopCameraStudioEngine'

export type DesktopCaptureMode = 'desktop_camera' | 'desktop_screen' | 'desktop_pip'

export interface DesktopCameraRecordedTake {
  id: string
  takeNumber: number
  blob: Blob
  objectUrl: string
  mimeType: string
  extension: string
  durationSec: number
  recordingSource: DesktopCaptureMode
  createdAt: string
}

export interface DesktopCameraStudioModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  segment: SceneSegment | null
  projectId?: string
  beatLabel?: string
  beatNumber?: number
  dialogueScript?: string
  liveDirection?: LiveShotDirection | null
  /** Existing Continuity Vault Locations from the project (selectable as consistent virtual studio sets). */
  locationReferences?: StudioLocationOption[]
  /** Optional Host/Cast wardrobe hints from Continuity Vault for live-to-AI wardrobe consistency. */
  hostWardrobes?: StudioHostWardrobeHint[]
  /** Optional callback to pin an AI-generated or uploaded Studio Backdrop into the project's Continuity Locations. */
  onSaveStudioLocation?: (loc: {
    name: string
    imageUrl: string
    description?: string
  }) => Promise<void> | void
  onSaveTake: (
    file: File,
    meta: {
      durationSec: number
      recordingSource: DesktopCaptureMode
    }
  ) => Promise<void> | void
}

/** Prefer native MP4 (H.264/AAC) when supported by browser MediaRecorder, else WebM VP9/VP8. */
export function selectPreferredRecordingMime(): { mimeType: string; extension: string } {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return { mimeType: 'video/webm', extension: 'webm' }
  }
  const candidates: Array<{ mimeType: string; extension: string }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ]
  for (const candidate of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
        return candidate
      }
    } catch {
      // Ignore browser-specific MIME probe failures
    }
  }
  return { mimeType: 'video/webm', extension: 'webm' }
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function defaultCaptureModeFromDirection(
  direction?: LiveShotDirection | null
): DesktopCaptureMode {
  if (direction?.recommendedCapture === 'screen') return 'desktop_screen'
  if (direction?.recommendedCapture === 'screen_pip') return 'desktop_pip'
  return 'desktop_camera'
}

type StudioControlTab = 'background' | 'look' | 'voice'

export function DesktopCameraStudioModal({
  open,
  onOpenChange,
  segment,
  projectId,
  beatLabel,
  beatNumber,
  dialogueScript,
  liveDirection,
  locationReferences = [],
  hostWardrobes = [],
  onSaveStudioLocation,
  onSaveTake,
}: DesktopCameraStudioModalProps) {
  const effectiveDirection = liveDirection ?? segment?.liveDirection ?? null

  const initialScriptText = useMemo(() => {
    if (dialogueScript?.trim()) return dialogueScript.trim()
    const segLines = (segment?.dialogueLines || [])
      .map((d) => (d.character ? `${d.character}: ${d.line}` : d.line))
      .filter(Boolean)
      .join('\n\n')
    if (segLines.trim()) return segLines.trim()
    if (segment?.dialoguePortion?.excerpt?.trim()) return segment.dialoguePortion.excerpt.trim()
    return ''
  }, [dialogueScript, segment])

  // Capture & Device State
  const [captureMode, setCaptureMode] = useState<DesktopCaptureMode>(() =>
    defaultCaptureModeFromDirection(effectiveDirection)
  )
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([])
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([])
  const [selectedVideoId, setSelectedVideoId] = useState<string>('')
  const [selectedAudioId, setSelectedAudioId] = useState<string>('')
  const [mirrorPreview, setMirrorPreview] = useState<boolean>(true)
  const [streamReady, setStreamReady] = useState<boolean>(false)
  const [streamError, setStreamError] = useState<string | null>(null)
  const [audioLevel, setAudioLevel] = useState<number>(0)

  // Studio Look, Background & Voice State (persisted per project for consistency!)
  const [studioLook, setStudioLook] = useState<StudioLookSettings>(() =>
    loadSavedStudioLook(projectId)
  )
  const [studioPanelOpen, setStudioPanelOpen] = useState<boolean>(true)
  const [studioTab, setStudioTab] = useState<StudioControlTab>('background')
  const [segmentationStatus, setSegmentationStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [segmentationError, setSegmentationError] = useState<string | null>(null)

  // Custom & AI Studio Backdrop Generation State
  const [customBackdrops, setCustomBackdrops] = useState<StudioLocationOption[]>([])
  const [backdropPrompt, setBackdropPrompt] = useState<string>('')
  const [backdropName, setBackdropName] = useState<string>('Main Creator Studio')
  const [saveGeneratedToContinuity, setSaveGeneratedToContinuity] = useState<boolean>(true)
  const [isGeneratingBackdrop, setIsGeneratingBackdrop] = useState<boolean>(false)
  const [isUploadingBackdrop, setIsUploadingBackdrop] = useState<boolean>(false)
  const backdropUploadInputRef = useRef<HTMLInputElement | null>(null)

  // Recording State
  const [countdownSec, setCountdownSec] = useState<number | null>(null)
  const [useCountdown, setUseCountdown] = useState<boolean>(true)
  const [isRecording, setIsRecording] = useState<boolean>(false)
  const [isPaused, setIsPaused] = useState<boolean>(false)
  const [elapsedSec, setElapsedSec] = useState<number>(0)
  const [takes, setTakes] = useState<DesktopCameraRecordedTake[]>([])
  const [selectedTakeId, setSelectedTakeId] = useState<string | null>(null)
  const [isSavingTake, setIsSavingTake] = useState<boolean>(false)

  // Teleprompter State
  const [prompterVisible, setPrompterVisible] = useState<boolean>(true)
  const [prompterText, setPrompterText] = useState<string>(initialScriptText)
  const [prompterEditing, setPrompterEditing] = useState<boolean>(false)
  const [prompterScrolling, setPrompterScrolling] = useState<boolean>(false)
  const [prompterWpm, setPrompterWpm] = useState<number>(145)
  const [prompterFontSize, setPrompterFontSize] = useState<'sm' | 'md' | 'lg'>('md')
  const [directionExpanded, setDirectionExpanded] = useState<boolean>(Boolean(effectiveDirection))

  // Hardware, Compositor & Timer Refs
  const liveVideoRef = useRef<HTMLVideoElement | null>(null)
  const rawCamVideoRef = useRef<HTMLVideoElement | null>(null)
  const pipScreenVideoRef = useRef<HTMLVideoElement | null>(null)
  const studioCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const pipCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const prompterScrollRef = useRef<HTMLDivElement | null>(null)

  const studioLookRef = useRef<StudioLookSettings>(studioLook)
  studioLookRef.current = studioLook

  const activeStreamsRef = useRef<MediaStream[]>([])
  const compositeStreamRef = useRef<MediaStream | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const recordedChunksRef = useRef<Blob[]>([])
  const audioContextRef = useRef<AudioContext | null>(null)
  const voiceGraphRef = useRef<BroadcastVoiceGraph | null>(null)

  // Segmentation & Background Image Refs
  const segmenterRef = useRef<SelfieSegmentationInstance | null>(null)
  const segmentationMaskRef = useRef<CanvasImageSource | null>(null)
  const segmentationBusyRef = useRef<boolean>(false)
  const lastSegSentAtRef = useRef<number>(0)
  const bgImageRef = useRef<HTMLImageElement | null>(null)
  const compositorBuffersRef = useRef<StudioCompositorBuffers | null>(null)

  const vuRafRef = useRef<number | null>(null)
  const studioRafRef = useRef<number | null>(null)
  const pipRafRef = useRef<number | null>(null)
  const prompterRafRef = useRef<number | null>(null)
  const prompterLastTsRef = useRef<number>(0)
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const accumulatedMsRef = useRef<number>(0)
  const recordingSegmentStartMsRef = useRef<number>(0)
  const takesRef = useRef<DesktopCameraRecordedTake[]>([])
  takesRef.current = takes

  const updateStudioLook = useCallback(
    (patch: Partial<StudioLookSettings>) => {
      setStudioLook((prev) => {
        const next = { ...prev, ...patch }
        saveStudioLook(projectId, next)
        return next
      })
    },
    [projectId]
  )

  // Load saved Studio Look when opening or changing project
  useEffect(() => {
    if (open) {
      setStudioLook(loadSavedStudioLook(projectId))
      setPrompterText(initialScriptText)
      setCaptureMode(defaultCaptureModeFromDirection(effectiveDirection))
      setDirectionExpanded(Boolean(effectiveDirection))
      setStreamError(null)
    }
  }, [open, projectId, initialScriptText, effectiveDirection])

  // Update live Broadcast Voice DSP parameters immediately without resetting streams
  useEffect(() => {
    if (voiceGraphRef.current) {
      voiceGraphRef.current.updateSettings({
        voicePreset: studioLook.voicePreset,
        micGain: studioLook.micGain,
        voiceRumbleFilter: studioLook.voiceRumbleFilter,
      })
    }
  }, [studioLook.voicePreset, studioLook.micGain, studioLook.voiceRumbleFilter])

  // Load selected background image safely with CORS handling
  useEffect(() => {
    const safeUrl = resolveCanvasSafeBackgroundUrl(studioLook.backgroundImageUrl)
    if (!safeUrl) {
      bgImageRef.current = null
      return
    }
    let cancelled = false
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (!cancelled) {
        bgImageRef.current = img
      }
    }
    img.onerror = () => {
      if (!cancelled) {
        bgImageRef.current = null
      }
    }
    img.src = safeUrl
    return () => {
      cancelled = true
    }
  }, [studioLook.backgroundImageUrl])

  // Lazily initialize MediaPipe Selfie Segmentation ONLY when user picks blur or image backdrop
  useEffect(() => {
    const needsAiSeg =
      open &&
      captureMode !== 'desktop_screen' &&
      (studioLook.backgroundMode === 'blur' || studioLook.backgroundMode === 'image')

    if (!needsAiSeg) return
    if (segmenterRef.current) {
      setSegmentationStatus('ready')
      return
    }

    let cancelled = false
    setSegmentationStatus('loading')
    setSegmentationError(null)

    createSelfieSegmenter((mask) => {
      segmentationMaskRef.current = mask
    })
      .then((instance) => {
        if (cancelled) {
          void instance.close?.()
          return
        }
        segmenterRef.current = instance
        setSegmentationStatus('ready')
      })
      .catch((err) => {
        if (cancelled) return
        setSegmentationStatus('error')
        setSegmentationError(
          err instanceof Error
            ? err.message
            : 'AI segmentation could not load. You can still use Green Screen or Original mode.'
        )
      })

    return () => {
      cancelled = true
    }
  }, [open, captureMode, studioLook.backgroundMode])

  const getCompositorBuffers = useCallback((): StudioCompositorBuffers => {
    if (!compositorBuffersRef.current) {
      compositorBuffersRef.current = {
        fgCanvas: document.createElement('canvas'),
        softCanvas: document.createElement('canvas'),
        maskCanvas: document.createElement('canvas'),
      }
    }
    return compositorBuffersRef.current
  }, [])

  const stopAllTimersAndRafs = useCallback(() => {
    if (vuRafRef.current !== null) {
      cancelAnimationFrame(vuRafRef.current)
      vuRafRef.current = null
    }
    if (studioRafRef.current !== null) {
      cancelAnimationFrame(studioRafRef.current)
      studioRafRef.current = null
    }
    if (pipRafRef.current !== null) {
      cancelAnimationFrame(pipRafRef.current)
      pipRafRef.current = null
    }
    if (prompterRafRef.current !== null) {
      cancelAnimationFrame(prompterRafRef.current)
      prompterRafRef.current = null
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current)
      countdownIntervalRef.current = null
    }
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current)
      timerIntervalRef.current = null
    }
  }, [])

  const stopHardwareStreams = useCallback(() => {
    stopAllTimersAndRafs()
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop()
      } catch {
        // Ignore stop errors during teardown
      }
    }
    mediaRecorderRef.current = null

    if (voiceGraphRef.current) {
      voiceGraphRef.current.dispose()
      voiceGraphRef.current = null
    }

    for (const stream of activeStreamsRef.current) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop()
        } catch {
          // Ignore track stop errors
        }
      })
    }
    activeStreamsRef.current = []

    if (compositeStreamRef.current) {
      compositeStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop()
        } catch {
          // Ignore
        }
      })
      compositeStreamRef.current = null
    }

    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {})
      audioContextRef.current = null
    }

    if (liveVideoRef.current) liveVideoRef.current.srcObject = null
    if (rawCamVideoRef.current) rawCamVideoRef.current.srcObject = null
    if (pipScreenVideoRef.current) pipScreenVideoRef.current.srcObject = null

    segmentationMaskRef.current = null
    setStreamReady(false)
    setAudioLevel(0)
    setIsRecording(false)
    setIsPaused(false)
    setCountdownSec(null)
    setPrompterScrolling(false)
  }, [stopAllTimersAndRafs])

  const revokeAllTakes = useCallback(() => {
    for (const take of takesRef.current) {
      try {
        URL.revokeObjectURL(take.objectUrl)
      } catch {
        // Ignore
      }
    }
    setTakes([])
    setSelectedTakeId(null)
  }, [])

  // Cleanup everything on unmount or modal close
  useEffect(() => {
    if (!open) {
      stopHardwareStreams()
      revokeAllTakes()
      if (segmenterRef.current) {
        try {
          void segmenterRef.current.close?.()
        } catch {
          // Ignore
        }
        segmenterRef.current = null
        setSegmentationStatus('idle')
      }
    }
  }, [open, stopHardwareStreams, revokeAllTakes])

  useEffect(() => {
    return () => {
      stopHardwareStreams()
      if (segmenterRef.current) {
        try {
          void segmenterRef.current.close?.()
        } catch {
          // Ignore
        }
        segmenterRef.current = null
      }
      for (const take of takesRef.current) {
        try {
          URL.revokeObjectURL(take.objectUrl)
        } catch {
          // Ignore
        }
      }
    }
  }, [stopHardwareStreams])

  const refreshDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      const vids = devices.filter((d) => d.kind === 'videoinput')
      const auds = devices.filter((d) => d.kind === 'audioinput')
      setVideoDevices(vids)
      setAudioDevices(auds)
      setSelectedVideoId((prev) => prev || vids[0]?.deviceId || '')
      setSelectedAudioId((prev) => prev || auds[0]?.deviceId || '')
    } catch {
      // Ignore device enumeration issues before permission grant
    }
  }, [])

  const startVoiceDspAndVu = useCallback(
    (stream: MediaStream): MediaStreamTrack | null => {
      const audioTracks = stream.getAudioTracks()
      if (audioTracks.length === 0 || typeof window === 'undefined') return null
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!AudioCtx) return audioTracks[0] ?? null
        const ctx = new AudioCtx()
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {})
        }
        audioContextRef.current = ctx
        const graph = buildBroadcastVoiceGraph(ctx, stream, {
          voicePreset: studioLookRef.current.voicePreset,
          micGain: studioLookRef.current.micGain,
          voiceRumbleFilter: studioLookRef.current.voiceRumbleFilter,
        })
        if (!graph) return audioTracks[0] ?? null
        voiceGraphRef.current = graph

        const analyser = graph.analyser
        const data = new Uint8Array(analyser.frequencyBinCount)
        const sample = () => {
          analyser.getByteTimeDomainData(data)
          let peak = 0
          for (let i = 0; i < data.length; i++) {
            const v = Math.abs((data[i] - 128) / 128)
            if (v > peak) peak = v
          }
          setAudioLevel(Math.min(1, peak * 1.85))
          vuRafRef.current = requestAnimationFrame(sample)
        }
        vuRafRef.current = requestAnimationFrame(sample)
        return graph.outputStream.getAudioTracks()[0] ?? audioTracks[0] ?? null
      } catch {
        return audioTracks[0] ?? null
      }
    },
    []
  )

  const startStudioCanvasLoop = useCallback(
    (camVideo: HTMLVideoElement, studioCanvas: HTMLCanvasElement) => {
      studioCanvas.width = 1280
      studioCanvas.height = 720
      const ctx = studioCanvas.getContext('2d')
      const buffers = getCompositorBuffers()

      const tick = (now: number) => {
        const currentLook = studioLookRef.current
        const wantsAiMask =
          currentLook.backgroundMode === 'blur' || currentLook.backgroundMode === 'image'

        // Throttle segmentation inference to ~24fps to keep CPU/GPU smooth while rendering canvas at 30-60fps
        if (
          wantsAiMask &&
          segmenterRef.current &&
          !segmentationBusyRef.current &&
          camVideo.readyState >= 2 &&
          camVideo.videoWidth > 0 &&
          now - lastSegSentAtRef.current >= 40
        ) {
          segmentationBusyRef.current = true
          lastSegSentAtRef.current = now
          segmenterRef.current
            .send({ image: camVideo })
            .catch(() => {})
            .finally(() => {
              segmentationBusyRef.current = false
            })
        }

        if (ctx) {
          renderStudioVideoFrame({
            ctx,
            width: studioCanvas.width,
            height: studioCanvas.height,
            video: camVideo,
            settings: currentLook,
            buffers,
            bgImage: bgImageRef.current,
            segmentationMask: segmentationMaskRef.current,
          })
        }
        studioRafRef.current = requestAnimationFrame(tick)
      }

      studioRafRef.current = requestAnimationFrame(tick)
    },
    [getCompositorBuffers]
  )

  const initCaptureStream = useCallback(
    async (mode: DesktopCaptureMode, videoId?: string, audioId?: string) => {
      stopHardwareStreams()
      setStreamError(null)
      setSelectedTakeId(null)

      if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
        setStreamError('Camera and microphone capture are not supported in this browser.')
        return
      }

      const audioConstraints: MediaTrackConstraints = {
        ...(audioId ? { deviceId: { exact: audioId } } : {}),
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false, // Broadcast DSP handles smooth leveling cleanly
      }

      const videoConstraints: MediaTrackConstraints = {
        ...(videoId ? { deviceId: { exact: videoId } } : { facingMode: 'user' }),
        width: { ideal: 1920, min: 1280 },
        height: { ideal: 1080, min: 720 },
        frameRate: { ideal: 30 },
      }

      try {
        if (mode === 'desktop_camera') {
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraints,
            audio: audioConstraints,
          })
          activeStreamsRef.current = [camStream]

          const rawVid = rawCamVideoRef.current
          const studioCanvas = studioCanvasRef.current
          if (!rawVid || !studioCanvas) {
            throw new Error('Studio video canvas not ready.')
          }

          rawVid.srcObject = camStream
          await rawVid.play().catch(() => {})

          startStudioCanvasLoop(rawVid, studioCanvas)

          const processedAudioTrack = startVoiceDspAndVu(camStream)
          const canvasStream = studioCanvas.captureStream(30)
          const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()]
          if (processedAudioTrack) combinedTracks.push(processedAudioTrack)

          const combined = new MediaStream(combinedTracks)
          compositeStreamRef.current = combined
          if (liveVideoRef.current) {
            liveVideoRef.current.srcObject = combined
            await liveVideoRef.current.play().catch(() => {})
          }
          setStreamReady(true)
          await refreshDevices()
          return
        }

        if (mode === 'desktop_screen') {
          if (!navigator.mediaDevices.getDisplayMedia) {
            throw new Error('Screen recording is not supported in this browser.')
          }
          const displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: 30 } },
            audio: true,
          })
          let micStream: MediaStream | null = null
          try {
            micStream = await navigator.mediaDevices.getUserMedia({
              video: false,
              audio: audioConstraints,
            })
          } catch {
            // Allow screen recording even if mic permission is denied
          }
          const streams = micStream ? [displayStream, micStream] : [displayStream]
          activeStreamsRef.current = streams

          const combinedTracks: MediaStreamTrack[] = [...displayStream.getVideoTracks()]
          const processedAudioTrack = micStream
            ? startVoiceDspAndVu(micStream)
            : startVoiceDspAndVu(displayStream)
          if (processedAudioTrack) combinedTracks.push(processedAudioTrack)

          const combined = new MediaStream(combinedTracks)
          compositeStreamRef.current = combined
          if (liveVideoRef.current) {
            liveVideoRef.current.srcObject = combined
            await liveVideoRef.current.play().catch(() => {})
          }
          setStreamReady(true)
          await refreshDevices()
          return
        }

        // desktop_pip: Screen + Circular Bottom-Right Studio-Processed Webcam PiP
        if (!navigator.mediaDevices.getDisplayMedia) {
          throw new Error('Screen + Camera PiP is not supported in this browser.')
        }
        const [displayStream, camStream] = await Promise.all([
          navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: 30 } },
            audio: true,
          }),
          navigator.mediaDevices.getUserMedia({
            video: {
              ...(videoId ? { deviceId: { exact: videoId } } : { facingMode: 'user' }),
              width: { ideal: 1280 },
              height: { ideal: 720 },
              frameRate: { ideal: 30 },
            },
            audio: audioConstraints,
          }),
        ])
        activeStreamsRef.current = [displayStream, camStream]

        const screenVid = pipScreenVideoRef.current
        const rawVid = rawCamVideoRef.current
        const studioCanvas = studioCanvasRef.current
        const pipCanvas = pipCanvasRef.current
        if (!screenVid || !rawVid || !studioCanvas || !pipCanvas) {
          throw new Error('PiP compositor canvas not ready.')
        }

        screenVid.srcObject = displayStream
        rawVid.srcObject = camStream
        await Promise.all([screenVid.play().catch(() => {}), rawVid.play().catch(() => {})])

        // Process the webcam feed through Studio Background + Color/Appearance first!
        startStudioCanvasLoop(rawVid, studioCanvas)

        pipCanvas.width = 1280
        pipCanvas.height = 720
        const ctx = pipCanvas.getContext('2d')

        const renderPipFrame = () => {
          if (ctx) {
            ctx.fillStyle = '#090d16'
            ctx.fillRect(0, 0, pipCanvas.width, pipCanvas.height)
            if (screenVid.readyState >= 2 && screenVid.videoWidth > 0) {
              const scale = Math.min(
                pipCanvas.width / screenVid.videoWidth,
                pipCanvas.height / screenVid.videoHeight
              )
              const dw = screenVid.videoWidth * scale
              const dh = screenVid.videoHeight * scale
              const dx = (pipCanvas.width - dw) / 2
              const dy = (pipCanvas.height - dh) / 2
              ctx.drawImage(screenVid, dx, dy, dw, dh)
            }
            if (studioCanvas.width > 0 && studioCanvas.height > 0) {
              const pipDiameter = 220
              const margin = 28
              const cx = pipCanvas.width - margin - pipDiameter / 2
              const cy = pipCanvas.height - margin - pipDiameter / 2
              const radius = pipDiameter / 2
              ctx.save()
              ctx.beginPath()
              ctx.arc(cx, cy, radius, 0, Math.PI * 2)
              ctx.closePath()
              ctx.clip()

              const camAspect = studioCanvas.width / studioCanvas.height
              const drawW = camAspect > 1 ? pipDiameter * camAspect : pipDiameter
              const drawH = camAspect > 1 ? pipDiameter : pipDiameter / camAspect
              ctx.drawImage(studioCanvas, cx - drawW / 2, cy - drawH / 2, drawW, drawH)
              ctx.restore()

              ctx.beginPath()
              ctx.arc(cx, cy, radius, 0, Math.PI * 2)
              ctx.lineWidth = 4
              ctx.strokeStyle = '#10b981'
              ctx.stroke()
            }
          }
          pipRafRef.current = requestAnimationFrame(renderPipFrame)
        }
        pipRafRef.current = requestAnimationFrame(renderPipFrame)

        const processedAudioTrack = startVoiceDspAndVu(camStream)
        const canvasStream = pipCanvas.captureStream(30)
        const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()]
        if (processedAudioTrack) combinedTracks.push(processedAudioTrack)

        const combined = new MediaStream(combinedTracks)
        compositeStreamRef.current = combined
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = combined
          await liveVideoRef.current.play().catch(() => {})
        }
        setStreamReady(true)
        await refreshDevices()
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.name === 'NotAllowedError'
              ? 'Camera or microphone permission was denied. Allow access in your browser bar and retry.'
              : err.message
            : 'Unable to start desktop capture.'
        setStreamError(msg)
        stopHardwareStreams()
      }
    },
    [refreshDevices, startStudioCanvasLoop, startVoiceDspAndVu, stopHardwareStreams]
  )

  // Auto-initialize webcam when modal opens in Camera mode
  useEffect(() => {
    if (open && captureMode === 'desktop_camera' && !streamReady && !streamError) {
      void initCaptureStream('desktop_camera', selectedVideoId || undefined, selectedAudioId || undefined)
    }
  }, [open, captureMode, streamReady, streamError, initCaptureStream, selectedVideoId, selectedAudioId])

  // Teleprompter smooth auto-scroll loop
  useEffect(() => {
    if (!prompterScrolling || !prompterVisible) {
      if (prompterRafRef.current !== null) {
        cancelAnimationFrame(prompterRafRef.current)
        prompterRafRef.current = null
      }
      return
    }
    prompterLastTsRef.current = performance.now()
    const step = (now: number) => {
      const dtSec = Math.min(0.1, (now - prompterLastTsRef.current) / 1000)
      prompterLastTsRef.current = now
      const el = prompterScrollRef.current
      if (el) {
        const fontFactor = prompterFontSize === 'lg' ? 1.35 : prompterFontSize === 'sm' ? 0.8 : 1.0
        const pxPerSec = (prompterWpm / 145) * 34 * fontFactor
        el.scrollTop += pxPerSec * dtSec
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) {
          setPrompterScrolling(false)
          return
        }
      }
      prompterRafRef.current = requestAnimationFrame(step)
    }
    prompterRafRef.current = requestAnimationFrame(step)
    return () => {
      if (prompterRafRef.current !== null) {
        cancelAnimationFrame(prompterRafRef.current)
        prompterRafRef.current = null
      }
    }
  }, [prompterScrolling, prompterVisible, prompterWpm, prompterFontSize])

  // Upload custom Studio Backdrop (persisted via /api/upload/image, optional save to Continuity Locations)
  const handleUploadBackdrop = useCallback(
    async (file: File) => {
      setIsUploadingBackdrop(true)
      try {
        const formData = new FormData()
        formData.append('file', file)
        formData.append('projectId', projectId || 'studio-backdrop')

        let imageUrl: string | null = null
        try {
          const res = await fetch('/api/upload/image', { method: 'POST', body: formData })
          const data = await res.json().catch(() => ({}))
          if (res.ok && data?.imageUrl) {
            imageUrl = String(data.imageUrl)
          }
        } catch {
          // Fall back to local Data URL if offline
        }

        if (!imageUrl) {
          imageUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result || ''))
            reader.onerror = () => reject(new Error('Could not read uploaded image'))
            reader.readAsDataURL(file)
          })
        }

        const label = file.name.replace(/\.[^.]+$/, '') || 'Custom Studio Backdrop'
        const newEntry: StudioLocationOption = {
          id: `custom-bg-${Date.now()}`,
          location: label,
          locationDisplay: label,
          imageUrl,
          description: 'Uploaded studio backdrop',
        }
        setCustomBackdrops((prev) => [newEntry, ...prev])
        updateStudioLook({
          backgroundMode: studioLookRef.current.backgroundMode === 'chroma_key' ? 'chroma_key' : 'image',
          backgroundImageUrl: imageUrl,
          backgroundLabel: label,
        })

        if (saveGeneratedToContinuity && onSaveStudioLocation && !imageUrl.startsWith('data:')) {
          await onSaveStudioLocation({
            name: label,
            imageUrl,
            description: 'Custom Desktop Studio Background',
          })
        }
        toast.success(`Studio background "${label}" applied`)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to upload studio background')
      } finally {
        setIsUploadingBackdrop(false)
      }
    },
    [onSaveStudioLocation, projectId, saveGeneratedToContinuity, updateStudioLook]
  )

  // Generate 2K AI Studio Backdrop via existing /api/vision/generate-backdrop (empty set, no people)
  const handleGenerateAiBackdrop = useCallback(async () => {
    const cleanPrompt = backdropPrompt.trim() || STUDIO_AI_BACKDROP_TEMPLATES[0].prompt
    setIsGeneratingBackdrop(true)
    try {
      const res = await fetch('/api/vision/generate-backdrop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: `${cleanPrompt}. Empty studio background set designed for a presenter seated in foreground, eye-level camera angle, natural cinema bokeh depth of field, no people, no text.`,
          mode: 'atmospheric',
          aspectRatio: '16:9',
          ...(projectId ? { projectId } : {}),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.imageUrl) {
        throw new Error(data?.message || data?.error || 'Could not generate studio backdrop')
      }
      const label = backdropName.trim() || 'AI Studio Set'
      const newEntry: StudioLocationOption = {
        id: `ai-bg-${Date.now()}`,
        location: label,
        locationDisplay: label,
        imageUrl: String(data.imageUrl),
        description: cleanPrompt.slice(0, 140),
      }
      setCustomBackdrops((prev) => [newEntry, ...prev])
      updateStudioLook({
        backgroundMode: studioLookRef.current.backgroundMode === 'chroma_key' ? 'chroma_key' : 'image',
        backgroundImageUrl: String(data.imageUrl),
        backgroundLabel: label,
      })
      if (saveGeneratedToContinuity && onSaveStudioLocation) {
        await onSaveStudioLocation({
          name: label,
          imageUrl: String(data.imageUrl),
          description: cleanPrompt.slice(0, 200),
        })
      }
      toast.success(
        saveGeneratedToContinuity && onSaveStudioLocation
          ? `Studio set "${label}" generated & saved to Continuity Locations`
          : `Studio set "${label}" generated & applied`
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Backdrop generation failed')
    } finally {
      setIsGeneratingBackdrop(false)
    }
  }, [backdropName, backdropPrompt, onSaveStudioLocation, projectId, saveGeneratedToContinuity, updateStudioLook])

  const allStudioLocations = useMemo(() => {
    const seen = new Set<string>()
    const merged: Array<StudioLocationOption & { isContinuityVault?: boolean }> = []
    for (const loc of locationReferences) {
      if (!loc?.imageUrl || seen.has(loc.imageUrl)) continue
      seen.add(loc.imageUrl)
      merged.push({ ...loc, isContinuityVault: true })
    }
    for (const loc of customBackdrops) {
      if (!loc?.imageUrl || seen.has(loc.imageUrl)) continue
      seen.add(loc.imageUrl)
      merged.push(loc)
    }
    return merged
  }, [locationReferences, customBackdrops])

  const beginActualRecording = useCallback(() => {
    const stream = compositeStreamRef.current
    if (!stream) {
      setStreamError('Start your camera or screen feed before recording.')
      return
    }
    const { mimeType, extension } = selectPreferredRecordingMime()
    recordedChunksRef.current = []
    accumulatedMsRef.current = 0
    recordingSegmentStartMsRef.current = Date.now()
    setElapsedSec(0)
    setSelectedTakeId(null)

    let recorder: MediaRecorder
    try {
      recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 6_000_000,
      })
    } catch {
      recorder = new MediaRecorder(stream)
    }

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        recordedChunksRef.current.push(ev.data)
      }
    }

    recorder.onstop = () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current)
        timerIntervalRef.current = null
      }
      setIsRecording(false)
      setIsPaused(false)
      setPrompterScrolling(false)

      const finalMs =
        accumulatedMsRef.current +
        (recordingSegmentStartMsRef.current > 0
          ? Math.max(0, Date.now() - recordingSegmentStartMsRef.current)
          : 0)
      recordingSegmentStartMsRef.current = 0
      const durationSec = Math.max(1, Number((finalMs / 1000).toFixed(2)))

      const blob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || mimeType })
      recordedChunksRef.current = []
      if (blob.size === 0) return

      const objectUrl = URL.createObjectURL(blob)
      const takeId = `desktop-take-${Date.now()}`
      setTakes((prev) => {
        const nextTake: DesktopCameraRecordedTake = {
          id: takeId,
          takeNumber: prev.length + 1,
          blob,
          objectUrl,
          mimeType: recorder.mimeType || mimeType,
          extension,
          durationSec,
          recordingSource: captureMode,
          createdAt: new Date().toISOString(),
        }
        return [...prev, nextTake]
      })
      setSelectedTakeId(takeId)
    }

    mediaRecorderRef.current = recorder
    recorder.start(1000)
    setIsRecording(true)
    setIsPaused(false)
    if (prompterVisible && prompterText.trim()) {
      if (prompterScrollRef.current) prompterScrollRef.current.scrollTop = 0
      setPrompterScrolling(true)
    }

    timerIntervalRef.current = setInterval(() => {
      if (recordingSegmentStartMsRef.current > 0) {
        const ms =
          accumulatedMsRef.current + Math.max(0, Date.now() - recordingSegmentStartMsRef.current)
        setElapsedSec(ms / 1000)
      }
    }, 200)
  }, [captureMode, prompterText, prompterVisible])

  const handleStartRecordingClick = useCallback(() => {
    if (isRecording || countdownSec !== null) return
    if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
      void audioContextRef.current.resume().catch(() => {})
    }
    if (!streamReady) {
      void initCaptureStream(captureMode, selectedVideoId || undefined, selectedAudioId || undefined)
      return
    }
    if (!useCountdown) {
      beginActualRecording()
      return
    }
    setCountdownSec(3)
    let remaining = 3
    countdownIntervalRef.current = setInterval(() => {
      remaining -= 1
      if (remaining <= 0) {
        if (countdownIntervalRef.current) {
          clearInterval(countdownIntervalRef.current)
          countdownIntervalRef.current = null
        }
        setCountdownSec(null)
        beginActualRecording()
      } else {
        setCountdownSec(remaining)
      }
    }, 1000)
  }, [
    beginActualRecording,
    captureMode,
    countdownSec,
    initCaptureStream,
    isRecording,
    selectedAudioId,
    selectedVideoId,
    streamReady,
    useCountdown,
  ])

  const handlePauseResume = useCallback(() => {
    const rec = mediaRecorderRef.current
    if (!rec) return
    if (rec.state === 'recording') {
      accumulatedMsRef.current += Math.max(0, Date.now() - recordingSegmentStartMsRef.current)
      recordingSegmentStartMsRef.current = 0
      rec.pause()
      setIsPaused(true)
      setPrompterScrolling(false)
    } else if (rec.state === 'paused') {
      recordingSegmentStartMsRef.current = Date.now()
      rec.resume()
      setIsPaused(false)
      if (prompterVisible && prompterText.trim()) {
        setPrompterScrolling(true)
      }
    }
  }, [prompterText, prompterVisible])

  const handleStopRecording = useCallback(() => {
    const rec = mediaRecorderRef.current
    if (rec && rec.state !== 'inactive') {
      if (rec.state === 'paused') {
        recordingSegmentStartMsRef.current = 0
      }
      rec.stop()
    }
  }, [])

  const handleDeleteTake = useCallback((takeId: string) => {
    setTakes((prev) => {
      const target = prev.find((t) => t.id === takeId)
      if (target) {
        try {
          URL.revokeObjectURL(target.objectUrl)
        } catch {
          // Ignore
        }
      }
      const next = prev.filter((t) => t.id !== takeId)
      setSelectedTakeId((curr) => (curr === takeId ? next[next.length - 1]?.id ?? null : curr))
      return next
    })
  }, [])

  const selectedTake = useMemo(
    () => takes.find((t) => t.id === selectedTakeId) ?? null,
    [takes, selectedTakeId]
  )

  const handleSaveSelectedTake = useCallback(async () => {
    if (!selectedTake || isSavingTake) return
    setIsSavingTake(true)
    try {
      const fileName = `live-shot-${beatNumber ?? 1}-take-${selectedTake.takeNumber}.${selectedTake.extension}`
      const file = new File([selectedTake.blob], fileName, {
        type: selectedTake.mimeType,
        lastModified: Date.now(),
      })
      await onSaveTake(file, {
        durationSec: selectedTake.durationSec,
        recordingSource: selectedTake.recordingSource,
      })
      onOpenChange(false)
    } finally {
      setIsSavingTake(false)
    }
  }, [beatNumber, isSavingTake, onOpenChange, onSaveTake, selectedTake])

  const handleModeSwitch = (nextMode: DesktopCaptureMode) => {
    if (isRecording) return
    setCaptureMode(nextMode)
    void initCaptureStream(nextMode, selectedVideoId || undefined, selectedAudioId || undefined)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[94vh] overflow-hidden flex flex-col border-slate-700 bg-slate-950 text-slate-100 p-0">
        {/* Header */}
        <DialogHeader className="px-5 py-3 border-b border-slate-800 flex-shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30">
                <Video className="w-4 h-4 text-emerald-400" />
              </div>
              <div>
                <DialogTitle className="text-sm font-semibold text-white flex flex-wrap items-center gap-2">
                  Desktop Camera &amp; Teleprompter Studio
                  {beatNumber ? (
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                      Shot #{beatNumber}
                    </span>
                  ) : null}
                  <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    No 15s Cap
                  </span>
                </DialogTitle>
                {beatLabel && (
                  <p className="text-xs text-slate-400 line-clamp-1 mt-0.5">{beatLabel}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* Capture Mode Switcher */}
              <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5">
                {(
                  [
                    { id: 'desktop_camera', label: 'Camera', icon: Camera },
                    { id: 'desktop_screen', label: 'Screen', icon: Monitor },
                    { id: 'desktop_pip', label: 'Screen + Cam PiP', icon: PictureInPicture2 },
                  ] as const
                ).map((m) => {
                  const Icon = m.icon
                  const active = captureMode === m.id
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={isRecording}
                      onClick={() => handleModeSwitch(m.id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                        active
                          ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
                          : 'text-slate-400 hover:text-slate-200',
                        isRecording && 'opacity-50 cursor-not-allowed'
                      )}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{m.label}</span>
                    </button>
                  )
                })}
              </div>

              <button
                type="button"
                onClick={() => setStudioPanelOpen((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                  studioPanelOpen
                    ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                    : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                )}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Studio Filters</span>
              </button>
            </div>
          </div>
        </DialogHeader>

        {/* Hidden Capture & Compositor Elements */}
        <video ref={rawCamVideoRef} className="hidden" muted playsInline autoPlay />
        <video ref={pipScreenVideoRef} className="hidden" muted playsInline autoPlay />
        <canvas ref={studioCanvasRef} className="hidden" />
        <canvas ref={pipCanvasRef} className="hidden" />
        <input
          ref={backdropUploadInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void handleUploadBackdrop(file)
            e.target.value = ''
          }}
        />

        {/* Body: Main Stage + Optional Studio Filters Sidebar */}
        <div className="flex-1 overflow-y-auto p-4">
          <div
            className={cn(
              'grid gap-4',
              studioPanelOpen ? 'grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px]' : 'grid-cols-1'
            )}
          >
            {/* LEFT COLUMN: Direction + Live Monitor + Transport + Takes */}
            <div className="space-y-3 min-w-0">
              {/* Collapsible Live Shot Direction Card */}
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/15">
                <button
                  type="button"
                  onClick={() => setDirectionExpanded((v) => !v)}
                  className="w-full flex items-center justify-between px-3.5 py-2 text-left text-xs font-semibold text-emerald-200"
                >
                  <span className="flex items-center gap-2">
                    <Camera className="w-3.5 h-3.5 text-emerald-400" />
                    Live Shot Direction
                    {effectiveDirection?.targetDurationSec ? (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-200">
                        Target ~{effectiveDirection.targetDurationSec}s
                      </span>
                    ) : null}
                  </span>
                  {directionExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                </button>
                {directionExpanded && (
                  <div className="px-3.5 pb-3 pt-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs border-t border-emerald-500/15">
                    <div className="rounded-lg bg-slate-950/60 p-2">
                      <div className="text-[10px] font-semibold uppercase text-emerald-400">Camera</div>
                      <p className="mt-0.5 text-slate-300">
                        {effectiveDirection?.cameraSetup ||
                          'Eye-level framing, lens centered at upper-third eye line.'}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-950/60 p-2">
                      <div className="text-[10px] font-semibold uppercase text-amber-400">Lighting</div>
                      <p className="mt-0.5 text-slate-300">
                        {effectiveDirection?.lightingSetup ||
                          'Soft key light 45° off-axis, avoid bright backlight behind head.'}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-950/60 p-2">
                      <div className="text-[10px] font-semibold uppercase text-cyan-400">Audio</div>
                      <p className="mt-0.5 text-slate-300">
                        {effectiveDirection?.audioNotes ||
                          'Broadcast Voice DSP active — aim for green-to-amber VU peak.'}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-950/60 p-2">
                      <div className="text-[10px] font-semibold uppercase text-purple-400">
                        Performance
                      </div>
                      <p className="mt-0.5 text-slate-300">
                        {effectiveDirection?.performanceNotes ||
                          'Speak naturally to the lens; pause cleanly before and after your line.'}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Main Stage: Live Studio Monitor or Take Review */}
              <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-800 bg-black">
                {selectedTake ? (
                  <video
                    key={selectedTake.id}
                    src={selectedTake.objectUrl}
                    controls
                    autoPlay
                    className="h-full w-full object-contain bg-black"
                  />
                ) : (
                  <video
                    ref={liveVideoRef}
                    muted
                    playsInline
                    autoPlay
                    className={cn(
                      'h-full w-full object-contain bg-black',
                      captureMode === 'desktop_camera' && mirrorPreview && 'scale-x-[-1]'
                    )}
                  />
                )}

                {/* Preview-Only Rule-of-Thirds & Eye-Line Viewfinder Guide (never burned into recording) */}
                {!selectedTake && studioLook.showFramingGuides && (
                  <div className="pointer-events-none absolute inset-0 z-10">
                    <div className="absolute inset-y-0 left-1/3 border-l border-dashed border-cyan-300/35" />
                    <div className="absolute inset-y-0 left-2/3 border-l border-dashed border-cyan-300/35" />
                    <div className="absolute inset-x-0 top-1/3 border-t border-dashed border-emerald-300/50" />
                    <div className="absolute inset-x-0 top-2/3 border-t border-dashed border-cyan-300/35" />
                    <span className="absolute right-2.5 top-[31%] rounded bg-slate-950/75 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-300">
                      Eye-Line
                    </span>
                  </div>
                )}

                {/* Active Studio Pills (top-left on live monitor) */}
                {!selectedTake && (
                  <div className="pointer-events-none absolute left-3 top-3 z-20 flex flex-wrap items-center gap-1.5">
                    {studioLook.backgroundMode !== 'none' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-950/80 border border-emerald-500/40 px-2.5 py-0.5 text-[10px] font-medium text-emerald-200">
                        <ImageIcon className="w-3 h-3 text-emerald-400" />
                        {studioLook.backgroundMode === 'blur'
                          ? `Bokeh Blur (${studioLook.backgroundBlurPx}px)`
                          : studioLook.backgroundMode === 'chroma_key'
                            ? `${studioLook.chromaKeyColor === 'green' ? 'Green' : 'Blue'} Screen`
                            : studioLook.backgroundLabel || 'Studio Set'}
                      </span>
                    )}
                    {studioLook.colorPreset !== 'natural' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-950/80 border border-cyan-500/40 px-2 py-0.5 text-[10px] font-medium text-cyan-200">
                        <Palette className="w-3 h-3 text-cyan-400" />
                        {STUDIO_COLOR_PRESETS[studioLook.colorPreset]?.label}
                      </span>
                    )}
                    {studioLook.voicePreset !== 'raw' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-950/80 border border-purple-500/40 px-2 py-0.5 text-[10px] font-medium text-purple-200">
                        <Volume2 className="w-3 h-3 text-purple-400" />
                        {studioLook.voicePreset === 'broadcast'
                          ? 'Broadcast Voice'
                          : studioLook.voicePreset === 'podcast_warm'
                            ? 'Podcast Warm'
                            : 'Crisp Presenter'}
                      </span>
                    )}
                    {segmentationStatus === 'loading' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-950/90 border border-amber-500/40 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Loading AI Background…
                      </span>
                    )}
                  </div>
                )}

                {/* Lens-Aligned Auto-Scrolling Teleprompter Overlay */}
                {!selectedTake && prompterVisible && (
                  <div className="absolute top-10 left-1/2 -translate-x-1/2 z-20 w-[min(92%,580px)] rounded-xl border border-slate-700/80 bg-slate-950/78 backdrop-blur-md shadow-xl">
                    <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-800/80 text-[11px]">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-300">
                        <ScrollText className="w-3.5 h-3.5" />
                        Teleprompter (Lens-Aligned)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPrompterScrolling((v) => !v)}
                          className="rounded px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1"
                        >
                          {prompterScrolling ? (
                            <>
                              <Pause className="w-3 h-3" /> Pause
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3" /> Scroll
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPrompterScrolling(false)
                            if (prompterScrollRef.current) prompterScrollRef.current.scrollTop = 0
                          }}
                          title="Reset to top"
                          className="rounded p-1 bg-slate-800 hover:bg-slate-700 text-slate-300"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                        <select
                          aria-label="Teleprompter speed"
                          value={prompterWpm}
                          onChange={(e) => setPrompterWpm(Number(e.target.value))}
                          className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200 border border-slate-700"
                        >
                          <option value={100}>100 WPM</option>
                          <option value={125}>125 WPM</option>
                          <option value={145}>145 WPM</option>
                          <option value={175}>175 WPM</option>
                          <option value={210}>210 WPM</option>
                        </select>
                        <div className="inline-flex rounded bg-slate-800 p-0.5">
                          {(['sm', 'md', 'lg'] as const).map((sz) => (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => setPrompterFontSize(sz)}
                              className={cn(
                                'px-1.5 py-0.5 text-[10px] uppercase rounded',
                                prompterFontSize === sz
                                  ? 'bg-cyan-500/30 text-cyan-200'
                                  : 'text-slate-400'
                              )}
                            >
                              {sz}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setPrompterEditing((v) => !v)}
                          className="rounded px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300"
                        >
                          {prompterEditing ? 'Done' : 'Edit'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrompterVisible(false)}
                          title="Hide teleprompter"
                          className="rounded p-0.5 text-slate-400 hover:text-white"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {prompterEditing ? (
                      <textarea
                        value={prompterText}
                        onChange={(e) => setPrompterText(e.target.value)}
                        rows={4}
                        placeholder="Type or paste your spoken script lines here..."
                        className="w-full bg-transparent px-3.5 py-2.5 text-sm text-white focus:outline-none resize-none"
                      />
                    ) : (
                      <div
                        ref={prompterScrollRef}
                        className={cn(
                          'max-h-28 overflow-y-auto px-4 py-2 text-center leading-relaxed text-white/95 whitespace-pre-line',
                          prompterFontSize === 'sm' && 'text-sm',
                          prompterFontSize === 'md' && 'text-base font-medium',
                          prompterFontSize === 'lg' && 'text-xl font-semibold'
                        )}
                      >
                        {prompterText.trim() ||
                          'No dialogue script on this beat yet. Click "Edit" above to paste talking points.'}
                      </div>
                    )}
                  </div>
                )}

                {/* REC Indicator */}
                {isRecording && (
                  <div className="absolute left-3 bottom-3 z-20 inline-flex items-center gap-2 rounded-full bg-red-600/90 px-3 py-1 text-xs font-bold text-white shadow-lg">
                    <span
                      className={cn(
                        'h-2.5 w-2.5 rounded-full bg-white',
                        !isPaused && 'animate-pulse'
                      )}
                    />
                    <span>{isPaused ? 'PAUSED' : 'REC'}</span>
                    <span className="tabular-nums">{formatTimer(elapsedSec)}</span>
                  </div>
                )}

                {/* Selected Take Banner */}
                {selectedTake && (
                  <div className="absolute left-3 top-3 z-20 inline-flex items-center gap-2 rounded-full bg-slate-950/85 border border-emerald-500/40 px-3 py-1 text-xs font-medium text-emerald-200">
                    <span>
                      Reviewing Take #{selectedTake.takeNumber} ({selectedTake.durationSec.toFixed(1)}s)
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedTakeId(null)}
                      className="text-slate-400 hover:text-white underline ml-1"
                    >
                      Back to Live
                    </button>
                  </div>
                )}

                {/* 3-2-1 Countdown Overlay */}
                {countdownSec !== null && (
                  <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 backdrop-blur-[2px]">
                    <div className="flex h-28 w-28 items-center justify-center rounded-full border-4 border-emerald-400 bg-slate-950/80 text-6xl font-black text-white shadow-2xl">
                      {countdownSec}
                    </div>
                  </div>
                )}

                {/* Error / Permission Prompt Overlay */}
                {!selectedTake && streamError && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-slate-950/90 p-6 text-center">
                    <AlertCircle className="w-8 h-8 text-amber-400" />
                    <p className="max-w-md text-sm text-slate-200">{streamError}</p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        void initCaptureStream(
                          captureMode,
                          selectedVideoId || undefined,
                          selectedAudioId || undefined
                        )
                      }
                      className="bg-emerald-600 hover:bg-emerald-500 text-white"
                    >
                      Retry Capture
                    </Button>
                  </div>
                )}
              </div>

              {/* Device Controls + Live Post-DSP VU Meter + Transport */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {captureMode !== 'desktop_screen' && videoDevices.length > 0 && (
                      <select
                        aria-label="Select camera"
                        disabled={isRecording}
                        value={selectedVideoId}
                        onChange={(e) => {
                          const nextId = e.target.value
                          setSelectedVideoId(nextId)
                          void initCaptureStream(captureMode, nextId, selectedAudioId || undefined)
                        }}
                        className="max-w-[165px] rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
                      >
                        {videoDevices.map((d, i) => (
                          <option key={d.deviceId || i} value={d.deviceId}>
                            {d.label || `Camera ${i + 1}`}
                          </option>
                        ))}
                      </select>
                    )}

                    {audioDevices.length > 0 && (
                      <select
                        aria-label="Select microphone"
                        disabled={isRecording}
                        value={selectedAudioId}
                        onChange={(e) => {
                          const nextId = e.target.value
                          setSelectedAudioId(nextId)
                          void initCaptureStream(captureMode, selectedVideoId || undefined, nextId)
                        }}
                        className="max-w-[165px] rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
                      >
                        {audioDevices.map((d, i) => (
                          <option key={d.deviceId || i} value={d.deviceId}>
                            {d.label || `Microphone ${i + 1}`}
                          </option>
                        ))}
                      </select>
                    )}

                    {captureMode === 'desktop_camera' && (
                      <button
                        type="button"
                        onClick={() => setMirrorPreview((v) => !v)}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs transition-colors',
                          mirrorPreview
                            ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                            : 'border-slate-700 bg-slate-950 text-slate-400'
                        )}
                        title="Mirror live preview only (recorded video stays un-mirrored)"
                      >
                        <FlipHorizontal2 className="w-3.5 h-3.5" />
                        Mirror
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        updateStudioLook({ showFramingGuides: !studioLook.showFramingGuides })
                      }
                      className={cn(
                        'inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs transition-colors',
                        studioLook.showFramingGuides
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                          : 'border-slate-700 bg-slate-950 text-slate-400'
                      )}
                      title="Toggle Rule-of-Thirds & Eye-Line framing overlay (preview only)"
                    >
                      <Grid className="w-3.5 h-3.5" />
                      Guides
                    </button>

                    {!prompterVisible && (
                      <button
                        type="button"
                        onClick={() => setPrompterVisible(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-cyan-300 hover:border-cyan-500/40"
                      >
                        <ScrollText className="w-3.5 h-3.5" />
                        Prompter
                      </button>
                    )}
                  </div>

                  {/* Live Post-DSP Mic VU Meter */}
                  <div className="flex items-center gap-2 min-w-[155px]">
                    <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={cn(
                          'h-full transition-all duration-75 rounded-full',
                          audioLevel > 0.85
                            ? 'bg-red-500'
                            : audioLevel > 0.55
                              ? 'bg-amber-400'
                              : 'bg-emerald-400'
                        )}
                        style={{ width: `${Math.round(audioLevel * 100)}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-400 tabular-nums w-8 text-right">
                      {Math.round(audioLevel * 100)}%
                    </span>
                  </div>
                </div>

                {/* Record Transport Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={useCountdown}
                      disabled={isRecording}
                      onChange={(e) => setUseCountdown(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-950 accent-emerald-500"
                    />
                    3-2-1 Countdown
                  </label>

                  <div className="flex items-center gap-2">
                    {!isRecording ? (
                      <Button
                        type="button"
                        onClick={handleStartRecordingClick}
                        disabled={
                          countdownSec !== null ||
                          (!streamReady && captureMode === 'desktop_camera' && !streamError)
                        }
                        className="bg-red-600 hover:bg-red-500 text-white font-semibold px-5"
                      >
                        <Circle className="w-3.5 h-3.5 mr-1.5 fill-current" />
                        {takes.length > 0 ? 'Record Another Take' : 'Start Recording'}
                      </Button>
                    ) : (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handlePauseResume}
                          className="border-slate-700 text-slate-200"
                        >
                          {isPaused ? (
                            <>
                              <Play className="w-3.5 h-3.5 mr-1.5" /> Resume
                            </>
                          ) : (
                            <>
                              <Pause className="w-3.5 h-3.5 mr-1.5" /> Pause
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          onClick={handleStopRecording}
                          className="bg-slate-100 hover:bg-white text-slate-950 font-semibold px-5"
                        >
                          <Square className="w-3.5 h-3.5 mr-1.5 fill-current" />
                          Stop ({formatTimer(elapsedSec)})
                        </Button>
                      </>
                    )}
                  </div>

                  <div className="text-[11px] text-slate-400">
                    Filters &amp; Voice EQ baked live · 500 MB upload
                  </div>
                </div>
              </div>

              {/* Recorded Session Takes Rail */}
              {takes.length > 0 && (
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-200">
                      Recorded Takes ({takes.length}) — Pick your best take to save to Shot #{beatNumber ?? 1}
                    </span>
                    {selectedTake && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isSavingTake}
                        onClick={() => void handleSaveSelectedTake()}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                      >
                        {isSavingTake ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                            Uploading Take…
                          </>
                        ) : (
                          <>
                            <Upload className="w-3.5 h-3.5 mr-1.5" />
                            Save Take #{selectedTake.takeNumber} ({selectedTake.durationSec.toFixed(1)}s)
                          </>
                        )}
                      </Button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {takes.map((take) => {
                      const active = take.id === selectedTakeId
                      return (
                        <div
                          key={take.id}
                          className={cn(
                            'inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors',
                            active
                              ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-100'
                              : 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedTakeId(take.id)}
                            className="inline-flex items-center gap-1.5 font-medium"
                          >
                            {active && <Check className="w-3 h-3 text-emerald-400" />}
                            <span>Take #{take.takeNumber}</span>
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {take.durationSec.toFixed(1)}s
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTake(take.id)}
                            title="Discard take"
                            className="text-slate-500 hover:text-red-400"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: Studio Background, Appearance Filters & Broadcast Voice DSP */}
            {studioPanelOpen && (
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 flex flex-col overflow-hidden max-h-[680px]">
                {/* 3 Studio Tabs */}
                <div className="grid grid-cols-3 border-b border-slate-800 bg-slate-950/70 p-1 gap-1">
                  {(
                    [
                      { id: 'background', label: 'Background', icon: ImageIcon },
                      { id: 'look', label: 'Look', icon: Palette },
                      { id: 'voice', label: 'Voice', icon: Volume2 },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon
                    const active = studioTab === tab.id
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setStudioTab(tab.id)}
                        className={cn(
                          'inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-colors',
                          active
                            ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                            : 'text-slate-400 hover:text-slate-200'
                        )}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {tab.label}
                      </button>
                    )
                  })}
                </div>

                {/* Tab Body */}
                <div className="flex-1 overflow-y-auto p-3.5 space-y-4 text-xs">
                  {/* TAB 1: STUDIO BACKGROUNDS (Continuity Locations, Upload, AI Generate, Bokeh, Chroma Key) */}
                  {studioTab === 'background' && (
                    <>
                      <div className="space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Background Mode
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(
                            [
                              { id: 'none', label: 'Original Room' },
                              { id: 'blur', label: 'Bokeh Blur' },
                              { id: 'image', label: 'Studio Set' },
                              { id: 'chroma_key', label: 'Green Screen' },
                            ] as const
                          ).map((mode) => {
                            const active = studioLook.backgroundMode === mode.id
                            return (
                              <button
                                key={mode.id}
                                type="button"
                                onClick={() =>
                                  updateStudioLook({
                                    backgroundMode: mode.id as StudioBackgroundMode,
                                    ...(mode.id === 'image' &&
                                    !studioLook.backgroundImageUrl &&
                                    allStudioLocations[0]
                                      ? {
                                          backgroundImageUrl: allStudioLocations[0].imageUrl,
                                          backgroundLabel: allStudioLocations[0].location,
                                        }
                                      : {}),
                                  })
                                }
                                className={cn(
                                  'rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors',
                                  active
                                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-100'
                                    : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                                )}
                              >
                                {mode.label}
                              </button>
                            )
                          })}
                        </div>
                        {segmentationError &&
                          (studioLook.backgroundMode === 'blur' ||
                            studioLook.backgroundMode === 'image') && (
                            <p className="rounded-lg border border-amber-500/30 bg-amber-950/30 px-2.5 py-1.5 text-[11px] text-amber-200">
                              {segmentationError}
                            </p>
                          )}
                      </div>

                      {/* Continuity Vault Locations & Custom Sets */}
                      <div className="space-y-2 pt-2 border-t border-slate-800/80">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                            Continuity Locations ({allStudioLocations.length})
                          </span>
                          <button
                            type="button"
                            disabled={isUploadingBackdrop}
                            onClick={() => backdropUploadInputRef.current?.click()}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[10px] font-semibold text-emerald-300 hover:border-emerald-500/50"
                          >
                            {isUploadingBackdrop ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Upload className="w-3 h-3" />
                            )}
                            Upload
                          </button>
                        </div>

                        {allStudioLocations.length > 0 ? (
                          <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-0.5">
                            {allStudioLocations.map((loc) => {
                              const selected =
                                (studioLook.backgroundMode === 'image' ||
                                  studioLook.backgroundMode === 'chroma_key') &&
                                studioLook.backgroundImageUrl === loc.imageUrl
                              return (
                                <button
                                  key={loc.id}
                                  type="button"
                                  onClick={() =>
                                    updateStudioLook({
                                      backgroundMode:
                                        studioLook.backgroundMode === 'chroma_key'
                                          ? 'chroma_key'
                                          : 'image',
                                      backgroundImageUrl: loc.imageUrl,
                                      backgroundLabel: loc.location || loc.locationDisplay || 'Studio Set',
                                    })
                                  }
                                  className={cn(
                                    'group relative overflow-hidden rounded-lg border text-left transition-all',
                                    selected
                                      ? 'border-emerald-400 ring-1 ring-emerald-400/50'
                                      : 'border-slate-800 hover:border-slate-600'
                                  )}
                                >
                                  <div className="aspect-video w-full bg-slate-950 overflow-hidden">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={loc.imageUrl}
                                      alt={loc.location}
                                      className="h-full w-full object-cover"
                                    />
                                  </div>
                                  <div className="px-1.5 py-1 bg-slate-950/90">
                                    <div className="truncate text-[10px] font-medium text-slate-200">
                                      {loc.location || loc.locationDisplay}
                                    </div>
                                    {loc.isContinuityVault && (
                                      <div className="text-[9px] text-emerald-400">
                                        Continuity Vault
                                      </div>
                                    )}
                                  </div>
                                </button>
                              )
                            })}
                          </div>
                        ) : (
                          <p className="rounded-lg border border-dashed border-slate-800 bg-slate-950/40 px-2.5 py-2 text-[11px] text-slate-400">
                            No Continuity Locations with images yet. Upload a studio backdrop or generate a 2K set below.
                          </p>
                        )}
                      </div>

                      {/* Generate Consistent AI Studio Backdrop */}
                      <div className="space-y-2 pt-2 border-t border-slate-800/80">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                          <Sparkles className="w-3.5 h-3.5" />
                          Generate 2K Studio Backdrop
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {STUDIO_AI_BACKDROP_TEMPLATES.map((tpl) => (
                            <button
                              key={tpl.id}
                              type="button"
                              onClick={() => {
                                setBackdropName(tpl.label)
                                setBackdropPrompt(tpl.prompt)
                              }}
                              className="rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200"
                            >
                              {tpl.label}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={backdropName}
                          onChange={(e) => setBackdropName(e.target.value)}
                          placeholder="Studio Location Name (e.g. Main Podcast Desk)"
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                        />
                        <textarea
                          rows={2}
                          value={backdropPrompt}
                          onChange={(e) => setBackdropPrompt(e.target.value)}
                          placeholder="Describe your consistent studio set (lighting, shelves, aesthetic)..."
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none resize-none"
                        />
                        {onSaveStudioLocation && (
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={saveGeneratedToContinuity}
                              onChange={(e) => setSaveGeneratedToContinuity(e.target.checked)}
                              className="rounded border-slate-700 bg-slate-950 accent-emerald-500"
                            />
                            Pin to Continuity Locations (reusable across episodes)
                          </label>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          disabled={isGeneratingBackdrop}
                          onClick={() => void handleGenerateAiBackdrop()}
                          className="w-full bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold"
                        >
                          {isGeneratingBackdrop ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                              Generating 2K Set…
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                              Generate Studio Backdrop
                            </>
                          )}
                        </Button>
                      </div>

                      {/* Optical Lens Blur, Edge Feather & Chroma Key Tuning */}
                      {studioLook.backgroundMode !== 'none' && (
                        <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
                          <div>
                            <div className="flex justify-between text-[11px] mb-1">
                              <span className="text-slate-300">
                                {studioLook.backgroundMode === 'blur'
                                  ? 'Bokeh Blur Strength'
                                  : 'Backdrop Lens Depth Blur (f/1.8)'}
                              </span>
                              <span className="text-cyan-300 tabular-nums">
                                {studioLook.backgroundBlurPx}px
                              </span>
                            </div>
                            <input
                              type="range"
                              min={studioLook.backgroundMode === 'blur' ? 4 : 0}
                              max={24}
                              value={studioLook.backgroundBlurPx}
                              onChange={(e) =>
                                updateStudioLook({ backgroundBlurPx: Number(e.target.value) })
                              }
                              className="w-full accent-cyan-400"
                            />
                          </div>

                          {(studioLook.backgroundMode === 'blur' ||
                            studioLook.backgroundMode === 'image') && (
                            <div>
                              <div className="flex justify-between text-[11px] mb-1">
                                <span className="text-slate-300">Hair / Edge Feathering</span>
                                <span className="text-cyan-300 tabular-nums">
                                  {studioLook.edgeFeatherPx}px
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={8}
                                value={studioLook.edgeFeatherPx}
                                onChange={(e) =>
                                  updateStudioLook({ edgeFeatherPx: Number(e.target.value) })
                                }
                                className="w-full accent-cyan-400"
                              />
                            </div>
                          )}

                          {studioLook.backgroundMode === 'chroma_key' && (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] text-slate-300">Screen Color</span>
                                <div className="inline-flex rounded-md border border-slate-700 bg-slate-950 p-0.5">
                                  {(['green', 'blue'] as const).map((color) => (
                                    <button
                                      key={color}
                                      type="button"
                                      onClick={() => updateStudioLook({ chromaKeyColor: color })}
                                      className={cn(
                                        'px-2 py-0.5 text-[10px] font-semibold rounded capitalize',
                                        studioLook.chromaKeyColor === color
                                          ? color === 'green'
                                            ? 'bg-emerald-500/30 text-emerald-200'
                                            : 'bg-blue-500/30 text-blue-200'
                                          : 'text-slate-400'
                                      )}
                                    >
                                      {color}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <div>
                                <div className="flex justify-between text-[11px] mb-1">
                                  <span className="text-slate-300">Key Sensitivity</span>
                                  <span className="text-emerald-300 tabular-nums">
                                    {studioLook.chromaKeyTolerance}%
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={20}
                                  max={90}
                                  value={studioLook.chromaKeyTolerance}
                                  onChange={(e) =>
                                    updateStudioLook({
                                      chromaKeyTolerance: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-emerald-400"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}

                  {/* TAB 2: LOOK, APPEARANCE, LIGHTING & FRAMING */}
                  {studioTab === 'look' && (
                    <>
                      <div className="space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Broadcast Color Look
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {STUDIO_COLOR_PRESET_LIST.map((preset) => {
                            const active = studioLook.colorPreset === preset.id
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  updateStudioLook({
                                    colorPreset: preset.id,
                                    vignette: preset.defaultVignette,
                                  })
                                }
                                className={cn(
                                  'flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors',
                                  active
                                    ? 'border-cyan-400 bg-cyan-500/15 text-white'
                                    : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                                )}
                              >
                                <span
                                  className={cn(
                                    'h-4 w-4 rounded-full bg-gradient-to-br shrink-0 border border-white/20',
                                    preset.swatchClass
                                  )}
                                />
                                <span className="text-[11px] font-medium leading-tight">
                                  {preset.label}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      {/* Appearance & Lighting Sliders */}
                      <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Appearance &amp; Lighting
                        </div>
                        {[
                          {
                            label: 'Skin Softening (Pro-Mist)',
                            value: studioLook.skinSoftening,
                            min: 0,
                            max: 100,
                            suffix: '%',
                            key: 'skinSoftening' as const,
                          },
                          {
                            label: 'Virtual Key Light (Exposure)',
                            value: studioLook.exposure,
                            min: -30,
                            max: 30,
                            suffix: '',
                            key: 'exposure' as const,
                          },
                          {
                            label: 'Color Warmth (White Balance)',
                            value: studioLook.warmth,
                            min: -30,
                            max: 30,
                            suffix: '',
                            key: 'warmth' as const,
                          },
                          {
                            label: 'Contrast',
                            value: studioLook.contrast,
                            min: -25,
                            max: 25,
                            suffix: '',
                            key: 'contrast' as const,
                          },
                          {
                            label: 'Wardrobe & Color Pop (Saturation)',
                            value: studioLook.saturation,
                            min: -30,
                            max: 30,
                            suffix: '',
                            key: 'saturation' as const,
                          },
                          {
                            label: 'Cinema Lens Vignette',
                            value: studioLook.vignette,
                            min: 0,
                            max: 60,
                            suffix: '%',
                            key: 'vignette' as const,
                          },
                        ].map((ctrl) => (
                          <div key={ctrl.key}>
                            <div className="flex justify-between text-[11px] mb-0.5">
                              <span className="text-slate-300">{ctrl.label}</span>
                              <span className="text-cyan-300 tabular-nums">
                                {ctrl.value > 0 && ctrl.min < 0 ? `+${ctrl.value}` : ctrl.value}
                                {ctrl.suffix}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={ctrl.min}
                              max={ctrl.max}
                              value={ctrl.value}
                              onChange={(e) =>
                                updateStudioLook({ [ctrl.key]: Number(e.target.value) })
                              }
                              className="w-full accent-cyan-400"
                            />
                          </div>
                        ))}
                      </div>

                      {/* Digital Auto-Framing & Headroom */}
                      <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Framing &amp; Crop
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] mb-0.5">
                            <span className="text-slate-300">Digital Framing Zoom</span>
                            <span className="text-emerald-300 tabular-nums">
                              {studioLook.zoom.toFixed(2)}×
                            </span>
                          </div>
                          <input
                            type="range"
                            min={100}
                            max={150}
                            step={2}
                            value={Math.round(studioLook.zoom * 100)}
                            onChange={(e) =>
                              updateStudioLook({ zoom: Number(e.target.value) / 100 })
                            }
                            className="w-full accent-emerald-400"
                          />
                        </div>
                        {studioLook.zoom > 1.01 && (
                          <div>
                            <div className="flex justify-between text-[11px] mb-0.5">
                              <span className="text-slate-300">Vertical Headroom</span>
                              <span className="text-emerald-300 tabular-nums">
                                {studioLook.panY > 0 ? `+${studioLook.panY}` : studioLook.panY}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-20}
                              max={20}
                              value={studioLook.panY}
                              onChange={(e) =>
                                updateStudioLook({ panY: Number(e.target.value) })
                              }
                              className="w-full accent-emerald-400"
                            />
                          </div>
                        )}
                      </div>

                      {/* Wardrobe Continuity Reference Card */}
                      {hostWardrobes.length > 0 && (
                        <div className="rounded-lg border border-amber-500/25 bg-amber-950/15 p-2.5 space-y-1.5">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
                            <Shirt className="w-3.5 h-3.5 text-amber-400" />
                            Wardrobe Continuity Check
                          </div>
                          {hostWardrobes.slice(0, 2).map((h, i) => (
                            <p key={i} className="text-[11px] text-slate-300 leading-snug">
                              <span className="font-semibold text-white">{h.name}:</span>{' '}
                              {h.wardrobe}
                            </p>
                          ))}
                        </div>
                      )}
                    </>
                  )}

                  {/* TAB 3: BROADCAST VOICE DSP STUDIO */}
                  {studioTab === 'voice' && (
                    <>
                      <div className="space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Live Broadcast Voice EQ &amp; Leveling
                        </div>
                        <div className="space-y-1.5">
                          {STUDIO_VOICE_PRESET_LIST.map((preset) => {
                            const active = studioLook.voicePreset === preset.id
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => updateStudioLook({ voicePreset: preset.id })}
                                className={cn(
                                  'w-full rounded-lg border p-2.5 text-left transition-colors',
                                  active
                                    ? 'border-purple-400 bg-purple-500/15 text-white'
                                    : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                                )}
                              >
                                <div className="text-xs font-semibold">{preset.label}</div>
                                <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                                  {preset.description}
                                </div>
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      <div className="space-y-3 pt-2 border-t border-slate-800/80">
                        <div>
                          <div className="flex justify-between text-[11px] mb-1">
                            <span className="text-slate-300">Mic Input Gain Boost</span>
                            <span className="text-purple-300 tabular-nums">
                              {studioLook.micGain.toFixed(2)}×
                            </span>
                          </div>
                          <input
                            type="range"
                            min={50}
                            max={250}
                            step={5}
                            value={Math.round(studioLook.micGain * 100)}
                            onChange={(e) =>
                              updateStudioLook({ micGain: Number(e.target.value) / 100 })
                            }
                            className="w-full accent-purple-400"
                          />
                        </div>

                        <label className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={studioLook.voiceRumbleFilter}
                            onChange={(e) =>
                              updateStudioLook({ voiceRumbleFilter: e.target.checked })
                            }
                            className="mt-0.5 rounded border-slate-700 bg-slate-950 accent-purple-500"
                          />
                          <div>
                            <div className="text-[11px] font-semibold text-slate-200">
                              85 Hz Rumble &amp; AC Hum Cut
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Removes desk vibrations, HVAC hum, and low-end mic pops live.
                            </div>
                          </div>
                        </label>
                      </div>
                    </>
                  )}
                </div>

                {/* Studio Panel Footer */}
                <div className="px-3.5 py-2 border-t border-slate-800 bg-slate-950/70 flex items-center justify-between text-[10px] text-slate-400">
                  <span>Auto-saved per project</span>
                  <button
                    type="button"
                    onClick={() => {
                      saveStudioLook(projectId, DEFAULT_STUDIO_LOOK_SETTINGS)
                      setStudioLook({ ...DEFAULT_STUDIO_LOOK_SETTINGS })
                      toast.success('Studio look reset to defaults')
                    }}
                    className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
