/**
 * DirectorDialog - Video Generation Configuration Modal
 * 
 * Part of the Director's Console "Pre-Flight" workflow.
 * Allows users to review and edit auto-drafted generation settings
 * before batch rendering.
 * 
 * Features:
 * - 3-tab interface: Text-to-Video | Image-to-Video | Extend | Reference
 * - Visual preview area showing start frame for I2V mode
 * - Prompt editing with contextual tips
 * - Advanced settings accordion (aspect ratio, resolution, negative prompts)
 * 
 * @see /SCENEFLOW_AI_DESIGN_DOCUMENT.md for architecture decisions
 */

'use client'

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useTranslations } from 'next-intl'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/Button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Slider } from '@/components/ui/slider'
import { Input } from '@/components/ui/Input'
import { 
  CheckCircle, 
  Info,
  Wand2,
  ImageIcon,
  FastForward,
  Type,
  AlertCircle,
  Play,
  Sparkles,
  Loader2,
  Undo2,
  Send,
  Users,
  X,
  Plus,
  Library,
  MapPin,
  Box,
  Shirt,
  Copy,
  UserCheck,
  Clapperboard,
} from 'lucide-react'
import type { I2VPromptMode } from '@/lib/vision/ftvPromptNormalize'
import type { 
  SceneSegment, 
  VideoGenerationMethod, 
  VideoGenerationConfig 
} from './types'
import { useSegmentConfig, type SegmentGuideContext, segmentHasBatchGuideDialogue } from '@/hooks/useSegmentConfig'
import { GuidePromptEditor, type SceneAudioData } from './GuidePromptEditor'
import {
  buildDefaultBatchGuidePrompt,
  type GuideCharacterDemographic,
} from '@/lib/scene/segmentGuidePrompt'
import { DirectionDialog } from './DirectionDialog'
import { cn } from '@/lib/utils'
import { ImageEditModal } from '@/components/vision/ImageEditModal'
import { shouldInitializeDirectorDialogState } from '@/lib/vision/directorDialogState'
import {
  generateFTVMotionPrompt,
  resolveEffectiveStartFrameUrl,
  resolveF2VFrameUrls,
  resolveInitialTakeReferenceImages,
  resolveSegmentFrameUrls,
} from '@/lib/vision/segmentConfigBuilder'
import {
  applySpokenDurationMargin,
  estimateSpokenDurationSeconds,
} from '@/lib/scene/dialogueSegmentSplit'
import {
  planKlingLongTake,
  shouldUseKlingLongTake,
} from '@/lib/kling/longTakePlanner'
import { KLING_SINGLE_CLIP_MAX_SEC } from '@/lib/kling/types'
import { MAX_VERTEX_GEMINI_REFERENCE_IMAGES } from '@/lib/vision/referenceLimits'
import {
  omniVideoReferencePriorityRank,
  prioritizeAndCapOmniVideoReferences,
} from '@/lib/video/normalizeReferenceImages'
import {
  formatConsistentWardrobeDescription,
  resolveWardrobeForCharacter,
  wardrobesForScene,
} from '@/lib/character/characterReferenceAssembly'
import { buildIdentityTraitsClause } from '@/lib/imagen/identityTraitsClause'
import { resolveSegmentVideoReferences } from '@/lib/vision/resolveBeatVideoReferences'
import type { BlueprintAspectRatio } from '@/lib/treatment/blueprintFoundation'
import { toVideoAspectRatio } from '@/lib/vision/artStyle'
import { toast } from 'sonner'
import {
  SCENEFLOW_ENGINE_ID,
  SCENEFLOW_QUALITY_TIERS,
  ALTERNATIVE_ENGINES,
  SCENEFLOW_DEFAULT_MODEL,
  resolveEngineConfig,
  inferEngineSelectionFromConfig,
  snapDurationForEngine,
  isAggregatorEngine,
  alternativeEngineUnavailableMessage,
  type SceneFlowQualityTierId,
  type VideoEngineId,
} from './videoEngineOptions'
import {
  resolveVideoGeneration,
  type VideoGenerationMode,
  type VideoGenerationQuality,
  type VideoSourceMethod,
} from '@/lib/video/videoGenerationPolicy'
import { VideoSourceMethodToggle } from '@/components/vision/StoryboardGenerationModeToggle'
import { resolveShotClipRoute } from '@/lib/video/resolveShotClipRoute'
import { compileBeatVideoPromptFromDirection } from '@/lib/scene/beatVideoPromptCompiler'
import { compileFtvTransitionPrompt } from '@/lib/vision/ftvPromptNormalize'
import { getSceneBeats, isBeatExcluded } from '@/lib/script/beatMigration'
import { buildSceneStateLedger } from '@/lib/scene/sceneStateLedger'
import { parsePersistedMusicCues, resolveBeatMusicCue } from '@/lib/script/sceneMusicCues'
import type { DetailedSceneDirection } from '@/types/scene-direction'

type AggregatorDisabledReason =
  | 'ok'
  | 'no_api_key'
  | 'explicitly_disabled'
  | 'fetch_failed'

interface AggregatorDiagnosticsState {
  enabled: boolean
  disabledReason: AggregatorDisabledReason
  hasApiKey?: boolean
  vendor?: string
  vercelEnv?: string
}

const VEO_DURATION_OPTIONS = [4, 6, 8, 10, 12, 15] as const
const KLING_DURATION_OPTIONS = [3, 5, 7, 10, 12, 15] as const

const KLING_SINGLE_PRESETS = [
  'jelly_press', 'jelly_slice', 'squish', 'expansion', 'yearbook', 'instant_film', 'pixelpixel',
] as const

const KLING_DUAL_PRESETS = ['hug', 'kiss', 'heart_gesture'] as const

function aggregatorStatusMessage(diagnostics: AggregatorDiagnosticsState | null): string | null {
  if (!diagnostics || diagnostics.enabled) return null
  return alternativeEngineUnavailableMessage(diagnostics.disabledReason)
}

type DirectorReferenceType = 'scene' | 'character' | 'object' | 'location' | 'wardrobe'

interface DirectorLibraryReference {
  id: string
  type: DirectorReferenceType
  name: string
  imageUrl: string
  description?: string
  role?: string
  refRole?: string
  characterName?: string
  propName?: string
  locationName?: string
  wardrobeDescription?: string
  identityTraits?: string
}

interface DirectorReferenceEntry {
  url: string
  name: string
  type: DirectorReferenceType
  role?: string
  refRole?: string
  characterName?: string
  propName?: string
  locationName?: string
  promptToken?: string
  subjectOrdinal?: number
  wardrobeDescription?: string
  identityTraits?: string
}

interface DirectorDialogProps {
  segment: SceneSegment
  sceneId: string
  sceneImageUrl?: string
  scene?: SceneAudioData
  isOpen: boolean
  onSaveConfig: (config: VideoGenerationConfig) => void
  onGenerate?: (segmentId: string, config: VideoGenerationConfig) => void
  onClose: () => void
  /** Persist keyframe after AI edit (same as vision handleEditFrame) */
  onSaveEditedKeyframe?: (
    sceneId: string,
    segmentId: string,
    frameType: 'start' | 'end',
    newFrameUrl: string
  ) => void
  /** Character demographics for guide / batch voice anchoring */
  guideCharacters?: GuideCharacterDemographic[]
  /** When true, video prompt is read-only (beat-first: edit script or Pre-Vis instead) */
  readOnlyPrompts?: boolean
  /** Object/prop references for keyframe AI edit modal and REF library */
  objectReferences?: Array<{ id: string; name: string; imageUrl?: string; description?: string }>
  /** Character references for optional identity preservation during keyframe edit and REF library */
  characterReferences?: Array<{
    id?: string
    name: string
    type?: string
    referenceImage?: string
    description?: string
    appearanceDescription?: string
    visionDescription?: string
    height?: string
    gender?: string
    hairStyle?: string
    hairColor?: string
    defaultWardrobe?: string
    wardrobeAccessories?: string
    veoVoiceCue?: string
    wardrobes?: Array<{
      id: string
      name: string
      description?: string
      accessories?: string
      appearanceNotes?: string
      sceneNumbers?: number[]
      isDefault?: boolean
      needsImageRegen?: boolean
      headshotUrl?: string
      fullBodyUrl?: string
      previewImageUrl?: string
      combinedCharacterRefUrl?: string
    }>
  }>
  /** Scene references for REF library */
  sceneReferences?: Array<{ id: string; name: string; imageUrl?: string; description?: string }>
  /** Location references for REF library */
  locationReferences?: Array<{
    id: string
    location: string
    locationDisplay: string
    imageUrl: string
    description?: string
  }>
  /** Locked project aspect ratio from Blueprint */
  projectAspectRatio?: BlueprintAspectRatio
  sceneIndex?: number
  filmTitle?: string
  /** Saved queue config (preserves videoProvider across dialog re-opens). */
  savedConfig?: VideoGenerationConfig
  projectId?: string
  /** Initial Take surface. Saved Kling/aggregator configs still open Creative. */
  variant?: 'standard' | 'creative'
  /** Session default from the Footage toolbar. Seeds Take when provided. */
  videoGenerationQuality?: VideoGenerationQuality
  videoGenerationMode?: VideoGenerationMode
  videoSourceMethod?: VideoSourceMethod
  /** Retry this shot's start still using the Frames tab Standard | Creative mode. */
  onRegenerateStill?: () => void
  /** Scroll the visual prompt into view when the dialog opens. */
  focusPrompt?: boolean
  /** Whether shot/clip prompts are currently being updated or saved. */
  isUpdatingPrompts?: boolean
}

// Map internal mode names to VideoGenerationMethod
const modeToMethod: Record<string, VideoGenerationMethod> = {
  'TEXT_TO_VIDEO': 'T2V',
  'IMAGE_TO_VIDEO': 'I2V',
  'FRAME_TO_VIDEO': 'FTV',
  'EXTEND': 'EXT',
  'REFERENCE_IMAGES': 'REF',
}

const methodToMode: Record<VideoGenerationMethod, string> = {
  'T2V': 'TEXT_TO_VIDEO',
  'I2V': 'IMAGE_TO_VIDEO',
  'FTV': 'FRAME_TO_VIDEO',
  'EXT': 'EXTEND',
  'REF': 'REFERENCE_IMAGES',
  'CIN': 'CINEMATIC',
}

/** Map generation method to UI tab (FTV coerced to I2V on active production path). */
function uiModeForMethod(method: VideoGenerationMethod): string {
  return methodToMode[method] ?? 'TEXT_TO_VIDEO'
}

function configRefsToDialogEntries(
  refs: VideoGenerationConfig['referenceImages']
): DirectorReferenceEntry[] {
  if (!Array.isArray(refs) || refs.length === 0) return []
  return refs.flatMap((entry, index): DirectorReferenceEntry[] => {
    if (typeof entry === 'string') {
      const trimmed = entry.trim()
      return trimmed
        ? [{ url: trimmed, name: `Reference ${index + 1}`, type: 'character' }]
        : []
    }
    const url = entry?.url?.trim()
    if (!url) return []
    const role = entry.role
    const type: DirectorReferenceType =
      role === 'location'
        ? 'location'
        : role?.startsWith('prop-') || Boolean(entry.propName)
          ? 'object'
          : entry.refRole === 'wardrobe' || (role === 'wardrobe' && entry.refRole !== 'wardrobe-diptych')
            ? 'wardrobe'
            : entry.type === 'style'
              ? 'location'
              : 'character'
    return [
      {
        url,
        name: entry.name || entry.characterName || entry.propName || entry.locationName || `Reference ${index + 1}`,
        type,
        role: entry.role,
        refRole: entry.refRole,
        characterName: entry.characterName,
        propName: entry.propName,
        locationName: entry.locationName,
        promptToken: entry.promptToken,
        subjectOrdinal: entry.subjectOrdinal,
        wardrobeDescription: entry.wardrobeDescription,
        identityTraits: entry.identityTraits,
      },
    ]
  })
}

function refsToConfig(entries: DirectorReferenceEntry[]): NonNullable<VideoGenerationConfig['referenceImages']> {
  const mapped = entries.map((e) => {
    const refType: 'style' | 'character' =
      e.type === 'location' || e.type === 'object' || e.type === 'scene' ? 'style' : 'character'
    return {
      url: e.url,
      type: refType,
      name: e.name,
      role: e.role,
      refRole: e.refRole,
      characterName: e.characterName,
      propName: e.propName,
      locationName: e.locationName,
      promptToken: e.promptToken,
      subjectOrdinal: e.subjectOrdinal,
      wardrobeDescription: e.wardrobeDescription,
      identityTraits: e.identityTraits,
    }
  })
  return (prioritizeAndCapOmniVideoReferences(mapped) ?? mapped) as NonNullable<
    VideoGenerationConfig['referenceImages']
  >
}

