'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Clock,
  Copy,
  ImageOff,
  Layers,
  Loader2,
  Play,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Wand2,
  X,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Checkbox } from '@/components/ui/checkbox'
import { DictationTextarea } from '@/components/ui/DictationTextarea'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import {
  applyPolicyComplianceToPatch,
  applyPhysicalRealismToPatch,
  type StillDirectorPatch,
} from '@/lib/intelligence/beat-still-director-fallback'
import type { FlowDirectorShotFix } from '@/lib/intelligence/scene-video-reviewer-types'
import {
  PHYSICAL_REALISM_PREVIEW_SUMMARY,
  PHYSICAL_REALISM_REFINE_CHIP_TEXT,
} from '@/lib/generation/physicalRealismGuidance'
import type { BeatReferenceSelection, SceneBeat } from '@/lib/script/segmentTypes'
import {
  buildKlingActionChoreographyTemplate,
  KLING_ACTION_DEFAULT_DURATION_SEC,
  KLING_ACTION_DURATION_PRESETS,
  KLING_CREATIVE_DEFAULT_DURATION_SEC,
  type BeatKlingReason,
  type BeatProductionLane,
} from '@/lib/script/klingActionDirectives'
import {
  filterLocationReferences,
  filterObjectReferences,
  librarySceneOptions,
  type LibrarySceneFilter,
} from '@/lib/vision/referenceLibraryLookup'
import {
  appendUseTheseReferencesClause,
  buildFrameEditReferenceImages,
  defaultFrameEditReferenceKeys,
  type FrameEditCharacterReference,
  type FrameEditLocationStill,
  type FrameEditReferenceSelectionKey,
} from '@/lib/vision/resolveFrameEditCharacterReferences'
import { MAX_REFERENCE_IMAGES_ECO } from '@/lib/vision/referenceLimits'

export type ShotDirectorTargetSurface = 'still' | 'action-start' | 'end' | 'clip'

export interface DirectorCharacterWardrobe {
  id: string
  name: string
  description?: string
  accessories?: string
  previewImageUrl?: string
  fullBodyUrl?: string
  headshotUrl?: string
  combinedCharacterRefUrl?: string
  sceneNumbers?: number[]
  isDefault?: boolean
}

export interface DirectorCharacter {
  id?: string
  name: string
  referenceImage?: string
  type?: string
  defaultWardrobe?: string
  wardrobes?: DirectorCharacterWardrobe[]
}

export interface DirectorLocation {
  id: string
  location?: string
  name?: string
  imageUrl?: string
  sceneNumbers?: number[]
  versions?: Array<{ id: string; name: string; imageUrl?: string }>
}

export interface DirectorObject {
  id: string
  name: string
  imageUrl?: string
  sceneNumbers?: number[]
}

export interface BeatDirectorDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  beat: SceneBeat
  sceneNumber: number
  sceneIndex: number
  scenes: Array<Record<string, unknown>>
  projectId?: string
  readOnly?: boolean
  /** Open with Safety already checked, for a content-policy failure. */
  initialSafety?: boolean
  /** Pre-fill the direction note (e.g. from Scene Video Reviewer recommendation). */
  initialInstruction?: string
  /** Pre-load a proposed StillDirectorPatch preview (e.g. from Scene Video Reviewer). */
  initialPatch?: StillDirectorPatch | null
  /** Active FlowDirector shot diagnosis/fix context used to pre-populate Shot Director. */
  flowDirectorFix?: FlowDirectorShotFix | null
  /** Notifies parent when frame refinement or save resolves an active FlowDirector issue. */
  onFlowDirectorApplied?: () => void
  characters: DirectorCharacter[]
  locationReferences: DirectorLocation[]
  objectReferences: DirectorObject[]
  referenceSelection: BeatReferenceSelection
  onSaveDirection: (
    patch: StillDirectorPatch,
    options?: {
      allowUnboundReferences?: boolean
      policyCompliance?: boolean
      physicalRealism?: boolean
      productionLane?: BeatProductionLane | null
      klingReason?: BeatKlingReason | null
      targetDurationSeconds?: number | null
    }
  ) => void | Promise<void>
  /** Save direction and immediately shoot the frame or render the clip. */
  onSaveAndGenerate?: () => void | Promise<void>
  /** Which stage surface opened Shot Director. */
  targetSurface?: ShotDirectorTargetSurface
  /** Current rendered frame image URL when opened on a Still / Start Frame / End Frame. */
  currentFrameImageUrl?: string | null
  /** Persist a surgically refined frame image as a new version without slot-machine regeneration. */
  onSaveEditedFrame?: (newImageUrl: string) => void | Promise<void>
  /** Aspect ratio for surgical frame refinement. */
  aspectRatio?: '16:9' | '9:16' | '1:1' | '4:3' | '3:4'
  /** Optional continuity references for surgical frame refinement. */
  frameEditCharacterReferences?: FrameEditCharacterReference[]
  defaultSelectedCharRefKeys?: FrameEditReferenceSelectionKey[]
  frameEditLocationStills?: FrameEditLocationStill[]
  defaultSelectedLocationIds?: string[]
  defaultSelectedPropIds?: string[]
  /** Compiled still & clip prompts for transparent inspection / copy inside Shot Director. */
  compiledStillPrompt?: string
  compiledClipPrompt?: string
  /** Optional per-shot clip duration control when opened from Clips. */
  clipDurationSeconds?: number
  clipDurationOptions?: number[]
  onChangeClipDuration?: (seconds: number) => void
  onToggleCharacter?: (character: DirectorCharacter, connect: boolean) => void
  onSelectCharacterWardrobe?: (
    character: DirectorCharacter,
    wardrobeId: string | null
  ) => void
  onToggleObject: (object: DirectorObject, connect: boolean) => void
  onSelectLocation: (locationRefId: string | null, locationVersionId: string | null) => void
}

type ReferenceTab = 'cast' | 'locations' | 'objects'
type DirectorModeTab = 'direct' | 'references' | 'refine'

function appendRefinementChip(current: string, addition: string): string {
  const trimmed = current.trim()
  if (!trimmed) return addition
  if (trimmed.includes(addition)) return trimmed
  return `${trimmed.replace(/[. ]*$/, '')}. ${addition}`
}

function StillMark({
  imageUrl,
  size = 'md',
}: {
  imageUrl?: string
  size?: 'sm' | 'md'
}) {
  const cls = size === 'sm' ? 'h-5 w-5 rounded' : 'h-8 w-8 rounded'
  if (imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={imageUrl} alt="" className={`${cls} shrink-0 object-cover bg-slate-800`} />
    )
  }
  return (
    <span
      className={`flex ${cls} shrink-0 items-center justify-center bg-slate-800 text-slate-500`}
    >
      <ImageOff className={size === 'sm' ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'} />
    </span>
  )
}

const TRANSITION_LABEL: Record<string, string> = {
  CUT: 'Cut',
  CONTINUE: 'Continue',
  DISSOLVE: 'Dissolve',
  FADE: 'Fade',
  MATCH_CUT: 'Match cut',
}

interface PreviewRow {
  label: string
  value: string
  wide?: boolean
}

function previewLines(patch: StillDirectorPatch, clipDurationSec?: number): PreviewRow[] {
  const rows: PreviewRow[] = []
  const add = (label: string, value?: string, wide = false) => {
    if (value?.trim()) rows.push({ label, value: value.trim(), wide })
  }
  const clipActionLabel =
    typeof clipDurationSec === 'number' && clipDurationSec > 0
      ? `Clip action (${clipDurationSec}s)`
      : 'Clip action'
  add('Frozen moment', patch.frozenMoment || patch.startFrame || patch.actionFraming, true)
  add('Start frame', patch.startFrame, true)
  add(clipActionLabel, patch.clipAction, true)
  add('End frame', patch.endFrame, true)
  add('Shot', patch.shotType)
  add('Angle', patch.cameraAngle)
  add('Movement', patch.cameraMovement)
  add(
    'Transition',
    patch.transition ? TRANSITION_LABEL[patch.transition] ?? patch.transition : undefined
  )
  add('Cast', patch.castInFrame?.join(', '))
  add('Props', patch.keyProps?.join(', '))
  add('Blocking', patch.blocking, true)
  add('Emotion', patch.emotion)
  add('Gaze', patch.gaze)
  add('Lighting', patch.lightingAccent)
  add('Interaction', patch.propInteraction)
  add('Voice direction', patch.voiceDirection, true)
  add('Audio', patch.audioCue, true)
  if (patch.physicalRealism) {
    add('Physical realism', PHYSICAL_REALISM_PREVIEW_SUMMARY, true)
  }
  return rows
}

