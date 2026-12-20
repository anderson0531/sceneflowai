'use client'

import React, { useCallback, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Clapperboard,
  Compass,
  ExternalLink,
  FileText,
  Globe2,
  ImagePlus,
  Layers,
  Loader2,
  Mic,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Wand2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  SAMPLE_MLS_LISTINGS,
  parseMlsListingDeterministic,
  type ExtractedPropertyTourIntake,
  type IntakeExtractedRoom,
} from '@/lib/propertyTours/tourIntakeExtractor'
import {
  TOUR_PRICING_UNIT_CREDITS,
  calculatePropertyTourQuote,
  type TourAgentWalkthroughMode,
} from '@/lib/propertyTours/tourPricingCalculator'
import {
  COMPASS_DIRECTIONS,
  type CompassDirection,
  type PropertyComplianceMode,
  type PropertyLanguageCode,
  type PropertyRoomType,
  type PropertyStyleId,
} from '@/lib/propertyTours/types'

type WizardStep = 1 | 2 | 3 | 4

interface RoomQueuedMedia {
  mode: 'four_photo' | 'native_360'
  photos: Partial<Record<CompassDirection, { file: File; previewUrl: string }>>
  native360?: { file: File; previewUrl: string } | null
}

interface BuildLogItem {
  id: string
  label: string
  status: 'pending' | 'running' | 'done' | 'skipped' | 'error'
  detail?: string
}

const DIRECTION_SLOT_META: ReadonlyArray<{
  dir: CompassDirection
  short: string
  angle: string
}> = [
  { dir: 'N', short: 'Front', angle: '0°' },
  { dir: 'E', short: 'Right', angle: '+90°' },
  { dir: 'S', short: 'Rear', angle: '180°' },
  { dir: 'W', short: 'Left', angle: '-90°' },
]

const DECOR_STYLE_CHOICES: ReadonlyArray<{
  id: PropertyStyleId
  label: string
  tierLabel: string
}> = [
  { id: 'vacant_declutter', label: 'Virtual Declutter (Empty)', tierLabel: 'Declutter' },
  { id: 'modern_coastal', label: 'Modern Coastal', tierLabel: 'Staging' },
  { id: 'warm_transitional', label: 'Warm Transitional', tierLabel: 'Staging' },
  { id: 'japandi_zen', label: 'Organic Japandi', tierLabel: 'Staging' },
  { id: 'scandinavian_minimal', label: 'Scandinavian Minimal', tierLabel: 'Staging' },
  { id: 'old_money_estate', label: 'European Estate', tierLabel: 'Staging' },
]

const LANGUAGE_CHOICES: ReadonlyArray<{ code: PropertyLanguageCode; label: string }> = [
  { code: 'en', label: 'EN · English' },
  { code: 'es', label: 'ES · Español' },
  { code: 'ja', label: 'JA · 日本語' },
  { code: 'th', label: 'TH · ภาษาไทย' },
]

const ROOM_TYPE_OPTIONS: ReadonlyArray<{ value: PropertyRoomType; label: string }> = [
  { value: 'living', label: 'Living / Great Room' },
  { value: 'kitchen', label: 'Kitchen & Dining' },
  { value: 'primary_suite', label: 'Primary Suite' },
  { value: 'bedroom', label: 'Bedroom' },
  { value: 'bathroom', label: 'Bathroom' },
  { value: 'backyard_pool', label: 'Balcony / Patio / Yard' },
  { value: 'exterior', label: 'Exterior / Curb' },
  { value: 'office', label: 'Home Office' },
  { value: 'dining', label: 'Formal Dining' },
  { value: 'foyer', label: 'Entry Foyer' },
  { value: 'amenity', label: 'Bonus / Amenity' },
  { value: 'other', label: 'Other Space' },
]

/**
 * Downscale large phone images client-side (max 1920px JPEG for wall photos, 4096px for native 360)
 * so uploads stay fast and well under serverless body limits.
 */
async function prepareImageFileForUpload(file: File, maxDim = 1920): Promise<File> {
  if (typeof window === 'undefined' || file.size < 1.5 * 1024 * 1024) {
    return file
  }
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onerror = () => resolve(file)
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => resolve(file)
      img.onload = () => {
        let { width, height } = img
        if (width <= maxDim && height <= maxDim) {
          resolve(file)
          return
        }
        if (width >= height) {
          height = Math.round((height * maxDim) / width)
          width = maxDim
        } else {
          width = Math.round((width * maxDim) / height)
          height = maxDim
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(file)
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file)
              return
            }
            const cleanName = file.name.replace(/\.[^.]+$/, '') + '.jpg'
            resolve(new File([blob], cleanName, { type: 'image/jpeg' }))
          },
          'image/jpeg',
          0.88
        )
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
  })
}

function formatUsd(n: number): string {
  return n % 1 === 0 ? `$${n.toLocaleString('en-US')}` : `$${n.toFixed(2)}`
}