export const DirectorDialog: React.FC<DirectorDialogProps> = ({ 
  segment, 
  sceneId,
  sceneImageUrl,
  scene,
  isOpen, 
  onSaveConfig,
  onGenerate,
  onClose,
  onSaveEditedKeyframe,
  guideCharacters = [],
  readOnlyPrompts = false,
  objectReferences = [],
  characterReferences = [],
  sceneReferences = [],
  locationReferences = [],
  projectAspectRatio = '16:9',
  sceneIndex,
  filmTitle,
  savedConfig,
  projectId,
  variant = 'standard',
  videoGenerationQuality,
  videoGenerationMode,
  videoSourceMethod,
  onRegenerateStill,
  focusPrompt = false,
  isUpdatingPrompts = false,
}) => {
  const t = useTranslations('production.direction.director')
  const tp = useTranslations('production.direction.stillPolicy')
  const tc = useTranslations('common.actions')

  const segmentGuideContext = useMemo<SegmentGuideContext | undefined>(() => {
    if (!scene) return undefined
    return {
      scene,
      characters: guideCharacters,
      sceneIndex,
      filmTitle,
      projectCharacters: characterReferences,
      locationReferences,
      objectReferences,
      fullScene: scene as unknown as Record<string, unknown>,
    }
  }, [scene, guideCharacters, sceneIndex, filmTitle, characterReferences, locationReferences, objectReferences])

  const lockedVideoAspect = toVideoAspectRatio(projectAspectRatio)

  useEffect(() => {
    if (!isOpen || !focusPrompt) return
    const timer = window.setTimeout(() => {
      const el = document.getElementById('director-dialog-visual-prompt')
      el?.scrollIntoView({ block: 'center' })
      if (el instanceof HTMLTextAreaElement) el.focus()
    }, 50)
    return () => window.clearTimeout(timer)
  }, [isOpen, focusPrompt, segment.segmentId])

  // Get auto-drafted config (includes batch guidePrompt when dialogue is assigned)
  const { config: autoConfig, methodLabel, methodReason } = useSegmentConfig(
    segment,
    sceneImageUrl,
    segmentGuideContext,
    projectAspectRatio
  )

  const batchGuideSeed = useMemo(
    () =>
      scene && segmentHasBatchGuideDialogue(segment)
        ? buildDefaultBatchGuidePrompt(segment, scene, guideCharacters)
        : '',
    [scene, segment, guideCharacters]
  )
  
  // Local state initialized with auto-drafted values
  const [mode, setMode] = useState<string>(methodToMode[autoConfig.mode])
  const [prompt, setPrompt] = useState(autoConfig.prompt)
  const [motionPrompt, setMotionPrompt] = useState(autoConfig.motionPrompt)
  const [visualPrompt, setVisualPrompt] = useState(autoConfig.visualPrompt)
  const [negativePrompt, setNegativePrompt] = useState(autoConfig.negativePrompt)
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>(lockedVideoAspect)
  const [resolution, setResolution] = useState<'360p' | '720p' | '1080p' | '4k'>('720p')
  const [duration, setDuration] = useState(autoConfig.duration)
  const [frameRate, setFrameRate] = useState<24 | 30>(autoConfig.frameRate ?? 24)
  const [thinkingLevel, setThinkingLevel] = useState<
    'minimal' | 'low' | 'medium' | 'high'
  >(autoConfig.thinkingLevel ?? 'low')
  const [omniMultiShotEnabled, setOmniMultiShotEnabled] = useState(
    autoConfig.omniMultiShot ?? false
  )
  const [optimizedSettingsReason, setOptimizedSettingsReason] = useState(
    autoConfig.optimizedSettingsReason ?? ''
  )
  const [settingsUserEdited, setSettingsUserEdited] = useState(false)
  const [guidePrompt, setGuidePrompt] = useState('')

  // Full API prompt preview / override
  const [apiPromptPreview, setApiPromptPreview] = useState('')
  const [apiPromptPreviewLoading, setApiPromptPreviewLoading] = useState(false)
  const [useCustomApiPrompt, setUseCustomApiPrompt] = useState(false)
  const [apiPromptOverride, setApiPromptOverride] = useState('')
  const [selectedEngine, setSelectedEngine] = useState<VideoEngineId>(SCENEFLOW_ENGINE_ID)
  const [qualityTierId, setQualityTierId] = useState<SceneFlowQualityTierId>('cinematic')
  const [cfgScale, setCfgScale] = useState(0.5)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [watermarkEnabled, setWatermarkEnabled] = useState(false)
  const [multiShot, setMultiShot] = useState(false)
  const [shotType, setShotType] = useState<'customize' | 'intelligence'>('customize')
  const [multiPromptRows, setMultiPromptRows] = useState<
    Array<{ index: number; prompt: string; duration: string }>
  >([])
  const [selectedPreset, setSelectedPreset] = useState<string | undefined>()
  const [takeMode, setTakeMode] = useState<'standard' | 'creative'>(variant)
  const [useBeatFrameAsStart, setUseBeatFrameAsStart] = useState(false)
  const [i2vPromptMode, setI2vPromptMode] = useState<I2VPromptMode>(
    savedConfig?.i2vPromptMode ?? autoConfig.i2vPromptMode ?? 'directed'
  )
  const [aggregatorEnabled, setAggregatorEnabled] = useState(false)
  const [aggregatorDiagnostics, setAggregatorDiagnostics] =
    useState<AggregatorDiagnosticsState | null>(null)
  const [routeProbeLoading, setRouteProbeLoading] = useState(false)
  
  // Intelligent prompt modification state
  const [promptInstruction, setPromptInstruction] = useState('')
  const [isModifyingPrompt, setIsModifyingPrompt] = useState(false)
  const [isOptimizingForMode, setIsOptimizingForMode] = useState(false)
  const [promptHistory, setPromptHistory] = useState<string[]>([])  // For undo support
  const promptUserEditedInDialogRef = useRef(false)
  
  // Reference images state (Omni REF — up to 8 labeled references)
  const [referenceImages, setReferenceImages] = useState<DirectorReferenceEntry[]>([])
  const [refsUserEdited, setRefsUserEdited] = useState(false)

  const autoResolvedRefs = useMemo(() => {
    if (!scene) {
      return { entries: [] as DirectorReferenceEntry[], warnings: [] as string[] }
    }
    const resolved = resolveSegmentVideoReferences(segment, scene as unknown as Record<string, unknown>, {
      sceneIndex,
      projectCharacters: characterReferences,
      locationReferences,
      objectReferences,
      filmTitle,
    })
    const entries: DirectorReferenceEntry[] = resolved.labeledRefs.map((ref) => ({
      url: ref.url,
      name: ref.name,
      type:
        ref.role === 'location'
          ? 'location'
          : ref.role?.startsWith('prop-')
            ? 'object'
            : ref.role === 'wardrobe' && ref.refRole !== 'wardrobe-diptych'
              ? 'wardrobe'
              : 'character',
      role: ref.role,
      refRole: ref.refRole,
      characterName: ref.characterName,
      propName: ref.propName,
      locationName: ref.locationName,
      promptToken: ref.promptToken,
      subjectOrdinal: ref.subjectOrdinal,
      wardrobeDescription: ref.wardrobeDescription,
      identityTraits: ref.identityTraits,
    }))
    return { entries, warnings: resolved.warnings }
  }, [scene, segment, sceneIndex, characterReferences, locationReferences, objectReferences, filmTitle])

  const combinedReferenceLibrary = useMemo((): DirectorLibraryReference[] => {
    const library: DirectorLibraryReference[] = []
    const sceneRecord = (scene as unknown as Record<string, unknown> | undefined) ?? null

    // Priority order: Character -> Wardrobe -> Location -> Scene -> Props
    characterReferences.forEach(char => {
      const resolvedWardrobe = resolveWardrobeForCharacter(
        char as unknown as Record<string, unknown>,
        sceneRecord,
        undefined,
        sceneIndex
      ) as {
        id?: string
        name?: string
        description?: string
        accessories?: string
        appearanceNotes?: string
        combinedCharacterRefUrl?: string
      } | null
      const wardrobeSummary = formatConsistentWardrobeDescription(resolvedWardrobe, {
        defaultWardrobe: char.defaultWardrobe,
        wardrobeAccessories: char.wardrobeAccessories,
      })
      const identityTraits = buildIdentityTraitsClause({
        visionDescription: char.visionDescription,
        appearanceDescription: char.appearanceDescription || char.description,
        hairStyle: char.hairStyle,
        hairColor: char.hairColor,
        gender: char.gender,
        omitHeight: true,
      })

      if (resolvedWardrobe?.combinedCharacterRefUrl?.trim()) {
        library.push({
          id: `char-pip-${char.name}-${resolvedWardrobe.id ?? 'scene'}`,
          type: 'character',
          name: `${char.name} — ${resolvedWardrobe.name ?? 'Scene Wardrobe'} (PiP)`,
          imageUrl: resolvedWardrobe.combinedCharacterRefUrl.trim(),
          description: wardrobeSummary || char.description,
          role: 'identity',
          refRole: 'wardrobe-diptych',
          characterName: char.name,
          wardrobeDescription: wardrobeSummary,
          identityTraits,
        })
      }
      if (char.referenceImage) {
        library.push({
          id: `char-${char.name}`,
          type: 'character',
          name: char.name,
          imageUrl: char.referenceImage,
          description: char.description,
          role: 'identity',
          refRole: 'identity',
          characterName: char.name,
          wardrobeDescription: wardrobeSummary,
          identityTraits,
        })
      }
      wardrobesForScene(char, sceneIndex).forEach(wardrobe => {
        const wardrobeWithPreview = wardrobe as {
          fullBodyUrl?: string
          headshotUrl?: string
          previewImageUrl?: string
          name?: string
          description?: string
          accessories?: string
          appearanceNotes?: string
        }
        const imageUrl =
          wardrobeWithPreview.fullBodyUrl ??
          wardrobeWithPreview.headshotUrl ??
          wardrobeWithPreview.previewImageUrl
        if (!imageUrl) return
        library.push({
          id: `wardrobe-${char.name}-${wardrobe.id}`,
          type: 'wardrobe',
          name: `${char.name} — ${wardrobeWithPreview.name ?? wardrobe.id}`,
          imageUrl,
          role: 'wardrobe',
          refRole: 'wardrobe',
          characterName: char.name,
          wardrobeDescription: formatConsistentWardrobeDescription(wardrobeWithPreview, {
            defaultWardrobe: char.defaultWardrobe,
            wardrobeAccessories: char.wardrobeAccessories,
          }),
          identityTraits,
        })
      })
    })

    locationReferences.forEach(ref => {
      if (ref.imageUrl) {
        const locName = ref.locationDisplay || ref.location
        library.push({
          id: ref.id,
          type: 'location',
          name: locName,
          imageUrl: ref.imageUrl,
          description: ref.description,
          role: 'location',
          locationName: ref.location || locName,
        })
      }
    })

    sceneReferences.forEach(ref => {
      if (ref.imageUrl) {
        library.push({
          id: ref.id,
          type: 'scene',
          name: ref.name,
          imageUrl: ref.imageUrl,
          description: ref.description,
          role: 'location',
          locationName: ref.name,
        })
      }
    })

    objectReferences.forEach(ref => {
      if (ref.imageUrl) {
        library.push({
          id: ref.id,
          type: 'object',
          name: ref.name,
          imageUrl: ref.imageUrl,
          description: ref.description,
          role: 'prop-important',
          propName: ref.name,
        })
      }
    })

    return library
  }, [scene, sceneReferences, characterReferences, objectReferences, locationReferences, sceneIndex])

  const isLibraryRefDisabled = useCallback(
    (ref: DirectorLibraryReference): boolean => {
      if (referenceImages.some((e) => e.url === ref.imageUrl)) return true
      if (referenceImages.length < MAX_VERTEX_GEMINI_REFERENCE_IMAGES) return false
      const incomingRank = omniVideoReferencePriorityRank(ref)
      const lowestExistingRank = referenceImages.reduce(
        (worst, entry) => Math.max(worst, omniVideoReferencePriorityRank(entry)),
        -1
      )
      return incomingRank >= lowestExistingRank
    },
    [referenceImages]
  )

  const handleSelectLibraryReference = useCallback((ref: DirectorLibraryReference) => {
    setRefsUserEdited(true)
    setReferenceImages(prev => {
      if (prev.some((p) => p.url === ref.imageUrl)) {
        return prev
      }
      const nextEntry: DirectorReferenceEntry = {
        url: ref.imageUrl,
        name: ref.name,
        type: ref.type,
        role: ref.role,
        refRole: ref.refRole,
        characterName: ref.characterName,
        propName: ref.propName,
        locationName: ref.locationName,
        wardrobeDescription: ref.wardrobeDescription,
        identityTraits: ref.identityTraits,
      }
      if (prev.length >= MAX_VERTEX_GEMINI_REFERENCE_IMAGES) {
        const incomingRank = omniVideoReferencePriorityRank(nextEntry)
        const worstRank = prev.reduce(
          (worst, entry) => Math.max(worst, omniVideoReferencePriorityRank(entry)),
          -1
        )
        if (incomingRank >= worstRank) return prev
      }
      const combined = [...prev, nextEntry].map((entry, idx) => ({
        entry,
        idx,
        rank: omniVideoReferencePriorityRank(entry),
      }))
      combined.sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.idx - b.idx))
      return combined
        .slice(0, MAX_VERTEX_GEMINI_REFERENCE_IMAGES)
        .map((item) => item.entry)
    })
    if (takeMode === 'standard') {
      setMode((current) => (current === 'EXTEND' ? current : 'REFERENCE_IMAGES'))
    }
  }, [takeMode])
  
  // Direction Dialog state
  const [isDirectionDialogOpen, setIsDirectionDialogOpen] = useState(false)
  
  // Force GuidePromptEditor remount on reset
  const [editorResetKey, setEditorResetKey] = useState(0)

  const [keyframeEdit, setKeyframeEdit] = useState<{ frameType: 'start' | 'end'; url: string } | null>(null)
  const wasOpenRef = useRef(false)
  const lastInitializedSegmentIdRef = useRef<string | null>(null)
  const lastInitializedStartFrameUrlRef = useRef<string | null>(null)
  const lastInitializedEndFrameUrlRef = useRef<string | null>(null)

  const engineSelection = useMemo(
    () =>
      selectedEngine === SCENEFLOW_ENGINE_ID
        ? ({ engineId: SCENEFLOW_ENGINE_ID, qualityTierId } as const)
        : ({ engineId: selectedEngine, qualityTierId } as const),
    [selectedEngine, qualityTierId]
  )

  const resolvedEngine = useMemo(
    () => resolveEngineConfig(engineSelection),
    [engineSelection]
  )

  const { videoProvider, videoModel, qualityTier } = resolvedEngine
  const isSceneFlowEngine = selectedEngine === SCENEFLOW_ENGINE_ID

  const effectiveStartFrameUrl = useMemo(
    () =>
      resolveEffectiveStartFrameUrl(
        segment,
        scene as Record<string, unknown> | undefined,
        sceneImageUrl
      ),
    [segment, scene, sceneImageUrl]
  )

  const effectiveEndFrameUrl = useMemo(() => {
    const sceneRecord = scene as Record<string, unknown> | undefined
    const f2v = resolveF2VFrameUrls(segment, sceneRecord)
    const segFrames = resolveSegmentFrameUrls(segment, sceneImageUrl, sceneRecord)
    const segEnd =
      segment.endFrameUrl?.trim() ||
      segment.references?.endFrameUrl?.trim() ||
      null
    const cleanSegEnd = segEnd && !/last[_-]?frame/i.test(segEnd) ? segEnd : null
    const candidate =
      f2v.endFrameUrl ||
      segFrames.endFrameUrl ||
      savedConfig?.endFrameUrl?.trim() ||
      cleanSegEnd ||
      null
    if (candidate && candidate !== effectiveStartFrameUrl) {
      return candidate
    }
    return null
  }, [segment, scene, sceneImageUrl, savedConfig?.endFrameUrl, effectiveStartFrameUrl])
  
  // Intelligent prompt modification handler
  const handleModifyPrompt = useCallback(async () => {
    if (!promptInstruction.trim()) return
    
    const currentPrompt = visualPrompt
    if (!currentPrompt) return
    
    setIsModifyingPrompt(true)
    
    // Save current prompt to history for undo
    setPromptHistory(prev => [...prev, currentPrompt])
    
    try {
      const response = await fetch('/api/prompt/modify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPrompt,
          instruction: promptInstruction,
          mode: modeToMethod[mode],
          context: {
            hasStartFrame: !!(segment.startFrameUrl || segment.references?.startFrameUrl),
            hasEndFrame: !!(segment.endFrameUrl || segment.references?.endFrameUrl),
          }
        }),
      })
      
      if (response.ok) {
        const data = await response.json()
        if (data.modifiedPrompt) {
          setVisualPrompt(data.modifiedPrompt)
          setPromptInstruction('')
        }
      } else {
        console.error('[DirectorDialog] Failed to modify prompt')
      }
    } catch (error) {
      console.error('[DirectorDialog] Error modifying prompt:', error)
    } finally {
      setIsModifyingPrompt(false)
    }
  }, [mode, motionPrompt, visualPrompt, promptInstruction, segment])
  
  // Undo prompt modification
  const handleUndoPrompt = useCallback(() => {
    if (promptHistory.length === 0) return
    
    const previousPrompt = promptHistory[promptHistory.length - 1]
    setPromptHistory(prev => prev.slice(0, -1))
    
    setVisualPrompt(previousPrompt)
  }, [promptHistory])
  
  // Optimize prompt for the currently selected mode
  const handleOptimizeForMode = useCallback(async () => {
    const currentPrompt = visualPrompt
    if (!currentPrompt?.trim()) return
    
    setIsOptimizingForMode(true)
    
    // Save current prompt to history for undo
    setPromptHistory(prev => [...prev, currentPrompt])
    
    // Mode-specific optimization instructions
    const modeInstructions: Record<string, string> = {
      'FRAME_TO_VIDEO': 'Rewrite this prompt specifically for Frame-to-Video (FTV) interpolation mode. Focus ONLY on describing smooth motion and transitions between the start and end keyframes. Remove any camera movements that would cause the video to deviate from matching the end frame (no zoom out, pan away, pull back). Add language that anchors to the end frame. Remove detailed scene descriptions - focus on MOTION only.',
      'IMAGE_TO_VIDEO': 'Rewrite this prompt for Image-to-Video (I2V) mode. The video will animate from a reference image. Describe how the static image should come to life - subtle movements, breathing, blinking, environmental motion. Maintain consistency with the starting image composition.',
      'TEXT_TO_VIDEO': 'Rewrite this prompt for Text-to-Video (T2V) mode. Describe the complete visual scene including composition, lighting, characters, environment, and action. Be specific about visual details since there is no reference image.',
      'EXTEND': 'Rewrite this prompt for video extension mode. Focus on describing the continuation of motion and action that would naturally follow from a previous video clip. Maintain visual continuity.',
    }
    
    const instruction = modeInstructions[mode] || modeInstructions['TEXT_TO_VIDEO']
    
    try {
      const response = await fetch('/api/prompt/modify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPrompt,
          instruction,
          mode: modeToMethod[mode],
          context: {
            hasStartFrame: !!(segment.startFrameUrl || segment.references?.startFrameUrl),
            hasEndFrame: !!(segment.endFrameUrl || segment.references?.endFrameUrl),
          }
        }),
      })
      
      if (response.ok) {
        const data = await response.json()
        if (data.modifiedPrompt) {
          setVisualPrompt(data.modifiedPrompt)
        }
      } else {
        console.error('[DirectorDialog] Failed to optimize prompt for mode')
        // Revert history since optimization failed
        setPromptHistory(prev => prev.slice(0, -1))
      }
    } catch (error) {
      console.error('[DirectorDialog] Error optimizing prompt:', error)
      // Revert history since optimization failed
      setPromptHistory(prev => prev.slice(0, -1))
    } finally {
      setIsOptimizingForMode(false)
    }
  }, [mode, motionPrompt, visualPrompt, segment])
  
  // Calculate dynamic Visual Fidelity based on currently selected mode
  const visualFidelity = useMemo(() => {
    const activePrompt = visualPrompt
    
    const baseScores: Record<string, number> = {
      'IMAGE_TO_VIDEO': 75,
      'EXTEND': 68,
      'TEXT_TO_VIDEO': 35,
    }
    
    let score = baseScores[mode] || 50
    
    // Prompt quality bonus (based on length and specificity)
    const wordCount = (activePrompt || '').split(/\s+/).filter(w => w).length
    if (wordCount >= 20 && wordCount <= 80) score += 4
    else if (wordCount >= 10) score += 2
    
    // Specific motion/visual terms improve fidelity
    const promptLower = (activePrompt || '').toLowerCase()
    if (promptLower.includes('camera')) score += 2
    if (promptLower.includes('slowly') || promptLower.includes('smoothly')) score += 1
    if (promptLower.includes('cinematic') || promptLower.includes('photorealistic')) score += 1
    
    if (mode === 'TEXT_TO_VIDEO' && (segment.startFrameUrl || segment.references?.startFrameUrl)) score += 10
    
    return Math.min(100, Math.max(10, Math.round(score)))
  }, [mode, segment, visualPrompt])
  
  useEffect(() => {
    setPrompt(visualPrompt)
  }, [visualPrompt])
  
  // Auto-optimize prompt when mode changes
  const handleModeChange = useCallback((newMode: string) => {
    setMode(newMode)
    // Trigger auto-optimization for the new mode (after state updates)
    setTimeout(() => {
      const currentPrompt = visualPrompt
      if (currentPrompt?.trim()) {
        handleOptimizeForModeWithValue(newMode, currentPrompt)
      }
    }, 0)
  }, [motionPrompt, visualPrompt])
  
  // Optimize prompt for a specific mode with a given prompt value
  const handleOptimizeForModeWithValue = useCallback(async (targetMode: string, currentPrompt: string) => {
    if (!currentPrompt?.trim()) return
    
    setIsOptimizingForMode(true)
    
    // Save current prompt to history for undo
    setPromptHistory(prev => [...prev, currentPrompt])
    
    // Mode-specific optimization instructions
    const modeInstructions: Record<string, string> = {
      'FRAME_TO_VIDEO': 'Rewrite this prompt specifically for Frame-to-Video (FTV) interpolation mode. Focus ONLY on describing smooth motion and transitions between the start and end keyframes. Remove any camera movements that would cause the video to deviate from matching the end frame (no zoom out, pan away, pull back). Add language that anchors to the end frame. Remove detailed scene descriptions - focus on MOTION only.',
      'IMAGE_TO_VIDEO': 'Rewrite this prompt for Image-to-Video (I2V) mode. The video will animate from a reference image. Describe how the static image should come to life - subtle movements, breathing, blinking, environmental motion. Maintain consistency with the starting image composition.',
      'TEXT_TO_VIDEO': 'Rewrite this prompt for Text-to-Video (T2V) mode. Describe the complete visual scene including composition, lighting, characters, environment, and action. Be specific about visual details since there is no reference image.',
      'EXTEND': 'Rewrite this prompt for video extension mode. Focus on describing the continuation of motion and action that would naturally follow from a previous video clip. Maintain visual continuity.',
    }
    
    const instruction = modeInstructions[targetMode] || modeInstructions['TEXT_TO_VIDEO']
    
    try {
      const response = await fetch('/api/prompt/modify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPrompt,
          instruction,
          mode: modeToMethod[targetMode],
          context: {
            hasStartFrame: !!(segment.startFrameUrl || segment.references?.startFrameUrl),
            hasEndFrame: !!(segment.endFrameUrl || segment.references?.endFrameUrl),
          }
        }),
      })
      
      if (response.ok) {
        const data = await response.json()
        if (data.modifiedPrompt) {
          setVisualPrompt(data.modifiedPrompt)
        }
      } else {
        console.error('[DirectorDialog] Failed to optimize prompt for mode')
        setPromptHistory(prev => prev.slice(0, -1))
      }
    } catch (error) {
      console.error('[DirectorDialog] Error optimizing prompt:', error)
      setPromptHistory(prev => prev.slice(0, -1))
    } finally {
      setIsOptimizingForMode(false)
    }
  }, [segment])
  
  const resolveDialogPromptForTargetMethod = useCallback(
    (targetMethod: 'reference' | 'frame', hasEndFrame: boolean): string => {
      const sceneRecord = (scene as unknown as Record<string, unknown> | undefined) ?? null
      if (sceneRecord && segment.beatId) {
        const allBeats = getSceneBeats(sceneRecord)
        const beatIndex = allBeats.findIndex((entry) => entry.beatId === segment.beatId)
        const beat = beatIndex >= 0 ? allBeats[beatIndex] : undefined
        if (beat) {
          const activeBeats = allBeats.filter((entry) => !isBeatExcluded(entry))
          const activeBeatIndex = activeBeats.findIndex((entry) => entry.beatId === beat.beatId)
          const stateLedger = buildSceneStateLedger(activeBeats)
          const musicCue =
            activeBeatIndex >= 0
              ? resolveBeatMusicCue(
                  parsePersistedMusicCues(sceneRecord.sceneMusicCues, activeBeats),
                  activeBeatIndex
                )
              : undefined
          const sceneDirection = ((sceneRecord.sceneDirection ??
            sceneRecord.detailedDirection ??
            null) || null) as DetailedSceneDirection | null
          const compiled = compileBeatVideoPromptFromDirection(beat, sceneDirection, {
            targetMethod,
            hasEndFrame,
            previousBeat:
              activeBeatIndex > 0
                ? activeBeats[activeBeatIndex - 1]
                : beatIndex > 0
                  ? allBeats[beatIndex - 1]
                  : undefined,
            sceneState: activeBeatIndex >= 0 ? stateLedger[activeBeatIndex] : undefined,
            ...(segment.dialoguePortion?.excerpt?.trim()
              ? { excerpt: segment.dialoguePortion.excerpt.trim() }
              : {}),
            continuesSameLine: (segment.dialoguePortion?.partIndex ?? 0) > 0,
            ...(musicCue ? { musicCue } : {}),
          }).prompt
          if (compiled?.trim()) return compiled.trim()
        }
      }
      if (targetMethod === 'frame') {
        if (hasEndFrame) return generateFTVMotionPrompt(segment)
        const narrowed = compileFtvTransitionPrompt(autoConfig.visualPrompt || autoConfig.prompt, {
          hasEndFrame: false,
        })
        return narrowed || autoConfig.visualPrompt || autoConfig.prompt
      }
      return autoConfig.visualPrompt || autoConfig.prompt
    },
    [scene, segment, autoConfig.visualPrompt, autoConfig.prompt]
  )

  const syncDialogPromptForTargetMethod = useCallback(
    (targetMethod: 'reference' | 'frame', hasEndFrame: boolean) => {
      if (promptUserEditedInDialogRef.current || segment.userEditedPrompt?.trim()) return
      const nextPrompt = resolveDialogPromptForTargetMethod(targetMethod, hasEndFrame)
      if (!nextPrompt?.trim()) return
      setVisualPrompt(nextPrompt)
      setMotionPrompt(nextPrompt)
      setPrompt(nextPrompt)
    },
    [resolveDialogPromptForTargetMethod, segment.userEditedPrompt]
  )

  const initializeDialogState = useCallback(() => {
    const isContinuation =
      segment.veoTimelineContinuation ||
      segment.generationMethod === 'EXT' ||
      segment.videoChain?.chainMethod === 'extension'
    const inferred = inferEngineSelectionFromConfig(savedConfig ?? autoConfig)
    // Declared before any read — using this after the const is TDZ in production
    // (minified `Cannot access 'l' before initialization` on Take).
    const nextTakeMode: 'standard' | 'creative' = videoGenerationMode
      ? videoGenerationMode
      : savedConfig?.videoProvider
        ? savedConfig.videoProvider === 'vertex'
          ? 'standard'
          : 'creative'
        : autoConfig.videoProvider === 'kling' || autoConfig.videoProvider === 'aggregator'
          ? 'creative'
          : variant
    const policy = resolveVideoGeneration({
      quality: videoGenerationQuality,
      mode: nextTakeMode,
      sourceMethod: videoSourceMethod,
    })
    const autoRoute =
      nextTakeMode === 'standard' && policy.sourceMethod === 'auto'
        ? resolveShotClipRoute({
            requestedSourceMethod: 'auto',
            mode: 'standard',
            quality: policy.quality,
            shotType: segment.shotType || segment.segmentDirection?.shotType,
            actionText: [segment.action, segment.actionPrompt, segment.segmentDirection?.talentAction]
              .filter(Boolean)
              .join(' '),
            dialogueText: segment.dialogueLines?.map((d) => d.line).join(' '),
            cameraMovement: segment.cameraMovement || segment.segmentDirection?.cameraMovement,
            isEstablishingShot: segment.isEstablishingShot,
            isContinuation,
            hasStartFrame: Boolean(effectiveStartFrameUrl || autoConfig.startFrameUrl),
            hasEndFrame: Boolean(effectiveEndFrameUrl),
            refCount: autoResolvedRefs.entries.length,
          })
        : null
    const preferFrameMode =
      nextTakeMode === 'creative' ||
      policy.sourceMethod === 'frame' ||
      autoRoute?.resolvedSourceMethod === 'frame' ||
      (videoSourceMethod == null &&
        (savedConfig?.mode === 'FTV' || savedConfig?.mode === 'I2V'))
    const initialMode = isContinuation
      ? 'EXTEND'
      : preferFrameMode
        ? effectiveEndFrameUrl
          ? 'FRAME_TO_VIDEO'
          : 'IMAGE_TO_VIDEO'
        : nextTakeMode === 'standard'
          ? 'REFERENCE_IMAGES'
          : uiModeForMethod(autoConfig.mode)

    promptUserEditedInDialogRef.current = false
    setMode(initialMode)
    const initialTarget: 'reference' | 'frame' =
      preferFrameMode && !isContinuation ? 'frame' : 'reference'
    const initialPrompt = segment.userEditedPrompt?.trim()
      ? segment.userEditedPrompt.trim()
      : resolveDialogPromptForTargetMethod(
          initialTarget,
          Boolean(initialTarget === 'frame' && effectiveEndFrameUrl)
        )
    setPrompt(initialPrompt)
    setMotionPrompt(initialPrompt)
    setVisualPrompt(initialPrompt)
    setNegativePrompt(autoConfig.negativePrompt)
    setAspectRatio(lockedVideoAspect)
    const normalizedResolution = (autoConfig.resolution || '720p').toLowerCase() as
      | '360p'
      | '720p'
      | '1080p'
      | '4k'
    const effectiveInitResolution = videoGenerationQuality
      ? policy.resolution
      : normalizedResolution === '4k'
        ? '4k'
        : (normalizedResolution as '360p' | '720p' | '1080p')
    setResolution(effectiveInitResolution)
    if (!settingsUserEdited) {
      setFrameRate(autoConfig.frameRate ?? 24)
      setThinkingLevel(autoConfig.thinkingLevel ?? 'low')
      setOmniMultiShotEnabled(autoConfig.omniMultiShot ?? false)
      const rawReason = autoConfig.optimizedSettingsReason ?? ''
      setOptimizedSettingsReason(
        rawReason ? rawReason.replace(/\b(?:360p|720p|1080p|4k)\b/i, effectiveInitResolution) : ''
      )
    }
    setTakeMode(nextTakeMode)
    if (nextTakeMode === 'standard') {
      setSelectedEngine('natural-dialogue')
      setQualityTierId(videoGenerationQuality === 'draft' ? 'standard' : 'cinematic')
    } else {
      setSelectedEngine(
        inferred.engineId === 'natural-dialogue' ? SCENEFLOW_ENGINE_ID : inferred.engineId
      )
      setQualityTierId(
        videoGenerationQuality
          ? videoGenerationQuality === 'draft'
            ? 'standard'
            : 'cinematic'
          : inferred.qualityTierId
      )
    }
    const rawDuration = isContinuation
      ? 10
      : initialMode === 'FRAME_TO_VIDEO' && nextTakeMode === 'standard'
        ? Math.min(autoConfig.duration || 10, 10)
        : autoConfig.duration
    const selection =
      nextTakeMode === 'standard'
        ? ({ engineId: 'natural-dialogue' } as const)
        : inferred.engineId === 'natural-dialogue' || inferred.engineId === SCENEFLOW_ENGINE_ID
          ? { engineId: SCENEFLOW_ENGINE_ID, qualityTierId: inferred.qualityTierId }
          : { engineId: inferred.engineId }
    setDuration(snapDurationForEngine(rawDuration, selection))
    setGuidePrompt(batchGuideSeed || autoConfig.guidePrompt || '')
    setRefsUserEdited(false)
    const initialRefs = configRefsToDialogEntries(
      resolveInitialTakeReferenceImages(refsToConfig(autoResolvedRefs.entries), savedConfig)
    )
    setReferenceImages(initialRefs.length > 0 ? initialRefs : autoResolvedRefs.entries)
    setKeyframeEdit(null)
    setUseCustomApiPrompt(autoConfig.useCustomApiPrompt ?? savedConfig?.useCustomApiPrompt ?? false)
    setApiPromptOverride(autoConfig.apiPromptOverride ?? savedConfig?.apiPromptOverride ?? '')
    setCfgScale(savedConfig?.cfgScale ?? autoConfig.cfgScale ?? 0.5)
    setSoundEnabled(savedConfig?.sound ?? autoConfig.sound ?? true)
    setWatermarkEnabled(savedConfig?.watermarkEnabled ?? autoConfig.watermarkEnabled ?? false)
    setMultiShot(savedConfig?.multiShot ?? autoConfig.multiShot ?? false)
    setShotType(savedConfig?.shotType ?? autoConfig.shotType ?? 'customize')
    setMultiPromptRows(
      (savedConfig?.multiPrompt ?? autoConfig.multiPrompt ?? []).map((row) => ({
        index: row.index,
        prompt: row.prompt,
        duration: String(row.duration),
      }))
    )
    setSelectedPreset(savedConfig?.preset ?? autoConfig.preset)
    const defaultPresenterLock =
      initialMode === 'IMAGE_TO_VIDEO' &&
      (autoConfig.i2vPromptMode === 'presenter_lock' ||
        /\b(close[- ]?up|\bcu\b|medium\s+close[- ]?up|\bmcu\b|headshot|host|presenter|podcast)\b/i.test(
          `${segment.shotType || ''} ${segment.action || ''} ${segment.generatedPrompt || ''}`
        ))
    setI2vPromptMode(
      savedConfig?.i2vPromptMode ??
        autoConfig.i2vPromptMode ??
        (defaultPresenterLock ? 'presenter_lock' : 'directed')
    )
    setUseBeatFrameAsStart(
      preferFrameMode ||
        (videoSourceMethod == null &&
          (savedConfig?.useBeatFrameAsStart ?? autoConfig.useBeatFrameAsStart ?? false))
    )
    setApiPromptPreview('')
  }, [
    autoConfig,
    savedConfig,
    lockedVideoAspect,
    batchGuideSeed,
    segment,
    autoResolvedRefs.entries,
    variant,
    settingsUserEdited,
    videoGenerationQuality,
    videoGenerationMode,
    videoSourceMethod,
    effectiveEndFrameUrl,
    resolveDialogPromptForTargetMethod,
  ])

  const resolveStandardEffectiveMethod = useCallback(
    (uiMode: string): VideoGenerationMethod => {
      const mapped = modeToMethod[uiMode]
      if (mapped === 'FTV') {
        return effectiveStartFrameUrl && effectiveEndFrameUrl ? 'FTV' : 'I2V'
      }
      if (mapped === 'I2V' && effectiveStartFrameUrl && effectiveEndFrameUrl) {
        return 'FTV'
      }
      if (
        takeMode === 'standard' &&
        uiMode === 'REFERENCE_IMAGES' &&
        referenceImages.length === 0
      ) {
        return useBeatFrameAsStart
          ? effectiveStartFrameUrl && effectiveEndFrameUrl
            ? 'FTV'
            : 'I2V'
          : 'T2V'
      }
      return mapped
    },
    [
      takeMode,
      referenceImages.length,
      useBeatFrameAsStart,
      effectiveStartFrameUrl,
      effectiveEndFrameUrl,
    ]
  )

  const markSettingsEdited = useCallback(() => {
    setSettingsUserEdited(true)
  }, [])

  const fetchApiPromptPreview = useCallback(async () => {
    const method = resolveStandardEffectiveMethod(mode)
    const attachStart =
      useBeatFrameAsStart || method === 'I2V' || method === 'FTV' || method === 'EXT'
    const startFrameUrl = attachStart ? effectiveStartFrameUrl || undefined : undefined
    const endFrameUrl =
      method === 'FTV' || method === 'I2V'
        ? effectiveEndFrameUrl || undefined
        : undefined
    const refPayload =
      method === 'REF'
        ? referenceImages.map((ref) => ({
            url: ref.url,
            type: (ref.type === 'character' || ref.type === 'wardrobe' ? 'character' : 'style') as
              | 'style'
              | 'character',
            name: ref.name,
            role: ref.role,
            refRole: ref.refRole,
            characterName: ref.characterName,
            propName: ref.propName,
            locationName: ref.locationName,
            promptToken: ref.promptToken,
            subjectOrdinal: ref.subjectOrdinal,
            wardrobeDescription: ref.wardrobeDescription,
            identityTraits: ref.identityTraits,
          }))
        : undefined

    const previewSpeakerVoiceCues: Array<{ characterName: string; cue: string }> = []
    const previewVoiceSeen = new Set<string>()
    const previewPromptLower = `${visualPrompt || ''}\n${guidePrompt || ''}`.toLowerCase()
    for (const ch of characterReferences ?? []) {
      const chName = ch?.name?.trim()
      const chCue = ch?.veoVoiceCue?.trim()
      if (!chName || !chCue || previewVoiceSeen.has(chName.toLowerCase())) continue
      const firstWord = chName.split(/\s+/)[0]?.toLowerCase() || ''
      if (
        previewPromptLower.includes(chName.toLowerCase()) ||
        (firstWord.length >= 3 && previewPromptLower.includes(firstWord))
      ) {
        previewVoiceSeen.add(chName.toLowerCase())
        previewSpeakerVoiceCues.push({ characterName: chName, cue: chCue })
      }
    }

    setApiPromptPreviewLoading(true)
    try {
      const res = await fetch(
        `/api/segments/${encodeURIComponent(segment.segmentId)}/preview-api-prompt`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            prompt: visualPrompt,
            guidePrompt: guidePrompt || undefined,
            generationMethod: method,
            startFrameUrl,
            endFrameUrl,
            segmentIndex: segment.sequenceIndex,
            referenceImages: refPayload,
            ...(method === 'I2V' ? { i2vPromptMode } : {}),
            ...(previewSpeakerVoiceCues.length > 0
              ? { audioContext: { speakerVoiceCues: previewSpeakerVoiceCues } }
              : {}),
          }),
        }
      )
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || `Preview failed (${res.status})`)
      }
      const data = await res.json()
      setApiPromptPreview(data.apiPrompt || '')
    } catch {
      setApiPromptPreview('')
    } finally {
      setApiPromptPreviewLoading(false)
    }
  }, [
    mode,
    resolveStandardEffectiveMethod,
    visualPrompt,
    guidePrompt,
    referenceImages,
    characterReferences,
    segment,
    effectiveStartFrameUrl,
    effectiveEndFrameUrl,
    useBeatFrameAsStart,
    i2vPromptMode,
  ])

  useEffect(() => {
    if (!isOpen) return
    const timer = setTimeout(() => {
      void fetchApiPromptPreview()
    }, 400)
    return () => clearTimeout(timer)
  }, [isOpen, fetchApiPromptPreview])

  const displayedApiPrompt = useCustomApiPrompt ? apiPromptOverride : apiPromptPreview
  const canGenerateWithCustomPrompt = !useCustomApiPrompt || apiPromptOverride.trim().length > 0

  const sessionPolicy = resolveVideoGeneration({
    quality: videoGenerationQuality,
    mode: takeMode,
  })
  const applySessionPolicy =
    videoGenerationQuality != null &&
    (takeMode === 'standard' || (takeMode === 'creative' && isSceneFlowEngine))

  useEffect(() => {
    if (!isOpen || settingsUserEdited || !videoGenerationQuality) return
    setResolution(sessionPolicy.resolution)
    setQualityTierId(videoGenerationQuality === 'draft' ? 'standard' : 'cinematic')
  }, [isOpen, settingsUserEdited, videoGenerationQuality, sessionPolicy.resolution])

  const appendAdvancedConfig = (config: VideoGenerationConfig): VideoGenerationConfig => {
    const effectiveResolution =
      applySessionPolicy && !settingsUserEdited
        ? sessionPolicy.resolution
        : takeMode === 'standard'
          ? config.resolution
          : (resolvedEngine.resolution ?? config.resolution)
    const effectiveQualityTier =
      takeMode === 'standard'
        ? effectiveResolution === '1080p' || effectiveResolution === '4k'
          ? 'premium'
          : 'fast'
        : applySessionPolicy && !settingsUserEdited
          ? sessionPolicy.qualityTier
          : (resolvedEngine.qualityTier ?? config.qualityTier)
    return {
      ...config,
      useCustomApiPrompt,
      apiPromptOverride: useCustomApiPrompt ? apiPromptOverride.trim() : undefined,
      ...resolvedEngine,
      allowPolicyFallback: false,
      allowVeoFallback: false,
      resolution: effectiveResolution,
      qualityTier: effectiveQualityTier,
      ...(applySessionPolicy
        ? {
            videoProvider: sessionPolicy.videoProvider,
            klingModel:
              !settingsUserEdited ? sessionPolicy.klingModel : (resolvedEngine.klingModel ?? sessionPolicy.klingModel),
            klingQuality:
              !settingsUserEdited ? sessionPolicy.klingQuality : (resolvedEngine.klingQuality ?? sessionPolicy.klingQuality),
          }
        : {}),
      cfgScale: isSceneFlowEngine ? cfgScale : undefined,
      sound: isSceneFlowEngine ? soundEnabled : undefined,
      watermarkEnabled: isSceneFlowEngine ? watermarkEnabled : undefined,
      multiShot: isSceneFlowEngine ? multiShot : undefined,
      shotType: isSceneFlowEngine ? shotType : undefined,
      multiPrompt:
        isSceneFlowEngine && multiShot
          ? multiPromptRows.map((row) => ({
              index: row.index,
              prompt: row.prompt,
              duration: row.duration,
            }))
          : undefined,
      preset: isSceneFlowEngine ? selectedPreset : undefined,
      frameRate: takeMode === 'standard' ? frameRate : undefined,
      thinkingLevel: takeMode === 'standard' ? thinkingLevel : undefined,
      omniMultiShot: takeMode === 'standard' ? omniMultiShotEnabled : undefined,
      optimizedSettingsReason:
        takeMode === 'standard' && optimizedSettingsReason ? optimizedSettingsReason : undefined,
      useBeatFrameAsStart:
        useBeatFrameAsStart ||
        mode === 'IMAGE_TO_VIDEO' ||
        mode === 'FRAME_TO_VIDEO' ||
        mode === 'EXTEND',
      i2vPromptMode: mode === 'IMAGE_TO_VIDEO' ? i2vPromptMode : undefined,
    }
  }

  const generateButtonLabel = t('generateVideo')

  const durationOptions =
    videoProvider === 'kling' || videoProvider === 'aggregator'
      ? KLING_DURATION_OPTIONS
      : VEO_DURATION_OPTIONS

  const handleEngineChange = useCallback(
    (engineId: VideoEngineId) => {
      if (isAggregatorEngine(engineId) && !aggregatorEnabled) return
      setSelectedEngine(engineId)
      const selection =
        engineId === SCENEFLOW_ENGINE_ID
          ? { engineId: SCENEFLOW_ENGINE_ID, qualityTierId }
          : { engineId }
      setDuration((prev) => snapDurationForEngine(prev, selection))
      if (engineId === SCENEFLOW_ENGINE_ID) {
        const tier = SCENEFLOW_QUALITY_TIERS.find((t) => t.id === qualityTierId)
        if (tier) setResolution(tier.resolution)
      }
    },
    [aggregatorEnabled, qualityTierId]
  )

  const handleTakeModeChange = useCallback(
    (next: 'standard' | 'creative') => {
      setTakeMode(next)
      if (next === 'standard') {
        handleEngineChange('natural-dialogue')
        const policy = resolveVideoGeneration({
          quality: videoGenerationQuality,
          mode: 'standard',
        })
        setResolution(policy.resolution)
        setMode((current) => {
          if (current === 'EXTEND') return current
          if (useBeatFrameAsStart) return current
          return referenceImages.length > 0 ? 'REFERENCE_IMAGES' : 'TEXT_TO_VIDEO'
        })
      } else {
        const tier: SceneFlowQualityTierId =
          videoGenerationQuality === 'draft' ? 'standard' : 'cinematic'
        setQualityTierId(tier)
        setSelectedEngine(SCENEFLOW_ENGINE_ID)
        const selection = { engineId: SCENEFLOW_ENGINE_ID, qualityTierId: tier } as const
        setDuration((prev) => snapDurationForEngine(prev, selection))
        const tierDef = SCENEFLOW_QUALITY_TIERS.find((entry) => entry.id === tier)
        if (tierDef) setResolution(tierDef.resolution)
      }
    },
    [handleEngineChange, referenceImages.length, useBeatFrameAsStart, videoGenerationQuality]
  )

  const aggregatorStatusBanner = aggregatorStatusMessage(aggregatorDiagnostics)

  const handleTestRouting = useCallback(async () => {
    if (!projectId) {
      toast.error('Project not loaded — refresh the page and try again.')
      return
    }
    setRouteProbeLoading(true)
    try {
      const res = await fetch(
        `/api/segments/${encodeURIComponent(segment.segmentId)}/generate-asset`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            prompt: visualPrompt?.trim() || 'Route probe test',
            genType: 'T2V',
            sceneId,
            projectId,
            videoProvider: 'aggregator',
            videoModel,
            routeProbe: true,
          }),
        }
      )
      const data = await res.json()
      if (!res.ok) {
        const trace = data.routingTrace
        const traceHint = trace
          ? ` (requested=${trace.requestedProvider}, resolved=${trace.resolvedProvider}, enabled=${trace.aggregatorEnabled})`
          : ''
        throw new Error((data.error || 'Route probe failed') + traceHint)
      }
      const routing = data.routing as {
        aggregatorEnabled?: boolean
        wouldRouteTo?: string
      }
      const renderful = data.renderfulProbe as {
        reachable?: boolean
        modelCount?: number
        error?: string
      }
      if (routing?.aggregatorEnabled && renderful?.reachable) {
        toast.success(
          `Routing OK → ${routing.wouldRouteTo ?? 'renderful'} (${renderful.modelCount ?? 0} models listed)`
        )
      } else if (routing?.aggregatorEnabled) {
        toast.warning(
          `Aggregator enabled but Renderful probe failed: ${renderful?.error ?? 'unknown error'}`
        )
      } else {
        toast.warning(
          `Server reports aggregator disabled (${data.diagnostics?.disabledReason ?? 'unknown'}). Check Vercel Production env.`
        )
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Route probe failed')
    } finally {
      setRouteProbeLoading(false)
    }
  }, [projectId, sceneId, segment.segmentId, visualPrompt, videoModel])

  useEffect(() => {
    if (!isOpen) return
    void fetch('/api/config/video-providers', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        setAggregatorEnabled(data.enabled === true)
        if (data.diagnostics) {
          setAggregatorDiagnostics(data.diagnostics as AggregatorDiagnosticsState)
        }
      })
      .catch(() => {
        setAggregatorEnabled(false)
        setAggregatorDiagnostics({
          enabled: false,
          disabledReason: 'fetch_failed',
        })
      })
  }, [isOpen])

  // Initialize state only on open transition or segment change while open.
  useEffect(() => {
    const segmentChanged = shouldInitializeDirectorDialogState({
      isOpen,
      wasOpen: wasOpenRef.current,
      currentSegmentId: segment.segmentId,
      lastInitializedSegmentId: lastInitializedSegmentIdRef.current,
    })
    const startFrameChanged =
      isOpen &&
      lastInitializedStartFrameUrlRef.current !== effectiveStartFrameUrl
    const endFrameChanged =
      isOpen &&
      lastInitializedEndFrameUrlRef.current !== effectiveEndFrameUrl

    if (segmentChanged || startFrameChanged || endFrameChanged) {
      initializeDialogState()
      lastInitializedSegmentIdRef.current = segment.segmentId
      lastInitializedStartFrameUrlRef.current = effectiveStartFrameUrl
      lastInitializedEndFrameUrlRef.current = effectiveEndFrameUrl
    }

    if (!isOpen) {
      lastInitializedSegmentIdRef.current = null
      lastInitializedStartFrameUrlRef.current = null
      lastInitializedEndFrameUrlRef.current = null
    }

    wasOpenRef.current = isOpen
  }, [isOpen, segment.segmentId, effectiveStartFrameUrl, effectiveEndFrameUrl, initializeDialogState])

  useEffect(() => {
    if (!isOpen || refsUserEdited) return
    if (autoResolvedRefs.entries.length > 0 && referenceImages.length === 0) {
      setReferenceImages(autoResolvedRefs.entries)
      return
    }
    const autoHasCharacter = autoResolvedRefs.entries.some((e) => e.type === 'character')
    const currentHasCharacter = referenceImages.some((e) => e.type === 'character')
    if (autoHasCharacter && !currentHasCharacter) {
      setReferenceImages((prev) => {
        const existingUrls = new Set(prev.map((p) => p.url))
        const missingChars = autoResolvedRefs.entries.filter(
          (e) => e.type === 'character' && !existingUrls.has(e.url)
        )
        return missingChars.length > 0
          ? [...missingChars, ...prev].slice(0, MAX_VERTEX_GEMINI_REFERENCE_IMAGES)
          : prev
      })
    }
  }, [isOpen, refsUserEdited, autoResolvedRefs.entries, referenceImages])

  useEffect(() => {
    if (!isOpen || settingsUserEdited || segment.userEditedPrompt?.trim()) return
    const nextPrompt =
      (mode === 'FRAME_TO_VIDEO' && effectiveEndFrameUrl)
        ? generateFTVMotionPrompt(segment)
        : autoConfig.prompt
    if (nextPrompt && nextPrompt !== visualPrompt) {
      setPrompt(nextPrompt)
      setMotionPrompt(nextPrompt)
      setVisualPrompt(nextPrompt)
    }
    const nextGuide = batchGuideSeed || autoConfig.guidePrompt || ''
    if (nextGuide && nextGuide !== guidePrompt) {
      setGuidePrompt(nextGuide)
    }
  }, [
    isOpen,
    settingsUserEdited,
    segment,
    mode,
    effectiveEndFrameUrl,
    autoConfig.prompt,
    autoConfig.guidePrompt,
    batchGuideSeed,
    visualPrompt,
    guidePrompt,
  ])

  const handleSave = () => {
    const effectiveMethod = resolveStandardEffectiveMethod(mode)
    const attachStart =
      useBeatFrameAsStart ||
      effectiveMethod === 'I2V' ||
      effectiveMethod === 'FTV' ||
      effectiveMethod === 'EXT'
    const resolvedStartFrameUrl = attachStart ? effectiveStartFrameUrl : null
    const resolvedEndFrameUrl =
      effectiveMethod === 'FTV' ? effectiveEndFrameUrl : null
    
    const savedConfig = appendAdvancedConfig({
      mode: effectiveMethod,
      prompt: visualPrompt,
      motionPrompt,
      visualPrompt,
      negativePrompt,
      guidePrompt: guidePrompt || undefined,
      aspectRatio,
      resolution,
      duration: mode === 'EXTEND' ? 10 : duration,
      startFrameUrl: resolvedStartFrameUrl,
      endFrameUrl: resolvedEndFrameUrl,
      sourceVideoUrl: autoConfig.sourceVideoUrl,
      approvalStatus: 'user-approved',
      confidence: autoConfig.confidence,
      qualityTier: qualityTier,
      referenceImages:
        effectiveMethod === 'REF'
          ? refsToConfig(referenceImages)
          : undefined,
    })
    onSaveConfig(savedConfig)
  }

  // Handle generate - saves config AND triggers generation
  const handleGenerate = () => {
    const effectiveMethod = resolveStandardEffectiveMethod(mode)
    const attachStart =
      useBeatFrameAsStart ||
      effectiveMethod === 'I2V' ||
      effectiveMethod === 'FTV' ||
      effectiveMethod === 'EXT'
    const resolvedStartFrameUrl = attachStart ? effectiveStartFrameUrl : null
    const resolvedEndFrameUrl =
      effectiveMethod === 'FTV' ? effectiveEndFrameUrl : null
    
    const savedConfig = appendAdvancedConfig({
      mode: effectiveMethod,
      prompt: visualPrompt,
      motionPrompt,
      visualPrompt,
      negativePrompt,
      guidePrompt: guidePrompt || undefined,
      aspectRatio,
      resolution,
      duration: mode === 'EXTEND' ? 10 : duration,
      startFrameUrl: resolvedStartFrameUrl,
      endFrameUrl: resolvedEndFrameUrl,
      sourceVideoUrl: autoConfig.sourceVideoUrl,
      approvalStatus: refsUserEdited || settingsUserEdited ? 'user-approved' : 'auto-ready',
      confidence: autoConfig.confidence,
      qualityTier: qualityTier,
      referenceImages:
        effectiveMethod === 'REF'
          ? refsToConfig(referenceImages)
          : undefined,
    })

    onSaveConfig(savedConfig)
    if (onGenerate) {
      onGenerate(segment.segmentId, savedConfig)
    }
    onClose()
  }

  const startFrameUrl = effectiveStartFrameUrl
  const hasExistingVideo = segment.activeAssetUrl && segment.assetType === 'video'
  const isContinuationSegment =
    segment.veoTimelineContinuation ||
    segment.generationMethod === 'EXT' ||
    segment.videoChain?.chainMethod === 'extension'
  const continuationDialogueExcerpt =
    segment.dialoguePortion?.excerpt?.trim() ||
    segment.dialogueLines?.find((d) => d.covered !== false)?.line?.trim() ||
    ''

  const estimatedDialogueSeconds = useMemo(() => {
    const text =
      segment.dialogueLines?.map((d) => d.line).join(' ') ||
      continuationDialogueExcerpt ||
      ''
    return applySpokenDurationMargin(estimateSpokenDurationSeconds(text))
  }, [segment.dialogueLines, continuationDialogueExcerpt])

  const klingLongTakePlan = useMemo(() => {
    if (!isSceneFlowEngine || !shouldUseKlingLongTake(estimatedDialogueSeconds)) {
      return null
    }
    return planKlingLongTake({
      targetSeconds: estimatedDialogueSeconds,
      model: SCENEFLOW_DEFAULT_MODEL,
    })
  }, [isSceneFlowEngine, estimatedDialogueSeconds])
  
  const tabStates = {
    TEXT_TO_VIDEO: true,
    IMAGE_TO_VIDEO: !!startFrameUrl || !!sceneImageUrl,
    EXTEND: !!hasExistingVideo || isContinuationSegment || !!autoConfig.sourceVideoUrl,
    REFERENCE_IMAGES: true,
  }
  
  const tabDisabledReasons: Record<string, string> = {
    IMAGE_TO_VIDEO: !tabStates.IMAGE_TO_VIDEO ? t('disabledNeedStartFrame') : '',
    EXTEND: !tabStates.EXTEND ? t('disabledNeedPrevious') : '',
  }

  const isStandardTake = takeMode === 'standard'
  const showIngredientsPanel = mode === 'REFERENCE_IMAGES'
  const currentSourceMethod: VideoSourceMethod =
    takeMode === 'creative' || mode === 'IMAGE_TO_VIDEO' || mode === 'FRAME_TO_VIDEO'
      ? 'frame'
      : 'reference'

  const handleDialogSourceMethodChange = useCallback(
    (nextSource: VideoSourceMethod) => {
      markSettingsEdited()
      const resolvedNext: 'reference' | 'frame' =
        nextSource === 'auto'
          ? resolveShotClipRoute({
              requestedSourceMethod: 'auto',
              mode: takeMode,
              quality: videoGenerationQuality === 'final' ? 'final' : 'draft',
              shotType: segment.shotType || segment.segmentDirection?.shotType,
              actionText: [
                segment.action,
                segment.actionPrompt,
                segment.segmentDirection?.talentAction,
              ]
                .filter(Boolean)
                .join(' '),
              dialogueText: segment.dialogueLines?.map((d) => d.line).join(' '),
              cameraMovement: segment.cameraMovement || segment.segmentDirection?.cameraMovement,
              isEstablishingShot: segment.isEstablishingShot,
              hasStartFrame: Boolean(effectiveStartFrameUrl || autoConfig.startFrameUrl),
              hasEndFrame: Boolean(effectiveEndFrameUrl),
              refCount: autoResolvedRefs.entries.length,
            }).resolvedSourceMethod
          : nextSource
      if (resolvedNext === 'frame') {
        setUseBeatFrameAsStart(true)
        const nextFrameMode = effectiveEndFrameUrl ? 'FRAME_TO_VIDEO' : 'IMAGE_TO_VIDEO'
        setMode(nextFrameMode)
        if (nextFrameMode === 'FRAME_TO_VIDEO' && videoProvider === 'vertex') {
          setDuration((prev) => (prev > 10 ? 10 : prev))
        }
        syncDialogPromptForTargetMethod('frame', Boolean(effectiveEndFrameUrl))
      } else {
        setUseBeatFrameAsStart(false)
        setMode('REFERENCE_IMAGES')
        syncDialogPromptForTargetMethod('reference', false)
      }
    },
    [
      markSettingsEdited,
      takeMode,
      videoGenerationQuality,
      effectiveStartFrameUrl,
      effectiveEndFrameUrl,
      autoResolvedRefs.entries.length,
      segment,
      autoConfig,
      videoProvider,
      syncDialogPromptForTargetMethod,
    ]
  )

  return (
    <>
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto bg-slate-900 text-white border-slate-700">
        
        {/* Header */}
        <DialogHeader>
          <DialogTitle className="text-lg font-medium text-white flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-indigo-400" />
            {t('title', { number: segment.sequenceIndex + 1 })}
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-400">
            {t('description')}
          </DialogDescription>
          <div className="flex flex-col gap-2 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg border border-slate-700 p-1 w-fit">
                <button
                  type="button"
                  onClick={() => handleTakeModeChange('standard')}
                  className={cn(
                    'px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
                    takeMode === 'standard'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  )}
                >
                  {t('takeStandard')}
                </button>
                <button
                  type="button"
                  onClick={() => handleTakeModeChange('creative')}
                  className={cn(
                    'px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
                    takeMode === 'creative'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  )}
                >
                  {t('takeCreative')}
                </button>
              </div>
              {mode !== 'EXTEND' && (
                <VideoSourceMethodToggle
                  value={currentSourceMethod}
                  onChange={handleDialogSourceMethodChange}
                  referenceLabel="Reference"
                  frameLabel="Frame (F2V)"
                  referenceDisabled={takeMode === 'creative'}
                  ariaLabel="Clip source method"
                />
              )}
            </div>
            <p className="text-[11px] text-slate-500">{t('takeModeHint')}</p>
          </div>
        </DialogHeader>

        {klingLongTakePlan && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100 space-y-2">
            <p>
              Dialogue (~{estimatedDialogueSeconds}s) exceeds the {KLING_SINGLE_CLIP_MAX_SEC}s
              single-clip ceiling — generation will use the <strong>long-take pipeline</strong> (
              {klingLongTakePlan.totalSeconds}s: base {klingLongTakePlan.baseSeconds}s +{' '}
              {klingLongTakePlan.extensions} extends).
            </p>
            {klingLongTakePlan.warnings.includes('camera_angle_cut') && (
              <p className="text-amber-200/90">
                Recommend a <strong>camera-angle cut</strong> for takes over 30s. Consider enabling{' '}
                <strong>Multi-shot</strong> instead of one continuous extend chain.
              </p>
            )}
            {klingLongTakePlan.warnings.includes('drift_risk') && (
              <p className="text-amber-200/80 text-xs">
                Takes over 60s may drift — face consistency is enabled when character references are present.
              </p>
            )}
          </div>
        )}

        {/* Guide Prompt Editor - Audio & Scene Direction Context */}
        {scene && (
          <div className="mt-2 space-y-2">
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-xs border-slate-600 text-slate-300"
                onClick={() => {
                  setGuidePrompt(batchGuideSeed)
                  setEditorResetKey(k => k + 1)
                }}
                disabled={!batchGuideSeed}
              >
                {t('resetToSegmentDialogue')}
              </Button>
            </div>
            <GuidePromptEditor
              key={`guide-editor-${segment.segmentId}-${editorResetKey}`}
              segment={segment}
              scene={scene}
              characters={guideCharacters}
              defaultElementsMode={
                segment.dialogueLineIds && segment.dialogueLineIds.length > 0 ? 'batch' : 'interactive'
              }
              onGuidePromptChange={setGuidePrompt}
              onNegativePromptChange={setNegativePrompt}
            />
          </div>
        )}

        <div className="grid grid-cols-12 gap-6 mt-4">
          
          {/* Mode Selection Tabs */}
          <div className="col-span-12">
            {isStandardTake && referenceImages.length === 0 && mode !== 'EXTEND' && (
              <div className="mb-3 flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-sm">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{t('noIngredientsHint')}</span>
              </div>
            )}
            {isStandardTake && mode !== 'EXTEND' && (
              <div className="mb-3 flex flex-wrap gap-2">
                {(
                  [
                    ['TEXT_TO_VIDEO', t('omniMethodText')],
                    ['IMAGE_TO_VIDEO', t('omniMethodStartFrame')],
                    ['REFERENCE_IMAGES', t('omniMethodIngredients')],
                  ] as const
                ).map(([value, label]) => {
                  const isActive =
                    mode === value ||
                    (value === 'IMAGE_TO_VIDEO' && mode === 'FRAME_TO_VIDEO')
                  return (
                    <Button
                      key={value}
                      type="button"
                      size="sm"
                      variant={isActive ? 'default' : 'outline'}
                      className={cn(
                        'text-xs',
                        isActive ? 'bg-indigo-600' : 'bg-slate-800 border-slate-700 text-slate-300'
                      )}
                      disabled={value === 'IMAGE_TO_VIDEO' && !tabStates.IMAGE_TO_VIDEO}
                      onClick={() => {
                        markSettingsEdited()
                        if (value === 'IMAGE_TO_VIDEO') {
                          setUseBeatFrameAsStart(true)
                          const nextFrameMode = effectiveEndFrameUrl ? 'FRAME_TO_VIDEO' : 'IMAGE_TO_VIDEO'
                          setMode(nextFrameMode)
                          if (nextFrameMode === 'FRAME_TO_VIDEO' && videoProvider === 'vertex') {
                            setDuration((prev) => (prev > 10 ? 10 : prev))
                          }
                          syncDialogPromptForTargetMethod('frame', Boolean(effectiveEndFrameUrl))
                        } else {
                          setUseBeatFrameAsStart(false)
                          setMode(value)
                          syncDialogPromptForTargetMethod('reference', false)
                        }
                      }}
                    >
                      {label}
                    </Button>
                  )
                })}
                <Button
                  type="button"
                  size="sm"
                  variant={mode === 'EXTEND' ? 'default' : 'outline'}
                  className={cn(
                    'text-xs',
                    mode === 'EXTEND' ? 'bg-indigo-600' : 'bg-slate-800 border-slate-700 text-slate-300'
                  )}
                  disabled={!tabStates.EXTEND}
                  onClick={() => {
                    markSettingsEdited()
                    setMode('EXTEND')
                    setDuration(10)
                  }}
                >
                  {t('omniMethodContinue')}
                </Button>
              </div>
            )}
            {!isStandardTake && !tabStates.IMAGE_TO_VIDEO && (
              <div className="mb-3 flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-sm">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>
                  <strong>{t('frameFirstTitle')}</strong> {t('frameFirstBody')}
                </span>
              </div>
            )}
            
            {!isStandardTake && (
            <Tabs value={mode} onValueChange={handleModeChange}>
              <TabsList className="bg-slate-800/80 w-full grid grid-cols-2 md:grid-cols-4 gap-1 p-1">
                <TabsTrigger 
                  value="TEXT_TO_VIDEO" 
                  className="gap-2 data-[state=active]:bg-indigo-600"
                  disabled={!tabStates.TEXT_TO_VIDEO}
                >
                  <Type className="w-4 h-4" />
                  <span className="hidden sm:inline">{t('tabTextToVideo')}</span>
                  <span className="sm:hidden">{t('tabTextToVideoShort')}</span>
                </TabsTrigger>
                <TabsTrigger 
                  value="IMAGE_TO_VIDEO" 
                  className="gap-2 data-[state=active]:bg-indigo-600 disabled:opacity-50"
                  disabled={!tabStates.IMAGE_TO_VIDEO}
                  title={tabDisabledReasons.IMAGE_TO_VIDEO}
                >
                  <ImageIcon className="w-4 h-4" />
                  <span className="hidden sm:inline">{t('tabImageToVideo')}</span>
                  <span className="sm:hidden">{t('tabImageToVideoShort')}</span>
                </TabsTrigger>
                <TabsTrigger 
                  value="REFERENCE_IMAGES" 
                  className="gap-2 data-[state=active]:bg-emerald-600"
                  disabled={!tabStates.REFERENCE_IMAGES}
                >
                  <Users className="w-4 h-4" />
                  <span className="hidden sm:inline">{t('tabReference')}</span>
                  <span className="sm:hidden">{t('tabReferenceShort')}</span>
                </TabsTrigger>
                <TabsTrigger 
                  value="EXTEND" 
                  className="gap-2 data-[state=active]:bg-indigo-600 disabled:opacity-50"
                  disabled={!tabStates.EXTEND}
                  title={tabDisabledReasons.EXTEND}
                >
                  <FastForward className="w-4 h-4" />
                  <span className="hidden sm:inline">{t('tabExtend')}</span>
                  <span className="sm:hidden">{t('tabExtendShort')}</span>
                </TabsTrigger>
              </TabsList>
            </Tabs>
            )}
          </div>

          {/* Preview Area */}
          <div className="col-span-7 bg-black rounded-lg flex items-center justify-center relative overflow-hidden">
            {showIngredientsPanel ? (
              /* Reference Images Preview - Shows uploaded character/style references */
              <div className="p-4 w-full max-h-full overflow-y-auto">
                <div className="flex flex-col items-center justify-center min-h-[200px]">
                  <div className="flex items-center gap-3 mb-4">
                    {referenceImages.length > 0 ? (
                      referenceImages.map((entry, index) => (
                        <div key={`${entry.url}-${index}`} className="relative group">
                          <div className="w-24 h-24 bg-slate-900 rounded-lg overflow-hidden border border-slate-700">
                            <img 
                              src={entry.url} 
                              alt={entry.name}
                              className="w-full h-full object-cover" 
                            />
                          </div>
                          <button
                            onClick={() => {
                              setRefsUserEdited(true)
                              setReferenceImages(prev => prev.filter((_, i) => i !== index))
                            }}
                            className="absolute -top-2 -right-2 w-5 h-5 bg-red-500 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <X className="w-3 h-3 text-white" />
                          </button>
                          <Badge className="absolute bottom-1 left-1 text-[10px] bg-slate-800/90 capitalize">{entry.type}</Badge>
                        </div>
                      ))
                    ) : null}
                    {referenceImages.length < MAX_VERTEX_GEMINI_REFERENCE_IMAGES && (
                      <label className="w-24 h-24 bg-slate-800/50 rounded-lg border-2 border-dashed border-slate-600 flex flex-col items-center justify-center cursor-pointer hover:border-emerald-500 hover:bg-slate-800 transition-colors">
                        <Plus className="w-6 h-6 text-slate-400 mb-1" />
                        <span className="text-[10px] text-slate-400">Add Ref</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0]
                            if (file && referenceImages.length < MAX_VERTEX_GEMINI_REFERENCE_IMAGES) {
                              const reader = new FileReader()
                              reader.onload = () => {
                                setRefsUserEdited(true)
                                setReferenceImages(prev => [
                                  ...prev,
                                  {
                                    url: reader.result as string,
                                    name: file.name,
                                    type: 'character',
                                  },
                                ])
                              }
                              reader.readAsDataURL(file)
                            }
                          }}
                        />
                      </label>
                    )}
                  </div>
                  {autoResolvedRefs.warnings.length > 0 && (
                    <p className="text-xs text-amber-400/90 text-center mb-2">{autoResolvedRefs.warnings[0]}</p>
                  )}
                  <p className="text-sm text-slate-400 text-center">
                    {referenceImages.length === 0 
                      ? `Auto-detected shot references appear here (up to ${MAX_VERTEX_GEMINI_REFERENCE_IMAGES})`
                      : `${referenceImages.length}/${MAX_VERTEX_GEMINI_REFERENCE_IMAGES} reference images added`
                    }
                  </p>
                  <p className="text-xs text-slate-500 mt-1 mb-4">
                    Use character headshots or style references from your project
                  </p>

                  {/* Reference Library Picker */}
                  <div className="w-full border-t border-slate-700 pt-4 mt-2">
                    <h3 className="text-sm font-medium text-slate-300 mb-3 flex items-center gap-2">
                      <Library className="w-4 h-4" />
                      Select from Reference Library
                    </h3>
                    {combinedReferenceLibrary.length === 0 ? (
                      <div className="text-center py-6 text-slate-500">
                        <Library className="w-10 h-10 mx-auto mb-2 opacity-50" />
                        <p className="text-xs">No reference images available in your project</p>
                      </div>
                    ) : (
                      <div className="space-y-4 max-h-[280px] overflow-y-auto pr-1">
                        {combinedReferenceLibrary.filter(r => r.type === 'character').length > 0 && (
                          <div>
                            <h4 className="text-xs font-semibold text-purple-400 mb-2 flex items-center gap-1">
                              <Users className="w-3.5 h-3.5" /> Characters
                            </h4>
                            <div className="grid grid-cols-4 gap-2">
                              {combinedReferenceLibrary.filter(r => r.type === 'character').map(ref => (
                                <button
                                  key={ref.id}
                                  type="button"
                                  disabled={isLibraryRefDisabled(ref)}
                                  onClick={() => handleSelectLibraryReference(ref)}
                                  className="group relative aspect-square rounded-lg border border-slate-700 overflow-hidden hover:border-purple-500 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <img src={ref.imageUrl} alt={ref.name} className="w-full h-full object-cover" />
                                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                                  <div className="absolute bottom-0 left-0 right-0 p-1.5 text-left">
                                    <div className="text-[10px] text-white font-medium truncate">{ref.name}</div>
                                  </div>
                                  <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <Plus className="w-5 h-5 text-white bg-purple-500 rounded-full p-1" />
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {combinedReferenceLibrary.filter(r => r.type === 'wardrobe').length > 0 && (
                          <div>
                            <h4 className="text-xs font-semibold text-rose-400 mb-2 flex items-center gap-1">
                              <Shirt className="w-3.5 h-3.5" /> Wardrobe
                            </h4>
                            <div className="grid grid-cols-4 gap-2">
                              {combinedReferenceLibrary.filter(r => r.type === 'wardrobe').map(ref => (
                                <button
                                  key={ref.id}
                                  type="button"
                                  disabled={isLibraryRefDisabled(ref)}
                                  onClick={() => handleSelectLibraryReference(ref)}
                                  className="group relative aspect-square rounded-lg border border-slate-700 overflow-hidden hover:border-rose-500 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <img src={ref.imageUrl} alt={ref.name} className="w-full h-full object-cover" />
                                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                                  <div className="absolute bottom-0 left-0 right-0 p-1.5 text-left">
                                    <div className="text-[10px] text-white font-medium truncate">{ref.name}</div>
                                  </div>
                                  <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <Plus className="w-5 h-5 text-white bg-rose-500 rounded-full p-1" />
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {combinedReferenceLibrary.filter(r => r.type === 'location').length > 0 && (
                          <div>
                            <h4 className="text-xs font-semibold text-emerald-400 mb-2 flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5" /> Locations
                            </h4>
                            <div className="grid grid-cols-3 gap-2">
                              {combinedReferenceLibrary.filter(r => r.type === 'location').map(ref => (
                                <button
                                  key={ref.id}
                                  type="button"
                                  disabled={isLibraryRefDisabled(ref)}
                                  onClick={() => handleSelectLibraryReference(ref)}
                                  className="group relative aspect-video rounded-lg border border-slate-700 overflow-hidden hover:border-emerald-500 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <img src={ref.imageUrl} alt={ref.name} className="w-full h-full object-cover" />
                                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                                  <div className="absolute bottom-0 left-0 right-0 p-1.5 text-left">
                                    <div className="text-[10px] text-white font-medium truncate">{ref.name}</div>
                                  </div>
                                  <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <Plus className="w-5 h-5 text-white bg-emerald-500 rounded-full p-1" />
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {combinedReferenceLibrary.filter(r => r.type === 'scene').length > 0 && (
                          <div>
                            <h4 className="text-xs font-semibold text-blue-400 mb-2 flex items-center gap-1">
                              <ImageIcon className="w-3.5 h-3.5" /> Scene References
                            </h4>
                            <div className="grid grid-cols-3 gap-2">
                              {combinedReferenceLibrary.filter(r => r.type === 'scene').map(ref => (
                                <button
                                  key={ref.id}
                                  type="button"
                                  disabled={isLibraryRefDisabled(ref)}
                                  onClick={() => handleSelectLibraryReference(ref)}
                                  className="group relative aspect-video rounded-lg border border-slate-700 overflow-hidden hover:border-blue-500 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <img src={ref.imageUrl} alt={ref.name} className="w-full h-full object-cover" />
                                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                                  <div className="absolute bottom-0 left-0 right-0 p-1.5 text-left">
                                    <div className="text-[10px] text-white font-medium truncate">{ref.name}</div>
                                  </div>
                                  <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <Plus className="w-5 h-5 text-white bg-blue-500 rounded-full p-1" />
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {combinedReferenceLibrary.filter(r => r.type === 'object').length > 0 && (
                          <div>
                            <h4 className="text-xs font-semibold text-amber-400 mb-2 flex items-center gap-1">
                              <Box className="w-3.5 h-3.5" /> Object References
                            </h4>
                            <div className="grid grid-cols-4 gap-2">
                              {combinedReferenceLibrary.filter(r => r.type === 'object').map(ref => (
                                <button
                                  key={ref.id}
                                  type="button"
                                  disabled={isLibraryRefDisabled(ref)}
                                  onClick={() => handleSelectLibraryReference(ref)}
                                  className="group relative aspect-square rounded-lg border border-slate-700 overflow-hidden hover:border-amber-500 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <img src={ref.imageUrl} alt={ref.name} className="w-full h-full object-cover" />
                                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                                  <div className="absolute bottom-0 left-0 right-0 p-1.5 text-left">
                                    <div className="text-[10px] text-white font-medium truncate">{ref.name}</div>
                                  </div>
                                  <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <Plus className="w-5 h-5 text-white bg-amber-500 rounded-full p-1" />
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : mode === 'EXTEND' ? (
              <div className="p-4 w-full space-y-3">
                {hasExistingVideo ? (
                  <div className="aspect-video w-full bg-slate-900 rounded-lg overflow-hidden border border-slate-700 relative">
                    <video 
                      src={segment.activeAssetUrl!}
                      className="w-full h-full object-cover"
                      controls
                      muted
                    />
                    <Badge className="absolute top-2 left-2 bg-slate-800">Source Video</Badge>
                  </div>
                ) : (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-950/20 p-4 text-sm text-amber-100">
                    Extension continues from the previous part of this shot. Generate earlier parts in order.
                  </div>
                )}
                {continuationDialogueExcerpt ? (
                  <div className="rounded-lg border border-slate-700 bg-slate-900/80 p-3">
                    <p className="text-xs font-medium text-slate-400 mb-1">Remaining dialogue (sent in guide prompt)</p>
                    <p className="text-sm text-slate-200 italic">&ldquo;{continuationDialogueExcerpt}&rdquo;</p>
                  </div>
                ) : null}
                <p className="text-xs text-slate-500">Extension clips are fixed at 10s and use the same auto-extend route as dialogue splits.</p>
              </div>
            ) : (startFrameUrl || sceneImageUrl) ? (
              <div className="p-4 w-full space-y-3">
                <div
                  className={cn(
                    'grid gap-3',
                    effectiveEndFrameUrl ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
                  )}
                >
                  <div className="space-y-1.5">
                    <div className="aspect-video w-full bg-slate-900 rounded-lg overflow-hidden border border-slate-700 relative">
                      <img
                        src={startFrameUrl || sceneImageUrl}
                        alt="Start Action Frame"
                        className="w-full h-full object-cover"
                      />
                      <Badge className="absolute top-2 left-2 bg-slate-800/90 text-xs">
                        Start Frame (t = 0s)
                      </Badge>
                    </div>
                    {onSaveEditedKeyframe && startFrameUrl && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="w-full text-[10px] h-7 border-purple-500/40 text-purple-200 hover:bg-purple-950/40"
                        onClick={() => setKeyframeEdit({ frameType: 'start', url: startFrameUrl })}
                      >
                        <Wand2 className="w-3 h-3 mr-1" />
                        AI edit start frame
                      </Button>
                    )}
                  </div>

                  {effectiveEndFrameUrl && (
                    <div className="space-y-1.5">
                      <div className="aspect-video w-full bg-slate-900 rounded-lg overflow-hidden border border-indigo-500/50 relative">
                        <img
                          src={effectiveEndFrameUrl}
                          alt="End Action Frame"
                          className="w-full h-full object-cover"
                        />
                        <Badge className="absolute top-2 left-2 bg-indigo-900/90 text-indigo-200 text-xs">
                          End Frame (t = T)
                        </Badge>
                      </div>
                      {onSaveEditedKeyframe && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="w-full text-[10px] h-7 border-indigo-500/40 text-indigo-200 hover:bg-indigo-950/40"
                          onClick={() =>
                            setKeyframeEdit({ frameType: 'end', url: effectiveEndFrameUrl })
                          }
                        >
                          <Wand2 className="w-3 h-3 mr-1" />
                          AI edit end frame
                        </Button>
                      )}
                    </div>
                  )}
                </div>
                {!effectiveEndFrameUrl && (
                  <p className="text-[11px] text-slate-400">
                    Tip: Generate an End Frame on the Shot Still (`Generate Frames`) to enable 2-keyframe Frame-to-Video (F2V) interpolation.
                  </p>
                )}
                {onRegenerateStill && (
                  <div className="space-y-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="w-full text-[10px] h-7 border-teal-500/40 text-teal-200 hover:bg-teal-950/40"
                      onClick={() => onRegenerateStill()}
                    >
                      {tp('retryStill')}
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center text-slate-500 p-8 space-y-3">
                <Type className="w-16 h-16 mb-4 opacity-30" />
                <p className="text-sm">Text-Only Generation</p>
                <p className="text-xs mt-1 opacity-60">No reference image available</p>
                {onRegenerateStill && (
                  <div className="space-y-2 w-full max-w-sm">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="w-full text-[10px] h-7 border-teal-500/40 text-teal-200 hover:bg-teal-950/40"
                      onClick={() => onRegenerateStill()}
                    >
                      {tp('retryStill')}
                    </Button>
                  </div>
                )}
              </div>
            )}
            
            {/* Mode Badge */}
            <div className="absolute top-2 right-2">
                <Badge 
                  variant="outline" 
                  className={`
                    ${mode === 'IMAGE_TO_VIDEO' ? 'bg-blue-500/20 text-blue-300 border-blue-500/50' : ''}
                    ${mode === 'TEXT_TO_VIDEO' ? 'bg-green-500/20 text-green-300 border-green-500/50' : ''}
                    ${mode === 'EXTEND' ? 'bg-amber-500/20 text-amber-300 border-amber-500/50' : ''}
                    ${mode === 'REFERENCE_IMAGES' ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50' : ''}
                  `}
                >
                  {mode === 'REFERENCE_IMAGES' ? 'Reference Mode' : 'Generation Mode'}
                </Badge>
            </div>
            
            {/* Visual Fidelity indicator - predicts generation accuracy and consistency */}
            {(
              <div className="absolute bottom-2 left-2">
                <Badge 
                  variant="outline" 
                  className={`bg-slate-800/80 border-slate-600 ${
                    visualFidelity >= 85 ? 'text-green-400' :
                    visualFidelity >= 70 ? 'text-yellow-400' :
                    'text-orange-400'
                  }`}
                >
                  Visual Fidelity: {visualFidelity}%
                </Badge>
              </div>
            )}
          </div>

          {/* Right Panel: Controls & Prompt */}
          <div className="col-span-5 flex flex-col gap-4">
            
            {/* Prompt Direction Entry */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-slate-300">Prompt Direction</Label>
                <div className="flex items-center gap-1.5">
                  {visualPrompt?.trim() && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        void navigator.clipboard.writeText(visualPrompt.trim()).then(() => {
                          toast.success('Clip prompt copied')
                        })
                      }}
                      title="Copy clip prompt for Google AI Studio"
                      className="h-6 px-2 text-xs text-slate-300 hover:text-white hover:bg-slate-800"
                    >
                      <Copy className="w-3 h-3 mr-1" />
                      Copy prompt
                    </Button>
                  )}
                  {!readOnlyPrompts && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setIsDirectionDialogOpen(true)}
                      className="h-6 px-2 text-xs text-indigo-400 hover:text-indigo-300 hover:bg-indigo-950/30"
                    >
                      <Wand2 className="w-3 h-3 mr-1" />
                      AI Assistant
                    </Button>
                  )}
                </div>
              </div>
              {readOnlyPrompts && (
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Derived from scene direction. Edit the script or regenerate Pre-Vis to change motion intent.
                </p>
              )}
              <Textarea 
                id="director-dialog-visual-prompt"
                value={visualPrompt}
                onChange={(e) => {
                  if (readOnlyPrompts) return
                  promptUserEditedInDialogRef.current = true
                  setVisualPrompt(e.target.value)
                }}
                readOnly={readOnlyPrompts}
                className="min-h-[120px] bg-slate-800/80 border-slate-700 text-slate-200 text-sm focus:border-indigo-500/50 transition-colors read-only:opacity-80 read-only:cursor-default"
                placeholder="Enter prompt direction here..."
              />
              {isOptimizingForMode && (
                <div className="flex items-center gap-2 mt-1 text-xs text-indigo-400">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Optimizing for {mode === 'IMAGE_TO_VIDEO' ? 'Image-to-Video' : 'Text-to-Video'}...</span>
                </div>
              )}
            </div>

            {mode === 'IMAGE_TO_VIDEO' && (
              <div
                data-testid="i2v-prompt-mode-toggle"
                className="flex flex-col gap-2 rounded-lg border border-slate-700/80 bg-slate-900/70 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-slate-200 text-xs font-semibold">
                    Start-Frame I2V Prompt Mode
                  </Label>
                  <Badge
                    variant="outline"
                    className="border-cyan-500/40 bg-cyan-500/10 text-cyan-300 text-[10px] px-1.5 py-0"
                  >
                    Anti-Hallucination
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="i2v-mode-presenter-lock"
                    aria-pressed={i2vPromptMode === 'presenter_lock'}
                    onClick={() => {
                      markSettingsEdited()
                      setI2vPromptMode('presenter_lock')
                    }}
                    className={cn(
                      'flex flex-col items-start gap-1 rounded-md border p-2.5 text-left transition-all cursor-pointer',
                      i2vPromptMode === 'presenter_lock'
                        ? 'border-cyan-400/70 bg-cyan-500/15 text-white shadow-sm shadow-cyan-500/20'
                        : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:border-slate-600 hover:text-white'
                    )}
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                      <UserCheck className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                      Minimal Presenter Lock
                    </span>
                    <span className="text-[10px] leading-snug text-slate-400">
                      Locked studio camera, strips unseen props &amp; keeps dialogue + Voice DNA.
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid="i2v-mode-directed"
                    aria-pressed={i2vPromptMode === 'directed'}
                    onClick={() => {
                      markSettingsEdited()
                      setI2vPromptMode('directed')
                    }}
                    className={cn(
                      'flex flex-col items-start gap-1 rounded-md border p-2.5 text-left transition-all cursor-pointer',
                      i2vPromptMode === 'directed'
                        ? 'border-indigo-400/70 bg-indigo-500/15 text-white shadow-sm shadow-indigo-500/20'
                        : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:border-slate-600 hover:text-white'
                    )}
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                      <Clapperboard className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                      Full Directed Action
                    </span>
                    <span className="text-[10px] leading-snug text-slate-400">
                      Full blocking, camera movement &amp; action cues from Prompt Direction.
                    </span>
                  </button>
                </div>
              </div>
            )}

                {isStandardTake && mode !== 'EXTEND' && (
                  <div className="flex flex-col gap-1">
                    <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer">
                      <Checkbox
                        checked={useBeatFrameAsStart}
                        onCheckedChange={(c) => {
                          const checked = c === true
                          markSettingsEdited()
                          setUseBeatFrameAsStart(checked)
                          if (checked) {
                            const nextFrameMode = effectiveEndFrameUrl ? 'FRAME_TO_VIDEO' : 'IMAGE_TO_VIDEO'
                            setMode(nextFrameMode)
                            if (nextFrameMode === 'FRAME_TO_VIDEO' && videoProvider === 'vertex') {
                              setDuration((prev) => (prev > 10 ? 10 : prev))
                            }
                            syncDialogPromptForTargetMethod('frame', Boolean(effectiveEndFrameUrl))
                          } else {
                            setMode('REFERENCE_IMAGES')
                            syncDialogPromptForTargetMethod('reference', false)
                          }
                        }}
                      />
                      <span>
                        {t('useBeatFrameAsStart')}
                        <span className="block text-[11px] text-slate-500 mt-0.5">
                          {t('useBeatFrameAsStartHint')}
                        </span>
                      </span>
                    </label>
                  </div>
                )}

                {/* Duration Selector */}
                {isStandardTake && optimizedSettingsReason && !settingsUserEdited && (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-3 py-2">
                    <p className="text-[11px] text-indigo-200">
                      {t('optimizedForShot')}:{' '}
                      {optimizedSettingsReason.replace(/\b(?:360p|720p|1080p|4k)\b/i, resolution)}
                    </p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-[10px] text-indigo-300"
                      onClick={() => {
                        setSettingsUserEdited(false)
                        initializeDialogState()
                      }}
                    >
                      {t('resetOptimizedSettings')}
                    </Button>
                  </div>
                )}
                <div className="flex flex-col gap-2">
                  <Label className="text-slate-300">Duration</Label>
                  {mode === 'EXTEND' ? (
                    <p className="text-sm text-slate-400">Fixed at 10s for extension (matches auto-extend route)</p>
                  ) : (
                  <div className="flex gap-2">
                    {durationOptions.map((d) => {
                      const isOmniFtvCapBlocked =
                        videoProvider === 'vertex' &&
                        mode === 'FRAME_TO_VIDEO' &&
                        d > 10
                      return (
                        <Button
                          key={d}
                          variant={duration === d ? 'default' : 'outline'}
                          size="sm"
                          disabled={isOmniFtvCapBlocked}
                          title={
                            isOmniFtvCapBlocked
                              ? 'Max 10s for Start+End Frame (FTV) & Extension (EXT)'
                              : undefined
                          }
                          onClick={() => {
                            if (isOmniFtvCapBlocked) return
                            markSettingsEdited()
                            setDuration(d)
                          }}
                          className={`flex-1 ${duration === d ? 'bg-indigo-600' : 'bg-slate-800 border-slate-700 text-slate-300'} ${isOmniFtvCapBlocked ? 'opacity-45 cursor-not-allowed' : ''}`}
                        >
                          {d}s
                        </Button>
                      )
                    })}
                  </div>
                  )}
                </div>

            {/* Advanced — provider, settings, API prompt */}
            <Accordion type="single" collapsible className="w-full">
              <AccordionItem value="advanced" className="border-slate-700">
                <AccordionTrigger className="text-slate-300 hover:text-white text-sm">
                  Advanced
                </AccordionTrigger>
                <AccordionContent>
                  <div className="space-y-4 pt-2">
                    {!isStandardTake && (
                    <div className="flex flex-col gap-3">
                      <Label className="text-slate-400 text-xs">Video Engine</Label>

                      <button
                        type="button"
                        onClick={() => handleEngineChange(SCENEFLOW_ENGINE_ID)}
                        className={cn(
                          'w-full text-left rounded-lg border px-3 py-3 transition-colors',
                          selectedEngine === SCENEFLOW_ENGINE_ID
                            ? 'border-indigo-500 bg-indigo-500/10'
                            : 'border-slate-700 bg-slate-800/50 hover:border-slate-600'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-white">SceneFlow</span>
                          <Badge variant="outline" className="text-[10px] border-indigo-500/50 text-indigo-300">
                            Recommended
                          </Badge>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1">
                          Creative-friendly engine with multi-shot, lip-sync, and long-take support.
                        </p>
                        {selectedEngine === SCENEFLOW_ENGINE_ID && (
                          <div
                            className="mt-3 flex flex-col gap-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Label className="text-slate-400 text-[10px]">Quality</Label>
                            <Select
                              value={qualityTierId}
                              onValueChange={(v) => {
                                markSettingsEdited()
                                const tierId = v as SceneFlowQualityTierId
                                setQualityTierId(tierId)
                                const tier = SCENEFLOW_QUALITY_TIERS.find((t) => t.id === tierId)
                                if (tier) setResolution(tier.resolution)
                              }}
                            >
                              <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-300 h-8">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="bg-slate-800 border-slate-700">
                                {SCENEFLOW_QUALITY_TIERS.map((tier) => (
                                  <SelectItem key={tier.id} value={tier.id}>
                                    {tier.label} — {tier.description}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                      </button>

                      <div className="space-y-2">
                        <Label className="text-slate-400 text-[10px] uppercase tracking-wide">
                          Alternative engines
                        </Label>
                        {ALTERNATIVE_ENGINES.map((alt) => {
                          const disabled = alt.requiresAggregator && !aggregatorEnabled
                          return (
                            <button
                              key={alt.id}
                              type="button"
                              disabled={disabled}
                              onClick={() => handleEngineChange(alt.id)}
                              className={cn(
                                'w-full text-left rounded-lg border px-3 py-2.5 transition-colors',
                                selectedEngine === alt.id
                                  ? 'border-indigo-500 bg-indigo-500/10'
                                  : 'border-slate-700 bg-slate-800/50 hover:border-slate-600',
                                disabled && 'opacity-50 cursor-not-allowed'
                              )}
                            >
                              <span className="text-sm text-slate-200">{alt.label}</span>
                              <p className="text-[11px] text-slate-500 mt-0.5">{alt.description}</p>
                            </button>
                          )
                        })}
                      </div>

                      {aggregatorStatusBanner && (
                        <p className="text-[10px] text-slate-500 leading-relaxed">
                          {aggregatorStatusBanner}
                        </p>
                      )}
                    </div>
                    )}

                    {isSceneFlowEngine && (
                      <>
                        <div className="flex flex-col gap-2">
                          <Label className="text-slate-400 text-xs">CFG Guidance ({cfgScale.toFixed(2)})</Label>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={cfgScale}
                            onChange={(e) => setCfgScale(Number(e.target.value))}
                            className="w-full accent-indigo-500"
                          />
                        </div>
                        <div className="flex items-center gap-4">
                          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                            <Checkbox checked={soundEnabled} onCheckedChange={(c) => setSoundEnabled(c === true)} />
                            Native audio (sound)
                          </label>
                          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                            <Checkbox checked={watermarkEnabled} onCheckedChange={(c) => setWatermarkEnabled(c === true)} />
                            Watermark preview
                          </label>
                        </div>
                        <div className="flex flex-col gap-2">
                          <Label className="text-slate-400 text-xs">Creative FX Presets</Label>
                          <div className="flex flex-wrap gap-1">
                            {KLING_SINGLE_PRESETS.map((p) => (
                              <Button
                                key={p}
                                type="button"
                                size="sm"
                                variant={selectedPreset === p ? 'default' : 'outline'}
                                className="text-[10px] h-7"
                                onClick={() => setSelectedPreset(selectedPreset === p ? undefined : p)}
                              >
                                {p.replace(/_/g, ' ')}
                              </Button>
                            ))}
                            {KLING_DUAL_PRESETS.map((p) => (
                              <Button
                                key={p}
                                type="button"
                                size="sm"
                                variant={selectedPreset === p ? 'default' : 'outline'}
                                className="text-[10px] h-7"
                                onClick={() => setSelectedPreset(selectedPreset === p ? undefined : p)}
                              >
                                {p} (2 imgs)
                              </Button>
                            ))}
                          </div>
                        </div>
                        <div className="flex flex-col gap-2">
                          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                            <Checkbox checked={multiShot} onCheckedChange={(c) => setMultiShot(c === true)} />
                            Multi-shot storyboard (up to 6 scenes / 15s)
                          </label>
                          {multiShot && (
                            <div className="space-y-2 pl-2 border-l border-slate-700">
                              <Select value={shotType} onValueChange={(v) => setShotType(v as 'customize' | 'intelligence')}>
                                <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-300 h-8">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-slate-800 border-slate-700">
                                  <SelectItem value="customize">Customize — manual per-scene prompts</SelectItem>
                                  <SelectItem value="intelligence">Intelligence — AI auto-segments</SelectItem>
                                </SelectContent>
                              </Select>
                              {shotType === 'customize' && (
                                <div className="space-y-2">
                                  {multiPromptRows.map((row, idx) => (
                                    <div key={row.index} className="flex gap-2">
                                      <Input
                                        value={row.prompt}
                                        onChange={(e) => {
                                          const next = [...multiPromptRows]
                                          next[idx] = { ...row, prompt: e.target.value }
                                          setMultiPromptRows(next)
                                        }}
                                        placeholder={`Scene ${row.index + 1} prompt`}
                                        className="bg-slate-800 border-slate-700 text-slate-300 text-xs"
                                      />
                                      <Input
                                        value={row.duration}
                                        onChange={(e) => {
                                          const next = [...multiPromptRows]
                                          next[idx] = { ...row, duration: e.target.value }
                                          setMultiPromptRows(next)
                                        }}
                                        className="w-14 bg-slate-800 border-slate-700 text-slate-300 text-xs"
                                      />
                                    </div>
                                  ))}
                                  {multiPromptRows.length < 6 && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="text-xs"
                                      onClick={() =>
                                        setMultiPromptRows((rows) => [
                                          ...rows,
                                          { index: rows.length, prompt: '', duration: '5' },
                                        ])
                                      }
                                    >
                                      Add scene
                                    </Button>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </>
                    )}

                    {isAggregatorEngine(selectedEngine) && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="text-xs h-8 border-slate-600 w-full"
                          disabled={routeProbeLoading || !projectId}
                          onClick={() => void handleTestRouting()}
                        >
                          {routeProbeLoading ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
                              Testing connection…
                            </>
                          ) : (
                            'Test connection (no credits charged)'
                          )}
                        </Button>
                      </>
                    )}

                    {isStandardTake && (
                      <div className="space-y-4 pb-2 border-b border-slate-700/80">
                        <p className="text-[11px] text-slate-500">{t('omniStudioControlsHint')}</p>
                        <div className="flex flex-col gap-2">
                          <Label className="text-slate-400 text-xs">{t('omniResolution')}</Label>
                          <Select
                            value={resolution}
                            onValueChange={(v) => {
                              markSettingsEdited()
                              setResolution(v as '360p' | '720p' | '1080p' | '4k')
                            }}
                          >
                            <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-300">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-slate-800 border-slate-700">
                              <SelectItem value="360p">{t('omniResolution360')}</SelectItem>
                              <SelectItem value="720p">{t('omniResolution720')}</SelectItem>
                              <SelectItem value="1080p">{t('omniResolution1080')}</SelectItem>
                              <SelectItem value="4k">{t('omniResolution4k')}</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="flex flex-col gap-2">
                          <Label className="text-slate-400 text-xs">{t('omniFrameRate')}</Label>
                          <Select
                            value={String(frameRate)}
                            onValueChange={(v) => {
                              markSettingsEdited()
                              setFrameRate(Number(v) as 24 | 30)
                            }}
                          >
                            <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-300">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-slate-800 border-slate-700">
                              <SelectItem value="24">24 fps</SelectItem>
                              <SelectItem value="30">30 fps</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="flex flex-col gap-2">
                          <Label className="text-slate-400 text-xs">{t('omniThinkLevel')}</Label>
                          <Select
                            value={thinkingLevel}
                            onValueChange={(v) => {
                              markSettingsEdited()
                              setThinkingLevel(v as 'minimal' | 'low' | 'medium' | 'high')
                            }}
                          >
                            <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-300">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-slate-800 border-slate-700">
                              <SelectItem value="minimal">{t('omniThinkMinimal')}</SelectItem>
                              <SelectItem value="low">{t('omniThinkLow')}</SelectItem>
                              <SelectItem value="medium">{t('omniThinkMedium')}</SelectItem>
                              <SelectItem value="high">{t('omniThinkHigh')}</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                          <Checkbox
                            checked={omniMultiShotEnabled}
                            onCheckedChange={(c) => {
                              markSettingsEdited()
                              setOmniMultiShotEnabled(c === true)
                            }}
                          />
                          {t('omniMultiShot')}
                        </label>
                      </div>
                    )}

                    <div className="flex flex-col gap-2">
                      <Label className="text-slate-400 text-xs">Aspect Ratio</Label>
                      <Select
                        value={aspectRatio}
                        onValueChange={(v) => {
                          markSettingsEdited()
                          setAspectRatio(v as '16:9' | '9:16')
                        }}
                        disabled={!isStandardTake}
                      >
                        <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-300">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-slate-800 border-slate-700">
                          <SelectItem value="16:9">16:9 Landscape</SelectItem>
                          <SelectItem value="9:16">9:16 Portrait</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="flex flex-col gap-2">
                      <Label className="text-slate-400 text-xs">Negative Prompt</Label>
                      <Textarea
                        value={negativePrompt}
                        onChange={(e) => setNegativePrompt(e.target.value)}
                        className="h-16 bg-slate-800 border-slate-700 text-white text-sm resize-none"
                        placeholder="What to avoid..."
                      />
                    </div>

                    <div className="space-y-3 pt-2 border-t border-slate-700/80">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-slate-400 text-xs">
                          API Prompt {apiPromptPreviewLoading ? '(updating…)' : '(preview)'}
                        </Label>
                        <div className="flex items-center gap-2">
                          {displayedApiPrompt?.trim() && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                void navigator.clipboard.writeText(displayedApiPrompt.trim()).then(() => {
                                  toast.success('API prompt copied')
                                })
                              }}
                              title="Copy assembled API prompt for Google AI Studio"
                              className="h-6 px-2 text-xs text-slate-300 hover:text-white hover:bg-slate-800"
                            >
                              <Copy className="w-3 h-3 mr-1" />
                              Copy API prompt
                            </Button>
                          )}
                          {apiPromptPreviewLoading && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />
                          )}
                        </div>
                      </div>
                      <Textarea
                        value={displayedApiPrompt}
                        onChange={(e) => {
                          if (useCustomApiPrompt) setApiPromptOverride(e.target.value)
                        }}
                        readOnly={!useCustomApiPrompt}
                        className={cn(
                          'min-h-[100px] font-mono text-xs bg-slate-800 border-slate-700 text-slate-200 resize-y',
                          !useCustomApiPrompt && 'opacity-90'
                        )}
                        placeholder="Server-assembled prompt preview…"
                      />
                      <p className="text-[10px] text-slate-500">
                        {displayedApiPrompt.length.toLocaleString()} characters
                        {displayedApiPrompt.length > 8000 && (
                          <span className="text-amber-400 ml-2">Long prompt — may increase block risk</span>
                        )}
                      </p>
                      <div className="flex flex-wrap items-center gap-4">
                        <div
                          className="flex items-center gap-2 cursor-pointer"
                          onClick={() => {
                            const on = !useCustomApiPrompt
                            setUseCustomApiPrompt(on)
                            if (on && !apiPromptOverride.trim()) {
                              setApiPromptOverride(apiPromptPreview)
                            }
                          }}
                        >
                          <Checkbox
                            id="useCustomApiPrompt"
                            checked={useCustomApiPrompt}
                            onCheckedChange={(checked) => {
                              const on = checked === true
                              setUseCustomApiPrompt(on)
                              if (on && !apiPromptOverride.trim()) {
                                setApiPromptOverride(apiPromptPreview)
                              }
                            }}
                            onClick={(e) => e.stopPropagation()}
                          />
                          <span className="text-xs text-slate-300">Use custom API prompt</span>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="text-xs h-8 border-slate-600"
                          onClick={() => {
                            setUseCustomApiPrompt(false)
                            setApiPromptOverride('')
                            void fetchApiPromptPreview()
                          }}
                        >
                          Reset to preview
                        </Button>
                      </div>
                    </div>
                  </div>
                </AccordionContent>
              </AccordionItem>
            </Accordion>

            {/* Footer Actions */}
            <div className="mt-auto flex gap-3 pt-4">
              <Button 
                variant="outline" 
                onClick={onClose}
                className="bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
              >
                {tc('cancel')}
              </Button>
              <Button 
                className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
                onClick={() => handleGenerate()}
                disabled={!canGenerateWithCustomPrompt || isUpdatingPrompts}
              >
                {isUpdatingPrompts ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Updating prompts…
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 mr-2" />
                    {generateButtonLabel}
                  </>
                )}
              </Button>
            </div>
          </div>

        </div>
        
        {/* Direction Dialog for prompt review and modification */}
        <DirectionDialog
          isOpen={isDirectionDialogOpen}
          onClose={() => setIsDirectionDialogOpen(false)}
          currentPrompt={visualPrompt}
          onPromptChange={(newPrompt) => {
            setVisualPrompt(newPrompt)
          }}
          mode={mode}
          hasStartFrame={!!effectiveStartFrameUrl}
          hasEndFrame={false}
        />
      </DialogContent>
    </Dialog>

    {keyframeEdit && onSaveEditedKeyframe && (
      <ImageEditModal
        open={!!keyframeEdit}
        onOpenChange={(o) => {
          if (!o) setKeyframeEdit(null)
        }}
        imageUrl={keyframeEdit.url}
        imageType="scene"
        aspectRatio="16:9"
        title="Edit Frame"
        objectReferences={objectReferences.filter(
          (ref): ref is { id: string; name: string; imageUrl: string; description?: string } =>
            !!ref.imageUrl
        )}
        subjectReference={(() => {
          const firstLine = segment.dialogueLines?.find((d) => d.covered !== false)
          const charName = firstLine?.character
          if (!charName) return undefined
          const char = characterReferences.find((c) => c.name === charName)
          if (!char?.referenceImage) return undefined
          return {
            imageUrl: char.referenceImage,
            description: char.description || charName,
          }
        })()}
        onSave={(newUrl) => {
          onSaveEditedKeyframe(sceneId, segment.segmentId, keyframeEdit.frameType, newUrl)
          setKeyframeEdit(null)
        }}
      />
    )}
    </>
  )
}

export function StandardTakeDialog(props: Omit<DirectorDialogProps, 'variant'>) {
  return <DirectorDialog {...props} variant="standard" />
}

export function CreativeTakeDialog(props: Omit<DirectorDialogProps, 'variant'>) {
  return <DirectorDialog {...props} variant="creative" />
}

export default DirectorDialog