export function BeatDirectorDialog({
  open,
  onOpenChange,
  beat,
  sceneNumber,
  sceneIndex,
  scenes,
  projectId,
  readOnly,
  characters,
  locationReferences,
  objectReferences,
  referenceSelection,
  onSaveDirection,
  onSaveAndGenerate,
  targetSurface = 'still',
  currentFrameImageUrl,
  onSaveEditedFrame,
  aspectRatio = '16:9',
  frameEditCharacterReferences,
  defaultSelectedCharRefKeys,
  frameEditLocationStills,
  defaultSelectedLocationIds,
  defaultSelectedPropIds,
  compiledStillPrompt,
  compiledClipPrompt,
  clipDurationSeconds,
  clipDurationOptions,
  onChangeClipDuration,
  onToggleCharacter,
  onSelectCharacterWardrobe,
  onToggleObject,
  onSelectLocation,
  initialSafety = false,
  initialInstruction = '',
  initialPatch = null,
  flowDirectorFix = null,
  onFlowDirectorApplied,
}: BeatDirectorDialogProps) {
  const t = useTranslations('production.direction.beatDirector')
  const [modeTab, setModeTab] = useState<DirectorModeTab>('direct')
  const resolvedInitialInstruction =
    initialInstruction?.trim()
      ? initialInstruction
      : flowDirectorFix && !flowDirectorFix.applied
        ? flowDirectorFix.instruction
        : ''
  const [instruction, setInstruction] = useState(resolvedInitialInstruction)
  const [preview, setPreview] = useState<StillDirectorPatch | null>(
    initialPatch ?? flowDirectorFix?.patch ?? null
  )
  const [previewing, setPreviewing] = useState(false)
  const [optimizing, setOptimizing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [safety, setSafety] = useState(
    initialSafety || Boolean(beat.beatDirection?.policyCompliance)
  )
  const [physicalRealism, setPhysicalRealism] = useState(
    Boolean(beat.beatDirection?.physicalRealism)
  )
  const [productionLane, setProductionLane] = useState<BeatProductionLane>(
    beat.beatDirection?.productionLane ?? 'standard_omni'
  )
  const [klingTargetDuration, setKlingTargetDuration] = useState<number>(
    beat.beatDirection?.targetDurationSeconds ??
      (beat.beatDirection?.productionLane === 'kling_action'
        ? KLING_ACTION_DEFAULT_DURATION_SEC
        : KLING_CREATIVE_DEFAULT_DURATION_SEC)
  )
  const [draftClipDuration, setDraftClipDuration] = useState<number | undefined>(
    clipDurationSeconds
  )
  const [allowUnboundReferences, setAllowUnboundReferences] = useState(false)
  const [showCompiledPrompts, setShowCompiledPrompts] = useState(false)

  // Surgical frame refinement state (non-slot-machine pixel-conditioned fix)
  const canRefineCurrentFrame = Boolean(currentFrameImageUrl?.trim() && onSaveEditedFrame)
  const [refineInstruction, setRefineInstruction] = useState('')
  const [isRefining, setIsRefining] = useState(false)
  const [workingFrameUrl, setWorkingFrameUrl] = useState<string>(currentFrameImageUrl ?? '')
  const [editedFrameUrl, setEditedFrameUrl] = useState<string | null>(null)
  const [showOriginalCompare, setShowOriginalCompare] = useState(false)
  const [selectedCharRefKeys, setSelectedCharRefKeys] = useState<FrameEditReferenceSelectionKey[]>(
    []
  )
  const [selectedLocationIds, setSelectedLocationIds] = useState<string[]>([])
  const [selectedPropIds, setSelectedPropIds] = useState<string[]>([])

  const fallbackCharRefKeys = useMemo(
    () => defaultFrameEditReferenceKeys(frameEditCharacterReferences ?? []),
    [frameEditCharacterReferences]
  )

  const busy = previewing || optimizing || saving || isRefining

  // Snapshot latest open-time props in a ref so parent re-renders (background saves,
  // reference array rebuilds, queue ticks) NEVER wipe an in-progress preview or toggles.
  const latestHydrationPropsRef = useRef({
    initialInstruction,
    initialPatch,
    initialSafety,
    flowDirectorFix,
    policyCompliance: Boolean(beat.beatDirection?.policyCompliance),
    physicalRealism: Boolean(beat.beatDirection?.physicalRealism),
    productionLane: (beat.beatDirection?.productionLane ?? 'standard_omni') as BeatProductionLane,
    klingTargetDuration:
      beat.beatDirection?.targetDurationSeconds ??
      (beat.beatDirection?.productionLane === 'kling_action'
        ? KLING_ACTION_DEFAULT_DURATION_SEC
        : KLING_CREATIVE_DEFAULT_DURATION_SEC),
    clipDurationSeconds,
    currentFrameImageUrl,
    defaultSelectedCharRefKeys,
    fallbackCharRefKeys,
    defaultSelectedLocationIds,
    defaultSelectedPropIds,
    objectRefIds: referenceSelection.objectRefIds,
  })
  latestHydrationPropsRef.current = {
    initialInstruction,
    initialPatch,
    initialSafety,
    flowDirectorFix,
    policyCompliance: Boolean(beat.beatDirection?.policyCompliance),
    physicalRealism: Boolean(beat.beatDirection?.physicalRealism),
    productionLane: (beat.beatDirection?.productionLane ?? 'standard_omni') as BeatProductionLane,
    klingTargetDuration:
      beat.beatDirection?.targetDurationSeconds ??
      (beat.beatDirection?.productionLane === 'kling_action'
        ? KLING_ACTION_DEFAULT_DURATION_SEC
        : KLING_CREATIVE_DEFAULT_DURATION_SEC),
    clipDurationSeconds,
    currentFrameImageUrl,
    defaultSelectedCharRefKeys,
    fallbackCharRefKeys,
    defaultSelectedLocationIds,
    defaultSelectedPropIds,
    objectRefIds: referenceSelection.objectRefIds,
  }

  // Only initialize draft state when transitioning closed -> open, or switching to another beat.
  const initializedSessionBeatRef = useRef<string | null>(null)
  useEffect(() => {
    if (!open) {
      initializedSessionBeatRef.current = null
      return
    }
    if (initializedSessionBeatRef.current === beat.beatId) {
      return
    }
    initializedSessionBeatRef.current = beat.beatId
    const props = latestHydrationPropsRef.current
    const nextInstruction = props.initialInstruction?.trim()
      ? props.initialInstruction
      : props.flowDirectorFix && !props.flowDirectorFix.applied
        ? props.flowDirectorFix.instruction
        : ''
    setModeTab('direct')
    setInstruction(nextInstruction)
    setPreview(
      props.initialPatch ??
        (props.flowDirectorFix && !props.flowDirectorFix.applied
          ? props.flowDirectorFix.patch ?? null
          : null)
    )
    setSafety(props.initialSafety || props.policyCompliance)
    setPhysicalRealism(props.physicalRealism)
    setProductionLane(props.productionLane)
    setKlingTargetDuration(props.klingTargetDuration)
    setDraftClipDuration(props.clipDurationSeconds)
    setAllowUnboundReferences(false)
    setRefineInstruction(nextInstruction)
    setWorkingFrameUrl(props.currentFrameImageUrl ?? '')
    setEditedFrameUrl(null)
    setShowOriginalCompare(false)
    setSelectedCharRefKeys(props.defaultSelectedCharRefKeys ?? props.fallbackCharRefKeys)
    setSelectedLocationIds(props.defaultSelectedLocationIds ?? [])
    setSelectedPropIds(props.defaultSelectedPropIds ?? props.objectRefIds.filter(Boolean))
  }, [open, beat.beatId])

  // If clipDurationSeconds finishes hydrating after open while draftClipDuration is unset, adopt it once.
  useEffect(() => {
    if (open && draftClipDuration === undefined && clipDurationSeconds !== undefined) {
      setDraftClipDuration(clipDurationSeconds)
    }
  }, [open, draftClipDuration, clipDurationSeconds])

  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<LibrarySceneFilter>(sceneNumber)
  const [tab, setTab] = useState<ReferenceTab>('cast')

  const sceneOptions = useMemo(() => librarySceneOptions(scenes), [scenes])
  const visibleCharacters = useMemo(() => {
    const q = query.trim().toLowerCase()
    return characters.filter(
      (character) =>
        character.type !== 'narrator' &&
        (!q ||
          character.name.toLowerCase().includes(q) ||
          character.wardrobes?.some(
            (w) =>
              w.name.toLowerCase().includes(q) ||
              (w.description?.toLowerCase().includes(q) ?? false)
          ))
    )
  }, [characters, query])
  const visibleLocations = useMemo(
    () => filterLocationReferences(locationReferences, query, scope),
    [locationReferences, query, scope]
  )
  const visibleObjects = useMemo(
    () => filterObjectReferences(objectReferences, scenes, query, scope),
    [objectReferences, scenes, query, scope]
  )

  const selectedLocation = locationReferences.find(
    (location) => location.id === referenceSelection.locationRefId
  )
  const isCharacterConnected = (character: DirectorCharacter): boolean =>
    referenceSelection.characterIds.includes(character.id || '') ||
    referenceSelection.characterIds.includes(character.name)
  const resolveExplicitWardrobeId = (character: DirectorCharacter): string => {
    if (referenceSelection.source !== 'user') return ''
    const charIdLower = (character.id || '').trim().toLowerCase()
    const charNameLower = character.name.trim().toLowerCase()
    const entry = referenceSelection.characterWardrobes?.find((cw) => {
      const k = cw.characterId.trim().toLowerCase()
      return (Boolean(charIdLower) && k === charIdLower) || k === charNameLower
    })
    return entry?.wardrobeId ?? ''
  }
  const resolveSceneDefaultWardrobe = (
    character: DirectorCharacter
  ): DirectorCharacterWardrobe | undefined => {
    const wardrobes = character.wardrobes ?? []
    if (wardrobes.length === 0) return undefined
    const sceneRecord = scenes[sceneIndex] as
      | { characterWardrobes?: Array<{ characterId?: string; wardrobeId?: string }> }
      | undefined
    const bySceneNumber = wardrobes.find(
      (w) => Array.isArray(w.sceneNumbers) && w.sceneNumbers.includes(sceneNumber)
    )
    if (bySceneNumber) return bySceneNumber
    const charIdLower = (character.id || '').trim().toLowerCase()
    const charNameLower = character.name.trim().toLowerCase()
    const sceneOverrideId = sceneRecord?.characterWardrobes?.find((cw) => {
      const k = (cw.characterId || '').trim().toLowerCase()
      return (Boolean(charIdLower) && k === charIdLower) || k === charNameLower
    })?.wardrobeId
    if (sceneOverrideId) {
      const bySceneOverride = wardrobes.find((w) => w.id === sceneOverrideId)
      if (bySceneOverride) return bySceneOverride
    }
    return wardrobes.find((w) => w.isDefault) ?? wardrobes[0]
  }
  const resolveEffectiveWardrobe = (
    character: DirectorCharacter
  ): DirectorCharacterWardrobe | undefined => {
    const explicitId = resolveExplicitWardrobeId(character)
    if (explicitId) {
      const explicitMatch = character.wardrobes?.find((w) => w.id === explicitId)
      if (explicitMatch) return explicitMatch
    }
    return resolveSceneDefaultWardrobe(character)
  }
  const resolveCharacterThumbUrl = (character: DirectorCharacter): string | undefined => {
    const activeWardrobe = resolveEffectiveWardrobe(character)
    return (
      activeWardrobe?.previewImageUrl ||
      activeWardrobe?.fullBodyUrl ||
      activeWardrobe?.headshotUrl ||
      activeWardrobe?.combinedCharacterRefUrl ||
      character.referenceImage
    )
  }
  const cast = characters.filter(
    (character) => character.type !== 'narrator' && isCharacterConnected(character)
  )
  const connectedObjects = objectReferences.filter((object) =>
    referenceSelection.objectRefIds.includes(object.id)
  )
  const connectedReferenceCount =
    cast.length + (selectedLocation ? 1 : 0) + connectedObjects.length

  const effectiveClipDuration = draftClipDuration ?? clipDurationSeconds
  const displayedPreview = useMemo(() => {
    if (!preview) return null
    let next = safety ? applyPolicyComplianceToPatch(preview) : preview
    if (physicalRealism) {
      next = applyPhysicalRealismToPatch(next)
    } else if (next.physicalRealism) {
      const { physicalRealism: _removed, ...rest } = next
      next = rest
    }
    return next
  }, [preview, safety, physicalRealism])
  const lines = displayedPreview ? previewLines(displayedPreview, effectiveClipDuration) : []

  const savedSafety = Boolean(beat.beatDirection?.policyCompliance)
  const savedPhysicalRealism = Boolean(beat.beatDirection?.physicalRealism)
  const savedProductionLane: BeatProductionLane =
    beat.beatDirection?.productionLane ?? 'standard_omni'
  const savedKlingDuration =
    beat.beatDirection?.targetDurationSeconds ??
    (savedProductionLane === 'kling_action'
      ? KLING_ACTION_DEFAULT_DURATION_SEC
      : KLING_CREATIVE_DEFAULT_DURATION_SEC)
  const hasUnsavedLaneChange =
    productionLane !== savedProductionLane ||
    (productionLane !== 'standard_omni' && klingTargetDuration !== savedKlingDuration)
  const hasUnsavedToggleChange =
    safety !== savedSafety || physicalRealism !== savedPhysicalRealism || hasUnsavedLaneChange
  const hasUnsavedDurationChange = Boolean(
    onChangeClipDuration &&
      draftClipDuration !== undefined &&
      draftClipDuration !== clipDurationSeconds
  )
  const hasPendingDirectionPreview = lines.length > 0
  const hasPendingChanges =
    hasPendingDirectionPreview || hasUnsavedToggleChange || hasUnsavedDurationChange

  const pendingChangeSummary = useMemo(() => {
    const items: string[] = []
    if (hasUnsavedDurationChange && draftClipDuration !== undefined) {
      items.push(`Duration (${draftClipDuration}s)`)
    }
    if (physicalRealism !== savedPhysicalRealism) {
      items.push(physicalRealism ? 'Physical realism on' : 'Physical realism off')
    }
    if (safety !== savedSafety) {
      items.push(safety ? 'Safety on' : 'Safety off')
    }
    if (hasUnsavedLaneChange) {
      items.push(
        productionLane === 'kling_action'
          ? `Kling 4.5 Action (${klingTargetDuration}s)`
          : productionLane === 'kling_creative'
            ? `Kling 4.5 Creative (${klingTargetDuration}s)`
            : 'Standard Omni 1.2'
      )
    }
    if (hasPendingDirectionPreview) {
      items.push('Direction preview')
    }
    return items
  }, [
    hasUnsavedDurationChange,
    draftClipDuration,
    physicalRealism,
    savedPhysicalRealism,
    safety,
    savedSafety,
    hasUnsavedLaneChange,
    productionLane,
    klingTargetDuration,
    hasPendingDirectionPreview,
  ])

  const surfaceBadgeLabel =
    targetSurface === 'action-start'
      ? 'Start Frame'
      : targetSurface === 'end'
        ? 'End Frame'
        : targetSurface === 'clip'
          ? 'Video Clip'
          : 'Shot Still'

  const saveAndGenerateLabel =
    targetSurface === 'clip'
      ? 'Save & Render Clip'
      : targetSurface === 'action-start'
        ? 'Save & Shoot Start Frame'
        : targetSurface === 'end'
          ? 'Save & Shoot End Frame'
          : 'Save & Shoot Still'

  const directGenerateLabel =
    targetSurface === 'clip'
      ? 'Render Clip'
      : targetSurface === 'action-start'
        ? 'Shoot Start Frame'
        : targetSurface === 'end'
          ? 'Shoot End Frame'
          : 'Shoot Still'

  const commitPendingDuration = () => {
    if (hasUnsavedDurationChange && draftClipDuration !== undefined && onChangeClipDuration) {
      onChangeClipDuration(draftClipDuration)
    }
  }

  const previewDirection = async () => {
    const note = instruction.trim()
    if (!note && !safety && !physicalRealism) {
      toast.error('Write or dictate a direction note first, or click Optimize.')
      return
    }
    if (!projectId) {
      toast.error('Project is still loading.')
      return
    }
    setPreviewing(true)
    try {
      const response = await fetch('/api/scene/direct-beat-still', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          sceneIndex,
          beatId: beat.beatId,
          mode: note ? 'rewrite' : 'optimize',
          userDirection: note || undefined,
          policyCompliance: safety || undefined,
          physicalRealism: physicalRealism || undefined,
          allowUnboundReferences: allowUnboundReferences || undefined,
          referenceSelection,
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Direction preview failed')
      setPreview((data.patch ?? {}) as StillDirectorPatch)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Direction preview failed')
    } finally {
      setPreviewing(false)
    }
  }

  const optimizeDirection = async () => {
    if (!projectId) {
      toast.error('Project is still loading.')
      return
    }
    setInstruction('')
    setOptimizing(true)
    try {
      const response = await fetch('/api/scene/direct-beat-still', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          sceneIndex,
          beatId: beat.beatId,
          mode: 'optimize',
          policyCompliance: safety || undefined,
          physicalRealism: physicalRealism || undefined,
          allowUnboundReferences: allowUnboundReferences || undefined,
          referenceSelection,
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Direction optimize failed')
      setPreview((data.patch ?? {}) as StillDirectorPatch)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Direction optimize failed')
    } finally {
      setOptimizing(false)
    }
  }

  const buildCurrentDirectionPatch = (): StillDirectorPatch => {
    const d = beat.beatDirection
    let currentPatch: StillDirectorPatch = {
      shotType: d?.shotType,
      cameraAngle: d?.cameraAngle,
      frozenMoment: d?.frozenMoment,
      startFrame: d?.startFrame,
      clipAction: d?.clipAction,
      endFrame: d?.endFrame,
      blocking: d?.blocking,
      gaze: d?.gaze,
      emotion: d?.emotion,
      propInteraction: d?.propInteraction,
      lightingAccent: d?.lightingAccent,
      cameraMovement: d?.cameraMovement,
      audioCue: d?.audioCue,
      transition: d?.transition,
      castInFrame: d?.castInFrame,
      keyProps: d?.keyProps,
      voiceDirection: beat.voiceDirection,
    }
    if (safety) {
      currentPatch = applyPolicyComplianceToPatch(currentPatch)
    }
    if (physicalRealism) {
      currentPatch = applyPhysicalRealismToPatch(currentPatch)
    }
    return currentPatch
  }

  const saveDirection = async (andGenerate = false) => {
    if (!preview || saving) return
    setSaving(true)
    const patchToSaveBase = safety ? applyPolicyComplianceToPatch(preview) : preview
    const patchToSave = physicalRealism
      ? applyPhysicalRealismToPatch(patchToSaveBase)
      : patchToSaveBase
    const durationChanged = hasUnsavedDurationChange
    const nextDuration = draftClipDuration
    commitPendingDuration()
    setInstruction('')
    setPreview(null)
    onOpenChange(false)
    try {
      await onSaveDirection(patchToSave, {
        allowUnboundReferences,
        policyCompliance: productionLane === 'standard_omni' ? safety : false,
        physicalRealism,
        productionLane,
        klingReason:
          productionLane === 'kling_action'
            ? 'kinetic_action'
            : productionLane === 'kling_creative'
              ? 'policy_creative'
              : null,
        targetDurationSeconds:
          productionLane !== 'standard_omni' ? klingTargetDuration : null,
      })
      if (!andGenerate) {
        toast.success(
          durationChanged && nextDuration !== undefined
            ? `Shot direction & ${nextDuration}s duration saved`
            : 'Shot direction saved'
        )
      }
      if (andGenerate && onSaveAndGenerate) {
        await onSaveAndGenerate()
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save direction')
    } finally {
      setSaving(false)
    }
  }

  const saveSettingsOrDirection = async (andGenerate = false) => {
    if (saving) return
    if (preview) {
      await saveDirection(andGenerate)
      return
    }
    const durationChanged = hasUnsavedDurationChange
    const toggleChanged = hasUnsavedToggleChange
    const nextDuration = draftClipDuration
    if (!durationChanged && !toggleChanged && !andGenerate) {
      onOpenChange(false)
      return
    }
    setSaving(true)
    commitPendingDuration()
    onOpenChange(false)
    try {
      if (toggleChanged) {
        await onSaveDirection(buildCurrentDirectionPatch(), {
          allowUnboundReferences,
          policyCompliance: productionLane === 'standard_omni' ? safety : false,
          physicalRealism,
          productionLane,
          klingReason:
            productionLane === 'kling_action'
              ? 'kinetic_action'
              : productionLane === 'kling_creative'
                ? 'policy_creative'
                : null,
          targetDurationSeconds:
            productionLane !== 'standard_omni' ? klingTargetDuration : null,
        })
      }
      if (!andGenerate) {
        if (toggleChanged && durationChanged && nextDuration !== undefined) {
          toast.success(`Shot options & ${nextDuration}s duration saved`)
        } else if (toggleChanged) {
          toast.success('Shot options saved')
        } else if (durationChanged && nextDuration !== undefined) {
          toast.success(`Clip duration set to ${nextDuration}s`)
        }
      }
      if (andGenerate && onSaveAndGenerate) {
        await onSaveAndGenerate()
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save shot settings')
    } finally {
      setSaving(false)
    }
  }

  const refineChips = useMemo(
    () => [
      {
        id: 'physical-realism',
        label: 'Physical realism',
        text: PHYSICAL_REALISM_REFINE_CHIP_TEXT,
      },
      {
        id: 'remove-object',
        label: 'Remove extra object',
        text: 'Remove the unwanted object from the frame, restoring the background naturally while keeping subjects and lighting identical.',
      },
      {
        id: 'remove-people',
        label: 'Remove extra people',
        text: 'Remove extra background people who are not in the connected character references while keeping main subjects untouched.',
      },
      {
        id: 'ground',
        label: 'Ground subjects',
        text: 'Ground subjects naturally on the floor with realistic contact shadows and perspective.',
      },
      {
        id: 'lighting',
        label: 'Fix lighting',
        text: 'Balance lighting and exposure for natural cinematic continuity without changing pose or framing.',
      },
      {
        id: 'sharpen',
        label: 'Crisp facial & prop detail',
        text: 'Refine facial likeness and prop detail to match continuity references while preserving exact composition.',
      },
    ],
    []
  )

  const runFrameRefinement = useCallback(async () => {
    const sourceImage = workingFrameUrl || currentFrameImageUrl
    if (!sourceImage) return
    if (!refineInstruction.trim()) {
      toast.error('Write or dictate what to adjust on this frame.')
      return
    }
    setIsRefining(true)
    try {
      const objectRefsWithImages = objectReferences
        .filter((obj): obj is DirectorObject & { imageUrl: string } => Boolean(obj.imageUrl?.trim()))
        .map((obj) => ({ id: obj.id, name: obj.name, imageUrl: obj.imageUrl }))
      const prioritizedRefs = buildFrameEditReferenceImages({
        characterReferences: frameEditCharacterReferences ?? [],
        selectedKeys: new Set(selectedCharRefKeys),
        objectReferences: objectRefsWithImages,
        selectedPropIds,
        locationStills: frameEditLocationStills,
        selectedLocationIds,
      })
      const referenceImages = prioritizedRefs.map((ref) => ({
        imageUrl: ref.imageUrl,
        name: ref.name,
      }))
      const fallbackConnectedRefs =
        referenceImages.length > 0
          ? referenceImages
          : [
              ...cast
                .filter((c) => Boolean(c.referenceImage?.trim()))
                .map((c) => ({ imageUrl: c.referenceImage!, name: c.name })),
              ...(selectedLocation?.imageUrl
                ? [
                    {
                      imageUrl: selectedLocation.imageUrl,
                      name: selectedLocation.location || selectedLocation.name,
                    },
                  ]
                : []),
              ...connectedObjects
                .filter((o) => Boolean(o.imageUrl?.trim()))
                .map((o) => ({ imageUrl: o.imageUrl!, name: o.name })),
            ].slice(0, 4)

      const instructionWithRefs = appendUseTheseReferencesClause(
        refineInstruction.trim(),
        fallbackConnectedRefs
      )
      const totalRefs = 1 + fallbackConnectedRefs.length
      const modelTier = totalRefs > MAX_REFERENCE_IMAGES_ECO ? 'designer' : 'eco'

      const response = await fetch('/api/image/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'instruction',
          sourceImage,
          instruction: instructionWithRefs,
          referenceImages: fallbackConnectedRefs.length > 0 ? fallbackConnectedRefs : undefined,
          aspectRatio,
          imageSize: '1K',
          modelTier,
          saveToBlob: true,
          blobPrefix: 'edited-scene',
        }),
      })
      const data = await response.json()
      if (!response.ok || typeof data.imageUrl !== 'string' || !data.imageUrl) {
        throw new Error(data.error || 'Frame refinement failed')
      }
      setWorkingFrameUrl(data.imageUrl)
      setEditedFrameUrl(data.imageUrl)
      setShowOriginalCompare(false)
      toast.success('Frame refined — review and click Save Refined Frame to keep it.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Frame refinement failed')
    } finally {
      setIsRefining(false)
    }
  }, [
    workingFrameUrl,
    currentFrameImageUrl,
    refineInstruction,
    objectReferences,
    frameEditCharacterReferences,
    selectedCharRefKeys,
    selectedPropIds,
    frameEditLocationStills,
    selectedLocationIds,
    cast,
    selectedLocation,
    connectedObjects,
    aspectRatio,
  ])

  const saveRefinedFrame = async () => {
    if (!editedFrameUrl || !onSaveEditedFrame || saving) return
    setSaving(true)
    onOpenChange(false)
    try {
      await onSaveEditedFrame(editedFrameUrl)
      onFlowDirectorApplied?.()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save refined frame')
    } finally {
      setSaving(false)
    }
  }

  const primaryRenderCtaLabel = hasPendingDirectionPreview
    ? saveAndGenerateLabel
    : safety && !savedSafety
      ? `Apply Safety & ${directGenerateLabel}`
      : physicalRealism && !savedPhysicalRealism
        ? `Apply Realism & ${directGenerateLabel}`
        : hasPendingChanges
          ? saveAndGenerateLabel
          : directGenerateLabel

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex w-[min(48rem,calc(100vw-2rem))] max-w-none min-w-0 max-h-[88vh] flex-col gap-0 overflow-hidden bg-slate-900 border-slate-700/90 p-0 text-slate-100">
        {/* ── Fixed Header & Mode Tabs ── */}
        <div className="shrink-0 space-y-3 border-b border-slate-800/90 bg-slate-900/95 px-5 pt-4 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-7">
            <DialogTitle className="flex min-w-0 items-center gap-2 break-words text-base font-semibold text-white">
              <Clapperboard className="h-4 w-4 shrink-0 text-teal-400" />
              Shot Director · Scene {sceneNumber} · Shot {beat.sequenceIndex + 1}
            </DialogTitle>
            <span className="rounded-full border border-teal-500/40 bg-teal-500/10 px-2.5 py-0.5 text-[10px] font-medium text-teal-200">
              {surfaceBadgeLabel}
            </span>
          </div>
          <DialogDescription className="min-w-0 break-words text-xs text-slate-400">
            {modeTab === 'refine'
              ? 'Make precise pixel-conditioned adjustments to the current rendered frame while preserving composition, framing, and pose — no slot-machine re-roll.'
              : modeTab === 'references'
                ? 'Connect or adjust cast, wardrobe, location, and prop continuity references for this shot.'
                : 'Adjust shot settings or preview an AI direction rewrite. Audio direction, still direction, and clip direction update with the save.'}
          </DialogDescription>

          <div
            role="tablist"
            aria-label="Shot Director mode"
            className="inline-flex w-fit flex-wrap items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-950/80 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={modeTab === 'direct'}
              onClick={() => setModeTab('direct')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                modeTab === 'direct'
                  ? 'bg-teal-600/90 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Clapperboard className="h-3.5 w-3.5" />
              Direct Shot
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modeTab === 'references'}
              onClick={() => setModeTab('references')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                modeTab === 'references'
                  ? 'bg-slate-700 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              References
              <span className="rounded-full bg-slate-950/70 px-1.5 py-0.5 text-[10px] leading-none tabular-nums text-slate-300">
                {connectedReferenceCount}
              </span>
            </button>
            {canRefineCurrentFrame && (
              <button
                type="button"
                role="tab"
                aria-selected={modeTab === 'refine'}
                onClick={() => setModeTab('refine')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  modeTab === 'refine'
                    ? 'bg-purple-600/90 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Wand2 className="h-3.5 w-3.5" />
                Refine Current Frame
              </button>
            )}
          </div>
        </div>

        {/* ── Scrollable Body ── */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-5 py-4 space-y-4">
          {modeTab === 'refine' && canRefineCurrentFrame ? (
            <div className="min-w-0 space-y-3">
              <div className="relative mx-auto w-full max-w-xl overflow-hidden rounded-lg border border-slate-700 bg-black aspect-video">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={
                    showOriginalCompare
                      ? (currentFrameImageUrl ?? '')
                      : (editedFrameUrl || workingFrameUrl || currentFrameImageUrl || '')
                  }
                  alt="Frame preview"
                  className="h-full w-full object-contain"
                />
                <span className="absolute left-2 top-2 rounded bg-black/70 px-2 py-0.5 text-[10px] font-medium text-slate-200">
                  {showOriginalCompare
                    ? 'Original Frame'
                    : editedFrameUrl
                      ? 'Refined Preview'
                      : 'Current Frame'}
                </span>
                {editedFrameUrl && (
                  <div className="absolute right-2 top-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowOriginalCompare((prev) => !prev)}
                      className="inline-flex items-center gap-1 rounded bg-black/75 px-2 py-1 text-[10px] font-medium text-white hover:bg-black/90"
                    >
                      <ArrowLeftRight className="h-3 w-3" />
                      {showOriginalCompare ? 'Show Refined' : 'Compare Original'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditedFrameUrl(null)
                        setWorkingFrameUrl(currentFrameImageUrl ?? '')
                        setShowOriginalCompare(false)
                      }}
                      className="inline-flex items-center gap-1 rounded bg-black/75 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-black/90"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset
                    </button>
                  </div>
                )}
                {isRefining && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70">
                    <Loader2 className="h-7 w-7 animate-spin text-purple-400" />
                    <span className="text-xs text-slate-200">
                      Applying surgical frame refinement…
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {refineChips.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    disabled={readOnly || busy}
                    onClick={() =>
                      setRefineInstruction((prev) => appendRefinementChip(prev, chip.text))
                    }
                    className="rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] text-slate-200 hover:border-purple-500/60 hover:bg-purple-950/30 disabled:opacity-50"
                  >
                    + {chip.label}
                  </button>
                ))}
              </div>

              {flowDirectorFix && !flowDirectorFix.applied && refineInstruction.trim() && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/35 bg-amber-950/25 px-2.5 py-1.5 text-[11px] text-amber-100">
                  <span>
                    Pre-populated from FlowDirector (Shot #{flowDirectorFix.shotNumber} · Score{' '}
                    {flowDirectorFix.score}/100)
                  </span>
                  <button
                    type="button"
                    onClick={() => setRefineInstruction('')}
                    className="text-[10px] font-medium text-amber-300 hover:text-amber-200 underline"
                  >
                    Clear
                  </button>
                </div>
              )}

              <label className="flex min-w-0 flex-col gap-1 text-xs">
                <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                  Surgical adjustment instruction (spoken or typed)
                </span>
                <DictationTextarea
                  value={refineInstruction}
                  onChange={setRefineInstruction}
                  rows={3}
                  disabled={readOnly || busy}
                  placeholder="e.g., Remove the extra coffee cup on the desk, or soften the rim light on her shoulder while keeping everything else identical."
                  className="min-w-0"
                />
              </label>
            </div>
          ) : modeTab === 'references' ? (
            <div className="min-w-0 space-y-4">
              <div className="min-w-0 space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Connected references ({connectedReferenceCount})
                  </p>
                  <span className="text-[10px] text-slate-500">
                    Changes bind immediately to this shot
                  </span>
                </div>
                <div className="flex min-w-0 flex-wrap gap-2">
                  {cast.map((character) => {
                    const wardrobes = character.wardrobes ?? []
                    const explicitWardrobeId = resolveExplicitWardrobeId(character)
                    const sceneDefaultWardrobe = resolveSceneDefaultWardrobe(character)
                    const activeWardrobe = resolveEffectiveWardrobe(character)
                    const thumbUrl = resolveCharacterThumbUrl(character)
                    return (
                      <span
                        key={character.id || character.name}
                        className="flex max-w-full flex-wrap items-center gap-2 rounded-md border border-slate-700 bg-slate-800/60 px-2 py-1 text-xs"
                      >
                        <StillMark imageUrl={thumbUrl} />
                        <span className="truncate font-medium text-slate-100">
                          {character.name}
                        </span>
                        {wardrobes.length > 0 && onSelectCharacterWardrobe && !readOnly ? (
                          <select
                            aria-label={`Wardrobe for ${character.name}`}
                            title={
                              activeWardrobe?.description
                                ? `${activeWardrobe.name}: ${activeWardrobe.description}`
                                : activeWardrobe?.name || `Select wardrobe for ${character.name}`
                            }
                            className="max-w-[200px] rounded border border-violet-500/40 bg-slate-950 px-1.5 py-0.5 text-[11px] text-violet-100 focus:border-violet-400 focus:outline-none"
                            value={explicitWardrobeId}
                            onChange={(event) => {
                              const nextWardrobeId = event.target.value || null
                              onSelectCharacterWardrobe(character, nextWardrobeId)
                            }}
                          >
                            <option value="">
                              {sceneDefaultWardrobe
                                ? `Scene default (${sceneDefaultWardrobe.name})`
                                : 'Scene default'}
                            </option>
                            {wardrobes.map((wardrobe) => (
                              <option key={wardrobe.id} value={wardrobe.id}>
                                {wardrobe.name}
                              </option>
                            ))}
                          </select>
                        ) : activeWardrobe?.name ? (
                          <span className="truncate rounded bg-violet-950/60 px-1.5 py-0.5 text-[10px] text-violet-200">
                            {activeWardrobe.name}
                          </span>
                        ) : null}
                      </span>
                    )
                  })}
                  {selectedLocation && (
                    <span className="flex max-w-full items-center gap-2 rounded-md border border-slate-700 bg-slate-800/60 px-2 py-1 text-xs">
                      <StillMark imageUrl={selectedLocation.imageUrl} />
                      <span className="truncate">
                        {selectedLocation.location || selectedLocation.name}
                      </span>
                    </span>
                  )}
                  {connectedObjects.map((object) => (
                    <span
                      key={object.id}
                      className="flex max-w-full items-center gap-2 rounded-md border border-teal-800/70 bg-slate-800/60 px-2 py-1 text-xs"
                    >
                      <StillMark imageUrl={object.imageUrl} />
                      <span className="truncate">{object.name}</span>
                    </span>
                  ))}
                  {connectedReferenceCount === 0 && (
                    <p className="text-xs text-slate-500">
                      No references connected to this shot yet.
                    </p>
                  )}
                </div>
              </div>

              <div className="min-w-0 space-y-2.5 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Reference library
                </p>
                <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
                  <input
                    className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-100 placeholder:text-slate-500"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search cast, wardrobes, locations, and props"
                    disabled={readOnly}
                  />
                  <select
                    className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-100"
                    value={scope === 'all' || scope === 'unassigned' ? scope : String(scope)}
                    onChange={(event) => {
                      const value = event.target.value
                      if (value === 'all' || value === 'unassigned') setScope(value)
                      else setScope(Number(value))
                    }}
                    disabled={readOnly}
                  >
                    <option value={String(sceneNumber)}>This scene</option>
                    <option value="all">All scenes</option>
                    {sceneOptions
                      .filter((option) => option.sceneNumber !== sceneNumber)
                      .map((option) => (
                        <option key={option.sceneNumber} value={option.sceneNumber}>
                          {option.label}
                        </option>
                      ))}
                    <option value="unassigned">Unassigned</option>
                  </select>
                </div>
                <div className="flex gap-1">
                  {([
                    ['cast', 'Cast'],
                    ['locations', 'Locations'],
                    ['objects', 'Props'],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        tab === id
                          ? 'bg-slate-700 text-white'
                          : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                      }`}
                      onClick={() => setTab(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="max-h-64 min-w-0 space-y-1.5 overflow-y-auto overflow-x-hidden rounded border border-slate-800 bg-slate-900/50 p-2.5">
                  {tab === 'cast' &&
                    (visibleCharacters.length === 0 ? (
                      <p className="text-xs text-slate-500">No cast members in this view.</p>
                    ) : (
                      visibleCharacters.map((character) => {
                        const checked = isCharacterConnected(character)
                        const wardrobes = character.wardrobes ?? []
                        const explicitWardrobeId = resolveExplicitWardrobeId(character)
                        const sceneDefaultWardrobe = resolveSceneDefaultWardrobe(character)
                        const activeWardrobe = resolveEffectiveWardrobe(character)
                        const thumbUrl = resolveCharacterThumbUrl(character)
                        return (
                          <div
                            key={character.id || character.name}
                            className="flex min-w-0 items-center gap-2 text-xs"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={readOnly || !onToggleCharacter}
                              onChange={(event) => {
                                const nextChecked = event.target.checked
                                onToggleCharacter?.(character, nextChecked)
                                setPreview((prev) => {
                                  if (!prev) return prev
                                  const baseCast = Array.isArray(prev.castInFrame)
                                    ? prev.castInFrame
                                    : cast.map((entry) => entry.name)
                                  const nextCast = nextChecked
                                    ? baseCast.some(
                                        (name) =>
                                          name.trim().toLowerCase() ===
                                          character.name.trim().toLowerCase()
                                      )
                                      ? baseCast
                                      : [...baseCast, character.name]
                                    : baseCast.filter(
                                        (name) =>
                                          name.trim().toLowerCase() !==
                                          character.name.trim().toLowerCase()
                                      )
                                  return { ...prev, castInFrame: nextCast }
                                })
                              }}
                            />
                            <StillMark imageUrl={thumbUrl} />
                            <div className="min-w-0 flex-1">
                              <span className="block truncate text-slate-100">
                                {character.name}
                              </span>
                              {(activeWardrobe?.description || character.defaultWardrobe) && (
                                <span className="block truncate text-[10px] text-slate-400">
                                  {activeWardrobe?.description || character.defaultWardrobe}
                                </span>
                              )}
                            </div>
                            {wardrobes.length > 0 && (
                              <select
                                aria-label={`Select wardrobe for ${character.name}`}
                                title={
                                  activeWardrobe?.description
                                    ? `${activeWardrobe.name}: ${activeWardrobe.description}`
                                    : `Select wardrobe for ${character.name}`
                                }
                                className="ml-auto max-w-[44%] shrink-0 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs text-slate-200"
                                value={checked ? explicitWardrobeId : ''}
                                disabled={readOnly || !onSelectCharacterWardrobe}
                                onChange={(event) => {
                                  const nextWardrobeId = event.target.value || null
                                  onSelectCharacterWardrobe?.(character, nextWardrobeId)
                                  if (nextWardrobeId && !checked) {
                                    setPreview((prev) => {
                                      if (!prev) return prev
                                      const baseCast = Array.isArray(prev.castInFrame)
                                        ? prev.castInFrame
                                        : cast.map((entry) => entry.name)
                                      if (
                                        baseCast.some(
                                          (name) =>
                                            name.trim().toLowerCase() ===
                                            character.name.trim().toLowerCase()
                                        )
                                      ) {
                                        return prev
                                      }
                                      return { ...prev, castInFrame: [...baseCast, character.name] }
                                    })
                                  }
                                }}
                              >
                                <option value="">
                                  {sceneDefaultWardrobe
                                    ? `Default (${sceneDefaultWardrobe.name})`
                                    : 'Scene default'}
                                </option>
                                {wardrobes.map((wardrobe) => (
                                  <option key={wardrobe.id} value={wardrobe.id}>
                                    {wardrobe.name}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        )
                      })
                    ))}
                  {tab === 'locations' &&
                    (visibleLocations.length === 0 ? (
                      <p className="text-xs text-slate-500">No locations in this view.</p>
                    ) : (
                      visibleLocations.map((location) => {
                        const selected = referenceSelection.locationRefId === location.id
                        const versionId = selected ? referenceSelection.locationVersionId ?? '' : ''
                        return (
                          <div key={location.id} className="flex min-w-0 items-center gap-2 text-xs">
                            <input
                              type="radio"
                              name={`beat-location-${beat.beatId}`}
                              checked={selected}
                              disabled={readOnly}
                              onChange={() => onSelectLocation(location.id, null)}
                            />
                            <StillMark imageUrl={location.imageUrl} />
                            <span className="min-w-0 truncate">
                              {location.location || location.name}
                            </span>
                            {(location.versions?.length ?? 0) > 0 && (
                              <select
                                className="ml-auto max-w-[40%] rounded border border-slate-700 bg-slate-950 px-1 py-0.5"
                                value={versionId}
                                disabled={readOnly}
                                onChange={(event) =>
                                  onSelectLocation(location.id, event.target.value || null)
                                }
                              >
                                <option value="">Base</option>
                                {location.versions?.map((version) => (
                                  <option key={version.id} value={version.id}>
                                    {version.name}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        )
                      })
                    ))}
                  {tab === 'objects' &&
                    (visibleObjects.length === 0 ? (
                      <p className="text-xs text-slate-500">No props in this view.</p>
                    ) : (
                      visibleObjects.map((object) => {
                        const checked = referenceSelection.objectRefIds.includes(object.id)
                        return (
                          <label key={object.id} className="flex min-w-0 items-center gap-2 text-xs">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={readOnly}
                              onChange={(event) => onToggleObject(object, event.target.checked)}
                            />
                            <StillMark imageUrl={object.imageUrl} />
                            <span className="min-w-0 truncate">{object.name}</span>
                          </label>
                        )
                      })
                    ))}
                  {tab === 'locations' && selectedLocation && (
                    <button
                      type="button"
                      className="text-[11px] text-slate-400 underline hover:text-slate-200"
                      disabled={readOnly}
                      onClick={() => onSelectLocation(null, null)}
                    >
                      Clear location
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* ── Card 1: Shot Settings (Duration, Realism, Safety, Continuity Summary) ── */}
              <div className="min-w-0 space-y-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Shot settings
                  </span>
                  {(hasUnsavedDurationChange || hasUnsavedToggleChange) && (
                    <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      Modified — save below
                    </span>
                  )}
                </div>

                {onChangeClipDuration && clipDurationOptions && clipDurationOptions.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800/90 bg-slate-900/70 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 text-indigo-400" />
                      <span className="text-xs font-medium text-slate-200">Clip duration</span>
                      {hasUnsavedDurationChange &&
                        clipDurationSeconds !== undefined &&
                        draftClipDuration !== undefined && (
                          <span className="text-[11px] tabular-nums text-indigo-300">
                            {clipDurationSeconds}s → {draftClipDuration}s
                          </span>
                        )}
                    </div>
                    <div
                      className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950/80 p-0.5"
                      role="group"
                      aria-label="Clip duration"
                    >
                      {clipDurationOptions.map((sec) => {
                        const active = effectiveClipDuration === sec
                        return (
                          <button
                            key={sec}
                            type="button"
                            disabled={readOnly || busy}
                            onClick={() => setDraftClipDuration(sec)}
                            className={`rounded px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                              active
                                ? 'bg-indigo-600 text-white shadow-sm'
                                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                            }`}
                          >
                            {sec}s
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <label
                          className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 transition-colors ${
                            physicalRealism
                              ? 'border-emerald-500/50 bg-emerald-950/30'
                              : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                          }`}
                        >
                          <Checkbox
                            className="mt-0.5"
                            checked={physicalRealism}
                            onCheckedChange={(checked) => setPhysicalRealism(checked === true)}
                            disabled={readOnly || busy}
                          />
                          <div className="min-w-0 space-y-0.5">
                            <span className="block text-xs font-medium text-slate-100">
                              {t('realismOption')}
                            </span>
                            <span className="block text-[11px] leading-snug text-slate-400">
                              {physicalRealism
                                ? t('realismHint')
                                : 'Ground weight, contact shadows, anatomy & camera physics.'}
                            </span>
                          </div>
                        </label>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-xs">
                        {t('realismOptionTooltip')}
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>

                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <label
                          className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 transition-colors ${
                            safety
                              ? 'border-amber-500/50 bg-amber-950/25'
                              : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                          }`}
                        >
                          <Checkbox
                            className="mt-0.5"
                            checked={safety}
                            onCheckedChange={(checked) => setSafety(checked === true)}
                            disabled={readOnly || busy}
                          />
                          <div className="min-w-0 space-y-0.5">
                            <span className="flex items-center gap-1 text-xs font-medium text-slate-100">
                              <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
                              {t('safetyOption')}
                            </span>
                            <span className="block text-[11px] leading-snug text-slate-400">
                              {safety
                                ? t('safetyHint')
                                : 'Soften sensitive phrasing to avoid content policy blocks.'}
                            </span>
                          </div>
                        </label>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-xs">
                        {t('safetyOptionTooltip')}
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>

                {/* Per-Shot Hybrid Engine Lane: Standard Omni 1.2 vs Kling 4.5 Action (30s) / Creative */}
                <div className="space-y-2 rounded-md border border-slate-800/90 bg-slate-900/60 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                      <Zap className="h-3.5 w-3.5 text-amber-400" />
                      Shot Engine Lane
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {productionLane === 'kling_action'
                        ? `Direct Kling 4.5 · ${klingTargetDuration}s · 720p default (promote to 1080p)`
                        : productionLane === 'kling_creative'
                          ? `Direct Kling 4.5 Creative · ${klingTargetDuration}s · bypasses Google safety filter`
                          : 'Google Omni 1.2 Flash (up to 15s)'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        {
                          id: 'standard_omni' as const,
                          label: 'Standard · Omni 1.2',
                          sub: 'Dialogue & drama (15s)',
                        },
                        {
                          id: 'kling_action' as const,
                          label: 'Action · Kling 4.5',
                          sub: '30s kinetic set-piece',
                        },
                        {
                          id: 'kling_creative' as const,
                          label: 'Creative · Kling 4.5',
                          sub: 'Combat / policy shots',
                        },
                      ] as const
                    ).map((laneOpt) => {
                      const active = productionLane === laneOpt.id
                      return (
                        <button
                          key={laneOpt.id}
                          type="button"
                          disabled={readOnly || busy}
                          onClick={() => {
                            setProductionLane(laneOpt.id)
                            if (laneOpt.id === 'kling_action') {
                              setSafety(false)
                              const nextDur =
                                klingTargetDuration >= 15
                                  ? klingTargetDuration
                                  : KLING_ACTION_DEFAULT_DURATION_SEC
                              setKlingTargetDuration(nextDur)
                              setDraftClipDuration(nextDur)
                            } else if (laneOpt.id === 'kling_creative') {
                              setSafety(false)
                              const nextDur =
                                klingTargetDuration >= 5 && klingTargetDuration <= 15
                                  ? klingTargetDuration
                                  : KLING_CREATIVE_DEFAULT_DURATION_SEC
                              setKlingTargetDuration(nextDur)
                              setDraftClipDuration(nextDur)
                            }
                          }}
                          className={`rounded border px-2 py-1.5 text-left transition-colors ${
                            active
                              ? laneOpt.id === 'kling_action'
                                ? 'border-amber-400/70 bg-amber-500/15 text-amber-100'
                                : laneOpt.id === 'kling_creative'
                                  ? 'border-teal-400/70 bg-teal-500/15 text-teal-100'
                                  : 'border-indigo-400/70 bg-indigo-500/15 text-indigo-100'
                              : 'border-slate-700/80 bg-slate-950/60 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <span className="block text-[11px] font-medium">{laneOpt.label}</span>
                          <span className="block text-[10px] text-slate-400">{laneOpt.sub}</span>
                        </button>
                      )
                    })}
                  </div>
                  {productionLane === 'kling_action' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2">
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] uppercase tracking-wide text-slate-400">
                          Duration:
                        </span>
                        {KLING_ACTION_DURATION_PRESETS.map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            disabled={readOnly || busy}
                            onClick={() => {
                              setKlingTargetDuration(sec)
                              setDraftClipDuration(sec)
                            }}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${
                              klingTargetDuration === sec
                                ? 'bg-amber-500/85 text-slate-950'
                                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                            }`}
                          >
                            {sec}s
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={readOnly || busy}
                        onClick={() => {
                          const scaffold = buildKlingActionChoreographyTemplate({
                            durationSeconds: klingTargetDuration,
                            subject: cast[0]?.name,
                            setting: selectedLocation?.location || selectedLocation?.name,
                            existingAction:
                              instruction.trim() ||
                              beat.beatDirection?.clipAction ||
                              beat.actionDescription,
                          })
                          setInstruction(scaffold)
                        }}
                        className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-500/20"
                      >
                        <Sparkles className="h-3 w-3" />
                        Structure {klingTargetDuration}s Action Choreography
                      </button>
                    </div>
                  )}
                </div>

                {/* Compact Continuity Reference Summary */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                      Connected:
                    </span>
                    {cast.map((character) => (
                      <span
                        key={character.id || character.name}
                        className="inline-flex max-w-[160px] items-center gap-1.5 rounded border border-slate-700/80 bg-slate-900/80 px-1.5 py-0.5 text-[11px] text-slate-200"
                      >
                        <StillMark imageUrl={resolveCharacterThumbUrl(character)} size="sm" />
                        <span className="truncate">{character.name}</span>
                      </span>
                    ))}
                    {selectedLocation && (
                      <span className="inline-flex max-w-[180px] items-center gap-1.5 rounded border border-slate-700/80 bg-slate-900/80 px-1.5 py-0.5 text-[11px] text-slate-200">
                        <StillMark imageUrl={selectedLocation.imageUrl} size="sm" />
                        <span className="truncate">
                          {selectedLocation.location || selectedLocation.name}
                        </span>
                      </span>
                    )}
                    {connectedObjects.map((object) => (
                      <span
                        key={object.id}
                        className="inline-flex max-w-[160px] items-center gap-1.5 rounded border border-teal-800/70 bg-slate-900/80 px-1.5 py-0.5 text-[11px] text-teal-100"
                      >
                        <StillMark imageUrl={object.imageUrl} size="sm" />
                        <span className="truncate">{object.name}</span>
                      </span>
                    ))}
                    {connectedReferenceCount === 0 && (
                      <span className="text-[11px] text-slate-500">None</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setModeTab('references')}
                    className="shrink-0 text-[11px] font-medium text-teal-300 hover:text-teal-200 hover:underline"
                  >
                    Edit references →
                  </button>
                </div>
              </div>

              {/* ── Card 2: AI Direction Revision (Optional) ── */}
              <div className="min-w-0 space-y-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Direction note &amp; AI rewrite (optional)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Skip if you only changed settings above
                  </span>
                </div>

                {flowDirectorFix && !flowDirectorFix.applied && instruction.trim() && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/35 bg-amber-950/25 px-2.5 py-1.5 text-[11px] text-amber-100">
                    <span>
                      Pre-populated from FlowDirector (Shot #{flowDirectorFix.shotNumber} · Score{' '}
                      {flowDirectorFix.score}/100) — click Preview direction or Optimize to generate
                      updated prompts.
                    </span>
                    <button
                      type="button"
                      onClick={() => setInstruction('')}
                      className="text-[10px] font-medium text-amber-300 hover:text-amber-200 underline"
                    >
                      Clear
                    </button>
                  </div>
                )}

                <DictationTextarea
                  value={instruction}
                  onChange={setInstruction}
                  rows={3}
                  disabled={readOnly || busy}
                  placeholder="Describe any change to framing, camera movement, blocking, or performance — or click Optimize for an AI rewrite."
                  className="min-w-0"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <label className="inline-flex w-fit cursor-pointer items-center gap-2 text-[11px] text-slate-400 hover:text-slate-200">
                          <Checkbox
                            checked={allowUnboundReferences}
                            onCheckedChange={(checked) =>
                              setAllowUnboundReferences(checked === true)
                            }
                            disabled={readOnly || busy}
                          />
                          Optimize beyond current continuity references
                        </label>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-xs">
                        By default, Shot Direction stays aligned with this shot&apos;s connected
                        Cast, Wardrobe, Location, and Props. Check this only when you intentionally
                        want the director to introduce new continuity references or state changes.
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 rounded-md border border-teal-700/80 bg-teal-950/40 px-3 py-1.5 text-xs font-medium text-teal-100 hover:bg-teal-900/50 disabled:opacity-45"
                      disabled={readOnly || busy || (!instruction.trim() && !safety && !physicalRealism)}
                      title={
                        !instruction.trim() && !safety && !physicalRealism
                          ? 'Write a direction note or enable an option above first'
                          : 'Generate a preview of the updated shot direction before saving'
                      }
                      onClick={() => void previewDirection()}
                    >
                      {previewing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                      {previewing ? 'Previewing…' : 'Preview direction'}
                    </button>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 rounded-md border border-amber-700/80 bg-amber-950/30 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-900/40 disabled:opacity-45"
                      disabled={readOnly || busy}
                      onClick={() => void optimizeDirection()}
                      title="Auto-generate an optimized direction preview for this shot without typing a note"
                    >
                      {optimizing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                      )}
                      {optimizing ? 'Optimizing…' : 'Optimize'}
                    </button>
                  </div>
                </div>

                {lines.length > 0 && (
                  <div className="min-w-0 space-y-2.5 rounded-md border border-teal-500/40 bg-slate-900/90 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-teal-300">
                        <Check className="h-3 w-3" />
                        {safety ? t('safetyPreview') : 'Direction preview ready — save below'}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPreview(null)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                      >
                        <X className="h-3 w-3" />
                        Discard
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
                      {lines.map((row) => (
                        <p
                          key={row.label}
                          className={`break-words text-xs leading-relaxed text-slate-200 ${
                            row.wide ? 'sm:col-span-2' : ''
                          }`}
                        >
                          <span className="font-medium text-slate-400">{row.label}: </span>
                          {row.value}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* ── Collapsible Compiled Prompts Drawer ── */}
              {(compiledStillPrompt?.trim() || compiledClipPrompt?.trim()) && (
                <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-950/40 px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => setShowCompiledPrompts((prev) => !prev)}
                    className="flex w-full items-center justify-between text-left text-[10px] font-semibold uppercase tracking-wide text-slate-400 hover:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1">
                      {showCompiledPrompts ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      Active compiled prompts (Still &amp; Clip)
                    </span>
                    <span className="text-[10px] font-normal normal-case text-slate-500">
                      Auto-derived from Shot Direction
                    </span>
                  </button>
                  {showCompiledPrompts && (
                    <div className="mt-2.5 space-y-2.5 border-t border-slate-800/80 pt-2.5">
                      {compiledStillPrompt?.trim() && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-semibold uppercase text-cyan-300">
                              Still Prompt
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard
                                  .writeText(compiledStillPrompt.trim())
                                  .then(() => toast.success('Still prompt copied'))
                              }}
                              className="inline-flex items-center gap-1 rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-slate-800"
                            >
                              <Copy className="h-2.5 w-2.5" />
                              Copy
                            </button>
                          </div>
                          <p className="text-xs leading-relaxed text-slate-300">
                            {compiledStillPrompt.trim()}
                          </p>
                        </div>
                      )}
                      {compiledClipPrompt?.trim() && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-semibold uppercase text-sky-300">
                              Clip Prompt
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard
                                  .writeText(compiledClipPrompt.trim())
                                  .then(() => toast.success('Clip prompt copied'))
                              }}
                              className="inline-flex items-center gap-1 rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-slate-800"
                            >
                              <Copy className="h-2.5 w-2.5" />
                              Copy
                            </button>
                          </div>
                          <p className="text-xs leading-relaxed text-slate-300">
                            {compiledClipPrompt.trim()}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* ── Sticky Bottom Action Bar ── */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-slate-950/95 px-5 py-3">
          {modeTab === 'refine' && canRefineCurrentFrame ? (
            <>
              <span className="text-xs text-slate-400">
                {editedFrameUrl
                  ? 'Refined frame preview ready to save'
                  : 'Apply a pixel-level adjustment, then save to keep it'}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onOpenChange(false)}
                  className="rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={readOnly || busy || !refineInstruction.trim()}
                  onClick={() => void runFrameRefinement()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-purple-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-purple-500 disabled:opacity-50"
                >
                  {isRefining ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  {editedFrameUrl ? 'Refine Further' : 'Apply Refinement'}
                </button>
                {editedFrameUrl && (
                  <button
                    type="button"
                    disabled={readOnly || busy}
                    onClick={() => void saveRefinedFrame()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Save Refined Frame
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="min-w-0 flex-1">
                {pendingChangeSummary.length > 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                    <span className="truncate">
                      Ready to save: {pendingChangeSummary.join(' · ')}
                    </span>
                  </span>
                ) : instruction.trim() ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-amber-300">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                    Click Preview direction to turn your note into a direction update
                  </span>
                ) : (
                  <span className="text-xs text-slate-500">No unsaved changes</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onOpenChange(false)}
                  className="rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-50"
                >
                  {hasPendingChanges ? 'Cancel' : 'Close'}
                </button>
                {hasPendingDirectionPreview ? (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-md bg-teal-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-500 disabled:opacity-50"
                    disabled={readOnly || busy}
                    onClick={() => void saveDirection(false)}
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    {saving ? 'Updating prompts…' : 'Save direction'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-md bg-teal-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-500 disabled:opacity-40"
                    disabled={readOnly || busy || !hasPendingChanges}
                    onClick={() => void saveSettingsOrDirection(false)}
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    {saving ? 'Saving…' : 'Save changes'}
                  </button>
                )}
                {onSaveAndGenerate && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                    disabled={readOnly || busy}
                    title="Save any pending settings and immediately generate using this shot's connected references"
                    onClick={() => void saveSettingsOrDirection(true)}
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3 w-3 fill-current" />
                    )}
                    {primaryRenderCtaLabel}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
