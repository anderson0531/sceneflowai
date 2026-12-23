'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Clock,
  Eye,
  Film,
  Globe,
  Hash,
  Info,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Scissors,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Target,
  TrendingUp,
  Video,
  Volume2,
  Wand2,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { getLanguageName } from '@/constants/languages'
import type { StillDirectorPatch } from '@/lib/intelligence/beat-still-director-fallback'
import type { ProjectLookbook } from '@/lib/intelligence/project-lookbook-fallback'
import {
  ANOMALY_CATEGORY_LABELS,
  FLOWDIRECTOR_STAGE_LABELS,
  FLOWDIRECTOR_TOLERANCE_PRESETS,
  RECOMMENDATION_CATEGORY_LABELS,
  applyFlowDirectorMixerRecommendationsToProductionData,
  applyShotDirectorRecommendationsToScenes,
  evaluateFlowDirectorReviewCurrency,
  evaluateScoreForTolerance,
  formatMixerPatchSummaryEntries,
  getSceneVideoReviewsByStageForLanguage,
  mergeShotDirectorPatches,
  normalizeRecommendationMixerPatch,
  normalizeRecommendationShotPatch,
  normalizeReviewLanguageCode,
  normalizeToleranceTier,
  resolveBeatForRecommendation,
  resolveDisplayVisualDimensions,
  resolveFlowDirectorShotFix,
  resolveSegmentForRecommendation,
  resolveToleranceAdjustedScore,
  resolveToleranceAdjustedShotStatus,
  revertFlowDirectorMixerSnapshot,
  reviewStageFromSource,
  setSceneVideoReviewForStage,
  type AnomalyOrigin,
  type AnomalySeverity,
  type FlowDirectorMixerEditSnapshot,
  type FlowDirectorReviewStage,
  type FlowDirectorToleranceTier,
  type SceneVideoAnomaly,
  type SceneVideoRecommendation,
  type SceneVideoReviewResult,
  type SceneVideoReviewSourceMode,
  type ShotReviewAssessment,
} from '@/lib/intelligence/scene-video-reviewer-types'
import {
  isLanguageClipTarget,
  resolveLanguageClipPlayback,
} from '@/lib/scene/languageClipVersions'
import { getSceneBeats, isBeatExcluded } from '@/lib/script/beatMigration'

// ============================================================================
// Props & Types
// ============================================================================

export interface SceneVideoReviewerPanelProps {
  projectId?: string
  sceneId: string
  sceneNumber: number
  sceneIndex: number
  scene: Record<string, any>
  scenes: any[]
  script: any
  onScriptChange?: (updatedScript: any) => void
  /** Production data for this scene (segments, productionStreams, renderedSceneUrl) */
  productionData?: {
    segments?: Array<Record<string, any>>
    productionStreams?: Array<Record<string, any>>
    renderedSceneUrl?: string | null
  } | null
  onSegmentPromptChange?: (
    sceneId: string,
    segmentId: string,
    newPrompt: string
  ) => void
  onProductionDataChange?: (
    sceneId: string,
    updatedData: Record<string, any>
  ) => void
  characters?: Array<{
    id?: string
    name: string
    description?: string
    appearanceDescription?: string
    referenceImage?: string
    type?: string
  }>
  locationReferences?: Array<{
    id: string
    name?: string
    location?: string
    description?: string
    imageUrl?: string
    sceneNumbers?: number[]
  }>
  objectReferences?: Array<{
    id: string
    name: string
    description?: string
    imageUrl?: string
    sceneNumbers?: number[]
  }>
  promptComposition?: {
    artStyleAnchor?: string
    lookbook?: ProjectLookbook
  }
  /** Opens Direct Shot (BeatDirectorDialog) for a specific beat with optional instruction & patch */
  onOpenDirectShotWithRecommendation?: (args: {
    beatId: string
    instruction: string
    patch?: StillDirectorPatch
    safety?: boolean
  }) => void
  /** Opens Scene Director (SceneEditorModalV2) with selected scene-level recommendations */
  onEditSceneWithRecommendations?: (
    sceneIdx: number,
    recommendations: string[],
    options?: {
      revisionDepth?: 'light' | 'moderate' | 'deep'
      PreserveBeatCount?: boolean
      recSource?: 'director' | 'audience'
    }
  ) => void
  /** Jump to the Audio tab for audio/lip-sync pickups. */
  onOpenAudioTab?: () => void
  /** Jump to the Mixer tab for scene-level sync/timing pickups. */
  onOpenMixerTab?: () => void
  /** Regenerate a shot's still frame directly after applying a FlowDirector pickup. */
  onRegenerateBeatStill?: (beatId: string) => void | Promise<void>
  /** Retake a shot's video clip directly after applying a FlowDirector pickup. */
  onRegenerateBeatClip?: (beatId: string) => void
  /** Callback when a new review is completed so parent can sync state if needed */
  onReviewComplete?: (review: SceneVideoReviewResult) => void
  /** Currently selected scene language code (e.g. 'en', 'es') */
  selectedLanguage?: string
  /** Available language codes for this scene */
  availableLanguages?: string[]
  /** Callback when user switches language inside FlowDirector */
  onLanguageChange?: (language: string) => void
  /** Stored scene line translations keyed by language code */
  sceneTranslations?: Record<
    string,
    Array<{ narration?: string; dialogue?: string[] }>
  >
  className?: string
}

export interface SceneVideoReviewerDialogProps extends SceneVideoReviewerPanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

type RecommendationFilter = 'all' | 'shot_director' | 'scene_director' | 'audio_mixer' | 'unapplied'

const FLOWDIRECTOR_TOLERANCE_STORAGE_KEY = 'sceneflow-flowdirector-tolerance'
const FLOWDIRECTOR_SHOW_SCORES_STORAGE_KEY = 'sceneflow-flowdirector-show-scores'

// ============================================================================
// Formatting & Styling Helpers
// ============================================================================

function readStoredToleranceTier(): FlowDirectorToleranceTier {
  if (typeof window === 'undefined') return 'standard'
  try {
    const raw = window.localStorage.getItem(FLOWDIRECTOR_TOLERANCE_STORAGE_KEY)
    return raw ? normalizeToleranceTier(raw) : 'standard'
  } catch {
    return 'standard'
  }
}

function readStoredShowNumericScores(): boolean {
  if (typeof window === 'undefined') return true
  try {
    const raw = window.localStorage.getItem(FLOWDIRECTOR_SHOW_SCORES_STORAGE_KEY)
    return raw === 'false' ? false : true
  } catch {
    return true
  }
}

function getSeverityBadge(severity: AnomalySeverity): {
  label: string
  className: string
} {
  switch (severity) {
    case 'critical':
      return {
        label: 'Critical',
        className: 'border-rose-500/50 bg-rose-500/20 text-rose-200',
      }
    case 'major':
      return {
        label: 'Major',
        className: 'border-amber-500/50 bg-amber-500/20 text-amber-200',
      }
    default:
      return {
        label: 'Minor',
        className: 'border-sky-500/40 bg-sky-500/15 text-sky-200',
      }
  }
}

function getOriginBadge(origin: AnomalyOrigin): {
  label: string
  hint: string
  className: string
} {
  switch (origin) {
    case 'frame':
      return {
        label: 'Keyframe Origin',
        hint: 'Originated in the start still frame — update Shot Direction & regenerate keyframe',
        className: 'border-cyan-500/40 bg-cyan-950/60 text-cyan-200',
      }
    case 'motion':
      return {
        label: 'Motion / Clip Origin',
        hint: 'Introduced during video clip generation — update Shot Direction motion/negative prompt & retake clip',
        className: 'border-purple-500/40 bg-purple-950/60 text-purple-200',
      }
    case 'script':
      return {
        label: 'Script / Pacing Origin',
        hint: 'Structural or dialogue issue in the scene script — route to Scene Director',
        className: 'border-indigo-500/40 bg-indigo-950/60 text-indigo-200',
      }
    case 'audio':
      return {
        label: 'Audio / Sync Origin',
        hint: 'Timing or lip-sync mismatch between audio and visual track',
        className: 'border-emerald-500/40 bg-emerald-950/60 text-emerald-200',
      }
    default:
      return {
        label: 'Frame + Motion',
        hint: 'Affects both keyframe composition and clip motion',
        className: 'border-teal-500/40 bg-teal-950/60 text-teal-200',
      }
  }
}

function parseStartSecFromTimecode(tc?: string): number | null {
  if (!tc) return null
  const match = tc.match(/(\d{1,2}):(\d{2})/)
  if (!match) return null
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10)
}

function formatPatchSummaryEntries(
  patch?: StillDirectorPatch
): Array<{ label: string; value: string }> {
  if (!patch) return []
  const entries: Array<{ label: string; value: string }> = []
  const add = (label: string, val?: string) => {
    if (val && val.trim()) entries.push({ label, value: val.trim() })
  }
  add('Shot Type', patch.shotType)
  add('Camera Angle', patch.cameraAngle)
  add('Camera Movement', patch.cameraMovement)
  add('Frozen Moment', patch.frozenMoment || patch.actionFraming)
  add('Action', patch.actionDescription)
  add('Blocking', patch.blocking)
  add('Gaze', patch.gaze)
  add('Emotion', patch.emotion)
  add('Prop Interaction', patch.propInteraction)
  add('Lighting', patch.lightingAccent)
  if (Array.isArray(patch.castInFrame) && patch.castInFrame.length > 0) {
    add('Cast in Frame', patch.castInFrame.join(', '))
  }
  if (Array.isArray(patch.keyProps) && patch.keyProps.length > 0) {
    add('Key Props', patch.keyProps.join(', '))
  }
  return entries
}

// ============================================================================
// Main Component: SceneVideoReviewerPanel
// ============================================================================

