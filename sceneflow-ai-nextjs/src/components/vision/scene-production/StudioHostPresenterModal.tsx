'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/Button'
import {
  Camera,
  Check,
  CheckCircle2,
  Film,
  Globe2,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mic,
  QrCode,
  RefreshCw,
  Scissors,
  Sparkles,
  Square,
  Upload,
  UserCheck,
  Video,
  Volume2,
  Wand2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import type { SceneSegment } from './types'
import {
  buildBroadcastVoiceGraph,
  STUDIO_VOICE_PRESETS,
  type BroadcastVoiceGraph,
  type StudioLocationOption,
  type StudioVoicePresetId,
} from '@/lib/vision/desktopCameraStudioEngine'
import { getKlingCreditsForGeneration } from '@/lib/credits/creditCosts'
import {
  DEFAULT_THREE_CAM_PACK,
  VIRTUAL_CAMERA_ANGLES,
  type VirtualCameraAngleId,
} from '@/lib/creator/multiCamVirtualStudio'
import { loadLocalBrandKit, saveLocalBrandKit } from '@/lib/creator/brandKit'
import { TextBasedRoughCutModal } from './TextBasedRoughCutModal'
import { HostEnrollmentQrModal } from './HostEnrollmentQrModal'

export interface StudioHostCharacterOption {
  id: string
  name: string
  avatarUrl?: string
  wardrobe?: string
  voiceProvider?: 'elevenlabs' | 'google'
  voiceId?: string
  voiceName?: string
  voicePrompt?: string
  voiceStability?: number
  voiceSimilarityBoost?: number
}

export interface StudioHostAudioTrackOption {
  id: string
  label: string
  language: string
  languageLabel: string
  audioUrl: string
  durationSec?: number
  character?: string
  text?: string
  kind: 'dialogue' | 'narration'
}

export type StudioHostVoiceSource =
  | 'existing_dub'
  | 'ai_voice'
  | 'cloned_voice'
  | 'recorded_voice'
  | 'uploaded_audio'

export type StudioHostEngine = 'kling_avatar' | 'kling_f2v_lipsync' | 'kling_resync'

export interface StudioHostClipAttachment {
  assetUrl: string
  durationSec: number
  engine: StudioHostEngine
  quality: 'std' | 'pro'
  voiceSource: StudioHostVoiceSource
  language: string
  resolution: '720p' | '1080p'
  notes: string
  audioUrl?: string
  hostPlateUrl?: string
}

export interface StudioHostPresenterModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  segment: SceneSegment
  projectId?: string
  sceneId?: string
  beatLabel?: string
  beatNumber?: number
  /** Active language stream from BeatVideoGallery (e.g. 'en', 'es', 'ja'). */
  streamLanguage?: string
  /** Optional Beat Start/End frames from Stills/F2V. */
  f2vStartUrl?: string | null
  f2vEndUrl?: string | null
  /** Existing rendered clip URL on this beat (enables Re-Sync Existing Clip mode). */
  existingVideoUrl?: string | null
  /** Continuity Locations available for Phase 2 Nano Banana 3 2K Host Set relighting. */
  locationReferences?: StudioLocationOption[]
  /** Project cast/host characters with portraits and cloned voices. */
  hostCharacters?: StudioHostCharacterOption[]
  /** Existing scene dialogue & narration audio tracks across English and all dubbed languages. */
  sceneAudioTracks?: StudioHostAudioTrackOption[]
  /** Optional callback to pin a generated 2K studio composite to Continuity Locations. */
  onSaveStudioLocation?: (loc: {
    name: string
    imageUrl: string
    description?: string
  }) => Promise<void> | void
  /** Persist the generated clip onto the active beat (master English OR selected language stream). */
  onAttachClip: (
    segmentId: string,
    attachment: StudioHostClipAttachment
  ) => Promise<void> | void
}

export const CURATED_AI_STUDIO_VOICES: Array<{
  id: string
  name: string
  hint: string
}> = [
  { id: 'Kore', name: 'Kore', hint: 'Clear, authoritative female presenter' },
  { id: 'Fenrir', name: 'Fenrir', hint: 'Warm, resonant male podcast host' },
  { id: 'Puck', name: 'Puck', hint: 'Energetic, conversational creator' },
  { id: 'Aoede', name: 'Aoede', hint: 'Warm, articulate documentary voice' },
  { id: 'Charon', name: 'Charon', hint: 'Deep, grounded broadcast anchor' },
  { id: 'Zephyr', name: 'Zephyr', hint: 'Bright, modern studio narrator' },
  { id: 'Orus', name: 'Orus', hint: 'Steady, executive keynote speaker' },
  { id: 'Leda', name: 'Leda', hint: 'Natural, approachable interview host' },
]

export const HOST_STUDIO_LANGUAGES: Array<{ code: string; label: string }> = [
  { code: 'en', label: 'English (Master)' },
  { code: 'es', label: 'Spanish (es)' },
  { code: 'fr', label: 'French (fr)' },
  { code: 'de', label: 'German (de)' },
  { code: 'pt', label: 'Portuguese (pt)' },
  { code: 'it', label: 'Italian (it)' },
  { code: 'ja', label: 'Japanese (ja)' },
  { code: 'ko', label: 'Korean (ko)' },
  { code: 'zh', label: 'Chinese (zh)' },
  { code: 'hi', label: 'Hindi (hi)' },
  { code: 'ar', label: 'Arabic (ar)' },
]

/**
 * Pure PCM-to-WAV encoder (16-bit mono PCM) so browser-captured microphone audio
 * uploads as broadcast-grade `.wav` accepted natively by Kling Avatar & Kling Lip-Sync.
 */
export function encodeAudioBufferToWavBlob(audioBuffer: AudioBuffer): Blob {
  const numChannels = 1
  const sampleRate = audioBuffer.sampleRate
  const length = audioBuffer.length
  const mono = new Float32Array(length)

  if (audioBuffer.numberOfChannels === 1) {
    mono.set(audioBuffer.getChannelData(0))
  } else {
    const ch0 = audioBuffer.getChannelData(0)
    const ch1 = audioBuffer.getChannelData(1)
    for (let i = 0; i < length; i++) {
      mono[i] = (ch0[i] + ch1[i]) * 0.5
    }
  }

  const bytesPerSample = 2
  const dataSize = length * numChannels * bytesPerSample
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)

  const writeStr = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) {
      view.setUint8(offset + i, value.charCodeAt(i))
    }
  }

  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true) // Linear PCM
  view.setUint16(22, numChannels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true)
  view.setUint16(32, numChannels * bytesPerSample, true)
  view.setUint16(34, 16, true) // bits per sample
  writeStr(36, 'data')
  view.setUint32(40, dataSize, true)

  let offset = 44
  for (let i = 0; i < length; i++) {
    const clamped = Math.max(-1, Math.min(1, mono[i]))
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true)
    offset += 2
  }

  return new Blob([buffer], { type: 'audio/wav' })
}