export function AutomatedTourIntakeWizard() {
  const router = useRouter()

  const [step, setStep] = useState<WizardStep>(1)

  // Step 1: MLS copy & extracted listing blueprint
  const [mlsText, setMlsText] = useState<string>(SAMPLE_MLS_LISTINGS[0].text)
  const [extracting, setExtracting] = useState(false)
  const [extractionSource, setExtractionSource] = useState<'sample' | 'ai' | 'deterministic'>('sample')
  const [intake, setIntake] = useState<ExtractedPropertyTourIntake>(() =>
    parseMlsListingDeterministic(SAMPLE_MLS_LISTINGS[0].text)
  )

  // Step 2: Per-room batch photo queue keyed by room.id
  const [roomMedia, setRoomMedia] = useState<Record<string, RoomQueuedMedia>>({})
  const batchInputRefs = useRef<Record<string, HTMLInputElement | null>>({})

  // Step 3: Decor styles, languages, deep-dives, compliance, agent walkthrough
  const [selectedStyles, setSelectedStyles] = useState<PropertyStyleId[]>([
    'vacant_declutter',
    'modern_coastal',
  ])
  const [selectedLanguages, setSelectedLanguages] = useState<PropertyLanguageCode[]>(['en'])
  const [agentWalkthrough, setAgentWalkthrough] = useState<TourAgentWalkthroughMode>('none')
  const [motionClipCount, setMotionClipCount] = useState(0)
  const [autoSynthesizeNarration, setAutoSynthesizeNarration] = useState(true)
  const [newDeepDiveTitle, setNewDeepDiveTitle] = useState('')

  // Step 4: Automated Build Orchestrator state
  const [building, setBuilding] = useState(false)
  const [buildLogs, setBuildLogs] = useState<BuildLogItem[]>([])
  const [createdTourId, setCreatedTourId] = useState<string | null>(null)
  const [createdTourSlug, setCreatedTourSlug] = useState<string | null>(null)
  const [actualCreditsSpent, setActualCreditsSpent] = useState(0)
  const [buildCompleted, setBuildCompleted] = useState(false)

  const enabledDeepDivesCount = useMemo(
    () => intake.deepDiveHighlights.filter((d) => d.enabled).length,
    [intake.deepDiveHighlights]
  )

  const livePricingConfig = useMemo(
    () => ({
      roomCount: Math.max(1, intake.rooms.length),
      decorLayersPerRoom: selectedStyles.length,
      deepDiveCount: enabledDeepDivesCount,
      languageCount: Math.max(1, selectedLanguages.length),
      agentWalkthrough,
      motionClipCount,
    }),
    [
      intake.rooms.length,
      selectedStyles.length,
      enabledDeepDivesCount,
      selectedLanguages.length,
      agentWalkthrough,
      motionClipCount,
    ]
  )

  const liveQuote = useMemo(
    () => calculatePropertyTourQuote(livePricingConfig),
    [livePricingConfig]
  )

  const roomsWithMediaCount = useMemo(() => {
    return intake.rooms.filter((r) => {
      const m = roomMedia[r.id]
      if (!m) return false
      if (m.mode === 'native_360') return Boolean(m.native360)
      return Object.keys(m.photos).length > 0
    }).length
  }, [intake.rooms, roomMedia])

  // Step 1 handler: AI / deterministic MLS extraction
  const handleExtractListing = useCallback(async () => {
    const trimmed = mlsText.trim()
    if (trimmed.length < 12) {
      toast.error('Paste at least a short listing description to extract rooms.')
      return
    }
    setExtracting(true)
    try {
      const res = await fetch('/api/property-tours/intake/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mlsText: trimmed,
          languages: selectedLanguages,
          preferAi: true,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.extracted) {
        // Fallback smoothly to deterministic local extraction if API returns error (e.g. network hiccup)
        const local = parseMlsListingDeterministic(trimmed)
        setIntake(local)
        setSelectedStyles(local.recommendedStyles)
        setExtractionSource('deterministic')
        toast.success(`Extracted ${local.rooms.length} rooms locally — review & adjust below.`)
        return
      }

      const ext = data.extracted as ExtractedPropertyTourIntake
      setIntake(ext)
      if (Array.isArray(ext.recommendedStyles) && ext.recommendedStyles.length > 0) {
        setSelectedStyles(ext.recommendedStyles)
      }
      if (data.recommendedScope?.languageCount >= 4) {
        setSelectedLanguages(['en', 'es', 'ja', 'th'])
      } else if (data.recommendedScope?.languageCount === 2) {
        setSelectedLanguages(['en', 'es'])
      } else {
        setSelectedLanguages(['en'])
      }
      if (data.recommendedScope?.agentWalkthrough) {
        setAgentWalkthrough(data.recommendedScope.agentWalkthrough)
      }
      setMotionClipCount(Number(data.recommendedScope?.motionClipCount || 0))
      setExtractionSource(data.usedAi ? 'ai' : 'deterministic')
      toast.success(
        `Extracted ${ext.rooms.length} rooms & ${ext.deepDiveHighlights.length} feature highlights${data.usedAi ? ' with AI' : ''}!`
      )
    } catch {
      const local = parseMlsListingDeterministic(trimmed)
      setIntake(local)
      setSelectedStyles(local.recommendedStyles)
      setExtractionSource('deterministic')
      toast.success(`Extracted ${local.rooms.length} rooms from listing text.`)
    } finally {
      setExtracting(false)
    }
  }, [mlsText, selectedLanguages])

  const loadSampleListing = useCallback((sampleText: string) => {
    setMlsText(sampleText)
    const parsed = parseMlsListingDeterministic(sampleText)
    setIntake(parsed)
    setSelectedStyles(parsed.recommendedStyles)
    setSelectedLanguages(
      parsed.recommendedPresetId === 'condo_starter'
        ? ['en']
        : parsed.recommendedPresetId === 'family_home'
          ? ['en', 'es']
          : ['en', 'es', 'ja', 'th']
    )
    setAgentWalkthrough(
      parsed.recommendedPresetId === 'luxury_estate'
        ? 'video_pip'
        : parsed.recommendedPresetId === 'condo_starter'
          ? 'none'
          : 'voice_clone'
    )
    setMotionClipCount(parsed.recommendedPresetId === 'luxury_estate' ? 2 : 0)
    setExtractionSource('sample')
  }, [])

  // Room editing helpers
  const updateRoom = useCallback(
    (roomId: string, patch: Partial<IntakeExtractedRoom>) => {
      setIntake((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) => (r.id === roomId ? { ...r, ...patch } : r)),
      }))
    },
    []
  )

  const addRoom = useCallback(() => {
    setIntake((prev) => {
      if (prev.rooms.length >= 14) return prev
      const nextNum = prev.rooms.length + 1
      return {
        ...prev,
        rooms: [
          ...prev.rooms,
          {
            id: `intake-room-${Date.now()}-${nextNum}`,
            name: `Additional Room ${nextNum}`,
            roomType: 'bedroom',
            description: 'Upload 4 clockwise eye-level photos from the center of the room.',
            narrationEn: `Step into Room ${nextNum}. Orbit 360 degrees at eye level and toggle Virtual Declutter or Designer Staging while keeping the room structure locked.`,
            highlights: [],
          },
        ],
      }
    })
  }, [])

  const removeRoom = useCallback((roomId: string) => {
    setIntake((prev) => {
      if (prev.rooms.length <= 1) return prev
      const removedIdx = prev.rooms.findIndex((r) => r.id === roomId)
      const nextRooms = prev.rooms.filter((r) => r.id !== roomId)
      return {
        ...prev,
        rooms: nextRooms,
        deepDiveHighlights: prev.deepDiveHighlights
          .filter((d) => d.roomIndex !== removedIdx)
          .map((d) => ({
            ...d,
            roomIndex: d.roomIndex > removedIdx ? d.roomIndex - 1 : d.roomIndex,
          })),
      }
    })
  }, [])

  // Step 2: Batch 4-photo upload handlers
  const handleBatchPhotosSelected = useCallback((roomId: string, files: FileList | null) => {
    if (!files || files.length === 0) return
    const imageFiles = Array.from(files)
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, 4)
    if (imageFiles.length === 0) return

    setRoomMedia((prev) => {
      const existing = prev[roomId] ?? { mode: 'four_photo', photos: {} }
      const nextPhotos = { ...existing.photos }
      // Fill empty slots first, or overwrite N/E/S/W sequentially if 4 selected at once
      const openSlots =
        imageFiles.length >= 4
          ? [...COMPASS_DIRECTIONS]
          : COMPASS_DIRECTIONS.filter((d) => !nextPhotos[d])
      const targetSlots = openSlots.length >= imageFiles.length ? openSlots : [...COMPASS_DIRECTIONS]

      imageFiles.forEach((file, idx) => {
        const dir = targetSlots[idx]
        if (!dir) return
        if (nextPhotos[dir]?.previewUrl) {
          URL.revokeObjectURL(nextPhotos[dir]!.previewUrl)
        }
        nextPhotos[dir] = { file, previewUrl: URL.createObjectURL(file) }
      })

      return {
        ...prev,
        [roomId]: {
          ...existing,
          mode: 'four_photo',
          photos: nextPhotos,
        },
      }
    })
  }, [])

  const handleSingleSlotSelected = useCallback(
    (roomId: string, dir: CompassDirection, file: File | null) => {
      if (!file || !file.type.startsWith('image/')) return
      setRoomMedia((prev) => {
        const existing = prev[roomId] ?? { mode: 'four_photo', photos: {} }
        if (existing.photos[dir]?.previewUrl) {
          URL.revokeObjectURL(existing.photos[dir]!.previewUrl)
        }
        return {
          ...prev,
          [roomId]: {
            ...existing,
            mode: 'four_photo',
            photos: {
              ...existing.photos,
              [dir]: { file, previewUrl: URL.createObjectURL(file) },
            },
          },
        }
      })
    },
    []
  )

  const clearPhotoSlot = useCallback((roomId: string, dir: CompassDirection) => {
    setRoomMedia((prev) => {
      const existing = prev[roomId]
      if (!existing?.photos[dir]) return prev
      URL.revokeObjectURL(existing.photos[dir]!.previewUrl)
      const nextPhotos = { ...existing.photos }
      delete nextPhotos[dir]
      return { ...prev, [roomId]: { ...existing, photos: nextPhotos } }
    })
  }, [])

  const handleNative360Selected = useCallback((roomId: string, file: File | null) => {
    if (!file || !file.type.startsWith('image/')) return
    setRoomMedia((prev) => {
      const existing = prev[roomId] ?? { mode: 'native_360', photos: {} }
      if (existing.native360?.previewUrl) {
        URL.revokeObjectURL(existing.native360.previewUrl)
      }
      return {
        ...prev,
        [roomId]: {
          ...existing,
          mode: 'native_360',
          native360: { file, previewUrl: URL.createObjectURL(file) },
        },
      }
    })
  }, [])

  // Step 3: Toggle helpers
  const toggleStyle = useCallback((styleId: PropertyStyleId) => {
    setSelectedStyles((prev) =>
      prev.includes(styleId) ? prev.filter((s) => s !== styleId) : [...prev, styleId].slice(0, 4)
    )
  }, [])

  const toggleLanguage = useCallback((lang: PropertyLanguageCode) => {
    setSelectedLanguages((prev) => {
      if (lang === 'en') return prev // Keep English always included as base
      return prev.includes(lang) ? prev.filter((l) => l !== lang) : [...prev, lang]
    })
  }, [])

  const addCustomDeepDive = useCallback(() => {
    const clean = newDeepDiveTitle.trim()
    if (!clean) return
    setIntake((prev) => ({
      ...prev,
      deepDiveHighlights: [
        ...prev.deepDiveHighlights,
        {
          id: `dd-custom-${Date.now()}`,
          roomIndex: 0,
          title: clean.slice(0, 90),
          summary: `${clean} — highlighted in the verified property feature breakdown.`,
          category: 'feature',
          enabled: true,
        },
      ],
    }))
    setNewDeepDiveTitle('')
  }, [newDeepDiveTitle])

  // Step 4: 1-Click Automated End-to-End 360° Tour Build Orchestrator
  const updateBuildLog = useCallback(
    (id: string, patch: Partial<BuildLogItem>) => {
      setBuildLogs((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)))
    },
    []
  )

  const handleAutomatedBuild = useCallback(async () => {
    if (building) return
    setStep(4)
    setBuilding(true)
    setBuildCompleted(false)
    setActualCreditsSpent(0)

    const initialLogs: BuildLogItem[] = [
      { id: 'create-tour', label: 'Create Tour Blueprint & Room Scaffolds', status: 'running' },
      ...intake.rooms.map((r) => ({
        id: `room-${r.id}`,
        label: `${r.name} — Upload Photos, Synthesize 4K 360° & Decor Layers`,
        status: 'pending' as const,
      })),
    ]
    if (autoSynthesizeNarration) {
      initialLogs.push({
        id: 'narration',
        label: `Synthesize Chirp 3 HD Narration (${selectedLanguages.map((l) => l.toUpperCase()).join(' / ')})`,
        status: 'pending',
      })
    }
    setBuildLogs(initialLogs)

    let totalCredits = 0
    try {
      // 1. Create PropertyTour with custom extracted rooms, deep-dives, narration drafts & scope
      const createRes = await fetch('/api/property-tours', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: intake.title.trim() || 'Untitled 360° Property Tour',
          propertyAddress: intake.propertyAddress.trim() || undefined,
          propertySpecs: intake.propertySpecs,
          complianceMode: intake.complianceMode,
          initialScope: livePricingConfig,
          availableStyles: ['as_is', ...selectedStyles],
          customRooms: intake.rooms,
          deepDiveHighlights: intake.deepDiveHighlights,
          seedDemo: false,
        }),
      })
      const createData = await createRes.json().catch(() => ({}))
      if (!createRes.ok || !createData?.tour?.id) {
        throw new Error(createData?.error || 'Could not create property tour blueprint')
      }

      const tourId = String(createData.tour.id)
      const tourSlug = String(createData.tour.slug || '')
      const persistedRooms: Array<{ id: string; name: string }> = Array.isArray(
        createData.tour.rooms
      )
        ? createData.tour.rooms
        : []

      setCreatedTourId(tourId)
      setCreatedTourSlug(tourSlug)
      updateBuildLog('create-tour', {
        status: 'done',
        detail: `Scaffolded ${persistedRooms.length} rooms (/tour/${tourSlug})`,
      })

      // 2. Per-room Upload -> As-Is 360° Synthesis -> Decor Layers
      for (let i = 0; i < intake.rooms.length; i++) {
        const intakeRoom = intake.rooms[i]
        const persistedRoom = persistedRooms[i]
        const logId = `room-${intakeRoom.id}`
        if (!persistedRoom) {
          updateBuildLog(logId, { status: 'skipped', detail: 'Room not created' })
          continue
        }

        const queued = roomMedia[intakeRoom.id]
        const hasNative = queued?.mode === 'native_360' && Boolean(queued.native360)
        const photoDirs = queued
          ? COMPASS_DIRECTIONS.filter((d) => Boolean(queued.photos[d]))
          : []

        if (!hasNative && photoDirs.length === 0) {
          updateBuildLog(logId, {
            status: 'skipped',
            detail: 'No photos queued yet — ready to upload in Studio Builder',
          })
          continue
        }

        try {
          let hasAsIsMaster = false

          if (hasNative && queued?.native360) {
            updateBuildLog(logId, {
              status: 'running',
              detail: 'Uploading native 2:1 360° panorama...',
            })
            const prepared = await prepareImageFileForUpload(queued.native360.file, 4096)
            const fd = new FormData()
            fd.append('file', prepared)
            fd.append('roomId', persistedRoom.id)
            fd.append('assetKind', 'native_360')
            const upRes = await fetch(`/api/property-tours/${tourId}/upload-photo`, {
              method: 'POST',
              body: fd,
            })
            if (!upRes.ok) {
              const errData = await upRes.json().catch(() => ({}))
              throw new Error(errData?.error || 'Native 360° upload failed')
            }
            hasAsIsMaster = true
          } else {
            // Upload each queued cardinal photo (N, E, S, W)
            for (let pIdx = 0; pIdx < photoDirs.length; pIdx++) {
              const dir = photoDirs[pIdx]
              const slot = queued.photos[dir]
              if (!slot) continue
              updateBuildLog(logId, {
                status: 'running',
                detail: `Uploading photo ${pIdx + 1}/${photoDirs.length} (${dir})...`,
              })
              const prepared = await prepareImageFileForUpload(slot.file, 1920)
              const fd = new FormData()
              fd.append('file', prepared)
              fd.append('roomId', persistedRoom.id)
              fd.append('direction', dir)
              fd.append('assetKind', 'wall_photo')
              const upRes = await fetch(`/api/property-tours/${tourId}/upload-photo`, {
                method: 'POST',
                body: fd,
              })
              if (!upRes.ok) {
                const errData = await upRes.json().catch(() => ({}))
                throw new Error(errData?.error || `Upload failed for ${dir}`)
              }
            }

            // Synthesize zero-seam eye-level 4K As-Is 360° Master
            updateBuildLog(logId, {
              status: 'running',
              detail: 'Synthesizing zero-seam eye-level 4K 360° As-Is Master...',
            })
            const synthRes = await fetch(
              `/api/property-tours/${tourId}/rooms/${persistedRoom.id}/synthesize-360`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  targetResolution: '4K',
                  runVisionQa: true,
                }),
              }
            )
            const synthData = await synthRes.json().catch(() => ({}))
            if (!synthRes.ok) {
              throw new Error(synthData?.error || synthData?.message || '360° synthesis failed')
            }
            totalCredits += Number(synthData?.creditsUsed || 0)
            setActualCreditsSpent(totalCredits)
            hasAsIsMaster = true
          }

          // Generate selected pixel-locked 360° decor layers
          let generatedDecorCount = 0
          if (hasAsIsMaster && selectedStyles.length > 0) {
            updateBuildLog(logId, {
              status: 'running',
              detail: `Generating ${selectedStyles.length} pixel-locked 360° decor layer${selectedStyles.length === 1 ? '' : 's'}...`,
            })
            const decorRes = await fetch(
              `/api/property-tours/${tourId}/rooms/${persistedRoom.id}/generate-decor-360`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  styles: selectedStyles,
                  lighting: 'daylight',
                  targetResolution: '4K',
                }),
              }
            )
            const decorData = await decorRes.json().catch(() => ({}))
            if (decorRes.ok) {
              generatedDecorCount = Array.isArray(decorData?.generatedLayers)
                ? decorData.generatedLayers.length
                : selectedStyles.length
              totalCredits += Number(decorData?.totalCreditsCharged || 0)
              setActualCreditsSpent(totalCredits)
            } else {
              throw new Error(decorData?.error || decorData?.message || 'Decor generation failed')
            }
          }

          updateBuildLog(logId, {
            status: 'done',
            detail: `As-Is 4K 360° ready${generatedDecorCount > 0 ? ` + ${generatedDecorCount} decor layer${generatedDecorCount === 1 ? '' : 's'}` : ''}`,
          })
        } catch (roomErr) {
          updateBuildLog(logId, {
            status: 'error',
            detail: roomErr instanceof Error ? roomErr.message : 'Room build encountered an issue',
          })
        }
      }

      // 3. Optional Chirp 3 HD Multilingual Narration Synthesis
      if (autoSynthesizeNarration && persistedRooms.length > 0) {
        updateBuildLog('narration', {
          status: 'running',
          detail: `Generating ${selectedLanguages.length} language track${selectedLanguages.length === 1 ? '' : 's'} across ${persistedRooms.length} rooms...`,
        })
        let narrationRoomsDone = 0
        let narrationErrors = 0
        for (let i = 0; i < persistedRooms.length; i++) {
          const pr = persistedRooms[i]
          const ir = intake.rooms[i]
          try {
            const nRes = await fetch(
              `/api/property-tours/${tourId}/rooms/${pr.id}/generate-narration`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  languages: selectedLanguages,
                  scriptsByLanguage: ir?.narrationEn ? { en: ir.narrationEn } : undefined,
                }),
              }
            )
            const nData = await nRes.json().catch(() => ({}))
            if (nRes.ok) {
              narrationRoomsDone++
              totalCredits += Number(nData?.totalCreditsCharged || 0)
              setActualCreditsSpent(totalCredits)
            } else {
              narrationErrors++
            }
          } catch {
            narrationErrors++
          }
        }
        updateBuildLog('narration', {
          status: narrationRoomsDone > 0 ? 'done' : 'error',
          detail: `${narrationRoomsDone}/${persistedRooms.length} rooms narrated${narrationErrors > 0 ? ` (${narrationErrors} skipped)` : ''}`,
        })
      }

      setBuildCompleted(true)
      toast.success('Automated 360° Tour build complete! Ready to review in Studio.')
    } catch (err) {
      updateBuildLog('create-tour', {
        status: 'error',
        detail: err instanceof Error ? err.message : 'Tour creation failed',
      })
      toast.error(err instanceof Error ? err.message : 'Automated build failed')
    } finally {
      setBuilding(false)
    }
  }, [
    building,
    intake,
    roomMedia,
    livePricingConfig,
    selectedStyles,
    selectedLanguages,
    autoSynthesizeNarration,
    updateBuildLog,
  ])

  const STEP_META: ReadonlyArray<{ id: WizardStep; label: string }> = [
    { id: 1, label: '1. MLS Copy & Rooms' },
    { id: 2, label: '2. Batch 4-Photo Upload' },
    { id: 3, label: '3. Decor, Languages & Quote' },
    { id: 4, label: '4. Automated 360° Build' },
  ]

  return (
    <div data-testid="automated-tour-intake-wizard" className="space-y-6">
      {/* Sticky Step Progress & Live Quote Strip */}
      <div className="rounded-2xl border border-white/10 bg-slate-900/80 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {STEP_META.map((s) => {
            const isCurrent = step === s.id
            const isDone = step > s.id || (s.id === 4 && buildCompleted)
            return (
              <button
                key={s.id}
                type="button"
                disabled={building || (s.id === 4 && !building && !buildCompleted)}
                onClick={() => !building && s.id < 4 && setStep(s.id)}
                data-testid={`intake-step-tab-${s.id}`}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  isCurrent
                    ? 'border-cyan-400 bg-cyan-500/15 text-white'
                    : isDone
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 cursor-pointer'
                      : 'border-white/10 bg-slate-950/60 text-slate-400 hover:text-white disabled:opacity-50'
                }`}
              >
                {isDone && !isCurrent && <Check className="h-3.5 w-3.5" aria-hidden />}
                <span>{s.label}</span>
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-cyan-500/30 bg-cyan-950/25 px-3.5 py-2 shrink-0">
          <div className="text-[11px] text-slate-300">
            <span className="font-semibold text-white">{intake.rooms.length} rooms</span> ·{' '}
            {selectedStyles.length} style{selectedStyles.length === 1 ? '' : 's'} ·{' '}
            {selectedLanguages.length} lang{selectedLanguages.length === 1 ? '' : 's'}
          </div>
          <div className="h-4 w-px bg-white/15" />
          <div data-testid="intake-live-quote" className="text-right tabular-nums">
            <span className="text-sm font-extrabold text-emerald-300">
              {formatUsd(liveQuote.computeUsd)}
            </span>{' '}
            <span className="text-[11px] text-cyan-300">
              ({liveQuote.totalCredits.toLocaleString('en-US')} cr)
            </span>
          </div>
        </div>
      </div>

      {/* STEP 1: MLS COPY EXTRACTION & EDITABLE ROOM BLUEPRINT */}
      {step === 1 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Paste MLS Copy */}
          <div className="lg:col-span-6 rounded-2xl border border-white/10 bg-slate-900/70 p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <FileText className="h-4 w-4 text-cyan-400" aria-hidden />
                  Paste MLS / Zillow Listing Description
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Just like Blueprint Intake—paste any listing copy and SceneFlow extracts specs,
                  proportional rooms, feature deep-dives, and room narration scripts automatically
                  (0 credits).
                </p>
              </div>
            </div>

            {/* 1-Click Sample Listing Buttons ($185K Condo -> $4.5M Estate) */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Or Load a Sample Listing
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {SAMPLE_MLS_LISTINGS.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    data-testid={`intake-sample-${sample.id}`}
                    onClick={() => loadSampleListing(sample.text)}
                    className="rounded-xl border border-white/10 bg-slate-950/75 px-3 py-2 text-left hover:border-cyan-400/50 transition cursor-pointer"
                  >
                    <div className="text-xs font-bold text-white">{sample.label}</div>
                    <div className="text-[10px] text-emerald-300">{sample.badge}</div>
                  </button>
                ))}
              </div>
            </div>

            <textarea
              data-testid="intake-mls-textarea"
              rows={9}
              value={mlsText}
              onChange={(e) => setMlsText(e.target.value)}
              placeholder="Paste MLS listing copy, Zillow description, or brief room notes (address, price, beds/baths, sqft, key rooms & upgrades)..."
              className="w-full rounded-xl border border-white/15 bg-slate-950/90 p-3.5 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none leading-relaxed"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                MLS &amp; AB 723 safe: extracts only stated property facts.
              </span>
              <button
                type="button"
                data-testid="intake-extract-btn"
                disabled={extracting}
                onClick={handleExtractListing}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                {extracting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Extracting Blueprint...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Extract Rooms &amp; Blueprint (Free)
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right: Extracted Property Specs & Editable Room Blueprint */}
          <div className="lg:col-span-6 rounded-2xl border border-white/10 bg-slate-900/70 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Building2 className="h-4 w-4 text-emerald-400" aria-hidden />
                Extracted Tour Blueprint
              </h2>
              <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                {extractionSource === 'ai'
                  ? 'Gemini AI Extracted'
                  : extractionSource === 'deterministic'
                    ? 'Instant Extracted'
                    : 'Ready to Customize'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Tour Title *
                </label>
                <input
                  type="text"
                  data-testid="intake-title-input"
                  value={intake.title}
                  onChange={(e) => setIntake((p) => ({ ...p, title: e.target.value }))}
                  className="w-full rounded-lg border border-white/15 bg-slate-950 px-3 py-2 text-xs sm:text-sm text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Property Address
                </label>
                <input
                  type="text"
                  value={intake.propertyAddress}
                  onChange={(e) => setIntake((p) => ({ ...p, propertyAddress: e.target.value }))}
                  placeholder="e.g., 412 Maple Grove Ave #304, Columbus, OH 43215"
                  className="w-full rounded-lg border border-white/15 bg-slate-950 px-3 py-2 text-xs sm:text-sm text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:col-span-2 sm:grid-cols-4">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Price ($)</label>
                  <input
                    type="number"
                    value={intake.propertySpecs.priceUsd ?? ''}
                    onChange={(e) =>
                      setIntake((p) => ({
                        ...p,
                        propertySpecs: {
                          ...p.propertySpecs,
                          priceUsd: e.target.value ? Number(e.target.value) : undefined,
                        },
                      }))
                    }
                    className="w-full rounded-lg border border-white/15 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Beds</label>
                  <input
                    type="number"
                    value={intake.propertySpecs.beds ?? ''}
                    onChange={(e) =>
                      setIntake((p) => ({
                        ...p,
                        propertySpecs: {
                          ...p.propertySpecs,
                          beds: e.target.value ? Number(e.target.value) : undefined,
                        },
                      }))
                    }
                    className="w-full rounded-lg border border-white/15 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Baths</label>
                  <input
                    type="number"
                    step="0.5"
                    value={intake.propertySpecs.baths ?? ''}
                    onChange={(e) =>
                      setIntake((p) => ({
                        ...p,
                        propertySpecs: {
                          ...p.propertySpecs,
                          baths: e.target.value ? Number(e.target.value) : undefined,
                        },
                      }))
                    }
                    className="w-full rounded-lg border border-white/15 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Sq Ft</label>
                  <input
                    type="number"
                    value={intake.propertySpecs.sqft ?? ''}
                    onChange={(e) =>
                      setIntake((p) => ({
                        ...p,
                        propertySpecs: {
                          ...p.propertySpecs,
                          sqft: e.target.value ? Number(e.target.value) : undefined,
                        },
                      }))
                    }
                    className="w-full rounded-lg border border-white/15 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Editable Rooms List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white">
                  360° Rooms ({intake.rooms.length})
                </span>
                <button
                  type="button"
                  onClick={addRoom}
                  disabled={intake.rooms.length >= 14}
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-bold text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="h-3 w-3" /> Add Room
                </button>
              </div>
              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {intake.rooms.map((room, idx) => (
                  <div
                    key={room.id}
                    className="rounded-xl border border-white/10 bg-slate-950/75 p-2.5 flex items-center gap-2"
                  >
                    <span className="text-[11px] font-bold text-slate-500 w-5 text-center">
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={room.name}
                      onChange={(e) => updateRoom(room.id, { name: e.target.value })}
                      className="flex-1 min-w-0 rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white focus:border-cyan-400 focus:outline-none"
                    />
                    <select
                      value={room.roomType}
                      onChange={(e) =>
                        updateRoom(room.id, { roomType: e.target.value as PropertyRoomType })
                      }
                      className="rounded-lg border border-white/10 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-200 focus:border-cyan-400 focus:outline-none"
                    >
                      {ROOM_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={intake.rooms.length <= 1}
                      onClick={() => removeRoom(room.id)}
                      aria-label={`Remove ${room.name}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-white/10">
              <button
                type="button"
                data-testid="intake-next-step-2"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-5 py-2.5 text-xs sm:text-sm font-bold text-slate-950 hover:bg-cyan-300 cursor-pointer"
              >
                <span>Next: Batch Upload Room Photos</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: BATCH 4-PHOTO UPLOAD PER ROOM */}
      {step === 2 && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-cyan-500/30 bg-cyan-950/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Camera className="h-5 w-5 text-cyan-300 shrink-0 mt-0.5" aria-hidden />
              <div>
                <div className="text-xs sm:text-sm font-bold text-white">
                  Eye-Level 4-Photo Capture Guide (Zero LiDAR Rig Required)
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  Stand at 5 ft eye level in the center of each room and take{' '}
                  <strong className="text-white">4 clockwise horizontal photos</strong> (0° Front,
                  +90° Right, 180° Rear, -90° Left)—or switch any room to{' '}
                  <strong className="text-white">Native 360°</strong> for Insta360/Ricoh Theta files.
                  Select up to 4 files at once to batch-fill a room.
                </p>
              </div>
            </div>
            <div className="rounded-xl border border-white/15 bg-slate-950/80 px-3 py-2 text-xs font-bold text-emerald-300 shrink-0">
              {roomsWithMediaCount} / {intake.rooms.length} rooms queued
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {intake.rooms.map((room, idx) => {
              const media = roomMedia[room.id] ?? { mode: 'four_photo', photos: {} }
              const filledCount = COMPASS_DIRECTIONS.filter((d) => Boolean(media.photos[d])).length
              return (
                <div
                  key={room.id}
                  data-testid={`intake-room-upload-card-${idx}`}
                  className="rounded-2xl border border-white/10 bg-slate-900/75 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-white">
                        {idx + 1}. {room.name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {media.mode === 'native_360'
                          ? media.native360
                            ? 'Native 2:1 360° panorama queued'
                            : 'Drop 1 native 2:1 equirectangular panorama'
                          : `${filledCount}/4 clockwise photos queued`}
                      </div>
                    </div>

                    <div className="inline-flex rounded-lg border border-white/10 bg-slate-950 p-0.5 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() =>
                          setRoomMedia((prev) => ({
                            ...prev,
                            [room.id]: {
                              ...(prev[room.id] ?? { photos: {} }),
                              mode: 'four_photo',
                            },
                          }))
                        }
                        className={`rounded-md px-2 py-1 cursor-pointer ${
                          media.mode === 'four_photo'
                            ? 'bg-cyan-400 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        4 Photos
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRoomMedia((prev) => ({
                            ...prev,
                            [room.id]: {
                              ...(prev[room.id] ?? { photos: {} }),
                              mode: 'native_360',
                            },
                          }))
                        }
                        className={`rounded-md px-2 py-1 cursor-pointer ${
                          media.mode === 'native_360'
                            ? 'bg-emerald-400 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Native 360°
                      </button>
                    </div>
                  </div>

                  {media.mode === 'native_360' ? (
                    <label className="block rounded-xl border border-dashed border-emerald-500/40 bg-slate-950/70 p-4 text-center cursor-pointer hover:border-emerald-400 transition">
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleNative360Selected(room.id, e.target.files?.[0] ?? null)
                        }
                      />
                      {media.native360 ? (
                        <div className="space-y-2">
                          <img
                            src={media.native360.previewUrl}
                            alt={`${room.name} native 360`}
                            className="h-28 w-full object-cover rounded-lg"
                          />
                          <span className="text-[11px] font-semibold text-emerald-300">
                            {media.native360.file.name} (click to replace)
                          </span>
                        </div>
                      ) : (
                        <div className="py-4 space-y-1">
                          <Compass className="h-6 w-6 text-emerald-400 mx-auto" />
                          <div className="text-xs font-bold text-white">
                            Select 2:1 Equirectangular 360° Photo
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Insta360, Ricoh Theta, or Matterport export (up to 20MB)
                          </div>
                        </div>
                      )}
                    </label>
                  ) : (
                    <>
                      {/* Batch Drop / Multi-Select Button */}
                      <input
                        ref={(el) => {
                          batchInputRefs.current[room.id] = el
                        }}
                        type="file"
                        multiple
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          handleBatchPhotosSelected(room.id, e.target.files)
                          e.target.value = ''
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => batchInputRefs.current[room.id]?.click()}
                        className="w-full rounded-xl border border-dashed border-cyan-500/40 bg-slate-950/70 px-3 py-2.5 text-xs font-bold text-cyan-200 hover:border-cyan-400 hover:bg-cyan-950/20 inline-flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>Batch Select 4 Clockwise Room Photos (N / E / S / W)</span>
                      </button>

                      {/* 4 Individual Cardinal Slots */}
                      <div className="grid grid-cols-4 gap-2">
                        {DIRECTION_SLOT_META.map(({ dir, short, angle }) => {
                          const slot = media.photos[dir]
                          return (
                            <div
                              key={dir}
                              className="relative rounded-lg border border-white/10 bg-slate-950 overflow-hidden aspect-[4/3]"
                            >
                              {slot ? (
                                <>
                                  <img
                                    src={slot.previewUrl}
                                    alt={`${room.name} ${dir}`}
                                    className="h-full w-full object-cover"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => clearPhotoSlot(room.id, dir)}
                                    aria-label={`Remove ${dir} photo`}
                                    className="absolute top-1 right-1 rounded-full bg-black/75 p-0.5 text-white hover:bg-rose-500 cursor-pointer"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                  <div className="absolute inset-x-0 bottom-0 bg-black/75 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300 flex justify-between">
                                    <span>{dir}</span>
                                    <span>{angle}</span>
                                  </div>
                                </>
                              ) : (
                                <label className="flex h-full w-full flex-col items-center justify-center p-1 text-center cursor-pointer hover:bg-white/5">
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) =>
                                      handleSingleSlotSelected(
                                        room.id,
                                        dir,
                                        e.target.files?.[0] ?? null
                                      )
                                    }
                                  />
                                  <ImagePlus className="h-4 w-4 text-slate-500 mb-0.5" />
                                  <span className="text-[10px] font-bold text-slate-300">
                                    {dir} · {short}
                                  </span>
                                  <span className="text-[9px] text-slate-500">{angle}</span>
                                </label>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" /> Back to Listing Details
            </button>
            <div className="flex items-center gap-3">
              {roomsWithMediaCount === 0 && (
                <span className="text-[11px] text-amber-300">
                  No photos attached yet — you can still create the blueprint &amp; upload in Studio.
                </span>
              )}
              <button
                type="button"
                data-testid="intake-next-step-3"
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-5 py-2.5 text-xs sm:text-sm font-bold text-slate-950 hover:bg-cyan-300 cursor-pointer"
              >
                <span>Next: Decor, Languages &amp; Quote</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: CONFIGURE DECOR STYLES, DEEP DIVES, LANGUAGES & FINAL QUOTE */}
      {step === 3 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-5">
            {/* Decor Styles */}
            <div className="rounded-2xl border border-white/10 bg-slate-900/75 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Layers className="h-4 w-4 text-cyan-400" />
                  <span>Pixel-Locked 360° Decor Layers (Max 4 per Room)</span>
                </div>
                <span className="text-[11px] font-semibold text-cyan-300">
                  {TOUR_PRICING_UNIT_CREDITS.decor360PerLayer} cr ($0.30) / style / room
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {DECOR_STYLE_CHOICES.map((st) => {
                  const active = selectedStyles.includes(st.id)
                  return (
                    <button
                      key={st.id}
                      type="button"
                      data-testid={`intake-style-${st.id}`}
                      onClick={() => toggleStyle(st.id)}
                      className={`rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
                        active
                          ? 'border-cyan-400 bg-cyan-500/15 text-white'
                          : 'border-white/10 bg-slate-950/70 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-bold">{st.label}</div>
                      <div className="text-[10px] text-emerald-300">{st.tierLabel} · 1:1 Lock</div>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Narration Languages */}
            <div className="rounded-2xl border border-white/10 bg-slate-900/75 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Globe2 className="h-4 w-4 text-indigo-400" />
                  <span>Studio Narration Languages (Chirp 3 HD)</span>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSynthesizeNarration}
                    onChange={(e) => setAutoSynthesizeNarration(e.target.checked)}
                    className="rounded accent-cyan-400"
                  />
                  Auto-generate MP3 narration during build
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                {LANGUAGE_CHOICES.map((lang) => {
                  const active = selectedLanguages.includes(lang.code)
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      data-testid={`intake-lang-${lang.code}`}
                      onClick={() => toggleLanguage(lang.code)}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                        active
                          ? 'border-indigo-400 bg-indigo-500/20 text-white'
                          : 'border-white/10 bg-slate-950/70 text-slate-400 hover:text-white'
                      }`}
                    >
                      {lang.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Feature Deep-Dives */}
            <div className="rounded-2xl border border-white/10 bg-slate-900/75 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Wand2 className="h-4 w-4 text-amber-400" />
                  <span>Extracted Feature Deep-Dives ({enabledDeepDivesCount} enabled)</span>
                </div>
                <span className="text-[11px] font-semibold text-amber-300">
                  {TOUR_PRICING_UNIT_CREDITS.deepDiveHighlight} cr / spotlight
                </span>
              </div>
              <div className="space-y-1.5">
                {intake.deepDiveHighlights.map((dd) => (
                  <label
                    key={dd.id}
                    className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs cursor-pointer hover:border-white/20"
                  >
                    <input
                      type="checkbox"
                      checked={dd.enabled}
                      onChange={() =>
                        setIntake((prev) => ({
                          ...prev,
                          deepDiveHighlights: prev.deepDiveHighlights.map((item) =>
                            item.id === dd.id ? { ...item, enabled: !item.enabled } : item
                          ),
                        }))
                      }
                      className="mt-0.5 rounded accent-amber-400"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-white">{dd.title}</div>
                      <div className="text-[11px] text-slate-400 line-clamp-2">{dd.summary}</div>
                    </div>
                  </label>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newDeepDiveTitle}
                  onChange={(e) => setNewDeepDiveTitle(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addCustomDeepDive())}
                  placeholder="Add custom deep-dive (e.g., 2024 Solar Roof & EV Charger)..."
                  className="flex-1 rounded-lg border border-white/15 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={addCustomDeepDive}
                  className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>

            {/* Agent Walkthrough & Compliance */}
            <div className="rounded-2xl border border-white/10 bg-slate-900/75 p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                  Listing Agent Walkthrough
                </div>
                <div className="space-y-1.5">
                  {(
                    [
                      ['none', 'Studio Voiceover (Included)'],
                      ['voice_clone', 'Cloned Agent Voice (+120 cr)'],
                      ['video_pip', 'Cloned Agent Video PiP (Estate)'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setAgentWalkthrough(mode)}
                      className={`w-full rounded-lg border px-3 py-2 text-left text-xs font-semibold transition cursor-pointer ${
                        agentWalkthrough === mode
                          ? 'border-emerald-400 bg-emerald-500/15 text-white'
                          : 'border-white/10 bg-slate-950/70 text-slate-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
                  MLS / AB 723 Compliance Profile
                </div>
                <div className="space-y-1.5">
                  {(
                    [
                      ['mls_strict', 'MLS Strict · AB 723 Default'],
                      ['renovation_showcase', 'Renovation & Remodel Showcase'],
                      ['developer_precon', 'Developer Pre-Construction'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() =>
                        setIntake((p) => ({
                          ...p,
                          complianceMode: mode as PropertyComplianceMode,
                        }))
                      }
                      className={`w-full rounded-lg border px-3 py-2 text-left text-xs font-semibold transition cursor-pointer ${
                        intake.complianceMode === mode
                          ? 'border-cyan-400 bg-cyan-500/15 text-white'
                          : 'border-white/10 bg-slate-950/70 text-slate-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right: Live Quote & 1-Click Automated Launch */}
          <div className="lg:col-span-5">
            <div className="sticky top-6 rounded-2xl border border-cyan-500/35 bg-slate-950/90 p-5 space-y-4 shadow-2xl">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                  Ready for 1-Click Automated Build
                </div>
                <h3 className="text-lg font-bold text-white mt-0.5 truncate">{intake.title}</h3>
                <p className="text-xs text-slate-400">
                  {roomsWithMediaCount} of {intake.rooms.length} rooms have photos queued for
                  immediate 4K 360° synthesis
                </p>
              </div>

              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-emerald-300">
                    Full-Scope Compute Estimate
                  </div>
                  <div className="text-3xl font-extrabold text-white tabular-nums mt-0.5">
                    {formatUsd(liveQuote.computeUsd)}
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-sm font-bold text-cyan-300">
                    {liveQuote.totalCredits.toLocaleString('en-US')} credits
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Save ~{liveQuote.savingsVsTraditionalPct}% vs traditional crew
                  </div>
                </div>
              </div>

              <ul className="divide-y divide-white/5 rounded-xl border border-white/10 bg-slate-900/60 px-3.5 py-1">
                {liveQuote.lineItems
                  .filter((l) => l.credits > 0)
                  .map((item) => (
                    <li
                      key={item.id}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-slate-200">{item.label}</span>
                      <span className="font-bold text-white tabular-nums">
                        {formatUsd(item.usd)}{' '}
                        <span className="text-[10px] text-slate-400">({item.credits} cr)</span>
                      </span>
                    </li>
                  ))}
              </ul>

              <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3 text-[11px] text-slate-300 space-y-1">
                <div className="font-bold text-white flex items-center gap-1.5">
                  <Mic className="h-3.5 w-3.5 text-emerald-400" />
                  Pay Only For What Runs
                </div>
                <p className="text-slate-400">
                  Rooms without photos are scaffolded for free (0 credits) so you can upload and
                  synthesize them later in Studio.
                </p>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  data-testid="intake-launch-build-btn"
                  disabled={building}
                  onClick={handleAutomatedBuild}
                  className="w-full inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-teal-400 to-emerald-400 px-5 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-cyan-500/20 hover:opacity-95 disabled:opacity-60 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>
                    {roomsWithMediaCount > 0
                      ? `Build My 360° Tour (${roomsWithMediaCount} Ready Room${roomsWithMediaCount === 1 ? '' : 's'})`
                      : `Create ${intake.rooms.length}-Room Tour Blueprint`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to Room Photos
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4: LIVE AUTOMATED 360° BUILD ORCHESTRATOR */}
      {step === 4 && (
        <div
          data-testid="intake-build-progress"
          className="rounded-2xl border border-white/15 bg-slate-950/90 p-6 space-y-5 max-w-3xl mx-auto shadow-2xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                {building ? (
                  <Loader2 className="h-5 w-5 text-cyan-400 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                )}
                <span>
                  {building
                    ? 'Building Your True-Space 360° Tour Automatically...'
                    : 'Your True-Space 360° Tour Is Ready!'}
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {intake.title} · Eye-level 4K 2:1 panoramas + 0px vertical decor alignment
              </p>
            </div>
            <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/25 px-3 py-1.5 text-right tabular-nums">
              <div className="text-[10px] uppercase tracking-wider text-cyan-300 font-bold">
                Credits Used
              </div>
              <div className="text-sm font-extrabold text-white">
                {actualCreditsSpent.toLocaleString('en-US')} cr ({formatUsd(actualCreditsSpent * 0.01)})
              </div>
            </div>
          </div>

          <ul className="space-y-2.5">
            {buildLogs.map((item) => (
              <li
                key={item.id}
                className="rounded-xl border border-white/10 bg-slate-900/75 px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {item.status === 'running' && (
                    <Loader2 className="h-4 w-4 text-cyan-400 animate-spin shrink-0" />
                  )}
                  {item.status === 'done' && (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  )}
                  {item.status === 'pending' && (
                    <div className="h-3.5 w-3.5 rounded-full border border-slate-600 shrink-0" />
                  )}
                  {item.status === 'skipped' && (
                    <div className="h-3.5 w-3.5 rounded-full bg-slate-700 shrink-0" />
                  )}
                  {item.status === 'error' && (
                    <X className="h-4 w-4 text-rose-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-white truncate">
                      {item.label}
                    </div>
                    {item.detail && (
                      <div
                        className={`text-[11px] mt-0.5 ${
                          item.status === 'error'
                            ? 'text-rose-300'
                            : item.status === 'done'
                              ? 'text-emerald-300'
                              : 'text-slate-400'
                        }`}
                      >
                        {item.detail}
                      </div>
                    )}
                  </div>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
                  {item.status}
                </span>
              </li>
            ))}
          </ul>

          {buildCompleted && createdTourId && (
            <div className="space-y-3 pt-3 border-t border-white/10">
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => router.push(`/dashboard/property-tours/${createdTourId}`)}
                  className="flex-1 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:opacity-95 cursor-pointer"
                >
                  <Compass className="h-4 w-4" />
                  <span>Open in 360° Studio Builder</span>
                </button>
                {createdTourSlug && (
                  <Link
                    href={`/tour/${createdTourSlug}`}
                    target="_blank"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
                  >
                    <ExternalLink className="h-4 w-4 text-cyan-300" />
                    <span>Preview Live Tour</span>
                  </Link>
                )}
              </div>
              <button
                type="button"
                data-testid="intake-launch-blueprint-btn"
                onClick={async () => {
                  try {
                    const res = await fetch(
                      `/api/property-tours/${encodeURIComponent(createdTourId)}/launch-blueprint`,
                      {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ targetMinutes: 15, includeEvents: true, includeCommunity: true }),
                      }
                    )
                    const data = await res.json().catch(() => ({}))
                    if (!res.ok || !data.studioUrl) {
                      throw new Error(data.error || 'Could not create Blueprint project')
                    }
                    toast.success('Opened Blueprint & Production Stage for your 15-min multilingual video!')
                    router.push(data.studioUrl)
                  } catch (err: any) {
                    toast.error(err?.message || 'Unable to launch Blueprint Studio')
                  }
                }}
                className="w-full inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-violet-400/45 bg-violet-500/15 px-5 py-2.5 text-sm font-semibold text-violet-100 hover:bg-violet-500/25 hover:text-white transition-colors cursor-pointer"
              >
                <Clapperboard className="h-4 w-4 text-violet-300" />
                <span>
                  Continue in Blueprint → Production Stage (15-Min Multilingual Social Video &amp; Living Experiences)
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
