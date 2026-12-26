'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  ExternalLink,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Grid,
  Image as ImageIcon,
  Info,
  Loader2,
  MapPin,
  Mic,
  Monitor,
  Palette,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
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
  applyOptimalWebcamConstraints,
  buildBroadcastVoiceGraph,
  createSelfieSegmenter,
  createStudioCompositorBuffers,
  createStudioWebGLCompositor,
  createWorkerSelfieSegmenter,
  inspectHardwareCapture,
  loadSavedStudioLook,
  needsStudioCanvasPipeline,
  playStudioChime,
  prepareSegmentationInputCanvas,
  renderStudioVideoFrame,
  resolveCanvasSafeBackgroundUrl,
  saveStudioLook,
  type BroadcastVoiceGraph,
  type HardwareCaptureDiagnostics,
  type SelfieSegmentationInstance,
  type StudioBackgroundMode,
  type StudioCompositorBuffers,
  type StudioHostWardrobeHint,
  type StudioLocationOption,
  type StudioLookSettings,
  type StudioMaskFrame,
  type StudioWebGLCompositor,
  type WorkerSelfieSegmenter,
} from '@/lib/vision/desktopCameraStudioEngine'
import {
  FLOATING_DOCK_STYLES,
  FloatingStudioControlDock,
  type PipBubbleShape,
  type PipBubbleSize,
  type PipCorner,
  type PipLayoutMode,
} from './FloatingStudioControlDock'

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

/**
 * Prefer HD-capable hardware-accelerated MP4 (H.264 High L4.0 / Main L3.1 + AAC)
 * or fast low-CPU WebM (H.264 / VP8 + Opus) over software-heavy VP9 or SD-only
 * Level 3.0 profiles (avc1.42E01E drops frames at 720p/1080p).
 */