export function SceneVideoReviewerPanel({
  projectId,
  sceneId,
  sceneNumber,
  sceneIndex,
  scene,
  scenes,
  script,
  onScriptChange,
  productionData,
  onSegmentPromptChange,
  onProductionDataChange,
  characters = [],
  locationReferences = [],
  objectReferences = [],
  promptComposition,
  onOpenDirectShotWithRecommendation,
  onEditSceneWithRecommendations,
  onOpenAudioTab,
  onOpenMixerTab,
  onRegenerateBeatStill,
  onRegenerateBeatClip,
  onReviewComplete,
  selectedLanguage,
  availableLanguages,
  onLanguageChange,
  sceneTranslations,
  className = '',
}: SceneVideoReviewerPanelProps) {
  const normalizedPropLanguage = normalizeReviewLanguageCode(selectedLanguage || 'en')
  const [reviewLanguage, setReviewLanguage] = useState<string>(normalizedPropLanguage)
  const [toleranceTier, setToleranceTier] = useState<FlowDirectorToleranceTier>(() =>
    readStoredToleranceTier()
  )
  const [showNumericScores, setShowNumericScores] = useState<boolean>(() =>
    readStoredShowNumericScores()
  )
  const [localStageReviews, setLocalStageReviews] = useState<
    Record<string, Partial<Record<FlowDirectorReviewStage, SceneVideoReviewResult>>>
  >(() => ({
    [normalizedPropLanguage]: getSceneVideoReviewsByStageForLanguage(scene, normalizedPropLanguage),
  }))

  const [isReviewing, setIsReviewing] = useState(false)
  const [sourceMode, setSourceMode] = useState<SceneVideoReviewSourceMode>(() => {
    const initialByStage = getSceneVideoReviewsByStageForLanguage(scene, normalizedPropLanguage)
    if (initialByStage.scene) return 'rendered_mp4'
    if (initialByStage.clips) return 'shot_clips'
    if (initialByStage.stills) return 'stills'
    return 'stills'
  })
  const [hasUserChosenSourceMode, setHasUserChosenSourceMode] = useState(false)
  const [selectedStreamId, setSelectedStreamId] = useState<string>('')
  const [recFilter, setRecFilter] = useState<RecommendationFilter>('all')
  const [selectedRecIds, setSelectedRecIds] = useState<Set<string>>(new Set())
  const [mixerSnapshotsByRecId, setMixerSnapshotsByRecId] = useState<
    Record<string, FlowDirectorMixerEditSnapshot>
  >({})
  const [applyingRecId, setApplyingRecId] = useState<string | null>(null)
  const [isApplyingBatch, setIsApplyingBatch] = useState(false)
  const [applyingProgress, setApplyingProgress] = useState<{
    current: number
    total: number
    shotNumber?: number
    title?: string
  } | null>(null)
  const [selectedShotNumber, setSelectedShotNumber] = useState<number>(1)
  const [monitorMode, setMonitorMode] = useState<'stills' | 'clips' | 'scene'>('stills')
  const [monitorStillRole, setMonitorStillRole] = useState<'start' | 'end'>('start')
  const [expandedRecIds, setExpandedRecIds] = useState<Set<string>>(new Set())
  const videoRef = useRef<HTMLVideoElement | null>(null)

  const activeStage: FlowDirectorReviewStage = reviewStageFromSource(sourceMode)

  const stageReviewsForLanguage: Partial<Record<FlowDirectorReviewStage, SceneVideoReviewResult>> =
    useMemo(() => {
      const persisted = getSceneVideoReviewsByStageForLanguage(scene, reviewLanguage)
      const local = localStageReviews[reviewLanguage] ?? {}
      const merged: Partial<Record<FlowDirectorReviewStage, SceneVideoReviewResult>> = {
        ...persisted,
      }
      for (const stage of ['stills', 'clips', 'scene'] as const) {
        const localRev = local[stage]
        if (!localRev) continue
        const persistedRev = merged[stage]
        const localMs = Date.parse(localRev.generatedAt || '') || 0
        const persistedMs = Date.parse(persistedRev?.generatedAt || '') || 0
        if (!persistedRev || localMs >= persistedMs) {
          merged[stage] = localRev
        }
      }
      return merged
    }, [localStageReviews, reviewLanguage, scene])

  const review: SceneVideoReviewResult | null = stageReviewsForLanguage[activeStage] ?? null

  const handleToleranceChange = useCallback((nextTier: FlowDirectorToleranceTier) => {
    setToleranceTier(nextTier)
    try {
      window.localStorage.setItem(FLOWDIRECTOR_TOLERANCE_STORAGE_KEY, nextTier)
    } catch {
      // ignore storage errors
    }
  }, [])

  const handleToggleShowNumericScores = useCallback(() => {
    setShowNumericScores((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(FLOWDIRECTOR_SHOW_SCORES_STORAGE_KEY, String(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }, [])

  // Keep reviewLanguage synced when parent selectedLanguage changes
  useEffect(() => {
    setReviewLanguage(normalizedPropLanguage)
  }, [normalizedPropLanguage])

  // Reset local review cache when switching scenes
  useEffect(() => {
    setLocalStageReviews({
      [normalizedPropLanguage]: getSceneVideoReviewsByStageForLanguage(
        scene,
        normalizedPropLanguage
      ),
    })
  }, [sceneId])

  useEffect(() => {
    const persisted = getSceneVideoReviewsByStageForLanguage(scene, reviewLanguage)
    if (Object.keys(persisted).length > 0) {
      setLocalStageReviews((prev) => ({
        ...prev,
        [reviewLanguage]: {
          ...(prev[reviewLanguage] ?? {}),
          ...persisted,
        },
      }))
    }
  }, [scene?.videoReviewsByStage, scene?.videoReviewsByLanguage, scene?.videoReview, sceneId, reviewLanguage])

  const setReviewForStageAndLanguage = useCallback(
    (lang: string, stage: FlowDirectorReviewStage, nextRev: SceneVideoReviewResult) => {
      const norm = normalizeReviewLanguageCode(lang)
      setLocalStageReviews((prev) => ({
        ...prev,
        [norm]: {
          ...(prev[norm] ?? {}),
          [stage]: {
            ...nextRev,
            reviewedLanguage: norm,
            reviewedStage: stage,
          },
        },
      }))
    },
    []
  )

  const handleSelectLanguage = useCallback(
    (lang: string) => {
      const norm = normalizeReviewLanguageCode(lang)
      setReviewLanguage(norm)
      setSelectedStreamId('')
      onLanguageChange?.(norm)
    },
    [onLanguageChange]
  )

  // Auto-select unapplied high-priority recommendations when a fresh review arrives or stage/language switches
  useEffect(() => {
    if (!review?.recommendations) {
      setSelectedRecIds(new Set())
      return
    }
    const initialSelected = new Set<string>()
    for (const rec of review.recommendations) {
      if (!rec.applied && (rec.priority === 'high' || rec.priority === 'medium')) {
        initialSelected.add(rec.id)
      }
    }
    setSelectedRecIds(initialSelected)
  }, [review?.generatedAt, reviewLanguage, activeStage])

  // Extract segments, streams, and beats for readiness counters and monitor playback
  const segments = useMemo(() => {
    if (Array.isArray(productionData?.segments) && productionData!.segments.length > 0) {
      return productionData!.segments
    }
    if (Array.isArray(scene?.segments)) {
      return scene.segments
    }
    return []
  }, [productionData?.segments, scene?.segments])

  const completedStreams = useMemo(() => {
    const raw =
      Array.isArray(productionData?.productionStreams) &&
      productionData!.productionStreams.length > 0
        ? productionData!.productionStreams
        : Array.isArray(scene?.productionStreams)
          ? scene.productionStreams
          : []
    return raw.filter((s: any) => s && s.mp4Url && s.status === 'complete')
  }, [productionData?.productionStreams, scene?.productionStreams])

  // Discover all language versions available for this scene
  const availableReviewLanguages = useMemo(() => {
    const codes = new Set<string>(['en'])
    if (Array.isArray(availableLanguages)) {
      for (const l of availableLanguages) {
        if (l) codes.add(normalizeReviewLanguageCode(l))
      }
    }
    for (const s of completedStreams) {
      if (s?.language) codes.add(normalizeReviewLanguageCode(s.language))
    }
    for (const seg of segments) {
      if (seg?.languageVersions && typeof seg.languageVersions === 'object') {
        for (const l of Object.keys(seg.languageVersions)) {
          if (l) codes.add(normalizeReviewLanguageCode(l))
        }
      }
    }
    if (scene?.dialogueAudio && typeof scene.dialogueAudio === 'object' && !Array.isArray(scene.dialogueAudio)) {
      for (const l of Object.keys(scene.dialogueAudio)) {
        if (l) codes.add(normalizeReviewLanguageCode(l))
      }
    }
    if (scene?.narrationAudio && typeof scene.narrationAudio === 'object' && !Array.isArray(scene.narrationAudio)) {
      for (const l of Object.keys(scene.narrationAudio)) {
        if (l) codes.add(normalizeReviewLanguageCode(l))
      }
    }
    for (const l of Object.keys(localStageReviews)) {
      if (l) codes.add(normalizeReviewLanguageCode(l))
    }
    if (reviewLanguage) {
      codes.add(normalizeReviewLanguageCode(reviewLanguage))
    }
    const list = Array.from(codes)
    return ['en', ...list.filter((c) => c !== 'en')]
  }, [
    availableLanguages,
    completedStreams,
    segments,
    scene?.dialogueAudio,
    scene?.narrationAudio,
    localStageReviews,
    reviewLanguage,
  ])

  const completedStreamsForLanguage = useMemo(() => {
    return completedStreams.filter(
      (s: any) => normalizeReviewLanguageCode(s?.language || 'en') === reviewLanguage
    )
  }, [completedStreams, reviewLanguage])

  const renderedSceneUrl =
    reviewLanguage === 'en'
      ? productionData?.renderedSceneUrl || scene?.renderedSceneUrl || null
      : null

  const activeBeats = useMemo(() => {
    return getSceneBeats(scene || {}).filter((b) => !isBeatExcluded(b))
  }, [scene])

  const shotMediaItems = useMemo(() => {
    const count = Math.max(activeBeats.length, segments.length)
    const isLocalizedTarget = isLanguageClipTarget(reviewLanguage)
    const items: Array<{
      shotNumber: number
      beatId?: string
      segmentId?: string
      videoUrl?: string
      usingMasterFallback?: boolean
      frameUrl?: string
      endFrameUrl?: string
      label: string
    }> = []

    for (let i = 0; i < count; i++) {
      const beat = activeBeats[i]
      const seg =
        (beat ? segments.find((s: any) => s.beatId === beat.beatId) : undefined) ??
        segments[i]
      const latestTakeUrl =
        Array.isArray(seg?.takes) && seg.takes.length > 0
          ? seg.takes[seg.takes.length - 1]?.assetUrl
          : undefined
      const masterUrl = seg?.activeAssetUrl || latestTakeUrl || undefined
      const masterIsVideo =
        !!masterUrl &&
        (seg?.assetType === 'video' ||
          /\.(mp4|webm|mov)(\?|$)/i.test(masterUrl) ||
          seg?.status === 'COMPLETE' ||
          seg?.status === 'UPLOADED')

      let videoUrl: string | undefined = masterIsVideo ? masterUrl : undefined
      let usingMasterFallback = false

      if (isLocalizedTarget && seg) {
        const playback = resolveLanguageClipPlayback(seg as any, reviewLanguage)
        if (!playback.usingMaster && playback.url) {
          videoUrl = playback.url
          usingMasterFallback = false
        } else if (masterIsVideo && masterUrl) {
          videoUrl = masterUrl
          usingMasterFallback = true
        } else {
          videoUrl = undefined
          usingMasterFallback = false
        }
      }

      const frameUrl =
        seg?.startFrameUrl ||
        seg?.references?.startFrameUrl ||
        beat?.storyboardStartImageUrl ||
        beat?.storyboardImageUrl ||
        undefined
      const endFrameUrl =
        seg?.endFrameUrl ||
        seg?.references?.endFrameUrl ||
        beat?.storyboardEndImageUrl ||
        undefined
      const speakerName = (beat as any)?.character || beat?.speaker
      items.push({
        shotNumber: i + 1,
        beatId: beat?.beatId || seg?.beatId,
        segmentId: seg?.segmentId,
        videoUrl,
        usingMasterFallback,
        frameUrl,
        endFrameUrl,
        label:
          (beat?.kind === 'spoken' ||
            (beat?.kind as string) === 'dialogue' ||
            (beat?.kind as string) === 'narration') &&
          speakerName
            ? `Shot ${i + 1} · ${speakerName}`
            : `Shot ${i + 1}`,
      })
    }
    return items
  }, [activeBeats, segments, reviewLanguage])

  const readyClipCount = useMemo(
    () => shotMediaItems.filter((item) => !!item.videoUrl).length,
    [shotMediaItems]
  )
  const localizedClipCount = useMemo(
    () =>
      shotMediaItems.filter((item) => !!item.videoUrl && !item.usingMasterFallback)
        .length,
    [shotMediaItems]
  )
  const readyKeyframeCount = useMemo(
    () => shotMediaItems.filter((item) => !!item.frameUrl).length,
    [shotMediaItems]
  )
  const hasRenderedStream =
    completedStreamsForLanguage.length > 0 || !!renderedSceneUrl

  const activeStreamUrl = useMemo(() => {
    if (selectedStreamId) {
      const found = completedStreams.find((s: any) => s.id === selectedStreamId)
      if (found?.mp4Url) return found.mp4Url as string
    }
    const videoStream = completedStreamsForLanguage.find(
      (s: any) => s.streamType === 'video'
    )
    return (
      (videoStream?.mp4Url as string | undefined) ||
      (completedStreamsForLanguage[completedStreamsForLanguage.length - 1]?.mp4Url as
        | string
        | undefined) ||
      renderedSceneUrl ||
      review?.reviewedVideoUrl ||
      null
    )
  }, [
    completedStreams,
    completedStreamsForLanguage,
    selectedStreamId,
    renderedSceneUrl,
    review?.reviewedVideoUrl,
  ])

  // Auto-select the highest ready production stage (Scene -> Clips -> Stills) until user explicitly picks one
  useEffect(() => {
    if (hasUserChosenSourceMode) return
    if (hasRenderedStream) {
      setSourceMode('rendered_mp4')
      setMonitorMode('scene')
    } else if (readyClipCount > 0) {
      setSourceMode('shot_clips')
      setMonitorMode('clips')
    } else {
      setSourceMode('stills')
      setMonitorMode('stills')
    }
  }, [hasUserChosenSourceMode, hasRenderedStream, readyClipCount])

  const handleSelectSourceMode = (mode: 'stills' | 'shot_clips' | 'rendered_mp4') => {
    setHasUserChosenSourceMode(true)
    setSourceMode(mode)
    if (mode === 'stills') setMonitorMode('stills')
    else if (mode === 'shot_clips') setMonitorMode('clips')
    else if (mode === 'rendered_mp4') setMonitorMode('scene')
  }

  const seekOrFocusShot = useCallback(
    (shotNumber?: number, timecode?: string) => {
      if (typeof shotNumber === 'number' && shotNumber >= 1) {
        setSelectedShotNumber(shotNumber)
      }
      const sec = parseStartSecFromTimecode(timecode)
      if (monitorMode === 'scene' && videoRef.current && sec !== null) {
        try {
          videoRef.current.currentTime = sec
          void videoRef.current.play().catch(() => {})
        } catch {
          // Ignore seek errors before metadata loaded
        }
      }
    },
    [monitorMode]
  )

  // ============================================================================
  // Run Multimodal Scene Review
  // ============================================================================

  const handleRunReview = async () => {
    setIsReviewing(true)
    const targetLanguage = normalizeReviewLanguageCode(reviewLanguage)
    const targetLanguageName = getLanguageName(targetLanguage)
    const storedSceneTranslation =
      targetLanguage !== 'en'
        ? sceneTranslations?.[targetLanguage]?.[sceneIndex] ?? undefined
        : undefined
    try {
      const response = await fetch('/api/vision/review-scene-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          sceneIndex,
          sceneId,
          language: targetLanguage,
          sourceMode,
          toleranceTier,
          streamId: selectedStreamId || undefined,
          sceneOverride: scene,
          sceneTranslation: storedSceneTranslation,
          segments,
          productionStreams: completedStreams,
          renderedSceneUrl,
          references: {
            characters,
            locationReferences,
            objectReferences,
          },
          // Anchor ONLY against the previous review of the SAME stage & language
          previousArScore: stageReviewsForLanguage[activeStage]?.arScore,
        }),
      })
      const data = await response.json()
      if (!response.ok || !data.review) {
        throw new Error(data.error || 'Scene video review failed')
      }
      const rawReview = data.review as SceneVideoReviewResult
      const resolvedStage: FlowDirectorReviewStage =
        rawReview.reviewedStage ?? reviewStageFromSource(rawReview.reviewedSource)
      const nextReview: SceneVideoReviewResult = {
        ...rawReview,
        reviewedLanguage: targetLanguage,
        reviewedLanguageLabel: targetLanguageName,
        reviewedStage: resolvedStage,
        toleranceTier: rawReview.toleranceTier ?? toleranceTier,
      }
      setReviewForStageAndLanguage(targetLanguage, resolvedStage, nextReview)
      onReviewComplete?.(nextReview)

      // Persist review onto in-memory script scenes (per-stage + per-language maps)
      if (onScriptChange && Array.isArray(scenes) && scenes[sceneIndex]) {
        const nextScenes = [...scenes]
        nextScenes[sceneIndex] = setSceneVideoReviewForStage(
          nextScenes[sceneIndex],
          targetLanguage,
          resolvedStage,
          nextReview
        )
        onScriptChange({
          ...script,
          script: script?.script
            ? { ...script.script, scenes: nextScenes }
            : undefined,
          ...(script?.script ? {} : { scenes: nextScenes }),
        })
      }

      const verdict = evaluateScoreForTolerance(nextReview.arScore, toleranceTier)
      toast.success(
        `Scene ${sceneNumber} ${FLOWDIRECTOR_STAGE_LABELS[resolvedStage]} (${targetLanguage.toUpperCase()}) reviewed — ${
          showNumericScores ? `${nextReview.arScore}/100 · ` : ''
        }${verdict.label}`
      )
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to run multimodal scene review'
      )
    } finally {
      setIsReviewing(false)
    }
  }

  // ============================================================================
  // Apply Recommendations (Shot Director & Scene Director)
  // ============================================================================

  /**
   * Request AI Shot Director patch refinement via `/api/scene/direct-beat-still`
   * and merge with the recommendation's structured `shotPatch`.
   */
  const resolveRefinedShotPatch = async (
    rec: SceneVideoRecommendation,
    beatId: string
  ): Promise<StillDirectorPatch> => {
    const basePatch = normalizeRecommendationShotPatch(rec.shotPatch)
    if (!projectId) {
      return basePatch || { blocking: rec.directorInstruction }
    }
    try {
      const response = await fetch('/api/scene/direct-beat-still', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          sceneIndex,
          beatId,
          mode: 'rewrite',
          userDirection: rec.directorInstruction,
        }),
      })
      if (response.ok) {
        const data = await response.json()
        const aiPatch = normalizeRecommendationShotPatch(data.patch)
        return mergeShotDirectorPatches(basePatch, aiPatch)
      }
    } catch (err) {
      console.warn('[SceneVideoReviewer] Using baseline shotPatch after API fallback:', err)
    }
    return basePatch || { blocking: rec.directorInstruction }
  }

  const applyShotRecommendationsList = async (
    recsToApply: SceneVideoRecommendation[]
  ) => {
    const shotRecs = recsToApply.filter((r) => r.target === 'shot_director')
    if (shotRecs.length === 0) return
    if (!onScriptChange) {
      toast.error('Scene is in read-only mode.')
      return
    }

    const total = shotRecs.length
    const firstShotNum = shotRecs[0]?.shotNumber
    const toastId = toast.loading(
      total === 1
        ? `Applying Shot Director fix${firstShotNum ? ` to Shot #${firstShotNum}` : ''} — updating direction & prompts...`
        : `Applying ${total} Shot Director fixes (1/${total}) — updating direction & prompts...`
    )

    setIsApplyingBatch(true)
    setApplyingProgress({
      current: 1,
      total,
      shotNumber: firstShotNum,
      title: shotRecs[0]?.title,
    })

    try {
      const resolvedItems: Array<{
        recommendation: SceneVideoRecommendation
        resolvedPatch?: StillDirectorPatch
      }> = []

      for (let i = 0; i < shotRecs.length; i++) {
        const rec = shotRecs[i]
        const resolvedBeat = resolveBeatForRecommendation(scene, rec, segments as any)
        if (!resolvedBeat) continue
        const targetShotNumber = rec.shotNumber ?? resolvedBeat.beatIndex + 1
        setApplyingRecId(rec.id)
        setApplyingProgress({
          current: i + 1,
          total,
          shotNumber: targetShotNumber,
          title: rec.title,
        })
        if (total > 1) {
          toast.loading(
            `Applying Shot Director fix ${i + 1} of ${total}${targetShotNumber ? ` (Shot #${targetShotNumber})` : ''} — updating direction & prompts...`,
            { id: toastId }
          )
        }
        const refinedPatch = await resolveRefinedShotPatch(rec, resolvedBeat.beat.beatId)
        resolvedItems.push({
          recommendation: {
            ...rec,
            beatId: resolvedBeat.beat.beatId,
          },
          resolvedPatch: refinedPatch,
        })
      }

      if (resolvedItems.length === 0) {
        toast.error('Could not match recommendations to active shots in this scene.', {
          id: toastId,
        })
        return
      }

      const appliedAt = new Date().toISOString()
      const result = applyShotDirectorRecommendationsToScenes({
        scenes,
        sceneIdx: sceneIndex,
        recommendations: resolvedItems,
        characters: characters.map((c) => ({
          id: c.id,
          name: c.name,
          referenceImage: c.referenceImage,
          type: c.type,
        })),
        locationReferences: locationReferences.map((l) => ({ id: l.id })),
        objectReferences: objectReferences.map((o) => ({ id: o.id, name: o.name })),
        promptComposition,
        segments: segments as any,
      })

      // Mark applied on the review state as well
      const appliedSet = new Set(result.appliedIds)
      const appliedBeatSet = new Set(result.updatedBeatIds)
      const updatedReview: SceneVideoReviewResult | null = review
        ? {
            ...review,
            shotBreakdown: review.shotBreakdown.map((shot) =>
              shot.beatId && appliedBeatSet.has(shot.beatId)
                ? { ...shot, fixApplied: true, fixAppliedAt: appliedAt }
                : shot
            ),
            recommendations: review.recommendations.map((r) =>
              appliedSet.has(r.id) ? { ...r, applied: true, appliedAt } : r
            ),
          }
        : null

      if (updatedReview) {
        setReviewForStageAndLanguage(reviewLanguage, activeStage, updatedReview)
        result.scenes[sceneIndex] = setSceneVideoReviewForStage(
          result.scenes[sceneIndex],
          reviewLanguage,
          activeStage,
          updatedReview
        )
      }

      // Update script state (updates beatDirection, storyboardImagePrompt, and scene.segments)
      onScriptChange({
        ...script,
        script: script?.script
          ? { ...script.script, scenes: result.scenes }
          : undefined,
        ...(script?.script ? {} : { scenes: result.scenes }),
      })

      // Atomically synchronize sceneProductionData segments (generatedPrompt, videoPrompt,
      // negativePrompt, and isStale: true) WITHOUT calling onSegmentPromptChange (which would
      // freeze userEditedPrompt and override Frames-vs-References prompt compilation).
      if (
        result.segmentPromptUpdates.length > 0 &&
        onProductionDataChange &&
        productionData &&
        Array.isArray(productionData.segments)
      ) {
        const updatedProdSegments = productionData.segments.map((seg: any) => {
          const match = result.segmentPromptUpdates.find(
            (u) => u.segmentId === seg.segmentId || (u.beatId && u.beatId === seg.beatId)
          )
          if (!match) return seg
          const existingNeg = typeof seg.negativePrompt === 'string' ? seg.negativePrompt.trim() : ''
          const mergedNeg = match.negativePrompt
            ? existingNeg && !existingNeg.includes(match.negativePrompt)
              ? `${existingNeg}, ${match.negativePrompt}`
              : match.negativePrompt
            : existingNeg || undefined
          return {
            ...seg,
            isStale: true,
            ...(match.videoPrompt
              ? { videoPrompt: match.videoPrompt, generatedPrompt: match.videoPrompt }
              : {}),
            ...(mergedNeg ? { negativePrompt: mergedNeg } : {}),
          }
        })
        onProductionDataChange(sceneId, {
          ...productionData,
          segments: updatedProdSegments,
        })
      }

      // Deselect applied IDs
      setSelectedRecIds((prev) => {
        const next = new Set(prev)
        for (const id of result.appliedIds) next.delete(id)
        return next
      })

      toast.success(
        result.appliedIds.length === 1
          ? 'Applied Shot Director fix — direction & prompts updated. Regenerate the still or retake the clip to refresh visuals.'
          : `Applied ${result.appliedIds.length} Shot Director fixes — directions & prompts updated. Regenerate stills or retake clips to refresh visuals.`,
        { id: toastId }
      )
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to apply Shot Director recommendations.',
        { id: toastId }
      )
    } finally {
      setApplyingRecId(null)
      setApplyingProgress(null)
      setIsApplyingBatch(false)
    }
  }

  const handleApplySingleShotRecommendation = async (rec: SceneVideoRecommendation) => {
    await applyShotRecommendationsList([rec])
  }

  const handleOpenInDirectShot = (rec: SceneVideoRecommendation) => {
    const resolved = resolveBeatForRecommendation(scene, rec, segments as any)
    const beatId = resolved?.beat.beatId || rec.beatId || activeBeats[0]?.beatId
    if (!beatId) {
      toast.error('No target shot found for this recommendation.')
      return
    }
    if (onOpenDirectShotWithRecommendation) {
      onOpenDirectShotWithRecommendation({
        beatId,
        instruction: rec.directorInstruction,
        patch: normalizeRecommendationShotPatch(rec.shotPatch),
      })
    } else {
      toast.info('Direct Shot dialog is available in the Scene Direction workflow.')
    }
  }

  const handleApplySceneRecommendations = (recs: SceneVideoRecommendation[]) => {
    const sceneRecs = recs.filter((r) => r.target === 'scene_director')
    if (sceneRecs.length === 0) return
    if (!onEditSceneWithRecommendations) {
      toast.error('Scene Director is not available in this view.')
      return
    }

    const instructions = sceneRecs.map((r) => r.directorInstruction)
    const hasModerate = sceneRecs.some(
      (r) => r.revisionDepth === 'moderate' || r.revisionDepth === 'deep'
    )
    onEditSceneWithRecommendations(sceneIndex, instructions, {
      revisionDepth: hasModerate ? 'moderate' : 'light',
      PreserveBeatCount: true,
      recSource: 'audience',
    })

    const appliedAt = new Date().toISOString()
    const appliedIds = new Set(sceneRecs.map((r) => r.id))
    if (review) {
      const updatedRev: SceneVideoReviewResult = {
        ...review,
        recommendations: review.recommendations.map((r) =>
          appliedIds.has(r.id) ? { ...r, applied: true, appliedAt } : r
        ),
      }
      setReviewForStageAndLanguage(reviewLanguage, activeStage, updatedRev)
      if (onScriptChange && Array.isArray(scenes) && scenes[sceneIndex]) {
        const nextScenes = [...scenes]
        nextScenes[sceneIndex] = setSceneVideoReviewForStage(
          nextScenes[sceneIndex],
          reviewLanguage,
          activeStage,
          updatedRev
        )
        onScriptChange({
          ...script,
          script: script?.script
            ? { ...script.script, scenes: nextScenes }
            : undefined,
          ...(script?.script ? {} : { scenes: nextScenes }),
        })
      }
    }
    setSelectedRecIds((prev) => {
      const next = new Set(prev)
      for (const id of appliedIds) next.delete(id)
      return next
    })
    toast.success(
      sceneRecs.length === 1
        ? 'Sent recommendation to Scene Director.'
        : `Sent ${sceneRecs.length} recommendations to Scene Director.`
    )
  }

  const handleApplyMixerRecommendations = (recsToApply: SceneVideoRecommendation[]) => {
    const mixerRecs = recsToApply.filter((r) => Boolean(normalizeRecommendationMixerPatch(r.mixerPatch)))
    if (mixerRecs.length === 0) return
    if (!onProductionDataChange || !productionData) {
      toast.error('Production Mixer data is not available for this scene yet.')
      return
    }

    const result = applyFlowDirectorMixerRecommendationsToProductionData({
      productionData: productionData as any,
      recommendations: mixerRecs,
      scene,
      language: reviewLanguage,
    })

    if (result.appliedIds.length === 0) {
      toast.error('Could not match Mixer auto-edits to active clips in this scene.')
      return
    }

    // Persist non-destructive trims & mixer settings immediately (0 credits)
    onProductionDataChange(sceneId, result.productionData as any)

    // Capture exact undo snapshots
    setMixerSnapshotsByRecId((prev) => {
      const next = { ...prev }
      for (const snap of result.snapshots) {
        next[snap.recommendationId] = snap
      }
      return next
    })

    // Mark applied via Mixer on review & persist to scene
    const appliedAt = new Date().toISOString()
    const appliedSet = new Set(result.appliedIds)
    if (review) {
      const updatedRev: SceneVideoReviewResult = {
        ...review,
        recommendations: review.recommendations.map((r) =>
          appliedSet.has(r.id) ? { ...r, applied: true, appliedAt, appliedVia: 'mixer' } : r
        ),
      }
      setReviewForStageAndLanguage(reviewLanguage, activeStage, updatedRev)
      if (onScriptChange && Array.isArray(scenes) && scenes[sceneIndex]) {
        const nextScenes = [...scenes]
        nextScenes[sceneIndex] = setSceneVideoReviewForStage(
          nextScenes[sceneIndex],
          reviewLanguage,
          activeStage,
          updatedRev
        )
        onScriptChange({
          ...script,
          script: script?.script
            ? { ...script.script, scenes: nextScenes }
            : undefined,
          ...(script?.script ? {} : { scenes: nextScenes }),
        })
      }
    }

    setSelectedRecIds((prev) => {
      const next = new Set(prev)
      for (const id of result.appliedIds) next.delete(id)
      return next
    })

    const detail =
      result.appliedSummaries.length === 1
        ? `${result.appliedSummaries[0].shotNumber ? `Shot #${result.appliedSummaries[0].shotNumber} · ` : ''}${result.appliedSummaries[0].summary}`
        : `${result.appliedSummaries.length} non-destructive Mixer edits applied`
    toast.success(`Applied in Mixer (0 cr · Instant): ${detail}`, {
      action: onOpenMixerTab
        ? {
            label: 'Open Mixer',
            onClick: () => onOpenMixerTab(),
          }
        : undefined,
    })
  }

  const handleUndoMixerRecommendation = (rec: SceneVideoRecommendation) => {
    const snap = mixerSnapshotsByRecId[rec.id]
    if (!snap || !onProductionDataChange || !productionData) return

    const revertedData = revertFlowDirectorMixerSnapshot({
      productionData: productionData as any,
      snapshot: snap,
    })
    onProductionDataChange(sceneId, revertedData as any)

    setMixerSnapshotsByRecId((prev) => {
      const next = { ...prev }
      delete next[rec.id]
      return next
    })

    if (review) {
      const updatedRev: SceneVideoReviewResult = {
        ...review,
        recommendations: review.recommendations.map((r) =>
          r.id === rec.id ? { ...r, applied: false, appliedAt: undefined, appliedVia: undefined } : r
        ),
      }
      setReviewForStageAndLanguage(reviewLanguage, activeStage, updatedRev)
      if (onScriptChange && Array.isArray(scenes) && scenes[sceneIndex]) {
        const nextScenes = [...scenes]
        nextScenes[sceneIndex] = setSceneVideoReviewForStage(
          nextScenes[sceneIndex],
          reviewLanguage,
          activeStage,
          updatedRev
        )
        onScriptChange({
          ...script,
          script: script?.script
            ? { ...script.script, scenes: nextScenes }
            : undefined,
          ...(script?.script ? {} : { scenes: nextScenes }),
        })
      }
    }

    toast.info(`Undid Mixer auto-edit${rec.shotNumber ? ` on Shot #${rec.shotNumber}` : ''}.`)
  }

  const handleApplySelectedBatch = async () => {
    if (!review) return
    const selectedList = review.recommendations.filter((r) =>
      selectedRecIds.has(r.id)
    )
    const mixerRecs = selectedList.filter(
      (r) => r.target === 'audio_mixer' && Boolean(normalizeRecommendationMixerPatch(r.mixerPatch))
    )
    const shotRecs = selectedList.filter((r) => r.target === 'shot_director')
    const sceneRecs = selectedList.filter((r) => r.target === 'scene_director')

    setIsApplyingBatch(true)
    try {
      if (mixerRecs.length > 0) {
        handleApplyMixerRecommendations(mixerRecs)
      }
      if (shotRecs.length > 0) {
        await applyShotRecommendationsList(shotRecs)
      }
      if (sceneRecs.length > 0) {
        handleApplySceneRecommendations(sceneRecs)
      }
    } finally {
      setIsApplyingBatch(false)
    }
  }

  // ============================================================================
  // Computed Summaries & Filtering
  // ============================================================================

  const filteredRecommendations = useMemo(() => {
    const list = review?.recommendations ?? []
    return list.filter((rec) => {
      if (recFilter === 'shot_director') return rec.target === 'shot_director'
      if (recFilter === 'scene_director') return rec.target === 'scene_director'
      if (recFilter === 'audio_mixer') {
        return rec.target === 'audio_mixer' || Boolean(normalizeRecommendationMixerPatch(rec.mixerPatch))
      }
      if (recFilter === 'unapplied') return !rec.applied
      return true
    })
  }, [review?.recommendations, recFilter])

  const selectedRecommendations = useMemo(() => {
    const list = review?.recommendations ?? []
    return list.filter((r) => selectedRecIds.has(r.id))
  }, [review?.recommendations, selectedRecIds])

  const selectedMixerFixCount = useMemo(
    () =>
      selectedRecommendations.filter(
        (r) => r.target === 'audio_mixer' && Boolean(normalizeRecommendationMixerPatch(r.mixerPatch))
      ).length,
    [selectedRecommendations]
  )
  const selectedShotFixCount = useMemo(
    () => selectedRecommendations.filter((r) => r.target === 'shot_director').length,
    [selectedRecommendations]
  )
  const selectedSceneFixCount = useMemo(
    () => selectedRecommendations.filter((r) => r.target === 'scene_director').length,
    [selectedRecommendations]
  )

  const displayedScore = useMemo(() => {
    if (!review) return null
    return resolveToleranceAdjustedScore(review.arScore, review.toleranceTier, toleranceTier)
  }, [review, toleranceTier])

  const displayedPreviousScore = useMemo(() => {
    if (!review || typeof review.previousArScore !== 'number') return undefined
    return resolveToleranceAdjustedScore(
      review.previousArScore,
      review.toleranceTier,
      toleranceTier
    )
  }, [review, toleranceTier])

  const activeVerdict = useMemo(() => {
    if (displayedScore === null) return null
    return evaluateScoreForTolerance(displayedScore, toleranceTier)
  }, [displayedScore, toleranceTier])

  const projectedArGain = useMemo(() => {
    return selectedRecommendations.reduce(
      (sum, r) => sum + (r.applied ? 0 : r.estimatedArImpact || 0),
      0
    )
  }, [selectedRecommendations])

  const projectedArScore = useMemo(() => {
    if (displayedScore === null) return null
    return Math.min(99, displayedScore + projectedArGain)
  }, [displayedScore, projectedArGain])

  const displayVisualDimensions = useMemo(() => {
    if (!review) return []
    return resolveDisplayVisualDimensions(review).map((dim) => ({
      ...dim,
      adjustedScore: resolveToleranceAdjustedScore(dim.score, review.toleranceTier, toleranceTier),
    }))
  }, [review, toleranceTier])

  // Stage-specific media currency (staleness) for all 3 stages
  const stageCurrencyByMode = useMemo(() => {
    const ledgerShots = shotMediaItems.map((item) => ({
      shotNumber: item.shotNumber,
      startFrameUrl: item.frameUrl,
      endFrameUrl: item.endFrameUrl,
      videoClipUrl: item.videoUrl,
    }))
    return {
      stills: evaluateFlowDirectorReviewCurrency({
        review: stageReviewsForLanguage.stills,
        stage: 'stills',
        shots: ledgerShots,
        renderedStreamUrl: activeStreamUrl,
      }),
      clips: evaluateFlowDirectorReviewCurrency({
        review: stageReviewsForLanguage.clips,
        stage: 'clips',
        shots: ledgerShots,
        renderedStreamUrl: activeStreamUrl,
      }),
      scene: evaluateFlowDirectorReviewCurrency({
        review: stageReviewsForLanguage.scene,
        stage: 'scene',
        shots: ledgerShots,
        renderedStreamUrl: activeStreamUrl,
      }),
    }
  }, [stageReviewsForLanguage, shotMediaItems, activeStreamUrl])

  const activeCurrency = stageCurrencyByMode[activeStage]

  const selectedShotAssessment: ShotReviewAssessment | undefined = useMemo(() => {
    if (!review?.shotBreakdown?.length) return undefined
    return (
      review.shotBreakdown.find((s) => s.shotNumber === selectedShotNumber) ??
      review.shotBreakdown[0]
    )
  }, [review?.shotBreakdown, selectedShotNumber])

  const selectedShotFix = useMemo(() => {
    if (!review || !selectedShotAssessment) return null
    return resolveFlowDirectorShotFix({
      review,
      shot: selectedShotAssessment,
      toleranceTier,
    })
  }, [review, selectedShotAssessment, toleranceTier])

  const selectedShotMedia = useMemo(() => {
    return (
      shotMediaItems.find((m) => m.shotNumber === selectedShotNumber) ??
      shotMediaItems[0]
    )
  }, [shotMediaItems, selectedShotNumber])

  const toggleSelectRec = (id: string) => {
    setSelectedRecIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleExpandRec = (id: string) => {
    setExpandedRecIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // ============================================================================
  // Render
  // ============================================================================

  return (
    <div
      data-testid="scene-video-reviewer-panel"
      className={`flex flex-col gap-4 rounded-xl border border-slate-800 bg-slate-950/90 p-4 text-slate-100 ${className}`}
    >
      {/* 1. Top Control & Media Readiness Bar */}
      <div className="flex flex-col gap-2.5 rounded-lg border border-slate-800/90 bg-slate-900/70 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                <Eye className="h-4 w-4" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-white">
                    FlowDirector · Scene {sceneNumber}
                  </h3>
                  <span className="inline-flex items-center gap-1 rounded border border-indigo-500/40 bg-indigo-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-200">
                    <Globe className="h-2.5 w-2.5 text-indigo-400" />
                    {getLanguageName(reviewLanguage)} ({reviewLanguage.toUpperCase()})
                  </span>
                  {review?.modelId && (
                    <span className="rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-mono text-slate-300">
                      {review.modelId}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Unified visual quality, script compliance, continuity &amp; anomaly review — route optional pickups to Shot Director, Scene Director, or Audio / Mixer
                </p>
              </div>
            </div>

            <div className="hidden h-5 w-px bg-slate-800 sm:block" />

            {/* Language Version Switcher with Per-Language Stage Scores */}
            <div
              role="group"
              aria-label="Language version"
              className="flex flex-wrap items-center gap-1 text-[11px]"
            >
              {availableReviewLanguages.map((langCode) => {
                const persistedByStage = getSceneVideoReviewsByStageForLanguage(scene, langCode)
                const localByStage = localStageReviews[langCode] ?? {}
                const mergedByStage: Partial<
                  Record<FlowDirectorReviewStage, SceneVideoReviewResult>
                > = { ...persistedByStage, ...localByStage }
                const langStageReview =
                  mergedByStage[activeStage] ??
                  mergedByStage.scene ??
                  mergedByStage.clips ??
                  mergedByStage.stills ??
                  null
                const langStageKey: FlowDirectorReviewStage | null = mergedByStage[activeStage]
                  ? activeStage
                  : mergedByStage.scene
                    ? 'scene'
                    : mergedByStage.clips
                      ? 'clips'
                      : mergedByStage.stills
                        ? 'stills'
                        : null
                const langAdjScore =
                  langStageReview && typeof langStageReview.arScore === 'number'
                    ? resolveToleranceAdjustedScore(
                        langStageReview.arScore,
                        langStageReview.toleranceTier,
                        toleranceTier
                      )
                    : null
                const langVerdict =
                  langAdjScore !== null
                    ? evaluateScoreForTolerance(langAdjScore, toleranceTier)
                    : null
                const isSelected = langCode === reviewLanguage
                return (
                  <button
                    key={langCode}
                    type="button"
                    onClick={() => handleSelectLanguage(langCode)}
                    disabled={isReviewing}
                    title={`Inspect ${getLanguageName(langCode)} (${langCode.toUpperCase()}) version${
                      langAdjScore !== null && langStageKey && langVerdict
                        ? ` — ${FLOWDIRECTOR_STAGE_LABELS[langStageKey]}: ${
                            showNumericScores ? `${langAdjScore}/100` : langVerdict.label
                          } (${langVerdict.label})`
                        : ' — Not yet reviewed'
                    }`}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-medium transition-colors ${
                      isSelected
                        ? 'border-indigo-500/70 bg-indigo-600/25 text-white shadow-sm'
                        : 'border-slate-700/80 bg-slate-900/90 text-slate-300 hover:border-slate-600 hover:text-white'
                    }`}
                  >
                    <span className="font-semibold uppercase">{langCode}</span>
                    {langAdjScore !== null && langStageKey && langVerdict ? (
                      <span
                        className={`rounded px-1 py-0.2 text-[10px] font-semibold ${langVerdict.badgeClassName}`}
                      >
                        {FLOWDIRECTOR_STAGE_LABELS[langStageKey]}{' '}
                        {showNumericScores
                          ? langAdjScore
                          : langVerdict.verdict === 'ready'
                            ? '✓'
                            : langVerdict.verdict === 'polish'
                              ? '•'
                              : '!'}
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-500">—</span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Audience Tolerance Tier + Score Visibility Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Audience quality tolerance"
              className="inline-flex h-7 items-center rounded-md border border-slate-700/90 bg-slate-950 p-0.5 text-[11px]"
              title="Set your audience quality bar — adjusts pass thresholds and grading strictness without re-shooting"
            >
              <span className="inline-flex items-center gap-1 px-1.5 text-[10px] font-medium text-slate-400">
                <SlidersHorizontal className="h-3 w-3 text-slate-500" />
                <span className="hidden sm:inline">Bar</span>
              </span>
              {(['social', 'standard', 'cinema'] as const).map((tier) => {
                const preset = FLOWDIRECTOR_TOLERANCE_PRESETS[tier]
                const isActive = toleranceTier === tier
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => handleToleranceChange(tier)}
                    disabled={isReviewing}
                    title={preset.subtitle}
                    className={`h-6 rounded px-2 font-medium transition-colors ${
                      isActive
                        ? tier === 'social'
                          ? 'bg-emerald-600/80 text-white shadow-sm'
                          : tier === 'cinema'
                            ? 'bg-amber-600/80 text-white shadow-sm'
                            : 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                )
              })}
            </div>

            <button
              type="button"
              onClick={handleToggleShowNumericScores}
              aria-pressed={showNumericScores}
              title={
                showNumericScores
                  ? 'Showing numeric scores — click for Verdict Only mode (Ready to Ship / Quick Polish / Needs Pickup)'
                  : 'Verdict Only mode active — click to show numeric /100 scores'
              }
              className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors ${
                showNumericScores
                  ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-600'
                  : 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200 hover:bg-emerald-900/50'
              }`}
            >
              <Hash className="h-3 w-3" />
              <span>{showNumericScores ? 'Scores On' : 'Verdict Only'}</span>
            </button>
          </div>
        </div>

        {/* Second row: 3-Stage Analysis Mode Selector (each with independent saved score & staleness) + Run CTA */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Review media source"
              className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs"
            >
              {(
                [
                  {
                    mode: 'stills' as const,
                    stage: 'stills' as const,
                    label: 'Stills',
                    countLabel: `${readyKeyframeCount}/${shotMediaItems.length}`,
                    icon: Layers,
                    activeClass: 'bg-cyan-600 text-white shadow-sm',
                    onSelect: () => handleSelectSourceMode('stills'),
                    baseTitle:
                      'Analyze Shot Start & End Keyframe Stills (script fidelity, identity, wardrobe, props, framing & lighting)',
                  },
                  {
                    mode: 'shot_clips' as const,
                    stage: 'clips' as const,
                    label: 'Clips',
                    countLabel:
                      reviewLanguage !== 'en'
                        ? `${localizedClipCount}/${shotMediaItems.length}`
                        : `${readyClipCount}/${shotMediaItems.length}`,
                    icon: Video,
                    activeClass: 'bg-teal-600 text-white shadow-sm',
                    onSelect: () => handleSelectSourceMode('shot_clips'),
                    baseTitle:
                      'Analyze Shot Video Clips (motion realism, character continuity, camera craft & performance)',
                  },
                  {
                    mode: 'rendered_mp4' as const,
                    stage: 'scene' as const,
                    label: 'Scene',
                    countLabel: `${completedStreamsForLanguage.length || (renderedSceneUrl ? 1 : 0)}`,
                    icon: Film,
                    activeClass: 'bg-indigo-600 text-white shadow-sm',
                    onSelect: () => handleSelectSourceMode('rendered_mp4'),
                    baseTitle:
                      'Analyze Full Rendered Scene MP4 (story arc, pacing, audio-visual lip sync & overall craft)',
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon
                const isSelected = sourceMode === item.mode
                const stageRev = stageReviewsForLanguage[item.stage]
                const stageCurrency = stageCurrencyByMode[item.stage]
                const stageAdj =
                  stageRev && typeof stageRev.arScore === 'number'
                    ? resolveToleranceAdjustedScore(
                        stageRev.arScore,
                        stageRev.toleranceTier,
                        toleranceTier
                      )
                    : null
                const stageVerdict =
                  stageAdj !== null
                    ? evaluateScoreForTolerance(stageAdj, toleranceTier)
                    : null
                const fullTitle = [
                  item.baseTitle,
                  stageAdj !== null && stageVerdict
                    ? `Saved ${item.label}: ${showNumericScores ? `${stageAdj}/100` : stageVerdict.label}`
                    : `No ${item.label} review saved yet`,
                  stageCurrency.isOutdated && stageCurrency.summary
                    ? `Outdated: ${stageCurrency.summary}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')
                return (
                  <button
                    key={item.mode}
                    type="button"
                    onClick={item.onSelect}
                    disabled={isReviewing}
                    title={fullTitle}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 font-medium transition-colors ${
                      isSelected
                        ? item.activeClass
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                    <span className="text-[10px] opacity-80">({item.countLabel})</span>
                    {stageAdj !== null && stageVerdict && (
                      <span
                        className={`inline-flex items-center gap-0.5 rounded px-1 py-0.2 text-[10px] font-semibold ${
                          isSelected
                            ? 'bg-black/25 text-white'
                            : stageVerdict.badgeClassName
                        }`}
                      >
                        {showNumericScores
                          ? stageAdj
                          : stageVerdict.verdict === 'ready'
                            ? '✓'
                            : stageVerdict.verdict === 'polish'
                              ? '•'
                              : '!'}
                      </span>
                    )}
                    {stageCurrency.isOutdated && (
                      <span
                        aria-label={`${item.label} review outdated`}
                        className="h-2 w-2 rounded-full bg-amber-400 ring-2 ring-amber-400/30"
                      />
                    )}
                  </button>
                )
              })}
            </div>

            {sourceMode === 'rendered_mp4' && completedStreamsForLanguage.length > 1 && (
              <select
                aria-label="Select rendered stream"
                value={selectedStreamId}
                onChange={(e) => setSelectedStreamId(e.target.value)}
                disabled={isReviewing}
                className="h-8 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Latest {reviewLanguage.toUpperCase()} Video Stream</option>
                {completedStreamsForLanguage.map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.streamType === 'animatic' ? 'Animatic' : 'Video'} ·{' '}
                    {(s.language || reviewLanguage).toUpperCase()}
                  </option>
                ))}
              </select>
            )}
          </div>

          <Button
            type="button"
            size="sm"
            onClick={handleRunReview}
            disabled={isReviewing}
            className="h-8 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium gap-1.5"
          >
            {isReviewing ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Inspecting {FLOWDIRECTOR_STAGE_LABELS[activeStage]}...
              </>
            ) : review ? (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                Re-Run FlowDirector ({FLOWDIRECTOR_STAGE_LABELS[activeStage]})
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                Run FlowDirector ({FLOWDIRECTOR_STAGE_LABELS[activeStage]})
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Empty State before first review for THIS specific stage & language */}
      {!review && !isReviewing && (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-10 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
            {activeStage === 'stills' ? (
              <Layers className="h-6 w-6 text-cyan-400" />
            ) : activeStage === 'clips' ? (
              <Video className="h-6 w-6 text-teal-400" />
            ) : (
              <Film className="h-6 w-6 text-indigo-400" />
            )}
          </div>
          <div className="max-w-lg space-y-1">
            <h4 className="text-sm font-semibold text-white">
              No {FLOWDIRECTOR_STAGE_LABELS[activeStage]} Review Yet ·{' '}
              {getLanguageName(reviewLanguage)} ({reviewLanguage.toUpperCase()})
            </h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              {activeStage === 'stills'
                ? 'FlowDirector inspects each shot’s Start & End keyframes alongside your character, wardrobe, prop, and location reference plates to catch identity, staging, and script fidelity issues before generating clips.'
                : activeStage === 'clips'
                  ? 'FlowDirector watches each generated shot clip alongside its reference plates to evaluate motion realism, shot-to-shot continuity, camera craft, and performance — routing optional fixes directly to Shot Director.'
                  : 'FlowDirector watches your assembled Scene MP4 stream to evaluate story arc, pacing, audio-visual lip sync, and continuity before you export or publish.'}
            </p>
            <p className="text-[11px] text-slate-500">
              Quality bar:{' '}
              <span className="text-slate-300 font-medium">
                {FLOWDIRECTOR_TOLERANCE_PRESETS[toleranceTier].label}
              </span>{' '}
              — {FLOWDIRECTOR_TOLERANCE_PRESETS[toleranceTier].subtitle}
            </p>
          </div>
          <Button
            type="button"
            onClick={handleRunReview}
            className="mt-1 bg-indigo-600 hover:bg-indigo-500 text-white text-xs gap-1.5"
          >
            <Sparkles className="h-4 w-4" />
            Run FlowDirector ({FLOWDIRECTOR_STAGE_LABELS[activeStage]})
          </Button>
        </div>
      )}

      {/* Loading State */}
      {isReviewing && !review && (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-indigo-500/30 bg-indigo-950/15 px-6 py-12 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-400" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-white">
              Analyzing Scene {sceneNumber} {FLOWDIRECTOR_STAGE_LABELS[activeStage]}...
            </p>
            <p className="text-xs text-slate-400">
              Grading for {FLOWDIRECTOR_TOLERANCE_PRESETS[toleranceTier].label} across 5 stage-specific visual dimensions, script compliance, and continuity.
            </p>
          </div>
        </div>
      )}

      {/* Active Review Results */}
      {review && (
        <>
          {/* 2. Unified Visual Resonance Hero + 5 Explained Stage-Specific Visual Dimensions */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            {/* Left: Unified Visual Resonance Score & Verdict Card */}
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/40 via-slate-900/90 to-slate-900/90 p-3.5 lg:col-span-5">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                        activeStage === 'stills'
                          ? 'border-cyan-500/40 bg-cyan-950/60 text-cyan-200'
                          : activeStage === 'clips'
                            ? 'border-teal-500/40 bg-teal-950/60 text-teal-200'
                            : 'border-indigo-500/40 bg-indigo-950/60 text-indigo-200'
                      }`}
                    >
                      {activeStage === 'stills' ? (
                        <Layers className="h-3 w-3" />
                      ) : activeStage === 'clips' ? (
                        <Video className="h-3 w-3" />
                      ) : (
                        <Film className="h-3 w-3" />
                      )}
                      {FLOWDIRECTOR_STAGE_LABELS[activeStage]} Review
                    </span>
                    <span className="rounded border border-slate-700/80 bg-slate-900/90 px-1.5 py-0.5 text-[10px] text-slate-300">
                      {FLOWDIRECTOR_TOLERANCE_PRESETS[toleranceTier].label}
                    </span>
                  </div>

                  {activeVerdict && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${activeVerdict.badgeClassName}`}
                    >
                      {activeVerdict.verdict === 'ready' ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : activeVerdict.verdict === 'polish' ? (
                        <Sparkles className="h-3.5 w-3.5" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      )}
                      {activeVerdict.label}
                    </span>
                  )}
                </div>

                {/* Score + Delta + Projected (when Scores On) OR Verdict-Only Summary */}
                <div className="flex items-start justify-between gap-2">
                  {showNumericScores && displayedScore !== null ? (
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
                        Visual Resonance Score
                      </span>
                      <div className="mt-0.5 flex items-baseline gap-2">
                        <span className="text-3xl font-bold text-white">{displayedScore}</span>
                        <span className="text-xs text-slate-400">/ 100</span>
                        {typeof displayedPreviousScore === 'number' &&
                          displayedPreviousScore !== displayedScore && (
                            <span
                              title={`Change vs previous ${FLOWDIRECTOR_STAGE_LABELS[activeStage]} review (${displayedPreviousScore})`}
                              className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                                displayedScore > displayedPreviousScore
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {displayedScore > displayedPreviousScore
                                ? `▲ +${displayedScore - displayedPreviousScore}`
                                : `▼ ${displayedScore - displayedPreviousScore}`}
                            </span>
                          )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
                        Visual Resonance Verdict
                      </span>
                      <p className={`text-lg font-bold ${activeVerdict?.textClassName || 'text-white'}`}>
                        {activeVerdict?.label || 'Reviewed'}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {review.anomalies.length === 0
                          ? 'No distracting continuity or visual anomalies flagged.'
                          : `${review.anomalies.length} item${review.anomalies.length === 1 ? '' : 's'} logged below for optional pickup.`}
                      </p>
                    </div>
                  )}

                  {showNumericScores && projectedArScore !== null && projectedArGain > 0 && (
                    <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/40 px-2.5 py-1.5 text-right">
                      <span className="block text-[9px] font-semibold uppercase tracking-wider text-emerald-300">
                        Projected w/ Selected
                      </span>
                      <div className="flex items-center justify-end gap-1 text-sm font-bold text-emerald-200">
                        <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                        {projectedArScore}
                        <span className="text-[11px] font-normal text-emerald-300">
                          (+{projectedArGain})
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Outdated / Media Changed Banner */}
                {activeCurrency.isOutdated && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/45 bg-amber-950/40 px-2.5 py-1.5 text-[11px] text-amber-200">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span>
                        Outdated — {activeCurrency.summary || 'media updated since review'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={handleRunReview}
                      disabled={isReviewing}
                      className="inline-flex items-center gap-1 rounded border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-100 hover:bg-amber-500/30"
                    >
                      <RefreshCw className="h-2.5 w-2.5" />
                      Re-run {FLOWDIRECTOR_STAGE_LABELS[activeStage]}
                    </button>
                  </div>
                )}

                <p className="text-xs text-slate-200 leading-relaxed">
                  {review.executiveSummary || review.audiencePerspective.summary}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80 text-[11px] text-slate-400">
                <span>Stage: {FLOWDIRECTOR_STAGE_LABELS[activeStage]}</span>
                <span>•</span>
                <span>{review.reviewedClipCount} clips</span>
                <span>•</span>
                <span>{review.reviewedKeyframeCount} stills</span>
                {typeof review.referencePlateCount === 'number' &&
                  review.referencePlateCount > 0 && (
                    <>
                      <span>•</span>
                      <span>{review.referencePlateCount} refs</span>
                    </>
                  )}
                <span>•</span>
                <span>
                  {review.anomalies.length} Anomal{review.anomalies.length === 1 ? 'y' : 'ies'}
                </span>
              </div>
            </div>

            {/* Right: 5 Stage-Specific Explained Visual Dimensions */}
            <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/80 p-3.5 lg:col-span-7">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                    Visual Breakdown · {FLOWDIRECTOR_STAGE_LABELS[activeStage]} (5 Dimensions)
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Hover ⓘ for scoring criteria · rationale shown under each bar
                  </span>
                </div>

                <TooltipProvider delayDuration={150}>
                  <div className="space-y-2.5">
                    {displayVisualDimensions.map((dim) => {
                      const dimVerdict = evaluateScoreForTolerance(
                        dim.adjustedScore,
                        toleranceTier
                      )
                      return (
                        <div key={dim.id} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-medium text-slate-100 truncate">
                                {dim.name}
                              </span>
                              {typeof dim.weight === 'number' && (
                                <span className="shrink-0 rounded bg-slate-800/90 px-1 py-0.2 text-[9px] font-mono text-slate-400">
                                  {dim.weight}%
                                </span>
                              )}
                              {dim.description && (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <button
                                      type="button"
                                      aria-label={`About ${dim.name}`}
                                      className="inline-flex shrink-0 text-slate-500 hover:text-slate-200 focus:outline-none"
                                    >
                                      <Info className="h-3 w-3" />
                                    </button>
                                  </TooltipTrigger>
                                  <TooltipContent
                                    side="top"
                                    align="start"
                                    className="max-w-xs border border-slate-700 bg-slate-900 p-2 text-[11px] leading-relaxed text-slate-200 shadow-xl"
                                  >
                                    <span className="block font-semibold text-white mb-0.5">
                                      {dim.name}
                                    </span>
                                    {dim.description}
                                  </TooltipContent>
                                </Tooltip>
                              )}
                            </div>

                            {showNumericScores ? (
                              <span
                                className={`shrink-0 font-mono font-semibold ${dimVerdict.textClassName}`}
                              >
                                {dim.adjustedScore}
                              </span>
                            ) : (
                              <span
                                className={`shrink-0 rounded border px-1.5 py-0.2 text-[10px] font-medium ${dimVerdict.badgeClassName}`}
                              >
                                {dimVerdict.verdict === 'ready'
                                  ? 'Strong'
                                  : dimVerdict.verdict === 'polish'
                                    ? 'Polish'
                                    : 'Pickup'}
                              </span>
                            )}
                          </div>

                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                            <div
                              className={`h-full rounded-full transition-all ${dimVerdict.barClassName}`}
                              style={{
                                width: `${Math.max(5, Math.min(100, dim.adjustedScore))}%`,
                              }}
                            />
                          </div>

                          <p className="text-[11px] leading-snug text-slate-400">
                            {dim.feedback}
                          </p>
                        </div>
                      )
                    })}
                  </div>
                </TooltipProvider>
              </div>
            </div>
          </div>

          {/* Uninspected Shots Transparency Callout (if payload cap omitted any shot clips) */}
          {Array.isArray(review.uninspectedShotNumbers) &&
            review.uninspectedShotNumbers.length > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-950/25 px-3 py-2 text-xs text-amber-200">
                <Info className="h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  Multimodal payload cap reached — Shot
                  {review.uninspectedShotNumbers.length > 1 ? 's' : ''}{' '}
                  <strong>
                    {review.uninspectedShotNumbers.map((n) => `#${n}`).join(', ')}
                  </strong>{' '}
                  exceeded the inline video size budget and were evaluated from script/direction context only.
                </span>
              </div>
            )}

          {/* 3. Interactive Video Monitor + Shot-by-Shot Compliance Matrix */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            {/* Left: Video / Keyframe Monitor */}
            <div className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3 lg:col-span-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                  <Play className="h-3.5 w-3.5 text-indigo-400" />
                  <span>
                    {monitorMode === 'scene'
                      ? 'Rendered Scene Stream'
                      : monitorMode === 'clips'
                        ? `Shot #${selectedShotNumber} Clip`
                        : `Shot #${selectedShotNumber} ${
                            monitorStillRole === 'end' && selectedShotMedia?.endFrameUrl
                              ? 'End Still'
                              : 'Start Still'
                          }`}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {monitorMode === 'stills' && selectedShotMedia?.endFrameUrl && (
                    <div
                      role="group"
                      aria-label="Keyframe role"
                      className="inline-flex rounded-md border border-slate-700 bg-slate-950 p-0.5 text-[10px]"
                    >
                      <button
                        type="button"
                        onClick={() => setMonitorStillRole('start')}
                        className={`rounded px-1.5 py-0.5 transition-colors ${
                          monitorStillRole === 'start'
                            ? 'bg-cyan-700 text-white font-semibold'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Start
                      </button>
                      <button
                        type="button"
                        onClick={() => setMonitorStillRole('end')}
                        className={`rounded px-1.5 py-0.5 transition-colors ${
                          monitorStillRole === 'end'
                            ? 'bg-cyan-700 text-white font-semibold'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        End
                      </button>
                    </div>
                  )}
                  <div className="inline-flex rounded-md border border-slate-700 bg-slate-950 p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setMonitorMode('stills')}
                      className={`rounded px-2 py-0.5 transition-colors ${
                        monitorMode === 'stills'
                          ? 'bg-cyan-600 text-white font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Stills
                    </button>
                    <button
                      type="button"
                      onClick={() => setMonitorMode('clips')}
                      className={`rounded px-2 py-0.5 transition-colors ${
                        monitorMode === 'clips'
                          ? 'bg-teal-600 text-white font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Clips
                    </button>
                    <button
                      type="button"
                      onClick={() => setMonitorMode('scene')}
                      disabled={!activeStreamUrl}
                      className={`rounded px-2 py-0.5 transition-colors disabled:opacity-40 ${
                        monitorMode === 'scene'
                          ? 'bg-indigo-600 text-white font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Scene
                    </button>
                  </div>
                </div>
              </div>

              <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-slate-800 bg-black flex items-center justify-center">
                {monitorMode === 'scene' && activeStreamUrl ? (
                  <video
                    ref={videoRef}
                    key={activeStreamUrl}
                    src={activeStreamUrl}
                    controls
                    playsInline
                    className="h-full w-full object-contain"
                  />
                ) : monitorMode === 'clips' && selectedShotMedia?.videoUrl ? (
                  <video
                    key={selectedShotMedia.videoUrl}
                    src={selectedShotMedia.videoUrl}
                    controls
                    playsInline
                    className="h-full w-full object-contain"
                  />
                ) : monitorMode === 'stills' &&
                  (monitorStillRole === 'end' && selectedShotMedia?.endFrameUrl
                    ? selectedShotMedia.endFrameUrl
                    : selectedShotMedia?.frameUrl) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={
                      monitorStillRole === 'end' && selectedShotMedia?.endFrameUrl
                        ? selectedShotMedia.endFrameUrl
                        : selectedShotMedia!.frameUrl!
                    }
                    alt={`Shot ${selectedShotNumber} ${
                      monitorStillRole === 'end' && selectedShotMedia?.endFrameUrl
                        ? 'end keyframe'
                        : 'start keyframe'
                    }`}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-xs text-slate-500 p-4 text-center">
                    <Film className="h-6 w-6 text-slate-600" />
                    <span>
                      {monitorMode === 'scene'
                        ? 'No rendered Scene MP4 stream available yet'
                        : monitorMode === 'clips'
                          ? `No rendered video clip for Shot #${selectedShotNumber} yet`
                          : `No keyframe still for Shot #${selectedShotNumber} yet`}
                    </span>
                  </div>
                )}
              </div>

              {/* Selected Shot Quick Compliance Detail */}
              {selectedShotAssessment && (() => {
                const selectedEval = resolveToleranceAdjustedShotStatus({
                  shot: selectedShotAssessment,
                  anomalies: review.anomalies,
                  reviewTier: review.toleranceTier,
                  displayTier: toleranceTier,
                })
                return (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white">
                          Shot #{selectedShotAssessment.shotNumber}
                        </span>
                        {selectedShotAssessment.timecodeRange && (
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400">
                            <Clock className="h-3 w-3" />
                            {selectedShotAssessment.timecodeRange}
                          </span>
                        )}
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            selectedEval.status === 'pass'
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : selectedEval.status === 'warning'
                                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {selectedEval.status === 'pass'
                            ? 'Ready'
                            : selectedEval.status === 'warning'
                              ? 'Polish'
                              : 'Pickup'}
                          {showNumericScores ? ` · ${selectedEval.adjustedScore}/100` : ''}
                        </span>
                      </div>

                      {selectedShotAssessment.beatId && onOpenDirectShotWithRecommendation && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenDirectShotWithRecommendation({
                              beatId: selectedShotAssessment.beatId!,
                              instruction: selectedShotFix?.instruction || '',
                              patch: selectedShotFix?.patch,
                            })
                          }
                          title={
                            selectedShotFix?.instruction
                              ? 'Opens Shot Director pre-populated with instructions to fix this shot'
                              : 'Open Shot Director for this shot'
                          }
                          className="inline-flex items-center gap-1 rounded border border-teal-700/70 bg-teal-950/50 px-2 py-0.5 text-[11px] text-teal-200 hover:bg-teal-900/50"
                        >
                          <Clapperboard className="h-3 w-3" />
                          Shot Director #{selectedShotAssessment.shotNumber}
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-300">
                      <span className="font-medium text-slate-400">Script Compliance: </span>
                      {selectedShotAssessment.scriptComplianceNote}
                    </p>
                    <p className="text-[11px] text-slate-300">
                      <span className="font-medium text-slate-400">Visual &amp; Motion: </span>
                      {selectedShotAssessment.visualQualityNote}
                    </p>
                    <p className="text-[11px] text-slate-300">
                      <span className="font-medium text-slate-400">Continuity: </span>
                      {selectedShotAssessment.continuityNote}
                    </p>
                    {selectedShotFix?.instruction && (
                      <div
                        className={`mt-1.5 rounded-md border p-2 text-[11px] ${
                          selectedShotFix.applied
                            ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-200'
                            : 'border-amber-500/35 bg-amber-950/25 text-amber-100'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-semibold uppercase tracking-wide text-[10px] text-amber-300">
                            {selectedShotFix.applied
                              ? 'Shot Direction Fix Applied'
                              : 'Auto-Populated Shot Fix Direction'}
                          </span>
                          {!selectedShotFix.applied &&
                            selectedShotAssessment.beatId &&
                            onOpenDirectShotWithRecommendation && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenDirectShotWithRecommendation({
                                    beatId: selectedShotAssessment.beatId!,
                                    instruction: selectedShotFix.instruction,
                                    patch: selectedShotFix.patch,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded border border-teal-500/40 bg-teal-950/60 px-2 py-0.5 text-[10px] font-semibold text-teal-200 hover:bg-teal-900/60"
                              >
                                <Clapperboard className="h-2.5 w-2.5" />
                                Review &amp; Apply Fix
                              </button>
                            )}
                        </div>
                        <p className="mt-1 leading-relaxed text-slate-200">
                          {selectedShotFix.instruction}
                        </p>
                      </div>
                    )}
                  </div>
                )
              })()}
            </div>

            {/* Right: Shot-by-Shot Compliance Matrix & Detected Anomalies */}
            <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3 lg:col-span-7">
              {/* Shot Selector Strip */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-white">
                    Shot-by-Shot Compliance ({review.shotBreakdown.length} Shots)
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Click a shot to inspect clip &amp; compliance notes
                  </span>
                </div>
                <TooltipProvider delayDuration={200}>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                    {review.shotBreakdown.map((shot) => {
                      const isSelected = shot.shotNumber === selectedShotNumber
                      const shotEval = resolveToleranceAdjustedShotStatus({
                        shot,
                        anomalies: review.anomalies,
                        reviewTier: review.toleranceTier,
                        displayTier: toleranceTier,
                      })
                      const statusIcon =
                        shotEval.status === 'pass' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        ) : shotEval.status === 'warning' ? (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                        )
                      return (
                        <Tooltip key={shot.beatId || shot.shotNumber}>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={() => seekOrFocusShot(shot.shotNumber, shot.timecodeRange)}
                              className={`flex flex-col gap-1 rounded-lg border p-2 text-left transition-colors ${
                                isSelected
                                  ? 'border-indigo-500 bg-indigo-950/40 ring-1 ring-indigo-500/40'
                                  : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-semibold text-white">
                                  Shot #{shot.shotNumber}
                                </span>
                                {statusIcon}
                              </div>
                              <div className="flex items-center justify-between text-[10px] text-slate-400">
                                <span>
                                  {showNumericScores
                                    ? `Score: ${shotEval.adjustedScore}`
                                    : shotEval.status === 'pass'
                                      ? 'Ready'
                                      : shotEval.status === 'warning'
                                        ? 'Polish'
                                        : 'Pickup'}
                                </span>
                                {shot.anomalyIds.length > 0 && (
                                  <span className="text-amber-300 font-medium">
                                    {shot.anomalyIds.length} issue{shot.anomalyIds.length > 1 ? 's' : ''}
                                  </span>
                                )}
                              </div>
                              <p
                                className="text-[10px] text-slate-400 truncate"
                                title={shot.scriptComplianceNote}
                              >
                                {shot.scriptComplianceNote}
                              </p>
                            </button>
                          </TooltipTrigger>
                          <TooltipContent
                            side="top"
                            align="start"
                            className="max-w-xs space-y-1.5 border border-slate-700 bg-slate-900 p-2.5 text-slate-100 shadow-xl"
                          >
                            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1">
                              <span className="text-xs font-semibold text-white">
                                Shot #{shot.shotNumber}
                                {shot.timecodeRange ? ` (${shot.timecodeRange})` : ''}
                              </span>
                              <span className="text-[10px] font-medium text-slate-300">
                                {showNumericScores
                                  ? `Score: ${shotEval.adjustedScore}/100`
                                  : shotEval.status === 'pass'
                                    ? 'Ready'
                                    : shotEval.status === 'warning'
                                      ? 'Quick Polish'
                                      : 'Needs Pickup'}
                              </span>
                            </div>
                            <p className="text-[11px] leading-relaxed text-slate-200">
                              <span className="font-semibold text-indigo-300">
                                Script Compliance:{' '}
                              </span>
                              {shot.scriptComplianceNote}
                            </p>
                            {shot.visualQualityNote && (
                              <p className="text-[11px] leading-relaxed text-slate-300">
                                <span className="font-semibold text-slate-400">
                                  Visual &amp; Motion:{' '}
                                </span>
                                {shot.visualQualityNote}
                              </p>
                            )}
                            {shot.continuityNote && (
                              <p className="text-[11px] leading-relaxed text-slate-300">
                                <span className="font-semibold text-slate-400">Continuity: </span>
                                {shot.continuityNote}
                              </p>
                            )}
                          </TooltipContent>
                        </Tooltip>
                      )
                    })}
                  </div>
                </TooltipProvider>
              </div>

              {/* Anomalies & Inconsistencies Ledger */}
              <div className="flex-1 border-t border-slate-800 pt-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                    Detected Anomalies &amp; Inconsistencies ({review.anomalies.length})
                  </span>
                </div>

                {review.anomalies.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-3 py-2.5 text-xs text-emerald-200">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    No critical visual, continuity, or script anomalies detected in this scene.
                  </div>
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                    {review.anomalies.map((anom: SceneVideoAnomaly) => {
                      const sev = getSeverityBadge(anom.severity)
                      const orig = getOriginBadge(anom.origin)
                      return (
                        <div
                          key={anom.id}
                          onClick={() => seekOrFocusShot(anom.shotNumber, anom.timecode)}
                          className="cursor-pointer rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 transition-colors hover:border-slate-700"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${sev.className}`}
                              >
                                {sev.label}
                              </span>
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${orig.className}`}
                                title={orig.hint}
                              >
                                {orig.label}
                              </span>
                              {ANOMALY_CATEGORY_LABELS[anom.category] && (
                                <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300">
                                  {ANOMALY_CATEGORY_LABELS[anom.category]}
                                </span>
                              )}
                              <span className="text-xs font-semibold text-slate-100">
                                {anom.title}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                              {anom.shotNumber && (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-medium text-teal-300">
                                  Shot #{anom.shotNumber}
                                </span>
                              )}
                              {anom.timecode && (
                                <span className="font-mono">{anom.timecode}</span>
                              )}
                            </div>
                          </div>
                          <p className="mt-1 text-xs text-slate-300">{anom.description}</p>
                          {anom.evidence && (
                            <p className="mt-0.5 text-[11px] text-slate-400 italic">
                              Evidence: {anom.evidence}
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4. Optional Actionable Recommendations Workbench */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-white flex items-center gap-1.5">
                  <Wand2 className="h-3.5 w-3.5 text-teal-400" />
                  Optional FlowDirector Pickups &amp; Recommendations ({review.recommendations.length})
                </h4>
                <p className="text-[11px] text-slate-400">
                  Choose how to apply each pickup. Non-destructive trims, speed, and audio fixes can be applied
                  instantly in the <strong className="text-emerald-300">Audio / Mixer (0 cr)</strong> instead
                  of regenerating clips; full visual/continuity rewrites route to the{' '}
                  <strong className="text-teal-300">Shot Director</strong>; script &amp; pacing changes route to
                  the <strong className="text-indigo-300">Scene Director</strong>.
                </p>
              </div>

              {/* Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(() => {
                  const audioMixerCount = review.recommendations.filter(
                    (r) =>
                      r.target === 'audio_mixer' ||
                      Boolean(normalizeRecommendationMixerPatch(r.mixerPatch))
                  ).length
                  const tabs: Array<{ id: RecommendationFilter; label: string }> = [
                    { id: 'all', label: `All (${review.recommendations.length})` },
                    ...(audioMixerCount > 0 || recFilter === 'audio_mixer'
                      ? [
                          {
                            id: 'audio_mixer' as const,
                            label: `Audio / Mixer (${audioMixerCount})`,
                          },
                        ]
                      : []),
                    {
                      id: 'shot_director',
                      label: `Shot Director (${
                        review.recommendations.filter((r) => r.target === 'shot_director').length
                      })`,
                    },
                    {
                      id: 'scene_director',
                      label: `Scene Director (${
                        review.recommendations.filter((r) => r.target === 'scene_director').length
                      })`,
                    },
                    {
                      id: 'unapplied',
                      label: `Unapplied (${
                        review.recommendations.filter((r) => !r.applied).length
                      })`,
                    },
                  ]
                  return tabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setRecFilter(tab.id)}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        recFilter === tab.id
                          ? 'border-indigo-500/60 bg-indigo-600/25 text-white'
                          : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))
                })()}
              </div>
            </div>

            {isApplyingBatch && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center justify-between gap-2 rounded-lg border border-teal-500/50 bg-teal-950/50 px-3 py-2 text-xs text-teal-100"
              >
                <div className="flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-teal-300" />
                  <span>
                    {applyingProgress
                      ? `Applying Shot Director fix ${applyingProgress.current} of ${applyingProgress.total}${applyingProgress.shotNumber ? ` · Shot #${applyingProgress.shotNumber}` : ''}${applyingProgress.title ? ` — ${applyingProgress.title}` : ''}...`
                      : 'Applying Shot Director recommendations — updating shot direction, still prompts, and video prompts...'}
                  </span>
                </div>
                <span className="shrink-0 text-[10px] font-medium uppercase tracking-wider text-teal-300">
                  Processing
                </span>
              </div>
            )}

            {/* Recommendations List */}
            {filteredRecommendations.length === 0 ? (
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-center text-xs text-slate-400">
                No recommendations match the current filter.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredRecommendations.map((rec) => {
                  const isSelected = selectedRecIds.has(rec.id)
                  const isExpanded = expandedRecIds.has(rec.id)
                  const isApplyingThis = applyingRecId === rec.id
                  const patchEntries = formatPatchSummaryEntries(rec.shotPatch)
                  const normalizedMixerPatch = normalizeRecommendationMixerPatch(rec.mixerPatch)
                  const matchedSegForMixer = normalizedMixerPatch
                    ? resolveSegmentForRecommendation(segments as any, scene, rec)
                    : null
                  const mixerEntries = normalizedMixerPatch
                    ? formatMixerPatchSummaryEntries(normalizedMixerPatch, {
                        segment: matchedSegForMixer ?? undefined,
                      })
                    : []
                  const canAutoApplyMixer = Boolean(
                    normalizedMixerPatch && matchedSegForMixer && onProductionDataChange && productionData
                  )
                  const hasMixerUndo = Boolean(mixerSnapshotsByRecId[rec.id])
                  const isSelectable =
                    rec.target !== 'audio_mixer' || canAutoApplyMixer
                  const resolvedBeatForRec =
                    rec.target === 'shot_director' || normalizedMixerPatch
                      ? resolveBeatForRecommendation(scene, rec, segments as any)
                      : null
                  const targetBeatId =
                    resolvedBeatForRec?.beat?.beatId ||
                    rec.beatId

                  return (
                    <div
                      key={rec.id}
                      className={`rounded-lg border p-3 transition-colors ${
                        isApplyingThis
                          ? 'border-teal-400/70 bg-teal-950/30'
                          : rec.applied
                            ? 'border-emerald-500/30 bg-emerald-950/10'
                            : isSelected
                              ? 'border-indigo-500/50 bg-indigo-950/20'
                              : 'border-slate-800 bg-slate-950/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          {isSelectable ? (
                            <Checkbox
                              checked={isSelected}
                              disabled={isApplyingBatch}
                              onCheckedChange={() => toggleSelectRec(rec.id)}
                              aria-label={`Select recommendation ${rec.title}`}
                              className="mt-0.5"
                            />
                          ) : (
                            <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border border-emerald-500/40 bg-emerald-950/50 text-emerald-300">
                              <Volume2 className="h-2.5 w-2.5" />
                            </span>
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            {/* Badges Row */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              {rec.target === 'shot_director' ? (
                                <Badge
                                  variant="outline"
                                  className="border-teal-500/50 bg-teal-950/60 text-teal-200 text-[10px] gap-1"
                                >
                                  <Clapperboard className="h-3 w-3" />
                                  Shot Director
                                  {rec.shotNumber ? ` · Shot #${rec.shotNumber}` : ''}
                                </Badge>
                              ) : rec.target === 'audio_mixer' ? (
                                <Badge
                                  variant="outline"
                                  className="border-emerald-500/50 bg-emerald-950/60 text-emerald-200 text-[10px] gap-1"
                                >
                                  <Volume2 className="h-3 w-3" />
                                  Audio / Mixer
                                  {rec.shotNumber ? ` · Shot #${rec.shotNumber}` : ''}
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="border-indigo-500/50 bg-indigo-950/60 text-indigo-200 text-[10px] gap-1"
                                >
                                  <Sparkles className="h-3 w-3" />
                                  Scene Director · Scene {sceneNumber}
                                </Badge>
                              )}

                              <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300">
                                {RECOMMENDATION_CATEGORY_LABELS[rec.category] || rec.category}
                              </span>

                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                                  rec.priority === 'high'
                                    ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                                    : rec.priority === 'medium'
                                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                      : 'border-slate-700 bg-slate-800 text-slate-300'
                                }`}
                              >
                                {rec.priority} priority
                              </span>

                              {showNumericScores && rec.estimatedArImpact > 0 && (
                                <span className="inline-flex items-center gap-0.5 rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                                  <TrendingUp className="h-2.5 w-2.5" />+{rec.estimatedArImpact} pts
                                </span>
                              )}

                              {rec.regenerateKeyframeRecommended && (
                                <span className="rounded border border-cyan-500/40 bg-cyan-950/50 px-1.5 py-0.5 text-[10px] text-cyan-200">
                                  Keyframe Regen Recommended
                                </span>
                              )}

                              {isApplyingThis && (
                                <span className="inline-flex items-center gap-1 rounded border border-teal-400/60 bg-teal-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-teal-200">
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                  Updating Shot Direction &amp; Prompts...
                                </span>
                              )}

                              {rec.applied && !isApplyingThis && (
                                <span className="inline-flex items-center gap-1 rounded border border-emerald-500/50 bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-200">
                                  <Check className="h-3 w-3" />
                                  {rec.appliedVia === 'mixer' ? 'Applied in Mixer' : 'Applied'}
                                </span>
                              )}
                              {normalizedMixerPatch && !rec.applied && (
                                <span className="inline-flex items-center gap-1 rounded border border-emerald-500/45 bg-emerald-950/60 px-1.5 py-0.5 text-[10px] font-medium text-emerald-200">
                                  <Scissors className="h-2.5 w-2.5" />
                                  0 cr · Instant Mixer Fix
                                </span>
                              )}
                            </div>

                            {/* Title & Description */}
                            <div className="flex items-center gap-2">
                              <h5 className="text-xs font-semibold text-white">{rec.title}</h5>
                              {rec.timecode && (
                                <button
                                  type="button"
                                  onClick={() => seekOrFocusShot(rec.shotNumber, rec.timecode)}
                                  className="text-[10px] font-mono text-indigo-300 hover:underline"
                                >
                                  @{rec.timecode}
                                </button>
                              )}
                            </div>
                            <p className="text-xs text-slate-300">{rec.description}</p>
                            <p className="text-[11px] text-slate-400">
                              <span className="font-medium text-slate-300">Why it matters: </span>
                              {rec.rationale}
                            </p>

                            {mixerEntries.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-950/25 px-2.5 py-1.5">
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                                  <Scissors className="h-3 w-3" />
                                  Mixer Auto-Edit (0 cr):
                                </span>
                                {mixerEntries.map((entry) => (
                                  <span
                                    key={`${entry.label}-${entry.value}`}
                                    className="rounded border border-emerald-500/35 bg-slate-950/70 px-1.5 py-0.5 text-[10px] text-emerald-100"
                                  >
                                    <span className="text-emerald-300/80">{entry.label}: </span>
                                    {entry.value}
                                  </span>
                                ))}
                                {rec.target === 'shot_director' && (
                                  <span className="text-[10px] text-emerald-200/75">
                                    — economical alternative to regenerating the clip
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Expandable Prompt & Direction Patch Preview */}
                            <div className="pt-1">
                              <button
                                type="button"
                                onClick={() => toggleExpandRec(rec.id)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-300 hover:text-teal-200"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" />
                                )}
                                {rec.target === 'shot_director'
                                  ? 'Preview Shot Direction & Prompt Update'
                                  : rec.target === 'audio_mixer'
                                    ? 'Preview Audio / Sync Guidance'
                                    : 'Preview Scene Director Instruction'}
                              </button>

                              {isExpanded && (
                                <div className="mt-2 rounded-md border border-slate-800 bg-slate-900/90 p-2.5 text-xs space-y-2">
                                  <div>
                                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                      Director Instruction
                                    </span>
                                    <p className="mt-0.5 text-slate-200">
                                      {rec.directorInstruction}
                                    </p>
                                  </div>

                                  {rec.target === 'shot_director' && patchEntries.length > 0 && (
                                    <div>
                                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-teal-300">
                                        Proposed Shot Director Patch (Auto-updates Frame &amp; Video Prompts)
                                      </span>
                                      <div className="mt-1 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                        {patchEntries.map((entry) => (
                                          <div
                                            key={entry.label}
                                            className="rounded border border-slate-800 bg-slate-950/70 px-2 py-1"
                                          >
                                            <span className="text-[10px] font-semibold uppercase text-slate-400">
                                              {entry.label}:{' '}
                                            </span>
                                            <span className="text-[11px] text-slate-200">
                                              {entry.value}
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {rec.videoMotionGuidance && (
                                    <div>
                                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                                        Clip Motion Guidance (Folded into Clip Action)
                                      </span>
                                      <p className="mt-0.5 text-[11px] text-cyan-100">
                                        {rec.videoMotionGuidance}
                                      </p>
                                    </div>
                                  )}

                                  {rec.negativePromptAdditions && (
                                    <div>
                                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                                        Negative Prompt Additions (Segment Video Queue)
                                      </span>
                                      <p className="mt-0.5 font-mono text-[11px] text-rose-200">
                                        + {rec.negativePromptAdditions}
                                      </p>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Individual Action Buttons (User Choice: Mixer 0 cr vs Shot/Scene Director) */}
                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          {rec.target === 'shot_director' ? (
                            <>
                              {canAutoApplyMixer && (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={isApplyingThis || isApplyingBatch}
                                  onClick={() => handleApplyMixerRecommendations([rec])}
                                  title="Apply non-destructive clip trim / speed / audio edit in Production Mixer (0 credits, instant, undoable)"
                                  className="h-7 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] px-2.5 gap-1"
                                >
                                  <Scissors className="h-3 w-3" />
                                  {rec.applied && rec.appliedVia === 'mixer'
                                    ? 'Re-Apply in Mixer (0 cr)'
                                    : 'Apply in Mixer (0 cr)'}
                                </Button>
                              )}

                              <Button
                                type="button"
                                size="sm"
                                disabled={isApplyingThis || isApplyingBatch || !onScriptChange}
                                onClick={() => handleApplySingleShotRecommendation(rec)}
                                className={`h-7 text-white text-[11px] px-2.5 gap-1 ${
                                  canAutoApplyMixer
                                    ? 'bg-teal-700/90 hover:bg-teal-600'
                                    : 'bg-teal-600 hover:bg-teal-500'
                                }`}
                              >
                                {isApplyingThis ? (
                                  <>
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                    Applying...
                                  </>
                                ) : (
                                  <>
                                    <Clapperboard className="h-3 w-3" />
                                    {rec.applied && rec.appliedVia !== 'mixer'
                                      ? 'Re-Apply to Shot'
                                      : 'Apply via Shot Director'}
                                  </>
                                )}
                              </Button>

                              {hasMixerUndo && (
                                <div className="flex flex-wrap items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleUndoMixerRecommendation(rec)}
                                    className="inline-flex items-center gap-1 rounded border border-amber-500/45 bg-amber-950/50 px-2 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-900/60"
                                  >
                                    <RotateCcw className="h-2.5 w-2.5" />
                                    Undo Mixer Edit
                                  </button>
                                  {onOpenMixerTab && (
                                    <button
                                      type="button"
                                      onClick={onOpenMixerTab}
                                      className="inline-flex items-center gap-1 rounded border border-emerald-600/50 bg-emerald-950/50 px-2 py-0.5 text-[10px] font-medium text-emerald-200 hover:bg-emerald-900/60"
                                    >
                                      Preview in Mixer →
                                    </button>
                                  )}
                                </div>
                              )}

                              {rec.applied &&
                                rec.appliedVia !== 'mixer' &&
                                targetBeatId &&
                                (onRegenerateBeatStill || onRegenerateBeatClip) && (
                                  <div className="flex flex-wrap items-center justify-end gap-1">
                                    {onRegenerateBeatStill && (
                                      <button
                                        type="button"
                                        onClick={() => onRegenerateBeatStill(targetBeatId)}
                                        className="inline-flex items-center gap-1 rounded border border-cyan-500/45 bg-cyan-950/60 px-2 py-0.5 text-[10px] font-medium text-cyan-200 hover:bg-cyan-900/60"
                                        title="Regenerate this shot's still frame using the updated Shot Direction"
                                      >
                                        <Layers className="h-2.5 w-2.5" />
                                        Regenerate Still
                                      </button>
                                    )}
                                    {onRegenerateBeatClip && (
                                      <button
                                        type="button"
                                        onClick={() => onRegenerateBeatClip(targetBeatId)}
                                        className="inline-flex items-center gap-1 rounded border border-teal-500/45 bg-teal-950/60 px-2 py-0.5 text-[10px] font-medium text-teal-200 hover:bg-teal-900/60"
                                        title="Retake this shot's video clip using the updated direction & negative prompt"
                                      >
                                        <Video className="h-2.5 w-2.5" />
                                        Retake Clip
                                      </button>
                                    )}
                                  </div>
                                )}

                              {onOpenDirectShotWithRecommendation && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenInDirectShot(rec)}
                                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800 hover:text-white"
                                >
                                  <Target className="h-3 w-3 text-teal-400" />
                                  Open in Shot Director…
                                </button>
                              )}
                            </>
                          ) : rec.target === 'audio_mixer' ? (
                            <div className="flex flex-col items-end gap-1">
                              {canAutoApplyMixer && (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={isApplyingBatch}
                                  onClick={() => handleApplyMixerRecommendations([rec])}
                                  title="Apply non-destructive clip trim / speed / audio edit in Production Mixer (0 credits, instant, undoable)"
                                  className="h-7 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] px-2.5 gap-1"
                                >
                                  <Scissors className="h-3 w-3" />
                                  {rec.applied ? 'Re-Apply in Mixer (0 cr)' : 'Apply in Mixer (0 cr)'}
                                </Button>
                              )}
                              {hasMixerUndo && (
                                <button
                                  type="button"
                                  onClick={() => handleUndoMixerRecommendation(rec)}
                                  className="inline-flex items-center gap-1 rounded border border-amber-500/45 bg-amber-950/50 px-2 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-900/60"
                                >
                                  <RotateCcw className="h-2.5 w-2.5" />
                                  Undo Mixer Edit
                                </button>
                              )}
                              {!canAutoApplyMixer && onOpenAudioTab && (
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={onOpenAudioTab}
                                  className="h-7 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] px-2.5 gap-1"
                                >
                                  <Volume2 className="h-3 w-3" />
                                  Open Audio Tab
                                </Button>
                              )}
                              {onOpenMixerTab && (
                                <button
                                  type="button"
                                  onClick={onOpenMixerTab}
                                  className="inline-flex items-center gap-1 rounded border border-emerald-700/70 bg-emerald-950/50 px-2 py-1 text-[10px] text-emerald-200 hover:bg-emerald-900/60"
                                >
                                  <Clapperboard className="h-3 w-3 text-emerald-400" />
                                  Open Mixer…
                                </button>
                              )}
                              {canAutoApplyMixer && onOpenDirectShotWithRecommendation && targetBeatId && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenInDirectShot(rec)}
                                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300 hover:bg-slate-800 hover:text-white"
                                >
                                  <Target className="h-2.5 w-2.5 text-teal-400" />
                                  Or retake in Shot Director…
                                </button>
                              )}
                            </div>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              disabled={!onEditSceneWithRecommendations}
                              onClick={() => handleApplySceneRecommendations([rec])}
                              className="h-7 bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] px-2.5 gap-1"
                            >
                              <Sparkles className="h-3 w-3" />
                              Apply in Scene Director…
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {/* Batch Action Footer */}
            {review.recommendations.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/90 px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {isApplyingBatch ? (
                    <span
                      role="status"
                      aria-live="polite"
                      className="inline-flex items-center gap-1.5 font-medium text-teal-300"
                    >
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-400" />
                      {applyingProgress
                        ? `Applying Shot Director fix (${applyingProgress.current}/${applyingProgress.total})${applyingProgress.shotNumber ? ` · Shot #${applyingProgress.shotNumber}` : ''}...`
                        : 'Applying Shot Director fixes...'}
                    </span>
                  ) : (
                    <>
                      <span className="text-slate-300">
                        <strong>{selectedRecommendations.length}</strong> selected
                        {selectedMixerFixCount > 0 && (
                          <span className="text-emerald-300">
                            {' '}
                            · {selectedMixerFixCount} Mixer (0 cr)
                          </span>
                        )}
                        {selectedShotFixCount > 0 && (
                          <span className="text-teal-300">
                            {' '}
                            · {selectedShotFixCount} Shot Director
                          </span>
                        )}
                        {selectedSceneFixCount > 0 && (
                          <span className="text-indigo-300">
                            {' '}
                            · {selectedSceneFixCount} Scene Director
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedRecIds(
                            new Set(
                              review.recommendations
                                .filter(
                                  (r) =>
                                    !r.applied &&
                                    (r.target !== 'audio_mixer' ||
                                      Boolean(normalizeRecommendationMixerPatch(r.mixerPatch)))
                                )
                                .map((r) => r.id)
                            )
                          )
                        }
                        className="text-[11px] text-indigo-400 hover:underline"
                      >
                        Select all unapplied
                      </button>
                      {review.recommendations.some(
                        (r) => !r.applied && Boolean(normalizeRecommendationMixerPatch(r.mixerPatch))
                      ) && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedRecIds(
                              new Set(
                                review.recommendations
                                  .filter(
                                    (r) =>
                                      !r.applied &&
                                      Boolean(normalizeRecommendationMixerPatch(r.mixerPatch))
                                  )
                                  .map((r) => r.id)
                              )
                            )
                          }
                          className="text-[11px] text-emerald-400 hover:underline"
                        >
                          Select 0 cr Mixer edits
                        </button>
                      )}
                      {selectedRecommendations.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedRecIds(new Set())}
                          className="text-[11px] text-slate-400 hover:underline"
                        >
                          Clear
                        </button>
                      )}
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedRecommendations.some((r) =>
                    Boolean(normalizeRecommendationMixerPatch(r.mixerPatch))
                  ) &&
                    onProductionDataChange &&
                    productionData && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isApplyingBatch}
                        onClick={() =>
                          handleApplyMixerRecommendations(
                            selectedRecommendations.filter((r) =>
                              Boolean(normalizeRecommendationMixerPatch(r.mixerPatch))
                            )
                          )
                        }
                        className="h-8 bg-emerald-600 hover:bg-emerald-500 text-white text-xs gap-1.5"
                      >
                        <Scissors className="h-3.5 w-3.5" />
                        Apply Selected in Mixer (
                        {
                          selectedRecommendations.filter((r) =>
                            Boolean(normalizeRecommendationMixerPatch(r.mixerPatch))
                          ).length
                        }{' '}
                        · 0 cr)
                      </Button>
                    )}

                  {(selectedShotFixCount > 0 || isApplyingBatch) && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isApplyingBatch || !onScriptChange}
                      onClick={() =>
                        applyShotRecommendationsList(
                          selectedRecommendations.filter(
                            (r) => r.target === 'shot_director'
                          )
                        )
                      }
                      className="h-8 bg-teal-600 hover:bg-teal-500 text-white text-xs gap-1.5"
                    >
                      {isApplyingBatch ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          {applyingProgress
                            ? `Applying Shot Fixes (${applyingProgress.current}/${applyingProgress.total})...`
                            : 'Applying Shot Fixes...'}
                        </>
                      ) : (
                        <>
                          <Clapperboard className="h-3.5 w-3.5" />
                          Apply Selected Shot Fixes ({selectedShotFixCount})
                        </>
                      )}
                    </Button>
                  )}

                  {selectedSceneFixCount > 0 && onEditSceneWithRecommendations && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isApplyingBatch}
                      onClick={() =>
                        handleApplySceneRecommendations(
                          selectedRecommendations.filter(
                            (r) => r.target === 'scene_director'
                          )
                        )
                      }
                      className="h-8 bg-indigo-600 hover:bg-indigo-500 text-white text-xs gap-1.5"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Send Selected to Scene Director ({selectedSceneFixCount})
                    </Button>
                  )}

                  {[selectedMixerFixCount > 0, selectedShotFixCount > 0, selectedSceneFixCount > 0].filter(Boolean).length >= 2 && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isApplyingBatch}
                      onClick={handleApplySelectedBatch}
                      className="h-8 bg-cyan-600 hover:bg-cyan-500 text-white text-xs gap-1.5"
                    >
                      {isApplyingBatch ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          {applyingProgress
                            ? `Applying All (${applyingProgress.current}/${applyingProgress.total})...`
                            : 'Applying All Selected...'}
                        </>
                      ) : (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Apply All Selected ({selectedRecommendations.length})
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

// ============================================================================
// Modal Dialog Wrapper: SceneVideoReviewerDialog
// ============================================================================

export function SceneVideoReviewerDialog({
  open,
  onOpenChange,
  ...panelProps
}: SceneVideoReviewerDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex w-[min(76rem,calc(100vw-2rem))] max-w-none min-w-0 max-h-[92vh] flex-col gap-3 overflow-x-hidden overflow-y-auto bg-slate-950 border-slate-800 text-slate-100 p-4">
        <DialogTitle className="sr-only">
          FlowDirector · Scene {panelProps.sceneNumber}
        </DialogTitle>
        <DialogDescription className="sr-only">
          Review stills, shot clips, or rendered scene video with stage-specific visual dimensions
          and optionally apply pickup fixes via Shot Director, Scene Director, or Audio / Mixer.
        </DialogDescription>
        <SceneVideoReviewerPanel {...panelProps} className="border-0 bg-transparent p-0" />
      </DialogContent>
    </Dialog>
  )
}
