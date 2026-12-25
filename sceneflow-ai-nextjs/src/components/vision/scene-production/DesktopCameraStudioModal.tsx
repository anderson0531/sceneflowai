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
  Loader2,
  Mic,
  Monitor,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  ScrollText,
  Square,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import type { LiveShotDirection } from '@/lib/production/productionStrategy'
import type { SceneSegment } from './types'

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
  beatLabel?: string
  beatNumber?: number
  dialogueScript?: string
  liveDirection?: LiveShotDirection | null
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

export function DesktopCameraStudioModal({
  open,
  onOpenChange,
  segment,
  beatLabel,
  beatNumber,
  dialogueScript,
  liveDirection,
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

  // Hardware & Timer Refs
  const liveVideoRef = useRef<HTMLVideoElement | null>(null)
  const pipScreenVideoRef = useRef<HTMLVideoElement | null>(null)
  const pipCamVideoRef = useRef<HTMLVideoElement | null>(null)
  const pipCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const prompterScrollRef = useRef<HTMLDivElement | null>(null)

  const activeStreamsRef = useRef<MediaStream[]>([])
  const compositeStreamRef = useRef<MediaStream | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const recordedChunksRef = useRef<Blob[]>([])
  const audioContextRef = useRef<AudioContext | null>(null)
  const vuRafRef = useRef<number | null>(null)
  const pipRafRef = useRef<number | null>(null)
  const prompterRafRef = useRef<number | null>(null)
  const prompterLastTsRef = useRef<number>(0)
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const accumulatedMsRef = useRef<number>(0)
  const recordingSegmentStartMsRef = useRef<number>(0)
  const takesRef = useRef<DesktopCameraRecordedTake[]>([])
  takesRef.current = takes

  // Sync script text & recommended capture mode when opening on a new beat
  useEffect(() => {
    if (open) {
      setPrompterText(initialScriptText)
      setCaptureMode(defaultCaptureModeFromDirection(effectiveDirection))
      setDirectionExpanded(Boolean(effectiveDirection))
      setStreamError(null)
    }
  }, [open, initialScriptText, effectiveDirection])

  const stopAllTimersAndRafs = useCallback(() => {
    if (vuRafRef.current !== null) {
      cancelAnimationFrame(vuRafRef.current)
      vuRafRef.current = null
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

    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = null
    }
    if (pipScreenVideoRef.current) {
      pipScreenVideoRef.current.srcObject = null
    }
    if (pipCamVideoRef.current) {
      pipCamVideoRef.current.srcObject = null
    }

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
    }
  }, [open, stopHardwareStreams, revokeAllTakes])

  useEffect(() => {
    return () => {
      stopHardwareStreams()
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

  const startVuMeter = useCallback((stream: MediaStream) => {
    const audioTracks = stream.getAudioTracks()
    if (audioTracks.length === 0 || typeof window === 'undefined') return
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()
      audioContextRef.current = ctx
      const source = ctx.createMediaStreamSource(new MediaStream(audioTracks))
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      source.connect(analyser)
      const data = new Uint8Array(analyser.frequencyBinCount)

      const sample = () => {
        analyser.getByteTimeDomainData(data)
        let peak = 0
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs((data[i] - 128) / 128)
          if (v > peak) peak = v
        }
        setAudioLevel(Math.min(1, peak * 1.8))
        vuRafRef.current = requestAnimationFrame(sample)
      }
      vuRafRef.current = requestAnimationFrame(sample)
    } catch {
      // Non-fatal if AudioContext is blocked
    }
  }, [])

  const initCaptureStream = useCallback(
    async (mode: DesktopCaptureMode, videoId?: string, audioId?: string) => {
      stopHardwareStreams()
      setStreamError(null)
      setSelectedTakeId(null)

      if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
        setStreamError('Camera and microphone capture are not supported in this browser.')
        return
      }

      const audioConstraints: MediaTrackConstraints | boolean = audioId
        ? {
            deviceId: { exact: audioId },
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          }
        : {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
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
          compositeStreamRef.current = camStream
          if (liveVideoRef.current) {
            liveVideoRef.current.srcObject = camStream
            await liveVideoRef.current.play().catch(() => {})
          }
          startVuMeter(camStream)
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
          const micTracks = micStream?.getAudioTracks() ?? []
          const displayAudioTracks = displayStream.getAudioTracks()
          if (micTracks.length > 0) {
            combinedTracks.push(micTracks[0])
          } else if (displayAudioTracks.length > 0) {
            combinedTracks.push(displayAudioTracks[0])
          }
          const combined = new MediaStream(combinedTracks)
          compositeStreamRef.current = combined
          if (liveVideoRef.current) {
            liveVideoRef.current.srcObject = combined
            await liveVideoRef.current.play().catch(() => {})
          }
          startVuMeter(combined)
          setStreamReady(true)
          await refreshDevices()
          return
        }

        // desktop_pip: Screen + Circular Bottom-Right Webcam Picture-in-Picture Canvas Compositor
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
              width: { ideal: 640 },
              height: { ideal: 360 },
              frameRate: { ideal: 30 },
            },
            audio: audioConstraints,
          }),
        ])
        activeStreamsRef.current = [displayStream, camStream]

        const screenVid = pipScreenVideoRef.current
        const camVid = pipCamVideoRef.current
        const canvas = pipCanvasRef.current
        if (!screenVid || !camVid || !canvas) {
          throw new Error('PiP compositor canvas not ready.')
        }

        screenVid.srcObject = displayStream
        camVid.srcObject = camStream
        await Promise.all([screenVid.play().catch(() => {}), camVid.play().catch(() => {})])

        canvas.width = 1280
        canvas.height = 720
        const ctx = canvas.getContext('2d')

        const renderPipFrame = () => {
          if (ctx) {
            ctx.fillStyle = '#090d16'
            ctx.fillRect(0, 0, canvas.width, canvas.height)
            if (screenVid.readyState >= 2 && screenVid.videoWidth > 0) {
              const scale = Math.min(
                canvas.width / screenVid.videoWidth,
                canvas.height / screenVid.videoHeight
              )
              const dw = screenVid.videoWidth * scale
              const dh = screenVid.videoHeight * scale
              const dx = (canvas.width - dw) / 2
              const dy = (canvas.height - dh) / 2
              ctx.drawImage(screenVid, dx, dy, dw, dh)
            }
            if (camVid.readyState >= 2 && camVid.videoWidth > 0) {
              const pipDiameter = 210
              const margin = 28
              const cx = canvas.width - margin - pipDiameter / 2
              const cy = canvas.height - margin - pipDiameter / 2
              const radius = pipDiameter / 2
              ctx.save()
              ctx.beginPath()
              ctx.arc(cx, cy, radius, 0, Math.PI * 2)
              ctx.closePath()
              ctx.clip()

              const camAspect = camVid.videoWidth / camVid.videoHeight
              let drawW = pipDiameter
              let drawH = pipDiameter
              if (camAspect > 1) {
                drawW = pipDiameter * camAspect
              } else {
                drawH = pipDiameter / camAspect
              }
              ctx.drawImage(camVid, cx - drawW / 2, cy - drawH / 2, drawW, drawH)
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

        const canvasStream = canvas.captureStream(30)
        const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()]
        const camAudio = camStream.getAudioTracks()
        if (camAudio.length > 0) {
          combinedTracks.push(camAudio[0])
        }
        const combined = new MediaStream(combinedTracks)
        compositeStreamRef.current = combined
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = combined
          await liveVideoRef.current.play().catch(() => {})
        }
        startVuMeter(camStream)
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
    [refreshDevices, startVuMeter, stopHardwareStreams]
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
        // Approximate pixels/sec calibrated to WPM & font size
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
        videoBitsPerSecond: 5_000_000,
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
    if (nextMode === 'desktop_camera') {
      void initCaptureStream(nextMode, selectedVideoId || undefined, selectedAudioId || undefined)
    } else {
      // Screen & PiP require a fresh user gesture; trigger immediately from click
      void initCaptureStream(nextMode, selectedVideoId || undefined, selectedAudioId || undefined)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[92vh] overflow-hidden flex flex-col border-slate-700 bg-slate-950 text-slate-100 p-0">
        {/* Header */}
        <DialogHeader className="px-5 py-3.5 border-b border-slate-800 flex-shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30">
                <Video className="w-4 h-4 text-emerald-400" />
              </div>
              <div>
                <DialogTitle className="text-sm font-semibold text-white flex items-center gap-2">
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
          </div>
        </DialogHeader>

        {/* Hidden PiP Compositor Elements */}
        <video ref={pipScreenVideoRef} className="hidden" muted playsInline />
        <video ref={pipCamVideoRef} className="hidden" muted playsInline />
        <canvas ref={pipCanvasRef} className="hidden" />

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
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
                      'Verify green-to-amber VU level below; leave 1s quiet room tone at tail.'}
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

          {/* Main Stage: Live Monitor or Take Review */}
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

            {/* Lens-Aligned Auto-Scrolling Teleprompter Overlay (live monitor only) */}
            {!selectedTake && prompterVisible && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 w-[min(92%,640px)] rounded-xl border border-slate-700/80 bg-slate-950/78 backdrop-blur-md shadow-xl">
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
                      'max-h-32 overflow-y-auto px-4 py-2.5 text-center leading-relaxed text-white/95 whitespace-pre-line',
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

          {/* Device Controls + Live Audio VU Meter + Transport */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Device selectors & toggles */}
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
                    className="max-w-[180px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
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
                    className="max-w-[180px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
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
                      'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs transition-colors',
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

                {!prompterVisible && (
                  <button
                    type="button"
                    onClick={() => setPrompterVisible(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-cyan-300 hover:border-cyan-500/40"
                  >
                    <ScrollText className="w-3.5 h-3.5" />
                    Show Prompter
                  </button>
                )}
              </div>

              {/* Live Mic VU Meter */}
              <div className="flex items-center gap-2 min-w-[160px]">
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
                    disabled={countdownSec !== null || (!streamReady && captureMode === 'desktop_camera' && !streamError)}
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
                Direct 500 MB upload · Preserves native mic audio
              </div>
            </div>
          </div>

          {/* Recorded Session Takes Rail */}
          {takes.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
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
                        Save Take #{selectedTake.takeNumber} to Shot ({selectedTake.durationSec.toFixed(1)}s)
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
      </DialogContent>
    </Dialog>
  )
}
