'use client'

import React, { useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Compass,
  DoorOpen,
  Download,
  Film,
  Loader2,
  MapPin,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Wand2,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { Room360Viewer } from './Room360Viewer'
import {
  PROPERTY_AUTO_PREP_PRESETS,
  PROPERTY_LIGHTING_PRESETS,
  PROPERTY_LIVING_EXPERIENCE_PRESETS,
  PROPERTY_STYLE_PRESETS,
  getPropertyStyleTier,
  getRoomSourcePhotos,
  type PropertyAutoPrepPresetId,
  type PropertyLightingId,
  type PropertyLivingExperiencePresetId,
  type PropertyRoom,
  type PropertyRoom360Hotspot,
  type PropertyRoom360Keyframe,
  type PropertyStyleId,
  type PropertyTourDTO,
} from '@/lib/propertyTours/types'

export interface TrueSpace360RoomPanelProps {
  tour: PropertyTourDTO
  activeRoom: PropertyRoom
  allRooms: PropertyRoom[]
  onTourUpdated: (tour: PropertyTourDTO) => void
  onSaveRoomsPatch: (nextRooms: PropertyRoom[]) => Promise<void>
  perPlateCredits: number
}

const DECOR_PRESET_OPTIONS = PROPERTY_STYLE_PRESETS.filter((p) => p.id !== 'as_is')

export function TrueSpace360RoomPanel({
  tour,
  activeRoom,
  allRooms,
  onTourUpdated,
  onSaveRoomsPatch,
  perPlateCredits,
}: TrueSpace360RoomPanelProps) {
  const sourcePhotos = useMemo(() => getRoomSourcePhotos(activeRoom), [activeRoom])
  const pack = activeRoom.room360 ?? null
  const asIsMasterUrl = pack?.asIsMasterUrl || activeRoom.panorama360Url || null
  const decorLayers = pack?.decorLayers ?? []
  const hotspots = pack?.hotspots ?? []
  const tourKeyframes = pack?.tourKeyframes ?? []
  const ledger = pack?.architecturalLedger ?? null

  const native360InputRef = useRef<HTMLInputElement | null>(null)
  const realAgentVideoInputRef = useRef<HTMLInputElement | null>(null)
  const portalVideoInputRefs = useRef<Record<string, HTMLInputElement | null>>({})

  // Step 1-2: Vision QA + As-Is 360° Synthesis state
  const [runningVisionQa, setRunningVisionQa] = useState(false)
  const [synthesizing, setSynthesizing] = useState(false)
  const [approvingMaster, setApprovingMaster] = useState(false)
  const [uploadingNative360, setUploadingNative360] = useState(false)
  const [uploadingAgentClip, setUploadingAgentClip] = useState(false)
  const [targetResolution, setTargetResolution] = useState<'2K' | '4K' | '8K'>('4K')
  const [forceSeamHeal, setForceSeamHeal] = useState(false)
  const [captureNotes, setCaptureNotes] = useState('')

  // Step 3: Batch Pixel-Locked 360° Decor Generation state
  const [selectedDecorStyles, setSelectedDecorStyles] = useState<PropertyStyleId[]>([
    'vacant_declutter',
    'modern_coastal',
    'japandi_zen',
  ])
  const [decorLighting, setDecorLighting] = useState<PropertyLightingId>('daylight')
  const [decorCustomPrompt, setDecorCustomPrompt] = useState('')
  const [generatingDecor, setGeneratingDecor] = useState(false)

  // Live Studio 360° QA Viewer state
  const [previewLayerId, setPreviewLayerId] = useState<string | null>(null)
  const [studioCompareMode, setStudioCompareMode] = useState(false)
  const [studioSplitPct, setStudioSplitPct] = useState(50)
  const [currentCam, setCurrentCam] = useState({ yawDeg: 0, pitchDeg: -3, fov: 60 })

  // Step 4: Click-to-Place Doorway Portal & Camera Keyframe Editor
  const [placementMode, setPlacementMode] = useState(false)
  const [pendingPinCoords, setPendingPinCoords] = useState<{ yawDeg: number; pitchDeg: number } | null>(null)
  const [portalTargetRoomId, setPortalTargetRoomId] = useState<string>(
    () => allRooms.find((r) => r.id !== activeRoom.id)?.id || ''
  )
  const [portalLabel, setPortalLabel] = useState('')
  const [portalEntryYaw, setPortalEntryYaw] = useState(0)
  const [savingSpatial, setSavingSpatial] = useState(false)
  const [keyframeTimeSec, setKeyframeTimeSec] = useState('0')

  // Step 0: AI Auto-Prep Raw Agent Photos (MLS HDR, Blue Sky, Day-to-Dusk, 2D Declutter)
  const [autoPrepPreset, setAutoPrepPreset] = useState<PropertyAutoPrepPresetId>('mls_hdr_prep')
  const [runningAutoPrep, setRunningAutoPrep] = useState(false)

  // Step 5: 1-Click Veo 3.1 Living Experience Motion Clip Generator
  const [livingPreset, setLivingPreset] = useState<PropertyLivingExperiencePresetId>('family_gathering')
  const [livingCustomPrompt, setLivingCustomPrompt] = useState('')
  const [generatingLivingClip, setGeneratingLivingClip] = useState(false)

  const autoPreppedPhotos = pack?.autoPreppedPhotos ?? []
  const livingExperiences = pack?.livingExperiences ?? []

  const handleRunAutoPrepPhotos = async () => {
    if (sourcePhotos.length === 0) {
      toast.error('Upload at least 1 raw room photo below before running AI Auto-Prep.')
      return
    }
    setRunningAutoPrep(true)
    try {
      const res = await fetch(
        `/api/property-tours/${encodeURIComponent(tour.id)}/rooms/${encodeURIComponent(activeRoom.id)}/auto-prep-photos`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ preset: autoPrepPreset }),
        }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.tour) {
        throw new Error(data?.error || 'Auto-Prep photo enhancement failed')
      }
      onTourUpdated(data.tour as PropertyTourDTO)
      toast.success(
        `Auto-Prepped ${data.preppedPhotos?.length || 1} MLS photo(s) (${data.creditsCharged ?? 30} cr) — unedited originals preserved!`
      )
    } catch (err: any) {
      toast.error(err?.message || 'Auto-Prep failed')
    } finally {
      setRunningAutoPrep(false)
    }
  }

  const handleGenerateLivingClip = async () => {
    if (sourcePhotos.length === 0 && !asIsMasterUrl) {
      toast.error('Upload at least 1 room photo before generating a Living Experience motion clip.')
      return
    }
    setGeneratingLivingClip(true)
    try {
      const res = await fetch(
        `/api/property-tours/${encodeURIComponent(tour.id)}/rooms/${encodeURIComponent(activeRoom.id)}/generate-living-clip`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            preset: livingPreset,
            customPrompt: livingCustomPrompt.trim() || undefined,
          }),
        }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.tour) {
        throw new Error(data?.error || 'Living Experience video generation failed')
      }
      onTourUpdated(data.tour as PropertyTourDTO)
      setLivingCustomPrompt('')
      toast.success(
        `Veo 3.1 Living Motion clip "${data.livingExperience?.label || 'Living Motion'}" attached to 360° room (${data.creditsCharged ?? 150} cr)!`
      )
    } catch (err: any) {
      toast.error(err?.message || 'Living Experience generation failed')
    } finally {
      setGeneratingLivingClip(false)
    }
  }

  const activePreviewLayer = useMemo(() => {
    if (!decorLayers.length) return null
    if (previewLayerId) {
      const found = decorLayers.find((l) => l.id === previewLayerId)
      if (found) return found
    }
    return decorLayers[0]
  }, [decorLayers, previewLayerId])

  const activePreviewUrl = activePreviewLayer?.panoramaUrl || asIsMasterUrl
  const canStudioCompare = Boolean(
    asIsMasterUrl && activePreviewUrl && activePreviewUrl !== asIsMasterUrl
  )

  const toggleDecorStyle = (styleId: PropertyStyleId) => {
    setSelectedDecorStyles((prev) =>
      prev.includes(styleId) ? prev.filter((s) => s !== styleId) : [...prev, styleId]
    )
  }

  const handleRunVisionQa = async () => {
    if (sourcePhotos.length === 0) {
      toast.error('Upload at least 1 real room photo below before running Room Consistency QA.')
      return
    }
    setRunningVisionQa(true)
    try {
      const res = await fetch(
        `/api/property-tours/${encodeURIComponent(tour.id)}/rooms/${encodeURIComponent(activeRoom.id)}/synthesize-360`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'vision_qa_only' }),
        }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.tour) {
        throw new Error(data?.error || 'Room Consistency QA failed')
      }
      onTourUpdated(data.tour as PropertyTourDTO)
      if (data.ledger?.sameRoomVerified === false) {
        toast.warning('Vision QA flagged a potential room mismatch — review the warnings below.')
      } else {
        toast.success(
          `Room Consistency QA passed (${Math.round((data.ledger?.confidenceScore ?? 0.9) * 100)}% match) & Architectural Ledger extracted!`
        )
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Vision QA failed')
    } finally {
      setRunningVisionQa(false)
    }
  }

  const handleSynthesizeAsIs360 = async () => {
    if (sourcePhotos.length === 0) {
      toast.error('Upload at least 1 real room photo (4 clockwise photos recommended) first.')
      return
    }
    setSynthesizing(true)
    try {
      const res = await fetch(
        `/api/property-tours/${encodeURIComponent(tour.id)}/rooms/${encodeURIComponent(activeRoom.id)}/synthesize-360`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'synthesize',
            targetResolution,
            forceSeamHeal,
            runVisionQa: true,
            customInstructions: captureNotes.trim() || undefined,
          }),
        }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.tour) {
        throw new Error(data?.message || data?.error || '360° room synthesis failed')
      }
      onTourUpdated(data.tour as PropertyTourDTO)
      setPreviewLayerId(null)
      setStudioCompareMode(false)
      toast.success(
        `Built True-Space As-Is 360° Master (${data.creditsCharged ?? 0} cr · ${
          data.seamHealed ? 'Roll-and-Mask Seam Healed' : `Seam Δ ${data.seamL1Delta ?? 0}`
        })!`
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to synthesize As-Is 360°')
    } finally {
      setSynthesizing(false)
    }
  }

  const handleApproveMaster = async () => {
    setApprovingMaster(true)
    try {
      const res = await fetch(
        `/api/property-tours/${encodeURIComponent(tour.id)}/rooms/${encodeURIComponent(activeRoom.id)}/synthesize-360`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'approve_master' }),
        }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.tour) {
        throw new Error(data?.error || 'Could not approve master')
      }
      onTourUpdated(data.tour as PropertyTourDTO)
      toast.success('As-Is 360° Reality Master approved & locked for Decor Staging!')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Approval failed')
    } finally {
      setApprovingMaster(false)
    }
  }

  const handleUploadAsset = async (
    assetKind: 'native_360' | 'real_agent_video' | 'portal_transition_video',
    file: File,
    hotspotId?: string
  ) => {
    if (assetKind === 'native_360') setUploadingNative360(true)
    if (assetKind === 'real_agent_video') setUploadingAgentClip(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('roomId', activeRoom.id)
      fd.append('assetKind', assetKind)
      if (hotspotId) fd.append('hotspotId', hotspotId)

      const res = await fetch(`/api/property-tours/${encodeURIComponent(tour.id)}/upload-photo`, {
        method: 'POST',
        body: fd,
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.tour) {
        throw new Error(data?.error || 'Upload failed')
      }
      onTourUpdated(data.tour as PropertyTourDTO)
      if (assetKind === 'native_360') {
        setPreviewLayerId(null)
        toast.success('Uploaded native 2:1 360° camera panorama as Reality Master!')
      } else if (assetKind === 'real_agent_video') {
        toast.success('Uploaded real on-camera agent walkthrough clip!')
      } else {
        toast.success('Attached real walkthrough transition clip to doorway portal!')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploadingNative360(false)
      setUploadingAgentClip(false)
    }
  }

  const handleGenerateDecorBatch = async () => {
    if (!asIsMasterUrl) {
      toast.error('Build or upload the As-Is 360° Reality Master first.')
      return
    }
    if (selectedDecorStyles.length === 0) {
      toast.error('Select at least one decor style to generate.')
      return
    }
    setGeneratingDecor(true)
    try {
      const res = await fetch(
        `/api/property-tours/${encodeURIComponent(tour.id)}/rooms/${encodeURIComponent(activeRoom.id)}/generate-decor-360`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            styles: selectedDecorStyles,
            lighting: decorLighting,
            targetResolution: '4K',
            customInstructions: decorCustomPrompt.trim() || undefined,
          }),
        }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.tour) {
        throw new Error(data?.message || data?.error || 'Decor generation failed')
      }
      onTourUpdated(data.tour as PropertyTourDTO)
      const firstNew = Array.isArray(data.generatedLayers) ? data.generatedLayers[0] : null
      if (firstNew?.id) {
        setPreviewLayerId(firstNew.id)
      }
      if (Array.isArray(data.errors) && data.errors.length > 0) {
        toast.warning(
          `Generated ${data.generatedLayers?.length ?? 0} decor 360° layer(s) (${data.totalCreditsCharged ?? 0} cr), with warning: ${data.errors[0]}`
        )
      } else {
        toast.success(
          `Generated ${data.generatedLayers?.length ?? selectedDecorStyles.length} pixel-locked 360° decor layer(s) (${data.totalCreditsCharged ?? 0} cr)!`
        )
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate decor styles')
    } finally {
      setGeneratingDecor(false)
    }
  }

  const handleSavePortalPin = async () => {
    if (!pendingPinCoords) return
    const targetRoom = allRooms.find((r) => r.id === portalTargetRoomId)
    if (!targetRoom) {
      toast.error('Choose a destination room for this doorway portal.')
      return
    }
    const newHotspot: PropertyRoom360Hotspot = {
      id: `portal-${Date.now().toString(36)}`,
      type: 'portal',
      yawDeg: pendingPinCoords.yawDeg,
      pitchDeg: pendingPinCoords.pitchDeg,
      label: portalLabel.trim() || `Enter ${targetRoom.name}`,
      targetRoomId: targetRoom.id,
      targetEntryYawDeg: portalEntryYaw,
    }
    const nextRooms = allRooms.map((r) => {
      if (r.id !== activeRoom.id) return r
      const existing = r.room360 ?? {
        captureMode: 'four_photo_nb3' as const,
        asIsMasterUrl,
        decorLayers: [],
        hotspots: [],
      }
      return {
        ...r,
        room360: {
          ...existing,
          hotspots: [...(existing.hotspots ?? []), newHotspot],
        },
      }
    })
    setSavingSpatial(true)
    try {
      await onSaveRoomsPatch(nextRooms)
      setPendingPinCoords(null)
      setPortalLabel('')
      setPlacementMode(false)
      toast.success(`Placed 3D doorway portal "${newHotspot.label}"!`)
    } finally {
      setSavingSpatial(false)
    }
  }

  const handleDeleteHotspot = async (hotspotId: string) => {
    const nextRooms = allRooms.map((r) => {
      if (r.id !== activeRoom.id || !r.room360) return r
      return {
        ...r,
        room360: {
          ...r.room360,
          hotspots: r.room360.hotspots.filter((h) => h.id !== hotspotId),
        },
      }
    })
    await onSaveRoomsPatch(nextRooms)
    toast.success('Removed doorway portal.')
  }

  const handleCaptureKeyframe = async () => {
    const tSec = Math.max(0, Number(keyframeTimeSec) || 0)
    const kf: PropertyRoom360Keyframe = {
      timeSec: tSec,
      yawDeg: currentCam.yawDeg,
      pitchDeg: currentCam.pitchDeg,
      fov: currentCam.fov,
      decorLayerId: activePreviewLayer?.id ?? null,
    }
    const nextRooms = allRooms.map((r) => {
      if (r.id !== activeRoom.id) return r
      const existing = r.room360 ?? {
        captureMode: 'four_photo_nb3' as const,
        asIsMasterUrl,
        decorLayers: [],
        hotspots: [],
      }
      const nextKfs = [...(existing.tourKeyframes ?? []).filter((k) => k.timeSec !== tSec), kf].sort(
        (a, b) => a.timeSec - b.timeSec
      )
      return {
        ...r,
        room360: {
          ...existing,
          tourKeyframes: nextKfs,
        },
      }
    })
    setSavingSpatial(true)
    try {
      await onSaveRoomsPatch(nextRooms)
      setKeyframeTimeSec(String(tSec + 10))
      toast.success(`Saved 360° walkthrough waypoint at ${tSec}s (${kf.yawDeg}°, ${kf.pitchDeg}°)!`)
    } finally {
      setSavingSpatial(false)
    }
  }

  const asIsEstimateCredits =
    targetResolution === '8K'
      ? Math.round(perPlateCredits * 3.5)
      : targetResolution === '4K'
        ? Math.round(perPlateCredits * 2)
        : perPlateCredits
  const decorBatchEstimateCredits = selectedDecorStyles.length * perPlateCredits

  return (
    <section
      data-testid="true-space-360-studio-panel"
      className="rounded-2xl border border-cyan-500/35 bg-gradient-to-br from-slate-900 via-gray-900 to-slate-950 p-5 shadow-2xl space-y-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-gray-800 pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              <ShieldCheck className="h-3 w-3" />
              Reality-First · MLS &amp; AB 723 Ready
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-200">
              <Compass className="h-3 w-3" />
              Nano Banana 3 True-Space 360°
            </span>
          </div>
          <h2 className="text-lg font-bold text-white">
            {activeRoom.name} — True-Space 360° &amp; Live Decor Studio
          </h2>
          <p className="text-xs text-gray-400 max-w-2xl">
            Upload 4 real clockwise smartphone photos (0° Front → 90° Right → 180° Rear → 270° Left)
            to synthesize a zero-seam <strong className="text-white">As-Is 360° Reality Master</strong>,
            then derive pixel-locked <strong className="text-white">360° Decor Styles</strong> that buyers
            can swap and compare live without moving walls or windows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/property-tours/${encodeURIComponent(tour.id)}/compliance-pack`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Download MLS / AB 723 Pack (.zip)
          </a>
        </div>
      </div>

      {/* STEP 1 & 2: SOURCE CAPTURE STATUS + AS-IS 360° MASTER SYNTHESIS */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-3 rounded-xl border border-gray-800 bg-gray-950/75 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
              Step 1 · Real Capture Sources ({sourcePhotos.length}/4 Photos)
            </h3>
            <button
              type="button"
              onClick={() => void handleRunVisionQa()}
              disabled={runningVisionQa || sourcePhotos.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-700 bg-gray-900 px-2.5 py-1 text-[11px] font-medium text-gray-200 hover:border-cyan-500/50 hover:text-white disabled:opacity-50"
            >
              {runningVisionQa ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <ShieldCheck className="h-3 w-3 text-emerald-400" />
              )}
              Verify Room Match
            </button>
          </div>

          <p className="text-[11px] text-gray-400 leading-relaxed">
            Shoot 4 landscape photos from room center (<strong className="text-gray-200">0.5× ultra-wide</strong>,
            eye level ~1.5m, lights on, blinds open) in the 4 cards below — or upload a native 2:1 360° camera image directly.
          </p>

          {/* Vision QA Architectural Ledger Card */}
          {ledger && (
            <div
              className={`rounded-lg border p-3 text-[11px] space-y-1.5 ${
                ledger.sameRoomVerified
                  ? 'border-emerald-500/35 bg-emerald-950/20 text-emerald-100'
                  : 'border-amber-500/45 bg-amber-950/25 text-amber-100'
              }`}
            >
              <div className="flex items-center justify-between font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  {ledger.sameRoomVerified ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                  )}
                  {ledger.sameRoomVerified
                    ? `Same-Room Verified (${Math.round(ledger.confidenceScore * 100)}%)`
                    : 'Potential Room Mismatch Detected'}
                </span>
              </div>
              <p className="text-gray-300">
                <strong>Floor:</strong> {ledger.flooringMaterial} · <strong>Windows:</strong>{' '}
                {ledger.windowAndViewSummary}
              </p>
              {ledger.warnings.length > 0 && (
                <ul className="list-disc pl-4 text-amber-200 space-y-0.5">
                  {ledger.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Direct Pro Hardware & Real Agent Video Uploads */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <input
              ref={native360InputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void handleUploadAsset('native_360', f)
                e.target.value = ''
              }}
            />
            <button
              type="button"
              onClick={() => native360InputRef.current?.click()}
              disabled={uploadingNative360}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-xs font-medium text-gray-200 hover:border-cyan-500/50 hover:text-white disabled:opacity-50"
            >
              {uploadingNative360 ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
              ) : (
                <Camera className="h-3.5 w-3.5 text-cyan-400" />
              )}
              Upload Native 360° (Insta360)
            </button>

            <input
              ref={realAgentVideoInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void handleUploadAsset('real_agent_video', f)
                e.target.value = ''
              }}
            />
            <button
              type="button"
              onClick={() => realAgentVideoInputRef.current?.click()}
              disabled={uploadingAgentClip}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-xs font-medium text-gray-200 hover:border-emerald-500/50 hover:text-white disabled:opacity-50"
            >
              {uploadingAgentClip ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
              ) : (
                <Video className="h-3.5 w-3.5 text-emerald-400" />
              )}
              {activeRoom.realAgentVideoUrl ? 'Replace Real Agent Clip' : 'Upload Real Agent Clip'}
            </button>
          </div>
          {activeRoom.realAgentVideoUrl && (
            <p className="text-[11px] text-emerald-300 flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5" />
              Real on-camera agent walkthrough clip attached for this room.
            </p>
          )}

          {/* Step 2 Controls: Build As-Is 360° Master */}
          <div className="border-t border-gray-800 pt-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                Step 2 · Build As-Is 360° Reality Master
              </h3>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300">
                <Zap className="h-3 w-3" />~{asIsEstimateCredits} cr
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(['2K', '4K', '8K'] as const).map((res) => (
                <button
                  key={res}
                  type="button"
                  onClick={() => setTargetResolution(res)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    targetResolution === res
                      ? 'border-cyan-400 bg-cyan-500/20 text-white'
                      : 'border-gray-800 bg-gray-900 text-gray-400 hover:text-white'
                  }`}
                >
                  {res === '4K' ? '4K WebGL (Best)' : res === '8K' ? '8K Master + 4K Web' : '2K Fast'}
                </button>
              ))}
              <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={forceSeamHeal}
                  onChange={(e) => setForceSeamHeal(e.target.checked)}
                  className="rounded border-gray-700 bg-gray-900 accent-cyan-500"
                />
                Force Roll-Mask Seam Heal
              </label>
            </div>

            <input
              type="text"
              value={captureNotes}
              onChange={(e) => setCaptureNotes(e.target.value)}
              placeholder="Optional capture grounding note (e.g. ocean visible through north sliders, walnut floors)..."
              className="w-full rounded-lg border border-gray-800 bg-gray-900 px-3 py-2 text-xs text-white placeholder:text-gray-500 focus:border-cyan-500 focus:outline-none"
            />

            <button
              type="button"
              onClick={() => void handleSynthesizeAsIs360()}
              disabled={synthesizing || sourcePhotos.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg hover:brightness-110 disabled:opacity-50"
            >
              {synthesizing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Synthesizing Zero-Seam As-Is 360° Master...
                </>
              ) : (
                <>
                  <Compass className="h-4 w-4" />
                  {asIsMasterUrl
                    ? `Rebuild As-Is 360° Master from ${sourcePhotos.length} Real Photo(s)`
                    : `Synthesize As-Is 360° Master from ${sourcePhotos.length} Real Photo(s)`}
                </>
              )}
            </button>
          </div>
        </div>

        {/* LIVE STUDIO 360° QA ORBITER + SEAM INSPECTOR + COMPARE WIPE */}
        <div className="lg:col-span-7 flex flex-col rounded-xl border border-gray-800 bg-black overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-800 bg-gray-950 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-cyan-400" />
              <span className="text-xs font-bold text-white">Live 360° QA Orbiter</span>
              {pack?.seamL1Delta != null && (
                <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  {pack.seamHealed ? 'Seam Healed ✓' : `Seam Δ ${pack.seamL1Delta}`}
                </span>
              )}
              {pack?.asIsApprovedAt && (
                <span className="rounded-full border border-cyan-500/35 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">
                  Master Approved ✓
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {canStudioCompare && (
                <button
                  type="button"
                  onClick={() => setStudioCompareMode((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    studioCompareMode
                      ? 'border-cyan-400 bg-cyan-500/25 text-cyan-100'
                      : 'border-gray-700 bg-gray-900 text-gray-300 hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  {studioCompareMode ? 'Exit 360° Wipe' : '360° Before/After QA'}
                </button>
              )}
              {asIsMasterUrl && !pack?.asIsApprovedAt && (
                <button
                  type="button"
                  onClick={() => void handleApproveMaster()}
                  disabled={approvingMaster}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 border border-emerald-400/50 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/30"
                >
                  {approvingMaster ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3" />
                  )}
                  Approve Reality Master
                </button>
              )}
            </div>
          </div>

          <div className="relative h-[320px] sm:h-[380px] w-full bg-slate-950">
            {activePreviewUrl ? (
              <Room360Viewer
                key={activeRoom.id}
                panoramaUrl={activePreviewUrl}
                comparePanoramaUrl={asIsMasterUrl}
                compareMode={studioCompareMode && canStudioCompare}
                splitPercent={studioSplitPct}
                onSplitPercentChange={setStudioSplitPct}
                compareLeftLabel="Real Room (As-Is Master)"
                compareRightLabel={activePreviewLayer?.label || 'Decor Layer'}
                roomName={activeRoom.name}
                defaultAutoOrbit={false}
                showSeamInspectButton
                hotspots={hotspots}
                placementMode={placementMode}
                onCanvasClickYawPitch={(coords) => {
                  setPendingPinCoords(coords)
                  toast.info(`Picked doorway point (${coords.yawDeg}°, ${coords.pitchDeg}°). Choose destination below.`)
                }}
                onCameraChange={setCurrentCam}
                preloadUrls={decorLayers.map((l) => l.panoramaUrl)}
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center text-gray-500">
                <Compass className="h-10 w-10 mb-2 text-gray-700" />
                <p className="text-sm font-semibold text-gray-300">
                  No True-Space 360° Master Yet
                </p>
                <p className="mt-1 max-w-sm text-xs text-gray-500">
                  Upload 4 clockwise photos below and click &ldquo;Synthesize As-Is 360° Master&rdquo;
                  (or upload a native 2:1 360° camera image) to inspect and stage this room in live 360°.
                </p>
              </div>
            )}
          </div>

          {/* Layer Switcher Strip inside Studio QA Orbiter */}
          {decorLayers.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto border-t border-gray-800 bg-gray-950 px-3 py-2">
              <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-gray-400 pr-1">
                360° Layers ({decorLayers.length}):
              </span>
              {decorLayers.map((layer) => {
                const selected = activePreviewLayer?.id === layer.id
                const isAsIs = layer.tier === 'as_is' || layer.style === 'as_is'
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => {
                      setPreviewLayerId(layer.id)
                      if (isAsIs) setStudioCompareMode(false)
                    }}
                    className={`shrink-0 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      selected
                        ? isAsIs
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                          : 'border-cyan-400 bg-cyan-500/25 text-cyan-100'
                        : 'border-gray-800 bg-gray-900 text-gray-400 hover:text-white'
                    }`}
                  >
                    {isAsIs && <ShieldCheck className="h-3 w-3 text-emerald-400" />}
                    <span>{layer.label}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* STEP 3: PIXEL-LOCKED 360° DECOR LAYER BATCH GENERATOR */}
      <div className="rounded-xl border border-gray-800 bg-gray-950/75 p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
              <Wand2 className="h-3.5 w-3.5" />
              Step 3 · Generate Pixel-Locked 360° Decor Styles (Derived from As-Is Master)
            </h3>
            <p className="mt-0.5 text-xs text-gray-400">
              Every decor layer anchors directly to your As-Is 360° Master so walls, windows,
              exterior views, and camera yaw remain 1:1 locked during live 360° switching and Before/After wipe.
            </p>
          </div>
          <div className="rounded-lg border border-cyan-500/30 bg-slate-950 px-3 py-1.5 text-right">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-cyan-400">
              Batch Estimate
            </span>
            <span className="text-sm font-bold text-white">
              ~{decorBatchEstimateCredits} cr{' '}
              <span className="text-[11px] font-normal text-gray-400">
                ({selectedDecorStyles.length} style{selectedDecorStyles.length === 1 ? '' : 's'})
              </span>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {DECOR_PRESET_OPTIONS.map((preset) => {
            const checked = selectedDecorStyles.includes(preset.id)
            const tier = getPropertyStyleTier(preset.id)
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => toggleDecorStyle(preset.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                  checked
                    ? 'border-cyan-400 bg-cyan-500/20 text-white'
                    : 'border-gray-800 bg-gray-900 text-gray-400 hover:border-gray-700 hover:text-white'
                }`}
              >
                <span
                  className={`flex h-3.5 w-3.5 items-center justify-center rounded border ${
                    checked ? 'border-cyan-400 bg-cyan-400 text-slate-950' : 'border-gray-600'
                  }`}
                >
                  {checked && <Check className="h-2.5 w-2.5" />}
                </span>
                <span>{preset.label}</span>
                {tier === 'remodel_concept' && (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                    Concept
                  </span>
                )}
              </button>
            )
          })}
        </div>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="flex items-center gap-1.5 shrink-0">
            {PROPERTY_LIGHTING_PRESETS.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setDecorLighting(l.id)}
                className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                  decorLighting === l.id
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-gray-800 bg-gray-900 text-gray-400 hover:text-white'
                }`}
              >
                {l.shortLabel}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={decorCustomPrompt}
            onChange={(e) => setDecorCustomPrompt(e.target.value)}
            placeholder="Optional custom decor direction (e.g. warm neutral sectional, woven jute rug, olive tree in corner)..."
            className="flex-1 rounded-xl border border-gray-800 bg-gray-900 px-3.5 py-2 text-xs text-white placeholder:text-gray-500 focus:border-cyan-500 focus:outline-none"
          />

          <button
            type="button"
            onClick={() => void handleGenerateDecorBatch()}
            disabled={generatingDecor || !asIsMasterUrl || selectedDecorStyles.length === 0}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-blue-600 to-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg hover:brightness-110 disabled:opacity-50"
          >
            {generatingDecor ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Generating {selectedDecorStyles.length} 360° Decor Layer(s)...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Generate {selectedDecorStyles.length} Locked 360° Decor Style
                {selectedDecorStyles.length === 1 ? '' : 's'}
              </>
            )}
          </button>
        </div>
      </div>

      {/* STEP 4: 3D DOORWAY PORTALS & GUIDED WALKTHROUGH CAMERA KEYFRAMES */}
      {asIsMasterUrl && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Doorway Portals */}
          <div className="rounded-xl border border-gray-800 bg-gray-950/75 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
                <DoorOpen className="h-3.5 w-3.5 text-cyan-400" />
                Step 4a · 3D Doorway Portals ({hotspots.length})
              </h3>
              <button
                type="button"
                onClick={() => {
                  setPlacementMode((v) => !v)
                  setPendingPinCoords(null)
                }}
                disabled={allRooms.length < 2}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-40 ${
                  placementMode
                    ? 'border-cyan-400 bg-cyan-500/25 text-cyan-100'
                    : 'border-gray-700 bg-gray-900 text-gray-200 hover:border-cyan-500/50'
                }`}
              >
                <MapPin className="h-3 w-3" />
                {placementMode ? 'Click Doorway in 360° Above...' : 'Place Doorway Portal'}
              </button>
            </div>

            {pendingPinCoords && (
              <div className="rounded-lg border border-cyan-500/40 bg-cyan-950/20 p-3 space-y-2">
                <p className="text-[11px] font-semibold text-cyan-200">
                  New Portal at Yaw {pendingPinCoords.yawDeg}° · Pitch {pendingPinCoords.pitchDeg}°
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={portalTargetRoomId}
                    onChange={(e) => setPortalTargetRoomId(e.target.value)}
                    className="rounded-lg border border-gray-800 bg-gray-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    {allRooms
                      .filter((r) => r.id !== activeRoom.id)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          To: {r.name}
                        </option>
                      ))}
                  </select>
                  <input
                    type="text"
                    value={portalLabel}
                    onChange={(e) => setPortalLabel(e.target.value)}
                    placeholder="Label (e.g. Enter Chef's Kitchen)"
                    className="rounded-lg border border-gray-800 bg-gray-900 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] text-gray-300 flex items-center gap-1.5">
                    Entry Yaw°:
                    <input
                      type="number"
                      min={-180}
                      max={180}
                      value={portalEntryYaw}
                      onChange={(e) => setPortalEntryYaw(Number(e.target.value) || 0)}
                      className="w-20 rounded border border-gray-800 bg-gray-900 px-2 py-1 text-xs text-white"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleSavePortalPin()}
                    disabled={savingSpatial}
                    className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400"
                  >
                    <Plus className="h-3 w-3" />
                    Save Portal
                  </button>
                </div>
              </div>
            )}

            {hotspots.length > 0 ? (
              <div className="space-y-1.5">
                {hotspots.map((hs) => {
                  const targetName =
                    allRooms.find((r) => r.id === hs.targetRoomId)?.name || hs.targetRoomId
                  return (
                    <div
                      key={hs.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-800 bg-gray-900/70 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-white">{hs.label}</span>
                        <span className="ml-2 text-[11px] text-gray-400">
                          → {targetName} ({hs.yawDeg}°, {hs.pitchDeg}°)
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          ref={(el) => {
                            portalVideoInputRefs.current[hs.id] = el
                          }}
                          type="file"
                          accept="video/mp4,video/webm,video/quicktime"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0]
                            if (f) void handleUploadAsset('portal_transition_video', f, hs.id)
                            e.target.value = ''
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => portalVideoInputRefs.current[hs.id]?.click()}
                          className="inline-flex items-center gap-1 rounded border border-gray-700 bg-gray-950 px-2 py-1 text-[10px] font-medium text-cyan-200 hover:border-cyan-400/50"
                          title="Attach real walkthrough bridge video between rooms"
                        >
                          <Upload className="h-2.5 w-2.5" />
                          {hs.transitionVideoUrl ? 'Bridge Clip ✓' : '+ Bridge Video'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteHotspot(hs.id)}
                          aria-label={`Delete portal ${hs.label}`}
                          className="rounded p-1 text-gray-500 hover:bg-rose-500/15 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="text-[11px] text-gray-500">
                No doorway portals placed yet. Click &ldquo;Place Doorway Portal&rdquo; and tap any
                doorway in the 360° viewer above to connect rooms seamlessly.
              </p>
            )}
          </div>

          {/* Guided Walkthrough 360° Camera Keyframes */}
          <div className="rounded-xl border border-gray-800 bg-gray-950/75 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
                <Film className="h-3.5 w-3.5 text-purple-400" />
                Step 4b · Guided Walkthrough 360° Keyframes ({tourKeyframes.length})
              </h3>
              <span className="text-[11px] font-mono text-gray-400">
                Cam: {currentCam.yawDeg}° / {currentCam.pitchDeg}° · FOV {currentCam.fov}
              </span>
            </div>
            <p className="text-[11px] text-gray-400">
              Orbit to a focal point in the 360° viewer, set the narration timestamp, and capture a
              smooth camera waypoint for Guided Agent Walkthroughs.
            </p>
            <div className="flex items-center gap-2">
              <label className="text-xs text-gray-300 flex items-center gap-1.5">
                Time (sec):
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={keyframeTimeSec}
                  onChange={(e) => setKeyframeTimeSec(e.target.value)}
                  className="w-20 rounded-lg border border-gray-800 bg-gray-900 px-2.5 py-1.5 text-xs text-white"
                />
              </label>
              <button
                type="button"
                onClick={() => void handleCaptureKeyframe()}
                disabled={savingSpatial}
                className="inline-flex items-center gap-1.5 rounded-lg border border-purple-400/40 bg-purple-500/15 px-3 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-500/25"
              >
                <Plus className="h-3.5 w-3.5" />
                Capture Camera Waypoint
              </button>
            </div>
            {tourKeyframes.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {tourKeyframes.map((kf) => (
                  <span
                    key={kf.timeSec}
                    className="inline-flex items-center gap-1 rounded-full border border-purple-500/30 bg-purple-500/10 px-2.5 py-0.5 text-[10px] font-mono text-purple-200"
                  >
                    {kf.timeSec}s → ({kf.yawDeg}°, {kf.pitchDeg}°)
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* AI Auto-Prep Raw Agent Photos + 1-Click Veo 3.1 Living Motion Studio Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Card A: AI Auto-Prep Raw Agent Photos (Replaces BoxBrownie $2-$35/photo) */}
        <div
          data-testid="studio-auto-prep-photos-card"
          className="rounded-xl border border-amber-500/25 bg-gray-950/80 p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
              <Camera className="h-3.5 w-3.5 text-amber-400" />
              AI Auto-Prep Raw Agent Photos ({autoPreppedPhotos.length})
            </h3>
            <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
              {perPlateCredits} cr / photo
            </span>
          </div>
          <p className="text-[11px] text-gray-400">
            Fix crooked, dark, overcast, or cluttered phone captures in 1 click—auto-included in your downloadable MLS 2D Photo Pack while keeping unedited originals intact for AB 723.
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {PROPERTY_AUTO_PREP_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setAutoPrepPreset(preset.id)}
                className={`rounded-lg border px-2.5 py-2 text-left text-[11px] transition-colors ${
                  autoPrepPreset === preset.id
                    ? 'border-amber-400 bg-amber-500/15 text-white font-semibold'
                    : 'border-gray-800 bg-gray-900 text-gray-300 hover:border-gray-700'
                }`}
              >
                <div>{preset.shortLabel}</div>
              </button>
            ))}
          </div>
          <button
            type="button"
            data-testid="run-auto-prep-photos-btn"
            onClick={() => void handleRunAutoPrepPhotos()}
            disabled={runningAutoPrep || sourcePhotos.length === 0}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
          >
            {runningAutoPrep ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Enhancing {sourcePhotos.length} Raw Photo(s)...</span>
              </>
            ) : (
              <>
                <Wand2 className="h-3.5 w-3.5" />
                <span>Auto-Prep {sourcePhotos.length || 0} Room Photo(s)</span>
              </>
            )}
          </button>
          {autoPreppedPhotos.length > 0 && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              {autoPreppedPhotos.slice(0, 4).map((p) => (
                <a
                  key={p.id}
                  href={p.enhancedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group overflow-hidden rounded-lg border border-gray-800 bg-gray-900"
                >
                  <img
                    src={p.enhancedUrl}
                    alt={p.label}
                    className="aspect-video w-full object-cover group-hover:scale-105 transition-transform"
                  />
                  <div className="px-2 py-1 text-[10px] font-semibold text-amber-200 truncate">
                    {p.label}
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Card B: 1-Click Veo 3.1 Living Experience Motion Clips */}
        <div
          data-testid="studio-living-motion-card"
          className="rounded-xl border border-violet-500/25 bg-gray-950/80 p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
              <Video className="h-3.5 w-3.5 text-violet-400" />
              1-Click Living Experience Motion ({livingExperiences.length})
            </h3>
            <span className="rounded-full border border-violet-400/30 bg-violet-500/10 px-2 py-0.5 text-[10px] font-semibold text-violet-200">
              150 cr · Veo 3.1 HD
            </span>
          </div>
          <p className="text-[11px] text-gray-400">
            Bring this exact room to life with an 8-second Veo 3.1 lifestyle vignette (family, parties, private enjoyment) anchored pixel-for-pixel to the room&apos;s verified capture.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {PROPERTY_LIVING_EXPERIENCE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setLivingPreset(preset.id)}
                className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                  livingPreset === preset.id
                    ? 'border-violet-400 bg-violet-500/20 text-white font-semibold'
                    : 'border-gray-800 bg-gray-900 text-gray-300 hover:border-gray-700'
                }`}
              >
                {preset.shortLabel}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={livingCustomPrompt}
            onChange={(e) => setLivingCustomPrompt(e.target.value)}
            placeholder="Optional direction (e.g., golden sunset, jazz dinner, kids playing)..."
            className="w-full rounded-lg border border-gray-800 bg-gray-900 px-3 py-1.5 text-xs text-white placeholder:text-gray-500 focus:border-violet-400 focus:outline-none"
          />
          <button
            type="button"
            data-testid="generate-living-clip-btn"
            onClick={() => void handleGenerateLivingClip()}
            disabled={generatingLivingClip || (sourcePhotos.length === 0 && !asIsMasterUrl)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-500 to-cyan-400 px-3 py-2 text-xs font-bold text-slate-950 hover:opacity-95 disabled:opacity-50"
          >
            {generatingLivingClip ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Generating Veo 3.1 Living Clip (~45–90s)...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                <span>Generate 1-Click Living Motion Clip</span>
              </>
            )}
          </button>
          {livingExperiences.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {livingExperiences.map((exp) => (
                <div
                  key={exp.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-violet-500/25 bg-gray-900 px-2.5 py-1.5 text-xs"
                >
                  <span className="font-semibold text-violet-200 truncate">{exp.label}</span>
                  <a
                    href={exp.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 text-[11px] font-semibold text-cyan-300 hover:underline"
                  >
                    Preview MP4 ↗
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

export default TrueSpace360RoomPanel