export function selectPreferredRecordingMime(
  hasAudio = true
): { mimeType: string; extension: string } {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return { mimeType: 'video/webm', extension: 'webm' }
  }
  const candidates: Array<{ mimeType: string; extension: string }> = hasAudio
    ? [
        { mimeType: 'video/mp4;codecs=avc1.640028,mp4a.40.2', extension: 'mp4' },
        { mimeType: 'video/mp4;codecs=avc1.4D401F,mp4a.40.2', extension: 'mp4' },
        { mimeType: 'video/mp4;codecs=avc1.42001F,mp4a.40.2', extension: 'mp4' },
        { mimeType: 'video/mp4', extension: 'mp4' },
        { mimeType: 'video/webm;codecs=h264,opus', extension: 'webm' },
        { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
        { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
        { mimeType: 'video/webm', extension: 'webm' },
      ]
    : [
        { mimeType: 'video/mp4;codecs=avc1.640028', extension: 'mp4' },
        { mimeType: 'video/mp4;codecs=avc1.4D401F', extension: 'mp4' },
        { mimeType: 'video/mp4', extension: 'mp4' },
        { mimeType: 'video/webm;codecs=h264', extension: 'webm' },
        { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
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

interface CanvasCaptureHandle {
  stream: MediaStream
  track: MediaStreamTrack
  stop: () => void
}

/**
 * Create a constant-rate canvas capture track (`captureStream(fps)`) for MediaRecorder.
 * Paired with our <1ms single-pass WebGL GPU compositor (`preserveDrawingBuffer: true`)
 * and off-thread AI segmentation worker, constant-rate `captureStream(30)` delivers smooth
 * 30fps timestamps without Chrome's `captureStream(0)` + `requestFrame()` PTS drop bug.
 */
function createCanvasRecordingTrack(canvas: HTMLCanvasElement, fps = 30): CanvasCaptureHandle | null {
  if (typeof canvas.captureStream !== 'function') return null
  const timedStream = canvas.captureStream(fps)
  const timedTrack = timedStream.getVideoTracks()[0]
  if (!timedTrack) return null
  return {
    stream: timedStream,
    track: timedTrack,
    stop: () => {
      timedStream.getTracks().forEach((t) => {
        try {
          t.stop()
        } catch {
          // Ignore
        }
      })
    },
  }
}

type CaptureQuality = '1080p' | '720p'

/**
 * Background-safe 30fps heartbeat using an inline Blob Web Worker (immune to
 * browser background-tab timer throttling during Screen / Screen+Cam PiP capture)
 * with automatic `setInterval` fallback if Worker creation is restricted.
 */
function startBackgroundSafeHeartbeat(intervalMs: number, onTick: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  try {
    const workerSrc = `let id = setInterval(() => postMessage(0), ${Math.max(16, Math.round(intervalMs))}); self.onmessage = () => { clearInterval(id); close(); };`
    const blob = new Blob([workerSrc], { type: 'application/javascript' })
    const url = URL.createObjectURL(blob)
    const worker = new Worker(url)
    worker.onmessage = () => onTick()
    return () => {
      try {
        worker.postMessage('stop')
        worker.terminate()
      } catch {
        // Ignore teardown errors
      }
      try {
        URL.revokeObjectURL(url)
      } catch {
        // Ignore
      }
    }
  } catch {
    const id = window.setInterval(onTick, Math.max(16, Math.round(intervalMs)))
    return () => window.clearInterval(id)
  }
}

const TARGET_STUDIO_FPS = 30
const TARGET_STUDIO_FRAME_MS = 1000 / TARGET_STUDIO_FPS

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
  const [captureQuality, setCaptureQuality] = useState<CaptureQuality>('1080p')
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([])
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([])
  const [selectedVideoId, setSelectedVideoId] = useState<string>('')
  const [selectedAudioId, setSelectedAudioId] = useState<string>('')
  const [mirrorPreview, setMirrorPreview] = useState<boolean>(true)
  const [streamReady, setStreamReady] = useState<boolean>(false)
  const [streamError, setStreamError] = useState<string | null>(null)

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

  // Recording & Screen/PiP Navigation State
  const [countdownSec, setCountdownSec] = useState<number | null>(null)
  const [countdownDuration, setCountdownDuration] = useState<0 | 3 | 5>(3)
  const [chimesEnabled, setChimesEnabled] = useState<boolean>(true)
  const [isRecording, setIsRecording] = useState<boolean>(false)
  const [isPaused, setIsPaused] = useState<boolean>(false)
  const [recordingUsesCanvas, setRecordingUsesCanvas] = useState<boolean>(false)
  const [elapsedSec, setElapsedSec] = useState<number>(0)
  const [takes, setTakes] = useState<DesktopCameraRecordedTake[]>([])
  const [selectedTakeId, setSelectedTakeId] = useState<string | null>(null)
  const [isSavingTake, setIsSavingTake] = useState<boolean>(false)

  // Live Screen / PiP Switcher, Floating Always-On-Top Control Dock & Hardware Inspector
  const [pipLayout, setPipLayout] = useState<PipLayoutMode>('screen_pip')
  const [pipCorner, setPipCorner] = useState<PipCorner>('br')
  const [pipSize, setPipSize] = useState<PipBubbleSize>('md')
  const [pipShape, setPipShape] = useState<PipBubbleShape>('circle')
  const [hideMirrorPreview, setHideMirrorPreview] = useState<boolean>(false)
  const [floatingDockContainer, setFloatingDockContainer] = useState<HTMLElement | null>(null)
  const [hardwareInfo, setHardwareInfo] = useState<HardwareCaptureDiagnostics | null>(null)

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
  const vuFillRef = useRef<HTMLDivElement | null>(null)
  const vuLabelRef = useRef<HTMLSpanElement | null>(null)
  const perfBadgeRef = useRef<HTMLSpanElement | null>(null)

  const studioLookRef = useRef<StudioLookSettings>(studioLook)
  studioLookRef.current = studioLook
  const captureQualityRef = useRef<CaptureQuality>(captureQuality)
  captureQualityRef.current = captureQuality
  const pipLayoutRef = useRef<PipLayoutMode>(pipLayout)
  pipLayoutRef.current = pipLayout
  const pipCornerRef = useRef<PipCorner>(pipCorner)
  pipCornerRef.current = pipCorner
  const pipSizeRef = useRef<PipBubbleSize>(pipSize)
  pipSizeRef.current = pipSize
  const pipShapeRef = useRef<PipBubbleShape>(pipShape)
  pipShapeRef.current = pipShape
  const floatingDockWindowRef = useRef<Window | null>(null)

  const isRecordingRef = useRef<boolean>(false)
  const isPausedRef = useRef<boolean>(false)
  const activeStreamsRef = useRef<MediaStream[]>([])
  const rawCamStreamRef = useRef<MediaStream | null>(null)
  const displayStreamRef = useRef<MediaStream | null>(null)
  const processedAudioTrackRef = useRef<MediaStreamTrack | null>(null)
  const recordingCanvasHandleRef = useRef<CanvasCaptureHandle | null>(null)
  const recordingHeartbeatStopRef = useRef<(() => void) | null>(null)
  const studioRenderOneFrameRef = useRef<((now: number, fromHeartbeat?: boolean) => void) | null>(null)
  const pipRenderOneFrameRef = useRef<((now: number, fromHeartbeat?: boolean) => void) | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const recordedChunksRef = useRef<Blob[]>([])
  const audioContextRef = useRef<AudioContext | null>(null)
  const voiceGraphRef = useRef<BroadcastVoiceGraph | null>(null)

  // Off-Thread Worker AI Segmentation, Legacy Fallback & GPU WebGL Compositor Refs
  const workerSegmenterRef = useRef<WorkerSelfieSegmenter | null>(null)
  const workerMaskRef = useRef<StudioMaskFrame | null>(null)
  const segmenterRef = useRef<SelfieSegmentationInstance | null>(null)
  const segmentationMaskRef = useRef<CanvasImageSource | null>(null)
  const segmentationBusyRef = useRef<boolean>(false)
  const lastSegSentAtRef = useRef<number>(0)
  const lastSegVideoTimeRef = useRef<number>(-1)
  const bgImageRef = useRef<HTMLImageElement | null>(null)
  const compositorBuffersRef = useRef<StudioCompositorBuffers | null>(null)
  const webglCompositorRef = useRef<StudioWebGLCompositor | null>(null)
  const webglInitAttemptedRef = useRef<boolean>(false)
  const pipWorkCanvasRef = useRef<HTMLCanvasElement | null>(null)

  const vuIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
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

  // Determine whether Camera mode needs the Studio Compositor Canvas vs zero-lag hardware passthrough
  const useStudioCanvas = useMemo(
    () => captureMode === 'desktop_camera' && needsStudioCanvasPipeline(studioLook),
    [captureMode, studioLook]
  )
  const showStudioCanvasMonitor =
    captureMode === 'desktop_camera' && (isRecording ? recordingUsesCanvas : useStudioCanvas)
  const lockVisualFiltersForDirectRec =
    isRecording && captureMode === 'desktop_camera' && !recordingUsesCanvas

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

  // Lazily initialize Off-Thread Web Worker AI Segmentation ONLY when user picks blur or image backdrop
  useEffect(() => {
    const needsAiSeg =
      open &&
      captureMode !== 'desktop_screen' &&
      (studioLook.backgroundMode === 'blur' || studioLook.backgroundMode === 'image')

    if (!needsAiSeg) return
    if (workerSegmenterRef.current || segmenterRef.current) {
      setSegmentationStatus('ready')
      return
    }

    let cancelled = false
    setSegmentationStatus('loading')
    setSegmentationError(null)

    createWorkerSelfieSegmenter((maskFrame) => {
      workerMaskRef.current = maskFrame
    })
      .then((workerSeg) => {
        if (cancelled) {
          workerSeg.close()
          return
        }
        workerSegmenterRef.current = workerSeg
        setSegmentationStatus('ready')
      })
      .catch(() => {
        if (cancelled) return
        // Automatic fallback to legacy CDN segmenter if Web Workers or Tasks Vision cannot load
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
      })

    return () => {
      cancelled = true
    }
  }, [open, captureMode, studioLook.backgroundMode])

  const getCompositorBuffers = useCallback((): StudioCompositorBuffers => {
    if (!compositorBuffersRef.current) {
      compositorBuffersRef.current = createStudioCompositorBuffers()
    }
    return compositorBuffersRef.current
  }, [])

  const getStudioWebGL = useCallback((canvas: HTMLCanvasElement): StudioWebGLCompositor | null => {
    if (!webglInitAttemptedRef.current) {
      webglInitAttemptedRef.current = true
      webglCompositorRef.current = createStudioWebGLCompositor(canvas)
    }
    return webglCompositorRef.current
  }, [])

  const stopRecordingHelpers = useCallback(() => {
    if (recordingHeartbeatStopRef.current) {
      recordingHeartbeatStopRef.current()
      recordingHeartbeatStopRef.current = null
    }
    if (recordingCanvasHandleRef.current) {
      recordingCanvasHandleRef.current.stop()
      recordingCanvasHandleRef.current = null
    }
  }, [])

  const stopStudioCanvasLoop = useCallback(() => {
    if (studioRafRef.current !== null) {
      cancelAnimationFrame(studioRafRef.current)
      studioRafRef.current = null
    }
    studioRenderOneFrameRef.current = null
  }, [])

  const stopAllTimersAndRafs = useCallback(() => {
    if (vuIntervalRef.current !== null) {
      clearInterval(vuIntervalRef.current)
      vuIntervalRef.current = null
    }
    stopStudioCanvasLoop()
    if (pipRafRef.current !== null) {
      cancelAnimationFrame(pipRafRef.current)
      pipRafRef.current = null
    }
    pipRenderOneFrameRef.current = null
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
    stopRecordingHelpers()
  }, [stopRecordingHelpers, stopStudioCanvasLoop])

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
    rawCamStreamRef.current = null
    displayStreamRef.current = null
    processedAudioTrackRef.current = null

    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {})
      audioContextRef.current = null
    }

    if (liveVideoRef.current) liveVideoRef.current.srcObject = null
    if (rawCamVideoRef.current) rawCamVideoRef.current.srcObject = null
    if (pipScreenVideoRef.current) pipScreenVideoRef.current.srcObject = null

    if (vuFillRef.current) {
      vuFillRef.current.style.width = '0%'
    }
    if (vuLabelRef.current) {
      vuLabelRef.current.textContent = '0%'
    }

    segmentationMaskRef.current = null
    workerMaskRef.current = null
    workerSegmenterRef.current?.resetTemporalState()
    lastSegVideoTimeRef.current = -1
    if (perfBadgeRef.current) {
      perfBadgeRef.current.textContent = ''
    }
    isRecordingRef.current = false
    isPausedRef.current = false
    setStreamReady(false)
    setIsRecording(false)
    setIsPaused(false)
    setRecordingUsesCanvas(false)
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

  const closeFloatingDock = useCallback(() => {
    const win = floatingDockWindowRef.current
    if (win) {
      try {
        if (!win.closed) win.close()
      } catch {
        // Ignore
      }
      floatingDockWindowRef.current = null
    }
    setFloatingDockContainer(null)
  }, [])

  const openOrFocusFloatingDock = useCallback(async () => {
    if (typeof window === 'undefined') return
    const existing = floatingDockWindowRef.current
    if (existing && !existing.closed) {
      try {
        existing.focus()
      } catch {
        // Ignore
      }
      return
    }

    const mountDockIntoWindow = (dockWin: Window) => {
      dockWin.document.title = 'SceneFlow Studio Controls'
      dockWin.document.head.innerHTML = ''
      const style = dockWin.document.createElement('style')
      style.textContent = FLOATING_DOCK_STYLES
      dockWin.document.head.appendChild(style)
      dockWin.document.body.innerHTML = ''
      const root = dockWin.document.createElement('div')
      root.style.width = '100%'
      root.style.height = '100%'
      dockWin.document.body.appendChild(root)

      floatingDockWindowRef.current = dockWin
      setFloatingDockContainer(root)

      const onDockClosed = () => {
        floatingDockWindowRef.current = null
        setFloatingDockContainer(null)
      }
      dockWin.addEventListener('pagehide', onDockClosed)
      dockWin.addEventListener('unload', onDockClosed)
    }

    // 1. Prefer native Always-On-Top Document Picture-in-Picture API (Chrome / Edge 116+)
    const docPip = (
      window as unknown as {
        documentPictureInPicture?: {
          requestWindow: (opts: { width: number; height: number }) => Promise<Window>
        }
      }
    ).documentPictureInPicture

    if (docPip && typeof docPip.requestWindow === 'function') {
      try {
        const pipWin = await docPip.requestWindow({ width: 390, height: 270 })
        mountDockIntoWindow(pipWin)
        return
      } catch {
        // Fall through to popup window fallback
      }
    }

    // 2. Fallback compact popup studio remote for Safari / Firefox
    try {
      const popup = window.open(
        '',
        'sceneflow-studio-controls',
        'popup=yes,width=390,height=275,resizable=yes'
      )
      if (!popup) {
        toast.error('Allow pop-ups to open the Floating Studio Controls window.')
        return
      }
      mountDockIntoWindow(popup)
    } catch {
      toast.error('Could not open Floating Studio Controls window in this browser.')
    }
  }, [])

  // Cleanup everything on unmount or modal close
  useEffect(() => {
    if (!open) {
      closeFloatingDock()
      stopHardwareStreams()
      revokeAllTakes()
      if (workerSegmenterRef.current) {
        workerSegmenterRef.current.close()
        workerSegmenterRef.current = null
      }
      if (segmenterRef.current) {
        try {
          void segmenterRef.current.close?.()
        } catch {
          // Ignore
        }
        segmenterRef.current = null
      }
      if (webglCompositorRef.current) {
        webglCompositorRef.current.dispose()
        webglCompositorRef.current = null
      }
      webglInitAttemptedRef.current = false
      setHardwareInfo(null)
      setHideMirrorPreview(false)
      setSegmentationStatus('idle')
    }
  }, [open, closeFloatingDock, stopHardwareStreams, revokeAllTakes])

  useEffect(() => {
    return () => {
      closeFloatingDock()
      stopHardwareStreams()
      if (workerSegmenterRef.current) {
        workerSegmenterRef.current.close()
        workerSegmenterRef.current = null
      }
      if (segmenterRef.current) {
        try {
          void segmenterRef.current.close?.()
        } catch {
          // Ignore
        }
        segmenterRef.current = null
      }
      if (webglCompositorRef.current) {
        webglCompositorRef.current.dispose()
        webglCompositorRef.current = null
      }
      webglInitAttemptedRef.current = false
      for (const take of takesRef.current) {
        try {
          URL.revokeObjectURL(take.objectUrl)
        } catch {
          // Ignore
        }
      }
    }
  }, [closeFloatingDock, stopHardwareStreams])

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

        // Drive VU meter directly via DOM refs at 20Hz — zero React re-renders during live video capture!
        const analyser = graph.analyser
        const data = new Uint8Array(analyser.frequencyBinCount)
        if (vuIntervalRef.current !== null) {
          clearInterval(vuIntervalRef.current)
        }
        vuIntervalRef.current = setInterval(() => {
          analyser.getByteTimeDomainData(data)
          let peak = 0
          for (let i = 0; i < data.length; i++) {
            const v = Math.abs((data[i] - 128) / 128)
            if (v > peak) peak = v
          }
          const level = Math.min(1, peak * 1.85)
          const pct = Math.round(level * 100)
          if (vuFillRef.current) {
            vuFillRef.current.style.width = `${pct}%`
            vuFillRef.current.className =
              level > 0.85
                ? 'h-full transition-[width] duration-75 rounded-full bg-red-500'
                : level > 0.55
                  ? 'h-full transition-[width] duration-75 rounded-full bg-amber-400'
                  : 'h-full transition-[width] duration-75 rounded-full bg-emerald-400'
          }
          if (vuLabelRef.current) {
            vuLabelRef.current.textContent = `${pct}%`
          }
        }, 50)
        return graph.outputStream.getAudioTracks()[0] ?? audioTracks[0] ?? null
      } catch {
        return audioTracks[0] ?? null
      }
    },
    []
  )

  const triggerAiSegmentationIfNeeded = useCallback(
    (
      camVideo: HTMLVideoElement,
      targetW: number,
      targetH: number,
      currentLook: StudioLookSettings,
      buffers: StudioCompositorBuffers,
      now: number
    ) => {
      const wantsAiMask =
        currentLook.backgroundMode === 'blur' || currentLook.backgroundMode === 'image'
      if (!wantsAiMask || camVideo.readyState < 2 || camVideo.videoWidth <= 0) {
        return
      }

      // Skip duplicate video frames when webcam hasn't delivered a new frame yet
      const videoTime = camVideo.currentTime
      if (videoTime === lastSegVideoTimeRef.current) return

      // PRIMARY: Dedicated off-thread Web Worker (@mediapipe/tasks-vision) — 0ms main-thread blocking!
      if (workerSegmenterRef.current) {
        if (now - lastSegSentAtRef.current < 42) return
        lastSegSentAtRef.current = now
        lastSegVideoTimeRef.current = videoTime
        workerSegmenterRef.current.submitVideoFrame(
          camVideo,
          targetW,
          targetH,
          currentLook,
          buffers,
          now
        )
        return
      }

      // FALLBACK: Legacy main-thread segmenter throttled to ~12fps so 30fps preview & recording never stall
      if (
        !segmenterRef.current ||
        segmentationBusyRef.current ||
        now - lastSegSentAtRef.current < 85
      ) {
        return
      }

      const tinyInput = prepareSegmentationInputCanvas(
        camVideo,
        targetW,
        targetH,
        currentLook,
        buffers
      )
      if (!tinyInput) return

      segmentationBusyRef.current = true
      lastSegSentAtRef.current = now
      lastSegVideoTimeRef.current = videoTime
      segmenterRef.current
        .send({ image: tinyInput })
        .catch(() => {})
        .finally(() => {
          segmentationBusyRef.current = false
        })
    },
    []
  )

  const startStudioCanvasLoop = useCallback(
    (camVideo: HTMLVideoElement, studioCanvas: HTMLCanvasElement) => {
      stopStudioCanvasLoop()

      // Match actual delivered webcam resolution (clamped to selected 1080p/720p cap & even H.264 dims)
      const capW = captureQualityRef.current === '1080p' ? 1920 : 1280
      const capH = captureQualityRef.current === '1080p' ? 1080 : 720
      const syncCanvasSize = () => {
        const vw = camVideo.videoWidth
        const vh = camVideo.videoHeight
        let targetW = capW
        let targetH = capH
        if (vw > 0 && vh > 0) {
          const scale = Math.min(1, capW / vw, capH / vh)
          targetW = Math.max(640, Math.round((vw * scale) / 2) * 2)
          targetH = Math.max(360, Math.round((vh * scale) / 2) * 2)
        }
        if (studioCanvas.width !== targetW || studioCanvas.height !== targetH) {
          studioCanvas.width = targetW
          studioCanvas.height = targetH
        }
      }
      syncCanvasSize()

      const webgl = getStudioWebGL(studioCanvas)
      const fallbackCtx = webgl ? null : studioCanvas.getContext('2d', { alpha: false })
      const buffers = getCompositorBuffers()
      let lastRenderAt = 0
      let fpsWindowStart = performance.now()
      let fpsFrameCount = 0

      const renderOneFrame = (now: number, fromHeartbeat = false) => {
        // Lock to 30fps (prevents 120Hz ProMotion displays from burning 4x GPU/CPU!)
        if (!fromHeartbeat && now - lastRenderAt < TARGET_STUDIO_FRAME_MS - 2) {
          return
        }
        if (fromHeartbeat && now - lastRenderAt < TARGET_STUDIO_FRAME_MS * 0.7) {
          return
        }
        lastRenderAt = now
        syncCanvasSize()

        const currentLook = studioLookRef.current
        triggerAiSegmentationIfNeeded(
          camVideo,
          studioCanvas.width,
          studioCanvas.height,
          currentLook,
          buffers,
          now
        )

        if (webgl) {
          webgl.render({
            video: camVideo,
            settings: currentLook,
            bgImage: bgImageRef.current,
            maskFrame: workerMaskRef.current,
            legacyMask: segmentationMaskRef.current,
          })
        } else if (fallbackCtx) {
          renderStudioVideoFrame({
            ctx: fallbackCtx,
            width: studioCanvas.width,
            height: studioCanvas.height,
            video: camVideo,
            settings: currentLook,
            buffers,
            bgImage: bgImageRef.current,
            maskFrame: workerMaskRef.current,
            segmentationMask: segmentationMaskRef.current,
            maskAlreadyCropped: true,
          })
        }

        // Update preview-only telemetry pill once/sec via DOM ref (0 React re-renders!)
        fpsFrameCount += 1
        const elapsedMs = now - fpsWindowStart
        if (elapsedMs >= 1000) {
          const fps = Math.round((fpsFrameCount * 1000) / elapsedMs)
          fpsFrameCount = 0
          fpsWindowStart = now
          if (perfBadgeRef.current) {
            const resLabel = studioCanvas.height >= 1000 ? '1080p' : '720p'
            const engineLabel = webgl ? 'GPU Studio' : 'Studio 2D'
            perfBadgeRef.current.textContent = `${engineLabel} · ${resLabel} · ${fps} fps`
          }
        }
      }

      studioRenderOneFrameRef.current = renderOneFrame
      renderOneFrame(performance.now(), true)

      const tick = (now: number) => {
        renderOneFrame(now, false)
        studioRafRef.current = requestAnimationFrame(tick)
      }
      studioRafRef.current = requestAnimationFrame(tick)
    },
    [getCompositorBuffers, getStudioWebGL, stopStudioCanvasLoop, triggerAiSegmentationIfNeeded]
  )

  // Dynamically engage/disengage Studio Compositor Canvas in Camera mode without resetting hardware streams!
  useEffect(() => {
    if (!streamReady || captureMode !== 'desktop_camera') return
    const camVideo = liveVideoRef.current
    const studioCanvas = studioCanvasRef.current
    if (showStudioCanvasMonitor && camVideo && studioCanvas) {
      startStudioCanvasLoop(camVideo, studioCanvas)
    } else {
      stopStudioCanvasLoop()
      if (perfBadgeRef.current && camVideo) {
        const resLabel = (camVideo.videoHeight || 720) >= 1000 ? '1080p' : '720p'
        perfBadgeRef.current.textContent = `Direct · ${resLabel} · Zero-Lag`
      }
    }
  }, [
    streamReady,
    captureMode,
    showStudioCanvasMonitor,
    startStudioCanvasLoop,
    stopStudioCanvasLoop,
  ])

  const initCaptureStream = useCallback(
    async (
      mode: DesktopCaptureMode,
      videoId?: string,
      audioId?: string,
      qualityOverride?: CaptureQuality
    ) => {
      stopHardwareStreams()
      setStreamError(null)
      setSelectedTakeId(null)

      if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
        setStreamError('Camera and microphone capture are not supported in this browser.')
        return
      }

      const activeQuality = qualityOverride ?? captureQualityRef.current
      const idealW = activeQuality === '1080p' ? 1920 : 1280
      const idealH = activeQuality === '1080p' ? 1080 : 720

      // Studio 48kHz vocal capture: disable phone-call AEC (`echoCancellation: false`) so vocals stay full-bandwidth & rich!
      const audioConstraints: MediaTrackConstraints = {
        ...(audioId ? { deviceId: { exact: audioId } } : {}),
        echoCancellation: false,
        noiseSuppression: studioLookRef.current.voiceNoiseSuppression,
        autoGainControl: false, // Broadcast DSP handles smooth leveling cleanly
        sampleRate: { ideal: 48000 },
        channelCount: { ideal: 1 },
      }

      const videoConstraints: MediaTrackConstraints = {
        ...(videoId ? { deviceId: { exact: videoId } } : { facingMode: 'user' }),
        width: { ideal: idealW },
        height: { ideal: idealH },
        frameRate: { ideal: 30, max: 30 },
      }

      try {
        if (mode === 'desktop_camera') {
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraints,
            audio: audioConstraints,
          })
          activeStreamsRef.current = [camStream]
          rawCamStreamRef.current = camStream
          void applyOptimalWebcamConstraints(camStream)

          const processedAudioTrack = startVoiceDspAndVu(camStream)
          processedAudioTrackRef.current = processedAudioTrack

          // Attach raw camera video track directly to liveVideoRef (always in-viewport -> zero browser decoder throttling!)
          if (liveVideoRef.current) {
            liveVideoRef.current.srcObject = new MediaStream(camStream.getVideoTracks())
            await liveVideoRef.current.play().catch(() => {})
          }
          setHardwareInfo(inspectHardwareCapture({ camStream }))
          setStreamReady(true)
          await refreshDevices()
          return
        }

        if (mode === 'desktop_screen') {
          if (!navigator.mediaDevices.getDisplayMedia) {
            throw new Error('Screen recording is not supported in this browser.')
          }
          const displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: 30, max: 30 } },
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
          displayStreamRef.current = displayStream

          const processedAudioTrack = micStream
            ? startVoiceDspAndVu(micStream)
            : startVoiceDspAndVu(displayStream)
          processedAudioTrackRef.current = processedAudioTrack

          if (liveVideoRef.current) {
            liveVideoRef.current.srcObject = new MediaStream(displayStream.getVideoTracks())
            await liveVideoRef.current.play().catch(() => {})
          }
          if (perfBadgeRef.current) {
            perfBadgeRef.current.textContent = 'Direct Screen · 30 fps'
          }
          setHardwareInfo(inspectHardwareCapture({ displayStream, micStream }))
          setStreamReady(true)
          await refreshDevices()
          return
        }

        // desktop_pip: Screen + Live Multi-Cam Webcam PiP (rendered directly onto pipCanvasRef — zero captureStream->video lag!)
        if (!navigator.mediaDevices.getDisplayMedia) {
          throw new Error('Screen + Camera PiP is not supported in this browser.')
        }
        const [displayStream, camStream] = await Promise.all([
          navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: 30, max: 30 } },
            audio: true,
          }),
          navigator.mediaDevices.getUserMedia({
            video: {
              ...(videoId ? { deviceId: { exact: videoId } } : { facingMode: 'user' }),
              width: { ideal: 1280 },
              height: { ideal: 720 },
              frameRate: { ideal: 30, max: 30 },
            },
            audio: audioConstraints,
          }),
        ])
        activeStreamsRef.current = [displayStream, camStream]
        displayStreamRef.current = displayStream
        rawCamStreamRef.current = camStream
        void applyOptimalWebcamConstraints(camStream)

        const screenVid = pipScreenVideoRef.current
        const rawVid = rawCamVideoRef.current
        const studioCanvas = studioCanvasRef.current
        const pipCanvas = pipCanvasRef.current
        if (!screenVid || !rawVid || !studioCanvas || !pipCanvas) {
          throw new Error('PiP compositor canvas not ready.')
        }

        screenVid.srcObject = new MediaStream(displayStream.getVideoTracks())
        rawVid.srcObject = new MediaStream(camStream.getVideoTracks())
        await Promise.all([screenVid.play().catch(() => {}), rawVid.play().catch(() => {})])

        // HD 1280x720 studio stage for PiP bubble & crisp Full-Cam live cuts (GPU WebGL <0.5ms!)
        studioCanvas.width = 1280
        studioCanvas.height = 720
        const studioWebGL = getStudioWebGL(studioCanvas)
        const studioFallbackCtx = studioWebGL ? null : studioCanvas.getContext('2d', { alpha: false })
        const buffers = getCompositorBuffers()

        const pipW = activeQuality === '1080p' ? 1920 : 1280
        const pipH = activeQuality === '1080p' ? 1080 : 720
        pipCanvas.width = pipW
        pipCanvas.height = pipH
        const pipCtx = pipCanvas.getContext('2d', { alpha: false })

        if (!pipWorkCanvasRef.current) {
          pipWorkCanvasRef.current = document.createElement('canvas')
        }
        const pipWork = pipWorkCanvasRef.current
        pipWork.width = pipW
        pipWork.height = pipH
        const pipWorkCtx = pipWork.getContext('2d', { alpha: false })

        let lastPipRenderAt = 0
        let pipFpsStart = performance.now()
        let pipFpsCount = 0

        const renderOnePipFrame = (now: number, fromHeartbeat = false) => {
          if (!fromHeartbeat && now - lastPipRenderAt < TARGET_STUDIO_FRAME_MS - 2) return
          if (fromHeartbeat && now - lastPipRenderAt < TARGET_STUDIO_FRAME_MS * 0.7) return
          lastPipRenderAt = now

          if (!pipCtx || !pipWorkCtx) return

          const activeLayout = pipLayoutRef.current
          pipWorkCtx.fillStyle = '#090d16'
          pipWorkCtx.fillRect(0, 0, pipWork.width, pipWork.height)

          // Prepare webcam source only when needed (screen_pip or full_cam)
          let camSource: HTMLVideoElement | HTMLCanvasElement | null = null
          let camSrcW = 0
          let camSrcH = 0

          if (activeLayout !== 'screen_only') {
            const currentLook = studioLookRef.current
            if (
              needsStudioCanvasPipeline(currentLook) &&
              (studioWebGL || studioFallbackCtx) &&
              rawVid.readyState >= 2 &&
              rawVid.videoWidth > 0
            ) {
              triggerAiSegmentationIfNeeded(
                rawVid,
                studioCanvas.width,
                studioCanvas.height,
                currentLook,
                buffers,
                now
              )
              if (studioWebGL) {
                studioWebGL.render({
                  video: rawVid,
                  settings: currentLook,
                  bgImage: bgImageRef.current,
                  maskFrame: workerMaskRef.current,
                  legacyMask: segmentationMaskRef.current,
                })
              } else if (studioFallbackCtx) {
                renderStudioVideoFrame({
                  ctx: studioFallbackCtx,
                  width: studioCanvas.width,
                  height: studioCanvas.height,
                  video: rawVid,
                  settings: currentLook,
                  buffers,
                  bgImage: bgImageRef.current,
                  maskFrame: workerMaskRef.current,
                  segmentationMask: segmentationMaskRef.current,
                  maskAlreadyCropped: true,
                })
              }
              camSource = studioCanvas
              camSrcW = studioCanvas.width
              camSrcH = studioCanvas.height
            } else if (rawVid.readyState >= 2 && rawVid.videoWidth > 0) {
              camSource = rawVid
              camSrcW = rawVid.videoWidth
              camSrcH = rawVid.videoHeight
            }
          }

          if (activeLayout === 'full_cam' && camSource && camSrcW > 0 && camSrcH > 0) {
            // Live Full-Screen Presenter Cut (aspect-cover fill)
            const coverScale = Math.max(pipWork.width / camSrcW, pipWork.height / camSrcH)
            const dw = camSrcW * coverScale
            const dh = camSrcH * coverScale
            pipWorkCtx.drawImage(
              camSource,
              (pipWork.width - dw) / 2,
              (pipWork.height - dh) / 2,
              dw,
              dh
            )
          } else {
            // Draw Shared Screen Full-Frame (letterboxed cleanly)
            if (screenVid.readyState >= 2 && screenVid.videoWidth > 0) {
              const scale = Math.min(
                pipWork.width / screenVid.videoWidth,
                pipWork.height / screenVid.videoHeight
              )
              const dw = screenVid.videoWidth * scale
              const dh = screenVid.videoHeight * scale
              const dx = (pipWork.width - dw) / 2
              const dy = (pipWork.height - dh) / 2
              pipWorkCtx.drawImage(screenVid, dx, dy, dw, dh)
            }

            // Draw Camera PiP Overlay (configurable Corner, Size, and Circle / 16:9 Card Shape)
            if (activeLayout === 'screen_pip' && camSource && camSrcW > 0 && camSrcH > 0) {
              const sizeFactor =
                pipSizeRef.current === 'sm' ? 0.22 : pipSizeRef.current === 'lg' ? 0.38 : 0.3
              const margin = Math.round(pipWork.height * 0.036)
              const corner = pipCornerRef.current
              const strokeW = Math.max(4, Math.round(pipWork.height * 0.005))

              if (pipShapeRef.current === 'rect') {
                const boxH = Math.round(pipWork.height * sizeFactor)
                const boxW = Math.round(boxH * (16 / 9))
                const rx =
                  corner === 'bl' || corner === 'tl' ? margin : pipWork.width - margin - boxW
                const ry =
                  corner === 'tl' || corner === 'tr' ? margin : pipWork.height - margin - boxH
                const cornerR = Math.round(boxH * 0.08)

                pipWorkCtx.save()
                pipWorkCtx.beginPath()
                pipWorkCtx.moveTo(rx + cornerR, ry)
                pipWorkCtx.lineTo(rx + boxW - cornerR, ry)
                pipWorkCtx.quadraticCurveTo(rx + boxW, ry, rx + boxW, ry + cornerR)
                pipWorkCtx.lineTo(rx + boxW, ry + boxH - cornerR)
                pipWorkCtx.quadraticCurveTo(rx + boxW, ry + boxH, rx + boxW - cornerR, ry + boxH)
                pipWorkCtx.lineTo(rx + cornerR, ry + boxH)
                pipWorkCtx.quadraticCurveTo(rx, ry + boxH, rx, ry + boxH - cornerR)
                pipWorkCtx.lineTo(rx, ry + cornerR)
                pipWorkCtx.quadraticCurveTo(rx, ry, rx + cornerR, ry)
                pipWorkCtx.closePath()
                pipWorkCtx.clip()

                const coverScale = Math.max(boxW / camSrcW, boxH / camSrcH)
                const dw = camSrcW * coverScale
                const dh = camSrcH * coverScale
                pipWorkCtx.drawImage(
                  camSource,
                  rx + (boxW - dw) / 2,
                  ry + (boxH - dh) / 2,
                  dw,
                  dh
                )
                pipWorkCtx.restore()

                pipWorkCtx.beginPath()
                pipWorkCtx.moveTo(rx + cornerR, ry)
                pipWorkCtx.lineTo(rx + boxW - cornerR, ry)
                pipWorkCtx.quadraticCurveTo(rx + boxW, ry, rx + boxW, ry + cornerR)
                pipWorkCtx.lineTo(rx + boxW, ry + boxH - cornerR)
                pipWorkCtx.quadraticCurveTo(rx + boxW, ry + boxH, rx + boxW - cornerR, ry + boxH)
                pipWorkCtx.lineTo(rx + cornerR, ry + boxH)
                pipWorkCtx.quadraticCurveTo(rx, ry + boxH, rx, ry + boxH - cornerR)
                pipWorkCtx.lineTo(rx, ry + cornerR)
                pipWorkCtx.quadraticCurveTo(rx, ry, rx + cornerR, ry)
                pipWorkCtx.closePath()
                pipWorkCtx.lineWidth = strokeW
                pipWorkCtx.strokeStyle = '#10b981'
                pipWorkCtx.stroke()
              } else {
                const pipDiameter = Math.round(pipWork.height * sizeFactor)
                const radius = pipDiameter / 2
                const cx =
                  corner === 'bl' || corner === 'tl'
                    ? margin + radius
                    : pipWork.width - margin - radius
                const cy =
                  corner === 'tl' || corner === 'tr'
                    ? margin + radius
                    : pipWork.height - margin - radius

                pipWorkCtx.save()
                pipWorkCtx.beginPath()
                pipWorkCtx.arc(cx, cy, radius, 0, Math.PI * 2)
                pipWorkCtx.closePath()
                pipWorkCtx.clip()

                const camAspect = camSrcW / camSrcH
                const drawW = camAspect > 1 ? pipDiameter * camAspect : pipDiameter
                const drawH = camAspect > 1 ? pipDiameter : pipDiameter / camAspect
                pipWorkCtx.drawImage(camSource, cx - drawW / 2, cy - drawH / 2, drawW, drawH)
                pipWorkCtx.restore()

                pipWorkCtx.beginPath()
                pipWorkCtx.arc(cx, cy, radius, 0, Math.PI * 2)
                pipWorkCtx.lineWidth = strokeW
                pipWorkCtx.strokeStyle = '#10b981'
                pipWorkCtx.stroke()
              }
            }
          }

          // Atomic blit to visible/recorded pipCanvas (never cleared mid-frame!)
          pipCtx.drawImage(pipWork, 0, 0)

          pipFpsCount += 1
          const elapsedMs = now - pipFpsStart
          if (elapsedMs >= 1000) {
            const fps = Math.round((pipFpsCount * 1000) / elapsedMs)
            pipFpsCount = 0
            pipFpsStart = now
            if (perfBadgeRef.current) {
              perfBadgeRef.current.textContent = `PiP · ${activeQuality} · ${fps} fps`
            }
          }
        }

        pipRenderOneFrameRef.current = renderOnePipFrame
        renderOnePipFrame(performance.now(), true)

        const pipTick = (now: number) => {
          renderOnePipFrame(now, false)
          pipRafRef.current = requestAnimationFrame(pipTick)
        }
        pipRafRef.current = requestAnimationFrame(pipTick)

        const processedAudioTrack = startVoiceDspAndVu(camStream)
        processedAudioTrackRef.current = processedAudioTrack

        setHardwareInfo(inspectHardwareCapture({ camStream, displayStream }))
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
    [
      getCompositorBuffers,
      getStudioWebGL,
      refreshDevices,
      startVoiceDspAndVu,
      stopHardwareStreams,
      triggerAiSegmentationIfNeeded,
    ]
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
          backgroundBlurPx: 0,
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
        backgroundBlurPx: 0,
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
    stopRecordingHelpers()

    const audioTrack = processedAudioTrackRef.current
    const tracks: MediaStreamTrack[] = []
    let usesCanvas = false

    if (captureMode === 'desktop_camera') {
      const wantsCanvas = needsStudioCanvasPipeline(studioLookRef.current)
      if (!wantsCanvas) {
        // Zero-copy direct hardware passthrough — lowest possible latency & native 30fps!
        const rawVideoTrack = rawCamStreamRef.current?.getVideoTracks()[0]
        if (!rawVideoTrack) {
          setStreamError('Start your camera feed before recording.')
          return
        }
        tracks.push(rawVideoTrack)
      } else {
        const studioCanvas = studioCanvasRef.current
        if (!studioCanvas) {
          setStreamError('Studio video canvas not ready.')
          return
        }
        const handle = createCanvasRecordingTrack(studioCanvas, TARGET_STUDIO_FPS)
        if (!handle) {
          setStreamError('Canvas recording is not supported in this browser.')
          return
        }
        recordingCanvasHandleRef.current = handle
        tracks.push(handle.track)
        usesCanvas = true
        // Start background-safe 30fps heartbeat so frames never stall if window loses focus
        recordingHeartbeatStopRef.current = startBackgroundSafeHeartbeat(
          TARGET_STUDIO_FRAME_MS,
          () => {
            studioRenderOneFrameRef.current?.(performance.now(), true)
          }
        )
      }
    } else if (captureMode === 'desktop_screen') {
      const screenTrack = displayStreamRef.current?.getVideoTracks()[0]
      if (!screenTrack) {
        setStreamError('Start screen sharing before recording.')
        return
      }
      tracks.push(screenTrack)
    } else {
      // desktop_pip
      const pipCanvas = pipCanvasRef.current
      if (!pipCanvas) {
        setStreamError('PiP compositor canvas not ready.')
        return
      }
      const handle = createCanvasRecordingTrack(pipCanvas, TARGET_STUDIO_FPS)
      if (!handle) {
        setStreamError('Canvas recording is not supported in this browser.')
        return
      }
      recordingCanvasHandleRef.current = handle
      tracks.push(handle.track)
      usesCanvas = true
      // Critical for Screen + Cam PiP: Worker heartbeat keeps 30fps alive when user switches apps!
      recordingHeartbeatStopRef.current = startBackgroundSafeHeartbeat(
        TARGET_STUDIO_FRAME_MS,
        () => {
          pipRenderOneFrameRef.current?.(performance.now(), true)
        }
      )
    }

    if (audioTrack) {
      tracks.push(audioTrack)
    }

    const recordStream = new MediaStream(tracks)
    const { mimeType, extension } = selectPreferredRecordingMime(Boolean(audioTrack))
    recordedChunksRef.current = []
    accumulatedMsRef.current = 0
    recordingSegmentStartMsRef.current = Date.now()
    setElapsedSec(0)
    setSelectedTakeId(null)
    setRecordingUsesCanvas(usesCanvas)

    const targetVideoBps = captureQualityRef.current === '1080p' ? 8_000_000 : 6_000_000
    let recorder: MediaRecorder
    try {
      recorder = new MediaRecorder(recordStream, {
        mimeType,
        videoBitsPerSecond: targetVideoBps,
        audioBitsPerSecond: 192_000,
      })
    } catch {
      try {
        recorder = new MediaRecorder(recordStream, { mimeType })
      } catch {
        recorder = new MediaRecorder(recordStream)
      }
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
      stopRecordingHelpers()
      isRecordingRef.current = false
      isPausedRef.current = false
      setIsRecording(false)
      setIsPaused(false)
      setRecordingUsesCanvas(false)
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
    isRecordingRef.current = true
    isPausedRef.current = false
    // Call start() without a small timeslice so browsers write clean, unfragmented frames & intact MP4/WebM headers
    recorder.start()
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
  }, [captureMode, prompterText, prompterVisible, stopRecordingHelpers])

  const handleStartRecordingClick = useCallback(() => {
    if (isRecording || countdownSec !== null) return
    if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
      void audioContextRef.current.resume().catch(() => {})
    }
    if (!streamReady) {
      void initCaptureStream(captureMode, selectedVideoId || undefined, selectedAudioId || undefined)
      return
    }
    if (countdownDuration <= 0) {
      if (chimesEnabled) playStudioChime('go')
      beginActualRecording()
      return
    }
    setCountdownSec(countdownDuration)
    if (chimesEnabled) playStudioChime('tick')
    let remaining = countdownDuration
    countdownIntervalRef.current = setInterval(() => {
      remaining -= 1
      if (remaining <= 0) {
        if (countdownIntervalRef.current) {
          clearInterval(countdownIntervalRef.current)
          countdownIntervalRef.current = null
        }
        setCountdownSec(null)
        if (chimesEnabled) playStudioChime('go')
        beginActualRecording()
      } else {
        setCountdownSec(remaining)
        if (chimesEnabled) playStudioChime('tick')
      }
    }, 1000)
  }, [
    beginActualRecording,
    captureMode,
    chimesEnabled,
    countdownDuration,
    countdownSec,
    initCaptureStream,
    isRecording,
    selectedAudioId,
    selectedVideoId,
    streamReady,
  ])

  const handlePauseResume = useCallback(() => {
    const rec = mediaRecorderRef.current
    if (!rec) return
    if (rec.state === 'recording') {
      accumulatedMsRef.current += Math.max(0, Date.now() - recordingSegmentStartMsRef.current)
      recordingSegmentStartMsRef.current = 0
      isPausedRef.current = true
      rec.pause()
      setIsPaused(true)
      setPrompterScrolling(false)
    } else if (rec.state === 'paused') {
      recordingSegmentStartMsRef.current = Date.now()
      isPausedRef.current = false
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
      if (chimesEnabled) playStudioChime('stop')
      rec.stop()
    }
  }, [chimesEnabled])

  /** Replace ONLY the shared screen/window/tab track without resetting mic, webcam, or Studio Filters. */
  const handleSwitchSharedScreen = useCallback(async () => {
    if (isRecording) return
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      toast.error('Screen sharing is not supported in this browser.')
      return
    }
    try {
      const nextDisplay = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 30 } },
        audio: true,
      })
      const prevDisplay = displayStreamRef.current
      displayStreamRef.current = nextDisplay

      if (captureMode === 'desktop_pip' && pipScreenVideoRef.current) {
        pipScreenVideoRef.current.srcObject = new MediaStream(nextDisplay.getVideoTracks())
        await pipScreenVideoRef.current.play().catch(() => {})
      } else if (captureMode === 'desktop_screen' && liveVideoRef.current) {
        liveVideoRef.current.srcObject = new MediaStream(nextDisplay.getVideoTracks())
        await liveVideoRef.current.play().catch(() => {})
      }

      activeStreamsRef.current = [
        ...activeStreamsRef.current.filter((s) => s !== prevDisplay),
        nextDisplay,
      ]
      if (prevDisplay) {
        prevDisplay.getTracks().forEach((t) => {
          try {
            t.stop()
          } catch {
            // Ignore
          }
        })
      }
      setHardwareInfo(
        inspectHardwareCapture({
          camStream: rawCamStreamRef.current,
          displayStream: nextDisplay,
        })
      )
      toast.success('Shared screen updated')
    } catch (err) {
      if (err instanceof Error && err.name === 'NotAllowedError') {
        return // User cancelled picker
      }
      toast.error(err instanceof Error ? err.message : 'Could not switch shared screen')
    }
  }, [captureMode, isRecording])

  const cyclePipCorner = useCallback(() => {
    const order: PipCorner[] = ['br', 'bl', 'tl', 'tr']
    setPipCorner((prev) => order[(order.indexOf(prev) + 1) % order.length])
  }, [])

  const focusSceneFlowWindow = useCallback(() => {
    if (typeof window !== 'undefined') {
      try {
        window.focus()
      } catch {
        // Ignore
      }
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
    setHideMirrorPreview(false)
    if (nextMode === 'desktop_screen' || nextMode === 'desktop_pip') {
      setCountdownDuration((prev) => (prev === 3 ? 5 : prev))
    } else {
      setCountdownDuration((prev) => (prev === 5 ? 3 : prev))
    }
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

              {/* Resolution Quality Switcher (1080p Full HD vs 720p Fast HD) */}
              {captureMode !== 'desktop_screen' && (
                <div
                  className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5"
                  title="Capture resolution (1080p Full HD or 720p Fast HD)"
                >
                  {(['1080p', '720p'] as const).map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={isRecording}
                      onClick={() => {
                        if (q === captureQuality) return
                        setCaptureQuality(q)
                        captureQualityRef.current = q
                        void initCaptureStream(
                          captureMode,
                          selectedVideoId || undefined,
                          selectedAudioId || undefined,
                          q
                        )
                      }}
                      className={cn(
                        'rounded-md px-2 py-1 text-[11px] font-semibold transition-colors',
                        captureQuality === q
                          ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                          : 'text-slate-400 hover:text-slate-200',
                        isRecording && 'opacity-50 cursor-not-allowed'
                      )}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}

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

        {/* Hidden File Picker for Custom Studio Backdrop Uploads */}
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

              {/* Main Stage: Zero-Lag Direct Live Monitor / Direct Studio Canvas / Take Review Overlay */}
              <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-800 bg-black">
                {/* PiP Source Decoders — kept in-viewport behind the opaque canvas (NEVER display:none so browsers never throttle decoding!) */}
                <video
                  ref={rawCamVideoRef}
                  aria-hidden="true"
                  muted
                  playsInline
                  autoPlay
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain opacity-[0.001]"
                />
                <video
                  ref={pipScreenVideoRef}
                  aria-hidden="true"
                  muted
                  playsInline
                  autoPlay
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain opacity-[0.001]"
                />

                {/* Direct Hardware Passthrough Video (Camera passthrough & Screen mode — ~16ms latency, never unmounted on take review) */}
                <video
                  ref={liveVideoRef}
                  muted
                  playsInline
                  autoPlay
                  className={cn(
                    'absolute inset-0 h-full w-full object-contain bg-black',
                    captureMode === 'desktop_camera' && mirrorPreview && 'scale-x-[-1]',
                    captureMode === 'desktop_pip' || showStudioCanvasMonitor
                      ? 'opacity-[0.001] pointer-events-none'
                      : 'z-[2] opacity-100'
                  )}
                />

                {/* Direct Studio Compositor Canvas (Camera mode with backgrounds/filters — zero captureStream->video double-hop!) */}
                <canvas
                  ref={studioCanvasRef}
                  className={cn(
                    'absolute inset-0 h-full w-full object-contain bg-black',
                    captureMode === 'desktop_camera' && mirrorPreview && 'scale-x-[-1]',
                    showStudioCanvasMonitor
                      ? 'z-[5] opacity-100'
                      : 'opacity-0 pointer-events-none'
                  )}
                />

                {/* Direct Screen + Cam PiP Compositor Canvas */}
                <canvas
                  ref={pipCanvasRef}
                  className={cn(
                    'absolute inset-0 h-full w-full object-contain bg-black',
                    captureMode === 'desktop_pip'
                      ? 'z-[6] opacity-100'
                      : 'opacity-0 pointer-events-none'
                  )}
                />

                {/* Take Review Overlay (layered cleanly on top so live monitor stays mounted & warm) */}
                {selectedTake && (
                  <video
                    key={selectedTake.id}
                    src={selectedTake.objectUrl}
                    controls
                    autoPlay
                    className="absolute inset-0 z-20 h-full w-full object-contain bg-black"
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

                {/* Preview-Only Live Pipeline & FPS Telemetry Pill (top-right, never recorded) */}
                {!selectedTake && streamReady && (
                  <div className="pointer-events-none absolute right-3 top-3 z-20">
                    <span
                      ref={perfBadgeRef}
                      className="inline-flex items-center rounded-full bg-slate-950/80 border border-slate-700/80 px-2.5 py-0.5 text-[10px] font-mono text-slate-300 tabular-nums"
                    >
                      {captureQuality} · 30 fps
                    </span>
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
                  <div className="absolute left-3 top-3 z-30 inline-flex items-center gap-2 rounded-full bg-slate-950/85 border border-emerald-500/40 px-3 py-1 text-xs font-medium text-emerald-200">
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
                  <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/55 backdrop-blur-[2px]">
                    <div className="flex h-28 w-28 items-center justify-center rounded-full border-4 border-emerald-400 bg-slate-950/80 text-6xl font-black text-white shadow-2xl">
                      {countdownSec}
                    </div>
                  </div>
                )}

                {/* Mirror-Shield Overlay for Screen / PiP when sharing the active monitor */}
                {!selectedTake && hideMirrorPreview && captureMode !== 'desktop_camera' && (
                  <div className="absolute inset-0 z-[15] flex flex-col items-center justify-center gap-3 bg-slate-950/95 p-6 text-center">
                    <Monitor className="w-8 h-8 text-emerald-400" />
                    <div className="space-y-1 max-w-md">
                      <p className="text-sm font-semibold text-white">
                        Preview Hidden to Avoid Screen Mirror Loop
                      </p>
                      <p className="text-xs text-slate-400">
                        Your shared screen{captureMode === 'desktop_pip' ? ' and webcam PiP are' : ' is'} still recording at full quality. Pop out the Always-on-Top Floating Controls and switch to your target window.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void openOrFocusFloatingDock()}
                        className="bg-cyan-600 hover:bg-cyan-500 text-white"
                      >
                        <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
                        {floatingDockContainer ? 'Focus Floating Controls' : 'Pop Out Floating Controls'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setHideMirrorPreview(false)}
                        className="border-slate-700 text-slate-200"
                      >
                        <Eye className="w-3.5 h-3.5 mr-1.5" />
                        Show Preview
                      </Button>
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

              {/* Screen & PiP Navigation, Always-On-Top Floating Dock & Live Multi-Cam Layout Bar */}
              {(captureMode === 'desktop_screen' || captureMode === 'desktop_pip') && (
                <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/15 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void openOrFocusFloatingDock()}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors',
                          floatingDockContainer
                            ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
                            : 'border-cyan-500/50 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30'
                        )}
                        title="Open an Always-On-Top floating control dock so you can record, cut layouts, and jump back to SceneFlow while presenting another app"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>
                          {floatingDockContainer
                            ? 'Floating Controls Open · Focus'
                            : 'Pop Out Floating Controls'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={isRecording}
                        onClick={() => void handleSwitchSharedScreen()}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500',
                          isRecording && 'opacity-45 cursor-not-allowed'
                        )}
                        title="Pick a different screen, window, or browser tab without losing mic/camera"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Switch Screen / Window</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setHideMirrorPreview((v) => !v)}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs transition-colors',
                          hideMirrorPreview
                            ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                            : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600'
                        )}
                        title="Hide live preview to avoid infinite mirror effect when sharing this screen"
                      >
                        {hideMirrorPreview ? (
                          <>
                            <Eye className="w-3.5 h-3.5" /> Show Preview
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" /> Hide Mirror
                          </>
                        )}
                      </button>
                    </div>

                    {hardwareInfo?.displayLabel && (
                      <span
                        className="max-w-[200px] truncate rounded-md bg-slate-950/80 border border-slate-800 px-2 py-1 text-[10px] text-slate-300"
                        title={hardwareInfo.displayLabel}
                      >
                        Sharing: {hardwareInfo.displayLabel}
                      </span>
                    )}
                  </div>

                  {/* Live PiP Multi-Cam Scene Switcher, Corner, Size & Shape (usable live during recording!) */}
                  {captureMode === 'desktop_pip' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-cyan-500/15 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Live Layout
                        </span>
                        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5">
                          {(
                            [
                              { id: 'screen_pip', label: 'Screen + Cam' },
                              { id: 'screen_only', label: 'Screen Only' },
                              { id: 'full_cam', label: 'Full Cam' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setPipLayout(opt.id)}
                              className={cn(
                                'rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors',
                                pipLayout === opt.id
                                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-500/40'
                                  : 'text-slate-400 hover:text-slate-200'
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {pipLayout === 'screen_pip' && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5">
                            {(
                              [
                                { id: 'tl', label: 'TL' },
                                { id: 'tr', label: 'TR' },
                                { id: 'bl', label: 'BL' },
                                { id: 'br', label: 'BR' },
                              ] as const
                            ).map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => setPipCorner(c.id)}
                                className={cn(
                                  'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                  pipCorner === c.id
                                    ? 'bg-cyan-500/25 text-cyan-200'
                                    : 'text-slate-400 hover:text-slate-200'
                                )}
                                title={`Position camera in ${c.label.toUpperCase()} corner`}
                              >
                                {c.label}
                              </button>
                            ))}
                          </div>

                          <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5">
                            {(
                              [
                                { id: 'sm', label: 'S' },
                                { id: 'md', label: 'M' },
                                { id: 'lg', label: 'L' },
                              ] as const
                            ).map((sz) => (
                              <button
                                key={sz.id}
                                type="button"
                                onClick={() => setPipSize(sz.id)}
                                className={cn(
                                  'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                  pipSize === sz.id
                                    ? 'bg-cyan-500/25 text-cyan-200'
                                    : 'text-slate-400 hover:text-slate-200'
                                )}
                              >
                                {sz.label}
                              </button>
                            ))}
                          </div>

                          <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5">
                            {(
                              [
                                { id: 'circle', label: 'Circle' },
                                { id: 'rect', label: '16:9' },
                              ] as const
                            ).map((sh) => (
                              <button
                                key={sh.id}
                                type="button"
                                onClick={() => setPipShape(sh.id)}
                                className={cn(
                                  'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                  pipShape === sh.id
                                    ? 'bg-cyan-500/25 text-cyan-200'
                                    : 'text-slate-400 hover:text-slate-200'
                                )}
                              >
                                {sh.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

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

                  {/* Live Post-DSP Mic VU Meter (DOM ref-driven at 20Hz — zero React re-renders) */}
                  <div className="flex items-center gap-2 min-w-[155px]">
                    <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        ref={vuFillRef}
                        className="h-full transition-[width] duration-75 rounded-full bg-emerald-400"
                        style={{ width: '0%' }}
                      />
                    </div>
                    <span
                      ref={vuLabelRef}
                      className="text-[10px] text-slate-400 tabular-nums w-8 text-right"
                    >
                      0%
                    </span>
                  </div>
                </div>

                {/* Record Transport Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="text-[11px] text-slate-400">Countdown:</span>
                    <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5">
                      {([0, 3, 5] as const).map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          disabled={isRecording}
                          onClick={() => setCountdownDuration(sec)}
                          className={cn(
                            'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                            countdownDuration === sec
                              ? 'bg-emerald-500/25 text-emerald-200'
                              : 'text-slate-400 hover:text-slate-200',
                            isRecording && 'opacity-45 cursor-not-allowed'
                          )}
                        >
                          {sec === 0 ? 'Off' : `${sec}s`}
                        </button>
                      ))}
                    </div>
                    <label
                      className="inline-flex items-center gap-1 text-[11px] text-slate-400 cursor-pointer select-none"
                      title="Play subtle local start/stop chimes (never recorded) so you know when recording begins after switching windows"
                    >
                      <input
                        type="checkbox"
                        checked={chimesEnabled}
                        onChange={(e) => setChimesEnabled(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-950 accent-emerald-500"
                      />
                      Chimes
                    </label>
                  </div>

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
                  {lockVisualFiltersForDirectRec && studioTab !== 'voice' && (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-950/30 px-2.5 py-2 text-[11px] text-amber-200 leading-snug">
                      Recording in zero-lag Direct Camera mode — stop recording to enable visual backgrounds or look filters. Broadcast Voice EQ stays live.
                    </div>
                  )}

                  {/* TAB 1: STUDIO BACKGROUNDS (Continuity Locations, Upload, AI Generate, Bokeh, Chroma Key) */}
                  {studioTab === 'background' && (
                    <fieldset
                      disabled={lockVisualFiltersForDirectRec}
                      className={cn('space-y-4', lockVisualFiltersForDirectRec && 'opacity-50')}
                    >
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
                                    ...(mode.id === 'blur'
                                      ? {
                                          backgroundBlurPx: Math.max(
                                            10,
                                            studioLook.backgroundBlurPx || 12
                                          ),
                                        }
                                      : mode.id === 'image' || mode.id === 'chroma_key'
                                        ? {
                                            // Keep Studio Sets razor-sharp by default when switching from Bokeh Blur
                                            ...(studioLook.backgroundMode === 'blur'
                                              ? { backgroundBlurPx: 0 }
                                              : {}),
                                          }
                                        : {}),
                                    ...(mode.id === 'image' &&
                                    !studioLook.backgroundImageUrl &&
                                    allStudioLocations[0]
                                      ? {
                                          backgroundImageUrl: allStudioLocations[0].imageUrl,
                                          backgroundLabel: allStudioLocations[0].location,
                                          backgroundBlurPx: 0,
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
                                      backgroundBlurPx: 0,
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
                                {studioLook.backgroundBlurPx === 0
                                  ? '0px (Sharp)'
                                  : `${studioLook.backgroundBlurPx}px`}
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
                    </fieldset>
                  )}

                  {/* TAB 2: LOOK, APPEARANCE, LIGHTING & FRAMING */}
                  {studioTab === 'look' && (
                    <fieldset
                      disabled={lockVisualFiltersForDirectRec}
                      className={cn('space-y-4', lockVisualFiltersForDirectRec && 'opacity-50')}
                    >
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
                            label: 'Close-Up Detail Clarity (Sharpness)',
                            value: studioLook.sharpness || 0,
                            min: 0,
                            max: 100,
                            suffix: '%',
                            key: 'sharpness' as const,
                          },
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

                      {/* Hardware Camera Quality Inspector (actual delivered resolution + close-up tip) */}
                      {hardwareInfo && hardwareInfo.cameraHeight > 0 && (
                        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="inline-flex items-center gap-1 font-semibold text-slate-200">
                              <Info className="w-3.5 h-3.5 text-cyan-400" />
                              Camera Hardware
                            </span>
                            <span
                              className={cn(
                                'font-mono text-[10px] font-semibold',
                                hardwareInfo.isLowResHardware ? 'text-amber-300' : 'text-emerald-300'
                              )}
                            >
                              {hardwareInfo.cameraWidth}×{hardwareInfo.cameraHeight}
                              {hardwareInfo.cameraFps > 0 ? ` @ ${hardwareInfo.cameraFps}fps` : ''}
                            </span>
                          </div>
                          {hardwareInfo.cameraLabel && (
                            <p className="text-[10px] text-slate-400 truncate">
                              {hardwareInfo.cameraLabel}
                            </p>
                          )}
                          {hardwareInfo.isLowResHardware ? (
                            <p className="text-[10px] text-amber-200/90 leading-snug pt-0.5">
                              Your active camera maxes out at {hardwareInfo.cameraHeight}p. Boost{' '}
                              <span className="font-semibold text-white">Close-Up Detail Clarity</span>{' '}
                              above, add front key light, or select an iPhone (Continuity Camera) / 1080p USB webcam for razor-sharp close-ups.
                            </p>
                          ) : (
                            <p className="text-[10px] text-slate-400 leading-snug pt-0.5">
                              Full HD sensor active. For sharpest close-ups, add soft front lighting and dial{' '}
                              <span className="text-slate-200">Close-Up Detail Clarity</span> to 20–35%.
                            </p>
                          )}
                        </div>
                      )}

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
                    </fieldset>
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

                        <label className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            disabled={isRecording}
                            checked={studioLook.voiceNoiseSuppression}
                            onChange={(e) => {
                              const nextVal = e.target.checked
                              updateStudioLook({ voiceNoiseSuppression: nextVal })
                              studioLookRef.current = {
                                ...studioLookRef.current,
                                voiceNoiseSuppression: nextVal,
                              }
                              if (streamReady && !isRecording) {
                                void initCaptureStream(
                                  captureMode,
                                  selectedVideoId || undefined,
                                  selectedAudioId || undefined
                                )
                              }
                            }}
                            className="mt-0.5 rounded border-slate-700 bg-slate-950 accent-purple-500"
                          />
                          <div>
                            <div className="text-[11px] font-semibold text-slate-200">
                              Room Noise Suppression
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Keep ON for laptop fans. Turn OFF in quiet rooms or with USB/XLR studio mics for richer vocal warmth.
                            </div>
                          </div>
                        </label>

                        {/* Studio Audio Hardware Diagnostics */}
                        <div className="rounded-lg border border-purple-500/20 bg-purple-950/15 p-2.5 space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-purple-200">Studio Audio Chain</span>
                            <span className="font-mono text-[10px] text-emerald-300">
                              {hardwareInfo?.micSampleRate
                                ? `${Math.round(hardwareInfo.micSampleRate / 1000)} kHz`
                                : '48 kHz'}{' '}
                              · AEC Off
                            </span>
                          </div>
                          {hardwareInfo?.micLabel && (
                            <p className="text-[10px] text-slate-400 truncate">
                              {hardwareInfo.micLabel}
                            </p>
                          )}
                          <p className="text-[10px] text-slate-400 leading-snug">
                            {hardwareInfo?.isBuiltInMic
                              ? 'Phone-call echo cancellation is disabled for full vocal bandwidth. For podcast-grade close-ups, a USB mic or lavalier eliminates room reverb.'
                              : 'Full-bandwidth 48 kHz studio mono capture with Broadcast Voice EQ & compressor.'}
                          </p>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Studio Panel Footer */}
                <div className="px-3.5 py-2 border-t border-slate-800 bg-slate-950/70 flex items-center justify-between text-[10px] text-slate-400">
                  <span>Auto-saved per project</span>
                  <button
                    type="button"
                    disabled={isRecording}
                    onClick={() => {
                      saveStudioLook(projectId, DEFAULT_STUDIO_LOOK_SETTINGS)
                      setStudioLook({ ...DEFAULT_STUDIO_LOOK_SETTINGS })
                      toast.success('Studio look reset to defaults')
                    }}
                    className={cn(
                      'inline-flex items-center gap-1 text-slate-300 hover:text-white',
                      isRecording && 'opacity-40 cursor-not-allowed'
                    )}
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Always-On-Top Floating Studio Control Dock Portal (Document PiP / Popup Remote) */}
        <FloatingStudioControlDock
          container={floatingDockContainer}
          captureMode={captureMode}
          isRecording={isRecording}
          isPaused={isPaused}
          countdownSec={countdownSec}
          elapsedFormatted={formatTimer(elapsedSec)}
          pipLayout={pipLayout}
          pipCorner={pipCorner}
          displayLabel={hardwareInfo?.displayLabel ?? null}
          prompterText={prompterText}
          onStartRecording={handleStartRecordingClick}
          onPauseResume={handlePauseResume}
          onStopRecording={handleStopRecording}
          onSetPipLayout={setPipLayout}
          onCyclePipCorner={cyclePipCorner}
          onSwitchSharedScreen={() => void handleSwitchSharedScreen()}
          onFocusSceneFlow={focusSceneFlowWindow}
          onCloseDock={closeFloatingDock}
        />
      </DialogContent>
    </Dialog>
  )
}