function formatSec(sec: number): string {
  const safe = Math.max(0, Math.round(sec))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`
}

function getLanguageDisplay(code: string): string {
  const found = HOST_STUDIO_LANGUAGES.find((l) => l.code === code.toLowerCase())
  return found ? found.label : code.toUpperCase()
}

async function probeAudioDurationFromBlob(blob: Blob): Promise<number | null> {
  try {
    const arrayBuffer = await blob.arrayBuffer()
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return null
    const ctx = new AudioCtx()
    try {
      const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0))
      return Math.max(1, Math.round(decoded.duration * 10) / 10)
    } finally {
      await ctx.close().catch(() => {})
    }
  } catch {
    return null
  }
}

export function StudioHostPresenterModal({
  open,
  onOpenChange,
  segment,
  projectId,
  sceneId,
  beatLabel,
  beatNumber,
  streamLanguage = 'en',
  f2vStartUrl,
  f2vEndUrl,
  existingVideoUrl,
  locationReferences = [],
  hostCharacters = [],
  sceneAudioTracks = [],
  onSaveStudioLocation,
  onAttachClip,
}: StudioHostPresenterModalProps) {
  // ---- Beat Script Defaults ----
  const initialScriptText = useMemo(() => {
    const lines = (segment.dialogueLines ?? [])
      .map((l) => l.line?.trim())
      .filter(Boolean)
    if (lines.length > 0) return lines.join(' ')
    if (segment.action?.trim()) {
      return segment.action.trim()
    }
    return ''
  }, [segment])

  // ---- Step 1: 2K Host Plate + Phase 2 Continuity Relight ----
  const defaultHostPlate = useMemo(() => {
    if (f2vStartUrl) return f2vStartUrl
    const firstCharWithAvatar = hostCharacters.find((c) => c.avatarUrl)
    if (firstCharWithAvatar?.avatarUrl) return firstCharWithAvatar.avatarUrl
    return segment.references?.startFrameUrl || ''
  }, [f2vStartUrl, hostCharacters, segment.references?.startFrameUrl])

  const [hostPlateUrl, setHostPlateUrl] = useState<string>(defaultHostPlate)
  const [closingPlateUrl, setClosingPlateUrl] = useState<string>(f2vEndUrl || '')
  const [selectedLocationId, setSelectedLocationId] = useState<string>(
    locationReferences[0]?.id || '__default_studio__'
  )
  const [plateFraming, setPlateFraming] = useState<'closeup' | 'medium_closeup' | 'medium'>(
    'medium_closeup'
  )
  const [uploadingPlate, setUploadingPlate] = useState(false)
  const [uploadingClosingPlate, setUploadingClosingPlate] = useState(false)
  const [composingPlate, setComposingPlate] = useState(false)
  const [composingClosingPlate, setComposingClosingPlate] = useState(false)
  const [generatingMultiCamPack, setGeneratingMultiCamPack] = useState(false)
  const [virtualCamPlates, setVirtualCamPlates] = useState<
    Partial<Record<VirtualCameraAngleId, string>>
  >(() => loadLocalBrandKit().virtualCameraPlates || {})
  const [activeCamAngle, setActiveCamAngle] = useState<VirtualCameraAngleId | null>(null)
  const [roughCutOpen, setRoughCutOpen] = useState(false)
  const [hostEnrollmentQrOpen, setHostEnrollmentQrOpen] = useState(false)

  // ---- Step 2: All 4 Voice Options ----
  const [voiceTab, setVoiceTab] = useState<'existing' | 'ai' | 'cloned' | 'mic'>(() =>
    sceneAudioTracks.length > 0 ? 'existing' : 'ai'
  )
  const [activeAudioUrl, setActiveAudioUrl] = useState<string>('')
  const [activeAudioLabel, setActiveAudioLabel] = useState<string>('')
  const [activeAudioDurationSec, setActiveAudioDurationSec] = useState<number>(8)
  const [activeVoiceSource, setActiveVoiceSource] = useState<StudioHostVoiceSource>('ai_voice')
  const [targetLanguage, setTargetLanguage] = useState<string>(streamLanguage || 'en')

  // Tab 1: Existing / Dubbed tracks filter
  const [dubLangFilter, setDubLangFilter] = useState<string>('all')

  // Tab 2: AI Studio Voice
  const [aiVoiceId, setAiVoiceId] = useState<string>(CURATED_AI_STUDIO_VOICES[0].id)
  const [aiScriptText, setAiScriptText] = useState<string>(initialScriptText)
  const [aiDeliveryPrompt, setAiDeliveryPrompt] = useState<string>(
    'Warm, natural broadcast presenter, conversational studio cadence, crisp articulation'
  )
  const [synthesizingAi, setSynthesizingAi] = useState(false)

  // Tab 3: Cloned Voice
  const clonedCharacters = useMemo(
    () => hostCharacters.filter((c) => Boolean(c.voiceId)),
    [hostCharacters]
  )
  const [selectedClonedCharId, setSelectedClonedCharId] = useState<string>(
    clonedCharacters[0]?.id || ''
  )
  const [customClonedVoiceId, setCustomClonedVoiceId] = useState<string>('')
  const [clonedScriptText, setClonedScriptText] = useState<string>(initialScriptText)
  const [synthesizingCloned, setSynthesizingCloned] = useState(false)

  // Tab 4: Voice-Only 48 kHz Mic Recorder + Upload
  const [micPreset, setMicPreset] = useState<StudioVoicePresetId>('broadcast')
  const [micNoiseSuppression, setMicNoiseSuppression] = useState<boolean>(false)
  const [isRecordingVoice, setIsRecordingVoice] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [uploadingAudio, setUploadingAudio] = useState(false)
  const vuFillRef = useRef<HTMLDivElement | null>(null)
  const voiceStreamRef = useRef<MediaStream | null>(null)
  const voiceCtxRef = useRef<AudioContext | null>(null)
  const voiceGraphRef = useRef<BroadcastVoiceGraph | null>(null)
  const voiceRecorderRef = useRef<MediaRecorder | null>(null)
  const voiceChunksRef = useRef<Blob[]>([])
  const voiceTimerRef = useRef<number | null>(null)
  const vuRafRef = useRef<number | null>(null)

  // ---- Step 3: Motion Engine & Output ----
  const [engine, setEngine] = useState<StudioHostEngine>('kling_avatar')
  const [avatarQuality, setAvatarQuality] = useState<'std' | 'pro'>('pro')
  const [f2vDurationSec, setF2vDurationSec] = useState<5 | 10>(10)
  const [actingDirection, setActingDirection] = useState<string>(
    segment.liveDirection?.performanceNotes ||
      'Natural presenter eye contact into the camera lens, relaxed subtle head cadence, authentic micro-expressions and light conversational gestures.'
  )
  const [isGenerating, setIsGenerating] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [generatedClip, setGeneratedClip] = useState<StudioHostClipAttachment | null>(null)
  const [savingClip, setSavingClip] = useState(false)
  const [stageView, setStageView] = useState<'plate' | 'video'>('plate')

  const hostFileInputRef = useRef<HTMLInputElement | null>(null)
  const closingFileInputRef = useRef<HTMLInputElement | null>(null)
  const audioFileInputRef = useRef<HTMLInputElement | null>(null)

  // Sync defaults when modal opens on a new beat or language
  useEffect(() => {
    if (!open) return
    setTargetLanguage(streamLanguage || 'en')
    if (defaultHostPlate && !hostPlateUrl) {
      setHostPlateUrl(defaultHostPlate)
    }
    if (f2vEndUrl && !closingPlateUrl) {
      setClosingPlateUrl(f2vEndUrl)
    }
    setAiScriptText((prev) => (prev.trim() ? prev : initialScriptText))
    setClonedScriptText((prev) => (prev.trim() ? prev : initialScriptText))

    // Pre-select matching language scene audio track if none selected yet
    if (!activeAudioUrl && sceneAudioTracks.length > 0) {
      const langNorm = (streamLanguage || 'en').toLowerCase()
      const exactTrack =
        sceneAudioTracks.find((t) => t.language.toLowerCase() === langNorm) || sceneAudioTracks[0]
      if (exactTrack) {
        setActiveAudioUrl(exactTrack.audioUrl)
        setActiveAudioLabel(`${exactTrack.label} (${exactTrack.languageLabel})`)
        setActiveAudioDurationSec(Math.max(2, Math.round(exactTrack.durationSec ?? 8)))
        setActiveVoiceSource('existing_dub')
        setTargetLanguage(exactTrack.language)
      }
    }
  }, [
    open,
    streamLanguage,
    defaultHostPlate,
    f2vEndUrl,
    initialScriptText,
    sceneAudioTracks,
    hostPlateUrl,
    closingPlateUrl,
    activeAudioUrl,
  ])

  const cleanupVoiceRecorder = useCallback(() => {
    if (voiceTimerRef.current) {
      window.clearInterval(voiceTimerRef.current)
      voiceTimerRef.current = null
    }
    if (vuRafRef.current) {
      cancelAnimationFrame(vuRafRef.current)
      vuRafRef.current = null
    }
    if (vuFillRef.current) {
      vuFillRef.current.style.width = '0%'
    }
    try {
      voiceGraphRef.current?.dispose()
    } catch {
      // ignore
    }
    voiceGraphRef.current = null
    if (voiceCtxRef.current) {
      voiceCtxRef.current.close().catch(() => {})
      voiceCtxRef.current = null
    }
    if (voiceStreamRef.current) {
      voiceStreamRef.current.getTracks().forEach((t) => t.stop())
      voiceStreamRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!open) {
      cleanupVoiceRecorder()
      setIsRecordingVoice(false)
    }
    return () => {
      cleanupVoiceRecorder()
    }
  }, [open, cleanupVoiceRecorder])

  // ---- Image Upload Helpers (2K Host Plate / Closing Plate) ----
  const uploadHostImageFile = useCallback(
    async (file: File, target: 'opening' | 'closing') => {
      const setter = target === 'opening' ? setUploadingPlate : setUploadingClosingPlate
      setter(true)
      try {
        const fd = new FormData()
        fd.append('file', file)
        fd.append('projectId', projectId || 'default')
        const res = await fetch('/api/upload/image', { method: 'POST', body: fd })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.imageUrl) {
          throw new Error(data?.error || 'Image upload failed')
        }
        if (target === 'opening') {
          setHostPlateUrl(data.imageUrl)
          setStageView('plate')
          toast.success('2K Host Plate uploaded')
        } else {
          setClosingPlateUrl(data.imageUrl)
          toast.success('Closing Pose Plate uploaded')
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to upload image')
      } finally {
        setter(false)
      }
    },
    [projectId]
  )

  // ---- Phase 2: Nano Banana 3 Continuity Relight / Closing Pose ----
  const handleComposeHostPlate = useCallback(
    async (pose: 'opening' | 'closing') => {
      if (!hostPlateUrl) {
        toast.error('Upload or pick a Host Photo first')
        return
      }
      const busySetter = pose === 'opening' ? setComposingPlate : setComposingClosingPlate
      busySetter(true)
      try {
        const selectedLoc = locationReferences.find((l) => l.id === selectedLocationId)
        const res = await fetch('/api/vision/compose-host-plate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            hostPhotoUrl: hostPlateUrl,
            studioLocationUrl: selectedLoc?.imageUrl,
            studioLocationName: selectedLoc?.locationDisplay || selectedLoc?.location,
            openingPlateUrl: pose === 'closing' ? hostPlateUrl : undefined,
            pose,
            framing: plateFraming,
            directionNote: actingDirection,
            projectId,
            sceneId,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.imageUrl) {
          throw new Error(data?.error || 'Failed to compose 2K host plate')
        }
        if (pose === 'opening') {
          setHostPlateUrl(data.imageUrl)
          setStageView('plate')
          toast.success(
            selectedLoc
              ? `2K Host Plate relit inside "${selectedLoc.locationDisplay || selectedLoc.location}"`
              : '2K Studio Host Plate generated'
          )
        } else {
          setClosingPlateUrl(data.imageUrl)
          toast.success('Matched 2K Closing Pose Plate generated for 10s Bookend F2V')
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Host plate generation failed')
      } finally {
        busySetter(false)
      }
    },
    [hostPlateUrl, locationReferences, selectedLocationId, plateFraming, actingDirection, projectId, sceneId]
  )

  // ---- Pillar 2: Generate 3-Angle Multi-Cam Virtual Studio Pack (2K) ----
  const handleGenerateMultiCamPack = useCallback(async () => {
    if (!hostPlateUrl) {
      toast.error('Upload or pick a Host Photo first')
      return
    }
    setGeneratingMultiCamPack(true)
    try {
      const selectedLoc = locationReferences.find((l) => l.id === selectedLocationId)
      const res = await fetch('/api/vision/compose-host-plate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hostPhotoUrl: hostPlateUrl,
          studioLocationUrl: selectedLoc?.imageUrl,
          studioLocationName: selectedLoc?.locationDisplay || selectedLoc?.location,
          generateAnglePack: true,
          angles: DEFAULT_THREE_CAM_PACK,
          directionNote: actingDirection,
          projectId,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.anglePlates) {
        throw new Error(data?.error || 'Failed to generate 3-Angle Virtual Studio Pack')
      }
      const nextPlates: Partial<Record<VirtualCameraAngleId, string>> = {
        ...virtualCamPlates,
        ...data.anglePlates,
      }
      setVirtualCamPlates(nextPlates)
      const kit = loadLocalBrandKit()
      saveLocalBrandKit({
        ...kit,
        primaryHostPhotoUrl: hostPlateUrl,
        defaultStudioLocationUrl: selectedLoc?.imageUrl ?? kit.defaultStudioLocationUrl,
        defaultStudioLocationName:
          selectedLoc?.locationDisplay || selectedLoc?.location || kit.defaultStudioLocationName,
        virtualCameraPlates: nextPlates,
      })
      const firstAngle = DEFAULT_THREE_CAM_PACK[0]
      if (nextPlates[firstAngle]) {
        setHostPlateUrl(nextPlates[firstAngle]!)
        setActiveCamAngle(firstAngle)
        setStageView('plate')
      }
      toast.success('3-Angle Virtual Studio Pack (Cam A / B / C · 2K) locked & saved to Brand Kit!')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Multi-Cam pack generation failed')
    } finally {
      setGeneratingMultiCamPack(false)
    }
  }, [hostPlateUrl, locationReferences, selectedLocationId, actingDirection, projectId, virtualCamPlates])

  // ---- Audio Upload Helper ----
  const uploadAudioBlob = useCallback(
    async (
      blob: Blob,
      filename: string,
      label: string,
      source: StudioHostVoiceSource,
      knownDurationSec?: number
    ) => {
      setUploadingAudio(true)
      try {
        const probed = knownDurationSec ?? (await probeAudioDurationFromBlob(blob)) ?? 8
        const file = new File([blob], filename, { type: blob.type || 'audio/wav' })
        const fd = new FormData()
        fd.append('file', file)
        fd.append('projectId', projectId || 'default')
        const res = await fetch('/api/upload/audio', { method: 'POST', body: fd })
        const data = await res.json().catch(() => ({}))
        const uploadedUrl = data?.url || data?.audioUrl
        if (!res.ok || !uploadedUrl) {
          throw new Error(data?.error || 'Audio upload failed')
        }
        setActiveAudioUrl(uploadedUrl)
        setActiveAudioLabel(label)
        setActiveAudioDurationSec(Math.max(2, Math.round(probed)))
        setActiveVoiceSource(source)
        toast.success(`Voice track ready (${formatSec(probed)})`)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to upload audio')
      } finally {
        setUploadingAudio(false)
      }
    },
    [projectId]
  )

  // ---- Tab 2: Synthesize AI Studio Voice (Gemini/Google TTS) ----
  const handleSynthesizeAiVoice = useCallback(async () => {
    const cleanText = aiScriptText.trim()
    if (!cleanText) {
      toast.error('Enter the dialogue or script text to speak')
      return
    }
    setSynthesizingAi(true)
    try {
      const res = await fetch('/api/tts/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleanText,
          voiceId: aiVoiceId,
          language: targetLanguage,
          projectId,
          audioType: 'dialogue',
          prompt: aiDeliveryPrompt.trim() || undefined,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err?.error || 'AI Studio Voice synthesis failed')
      }
      const audioBlob = await res.blob()
      const ext = audioBlob.type.includes('wav') ? 'wav' : 'mp3'
      const voiceMeta = CURATED_AI_STUDIO_VOICES.find((v) => v.id === aiVoiceId)
      await uploadAudioBlob(
        audioBlob,
        `ai-studio-voice-${aiVoiceId.toLowerCase()}-${Date.now()}.${ext}`,
        `AI Studio · ${voiceMeta?.name || aiVoiceId} (${getLanguageDisplay(targetLanguage)})`,
        'ai_voice'
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'AI Voice failed')
    } finally {
      setSynthesizingAi(false)
    }
  }, [aiScriptText, aiVoiceId, targetLanguage, projectId, aiDeliveryPrompt, uploadAudioBlob])

  // ---- Tab 3: Synthesize Cloned Voice (ElevenLabs or Google Voice Clone) ----
  const handleSynthesizeClonedVoice = useCallback(async () => {
    const cleanText = clonedScriptText.trim()
    if (!cleanText) {
      toast.error('Enter the script text for your cloned voice')
      return
    }
    const selectedChar = clonedCharacters.find((c) => c.id === selectedClonedCharId)
    const resolvedVoiceId = customClonedVoiceId.trim() || selectedChar?.voiceId || ''
    if (!resolvedVoiceId) {
      toast.error('Select a character with a cloned voice or enter a Voice ID')
      return
    }
    const useGoogle =
      !customClonedVoiceId.trim() && selectedChar?.voiceProvider === 'google'

    setSynthesizingCloned(true)
    try {
      if (useGoogle) {
        const res = await fetch('/api/tts/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: cleanText,
            voiceId: resolvedVoiceId,
            language: targetLanguage,
            projectId,
            audioType: 'dialogue',
            prompt: selectedChar?.voicePrompt,
          }),
        })
        if (!res.ok) {
          const err = await res.json().catch(() => ({}))
          throw new Error(err?.error || 'Cloned voice generation failed')
        }
        const blob = await res.blob()
        const ext = blob.type.includes('wav') ? 'wav' : 'mp3'
        await uploadAudioBlob(
          blob,
          `cloned-voice-${Date.now()}.${ext}`,
          `Cloned · ${selectedChar?.name || 'Host'} (${getLanguageDisplay(targetLanguage)})`,
          'cloned_voice'
        )
      } else {
        const res = await fetch('/api/tts/elevenlabs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: cleanText,
            voiceId: resolvedVoiceId,
            voiceName: selectedChar?.voiceName || selectedChar?.name || 'Cloned Host Voice',
            stability: selectedChar?.voiceStability ?? 0.5,
            similarityBoost: selectedChar?.voiceSimilarityBoost ?? 0.8,
            saveToBlob: true,
            projectId: projectId || 'default',
            sceneId: sceneId || 'studio-host',
            audioType: 'dialogue',
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.url) {
          throw new Error(data?.error || 'ElevenLabs cloned voice generation failed')
        }
        // Estimate duration from word count if probe fails due to CORS
        const estimatedSec = Math.max(
          2,
          Math.round((cleanText.split(/\s+/).filter(Boolean).length / 2.4) * 10) / 10
        )
        setActiveAudioUrl(data.url)
        setActiveAudioLabel(
          `Cloned Voice · ${selectedChar?.name || 'Custom'} (${getLanguageDisplay(targetLanguage)})`
        )
        setActiveAudioDurationSec(Math.round(estimatedSec))
        setActiveVoiceSource('cloned_voice')
        toast.success(`Cloned voice ready (~${formatSec(estimatedSec)})`)
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Cloned voice synthesis failed')
    } finally {
      setSynthesizingCloned(false)
    }
  }, [
    clonedScriptText,
    clonedCharacters,
    selectedClonedCharId,
    customClonedVoiceId,
    targetLanguage,
    projectId,
    sceneId,
    uploadAudioBlob,
  ])

  // ---- Tab 4: 48 kHz Broadcast Voice-Only Mic Recorder ----
  const handleStartVoiceRecord = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: { ideal: 48000 },
          channelCount: { ideal: 1 },
          echoCancellation: false,
          autoGainControl: false,
          noiseSuppression: micNoiseSuppression,
        },
        video: false,
      })
      voiceStreamRef.current = stream
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      const audioCtx = new AudioCtx({ sampleRate: 48000 })
      voiceCtxRef.current = audioCtx
      const graph = buildBroadcastVoiceGraph(audioCtx, stream, {
        voicePreset: micPreset,
        micGain: 1.05,
        voiceRumbleFilter: true,
      })
      voiceGraphRef.current = graph

      const recordStream = graph?.outputStream || stream
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : ''

      const recorder = preferredMime
        ? new MediaRecorder(recordStream, { mimeType: preferredMime, audioBitsPerSecond: 192_000 })
        : new MediaRecorder(recordStream)
      voiceChunksRef.current = []
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          voiceChunksRef.current.push(ev.data)
        }
      }
      recorder.onstop = async () => {
        const rawBlob = new Blob(voiceChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        })
        cleanupVoiceRecorder()
        setIsRecordingVoice(false)
        if (rawBlob.size < 256) return
        try {
          // Decode & transcode to crisp 48 kHz uncompressed WAV so Kling accepts natively
          const arrayBuffer = await rawBlob.arrayBuffer()
          const decodeCtx = new AudioCtx()
          let wavBlob: Blob = rawBlob
          let durationSec: number | undefined
          try {
            const decoded = await decodeCtx.decodeAudioData(arrayBuffer.slice(0))
            durationSec = Math.max(2, Math.round(decoded.duration * 10) / 10)
            wavBlob = encodeAudioBufferToWavBlob(decoded)
          } finally {
            await decodeCtx.close().catch(() => {})
          }
          await uploadAudioBlob(
            wavBlob,
            `studio-voice-only-${Date.now()}.wav`,
            `Broadcast Mic (${STUDIO_VOICE_PRESETS[micPreset]?.label || 'Studio'} · ${getLanguageDisplay(targetLanguage)})`,
            'recorded_voice',
            durationSec
          )
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'Failed to encode recorded voice')
        }
      }

      voiceRecorderRef.current = recorder
      recorder.start(250)
      setIsRecordingVoice(true)
      setRecordingSeconds(0)

      const startedAt = Date.now()
      voiceTimerRef.current = window.setInterval(() => {
        setRecordingSeconds(Math.floor((Date.now() - startedAt) / 1000))
      }, 250)

      if (graph?.analyser) {
        const dataArr = new Uint8Array(graph.analyser.frequencyBinCount)
        const tickVu = () => {
          if (!voiceGraphRef.current) return
          graph.analyser.getByteTimeDomainData(dataArr)
          let sumSq = 0
          for (let i = 0; i < dataArr.length; i++) {
            const norm = (dataArr[i] - 128) / 128
            sumSq += norm * norm
          }
          const rms = Math.sqrt(sumSq / dataArr.length)
          const pct = Math.min(100, Math.round(rms * 340))
          if (vuFillRef.current) {
            vuFillRef.current.style.width = `${pct}%`
          }
          vuRafRef.current = requestAnimationFrame(tickVu)
        }
        vuRafRef.current = requestAnimationFrame(tickVu)
      }
    } catch (err) {
      cleanupVoiceRecorder()
      toast.error(
        err instanceof Error ? err.message : 'Microphone permission denied or unavailable'
      )
    }
  }, [micNoiseSuppression, micPreset, targetLanguage, cleanupVoiceRecorder, uploadAudioBlob])

  const handleStopVoiceRecord = useCallback(() => {
    try {
      if (voiceRecorderRef.current && voiceRecorderRef.current.state !== 'inactive') {
        voiceRecorderRef.current.stop()
      }
    } catch {
      cleanupVoiceRecorder()
      setIsRecordingVoice(false)
    }
  }, [cleanupVoiceRecorder])

  // ---- Credit Estimate ----
  const estimatedCredits = useMemo(() => {
    const dur = Math.max(2, Math.round(activeAudioDurationSec || 8))
    if (engine === 'kling_avatar') {
      return getKlingCreditsForGeneration({
        durationSeconds: Math.min(300, dur),
        quality: avatarQuality,
        operation: 'avatar',
      })
    }
    if (engine === 'kling_f2v_lipsync') {
      const f2vCr = getKlingCreditsForGeneration({
        durationSeconds: f2vDurationSec,
        quality: 'pro',
        operation: 'video',
      })
      const lsCr = getKlingCreditsForGeneration({
        durationSeconds: f2vDurationSec,
        quality: 'pro',
        operation: 'lipsync',
      })
      return f2vCr + lsCr
    }
    return getKlingCreditsForGeneration({
      durationSeconds: Math.min(60, dur),
      quality: 'pro',
      operation: 'lipsync',
    })
  }, [engine, avatarQuality, activeAudioDurationSec, f2vDurationSec])

  // ---- Step 3: Generate Studio Host Clip ----
  const handleGenerateHostClip = useCallback(async () => {
    if (!activeAudioUrl) {
      toast.error('Select, generate, or record a voice track in Step 2 first')
      return
    }
    if (engine !== 'kling_resync' && !hostPlateUrl) {
      toast.error('Upload or select a 2K Studio Host Plate in Step 1 first')
      return
    }
    if (engine === 'kling_resync' && !existingVideoUrl) {
      toast.error('No existing rendered clip on this beat to re-sync')
      return
    }

    setIsGenerating(true)
    setGeneratedClip(null)
    try {
      if (engine === 'kling_avatar') {
        setStatusMessage(
          `Generating ${avatarQuality === 'pro' ? '1080p Broadcast' : '720p Draft'} Kling Avatar presenter (${formatSec(activeAudioDurationSec)})…`
        )
        const res = await fetch('/api/kling/avatar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageUrl: hostPlateUrl,
            audioUrl: activeAudioUrl,
            prompt: actingDirection.trim() || undefined,
            mode: avatarQuality,
            audioDurationSeconds: activeAudioDurationSec,
            projectId,
            sceneId,
            segmentId: segment.segmentId,
            language: targetLanguage,
            voiceSource: activeVoiceSource,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.assetUrl) {
          throw new Error(data?.error || 'Kling Avatar generation failed')
        }
        const clip: StudioHostClipAttachment = {
          assetUrl: data.assetUrl,
          durationSec: data.durationSec || activeAudioDurationSec,
          engine: 'kling_avatar',
          quality: avatarQuality,
          voiceSource: activeVoiceSource,
          language: targetLanguage,
          resolution: avatarQuality === 'pro' ? '1080p' : '720p',
          notes: `2K Host Studio · Kling Avatar (${avatarQuality === 'pro' ? '1080p' : '720p'}) · ${activeAudioLabel || activeVoiceSource}`,
          audioUrl: activeAudioUrl,
          hostPlateUrl,
        }
        setGeneratedClip(clip)
        setStageView('video')
        toast.success(`Kling Avatar clip ready (${clip.resolution}, ${formatSec(clip.durationSec)})`)
      } else if (engine === 'kling_f2v_lipsync') {
        setStatusMessage(
          `Stage 1/2: Generating ${f2vDurationSec}s Bookend F2V → Stage 2/2: Locking Kling Lip-Sync…`
        )
        const res = await fetch('/api/kling/host-f2v-lipsync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            startFrameUrl: hostPlateUrl,
            endFrameUrl: closingPlateUrl || undefined,
            audioUrl: activeAudioUrl,
            prompt: actingDirection.trim() || undefined,
            durationSeconds: f2vDurationSec,
            audioDurationSeconds: activeAudioDurationSec,
            projectId,
            sceneId,
            segmentId: segment.segmentId,
            language: targetLanguage,
            voiceSource: activeVoiceSource,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.assetUrl) {
          throw new Error(data?.error || 'Bookend F2V + Lip-Sync failed')
        }
        const clip: StudioHostClipAttachment = {
          assetUrl: data.assetUrl,
          durationSec: data.durationSec || f2vDurationSec,
          engine: 'kling_f2v_lipsync',
          quality: 'pro',
          voiceSource: activeVoiceSource,
          language: targetLanguage,
          resolution: '1080p',
          notes: `2K Host Studio · ${f2vDurationSec}s Bookend F2V + Lip-Sync · ${activeAudioLabel || activeVoiceSource}`,
          audioUrl: activeAudioUrl,
          hostPlateUrl,
        }
        setGeneratedClip(clip)
        setStageView('video')
        toast.success(`${f2vDurationSec}s Bookend F2V + Lip-Sync clip ready`)
      } else {
        setStatusMessage(
          `Re-syncing existing beat clip to ${getLanguageDisplay(targetLanguage)} audio via Kling Lip-Sync…`
        )
        const res = await fetch('/api/kling/lipsync/segment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            videoUrl: existingVideoUrl,
            audioUrl: activeAudioUrl,
            projectId,
            sceneId,
            segmentId: segment.segmentId,
            language: targetLanguage,
            audioDurationSeconds: activeAudioDurationSec,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.assetUrl) {
          throw new Error(data?.error || 'Clip lip-sync failed')
        }
        const clip: StudioHostClipAttachment = {
          assetUrl: data.assetUrl,
          durationSec: activeAudioDurationSec,
          engine: 'kling_resync',
          quality: 'pro',
          voiceSource: activeVoiceSource,
          language: targetLanguage,
          resolution: '1080p',
          notes: `2K Host Studio · Lip-Synced Clip (${getLanguageDisplay(targetLanguage)}) · ${activeAudioLabel || activeVoiceSource}`,
          audioUrl: activeAudioUrl,
          hostPlateUrl,
        }
        setGeneratedClip(clip)
        setStageView('video')
        toast.success(`Clip re-synced to ${getLanguageDisplay(targetLanguage)}`)
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Generation failed')
    } finally {
      setIsGenerating(false)
      setStatusMessage(null)
    }
  }, [
    activeAudioUrl,
    engine,
    hostPlateUrl,
    existingVideoUrl,
    avatarQuality,
    activeAudioDurationSec,
    actingDirection,
    projectId,
    sceneId,
    segment.segmentId,
    targetLanguage,
    activeVoiceSource,
    activeAudioLabel,
    f2vDurationSec,
    closingPlateUrl,
  ])

  const handleSaveToShot = useCallback(async () => {
    if (!generatedClip) return
    setSavingClip(true)
    try {
      await onAttachClip(segment.segmentId, generatedClip)
      toast.success(
        `Saved to Shot #${beatNumber ?? (segment.sequenceIndex ?? 0) + 1} (${getLanguageDisplay(generatedClip.language)})`
      )
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save clip to beat')
    } finally {
      setSavingClip(false)
    }
  }, [generatedClip, onAttachClip, segment.segmentId, segment.sequenceIndex, beatNumber, onOpenChange])

  // Distinct languages present in sceneAudioTracks
  const availableDubLanguages = useMemo(() => {
    const map = new Map<string, string>()
    for (const t of sceneAudioTracks) {
      if (!map.has(t.language)) map.set(t.language, t.languageLabel)
    }
    return Array.from(map.entries()).map(([code, label]) => ({ code, label }))
  }, [sceneAudioTracks])

  const filteredSceneTracks = useMemo(() => {
    if (dubLangFilter === 'all') return sceneAudioTracks
    return sceneAudioTracks.filter((t) => t.language === dubLangFilter)
  }, [sceneAudioTracks, dubLangFilter])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[92vh] overflow-y-auto border-slate-700/80 bg-slate-950 text-slate-100 p-4 sm:p-5">
        <DialogHeader className="pb-2 border-b border-slate-800/80">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-semibold text-white">
                <UserCheck className="h-5 w-5 text-cyan-400" />
                2K Studio Host Presenter
                <span className="rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-medium text-cyan-200">
                  Shot #{beatNumber ?? (segment.sequenceIndex ?? 0) + 1}
                  {beatLabel ? ` · ${beatLabel}` : ''}
                </span>
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-400 mt-0.5">
                Start from a real 2K+ host photo, optionally relight inside your Continuity Studio Set, attach any voice (AI, Cloned, Dubbed, or Voice-Only Mic), and render broadcast lip-synced video with zero camera retakes.
              </DialogDescription>
            </div>
            <div className="flex items-center gap-2">
              {projectId && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setHostEnrollmentQrOpen(true)}
                  title="Scan QR on mobile to capture 3-angle Front/±45° host plates & warm podcast voice calibration"
                  className="h-7 border-cyan-500/40 bg-cyan-500/10 px-2.5 text-[11px] text-cyan-200 hover:bg-cyan-500/20"
                >
                  <QrCode className="mr-1.5 h-3.5 w-3.5 text-cyan-300" />
                  QR Host Scan
                </Button>
              )}
              <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Globe2 className="h-3.5 w-3.5 text-indigo-400" />
                <span>Target Stream:</span>
                <select
                  value={targetLanguage}
                  onChange={(e) => setTargetLanguage(e.target.value)}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-100 focus:border-cyan-500 focus:outline-none"
                >
                  {HOST_STUDIO_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </DialogHeader>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2">
          {/* LEFT COLUMN: 2K Host Stage & Phase 2 Continuity Relight */}
          <div className="lg:col-span-6 space-y-3">
            {/* 16:9 Stage Preview */}
            <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-900/90">
              {stageView === 'video' && generatedClip?.assetUrl ? (
                <video
                  key={generatedClip.assetUrl}
                  src={generatedClip.assetUrl}
                  controls
                  autoPlay
                  playsInline
                  className="h-full w-full object-cover"
                />
              ) : hostPlateUrl ? (
                <img
                  src={hostPlateUrl}
                  alt="2K Studio Host Plate"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-center p-6 text-slate-400">
                  <ImageIcon className="h-8 w-8 text-slate-600" />
                  <p className="text-xs font-medium text-slate-300">
                    Upload a crisp 2K+ photo of your host or pick a cast portrait below
                  </p>
                  <p className="text-[11px] text-slate-500 max-w-sm">
                    A single sharp smartphone or mirrorless 2K frame beats compressed webcam video every time.
                  </p>
                </div>
              )}

              {/* Stage View Switcher when rendered clip is available */}
              <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                {generatedClip ? (
                  <div className="inline-flex rounded-lg border border-slate-700/80 bg-slate-950/85 p-0.5 backdrop-blur-sm">
                    <button
                      type="button"
                      onClick={() => setStageView('video')}
                      className={cn(
                        'rounded px-2 py-0.5 text-[10px] font-medium transition',
                        stageView === 'video'
                          ? 'bg-cyan-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      )}
                    >
                      Rendered Clip
                    </button>
                    <button
                      type="button"
                      onClick={() => setStageView('plate')}
                      className={cn(
                        'rounded px-2 py-0.5 text-[10px] font-medium transition',
                        stageView === 'plate'
                          ? 'bg-cyan-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      )}
                    >
                      2K Host Plate
                    </button>
                  </div>
                ) : (
                  <span className="rounded-md border border-slate-700/80 bg-slate-950/80 px-2 py-0.5 text-[10px] font-medium text-cyan-200 backdrop-blur-sm">
                    2K Studio Plate Preview
                  </span>
                )}
              </div>

              {/* Closing Pose PIP Badge when Bookend F2V Closing Plate is set */}
              {closingPlateUrl && engine === 'kling_f2v_lipsync' && stageView === 'plate' && (
                <div className="absolute bottom-2.5 right-2.5 w-28 overflow-hidden rounded-lg border-2 border-indigo-400/80 bg-slate-950 shadow-lg">
                  <img
                    src={closingPlateUrl}
                    alt="Closing Pose"
                    className="aspect-video w-full object-cover"
                  />
                  <div className="bg-slate-950/90 px-1.5 py-0.5 text-[9px] font-medium text-indigo-200 text-center">
                    Closing Pose
                  </div>
                </div>
              )}

              {/* Busy overlay */}
              {(isGenerating || composingPlate || composingClosingPlate || generatingMultiCamPack) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/75 backdrop-blur-sm p-4 text-center">
                  <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
                  <p className="text-xs font-medium text-white max-w-sm">
                    {statusMessage ||
                      (generatingMultiCamPack
                        ? 'Shooting matched 3-Angle Multi-Cam Virtual Studio Pack (Wide Desk, Close-Up, 45° Side · 2K)…'
                        : composingClosingPlate
                          ? 'Generating matched 2K Closing Pose with Nano Banana 3…'
                          : 'Compositing & relighting 2K Host Plate inside Continuity Studio Set…')}
                  </p>
                </div>
              )}
            </div>

            {/* Step 1 Card: 2K Host Plate Picker + Phase 2 Continuity Relight */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-cyan-500/20 text-[11px] font-bold text-cyan-300">
                    1
                  </span>
                  <h3 className="text-xs font-semibold text-white">
                    2K+ Studio Host Plate (Identity Lock)
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={hostFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void uploadHostImageFile(f, 'opening')
                      e.target.value = ''
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={uploadingPlate}
                    onClick={() => hostFileInputRef.current?.click()}
                    className="h-7 border-cyan-500/40 bg-cyan-500/10 text-[11px] text-cyan-200 hover:bg-cyan-500/20"
                  >
                    {uploadingPlate ? (
                      <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                    ) : (
                      <Upload className="mr-1 h-3 w-3" />
                    )}
                    Upload 2K Photo
                  </Button>
                  {f2vStartUrl && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setHostPlateUrl(f2vStartUrl)
                        setStageView('plate')
                      }}
                      className="h-7 border-slate-700 text-[11px] text-slate-200 hover:bg-slate-800"
                    >
                      Use Shot Frame
                    </Button>
                  )}
                </div>
              </div>

              {/* Cast / Host Portrait Quick Picker */}
              {hostCharacters.some((c) => c.avatarUrl) && (
                <div className="space-y-1">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    Continuity Cast Portraits
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {hostCharacters
                      .filter((c) => Boolean(c.avatarUrl))
                      .map((char) => {
                        const selected = hostPlateUrl === char.avatarUrl
                        return (
                          <button
                            key={char.id}
                            type="button"
                            onClick={() => {
                              if (char.avatarUrl) {
                                setHostPlateUrl(char.avatarUrl)
                                setStageView('plate')
                              }
                            }}
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition',
                              selected
                                ? 'border-cyan-400 bg-cyan-500/20 text-white'
                                : 'border-slate-700/80 bg-slate-950/60 text-slate-300 hover:border-slate-600'
                            )}
                          >
                            <img
                              src={char.avatarUrl}
                              alt={char.name}
                              className="h-5 w-5 rounded-full object-cover"
                            />
                            <span className="max-w-[110px] truncate">{char.name}</span>
                            {selected && <Check className="h-3 w-3 text-cyan-300" />}
                          </button>
                        )
                      })}
                  </div>
                </div>
              )}

              {/* Phase 2: Nano Banana 3 Continuity Set Relight */}
              <div className="rounded-lg border border-indigo-500/30 bg-indigo-950/20 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-200">
                    <Wand2 className="h-3.5 w-3.5 text-indigo-400" />
                    Place &amp; Relight Host in Continuity Studio Set (2K · Nano Banana 3)
                  </span>
                  <span className="text-[10px] text-indigo-300/80">15 cr</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={selectedLocationId}
                    onChange={(e) => setSelectedLocationId(e.target.value)}
                    className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-100 focus:border-indigo-400 focus:outline-none"
                  >
                    <option value="__default_studio__">Acoustic Podcast Studio (Default)</option>
                    {locationReferences.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.locationDisplay || loc.location}
                      </option>
                    ))}
                  </select>
                  <select
                    value={plateFraming}
                    onChange={(e) =>
                      setPlateFraming(e.target.value as 'closeup' | 'medium_closeup' | 'medium')
                    }
                    className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-100 focus:border-indigo-400 focus:outline-none"
                  >
                    <option value="closeup">Close-Up (Head &amp; Shoulders)</option>
                    <option value="medium_closeup">Medium Close-Up (Podcast Desk)</option>
                    <option value="medium">Medium Studio Shot (Waist-Up)</option>
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    disabled={composingPlate || generatingMultiCamPack || !hostPlateUrl}
                    onClick={() => void handleComposeHostPlate('opening')}
                    className="h-7 bg-indigo-600 hover:bg-indigo-500 text-white text-[11px]"
                  >
                    {composingPlate ? (
                      <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="mr-1 h-3 w-3" />
                    )}
                    Relight in Studio Set (2K)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={generatingMultiCamPack || composingPlate || !hostPlateUrl}
                    onClick={() => void handleGenerateMultiCamPack()}
                    className="h-7 border-cyan-500/50 bg-cyan-500/15 text-[11px] text-cyan-100 hover:bg-cyan-500/25"
                    title="Generate 3 matched 2K Virtual Studio cameras (Cam A Wide Desk, Cam B Tight Close-Up, Cam C 45° Side Angle) locked to this exact studio set"
                  >
                    {generatingMultiCamPack ? (
                      <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                    ) : (
                      <Camera className="mr-1 h-3 w-3" />
                    )}
                    3-Cam Virtual Studio Pack (45 cr)
                  </Button>
                  {onSaveStudioLocation && hostPlateUrl && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await onSaveStudioLocation({
                          name: `Studio Host Plate · Shot #${beatNumber ?? 1}`,
                          imageUrl: hostPlateUrl,
                          description: '2K relit Studio Host Plate saved from Host Presenter Studio',
                        })
                        toast.success('Pinned to Continuity Locations')
                      }}
                      className="h-7 border-slate-700 text-[10px] text-slate-300 hover:bg-slate-800"
                    >
                      Pin to Continuity
                    </Button>
                  )}
                </div>

                {/* Pillar 2: Multi-Cam Virtual Studio Switcher */}
                {Object.keys(virtualCamPlates).length > 0 && (
                  <div className="pt-2 border-t border-indigo-500/20 space-y-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300 flex items-center gap-1">
                      <Camera className="h-3 w-3" />
                      Multi-Cam Virtual Studio Angles (Saved in Show Brand Kit)
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {DEFAULT_THREE_CAM_PACK.map((angleId) => {
                        const url = virtualCamPlates[angleId]
                        const spec = VIRTUAL_CAMERA_ANGLES[angleId]
                        if (!url) return null
                        const isSelected = hostPlateUrl === url || activeCamAngle === angleId
                        return (
                          <button
                            key={angleId}
                            type="button"
                            onClick={() => {
                              setHostPlateUrl(url)
                              setActiveCamAngle(angleId)
                              setStageView('plate')
                            }}
                            className={cn(
                              'overflow-hidden rounded-lg border text-left transition',
                              isSelected
                                ? 'border-cyan-400 ring-1 ring-cyan-400/60 bg-cyan-500/10'
                                : 'border-slate-700/80 bg-slate-950/70 hover:border-slate-500'
                            )}
                          >
                            <img
                              src={url}
                              alt={spec.camLabel}
                              className="aspect-video w-full object-cover"
                            />
                            <div className="px-1.5 py-1 text-[9px] font-medium text-slate-200 truncate">
                              {spec.camLabel}
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Bookend F2V Closing Plate controls */}
                {engine === 'kling_f2v_lipsync' && (
                  <div className="pt-2 mt-1 border-t border-indigo-500/20 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-300">
                      10s Bookend F2V Closing Pose (optional — locks end-of-shot continuity):
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        ref={closingFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0]
                          if (f) void uploadHostImageFile(f, 'closing')
                          e.target.value = ''
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={composingClosingPlate || !hostPlateUrl}
                        onClick={() => void handleComposeHostPlate('closing')}
                        className="h-6 border-indigo-400/50 bg-indigo-500/15 text-[10px] text-indigo-200 hover:bg-indigo-500/25"
                      >
                        {composingClosingPlate ? (
                          <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                        ) : (
                          <Layers className="mr-1 h-3 w-3" />
                        )}
                        Generate Closing Pose
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={uploadingClosingPlate}
                        onClick={() => closingFileInputRef.current?.click()}
                        className="h-6 border-slate-700 text-[10px] text-slate-300 hover:bg-slate-800"
                      >
                        Upload End Photo
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Step 2 (All 4 Voice Options) + Step 3 (Motion Engine & Render) */}
          <div className="lg:col-span-6 space-y-3">
            {/* Step 2: All 4 Voice Options */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 text-[11px] font-bold text-emerald-300">
                    2
                  </span>
                  <h3 className="text-xs font-semibold text-white">
                    Voice Track (AI · Cloned · Dubbed · Broadcast Mic)
                  </h3>
                </div>
              </div>

              {/* 4 Voice Mode Tabs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-lg bg-slate-950 p-1 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setVoiceTab('existing')}
                  className={cn(
                    'rounded-md px-2 py-1.5 text-[11px] font-medium transition text-center',
                    voiceTab === 'existing'
                      ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  )}
                >
                  Beat / Dubbed
                </button>
                <button
                  type="button"
                  onClick={() => setVoiceTab('ai')}
                  className={cn(
                    'rounded-md px-2 py-1.5 text-[11px] font-medium transition text-center',
                    voiceTab === 'ai'
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  )}
                >
                  AI Voice
                </button>
                <button
                  type="button"
                  onClick={() => setVoiceTab('cloned')}
                  className={cn(
                    'rounded-md px-2 py-1.5 text-[11px] font-medium transition text-center',
                    voiceTab === 'cloned'
                      ? 'bg-purple-500/20 text-purple-200 border border-purple-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  )}
                >
                  Cloned Voice
                </button>
                <button
                  type="button"
                  onClick={() => setVoiceTab('mic')}
                  className={cn(
                    'rounded-md px-2 py-1.5 text-[11px] font-medium transition text-center',
                    voiceTab === 'mic'
                      ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  )}
                >
                  Voice Mic / Dub
                </button>
              </div>

              {/* TAB 1: Beat / Multi-Language Dubbed Audio Tracks */}
              {voiceTab === 'existing' && (
                <div className="space-y-2">
                  {availableDubLanguages.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setDubLangFilter('all')}
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[10px] border',
                          dubLangFilter === 'all'
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-700 text-slate-400'
                        )}
                      >
                        All Languages ({sceneAudioTracks.length})
                      </button>
                      {availableDubLanguages.map((lang) => (
                        <button
                          key={lang.code}
                          type="button"
                          onClick={() => setDubLangFilter(lang.code)}
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[10px] border',
                            dubLangFilter === lang.code
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                              : 'border-slate-700 text-slate-400'
                          )}
                        >
                          {lang.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {filteredSceneTracks.length === 0 ? (
                    <p className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-[11px] text-slate-400">
                      No generated scene/dub audio tracks found yet. Use <strong>AI Voice</strong>,{' '}
                      <strong>Cloned Voice</strong>, or <strong>Voice Mic / Dub</strong> to create one instantly.
                    </p>
                  ) : (
                    <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                      {filteredSceneTracks.map((track) => {
                        const selected = activeAudioUrl === track.audioUrl
                        return (
                          <button
                            key={track.id}
                            type="button"
                            onClick={() => {
                              setActiveAudioUrl(track.audioUrl)
                              setActiveAudioLabel(`${track.label} (${track.languageLabel})`)
                              setActiveAudioDurationSec(
                                Math.max(2, Math.round(track.durationSec ?? 8))
                              )
                              setActiveVoiceSource('existing_dub')
                              // Auto-align target stream to the selected dubbed track language!
                              setTargetLanguage(track.language)
                            }}
                            className={cn(
                              'w-full flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition',
                              selected
                                ? 'border-emerald-400 bg-emerald-500/15 text-white'
                                : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                            )}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-emerald-300">
                                  {track.language}
                                </span>
                                <span className="font-medium truncate">{track.label}</span>
                              </div>
                              {track.text && (
                                <p className="text-[10px] text-slate-400 truncate mt-0.5">
                                  {track.text}
                                </p>
                              )}
                            </div>
                            <span className="shrink-0 text-[10px] tabular-nums text-slate-400">
                              {track.durationSec ? formatSec(track.durationSec) : 'Audio'}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: AI Studio Voice (Gemini/Google TTS) */}
              {voiceTab === 'ai' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={aiVoiceId}
                      onChange={(e) => setAiVoiceId(e.target.value)}
                      className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-100 focus:border-cyan-400 focus:outline-none"
                    >
                      {CURATED_AI_STUDIO_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} — {v.hint}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={aiDeliveryPrompt}
                      onChange={(e) => setAiDeliveryPrompt(e.target.value)}
                      placeholder="Voice delivery tone (optional)..."
                      className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  <textarea
                    rows={3}
                    value={aiScriptText}
                    onChange={(e) => setAiScriptText(e.target.value)}
                    placeholder="Type or paste the spoken lines for this shot..."
                    className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={synthesizingAi || !aiScriptText.trim()}
                    onClick={() => void handleSynthesizeAiVoice()}
                    className="h-7 bg-cyan-600 hover:bg-cyan-500 text-white text-[11px]"
                  >
                    {synthesizingAi ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    Synthesize AI Studio Voice ({getLanguageDisplay(targetLanguage)})
                  </Button>
                </div>
              )}

              {/* TAB 3: Cloned Host Voice */}
              {voiceTab === 'cloned' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={selectedClonedCharId}
                      onChange={(e) => setSelectedClonedCharId(e.target.value)}
                      className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-100 focus:border-purple-400 focus:outline-none"
                    >
                      {clonedCharacters.length === 0 ? (
                        <option value="">No cast cloned voices configured</option>
                      ) : (
                        clonedCharacters.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} · {c.voiceName || c.voiceProvider || 'Cloned'}
                          </option>
                        ))
                      )}
                    </select>
                    <input
                      type="text"
                      value={customClonedVoiceId}
                      onChange={(e) => setCustomClonedVoiceId(e.target.value)}
                      placeholder="Or custom ElevenLabs Voice ID..."
                      className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-purple-400 focus:outline-none"
                    />
                  </div>
                  <textarea
                    rows={3}
                    value={clonedScriptText}
                    onChange={(e) => setClonedScriptText(e.target.value)}
                    placeholder="Enter the exact script for your cloned host voice..."
                    className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-purple-400 focus:outline-none"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      synthesizingCloned ||
                      !clonedScriptText.trim() ||
                      (!selectedClonedCharId && !customClonedVoiceId.trim())
                    }
                    onClick={() => void handleSynthesizeClonedVoice()}
                    className="h-7 bg-purple-600 hover:bg-purple-500 text-white text-[11px]"
                  >
                    {synthesizingCloned ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Volume2 className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    Generate Cloned Host Voice
                  </Button>
                </div>
              )}

              {/* TAB 4: Voice-Only 48 kHz Broadcast Mic Recorder OR Upload Dub */}
              {voiceTab === 'mic' && (
                <div className="space-y-2">
                  {initialScriptText && (
                    <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1.5 text-[11px] text-slate-300 max-h-20 overflow-y-auto">
                      <span className="text-[9px] uppercase tracking-wider text-amber-300 font-semibold block mb-0.5">
                        Mini Teleprompter
                      </span>
                      {initialScriptText}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={micPreset}
                      onChange={(e) => setMicPreset(e.target.value as StudioVoicePresetId)}
                      disabled={isRecordingVoice}
                      className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-100"
                    >
                      {Object.values(STUDIO_VOICE_PRESETS).map((p) => (
                        <option key={p.id} value={p.id}>
                          DSP: {p.label}
                        </option>
                      ))}
                    </select>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={micNoiseSuppression}
                        disabled={isRecordingVoice}
                        onChange={(e) => setMicNoiseSuppression(e.target.checked)}
                        className="rounded border-slate-600"
                      />
                      Room Noise Filter
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!isRecordingVoice ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={uploadingAudio}
                        onClick={() => void handleStartVoiceRecord()}
                        className="h-8 bg-rose-600 hover:bg-rose-500 text-white text-[11px]"
                      >
                        <Mic className="mr-1.5 h-3.5 w-3.5" />
                        Record Voice-Only (48 kHz WAV)
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleStopVoiceRecord}
                        className="h-8 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[11px]"
                      >
                        <Square className="mr-1.5 h-3 w-3 fill-current" />
                        Stop Recording ({formatSec(recordingSeconds)})
                      </Button>
                    )}

                    <input
                      ref={audioFileInputRef}
                      type="file"
                      accept="audio/mpeg,audio/wav,audio/mp4,audio/x-m4a,audio/aac,.mp3,.wav,.m4a"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) {
                          void uploadAudioBlob(
                            f,
                            f.name,
                            `Uploaded Dub · ${f.name}`,
                            'uploaded_audio'
                          )
                        }
                        e.target.value = ''
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={uploadingAudio || isRecordingVoice}
                      onClick={() => audioFileInputRef.current?.click()}
                      className="h-8 border-slate-700 text-[11px] text-slate-200 hover:bg-slate-800"
                    >
                      {uploadingAudio ? (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="mr-1.5 h-3.5 w-3.5" />
                      )}
                      Upload MP3 / WAV / Dub
                    </Button>
                  </div>

                  {/* Live zero-re-render VU meter */}
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      ref={vuFillRef}
                      className="h-full w-0 bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 transition-[width] duration-75"
                    />
                  </div>
                </div>
              )}

              {/* Locked Active Voice Track Preview */}
              {activeAudioUrl && (
                <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/20 px-2.5 py-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-emerald-200 truncate">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span className="truncate">{activeAudioLabel || 'Voice Track Ready'}</span>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setRoughCutOpen(true)}
                        className="h-6 border-emerald-500/40 bg-emerald-500/10 px-2 text-[10px] text-emerald-200 hover:bg-emerald-500/20"
                        title="Open Text-Based Rough-Cut Editor to remove silences, um/uh fillers, and false starts"
                      >
                        <Scissors className="mr-1 h-3 w-3" />
                        Rough-Cut Polish
                      </Button>
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-emerald-200">
                        {formatSec(activeAudioDurationSec)}
                      </span>
                    </div>
                  </div>
                  <audio
                    key={activeAudioUrl}
                    src={activeAudioUrl}
                    controls
                    className="h-8 w-full"
                  />
                </div>
              )}
            </div>

            {/* Step 3: Motion Engine & Generate */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-500/20 text-[11px] font-bold text-amber-300">
                    3
                  </span>
                  <h3 className="text-xs font-semibold text-white">
                    Performance Engine &amp; Render
                  </h3>
                </div>
                <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200 tabular-nums">
                  Est. {estimatedCredits} credits
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setEngine('kling_avatar')}
                  className={cn(
                    'rounded-lg border p-2 text-left transition',
                    engine === 'kling_avatar'
                      ? 'border-cyan-400 bg-cyan-500/15 text-white'
                      : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold">Kling Avatar</span>
                    <span className="rounded bg-cyan-500/25 px-1 py-0.5 text-[9px] text-cyan-200">
                      Best
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    2s–300s · Single 2K photo + full lip-sync &amp; micro-expressions
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setEngine('kling_f2v_lipsync')}
                  className={cn(
                    'rounded-lg border p-2 text-left transition',
                    engine === 'kling_f2v_lipsync'
                      ? 'border-indigo-400 bg-indigo-500/15 text-white'
                      : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold">10s Bookend F2V</span>
                    <Film className="h-3 w-3 text-indigo-300" />
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    5s/10s Start→End pose motion + Kling Lip-Sync lock
                  </p>
                </button>

                <button
                  type="button"
                  disabled={!existingVideoUrl}
                  onClick={() => setEngine('kling_resync')}
                  className={cn(
                    'rounded-lg border p-2 text-left transition',
                    !existingVideoUrl
                      ? 'border-slate-800/60 bg-slate-950/30 text-slate-600 cursor-not-allowed'
                      : engine === 'kling_resync'
                        ? 'border-emerald-400 bg-emerald-500/15 text-white'
                        : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold">Re-Sync Clip</span>
                    <RefreshCw className="h-3 w-3 text-emerald-300" />
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {existingVideoUrl
                      ? 'Keep beat video, re-sync mouth to new dub/voice'
                      : 'Requires an existing beat video clip'}
                  </p>
                </button>
              </div>

              {/* Engine-specific quality / duration controls */}
              {engine === 'kling_avatar' && (
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="text-slate-400">Output Quality:</span>
                  <button
                    type="button"
                    onClick={() => setAvatarQuality('std')}
                    className={cn(
                      'rounded-md border px-2.5 py-1 text-[11px]',
                      avatarQuality === 'std'
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                        : 'border-slate-700 text-slate-400'
                    )}
                  >
                    720p Draft (std · 18 cr/s)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAvatarQuality('pro')}
                    className={cn(
                      'rounded-md border px-2.5 py-1 text-[11px]',
                      avatarQuality === 'pro'
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                        : 'border-slate-700 text-slate-400'
                    )}
                  >
                    1080p Broadcast (pro · 28 cr/s)
                  </button>
                </div>
              )}

              {engine === 'kling_f2v_lipsync' && (
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="text-slate-400">Bookend Shot Length:</span>
                  <button
                    type="button"
                    onClick={() => setF2vDurationSec(5)}
                    className={cn(
                      'rounded-md border px-2.5 py-1 text-[11px]',
                      f2vDurationSec === 5
                        ? 'border-indigo-400 bg-indigo-500/20 text-indigo-100'
                        : 'border-slate-700 text-slate-400'
                    )}
                  >
                    5s Shot
                  </button>
                  <button
                    type="button"
                    onClick={() => setF2vDurationSec(10)}
                    className={cn(
                      'rounded-md border px-2.5 py-1 text-[11px]',
                      f2vDurationSec === 10
                        ? 'border-indigo-400 bg-indigo-500/20 text-indigo-100'
                        : 'border-slate-700 text-slate-400'
                    )}
                  >
                    10s Dialogue Shot (Stitchable)
                  </button>
                </div>
              )}

              {engine !== 'kling_resync' && (
                <textarea
                  rows={2}
                  value={actingDirection}
                  onChange={(e) => setActingDirection(e.target.value)}
                  placeholder="Acting, eye-contact, and subtle gesture cues..."
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              )}

              {/* Primary Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  disabled={
                    isGenerating ||
                    !activeAudioUrl ||
                    (engine !== 'kling_resync' && !hostPlateUrl)
                  }
                  onClick={() => void handleGenerateHostClip()}
                  className="flex-1 bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-slate-950 font-semibold text-xs h-9"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Rendering Host Shot…
                    </>
                  ) : (
                    <>
                      <Video className="mr-2 h-4 w-4" />
                      {engine === 'kling_avatar'
                        ? `Generate ${avatarQuality === 'pro' ? '1080p' : '720p'} Kling Avatar`
                        : engine === 'kling_f2v_lipsync'
                          ? `Generate ${f2vDurationSec}s Bookend F2V + Lip-Sync`
                          : `Re-Sync Clip (${getLanguageDisplay(targetLanguage)})`}
                    </>
                  )}
                </Button>

                {generatedClip && (
                  <Button
                    type="button"
                    disabled={savingClip}
                    onClick={() => void handleSaveToShot()}
                    className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs h-9 px-4"
                  >
                    {savingClip ? (
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="mr-1.5 h-4 w-4" />
                    )}
                    Save to Shot #{beatNumber ?? (segment.sequenceIndex ?? 0) + 1}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
      {activeAudioUrl && (
        <TextBasedRoughCutModal
          open={roughCutOpen}
          onOpenChange={setRoughCutOpen}
          audioUrl={activeAudioUrl}
          projectId={projectId}
          language={targetLanguage}
          onApplyPolishedAudio={(polished) => {
            setActiveAudioUrl(polished.audioUrl)
            setActiveAudioDurationSec(Math.max(2, Math.round(polished.durationSec)))
            setActiveAudioLabel(
              `Rough-Cut Polished (${formatSec(polished.durationSec)} · cut ${polished.savedSec}s)`
            )
            setActiveVoiceSource('recorded_voice')
          }}
        />
      )}
      {projectId && (
        <HostEnrollmentQrModal
          open={hostEnrollmentQrOpen}
          onOpenChange={setHostEnrollmentQrOpen}
          projectId={projectId}
          characterId={hostCharacters[0]?.id}
          characterName={hostCharacters[0]?.name}
          locale={targetLanguage}
        />
      )}
    </Dialog>
  )
}
