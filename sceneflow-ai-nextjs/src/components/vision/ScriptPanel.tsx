/**
 * ScriptPanel - Displays and manages screenplay scenes
 * 
 * @see /SCENEFLOW_AI_DESIGN_DOCUMENT.md for architecture decisions
 * @see /CONTRIBUTING.md for development guidelines
 * 
 * RECEIVES: scenes from parent via props (sourced from script.script.scenes)
 * Do NOT maintain separate scene state in this component.
 * 
 * DEPRECATED: onOpenAnimaticsStudio prop (use Screening Room instead)
 */
'use client'

import type { AudioSlotSavedPayload } from '@/lib/audio/cleanupAudio'
import { orderDialogueAudioForPlayback } from '@/lib/audio/orderDialogueAudioForPlayback'
import { resolveShotClipRoute } from '@/lib/video/resolveShotClipRoute'
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { useTranslations } from 'next-intl'
import { ASSISTANT } from '@/lib/constants/assistant'
import dynamic from 'next/dynamic'
import { motion, AnimatePresence } from 'framer-motion'
import { FileText, Eye, Sparkles, Loader, Loader2, Play, Volume2, VolumeX, Image as ImageIcon, ChevronRight, ChevronUp, ChevronLeft, Music, Mic, Upload, StopCircle, AlertTriangle, ChevronDown, Check, Pause, Download, Zap, Camera, RefreshCw, Trash2, Film, Users, Star, BarChart3, Clock, Image, Printer, Info, Clapperboard, CheckCircle, CheckCircle2, Circle, ArrowRight, Bookmark, BookmarkPlus, BookmarkCheck, BookMarked, Lightbulb, Maximize2, Minimize2, Expand, Bot, PenTool, FolderPlus, Pencil, Layers, List, Calculator, FileCheck, Lock, Palette, Copy, Languages, Globe, Library, ListVideo, Video, Waves, BookOpen, Target, GalleryHorizontal, GitMerge, Compass } from 'lucide-react'
import { SceneWorkflowCoPilot, type WorkflowStep } from './SceneWorkflowCoPilot'
import { SceneWorkflowCoPilotPanel } from './SceneWorkflowCoPilotPanel'
import {
  pendingRecommendationCount,
  SceneRecommendationsDialog,
} from './SceneRecommendationsDialog'
import { SceneProductionManager } from './scene-production/SceneProductionManager'
import { SceneProductionDirector } from './scene-production/SceneProductionDirector'
import { SceneVideoReviewerPanel } from './scene-production/SceneVideoReviewerPanel'
import { getBestSceneFlowDirectorBadge } from '@/lib/intelligence/scene-video-reviewer-types'
import {
  SCENE_MACRO_STAGES,
  getMacroStageForTab,
  resolveTabForMacroStage,
  type SceneMacroStageId,
  type SceneWorkflowTabId,
} from '@/lib/vision/sceneWorkflowStages'
import type { StillDirectorPatch } from '@/lib/intelligence/beat-still-director-fallback'
import { SegmentFrameTimeline } from './scene-production/SegmentFrameTimeline'
import { AddSegmentDialog } from './scene-production/AddSegmentDialog'
import { EditSegmentDialog } from './scene-production/EditSegmentDialog'
import { ResetSegmentsConfirmDialog } from './scene-production/ResetSegmentsConfirmDialog'
import { SegmentList } from './scene-production/SegmentList'
import type { ScriptSegment } from '@/lib/script/segmentTypes'
import type { LocationReference, VisualReference } from '@/types/visionReferences'
import type { SfxDurationOverride } from '@/lib/elevenlabs/sfxDuration'
import { resolveVeoSfxDuration } from '@/lib/sfx/veoSfxDuration'
import { dispatchExpressElevenLabsSfx } from '@/lib/sfx/clientExpressVeoSfx'
import { listSelectableActionBeats } from '@/lib/sfx/resolveExpressVeoSfxItems'
import { type ExpressBeatSfxStatus } from '@/components/vision/ActionBeatSfxControls'
import {
  ExpressAudioConfirmDialog,
  type ExpressAudioConfirmOptions,
} from '@/components/vision/ExpressAudioConfirmDialog'
import {
  ExpressGenerateAllConfirmDialog,
  type ExpressGenerateAllConfirmOptions,
} from '@/components/vision/ExpressGenerateAllConfirmDialog'
import type { ExpressSceneConfirmOptions } from '@/components/vision/ExpressSceneConfirmDialog'
import type { StoryboardQuality } from '@/lib/storyboard/storyboardQuality'
import type {
  VideoGenerationMode,
  VideoGenerationQuality,
} from '@/lib/video/videoGenerationPolicy'
import { processWithConcurrency } from '@/lib/utils/concurrent-processor'
import {
  buildExpressAudioItems,
  parseExpressAudioSelectedIds,
} from '@/lib/audio/buildExpressAudioItems'
import {
  actionBeatSfxIsStale,
  audioSourceFingerprintForSfxBeat,
  audioSourceFingerprintForSpoken,
  isBeatAudioStale,
} from '@/lib/audio/beatAudioStale'
import { persistDialogueAudioSlot } from '@/lib/audio/clientPersistDialogueAudio'
import { getExpressAudioConcurrency } from '@/lib/sceneGeneration/expressTrafficCop'
import { runExpressGenerateAll } from '@/lib/sceneGeneration/runExpressGenerateAll'
import {
  chapterName,
  getBlueprintBeatGroup,
  getNeighboringChapterSceneIndices,
  resolveChapterBeatLine,
  treatmentBeatsFromMetadata,
  type BlueprintBeatInput,
} from '@/lib/script/sceneDecomposition'

// Dynamic imports with ssr: false to prevent TDZ circular dependency issues
// These components have complex initialization that can cause module load order problems
const SegmentBuilder = dynamic(
  () => import('./scene-production/SegmentBuilder').then(mod => ({ default: mod.SegmentBuilder })),
  { ssr: false, loading: () => <div className="p-4 text-center text-zinc-500">Loading Shot Builder...</div> }
)
const DirectorWorkflow = dynamic(
  () => import('./scene-production/DirectorConsole').then(mod => ({ default: mod.DirectorWorkflow })),
  { ssr: false, loading: () => <div className="p-4 text-center text-zinc-500">Loading Director Console...</div> }
)
import { AUDIO_ALIGNMENT_BUFFERS, getLanguagePlaybackOffset, calculateSuggestedOffset, findDialogueAudioForLine } from './scene-production/audioTrackBuilder'
import type { SceneProductionData, SceneProductionReferences, SegmentKeyframeSettings, SceneSegment } from './scene-production/types'
import { getArtStylePresetName, type BlueprintAspectRatio } from '@/lib/treatment/blueprintFoundation'
import { Button } from '@/components/ui/Button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import type { CuratedVoice } from '@/lib/tts/voices'
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ScenePromptBuilder } from './ScenePromptBuilder'
import { SceneDirectionBuilder } from './SceneDirectionBuilder'
import ScenePromptDrawer from './ScenePromptDrawer'
import { AudioMixer, type AudioTrack } from './AudioMixer'
import ScriptReviewModal from './ScriptReviewModal'
import SceneReviewModal from './SceneReviewModal'
import { ImageEditModal } from './ImageEditModal'
import { SceneStoryboardFrameViewer } from './SceneStoryboardFrameViewer'
import { Badge } from '@/components/ui/badge'
import { WorkflowNextStepBanner, type WorkflowState } from './WorkflowNextStepBanner'
import { buildWorkflowState } from '@/lib/production/sceneProgress'
import type { AudioRunItem } from '@/lib/audio/audioAgentRunReport'
import type { ProjectLookbook } from '@/lib/intelligence/project-lookbook-fallback'
import { resolveProjectArtStyle } from '@/lib/vision/artStyle'
import { toast } from 'sonner'
import { ModerationValidateButton } from '@/components/moderation/ModerationValidateButton'
import { saveAudioFile } from '@/lib/download/saveFile'
import { ReportPreviewModal } from '@/components/reports/ReportPreviewModal'
import { ReportType, StoryboardData, SceneDirectionData } from '@/lib/types/reports'
import { ProductionScriptExportDialog } from './ProductionScriptExportDialog'
import { resolveSegmentEditCharacterReferences } from '@/lib/vision/resolveFrameEditCharacterReferences'
import { flattenSceneToStoryboardFrames } from '@/lib/storyboard/types'
import {
  ensureSceneBeats,
  findBrokenContinuityBeats,
  getSceneBeats,
  isBeatFirstPipelineEnabled,
} from '@/lib/script/beatMigration'
import { dialogueSpeakerNeedsAssignment } from '@/lib/character/dialogueTtsVoice'
import {
  countStoryboardFrameStats,
  enumerateStoryboardFrameSlots,
} from '@/lib/storyboard/types'
import { buildBeatFirstPlaybackTimeline } from '@/lib/storyboard/types'
import { buildStoryboardMusicClips } from '@/lib/storyboard/musicPlayback'
import { isBeatSfxMuted } from '@/lib/storyboard/sfxPlayback'
import { mergeScenePreservingMedia } from '@/lib/storyboard/mergeSceneMedia'
import { unionRowsById } from '@/lib/storyboard/mediaVersions'
import { mergeLanguageClipVersions } from '@/lib/scene/languageClipVersions'
import {
  readBeatSfxAudio,
  resolveBeatSfxSlot,
} from '@/lib/script/deriveSfxFromSceneContent'
import { SceneMusicCuePanel } from '@/components/vision/SceneMusicCuePanel'
import { SceneNarrationCuePanel } from '@/components/vision/SceneNarrationCuePanel'
import { getSceneNarrationCues } from '@/lib/script/sceneNarrationCues'
import { BeatPerformanceDirectorControl } from '@/components/vision/BeatPerformanceDirectorDialog'
import {
  SceneReferencesPanel,
  type JitRequirementUpdatePayload,
} from '@/components/vision/SceneReferencesPanel'
import { directedBeatOptionsFromScene } from '@/components/vision/DirectedLocationVersionDialog'
import type { DirectedLocationVersionInput } from '@/lib/vision/locationScriptSync'
import type {
  ReferenceLibraryDeepLink,
  ReferenceLibraryTab,
} from '@/components/vision/ReferenceLibraryDialog'
import {
  resolveSceneRequiredReferences,
  type SceneReferenceOverrides,
} from '@/lib/vision/sceneReferenceRequirements'
import {
  applySceneMusicCues,
  estimateMusicCueDuration,
  formatMusicCueRange,
  isMusicCueScored,
  isSceneScoreEnabled,
  parsePersistedMusicCues,
  resolveBeatMusicCue,
  scoreToggleBeatIds,
  setBeatsMusicEnabled,
} from '@/lib/script/sceneMusicCues'
import type { SceneMusicCue } from '@/lib/script/segmentTypes'
import { resolveMusicRequestDuration } from '@/lib/audio/lyriaClient'
import { applyMusicCueDirection } from '@/lib/intelligence/music-cue-director-fallback'
import {
  beatFilterCharacters,
  beatListFiltersActive,
  beatMatchesFilters,
  DEFAULT_BEAT_LIST_FILTERS,
  type BeatAttentionFilter,
  type BeatListFacts,
  type BeatListFilterState,
  type BeatTypeFilter,
} from '@/lib/vision/beatListFilters'
import { SceneAudioWorkbench, SceneNarrationAudioCard } from '@/components/vision/scene-production/SceneAudioWorkbench'
import { SceneDirectionWorkbench } from '@/components/vision/scene-production/SceneDirectionWorkbench'
import { directionRailStatus } from '@/lib/vision/directionRailStatus'
import { BeatDirectionEditor } from '@/components/vision/BeatDirectionEditor'
import { ExportDialog } from './ExportDialog'
import { generateSceneContentHash, isDirectionStale, isImageStale } from '@/lib/utils/contentHash'
import { sceneContinuityActions } from '@/lib/vision/sceneScriptReadiness'
import { isPreVisStale, sceneHasStalePromptKeys } from '@/lib/storyboard/preVisSync'
import { getKenBurnsConfig, generateKenBurnsKeyframes, type KenBurnsIntensity } from '@/lib/animation/kenBurns'
import { SceneDirectionProvider } from '@/contexts/SceneDirectionContext'
import { SUPPORTED_LANGUAGES } from '@/constants/languages'
import { GroupedLanguageSelector } from '@/components/vision/GroupedLanguageSelector'
import {
  mergeStreamSelectorLanguages,
  type ProjectStream,
} from '@/lib/streams/projectStreams'
import {
  normalizeStreamLanguage,
  streamLanguageLabel,
} from '@/lib/scene/languageClipVersions'
import { WebAudioMixer, type SceneAudioConfig, type AudioSource } from '@/lib/audio/webAudioMixer'
import { getAudioDuration } from '@/lib/audio/audioDuration'
import { getAudioUrl } from '@/lib/audio/languageDetection'
import { cleanupScriptAudio } from '@/lib/audio/cleanupAudio'
import { formatSceneHeading } from '@/lib/script/formatSceneHeading'
import {
  buildSceneNavigationTimeline,
  formatNavigationClock,
  sceneNavigationDurationSeconds,
  type SceneNavigationMark,
} from '@/lib/script/sceneNavigationTiming'
import { recommendationId, sceneHasHighImpactIssue } from '@/lib/script/audienceResonance/highImpact'
import { WritersRoomTopImpactPanel } from './WritersRoomTopImpactPanel'
import { uploadAssetViaAPI } from '@/lib/vision/uploads'
import { stripDirectionBracketsForTiming } from '@/lib/tts/textOptimizer'
import { useCredits } from '@/contexts/CreditsContext'
import { useStore } from '@/store/useStore'
import { useLiveRateCard } from '@/hooks/useLiveRateCard'
import { byokMediaCredits } from '@/lib/credits/creditCosts'
import { ProductionBudgetManager } from '@/components/credits/ProductionBudgetManager'
import { getProjectCreditsBudget } from '@/lib/credits/projectBudgetShared'
import type { SidebarProjectBudgetSummary } from '@/lib/credits/sceneBudgetTypes'
import { computeBudgetCalibration, flattenRollupScenes } from '@/lib/credits/budgetCalibration'
import type { DirectShotRequest, DirectShotTarget } from '@/lib/vision/directShotTarget'
import {
  findPromoScenes,
  formatPromoSourceBadge,
  formatPromoSourceLongLabel,
  hydratePromoSceneWithSharedShots,
  isPromoCinematicScene,
  promoSceneDisplayName,
  type PromoSceneBeat,
} from '@/lib/publish/buildPromoScene'
import {
  syncSceneDirectionToContinuityCatalog,
  syncSceneReferenceSelections,
} from '@/lib/vision/saveBeatDirection'
import { shotsForDirectionAgent } from '@/lib/vision/shotDirectionAgent'
import {
  isAbortError,
  requestSceneShotDirection,
} from '@/lib/vision/scriptInceptionFollowups'
import {
  applyMethodDefaults,
  buildProductionBudgetParams,
  DEFAULT_PRODUCTION_METHOD,
  estimateProductionBudget,
  formatPlanDate,
  getFrameUnitCost,
  getVideoUnitCost,
  latestScheduleDate,
  parseCreditsBudgetParamsV2,
  readProjectBudgetScope,
  rollupProductionBudget,
} from '@/lib/credits/productionBudgetManager'
import { Dialog, DialogContent, DialogTrigger, DialogTitle, DialogHeader, DialogDescription } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'

// Translation storage types for per-scene, per-language translations
export interface SceneTranslation {
  narration?: string
  dialogue?: string[] // Indexed by dialogue position
  beatsByBeatId?: Record<
    string,
    {
      overlayText?: string
      overlayEdited?: boolean
    }
  >
}

export interface ProjectTranslations {
  [languageCode: string]: {
    [sceneIndex: number]: SceneTranslation
  }
}

const DirectorChairIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg
    viewBox="0 0 64 64"
    aria-hidden="true"
    {...props}
  >
    <rect x="10" y="18" width="44" height="10" rx="2" className="fill-slate-100/95" />
    <rect x="14" y="30" width="36" height="7" rx="2" className="fill-slate-200/95" />
    <path d="M18 37L10 54" className="stroke-slate-100" strokeWidth="3" strokeLinecap="round" />
    <path d="M46 37L54 54" className="stroke-slate-100" strokeWidth="3" strokeLinecap="round" />
    <path d="M18 37L30 54" className="stroke-slate-300" strokeWidth="3" strokeLinecap="round" />
    <path d="M46 37L34 54" className="stroke-slate-300" strokeWidth="3" strokeLinecap="round" />
  </svg>
)

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const SCENE_IMAGE_DELAY_MS = 5000

/** Serialize PATCH -> refresh per project so out-of-order GET merges cannot drop sibling slots. */
const audioRefreshQueues = new Map<string, Promise<void>>()

function enqueueSerializedAudioRefresh(
  projectId: string,
  task: () => Promise<void>
): Promise<void> {
  const prev = audioRefreshQueues.get(projectId) ?? Promise.resolve()
  const next = prev.then(task, task)
  audioRefreshQueues.set(projectId, next.catch(() => {}))
  return next
}

// Production readiness state for workflow guards
interface ProductionReadiness {
  voicesAssigned: number
  totalCharacters: number
  charactersMissingVoices: string[]
  scenesWithDirection: number
  totalScenes: number
  scenesWithImages: number
  scenesWithAudio: number
  isAudioReady: boolean
  hasNarrationVoice: boolean
}

interface ScriptPanelProps {
  script: any
  onScriptChange: (
    script: any,
    options?: { trustIncomingAudio?: boolean; serverScriptUpdatedAt?: string }
  ) => void
  /** Apply one server-confirmed audio slot without a full-project GET refresh. */
  onAudioSlotSaved?: (payload: AudioSlotSavedPayload) => void
  isGenerating: boolean
  onExpandScene?: (sceneNumber: number) => Promise<void>
  onExpandAllScenes?: () => Promise<void>
  onGenerateSceneImage?: (sceneIdx: number, selectedCharacters?: any[]) => Promise<void>
  characters?: Array<{ 
    name: string
    description: string
    referenceImage?: string
    referenceImageGCS?: string
    appearanceDescription?: string
    ethnicity?: string
    subject?: string
  }>
  projectId?: string
  /** Full project.metadata (creditsUsed, visionPhase.production, creditsBudgetParams). */
  projectMetadata?: Record<string, unknown> | null
  visualStyle?: string
  /** Locked project aspect ratio from Blueprint */
  projectAspectRatio?: BlueprintAspectRatio
  validationWarnings?: Record<number, string>
  validationInfo?: Record<number, {
    passed: boolean
    confidence: number
    message?: string
    warning?: string
    dismissed?: boolean
  }>
  onDismissValidationWarning?: (sceneIdx: number) => void
  onPlayAudio?: (audioUrl: string, label: string, sceneId?: string) => void
  onGenerateSceneAudio?: (sceneIdx: number, audioType: 'narration' | 'dialogue', characterName?: string, dialogueIndex?: number, language?: string) => void
  /** Generate the dialogue and narration stream for one language across every scene */
  onGenerateLanguageStream?: (language: string) => void | Promise<void>
  isGeneratingAudio?: boolean
  // NEW: Production readiness for workflow guards (disable actions until prerequisites met)
  productionReadiness?: ProductionReadiness
  onPlayScript?: () => void
  /** Open Screening Room on a scene. `beats` is Video; `animatic` is Pre-Vis. */
  onOpenScreeningRoom?: (sceneIndex: number, mode: 'animatic' | 'beats') => void
  // NEW: Scene management callbacks
  onAddScene?: (afterIndex?: number) => void
  onDeleteScene?: (sceneIndex: number) => void
  onReorderScenes?: (startIndex: number, endIndex: number) => void
  // NEW: Script review props
  directorScore?: number
  audienceScore?: number
  onGenerateReviews?: () => void
  isGeneratingReviews?: boolean
  /** Cancel an in-flight Audience Resonance background job. */
  onCancelReviews?: () => void
  onShowReviews?: () => void
  onOpenReferences?: () => void
  /** Count of detected inconsistent character spellings / duplicate cast cards across scenes & Cast Library. */
  characterSpellingIssueCount?: number
  /** Open the one-click Unify Character Spellings dialog. */
  onOpenUnifyCharacterNames?: () => void
  onOpenPromo?: () => void
  onOpenProductionBuilder?: () => void
  isProductionAgentRunning?: boolean
  onShowTreatmentReview?: () => void
  /** Open Global Art Style Director modal directly in Production Stage. */
  onOpenGlobalArtStyle?: () => void
  /** Route to Blueprint to change locked art style / aspect ratio. */
  onRefactorFoundation?: () => void
  // NEW: Scene editing props
  onEditScene?: (sceneIndex: number) => void
  // NEW: Edit scene with pre-populated recommendations from analysis
  onEditSceneWithRecommendations?: (
    sceneIndex: number,
    recommendations: string[],
    options?: { revisionDepth?: 'light' | 'moderate' | 'deep'; recSource?: 'audience' | 'polish' }
  ) => void
  onPolishScene?: (sceneIndex: number) => void | Promise<void>
  polishingSceneIndex?: number | null
  /** Expand the Polish panel for this scene after a background job finishes. */
  revealPolishSceneIndex?: number | null
  onTogglePolishRecommendation?: (sceneIndex: number, recId: string, applied: boolean) => void
  onUpdateSceneAudio?: (sceneIndex: number) => Promise<void>
  onDeleteSceneAudio?: (sceneIndex: number, audioType: 'description' | 'narration' | 'dialogue' | 'music' | 'sfx', dialogueIndex?: number, sfxIndex?: number, silent?: boolean) => void
  // NEW: Enhance scene context with AI-generated beat, character arc, and thematic context
  onEnhanceSceneContext?: (sceneIndex: number) => Promise<void>
  // NEW: Scene score generation props
  onGenerateSceneScore?: (sceneIndex: number) => void
  generatingScoreFor?: number | null
  getScoreColorClass?: (score: number) => string
  // NEW: BYOK props for cost calculator
  hasBYOK?: boolean
  onOpenBYOK?: () => void
  // NEW: Scene direction generation props
  generatingDirectionFor?: number | null
  onGenerateAllCharacters?: () => Promise<void>
  // NEW: Scene production props
  sceneProductionData?: Record<string, SceneProductionData>
  sceneProductionReferences?: Record<string, SceneProductionReferences>
  onInitializeSceneProduction?: (
    sceneId: string,
    options: { targetDuration: number; segments?: any[]; generationOptions?: Record<string, unknown> }
  ) => Promise<void>
  onSegmentPromptChange?: (sceneId: string, segmentId: string, prompt: string) => void
  onSegmentKeyframeChange?: (sceneId: string, segmentId: string, keyframeSettings: SegmentKeyframeSettings) => void
  onSegmentDialogueAssignmentChange?: (sceneId: string, segmentId: string, dialogueLineIds: string[]) => void
  onSegmentGenerate?: (sceneId: string, segmentId: string, mode: 'T2V' | 'I2V' | 'T2I' | 'UPLOAD', options?: { startFrameUrl?: string; prompt?: string; negativePrompt?: string; duration?: number; aspectRatio?: '16:9' | '9:16'; resolution?: '720p' | '1080p' }) => Promise<void>
  onSegmentUpload?: (
    sceneId: string,
    segmentId: string,
    file: File,
    options?: import('@/components/vision/scene-production/types').SegmentUploadOptions
  ) => Promise<void>
  /** Update segment animatic settings for Screening Room (duration) */
  onSegmentAnimaticSettingsChange?: (sceneId: string, segmentId: string, settings: { imageDuration?: number }) => void
  /** Persist rendered scene URL to database */
  onRenderedSceneUrlChange?: (sceneId: string, url: string | null) => void
  onProductionDataChange?: (sceneId: string, data: SceneProductionData) => void
  onResetSegments?: (sceneId: string) => void
  onAddSegment?: (sceneId: string, afterSegmentId: string | null, duration: number) => void
  onAddFullSegment?: (sceneId: string, segment: any) => void
  onDeleteSegment?: (sceneId: string, segmentId: string) => void
  onSegmentResize?: (sceneId: string, segmentId: string, changes: { startTime?: number; duration?: number }) => void
  /** Apply intelligent auto-alignment of keyframes to audio anchors */
  onApplyIntelligentAlignment?: (sceneId: string, language?: string) => void
  onReorderSegments?: (sceneId: string, oldIndex: number, newIndex: number) => void
  onAudioClipChange?: (sceneIdOrIndex: string | number, trackType: string, clipId: string, changes: { startTime?: number; duration?: number }) => void
  onCleanupStaleAudioUrl?: (sceneId: string, staleUrl: string) => void
  onAddEstablishingShot?: (sceneId: string, style: 'scale-switch' | 'living-painting' | 'b-roll-cutaway') => void
  onEstablishingShotStyleChange?: (sceneId: string, segmentId: string, style: 'scale-switch' | 'living-painting' | 'b-roll-cutaway') => void
  // Backdrop video generation - inserts new segment with video before specified segment
  onBackdropVideoGenerated?: (sceneId: string, beforeSegmentIndex: number, result: {
    videoUrl: string
    prompt: string
    backdropMode: string
    duration: number
  }) => void
  // Frame Anchoring: Generate end frame for improved video quality
  onGenerateEndFrame?: (sceneId: string, segmentId: string, startFrameUrl: string, segmentPrompt: string) => Promise<string | null>
  // Frame Anchoring: Update segment's end frame URL
  onEndFrameGenerated?: (sceneId: string, segmentId: string, endFrameUrl: string) => void
  sceneAudioTracks?: Record<string, {
    narration?: { url?: string; startTime: number; duration: number }
    dialogue?: Array<{ url?: string; startTime: number; duration: number; character?: string }>
    sfx?: Array<{ url?: string; startTime: number; duration: number; description?: string }>
    music?: { url?: string; startTime: number; duration: number }
  }>
  bookmarkedScene?: { sceneId?: string; sceneNumber?: number } | null
  onBookmarkScene?: (bookmark: { sceneId: string; sceneNumber: number } | null) => Promise<void> | void
  onJumpToBookmark?: () => void
  // Dashboard visibility control
  showDashboard?: boolean
  onToggleDashboard?: () => void
  // Assets dialog control
  onOpenAssets?: () => void
  // Global keyframe generation state (inline indicators; progress reports in the dock)
  isGeneratingKeyframe?: boolean
  generatingKeyframeSceneNumber?: number | null
  // Scene timeline filtering - only show selected scene when set
  selectedSceneIndex?: number | null
  // Callback when scene selection changes (for timeline sync)
  onSelectSceneIndex?: (index: number | null) => void
  // Production progress slot (toggled via Progress button, rendered in scroll area)
  productionProgressSlot?: React.ReactNode
  // Callback to add scene frame to reference library
  onAddToReferenceLibrary?: (imageUrl: string, name: string, sceneNumber: number) => Promise<void>
  // Pin a Desktop Camera Studio background into project Continuity Locations
  onSaveStudioLocation?: (loc: { name: string; imageUrl: string; description?: string }) => Promise<void> | void
  // Open script editor with initial instruction (from Review Analysis)
  openScriptEditorWithInstruction?: string | null
  onClearScriptEditorInstruction?: () => void
  // Workflow completion overrides
  onMarkWorkflowComplete?: (sceneIdx: number, stepKey: string, isComplete: boolean) => void
  onDismissStaleWarning?: (sceneIdx: number, stepKey: string) => void
  /** Sync pre-vis frame prompts to current script before regenerating. */
  onSyncPreVisToScript?: (sceneIdx: number) => void | Promise<void>
  // Reference Library - scene backdrops and props/objects for Opening Frame builder
  sceneReferences?: Array<{ id: string; name: string; description?: string; imageUrl?: string }>
  objectReferences?: Array<{ id: string; name: string; description?: string; imageUrl?: string }>
  // Location references for environment consistency in keyframe generation
  locationReferences?: LocationReference[]
  /** Draw the references a single scene needs, just in time, from its card. */
  onExpressSceneReferences?: (
    sceneIndex: number,
    options?: { itemKeys?: string[] }
  ) => void | Promise<unknown>
  isExpressGeneratingReferences?: boolean
  onOpenReferenceLibrary?: (target?: ReferenceLibraryTab | ReferenceLibraryDeepLink) => void
  onAddDirectedLocationVersion?: (
    payload: DirectedLocationVersionInput & { locationId: string }
  ) => void | Promise<void>
  onUpdateRequirementInline?: (
    payload: JitRequirementUpdatePayload
  ) => void | Promise<void>
  onSyncContinuityCatalog?: (payload: {
    locationReferences?: LocationReference[]
    objectReferences?: VisualReference[]
    characters?: any[]
  }) => void | Promise<void>
  // Take management
  onSelectTake?: (sceneId: string, segmentId: string, takeId: string, assetUrl: string) => void
  onDeleteTake?: (sceneId: string, segmentId: string, takeId: string) => void
  // Keyframe State Machine - Frame step handlers
  onGenerateSegmentFrames?: (sceneId: string, segmentId: string, frameType: 'start' | 'end' | 'both', options?: {
    customPrompt?: string
    negativePrompt?: string
    usePreviousEndFrame?: boolean
    keepBeatStill?: boolean
    previousEndFrameUrl?: string
    stillPolicyMode?: 'safety' | 'creative' | 'standard'
    stillGenerationMode?: 'standard' | 'creative'
    fromDialog?: boolean
    modelTier?: 'eco' | 'designer' | 'director'
  }) => Promise<{ startFrameUrl?: string; endFrameUrl?: string } | void>
  onEditFrame?: (sceneId: string, segmentId: string, frameType: 'start' | 'end', frameUrl: string) => void
  onUploadFrame?: (sceneId: string, segmentId: string, frameType: 'start' | 'end', file: File) => void
  generatingFrameForSegment?: string | null
  generatingFramePhase?: 'start' | 'end' | 'video' | null
  // Project info for header display
  projectTitle?: string
  projectLogline?: string
  projectDuration?: string
  seriesInfo?: { seriesTitle: string; episodeNumber: number } | null
  // Translation storage for multi-language support
  storedTranslations?: ProjectTranslations
  onSaveTranslations?: (langCode: string, translations: { [sceneIndex: number]: SceneTranslation }) => Promise<void>
  // Per-scene audience analysis props (integrated from ScriptReviewModal)
  onAnalyzeScene?: (sceneIndex: number) => Promise<void>
  analyzingSceneIndex?: number | null
  // Audio timing resync - recalculates startTime for all audio clips after edits
  onResyncAudioTiming?: (sceneIndex: number, language: string) => Promise<void>
  resyncingAudioSceneIndex?: number | null
  /** Briefly highlight scene card after scene editor apply */
  recentlyUpdatedSceneIndex?: number | null
  /** Scene jumped to from Audience Resonance; scroll and expand recommendations. */
  focusedSceneIndex?: number | null
  onJumpToImpactScene?: (sceneIndex: number) => void
  onToggleAudienceRecommendation?: (sceneIndex: number, recId: string, applied: boolean) => void
  /** Aggregate scene-direction readiness for reference generation guidance */
  directionReadiness?: import('@/lib/utils/contentHash').ScriptDirectionReadiness
  onUpdateAllDirections?: () => void
  isUpdatingAllDirections?: boolean
  // Script regeneration - for recovering from empty scenes state
  onRegenerateScript?: () => Promise<void>
  isRegeneratingScript?: boolean
  /** User-initiated Hive validation report callback */
  onModerationReport?: (report: import('@/lib/moderation/moderationPipeline').ModerationReport) => void
  /** Report an Audio Agent batch to the page, which docks it non-blockingly. */
  onAudioRunReport?: import('@/lib/audio/audioAgentRunReport').AudioAgentRunReporter
  /** Report a Video Agent batch to the page, which outlives the console. */
  onVideoRunReport?: import('@/lib/video/videoQueueRunReport').VideoQueueRunReporter
  /** Hand the page a cancel for the Video Agent batch it is reporting. */
  onVideoRunCancelReady?: (cancel: () => void) => void
  /** Mixer cloud render was accepted; the page docks it and notifies on completion. */
  onSceneRenderQueued?: (info: import('@/lib/video/sceneRenderQueue').SceneRenderQueuedInfo) => void
  /** Beat-first: approve storyboard frames before segment/video work */
  onApproveStoryboard?: (sceneIndex: number) => void | Promise<void>
  approvingStoryboardFor?: number | null
  /** Drop the dragged beat above `toBeatId`, carrying its frames and video. */
  onReorderBeats?: (
    sceneIndex: number,
    fromBeatId: string,
    toBeatId: string
  ) => void | Promise<void>
  // Per-scene storyboard frame viewer (Pre-Vis beat images)
  onGenerateBeatFrame?: (sceneIdx: number, beatId: string) => Promise<void>
  onGenerateBeatStartFrame?: (sceneIdx: number, beatId: string) => Promise<void>
  onGenerateBeatEndFrame?: (sceneIdx: number, beatId: string) => Promise<void>
  onGenerateBeatFrames?: (sceneIdx: number, beatId: string) => Promise<void>
  onUsePrevEndFrameAsStart?: (sceneIdx: number, beatId: string) => Promise<void>
  onUsePrevClipEndFrameAsStart?: (
    sceneIdx: number,
    beatId: string,
    options?: { streamLanguage?: string }
  ) => Promise<string | null | void>
  onDeleteBeatStartFrame?: (sceneIdx: number, beatId: string) => Promise<void>
  onDeleteBeatEndFrame?: (sceneIdx: number, beatId: string) => Promise<void>
  onGenerateDialogueFrame?: (sceneIdx: number, dialogueIdx: number) => Promise<void>
  onUploadBeatFrame?: (sceneIdx: number, beatId: string, file: File, frameRole?: 'start' | 'action-start' | 'end') => void
  onUploadDialogueFrame?: (sceneIdx: number, dialogueIdx: number, file: File) => void
  onSaveEditedBeatFrame?: (sceneIdx: number, beatId: string, url: string, frameRole?: 'start' | 'action-start' | 'end') => void
  onRestoreStillVersion?: (
    sceneIdx: number,
    slot: import('@/lib/storyboard/types').StoryboardFrameSlot,
    versionId: string
  ) => void
  onSaveBeatKenBurns?: (sceneIdx: number, beatId: string, settings: import('@/lib/storyboard/kenBurnsFrame').BeatKenBurnsSettings) => void
  onSetScreeningPoster?: (sceneIdx: number, frameKey: string | null, imageUrl: string | null) => void
  onSaveEditedDialogueFrame?: (sceneIdx: number, dialogueIdx: number, url: string) => void
  onSaveEditedCustomFrame?: (sceneIdx: number, frameId: string, url: string) => void
  onSaveEditedStoryboardScene?: (sceneIdx: number, url: string) => void
  onDirectFrame?: (sceneIdx: number, slot: import('@/lib/storyboard/types').StoryboardFrameSlot) => void
  onDirectorFrame?: (sceneIdx: number, slot: import('@/lib/storyboard/types').StoryboardFrameSlot) => void
  /** Spinner key while Direct generates from the prompt builder (page-owned run). */
  generatingDirectSlotKey?: string | null
  onAddStoryboardFrame?: (sceneIdx: number) => void | Promise<void>
  onDeleteStoryboardFrame?: (sceneIdx: number, frameId: string) => void | Promise<void>
  onGenerateCustomFrame?: (sceneIdx: number, frameId: string) => Promise<void>
  onUploadCustomFrame?: (sceneIdx: number, frameId: string, file: File) => void
  onUploadStoryboardScene?: (sceneIdx: number, file: File) => void
  onExpressSceneGenerate?: (
    sceneIdx: number,
    language: string,
    options?: ExpressSceneConfirmOptions & { finalizeOnly?: boolean }
  ) => Promise<void>
  /** Session default for Frame Agent, Regen, and Direct Frame on this project. */
  frameGenerationQuality?: StoryboardQuality
  onFrameGenerationQualityChange?: (quality: StoryboardQuality) => void
  frameGenerationMode?: import('@/lib/generation/stillPolicy').StillGenerationMode
  onFrameGenerationModeChange?: (
    mode: import('@/lib/generation/stillPolicy').StillGenerationMode
  ) => void
  /** Session default for Video Agent and Take. Not persisted. */
  videoGenerationQuality?: VideoGenerationQuality
  onVideoGenerationQualityChange?: (quality: VideoGenerationQuality) => void
  videoGenerationMode?: VideoGenerationMode
  onVideoGenerationModeChange?: (mode: VideoGenerationMode) => void
  videoSourceMethod?: import('@/lib/video/videoGenerationPolicy').VideoSourceMethod
  onVideoSourceMethodChange?: (
    method: import('@/lib/video/videoGenerationPolicy').VideoSourceMethod
  ) => void
  expressStatus?: import('./SceneGallery').ExpressSceneStatusMap
  expressGateBlocked?: boolean
  onExpressGateBlocked?: () => void
  isExpressRunning?: boolean
  narrationVoice?: unknown
  /** Focus a spoken-line speaker control after a failed TTS toast CTA. */
  pendingSpeakerAssign?: { sceneIdx: number; dialogueIndex: number } | null
  onPendingSpeakerAssignHandled?: () => void
  pendingSceneReferencesIndex?: number | null
  onPendingSceneReferencesHandled?: () => void
  pendingDirectShot?: DirectShotTarget | null
  onPendingDirectShotHandled?: () => void
  pendingWorkflowTab?: string | null
  onPendingWorkflowTabHandled?: () => void
  /** Select a source shot. Promo rows pass openDialog false so the dialog stays closed. */
  onOpenDirectShot?: (request: DirectShotRequest) => void
  /** Language streams configured in Production → Streams. */
  projectStreams?: ProjectStream[]
  /** Whether shot/still/clip prompts are currently being updated or saved. */
  isUpdatingPrompts?: boolean
}

// Transform score analysis data to review format
function transformScoreToReview(scoreAnalysis: any): any {
  if (!scoreAnalysis) return null
  
  const recommendations = scoreAnalysis.recommendations || []
  
  // Filter out fallback recommendations (identified by ID pattern or specific titles)
  const validRecommendations = recommendations.filter((r: any) => 
    !r.id?.startsWith('fallback-') && 
    r.title !== 'Scene Analysis Unavailable'
  )
  
  // Extract category scores
  const categories = [
    { name: "Director Perspective", score: scoreAnalysis.directorScore || scoreAnalysis.overallScore },
    { name: "Audience Perspective", score: scoreAnalysis.audienceScore || scoreAnalysis.overallScore }
  ]
  
  // Generate analysis summary from valid recommendations
  const analysis = validRecommendations.length > 0
    ? validRecommendations.map((r: any) => r.description || r.title || r.rationale).join(' ')
    : `Scene scored ${scoreAnalysis.overallScore}/100. Director perspective: ${scoreAnalysis.directorScore}/100, Audience perspective: ${scoreAnalysis.audienceScore}/100.`
  
  // Map recommendations by priority (using valid recommendations only)
  const improvements = validRecommendations
    .filter((r: any) => r.priority === 'high' || r.priority === 'medium')
    .map((r: any) => r.title || r.description)
  
  const strengths = validRecommendations
    .filter((r: any) => r.priority === 'low')
    .map((r: any) => r.title || r.description)
  
  const recommendationTexts = validRecommendations
    .map((r: any) => r.rationale || r.impact || r.title)
    .filter((text: any) => text && text.length > 0 && text !== 'N/A')
  
  return {
    overallScore: scoreAnalysis.overallScore,
    categories,
    analysis,
    strengths: strengths.length > 0 ? strengths : ['Scene structure is well-formed'],
    improvements: improvements.length > 0 ? improvements : ['No specific improvements identified'],
    recommendations: recommendationTexts.length > 0 ? recommendationTexts : ['Scene meets basic quality standards'],
    generatedAt: scoreAnalysis.generatedAt || new Date().toISOString()
  }
}

// Stoplight color system for scores
function getStoplightTextColor(score: number): string {
  if (score >= 85) return 'text-green-600 dark:text-green-400'  // Green: Good
  if (score >= 75) return 'text-yellow-600 dark:text-yellow-400'  // Yellow: Fair
  return 'text-red-600 dark:text-red-400'  // Red: Needs Work
}

function getStoplightBgColor(score: number): string {
  if (score >= 85) return 'bg-green-500'  // Green
  if (score >= 75) return 'bg-yellow-500'  // Yellow
  return 'bg-red-500'  // Red
}

function getScoreLabel(score: number): string {
  if (score >= 90) return 'Excellent'
  if (score >= 85) return 'Good'
  if (score >= 75) return 'Fair'
  return 'Needs Work'
}

// Legacy function for backward compatibility
function getScoreColor(score: number): string {
  if (score >= 90) return 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300'
  if (score >= 75) return 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
  if (score >= 60) return 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300'
  return 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300'
}

function sceneHeadingLabel(scene: any, index: number): string {
  if (isPromoCinematicScene(scene)) {
    return promoSceneDisplayName(scene)
  }
  const headingText =
    typeof scene?.heading === 'string'
      ? scene.heading
      : typeof scene?.heading === 'object' && scene?.heading !== null
        ? (scene.heading as { text?: string })?.text
        : ''
  return formatSceneHeading(headingText) || headingText || `Scene ${index + 1}`
}

function sceneNavBadgeLabel(scene: any, index: number, allScenes?: unknown[]): string {
  if (isPromoCinematicScene(scene)) {
    const promos = findPromoScenes(allScenes)
    if (promos.length > 1) {
      const found = promos.find((p) => p.index === index)
      return found ? `PROMO ${found.promoNumber}` : 'PROMO'
    }
    return 'PROMO'
  }
  return `S${index + 1}`
}

function sceneNavOptionLabel(
  scene: any,
  index: number,
  totalScenes: number,
  allScenes?: unknown[]
): string {
  if (isPromoCinematicScene(scene)) {
    const badge = sceneNavBadgeLabel(scene, index, allScenes)
    const name = promoSceneDisplayName(scene)
    return name && name.toUpperCase() !== 'PROMO' ? `${badge}: ${name}` : badge
  }
  return `S${index + 1}/${totalScenes}: ${sceneHeadingLabel(scene, index)}`
}

function audienceScoreClass(score: number): string {
  if (score >= 80) return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
  if (score >= 60) return 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50'
  return 'bg-rose-500/20 text-rose-300 border-rose-400/50'
}

/** Resolved dialogue/narration duration for generate-segments (en vs en-US vs flat array + word fallback). */
function computeSceneTotalAudioSecondsForSegmentation(scene: any): number {
  const nar = Number(
    scene.narrationAudio?.en?.duration ??
      scene.narrationAudio?.['en-US']?.duration ??
      scene.narrationDuration ??
      0
  )
  const da = scene.dialogueAudio
  const arr: any[] = Array.isArray(da)
    ? da
    : da?.en ||
      da?.['en-US'] ||
      (Object.values(da || {}).find(
        (v): v is any[] => Array.isArray(v) && v.length > 0
      ) ?? [])
  let dialogueSum = 0
  if (Array.isArray(arr) && arr.length > 0) {
    dialogueSum = arr.reduce((acc: number, d: any) => {
      const raw = d?.duration ?? d?.durationSeconds
      if (typeof raw !== 'number' || raw <= 0) return acc
      if (raw > 600 && raw < 3_600_000) return acc + raw / 1000
      return acc + raw
    }, 0)
  }
  if (dialogueSum < 0.5 && Array.isArray(scene.dialogue)) {
    dialogueSum = scene.dialogue.reduce((acc: number, d: any) => {
      const t = d.line || d.text || d.dialogue || ''
      const spoken = stripDirectionBracketsForTiming(t)
      return acc + spoken.split(/\s+/).filter(Boolean).length / 2.5
    }, 0)
  }
  return Math.max(nar, dialogueSum, 1) + 2
}

function normalizeScenes(source: any): any[] {
  if (!source) {
    return []
  }

  const candidates = [
    source?.script?.scenes,
    source?.scenes,
    source?.visionPhase?.script?.script?.scenes,
    source?.visionPhase?.scenes,
    source?.metadata?.visionPhase?.script?.script?.scenes,
    source?.metadata?.visionPhase?.scenes
  ]

  for (const candidate of candidates) {
    if (Array.isArray(candidate) && candidate.length > 0) {
      return candidate
    }
  }

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate
    }
  }

  return []
}

const getSceneDomId = (scene: any, index: number) => {
  const rawId = (scene?.id || `scene-${index}`).toString()
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '-')
  return `scene-card-${safeId}`
}

function BlueprintBeatGroupHeader({
  scenes,
  sceneIdx,
  beats = [],
  collapsed = false,
  onToggleCollapsed,
  onSelectSceneIndex,
}: {
  scenes: Array<Record<string, unknown>>
  sceneIdx: number
  beats?: BlueprintBeatInput[]
  collapsed?: boolean
  onToggleCollapsed?: () => void
  onSelectSceneIndex?: (index: number) => void
}) {
  const tStudio = useTranslations('production.studio')
  const group = useMemo(() => getBlueprintBeatGroup(scenes, sceneIdx), [scenes, sceneIdx])
  const neighbors = useMemo(
    () => getNeighboringChapterSceneIndices(scenes, sceneIdx),
    [scenes, sceneIdx]
  )
  if (!group) return null

  const { beatIndex, sceneIndices, positionInGroup } = group
  const rawBeatTitle = scenes[sceneIdx]?.blueprintBeatTitle
  const storedTitle = typeof rawBeatTitle === 'string' ? rawBeatTitle.trim() : ''
  const beatLine = resolveChapterBeatLine(beats[beatIndex], storedTitle)
  const chapterLabel = tStudio('chapter', { name: chapterName(beatIndex) })
  const prevIdx = neighbors.prevSceneIndex
  const nextIdx = neighbors.nextSceneIndex

  return (
    <div className="rounded-lg border border-purple-500/30 bg-purple-950/40 px-4 py-3 flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={onToggleCollapsed}
                  className="p-1.5 text-gray-400 hover:text-white hover:bg-white/10 rounded-full transition-colors shrink-0"
                  aria-expanded={!collapsed}
                  aria-controls="production-studio-chapter-description"
                  aria-label={collapsed ? tStudio('showChapter') : tStudio('hideChapter')}
                  title={collapsed ? tStudio('showChapter') : tStudio('hideChapter')}
                >
                  {collapsed ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronUp className="w-4 h-4" />
                  )}
                </button>
              </TooltipTrigger>
              <TooltipContent className="bg-gray-900 dark:bg-gray-800 text-white border border-gray-700">
                {collapsed ? tStudio('showChapter') : tStudio('hideChapter')}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
          <div className="min-w-0">
            <p
              id="production-studio-chapter-heading"
              className="text-xs font-bold text-purple-200 truncate"
            >
              {chapterLabel}
            </p>
            <p className="text-xs text-purple-200/70">
              {tStudio('sceneInChapter', {
                position: positionInGroup,
                total: sceneIndices.length,
              })}
            </p>
          </div>
        </div>
        {onSelectSceneIndex && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={prevIdx === undefined}
              onClick={() => prevIdx !== undefined && onSelectSceneIndex(prevIdx)}
              className="px-2 py-1 text-xs rounded border border-purple-500/40 text-purple-200 hover:bg-purple-900/50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {tStudio('prevChapter')}
            </button>
            <button
              type="button"
              disabled={nextIdx === undefined}
              onClick={() => nextIdx !== undefined && onSelectSceneIndex(nextIdx)}
              className="px-2 py-1 text-xs rounded border border-purple-500/40 text-purple-200 hover:bg-purple-900/50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {tStudio('nextChapter')}
            </button>
          </div>
        )}
      </div>
      {!collapsed && beatLine ? (
        <p
          id="production-studio-chapter-description"
          className="pl-9 text-sm text-white/90 break-words"
        >
          {beatLine}
        </p>
      ) : null}
    </div>
  )
}

// Sortable Scene Card Wrapper for drag-and-drop
function SortableSceneCard({ id, onAddScene, onDeleteScene, onEditScene, onGenerateSceneScore, generatingScoreFor, getScoreColorClass, onEditImage, totalScenes, onNavigateScene, scenes, script, onScriptChange, setEditingImageData, setImageEditModalOpen, getPlaybackOffsetForScene, handlePlaybackOffsetChange, getSuggestedOffsetForScene, onAnalyzeScene, analyzingSceneIndex, onResyncAudioTiming, resyncingAudioSceneIndex, onResetSegments, ...props }: any) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id })

  const style = {
    transform: props.workflowFullscreen ? undefined : CSS.Transform.toString(transform),
    transition: props.workflowFullscreen ? undefined : transition,
  }

  return (
    <div ref={setNodeRef} style={style} {...attributes}>
      <SceneCard 
        {...props} 
        onAddScene={onAddScene}
        onDeleteScene={onDeleteScene}
        onEditScene={onEditScene}
        onUpdateSceneAudio={props.onUpdateSceneAudio}
        onDeleteSceneAudio={props.onDeleteSceneAudio}
        onGenerateSceneScore={onGenerateSceneScore}
        generatingScoreFor={generatingScoreFor}
        getScoreColorClass={getScoreColorClass}
        dragHandleProps={listeners}
        onOpenSceneReview={props.onOpenSceneReview}
        onEditImage={onEditImage}
        totalScenes={totalScenes}
        onNavigateScene={onNavigateScene}
        scenes={scenes}
        script={script}
        onScriptChange={onScriptChange}
        setEditingImageData={setEditingImageData}
        setImageEditModalOpen={setImageEditModalOpen}
        getPlaybackOffsetForScene={getPlaybackOffsetForScene}
        handlePlaybackOffsetChange={handlePlaybackOffsetChange}
        getSuggestedOffsetForScene={getSuggestedOffsetForScene}
        onAnalyzeScene={onAnalyzeScene}
        analyzingSceneIndex={analyzingSceneIndex}
        onResyncAudioTiming={onResyncAudioTiming}
        resyncingAudioSceneIndex={resyncingAudioSceneIndex}
        onResetSegments={onResetSegments}
      />
    </div>
  )
}

// Film context fix deployed v3 - 2025-02-20 with default projectTitle
export function ScriptPanel({ script, onScriptChange, isUpdatingPrompts = false, onAudioSlotSaved, isGenerating, onExpandScene, onExpandAllScenes, onGenerateSceneImage, characters = [], projectId, projectMetadata = null, visualStyle, projectAspectRatio = '16:9', validationWarnings = {}, validationInfo = {}, onDismissValidationWarning, onPlayAudio, onGenerateSceneAudio, onGenerateLanguageStream, isGeneratingAudio, productionReadiness = undefined, onPlayScript, onOpenScreeningRoom, onAddScene, onDeleteScene, onReorderScenes, directorScore, audienceScore, onGenerateReviews, isGeneratingReviews, onCancelReviews, onShowReviews, onOpenReferences, characterSpellingIssueCount = 0, onOpenUnifyCharacterNames, onOpenPromo, onOpenProductionBuilder, isProductionAgentRunning = false, onShowTreatmentReview, onOpenGlobalArtStyle, onRefactorFoundation, onEditScene, onEditSceneWithRecommendations, onPolishScene, polishingSceneIndex = null, revealPolishSceneIndex = null, onTogglePolishRecommendation, onUpdateSceneAudio, onDeleteSceneAudio, onEnhanceSceneContext, onGenerateSceneScore, generatingScoreFor, getScoreColorClass, hasBYOK = false, onOpenBYOK, generatingDirectionFor, onGenerateAllCharacters, sceneProductionData = {}, sceneProductionReferences = {}, onInitializeSceneProduction, onSegmentPromptChange, onSegmentKeyframeChange, onSegmentDialogueAssignmentChange, onSegmentGenerate, onSegmentUpload, onSegmentAnimaticSettingsChange, onRenderedSceneUrlChange, onProductionDataChange, onResetSegments, onAddSegment, onAddFullSegment, onDeleteSegment, onSegmentResize, onReorderSegments, onAudioClipChange, onCleanupStaleAudioUrl, onAddEstablishingShot, onEstablishingShotStyleChange, onBackdropVideoGenerated, onGenerateEndFrame, onEndFrameGenerated, sceneAudioTracks = {}, bookmarkedScene, onBookmarkScene, onJumpToBookmark, showDashboard = false, onToggleDashboard, onOpenAssets, isGeneratingKeyframe = false, generatingKeyframeSceneNumber = null, selectedSceneIndex = null, onSelectSceneIndex, productionProgressSlot, onAddToReferenceLibrary, onSaveStudioLocation, openScriptEditorWithInstruction = null, onClearScriptEditorInstruction, onMarkWorkflowComplete, onDismissStaleWarning, onSyncPreVisToScript, sceneReferences = [], objectReferences = [], locationReferences = [], onExpressSceneReferences, isExpressGeneratingReferences = false, onOpenReferenceLibrary, onAddDirectedLocationVersion, onUpdateRequirementInline, onSyncContinuityCatalog, onSelectTake, onDeleteTake, onGenerateSegmentFrames, onEditFrame, onUploadFrame, generatingFrameForSegment = null, generatingFramePhase = null, projectTitle = '', projectLogline = '', projectDuration, seriesInfo = null, storedTranslations, onSaveTranslations, onAnalyzeScene, analyzingSceneIndex = null, onResyncAudioTiming, resyncingAudioSceneIndex = null, recentlyUpdatedSceneIndex = null, focusedSceneIndex = null, onJumpToImpactScene, onToggleAudienceRecommendation, onRegenerateScript, isRegeneratingScript = false, onModerationReport, onAudioRunReport, onVideoRunReport, onVideoRunCancelReady, onSceneRenderQueued, onApproveStoryboard, approvingStoryboardFor = null, onReorderBeats, onGenerateBeatFrame, onGenerateBeatStartFrame, onGenerateBeatEndFrame, onGenerateBeatFrames, onUsePrevEndFrameAsStart, onUsePrevClipEndFrameAsStart, onDeleteBeatStartFrame, onDeleteBeatEndFrame, onGenerateDialogueFrame, onUploadBeatFrame, onUploadDialogueFrame, onSaveEditedBeatFrame, onRestoreStillVersion, onSaveBeatKenBurns, onSetScreeningPoster, onSaveEditedDialogueFrame, onSaveEditedCustomFrame, onSaveEditedStoryboardScene, onDirectFrame, onDirectorFrame, generatingDirectSlotKey = null, onAddStoryboardFrame, onDeleteStoryboardFrame, onGenerateCustomFrame, onUploadCustomFrame, onUploadStoryboardScene, onExpressSceneGenerate, frameGenerationQuality = 'draft', onFrameGenerationQualityChange, frameGenerationMode = 'standard', onFrameGenerationModeChange, videoGenerationQuality = 'draft', onVideoGenerationQualityChange, videoGenerationMode = 'standard', onVideoGenerationModeChange, videoSourceMethod = 'auto', onVideoSourceMethodChange, expressStatus, expressGateBlocked = false, onExpressGateBlocked, isExpressRunning = false, narrationVoice, pendingSpeakerAssign = null, onPendingSpeakerAssignHandled, pendingSceneReferencesIndex = null, onPendingSceneReferencesHandled, pendingDirectShot = null, onPendingDirectShotHandled, pendingWorkflowTab = null, onPendingWorkflowTabHandled, onOpenDirectShot, projectStreams = [] }: ScriptPanelProps) {

  const tStudio = useTranslations('production.studio')
  const tCommon = useTranslations('common')

  
  // Credits context & live rate card for budget telemetry
  const { credits: userCredits } = useCredits()
  const { rateCard: liveRateCard } = useLiveRateCard()
  const setSidebarProjectBudgetSummary = useStore((s) => s.setSidebarProjectBudgetSummary)
  const registerQuickActionHandler = useStore((s) => s.registerQuickActionHandler)
  const unregisterQuickActionHandler = useStore((s) => s.unregisterQuickActionHandler)
  const [initialBudgetSection, setInitialBudgetSection] = useState<
    'plan' | 'rollup' | 'breakdown' | 'savings' | undefined
  >(undefined)

  const budgetMetadata = useMemo(() => {
    const fromProject = (projectMetadata ?? {}) as Record<string, unknown>
    const fromScript = (script?.metadata ?? {}) as Record<string, unknown>
    // Prefer script overlay for freshly saved budget params; keep project for
    // creditsUsed / visionPhase.production when script metadata is sparse.
    return Object.keys(fromProject).length || Object.keys(fromScript).length
      ? ({ ...fromProject, ...fromScript } as Record<string, unknown>)
      : null
  }, [projectMetadata, script?.metadata])

  const creditsBudget = useMemo(
    () => getProjectCreditsBudget(budgetMetadata),
    [budgetMetadata]
  )
  const planFinishDate = useMemo(() => {
    const saved = parseCreditsBudgetParamsV2(budgetMetadata?.creditsBudgetParams)
    const iso = latestScheduleDate(saved?.schedule)
    return iso ? formatPlanDate(iso) : null
  }, [budgetMetadata])

  /**
   * What the Frame Agent composes prompts with. A direction edit recomposes the
   * beat's prompt too, and doing that without the style anchor and lookbook the
   * agent uses produced two different prompts for the same beat depending on
   * which path last touched it.
   */
  const promptComposition = useMemo(() => {
    const visionPhase = (projectMetadata as { visionPhase?: Record<string, unknown> } | null)
      ?.visionPhase
    return {
      artStyleAnchor: resolveProjectArtStyle(projectMetadata),
      lookbook: visionPhase?.lookbook as ProjectLookbook | undefined,
    }
  }, [projectMetadata])

  const saveProjectBudget = useCallback(
    async (budget: number, budgetParams?: Record<string, unknown>) => {
      if (!projectId) return
      const response = await fetch(`/api/projects/${projectId}/budget`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creditsBudget: budget,
          ...(budgetParams ? { creditsBudgetParams: budgetParams } : {}),
        }),
      })
      if (!response.ok) {
        throw new Error('Failed to save budget')
      }
      if (onScriptChange && script) {
        onScriptChange({
          ...script,
          metadata: {
            ...(script.metadata || {}),
            creditsBudget: budget,
            ...(budgetParams ? { creditsBudgetParams: budgetParams } : {}),
          },
        })
      }
      window.dispatchEvent(new CustomEvent('project-updated'))
    },
    [projectId, onScriptChange, script]
  )

  const handleQuickSetBudget = useCallback(async () => {
    if (!projectId) {
      toast.error('Save the project before setting a budget')
      return
    }

    if (creditsBudget > 0) {
      setCostCalculatorOpen(true)
      return
    }

    setIsSettingBudget(true)
    try {
      const metadata = (budgetMetadata || {}) as Record<string, unknown>
      const scope = readProjectBudgetScope({
        script,
        metadata,
        productionScenes: sceneProductionData as Record<string, unknown>,
      })
      const saved = parseCreditsBudgetParamsV2(metadata.creditsBudgetParams)
      const method = saved?.method ?? DEFAULT_PRODUCTION_METHOD
      const defaults = applyMethodDefaults(method)
      const byokExcludeMedia = Boolean(
        hasBYOK ||
          saved?.byokExcludeMedia ||
          (metadata.creditsBudgetParams as { byokExcludeMedia?: boolean } | undefined)
            ?.byokExcludeMedia
      )
      const estimate = estimateProductionBudget({
        scenes: scope.scenes,
        beats: scope.beats,
        segmentDurationSec: scope.segmentDurationSec,
        method,
        frameQuality: saved?.frameQuality ?? defaults.frameQuality,
        videoQuality: saved?.videoQuality ?? defaults.videoQuality,
        frameIterations: saved?.frameIterations ?? defaults.frameIterations,
        videoIterations: saved?.videoIterations ?? defaults.videoIterations,
        topazEnabled: saved?.topazEnabled ?? defaults.topazEnabled,
        intelligenceEnabled: saved?.intelligenceEnabled ?? defaults.intelligenceEnabled,
        byokExcludeMedia,
        creditsUsed: scope.creditsUsed,
        framesDone: scope.framesDone,
        videosDone: scope.videosDone,
        observedVideoTakesAvg: scope.observedVideoTakesAvg ?? undefined,
        hasByokKeys: hasBYOK,
      })
      const budget = estimate.plannedTotal
      const budgetParams = buildProductionBudgetParams({
        method,
        frameQuality: saved?.frameQuality ?? defaults.frameQuality,
        videoQuality: saved?.videoQuality ?? defaults.videoQuality,
        frameIterations: saved?.frameIterations ?? defaults.frameIterations,
        videoIterations: saved?.videoIterations ?? defaults.videoIterations,
        topazEnabled: saved?.topazEnabled ?? defaults.topazEnabled,
        intelligenceEnabled: saved?.intelligenceEnabled ?? defaults.intelligenceEnabled,
        byokExcludeMedia,
        segmentDurationSec: scope.segmentDurationSec,
      })

      await saveProjectBudget(budget, budgetParams)

      toast.success(`Budget set to ${budget.toLocaleString()} credits`, {
        action: {
          label: 'Adjust',
          onClick: () => setCostCalculatorOpen(true),
        },
      })
    } catch (error) {
      console.error('Failed to set budget:', error)
      toast.error('Failed to set budget')
    } finally {
      setIsSettingBudget(false)
    }
  }, [projectId, creditsBudget, saveProjectBudget, hasBYOK, script, budgetMetadata, sceneProductionData])
  
  const [expandingScenes, setExpandingScenes] = useState<Set<number>>(new Set())
  const [selectedScene, setSelectedScene] = useState<number | null>(null)
  const [reportPreviewOpen, setReportPreviewOpen] = useState(false)
  const [storyboardPreviewOpen, setStoryboardPreviewOpen] = useState(false)
  const [sceneDirectionPreviewOpen, setSceneDirectionPreviewOpen] = useState(false)
  const [exportDialogOpen, setExportDialogOpen] = useState(false)
  const [costCalculatorOpen, setCostCalculatorOpen] = useState(false)
  const [isSettingBudget, setIsSettingBudget] = useState(false)
  const [selectedLanguage, setSelectedLanguage] = useState<string>('en')

  // Live scene-level & project budget telemetry for Left Sidebar + Active Scene Pill
  const liveBudgetTelemetry = useMemo(() => {
    if (!projectId) return null
    const metadata = (budgetMetadata || {}) as Record<string, unknown>
    const scope = readProjectBudgetScope({
      script,
      metadata,
      productionScenes: sceneProductionData as Record<string, unknown>,
    })
    if (scope.scenes === 0 && scope.creditsUsed === 0 && creditsBudget === 0) {
      return null
    }
    const saved = parseCreditsBudgetParamsV2(metadata.creditsBudgetParams)
    const method = saved?.method ?? DEFAULT_PRODUCTION_METHOD
    const defaults = applyMethodDefaults(method)
    const frameQuality = saved?.frameQuality ?? defaults.frameQuality
    const videoQuality = saved?.videoQuality ?? defaults.videoQuality
    const frameIterations = saved?.frameIterations ?? defaults.frameIterations
    const videoOn = videoQuality !== 'none'
    const videoIterations = videoOn ? (saved?.videoIterations ?? defaults.videoIterations) : 0
    const topazEnabled = saved?.topazEnabled ?? defaults.topazEnabled
    const intelligenceEnabled = saved?.intelligenceEnabled ?? defaults.intelligenceEnabled
    const byokExcludeMedia = Boolean(
      hasBYOK ||
        saved?.byokExcludeMedia ||
        (metadata.creditsBudgetParams as { byokExcludeMedia?: boolean } | undefined)
          ?.byokExcludeMedia
    )

    const estimate = estimateProductionBudget({
      scenes: scope.scenes,
      beats: scope.beats,
      segmentDurationSec: scope.segmentDurationSec,
      method,
      frameQuality,
      videoQuality,
      frameIterations,
      videoIterations,
      topazEnabled,
      intelligenceEnabled,
      byokExcludeMedia,
      creditsUsed: scope.creditsUsed,
      framesDone: scope.framesDone,
      videosDone: scope.videosDone,
      observedVideoTakesAvg: scope.observedVideoTakesAvg ?? undefined,
      creditsBudget,
      hasByokKeys: hasBYOK,
      rateCard: liveRateCard,
    })

    const frameUnitRaw = getFrameUnitCost(frameQuality, liveRateCard)
    const videoUnitRaw = getVideoUnitCost(videoQuality, scope.segmentDurationSec, {
      rateCard: liveRateCard,
    })
    const billedFrameUnit = byokExcludeMedia ? byokMediaCredits(frameUnitRaw) : frameUnitRaw
    const billedVideoUnit = byokExcludeMedia ? byokMediaCredits(videoUnitRaw) : videoUnitRaw
    const sceneSubBudgets = saved?.sceneSubBudgets ?? scope.sceneSubBudgets

    const rollup = rollupProductionBudget({
      scenes: scope.sceneActuals,
      frameIterations,
      videoIterations,
      frameUnit: billedFrameUnit,
      videoUnit: billedVideoUnit,
      topazCredits: estimate.topaz.credits,
      intelligenceCredits: estimate.intelligence.credits,
      videoOn,
      segmentDurationSec: scope.segmentDurationSec,
      byok: byokExcludeMedia,
      rateCard: liveRateCard,
      sceneSpendBySceneId: scope.sceneSpendBySceneId,
      sceneSubBudgets,
    })

    const calibration = computeBudgetCalibration({
      rollup,
      creditsBudget,
      projectCreditsUsed: scope.creditsUsed,
      videoOn,
    })

    const allSceneLines = flattenRollupScenes(rollup)
    const rawScenes: any[] = Array.isArray((script as any)?.script?.scenes)
      ? (script as any).script.scenes
      : Array.isArray((script as any)?.scenes)
        ? (script as any).scenes
        : []
    const activeIdx =
      selectedSceneIndex !== null && selectedSceneIndex >= 0 && selectedSceneIndex < rawScenes.length
        ? selectedSceneIndex
        : 0
    const activeRawScene = rawScenes[activeIdx]
    const activeRawId = activeRawScene?.id || activeRawScene?.sceneId || `scene-${activeIdx + 1}`
    const activeSceneLine =
      allSceneLines.find((s) => s.sceneId === activeRawId) ??
      allSceneLines[activeIdx] ??
      null

    const budgetTarget = creditsBudget > 0 ? creditsBudget : rollup.masterCredits
    const forecastTotal = calibration.calibrationAvailable
      ? calibration.calibratedProjectEac
      : Math.max(scope.creditsUsed, rollup.totalEacCredits)
    const varianceCredits = budgetTarget > 0 ? forecastTotal - budgetTarget : 0
    const status: SidebarProjectBudgetSummary['status'] =
      budgetTarget > 0 && (scope.creditsUsed > budgetTarget || varianceCredits > budgetTarget * 0.05)
        ? 'over-budget'
        : budgetTarget > 0 && (scope.creditsUsed >= budgetTarget * 0.85 || varianceCredits > 0)
          ? 'near-limit'
          : 'on-track'

    const summary: SidebarProjectBudgetSummary = {
      projectId,
      creditsUsed: Math.max(scope.creditsUsed, rollup.totalActualCredits),
      creditsBudget: budgetTarget,
      forecastTotal,
      varianceCredits,
      status,
      calibrationAvailable: calibration.calibrationAvailable,
      completedScenes: calibration.completedSceneCount,
      totalScenes: calibration.totalSceneCount,
      activeScene: activeSceneLine
        ? {
            sceneId: activeSceneLine.sceneId,
            sceneNumber: activeIdx + 1,
            title: activeSceneLine.title,
            actualCredits: activeSceneLine.actualCredits,
            subBudgetCredits: activeSceneLine.subBudgetCredits,
            retakeCredits: activeSceneLine.retakeCredits,
            retakeCount: activeSceneLine.retakeCount,
            status: activeSceneLine.status,
          }
        : null,
    }

    return { summary, activeSceneLine, activeSceneNumber: activeIdx + 1, calibration, rollup }
  }, [
    projectId,
    budgetMetadata,
    script,
    sceneProductionData,
    creditsBudget,
    hasBYOK,
    liveRateCard,
    selectedSceneIndex,
  ])

  useEffect(() => {
    setSidebarProjectBudgetSummary(liveBudgetTelemetry?.summary ?? null)
  }, [liveBudgetTelemetry, setSidebarProjectBudgetSummary])

  useEffect(() => {
    return () => {
      setSidebarProjectBudgetSummary(null)
    }
  }, [setSidebarProjectBudgetSummary])

  useEffect(() => {
    const openBudget = (tab?: 'plan' | 'rollup' | 'breakdown' | 'savings') => {
      setInitialBudgetSection(tab)
      setCostCalculatorOpen(true)
    }
    registerQuickActionHandler('open-budget-manager', () => openBudget('rollup'))
    const handleEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: 'plan' | 'rollup' | 'breakdown' | 'savings' }>).detail
      openBudget(detail?.tab ?? 'rollup')
    }
    window.addEventListener('sceneflow:open-budget-manager', handleEvent)
    return () => {
      unregisterQuickActionHandler('open-budget-manager')
      window.removeEventListener('sceneflow:open-budget-manager', handleEvent)
    }
  }, [registerQuickActionHandler, unregisterQuickActionHandler])

  // Language playback offset per scene (for translated audio alignment)
  // Key: sceneId, Value: { languageCode: offsetSeconds }
  const [playbackOffsets, setPlaybackOffsets] = useState<Record<string, Record<string, number>>>({})
  
  // Translation import/export state
  const [translationImportOpen, setTranslationImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  
  // Collapsible UI state with localStorage persistence
  const [sceneNavigationCollapsed, setSceneNavigationCollapsed] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('sceneNavigationCollapsed')
      return saved ? JSON.parse(saved) : false
    }
    return false
  })
  const [sceneNavigationView, setSceneNavigationView] = useState<'list' | 'timeline'>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('sceneNavigationView') === 'timeline' ? 'timeline' : 'list'
    }
    return 'list'
  })
  const [audioTimelineCollapsed, setAudioTimelineCollapsed] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('audioTimelineCollapsed')
      return saved ? JSON.parse(saved) : true // Default collapsed
    }
    return true // Default collapsed
  })
  const [studioHeaderCollapsed, setStudioHeaderCollapsed] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('productionStudioHeaderCollapsed')
      return saved ? JSON.parse(saved) : true
    }
    return true
  })
  const [chapterSectionCollapsed, setChapterSectionCollapsed] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('productionStudioChapterCollapsed')
      return saved ? JSON.parse(saved) : true
    }
    return true
  })
  const [sceneTitleCollapsed, setSceneTitleCollapsed] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('productionStudioSceneTitleCollapsed')
      return saved ? JSON.parse(saved) : false
    }
    return false
  })
  const [workflowFullscreen, setWorkflowFullscreen] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('productionSceneWorkflowFullscreen')
      return saved ? JSON.parse(saved) : false
    }
    return false
  })
  const blueprintBeats = useMemo(
    () => treatmentBeatsFromMetadata(projectMetadata),
    [projectMetadata]
  )
  
  // Persist collapsed states to localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('sceneNavigationCollapsed', JSON.stringify(sceneNavigationCollapsed))
    }
  }, [sceneNavigationCollapsed])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('sceneNavigationView', sceneNavigationView)
    }
  }, [sceneNavigationView])
  
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('audioTimelineCollapsed', JSON.stringify(audioTimelineCollapsed))
    }
  }, [audioTimelineCollapsed])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('productionStudioHeaderCollapsed', JSON.stringify(studioHeaderCollapsed))
    }
  }, [studioHeaderCollapsed])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('productionStudioChapterCollapsed', JSON.stringify(chapterSectionCollapsed))
    }
  }, [chapterSectionCollapsed])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('productionStudioSceneTitleCollapsed', JSON.stringify(sceneTitleCollapsed))
    }
  }, [sceneTitleCollapsed])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('productionSceneWorkflowFullscreen', JSON.stringify(workflowFullscreen))
    }
  }, [workflowFullscreen])

  useEffect(() => {
    if (!workflowFullscreen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (document.fullscreenElement) return
      if (
        document.querySelector(
          '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'
        )
      ) {
        return
      }
      setWorkflowFullscreen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [workflowFullscreen])
  
  // Image Edit Modal state
  const [imageEditModalOpen, setImageEditModalOpen] = useState(false)
  const [editingImageData, setEditingImageData] = useState<{ 
    url: string
    sceneIdx: number
    // Frame editing context (optional)
    segmentId?: string
    frameType?: 'start' | 'end'
    sceneId?: string
  } | null>(null)
  
  // Audio playback state
  const [voices, setVoices] = useState<Array<CuratedVoice>>([])
  const [enabled, setEnabled] = useState<boolean>(false)
  const [loadingSceneId, setLoadingSceneId] = useState<number | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [selectedVoiceId, setSelectedVoiceId] = useState<string | undefined>(undefined)
  const queueAbortRef = useRef<{ abort: boolean }>({ abort: false })
  const audioMixerRef = useRef<WebAudioMixer | null>(null)
  const audioDurationCacheRef = useRef<Map<string, number>>(new Map())
  
  // Individual audio playback state
  const [playingAudio, setPlayingAudio] = useState<string | null>(null)
  const playingAudioContextRef = useRef<{ url: string; sceneId: string } | null>(null)
  const individualAudioRef = useRef<HTMLAudioElement | null>(null)
  
  // TEMPORARILY DISABLED: Muted audio tracks state
  // The mute functionality is disabled due to a minification TDZ bug that affects
  // any variable defined in this component when accessed from within the .map() callback.
  // TODO: Refactor this 5000+ line component into smaller sub-components to fix
  // const [sceneMuteState, setSceneMuteState] = useState<Record<number, { description?: boolean; narration?: boolean; dialogue?: boolean; music?: boolean; sfx?: boolean }>>({})
  
  // Track orphan audio objects for cleanup (prevents ghost audio)
  const orphanAudioRefs = useRef<Set<HTMLAudioElement>>(new Set())
  
  // Dialogue generation state
  const [generatingDialogue, setGeneratingDialogue] = useState<{sceneIdx: number, character: string, dialogueIndex?: number} | null>(null)
  
  const [recommendationsSceneIndex, setRecommendationsSceneIndex] = useState<number | null>(null)

  useEffect(() => {
    if (revealPolishSceneIndex == null || revealPolishSceneIndex < 0) return
    setRecommendationsSceneIndex(revealPolishSceneIndex)
  }, [revealPolishSceneIndex])

  useEffect(() => {
    if (focusedSceneIndex == null || focusedSceneIndex < 0) return
    onSelectSceneIndex?.(focusedSceneIndex)
    setRecommendationsSceneIndex(focusedSceneIndex)
  }, [focusedSceneIndex, onSelectSceneIndex])
  
  // Voice selection visibility state
  const [showVoiceSelection, setShowVoiceSelection] = useState(false)
  
  // Script overview visibility state
  const [showScriptOverview, setShowScriptOverview] = useState(false)
  
  const [showProductionProgress, setShowProductionProgress] = useState(false)
  
  // Scene review modal state
  const [showSceneReviewModal, setShowSceneReviewModal] = useState(false)
  const [selectedSceneForReview, setSelectedSceneForReview] = useState<number | null>(null)
  
  // Drag and drop functionality
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  const handleDragEnd = (event: any) => {
    const { active, over } = event
    
    if (active.id !== over.id) {
      const oldIndex = scenes.findIndex((s: any, idx: number) => idx === active.id)
      const newIndex = scenes.findIndex((s: any, idx: number) => idx === over.id)
      onReorderScenes?.(oldIndex, newIndex)
    }
  }
  
  // Image generation state
  const [generatingImageForScene, setGeneratingImageForScene] = useState<number | null>(null)
  
  // Warning expansion state - track which scene warnings are expanded
  const [warningExpanded, setWarningExpanded] = useState<Record<number, boolean>>({})
  
  // Toggle warning expansion for a specific scene
  const toggleWarningExpanded = (sceneIdx: number) => {
    setWarningExpanded(prev => ({
      ...prev,
      [sceneIdx]: !prev[sceneIdx]
    }))
  }
  
  
  // Set warnings as expanded by default when they first appear
  useEffect(() => {
    const newExpanded: Record<number, boolean> = {}
    Object.keys(validationWarnings).forEach(sceneIdxStr => {
      const sceneIdx = parseInt(sceneIdxStr)
      if (validationWarnings[sceneIdx] && warningExpanded[sceneIdx] === undefined) {
        newExpanded[sceneIdx] = true // Default to expanded
      }
    })
    if (Object.keys(newExpanded).length > 0) {
      setWarningExpanded(prev => ({ ...prev, ...newExpanded }))
    }
  }, [validationWarnings, warningExpanded])
  
  // Cleanup orphan audio objects on unmount (prevents ghost audio)
  useEffect(() => {
    return () => {
      // Stop and clean up all tracked audio objects
      orphanAudioRefs.current.forEach(audio => {
        try {
          audio.pause()
          audio.src = ''  // Cancel any ongoing preload
          audio.load()    // Reset the element
        } catch (e) {
          // Ignore cleanup errors
        }
      })
      orphanAudioRefs.current.clear()
      
      // Also stop the individual audio ref
      if (individualAudioRef.current) {
        individualAudioRef.current.pause()
        individualAudioRef.current.src = ''
      }
      
      // Stop the TTS audio ref
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current.src = ''
      }
    }
  }, [])
  
  // Scene prompt builder state
  const [sceneBuilderOpen, setSceneBuilderOpen] = useState(false)
  const [sceneBuilderIdx, setSceneBuilderIdx] = useState<number | null>(null)
  const [scenePrompts, setScenePrompts] = useState<Record<number, string>>({})
  
  // Scene prompt drawer state (new editor)
  const [sceneDrawerOpen, setSceneDrawerOpen] = useState(false)
  const [sceneDrawerIdx, setSceneDrawerIdx] = useState<number | null>(null)
  // Collapsible state for Production Scenes section (default hidden)
  const [showProductionScenes, setShowProductionScenes] = useState(false)
  
  // Audio features state
  const [generatingMusic, setGeneratingMusic] = useState<number | null>(null)
  const [generatingMusicCue, setGeneratingMusicCue] = useState<{
    sceneIdx: number
    cueId: string
  } | null>(null)
  const [generatingAllCuesFor, setGeneratingAllCuesFor] = useState<number | null>(null)
  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>([])
  const [isPlayingMixed, setIsPlayingMixed] = useState(false)
  const [isPlayingAll, setIsPlayingAll] = useState(false)
  const playbackAbortRef = useRef(false)
  const [bookmarkSavingSceneIdx, setBookmarkSavingSceneIdx] = useState<number | null>(null)
  
  // Handler for opening frame edit modal (used by SceneCard/SegmentFrameTimeline)
  const handleOpenFrameEditModal = useCallback((
    sceneId: string,
    sceneIdx: number,
    segmentId: string,
    frameType: 'start' | 'end',
    frameUrl: string
  ) => {
    setEditingImageData({
      url: frameUrl,
      sceneIdx,
      sceneId,
      segmentId,
      frameType
    })
    setImageEditModalOpen(true)
  }, [])

  const scenes = useMemo(() => normalizeScenes(script), [script])

  // Get playback offset for current scene/language (must be after scenes is defined)
  const getPlaybackOffsetForScene = useCallback((sceneId: string, language: string): number => {
    // First check local state
    if (playbackOffsets[sceneId]?.[language] !== undefined) {
      return playbackOffsets[sceneId][language]
    }
    // Otherwise fall back to scene data
    const scene = scenes.find(s => (s.sceneId || s.id) === sceneId)
    if (scene) {
      return getLanguagePlaybackOffset(scene, language)
    }
    return 0
  }, [playbackOffsets, scenes])
  
  // Save playback offset for a scene/language (updates local state + persists to script)
  const handlePlaybackOffsetChange = useCallback((sceneId: string, sceneIdx: number, language: string, offset: number) => {
    // Update local state immediately for responsive UI
    setPlaybackOffsets(prev => ({
      ...prev,
      [sceneId]: {
        ...(prev[sceneId] || {}),
        [language]: offset
      }
    }))
    
    // Persist to scene data via onScriptChange
    const updatedScenes = [...scenes]
    const scene = updatedScenes[sceneIdx]
    if (scene) {
      scene.languagePlaybackOffsets = {
        ...(scene.languagePlaybackOffsets || {}),
        [language]: offset
      }
      const updatedScript = {
        ...script,
        script: {
          ...script.script,
          scenes: updatedScenes
        }
      }
      onScriptChange(updatedScript)
      console.log('[Playback Offset] Saved:', { sceneId, language, offset })
    }
  }, [scenes, script, onScriptChange])
  
  // Get suggested playback offset for a scene based on audio duration differences
  const getSuggestedOffsetForScene = useCallback((scene: any): number | undefined => {
    if (!scene || selectedLanguage === 'en') return undefined
    return calculateSuggestedOffset(scene, selectedLanguage, 'en')
  }, [selectedLanguage])

  // Always show single scene - use selectedSceneIndex or default to first scene
  const displayedScenes = useMemo(() => {
    if (scenes.length === 0) return []
    const idx = selectedSceneIndex !== null && selectedSceneIndex >= 0 && selectedSceneIndex < scenes.length
      ? selectedSceneIndex
      : 0 // Default to first scene
    return [{ scene: scenes[idx], originalIndex: idx }]
  }, [scenes, selectedSceneIndex])

  const [lastStorySceneIdx, setLastStorySceneIdx] = useState<number | null>(null)
  useEffect(() => {
    const active = displayedScenes[0]
    if (active && !isPromoCinematicScene(active.scene)) {
      setLastStorySceneIdx(active.originalIndex)
    }
  }, [displayedScenes])

  const hydratedPromoByIndex = useMemo(() => {
    const map = new Map<
      number,
      ReturnType<typeof hydratePromoSceneWithSharedShots>
    >()
    for (const { scene, originalIndex } of displayedScenes) {
      if (isPromoCinematicScene(scene)) {
        map.set(
          originalIndex,
          hydratePromoSceneWithSharedShots(
            scene as Record<string, any>,
            scenes,
            sceneProductionData,
            { artStyleId: promptComposition.artStyleAnchor }
          )
        )
      }
    }
    return map
  }, [displayedScenes, scenes, sceneProductionData, promptComposition.artStyleAnchor])

  const bookmarkedSceneIndex = useMemo(() => {
    if (!bookmarkedScene) return -1
    return scenes.findIndex((scene: any, idx: number) => {
      const sceneId = scene?.id || `scene-${idx}`
      if (bookmarkedScene?.sceneId) {
        return sceneId === bookmarkedScene.sceneId
      }
      if (bookmarkedScene?.sceneNumber != null) {
        return idx === Number(bookmarkedScene.sceneNumber) - 1
      }
      return false
    })
  }, [bookmarkedScene, scenes])

  const scrollSceneIntoView = useCallback(
    (index: number, smooth = true) => {
      if (index < 0) return
      const scene = scenes[index]
      if (!scene) return
      const domId = getSceneDomId(scene, index)
      const element = typeof window !== 'undefined' ? document.getElementById(domId) : null
      if (element) {
        element.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
      }
    },
    [scenes]
  )

  useEffect(() => {
    if (selectedScene === null && bookmarkedSceneIndex !== -1) {
      setSelectedScene(bookmarkedSceneIndex)
    }
  }, [bookmarkedSceneIndex, selectedScene])

  // Stats for Production Dashboard
  const imageCount = useMemo(
    () => (Array.isArray(scenes) ? scenes.filter((s: any) => !!s?.imageUrl).length : 0),
    [scenes]
  )
  const audioCount = useMemo(() => {
    if (!Array.isArray(scenes)) return 0
    return scenes.reduce((acc: number, s: any) => {
      const narration = s?.narrationAudio?.en?.url || s?.narrationAudioUrl ? 1 : 0
      const music = s?.musicAudio ? 1 : 0
      const dialogue = Array.isArray(s?.dialogueAudio) ? s.dialogueAudio.length : 0
      const sfx = Array.isArray(s?.sfxAudio) ? s.sfxAudio.length : 0
      return acc + narration + music + dialogue + sfx
    }, 0)
  }, [scenes])
  const averageScore = useMemo(() => {
    if (!Array.isArray(scenes) || scenes.length === 0) return 0
    const scores = scenes
      .map((s: any) => s?.scoreAnalysis?.overallScore)
      .filter((n: any) => typeof n === 'number') as number[]
    if (scores.length === 0) return 0
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length
    return Math.round(avg)
  }, [scenes])

  const toastVisualStyle = {
    background: '#111827',
    color: '#F9FAFB',
    border: '1px solid #1f2937'
  }

  const handleBookmarkToggle = async (targetSceneIdx?: number) => {
    if (!onBookmarkScene) return
    const resolvedSceneIdx = typeof targetSceneIdx === 'number' ? targetSceneIdx : selectedScene
    if (resolvedSceneIdx === null || resolvedSceneIdx === undefined) {
      toast.info('Select a scene to bookmark first.', { style: toastVisualStyle })
      return
    }
    const scene = scenes[resolvedSceneIdx]
    if (!scene) {
      toast.error('Selected scene not found.', { style: toastVisualStyle })
      return
    }
    const sceneId = scene?.id || `scene-${resolvedSceneIdx}`
    const sceneNumber = resolvedSceneIdx + 1
    const isBookmarked = resolvedSceneIdx === bookmarkedSceneIndex
    setBookmarkSavingSceneIdx(resolvedSceneIdx)
    try {
      if (isBookmarked) {
        await onBookmarkScene(null)
        toast.info(`Removed bookmark for Scene ${sceneNumber}.`, { style: toastVisualStyle })
      } else {
        await onBookmarkScene({ sceneId, sceneNumber })
        toast.success(`Bookmarked Scene ${sceneNumber}.`, { style: toastVisualStyle })
      }
      if (typeof targetSceneIdx === 'number') {
        setSelectedScene(targetSceneIdx)
      }
    } catch (error) {
      console.error('[Bookmark] Failed to update bookmark', error)
      toast.error('Failed to update bookmark. Please try again.', { style: toastVisualStyle })
    } finally {
      setBookmarkSavingSceneIdx(null)
    }
  }

  const handleJumpToBookmark = () => {
    if (bookmarkedSceneIndex === -1) {
      toast.info('No bookmarked scene yet.', { style: toastVisualStyle })
      return
    }
    setSelectedScene(bookmarkedSceneIndex)
    // Notify parent to update timeline selection
    onSelectSceneIndex?.(bookmarkedSceneIndex)
    scrollSceneIntoView(bookmarkedSceneIndex)
  }

  // Fetch Google/Gemini voices for fallback playback only
  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const res = await fetch('/api/tts/google/voices', { cache: 'no-store' })
        const data = await res.json().catch(() => null)
        if (!mounted) return
        if (data?.enabled && Array.isArray(data.voices) && data.voices.length > 0) {
          const formattedVoices = data.voices.map((v: any) => ({ 
            id: v.id, 
            name: v.name 
          }))
          setEnabled(true)
          setVoices(formattedVoices)
          setSelectedVoiceId(data.voices[0].id)
        } else {
          setEnabled(false)
          setVoices([])
          setSelectedVoiceId(undefined)
        }
      } catch {
        if (!mounted) return
        setEnabled(false)
        setVoices([])
        setSelectedVoiceId(undefined)
      }
    })()
    return () => { mounted = false }
  }, [])

  const stopAudio = () => {
    try {
      // Stop the WebAudioMixer if it's playing
      if (audioMixerRef.current) {
        audioMixerRef.current.stop()
      }
      // Also stop legacy audio element if present
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current.currentTime = 0
      }
    } catch {}
    audioRef.current = null
    setLoadingSceneId(null)
    queueAbortRef.current.abort = true
  }

  // Helper to resolve audio duration with caching
  const resolveAudioDuration = async (url: string, storedDuration?: number): Promise<number> => {
    if (!url) return 0
    
    // Check cache first
    const cached = audioDurationCacheRef.current.get(url)
    if (typeof cached === 'number') return cached
    
    // Use stored duration if available
    if (typeof storedDuration === 'number' && storedDuration > 0) {
      audioDurationCacheRef.current.set(url, storedDuration)
      return storedDuration
    }
    
    // Measure duration from audio file
    try {
      const measured = await getAudioDuration(url)
      if (Number.isFinite(measured) && measured > 0) {
        audioDurationCacheRef.current.set(url, measured)
        return measured
      }
    } catch (error) {
      console.warn('[ScriptPanel] Failed to measure audio duration:', url, error)
    }
    
    // Fallback duration
    const fallback = 3
    audioDurationCacheRef.current.set(url, fallback)
    return fallback
  }

  // Calculate audio timeline for intelligent playback
  const calculateAudioTimeline = async (scene: any): Promise<SceneAudioConfig> => {
    // Normalize and validate audio URLs for playback
    // Checks: 1) URL format is absolute, 2) URL is reachable before playback
    // Returns: Normalized absolute URL or null if unreachable (prevents 404 errors)
    const normalizeAudioUrl = async (rawUrl: string | undefined | null): Promise<string | null> => {
      if (!rawUrl) return null
      
      let absoluteUrl: string
      try {
        // If it's already a valid absolute URL, use as-is
        new URL(rawUrl)
        absoluteUrl = rawUrl
      } catch {
        // Resolve relative URLs against current origin
        if (typeof window !== 'undefined') {
          if (rawUrl.startsWith('/')) {
            absoluteUrl = `${window.location.origin}${rawUrl}`
          } else {
            absoluteUrl = `${window.location.origin}/${rawUrl}`.replace(/([^:]\/)\/+/, '$1')
          }
        } else {
          // Server-side: can't resolve relative paths, return as-is
          return rawUrl
        }
      }

      // Validate URL is reachable with HEAD request (5 second timeout)
      // This prevents attempting to play stale/orphaned audio URLs that return 404
      try {
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), 5000)
        
        const headResponse = await fetch(absoluteUrl, {
          method: 'HEAD',
          signal: controller.signal,
        })
        
        clearTimeout(timeoutId)
        
        if (!headResponse.ok) {
          console.warn(`[calculateAudioTimeline] Audio URL unreachable (${headResponse.status}), skipping: ${absoluteUrl}`)
          return null
        }
        
        return absoluteUrl
      } catch (error: any) {
        // Network error/timeout - log warning but continue (may be temporary)
        console.warn(`[calculateAudioTimeline] Could not validate audio URL (${error?.message}), attempting playback: ${absoluteUrl}`)
        return absoluteUrl
      }
    }

    const config: SceneAudioConfig = {}
    let currentTime = 0
    let totalDuration = 0
    let descriptionEndTime = 0
    let narrationEndTime = 0
    
    // Get language-specific audio URLs and validate they're reachable
    const narrationUrl = await normalizeAudioUrl(
      getAudioUrl(scene, selectedLanguage, 'narration')
    )
    const descriptionUrl = await normalizeAudioUrl(
      getAudioUrl(scene, selectedLanguage, 'description')
    )
    const dialogueArray = (scene.dialogueAudio?.[selectedLanguage] || 
                          (selectedLanguage === 'en' ? scene.dialogueAudio?.en : null) ||
                          (Array.isArray(scene.dialogueAudio) ? scene.dialogueAudio : null) || []).filter(Boolean)
    
    // Resolve music URL (beat-gated scheduling applied after scene duration is known)
    const rawMusicUrl = scene.musicAudio || scene.music?.url
    let musicUrl: string | null = null
    if (rawMusicUrl) {
      musicUrl = await normalizeAudioUrl(rawMusicUrl)
    }
    
    // Scene description plays before narration when available
    // Check for custom description startTime
    const customDescriptionStartTime = scene.descriptionAudio?.[selectedLanguage]?.startTime
    if (descriptionUrl) {
      config.description = descriptionUrl
      // Use custom startTime if provided, defaults to 0 (start immediately)
      config.descriptionOffsetSeconds = customDescriptionStartTime ?? 0
      if (customDescriptionStartTime !== undefined) {
        console.log(`[ScriptPanel] Using CUSTOM description startTime: ${customDescriptionStartTime}s for scene ${scene.id}`)
      }
      const storedDescriptionDuration = scene.descriptionAudio?.[selectedLanguage]?.duration
      const descriptionDuration = await resolveAudioDuration(descriptionUrl, storedDescriptionDuration)
      descriptionEndTime = (customDescriptionStartTime ?? 0) + descriptionDuration
      totalDuration = Math.max(totalDuration, descriptionEndTime)
    }

    // Check for custom narration startTime, fallback to calculated offset
    const customNarrationStartTime = scene.narrationAudio?.[selectedLanguage]?.startTime
    const narrationOffset = customNarrationStartTime !== undefined
      ? customNarrationStartTime
      : (descriptionUrl ? descriptionEndTime + 0.35 : 2)
    
    if (customNarrationStartTime !== undefined) {
      console.log(`[ScriptPanel] Using CUSTOM narration startTime: ${customNarrationStartTime}s for scene ${scene.id}`)
    }

    // Narration starts after the configured offset (or after description)
    if (narrationUrl) {
      config.narration = narrationUrl
      config.narrationOffsetSeconds = narrationOffset
      const storedDuration = scene.narrationAudio?.[selectedLanguage]?.duration
      const narrationDuration = await resolveAudioDuration(narrationUrl, storedDuration)
      narrationEndTime = narrationOffset + narrationDuration
      totalDuration = Math.max(totalDuration, narrationEndTime)
    } else {
      narrationEndTime = descriptionEndTime
    }
    
    const voiceAnchorTime = Math.max(descriptionEndTime, narrationEndTime)
    currentTime = voiceAnchorTime + 0.5 // 500ms pause after narration/description before dialogue
    
    // Dialogue follows narration sequentially with appropriate spacing
    if (Array.isArray(dialogueArray) && dialogueArray.length > 0) {
      config.dialogue = []

      // Beat / dialogueIndex order (same sequencing model as Screening Room).
      // Do not sort by URL timestamp — regenerated early lines would play late.
      const sortedDialogue = orderDialogueAudioForPlayback(
        scene,
        selectedLanguage,
        dialogueArray
      )

      console.log(
        '[ScriptPanel] Dialogue playback order (beat/dialogueIndex):',
        sortedDialogue.map((d: any) => (d?.audioUrl || d?.url || '').split('/').pop())
      )
      
      for (const dialogue of sortedDialogue) {
        const audioUrl = await normalizeAudioUrl(
          dialogue?.audioUrl || dialogue?.url
        )
        if (audioUrl) {
          // Check for custom startTime on this dialogue entry
          const customDialogueStartTime = dialogue.startTime
          const dialogueStart = customDialogueStartTime !== undefined
            ? customDialogueStartTime
            : currentTime
          
          if (customDialogueStartTime !== undefined) {
            console.log(`[ScriptPanel] Using CUSTOM dialogue startTime: ${customDialogueStartTime}s for "${dialogue.character || 'unknown'}"`)
          }
          
          config.dialogue.push({
            url: audioUrl,
            startTime: dialogueStart
          })
          
          const dialogueDuration = await resolveAudioDuration(audioUrl, dialogue.duration)
          totalDuration = Math.max(totalDuration, dialogueStart + dialogueDuration)
          
          // Add 300ms pause between dialogue lines for natural pacing
          // Update cursor even with custom start time for subsequent sequential dialogues
          currentTime = Math.max(currentTime, dialogueStart) + dialogueDuration + 0.3
        }
      }
    }
    
    // SFX - play concurrently, use specified time or distribute across scene
    if (scene.sfxAudio && scene.sfxAudio.length > 0) {
      config.sfx = []
      const beatById = new Map(getSceneBeats(scene).map((beat) => [beat.beatId, beat]))

      for (let idx = 0; idx < scene.sfxAudio.length; idx++) {
        const sfxUrl = scene.sfxAudio[idx]
        if (!sfxUrl) continue

        const sfxDef = scene.sfx?.[idx] || {}
        const sourceBeatId =
          typeof sfxDef === 'object' && sfxDef && typeof sfxDef.sourceBeatId === 'string'
            ? sfxDef.sourceBeatId
            : undefined
        if (sourceBeatId && isBeatSfxMuted(beatById.get(sourceBeatId))) continue

        const normalizedSfxUrl = await normalizeAudioUrl(sfxUrl)
        if (!normalizedSfxUrl) continue  // Skip if URL is unreachable

        // Use specified time, or distribute SFX evenly across the scene
        let sfxTime: number
        if (sfxDef.time !== undefined) {
          sfxTime = sfxDef.time
        } else {
          // Distribute SFX evenly, starting after first 1 second
          const interval = totalDuration > 2 ? (totalDuration - 1) / scene.sfxAudio.length : 1
          sfxTime = 1 + (idx * interval)
        }
        
        const sfxDuration = await resolveAudioDuration(
          normalizedSfxUrl,
          sfxDef.duration
        )
        config.sfx.push({
          url: normalizedSfxUrl,
          startTime: sfxTime
        })
        totalDuration = Math.max(totalDuration, sfxTime + sfxDuration)
      }
    }
    
    // Set scene duration for music-only scenes or to ensure music plays long enough
    config.sceneDuration = Math.max(totalDuration, scene.duration || 5)

    if (musicUrl) {
      const beatCount = getSceneBeats(scene).length
      if (beatCount > 0) {
        const { visualFrames } = buildBeatFirstPlaybackTimeline(scene, selectedLanguage)
        const musicFileDuration = await resolveAudioDuration(
          musicUrl,
          scene.musicDuration ?? scene.music?.duration
        )
        const musicClips = buildStoryboardMusicClips(
          scene,
          visualFrames,
          config.sceneDuration,
          musicFileDuration
        )
        if (musicClips.length > 0) {
          config.musicSegments = musicClips.map((clip) => ({
            url: clip.url,
            startTime: clip.startTime,
            duration: clip.duration,
            trimStart: clip.trimStart,
          }))
        }
      } else {
        config.music = musicUrl
      }
    }
    
    return config
  }

  // Play scene using pre-generated MP3 files with intelligent timing
  const playScene = async (sceneIdx: number) => {
    if (!scenes || scenes.length === 0) return
    stopAudio()
    setLoadingSceneId(sceneIdx)
    
    const scene = scenes[sceneIdx]
    if (!scene) {
      setLoadingSceneId(null)
      return
    }
    
    // Check if we have any pre-generated audio
    const narrationUrl = getAudioUrl(scene, selectedLanguage, 'narration')
    const dialogueArray = (scene.dialogueAudio?.[selectedLanguage] || 
                          (selectedLanguage === 'en' ? scene.dialogueAudio?.en : null) ||
                          (Array.isArray(scene.dialogueAudio) ? scene.dialogueAudio : null) || []).filter(Boolean)
    const hasDialogue = Array.isArray(dialogueArray) && dialogueArray.some((d: any) => d?.audioUrl || d?.url)
    const hasMusic = !!(scene.musicAudio || scene.music?.url)
    const hasSFX = !!(scene.sfxAudio && scene.sfxAudio.length > 0)
    
    const hasPreGeneratedAudio = narrationUrl || hasDialogue || hasMusic || hasSFX
    
    if (!hasPreGeneratedAudio) {
      // Fall back to legacy TTS generation if no pre-generated audio
      const fullText = buildSceneNarrationText(scene)
      if (!fullText.trim()) {
        setLoadingSceneId(null)
        return
      }
      
      // Chunk text for TTS
      const chunks: string[] = []
      const maxLen = 1200
      let cursor = 0
      while (cursor < fullText.length) {
        chunks.push(fullText.slice(cursor, cursor + maxLen))
        cursor += maxLen
      }
      
      try {
        if (!selectedVoiceId && (!voices || !voices.length)) throw new Error('No voice available')
        await playTextChunks(chunks)
        setLoadingSceneId(null)
      } catch {
        setLoadingSceneId(null)
      }
      return
    }
    
    // Use WebAudioMixer for pre-generated audio
    try {
      // Initialize mixer if needed
      if (!audioMixerRef.current) {
        audioMixerRef.current = new WebAudioMixer()
      }
      
      // Calculate timeline with intelligent timing
      const audioConfig = await calculateAudioTimeline(scene)
      
      try {
        // Wait for the mixer to report real completion of all non-looping audio
        await audioMixerRef.current.playScene(audioConfig)
      } catch (mixerError) {
        console.error('[ScriptPanel] Error in playScene:', mixerError)
      }

      // Give a short breathing room after the final audio finishes
      await new Promise(resolve => setTimeout(resolve, 3000))

      // Fade out looping music gracefully once everything else is done
      if ((audioConfig.music || (audioConfig.musicSegments && audioConfig.musicSegments.length > 0)) && audioMixerRef.current) {
        await audioMixerRef.current.fadeOut(2000)
        audioMixerRef.current.stop()
      }

      setLoadingSceneId(null)
    } catch (error) {
      console.error('[ScriptPanel] Error playing scene:', error)
      setLoadingSceneId(null)
    }
  }

  function buildSceneNarrationText(scene: any): string {
    const parts: string[] = []
    
    // Use dedicated narration field (captivating storytelling)
    if (scene.narration) {
      parts.push(scene.narration)
    }
    
    // Add dialogue only (skip action/technical description)
    if (scene.dialogue && scene.dialogue.length > 0) {
      scene.dialogue.forEach((d: any) => {
        parts.push(`${d.character}: ${d.line}`)
      })
    }
    
    return parts.join('. ')
  }

  async function playTextChunks(texts: string[]) {
    queueAbortRef.current.abort = false
    for (const t of texts) {
      if (queueAbortRef.current.abort) break
      
      const resp = await fetch('/api/tts/google', {
        method: 'POST', 
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: t, voiceId: selectedVoiceId || voices[0]?.id })
      })
      if (!resp.ok) throw new Error('TTS failed')
      const blob = await resp.blob()
      const url = URL.createObjectURL(blob)
      const audio = new Audio(url)
      audioRef.current = audio
      await new Promise<void>((resolve, reject) => {
        audio.onended = () => resolve()
        audio.onerror = () => reject(new Error('Audio error'))
        audio.play().catch(reject)
      })
    }
  }

  /**
   * Score the scene's music bed.
   *
   * Returns whether it landed, so the Audio Agent's music lane can report a
   * failed track instead of a finished one — Lyria rejections are surfaced to
   * the user here as a toast and used to be swallowed by the caller.
   */
  const generateMusic = async (
    sceneIdx: number,
    durationSeconds?: number
  ): Promise<boolean> => {
    const scene = scenes[sceneIdx]
    const music = scene?.music
    if (!music) return false

    const beats = getSceneBeats(scene)
    const span = resolveMusicRequestDuration({
      beats,
      duration: scene.duration,
      musicDuration: beats.length > 0 ? undefined : durationSeconds ?? scene.musicDuration,
    })
    const duration = beats.length > 0 ? span : (durationSeconds ?? span)

    setGeneratingMusic(sceneIdx)
    try {
      const { generateMusicTrack } = await import('@/lib/audio/musicClient')
      const data = await generateMusicTrack({
        text: typeof music === 'string' ? music : music.description,
        duration,
        saveToBlob: true,
        projectId: projectId || 'temp',
        sceneId: String(scene.id || scene.sceneId || `scene-${sceneIdx}`),
      })
      const audioUrl = data.url

      await saveSceneAudio(
        sceneIdx,
        'music',
        audioUrl,
        undefined,
        undefined,
        undefined,
        duration,
        typeof data.duration === 'number' && data.duration > 0 ? data.duration : undefined
      )
      return true
    } catch (error: unknown) {
      console.error('[Music Generation] Error:', error)
      const { LyriaRecitationError } = await import('@/lib/audio/musicClient')
      const message =
        error instanceof LyriaRecitationError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'Music generation failed'
      toast.error(
        error instanceof LyriaRecitationError
          ? message
          : `Failed to generate music: ${message}`
      )
      return false
    } finally {
      setGeneratingMusic(null)
    }
  }

  /**
   * Score one cue.
   *
   * Each cue is its own Lyria track saved onto that cue, so regenerating one
   * stretch of the scene leaves the rest of the score untouched.
   */
  const generateMusicCue = async (
    sceneIdx: number,
    cueId: string,
    brief?: { description?: string }
  ) => {
    const scene = scenes[sceneIdx]
    if (!scene) return

    const beats = getSceneBeats(scene)
    const cue = parsePersistedMusicCues(scene.sceneMusicCues, beats).find(
      (entry) => entry.cueId === cueId
    )
    if (!cue) {
      toast.error('Music cue not found')
      return
    }

    const duration = estimateMusicCueDuration(cue, beats, scene)
    setGeneratingMusicCue({ sceneIdx, cueId })
    try {
      const { generateMusicTrack } = await import('@/lib/audio/musicClient')
      const data = await generateMusicTrack({
        text: brief?.description?.trim() || cue.description,
        duration,
        saveToBlob: true,
        projectId: projectId || 'temp',
        sceneId: String(scene.id || scene.sceneId || `scene-${sceneIdx}`),
        cueId,
      })

      await saveSceneAudio(
        sceneIdx,
        'music',
        data.url,
        undefined,
        undefined,
        undefined,
        duration,
        typeof data.duration === 'number' && data.duration > 0 ? data.duration : undefined,
        cueId
      )
    } catch (error: unknown) {
      console.error('[Music Cue Generation] Error:', error)
      const { LyriaRecitationError } = await import('@/lib/audio/musicClient')
      const message =
        error instanceof LyriaRecitationError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'Music generation failed'
      toast.error(
        error instanceof LyriaRecitationError
          ? message
          : `Failed to score ${formatMusicCueRange(cue)}: ${message}`
      )
      throw error
    } finally {
      setGeneratingMusicCue(null)
    }
  }

  /**
   * Score every cue that has no track yet.
   *
   * Sequential so the credit spend stops at the first failure rather than
   * charging for the rest of the scene after Lyria starts rejecting briefs.
   */
  const generateAllMusicCues = async (sceneIdx: number) => {
    const scene = scenes[sceneIdx]
    if (!scene) return

    const pending = parsePersistedMusicCues(
      scene.sceneMusicCues,
      getSceneBeats(scene)
    ).filter((cue) => !isMusicCueScored(cue))
    if (pending.length === 0) return

    setGeneratingAllCuesFor(sceneIdx)

    const runItems: AudioRunItem[] = pending.map((cue) => ({
      key: cue.cueId,
      label: formatMusicCueRange(cue),
      lane: 'music' as const,
      status: 'pending' as const,
    }))
    const report = (finished: boolean) => {
      onAudioRunReport?.({
        sceneIndex: sceneIdx,
        sceneLabel: `Scene ${sceneIdx + 1}`,
        items: [...runItems],
        finished,
      })
    }
    const markCue = (cueId: string, status: AudioRunItem['status'], error?: string) => {
      const index = runItems.findIndex((item) => item.key === cueId)
      if (index >= 0) {
        runItems[index] = { ...runItems[index], status, ...(error ? { error } : {}) }
      }
      report(false)
    }
    report(false)

    let scored = 0
    try {
      for (const cue of pending) {
        markCue(cue.cueId, 'running')
        await generateMusicCue(sceneIdx, cue.cueId)
        markCue(cue.cueId, 'done')
        scored++
      }
      toast.success(`Scored ${scored} cue${scored === 1 ? '' : 's'}`)
    } catch (error) {
      const stopped = pending[scored]
      if (stopped) {
        markCue(
          stopped.cueId,
          'error',
          String((error as Error)?.message || error || 'Scoring failed').slice(0, 140)
        )
      }
      if (scored > 0) {
        toast.info(`Scored ${scored} of ${pending.length} cues before stopping`)
      }
    } finally {
      report(true)
      setGeneratingAllCuesFor(null)
    }
  }

  const uploadAudio = async (
    sceneIdx: number,
    type: 'description' | 'narration' | 'dialogue' | 'sfx' | 'music',
    sfxIdx?: number,
    dialogueIdx?: number,
    characterName?: string,
    musicCueId?: string
  ) => {
    if (!projectId) {
      toast.error('Project not loaded — cannot upload audio')
      return
    }
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.mp3,audio/mp3,audio/mpeg,audio/wav,audio/ogg,audio/webm,audio/*'
    
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return

      const toastId = toast.loading('Uploading audio...')
      try {
        const audioUrl = await uploadAssetViaAPI(file, projectId)
        
        // Handle different audio types
        if (type === 'music') {
          let measuredDuration = 0
          try {
            measuredDuration = await getAudioDuration(audioUrl)
          } catch {
            measuredDuration = 0
          }
          const scene = scenes[sceneIdx]
          let cueDuration: number | undefined
          if (musicCueId && scene) {
            const beats = getSceneBeats(scene)
            const cue = parsePersistedMusicCues(scene.sceneMusicCues, beats).find(
              (entry) => entry.cueId === musicCueId
            )
            if (cue) {
              cueDuration = estimateMusicCueDuration(cue, beats, scene)
            }
          }
          await saveSceneAudio(
            sceneIdx,
            'music',
            audioUrl,
            undefined,
            null,
            undefined,
            cueDuration,
            measuredDuration > 0 ? measuredDuration : undefined,
            musicCueId
          )
        } else if (type === 'sfx') {
          const targetScene = scenes[sceneIdx]
          const sfxItem =
            sfxIdx !== undefined && Array.isArray(targetScene?.sfx)
              ? targetScene.sfx[sfxIdx]
              : undefined
          const sourceBeatId =
            sfxItem && typeof sfxItem === 'object' && typeof sfxItem.sourceBeatId === 'string'
              ? sfxItem.sourceBeatId.trim()
              : undefined
          const matchedBeat =
            sourceBeatId && targetScene
              ? getSceneBeats(targetScene).find((b) => b.beatId === sourceBeatId)
              : undefined
          const beatDescription = matchedBeat
            ? audioSourceFingerprintForSfxBeat(matchedBeat)
            : typeof sfxItem === 'string'
              ? sfxItem.trim()
              : typeof sfxItem?.description === 'string'
                ? sfxItem.description.trim()
                : ''
          await saveSceneAudio(
            sceneIdx,
            'sfx',
            audioUrl,
            sfxIdx,
            null,
            sourceBeatId || beatDescription
              ? { beatId: sourceBeatId ?? '', beatDescription }
              : undefined
          )
        } else if (type === 'description') {
          // Update description audio
          const updatedScenes = [...scenes]
          if (!updatedScenes[sceneIdx].descriptionAudio) {
            updatedScenes[sceneIdx].descriptionAudio = {}
          }
          updatedScenes[sceneIdx].descriptionAudio[selectedLanguage] = { url: audioUrl }
          // Also set legacy field for 'en'
          if (selectedLanguage === 'en') {
            updatedScenes[sceneIdx].descriptionAudioUrl = audioUrl
          }
          const updatedScript = { ...script, script: { ...script.script, scenes: updatedScenes } }
          onScriptChange(updatedScript)
        } else if (type === 'narration') {
          // Update narration audio
          const updatedScenes = [...scenes]
          const targetScene = updatedScenes[sceneIdx]
          if (!targetScene.narrationAudio) {
            targetScene.narrationAudio = {}
          }
          const narrationBeat = getSceneBeats(targetScene).find((b) => b.kind === 'narration')
          const narrationFingerprint = audioSourceFingerprintForSpoken({
            kind: 'narration',
            character: narrationBeat?.character ?? 'Narrator',
            line: String(targetScene.narration ?? narrationBeat?.line ?? ''),
            voiceDirection: narrationBeat?.voiceDirection,
          })
          targetScene.narrationAudio[selectedLanguage] = {
            url: audioUrl,
            sourceFingerprint: narrationFingerprint,
            audioStale: false,
          }
          // Also set legacy field for 'en'
          if (selectedLanguage === 'en') {
            targetScene.narrationAudioUrl = audioUrl
          }
          const updatedScript = { ...script, script: { ...script.script, scenes: updatedScenes } }
          onScriptChange(updatedScript)
        } else if (type === 'dialogue' && dialogueIdx !== undefined) {
          const scene = scenes[sceneIdx]
          const dialogueLines = Array.isArray(scene?.dialogue) ? scene.dialogue : []
          const sceneBeats = scene ? getSceneBeats(scene) : []
          let matchedSpokenBeat: SceneBeat | undefined
          {
            let spoken = 0
            for (const entry of sceneBeats) {
              if (entry.kind === 'action') continue
              let resolvedIdx = spoken
              if (entry.lineId?.trim()) {
                const byLineId = dialogueLines.findIndex(
                  (line: { lineId?: string }) => line?.lineId === entry.lineId
                )
                if (byLineId >= 0) resolvedIdx = byLineId
              }
              if (resolvedIdx === dialogueIdx) {
                matchedSpokenBeat = entry
                break
              }
              spoken = Math.max(spoken + 1, resolvedIdx + 1)
            }
          }
          const dialogueLine = dialogueLines[dialogueIdx] ?? matchedSpokenBeat
          const resolvedCharacter =
            (typeof characterName === 'string' && characterName.trim()
              ? characterName.trim()
              : undefined) ??
            (typeof dialogueLine?.character === 'string' && dialogueLine.character.trim()
              ? dialogueLine.character.trim()
              : undefined) ??
            (typeof matchedSpokenBeat?.character === 'string' && matchedSpokenBeat.character.trim()
              ? matchedSpokenBeat.character.trim()
              : undefined)
          const resolvedLineKind: 'narration' | 'dialogue' =
            (dialogueLine?.kind ?? matchedSpokenBeat?.kind) === 'narration'
              ? 'narration'
              : 'dialogue'
          const resolvedLineId = dialogueLine?.lineId ?? matchedSpokenBeat?.lineId
          const resolvedCharacterId = dialogueLine?.characterId ?? matchedSpokenBeat?.characterId
          const resolvedLineText =
            dialogueLine?.line ?? dialogueLine?.text ?? matchedSpokenBeat?.line
          const resolvedVoiceDirection =
            matchedSpokenBeat?.voiceDirection?.trim() ||
            (typeof dialogueLine?.voiceDirection === 'string' && dialogueLine.voiceDirection.trim()) ||
            undefined

          let measuredDuration = 0
          try {
            measuredDuration = await getAudioDuration(audioUrl)
          } catch {
            measuredDuration = 0
          }
          const sourceFingerprint = audioSourceFingerprintForSpoken({
            kind: resolvedLineKind,
            character: resolvedCharacter,
            line: resolvedLineText,
            voiceDirection: resolvedVoiceDirection,
          })
          const saved = await persistDialogueAudioSlot({
            projectId,
            sceneIndex: sceneIdx,
            language: selectedLanguage,
            audioUrl,
            duration: measuredDuration > 0 ? measuredDuration : undefined,
            characterName: resolvedCharacter,
            dialogueIndex: dialogueIdx,
            lineId: resolvedLineId,
            lineKind: resolvedLineKind,
            characterId: resolvedCharacterId,
            provider: 'upload',
            sourceFingerprint,
          })
          if (saved && onAudioSlotSaved) {
            onAudioSlotSaved(saved)
          } else {
            // Update dialogue audio in local state
            const updatedScenes = [...scenes]
            if (!updatedScenes[sceneIdx].dialogueAudio) {
              updatedScenes[sceneIdx].dialogueAudio = {}
            }
            if (!updatedScenes[sceneIdx].dialogueAudio[selectedLanguage]) {
              updatedScenes[sceneIdx].dialogueAudio[selectedLanguage] = []
            }
            const existingIdx = updatedScenes[sceneIdx].dialogueAudio[selectedLanguage].findIndex(
              (a: any) =>
                (resolvedLineId && a?.lineId === resolvedLineId) ||
                a?.dialogueIndex === dialogueIdx
            )
            const audioEntry: Record<string, unknown> = {
              audioUrl,
              character:
                resolvedCharacter ??
                (existingIdx >= 0
                  ? updatedScenes[sceneIdx].dialogueAudio[selectedLanguage][existingIdx]?.character
                  : undefined) ??
                '',
              dialogueIndex: dialogueIdx,
              ...(measuredDuration > 0 ? { duration: measuredDuration } : {}),
              provider: 'upload',
              sourceFingerprint,
              audioStale: false,
            }
            if (resolvedLineId) audioEntry.lineId = resolvedLineId
            if (resolvedLineKind) audioEntry.kind = resolvedLineKind
            if (resolvedCharacterId) audioEntry.characterId = resolvedCharacterId
            if (existingIdx >= 0) {
              updatedScenes[sceneIdx].dialogueAudio[selectedLanguage][existingIdx] = {
                ...updatedScenes[sceneIdx].dialogueAudio[selectedLanguage][existingIdx],
                ...audioEntry,
              }
            } else {
              updatedScenes[sceneIdx].dialogueAudio[selectedLanguage].push(audioEntry)
            }
            const updatedScript = { ...script, script: { ...script.script, scenes: updatedScenes } }
            onScriptChange(updatedScript)
          }
        }
        
        toast.success('Audio uploaded!', { id: toastId })
      } catch (error: any) {
        console.error('[Audio Upload] Error:', error)
        toast.error(`Failed to upload audio: ${error.message}`, { id: toastId })
      }
    }

    input.click()
  }

  const saveSceneAudio = async (
    sceneIdx: number,
    audioType: 'sfx' | 'music',
    audioUrl: string,
    sfxIdx?: number,
    sfxAttribution?: Record<string, unknown> | null,
    beatContext?: { beatId?: string; beatDescription: string },
    musicDuration?: number,
    musicFileDuration?: number,
    musicCueId?: string
  ) => {
    // CRITICAL FIX: Use atomic server update instead of stale client state
    // The old approach used local `scenes` state which was stale and overwrote server-saved dialogue audio
    
    console.log('[Save Audio] Using atomic server update:', {
      sceneIdx,
      audioType,
      audioUrl: audioUrl.substring(0, 60) + '...',
      sfxIdx,
      projectId
    })
    
    try {
      const atomicAudioUpdate: Record<string, unknown> = {
        sceneIndex: sceneIdx,
        audioType,
        audioUrl,
        sfxIndex: sfxIdx,
      }
      if (audioType === 'sfx' && sfxIdx !== undefined && sfxAttribution !== undefined) {
        atomicAudioUpdate.sfxAttribution = sfxAttribution
      }
      if (audioType === 'sfx' && beatContext) {
        if (beatContext.beatDescription) {
          atomicAudioUpdate.beatDescription = beatContext.beatDescription
        }
        if (beatContext.beatId) {
          atomicAudioUpdate.beatId = beatContext.beatId
        }
      }
      if (audioType === 'music' && typeof musicDuration === 'number' && musicDuration > 0) {
        atomicAudioUpdate.musicDuration = musicDuration
      }
      if (audioType === 'music' && typeof musicFileDuration === 'number' && musicFileDuration > 0) {
        atomicAudioUpdate.musicFileDuration = musicFileDuration
      }
      if (audioType === 'music' && musicCueId) {
        atomicAudioUpdate.musicCueId = musicCueId
      }

      // Make atomic update to database via PATCH endpoint
      const response = await fetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ atomicAudioUpdate })
      })
      
      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Failed to save audio atomically')
      }

      const patchResult = await response.json()
      const confirmedSfxIndex =
        typeof patchResult.sfxIndex === 'number' ? patchResult.sfxIndex : sfxIdx

      if (onAudioSlotSaved) {
        onAudioSlotSaved({
          sceneIndex: sceneIdx,
          audioType,
          audioUrl,
          sfxIndex: confirmedSfxIndex,
          sfxAttribution,
          beatContext,
          musicDuration,
          musicFileDuration,
          musicCueId,
        })
        console.log('[Save Audio] Applied server-confirmed slot from PATCH response:', {
          sceneIdx,
          audioType,
          sfxIndex: confirmedSfxIndex,
        })
      } else if (projectId) {
        await enqueueSerializedAudioRefresh(projectId, async () => {
          console.log('[Save Audio] Fallback: fetching fresh state from server (serialized)')
          const projectResponse = await fetch(`/api/projects/${projectId}`)
          if (!projectResponse.ok) return
          const projectData = await projectResponse.json()
          const freshScript = projectData.project?.metadata?.visionPhase?.script
          if (freshScript) {
            onScriptChange(freshScript, { trustIncomingAudio: true })
          }
        })
      }
      
      console.log('[Save Audio] State synced with server:', {
        sceneIdx,
        audioType,
        audioUrl: audioUrl.substring(0, 60) + '...'
      })
    } catch (error: any) {
      console.error('[Save Audio] Atomic update failed:', error)
      toast.error(`Failed to save audio: ${error.message}`)
      if (projectId) {
        await enqueueSerializedAudioRefresh(projectId, async () => {
          const projectResponse = await fetch(`/api/projects/${projectId}`)
          if (!projectResponse.ok) return
          const projectData = await projectResponse.json()
          const freshScript = projectData.project?.metadata?.visionPhase?.script
          if (freshScript) {
            onScriptChange(freshScript, { trustIncomingAudio: true })
          }
        })
      }
    }
  }

  const playAllScenes = async () => {
    playbackAbortRef.current = false
    setIsPlayingAll(true)
    
    for (let i = 0; i < scenes.length; i++) {
      if (playbackAbortRef.current) break
      await playScene(i)
      await new Promise(resolve => setTimeout(resolve, 1000))  // 1s gap between scenes
    }
    
    setIsPlayingAll(false)
  }

  const stopAllAudio = () => {
    playbackAbortRef.current = true
    stopAudio()
    setIsPlayingAll(false)
    setIsPlayingMixed(false)
  }

  // Parse action text for inline SFX and Music
  const parseScriptForAudio = (action: string) => {
    if (!action) return []
    const lines = action.split('\n')
    const parsed: Array<{type: 'text' | 'sfx' | 'music', content: string}> = []
    
    lines.forEach(line => {
      const trimmed = line.trim()
      if (trimmed.startsWith('SFX:')) {
        parsed.push({ type: 'sfx', content: trimmed.replace('SFX:', '').trim() })
      } else if (trimmed.startsWith('Music:')) {
        parsed.push({ type: 'music', content: trimmed.replace('Music:', '').trim() })
      } else if (trimmed) {
        parsed.push({ type: 'text', content: line })
      }
    })
    
    return parsed
  }

  // Quick play SFX (generate via ElevenLabs and play immediately).
  // This does NOT persist the URL to the scene; it is a transient preview.
  const generateAndPlaySFX = async (description: string) => {
    if (!description?.trim()) {
      toast.info('Add a description for this SFX before previewing.')
      return
    }
    if (!projectId) {
      toast.error('Project context is missing for SFX preview.')
      return
    }
    const toastId = toast.loading('Generating SFX preview...')
    try {
      const response = await fetch('/api/tts/elevenlabs/sound-effects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          text: description,
          durationSeconds: resolveVeoSfxDuration({ override: 'auto' }),
          promptMode: 'actionBeat',
        }),
      })
      if (!response.ok) {
        let payload: any = null
        try {
          payload = await response.json()
        } catch {
          payload = null
        }
        if (response.status === 402) {
          const need = payload?.creditsRequired
          const have = payload?.creditsAvailable
          toast.error(
            `Insufficient credits for SFX preview${
              typeof need === 'number' ? `. Need ${need} credits` : ''
            }${typeof have === 'number' ? ` (available: ${have})` : ''}.`,
            { id: toastId }
          )
          return
        }
        throw new Error(payload?.error || `SFX preview failed (HTTP ${response.status})`)
      }
      const data = await response.json()
      const url: string | undefined = data?.url
      if (!url) {
        throw new Error('SFX response missing audio URL')
      }
      const audio = new Audio(url)
      orphanAudioRefs.current.add(audio)
      audio.onended = () => orphanAudioRefs.current.delete(audio)
      audio.onerror = () => orphanAudioRefs.current.delete(audio)
      await audio.play()
      toast.success('SFX preview ready.', { id: toastId })
    } catch (error: any) {
      console.error('[SFX Preview] Error:', error)
      toast.error(`Failed to preview SFX: ${error?.message || 'Unknown error'}`, { id: toastId })
    }
  }

  // Quick play Music (generate and play immediately)
  const generateAndPlayMusic = async (description: string, duration: number = 30) => {
    try {
      const { generateMusicTrack } = await import('@/lib/audio/musicClient')
      const data = await generateMusicTrack({
        text: description,
        duration,
        saveToBlob: true,
        projectId: projectId || 'temp',
        sceneId: 'temp',
      })
      const audioUrl = data.url
      const audio = new Audio(audioUrl)
      
      // Track the audio object for cleanup (prevents ghost audio)
      orphanAudioRefs.current.add(audio)
      
      audio.onended = () => {
        orphanAudioRefs.current.delete(audio)
        URL.revokeObjectURL(audioUrl)  // Free memory
      }
      audio.onerror = () => {
        orphanAudioRefs.current.delete(audio)
        URL.revokeObjectURL(audioUrl)
      }
      
      audio.play()
    } catch (error: unknown) {
      console.error('[Music Playback] Error:', error)
      const { LyriaRecitationError } = await import('@/lib/audio/musicClient')
      const message =
        error instanceof LyriaRecitationError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'Music generation failed'
      if (error instanceof LyriaRecitationError) {
        toast.error(message)
      } else {
        alert(`Failed to play music: ${message}`)
      }
    }
  }

  const handleGenerateImage = async (sceneIdx: number) => {
    if (!onGenerateSceneImage) return
    setGeneratingImageForScene(sceneIdx)
    
    try {
      // Pass undefined for selectedCharacters - the API will extract from scene
      await onGenerateSceneImage(sceneIdx, undefined)
    } finally {
      setGeneratingImageForScene(null)
    }
  }

  // Individual audio playback handlers
  const handlePlayAudio = (audioUrl: string, label: string, sceneId?: string) => {
    if (playingAudio === audioUrl) {
      individualAudioRef.current?.pause()
      setPlayingAudio(null)
      playingAudioContextRef.current = null
    } else {
      if (individualAudioRef.current) {
        individualAudioRef.current.src = audioUrl
        individualAudioRef.current.play().catch((error) => {
          console.error('[ScriptPanel] Audio playback failed:', error, audioUrl)
          setPlayingAudio(null)
          playingAudioContextRef.current = null
          toast.error(`Audio not found. Try regenerating the ${label} audio.`)
        })
        setPlayingAudio(audioUrl)
        playingAudioContextRef.current = sceneId ? { url: audioUrl, sceneId } : null
      }
    }
  }

  // NOTE: Mute functionality removed due to minification TDZ bug
  // TODO: Re-add after refactoring ScriptPanel into smaller sub-components

  // Export dialogue for translation - generates numbered format for external translation tools
  const handleExportDialogue = useCallback(() => {
    if (!scenes || scenes.length === 0) {
      toast.error('No scenes to export')
      return
    }
    
    let lineNumber = 1
    const exportLines: string[] = []
    
    scenes.forEach((scene, sceneIdx) => {
      exportLines.push(`=== Scene ${sceneIdx + 1} ===`)
      
      // Add narration
      if (scene.narration) {
        exportLines.push(`[${lineNumber}] NARRATION: ${scene.narration}`)
        lineNumber++
      }
      
      // Add dialogue
      if (scene.dialogue && Array.isArray(scene.dialogue)) {
        scene.dialogue.forEach((d: any) => {
          const charName = (d.character || 'CHARACTER').toUpperCase().replace(/\s+/g, '_')
          exportLines.push(`[${lineNumber}] ${charName}: ${d.line}`)
          lineNumber++
        })
      }
      
      exportLines.push('') // Empty line between scenes
    })
    
    const exportText = exportLines.join('\n')
    navigator.clipboard.writeText(exportText)
    toast.success(`Copied ${lineNumber - 1} lines for ${SUPPORTED_LANGUAGES.find(l => l.code === selectedLanguage)?.name || selectedLanguage} translation`)
  }, [scenes, selectedLanguage])
  
  // Import translated dialogue - parses numbered format and stores translations
  const handleImportDialogue = useCallback(async () => {
    if (!importText.trim()) {
      toast.error('Please paste translated text first')
      return
    }
    
    if (selectedLanguage === 'en') {
      toast.error('Please select a non-English language first')
      return
    }
    
    // Build expected line types from original scenes (position-based matching)
    const expectedTypes = new Map<number, 'narration' | 'dialogue'>()
    let lineNumber = 1
    scenes.forEach((scene) => {
      if (scene.narration) {
        expectedTypes.set(lineNumber, 'narration')
        lineNumber++
      }
      if (scene.dialogue && Array.isArray(scene.dialogue)) {
        scene.dialogue.forEach(() => {
          expectedTypes.set(lineNumber, 'dialogue')
          lineNumber++
        })
      }
    })
    
    // Parse using relaxed regex that accepts translated labels
    const linePattern = /\[(\d+)\]\s*[^:]+:\s*(.+)/g
    const translatedLines = new Map<number, string>()
    
    let match
    while ((match = linePattern.exec(importText)) !== null) {
      const lineNum = parseInt(match[1], 10)
      const text = match[2].trim()
      translatedLines.set(lineNum, text)
    }
    
    if (translatedLines.size === 0) {
      toast.error('No translations found. Make sure the format is: [1] LABEL: translated text')
      return
    }
    
    // Build translations object per scene
    const sceneTranslations: { [sceneIndex: number]: SceneTranslation } = {}
    
    lineNumber = 1
    scenes.forEach((scene, sceneIdx) => {
      const sceneTranslation: SceneTranslation = {}
      
      // Match narration by position
      if (scene.narration) {
        const translatedText = translatedLines.get(lineNumber)
        if (translatedText) {
          sceneTranslation.narration = translatedText
        }
        lineNumber++
      }
      
      // Match dialogue by position
      if (scene.dialogue && Array.isArray(scene.dialogue)) {
        sceneTranslation.dialogue = []
        scene.dialogue.forEach(() => {
          const translatedText = translatedLines.get(lineNumber)
          if (translatedText) {
            sceneTranslation.dialogue!.push(translatedText)
          } else {
            sceneTranslation.dialogue!.push('') // Placeholder for missing translations
          }
          lineNumber++
        })
      }
      
      if (sceneTranslation.narration || (sceneTranslation.dialogue && sceneTranslation.dialogue.length > 0)) {
        sceneTranslations[sceneIdx] = sceneTranslation
      }
    })
    
    // Save translations to project
    if (onSaveTranslations) {
      try {
        await onSaveTranslations(selectedLanguage, sceneTranslations)
        toast.success(`Imported ${translatedLines.size} translations for ${SUPPORTED_LANGUAGES.find(l => l.code === selectedLanguage)?.name || selectedLanguage}`)
        setTranslationImportOpen(false)
        setImportText('')
      } catch (error) {
        console.error('[ScriptPanel] Failed to save translations:', error)
        toast.error('Failed to save translations')
      }
    } else {
      toast.error('Translation storage not configured')
    }
  }, [importText, selectedLanguage, scenes, onSaveTranslations])

  const handleOpenSceneBuilder = (sceneIdx: number) => {
    setSceneBuilderIdx(sceneIdx)
    setSceneBuilderOpen(true)
  }

  const handleOpenSceneDrawer = (sceneIdx: number) => {
    setSceneDrawerIdx(sceneIdx)
    setSceneDrawerOpen(true)
  }

  const handleApplyScenePrompt = (prompt: string) => {
    if (sceneBuilderIdx !== null) {
      setScenePrompts(prev => ({ ...prev, [sceneBuilderIdx]: prompt }))
    }
    setSceneBuilderOpen(false)
    setSceneBuilderIdx(null)
  }

  const exportScenes = useMemo(() => {
    return scenes.map((scene: any, index: number) => {
      const dialogueCandidates = (Array.isArray(scene?.dialogueAudio?.en)
        ? scene.dialogueAudio.en
        : Array.isArray(scene?.dialogueAudio)
          ? scene.dialogueAudio
          : []).filter(Boolean)

      const dialogue = dialogueCandidates
        .filter((entry: any) => entry?.audioUrl)
        .map((entry: any) => ({
          url: entry.audioUrl,
          startTime: Number(entry.startTime ?? 0),
          duration: entry.duration != null ? Number(entry.duration) : undefined
        }))

      const sfxCandidates = Array.isArray(scene?.sfxAudio) ? scene.sfxAudio : []
      const sfx = sfxCandidates
        .map((url: string, sfxIndex: number) => {
          if (!url) return null
          const meta = scene?.sfx?.[sfxIndex] || {}
          return {
            url,
            startTime: Number(meta.time ?? 0),
            duration: meta.duration != null ? Number(meta.duration) : undefined
          }
        })
        .filter(Boolean) as Array<{ url: string; startTime: number; duration?: number }>

      const intensity = (scene?.kenBurnsIntensity as 'subtle' | 'medium' | 'dramatic') || 'medium'

      return {
        id: scene?.id || `scene-${index + 1}`,
        number: index + 1,
        imagePath: scene?.imageUrl || '/images/placeholders/placeholder.svg',
        duration: Math.max(0.5, Number(scene?.duration) || 5),
        audio: {
          narration: scene?.narrationAudio?.en?.url || scene?.narrationAudioUrl || undefined,
          dialogue: dialogue.length > 0 ? dialogue : undefined,
          sfx: sfx.length > 0 ? sfx : undefined,
          music: scene?.musicAudio || scene?.music?.url || undefined
        },
        kenBurnsIntensity: intensity
      }
    })
  }, [scenes])

  // NEW: Handle keyframe upload
  const handleUploadKeyframe = async (sceneIdx: number, file: File) => {
    if (!projectId) {
      toast.error('Project ID missing')
      return
    }
    
    const toastId = toast.loading('Uploading frame...')
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('projectId', projectId)
      formData.append('sceneNumber', (sceneIdx + 1).toString())

      const res = await fetch('/api/scene/upload-image', {
        method: 'POST',
        body: formData,
      })

      if (!res.ok) throw new Error('Upload failed')

      const data = await res.json()
      
      // Update local script state
      let updatedScript = Array.isArray(script) ? [...script] : { ...script }
      const currentScenes = normalizeScenes(script)
      
      const updatedScenes = currentScenes.map((s: any, idx: number) => 
        idx === sceneIdx 
          ? { ...s, imageUrl: data.imageUrl } 
          : s
      )

      if (Array.isArray(script)) {
        updatedScript = updatedScenes
      } else if (script.script && Array.isArray(script.script.scenes)) {
        updatedScript.script.scenes = updatedScenes
      } else if (script.scenes && Array.isArray(script.scenes)) {
        updatedScript.scenes = updatedScenes
      }
      
      onScriptChange(updatedScript)
      
      toast.success('Frame uploaded successfully', { id: toastId })
    } catch (error) {
      console.error(error)
      toast.error('Failed to upload frame', { id: toastId })
    }
  }

  // Handle segment frame upload (for Start/End frames in Frame step)
  const handleUploadFrame = (sceneId: string, segmentId: string, frameType: 'start' | 'end', file: File) => {
    if (onUploadFrame) {
      onUploadFrame(sceneId, segmentId, frameType, file)
    }
  }

  return (
    <>
    <div className="relative rounded-3xl border border-slate-700/60 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-900/60 flex-1 min-h-0 flex flex-col overflow-hidden shadow-[0_25px_80px_rgba(8,8,20,0.55)]">
      <div className="pointer-events-none absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-sf-primary via-fuchsia-500 to-cyan-400 opacity-80" />
      {/* Header */}
      <div className="px-6 py-4 border-b border-white/10 flex-shrink-0 bg-slate-900/70 backdrop-blur rounded-t-3xl">
        {/* Title and Action Buttons - Same Line */}
        <div className={`flex items-center justify-between ${!studioHeaderCollapsed && (projectTitle || projectLogline) ? 'mb-3' : ''}`}>
          <div className="flex items-center gap-3 min-w-0">
            <h3 id="production-studio-page-title" className="text-xl font-bold text-white">
              {tStudio('title')}
            </h3>
            {(projectTitle || projectLogline) && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => setStudioHeaderCollapsed((prev) => !prev)}
                    className="p-1.5 text-gray-400 hover:text-white hover:bg-white/10 rounded-full transition-colors shrink-0"
                    aria-expanded={!studioHeaderCollapsed}
                    aria-controls="production-studio-header-description"
                    aria-label={studioHeaderCollapsed ? tStudio('showHeader') : tStudio('hideHeader')}
                    title={studioHeaderCollapsed ? tStudio('showHeader') : tStudio('hideHeader')}
                  >
                    {studioHeaderCollapsed ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronUp className="w-4 h-4" />
                    )}
                  </button>
                </TooltipTrigger>
                <TooltipContent className="bg-gray-900 dark:bg-gray-800 text-white border border-gray-700">
                  {studioHeaderCollapsed ? tStudio('showHeader') : tStudio('hideHeader')}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            )}
            {isGenerating && (
              <span className="text-xs text-cyan-300 flex items-center gap-1.5">
                <Loader className="w-3.5 h-3.5 animate-spin" />
                {tStudio('generating')}
              </span>
            )}
          </div>
          
          {/* Action Buttons - Right Justified (Production Agent lives in top Production bar) */}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {liveBudgetTelemetry?.activeSceneLine &&
              liveBudgetTelemetry.activeSceneLine.subBudgetCredits > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setInitialBudgetSection('rollup')
                    setCostCalculatorOpen(true)
                  }}
                  title={`Scene ${liveBudgetTelemetry.activeSceneNumber} Sub-Budget · Actual: ${liveBudgetTelemetry.activeSceneLine.actualCredits.toLocaleString()} cr (~$${(liveBudgetTelemetry.activeSceneLine.actualCredits * 0.01).toFixed(2)}) [Base ${liveBudgetTelemetry.activeSceneLine.baseCredits.toLocaleString()} · Retakes ${liveBudgetTelemetry.activeSceneLine.retakeCredits.toLocaleString()}] / Sub-Budget: ${liveBudgetTelemetry.activeSceneLine.subBudgetCredits.toLocaleString()} cr (~$${(liveBudgetTelemetry.activeSceneLine.subBudgetCredits * 0.01).toFixed(2)}) — Click to inspect or adjust`}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs tabular-nums transition-colors ${
                    liveBudgetTelemetry.activeSceneLine.status === 'over_budget'
                      ? 'border-rose-500/40 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20'
                      : liveBudgetTelemetry.activeSceneLine.status === 'near_limit'
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                        : 'border-slate-700 bg-slate-800/70 text-gray-200 hover:border-cyan-500/40 hover:bg-slate-800'
                  }`}
                >
                  <span className="text-[11px] text-gray-400 hidden md:inline">
                    Scene {liveBudgetTelemetry.activeSceneNumber}:
                  </span>
                  <span className="font-semibold">
                    {liveBudgetTelemetry.activeSceneLine.actualCredits.toLocaleString()}
                  </span>
                  <span className="text-gray-400">
                    / {liveBudgetTelemetry.activeSceneLine.subBudgetCredits.toLocaleString()} cr
                  </span>
                  {liveBudgetTelemetry.activeSceneLine.retakeCredits > 0 && (
                    <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[10px] font-medium text-amber-300">
                      +{liveBudgetTelemetry.activeSceneLine.retakeCount}r
                    </span>
                  )}
                </button>
              )}

            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setInitialBudgetSection(undefined)
                void handleQuickSetBudget()
              }}
              disabled={isSettingBudget}
              className="flex items-center gap-2 border-cyan-500/30 hover:border-cyan-500/50 hover:bg-cyan-500/10"
              title={
                creditsBudget > 0
                  ? planFinishDate
                    ? tStudio('budgetAmount', {
                        amount: creditsBudget.toLocaleString(),
                        date: planFinishDate,
                      })
                    : tStudio('budgetAmountNoDate', {
                        amount: creditsBudget.toLocaleString(),
                      })
                  : tStudio('budgetTooltipSet')
              }
            >
              {isSettingBudget ? (
                <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />
              ) : (
                <Calculator className="w-4 h-4 text-cyan-400" />
              )}
              <span className="text-xs font-medium hidden sm:inline">{tStudio('productionPlan')}</span>
            </Button>

            {onOpenReferences && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={onOpenReferences}
                      className="flex items-center gap-2 border-cyan-500/30 hover:border-cyan-500/50 hover:bg-cyan-500/10"
                      title={tStudio('referenceTooltip')}
                    >
                      <BookOpen className="w-4 h-4 text-cyan-400" />
                      <span className="text-xs font-medium hidden sm:inline">{tStudio('reference')}</span>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {tStudio('referenceTooltip')}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}

            {onOpenUnifyCharacterNames && (characterSpellingIssueCount > 0 || (Array.isArray(script?.script?.scenes) && script.script.scenes.length > 0 && characters.length > 0)) && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={onOpenUnifyCharacterNames}
                      className={
                        characterSpellingIssueCount > 0
                          ? 'flex items-center gap-1.5 border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-medium'
                          : 'flex items-center gap-1.5 border-slate-700 hover:border-cyan-500/50 hover:bg-cyan-500/10 text-slate-300'
                      }
                      title="Unify inconsistent character spellings across scenes & Cast Library (e.g. Marcus Thorne vs MARCUS)"
                    >
                      <GitMerge
                        className={
                          characterSpellingIssueCount > 0
                            ? 'w-4 h-4 text-amber-300'
                            : 'w-4 h-4 text-cyan-400'
                        }
                      />
                      <span className="text-xs font-medium hidden sm:inline">
                        {characterSpellingIssueCount > 0
                          ? `Fix Names (${characterSpellingIssueCount})`
                          : 'Cast Names'}
                      </span>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {characterSpellingIssueCount > 0
                      ? `${characterSpellingIssueCount} inconsistent character spelling${characterSpellingIssueCount === 1 ? '' : 's'} detected across scenes — click to unify in one step`
                      : 'Unify or standardize character name spellings across all scenes & Cast Library'}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}

            {onOpenPromo && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={onOpenPromo}
                      className="flex items-center gap-2 border-fuchsia-500/30 hover:border-fuchsia-500/50 hover:bg-fuchsia-500/10"
                      title={tStudio('promoTooltip')}
                    >
                      <Clapperboard className="w-4 h-4 text-fuchsia-400" />
                      <span className="text-xs font-medium hidden sm:inline">{tStudio('promo')}</span>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {tStudio('promoTooltip')}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}

            {onShowReviews && (
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (audienceScore == null && onGenerateReviews) {
                      onGenerateReviews()
                    } else {
                      onShowReviews()
                    }
                  }}
                  disabled={isGeneratingReviews}
                  className="flex items-center gap-2 border-purple-500/35 bg-purple-500/10 text-purple-200 hover:border-purple-400/60 hover:bg-purple-500/20"
                  title={
                    audienceScore == null
                      ? tStudio('audienceResonanceRunTooltip')
                      : tStudio('audienceResonanceViewTooltip')
                  }
                >
                  {isGeneratingReviews ? (
                    <Loader2 className="w-4 h-4 text-purple-300 animate-spin" />
                  ) : (
                    <Target className="w-4 h-4 text-purple-300" />
                  )}
                  <span className="text-xs font-medium hidden sm:inline">{tStudio('audienceResonance')}</span>
                  {audienceScore != null && !isGeneratingReviews && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-purple-500/25 text-purple-200 font-semibold tabular-nums">
                      {audienceScore}
                    </span>
                  )}
                </Button>
                {isGeneratingReviews && onCancelReviews ? (
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => onCancelReviews()}
                    className="h-8 px-2 text-[11px] font-semibold"
                    title={tStudio('audienceResonanceCancel')}
                  >
                    {tCommon('actions.cancel')}
                  </Button>
                ) : null}
              </div>
            )}

            {/* Resume (Go to Bookmark) Button */}
            {bookmarkedScene && onJumpToBookmark && (
              <Button
                variant="outline"
                size="sm"
                onClick={onJumpToBookmark}
                className="flex items-center gap-2 border-amber-500/30 hover:border-amber-500/50 hover:bg-amber-500/10"
                title={`Resume at Scene ${bookmarkedScene.sceneNumber || ''}`}
              >
                <Play className="w-4 h-4 text-amber-400 fill-amber-400" />
                <span className="text-xs font-medium hidden sm:inline">Resume</span>
              </Button>
            )}

            {/* Preview & Export Production Script Button */}
            {scenes.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setReportPreviewOpen(true)}
                className="h-8 px-2.5 gap-1.5 border-indigo-500/30 hover:border-indigo-500/50 hover:bg-indigo-500/10 text-indigo-300"
                title="Preview and export full production script (Final Draft, Fountain, PDF, Markdown, Text)"
                aria-label="Preview and export production script"
              >
                <FileText className="w-4 h-4 text-indigo-400" />
                <span className="text-xs font-medium hidden sm:inline">Script</span>
              </Button>
            )}

            {onOpenGlobalArtStyle && (
              <Button
                variant="outline"
                size="sm"
                onClick={onOpenGlobalArtStyle}
                className="h-8 px-2.5 gap-1.5 border-cyan-500/30 hover:border-cyan-500/50 hover:bg-cyan-500/10 text-cyan-200"
                title={
                  seriesInfo
                    ? `Global Art Style locked by Series (${seriesInfo.seriesTitle}): ${getArtStylePresetName(promptComposition.artStyleAnchor)}`
                    : `Global Art Style: ${getArtStylePresetName(promptComposition.artStyleAnchor)} — Click to direct or update`
                }
                aria-label="Production Global Art Style"
              >
                {seriesInfo ? (
                  <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                ) : (
                  <Palette className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                )}
                <span className="text-xs font-medium hidden md:inline max-w-[140px] truncate">
                  {getArtStylePresetName(promptComposition.artStyleAnchor)}
                </span>
              </Button>
            )}

            {/* Translation indicator badge - shown when non-English translations exist */}
            {storedTranslations && Object.keys(storedTranslations).filter(k => k !== 'en' && Object.keys(storedTranslations[k] || {}).length > 0).length > 0 && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-indigo-500/10 border border-indigo-500/25">
                      <Globe className="w-3.5 h-3.5 text-indigo-300" />
                      <span className="text-xs text-indigo-200">
                        {Object.keys(storedTranslations).filter(k => k !== 'en' && Object.keys(storedTranslations[k] || {}).length > 0).length} lang
                      </span>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">
                    <p className="text-xs">Translations available — pick a language on the scene card, then run Audio Agent</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}

            {/* Stage Utilities & Script Tools overflow menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0 text-slate-400 hover:text-white hover:bg-slate-800/80"
                  aria-label="More stage tools"
                  title="More stage tools"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/></svg>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64 bg-slate-900 border-slate-700">
                <DropdownMenuLabel className="text-slate-400">Planning &amp; Foundation</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => setCostCalculatorOpen(true)}
                  className="text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  <Calculator className="w-4 h-4 mr-2 text-cyan-400" />
                  Budget Calculator...
                </DropdownMenuItem>
                {onShowTreatmentReview && (
                  <DropdownMenuItem
                    onClick={onShowTreatmentReview}
                    className="text-slate-200 hover:bg-slate-800 cursor-pointer"
                  >
                    <FileCheck className="w-4 h-4 mr-2 text-purple-400" />
                    Review Blueprint Treatment
                  </DropdownMenuItem>
                )}
                {onRefactorFoundation && (
                  <DropdownMenuItem
                    onClick={onRefactorFoundation}
                    className="text-slate-200 hover:bg-slate-800 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4 mr-2 text-amber-400" />
                    Change Art Style / Aspect Ratio...
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator className="bg-slate-700" />
                <DropdownMenuLabel className="text-slate-400">Script &amp; Export</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => setReportPreviewOpen(true)}
                  className="text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  <FileText className="w-4 h-4 mr-2 text-indigo-400" />
                  Preview &amp; Export Script...
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setExportDialogOpen(true)}
                  className="text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  <Printer className="w-4 h-4 mr-2 text-purple-400" />
                  Export Storyboard / Direction...
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-slate-700" />
                <DropdownMenuLabel className="text-slate-400">Translation Tools</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={handleExportDialogue}
                  className="text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-4 h-4 mr-2" />
                  Export Script for Translation
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setTranslationImportOpen(true)}
                  className="text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  <Upload className="w-4 h-4 mr-2" />
                  {tStudio('importTranslation')}
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-slate-700" />
                <DropdownMenuLabel className="text-slate-400">Script Management</DropdownMenuLabel>
                {onRegenerateScript && (
                  <DropdownMenuItem
                    onClick={() => onRegenerateScript?.()}
                    className="text-slate-200 hover:bg-slate-800 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4 mr-2" />
                    Reset Script to Original
                  </DropdownMenuItem>
                )}
                {script && projectId && onModerationReport && (
                  <div className="px-2 py-1.5">
                    <ModerationValidateButton
                      projectId={projectId}
                      stage="script"
                      source="project_script"
                      label="Validate script"
                      className="w-full justify-start"
                      onReport={onModerationReport}
                    />
                  </div>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        
        {/* Project Title & Logline */}
        {!studioHeaderCollapsed && (projectTitle || projectLogline) && (
          <div id="production-studio-header-description" className="mt-3 pt-3 border-t border-white/5">
            <div className="flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <h2 className="text-base font-semibold text-white/90 truncate">
                  {projectTitle}
                </h2>
                {seriesInfo && (
                  <p className="text-xs text-purple-400 mt-0.5 truncate">
                    {seriesInfo.seriesTitle} • Episode {seriesInfo.episodeNumber}
                  </p>
                )}
              </div>
              {projectDuration && (
                <span className="text-xs font-medium text-gray-400 bg-slate-800 px-2 py-0.5 rounded flex-shrink-0">
                  {projectDuration}
                </span>
              )}
            </div>
            {projectLogline && (
              <p className="text-xs text-gray-400 mt-1 line-clamp-2">
                {projectLogline}
              </p>
            )}
          </div>
        )}

      </div>
      
      {/* Script Content - scrollable area containing storyboard and scenes */}
      <div
        data-vision-scroll-panel
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-slate-950/20"
      >
        {showProductionProgress && productionProgressSlot ? (
          <div className="px-6 pt-4 shrink-0">
            {productionProgressSlot}
          </div>
        ) : null}

        {!script || (isGenerating && scenes.length === 0) ? (
          <div className="h-full flex items-center justify-center text-gray-500 dark:text-gray-400">
            {isGenerating ? (
              <div className="text-center">
                <Loader className="w-8 h-8 animate-spin mx-auto mb-2 text-sf-primary" />
                <p>Generating script...</p>
              </div>
            ) : (
              <p>No script generated yet</p>
            )}
          </div>
        ) : (
          <div className="p-6 space-y-6">
            {/* Scenes List (inside Production Plan container) */}
            {/* Scenes */}
            {scenes.length === 0 ? (
              <div className="text-center py-12">
                <FileText className="w-16 h-16 mx-auto text-gray-300 dark:text-gray-600 mb-4" />
                <p className="text-gray-500 dark:text-gray-400 text-lg mb-2">
                  No script scenes available
                </p>
                <p className="text-gray-400 dark:text-gray-500 text-sm mb-4">
                  The script may need to be regenerated
                </p>
                {onRegenerateScript && (
                  <Button
                    onClick={onRegenerateScript}
                    disabled={isRegeneratingScript || isGenerating}
                    className="bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white"
                  >
                    {isRegeneratingScript ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Regenerating Script...
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-4 h-4 mr-2" />
                        Regenerate Script
                      </>
                    )}
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
              {displayedScenes.length > 0 && (
                <BlueprintBeatGroupHeader
                  scenes={scenes}
                  sceneIdx={displayedScenes[0].originalIndex}
                  beats={blueprintBeats}
                  collapsed={chapterSectionCollapsed}
                  onToggleCollapsed={() => setChapterSectionCollapsed((prev) => !prev)}
                  onSelectSceneIndex={onSelectSceneIndex}
                />
              )}
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={displayedScenes.map((item) => item.originalIndex)}
                  strategy={verticalListSortingStrategy}
                >
                          {displayedScenes.map(({ scene, originalIndex: idx }) => {
                            const domId = getSceneDomId(scene, idx)
                            const isPromoScene = isPromoCinematicScene(scene)
                            const hydratedPromo = isPromoScene
                              ? (hydratedPromoByIndex.get(idx) ??
                                  hydratePromoSceneWithSharedShots(
                                    scene as Record<string, any>,
                                    scenes,
                                    sceneProductionData,
                                    { artStyleId: promptComposition.artStyleAnchor }
                                  ))
                              : null
                            const effectiveScene = hydratedPromo ? hydratedPromo.scene : scene
                            const effectiveSceneProductionData = hydratedPromo
                              ? hydratedPromo.productionData
                              : sceneProductionData[scene.sceneId || scene.id || `scene-${idx}`] || undefined

                            const resolveSharedBeatTarget = (
                              targetSceneIdx: number,
                              beatId: string
                            ): { sceneIdx: number; beatId: string } => {
                              if (!isPromoScene) return { sceneIdx: targetSceneIdx, beatId }
                              const promoBeat = (
                                effectiveScene.beats as PromoSceneBeat[] | undefined
                              )?.find((b) => b.beatId === beatId)
                              if (
                                promoBeat &&
                                typeof promoBeat.sourceSceneIndex === 'number' &&
                                promoBeat.sourceBeatId
                              ) {
                                return {
                                  sceneIdx: promoBeat.sourceSceneIndex,
                                  beatId: promoBeat.sourceBeatId,
                                }
                              }
                              return { sceneIdx: targetSceneIdx, beatId }
                            }

                            const resolveSharedSlotTarget = (
                              targetSceneIdx: number,
                              slot: import('@/lib/storyboard/types').StoryboardFrameSlot
                            ): {
                              sceneIdx: number
                              slot: import('@/lib/storyboard/types').StoryboardFrameSlot
                            } => {
                              if (!isPromoScene || !slot.beatId) {
                                return { sceneIdx: targetSceneIdx, slot }
                              }
                              const promoBeat = (
                                effectiveScene.beats as PromoSceneBeat[] | undefined
                              )?.find((b) => b.beatId === slot.beatId)
                              if (
                                promoBeat &&
                                typeof promoBeat.sourceSceneIndex === 'number' &&
                                promoBeat.sourceBeatId
                              ) {
                                return {
                                  sceneIdx: promoBeat.sourceSceneIndex,
                                  slot: {
                                    ...slot,
                                    beatId: promoBeat.sourceBeatId,
                                  },
                                }
                              }
                              return { sceneIdx: targetSceneIdx, slot }
                            }

                            const resolveSharedSegmentTarget = (
                              targetSceneId: string,
                              segmentId: string
                            ): { sceneId: string; segmentId: string } => {
                              if (!isPromoScene) return { sceneId: targetSceneId, segmentId }
                              const promoSeg = effectiveSceneProductionData?.segments?.find(
                                (s) => s.segmentId === segmentId
                              )
                              const promoBeat = promoSeg?.beatId
                                ? (effectiveScene.beats as PromoSceneBeat[] | undefined)?.find(
                                    (b) => b.beatId === promoSeg.beatId
                                  )
                                : undefined
                              if (
                                promoBeat &&
                                typeof promoBeat.sourceSceneIndex === 'number' &&
                                promoBeat.sourceBeatId
                              ) {
                                const sourceScene = scenes[promoBeat.sourceSceneIndex]
                                const sourceKeyCandidates = [
                                  promoBeat.sourceSceneId,
                                  sourceScene?.sceneId,
                                  sourceScene?.id,
                                  `scene-${promoBeat.sourceSceneIndex}`,
                                ].filter((k): k is string => Boolean(k))
                                for (const key of sourceKeyCandidates) {
                                  const sourceProd = sceneProductionData[key]
                                  const sourceSeg = sourceProd?.segments?.find(
                                    (s) => s.beatId === promoBeat.sourceBeatId
                                  )
                                  if (sourceSeg) {
                                    return { sceneId: key, segmentId: sourceSeg.segmentId }
                                  }
                                }
                              }
                              return { sceneId: targetSceneId, segmentId }
                            }

                            const effectiveGeneratingDirectSlotKey = (() => {
                              if (!isPromoScene || !generatingDirectSlotKey) {
                                return generatingDirectSlotKey
                              }
                              const promoBeats =
                                (effectiveScene.beats as PromoSceneBeat[] | undefined) || []
                              for (const pb of promoBeats) {
                                if (typeof pb.sourceSceneIndex === 'number' && pb.sourceBeatId) {
                                  const srcPrefixes = [
                                    `${pb.sourceSceneIndex}-${pb.sourceBeatId}`,
                                    `${pb.sourceSceneIndex}-beat-${pb.sourceBeatId}`,
                                  ]
                                  for (const srcPrefix of srcPrefixes) {
                                    if (
                                      generatingDirectSlotKey === srcPrefix ||
                                      generatingDirectSlotKey.startsWith(`${srcPrefix}-`)
                                    ) {
                                      const suffix = generatingDirectSlotKey.slice(srcPrefix.length)
                                      const usesBeatWord = srcPrefix.includes('-beat-')
                                      return usesBeatWord
                                        ? `${idx}-beat-${pb.beatId}${suffix}`
                                        : `${idx}-${pb.beatId}${suffix}`
                                    }
                                  }
                                }
                              }
                              return generatingDirectSlotKey
                            })()

                            const effectiveExpressStatus = (() => {
                              if (!isPromoScene || !expressStatus || expressStatus[idx]) {
                                return expressStatus
                              }
                              const promoBeats =
                                (effectiveScene.beats as PromoSceneBeat[] | undefined) || []
                              for (const pb of promoBeats) {
                                if (
                                  typeof pb.sourceSceneIndex === 'number' &&
                                  expressStatus[pb.sourceSceneIndex]?.status === 'running'
                                ) {
                                  return {
                                    ...expressStatus,
                                    [idx]: expressStatus[pb.sourceSceneIndex],
                                  }
                                }
                              }
                              return expressStatus
                            })()

                    return (
                    <SortableSceneCard
                  key={idx}
                      id={idx}
                  scene={effectiveScene}
                  sceneNumber={idx + 1}
                  isSelected={selectedScene === idx}
                  onClick={() => setSelectedScene(idx)}
                  onExpand={onExpandScene}
                  isExpanding={expandingScenes.has(scene.sceneNumber)}
                  audioEnabled={enabled}
                  sceneIdx={idx}
                  onGenerateImage={handleGenerateImage}
                  isGeneratingImage={generatingImageForScene === idx}
                  onOpenPromptBuilder={handleOpenSceneBuilder}
                  onOpenPromptDrawer={handleOpenSceneDrawer}
                  scenePrompt={scenePrompts[idx]}
                      onPromptChange={(sceneIdx: number, prompt: string) => setScenePrompts(prev => ({ ...prev, [sceneIdx]: prompt }))}
                  validationWarning={validationWarnings[idx]}
                  validationInfo={validationInfo[idx]}
                  isWarningExpanded={warningExpanded[idx] || false}
                  onToggleWarningExpanded={() => toggleWarningExpanded(idx)}
                  onDismissValidationWarning={() => onDismissValidationWarning?.(idx)}
                  parseScriptForAudio={parseScriptForAudio}
                  generateAndPlaySFX={generateAndPlaySFX}
                  generateAndPlayMusic={generateAndPlayMusic}
                  onPlayAudio={handlePlayAudio}
                  onOpenScreeningRoom={onOpenScreeningRoom}
                  onGenerateSceneAudio={onGenerateSceneAudio}
                  selectedLanguage={selectedLanguage}
                  onLanguageChange={setSelectedLanguage}
                  playingAudio={playingAudio}
                      generatingDialogue={generatingDialogue}
                      setGeneratingDialogue={setGeneratingDialogue}
                      onAddScene={onAddScene}
                      onDeleteScene={onDeleteScene}
                      onEditScene={onEditScene}
                      onEditSceneWithRecommendations={onEditSceneWithRecommendations}
                      onPolishScene={onPolishScene}
                      polishingSceneIndex={polishingSceneIndex}
                      onTogglePolishRecommendation={onTogglePolishRecommendation}
                      onUpdateSceneAudio={onUpdateSceneAudio}
                      onDeleteSceneAudio={onDeleteSceneAudio}
                      onEnhanceSceneContext={onEnhanceSceneContext}
                      onGenerateSceneScore={onGenerateSceneScore}
                      generatingScoreFor={generatingScoreFor}
                      getScoreColorClass={getScoreColorClass}
                      onOpenSceneReview={(sceneIdx: number) => {
                        setSelectedSceneForReview(sceneIdx)
                        setShowSceneReviewModal(true)
                      }}
                      generatingMusic={generatingMusic}
                      setGeneratingMusic={setGeneratingMusic}
                      generateMusic={generateMusic}
                      generateMusicCue={generateMusicCue}
                      generateAllMusicCues={generateAllMusicCues}
                      generatingMusicCue={generatingMusicCue}
                      generatingAllCuesFor={generatingAllCuesFor}
                      uploadAudio={uploadAudio}
                      onSaveSfxAudio={saveSceneAudio}
                      onAudioSlotSaved={onAudioSlotSaved}
                      generatingDirectionFor={generatingDirectionFor}
                      sceneProductionData={effectiveSceneProductionData}
                      sceneProductionReferences={sceneProductionReferences[scene.sceneId || scene.id || `scene-${idx}`] || undefined}
                      onInitializeSceneProduction={onInitializeSceneProduction}
                      onSegmentPromptChange={
                        onSegmentPromptChange
                          ? (targetSceneId, segmentId, prompt) => {
                              const resolved = resolveSharedSegmentTarget(targetSceneId, segmentId)
                              onSegmentPromptChange(resolved.sceneId, resolved.segmentId, prompt)
                            }
                          : undefined
                      }
                      onSegmentKeyframeChange={
                        onSegmentKeyframeChange
                          ? (targetSceneId, segmentId, keyframeSettings) => {
                              const resolved = resolveSharedSegmentTarget(targetSceneId, segmentId)
                              onSegmentKeyframeChange(resolved.sceneId, resolved.segmentId, keyframeSettings)
                            }
                          : undefined
                      }
                      onSegmentDialogueAssignmentChange={onSegmentDialogueAssignmentChange}
                      onSegmentGenerate={
                        onSegmentGenerate
                          ? (targetSceneId, segmentId, mode, options) => {
                              const resolved = resolveSharedSegmentTarget(targetSceneId, segmentId)
                              return onSegmentGenerate(resolved.sceneId, resolved.segmentId, mode, options)
                            }
                          : undefined
                      }
                      onSegmentUpload={
                        onSegmentUpload
                          ? (targetSceneId, segmentId, file, options) => {
                              const resolved = resolveSharedSegmentTarget(targetSceneId, segmentId)
                              return onSegmentUpload(resolved.sceneId, resolved.segmentId, file, options)
                            }
                          : undefined
                      }
                      onSegmentAnimaticSettingsChange={onSegmentAnimaticSettingsChange}
                      onRenderedSceneUrlChange={onRenderedSceneUrlChange}
                      onProductionDataChange={
                        onProductionDataChange
                          ? (targetSceneId, nextData) => {
                              onProductionDataChange(targetSceneId, nextData)
                              if (!isPromoScene || !Array.isArray(nextData?.segments)) return
                              const promoBeats =
                                (effectiveScene.beats as PromoSceneBeat[] | undefined) || []
                              const updatesBySourceKey = new Map<string, SceneProductionData>()
                              for (const seg of nextData.segments) {
                                const promoBeat = seg.beatId
                                  ? promoBeats.find((b) => b.beatId === seg.beatId)
                                  : undefined
                                if (
                                  !promoBeat ||
                                  typeof promoBeat.sourceSceneIndex !== 'number' ||
                                  !promoBeat.sourceBeatId
                                ) {
                                  continue
                                }
                                const sourceScene = scenes[promoBeat.sourceSceneIndex]
                                const sourceKeyCandidates = [
                                  promoBeat.sourceSceneId,
                                  sourceScene?.sceneId,
                                  sourceScene?.id,
                                  `scene-${promoBeat.sourceSceneIndex}`,
                                ].filter((k): k is string => Boolean(k))
                                let matchedKey: string | undefined
                                let sourceProd: SceneProductionData | undefined
                                for (const key of sourceKeyCandidates) {
                                  const candidate =
                                    updatesBySourceKey.get(key) || sceneProductionData[key]
                                  if (candidate?.segments?.some((s) => s.beatId === promoBeat.sourceBeatId)) {
                                    matchedKey = key
                                    sourceProd = candidate
                                    break
                                  }
                                }
                                if (!matchedKey || !sourceProd?.segments) continue
                                let changed = false
                                const nextSourceSegments = sourceProd.segments.map((srcSeg) => {
                                  if (srcSeg.beatId !== promoBeat.sourceBeatId) return srcSeg
                                  const nextUserPrompt = seg.userEditedPrompt ?? srcSeg.userEditedPrompt
                                  const nextGenPrompt = srcSeg.generatedPrompt || seg.generatedPrompt
                                  const nextAssetUrl = seg.activeAssetUrl ?? srcSeg.activeAssetUrl
                                  const nextCurrentTakeId = seg.currentTakeId ?? srcSeg.currentTakeId
                                  const nextCurrentTakeSelectedAt =
                                    seg.currentTakeSelectedAt ?? srcSeg.currentTakeSelectedAt
                                  const nextResolution = seg.resolution ?? srcSeg.resolution
                                  const nextQualityTier = seg.qualityTier ?? srcSeg.qualityTier
                                  const nextActualDuration =
                                    seg.actualVideoDuration ?? srcSeg.actualVideoDuration
                                  const nextStatus = seg.status || srcSeg.status
                                  const unionedTakes = unionRowsById(
                                    seg.takes,
                                    srcSeg.takes,
                                    'id'
                                  ) as typeof srcSeg.takes
                                  const takesChanged =
                                    JSON.stringify(unionedTakes ?? []) !==
                                    JSON.stringify(srcSeg.takes ?? [])
                                  const nextTakes = takesChanged ? unionedTakes : srcSeg.takes
                                  const nextLanguageVersions = mergeLanguageClipVersions(
                                    seg.languageVersions,
                                    srcSeg.languageVersions
                                  )
                                  const languageVersionsChanged =
                                    JSON.stringify(nextLanguageVersions ?? null) !==
                                    JSON.stringify(srcSeg.languageVersions ?? null)
                                  if (
                                    (nextUserPrompt || null) === (srcSeg.userEditedPrompt || null) &&
                                    (nextGenPrompt || '') === (srcSeg.generatedPrompt || '') &&
                                    (nextAssetUrl || null) === (srcSeg.activeAssetUrl || null) &&
                                    (nextCurrentTakeId || null) === (srcSeg.currentTakeId || null) &&
                                    (nextCurrentTakeSelectedAt || null) ===
                                      (srcSeg.currentTakeSelectedAt || null) &&
                                    !takesChanged &&
                                    !languageVersionsChanged
                                  ) {
                                    return srcSeg
                                  }
                                  changed = true
                                  return {
                                    ...srcSeg,
                                    userEditedPrompt: nextUserPrompt,
                                    generatedPrompt: nextGenPrompt,
                                    activeAssetUrl: nextAssetUrl,
                                    currentTakeId: nextCurrentTakeId,
                                    ...(nextCurrentTakeSelectedAt
                                      ? { currentTakeSelectedAt: nextCurrentTakeSelectedAt }
                                      : {}),
                                    ...(nextResolution ? { resolution: nextResolution } : {}),
                                    ...(nextQualityTier ? { qualityTier: nextQualityTier } : {}),
                                    ...(nextActualDuration != null
                                      ? { actualVideoDuration: nextActualDuration }
                                      : {}),
                                    status: nextStatus,
                                    takes: nextTakes,
                                    ...(nextLanguageVersions
                                      ? { languageVersions: nextLanguageVersions }
                                      : {}),
                                  }
                                })
                                if (changed) {
                                  updatesBySourceKey.set(matchedKey, {
                                    ...sourceProd,
                                    segments: nextSourceSegments,
                                  })
                                }
                              }
                              for (const [sourceKey, updatedProd] of updatesBySourceKey.entries()) {
                                onProductionDataChange(sourceKey, updatedProd)
                              }
                            }
                          : undefined
                      }
                      onResetSegments={onResetSegments}
                      onGenerateLanguageStream={onGenerateLanguageStream}
                      isGeneratingAudio={isGeneratingAudio}
                      onAddSegment={onAddSegment}
                      onAddFullSegment={onAddFullSegment}
                      onDeleteSegment={onDeleteSegment}
                      onSegmentResize={onSegmentResize}
                      onReorderSegments={onReorderSegments}
                      onAudioClipChange={onAudioClipChange}
                      onAddEstablishingShot={onAddEstablishingShot}
                      onEstablishingShotStyleChange={onEstablishingShotStyleChange}
                      onBackdropVideoGenerated={onBackdropVideoGenerated}
                      onGenerateEndFrame={onGenerateEndFrame}
                      onEndFrameGenerated={onEndFrameGenerated}
                      characters={characters}
                      onSelectTake={
                        onSelectTake
                          ? (targetSceneId, segmentId, takeId, assetUrl) => {
                              const resolved = resolveSharedSegmentTarget(targetSceneId, segmentId)
                              onSelectTake(resolved.sceneId, resolved.segmentId, takeId, assetUrl)
                            }
                          : undefined
                      }
                      onDeleteTake={
                        onDeleteTake
                          ? (targetSceneId, segmentId, takeId) => {
                              const resolved = resolveSharedSegmentTarget(targetSceneId, segmentId)
                              onDeleteTake(resolved.sceneId, resolved.segmentId, takeId)
                            }
                          : undefined
                      }
                      sceneAudioTracks={sceneAudioTracks[scene.sceneId || scene.id || `scene-${idx}`]}
                      domId={domId}
                      isRecentlyUpdated={recentlyUpdatedSceneIndex === idx}
                      isFocused={focusedSceneIndex === idx}
                      onToggleAudienceRecommendation={onToggleAudienceRecommendation}
                      isBookmarked={bookmarkedSceneIndex === idx}
                      onBookmarkToggle={() => handleBookmarkToggle(idx)}
                      bookmarkSaving={bookmarkSavingSceneIdx === idx}
                      projectId={projectId}
                      onUploadKeyframe={handleUploadKeyframe}
                      onAddToReferenceLibrary={onAddToReferenceLibrary}
                      onSaveStudioLocation={onSaveStudioLocation}
                      onEditImage={(url: string, sceneIdx: number) => {
                        setEditingImageData({ url, sceneIdx });
                        setImageEditModalOpen(true);
                      }}
                      onOpenFrameEditModal={(sceneIdx: number, sceneId: string, segmentId: string, frameType: 'start' | 'end', frameUrl: string) => {
                        setEditingImageData({ url: frameUrl, sceneIdx, sceneId, segmentId, frameType });
                        setImageEditModalOpen(true);
                      }}
                      onUploadFrame={handleUploadFrame}
                      isWorkflowOpen={true}
                      onWorkflowOpenChange={() => {
                        // Single scene view - workflow always open, navigation via timeline
                      }}
                      totalScenes={scenes.length}
                      onNavigateScene={(newIdx: number) => {
                        // Navigate to scene via parent handler
                        if (onSelectSceneIndex) {
                          onSelectSceneIndex(newIdx)
                        }
                      }}
                      onMarkWorkflowComplete={onMarkWorkflowComplete}
                      onDismissStaleWarning={onDismissStaleWarning}
                      onSyncPreVisToScript={onSyncPreVisToScript}
                      onGenerateSegmentFrames={
                        onGenerateSegmentFrames
                          ? (targetSceneId, segmentId, frameType, options) => {
                              const resolved = resolveSharedSegmentTarget(targetSceneId, segmentId)
                              return onGenerateSegmentFrames(
                                resolved.sceneId,
                                resolved.segmentId,
                                frameType,
                                options
                              )
                            }
                          : undefined
                      }
                      onEditFrame={
                        onEditFrame
                          ? (targetSceneId, segmentId, frameType, frameUrl) => {
                              const resolved = resolveSharedSegmentTarget(targetSceneId, segmentId)
                              onEditFrame(resolved.sceneId, resolved.segmentId, frameType, frameUrl)
                            }
                          : undefined
                      }
                      generatingFrameForSegment={generatingFrameForSegment}
                      generatingFramePhase={generatingFramePhase}
                      bookmarkedSceneIndex={bookmarkedSceneIndex}
                      sceneNavigationCollapsed={sceneNavigationCollapsed}
                      setSceneNavigationCollapsed={setSceneNavigationCollapsed}
                      sceneTitleCollapsed={sceneTitleCollapsed}
                      setSceneTitleCollapsed={setSceneTitleCollapsed}
                      workflowFullscreen={workflowFullscreen}
                      setWorkflowFullscreen={setWorkflowFullscreen}
                      sceneNavigationView={sceneNavigationView}
                      setSceneNavigationView={setSceneNavigationView}
                      showProductionProgress={showProductionProgress}
                      onToggleProductionProgress={() => setShowProductionProgress((prev) => !prev)}
                      productionProgressAvailable={!!productionProgressSlot}
                      audienceScore={audienceScore}
                      onShowReviews={onShowReviews}
                      isGeneratingReviews={isGeneratingReviews}
                      onJumpToImpactScene={onJumpToImpactScene}
                      audioTimelineCollapsed={audioTimelineCollapsed}
                      setAudioTimelineCollapsed={setAudioTimelineCollapsed}
                      scenes={scenes}
                      script={script}
                      onScriptChange={onScriptChange}
                      setEditingImageData={setEditingImageData}
                      setImageEditModalOpen={setImageEditModalOpen}
                      sceneReferences={sceneReferences}
                      objectReferences={objectReferences}
                      locationReferences={locationReferences}
                      onExpressSceneReferences={onExpressSceneReferences}
                      isExpressGeneratingReferences={isExpressGeneratingReferences}
                      onOpenReferenceLibrary={onOpenReferenceLibrary}
                      onAddDirectedLocationVersion={onAddDirectedLocationVersion}
                      onUpdateRequirementInline={onUpdateRequirementInline}
                      onSyncContinuityCatalog={onSyncContinuityCatalog}
                      getPlaybackOffsetForScene={getPlaybackOffsetForScene}
                      handlePlaybackOffsetChange={handlePlaybackOffsetChange}
                      getSuggestedOffsetForScene={getSuggestedOffsetForScene}
                      recommendationsOpen={recommendationsSceneIndex === idx}
                      onRecommendationsOpenChange={(open: boolean) =>
                        setRecommendationsSceneIndex(open ? idx : null)
                      }
                      onAnalyzeScene={onAnalyzeScene}
                      analyzingSceneIndex={analyzingSceneIndex}
                      productionReadiness={productionReadiness}
                      onModerationReport={onModerationReport}
                      onAudioRunReport={onAudioRunReport}
                      onVideoRunReport={onVideoRunReport}
                      onVideoRunCancelReady={onVideoRunCancelReady}
                      onSceneRenderQueued={onSceneRenderQueued}
                      promptComposition={promptComposition}
                      onResyncAudioTiming={onResyncAudioTiming}
                      resyncingAudioSceneIndex={resyncingAudioSceneIndex}
                      projectTitle={projectTitle}
                      projectLogline={projectLogline}
                      visualStyle={visualStyle}
                      projectAspectRatio={projectAspectRatio}
                      onApproveStoryboard={onApproveStoryboard}
                      approvingStoryboardFor={approvingStoryboardFor}
                      onReorderBeats={onReorderBeats}
                      onGenerateBeatFrame={
                        onGenerateBeatFrame
                          ? (targetSceneIdx, beatId) => {
                              const resolved = resolveSharedBeatTarget(targetSceneIdx, beatId)
                              return onGenerateBeatFrame(resolved.sceneIdx, resolved.beatId)
                            }
                          : undefined
                      }
                      onGenerateBeatStartFrame={
                        onGenerateBeatStartFrame
                          ? (targetSceneIdx, beatId) => {
                              const resolved = resolveSharedBeatTarget(targetSceneIdx, beatId)
                              return onGenerateBeatStartFrame(resolved.sceneIdx, resolved.beatId)
                            }
                          : undefined
                      }
                      onGenerateBeatEndFrame={
                        onGenerateBeatEndFrame
                          ? (targetSceneIdx, beatId) => {
                              const resolved = resolveSharedBeatTarget(targetSceneIdx, beatId)
                              return onGenerateBeatEndFrame(resolved.sceneIdx, resolved.beatId)
                            }
                          : undefined
                      }
                      onGenerateBeatFrames={
                        onGenerateBeatFrames
                          ? (targetSceneIdx, beatId) => {
                              const resolved = resolveSharedBeatTarget(targetSceneIdx, beatId)
                              return onGenerateBeatFrames(resolved.sceneIdx, resolved.beatId)
                            }
                          : undefined
                      }
                      onUsePrevEndFrameAsStart={onUsePrevEndFrameAsStart}
                      onUsePrevClipEndFrameAsStart={onUsePrevClipEndFrameAsStart}
                      onDeleteBeatStartFrame={
                        onDeleteBeatStartFrame
                          ? (targetSceneIdx, beatId) => {
                              const resolved = resolveSharedBeatTarget(targetSceneIdx, beatId)
                              onDeleteBeatStartFrame(resolved.sceneIdx, resolved.beatId)
                            }
                          : undefined
                      }
                      onDeleteBeatEndFrame={
                        onDeleteBeatEndFrame
                          ? (targetSceneIdx, beatId) => {
                              const resolved = resolveSharedBeatTarget(targetSceneIdx, beatId)
                              onDeleteBeatEndFrame(resolved.sceneIdx, resolved.beatId)
                            }
                          : undefined
                      }
                      onGenerateDialogueFrame={onGenerateDialogueFrame}
                      onUploadBeatFrame={
                        onUploadBeatFrame
                          ? (targetSceneIdx, beatId, file, frameRole) => {
                              const resolved = resolveSharedBeatTarget(targetSceneIdx, beatId)
                              onUploadBeatFrame(resolved.sceneIdx, resolved.beatId, file, frameRole)
                            }
                          : undefined
                      }
                      onUploadDialogueFrame={onUploadDialogueFrame}
                      onSaveEditedBeatFrame={
                        onSaveEditedBeatFrame
                          ? (targetSceneIdx, beatId, url, frameRole) => {
                              const resolved = resolveSharedBeatTarget(targetSceneIdx, beatId)
                              onSaveEditedBeatFrame(resolved.sceneIdx, resolved.beatId, url, frameRole)
                            }
                          : undefined
                      }
                      onRestoreStillVersion={
                        onRestoreStillVersion
                          ? (targetSceneIdx, slot, versionId) => {
                              const resolved = resolveSharedSlotTarget(targetSceneIdx, slot)
                              onRestoreStillVersion(resolved.sceneIdx, resolved.slot, versionId)
                            }
                          : undefined
                      }
                      onSaveBeatKenBurns={onSaveBeatKenBurns}
                      onSetScreeningPoster={onSetScreeningPoster}
                      onSaveEditedDialogueFrame={onSaveEditedDialogueFrame}
                      onSaveEditedCustomFrame={onSaveEditedCustomFrame}
                      onSaveEditedStoryboardScene={onSaveEditedStoryboardScene}
                      onDirectFrame={
                        onDirectFrame
                          ? (targetSceneIdx, slot) => {
                              const resolved = resolveSharedSlotTarget(targetSceneIdx, slot)
                              onDirectFrame(resolved.sceneIdx, resolved.slot)
                            }
                          : undefined
                      }
                      onDirectorFrame={
                        onDirectorFrame
                          ? (targetSceneIdx, slot) => {
                              const resolved = resolveSharedSlotTarget(targetSceneIdx, slot)
                              onDirectorFrame(resolved.sceneIdx, resolved.slot)
                            }
                          : undefined
                      }
                      generatingDirectSlotKey={effectiveGeneratingDirectSlotKey}
                      onAddStoryboardFrame={onAddStoryboardFrame}
                      onDeleteStoryboardFrame={onDeleteStoryboardFrame}
                      onGenerateCustomFrame={onGenerateCustomFrame}
                      onUploadCustomFrame={onUploadCustomFrame}
                      onUploadStoryboardScene={onUploadStoryboardScene}
                      onExpressSceneGenerate={onExpressSceneGenerate}
                      frameGenerationQuality={frameGenerationQuality}
                      onFrameGenerationQualityChange={onFrameGenerationQualityChange}
                      frameGenerationMode={frameGenerationMode}
                      onFrameGenerationModeChange={onFrameGenerationModeChange}
                      videoGenerationQuality={videoGenerationQuality}
                      onVideoGenerationQualityChange={onVideoGenerationQualityChange}
                      videoGenerationMode={videoGenerationMode}
                      onVideoGenerationModeChange={onVideoGenerationModeChange}
                      videoSourceMethod={videoSourceMethod}
                      onVideoSourceMethodChange={onVideoSourceMethodChange}
                      expressStatus={effectiveExpressStatus}
                      expressGateBlocked={expressGateBlocked}
                      onExpressGateBlocked={onExpressGateBlocked}
                      isExpressRunning={isExpressRunning}
                      narrationVoice={narrationVoice}
                      pendingSpeakerAssign={pendingSpeakerAssign}
                      onPendingSpeakerAssignHandled={onPendingSpeakerAssignHandled}
                      pendingSceneReferencesIndex={pendingSceneReferencesIndex}
                      onPendingSceneReferencesHandled={onPendingSceneReferencesHandled}
                      pendingDirectShot={pendingDirectShot}
                      onPendingDirectShotHandled={onPendingDirectShotHandled}
                      pendingWorkflowTab={pendingWorkflowTab}
                      onPendingWorkflowTabHandled={onPendingWorkflowTabHandled}
                      lastStorySceneIdx={lastStorySceneIdx}
                      onOpenDirectShot={onOpenDirectShot}
                      onOpenPromo={onOpenPromo}
                      storedTranslations={storedTranslations}
                      onSaveTranslations={onSaveTranslations}
                      projectStreams={projectStreams}
                      isUpdatingPrompts={isUpdatingPrompts}
                    />
                    )
                  })}
                </SortableContext>
              </DndContext>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Scene Review Modal */}
      {showSceneReviewModal && selectedSceneForReview !== null && (
        <SceneReviewModal
          isOpen={showSceneReviewModal}
          onClose={() => {
            setShowSceneReviewModal(false)
            setSelectedSceneForReview(null)
          }}
          sceneNumber={selectedSceneForReview + 1}
          sceneReview={transformScoreToReview(scenes[selectedSceneForReview]?.scoreAnalysis) || null}
          onRegenerate={() => {
            if (onGenerateSceneScore) {
              onGenerateSceneScore(selectedSceneForReview)
            }
          }}
          isGenerating={generatingScoreFor === selectedSceneForReview}
        />
      )}

      {/* Image Edit Modal */}
      {editingImageData && (
        <ImageEditModal
          open={imageEditModalOpen}
          onOpenChange={(open) => {
            setImageEditModalOpen(open)
            if (!open) setEditingImageData(null)
          }}
          imageUrl={editingImageData.url}
          imageType="scene"
          aspectRatio={projectAspectRatio}
          title={editingImageData.segmentId ? 'Edit Frame' : undefined}
          objectReferences={
            editingImageData.segmentId
              ? objectReferences
                  ?.filter((ref) => ref.imageUrl)
                  .map((ref) => ({
                    id: ref.id,
                    name: ref.name,
                    imageUrl: ref.imageUrl!,
                    description: ref.description,
                  }))
              : undefined
          }
          characterReferences={(() => {
            if (!editingImageData.segmentId || editingImageData.sceneIdx === undefined) {
              return undefined
            }
            const scene = scenes[editingImageData.sceneIdx]
            if (!scene) return undefined
            const sceneId =
              scene.sceneId || scene.id || `scene-${editingImageData.sceneIdx}`
            const prod = sceneProductionData[sceneId]
            const segment = prod?.segments?.find(
              (s) => s.segmentId === editingImageData.segmentId
            )
            return resolveSegmentEditCharacterReferences({
              segment,
              scene,
              sceneIndex: editingImageData.sceneIdx,
              characters,
            })
          })()}
          onSave={(newImageUrl) => {
            // Check if this is a frame edit or scene image edit
            if (editingImageData.segmentId && editingImageData.sceneId && editingImageData.frameType) {
              // Frame edit - call onEditFrame callback which persists to production data
              onEditFrame?.(
                editingImageData.sceneId,
                editingImageData.segmentId,
                editingImageData.frameType,
                newImageUrl
              )
            } else {
              // Scene image edit - update scene directly
              const updatedScenes = [...scenes]
              updatedScenes[editingImageData.sceneIdx] = {
                ...updatedScenes[editingImageData.sceneIdx],
                imageUrl: newImageUrl
              }
              onScriptChange({
                ...script,
                script: {
                  ...script.script,
                  scenes: updatedScenes
                }
              })
            }
            setImageEditModalOpen(false)
            setEditingImageData(null)
          }}
        />
      )}

      {/* Scene Prompt Builder Modal */}
      {sceneBuilderIdx !== null && (
        <ScenePromptBuilder
          projectId={projectId}
          defaultArtStyle={promptComposition.artStyleAnchor}
          open={sceneBuilderOpen}
          onClose={() => {
            setSceneBuilderOpen(false)
            setSceneBuilderIdx(null)
          }}
          scene={scenes[sceneBuilderIdx]}
          availableCharacters={characters
            .filter(c => c.type !== 'narrator' && c.type !== 'description')
            .map(c => ({
            name: c.name,
            description: c.description,
            referenceImage: c.referenceImage,  // Pass Blob URL for Imagen API
            appearanceDescription: c.appearanceDescription,  // Pass appearance description
            ethnicity: c.ethnicity,
            subject: c.subject,
            type: c.type,  // Pass type for narrator filtering in CharacterSelectionSection
            wardrobes: c.wardrobes  // Pass wardrobes for costume selection in dialog
          }))}
          sceneReferences={sceneReferences}
          objectReferences={objectReferences}
          locationReferences={locationReferences}
          sceneIndex={sceneBuilderIdx}
          onGenerateImage={async (selectedCharacters) => {
            // Start generation (this sets generatingImageForScene)
            if (onGenerateSceneImage) {
              await onGenerateSceneImage(sceneBuilderIdx, selectedCharacters)
            }
            // Close modal after generation completes
            setSceneBuilderOpen(false)
            setSceneBuilderIdx(null)
          }}
          isGenerating={generatingImageForScene === sceneBuilderIdx}
        />
      )}

      {/* Scene Prompt Drawer (New Editor with AI Assist) */}
      {sceneDrawerIdx !== null && projectId && (
        <ScenePromptDrawer
          open={sceneDrawerOpen}
          onClose={() => {
            setSceneDrawerOpen(false)
            setSceneDrawerIdx(null)
          }}
          scene={scenes[sceneDrawerIdx]}
          characters={characters}
          visualStyle={visualStyle || 'Cinematic'}
          projectId={projectId}
          onSceneImageGenerated={(imageUrl, sceneNumber) => {
            // Trigger refresh - the parent component should listen for scene-updated event
            window.dispatchEvent(new CustomEvent('scene-updated', {
              detail: { sceneNumber, imageUrl }
            }))
          }}
        />
      )}
      
      {/* Export Dialog */}
      <ExportDialog
        open={exportDialogOpen}
        onOpenChange={setExportDialogOpen}
        onExportScript={() => setReportPreviewOpen(true)}
        onExportStoryboard={() => setStoryboardPreviewOpen(true)}
        onExportSceneDirection={() => setSceneDirectionPreviewOpen(true)}
      />
      
      {/* Translation Import Modal */}
      <Dialog open={translationImportOpen} onOpenChange={setTranslationImportOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Languages className="w-5 h-5 text-blue-400" />
              {tStudio('importTranslationTitle', {
                language: SUPPORTED_LANGUAGES.find(l => l.code === selectedLanguage)?.name ?? selectedLanguage,
              })}
            </DialogTitle>
            <DialogDescription>
              {tStudio('importTranslationDescription')}
              <code className="block mt-2 p-2 bg-slate-800 rounded text-xs">
                {tStudio('importTranslationFormat')}
              </code>
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 min-h-0 my-4">
            <textarea
              className="w-full h-64 p-3 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-200 placeholder-slate-500 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder={tStudio('importTranslationPlaceholder')}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setTranslationImportOpen(false)
                setImportText('')
              }}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button
              onClick={handleImportDialogue}
              disabled={!importText.trim()}
              className="bg-blue-600 hover:bg-blue-700"
            >
              <Upload className="w-4 h-4 mr-2" />
              {tStudio('importTranslation')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      
      {/* Production Script Preview & Export Modal + Report Preview Modals */}
      {script && (
        <>
          <ProductionScriptExportDialog
            open={reportPreviewOpen}
            onOpenChange={setReportPreviewOpen}
            title={projectTitle || script.title || 'Untitled Script'}
            logline={projectLogline || script.logline}
            scenes={scenes}
            characters={characters}
            blueprintBeats={blueprintBeats}
            metadata={projectMetadata}
          />
          <ReportPreviewModal
            type={ReportType.STORYBOARD}
            data={{
              title: script.title || 'Untitled Script',
              frames: scenes.flatMap((scene: any, idx: number) =>
                flattenSceneToStoryboardFrames(scene, idx + 1).map((f) => ({
                  sceneNumber: f.sceneNumber,
                  frameType: f.frameType,
                  dialogueIndex: f.dialogueIndex,
                  imageUrl: f.imageUrl,
                  visualDescription: f.visualDescription,
                  shotType: f.shotType,
                  cameraAngle: f.cameraAngle,
                  lighting: f.lighting,
                  duration: f.duration,
                  character: f.character,
                  line: f.line,
                }))
              ),
            } as StoryboardData}
            projectName={script.title || 'Untitled Script'}
            open={storyboardPreviewOpen}
            onOpenChange={setStoryboardPreviewOpen}
          />
          <ReportPreviewModal
            type={ReportType.SCENE_DIRECTION}
            data={{
              title: script.title || 'Untitled Script',
              scenes: scenes.map((scene: any, idx: number) => ({
                sceneNumber: idx + 1,
                heading: scene.heading,
                visualDescription: scene.visualDescription || scene.action || scene.summary,
                shotType: scene.shotType,
                cameraAngle: scene.cameraAngle,
                lighting: scene.lighting,
                mood: scene.mood,
                duration: scene.duration,
                sceneDirection: scene.sceneDirection
              }))
            } as SceneDirectionData}
            projectName={script.title || 'Untitled Script'}
            open={sceneDirectionPreviewOpen}
            onOpenChange={setSceneDirectionPreviewOpen}
          />
        </>
      )}
      
      {/* Hidden audio player for individual audio files */}
      <audio
        ref={individualAudioRef}
        onEnded={() => setPlayingAudio(null)}
        onError={(e) => {
          // Handle audio loading errors (404s, etc.)
          const target = e.currentTarget
          if (target.src && playingAudio) {
            console.error('[ScriptPanel] Audio load error:', target.src)
            const ctx = playingAudioContextRef.current
            if (ctx && ctx.url === playingAudio && onCleanupStaleAudioUrl) {
              onCleanupStaleAudioUrl(ctx.sceneId, playingAudio)
            }
            setPlayingAudio(null)
            playingAudioContextRef.current = null
            // Don't show toast here - handlePlayAudio.catch will handle it
          }
        }}
        className="hidden"
      />

      {/* Production Budget Manager Modal */}
      <Dialog open={costCalculatorOpen} onOpenChange={setCostCalculatorOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto bg-gray-900 border-gray-700">
          <DialogHeader>
            <DialogTitle className="text-white flex items-center gap-2">
              <Calculator className="w-5 h-5 text-sf-primary" />
              {tStudio('budgetTitle', {
                title: script?.title || tStudio('untitledProject'),
              })}
            </DialogTitle>
            <DialogDescription className="text-gray-400 text-sm">
              {tStudio('budgetDescription')}
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4">
            <ProductionBudgetManager
              projectId={projectId}
              projectTitle={script?.title}
              script={script}
              metadata={budgetMetadata}
              sceneProductionData={sceneProductionData as Record<string, unknown>}
              currentBalance={userCredits?.total_credits ?? 0}
              initialSection={initialBudgetSection}
              activeSceneId={liveBudgetTelemetry?.activeSceneLine?.sceneId}
              initialByokExcludeMedia={Boolean(
                hasBYOK ||
                  (budgetMetadata?.creditsBudgetParams as { byokExcludeMedia?: boolean } | undefined)
                    ?.byokExcludeMedia
              )}
              hasByokKeys={hasBYOK}
              onSetBudget={async (budget, budgetParams) => {
                if (!projectId) return
                try {
                  await saveProjectBudget(budget, budgetParams)
                  setCostCalculatorOpen(false)
                  toast.success('Budget saved successfully')
                } catch (error) {
                  console.error('Failed to set budget:', error)
                  toast.error('Failed to save budget')
                }
              }}
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
    </>
  )
}

interface SceneCardProps {
  scene: any
  sceneNumber: number
  isSelected: boolean
  onClick: () => void
  projectTitle?: string
  projectLogline?: string
  visualStyle?: string
  projectAspectRatio?: BlueprintAspectRatio
  onExpand?: (sceneNumber: number) => Promise<void>
  isExpanding?: boolean
  audioEnabled?: boolean
  sceneIdx: number
  onGenerateImage?: (sceneIdx: number) => Promise<void>
  isGeneratingImage?: boolean
  onOpenPromptBuilder?: (sceneIdx: number) => void
  onOpenPromptDrawer?: (sceneIdx: number) => void
  scenePrompt?: string
  onPromptChange?: (sceneIdx: number, prompt: string) => void
  validationWarning?: string
  validationInfo?: {
    passed: boolean
    confidence: number
    message?: string
    warning?: string
    dismissed?: boolean
  }
  isWarningExpanded?: boolean
  onToggleWarningExpanded?: () => void
  onDismissValidationWarning?: () => void
  // Audio functions - inline play
  parseScriptForAudio?: (action: string) => Array<{type: 'text' | 'sfx' | 'music', content: string}>
  generateAndPlaySFX?: (description: string) => Promise<void>
  generateAndPlayMusic?: (description: string, duration?: number) => Promise<void>
  // Individual audio playback
  onPlayAudio?: (audioUrl: string, label: string, sceneId?: string) => void
  /** Open Screening Room on this scene. `beats` is Video; `animatic` is Pre-Vis. */
  onOpenScreeningRoom?: (sceneIndex: number, mode: 'animatic' | 'beats') => void
  onGenerateSceneAudio?: (sceneIdx: number, audioType: 'narration' | 'dialogue', characterName?: string, dialogueIndex?: number, language?: string) => void
  onGenerateLanguageStream?: (language: string) => void | Promise<void>
  isGeneratingAudio?: boolean
  selectedLanguage?: string
  onLanguageChange?: (lang: string) => void
  playingAudio?: string | null
  generatingDialogue?: {sceneIdx: number, character: string, dialogueIndex?: number} | null
  setGeneratingDialogue?: (state: {sceneIdx: number, character: string, dialogueIndex?: number} | null) => void
  dragHandleProps?: any
  onAddScene?: (afterIndex?: number) => void
  onDeleteScene?: (sceneIndex: number) => void
  onEditScene?: (sceneIndex: number) => void
  onEditSceneWithRecommendations?: (
    sceneIndex: number,
    recommendations: string[],
    options?: { revisionDepth?: 'light' | 'moderate' | 'deep'; recSource?: 'audience' | 'polish' }
  ) => void
  onPolishScene?: (sceneIndex: number) => void | Promise<void>
  polishingSceneIndex?: number | null
  onTogglePolishRecommendation?: (sceneIndex: number, recId: string, applied: boolean) => void
  onUpdateSceneAudio?: (sceneIndex: number) => Promise<void>
  // NEW: Delete specific audio from scene
  onDeleteSceneAudio?: (sceneIndex: number, audioType: 'description' | 'narration' | 'dialogue' | 'music' | 'sfx', dialogueIndex?: number, sfxIndex?: number, silent?: boolean) => void
  uploadAudio?: (
    sceneIdx: number,
    type: 'description' | 'narration' | 'dialogue' | 'sfx' | 'music',
    sfxIdx?: number,
    dialogueIdx?: number,
    characterName?: string,
    musicCueId?: string
  ) => void
  // NEW: Enhance scene context with AI-generated beat, character arc, and thematic context
  onEnhanceSceneContext?: (sceneIndex: number) => Promise<void>
  // NEW: Audio start time offset controls
  onUpdateAudioStartTime?: (sceneIndex: number, audioType: 'description' | 'narration' | 'dialogue', startTime: number, dialogueIndex?: number) => void
  // NEW: Scene score generation props
  onGenerateSceneScore?: (sceneIndex: number) => void
  generatingScoreFor?: number | null
  getScoreColorClass?: (score: number) => string
  // NEW: Scene review modal props
  onOpenSceneReview?: (sceneIdx: number) => void
  // NEW: Music and SFX generation props
  generatingMusic?: number | null
  setGeneratingMusic?: (state: number | null) => void
  // Functions for generating and saving audio
  generateMusic?: (sceneIdx: number, durationSeconds?: number) => Promise<boolean>
  /** Score one music cue, saving the track onto that cue. */
  generateMusicCue?: (
    sceneIdx: number,
    cueId: string,
    brief?: { description?: string }
  ) => Promise<void>
  /** Score every cue in the scene that has no track yet. */
  generateAllMusicCues?: (sceneIdx: number) => Promise<void>
  generatingMusicCue?: { sceneIdx: number; cueId: string } | null
  generatingAllCuesFor?: number | null
  /** Persist a generated SFX URL through the project PATCH path. */
  onAudioSlotSaved?: (payload: AudioSlotSavedPayload) => void
  onSaveSfxAudio?: (
    sceneIdx: number,
    audioType: 'sfx' | 'music',
    audioUrl: string,
    sfxIdx?: number,
    sfxAttribution?: Record<string, unknown> | null,
    beatContext?: { beatId?: string; beatDescription: string }
  ) => Promise<void> | void
  // NEW: Scene direction generation props
  generatingDirectionFor?: number | null
  // NEW: Scene production props
  sceneProductionData?: SceneProductionData | null
  sceneProductionReferences?: SceneProductionReferences
  onInitializeSceneProduction?: (
    sceneId: string,
    options: { targetDuration: number; segments?: any[]; generationOptions?: Record<string, unknown> }
  ) => Promise<void>
  onSegmentPromptChange?: (sceneId: string, segmentId: string, prompt: string) => void
  onSegmentKeyframeChange?: (sceneId: string, segmentId: string, keyframeSettings: SegmentKeyframeSettings) => void
  onSegmentDialogueAssignmentChange?: (sceneId: string, segmentId: string, dialogueLineIds: string[]) => void
  onSegmentGenerate?: (sceneId: string, segmentId: string, mode: 'T2V' | 'I2V' | 'T2I' | 'UPLOAD', options?: { startFrameUrl?: string; prompt?: string; negativePrompt?: string; duration?: number; aspectRatio?: '16:9' | '9:16'; resolution?: '720p' | '1080p' }) => Promise<void>
  onSegmentUpload?: (
    sceneId: string,
    segmentId: string,
    file: File,
    options?: import('@/components/vision/scene-production/types').SegmentUploadOptions
  ) => Promise<void>
  /** Update segment animatic settings for Screening Room (duration) */
  onSegmentAnimaticSettingsChange?: (sceneId: string, segmentId: string, settings: { imageDuration?: number }) => void
  /** Persist rendered scene URL to database */
  onRenderedSceneUrlChange?: (sceneId: string, url: string | null) => void
  onProductionDataChange?: (sceneId: string, data: SceneProductionData) => void
  onResetSegments?: (sceneId: string) => void
  onAddSegment?: (sceneId: string, afterSegmentId: string | null, duration: number) => void
  onAddFullSegment?: (sceneId: string, segment: any) => void
  onDeleteSegment?: (sceneId: string, segmentId: string) => void
  onSegmentResize?: (sceneId: string, segmentId: string, changes: { startTime?: number; duration?: number }) => void
  /** Apply intelligent auto-alignment of keyframes to audio anchors */
  onApplyIntelligentAlignment?: (sceneId: string, language?: string) => void
  onReorderSegments?: (sceneId: string, oldIndex: number, newIndex: number) => void
  onAudioClipChange?: (sceneIdOrIndex: string | number, trackType: string, clipId: string, changes: { startTime?: number; duration?: number }) => void
  onCleanupStaleAudioUrl?: (sceneId: string, staleUrl: string) => void
  onAddEstablishingShot?: (sceneId: string, style: 'scale-switch' | 'living-painting' | 'b-roll-cutaway') => void
  onEstablishingShotStyleChange?: (sceneId: string, segmentId: string, style: 'scale-switch' | 'living-painting' | 'b-roll-cutaway') => void
  // Backdrop video generation - inserts new segment with video before specified segment
  onBackdropVideoGenerated?: (sceneId: string, beforeSegmentIndex: number, result: {
    videoUrl: string
    prompt: string
    backdropMode: string
    duration: number
  }) => void
  // Frame Anchoring: Generate end frame for improved video quality
  onGenerateEndFrame?: (sceneId: string, segmentId: string, startFrameUrl: string, segmentPrompt: string) => Promise<string | null>
  // Frame Anchoring: Update segment's end frame URL
  onEndFrameGenerated?: (sceneId: string, segmentId: string, endFrameUrl: string) => void
  // Characters for backdrop video modal and wardrobe selection
  characters?: Array<{ 
    id: string
    name: string
    description?: string
    appearance?: string
    wardrobes?: Array<{
      id: string
      name: string
      description: string
      accessories?: string
      previewImageUrl?: string
      isDefault: boolean
      createdAt: string
    }>
  }>
  // Take management
  onSelectTake?: (sceneId: string, segmentId: string, takeId: string, assetUrl: string) => void
  onDeleteTake?: (sceneId: string, segmentId: string, takeId: string) => void
  sceneAudioTracks?: {
    narration?: { url?: string; startTime: number; duration: number }
    dialogue?: Array<{ url?: string; startTime: number; duration: number; character?: string }>
    sfx?: Array<{ url?: string; startTime: number; duration: number; description?: string }>
    music?: { url?: string; startTime: number; duration: number }
  }
  domId?: string
  isRecentlyUpdated?: boolean
  isFocused?: boolean
  onToggleAudienceRecommendation?: (sceneIndex: number, recId: string, applied: boolean) => void
  isBookmarked?: boolean
  onBookmarkToggle?: () => void
  bookmarkSaving?: boolean
  projectId?: string
  onUploadKeyframe?: (sceneIdx: number, file: File) => Promise<void>
  // Single-scene-open control
  isWorkflowOpen?: boolean
  onWorkflowOpenChange?: (isOpen: boolean) => void
  // Reference library
  onAddToReferenceLibrary?: (imageUrl: string, name: string, sceneNumber: number) => Promise<void>
  onSaveStudioLocation?: (loc: { name: string; imageUrl: string; description?: string }) => Promise<void> | void
  // Image editing
  onEditImage?: (url: string, sceneIdx: number) => void
  // Scene navigation
  totalScenes?: number
  onNavigateScene?: (sceneIdx: number) => void
  // Workflow completion overrides
  onMarkWorkflowComplete?: (sceneIdx: number, stepKey: string, isComplete: boolean) => void
  onDismissStaleWarning?: (sceneIdx: number, stepKey: string) => void
  onSyncPreVisToScript?: (sceneIdx: number) => void | Promise<void>
  // Keyframe State Machine - Frame step handlers
  onGenerateSegmentFrames?: (sceneId: string, segmentId: string, frameType: 'start' | 'end' | 'both', options?: { customPrompt?: string; negativePrompt?: string; usePreviousEndFrame?: boolean; stillGenerationMode?: 'standard' | 'creative'; stillPolicyMode?: 'safety' | 'creative' | 'standard'; fromDialog?: boolean; modelTier?: 'eco' | 'designer' | 'director' }) => Promise<{ startFrameUrl?: string; endFrameUrl?: string } | void>
  onEditFrame?: (sceneId: string, segmentId: string, frameType: 'start' | 'end', frameUrl: string) => void
  onOpenFrameEditModal?: (sceneId: string, sceneIdx: number, segmentId: string, frameType: 'start' | 'end', frameUrl: string) => void
  onUploadFrame?: (sceneId: string, segmentId: string, frameType: 'start' | 'end', file: File) => void
  generatingFrameForSegment?: string | null
  generatingFramePhase?: 'start' | 'end' | 'video' | null
  // Bookmark index for scene jump selector
  bookmarkedSceneIndex?: number
  // Collapsible UI state
  sceneNavigationCollapsed?: boolean
  setSceneNavigationCollapsed?: (collapsed: boolean) => void
  sceneTitleCollapsed?: boolean
  setSceneTitleCollapsed?: (collapsed: boolean) => void
  workflowFullscreen?: boolean
  setWorkflowFullscreen?: (fullscreen: boolean) => void
  sceneNavigationView?: 'list' | 'timeline'
  setSceneNavigationView?: (view: 'list' | 'timeline') => void
  showProductionProgress?: boolean
  onToggleProductionProgress?: () => void
  productionProgressAvailable?: boolean
  audienceScore?: number
  onShowReviews?: () => void
  isGeneratingReviews?: boolean
  onJumpToImpactScene?: (sceneIndex: number) => void
  audioTimelineCollapsed?: boolean
  setAudioTimelineCollapsed?: (collapsed: boolean) => void
  // Ken Burns toggle and script updates
  scenes?: any[]
  script?: any
  onScriptChange?: (
    script: any,
    options?: { trustIncomingAudio?: boolean; serverScriptUpdatedAt?: string }
  ) => void
  // Image edit modal access
  setEditingImageData?: (data: { url: string; sceneIdx: number; segmentId?: string; frameType?: 'start' | 'end'; sceneId?: string } | null) => void
  setImageEditModalOpen?: (open: boolean) => void
  // Visual references for SegmentBuilder
  sceneReferences?: Array<{ id: string; name: string; description?: string; imageUrl?: string }>
  objectReferences?: Array<{ id: string; name: string; description?: string; imageUrl?: string }>
  // Location references for environment consistency in keyframe generation
  locationReferences?: LocationReference[]
  /** Draw the references this scene needs, just in time, without leaving the card. */
  onExpressSceneReferences?: (
    sceneIndex: number,
    options?: { itemKeys?: string[] }
  ) => void | Promise<unknown>
  isExpressGeneratingReferences?: boolean
  onOpenReferenceLibrary?: (target?: ReferenceLibraryTab | ReferenceLibraryDeepLink) => void
  onAddDirectedLocationVersion?: (
    payload: DirectedLocationVersionInput & { locationId: string }
  ) => void | Promise<void>
  onUpdateRequirementInline?: (
    payload: JitRequirementUpdatePayload
  ) => void | Promise<void>
  onSyncContinuityCatalog?: (payload: {
    locationReferences?: LocationReference[]
    objectReferences?: VisualReference[]
    characters?: any[]
  }) => void | Promise<void>
  // Language playback offset for translated audio alignment
  getPlaybackOffsetForScene?: (sceneId: string, language: string) => number
  handlePlaybackOffsetChange?: (sceneId: string, sceneIdx: number, language: string, offset: number) => void
  getSuggestedOffsetForScene?: (scene: any) => number | undefined
  // Per-scene audience analysis props
  recommendationsOpen?: boolean
  onRecommendationsOpenChange?: (open: boolean) => void
  onAnalyzeScene?: (sceneIndex: number) => Promise<void>
  analyzingSceneIndex?: number | null
  // Audio timing resync - recalculates startTime for all audio clips after edits
  onResyncAudioTiming?: (sceneIndex: number, language: string) => Promise<void>
  resyncingAudioSceneIndex?: number | null
  onApproveStoryboard?: (sceneIndex: number) => void | Promise<void>
  approvingStoryboardFor?: number | null
  onReorderBeats?: (
    sceneIndex: number,
    fromBeatId: string,
    toBeatId: string
  ) => void | Promise<void>
  // Production readiness for workflow guards (voices assigned, etc.)
  productionReadiness?: ProductionReadiness
  onModerationReport?: (report: import('@/lib/moderation/moderationPipeline').ModerationReport) => void
  onAudioRunReport?: import('@/lib/audio/audioAgentRunReport').AudioAgentRunReporter
  onVideoRunReport?: import('@/lib/video/videoQueueRunReport').VideoQueueRunReporter
  onVideoRunCancelReady?: (cancel: () => void) => void
  /** Mixer cloud render was accepted; the page docks it and notifies on completion. */
  onSceneRenderQueued?: (info: import('@/lib/video/sceneRenderQueue').SceneRenderQueuedInfo) => void
  /** Locked art style + lookbook, so a direction edit composes what the agent does. */
  promptComposition?: { artStyleAnchor?: string; lookbook?: ProjectLookbook }
  onGenerateBeatFrame?: (sceneIdx: number, beatId: string) => Promise<void>
  onGenerateBeatStartFrame?: (sceneIdx: number, beatId: string) => Promise<void>
  onGenerateBeatEndFrame?: (sceneIdx: number, beatId: string) => Promise<void>
  onGenerateBeatFrames?: (sceneIdx: number, beatId: string) => Promise<void>
  onUsePrevEndFrameAsStart?: (sceneIdx: number, beatId: string) => Promise<void>
  onUsePrevClipEndFrameAsStart?: (
    sceneIdx: number,
    beatId: string,
    options?: { streamLanguage?: string }
  ) => Promise<string | null | void>
  onDeleteBeatStartFrame?: (sceneIdx: number, beatId: string) => Promise<void>
  onDeleteBeatEndFrame?: (sceneIdx: number, beatId: string) => Promise<void>
  onGenerateDialogueFrame?: (sceneIdx: number, dialogueIdx: number) => Promise<void>
  onUploadBeatFrame?: (sceneIdx: number, beatId: string, file: File, frameRole?: 'start' | 'action-start' | 'end') => void
  onUploadDialogueFrame?: (sceneIdx: number, dialogueIdx: number, file: File) => void
  onSaveEditedBeatFrame?: (sceneIdx: number, beatId: string, url: string, frameRole?: 'start' | 'action-start' | 'end') => void
  onRestoreStillVersion?: (
    sceneIdx: number,
    slot: import('@/lib/storyboard/types').StoryboardFrameSlot,
    versionId: string
  ) => void
  onSaveBeatKenBurns?: (sceneIdx: number, beatId: string, settings: import('@/lib/storyboard/kenBurnsFrame').BeatKenBurnsSettings) => void
  onSetScreeningPoster?: (sceneIdx: number, frameKey: string | null, imageUrl: string | null) => void
  onSaveEditedDialogueFrame?: (sceneIdx: number, dialogueIdx: number, url: string) => void
  onSaveEditedCustomFrame?: (sceneIdx: number, frameId: string, url: string) => void
  onSaveEditedStoryboardScene?: (sceneIdx: number, url: string) => void
  onDirectFrame?: (sceneIdx: number, slot: import('@/lib/storyboard/types').StoryboardFrameSlot) => void
  onDirectorFrame?: (sceneIdx: number, slot: import('@/lib/storyboard/types').StoryboardFrameSlot) => void
  /** Spinner key while Direct generates from the prompt builder (page-owned run). */
  generatingDirectSlotKey?: string | null
  onAddStoryboardFrame?: (sceneIdx: number) => void | Promise<void>
  onDeleteStoryboardFrame?: (sceneIdx: number, frameId: string) => void | Promise<void>
  onGenerateCustomFrame?: (sceneIdx: number, frameId: string) => Promise<void>
  onUploadCustomFrame?: (sceneIdx: number, frameId: string, file: File) => void
  onUploadStoryboardScene?: (sceneIdx: number, file: File) => void
  onExpressSceneGenerate?: (
    sceneIdx: number,
    language: string,
    options?: ExpressSceneConfirmOptions & { finalizeOnly?: boolean }
  ) => Promise<void>
  /** Session default for Frame Agent, Regen, and Direct Frame on this project. */
  frameGenerationQuality?: StoryboardQuality
  onFrameGenerationQualityChange?: (quality: StoryboardQuality) => void
  frameGenerationMode?: import('@/lib/generation/stillPolicy').StillGenerationMode
  onFrameGenerationModeChange?: (
    mode: import('@/lib/generation/stillPolicy').StillGenerationMode
  ) => void
  /** Session default for Video Agent and Take. Not persisted. */
  videoGenerationQuality?: VideoGenerationQuality
  onVideoGenerationQualityChange?: (quality: VideoGenerationQuality) => void
  videoGenerationMode?: VideoGenerationMode
  onVideoGenerationModeChange?: (mode: VideoGenerationMode) => void
  videoSourceMethod?: import('@/lib/video/videoGenerationPolicy').VideoSourceMethod
  onVideoSourceMethodChange?: (
    method: import('@/lib/video/videoGenerationPolicy').VideoSourceMethod
  ) => void
  expressStatus?: import('./SceneGallery').ExpressSceneStatusMap
  expressGateBlocked?: boolean
  onExpressGateBlocked?: () => void
  isExpressRunning?: boolean
  narrationVoice?: unknown
  pendingSpeakerAssign?: { sceneIdx: number; dialogueIndex: number } | null
  onPendingSpeakerAssignHandled?: () => void
  pendingSceneReferencesIndex?: number | null
  onPendingSceneReferencesHandled?: () => void
  pendingDirectShot?: DirectShotTarget | null
  onPendingDirectShotHandled?: () => void
  pendingWorkflowTab?: string | null
  onPendingWorkflowTabHandled?: () => void
  lastStorySceneIdx?: number | null
  onOpenDirectShot?: (request: DirectShotRequest) => void
  onOpenPromo?: () => void
  storedTranslations?: ProjectTranslations
  onSaveTranslations?: (langCode: string, translations: { [sceneIndex: number]: SceneTranslation }) => Promise<void>
  projectStreams?: ProjectStream[]
  isUpdatingPrompts?: boolean
}

async function downloadSceneAudioFile(
  e: React.MouseEvent,
  url: string,
  options: Omit<Parameters<typeof saveAudioFile>[0], 'url'>
) {
  e.stopPropagation()
  try {
    await saveAudioFile({ url, ...options })
  } catch (error) {
    console.error('[ScriptPanel] Audio download failed:', error)
    toast.error('Failed to save audio file')
  }
}

function SceneCard({
  scene,
  sceneNumber,
  isSelected,
  onClick,
  onExpand,
  isExpanding,
  audioEnabled,
  sceneIdx,
  onGenerateImage,
  isGeneratingImage,
  onOpenPromptBuilder,
  onOpenPromptDrawer,
  scenePrompt,
  onPromptChange,
  validationWarning,
  validationInfo,
  isWarningExpanded,
  onToggleWarningExpanded,
  onDismissValidationWarning,
  parseScriptForAudio,
  generateAndPlaySFX,
  generateAndPlayMusic,
  onPlayAudio,
  onOpenScreeningRoom,
  onGenerateSceneAudio,
  onGenerateLanguageStream,
  isGeneratingAudio,
  selectedLanguage = 'en',
  onLanguageChange,
  playingAudio,
  generatingDialogue,
  setGeneratingDialogue,
  dragHandleProps,
  onEditScene,
  onEditSceneWithRecommendations,
  onPolishScene,
  polishingSceneIndex = null,
  onTogglePolishRecommendation,
  onUpdateSceneAudio,
  onDeleteSceneAudio,
  onEnhanceSceneContext,
  onUpdateAudioStartTime,
  onGenerateSceneScore,
  generatingScoreFor,
  getScoreColorClass,
  onOpenSceneReview,
  generatingMusic,
  setGeneratingMusic,
  generateMusic,
  generateMusicCue,
  generateAllMusicCues,
  generatingMusicCue,
  generatingAllCuesFor,
  onSaveSfxAudio,
  onAudioSlotSaved,
  uploadAudio,
  generatingDirectionFor,
  sceneProductionData,
  sceneProductionReferences,
  onInitializeSceneProduction,
  onSegmentPromptChange,
  onSegmentKeyframeChange,
  onSegmentDialogueAssignmentChange,
  onSegmentGenerate,
  onSegmentUpload,
  onSegmentAnimaticSettingsChange,
  onRenderedSceneUrlChange,
  onProductionDataChange,
  onResetSegments,
  onAddSegment,
  onAddFullSegment,
  onDeleteSegment,
  onSegmentResize,
  onApplyIntelligentAlignment,
  onReorderSegments,
  onAudioClipChange,
  onCleanupStaleAudioUrl,
  onAddEstablishingShot,
  onEstablishingShotStyleChange,
  onBackdropVideoGenerated,
  onGenerateEndFrame,
  onEndFrameGenerated,
  characters = [],
  sceneAudioTracks,
  domId,
  isRecentlyUpdated = false,
  isFocused = false,
  onToggleAudienceRecommendation,
  isBookmarked = false,
  onBookmarkToggle,
  bookmarkSaving = false,
  projectId,
  onUploadKeyframe,
  isWorkflowOpen = false,
  onWorkflowOpenChange,
  onAddToReferenceLibrary,
  onSaveStudioLocation,
  onEditImage,
  totalScenes,
  onNavigateScene,
  onMarkWorkflowComplete,
  onDismissStaleWarning,
  onSyncPreVisToScript,
  onSelectTake,
  onDeleteTake,
  onGenerateSegmentFrames,
  onEditFrame,
  onOpenFrameEditModal,
  onUploadFrame,
  generatingFrameForSegment,
  generatingFramePhase,
  bookmarkedSceneIndex = -1,
  sceneNavigationCollapsed,
  setSceneNavigationCollapsed,
  sceneTitleCollapsed = false,
  setSceneTitleCollapsed,
  workflowFullscreen = false,
  setWorkflowFullscreen,
  sceneNavigationView = 'list',
  setSceneNavigationView,
  showProductionProgress = false,
  onToggleProductionProgress,
  productionProgressAvailable = false,
  audienceScore,
  onShowReviews,
  isGeneratingReviews = false,
  onJumpToImpactScene,
  audioTimelineCollapsed,
  setAudioTimelineCollapsed,
  scenes,
  script,
  onScriptChange,
  setEditingImageData,
  setImageEditModalOpen,
  sceneReferences = [],
  objectReferences = [],
  locationReferences = [],
  onExpressSceneReferences,
  isExpressGeneratingReferences = false,
  onOpenReferenceLibrary,
  onAddDirectedLocationVersion,
  onUpdateRequirementInline,
  onSyncContinuityCatalog,
  getPlaybackOffsetForScene,
  handlePlaybackOffsetChange,
  getSuggestedOffsetForScene,
  recommendationsOpen = false,
  onRecommendationsOpenChange,
  onAnalyzeScene,
  productionReadiness,
  analyzingSceneIndex,
  onResyncAudioTiming,
  resyncingAudioSceneIndex,
  onApproveStoryboard,
  approvingStoryboardFor = null,
  onReorderBeats,
  projectTitle = '',
  projectLogline = '',
  visualStyle,
  projectAspectRatio = '16:9',
  onModerationReport,
  onAudioRunReport,
  onVideoRunReport,
  onVideoRunCancelReady,
  onSceneRenderQueued,
  promptComposition,
  onGenerateBeatFrame,
  onGenerateBeatStartFrame,
  onGenerateBeatEndFrame,
  onGenerateBeatFrames,
  onUsePrevEndFrameAsStart,
  onUsePrevClipEndFrameAsStart,
  onDeleteBeatStartFrame,
  onDeleteBeatEndFrame,
  onGenerateDialogueFrame,
  onUploadBeatFrame,
  onUploadDialogueFrame,
  onSaveEditedBeatFrame,
  onRestoreStillVersion,
  onSaveBeatKenBurns,
  onSetScreeningPoster,
  onSaveEditedDialogueFrame,
  onSaveEditedCustomFrame,
  onSaveEditedStoryboardScene,
  onDirectFrame,
  onDirectorFrame,
  generatingDirectSlotKey = null,
  onAddStoryboardFrame,
  onDeleteStoryboardFrame,
  onGenerateCustomFrame,
  onUploadCustomFrame,
  onUploadStoryboardScene,
  onExpressSceneGenerate,
  frameGenerationQuality = 'draft',
  onFrameGenerationQualityChange,
  frameGenerationMode = 'standard',
  onFrameGenerationModeChange,
  videoGenerationQuality = 'draft',
  onVideoGenerationQualityChange,
  videoGenerationMode = 'standard',
  onVideoGenerationModeChange,
  videoSourceMethod = 'auto',
  onVideoSourceMethodChange,
  expressStatus,
  expressGateBlocked = false,
  onExpressGateBlocked,
  isExpressRunning = false,
  narrationVoice,
  pendingSpeakerAssign = null,
  onPendingSpeakerAssignHandled,
  pendingSceneReferencesIndex = null,
  onPendingSceneReferencesHandled,
  pendingDirectShot = null,
  onPendingDirectShotHandled,
  pendingWorkflowTab = null,
  onPendingWorkflowTabHandled,
  lastStorySceneIdx = null,
  onOpenDirectShot,
  onOpenPromo,
  storedTranslations,
  onSaveTranslations,
  projectStreams = [],
  isUpdatingPrompts = false,
}: SceneCardProps) {
  const tStudio = useTranslations('production.studio')
  const tCommon = useTranslations('common')
  const isOutline = !scene.isExpanded && scene.summary
  const handlePolishClick = async () => {
    if (!onPolishScene) return
    try {
      await onPolishScene(sceneIdx)
      onRecommendationsOpenChange?.(true)
    } catch {
      // Page handler toasts the failure.
    }
  }
  const cardRef = useRef<HTMLDivElement>(null)
  const timelineStripRef = useRef<HTMLDivElement>(null)
  const workflowWindowRef = useRef<HTMLDivElement>(null)
  const navigationTimeline = useMemo(
    () => buildSceneNavigationTimeline(Array.isArray(scenes) ? scenes : []),
    [scenes]
  )
  const navigationMark: SceneNavigationMark | undefined = navigationTimeline.marks[sceneIdx]
  const sceneDurationSeconds = navigationMark?.durationSeconds ?? sceneNavigationDurationSeconds(scene)
  const timelineStartSeconds = navigationMark?.startSeconds ?? 0
  const timelineEndSeconds = navigationMark?.endSeconds ?? sceneDurationSeconds
  const scriptTotalSeconds = navigationTimeline.totalSeconds
  const [activeWorkflowTab, setActiveWorkflowTab] = useState<WorkflowStep | null>(
    scene.workflowCompletions?.['callAction'] ? 'callAction' : 'dialogueAction'
  )
  const [copilotPanelOpen, setCopilotPanelOpen] = useState(false)
  const [directionBuilderOpen, setDirectionBuilderOpen] = useState(false)
  const [selectedSegmentIndex, setSelectedSegmentIndex] = useState<number | null>(null)
  
  // Beat selection and dialog states
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null)
  const [editSegmentDialogOpen, setEditSegmentDialogOpen] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [resetSegmentsDialogOpen, setResetSegmentsDialogOpen] = useState(false)
  const [isResettingSegments, setIsResettingSegments] = useState(false)
  
  
  // Add Beat dialog state
  const [addSegmentDialogOpen, setAddSegmentDialogOpen] = useState(false)

  useEffect(() => {
    if (!pendingSpeakerAssign || pendingSpeakerAssign.sceneIdx !== sceneIdx) return
    const key = `${pendingSpeakerAssign.sceneIdx}:${pendingSpeakerAssign.dialogueIndex}`
    const el = cardRef.current?.querySelector(
      `select[data-speaker-assign="${key}"]`
    ) as HTMLSelectElement | null
    if (el) {
      el.focus()
      try {
        el.showPicker?.()
      } catch {
        // showPicker may be unavailable; focus is enough
      }
    }
    onPendingSpeakerAssignHandled?.()
  }, [pendingSpeakerAssign, sceneIdx, onPendingSpeakerAssignHandled])

  type ProductionWorkflowTab = SceneWorkflowTabId
  const [activeSceneTab, setActiveSceneTab] = useState<ProductionWorkflowTab>('direction')
  const [lastTabByMacroStage, setLastTabByMacroStage] = useState<
    Partial<Record<SceneMacroStageId, ProductionWorkflowTab>>
  >({})
  const activeMacroStage: SceneMacroStageId = getMacroStageForTab(activeSceneTab)
  useEffect(() => {
    setLastTabByMacroStage((prev) =>
      prev[activeMacroStage] === activeSceneTab
        ? prev
        : { ...prev, [activeMacroStage]: activeSceneTab }
    )
  }, [activeMacroStage, activeSceneTab])
  const handleSelectMacroStage = (stageId: SceneMacroStageId) => {
    const nextTab = resolveTabForMacroStage(stageId, lastTabByMacroStage)
    setActiveSceneTab(nextTab)
  }
  const sceneToolbarControl =
    'h-8 px-2.5 text-xs rounded-md inline-flex items-center gap-1.5 transition-colors disabled:opacity-50'
  const sceneTabTriggerClass =
    'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 py-0 text-xs font-medium text-slate-400 hover:text-white data-[state=active]:bg-indigo-600/85 data-[state=active]:font-semibold data-[state=active]:text-white'

  const sceneBeatsForTabs = useMemo(() => getSceneBeats(scene), [scene])
  const [directBeatId, setDirectBeatId] = useState<string | null>(null)
  const [directBeatSafety, setDirectBeatSafety] = useState(false)
  const [directBeatInstruction, setDirectBeatInstruction] = useState<string>('')
  const [directBeatPatch, setDirectBeatPatch] = useState<StillDirectorPatch | null>(null)
  const [selectedBeatId, setSelectedBeatId] = useState<string | null>(
    () => getSceneBeats(scene)[0]?.beatId ?? null
  )
  useEffect(() => {
    setSelectedBeatId((current) => {
      if (current && sceneBeatsForTabs.some((beat) => beat.beatId === current)) return current
      return sceneBeatsForTabs[0]?.beatId ?? null
    })
  }, [scene.id, scene.sceneId, sceneIdx, sceneBeatsForTabs])
  useEffect(() => {
    if (!pendingDirectShot || pendingDirectShot.sceneIndex !== sceneIdx) return
    if (!sceneBeatsForTabs.some((beat) => beat.beatId === pendingDirectShot.beatId)) return
    setActiveSceneTab('direction')
    setSelectedBeatId(pendingDirectShot.beatId)
    if (pendingDirectShot.openDialog !== false) {
      setDirectBeatInstruction('')
      setDirectBeatPatch(null)
      setDirectBeatSafety(pendingDirectShot.safety === true)
      setDirectBeatId(pendingDirectShot.beatId)
    }
    onPendingDirectShotHandled?.()
  }, [pendingDirectShot, sceneIdx, sceneBeatsForTabs, onPendingDirectShotHandled])

  useEffect(() => {
    if (!pendingWorkflowTab) return
    const validTabs: ProductionWorkflowTab[] = [
      'direction',
      'beats',
      'narration',
      'music',
      'references',
      'previs',
      'video',
      'review',
      'mixer',
      'streams',
    ]
    if (validTabs.includes(pendingWorkflowTab as ProductionWorkflowTab)) {
      setActiveSceneTab(pendingWorkflowTab as ProductionWorkflowTab)
    }
    onPendingWorkflowTabHandled?.()
  }, [pendingWorkflowTab, sceneIdx, onPendingWorkflowTabHandled])
  const [lockingSceneDirection, setLockingSceneDirection] = useState(false)
  const [syncingSceneReferences, setSyncingSceneReferences] = useState(false)
  const shotDirectionRunning = false
  const excludedBeatCount = useMemo(
    () => sceneBeatsForTabs.filter((beat) => beat.excluded === true).length,
    [sceneBeatsForTabs]
  )
  const frameSlotsForTabs = useMemo(() => enumerateStoryboardFrameSlots(scene), [scene])
  const preVisFrameStats = useMemo(() => countStoryboardFrameStats(scene), [scene])
  const sceneMusicCues = useMemo<SceneMusicCue[]>(
    () => parsePersistedMusicCues(scene.sceneMusicCues, sceneBeatsForTabs),
    [scene.sceneMusicCues, sceneBeatsForTabs]
  )
  const musicCueByBeatId = useMemo(() => {
    const map = new Map<string, SceneMusicCue>()
    sceneBeatsForTabs.forEach((beat, index) => {
      const cue = resolveBeatMusicCue(sceneMusicCues, index)
      if (cue) map.set(beat.beatId, cue)
    })
    return map
  }, [sceneBeatsForTabs, sceneMusicCues])

  const [beatListFilters, setBeatListFilters] = useState<BeatListFilterState>(DEFAULT_BEAT_LIST_FILTERS)
  const beatFacts = useMemo(() => {
    const sceneSfxList = Array.isArray(scene.sfx) ? scene.sfx : []
    const sfxCountByBeatId = new Map<string, number>()
    sceneSfxList.forEach((raw: unknown) => {
      const entry =
        typeof raw === 'string'
          ? { description: raw.trim() }
          : (raw as { description?: string; sourceBeatId?: string })
      const description = String(entry?.description ?? (typeof raw === 'string' ? raw : '')).trim()
      const beatId = typeof entry?.sourceBeatId === 'string' ? entry.sourceBeatId : ''
      if (!description || !beatId) return
      sfxCountByBeatId.set(beatId, (sfxCountByBeatId.get(beatId) ?? 0) + 1)
    })
    const inlineSfxCount = (actionText?: string) => {
      if (!actionText?.trim()) return 0
      return actionText
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => /^SFX:/i.test(line) && line.replace(/^SFX:\s*/i, '').trim()).length
    }
    const dialogueLines = Array.isArray(scene.dialogue) ? scene.dialogue : []
    let spokenBeatCursor = 0
    return sceneBeatsForTabs.map((beat): BeatListFacts => {
      if (beat.kind === 'action') {
        const linked = sfxCountByBeatId.get(beat.beatId) ?? 0
        const inline = linked === 0 && sceneSfxList.length === 0 ? inlineSfxCount(beat.actionDescription) : 0
        let sfxAudioUrl: string | undefined
        try {
          sfxAudioUrl = readBeatSfxAudio(scene, resolveBeatSfxSlot(scene, beat))
        } catch {
          sfxAudioUrl = undefined
        }
        const hasAudio = !!sfxAudioUrl
        const sfxEnabledForScene = Boolean((scene as Record<string, any>)?.sfxEnabled)
        return {
          beatId: beat.beatId,
          kind: 'action',
          excluded: beat.excluded === true,
          hasAudio,
          promptChanged: actionBeatSfxIsStale(scene, beat, hasAudio),
          needsSpeaker: false,
          tracksSfx: (sfxEnabledForScene && (linked > 0 || inline > 0)) || hasAudio,
        }
      }
      let dialogueIndex = spokenBeatCursor
      if (beat.lineId?.trim()) {
        const byLineId = dialogueLines.findIndex(
          (entry: { lineId?: string }) => entry?.lineId === beat.lineId
        )
        if (byLineId >= 0) dialogueIndex = byLineId
      }
      spokenBeatCursor = Math.max(spokenBeatCursor + 1, dialogueIndex + 1)
      const rawLine = dialogueLines[dialogueIndex]
      const castFallback = beat.beatDirection?.castInFrame?.find(
        (name: unknown) => typeof name === 'string' && name.trim().length > 0
      )?.trim()
      const resolvedKind = rawLine?.kind || beat.kind
      const resolvedCharacterId =
        (typeof rawLine?.characterId === 'string' && rawLine.characterId.trim()) ||
        (typeof beat.characterId === 'string' && beat.characterId.trim()) ||
        (resolvedKind === 'narration' ? 'narrator' : undefined)
      const resolvedCharacter =
        (typeof rawLine?.character === 'string' && rawLine.character.trim()) ||
        (typeof beat.character === 'string' && beat.character.trim()) ||
        (resolvedKind === 'narration' ? 'NARRATOR' : '') ||
        castFallback ||
        ''
      const line = {
        ...(rawLine ?? {}),
        character: resolvedCharacter,
        line: rawLine?.line ?? rawLine?.text ?? beat.line,
        lineId: rawLine?.lineId || beat.lineId,
        kind: resolvedKind,
        characterId: resolvedCharacterId,
        voiceDirection:
          beat.voiceDirection?.trim() ||
          (typeof rawLine?.voiceDirection === 'string' && rawLine.voiceDirection.trim()) ||
          undefined,
      }
      const audioEntry = findDialogueAudioForLine(scene, {
        language: selectedLanguage,
        lineId: line.lineId,
        dialogueIndex,
        character: line.character,
      })
      const narrationFallbackUrl =
        beat.kind === 'narration'
          ? selectedLanguage === 'en'
            ? scene.narrationAudio?.en?.url || scene.narrationAudioUrl
            : scene.narrationAudio?.[selectedLanguage]?.url
          : undefined
      const hasAudio = !!(
        audioEntry?.audioUrl ||
        audioEntry?.url ||
        narrationFallbackUrl ||
        (selectedLanguage === 'en' ? beat.audioUrl : undefined)
      )
      const kind = beat.kind === 'narration' ? 'narration' : 'dialogue'
      return {
        beatId: beat.beatId,
        kind,
        character: String(line.character ?? beat.character ?? '').trim() || undefined,
        excluded: beat.excluded === true,
        hasAudio,
        promptChanged:
          hasAudio &&
          isBeatAudioStale({
            hasAudio: true,
            sourceFingerprint: audioEntry?.sourceFingerprint,
            audioStale: audioEntry?.audioStale,
            currentFingerprint: audioSourceFingerprintForSpoken({
              kind,
              character: line.character ?? beat.character,
              line: line.line ?? beat.line,
              voiceDirection: line.voiceDirection ?? beat.voiceDirection,
            }),
          }),
        needsSpeaker: dialogueSpeakerNeedsAssignment({
          characters: characters as any[],
          characterId: line.characterId ?? beat.characterId,
          characterName: line.character ?? beat.character,
          kind: line.kind ?? beat.kind,
          narrationVoice,
        }),
        tracksSfx: false,
      }
    })
  }, [scene, sceneBeatsForTabs, selectedLanguage, characters, narrationVoice])
  const beatFactsById = useMemo(
    () => new Map(beatFacts.map((facts) => [facts.beatId, facts])),
    [beatFacts]
  )
  const audioTabStats = useMemo(() => {
    const activeFacts = beatFacts.filter(
      (f) => !f.excluded && (f.kind !== 'action' || f.tracksSfx || f.hasAudio)
    )
    const ready = activeFacts.filter((f) => f.hasAudio).length
    return {
      ready,
      total: activeFacts.length,
    }
  }, [beatFacts])
  const [localAddedLanguages, setLocalAddedLanguages] = useState<string[]>([])
  const addedSceneLanguages = useMemo(() => {
    const codes = new Set<string>(['en'])
    const collectFromScene = (s: any) => {
      if (!s || typeof s !== 'object') return
      if (s.dialogueAudio && !Array.isArray(s.dialogueAudio) && typeof s.dialogueAudio === 'object') {
        Object.keys(s.dialogueAudio).forEach((k) => codes.add(k))
      }
      if (s.narrationAudio && typeof s.narrationAudio === 'object') {
        Object.keys(s.narrationAudio).forEach((k) => codes.add(k))
      }
      if (s.descriptionAudio && typeof s.descriptionAudio === 'object') {
        Object.keys(s.descriptionAudio).forEach((k) => codes.add(k))
      }
      if (Array.isArray(s.campaignLanguages)) {
        s.campaignLanguages.forEach((k: unknown) => {
          if (typeof k === 'string' && k.trim()) codes.add(k.trim())
        })
      }
      if (Array.isArray(s.addedLanguages)) {
        s.addedLanguages.forEach((k: unknown) => {
          if (typeof k === 'string' && k.trim()) codes.add(k.trim())
        })
      }
    }
    collectFromScene(scene)
    if (Array.isArray(scenes)) {
      scenes.forEach(collectFromScene)
    }
    if (sceneProductionData) {
      for (const seg of sceneProductionData.segments || []) {
        Object.keys(seg.languageVersions || {}).forEach((k) => codes.add(k))
      }
      for (const ps of sceneProductionData.productionStreams || []) {
        if (ps?.language) codes.add(ps.language)
      }
      Object.keys(sceneProductionData.mixerSettingsByLanguage || {}).forEach((k) => codes.add(k))
    }
    if (storedTranslations && typeof storedTranslations === 'object') {
      Object.keys(storedTranslations).forEach((k) => codes.add(k))
    }
    localAddedLanguages.forEach((k) => codes.add(k))
    if (selectedLanguage) codes.add(selectedLanguage)
    return mergeStreamSelectorLanguages(projectStreams, codes)
  }, [
    scene,
    scenes,
    sceneProductionData,
    storedTranslations,
    localAddedLanguages,
    selectedLanguage,
    projectStreams,
  ])

  const languagesNotYetAdded = useMemo(
    () =>
      SUPPORTED_LANGUAGES.map((lang) => lang.code).filter(
        (code) => !addedSceneLanguages.includes(code)
      ),
    [addedSceneLanguages]
  )

  const handleAddSceneLanguage = useCallback(
    (rawCode: string) => {
      const code = normalizeStreamLanguage(rawCode)
      if (!code) return
      setLocalAddedLanguages((prev) => (prev.includes(code) ? prev : [...prev, code]))
      onLanguageChange?.(code)
      if (onScriptChange && script?.script?.scenes && Array.isArray(script.script.scenes)) {
        const currentScene = script.script.scenes[sceneIdx]
        const existingAdded: string[] = Array.isArray(currentScene?.addedLanguages)
          ? currentScene.addedLanguages
          : []
        if (!existingAdded.includes(code)) {
          const nextScenes = script.script.scenes.map((s: any, idx: number) =>
            idx === sceneIdx
              ? { ...s, addedLanguages: [...existingAdded, code] }
              : s
          )
          onScriptChange({
            ...script,
            script: {
              ...script.script,
              scenes: nextScenes,
            },
          })
        }
      }
      const langName =
        SUPPORTED_LANGUAGES.find((l) => l.code === code)?.name || code.toUpperCase()
      toast.success(`Added ${langName}`, {
        description: `Switched scene to ${langName}. Generate audio or clips for this language using the scene tools.`,
      })
    },
    [onLanguageChange, onScriptChange, script, sceneIdx]
  )
  const workflowSceneId = scene.sceneId || scene.id || `scene-${sceneIdx}`
  const directorWorkflowScene = useMemo(
    () => ({
      ...scene,
      filmTitle: projectTitle || script?.title,
      logline: projectLogline || script?.logline,
      genre: script?.genre,
      tone: script?.tone,
      visualStyle: visualStyle,
      sceneHeading: scene.sceneHeading,
    }),
    [scene, projectTitle, script?.title, projectLogline, script?.logline, script?.genre, script?.tone, visualStyle]
  )
  const directorGuideCharacters = useMemo(
    () =>
      (characters || []).map((c) => ({
        name: c.name,
        age: (c as { age?: string }).age,
        gender: (c as { gender?: string }).gender,
        ethnicity: (c as { ethnicity?: string }).ethnicity,
      })),
    [characters]
  )
  const directorCharacters = useMemo(
    () =>
      (characters || []).map((c) => {
        const raw = c as {
          id?: string
          type?: string
          referenceImage?: string
          appearance?: string
          appearanceDescription?: string
          visionDescription?: string
          height?: string
          gender?: string
          hairStyle?: string
          hairColor?: string
          defaultWardrobe?: string
          wardrobeAccessories?: string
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
        }
        return {
          id: raw.id,
          name: c.name,
          type: raw.type,
          referenceImage: raw.referenceImage,
          description: c.description,
          appearanceDescription: raw.appearanceDescription ?? raw.appearance,
          visionDescription: raw.visionDescription,
          height: raw.height,
          gender: raw.gender,
          hairStyle: raw.hairStyle,
          hairColor: raw.hairColor,
          defaultWardrobe: raw.defaultWardrobe,
          wardrobeAccessories: raw.wardrobeAccessories,
          wardrobes: raw.wardrobes?.map((w) => ({
            id: w.id,
            name: w.name,
            description: w.description,
            accessories: w.accessories,
            appearanceNotes: w.appearanceNotes,
            sceneNumbers: w.sceneNumbers,
            isDefault: w.isDefault,
            needsImageRegen: w.needsImageRegen,
            headshotUrl: w.headshotUrl ?? w.previewImageUrl,
            fullBodyUrl: w.fullBodyUrl ?? w.previewImageUrl,
            previewImageUrl: w.previewImageUrl,
            combinedCharacterRefUrl: w.combinedCharacterRefUrl,
          })),
        }
      }),
    [characters]
  )
  const handleDirectorProductionDataChange = useCallback(
    (data: SceneProductionData) => {
      onProductionDataChange?.(workflowSceneId, data)
    },
    [onProductionDataChange, workflowSceneId]
  )
  const beatFiltersActive = beatListFiltersActive(beatListFilters)
  const visibleBeatCount = beatFacts.filter((facts) => beatMatchesFilters(facts, beatListFilters)).length
  const hasDirectionPromptChanged = useMemo(
    () =>
      Boolean((scene as Record<string, any>)?.shotDirectionNeedsRefresh) ||
      sceneBeatsForTabs.some(
        (beat) =>
          directionRailStatus({
            direction: beat.beatDirection,
            stillPrompt: beat.storyboardImagePrompt,
            stillPromptDirectionKey: beat.storyboardImagePromptDirectionKey,
          }).status === 'attention'
      ),
    [scene, sceneBeatsForTabs]
  )
  const sceneScoreOn = isSceneScoreEnabled(sceneBeatsForTabs, sceneMusicCues)
  const handleSceneScoreChange = useCallback(
    (checked: boolean) => {
      if (!onScriptChange || !script || !Array.isArray(scenes)) return
      const ids = scoreToggleBeatIds(sceneBeatsForTabs, sceneMusicCues)
      const updatedScenes = scenes.map((entry: any, index: number) => {
        if (index !== sceneIdx) return entry
        return {
          ...entry,
          beats: setBeatsMusicEnabled(getSceneBeats(entry), ids, checked),
        }
      })
      onScriptChange({
        ...script,
        script: { ...script.script, scenes: updatedScenes },
      })
    },
    [onScriptChange, script, scenes, sceneIdx, sceneMusicCues, sceneBeatsForTabs]
  )
  const sceneSfxOn = Boolean((scene as Record<string, any>)?.sfxEnabled)
  const handleSceneSfxChange = useCallback(
    (checked: boolean) => {
      if (!onScriptChange || !script || !Array.isArray(scenes)) return
      const updatedScenes = scenes.map((entry: any, index: number) => {
        if (index !== sceneIdx) return entry
        return {
          ...entry,
          sfxEnabled: checked,
          beats: getSceneBeats(entry).map((beat) =>
            beat.kind === 'action' ? { ...beat, sfxMuted: !checked } : beat
          ),
        }
      })
      onScriptChange({
        ...script,
        script: { ...script.script, scenes: updatedScenes },
      })
    },
    [onScriptChange, script, scenes, sceneIdx]
  )
  const canReorderBeats = !!onReorderBeats && sceneBeatsForTabs.length > 1 && !beatFiltersActive
  const [brokenContinuityBeatIds, setBrokenContinuityBeatIds] = useState<Set<string>>(
    () => new Set()
  )

  const handleBeatDragEnd = useCallback(
    (event: { active: { id: string | number }; over: { id: string | number } | null }) => {
      if (!onReorderBeats || !event.over) return
      const fromBeatId = String(event.active.id)
      const toBeatId = String(event.over.id)
      if (fromBeatId === toBeatId) return

      const fromIndex = sceneBeatsForTabs.findIndex((beat) => beat.beatId === fromBeatId)
      const toIndex = sceneBeatsForTabs.findIndex((beat) => beat.beatId === toBeatId)
      if (fromIndex < 0 || toIndex < 0) return

      // Flagged here rather than in the save handler because this is where the
      // before-and-after orders both exist, and where the badge renders. The
      // frames stay as they are — they are valid images that were simply shot
      // to continue from a beat that is no longer above them.
      const broken = findBrokenContinuityBeats(
        sceneBeatsForTabs,
        arrayMove(sceneBeatsForTabs, fromIndex, toIndex)
      )
      setBrokenContinuityBeatIds(new Set(broken))
      if (broken.length > 0) {
        toast.warning(
          broken.length === 1
            ? '1 shot now continues from a different shot — re-check its frames'
            : `${broken.length} shots now continue from different shots — re-check their frames`
        )
      }

      void onReorderBeats(sceneIdx, fromBeatId, toBeatId)
    },
    [onReorderBeats, sceneBeatsForTabs, sceneIdx]
  )
  // Scene Track is the old single loop. Score cues replace it in the UI;
  // leftover musicAudio still plays on music-enabled beats no cue covers.
  const showLegacyMusicPanel = sceneMusicCues.length === 0 && !!scene.music

  const hasDirectionTab = !!(
    scene.visualDescription ||
    scene.action ||
    scene.summary ||
    scene.heading ||
    scene.sceneDirection
  )
  const hasNarrationTab = !!(
    scene.narration &&
    !(Array.isArray((scene as any).segments) && (scene as any).segments.length > 0)
  )
  const hasPreVisTab = frameSlotsForTabs.length > 0 || sceneBeatsForTabs.length > 0
  const hasBeatsTab = sceneBeatsForTabs.length > 0
  const hasMusicTab = !!scene.music || sceneMusicCues.length > 0

  const sceneReferenceOverrides = useMemo<SceneReferenceOverrides | null>(
    () => (scene.referenceOverrides as SceneReferenceOverrides | undefined) ?? null,
    [scene.referenceOverrides]
  )

  /**
   * Exactly what this scene needs drawn — not the whole library.
   *
   * `scenes` is passed so each row can name the other scenes that need the
   * same reference, which is what makes drawing one here read as amortised
   * rather than as work this scene alone has to pay for.
   */
  const sceneRequiredReferences = useMemo(
    () =>
      resolveSceneRequiredReferences({
        scene,
        sceneIndex: sceneIdx,
        characters,
        locationReferences,
        objectReferences,
        overrides: sceneReferenceOverrides,
        scenes,
      }),
    [scene, sceneIdx, characters, locationReferences, objectReferences, sceneReferenceOverrides, scenes]
  )

  const missingSceneReferenceCount = useMemo(
    () => sceneRequiredReferences.filter((requirement) => !requirement.imageUrl?.trim()).length,
    [sceneRequiredReferences]
  )

  const staleSceneReferenceCount = useMemo(
    () =>
      sceneRequiredReferences.filter(
        (requirement) => Boolean(requirement.imageUrl?.trim()) && requirement.stale === true
      ).length,
    [sceneRequiredReferences]
  )

  // The tab earns its place as soon as the scene has anything to shoot, even
  // with nothing detected yet: "nothing needed" is the answer the user came for.
  const hasReferencesTab = hasBeatsTab || hasPreVisTab || sceneRequiredReferences.length > 0

  const continuityActions = useMemo(
    () => sceneContinuityActions(scene as Record<string, unknown>),
    [scene]
  )

  const handleLockSceneDirection = useCallback(async () => {
    if (!projectId || !onScriptChange || !script || !Array.isArray(scenes)) return
    setLockingSceneDirection(true)
    try {
      const directionResponse = await fetch('/api/scene/generate-direction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          sceneIndex: sceneIdx,
          scene: {
            heading: scene.heading,
            action: scene.action,
            visualDescription: scene.visualDescription,
            narration: scene.narration,
            dialogue: scene.dialogue,
            characters: scene.characters,
            beats: scene.beats,
            sceneMovements: scene.sceneMovements,
          },
        }),
      })
      const data = await directionResponse.json().catch(() => ({}))
      if (!directionResponse.ok || !data?.success || !data?.sceneDirection) {
        throw new Error(
          typeof data?.error === 'string' ? data.error : 'Scene direction could not be locked'
        )
      }
      let nextScene: Record<string, unknown> = ensureSceneBeats({
        ...scene,
        sceneDirection: {
          ...data.sceneDirection,
          basedOnContentHash: generateSceneContentHash(scene),
        },
      } as Record<string, unknown>)
      try {
        const shotRes = await requestSceneShotDirection({
          projectId,
          sceneIndex: sceneIdx,
          force: true,
        })
        if (shotRes.scene && typeof shotRes.scene === 'object') {
          nextScene = mergeScenePreservingMedia(nextScene, {
            ...(shotRes.scene as Record<string, unknown>),
            shotDirectionNeedsRefresh: false,
          }) as Record<string, unknown>
        }
      } catch (shotErr) {
        console.warn('[ScriptPanel] Shot optimization after scene direction lock warning:', shotErr)
      }
      const updatedScenes = scenes.map((entry: any, idx: number) =>
        idx === sceneIdx ? nextScene : entry
      )
      onScriptChange({ ...script, script: { ...script.script, scenes: updatedScenes } })
      toast.success('Scene direction locked and shots optimized.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Scene direction could not be locked')
    } finally {
      setLockingSceneDirection(false)
    }
  }, [projectId, onScriptChange, script, scenes, scene, sceneIdx])

  const handleSyncSceneReferences = useCallback(async () => {
    if (!onScriptChange || !script || !Array.isArray(scenes)) return
    setSyncingSceneReferences(true)
    try {
      const synced = syncSceneDirectionToContinuityCatalog({
        scenes,
        sceneIdx,
        characters: characters ?? [],
        locationReferences: (locationReferences ?? []) as LocationReference[],
        objectReferences: (objectReferences ?? []) as VisualReference[],
      })
      if (
        (synced.locationsChanged || synced.objectsChanged || synced.charactersChanged) &&
        onSyncContinuityCatalog
      ) {
        await onSyncContinuityCatalog({
          ...(synced.locationsChanged ? { locationReferences: synced.locationReferences } : {}),
          ...(synced.objectsChanged ? { objectReferences: synced.objectReferences } : {}),
          ...(synced.charactersChanged ? { characters: synced.characters } : {}),
        })
      }
      onScriptChange({ ...script, script: { ...script.script, scenes: synced.scenes } })
      toast.success('Continuity references now follow this scene’s direction.')
    } finally {
      setSyncingSceneReferences(false)
    }
  }, [
    onScriptChange,
    script,
    scenes,
    sceneIdx,
    characters,
    locationReferences,
    objectReferences,
    onSyncContinuityCatalog,
  ])

  const handleSceneReferenceOverridesChange = useCallback(
    (next: SceneReferenceOverrides) => {
      if (!onScriptChange || !script || !Array.isArray(scenes)) return
      const updatedScenes = scenes.map((s: any, idx: number) =>
        idx === sceneIdx ? { ...s, referenceOverrides: next } : s
      )
      onScriptChange({ ...script, script: { ...script.script, scenes: updatedScenes } })
    },
    [onScriptChange, script, scenes, sceneIdx]
  )

  const handleCueMixChange = useCallback(
    (cueId: string, mix: { volume?: number; fadeInSec?: number; fadeOutSec?: number }) => {
      if (!onScriptChange || !script || !Array.isArray(scenes)) return
      const updatedScenes = [...scenes]
      const current = { ...updatedScenes[sceneIdx] }
      const beats = getSceneBeats(current)
      const cues = parsePersistedMusicCues(current.sceneMusicCues, beats).map((cue) =>
        cue.cueId === cueId ? { ...cue, ...mix } : cue
      )
      const applied = applySceneMusicCues(current, cues, beats)
      updatedScenes[sceneIdx] = { ...applied.scene, beats: applied.beats }
      onScriptChange({
        ...script,
        script: { ...script.script, scenes: updatedScenes },
      })
    },
    [onScriptChange, script, scenes, sceneIdx]
  )

  const handleSaveCueDirection = useCallback(
    async (
      cueId: string,
      patch: { description: string; intent: string },
      score: boolean
    ) => {
      if (!onScriptChange || !script || !Array.isArray(scenes)) return
      const current = scenes[sceneIdx]
      if (!current) return
      const applied = applyMusicCueDirection(current, cueId, patch)
      const updatedScenes = [...scenes]
      updatedScenes[sceneIdx] = applied.scene
      await onScriptChange({
        ...script,
        script: { ...script.script, scenes: updatedScenes },
      })
      if (score) {
        await generateMusicCue?.(sceneIdx, cueId, { description: patch.description })
      }
    },
    [onScriptChange, script, scenes, sceneIdx, generateMusicCue]
  )

  const defaultMusicPlayDuration = useMemo(() => {
    if (sceneBeatsForTabs.length > 0) {
      return resolveMusicRequestDuration({
        beats: sceneBeatsForTabs,
        duration: scene.duration,
      })
    }
    if (typeof scene.musicDuration === 'number' && scene.musicDuration > 0) {
      return scene.musicDuration
    }
    if (typeof scene.duration === 'number' && scene.duration > 0) {
      return scene.duration
    }
    const segs = sceneProductionData?.segments
    if (segs?.length) {
      const total = segs.reduce(
        (sum, s) => sum + Math.max(0, (s.endTime ?? 0) - (s.startTime ?? 0)),
        0
      )
      if (total > 0) return Math.ceil(total)
    }
    return 30
  }, [scene.musicDuration, scene.duration, sceneProductionData?.segments, sceneBeatsForTabs])

  const [musicPlayDuration, setMusicPlayDuration] = useState(defaultMusicPlayDuration)

  useEffect(() => {
    setMusicPlayDuration(defaultMusicPlayDuration)
  }, [defaultMusicPlayDuration, sceneIdx])

  const sceneNarrationCues = useMemo(() => getSceneNarrationCues(scene), [scene])

  const handleNarrationSceneUpdated = useCallback(
    async (
      updatedScene: Record<string, unknown>,
      meta?: { scriptUpdatedAt?: string }
    ) => {
      if (!onScriptChange || !script || !Array.isArray(scenes)) return
      const current = scenes[sceneIdx]
      if (!current) return
      const updatedScenes = [...scenes]
      updatedScenes[sceneIdx] = {
        ...current,
        ...updatedScene,
      }
      await onScriptChange(
        {
          ...script,
          script: { ...script.script, scenes: updatedScenes },
        },
        meta?.scriptUpdatedAt
          ? { serverScriptUpdatedAt: meta.scriptUpdatedAt }
          : undefined
      )
    },
    [onScriptChange, script, scenes, sceneIdx]
  )

  const availableSceneTabs = useMemo<ProductionWorkflowTab[]>(
    () => [
      'direction',
      'beats',
      'narration',
      'music',
      'references',
      'previs',
      'video',
      'review',
      'mixer',
      'streams',
    ],
    []
  )

  useEffect(() => {
    if (!availableSceneTabs.includes(activeSceneTab)) {
      setActiveSceneTab('direction')
    }
  }, [sceneIdx, availableSceneTabs, activeSceneTab])

  useEffect(() => {
    if (pendingSceneReferencesIndex !== sceneIdx) return
    if (availableSceneTabs.includes('references')) {
      setActiveSceneTab('references')
    }
    onPendingSceneReferencesHandled?.()
  }, [
    pendingSceneReferencesIndex,
    sceneIdx,
    availableSceneTabs,
    onPendingSceneReferencesHandled,
  ])

  const hasShootSegments = !!(sceneProductionData?.segments && sceneProductionData.segments.length > 0)

  const [expressAudioDialogOpen, setExpressAudioDialogOpen] = useState(false)
  const [isExpressAudioRunning, setIsExpressAudioRunning] = useState(false)
  const [expressGenerateAllDialogOpen, setExpressGenerateAllDialogOpen] = useState(false)
  const [expressBeatStatus, setExpressBeatStatus] = useState<Record<string, ExpressBeatSfxStatus>>({})
  // Scene Image section: collapsed by default
  const [sceneImageCollapsed, setSceneImageCollapsed] = useState(true)
  // Production workflow container collapse states
  const [storyboardBuilderCollapsed, setStoryboardBuilderCollapsed] = useState(true)

  React.useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ sceneId?: string; sceneIndex?: number; beatId?: string }>).detail
      if (detail?.sceneIndex != null && detail.sceneIndex !== sceneIdx) return
      if (detail?.sceneId) {
        const thisSceneId = scene.sceneId || scene.id || `scene-${sceneIdx}`
        if (detail.sceneId !== thisSceneId) return
      }
      if (detail?.beatId) setSelectedBeatId(detail.beatId)
      setActiveSceneTab('video')
      setActiveWorkflowTab('dialogueAction')
      if (!isWorkflowOpen && onWorkflowOpenChange) onWorkflowOpenChange(true)
      requestAnimationFrame(() => {
        document.getElementById(`director-console-${scene.sceneId || scene.id || `scene-${sceneIdx}`}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        })
      })
    }
    window.addEventListener('production:open-action-tab', handler)
    return () => window.removeEventListener('production:open-action-tab', handler)
  }, [sceneIdx, scene, isWorkflowOpen, onWorkflowOpenChange, setSelectedBeatId])
  const [showKeyframes, setShowKeyframes] = useState(false)
  
  // Determine active step for Co-Pilot
  const activeStep: WorkflowStep | null = activeWorkflowTab
  
  // Manual workflow completion overrides (user marked as done)
  const workflowCompletions = scene.workflowCompletions || {}

  const hasSelectableActionBeats = useMemo(
    () => listSelectableActionBeats(scene as Record<string, unknown>).length > 0,
    [scene]
  )

  // ---- Express Audio (dialogue, score, tagged ElevenLabs SFX) ----
  const getNarrationAudioUrlForLang = useCallback(
    (lang: string): string | undefined => {
      const sceneRecord = scene as Record<string, any>
      if (sceneRecord.narrationAudio && sceneRecord.narrationAudio[lang]?.url) {
        return sceneRecord.narrationAudio[lang].url
      }
      if (lang === 'en' && sceneRecord.narrationAudioUrl) {
        return sceneRecord.narrationAudioUrl
      }
      return undefined
    },
    [scene]
  )

  const expressAudioItems = useMemo(
    () => buildExpressAudioItems(scene as Record<string, unknown>, selectedLanguage),
    [scene, selectedLanguage]
  )

  const handleExpressAudioConfirm = useCallback(
    async (options: ExpressAudioConfirmOptions) => {
      if (!projectId) return
      const lang = selectedLanguage
      const isAll = options.scope === 'all'
      const selection = parseExpressAudioSelectedIds(options.selectedIds)
      const selectedDialogueIndices = new Set(selection.dialogueIndices)

      setIsExpressAudioRunning(true)

      /**
       * Rows are appended by each lane as it decides what it will actually
       * generate. Enumerating everything up front would show rows for items
       * the staleness checks skip, which read as tracks that never finished.
       */
      const runItems: AudioRunItem[] = []
      const report = (finished: boolean, runError?: string) => {
        onAudioRunReport?.({
          sceneIndex: sceneIdx,
          sceneLabel: `Scene ${sceneIdx + 1}`,
          items: [...runItems],
          finished,
          ...(runError ? { runError } : {}),
        })
      }
      const addItem = (key: string, label: string, lane: AudioRunItem['lane']) => {
        runItems.push({ key, label, lane, status: 'pending' })
        report(false)
      }
      const markItem = (key: string, status: AudioRunItem['status'], error?: string) => {
        const index = runItems.findIndex((item) => item.key === key)
        if (index >= 0) {
          runItems[index] = { ...runItems[index], status, ...(error ? { error } : {}) }
        }
        report(false)
      }
      report(false)

      try {
        // Scope = All: delete existing audio for the selected items first.
        if (isAll && onDeleteSceneAudio) {
          const deletions: Promise<unknown>[] = []
          if (selection.includeNarration) {
            deletions.push(
              Promise.resolve(onDeleteSceneAudio(sceneIdx, 'narration', undefined, undefined, true))
            )
          }
          for (const dialogueIndex of selection.dialogueIndices) {
            deletions.push(
              Promise.resolve(
                onDeleteSceneAudio(sceneIdx, 'dialogue', dialogueIndex, undefined, true)
              )
            )
          }
          await Promise.all(deletions)
          // Give deletions a moment to settle before regenerating.
          await new Promise((resolve) => setTimeout(resolve, 400))
        }

        // ---- TTS lane: narration + dialogue lines (concurrency 3) ----
        const ttsLane = async () => {
          if (!onGenerateSceneAudio) return
          const tasks: Array<{ id: string; execute: () => Promise<void> }> = []

          const sceneBeats = getSceneBeats(scene)
          const hasNarrationText = !!String(scene.narration || '').trim()
          const narrationBeat = sceneBeats.find((entry) => entry.kind === 'narration')
          const narrationEntry = (scene.narrationAudio as Record<string, any> | undefined)?.[lang]
          const narrationUrl = getNarrationAudioUrlForLang(lang)
          const narrationStale =
            hasNarrationText &&
            Boolean(narrationUrl) &&
            isBeatAudioStale({
              hasAudio: true,
              sourceFingerprint: narrationEntry?.sourceFingerprint,
              audioStale: narrationEntry?.audioStale,
              currentFingerprint: audioSourceFingerprintForSpoken({
                kind: 'narration',
                character: narrationBeat?.character ?? 'Narrator',
                line: String(scene.narration || ''),
                voiceDirection: narrationBeat?.voiceDirection,
              }),
            })
          const narrationNeeded =
            selection.includeNarration &&
            hasNarrationText &&
            (isAll || !narrationUrl || narrationStale)
          if (narrationNeeded) {
            addItem('narration', 'Narration', 'tts')
            tasks.push({
              id: 'narration',
              execute: async () => {
                markItem('narration', 'running')
                await onGenerateSceneAudio(sceneIdx, 'narration', undefined, undefined, lang)
              },
            })
          }

          const dialogueLines: any[] = Array.isArray(scene.dialogue) ? scene.dialogue : []
          dialogueLines.forEach((d: any, i: number) => {
            if (!d?.line || !d?.character) return
            if (!selectedDialogueIndices.has(i)) return
            const beatIdx = sceneBeats.findIndex(
              (entry) =>
                (d.lineId && entry.lineId === d.lineId) ||
                (entry.kind !== 'action' &&
                  entry.character === d.character &&
                  String(entry.line ?? '').trim() === String(d.line ?? '').trim())
            )
            const matchedBeat = beatIdx >= 0 ? sceneBeats[beatIdx] : undefined
            const resolvedVoiceDirection =
              matchedBeat?.voiceDirection?.trim() ||
              (typeof d.voiceDirection === 'string' && d.voiceDirection.trim()) ||
              undefined
            if (!isAll) {
              const entry = findDialogueAudioForLine(scene, {
                language: lang,
                lineId: d.lineId,
                dialogueIndex: i,
                character: d.character,
              }) as
                | { audioUrl?: string; url?: string; sourceFingerprint?: string; audioStale?: boolean }
                | null
              const url = entry?.audioUrl || entry?.url
              const stale = isBeatAudioStale({
                hasAudio: !!(url && String(url).trim()),
                sourceFingerprint: entry?.sourceFingerprint,
                audioStale: entry?.audioStale,
                currentFingerprint: audioSourceFingerprintForSpoken({
                  kind: d.kind === 'narration' ? 'narration' : 'dialogue',
                  character: d.character,
                  line: d.line,
                  voiceDirection: resolvedVoiceDirection,
                }),
              })
              if ((entry?.audioUrl || entry?.url) && !stale) return
            }
            const shotNum =
              beatIdx >= 0
                ? (typeof sceneBeats[beatIdx].sequenceIndex === 'number'
                    ? sceneBeats[beatIdx].sequenceIndex
                    : beatIdx) + 1
                : i + 1
            const promoBadge = beatIdx >= 0 ? formatPromoSourceBadge(sceneBeats[beatIdx]) : undefined
            const shotLabel = promoBadge ? `Shot ${shotNum} (${promoBadge})` : `Shot ${shotNum}`
            addItem(`dialogue-${i}`, `${shotLabel}: ${d.character}`, 'tts')
            tasks.push({
              id: `dialogue-${i}`,
              execute: async () => {
                markItem(`dialogue-${i}`, 'running')
                await onGenerateSceneAudio(sceneIdx, 'dialogue', d.character, i, lang)
              },
            })
          })

          if (tasks.length === 0) return
          // A failed line never rejected out of here, so the run reported clean
          // while a voice was missing. Results carry the per-item outcome.
          const results = await processWithConcurrency(
            tasks,
            getExpressAudioConcurrency(),
            undefined,
            false
          )
          for (const result of results) {
            const key = String(result.id)
            if (result.status === 'rejected') {
              markItem(
                key,
                'error',
                String(result.error?.message || 'Voice generation failed').slice(0, 140)
              )
            } else {
              markItem(key, 'done')
            }
          }
        }

        const sfxLane = async () => {
          if (selection.sfxBeatIds.length === 0) return
          const sceneBeats = getSceneBeats(scene)
          for (const beatId of selection.sfxBeatIds) {
            const beatIdx = sceneBeats.findIndex((entry) => entry.beatId === beatId)
            const beatNumber =
              beatIdx >= 0
                ? (typeof sceneBeats[beatIdx].sequenceIndex === 'number'
                    ? sceneBeats[beatIdx].sequenceIndex
                    : beatIdx) + 1
                : 0
            const promoBadge = beatIdx >= 0 ? formatPromoSourceBadge(sceneBeats[beatIdx]) : undefined
            const shotLabel =
              beatNumber > 0
                ? promoBadge
                  ? `Shot ${beatNumber} (${promoBadge}): SFX`
                  : `Shot ${beatNumber}: SFX`
                : 'SFX'
            addItem(`sfx-${beatId}`, shotLabel, 'sfx')
          }
          await dispatchExpressElevenLabsSfx({
            projectId,
            scene: scene as Record<string, unknown>,
            beatIds: selection.sfxBeatIds,
            segmentDurationSeconds: scene.duration,
            durationOverride: options.durationOverride,
            regenerate: isAll,
            onItemStart: (beatId) => {
              setExpressBeatStatus((prev) => ({ ...prev, [beatId]: 'running' }))
              markItem(`sfx-${beatId}`, 'running')
            },
            onItemDone: async ({ beatId, sfxIndex, url, attribution }) => {
              setExpressBeatStatus((prev) => ({ ...prev, [beatId]: 'done' }))
              markItem(`sfx-${beatId}`, 'done')
              const beat = getSceneBeats(scene).find((entry) => entry.beatId === beatId)
              await onSaveSfxAudio?.(
                sceneIdx,
                'sfx',
                url,
                sfxIndex,
                attribution ?? null,
                beat
                  ? { beatId, beatDescription: audioSourceFingerprintForSfxBeat(beat) }
                  : undefined
              )
            },
            onItemError: (beatId, error) => {
              setExpressBeatStatus((prev) => ({ ...prev, [beatId]: 'error' }))
              markItem(`sfx-${beatId}`, 'error', String(error || 'SFX generation failed').slice(0, 140))
            },
          })
        }

        const laneResults = await Promise.allSettled([
          ttsLane(),
          sfxLane(),
        ])
        const laneFailures = laneResults.filter((r) => r.status === 'rejected').length
        const itemFailures = runItems.filter((item) => item.status === 'error').length
        const failed = laneFailures + itemFailures
        if (failed === 0) {
          toast.success(`Audio Agent complete for Scene ${sceneIdx + 1}`)
        } else {
          toast.warning(
            `Audio Agent finished with ${failed} issue${failed === 1 ? '' : 's'} for Scene ${sceneIdx + 1}`
          )
        }
        report(true)
      } catch (error) {
        console.error('[ScriptPanel] Express Audio failed:', error)
        report(true, (error as Error)?.message || 'Audio Agent failed')
        toast.error('Audio Agent failed')
      } finally {
        setIsExpressAudioRunning(false)
        setExpressAudioDialogOpen(false)
      }
    },
    [
      projectId,
      sceneIdx,
      scene,
      selectedLanguage,
      onGenerateSceneAudio,
      onAudioRunReport,
      generateMusic,
      onDeleteSceneAudio,
      onSaveSfxAudio,
      onAudioSlotSaved,
      getNarrationAudioUrlForLang,
      script,
      scenes,
      onScriptChange,
    ]
  )

  const handleExpressGenerateAllConfirm = useCallback(
    async (options: ExpressGenerateAllConfirmOptions) => {
      setExpressGenerateAllDialogOpen(false)
      const runAudio = async () => {
        if (options.audio.selectedIds.length === 0) return
        await handleExpressAudioConfirm(options.audio)
      }
      const runFrames = async () => {
        if (!onExpressSceneGenerate || options.frames.selectedFrameKeys.length === 0) return
        await onExpressSceneGenerate(sceneIdx, selectedLanguage, options.frames)
      }
      await runExpressGenerateAll({ runAudio, runFrames })
    },
    [handleExpressAudioConfirm, onExpressSceneGenerate, sceneIdx, selectedLanguage]
  )
  
  // Helper: Check if all audio is complete for a specific language
  // Writer's Room step auto-completes when narration + dialogue audio are generated
  // Note: "description audio" is NOT checked — it's not part of the standard audio generation workflow
  const isSceneAudioCompleteForLanguage = useMemo(() => {
    return (lang: string): boolean => {
      // Check if scene has any text that requires audio
      const hasNarrationText = !!scene.narration?.trim()
      const dialogueLines = scene.dialogue || []
      const hasDialogueText = dialogueLines.length > 0
      
      // If scene has no narration or dialogue, consider it complete
      if (!hasNarrationText && !hasDialogueText) {
        return true
      }
      
      // Check narration audio (if scene has narration text)
      let hasNarrationAudio = true
      if (hasNarrationText) {
        const narrUrl = scene.narrationAudio?.[lang]?.url || (lang === 'en' ? scene.narrationAudioUrl : undefined)
        hasNarrationAudio = !!narrUrl
      }
      
      // Check all dialogue lines have audio
      let hasAllDialogueAudio = true
      if (hasDialogueText) {
        // Get dialogue audio array for this language
        let dialogueAudioArray: any[] = []
        if (Array.isArray(scene.dialogueAudio)) {
          // Old format: array (treat as 'en')
          dialogueAudioArray = (lang === 'en' ? scene.dialogueAudio : []).filter(Boolean)
        } else if (scene.dialogueAudio && typeof scene.dialogueAudio === 'object') {
          // New format: object keyed by language
          dialogueAudioArray = (scene.dialogueAudio[lang] || []).filter(Boolean)
        }
        
        // Each dialogue line should have a matching audio entry
        // NOTE: We only expect audio for characters that have a voiceConfig assigned
        hasAllDialogueAudio = dialogueLines.every((d: any, idx: number) => {
          const char = characters.find(c => c.name === d.character)
          if (!char?.voiceConfig) {
            return true // No voice assigned, so audio isn't expected for this line
          }
          
          const audioEntry = dialogueAudioArray.find((a: any) => 
            a?.dialogueIndex === idx && a?.audioUrl
          )
          return !!audioEntry
        })
      }
      
      return hasNarrationAudio && hasAllDialogueAudio
    }
  }, [scene.narration, scene.dialogue, 
      scene.narrationAudio, scene.narrationAudioUrl, scene.dialogueAudio, characters])
  
  // Completion status detection for workflow steps (combines auto-detection + manual overrides)
  const stepCompletion = useMemo(() => {
    // Auto-detected completions
    // Writer's Room step: Auto-complete only when ALL audio is generated for selected language
    const dialogueActionAuto = isSceneAudioCompleteForLanguage(selectedLanguage)
    const directorsChairAuto = !!scene.sceneDirection
    const storyboardPreVizAuto = !!scene.imageUrl
    // Beat Builder: Complete when segments exist and all have READY or higher status
    const segmentBuilderAuto = (() => {
      if (!sceneProductionData) return false
      if (!sceneProductionData.isSegmented || sceneProductionData.segments.length === 0) return false
      // All segments should have status of READY or higher (not DRAFT)
      return sceneProductionData.segments.every(segment => 
        segment.status !== 'DRAFT' && segment.generatedPrompt
      )
    })()
    // Check if Call Action is complete: scene must be segmented and all segments must have assets
    const callActionAuto = (() => {
      if (!sceneProductionData) return false
      if (!sceneProductionData.isSegmented || sceneProductionData.segments.length === 0) return false
      // All segments should have active assets (video or image)
      return sceneProductionData.segments.every(segment => segment.activeAssetUrl && segment.assetType)
    })()
    
    // Combine auto-detection with manual overrides (manual override wins)
    return {
      dialogueAction: workflowCompletions.dialogueAction ?? dialogueActionAuto,
      directorsChair: workflowCompletions.directorsChair ?? directorsChairAuto,
      storyboardPreViz: workflowCompletions.storyboardPreViz ?? storyboardPreVizAuto,
      segmentBuilder: workflowCompletions.segmentBuilder ?? segmentBuilderAuto,
      callAction: workflowCompletions.callAction ?? callActionAuto,
    }
  }, [isSceneAudioCompleteForLanguage, selectedLanguage, scene.sceneDirection, scene.imageUrl, sceneProductionData, workflowCompletions])
  
  // Sequential activation logic - steps unlock based on prerequisite completion
  // Order: Script -> Frame -> Call Action
  // Frame unlocks after Script is complete
  // Call Action also requires scene image for visual consistency (soft requirement - shows warning)
  const hasSceneImage = !!scene.imageUrl
  const stepUnlocked = useMemo(() => {
    return {
      dialogueAction: true, // Always unlocked
      directorsChair: stepCompletion.dialogueAction, // Keep for internal logic
      segmentBuilder: stepCompletion.dialogueAction, // Keep for internal logic (auto-segmentation)
      storyboardPreViz: stepCompletion.dialogueAction, // Frame logic now merged into Call Action
      callAction: stepCompletion.dialogueAction,  // Call Action unlocks after Script (Frame merged in)
    }
  }, [stepCompletion])
  
  // Scene image requirement warning for Call Action
  // Soft requirement: Allow proceeding but show warning for better quality
  const sceneImageWarning = useMemo(() => {
    if (stepUnlocked.callAction && !hasSceneImage) {
      return {
        show: true,
        message: 'Generate a scene image first for better video consistency',
        severity: 'warning' as const
      }
    }
    return { show: false, message: '', severity: 'info' as const }
  }, [stepUnlocked.callAction, hasSceneImage])
  
  // Compute staleness for workflow sync tracking
  // User can dismiss stale warnings - stored in scene.dismissedStaleWarnings
  const dismissedWarnings = scene.dismissedStaleWarnings || {}
  const stepStaleness = useMemo(() => {
    return {
      directorsChair: isDirectionStale(scene) && !dismissedWarnings.directorsChair,
      storyboardPreViz: isImageStale(scene) && !dismissedWarnings.storyboardPreViz,
      // Prose drift is only half of it — beats can also be carrying prompts
      // keyed to direction the composer no longer produces, which the content
      // hash cannot see.
      preVisSync:
        (isPreVisStale(scene) || sceneHasStalePromptKeys(scene)) &&
        !dismissedWarnings.preVisSync,
      /** Prompts drifted but the script did not — a different sentence to say. */
      preVisPromptsOnly: !isPreVisStale(scene) && sceneHasStalePromptKeys(scene),
    }
  }, [scene, dismissedWarnings])
  
  const handleExpand = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (onExpand && !isExpanding) {
      await onExpand(scene.sceneNumber)
    }
  }
  
  const handleQuickGenerate = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (onGenerateImage && !isGeneratingImage) {
      await onGenerateImage(sceneIdx)
    }
  }
  
  const handleGenerateImage = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (onGenerateImage && !isGeneratingImage) {
      await onGenerateImage(sceneIdx)
    }
  }

  const handleOpenBuilder = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (onOpenPromptBuilder) {
      onOpenPromptBuilder(sceneIdx)
    }
  }

  const toggleOpen = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (onWorkflowOpenChange) {
      onWorkflowOpenChange(!isWorkflowOpen)
    }
  }
  
  const accentGradient =
    sceneNumber % 2 === 0
      ? 'from-sf-primary/35 via-sky-500/10 to-transparent'
      : 'from-fuchsia-400/35 via-amber-400/15 to-transparent'

  const hasHighImpactIssue = sceneHasHighImpactIssue(scene.audienceAnalysis)

  const selectionClasses = isSelected
    ? hasHighImpactIssue
      ? 'border-rose-500/70 ring-2 ring-rose-500/70'
      : 'border-sf-primary/70 ring-2 ring-sf-primary/60'
    : hasHighImpactIssue
      ? 'border-rose-500/50 ring-2 ring-rose-500/70 hover:border-rose-400/70'
      : 'border-white/10 hover:border-sf-primary/30'

  const bookmarkClasses = isBookmarked ? 'border-amber-300/80 shadow-[0_0_35px_rgba(251,191,36,0.25)]' : ''
  const recentlyUpdatedClasses = isRecentlyUpdated
    ? 'ring-2 ring-violet-400 animate-pulse border-violet-400/70'
    : ''

  useEffect(() => {
    if (!isRecentlyUpdated && !isFocused) return
    const el = cardRef.current ?? (domId ? document.getElementById(domId) : null)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [isRecentlyUpdated, isFocused, domId])

  useEffect(() => {
    if (sceneNavigationView !== 'timeline' || sceneNavigationCollapsed) return
    const strip = timelineStripRef.current
    const selected = strip?.querySelector<HTMLElement>('[data-scene-nav-selected="true"]')
    selected?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
  }, [sceneNavigationView, sceneNavigationCollapsed, sceneIdx])

  useEffect(() => {
    if (!workflowFullscreen || !onNavigateScene || !totalScenes || totalScenes <= 1) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (
        document.querySelector(
          '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'
        )
      ) {
        return
      }
      if (event.key === 'ArrowLeft' && sceneIdx > 0) {
        event.preventDefault()
        onNavigateScene(sceneIdx - 1)
      } else if (event.key === 'ArrowRight' && sceneIdx < totalScenes - 1) {
        event.preventDefault()
        onNavigateScene(sceneIdx + 1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [workflowFullscreen, onNavigateScene, sceneIdx, totalScenes])

  const headingText =
    typeof scene?.heading === 'string'
      ? scene.heading
      : typeof scene?.heading === 'object' && scene.heading !== null
        ? (scene.heading as any)?.text
        : ''
  const formattedHeading = formatSceneHeading(headingText) || headingText || 'Untitled'
  const sceneDescriptionText =
    (scene.sceneDirection as { sceneDescription?: string } | undefined)?.sceneDescription ||
    scene.visualDescription ||
    scene.action ||
    scene.summary ||
    ''

  const returnStorySceneIdx = useMemo(() => {
    if (!Array.isArray(scenes) || !isPromoCinematicScene(scene)) return null
    if (
      typeof lastStorySceneIdx === 'number' &&
      lastStorySceneIdx >= 0 &&
      lastStorySceneIdx < scenes.length &&
      !isPromoCinematicScene(scenes[lastStorySceneIdx])
    ) {
      return lastStorySceneIdx
    }
    const firstStoryIdx = scenes.findIndex((s: any) => !isPromoCinematicScene(s))
    return firstStoryIdx >= 0 ? firstStoryIdx : null
  }, [scenes, scene, lastStorySceneIdx])

  return (
    <div
      ref={cardRef}
      id={domId}
      className={`relative p-4 sm:p-5 rounded-2xl border transition-all shadow-[0_15px_40px_rgba(8,8,20,0.35)] bg-slate-950/50 ${selectionClasses} ${bookmarkClasses} ${recentlyUpdatedClasses} ${isOutline ? 'bg-amber-500/10 border-amber-300/40' : ''}`}
    >
      <div className={`pointer-events-none absolute inset-0 overflow-hidden rounded-2xl backdrop-blur bg-gradient-to-br ${accentGradient} opacity-40`} />
      <div className="relative z-[1]">
        {/* Top Row: Control Buttons */}
        <div className="flex items-center justify-between gap-3 py-2 border-b border-gray-200 dark:border-gray-700 mb-2">
          {/* Left Side: Scene Navigation & Management Controls */}
          <div className="flex items-center gap-2">
            {/* Collapse/Expand Scene Navigation */}
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      setSceneNavigationCollapsed(!sceneNavigationCollapsed)
                    }}
                    className="p-1.5 text-gray-400 hover:text-white hover:bg-white/10 rounded-full transition-colors"
                  >
                    {sceneNavigationCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                  </button>
                </TooltipTrigger>
                <TooltipContent className="bg-gray-900 dark:bg-gray-800 text-white border border-gray-700">
                  {sceneNavigationCollapsed ? 'Show' : 'Hide'} scene navigation
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            
            <AnimatePresence>
              {!sceneNavigationCollapsed && (
                <motion.div
                  initial={{ opacity: 0, width: 0 }}
                  animate={{ opacity: 1, width: 'auto' }}
                  exit={{ opacity: 0, width: 0 }}
                  transition={{ duration: 0.2 }}
                  className="flex items-center gap-2"
                >
            {/* Previous Scene Button */}
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      if (onNavigateScene && sceneIdx > 0) {
                        onNavigateScene(sceneIdx - 1)
                      }
                    }}
                    disabled={sceneIdx === 0}
                    className="p-1.5 text-gray-400 hover:text-white hover:bg-white/10 rounded-full transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent className="bg-gray-900 dark:bg-gray-800 text-white border border-gray-700">Previous scene</TooltipContent>
              </Tooltip>
            </TooltipProvider>
            
            {/* Next Scene Button */}
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      if (onNavigateScene && totalScenes && sceneIdx < totalScenes - 1) {
                        onNavigateScene(sceneIdx + 1)
                      }
                    }}
                    disabled={!totalScenes || sceneIdx >= totalScenes - 1}
                    className="p-1.5 text-gray-400 hover:text-white hover:bg-white/10 rounded-full transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent className="bg-gray-900 dark:bg-gray-800 text-white border border-gray-700">Next scene</TooltipContent>
              </Tooltip>
            </TooltipProvider>

            {productionProgressAvailable && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onToggleProductionProgress?.()
                      }}
                      className={`p-1.5 rounded-full transition-colors ${
                        showProductionProgress
                          ? 'text-cyan-300 bg-white/10'
                          : 'text-gray-400 hover:text-white hover:bg-white/10'
                      }`}
                      aria-label={showProductionProgress ? 'Close Production Progress panel' : 'Toggle Production Progress panel'}
                    >
                      <BarChart3 className="w-4 h-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent className="bg-gray-900 dark:bg-gray-800 text-white border border-gray-700">
                    {showProductionProgress ? 'Close Production Progress' : 'Production Progress'}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
            
            {totalScenes && totalScenes > 1 && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setSceneNavigationView?.(sceneNavigationView === 'timeline' ? 'list' : 'timeline')
                      }}
                      className="p-1.5 text-gray-400 hover:text-white hover:bg-white/10 rounded-full transition-colors"
                      aria-label={sceneNavigationView === 'timeline' ? 'Show scene list' : 'Show scene timeline'}
                    >
                      {sceneNavigationView === 'timeline' ? (
                        <List className="w-4 h-4" />
                      ) : (
                        <GalleryHorizontal className="w-4 h-4" />
                      )}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent className="bg-gray-900 dark:bg-gray-800 text-white border border-gray-700">
                    {sceneNavigationView === 'timeline' ? 'Scene list' : 'Scene timeline'}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}

            {/* Scene Jump Selector */}
            {sceneNavigationView === 'list' && totalScenes && totalScenes > 1 && (
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    className={`flex items-center gap-1 text-xs rounded px-2 py-1 transition-colors cursor-pointer ${
                      isPromoCinematicScene(scene)
                        ? 'bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-500/40 hover:bg-fuchsia-500/30'
                        : 'text-gray-400 hover:text-white hover:bg-white/10'
                    }`}
                    title="Jump to any scene or promo"
                  >
                    <List className="w-3.5 h-3.5" />
                    <span className="font-medium">
                      {isPromoCinematicScene(scene)
                        ? sceneNavBadgeLabel(scene, sceneIdx, scenes)
                        : `S${sceneNumber}/${totalScenes}`}
                    </span>
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </button>
                </PopoverTrigger>
                <PopoverContent 
                  className="w-80 max-h-80 p-2 bg-slate-900 border-slate-700"
                  align="start"
                  sideOffset={8}
                  onWheel={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between text-xs text-gray-400 px-2 py-1.5 mb-1 border-b border-gray-700">
                    <span>Jump to Scene / Promo</span>
                    {onOpenPromo && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onOpenPromo()
                        }}
                        className="text-[10px] font-semibold text-fuchsia-300 hover:text-fuchsia-200"
                      >
                        + Promo Campaign
                      </button>
                    )}
                  </div>
                  <div 
                    className="space-y-1 max-h-60 overflow-y-scroll pr-1 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-gray-800 [&::-webkit-scrollbar-track]:rounded [&::-webkit-scrollbar-thumb]:bg-gray-600 [&::-webkit-scrollbar-thumb]:rounded [&::-webkit-scrollbar-thumb]:hover:bg-gray-500"
                    style={{
                      scrollbarWidth: 'thin',
                      scrollbarColor: '#4b5563 #1f2937'
                    }}
                  >
                    {(() => {
                      const allIndices = Array.from({ length: totalScenes }, (_, i) => i)
                      const storyIndices = allIndices.filter((i) => !isPromoCinematicScene(scenes?.[i]))
                      const promoIndices = allIndices.filter((i) => isPromoCinematicScene(scenes?.[i]))
                      const renderJumpRow = (i: number) => {
                        const isCurrentScene = i === sceneIdx
                        const isBookmarked = i === bookmarkedSceneIndex
                        const listScene = scenes?.[i]
                        const isListPromo = isPromoCinematicScene(listScene)
                        const mark = navigationTimeline.marks[i]
                        const score = listScene?.audienceAnalysis?.score
                        const hasScore = typeof score === 'number'
                        return (
                          <button
                            key={i}
                            onClick={(e) => {
                              e.stopPropagation()
                              if (onNavigateScene && !isCurrentScene) {
                                onNavigateScene(i)
                              }
                            }}
                            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-left transition-colors ${
                              isCurrentScene
                                ? isListPromo
                                  ? 'bg-fuchsia-600/30 text-fuchsia-200'
                                  : 'bg-purple-600/30 text-purple-300'
                                : 'hover:bg-gray-800 text-gray-300 hover:text-white'
                            }`}
                          >
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded min-w-[32px] text-center ${
                              isCurrentScene
                                ? isListPromo
                                  ? 'bg-fuchsia-500 text-white'
                                  : 'bg-purple-500 text-white'
                                : isListPromo
                                  ? 'bg-fuchsia-900/60 text-fuchsia-200 border border-fuchsia-500/40'
                                  : 'bg-gray-700 text-gray-300'
                            }`}>
                              {sceneNavBadgeLabel(listScene, i, scenes)}
                            </span>
                            <span className="text-xs truncate flex-1" title={sceneHeadingLabel(listScene, i)}>
                              {sceneHeadingLabel(listScene, i)}
                            </span>
                            <span className="text-[10px] tabular-nums text-gray-400 flex-shrink-0">
                              {formatNavigationClock(mark?.durationSeconds ?? 0)}
                            </span>
                            <span
                              className={`text-[10px] font-semibold tabular-nums px-1.5 py-0.5 rounded border flex-shrink-0 min-w-[28px] text-center ${
                                hasScore ? audienceScoreClass(score) : 'bg-gray-800 text-gray-500 border-gray-700'
                              }`}
                              title={hasScore ? `Audience Resonance ${score}` : 'No Audience Resonance score'}
                            >
                              {hasScore ? score : '—'}
                            </span>
                            {isBookmarked && (
                              <Bookmark className="w-3.5 h-3.5 text-amber-400 fill-amber-400 flex-shrink-0" />
                            )}
                            {isCurrentScene && (
                              <CheckCircle className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
                            )}
                          </button>
                        )
                      }
                      return (
                        <>
                          {storyIndices.length > 0 && promoIndices.length > 0 && (
                            <div className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                              Story Scenes ({storyIndices.length})
                            </div>
                          )}
                          <div className="space-y-0.5">{storyIndices.map(renderJumpRow)}</div>
                          {promoIndices.length > 0 && (
                            <div className={storyIndices.length > 0 ? 'pt-1.5 mt-1.5 border-t border-slate-800 space-y-0.5' : 'space-y-0.5'}>
                              <div className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-fuchsia-300/80">
                                Promo Campaigns ({promoIndices.length})
                              </div>
                              {promoIndices.map(renderJumpRow)}
                            </div>
                          )}
                        </>
                      )
                    })()}
                  </div>
                </PopoverContent>
              </Popover>
            )}

            {/* Quick Promo Scene / Campaign Navigation Pill */}
            {(() => {
              const promoEntries = findPromoScenes(scenes)
              if (promoEntries.length === 0 && !onOpenPromo) return null
              const activePromoEntry = promoEntries.find((p) => p.index === sceneIdx) || promoEntries[0]
              return (
                <div className="flex items-center gap-1">
                  {returnStorySceneIdx !== null && onNavigateScene && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onNavigateScene(returnStorySceneIdx)
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-600/60 bg-slate-900/70 px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:border-indigo-400/60 hover:bg-slate-800 hover:text-white transition-colors"
                      title={`Return to ${sceneHeadingLabel(scenes?.[returnStorySceneIdx], returnStorySceneIdx)}`}
                    >
                      <span>← S{returnStorySceneIdx + 1}</span>
                    </button>
                  )}
                  {activePromoEntry && promoEntries.length > 1 ? (
                    <Popover>
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          data-testid="scene-nav-promo-button"
                          onClick={(e) => e.stopPropagation()}
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                            isPromoCinematicScene(scene)
                              ? 'border-fuchsia-400 bg-fuchsia-500/25 text-fuchsia-100'
                              : 'border-fuchsia-500/40 bg-fuchsia-950/40 text-fuchsia-200 hover:bg-fuchsia-500/20'
                          }`}
                          title="Switch between Promo campaigns or open Promo Builder"
                        >
                          <Clapperboard className="w-3 h-3" />
                          <span>Promos ({promoEntries.length})</span>
                          <ChevronDown className="w-2.5 h-2.5 opacity-75" />
                        </button>
                      </PopoverTrigger>
                      <PopoverContent
                        className="w-72 p-2 bg-slate-900 border-slate-700"
                        align="start"
                        sideOffset={8}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-between px-2 py-1 mb-1 border-b border-slate-800">
                          <span className="text-[11px] font-semibold text-fuchsia-200">
                            Promo Campaigns ({promoEntries.length})
                          </span>
                          {onOpenPromo && (
                            <button
                              type="button"
                              onClick={() => onOpenPromo()}
                              className="text-[10px] font-semibold text-fuchsia-300 hover:text-fuchsia-100"
                            >
                              Open Builder
                            </button>
                          )}
                        </div>
                        <div className="space-y-1 max-h-48 overflow-y-auto">
                          {promoEntries.map((entry) => {
                            const isCurrentPromo = entry.index === sceneIdx
                            const mark = navigationTimeline.marks[entry.index]
                            return (
                              <button
                                key={entry.index}
                                type="button"
                                onClick={() => {
                                  if (onNavigateScene && !isCurrentPromo) {
                                    onNavigateScene(entry.index)
                                  } else if (onOpenPromo) {
                                    onOpenPromo()
                                  }
                                }}
                                className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-left text-xs transition-colors ${
                                  isCurrentPromo
                                    ? 'bg-fuchsia-600/30 text-fuchsia-100 border border-fuchsia-500/40'
                                    : 'text-slate-200 hover:bg-slate-800'
                                }`}
                              >
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-fuchsia-900/70 text-fuchsia-200">
                                  P{entry.promoNumber}
                                </span>
                                <span className="truncate flex-1">
                                  {promoSceneDisplayName(entry.scene, entry.promoNumber)}
                                </span>
                                <span className="text-[10px] tabular-nums text-slate-400">
                                  {formatNavigationClock(mark?.durationSeconds ?? 0)}
                                </span>
                                {isCurrentPromo && (
                                  <CheckCircle className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />
                                )}
                              </button>
                            )
                          })}
                        </div>
                      </PopoverContent>
                    </Popover>
                  ) : activePromoEntry ? (
                    <button
                      type="button"
                      data-testid="scene-nav-promo-button"
                      onClick={(e) => {
                        e.stopPropagation()
                        if (onNavigateScene && sceneIdx !== activePromoEntry.index) {
                          onNavigateScene(activePromoEntry.index)
                        } else if (onOpenPromo) {
                          onOpenPromo()
                        }
                      }}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                        isPromoCinematicScene(scene)
                          ? 'border-fuchsia-400 bg-fuchsia-500/25 text-fuchsia-100'
                          : 'border-fuchsia-500/40 bg-fuchsia-950/40 text-fuchsia-200 hover:bg-fuchsia-500/20'
                      }`}
                      title={
                        isPromoCinematicScene(scene)
                          ? 'Open Promo Campaign Planner'
                          : `Navigate to ${promoSceneDisplayName(activePromoEntry.scene, activePromoEntry.promoNumber)}`
                      }
                    >
                      <Clapperboard className="w-3 h-3" />
                      <span>Promo</span>
                    </button>
                  ) : null}
                  {!activePromoEntry && onOpenPromo && (
                    <button
                      type="button"
                      data-testid="scene-nav-promo-button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpenPromo()
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-fuchsia-500/40 bg-fuchsia-950/30 px-2 py-0.5 text-[10px] font-semibold text-fuchsia-200 hover:bg-fuchsia-500/20 transition-colors"
                      title="Create a Promo scene on the workflow"
                    >
                      <Clapperboard className="w-3 h-3" />
                      <span>+ Promo</span>
                    </button>
                  )}
                </div>
              )
            })()}
                </motion.div>
              )}
            </AnimatePresence>
            
            <div className="w-px h-4 bg-gray-700" />

            {/* Scene timing: number, start–end, duration, script total */}
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="flex items-center gap-1.5 bg-indigo-900/30 rounded-full px-2 py-0.5 text-[10px] border border-indigo-700/50 cursor-help">
                    <span className="text-indigo-300 font-semibold">
                      {sceneNavBadgeLabel(scene, sceneIdx, scenes)}
                    </span>
                    <span className="text-gray-500">·</span>
                    <span className="text-gray-300 tabular-nums">
                      {formatNavigationClock(timelineStartSeconds)}–{formatNavigationClock(timelineEndSeconds)}
                    </span>
                    <span className="text-gray-500">·</span>
                    <span className="text-white/80 font-medium tabular-nums">{formatNavigationClock(sceneDurationSeconds)}</span>
                    <span className="text-gray-500">·</span>
                    <span className="text-gray-400 tabular-nums">total {formatNavigationClock(scriptTotalSeconds)}</span>
                  </div>
                </TooltipTrigger>
                <TooltipContent className="bg-gray-900 dark:bg-gray-800 text-white border border-gray-700">
                  <div className="text-xs space-y-0.5">
                    <p>
                      {isPromoCinematicScene(scene)
                        ? `${navigationMark?.beatCount ?? 0} promo ${(navigationMark?.beatCount ?? 0) === 1 ? 'shot' : 'shots'} (exact cut timing)`
                        : `${navigationMark?.beatCount ?? 0} ${(navigationMark?.beatCount ?? 0) === 1 ? 'shot' : 'shots'} × 10s`}
                    </p>
                    <p>Duration: {formatNavigationClock(sceneDurationSeconds)}</p>
                    <p>Starts at: {formatNavigationClock(timelineStartSeconds)}</p>
                    <p>Ends at: {formatNavigationClock(timelineEndSeconds)}</p>
                    <p>Script total: {formatNavigationClock(scriptTotalSeconds)}</p>
                  </div>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>

            <WritersRoomTopImpactPanel
              scenes={Array.isArray(scenes) ? scenes : []}
              onJumpToScene={(sceneIndex) => {
                if (onJumpToImpactScene) onJumpToImpactScene(sceneIndex)
                else onNavigateScene?.(sceneIndex)
              }}
              onToggleApplied={onToggleAudienceRecommendation}
            />

            {onShowReviews && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onShowReviews()
                }}
                disabled={isGeneratingReviews}
                className="flex items-center gap-1 rounded-full border border-purple-500/40 bg-purple-500/10 px-2 py-0.5 text-[10px] font-medium text-purple-200 hover:bg-purple-500/20 disabled:opacity-60"
                title={typeof audienceScore === 'number' ? `Audience Resonance ${audienceScore}` : 'Audience Resonance'}
              >
                {isGeneratingReviews ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Target className="w-3 h-3" />
                )}
                <span>AR</span>
                {typeof audienceScore === 'number' && !isGeneratingReviews && (
                  <span className="tabular-nums font-semibold">{audienceScore}</span>
                )}
              </button>
            )}
          </div>
          
          {/* Right Side: Scene Actions */}
          <div className="flex items-center gap-2">
            {/* Bookmark toggle button */}
            {onBookmarkToggle && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onBookmarkToggle()
                      }}
                      disabled={bookmarkSaving}
                      aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark scene'}
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-full border-2 transition-all shadow-md ${
                        isBookmarked
                          ? 'bg-amber-500/30 border-amber-400 text-amber-200 hover:bg-amber-500/40 hover:border-amber-300 hover:shadow-lg'
                          : 'border-amber-400/50 text-amber-400 hover:border-amber-400 hover:bg-amber-500/20 hover:text-amber-300 hover:shadow-lg'
                      } disabled:opacity-50 disabled:cursor-not-allowed`}
                    >
                      {bookmarkSaving ? (
                        <Loader className="w-4 h-4 animate-spin" />
                      ) : isBookmarked ? (
                        <BookmarkCheck className="w-5 h-5" />
                      ) : (
                        <BookmarkPlus className="w-5 h-5" />
                      )}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent className="bg-gray-900 dark:bg-gray-800 text-white border border-gray-700">
                    {isBookmarked ? 'Remove bookmark' : 'Mark for Resume'}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
          </div>
        </div>

        {!sceneNavigationCollapsed && sceneNavigationView === 'timeline' && totalScenes && totalScenes > 1 && (
          <div
            ref={timelineStripRef}
            className="mt-2 w-full min-w-0 overflow-x-auto overscroll-x-contain pb-1"
            style={{ scrollbarWidth: 'thin' }}
            onWheel={(e) => e.stopPropagation()}
          >
            <div className="flex w-max gap-1.5">
              {navigationTimeline.marks.map((mark) => {
                const isCurrentScene = mark.index === sceneIdx
                const listScene = scenes?.[mark.index]
                const isListPromo = isPromoCinematicScene(listScene)
                const score = listScene?.audienceAnalysis?.score
                const hasScore = typeof score === 'number'
                const chipWidth = Math.max(96, mark.beatCount * 12)
                return (
                  <button
                    key={mark.index}
                    type="button"
                    data-scene-nav-selected={isCurrentScene ? 'true' : undefined}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (onNavigateScene && !isCurrentScene) {
                        onNavigateScene(mark.index)
                      }
                    }}
                    style={{ width: chipWidth }}
                    className={`flex-shrink-0 rounded-lg border px-2 py-1.5 text-left transition-colors ${
                      isCurrentScene
                        ? isListPromo
                          ? 'bg-fuchsia-600/30 border-fuchsia-500 text-fuchsia-100'
                          : 'bg-purple-600/30 border-purple-500 text-purple-100'
                        : isListPromo
                          ? 'bg-fuchsia-950/30 border-fuchsia-500/30 text-fuchsia-200 hover:border-fuchsia-400/60 hover:text-white'
                          : 'bg-slate-900/60 border-white/10 text-gray-300 hover:border-white/30 hover:text-white'
                    }`}
                    title={sceneHeadingLabel(listScene, mark.index)}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className={`text-[10px] font-bold px-1 py-0.5 rounded ${
                        isCurrentScene
                          ? isListPromo
                            ? 'bg-fuchsia-500 text-white'
                            : 'bg-purple-500 text-white'
                          : isListPromo
                            ? 'bg-fuchsia-900/70 text-fuchsia-200'
                            : 'bg-gray-700 text-gray-300'
                      }`}>
                        {sceneNavBadgeLabel(listScene, mark.index, scenes)}
                      </span>
                      <span
                        className={`text-[10px] font-semibold tabular-nums px-1 py-0.5 rounded border ${
                          hasScore ? audienceScoreClass(score) : 'bg-gray-800 text-gray-500 border-gray-700'
                        }`}
                      >
                        {hasScore ? score : '—'}
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] truncate">{sceneHeadingLabel(listScene, mark.index)}</p>
                    <p className="text-[10px] tabular-nums text-gray-400">{formatNavigationClock(mark.startSeconds)}</p>
                  </button>
                )
              })}
              {onOpenPromo && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpenPromo()
                  }}
                  className="flex-shrink-0 flex flex-col items-center justify-center rounded-lg border border-dashed border-fuchsia-500/40 bg-fuchsia-950/20 px-3 py-1.5 text-fuchsia-200 hover:border-fuchsia-400 hover:bg-fuchsia-950/40 transition-colors"
                  title="Create or manage Promo campaigns"
                >
                  <Clapperboard className="w-4 h-4 text-fuchsia-300" />
                  <span className="mt-1 text-[10px] font-semibold">+ Promo</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Scene title, then one action row: score, recommendations, Polish, Scene Director, language, Scene Agent */}
        <div className="mt-2 flex flex-col gap-1.5">
          {!sceneTitleCollapsed && (
            <div
              className="flex items-start gap-2 min-w-0 cursor-pointer hover:bg-white/5 -mx-2 px-2 py-1 rounded-lg transition-colors"
              onClick={toggleOpen}
            >
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setSceneTitleCollapsed?.(!sceneTitleCollapsed)
                      }}
                      className="p-1.5 text-gray-400 hover:text-white hover:bg-white/10 rounded-full transition-colors shrink-0"
                      aria-expanded={!sceneTitleCollapsed}
                      aria-controls="production-studio-scene-title production-studio-scene-description"
                      aria-label={tStudio('hideSceneTitle')}
                      title={tStudio('hideSceneTitle')}
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent className="bg-gray-900 dark:bg-gray-800 text-white border border-gray-700">
                    {tStudio('hideSceneTitle')}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p id="production-studio-scene-title" className="text-xl font-semibold text-white leading-tight">
                    {isPromoCinematicScene(scene)
                      ? `${sceneNavBadgeLabel(scene, sceneIdx, scenes)}: ${promoSceneDisplayName(scene)}`
                      : `SCENE ${sceneNumber}: ${formattedHeading}`}
                  </p>
                  {isPromoCinematicScene(scene) && (
                    <>
                      <span className="inline-flex items-center gap-1 rounded-full border border-fuchsia-500/40 bg-fuchsia-500/15 px-2.5 py-0.5 text-[11px] font-medium text-fuchsia-200">
                        Shared + Original Promo Shots
                      </span>
                      {returnStorySceneIdx !== null && onNavigateScene && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onNavigateScene(returnStorySceneIdx)
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-600/60 bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 hover:text-white transition-colors"
                          title={`Return to ${sceneHeadingLabel(scenes?.[returnStorySceneIdx], returnStorySceneIdx)}`}
                        >
                          ← Scene {returnStorySceneIdx + 1}
                        </button>
                      )}
                      {onOpenPromo && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onOpenPromo()
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-fuchsia-500/40 bg-fuchsia-950/50 px-2.5 py-1 text-xs font-medium text-fuchsia-200 hover:bg-fuchsia-900/60 transition-colors"
                        >
                          <Clapperboard className="w-3.5 h-3.5" />
                          Campaign Planner
                        </button>
                      )}
                    </>
                  )}
                </div>
                {sceneDescriptionText && (
                  <p id="production-studio-scene-description" className="text-sm text-slate-400 leading-relaxed pr-4">
                    {sceneDescriptionText}
                  </p>
                )}
              </div>
            </div>
          )}

          {(sceneTitleCollapsed || !isOutline) && (
            <div
              className={`flex flex-wrap items-center gap-2 ${sceneTitleCollapsed ? 'cursor-pointer' : ''}`}
              onClick={sceneTitleCollapsed ? toggleOpen : undefined}
            >
              {sceneTitleCollapsed && (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setSceneTitleCollapsed?.(!sceneTitleCollapsed)
                        }}
                        className="p-1.5 text-gray-400 hover:text-white hover:bg-white/10 rounded-full transition-colors shrink-0"
                        aria-expanded={!sceneTitleCollapsed}
                        aria-controls="production-studio-scene-title production-studio-scene-description"
                        aria-label={tStudio('showSceneTitle')}
                        title={tStudio('showSceneTitle')}
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent className="bg-gray-900 dark:bg-gray-800 text-white border border-gray-700">
                      {tStudio('showSceneTitle')}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}

              {!isOutline && (
                <>
                  <div className="flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    {scene.audienceAnalysis?.score !== undefined ? (
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span
                              className={`${sceneToolbarControl} font-semibold border ${
                                scene.audienceAnalysis.score >= 80
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                                  : scene.audienceAnalysis.score >= 60
                                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50'
                                    : 'bg-rose-500/20 text-rose-300 border-rose-400/50'
                              }`}
                            >
                              <Users className="w-3.5 h-3.5" />
                              <span className="tabular-nums">{scene.audienceAnalysis.score}</span>
                              {scene.audienceAnalysis.previousScore !== undefined && scene.audienceAnalysis.previousScore !== scene.audienceAnalysis.score && (() => {
                                const delta = scene.audienceAnalysis.score - scene.audienceAnalysis.previousScore!
                                return (
                                  <span className={`text-[10px] font-bold tabular-nums ${delta > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                    {delta > 0 ? `▲+${delta}` : `▼${delta}`}
                                  </span>
                                )
                              })()}
                              {hasHighImpactIssue && (
                                <span className="flex items-center justify-center h-4 px-1.5 text-[9px] font-bold uppercase tracking-wide bg-rose-500/30 text-rose-200 border border-rose-400/50 rounded-full">
                                  High impact
                                </span>
                              )}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent className="bg-gray-900/95 backdrop-blur-sm text-white border border-gray-700/50 max-w-xs shadow-xl">
                            <div className="space-y-2 p-1">
                              <div className="flex items-center gap-2">
                                <p className="text-sm font-semibold">Audience Resonance: {scene.audienceAnalysis.score}/100</p>
                                {scene.audienceAnalysis.previousScore !== undefined && scene.audienceAnalysis.previousScore !== scene.audienceAnalysis.score && (() => {
                                  const delta = scene.audienceAnalysis.score - scene.audienceAnalysis.previousScore!
                                  return (
                                    <span className={`text-xs font-bold ${delta > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                      ({delta > 0 ? `+${delta}` : delta} from {scene.audienceAnalysis.previousScore})
                                    </span>
                                  )
                                })()}
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-700/50 text-gray-300">
                                  Pacing: {scene.audienceAnalysis.pacing}
                                </span>
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-700/50 text-gray-300">
                                  Tension: {scene.audienceAnalysis.tension}
                                </span>
                              </div>
                              <p className="text-[11px] text-gray-400 leading-relaxed">{scene.audienceAnalysis.notes}</p>
                            </div>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    ) : onAnalyzeScene ? (
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                onAnalyzeScene(sceneIdx)
                              }}
                              disabled={analyzingSceneIndex === sceneIdx}
                              className={`${sceneToolbarControl} font-medium border border-indigo-400/50 bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30 hover:border-indigo-400/70`}
                            >
                              {analyzingSceneIndex === sceneIdx ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>Analyzing...</span>
                                </>
                              ) : (
                                <>
                                  <Users className="w-3.5 h-3.5" />
                                  <span>Analyze</span>
                                </>
                              )}
                            </button>
                          </TooltipTrigger>
                          <TooltipContent className="bg-gray-900 text-white border border-gray-700">
                            <p className="text-xs">Run Audience Resonance Analysis on this scene</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    ) : null}
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              onRecommendationsOpenChange?.(true)
                            }}
                            className={`${sceneToolbarControl} font-medium border border-violet-400/50 bg-violet-500/20 text-violet-200 hover:bg-violet-500/30 hover:border-violet-400/70`}
                          >
                            <Lightbulb className="w-3.5 h-3.5" />
                            <span>{tStudio('recommendations')}</span>
                            {pendingRecommendationCount(scene.audienceAnalysis, scene.polishAnalysis) > 0 && (
                              <span className="flex items-center justify-center h-4 min-w-4 px-1 text-[10px] font-bold bg-violet-500/40 text-violet-100 rounded-full tabular-nums">
                                {pendingRecommendationCount(scene.audienceAnalysis, scene.polishAnalysis)}
                              </span>
                            )}
                          </button>
                        </TooltipTrigger>
                        <TooltipContent className="bg-gray-900 text-white border border-gray-700">
                          <p className="text-xs">{tStudio('recommendationsTooltip')}</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>

                  <div className="ml-auto flex flex-wrap items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                    {onEditScene && (
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                onEditScene(sceneIdx)
                              }}
                              className={`${sceneToolbarControl} font-medium border border-cyan-500/45 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20 hover:border-cyan-400/60`}
                            >
                              <Compass className="w-3.5 h-3.5 text-cyan-300" />
                              Scene Director
                            </button>
                          </TooltipTrigger>
                          <TooltipContent className="bg-gray-900 dark:bg-gray-800 text-white border border-gray-700">
                            {ASSISTANT.tooltip}
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    )}
                    <GroupedLanguageSelector
                      value={normalizeStreamLanguage(selectedLanguage)}
                      onValueChange={(code) => onLanguageChange?.(code)}
                      filterCodes={addedSceneLanguages}
                      size="sm"
                      intent="navigate"
                      showFlags
                      formatName={(lang) => streamLanguageLabel(lang.code, lang.name)}
                      placeholder="Select language..."
                      className="border-slate-600 bg-transparent text-slate-200"
                    />
                    {languagesNotYetAdded.length > 0 && (
                      <GroupedLanguageSelector
                        value=""
                        onValueChange={handleAddSceneLanguage}
                        filterCodes={languagesNotYetAdded}
                        size="sm"
                        intent="generate"
                        placeholder="+ Add Language"
                        className="w-auto min-w-[135px] border-indigo-500/50 bg-indigo-950/40 text-indigo-200"
                      />
                    )}
                    {/* Generate All — audio + frames in parallel */}
                    {activeStep && (() => {
                      const voicesReady = productionReadiness?.isAudioReady ?? true
                      const hasNarrationVoice = productionReadiness?.hasNarrationVoice ?? true
                      const missingVoices = productionReadiness?.charactersMissingVoices || []
                      const laneBusy = isExpressAudioRunning || !!isExpressRunning
                      const canOpen =
                        !laneBusy &&
                        !shotDirectionRunning &&
                        voicesReady &&
                        hasNarrationVoice &&
                        (!!onExpressSceneGenerate || expressAudioItems.length > 0)
                      const isDisabled = !canOpen

                      const button = (
                        <button
                          type="button"
                          disabled={isDisabled}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (canOpen) setExpressGenerateAllDialogOpen(true)
                          }}
                          className={`${sceneToolbarControl} font-medium bg-indigo-600 text-white hover:bg-indigo-500`}
                        >
                          {laneBusy ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Scene Agent...
                            </>
                          ) : (
                            <>
                              <Zap className="w-3.5 h-3.5" />
                              Scene Agent
                              {(!voicesReady || !hasNarrationVoice) && (
                                <span className="text-amber-200">⚠</span>
                              )}
                            </>
                          )}
                        </button>
                      )

                      if (!voicesReady || !hasNarrationVoice) {
                        return (
                          <TooltipProvider delayDuration={200}>
                            <Tooltip>
                              <TooltipTrigger asChild>{button}</TooltipTrigger>
                              <TooltipContent side="bottom" className="bg-gray-900 dark:bg-gray-800 text-white border border-gray-700 max-w-xs">
                                <div className="space-y-1">
                                  <p className="font-medium text-amber-400 flex items-center gap-1.5">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    Voice Setup Required
                                  </p>
                                  {!hasNarrationVoice && (
                                    <p className="text-xs text-gray-300">• Assign a narrator voice</p>
                                  )}
                                  {missingVoices.length > 0 && (
                                    <p className="text-xs text-gray-300">
                                      • Assign voices to: {missingVoices.slice(0, 3).join(', ')}
                                      {missingVoices.length > 3 && ` +${missingVoices.length - 3} more`}
                                    </p>
                                  )}
                                </div>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        )
                      }

                      return button
                    })()}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
        
        {!isOutline && (
          <SceneRecommendationsDialog
            open={recommendationsOpen}
            onOpenChange={(open) => onRecommendationsOpenChange?.(open)}
            sceneNumber={sceneNumber}
            sceneHeading={formattedHeading}
            audienceAnalysis={scene.audienceAnalysis}
            polishAnalysis={scene.polishAnalysis ?? null}
            sceneIndex={sceneIdx}
            isAnalyzing={analyzingSceneIndex === sceneIdx}
            isPolishing={polishingSceneIndex === sceneIdx}
            onAnalyze={onAnalyzeScene}
            onPolish={onPolishScene ? () => void handlePolishClick() : undefined}
            onToggleAudienceRecommendation={onToggleAudienceRecommendation}
            onTogglePolishRecommendation={onTogglePolishRecommendation}
            onEditWithAudienceRecommendations={
              onEditSceneWithRecommendations
                ? (idx, recs) =>
                    onEditSceneWithRecommendations(idx, recs, { recSource: 'audience' })
                : undefined
            }
            onEditWithPolishRecommendations={
              onEditSceneWithRecommendations
                ? (idx, recs) =>
                    onEditSceneWithRecommendations(idx, recs, {
                      revisionDepth: 'light',
                      recSource: 'polish',
                    })
                : undefined
            }
            onEditScene={onEditScene}
          />
        )}


        {/* Next Step CTA Banner — contextual workflow guidance (Writer's Room only) */}
        {!isOutline && isWorkflowOpen && (() => {
          const wfState: WorkflowState = buildWorkflowState(
            scene,
            sceneProductionData,
            {
              activeTab: activeSceneTab === 'video' || activeSceneTab === 'mixer' || activeSceneTab === 'streams'
                ? 'callAction'
                : 'dialogueAction',
              language: selectedLanguage,
            }
          )
          return (
            <WorkflowNextStepBanner
              workflowState={wfState}
              className="mt-2 mb-1"
              onAction={(actionId, targetTab) => {
                if (targetTab === 'callAction') setActiveSceneTab('video')
                if (targetTab === 'dialogueAction') setActiveSceneTab('direction')
                if (!isWorkflowOpen && onWorkflowOpenChange) {
                  onWorkflowOpenChange(true)
                }
              }}
            />
          )
        })()}

      </div>

      {/* Collapsible Content */}
      {isWorkflowOpen && (
        <div className="mt-3">
          {/* Prompt textarea hidden - accessible via drawer/builder */}
          
          {/* Validation Info Display */}
          {(() => {
            // Only show warning if validation failed and not dismissed
            const shouldShowWarning = validationInfo && 
              validationInfo.passed === false && 
              validationInfo.warning && 
              !validationInfo.dismissed

            // Show success indicator if validation passed with high confidence (≥90%) and not dismissed
            const shouldShowSuccess = validationInfo && 
              validationInfo.passed === true && 
              validationInfo.confidence >= 90 &&
              !validationInfo.dismissed

            if (shouldShowWarning) {
              return (
                <div className="mb-3 p-3 bg-amber-500/20 border border-amber-500/50 rounded-lg">
                  {/* Clickable Header with Warning Icon */}
                  <div 
                    className="flex items-center justify-between cursor-pointer hover:bg-amber-500/10 -m-3 p-3 rounded-lg transition-colors"
                    onClick={onToggleWarningExpanded}
                  >
                    <div className="flex items-center gap-2 text-amber-200">
                      <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                      <span className="font-semibold text-sm">
                        Character Reference Not Applied ({validationInfo.confidence}% match)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <ChevronDown className={`w-4 h-4 text-amber-300 transition-transform ${isWarningExpanded ? '' : 'rotate-180'}`} />
                    </div>
                  </div>
                  
                  {/* Collapsible Details */}
                  {isWarningExpanded && (
                    <div className="mt-2 pl-7 text-sm">
                      <div className="text-amber-300/80">{validationInfo.warning}</div>
                      <div className="flex items-center gap-2 mt-3">
                        <div className="text-amber-300/80">
                          💡 Try regenerating with Max quality or upload a different reference image for better results.
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            onDismissValidationWarning?.()
                          }}
                          className="ml-auto px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white text-xs rounded transition-colors"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            }

            if (shouldShowSuccess) {
              return (
                <div className="mb-3 p-2 bg-green-500/20 border border-green-500/50 rounded-lg">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-green-200 text-sm">
                      <Check className="w-4 h-4 flex-shrink-0" />
                      <span>Character reference verified ({validationInfo.confidence}% match)</span>
                    </div>
                    <button
                      onClick={() => onDismissValidationWarning?.()}
                      className="text-green-300 hover:text-green-100 text-xs"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              )
            }

            return null
          })()}
          
          {/* Tab Content Container - Dynamic Viewport-Fitted Scene Workflow Window */}
          {!isOutline && (
            <div className="mt-3">
              <div
                ref={workflowWindowRef}
                data-testid="scene-workflow-window"
                data-workflow-fullscreen={workflowFullscreen ? 'true' : 'false'}
                className={
                  workflowFullscreen
                    ? 'fixed inset-0 z-40 flex h-dvh w-screen flex-col overflow-hidden bg-slate-950 p-3 sm:p-4 shadow-2xl'
                    : 'flex max-h-[calc(100dvh-10.5rem)] min-h-[24rem] flex-col overflow-hidden rounded-xl border border-slate-700/60 bg-slate-900/50 p-3 sm:p-4 shadow-lg'
                }
              >
                {/* Staleness Warning Banner */}
                {(() => {
                  // Direction is now hidden, so show Direction stale warning on Frame tab too
                  const directionStale = activeWorkflowTab === 'storyboardPreViz' && stepStaleness.directorsChair
                  const imageStale = activeWorkflowTab === 'storyboardPreViz' && stepStaleness.storyboardPreViz
                  const preVisStale = activeWorkflowTab === 'storyboardPreViz' && stepStaleness.preVisSync
                  
                  if (!directionStale && !imageStale && !preVisStale) return null
                  
                  const staleStepKey = directionStale
                    ? 'directorsChair'
                    : preVisStale
                      ? 'preVisSync'
                      : 'storyboardPreViz'
                  
                  return (
                    <div className="mb-2 shrink-0 p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg">
                      <div className="flex items-center gap-2 text-amber-300">
                        <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                        <span className="text-sm font-medium">
                          {directionStale
                            ? 'Script has changed. Re-edit the scene to refresh direction, or continue with the current summary.'
                            : preVisStale
                              ? stepStaleness.preVisPromptsOnly
                                ? 'Frame prompts are out of date with this scene’s shot direction. Update them before regenerating frames.'
                                : 'Script has changed since pre-vis was generated — update frame prompts before regenerating. Shot direction edits update prompts automatically.'
                              : 'Direction has changed. Consider regenerating Frame.'}
                        </span>
                        <div className="ml-auto flex items-center gap-2">
                          {(preVisStale || imageStale) && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              if (preVisStale && onSyncPreVisToScript) {
                                void onSyncPreVisToScript(sceneIdx)
                              } else if (imageStale && onGenerateImage) {
                                onGenerateImage(sceneIdx)
                              }
                            }}
                            className="px-2 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs rounded border border-amber-500/40 transition-colors"
                          >
                            {preVisStale
                                ? 'Update Pre-vis Frames'
                                : 'Regenerate Frame'}
                          </button>
                          )}
                          {onDismissStaleWarning && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                onDismissStaleWarning(sceneIdx, staleStepKey)
                              }}
                              className="px-2 py-1 text-amber-300/70 hover:text-amber-200 text-xs transition-colors"
                              title="Dismiss this warning"
                            >
                              Dismiss
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })()}
                
                {(
                  <div className="flex min-h-0 flex-1 flex-col gap-2">
                  {!workflowFullscreen && (() => {
                    const mood = scene.sceneDirection?.mood || scene.mood
                    const intent = scene.sceneDirection?.intent || scene.objective
                    const pacing = scene.sceneDirection?.pacing || scene.pacing
                    const tone = scene.sceneDirection?.tone || scene.tone
                    const contextBits = [
                      mood ? { label: 'Mood', value: String(mood) } : null,
                      intent ? { label: 'Intent', value: String(intent) } : null,
                      pacing ? { label: 'Pacing', value: String(pacing), capitalize: true } : null,
                      tone ? { label: 'Tone', value: String(tone) } : null,
                    ].filter((bit): bit is { label: string; value: string; capitalize?: boolean } => bit !== null)
                    if (contextBits.length === 0) return null
                    return (
                      <p className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                        {contextBits.map((bit) => (
                          <span key={bit.label} className="inline-flex min-w-0 items-center gap-1">
                            <span className="text-[10px] uppercase tracking-wide text-slate-500">{bit.label}</span>
                            <span className={`truncate text-slate-300 ${bit.capitalize ? 'capitalize' : ''}`}>{bit.value}</span>
                          </span>
                        ))}
                      </p>
                    )
                  })()}

                  {(() => {
                    const workflowSceneId = scene.sceneId || scene.id || `scene-${sceneIdx}`
                    return (
                    <>
                    <DirectorWorkflow
                      sceneId={workflowSceneId}
                      sceneNumber={sceneNumber}
                      projectId={projectId ?? ''}
                      scenes={scenes}
                      script={script}
                      onScriptChange={onScriptChange}
                      artStyleId={promptComposition.artStyleAnchor}
                      productionData={sceneProductionData ?? null}
                      sceneImageUrl={scene.imageUrl}
                      onOpenPreVis={() => setActiveSceneTab('previs')}
                      onPlayScene={
                        onOpenScreeningRoom
                          ? () => onOpenScreeningRoom(sceneIdx, 'beats')
                          : undefined
                      }
                      onDirectBeat={(beatId, options) => {
                        setDirectBeatInstruction('')
                        setDirectBeatPatch(null)
                        setDirectBeatSafety(options?.safety === true)
                        setDirectBeatId(beatId)
                      }}
                      onUsePrevClipEndFrameAsStart={
                        onUsePrevClipEndFrameAsStart
                          ? (beatId, opts) => onUsePrevClipEndFrameAsStart(sceneIdx, beatId, opts)
                          : undefined
                      }
                      selectedBeatId={selectedBeatId}
                      onSelectBeat={setSelectedBeatId}
                      scene={directorWorkflowScene}
                      guideCharacters={directorGuideCharacters}
                      characters={directorCharacters}
                      sceneReferences={sceneReferences}
                      objectReferences={objectReferences}
                      locationReferences={locationReferences}
                      onSaveStudioLocation={onSaveStudioLocation}
                      onGenerate={onSegmentGenerate || (async () => {})}
                      onSegmentUpload={
                        onSegmentUpload
                          ? (segmentId, file, options) =>
                              onSegmentUpload(workflowSceneId, segmentId, file, options)
                          : undefined
                      }
                      onRenderedSceneUrlChange={onRenderedSceneUrlChange ? (url) => onRenderedSceneUrlChange(workflowSceneId, url) : undefined}
                      onProductionDataChange={onProductionDataChange ? handleDirectorProductionDataChange : undefined}
                      sceneIndex={sceneIdx}
                      onGenerateSceneAudio={onGenerateSceneAudio ? (idx, audioType, characterName, dialogueIndex, language) => onGenerateSceneAudio(idx, audioType, characterName, dialogueIndex, language) : undefined}
                      onGenerateLanguageStream={onGenerateLanguageStream}
                      isGeneratingAudio={isGeneratingAudio}
                      onSaveEditedKeyframe={onEditFrame}
                      onRegenerateStill={
                        onGenerateSegmentFrames
                          ? (sceneId, segmentId) => {
                              void onGenerateSegmentFrames(sceneId, segmentId, 'start', {
                                fromDialog: true,
                              })
                            }
                          : undefined
                      }
                      onModerationReport={onModerationReport}
                      onVideoRunReport={onVideoRunReport}
                      onVideoRunCancelReady={onVideoRunCancelReady}
                      onSceneRenderQueued={onSceneRenderQueued}
                      videoGenerationQuality={videoGenerationQuality}
                      onVideoGenerationQualityChange={onVideoGenerationQualityChange}
                      videoGenerationMode={videoGenerationMode}
                      onVideoGenerationModeChange={onVideoGenerationModeChange}
                      videoSourceMethod={videoSourceMethod}
                      onVideoSourceMethodChange={onVideoSourceMethodChange}
                      projectAspectRatio={projectAspectRatio}
                      projectStreams={projectStreams}
                      selectedLanguage={selectedLanguage}
                      onLanguageChange={onLanguageChange}
                      sceneTranslations={storedTranslations}
                      isUpdatingPrompts={isUpdatingPrompts}
                    >
                    {(slots) => (
                    <>
                    <Tabs
                      value={activeSceneTab}
                      onValueChange={(v) => {
                        setActiveSceneTab(v as ProductionWorkflowTab)
                        if (!workflowFullscreen) {
                          requestAnimationFrame(() => {
                            workflowWindowRef.current?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'nearest',
                            })
                          })
                        }
                      }}
                      className="flex min-h-0 flex-1 flex-col w-full"
                    >
                      <div
                        data-testid="scene-workflow-menu-bar"
                        className="flex shrink-0 flex-col gap-1 rounded-lg border border-indigo-500/40 bg-slate-950 px-2 py-1.5 shadow-md"
                      >
                        <div className="flex items-center justify-between gap-2">
                          {workflowFullscreen && (
                            <div
                              data-testid="scene-workflow-fullscreen-header"
                              className="flex shrink-0 items-center gap-1.5 border-r border-slate-800 pr-2.5"
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  if (onNavigateScene && sceneIdx > 0) {
                                    onNavigateScene(sceneIdx - 1)
                                  }
                                }}
                                disabled={sceneIdx === 0}
                                aria-label="Previous scene"
                                title="Previous scene (Alt+←)"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-700/80 bg-slate-900 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                              >
                                <ChevronLeft className="h-3.5 w-3.5" />
                              </button>
                              {totalScenes && totalScenes > 1 && Array.isArray(scenes) ? (
                                <select
                                  aria-label="Jump to scene"
                                  value={sceneIdx}
                                  onChange={(e) => {
                                    const nextIdx = Number(e.target.value)
                                    if (Number.isFinite(nextIdx) && onNavigateScene) {
                                      onNavigateScene(nextIdx)
                                    }
                                  }}
                                  title={sceneNavOptionLabel(scene, sceneIdx, totalScenes, scenes)}
                                  className="h-8 max-w-[11rem] sm:max-w-[15rem] lg:max-w-[19rem] rounded-md border border-indigo-500/40 bg-slate-900 px-2.5 py-0 text-xs font-semibold leading-normal text-white focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
                                >
                                  {scenes.map((listScene: any, idx: number) => (
                                    <option key={idx} value={idx}>
                                      {sceneNavOptionLabel(listScene, idx, totalScenes, scenes)}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span
                                  className="inline-flex h-8 max-w-[11rem] sm:max-w-[15rem] items-center truncate rounded-md border border-indigo-500/40 bg-slate-900 px-2.5 py-0 text-xs font-semibold leading-normal text-white"
                                  title={sceneNavOptionLabel(scene, sceneIdx, totalScenes ?? 1, scenes)}
                                >
                                  {sceneNavBadgeLabel(scene, sceneIdx, scenes)}: {formattedHeading}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  if (onNavigateScene && totalScenes && sceneIdx < totalScenes - 1) {
                                    onNavigateScene(sceneIdx + 1)
                                  }
                                }}
                                disabled={!totalScenes || sceneIdx >= totalScenes - 1}
                                aria-label="Next scene"
                                title="Next scene (Alt+→)"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-700/80 bg-slate-900 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                              >
                                <ChevronRight className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}

                          {/* 5 Clustered Macro Stages (Prep · Sound · Visuals · Review · Deliver) */}
                          <div className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
                            <div
                              role="group"
                              aria-label="Scene workflow stages"
                              data-testid="scene-macro-stage-bar"
                              className="inline-flex h-auto w-max min-w-full flex-nowrap items-center gap-1 p-0.5"
                            >
                              {(() => {
                                const flowBadge = getBestSceneFlowDirectorBadge(
                                  scene,
                                  selectedLanguage
                                )
                                const prepNeedsAttention =
                                  missingSceneReferenceCount > 0 || staleSceneReferenceCount > 0
                                const soundNeedsAttention =
                                  audioTabStats.total > 0 &&
                                  audioTabStats.ready < audioTabStats.total
                                const visualsClipPending =
                                  slots.clipStats.total > 0 &&
                                  slots.clipStats.rendered < slots.clipStats.total

                                return SCENE_MACRO_STAGES.map((stage) => {
                                  const isActive = activeMacroStage === stage.id
                                  const StageIcon =
                                    stage.id === 'prep'
                                      ? Library
                                      : stage.id === 'sound'
                                        ? Volume2
                                        : stage.id === 'visuals'
                                          ? Film
                                          : stage.id === 'review'
                                            ? Eye
                                            : Clapperboard

                                  let stagePill: React.ReactNode = null
                                  if (stage.id === 'prep' && sceneRequiredReferences.length > 0) {
                                    stagePill = (
                                      <span
                                        className={`text-[10px] font-medium ${
                                          prepNeedsAttention ? 'text-amber-400' : 'opacity-70'
                                        }`}
                                      >
                                        ({sceneRequiredReferences.length - missingSceneReferenceCount}/
                                        {sceneRequiredReferences.length})
                                      </span>
                                    )
                                  } else if (stage.id === 'sound' && sceneBeatsForTabs.length > 0) {
                                    stagePill = (
                                      <span
                                        className={`text-[10px] font-medium ${
                                          soundNeedsAttention ? 'text-amber-400' : 'opacity-70'
                                        }`}
                                      >
                                        ({audioTabStats.total > 0
                                          ? `${audioTabStats.ready}/${audioTabStats.total}`
                                          : sceneBeatsForTabs.length})
                                      </span>
                                    )
                                  } else if (
                                    stage.id === 'visuals' &&
                                    (preVisFrameStats.total > 0 || slots.clipStats.total > 0)
                                  ) {
                                    stagePill = (
                                      <span
                                        className={`text-[10px] font-medium ${
                                          visualsClipPending ? 'text-amber-300' : 'opacity-75'
                                        }`}
                                      >
                                        ({preVisFrameStats.withImage}/{preVisFrameStats.total}
                                        {slots.clipStats.total > 0
                                          ? ` · ${slots.clipStats.rendered}/${slots.clipStats.total}`
                                          : ''}
                                        )
                                      </span>
                                    )
                                  } else if (stage.id === 'review' && flowBadge) {
                                    stagePill = (
                                      <span
                                        title={`Latest ${flowBadge.stageLabel} review (${selectedLanguage.toUpperCase()}): ${flowBadge.score}/100`}
                                        className="text-[10px] font-semibold text-emerald-300"
                                      >
                                        ({flowBadge.stageLabel} {flowBadge.score})
                                      </span>
                                    )
                                  } else if (stage.id === 'deliver' && slots.streamCount > 0) {
                                    stagePill = (
                                      <span className="text-[10px] font-medium text-cyan-300">
                                        ({slots.streamCount})
                                      </span>
                                    )
                                  }

                                  return (
                                    <button
                                      key={stage.id}
                                      type="button"
                                      data-testid={`scene-stage-${stage.id}`}
                                      aria-pressed={isActive}
                                      title={stage.description}
                                      onClick={() => handleSelectMacroStage(stage.id)}
                                      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-xs transition-colors cursor-pointer ${
                                        isActive
                                          ? 'bg-indigo-600 font-bold text-white shadow-sm'
                                          : 'font-medium text-slate-300 hover:bg-slate-800/80 hover:text-white'
                                      }`}
                                    >
                                      <span
                                        className={`text-[10px] font-mono ${
                                          isActive ? 'text-indigo-200' : 'text-slate-500'
                                        }`}
                                      >
                                        {stage.stepNumber}.
                                      </span>
                                      <StageIcon className="h-3.5 w-3.5 shrink-0" />
                                      <span>{stage.label}</span>
                                      {stagePill}
                                    </button>
                                  )
                                })
                              })()}
                            </div>
                          </div>

                          {setWorkflowFullscreen && (
                            <div className="flex shrink-0 items-center border-l border-slate-800 pl-1.5">
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        setWorkflowFullscreen(!workflowFullscreen)
                                      }}
                                      aria-label={
                                        workflowFullscreen
                                          ? 'Exit scene workflow fullscreen'
                                          : 'Open scene workflow in fullscreen window'
                                      }
                                      aria-pressed={workflowFullscreen}
                                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-0 text-xs font-medium leading-normal text-indigo-200 transition-colors hover:bg-indigo-500/25 hover:text-white"
                                    >
                                      {workflowFullscreen ? (
                                        <>
                                          <Minimize2 className="h-3.5 w-3.5 shrink-0" />
                                          <span className="hidden sm:inline">Exit Fullscreen</span>
                                        </>
                                      ) : (
                                        <>
                                          <Maximize2 className="h-3.5 w-3.5 shrink-0" />
                                          <span className="hidden sm:inline">Fullscreen</span>
                                        </>
                                      )}
                                    </button>
                                  </TooltipTrigger>
                                  <TooltipContent className="bg-gray-900 dark:bg-gray-800 text-white border border-gray-700">
                                    {workflowFullscreen
                                      ? 'Return scene workflow to standard view (Esc)'
                                      : 'Expand scene workflow to fit fullscreen window'}
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            </div>
                          )}
                        </div>

                        {/* Contextual Sub-Stage Strip (shows only the active macro stage's sub-tabs; collapses on single-tool Review stage) */}
                        <div
                          className={`min-w-0 overflow-x-auto overflow-y-hidden border-t border-slate-800/80 pt-1 ${
                            activeMacroStage === 'review' ? 'hidden' : 'block'
                          }`}
                        >
                          <TabsList
                            aria-label="Scene workflow"
                            className="inline-flex h-auto w-max min-w-full flex-nowrap items-center gap-1 border-0 bg-transparent p-0 text-slate-400"
                          >
                            <TabsTrigger
                              value="direction"
                              className={`${sceneTabTriggerClass} ${
                                activeMacroStage === 'prep' ? '' : 'hidden'
                              }`}
                            >
                              <Film className="w-3.5 h-3.5 shrink-0" />
                              Direction
                            </TabsTrigger>
                            <TabsTrigger
                              value="beats"
                              title="Dialogue and sound effects for each shot"
                              className={`${sceneTabTriggerClass} ${
                                activeMacroStage === 'sound' ? '' : 'hidden'
                              }`}
                            >
                              <FileText className="w-3.5 h-3.5 shrink-0" />
                              Dialogue &amp; SFX
                              {sceneBeatsForTabs.length > 0 && (
                                <span
                                  className={`text-[10px] font-medium ${
                                    audioTabStats.total > 0 && audioTabStats.ready < audioTabStats.total
                                      ? 'text-amber-400'
                                      : 'opacity-60'
                                  }`}
                                >
                                  ({audioTabStats.total > 0 ? `${audioTabStats.ready}/${audioTabStats.total}` : sceneBeatsForTabs.length}
                                  {excludedBeatCount > 0 ? `, ${excludedBeatCount} excluded` : ''})
                                </span>
                              )}
                            </TabsTrigger>
                            <TabsTrigger
                              value="narration"
                              title="Shot-aligned narration overlay, multi-language voiceover, and Cast assignment"
                              className={`${sceneTabTriggerClass} ${
                                activeMacroStage === 'sound' ? '' : 'hidden'
                              }`}
                            >
                              <Mic className="w-3.5 h-3.5 shrink-0" />
                              Narration
                              {sceneNarrationCues.length > 0 && (
                                <span className="text-[10px] font-medium opacity-70">
                                  ({sceneNarrationCues.length})
                                </span>
                              )}
                            </TabsTrigger>
                            <TabsTrigger
                              value="music"
                              className={`${sceneTabTriggerClass} ${
                                activeMacroStage === 'sound' ? '' : 'hidden'
                              }`}
                            >
                              <Music className="w-3.5 h-3.5 shrink-0" />
                              Music
                            </TabsTrigger>
                            <TabsTrigger
                              value="references"
                              className={`${sceneTabTriggerClass} ${
                                activeMacroStage === 'prep' ? '' : 'hidden'
                              }`}
                            >
                              <Library className="w-3.5 h-3.5 shrink-0" />
                              Continuity
                              {sceneRequiredReferences.length > 0 && (
                                <span
                                  className={`text-[10px] font-medium ${missingSceneReferenceCount > 0 || staleSceneReferenceCount > 0 ? 'text-amber-500' : 'opacity-60'}`}
                                >
                                  ({sceneRequiredReferences.length - missingSceneReferenceCount}/
                                  {sceneRequiredReferences.length}
                                  {staleSceneReferenceCount > 0
                                    ? ` · ${staleSceneReferenceCount} outdated`
                                    : ''}
                                  )
                                </span>
                              )}
                            </TabsTrigger>
                            <TabsTrigger
                              value="previs"
                              className={`${sceneTabTriggerClass} ${
                                activeMacroStage === 'visuals' ? '' : 'hidden'
                              }`}
                            >
                              <Clapperboard className="w-3.5 h-3.5 shrink-0" />
                              Stills
                              {preVisFrameStats.total > 0 && (
                                <span className="text-[10px] font-medium opacity-60">
                                  ({preVisFrameStats.withImage}/{preVisFrameStats.total})
                                </span>
                              )}
                            </TabsTrigger>
                            <TabsTrigger value="video"
                              className={`${sceneTabTriggerClass} ${
                                activeMacroStage === 'visuals' ? '' : 'hidden'
                              }`}
                            >
                              <Film className="w-3.5 h-3.5 shrink-0" />
                              Clips
                              {slots.clipStats.total > 0 && (
                                <span
                                  className={`text-[10px] font-medium ${
                                    slots.clipStats.rendered < slots.clipStats.total
                                      ? 'text-amber-400'
                                      : 'opacity-60'
                                  }`}
                                >
                                  ({slots.clipStats.rendered}/{slots.clipStats.total})
                                </span>
                              )}
                            </TabsTrigger>
                            <TabsTrigger value="review"
                              title="FlowDirector — Stage-specific multimodal review for Stills, Clips, and Scene renders before Mixer and Streams"
                              className={`${sceneTabTriggerClass} ${
                                activeMacroStage === 'review' ? '' : 'hidden'
                              }`}
                            >
                              <Eye className="w-3.5 h-3.5 shrink-0" />
                              FlowDirector
                              {(() => {
                                const badge = getBestSceneFlowDirectorBadge(
                                  scene,
                                  selectedLanguage
                                )
                                return badge ? (
                                  <span
                                    title={`Latest ${badge.stageLabel} review (${selectedLanguage.toUpperCase()}): ${badge.score}/100`}
                                    className="text-[10px] font-medium text-emerald-400"
                                  >
                                    ({badge.stageLabel} {badge.score})
                                  </span>
                                ) : null
                              })()}
                            </TabsTrigger>
                            <TabsTrigger value="mixer"
                              className={`${sceneTabTriggerClass} ${
                                activeMacroStage === 'deliver' ? '' : 'hidden'
                              }`}
                            >
                              <Clapperboard className="w-3.5 h-3.5 shrink-0" />
                              Mixer
                            </TabsTrigger>
                            <TabsTrigger
                              value="streams"
                              title="Language versions of this scene"
                              className={`${sceneTabTriggerClass} ${
                                activeMacroStage === 'deliver' ? '' : 'hidden'
                              }`}
                            >
                              <ListVideo className="w-3.5 h-3.5 shrink-0" />
                              Streams
                            </TabsTrigger>
                          </TabsList>
                        </div>
                      </div>

                      <div
                        data-testid="scene-workflow-body"
                        className="mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1"
                      >
                        {isPromoCinematicScene(scene) && sceneBeatsForTabs.length > 0 && (() => {
                          const activePromoBeatIdx = (sceneBeatsForTabs as PromoSceneBeat[]).findIndex(
                            (b) => b.beatId === selectedBeatId
                          )
                          const activePromoBeat = (
                            activePromoBeatIdx >= 0
                              ? (sceneBeatsForTabs[activePromoBeatIdx] as PromoSceneBeat)
                              : (sceneBeatsForTabs[0] as PromoSceneBeat | undefined)
                          )
                          const activePromoShotNum = activePromoBeatIdx >= 0 ? activePromoBeatIdx + 1 : 1
                          const activeSourceSceneIdx =
                            typeof activePromoBeat?.sourceSceneIndex === 'number' &&
                            activePromoBeat.sourceSceneIndex >= 0
                              ? activePromoBeat.sourceSceneIndex
                              : null
                          const activeSourceLongLabel = formatPromoSourceLongLabel(activePromoBeat)
                          return (
                            <div
                              data-testid="promo-shared-shots-bar"
                              className="mb-3 rounded-lg border border-fuchsia-500/35 bg-fuchsia-950/20 px-3 py-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2 text-xs text-fuchsia-100">
                                  <span className="inline-flex items-center gap-1 rounded bg-fuchsia-500/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-fuchsia-200">
                                    Promo Cut • Shared Shots
                                  </span>
                                  {activeSourceLongLabel ? (
                                    <span className="inline-flex items-center gap-1.5 rounded border border-fuchsia-400/40 bg-fuchsia-950/60 px-2 py-0.5 text-[11px] font-semibold text-fuchsia-100">
                                      <span>Promo Shot {activePromoShotNum}</span>
                                      <span className="text-fuchsia-300/70">→</span>
                                      <span className="text-white">{activeSourceLongLabel}</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 rounded border border-amber-400/35 bg-amber-950/40 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                                      Promo Shot {activePromoShotNum} • {activePromoBeat?.isCustomPromoShot ? 'Original Promo Shot (Promo-Owned)' : 'Promo Voiceover / Owned Beat'}
                                    </span>
                                  )}
                                  <span className="text-[11px] text-slate-300">
                                    Updates run here or on the source scene stay synchronized in real time.
                                  </span>
                                  {Array.isArray(scene.campaignLanguages) && scene.campaignLanguages.length > 0 && (
                                    <span className="rounded border border-cyan-500/30 bg-cyan-950/40 px-2 py-0.5 text-[10px] font-medium text-cyan-200">
                                      Languages: {scene.campaignLanguages.map((l: string) => l.toUpperCase()).join(', ')}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {returnStorySceneIdx !== null && onNavigateScene && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        onNavigateScene(returnStorySceneIdx)
                                      }}
                                      className="inline-flex items-center gap-1 rounded border border-slate-600/60 bg-slate-900/90 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 hover:text-white transition-colors"
                                      title={`Return to ${sceneHeadingLabel(scenes?.[returnStorySceneIdx], returnStorySceneIdx)}`}
                                    >
                                      ← Scene {returnStorySceneIdx + 1}
                                    </button>
                                  )}
                                  {activeSourceSceneIdx !== null && onNavigateScene && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        onNavigateScene(activeSourceSceneIdx)
                                      }}
                                      className="inline-flex items-center gap-1 rounded border border-fuchsia-500/40 bg-slate-900/80 px-2 py-1 text-[11px] font-semibold text-fuchsia-200 hover:bg-fuchsia-500/20 hover:text-white transition-colors"
                                      title={`Jump to ${activeSourceLongLabel || `Scene ${activeSourceSceneIdx + 1}`}`}
                                    >
                                      Source: {activeSourceLongLabel || `Scene ${activeSourceSceneIdx + 1}`} ↗
                                    </button>
                                  )}
                                  {onOpenPromo && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        onOpenPromo()
                                      }}
                                      className="inline-flex items-center gap-1 rounded border border-fuchsia-500/40 bg-fuchsia-900/40 px-2 py-1 text-[11px] font-medium text-fuchsia-100 hover:bg-fuchsia-800/50 transition-colors"
                                    >
                                      <Clapperboard className="h-3 w-3" />
                                      Manage Promo Campaigns
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          )
                        })()}

                  {/* Direction */}
                  {hasDirectionTab && (
                  <TabsContent value="direction" className="mt-3 focus-visible:outline-none">
                    <SceneDirectionWorkbench
                      scene={scene}
                      sceneIdx={sceneIdx}
                      scenes={scenes}
                      script={script}
                      onScriptChange={onScriptChange}
                      beats={sceneBeatsForTabs}
                      selectedBeatId={selectedBeatId}
                      onSelectBeat={(beatId) => {
                        setSelectedBeatId(beatId)
                      }}
                      segments={sceneProductionData?.segments}
                      promptComposition={promptComposition}
                      characters={characters}
                      locationReferences={locationReferences}
                      objectReferences={objectReferences}
                      projectId={projectId}
                      selectedLanguage={selectedLanguage}
                      onNavigateScene={onNavigateScene}
                    />
                  </TabsContent>
                  )}

                  {/* Standalone narration lives on Audio when the scene has no beat list of its own. */}
                  {hasNarrationTab && !hasBeatsTab && (
                  <TabsContent value="beats" className="mt-3 focus-visible:outline-none">
                    <SceneNarrationAudioCard
                      scene={scene}
                      sceneIdx={sceneIdx}
                      selectedLanguage={selectedLanguage}
                      playingAudio={playingAudio}
                      onPlayAudio={onPlayAudio}
                      onGenerateSceneAudio={onGenerateSceneAudio}
                      generatingDialogue={generatingDialogue}
                      setGeneratingDialogue={setGeneratingDialogue}
                      uploadAudio={uploadAudio}
                      onDeleteSceneAudio={onDeleteSceneAudio}
                    />
                  </TabsContent>
                  )}

                  {/* References — ahead of Frames because it gates them */}
                  {hasReferencesTab && (
                  <TabsContent value="references" className="mt-3 focus-visible:outline-none">
                    <SceneReferencesPanel
                      sceneNumber={sceneNumber}
                      requirements={sceneRequiredReferences}
                      overrides={sceneReferenceOverrides}
                      onOverridesChange={
                        onScriptChange ? handleSceneReferenceOverridesChange : undefined
                      }
                      onExpressReferences={
                        onExpressSceneReferences
                          ? (options) => onExpressSceneReferences(sceneIdx, options)
                          : undefined
                      }
                      isExpressRunning={isExpressGeneratingReferences}
                      onOpenReferenceLibrary={onOpenReferenceLibrary}
                      onUpdateRequirementInline={onUpdateRequirementInline}
                      characters={characters}
                      locationReferences={locationReferences}
                      objectReferences={objectReferences}
                      beats={directedBeatOptionsFromScene(
                        scene as Record<string, unknown>,
                        sceneNumber
                      )}
                      onAddDirectedLocationVersion={onAddDirectedLocationVersion}
                      canGenerate={continuityActions.canGenerate}
                      needsSceneDirection={continuityActions.needsSceneDirection}
                      onSyncReferences={
                        continuityActions.canSyncReferences && onScriptChange
                          ? handleSyncSceneReferences
                          : undefined
                      }
                      onLockDirection={
                        continuityActions.needsSceneDirection && projectId && onScriptChange
                          ? handleLockSceneDirection
                          : undefined
                      }
                      syncingReferences={syncingSceneReferences}
                      lockingDirection={lockingSceneDirection}
                    />
                  </TabsContent>
                  )}

                  {/* Pre-Vis */}
                  {hasPreVisTab && (
                  <TabsContent value="previs" className="mt-3 focus-visible:outline-none">
                  <SceneStoryboardFrameViewer
                    hideOuterChrome
                    onPlayPreVis={
                      onOpenScreeningRoom
                        ? () => onOpenScreeningRoom(sceneIdx, 'animatic')
                        : undefined
                    }
                    selectedBeatId={selectedBeatId}
                    onSelectBeat={setSelectedBeatId}
                    scene={scene}
                    sceneIndex={sceneIdx}
                    sceneNumber={sceneNumber}
                    prompt={scenePrompt || scene.imagePrompt || ''}
                    characters={characters}
                    objectReferences={objectReferences}
                    locationReferences={locationReferences}
                    sceneRequirements={sceneRequiredReferences}
                    selectedLanguage={selectedLanguage}
                    narrationVoice={narrationVoice}
                    expressPhaseStatus={expressStatus?.[sceneIdx]}
                    expressGateBlocked={expressGateBlocked}
                    onExpressGateBlocked={onExpressGateBlocked}
                    isExpressRunning={isExpressRunning}
                    isUpdatingPrompts={isUpdatingPrompts}
                    isGeneratingScene={isGeneratingImage}
                    onGenerateScene={
                      onGenerateImage
                        ? async (p) => {
                            await onGenerateImage(sceneIdx)
                          }
                        : undefined
                    }
                    onGenerateDialogueFrame={
                      onGenerateDialogueFrame
                        ? (dialogueIdx) => onGenerateDialogueFrame(sceneIdx, dialogueIdx)
                        : undefined
                    }
                    onGenerateBeatFrame={
                      onGenerateBeatFrame
                        ? (beatId) => onGenerateBeatFrame(sceneIdx, beatId)
                        : undefined
                    }
                    onGenerateBeatStartFrame={
                      onGenerateBeatStartFrame
                        ? (beatId) => onGenerateBeatStartFrame(sceneIdx, beatId)
                        : undefined
                    }
                    onGenerateBeatEndFrame={
                      onGenerateBeatEndFrame
                        ? (beatId) => onGenerateBeatEndFrame(sceneIdx, beatId)
                        : undefined
                    }
                    onGenerateBeatFrames={
                      onGenerateBeatFrames
                        ? (beatId) => onGenerateBeatFrames(sceneIdx, beatId)
                        : undefined
                    }
                    onUsePrevEndFrameAsStart={
                      onUsePrevEndFrameAsStart
                        ? (beatId) => onUsePrevEndFrameAsStart(sceneIdx, beatId)
                        : undefined
                    }
                    onUsePrevClipEndFrameAsStart={
                      onUsePrevClipEndFrameAsStart
                        ? (beatId) =>
                            onUsePrevClipEndFrameAsStart(sceneIdx, beatId, {
                              streamLanguage: selectedLanguage,
                            })
                        : undefined
                    }
                    productionSegments={sceneProductionData?.segments}
                    onDeleteBeatStartFrame={
                      onDeleteBeatStartFrame
                        ? (beatId) => onDeleteBeatStartFrame(sceneIdx, beatId)
                        : undefined
                    }
                    onDeleteBeatEndFrame={
                      onDeleteBeatEndFrame
                        ? (beatId) => onDeleteBeatEndFrame(sceneIdx, beatId)
                        : undefined
                    }
                    onDirectorFrame={
                      onDirectorFrame ? (slot) => onDirectorFrame(sceneIdx, slot) : undefined
                    }
                    generatingDirectSlotKey={generatingDirectSlotKey}
                    onUploadDialogueFrame={
                      onUploadDialogueFrame
                        ? (dialogueIdx, file) => onUploadDialogueFrame(sceneIdx, dialogueIdx, file)
                        : undefined
                    }
                    onUploadBeatFrame={
                      onUploadBeatFrame
                        ? (beatId, file, frameRole) =>
                            onUploadBeatFrame(sceneIdx, beatId, file, frameRole)
                        : undefined
                    }
                    onUploadScene={
                      onUploadStoryboardScene
                        ? (file) => onUploadStoryboardScene(sceneIdx, file)
                        : undefined
                    }
                    onSaveEditedScene={
                      onSaveEditedStoryboardScene
                        ? (url) => onSaveEditedStoryboardScene(sceneIdx, url)
                        : undefined
                    }
                    onSaveEditedBeatFrame={
                      onSaveEditedBeatFrame
                        ? (beatId, url, frameRole) =>
                            onSaveEditedBeatFrame(sceneIdx, beatId, url, frameRole)
                        : undefined
                    }
                    onRestoreStillVersion={
                      onRestoreStillVersion
                        ? (slot, versionId) => onRestoreStillVersion(sceneIdx, slot, versionId)
                        : undefined
                    }
                    onSaveBeatKenBurns={
                      onSaveBeatKenBurns
                        ? (beatId, settings) => onSaveBeatKenBurns(sceneIdx, beatId, settings)
                        : undefined
                    }
                    screeningPosterFrameKey={scene.screeningPosterFrameKey}
                    onSetScreeningPoster={
                      onSetScreeningPoster
                        ? (slot) =>
                            onSetScreeningPoster(
                              sceneIdx,
                              slot ? slot.key : null,
                              slot ? (slot.ownImageUrl ?? slot.displayImageUrl ?? null) : null
                            )
                        : undefined
                    }
                    onSaveEditedDialogueFrame={
                      onSaveEditedDialogueFrame
                        ? (dialogueIdx, url) => onSaveEditedDialogueFrame(sceneIdx, dialogueIdx, url)
                        : undefined
                    }
                    onSaveEditedCustomFrame={
                      onSaveEditedCustomFrame
                        ? (frameId, url) => onSaveEditedCustomFrame(sceneIdx, frameId, url)
                        : undefined
                    }
                    onExpressSceneGenerate={
                      onExpressSceneGenerate
                        ? (opts) => onExpressSceneGenerate(sceneIdx, selectedLanguage, opts)
                        : undefined
                    }
                    frameGenerationQuality={frameGenerationQuality}
                    onFrameGenerationQualityChange={onFrameGenerationQualityChange}
                    frameGenerationMode={frameGenerationMode}
                    onFrameGenerationModeChange={onFrameGenerationModeChange}
                    onSyncPreVisToScript={
                      onSyncPreVisToScript ? () => onSyncPreVisToScript(sceneIdx) : undefined
                    }
                    onAddStoryboardFrame={
                      onAddStoryboardFrame ? () => onAddStoryboardFrame(sceneIdx) : undefined
                    }
                    onDeleteStoryboardFrame={
                      onDeleteStoryboardFrame
                        ? (frameId) => onDeleteStoryboardFrame(sceneIdx, frameId)
                        : undefined
                    }
                    onGenerateCustomFrame={
                      onGenerateCustomFrame
                        ? (frameId) => onGenerateCustomFrame(sceneIdx, frameId)
                        : undefined
                    }
                    onUploadCustomFrame={
                      onUploadCustomFrame
                        ? (frameId, file) => onUploadCustomFrame(sceneIdx, frameId, file)
                        : undefined
                    }
                  />
                  </TabsContent>
                  )}

                  {/* Audio */}
                  {hasBeatsTab && (
                  <TabsContent value="beats" className="mt-3 focus-visible:outline-none space-y-3">
                    {hasNarrationTab && (
                      <SceneNarrationAudioCard
                        scene={scene}
                        sceneIdx={sceneIdx}
                        selectedLanguage={selectedLanguage}
                        playingAudio={playingAudio}
                        onPlayAudio={onPlayAudio}
                        onGenerateSceneAudio={onGenerateSceneAudio}
                        generatingDialogue={generatingDialogue}
                        setGeneratingDialogue={setGeneratingDialogue}
                        uploadAudio={uploadAudio}
                        onDeleteSceneAudio={onDeleteSceneAudio}
                      />
                    )}
                    <SceneAudioWorkbench
                      scene={scene}
                      sceneIdx={sceneIdx}
                      sceneNumber={sceneNumber}
                      beats={sceneBeatsForTabs}
                      segments={sceneProductionData?.segments}
                      selectedBeatId={selectedBeatId}
                      onSelectBeat={setSelectedBeatId}
                      onReorder={
                        canReorderBeats
                          ? (fromBeatId, toBeatId) =>
                              handleBeatDragEnd({ active: { id: fromBeatId }, over: { id: toBeatId } })
                          : undefined
                      }
                      selectedLanguage={selectedLanguage}
                      playingAudio={playingAudio}
                      onPlayAudio={onPlayAudio}
                      onGenerateSceneAudio={onGenerateSceneAudio}
                      generatingDialogue={generatingDialogue}
                      setGeneratingDialogue={setGeneratingDialogue}
                      uploadAudio={uploadAudio}
                      onDeleteSceneAudio={onDeleteSceneAudio}
                      onSaveSfxAudio={onSaveSfxAudio}
                      onAudioSlotSaved={onAudioSlotSaved}
                      characters={characters}
                      narrationVoice={narrationVoice}
                      script={script}
                      scenes={scenes}
                      onScriptChange={onScriptChange}
                      promptComposition={promptComposition}
                      projectId={projectId}
                      onGenerateBeatFrame={onGenerateBeatFrame}
                      projectStreams={projectStreams}
                      storedTranslations={storedTranslations}
                      onSaveTranslations={onSaveTranslations}
                      expressBeatStatus={expressBeatStatus}
                      isExpressAudioRunning={isExpressAudioRunning}
                      beatListFilters={beatListFilters}
                      setBeatListFilters={setBeatListFilters}
                      beatFacts={beatFacts}
                      productionReadiness={productionReadiness}
                      onOpenAudioAgent={() => setExpressAudioDialogOpen(true)}
                      hasSelectableActionBeats={hasSelectableActionBeats}
                      sceneMusicCues={sceneMusicCues}
                      musicCueByBeatId={musicCueByBeatId}
                      sceneScoreOn={sceneScoreOn}
                      onSceneScoreChange={handleSceneScoreChange}
                      sceneSfxOn={sceneSfxOn}
                      onSceneSfxChange={handleSceneSfxChange}
                      onResyncAudioTiming={onResyncAudioTiming}
                      resyncingAudioSceneIndex={resyncingAudioSceneIndex}
                      brokenContinuityBeatIds={brokenContinuityBeatIds}
                      pendingSpeakerAssign={pendingSpeakerAssign}
                    />
                  </TabsContent>
                  )}

                  {/* Narration */}
                  <TabsContent value="narration" className="mt-3 focus-visible:outline-none space-y-3">
                    <SceneNarrationCuePanel
                      projectId={projectId}
                      sceneId={workflowSceneId}
                      sceneIndex={sceneIdx}
                      isPromo={isPromoCinematicScene(scene)}
                      scene={scene}
                      beats={sceneBeatsForTabs}
                      characters={characters}
                      narrationVoice={narrationVoice}
                      activeLanguage={selectedLanguage}
                      onActiveLanguageChange={onLanguageChange}
                      availableLanguages={
                        Array.isArray(projectStreams)
                          ? projectStreams
                              .map((s: any) => String(s?.language || '').trim().toLowerCase())
                              .filter(Boolean)
                          : []
                      }
                      onSceneUpdated={handleNarrationSceneUpdated}
                    />
                  </TabsContent>

                  {/* Music */}
                  {hasMusicTab && (
                  <TabsContent value="music" className="mt-3 focus-visible:outline-none space-y-3">
                    <SceneMusicCuePanel
                      cues={sceneMusicCues}
                      sceneNumber={sceneIdx + 1}
                      playingAudio={playingAudio}
                      onPlayAudio={onPlayAudio}
                      onCueMixChange={onScriptChange ? handleCueMixChange : undefined}
                      onGenerateCue={(cueId) => {
                        // Rethrown by the handler so the batch action can stop;
                        // a single click has already shown its toast.
                        void generateMusicCue?.(sceneIdx, cueId)?.catch(() => {})
                      }}
                      onGenerateAllCues={() => generateAllMusicCues?.(sceneIdx)}
                      onDownloadCue={(e, cue) =>
                        void downloadSceneAudioFile(e, cue.url as string, {
                          sceneNumber: sceneIdx + 1,
                          track: 'music',
                        })
                      }
                      onUploadCue={
                        uploadAudio
                          ? (cueId) => uploadAudio(sceneIdx, 'music', undefined, undefined, undefined, cueId)
                          : undefined
                      }
                      generatingCueId={
                        generatingMusicCue?.sceneIdx === sceneIdx
                          ? generatingMusicCue.cueId
                          : null
                      }
                      isGeneratingAll={generatingAllCuesFor === sceneIdx}
                      projectId={projectId}
                      sceneIndex={sceneIdx}
                      scene={scene}
                      beats={sceneBeatsForTabs}
                      onSaveCueDirection={handleSaveCueDirection}
                    />
                    {showLegacyMusicPanel && (
                    <div className="p-3 bg-purple-50 dark:bg-purple-900/20 rounded-lg border border-purple-200 dark:border-purple-800">
                      {sceneMusicCues.length > 0 && (
                        <div className="text-xs font-semibold text-purple-800 dark:text-purple-200 mb-2">
                          Scene track
                          <span className="ml-2 font-normal text-gray-600 dark:text-gray-400">
                            Plays under music-enabled shots that no cue covers.
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-end gap-2 mb-2">
                        {scene.musicAudio && (
                          <span className="text-xs px-2 py-0.5 bg-green-500/20 text-green-400 rounded flex items-center gap-1 mr-auto">
                            <Volume2 className="w-3 h-3" />
                            Audio Ready
                          </span>
                        )}
                        {scene.musicAudio ? (
                          <div className="flex items-center gap-2">
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                onPlayAudio?.(scene.musicAudio, 'music')
                              }}
                              className="p-1 hover:bg-purple-200 dark:hover:bg-purple-800 rounded"
                              title="Play Music"
                            >
                              {playingAudio === scene.musicAudio ? (
                                <Pause className="w-4 h-4" />
                              ) : (
                                <Play className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              onClick={async (e) => {
                                e.stopPropagation()
                                setGeneratingMusic?.(sceneIdx)
                                try {
                                  await generateMusic?.(sceneIdx, musicPlayDuration)
                                } catch (error) {
                                  console.error('[ScriptPanel] Music regeneration failed:', error)
                                } finally {
                                  setGeneratingMusic?.(null)
                                }
                              }}
                              disabled={generatingMusic === sceneIdx}
                              className="p-1 hover:bg-purple-200 dark:hover:bg-purple-800 rounded disabled:opacity-50"
                              title="Regenerate Music"
                            >
                              {generatingMusic === sceneIdx ? (
                                <Loader className="w-4 h-4 animate-spin" />
                              ) : (
                                <RefreshCw className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                void downloadSceneAudioFile(e, scene.musicAudio, {
                                  sceneNumber: sceneIdx + 1,
                                  track: 'music',
                                })
                              }}
                              className="p-1 hover:bg-purple-200 dark:hover:bg-purple-800 rounded"
                              title="Download Music"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                if (confirm('Delete background music? You can regenerate it later.')) {
                                  onDeleteSceneAudio?.(sceneIdx, 'music')
                                }
                              }}
                              className="p-1 hover:bg-red-200 dark:hover:bg-red-800/50 rounded text-red-500 dark:text-red-400"
                              title="Delete Music Audio"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                uploadAudio?.(sceneIdx, 'music')
                              }}
                              className="p-1 hover:bg-purple-200 dark:hover:bg-purple-800 rounded"
                              title="Upload Music Audio"
                            >
                              <Upload className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <button
                              onClick={async (e) => {
                                e.stopPropagation()
                                setGeneratingMusic?.(sceneIdx)
                                try {
                                  await generateMusic?.(sceneIdx, musicPlayDuration)
                                } catch (error) {
                                  console.error('[ScriptPanel] Music generation failed:', error)
                                } finally {
                                  setGeneratingMusic?.(null)
                                }
                              }}
                              disabled={generatingMusic === sceneIdx}
                              className="text-xs px-2 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded disabled:opacity-50"
                            >
                              {generatingMusic === sceneIdx ? (
                                <div className="flex items-center gap-1">
                                  <Loader className="w-3 h-3 animate-spin" />
                                  Generating...
                                </div>
                              ) : (
                                'Generate'
                              )}
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                uploadAudio?.(sceneIdx, 'music')
                              }}
                              className="p-1 hover:bg-purple-200 dark:hover:bg-purple-800 rounded"
                              title="Upload Music Audio"
                            >
                              <Upload className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 mb-2">
                        <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                          <span className="whitespace-nowrap">Play duration (s)</span>
                          <input
                            type="number"
                            min={5}
                            max={600}
                            step={1}
                            value={musicPlayDuration}
                            readOnly={sceneBeatsForTabs.length > 0}
                            title={
                              sceneBeatsForTabs.length > 0
                                ? 'Score length follows the shots in the Screening Room'
                                : undefined
                            }
                            onChange={(e) => {
                              const next = parseInt(e.target.value, 10)
                              if (Number.isFinite(next) && next >= 5) {
                                setMusicPlayDuration(Math.min(600, next))
                              }
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="w-16 px-2 py-1 text-xs rounded border border-purple-300 dark:border-purple-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-200"
                          />
                        </label>
                        <span className="text-[10px] text-gray-500 dark:text-gray-500">
                          Generates a track matching this duration (up to ~3 minutes). Longer scenes loop the leftover.
                        </span>
                        {typeof scene.musicFileDuration === 'number' && scene.musicFileDuration > 0 && (
                          <span className="text-[10px] text-gray-500">
                            Clip length: ~{Math.round(scene.musicFileDuration)}s
                          </span>
                        )}
                      </div>
                      <div className="text-sm text-gray-700 dark:text-gray-300 italic">
                        {typeof scene.music === 'string' ? scene.music : scene.music.description}
                      </div>
                    </div>
                    )}
                  </TabsContent>
                  )}

                              <TabsContent value="video" className="mt-3 focus-visible:outline-none">
                                {!stepCompletion.dialogueAction && (
                                  <div className="mb-3 flex items-center gap-3 rounded-lg border border-blue-500/30 bg-blue-500/10 p-3">
                                    <Volume2 className="h-5 w-5 flex-shrink-0 text-blue-400" />
                                    <p className="text-sm text-blue-200">
                                      Scene audio is not finished yet — animatic and renders will be silent until dialogue and narration are generated.
                                    </p>
                                  </div>
                                )}
                                {slots.videoSection}
                                {!hasShootSegments && !isBeatFirstPipelineEnabled() && (
                                  <SceneProductionDirector
                                    sceneId={workflowSceneId}
                                    sceneNumber={sceneNumber}
                                    scene={scene}
                                    projectId={projectId || ''}
                                    productionData={sceneProductionData || null}
                                    references={sceneProductionReferences || {}}
                                    hasSceneDirection={!!scene.sceneDirection || !!scene.detailedDirection}
                                    hasSceneImage={!!scene.imageUrl}
                                    hasAudio={stepCompletion.dialogueAction}
                                    onSegmentsCreated={async (segments) => {
                                      if (onInitializeSceneProduction) {
                                        await onInitializeSceneProduction(
                                          workflowSceneId,
                                          { targetDuration: segments.reduce((sum, s) => sum + s.duration, 0), segments }
                                        )
                                      }
                                    }}
                                    onNavigateToDirection={() => setActiveSceneTab('direction')}
                                    onNavigateToImage={() => onGenerateImage?.(sceneIdx)}
                                    onNavigateToAudio={() => setActiveSceneTab('beats')}
                                  />
                                )}
                              </TabsContent>
                              <TabsContent value="review" className="mt-3 focus-visible:outline-none">
                                <SceneVideoReviewerPanel
                                  projectId={projectId}
                                  sceneId={workflowSceneId}
                                  sceneNumber={sceneNumber}
                                  sceneIndex={sceneIdx}
                                  scene={scene}
                                  scenes={scenes ?? []}
                                  script={script}
                                  onScriptChange={onScriptChange}
                                  productionData={sceneProductionData || null}
                                  onSegmentPromptChange={onSegmentPromptChange}
                                  onProductionDataChange={onProductionDataChange}
                                  characters={characters}
                                  locationReferences={locationReferences}
                                  objectReferences={objectReferences}
                                  promptComposition={promptComposition}
                                  selectedLanguage={selectedLanguage}
                                  availableLanguages={addedSceneLanguages}
                                  onLanguageChange={onLanguageChange}
                                  sceneTranslations={storedTranslations}
                                  onEditSceneWithRecommendations={onEditSceneWithRecommendations}
                                  onOpenAudioTab={() => setActiveSceneTab('beats')}
                                  onOpenMixerTab={() => setActiveSceneTab('mixer')}
                                  onRegenerateBeatStill={
                                    onGenerateBeatFrame
                                      ? (beatId) => onGenerateBeatFrame(sceneIdx, beatId)
                                      : undefined
                                  }
                                  onRegenerateBeatClip={slots.generateClipForBeat}
                                  onOpenDirectShotWithRecommendation={({
                                    beatId,
                                    instruction,
                                    patch,
                                    safety,
                                  }) => {
                                    setDirectBeatInstruction(instruction || '')
                                    setDirectBeatPatch(patch ?? null)
                                    setDirectBeatSafety(safety === true)
                                    setDirectBeatId(beatId)
                                  }}
                                />
                              </TabsContent>
                              <TabsContent value="mixer" className="mt-3 focus-visible:outline-none">
                                <div id={`production-mixer-${workflowSceneId}`} className="scroll-mt-4">
                                  {slots.mixerBody ?? (
                                    <p className="text-sm text-slate-400">Mixer opens after this scene has one video clip per shot.</p>
                                  )}
                                </div>
                              </TabsContent>
                              <TabsContent value="streams" className="mt-3 focus-visible:outline-none overflow-hidden">
                                {slots.streamsBody}
                                {slots.streamCount > 0 && (
                                  <p className="sr-only">{slots.streamCount} streams</p>
                                )}
                              </TabsContent>
                      </div>

                    </Tabs>
                    {directBeatId && sceneBeatsForTabs.some((beat) => beat.beatId === directBeatId) && (() => {
                      const directedBeat = sceneBeatsForTabs.find((beat) => beat.beatId === directBeatId)!
                      const isClipSurface = activeSceneTab === 'video'
                      const startFrameUrl = directedBeat.storyboardImageUrl?.trim() || undefined
                      return (
                        <BeatDirectionEditor
                          layout="dialog"
                          directorOpen
                          initialSafety={directBeatSafety}
                          initialInstruction={directBeatInstruction}
                          initialPatch={directBeatPatch}
                          onDirectorOpenChange={(open) => {
                            if (!open) {
                              setDirectBeatId(null)
                              setDirectBeatSafety(false)
                              setDirectBeatInstruction('')
                              setDirectBeatPatch(null)
                            }
                          }}
                          beat={directedBeat}
                          sceneIdx={sceneIdx}
                          scenes={scenes ?? []}
                          script={script}
                          onScriptChange={onScriptChange}
                          promptComposition={promptComposition}
                          characters={characters}
                          locationReferences={locationReferences}
                          objectReferences={objectReferences}
                          projectId={projectId}
                          selectedLanguage={selectedLanguage}
                          targetSurface={isClipSurface ? 'clip' : 'still'}
                          clipTargetMethod={
                            videoGenerationMode === 'creative'
                              ? 'frame'
                              : resolveShotClipRoute({
                                  requestedSourceMethod: videoSourceMethod ?? 'auto',
                                  mode: 'standard',
                                  quality: videoGenerationQuality === 'final' ? 'final' : 'draft',
                                  shotType: directedBeat.beatDirection?.shotType,
                                  actionText: [
                                    directedBeat.actionDescription,
                                    directedBeat.beatDirection?.clipAction,
                                    directedBeat.beatDirection?.blocking,
                                  ]
                                    .filter(Boolean)
                                    .join(' '),
                                  dialogueText:
                                    directedBeat.kind === 'dialogue' ? directedBeat.line : undefined,
                                  cameraMovement: directedBeat.beatDirection?.cameraMovement,
                                  beatKind: directedBeat.kind,
                                  castCount: Array.isArray(directedBeat.beatDirection?.castInFrame)
                                    ? directedBeat.beatDirection.castInFrame.length
                                    : undefined,
                                  isContinuation:
                                    directedBeat.beatDirection?.transition === 'CONTINUE',
                                  hasStartFrame: Boolean(
                                    directedBeat.storyboardStartImageUrl?.trim() || startFrameUrl
                                  ),
                                  hasEndFrame: Boolean(directedBeat.storyboardEndImageUrl?.trim()),
                                  refCount:
                                    (directedBeat.referenceSelection?.characterIds?.length ?? 0) +
                                    (directedBeat.referenceSelection?.locationRefId ? 1 : 0) +
                                    (directedBeat.referenceSelection?.objectRefIds?.length ?? 0) +
                                    (directedBeat.beatDirection?.castInFrame?.length ? 1 : 0),
                                }).resolvedSourceMethod
                          }
                          aspectRatio={projectAspectRatio}
                          currentFrameImageUrl={startFrameUrl}
                          onSaveEditedFrame={
                            onSaveEditedBeatFrame
                              ? (newImageUrl) =>
                                  onSaveEditedBeatFrame(sceneIdx, directBeatId, newImageUrl, 'start')
                              : undefined
                          }
                          clipDurationSeconds={
                            isClipSurface ? slots.getClipDurationForBeat?.(directBeatId) : undefined
                          }
                          clipDurationOptions={
                            isClipSurface
                              ? videoGenerationMode === 'creative'
                                ? [5, 10, 15]
                                : [4, 6, 8, 10, 15]
                              : undefined
                          }
                          onChangeClipDuration={
                            isClipSurface && slots.changeClipDurationForBeat
                              ? (seconds) => slots.changeClipDurationForBeat?.(directBeatId, seconds)
                              : undefined
                          }
                          onSaveAndGenerate={
                            isClipSurface
                              ? slots.generateClipForBeat
                                ? () => slots.generateClipForBeat?.(directBeatId)
                                : undefined
                              : onGenerateBeatFrame
                                ? async () => {
                                    await onGenerateBeatFrame(sceneIdx, directBeatId)
                                  }
                                : undefined
                          }
                        />
                      )
                    })()}
                    </>
                    )}
                    </DirectorWorkflow>
                    </>
                    )
                  })()}

                  </div>
                )}

              </div>
            </div>
          )}
          
          {/* Add Beat Dialog */}
          <AddSegmentDialog
            open={addSegmentDialogOpen}
            onOpenChange={setAddSegmentDialogOpen}
            sceneId={scene.sceneId || scene.id || `scene-${sceneIdx}`}
            sceneNumber={sceneNumber}
            visualDescription={scene.visualDescription || scene.action || ''}
            sceneDirection={{
              camera: scene.sceneDirection?.camera,
              lighting: scene.sceneDirection?.lighting,
              scene: scene.sceneDirection?.scene,
              talent: scene.sceneDirection?.talent,
              audio: scene.sceneDirection?.audio,
            }}
            narrationText={scene.narration || null}
            dialogueLines={(scene.dialogue || []).map((d: any, idx: number) => ({
              id: d.id || `dialogue-${idx}`,
              character: d.character || d.name || 'UNKNOWN',
              text: d.text || d.dialogue || d.line || '',
              emotion: d.emotion || d.mood || undefined,
            }))}
            characters={(characters || []).map(c => ({
              id: c.id || c.name,
              name: c.name,
              description: c.appearance || c.description,
            }))}
            sceneFrameUrl={scene.imageUrl || null}
            existingSegments={sceneProductionData?.segments || []}
            onAddSegment={(newSegment) => {
              const sceneId = scene.sceneId || scene.id || `scene-${sceneIdx}`
              console.log('[ScriptPanel] AddSegmentDialog callback:', { sceneId, hasHandler: !!onAddFullSegment })
              // Use onAddFullBeat to properly append the complete segment
              if (onAddFullSegment) {
                onAddFullSegment(sceneId, newSegment)
                console.log('[ScriptPanel] onAddFullSegment called successfully')
                // Trigger a Keyframes view update or scroll
                setShowKeyframes(true)
              } else {
                console.error('[ScriptPanel] onAddFullSegment is NOT defined!')
              }
            }}
          />
          
          {/* Delete Beat Confirmation Dialog */}
          <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
            <DialogContent className="bg-slate-900 border border-red-500/30 max-w-md">
              <DialogHeader>
                <DialogTitle className="text-red-400 flex items-center gap-2">
                  <Trash2 className="w-5 h-5" />
                  {tStudio('deleteBeat')}
                </DialogTitle>
                <DialogDescription className="text-gray-400">
                  {tStudio('deleteBeatDescription')}
                </DialogDescription>
              </DialogHeader>
              <div className="flex justify-end gap-3 mt-4">
                <button
                  onClick={() => setDeleteConfirmOpen(false)}
                  className="px-4 py-2 bg-slate-700 hover:bg-slate-600 border border-slate-600 rounded-lg text-white text-sm font-medium transition-colors"
                >
                  {tCommon('actions.cancel')}
                </button>
                <button
                  onClick={() => {
                    if (selectedSegmentId && onDeleteSegment) {
                      const sceneId = scene.sceneId || scene.id || `scene-${sceneIdx}`
                      onDeleteSegment(sceneId, selectedSegmentId)
                      setSelectedSegmentId(null)
                    }
                    setDeleteConfirmOpen(false)
                  }}
                  className="px-4 py-2 bg-red-600 hover:bg-red-500 border border-red-500 rounded-lg text-white text-sm font-medium transition-colors"
                >
                  {tStudio('deleteBeat')}
                </button>
              </div>
            </DialogContent>
          </Dialog>
          
          <ResetSegmentsConfirmDialog
            open={resetSegmentsDialogOpen}
            onOpenChange={setResetSegmentsDialogOpen}
            sceneNumber={sceneNumber}
            sceneHeading={formattedHeading}
            production={sceneProductionData ?? null}
            isResetting={isResettingSegments}
            onConfirm={async () => {
              if (!onResetSegments) return
              const sceneId = scene.sceneId || scene.id || `scene-${sceneIdx}`
              setIsResettingSegments(true)
              try {
                await Promise.resolve(onResetSegments(sceneId))
                setResetSegmentsDialogOpen(false)
              } finally {
                setIsResettingSegments(false)
              }
            }}
          />

          {/* Edit Segment Dialog */}
          <EditSegmentDialog
            open={editSegmentDialogOpen}
            onOpenChange={setEditSegmentDialogOpen}
            segment={selectedSegmentId ? sceneProductionData?.segments?.find(s => s.segmentId === selectedSegmentId) || null : null}
            sceneId={scene.sceneId || scene.id || `scene-${sceneIdx}`}
            sceneNumber={sceneNumber}
            sceneFrameUrl={scene.imageUrl || null}
            onPromptChange={onSegmentPromptChange}
            onSegmentResize={onSegmentResize}
          />

          <ExpressAudioConfirmDialog
            open={expressAudioDialogOpen}
            onOpenChange={setExpressAudioDialogOpen}
            items={expressAudioItems}
            segmentDurationSeconds={scene.duration}
            isRunning={isExpressAudioRunning}
            defaultIncludeSfx={sceneSfxOn}
            onConfirm={handleExpressAudioConfirm}
          />

          <ExpressGenerateAllConfirmDialog
            open={expressGenerateAllDialogOpen}
            onOpenChange={setExpressGenerateAllDialogOpen}
            scene={scene as Record<string, unknown>}
            audioItems={expressAudioItems}
            segmentDurationSeconds={scene.duration}
            isRunning={isExpressAudioRunning || !!isExpressRunning}
            defaultIncludeSfx={sceneSfxOn}
            onConfirm={handleExpressGenerateAllConfirm}
          />
          
          {/* AI Co-Pilot Side Panel */}
          {!isOutline && activeStep && (
            <SceneWorkflowCoPilotPanel
              activeStep={activeStep}
              isOpen={copilotPanelOpen}
              onClose={() => setCopilotPanelOpen(false)}
              onRegenerate={undefined}
              sceneIdx={sceneIdx}
              generatingDirectionFor={generatingDirectionFor}
            />
          )}
          
          
          {/* Show summary for outlines only (action now always visible in Row 3) */}
          {isOutline && scene.summary && (
            <div className="text-sm text-gray-600 dark:text-gray-400 mb-2 italic">{scene.summary}</div>
          )}
        </div>
      )}
    </div>
  )
}

