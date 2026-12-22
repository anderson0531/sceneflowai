/**
 * Vision Page - Main workflow page for script and visual development
 * 
 * @see /SCENEFLOW_AI_DESIGN_DOCUMENT.md for architecture decisions
 * @see /CONTRIBUTING.md for development guidelines
 * 
 * CRITICAL: Scene data source of truth is `script.script.scenes`
 * Do NOT create separate `scenes` state - this causes sync bugs.
 * 
 * Key handlers:
 * - handleGenerateSceneImage: Generates scene images with character auto-detection, wardrobe resolution, and DB persistence
 * - handleUploadScene: Updates script.script.scenes, not separate state
 */
'use client'
// Force rebuild: 2024-11-01

import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import dynamic from 'next/dynamic'
import { upload } from '@vercel/blob/client'
import debounce from 'lodash/debounce'
import { waitForUiPaint } from '@/lib/ui/waitForUiPaint'
import {
  fitProjectPutPayload,
  splitScriptPutIntoFittingBatches,
  stringifyProjectPut,
  visionPhasePut,
} from '@/lib/projects/slimProjectPutPayload'
import {
  advanceSaveBaselineAfterPut,
  captureSaveBaselineFromMetadata,
  createEmptySaveBaselineSnapshot,
  diffProjectPutAgainstBaseline,
  fastJsonFingerprint,
  persistPublishingMetadataPatch,
  syncSaveBaselineAfterPromoMutation,
  type ProjectSaveBaselineSnapshot,
} from '@/lib/projects/deltaProjectSave'
import { mergeDroppedObjectReferenceIds, visionReferencesPutPayload } from '@/lib/projects/mergeVisionPhaseReferences'
import {
  persistSceneIdsForChangedScenes,
  putResponseIndicatesStaleScriptWrite,
  refreshQueuedScriptPut,
  sceneIdentity,
} from '@/lib/projects/refreshQueuedScriptPut'
import {
  applyVisionPhasePatchToProject,
  mergeFetchedProjectPreservingPendingBookmark,
  shouldAdvanceScriptTimestamp,
} from '@/lib/projects/visionProjectStateSync'
import {
  applyScenePreservation,
  shouldRegenerateSceneDirection,
  shouldSkipBeatRederivation,
} from '@/lib/script/scenePreservation'
import {
  applySceneEditAudioPolicy,
  applyAudioSlotToScene,
  clearAllSceneAudio,
  mergeScenesForScriptSave,
  mergeScenesTrustingIncomingAudio,
  removeStaleAudioUrlFromScene,
  type AudioSlotSavedPayload,
  type PreserveElement,
  type PreserveElementInput,
} from '@/lib/audio/cleanupAudio'
import { audioSourceFingerprintForSpoken } from '@/lib/audio/beatAudioStale'
import { resolveLineVoiceDirection } from '@/lib/tts/dialogueDirectorNotes'
import { resolveStoryboardScenes, totalStoryboardMediaScore } from '@/lib/storyboard/resolveStoryboardScenes'
import { mergeScenePreservingMedia } from '@/lib/storyboard/mergeSceneMedia'
import {
  applyCharacterSpellingUnifications,
  detectCharacterSpellingIssues,
  type CharacterSpellingUnification,
} from '@/lib/character/characterSpellingUnifier'
import { CharacterSpellingUnifyDialog } from '@/components/vision/CharacterSpellingUnifyDialog'
import {
  applyGeneratedClipTake,
  isLanguageClipTarget,
  mergeLanguageClipVersions,
} from '@/lib/scene/languageClipVersions'
import {
  appendSegmentTake,
  assignStillUrl,
  CUSTOM_FRAME_STILL_SLOT,
  healMissingVideoPointer,
  segmentHasPlayableVideo,
  unionRowsById,
} from '@/lib/storyboard/mediaVersions'
import {
  cacheLastFrameUrlOnSegments,
  findPreviousActiveBeat,
  resolveOrExtractClipLastFrameUrl,
  resolvePreviousShotClipEndSource,
  resolveSegmentClipEndSource,
} from '@/lib/vision/prevClipLastFrame'
import {
  isPreVisStale,
  refreshSceneBeatStillPrompts,
  restampPreVisHashIfScriptCurrent,
  sceneHasStalePromptKeys,
  stampPreVisContentHash,
  syncPreVisToScript,
} from '@/lib/storyboard/preVisSync'
import { getBatchNarrationTtsText } from '@/lib/script/narration'
import {
  applyBeatsToScene,
  applyBeatReferenceSelectionToScene,
  applyBeatStoryboardImageToScene,
  applyDialogueStoryboardImageToScene,
  applyEstablishingImageToScene,
  applyExpressStoryboardImageErrorToScene,
  applyExpressStoryboardImageToScene,
  clearBeatStoryboardEndImageFromScene,
  clearBeatStoryboardStartImageFromScene,
  ensureSceneBeats,
  getSceneBeats,
  isBeatExcluded,
  isBeatFirstPipelineEnabled,
  reorderSceneBeats,
  resolveRawBeatIndex,
} from '@/lib/script/beatMigration'
import {
  needsProductionDerive,
  productionDeriveAttemptKey,
  activeBeatIdOrder,
  reorderSegmentsToMatchBeats,
} from '@/lib/scene/deriveSegmentsFromBeats'
import { restoreIncludedMixerBeats } from '@/lib/scene/mixerBeatInclude'
import { refreshProductionSegmentVideoPrompts } from '@/lib/scene/syncBeatVideoPrompt'
import { mergeSceneProductionData } from '@/lib/storyboard/mergeProductionMedia'
import { invalidateChangedBeatFramesOnScene, applyDeepRestructureAssetClear, REVISION_DEPTH_SCENE_KEY, type RevisionDepth } from '@/lib/script/structuredSceneRevision'
import { replaceSceneWithSplit, syncSequentialSceneNumbers } from '@/lib/script/sceneDecomposition'
import type { BeatReferenceSelection } from '@/lib/script/segmentTypes'
import type { ProjectLookbook } from '@/lib/intelligence/project-lookbook-fallback'
import type { StoryboardFrameSlot } from '@/lib/storyboard/types'
import {
  resolveStoryboardGeneration,
  type StoryboardQuality,
} from '@/lib/storyboard/storyboardQuality'
import type {
  VideoGenerationMode,
  VideoGenerationQuality,
  VideoSourceMethod,
} from '@/lib/video/videoGenerationPolicy'
import { resolveVideoGeneration } from '@/lib/video/videoGenerationPolicy'
import { enableScreeningPlayerDiagnostics } from '@/lib/storyboard/screeningPlayerDiagnostics'
import {
  explicitBeatReferenceSelection,
  mapBeatReferenceSelectionForApi,
  resolveBeatFrameGenerationContext,
  resolveVerifiedBeatRefsForApi,
  shouldUseExplicitBeatReferences,
  toBeatReferenceSelection,
} from '@/lib/vision/beatFrameGenerationContext'
import { resolveCharacterReferencePair } from '@/lib/character/characterReferenceAssembly'
import { detectCharactersInText } from '@/lib/scene/characterDetection'
import {
  locationReferenceForGeneration,
  patchLocationVersion,
  resolveAnchorForLocationVersion,
  sortLocationVersionsChronologically,
  withStaleDownstreamVersionsAfterVersionChange,
  withStaleVersionsAfterBaseChange,
} from '@/lib/vision/locationVersionResolve'
import { autoSyncLocationsFromScriptScenes } from '@/lib/vision/libraryKindAgents'
import {
  appendDirectedLocationVersion,
  stampLocationVersionAppliesFrom,
} from '@/lib/vision/locationScriptSync'
import { autoSyncCharactersFromScriptScenes } from '@/lib/character/detection'
import {
  mountedFixturesForLocation,
  withMountedFixturesInLocationDescription,
} from '@/lib/vision/mountedSetFixtures'
import { resolveParentLocationAnchor } from '@/lib/vision/locationFamily'
import {
  resolveLocationBaseGenerationPrompt,
  resolveLocationVersionGenerationPrompt,
  sanitizeLegacyLocationPromptPriming,
} from '@/lib/vision/locationReferencePrompts'
import {
  applyEndFrameUrlToProductionSegments,
  applyStartFrameUrlToProductionSegments,
  resolveEffectiveStartFrameUrl,
  shouldAttachBeatStartFrame,
  stampProductionFrameUrl,
} from '@/lib/vision/segmentConfigBuilder'
import { DEFAULT_VEO_CLIP_DURATION, GEMINI_IMAGE_MODELS, MAX_VEO_VIDEO_CLIP_SECONDS } from '@/lib/config/modelConfig'
import {
  findPreviousChainSegment,
  resolvePriorChainLastFrameUrl,
  resolveVeoRefForExtension,
} from '@/lib/video/veoChainQueue'
import { normalizeReferenceImages } from '@/lib/video/normalizeReferenceImages'
import { pollAggregatorJobForAsset } from '@/lib/aggregator/clientPoll'
import { pollKlingJobForAsset } from '@/lib/kling/clientPoll'
import {
  applySpokenDurationMargin,
  estimateSpokenDurationSeconds,
} from '@/lib/scene/dialogueSegmentSplit'
import { shouldUseKlingLongTake } from '@/lib/kling/longTakePlanner'
import {
  GALLERY_MANUAL_GENERATE_OPTS,
} from '@/lib/vision/galleryImageGeneration'
import { buildPreVisDirectApiFields } from '@/lib/vision/preVisDirectGenerate'
import {
  PreVisFramePromptDialog,
  type PreVisDirectGenerationOptions,
} from '@/components/vision/PreVisFramePromptDialog'
import { BeatDirectionEditor } from '@/components/vision/BeatDirectionEditor'
import {
  IMAGE_CONTENT_POLICY_BOARD_MESSAGE,
  IMAGE_CONTENT_POLICY_CODE,
  IMAGE_CONTENT_POLICY_USER_MESSAGE,
  IMAGE_SAFETY_BOARD_MESSAGE,
  IMAGE_SAFETY_CODE,
  IMAGE_SAFETY_USER_MESSAGE,
  isImageContentPolicyError,
  isImageSafetyError,
  type StillGenerationMode,
} from '@/lib/generation/stillPolicy'
import {
  stillPolicyErrorWithCode,
  toastStillPolicyFailure,
} from '@/lib/generation/stillPolicyNotify'
import {
  applyStillDirectorPatchToScene,
  type StillDirectorPatch,
} from '@/lib/intelligence/beat-still-director-fallback'
import { frameReferenceNotice } from '@/lib/vision/frameListFilters'
import { toast } from 'sonner'
import { SceneImageQuotaToast } from '@/components/vision/SceneImageQuotaToast'
import { evaluateGenerationError } from '@/lib/errors/generationErrorIntelligence'
import {
  applyBatchWardrobeSuggestions,
  applyCharacterWardrobeMutation,
  resolveCharacterId,
  updateCharacterAttributesInList,
  updateCharacterInList,
} from '@/lib/vision/updateCharacterReference'
import { castAppearanceAfterImage } from '@/lib/character/castAppearanceAfterImage'
import {
  resolveCharacterLikenessInput,
  resolveDefaultWardrobeDescription,
} from '@/lib/character/characterReferencePrompts'
import { resolveCastIdentityGenerationPrompt } from '@/lib/intelligence/reference-still-director-fallback'
import { updateObjectReferenceInList } from '@/lib/vision/updateObjectReference'
import { repairDuplicateReferenceIds } from '@/lib/vision/dedupeReferenceIds'
import {
  mergeObjectDuplicateIgnores,
  mergeObjectRows,
  objectNamesMatch,
  pruneObjectDuplicateIgnores,
  rewriteScenesForObjectDelete,
  rewriteScenesForObjectMerge,
  selectCanonicalNewObjects,
} from '@/lib/vision/objectDuplicateClusters'

// Dynamic import to break TDZ initialization chain - ScriptPanel imports heavy scene-production modules
const ScriptPanel = dynamic(
  () => import('@/components/vision/ScriptPanel').then(mod => ({ default: mod.ScriptPanel })),
  { 
    ssr: false, 
    loading: () => (
      <div className="flex items-center justify-center h-full p-8 text-zinc-500">
        <div className="flex flex-col items-center gap-2">
          <div className="animate-spin h-6 w-6 border-2 border-zinc-500 border-t-transparent rounded-full" />
          <span>Loading Script Panel...</span>
        </div>
      </div>
    )
  }
)
import { SceneProgressDashboard, type SceneProgressItem } from '@/components/vision/SceneProgressDashboard'
import { ProductionOnboarding } from '@/components/vision/ProductionOnboarding'
import { VisionLoadingOverlay } from '@/components/vision/VisionLoadingOverlay'
import { useSceneProgressItems } from '@/hooks/vision/useSceneProgressItems'
import {
  evaluateProductionReadyChecklist,
  canRunExpress,
} from '@/lib/production/productionReadinessGate'
import { formatReferenceReadinessMessage, resolveSceneReferenceReadiness } from '@/lib/vision/referenceReadiness'
import type { ReferenceExpressScope } from '@/lib/vision/referenceExpress/types'
import { referenceExpressAgentLabel } from '@/lib/vision/libraryKindAgents'
import {
  resolveBeatReferenceRequirements,
  resolveSceneRequiredReferences,
  selectUndrawnExpressableRequirements,
  type SceneReferenceOverrides,
} from '@/lib/vision/sceneReferenceRequirements'
// Dynamic import to break TDZ chain - SceneGallery → SceneProductionManager → SegmentStudio
// shares scope-hoisted modules with ScriptPanel chunk causing 'Cannot access te before initialization'
const SceneGallery = dynamic(
  () => import('@/components/vision/SceneGallery').then(mod => ({ default: mod.SceneGallery })),
  { ssr: false }
)
import type {
  ExpressSceneStatus,
  ExpressSceneStatusMap,
  ExpressPhase,
  ExpressPhaseStatus,
} from '@/components/vision/SceneGallery'
import type { ExpressConfirmOptions } from '@/components/vision/ExpressConfirmDialog'
import {
  ExpressBeatFrameProgressOverlay,
  type ExpressOverlayPhase,
} from '@/components/vision/ExpressBeatFrameProgressOverlay'
import {
  AgentDockStack,
  AgentRunDock,
  type AgentRunItem,
  type AgentRunTone,
} from '@/components/vision/AgentRunDock'
import {
  ExpressProjectRunDock,
  type ExpressProjectRunState,
} from '@/components/vision/ExpressProjectRunDock'
import {
  AudioAgentRunDock,
  type AudioAgentRunState,
} from '@/components/vision/AudioAgentRunDock'
import { DirectionRunDock } from '@/components/vision/DirectionRunDock'
import {
  ScriptInceptionDock,
  type ScriptInceptionRunState,
} from '@/components/vision/ScriptInceptionDock'
import {
  isAbortError,
  requestSceneShotDirection,
  runScriptInceptionFollowups,
} from '@/lib/vision/scriptInceptionFollowups'
import { formatElapsedClock } from '@/lib/vision/sceneDirectorProgress'
import { DirectFrameRunDock, type DirectFrameRunState } from '@/components/vision/DirectFrameRunDock'
import {
  VideoAgentRunDock,
  type VideoAgentRunState,
} from '@/components/vision/VideoAgentRunDock'
import { AgentRunStoreDocks } from '@/components/vision/AgentRunStoreDocks'
import type { AudioAgentRunReport, AudioRunItem } from '@/lib/audio/audioAgentRunReport'
import {
  dismissAgentRun,
  failAgentRun,
  finishAgentRun,
  patchAgentRun,
  setAgentRunItem,
  startAgentRun,
} from '@/store/useAgentRunStore'
import type { VideoQueueRunReport } from '@/lib/video/videoQueueRunReport'
import {
  buildExpressBeatFrameItems,
  hasFrameErrors,
  slotKeyFromBeat,
  updateBeatFrameItemStatus,
  type ExpressBeatFrameItem,
  type ExpressBeatFrameStatus,
} from '@/lib/storyboard/expressBeatFrameProgress'
import { GenerationProgress } from '@/components/vision/GenerationProgress'
const ProductionStreamsManager = dynamic(
  () =>
    import('@/components/production/ProductionStreamsManager').then((mod) => ({
      default: mod.ProductionStreamsManager,
    })),
  { ssr: false }
)
import { NotificationCenter } from '@/components/notifications/NotificationCenter'
import { useSession } from 'next-auth/react'
import { useBackgroundJob } from '@/hooks/useBackgroundJob'
import {
  BackgroundJobDock,
  describeReferenceExpressResult,
} from '@/components/vision/BackgroundJobDock'
import { slimPolishScene } from '@/lib/script/scenePolish/formatPolishBeats'
import {
  BackgroundAnalysisHandoffDialog,
  hasAcknowledgedAnalysisHandoff,
} from '@/components/vision/BackgroundAnalysisHandoffDialog'
import {
  ensureBrowserNotificationPermission,
  notifyIfHidden,
} from '@/lib/notifications/browserNotification'
import { promoteCompletedSceneRender } from '@/lib/video/promoteRenderToBlob'
import type { SceneRenderQueuedInfo } from '@/lib/video/sceneRenderQueue'
import {
  buildDraftStream,
  getProjectStreams,
  type ProjectStream,
} from '@/lib/streams/projectStreams'
import { backfillBeatCaptionsForLanguage } from '@/lib/storyboard/beatCaptionTranslations'
import {
  mergeLanguageTranslationMaps,
  mergeTranslationsByLanguage,
} from '@/lib/storyboard/playerTranslations'
import { backfillMixerTextForScene } from '@/lib/storyboard/mixerTextTranslations'
import { getLanguageName } from '@/constants/languages'
import { getSceneProductionStateFromMetadata } from '@/lib/final-cut/projectProductionState'
import { ImageQualitySelector } from '@/components/vision/ImageQualitySelector'
import { VoiceSelector } from '@/components/tts/VoiceSelector'
import { Button, buttonVariants } from '@/components/ui/Button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Share2, ArrowRight, ArrowLeft, Play, Volume2, Image as ImageIcon, Copy, Check, X, Settings, Info, ChevronDown, ChevronUp, ChevronRight, Eye, Sparkles, BarChart3, Save, Home, FolderOpen, Key, CreditCard, User, Bookmark, FileText, Coins, ExternalLink, CheckCircle2, Circle, Music, Video, Loader2, Clapperboard, Layers, Film, Bot, AlertTriangle, RefreshCw, Languages } from 'lucide-react'
import {
  ProductionBuilderDialog,
  type ProductionBuilderLaunchContext,
} from '@/components/vision/ProductionBuilderDialog'
import { MultilanguageAgentDialog } from '@/components/vision/MultilanguageAgentDialog'
import {
  runMultilanguageAgent,
  type MultilanguageAgentOptions,
} from '@/lib/production/multilanguageAgent'
import {
  saveProductionAgentCheckpoint,
  loadProductionAgentCheckpoint,
  clearProductionAgentCheckpoint,
} from '@/lib/production/productionAgentPersistence'
import {
  ProductionAgentDock,
  type ProductionAgentDockState,
} from '@/components/vision/ProductionAgentDock'
import {
  runProductionAgent,
  isRateLimitProductionError,
  type ProductionBuilderOptions,
  type ProductionAgentShotDescriptor,
  type RateLimitedProductionItem,
} from '@/lib/production/runProductionAgent'
import { useStore } from '@/store/useStore'
import { resolveProjectArtStyle, resolveProjectAspectRatio, toVideoAspectRatio } from '@/lib/vision/artStyle'
import {
  applyArtStyleToProjectMetadata,
  resolveProjectArtStyleSpec,
  type ArtStyleSpec,
} from '@/lib/artStyle/globalArtStyle'
import { GlobalArtStyleDialog } from '@/components/vision/GlobalArtStyleDialog'
import {
  ReimagineFoundationDialog,
  type ReimagineFoundationField,
} from '@/components/vision/ReimagineFoundationDialog'
import { buildBlueprintReimagineUrl, resolveBlueprintProjectId } from '@/lib/blueprint/reimagineFoundationRoute'
import { VERTEX_QUOTA_EXHAUSTED_USER_MESSAGE } from '@/lib/vertexai/geminiTextFallback'

const DirectorChairIcon: React.FC<React.SVGProps<SVGSVGElement> & { size?: number }> = ({ size = 32, className, ...props }) => (
  <svg
    viewBox="0 0 64 64"
    width={size}
    height={size}
    aria-hidden="true"
    className={className}
    {...props}
  >
    <rect x="10" y="18" width="44" height="10" rx="2" className="fill-current" />
    <rect x="14" y="30" width="36" height="7" rx="2" className="fill-current" />
    <path d="M18 37L10 54" className="stroke-current" strokeWidth="3" strokeLinecap="round" />
    <path d="M46 37L54 54" className="stroke-current" strokeWidth="3" strokeLinecap="round" />
    <path d="M18 37L30 54" className="stroke-current" strokeWidth="3" strokeLinecap="round" />
    <path d="M46 37L34 54" className="stroke-current" strokeWidth="3" strokeLinecap="round" />
  </svg>
)
import Link from 'next/link'
import {
  loadBlueprintARFromMetadata,
  createAudienceDefinition,
  formatAudienceDefinitionForPrompt,
  type AudienceDefinition,
} from '@/lib/types/audienceResonance'
import {
  readFilmingStyleFromMetadata,
  type GlobalFilmingStyle,
} from '@/lib/script/filmingStyle'
import {
  mergeAppliedRecommendationIds,
  preserveAppliedRecommendationIds,
  recommendationId,
  recommendationText,
} from '@/lib/script/audienceResonance/highImpact'
const ScriptReviewModal = dynamic(
  () => import('@/components/vision/ScriptReviewModal').then((m) => ({ default: m.default })),
  { ssr: false }
)
const SceneEditorModal = dynamic(
  () => import('@/components/vision/SceneEditorModalV2').then((m) => ({ default: m.SceneEditorModal })),
  { ssr: false }
)
const FilmTreatmentReviewModal = dynamic(
  () =>
    import('@/components/vision/FilmTreatmentReviewModal').then((m) => ({
      default: m.FilmTreatmentReviewModal,
    })),
  { ssr: false }
)
const BYOKSettingsPanel = dynamic(
  () => import('@/components/vision/BYOKSettingsPanel').then((m) => ({ default: m.BYOKSettingsPanel })),
  { ssr: false }
)
import { NavigationWarningDialog } from '@/components/workflow/NavigationWarningDialog'
import { ScriptImportOnboardingBanner } from '@/components/vision/ScriptImportOnboardingBanner'
import { findSceneCharacters } from '../../../../../lib/character/matching'
import { isStoryboardNoCharacterScene } from '../../../../../lib/script/sceneClassification'
import { resolveQuickFrameActionPrompt } from '@/lib/vision/framePromptBaseline'
import { toCanonicalName } from '@/lib/character/canonical'
import { resolveDialogueTtsVoice } from '@/lib/character/dialogueTtsVoice'
import { refreshCastingBriefForAppearance } from '@/lib/character/applyCastingBriefUpdate'
import { getEdgeVoiceConfigForResolution } from '@/lib/tts/edgeTtsVoices'
import { backoffMsFor429Attempt, sleep } from '@/lib/tts/googleTtsRetry'
import { DEFAULT_CINEMATIC_NARRATOR } from '@/lib/tts/cinematicNarratorPresets'
import { loadPersistedAssistantVoice } from '@/lib/tts/productionAssistants'
import { v4 as uuidv4 } from 'uuid'
import { useProcessWithOverlay } from '@/hooks/useProcessWithOverlay'
import { useOverlayStore } from '@/store/useOverlayStore'
import { ModerationReportPanel } from '@/components/moderation/ModerationReportPanel'
import { ModerationValidateButton } from '@/components/moderation/ModerationValidateButton'
import type { ModerationReport } from '@/lib/moderation/moderationPipeline'
import { useSidebarData, useSidebarQuickActions } from '@/hooks/useSidebarData'
import { DetailedSceneDirection } from '@/types/scene-direction'
import { cn } from '@/lib/utils'
import { generateSceneContentHash, getScriptDirectionReadiness } from '@/lib/utils/contentHash'
import {
  isSceneOutline,
  isSceneScriptReadyForReferences,
  sceneContinuityActions,
  sceneHasScreenplayBody,
} from '@/lib/vision/sceneScriptReadiness'
import { sanitizeReturnTo } from '@/lib/navigation/sanitizeReturnTo'
import {
  ReferenceLibraryDialog,
  type ReferenceLibraryDeepLink,
  type ReferenceLibraryTab,
} from '@/components/vision/ReferenceLibraryDialog'
import type { JitRequirementUpdatePayload } from '@/components/vision/SceneReferencesPanel'
import type { AutoAddedObject } from '@/components/vision/ObjectSuggestionPanel'
import { PromoStudioDialog } from '@/components/publishing/PromoStudioDialog'
import {
  getPublishingState,
  upsertPublishingState,
} from '@/lib/publish/publishingState'
import { resolvePromoBeatMedia, resolvePromoPlayback } from '@/lib/publish/promoBeatMedia'
import {
  findPromoSceneIndex,
  findPromoScenes,
  hydratePromoSceneWithSharedShots,
  isPromoCinematicScene,
  removePromoSceneFromScenes,
  syncPromoSharedBeatsToSourceScenes,
  upsertPromoSceneInScenes,
  type PromoSceneBeat,
} from '@/lib/publish/buildPromoScene'
import {
  parsePromoSceneResponse,
  slimPromoProductionStateForRequest,
  type PromoServerPersistedDelta,
} from '@/lib/publish/promoSceneApi'
import {
  promoAgentShotNeedsGeneration,
  promoOnScreenEnglish,
  promoShotLocalizes,
  readPromoShotLocalization,
  type PromoAgentRunRequest,
  type PromoBeatClipRequest,
} from '@/lib/publish/promoLanguage'
import { runPromoAgent } from '@/lib/publish/runPromoAgent'
import type { PromoTrailerBeatPlan } from '@/types/publishingAssets'
import { isOptimizedShotDirection } from '@/lib/publish/promoShotCatalog'
import {
  composeLanguageClipPrompt,
  englishSpokenLine,
  extractPromptSignageTexts,
  preferStoredSpokenTranslation,
  preserveSignageCaseAndFormulaStyle,
  replacePromoOnScreenText,
} from '@/lib/scene/languageClipPrompt'
import { translateGuideDialogueLine } from '@/lib/scene/translateGuideDialogue'
import { isStoredTranslationTimedForShot } from '@/lib/translation/timedDialogueMetrics'
import { resolveDirectShotTarget, type DirectShotRequest, type DirectShotTarget } from '@/lib/vision/directShotTarget'
import {
  boundBeatReferenceSelection,
  directionFromDirectorPatch,
  freshBeatReferenceSelection,
  saveDirectorPatchToScenes,
  syncSceneDirectionToContinuityCatalog,
} from '@/lib/vision/saveBeatDirection'
import { requestOptimizedShotDirection } from '@/lib/vision/shotDirectionAgent'
import { VisualReference, VisualReferenceType, VisionReferencesPayload, LocationReference, LocationVersion } from '@/types/visionReferences'
import type { ProductionStream, SceneProductionData, SceneProductionReferences, SegmentKeyframeSettings } from '@/components/vision/scene-production/types'
import { withAppendedProductionStream } from '@/lib/projects/planSceneRenderAppend'
import {
  SCENE_RENDER_APPENDED_EVENT,
  appendSceneRenderClient,
} from '@/lib/projects/appendSceneRenderClient'
import { FINAL_CUT_SELECTION_UPDATED_EVENT } from '@/lib/final-cut/persistFinalCutSelection'
import { resolvePromoScreeningVideoUrl } from '@/lib/final-cut/resolveScreeningVideoStreamUrl'
import { readFinalCutSelection } from '@/hooks/final-cut/useFinalCutSelection'
import { patchMixerTrackVolumes } from '@/lib/scene/screeningTrackVolume'
import { applyIntelligentDefaults } from '@/lib/audio/anchoredTiming'
// audioTrackBuilder functions are imported dynamically inside callbacks to break TDZ scope-hoisting chain
import { buildSceneReferencePrompt } from '@/lib/vision/sceneReferencePromptBuilder'
import { extractLocation } from '@/lib/script/formatSceneHeading'
import { sanitizeScriptScenes } from '@/lib/script/segmentScript'
import { autoSanitizePrompt } from '@/utils/promptModerator'
import { hydrateVisionStateFromFullProject } from '@/lib/vision/hydrateVisionProjectImages'
import { uploadAssetViaAPI } from '@/lib/vision/uploads'
import { appendStoryboardFrame, removeStoryboardFrame, findStoryboardFrame, getOrderedStoryboardFrames, enumerateStoryboardFrameSlots, beatFrameSlotKey, storyboardGeneratingSlotKey } from '@/lib/storyboard/types'

// Scene Analysis interface for score generation
interface SceneAnalysis {
  overallScore: number
  directorScore: number
  audienceScore: number
  generatedAt: string
  recommendations: any[]
  iterationCount?: number  // Track analysis iterations for score stabilization
  appliedRecommendationIds?: string[]  // Track which recommendations were applied
}

// Character wardrobe collection - allows multiple outfit variations per character
interface CharacterWardrobe {
  id: string
  name: string  // e.g., "Office Attire", "Casual", "Formal Event"
  description: string  // Detailed wardrobe description for image prompts
  accessories?: string  // Optional accessories
  previewImageUrl?: string  // Generated preview image of character in this wardrobe (legacy)
  headshotUrl?: string  // Headshot preview (shoulders-up)
  fullBodyUrl?: string  // Full body preview (head-to-toe)
  combinedCharacterRefUrl?: string  // Stored PiP character card
  sceneNumbers?: number[]  // Which scenes this wardrobe applies to
  appearanceNotes?: string  // Makeup, hair state, visible injuries/marks
  isDefault: boolean
  createdAt: string
}

// Scene-level wardrobe assignment for characters
interface SceneCharacterWardrobe {
  characterId: string
  wardrobeId: string  // References CharacterWardrobe.id
}

// Scene interface with score analysis
interface Scene {
  id?: string
  heading?: string | { text: string }
  visualDescription?: string
  narration?: string
  dialogue?: any[]
  music?: string | { description: string }
  sfx?: any[]
  imageUrl?: string
  narrationAudioUrl?: string
  musicAudio?: string
  duration?: number
  scoreAnalysis?: SceneAnalysis
  sceneDirection?: DetailedSceneDirection
  appliedRecommendations?: string[]  // Legacy field
  appliedRecommendationIds?: string[]  // New field for score stabilization
  analysisIterationCount?: number  // Track iterations for score stabilization
  characterWardrobes?: SceneCharacterWardrobe[]  // Per-scene wardrobe overrides
  // Audience Resonance scene-level analysis (persisted)
  audienceAnalysis?: {
    score: number
    pacing: 'slow' | 'moderate' | 'fast'
    tension: 'low' | 'medium' | 'high'
    characterDevelopment: 'minimal' | 'moderate' | 'strong'
    visualPotential: 'low' | 'medium' | 'high'
    notes: string
    recommendations: Array<string | { text: string; category?: string; targetElement?: string; impact?: 'structural' | 'polish' }>
    appliedRecommendationIds?: string[]
    analyzedAt: string
    optimizedAt?: string  // Track when scene was last optimized for sync CTA
    previousScore?: number
  }
  [key: string]: any
}

type SceneBookmark = {
  sceneId: string
  sceneNumber: number
}

/**
 * Why an Express References run did or did not start.
 *
 * Auto-chaining needs the distinction: `nothing-to-do` means the frames can go
 * straight away, `already-running` means wait for the run in flight rather
 * than starting a second one, and `error` has to abort the chain instead of
 * drawing frames against references that were never drawn.
 */
type ReferenceExpressStartOutcome =
  | { outcome: 'started'; itemCount: number }
  | { outcome: 'already-running' }
  | { outcome: 'nothing-to-do' }
  | { outcome: 'script-not-ready' }
  | { outcome: 'error'; error: string }

type ReferenceExpressStartOptions = {
  /** Kind agents wait for identity/base stills before nested wardrobe/version gen. */
  waitUntilDone?: boolean
  /** Persist script alongside references when Continuity Agent synced scene direction/beat selections. */
  includeScriptInSync?: boolean
}

// UUID v4 validation regex - rejects placeholder IDs like 'new-project'
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// Helper to validate projectId before API calls
const isValidProjectId = (id: string | undefined | null): boolean => {
  return !!id && UUID_REGEX.test(id)
}

const getSceneProductionKey = (scene: Scene, index: number): string =>
  (scene as any)?.sceneId || scene.id || `scene-${index}`

/**
 * Fold a segmentation result into a scene's existing production data.
 *
 * Segmentation only authors the beat list, so replacing the whole entry threw
 * away everything else the scene had accumulated — including the mixer settings
 * the Screening Room saves, which a backfill derive could land on top of.
 */
const mergeSegmentedProductionData = (
  current: SceneProductionData | undefined,
  next: SceneProductionData
): SceneProductionData => mergeSceneProductionData(current, next) ?? next

// Helper function to normalize character names by removing screenplay annotations
const normalizeCharacterName = (name: string): string => {
  if (!name) return ''
  
  // Remove common screenplay annotations:
  // (V.O.), (O.S.), (CONT'D), (V.O. - from video), etc.
  return name
    .replace(/\s*\([^)]*\)\s*/g, '') // Remove anything in parentheses
    .trim()
}

// Helper function to normalize scenes from various data paths
// This ensures consistent scene access across all components
function sanitizeScriptDialogueLines(scriptData: any): any {
  return sanitizeScriptScenes(scriptData)
}

function normalizeScenes(source: any): any[] {
  if (!source) return []

  const candidates = [
    source?.script?.scenes,
    source?.scenes,
    source?.visionPhase?.script?.script?.scenes,
    source?.visionPhase?.scenes,
    source?.metadata?.visionPhase?.script?.script?.scenes,
    source?.metadata?.visionPhase?.scenes
  ]

  // First, try to find a non-empty array
  for (const candidate of candidates) {
    if (Array.isArray(candidate) && candidate.length > 0) {
      return candidate
    }
  }

  // If all are empty, return the first valid array (even if empty)
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate
    }
  }

  return []
}

// Helper function to ensure narrator character exists
const ensureNarratorCharacter = (characters: Character[], narrationVoice?: VoiceConfig): Character => {
  const existingNarrator = characters.find(char => char.type === 'narrator')
  
  if (existingNarrator) {
    return existingNarrator
  }
  
  // Create new narrator character
  return {
    id: 'narrator-1',
    name: 'Narrator',
    description: 'Storytelling voice for scene narration',
    type: 'narrator',
    voiceConfig: narrationVoice || {
      provider: 'google',
      voiceName: DEFAULT_CINEMATIC_NARRATOR.displayName,
      voiceId: DEFAULT_CINEMATIC_NARRATOR.voiceId,
      prompt: DEFAULT_CINEMATIC_NARRATOR.profile,
    }
  }
}

interface VoiceConfig {
  provider: 'elevenlabs' | 'google'
  voiceId: string
  voiceName: string
  // ElevenLabs specific
  stability?: number
  similarityBoost?: number
  // Google specific
  languageCode?: string
  prompt?: string // Director's Note (Audio Profile)
  // AI-generated voice description (cached)
  voiceDescription?: string
}

interface Character {
  id: string
  name: string
  description: string
  role?: 'protagonist' | 'main' | 'supporting'
  type?: 'character' | 'narrator' | 'description'
  referenceImage?: string
  appearanceDescription?: string
  gender?: 'male' | 'female' | 'non-binary' | 'unspecified'
  genderSource?: 'ai' | 'user'
  // Voice assignment
  voiceConfig?: VoiceConfig
  edgeVoiceConfig?: { voiceId: string; voiceName: string }
  edgeVoiceConfigByLang?: Record<string, { voiceId: string; voiceName: string }>
  // AI-generated voice description (cached from Gemini analysis)
  voiceDescription?: string
  // URL to stored voice training audio sample (MP3 in Vercel Blob)
  voiceTrainingAudioUrl?: string
  // Wardrobe collection - allows multiple outfit variations
  wardrobes?: CharacterWardrobe[]
  // Legacy single wardrobe fields (for backwards compatibility)
  defaultWardrobe?: string
  wardrobeAccessories?: string
}

interface BYOKSettings {
  imageProvider: 'google' | 'openai' | 'stability'
  imageModel: string
  audioProvider: 'google' | 'elevenlabs'
  audioModel: string
  videoProvider: 'runway' | 'pika' | 'kling'
  videoModel: string
}

interface Project {
  id: string
  title: string
  description: string
  duration?: number
  genre?: string
  tone?: string
  series_id?: string | null  // Series integration
  episode_number?: number | null  // Episode number within series
  metadata?: {
    blueprintVariant?: string
    filmTreatmentVariant?: any
    imageQuality?: 'max' | 'auto' // NEW: Image generation quality setting
    visionPhase?: {
      script?: any
      characters?: any[]
      scenes?: any[]
      scriptGenerated?: boolean
      charactersGenerated?: boolean
      scenesGenerated?: boolean
      narrationVoice?: VoiceConfig
      descriptionVoice?: VoiceConfig
    }
  }
}

const VISION_SCROLL_PANEL_SELECTOR = '[data-vision-scroll-panel]'

function isInsideOpenDialog(el: HTMLElement | null): boolean {
  return !!el?.closest('[role="dialog"]')
}

function findVisionScrollPanelMarker(start: HTMLElement | null): HTMLElement | null {
  let el: HTMLElement | null = start
  while (el) {
    if (el.matches(VISION_SCROLL_PANEL_SELECTOR)) {
      return el
    }
    el = el.parentElement
  }
  return null
}

function canScrollVertically(panel: HTMLElement, deltaY?: number): boolean {
  const maxScrollTop = panel.scrollHeight - panel.clientHeight
  if (maxScrollTop <= 0) return false
  if (deltaY === undefined) return true
  if (deltaY > 0) return panel.scrollTop < maxScrollTop
  if (deltaY < 0) return panel.scrollTop > 0
  return false
}

function findNearestScrollableAncestor(
  start: HTMLElement | null,
  deltaY: number
): HTMLElement | null {
  let el: HTMLElement | null = start
  while (el) {
    const style = window.getComputedStyle(el)
    const overflowY = style.overflowY
    if ((overflowY === 'auto' || overflowY === 'scroll') && canScrollVertically(el, deltaY)) {
      return el
    }
    el = el.parentElement
  }
  return null
}

function findDefaultVisionScrollPanelFallback(pointer: { x: number; y: number }): HTMLElement | null {
  const markers = Array.from(document.querySelectorAll<HTMLElement>(VISION_SCROLL_PANEL_SELECTOR))
  if (markers.length === 0) return null

  for (const marker of markers) {
    const rect = marker.getBoundingClientRect()
    if (
      pointer.x >= rect.left &&
      pointer.x <= rect.right &&
      pointer.y >= rect.top &&
      pointer.y <= rect.bottom
    ) {
      return marker
    }
  }

  const main = document.querySelector('main')
  for (const marker of markers) {
    if (main?.contains(marker) && !marker.closest('aside')) {
      return marker
    }
  }

  return markers[0] ?? null
}

function resolveActiveVisionScrollPanel(
  pointer: { x: number; y: number },
  hoveredEl?: HTMLElement | null
): HTMLElement | null {
  const hovered =
    hoveredEl !== undefined
      ? hoveredEl
      : (document.elementFromPoint(pointer.x, pointer.y) as HTMLElement | null)
  const fromPointer = findVisionScrollPanelMarker(hovered)
  if (fromPointer) return fromPointer

  const active = document.activeElement as HTMLElement | null
  const fromFocus = findVisionScrollPanelMarker(active)
  if (fromFocus) return fromFocus

  return findDefaultVisionScrollPanelFallback(pointer)
}

function scrollVisionPanel(
  panel: HTMLElement,
  direction: 'up' | 'down',
  amount: number
): boolean {
  const maxScrollTop = panel.scrollHeight - panel.clientHeight
  if (maxScrollTop <= 0) return false

  const before = panel.scrollTop
  const delta = direction === 'down' ? amount : -amount
  panel.scrollBy({ top: delta, behavior: 'auto' })
  return panel.scrollTop !== before
}

export default function VisionPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params)
  const tStudio = useTranslations('production.studio')
  const tCommon = useTranslations('common')
  const tStillPolicy = useTranslations('production.direction.stillPolicy')
  
  // Reference Library dialog
  const [referenceLibraryOpen, setReferenceLibraryOpen] = useState(false)
  const [referenceLibraryInitialTab, setReferenceLibraryInitialTab] = useState<ReferenceLibraryTab | undefined>()
  const [referenceLibraryDeepLink, setReferenceLibraryDeepLink] =
    useState<ReferenceLibraryDeepLink | null>(null)
  const openReferenceLibrary = useCallback(
    (target?: ReferenceLibraryTab | ReferenceLibraryDeepLink) => {
      if (target && typeof target === 'object') {
        setReferenceLibraryInitialTab(target.tab)
        setReferenceLibraryDeepLink({ ...target, nonce: target.nonce ?? Date.now() })
      } else {
        setReferenceLibraryInitialTab(target)
        setReferenceLibraryDeepLink(null)
      }
      setReferenceLibraryOpen(true)
    },
    []
  )

  // Production Streams → Package & Ship signal (for menu/guide triggers)
  const [packageShipSignal, setPackageShipSignal] = useState(0)
  const [promoStudioOpen, setPromoStudioOpen] = useState(false)
  const openPromo = useCallback(() => {
    setPromoStudioOpen(true)
  }, [])
  const router = useRouter()
  const { data: session } = useSession()
  const { execute } = useProcessWithOverlay()
  const overlayShow = useOverlayStore((s) => s.show)
  const overlayHide = useOverlayStore((s) => s.hide)
  const overlaySetProgress = useOverlayStore((s) => s.setProgress)
  const overlaySetPhase = useOverlayStore((s) => s.setPhase)
  const overlaySetStatus = useOverlayStore((s) => s.setStatus)
  const overlayStore = useMemo(
    () => ({
      show: overlayShow,
      hide: overlayHide,
      setProgress: overlaySetProgress,
      setPhase: overlaySetPhase,
      setStatus: overlaySetStatus,
    }),
    [overlayShow, overlayHide, overlaySetProgress, overlaySetPhase, overlaySetStatus]
  )
  const [mounted, setMounted] = useState(false)
  const [project, setProject] = useState<Project | null>(null)
  const [script, setScript] = useState<any>(null)
  /** Session default for Stills Agent, Regen, and Direct Frame. Not persisted. */
  const [frameGenerationQuality, setFrameGenerationQuality] = useState<StoryboardQuality>('draft')
  /** Session default: Standard (Google) or Creative (Kling). Not persisted. */
  const [frameGenerationMode, setFrameGenerationMode] = useState<StillGenerationMode>('standard')
  /** Session default for Video Agent and Take. Not persisted. */
  const [videoGenerationQuality, setVideoGenerationQuality] = useState<VideoGenerationQuality>('draft')
  /** Session default: Standard (Google Veo) or Creative (Kling). Not persisted. */
  const [videoGenerationMode, setVideoGenerationMode] = useState<VideoGenerationMode>('standard')
  /** Session default source method: Reference (Continuity Library) or Frame (F2V start+end frames). Not persisted. */
  const [videoSourceMethod, setVideoSourceMethod] = useState<VideoSourceMethod>('auto')
  // Series/Episode context for subtitle display
  const [seriesInfo, setSeriesInfo] = useState<{
    seriesTitle: string
    episodeNumber: number
    seriesBibleVersion?: string
  } | null>(null)
  // Audience definition inherited from the parent series (fallback when the
  // project's own metadata has none). Keeps audience shared across the series.
  const [seriesAudienceDefinition, setSeriesAudienceDefinition] =
    useState<AudienceDefinition | null>(null)
  // Timestamp updated when script is edited - used to clear audio caches in ScreeningRoom
  const [scriptEditedAt, setScriptEditedAt] = useState<number>(Date.now())
  const [characters, setCharacters] = useState<any[]>([])
  const [scenes, setScenes] = useState<Scene[]>([])
  const [selectedSceneIndex, setSelectedSceneIndex] = useState<number | null>(null)
  const [pendingSceneWorkflowTab, setPendingSceneWorkflowTab] = useState<string | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [isRegeneratingScript, setIsRegeneratingScript] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [uploadingRef, setUploadingRef] = useState<Record<string, boolean>>({})
  const [validationWarnings, setValidationWarnings] = useState<Record<number, string>>({})
  const [latestModerationReport, setLatestModerationReport] = useState<ModerationReport | null>(null)

  // Phase 2: deferred image hydration after lite-first load
  const [needsImageHydration, setNeedsImageHydration] = useState(false)
  const [isHydratingImages, setIsHydratingImages] = useState(false)
  const hydrationAttemptedRef = useRef(false)
  const pendingPersistAfterHydrationRef = useRef(false)
  const [initialLoadComplete, setInitialLoadComplete] = useState(false)
  const [projectLoadError, setProjectLoadError] = useState<{
    message: string
    details?: string
    code?: string
    status?: number
  } | null>(null)
  // Debounce ref for audio clip persistence
  const audioClipPersistDebounceRef = useRef<NodeJS.Timeout | null>(null)
  
  // Enhanced validation info state (not just warnings)
  const [validationInfo, setValidationInfo] = useState<Record<number, {
    passed: boolean
    confidence: number
    message?: string
    warning?: string
    dismissed?: boolean
  }>>({})
  const searchParams = useSearchParams()
  const pathname = usePathname()
  type ProductionViewMode = 'studio' | 'streams' | 'screening'
  const parseProductionView = (params: URLSearchParams): ProductionViewMode => {
    const view = params.get('view')
    if (view === 'screening') return 'screening'
    if (view === 'streams') return 'streams'
    return 'studio'
  }
  const [productionView, setProductionView] = useState<ProductionViewMode>(() =>
    parseProductionView(searchParams)
  )
  const [screeningPlaybackHint, setScreeningPlaybackHint] = useState<
    import('@/lib/scene/screeningReviewModes').ScreeningPlaybackHint | null
  >(null)
  const [isGenVideoRunning, setIsGenVideoRunning] = useState(false)
  const [showDashboard, setShowDashboard] = useState(false)
  const [showNavigationWarning, setShowNavigationWarning] = useState(false)
  const [showTreatmentReview, setShowTreatmentReview] = useState(false)
  const [voiceAssignments, setVoiceAssignments] = useState<Record<string, any>>({})
  const [sceneReferences, setSceneReferences] = useState<VisualReference[]>([])
  const [objectReferences, setObjectReferences] = useState<VisualReference[]>([])
  const [objectDuplicateIgnores, setObjectDuplicateIgnores] = useState<string[]>([])
  const [locationReferences, setLocationReferences] = useState<LocationReference[]>([])
  const [generatingLocationId, setGeneratingLocationId] = useState<string | null>(null)
  const [isResettingContinuity, setIsResettingContinuity] = useState(false)
  const [sceneProductionState, setSceneProductionState] = useState<Record<string, SceneProductionData>>({})
  const [sceneBookmark, setSceneBookmark] = useState<SceneBookmark | null>(null)
  
  // Refs to track latest state for async operations (avoids stale closure in batch operations)
  const sceneReferencesRef = useRef<VisualReference[]>([])
  const objectReferencesRef = useRef<VisualReference[]>([])
  const objectDuplicateIgnoresRef = useRef<string[]>([])
  const objectTombstoneIdsRef = useRef<string[]>([])
  const locationReferencesRef = useRef<LocationReference[]>([])
  /**
   * Written through synchronously by `applySceneProductionUpdate` so several
   * updates batched into one tick still build on each other. Reading state
   * through a ref is what lets that helper keep its setters and its save out
   * of a `setState` updater, which React is free to re-run per render attempt.
   */
  const sceneProductionStateRef = useRef<Record<string, SceneProductionData>>({})
  const scriptRef = useRef<any>(null)
  const projectRef = useRef<any>(null)
  const charactersRef = useRef<any[]>([])
  const sceneBookmarkRef = useRef<SceneBookmark | null>(null)
  const bookmarkMutationSeqRef = useRef(0)
  const pendingBookmarkSaveCountRef = useRef(0)
  /** Serializes wardrobe persist updates per character to avoid concurrent read-modify-write races. */
  const wardrobePersistQueuesRef = useRef<Map<string, Promise<void>>>(new Map())
  /** Blocks stale handleScriptChange saves from reverting audio during bulk regen. */
  const audioRegenInProgressRef = useRef(false)
  
  // Keep refs in sync with state (refs for sceneReferences/objectReferences/locationReferences)
  useEffect(() => { sceneReferencesRef.current = sceneReferences }, [sceneReferences])
  useEffect(() => { objectReferencesRef.current = objectReferences }, [objectReferences])
  useEffect(() => { objectDuplicateIgnoresRef.current = objectDuplicateIgnores }, [objectDuplicateIgnores])
  useEffect(() => { locationReferencesRef.current = locationReferences }, [locationReferences])
  useEffect(() => { sceneProductionStateRef.current = sceneProductionState }, [sceneProductionState])
  
  // Script Review state - for Director and Audience review scoring
  const [directorReview, setDirectorReview] = useState<any>(null)
  const [audienceReview, setAudienceReview] = useState<any>(null)
  const [showReviewModal, setShowReviewModal] = useState(false)
  const [isDismissingImportOnboarding, setIsDismissingImportOnboarding] = useState(false)
  const [isGeneratingReviews, setIsGeneratingReviews] = useState(false)
  const [reviewsOutdated, setReviewsOutdated] = useState(false)
  // Background script analysis: the handoff dialog sets the expectation that
  // the user will be notified, replacing the blocking overlay.
  const [analysisHandoffOpen, setAnalysisHandoffOpen] = useState(false)
  const [analysisStarting, setAnalysisStarting] = useState(false)
  const analysisStartingRef = useRef(false)
  const [analysisEstimate, setAnalysisEstimate] = useState<number | undefined>(undefined)
  const pendingAnalysisAudienceRef = useRef<string | undefined>(undefined)

  const projectAudienceDefinition = useMemo(() => {
    const own = project?.metadata
      ? loadBlueprintARFromMetadata(project.metadata as Record<string, unknown>)
          .audienceDefinition
      : null
    // Fall back to the parent series' audience so the whole series stays aligned
    return own || seriesAudienceDefinition
  }, [project?.metadata, seriesAudienceDefinition])

  const projectFilmingStyle = useMemo(
    () =>
      readFilmingStyleFromMetadata(
        project?.metadata as Record<string, unknown> | undefined
      ),
    [project?.metadata]
  )
  const pendingAnalysisFilmingStyleRef = useRef<GlobalFilmingStyle | null | undefined>(undefined)

  const showScriptImportOnboarding = useMemo(() => {
    const meta = project?.metadata as Record<string, unknown> | undefined
    if (!meta) return false
    const visionPhase = meta.visionPhase as Record<string, unknown> | undefined
    const isScriptImport =
      meta.importSource === 'script-import' || visionPhase?.importSource === 'script-import'
    if (!isScriptImport) return false
    return !visionPhase?.importOnboardingDismissed
  }, [project?.metadata])

  // Keep script and project refs in sync (avoids stale closures in async operations)
  useEffect(() => { scriptRef.current = script }, [script])
  useEffect(() => { projectRef.current = project }, [project])
  useEffect(() => { charactersRef.current = characters }, [characters])

  const updateProjectState = useCallback(
    (
      visionPatch:
        | Record<string, unknown>
        | ((prevVisionPhase: Record<string, any>) => Record<string, unknown>),
      metadataPatch?: Record<string, unknown>,
      options?: { allowTimestampRewind?: boolean }
    ) => {
      if (projectRef.current) {
        projectRef.current = applyVisionPhasePatchToProject(
          projectRef.current,
          visionPatch,
          metadataPatch,
          options
        )
      }
      setProject((prev) =>
        applyVisionPhasePatchToProject(prev, visionPatch, metadataPatch, options)
      )
    },
    []
  )
  const updateProjectStateRef = useRef(updateProjectState)
  updateProjectStateRef.current = updateProjectState

  // [REVERSION-DEBUG] Helper to create script fingerprint for tracking stale writes
  const getScriptFingerprint = (s: any) => {
    if (!s) return 'null'
    const sceneCount = s?.script?.scenes?.length || 0
    const totalChars = JSON.stringify(s?.script?.scenes || []).length
    const firstScene = s?.script?.scenes?.[0]?.narration?.substring(0, 40) || 'none'
    return `scenes=${sceneCount},chars=${totalChars},first="${firstScene}"`
  }

  // ─── WRITE SERIALIZATION ────────────────────────────────────────────
  // All project PUT requests are funneled through this queue to prevent
  // concurrent writes from racing each other and causing data loss.
  // Each call waits for the previous save to finish before executing.
  const saveQueueRef = useRef<Promise<Response | null>>(Promise.resolve(null))
  const saveBaselineRef = useRef<ProjectSaveBaselineSnapshot>(createEmptySaveBaselineSnapshot())
  const pendingProductionPayloadsRef = useRef<
    Map<string, { payload: string; productionData: SceneProductionData }>
  >(new Map())
  const lastPersistedProductionPayloadsRef = useRef<Map<string, string>>(new Map())
  const productionPersistDrainPromiseRef = useRef<Promise<void> | null>(null)

  const serializedProjectSave = useCallback(async (
    body: Record<string, any>,
    debugLabel?: string,
    options?: {
      refreshLiveScript?: boolean
      mintScriptUpdatedAt?: boolean
      persistSceneIds?: string[]
    }
  ): Promise<Response> => {
    // Chain onto the previous save so writes are sequential
    const resultPromise = saveQueueRef.current.then(async () => {
      const label = debugLabel || 'unknown'
      let bodyToSend = body
      if (
        options?.refreshLiveScript ||
        options?.mintScriptUpdatedAt ||
        options?.persistSceneIds?.length
      ) {
        const liveScriptUpdatedAt = (
          projectRef.current?.metadata?.visionPhase as Record<string, any> | undefined
        )?.scriptUpdatedAt as string | undefined
        bodyToSend = refreshQueuedScriptPut(body, {
          liveScript: options.refreshLiveScript ? scriptRef.current : undefined,
          replaceScript: Boolean(options.refreshLiveScript && scriptRef.current),
          mintScriptUpdatedAt: options.mintScriptUpdatedAt !== false,
          ...(options.mintScriptUpdatedAt === false && liveScriptUpdatedAt
            ? { liveScriptUpdatedAt }
            : {}),
          persistSceneIds: options.persistSceneIds,
        })
      }

      // `refreshQueuedScriptPut` narrows `bodyToSend` to `persistSceneIds` and sets
      // `bodyToSend.partialSceneBatch = true` (leaving the original `body.partialSceneBatch`
      // undefined). Never treat a pre-delta partial subset as the full scene list when
      // advancing `saveBaselineRef` — doing so would shrink `sceneOrderIds` and wipe
      // digests for all untouched scenes, forcing the next save (e.g. Express sync) to
      // re-upload every scene in the project.
      const isPreDeltaPartial = Boolean(body.partialSceneBatch || bodyToSend.partialSceneBatch)
      const fullIncomingScenes = isPreDeltaPartial
        ? undefined
        : (bodyToSend?.metadata?.visionPhase?.script?.script?.scenes ??
           bodyToSend?.metadata?.visionPhase?.script?.scenes)

      // Delta-diff against last saved server baseline & peel off any `persistProduction`
      // scenes into lightweight per-scene PATCH calls so full-project PUTs never 413.
      const delta = diffProjectPutAgainstBaseline(bodyToSend, saveBaselineRef.current, {
        preserveScriptUpdatedAt: options?.mintScriptUpdatedAt === false,
      })
      bodyToSend = delta.body

      if (delta.changedProductionScenes.length > 0) {
        console.log(
          `[SAVE-QUEUE] ${label} persisting ${delta.changedProductionScenes.length} changed production scene(s) via lightweight PATCH`
        )
        for (const item of delta.changedProductionScenes) {
          try {
            const patchRes = await fetch(`/api/projects/${projectId}/production`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                sceneId: item.sceneId,
                productionData: item.productionData,
              }),
            })
            if (patchRes.ok) {
              saveBaselineRef.current.productionSceneDigests.set(
                item.sceneId,
                fastJsonFingerprint(item.productionData)
              )
            } else {
              console.warn(
                `[SAVE-QUEUE] ${label} production PATCH failed for ${item.sceneId}: status=${patchRes.status}`
              )
            }
          } catch (prodErr) {
            console.warn(
              `[SAVE-QUEUE] ${label} production PATCH error for ${item.sceneId}:`,
              prodErr
            )
          }
        }
      }

      if (delta.omittedUnchangedScenes > 0) {
        console.log(
          `[SAVE-QUEUE] ${label} delta save omitted ${delta.omittedUnchangedScenes} unchanged scene(s) (dirty=${delta.dirtySceneIds.length})`
        )
      }

      if (delta.noOp) {
        console.log(`[SAVE-QUEUE] ${label} skipped — no changes relative to saved baseline`)
        return new Response(JSON.stringify({ success: true, skippedNoOp: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }

      const inspectStaleScriptWrite = async (
        response: Response,
        sentBody: Record<string, any>,
        batchLabel: string
      ): Promise<boolean> => {
        if (!response.ok) return false
        if (!options?.refreshLiveScript && !options?.mintScriptUpdatedAt) return false
        try {
          const json = await response.clone().json()
          const sentAt = sentBody?.metadata?.visionPhase?.scriptUpdatedAt as string | undefined
          if (putResponseIndicatesStaleScriptWrite(json, sentAt)) {
            const serverScript = json.project?.metadata?.visionPhase?.script
            const serverAt = json.project?.metadata?.visionPhase?.scriptUpdatedAt
            if (serverScript) {
              setScript(serverScript)
              scriptRef.current = serverScript
              setScriptEditedAt(Date.now())
              updateProjectStateRef.current(
                {
                  script: serverScript,
                  scenes: serverScript?.script?.scenes,
                  ...(typeof serverAt === 'string' ? { scriptUpdatedAt: serverAt } : {}),
                },
                undefined,
                { allowTimestampRewind: true }
              )
              if (projectRef.current?.metadata) {
                saveBaselineRef.current = captureSaveBaselineFromMetadata(
                  projectRef.current.metadata
                )
              }
              toast.warning(
                'That script edit did not save because a newer copy was already stored. The editor was updated to match.'
              )
            }
            return true
          }
        } catch (error) {
          console.warn(`[SAVE-QUEUE] ${batchLabel} could not inspect PUT response for stale script`, error)
        }
        return false
      }

      const putOne = async (
        payloadBody: Record<string, any>,
        batchLabel: string,
        fullScenesForBaseline?: unknown[]
      ): Promise<Response> => {
        const fitted = fitProjectPutPayload(payloadBody)
        const payload = JSON.stringify(fitted.body)
        if (fitted.exceedsLimit) {
          console.error(
            `[SAVE-QUEUE] ${batchLabel} payload is ${(payload.length / 1024 / 1024).toFixed(2)}MB after fit — not sending (Vercel 413 over 4.5MB)`
          )
          toast.error('This save is too large to store. Try generating fewer frames, then save again.')
          return new Response(
            JSON.stringify({ error: 'Payload too large', code: 'PROJECT_PUT_TOO_LARGE' }),
            { status: 413, headers: { 'Content-Type': 'application/json' } }
          )
        }
        if (fitted.omitted.length > 0) {
          console.log(`[SAVE-QUEUE] ${batchLabel} omitted`, fitted.omitted)
        }
        console.log(`[SAVE-QUEUE] Starting save: ${batchLabel}`)
        try {
          let response = await fetch(`/api/projects/${projectId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
          })
          // Transient lock contention or pool saturation returns 503 retryable; retry once cleanly.
          if (response.status === 503) {
            console.warn(`[SAVE-QUEUE] ${batchLabel} returned 503 (busy); retrying once in 1.5s...`)
            await new Promise((resolve) => setTimeout(resolve, 1500))
            response = await fetch(`/api/projects/${projectId}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: payload,
            })
          }
          console.log(`[SAVE-QUEUE] Completed save: ${batchLabel}, status=${response.status}`)
          const wasStale = await inspectStaleScriptWrite(response, fitted.body, batchLabel)
          if (response.ok && !wasStale) {
            // Advance baseline using the unfitted `payloadBody` (so local MediaVersion arrays
            // stripped on wire don't falsely re-mark the scene dirty on the next edit)
            advanceSaveBaselineAfterPut(
              saveBaselineRef.current,
              payloadBody,
              fullScenesForBaseline
            )
          }
          return response
        } catch (error) {
          console.error(`[SAVE-QUEUE] Failed save: ${batchLabel}`, error)
          throw error
        }
      }

      const fitted = fitProjectPutPayload(bodyToSend)
      if (fitted.exceedsLimit) {
        const batches = splitScriptPutIntoFittingBatches(fitted.body)
        if (batches && batches.length > 1) {
          console.log(`[SAVE-QUEUE] ${label} splitting into ${batches.length} scene batches`)
          let last: Response = await putOne(batches[0], `${label}#1/${batches.length}`)
          if (!last.ok) return last
          for (let i = 1; i < batches.length; i++) {
            const isFinal = i === batches.length - 1
            last = await putOne(
              batches[i],
              `${label}#${i + 1}/${batches.length}`,
              isFinal && !isPreDeltaPartial && Array.isArray(fullIncomingScenes)
                ? fullIncomingScenes
                : undefined
            )
            if (!last.ok) return last
          }
          // Once all fitted batches succeed, sync full scene digests from `bodyToSend`
          advanceSaveBaselineAfterPut(
            saveBaselineRef.current,
            bodyToSend,
            !isPreDeltaPartial && Array.isArray(fullIncomingScenes)
              ? fullIncomingScenes
              : undefined
          )
          return last
        }
      }

      return putOne(
        bodyToSend,
        label,
        !isPreDeltaPartial && Array.isArray(fullIncomingScenes)
          ? fullIncomingScenes
          : undefined
      )
    })
    // Update the queue head (swallow rejections so the queue keeps moving)
    saveQueueRef.current = resultPromise.catch(() => null)
    return resultPromise
  }, [projectId])

  const persistObjectLibrary = useCallback(
    async (
      nextObjectReferences: VisualReference[],
      options: {
        objectDuplicateIgnores?: string[]
        extraDroppedIds?: string[]
        extraVisionPhase?: Record<string, unknown>
        debugLabel: string
      }
    ): Promise<Response> => {
      const currentProject = projectRef.current || project
      const storedDropped = currentProject?.metadata?.visionPhase?.references
        ?.droppedObjectReferenceIds as string[] | undefined
      const previousDropped = mergeDroppedObjectReferenceIds(
        objectTombstoneIdsRef.current,
        storedDropped,
        options.extraDroppedIds
      )
      const previousObjectReferences = currentProject?.metadata?.visionPhase?.references
        ?.objectReferences as VisualReference[] | undefined
      const references = visionReferencesPutPayload({
        sceneReferences: sceneReferencesRef.current,
        objectReferences: nextObjectReferences,
        locationReferences: locationReferencesRef.current,
        objectDuplicateIgnores: options.objectDuplicateIgnores,
        previousObjectReferences,
        extraDroppedIds: options.extraDroppedIds,
        previousDroppedObjectReferenceIds: previousDropped,
        replaceObjectReferences: true,
      })
      objectTombstoneIdsRef.current = mergeDroppedObjectReferenceIds(
        previousDropped,
        references.droppedObjectReferenceIds
      )
      const persistedReferences = { ...references }
      delete persistedReferences.replaceObjectReferences

      if (currentProject) {
        updateProjectState((prevVision) => ({
          ...options.extraVisionPhase,
          references: {
            ...(prevVision.references || {}),
            ...persistedReferences,
          },
        }))
      }

      return serializedProjectSave(
        visionPhasePut({
          ...options.extraVisionPhase,
          references,
        }),
        options.debugLabel
      )
    },
    [project, serializedProjectSave, updateProjectState]
  )

  const persistVisionCharacters = useCallback(
    async (charactersToSave: any[], debugLabel?: string): Promise<Response> => {
      charactersRef.current = charactersToSave
      setCharacters(charactersToSave)

      const currentProject = projectRef.current || project
      const existingVisionPhase = currentProject?.metadata?.visionPhase || {}
      const currentScript = scriptRef.current || script
      const currentScenes =
        currentScript?.script?.scenes ??
        existingVisionPhase.scenes ??
        scenes

      const response = await serializedProjectSave(
        visionPhasePut({ characters: charactersToSave }),
        debugLabel || 'persistVisionCharacters'
      )

      if (response.ok) {
        const latestScript = scriptRef.current || currentScript
        const latestScenes = latestScript?.script?.scenes ?? currentScenes
        updateProjectState({
          script: latestScript,
          scenes: latestScenes,
          characters: charactersToSave,
        })
      }

      return response
    },
    [project, script, scenes, serializedProjectSave, updateProjectState]
  )

  const handleDismissImportOnboarding = useCallback(async () => {
    if (!project?.id || isDismissingImportOnboarding) return
    setIsDismissingImportOnboarding(true)
    try {
      updateProjectState({ importOnboardingDismissed: true })

      await serializedProjectSave(
        visionPhasePut({ importOnboardingDismissed: true }),
        'dismiss-import-onboarding'
      )
    } catch (error) {
      console.error('[Vision] Failed to dismiss import onboarding:', error)
    } finally {
      setIsDismissingImportOnboarding(false)
    }
  }, [project?.id, isDismissingImportOnboarding, serializedProjectSave, updateProjectState])

  const persistVisionScriptScenes = useCallback(async (
    rawUpdatedScenes: any[],
    debugLabel?: string,
    options?: { preserveScriptUpdatedAt?: boolean }
  ): Promise<boolean> => {
    const currentScript = scriptRef.current
    const currentProject = projectRef.current
    if (!currentScript?.script || !currentProject?.id) return false

    const updatedScenes = syncPromoSharedBeatsToSourceScenes(rawUpdatedScenes)
    const refScenes = currentScript.script.scenes || []
    const projectPersistedScenes =
      currentProject.metadata?.visionPhase?.script?.script?.scenes || []
    const refAlreadyMatchesUpdated =
      Array.isArray(refScenes) &&
      refScenes.length === updatedScenes.length &&
      refScenes.every((scene: unknown, idx: number) => scene === updatedScenes[idx])
    const previousScenes =
      refAlreadyMatchesUpdated && Array.isArray(projectPersistedScenes) && projectPersistedScenes.length > 0
        ? projectPersistedScenes
        : refScenes
    const { scenes: scenesToSend, persistSceneIds } = persistSceneIdsForChangedScenes(
      previousScenes,
      updatedScenes
    )

    const updatedScript = {
      ...currentScript,
      script: { ...currentScript.script, scenes: updatedScenes },
    }
    const putScript = persistSceneIds
      ? { ...updatedScript, script: { ...updatedScript.script, scenes: scenesToSend } }
      : updatedScript
    // refreshLiveScript reads scriptRef at send time. The useEffect that
    // mirrors `script` has not run yet, so without this the PUT replaces
    // the versioned payload with the pre-generate snapshot.
    scriptRef.current = updatedScript
    setScript(updatedScript)

    // Script and timestamp only — one scene when callers replaced a single
    // index. Production has its own PATCH; characters have persistVisionCharacters;
    // omitted scenes stay in the DB via mergeSceneArraysForPersistence.
    const preserveTimestamp = options?.preserveScriptUpdatedAt === true
    const existingScriptUpdatedAt = (
      currentProject.metadata?.visionPhase as Record<string, any> | undefined
    )?.scriptUpdatedAt as string | undefined
    const FAST_CHUNK_SIZE = 2
    const chunkedSceneIdBatches: Array<string[] | undefined> =
      persistSceneIds &&
      persistSceneIds.length > FAST_CHUNK_SIZE &&
      persistSceneIds.length < updatedScenes.length
        ? Array.from(
            { length: Math.ceil(persistSceneIds.length / FAST_CHUNK_SIZE) },
            (_, idx) => persistSceneIds.slice(idx * FAST_CHUNK_SIZE, (idx + 1) * FAST_CHUNK_SIZE)
          )
        : [persistSceneIds]

    let lastResponse: Response | null = null
    for (let batchIdx = 0; batchIdx < chunkedSceneIdBatches.length; batchIdx++) {
      const batchIds = chunkedSceneIdBatches[batchIdx]
      const batchScenes = batchIds
        ? updatedScenes.filter((scene: any, idx: number) => {
            const id = sceneIdentity(scene) || `scene-${scene?.sceneNumber || idx + 1}`
            return batchIds.includes(id)
          })
        : scenesToSend
      const batchScript = batchIds
        ? { ...updatedScript, script: { ...updatedScript.script, scenes: batchScenes } }
        : putScript
      const batchLabel =
        chunkedSceneIdBatches.length > 1
          ? `${debugLabel || 'persistVisionScriptScenes'}#${batchIdx + 1}/${chunkedSceneIdBatches.length}`
          : debugLabel || 'persistVisionScriptScenes'
      const response = await serializedProjectSave(
        {
          ...(batchIds && batchIds.length < updatedScenes.length ? { partialSceneBatch: true } : {}),
          metadata: {
            visionPhase: {
              script: batchScript,
              ...(preserveTimestamp
                ? existingScriptUpdatedAt
                  ? { scriptUpdatedAt: existingScriptUpdatedAt }
                  : {}
                : { scriptUpdatedAt: new Date().toISOString() }),
            },
          },
        },
        batchLabel,
        { refreshLiveScript: true, mintScriptUpdatedAt: !preserveTimestamp, persistSceneIds: batchIds }
      )
      lastResponse = response
      if (!response.ok) {
        console.error(`[persistVisionScriptScenes] Save failed: ${response.status}`)
        return false
      }
    }

    if (!lastResponse) return false
    const response = lastResponse

    const putAck = await response.clone().json().catch(() => null)
    const authoritativeScriptUpdatedAt =
      typeof putAck?.scriptUpdatedAt === 'string'
        ? putAck.scriptUpdatedAt
        : existingScriptUpdatedAt

    if (!putAck?.staleScriptWriteBlocked) {
      updateProjectStateRef.current({
        script: updatedScript,
        scenes: updatedScenes,
        ...(authoritativeScriptUpdatedAt
          ? { scriptUpdatedAt: authoritativeScriptUpdatedAt }
          : {}),
      })
    }

    return true
  }, [serializedProjectSave])

  /** Reconcile script scenes from project metadata (same logic as loadProject media merge). */
  const rehydrateScriptFromProject = useCallback(async (
    proj: any,
    options?: { mergeClientScenes?: boolean; repairIfRicher?: boolean }
  ) => {
    const visionPhase = proj?.metadata?.visionPhase
    const loadedScript = visionPhase?.script
    if (!loadedScript?.script) return

    const dbCanonicalScenes = loadedScript.script.scenes || []
    let baseScenes = dbCanonicalScenes

    if (options?.mergeClientScenes) {
      const clientScenes = scriptRef.current?.script?.scenes
      if (Array.isArray(clientScenes) && clientScenes.length > 0) {
        baseScenes = mergeScenesForScriptSave(clientScenes, dbCanonicalScenes)
      }
    }

    const resolvedScenes = resolveStoryboardScenes({
      script: {
        ...loadedScript,
        script: { ...loadedScript.script, scenes: baseScenes },
      },
      visionPhaseScenes: visionPhase?.scenes,
    })
    const useResolved =
      totalStoryboardMediaScore(resolvedScenes) >
      totalStoryboardMediaScore(baseScenes)
    const rawFinalScenes = syncPromoSharedBeatsToSourceScenes(
      useResolved ? resolvedScenes : baseScenes
    )
    const { scenes: finalScenes, changed: renumberedOnRehydrate } =
      syncSequentialSceneNumbers(rawFinalScenes)

    const nextScript = {
      ...loadedScript,
      script: { ...loadedScript.script, scenes: finalScenes },
    }
    const sanitizedScript = sanitizeScriptDialogueLines(nextScript)
    scriptRef.current = sanitizedScript
    setScript(sanitizedScript)
    setScriptEditedAt(Date.now())

    /**
     * Carry the server's `scriptUpdatedAt` into the project snapshot too.
     *
     * This refreshed `script` but never `project` / `projectRef.current`, so
     * `visionPhase.scriptUpdatedAt` stayed frozen at whatever it was when the
     * page loaded while the server kept bumping it on every write. During audio
     * regen `handleScriptChange` deliberately replays the existing timestamp,
     * which meant replaying a page-load one — and the PUT guard then rejected
     * the whole script as a stale write. That is the 43-minute `deltaMs` in the
     * `STALE SCRIPT WRITE BLOCKED` logs.
     */
    const serverTranslations =
      visionPhase?.translations && typeof visionPhase.translations === 'object'
        ? mergeTranslationsByLanguage(
            projectRef.current?.metadata?.visionPhase?.translations as
              | Record<string, Record<string, any>>
              | undefined,
            visionPhase.translations as Record<string, Record<string, any>>
          )
        : undefined
    const serverPlayerLabels =
      visionPhase?.playerLabels && typeof visionPhase.playerLabels === 'object'
        ? {
            ...((projectRef.current?.metadata?.visionPhase?.playerLabels as
              | Record<string, Record<string, string>>
              | undefined) ?? {}),
            ...(visionPhase.playerLabels as Record<string, Record<string, string>>),
          }
        : undefined

    updateProjectState({
      ...(typeof visionPhase?.scriptUpdatedAt === 'string'
        ? { scriptUpdatedAt: visionPhase.scriptUpdatedAt }
        : {}),
      ...(serverTranslations ? { translations: serverTranslations } : {}),
      ...(serverPlayerLabels ? { playerLabels: serverPlayerLabels } : {}),
      script: sanitizedScript,
      scenes: finalScenes,
    })

    if (options?.repairIfRicher) {
      const dbScore = totalStoryboardMediaScore(dbCanonicalScenes)
      const finalScore = totalStoryboardMediaScore(finalScenes)
      if (finalScore > dbScore || renumberedOnRehydrate) {
        await persistVisionScriptScenes(finalScenes, 'rehydrateScriptFromProject-repair')
        return
      }
    }

    if (saveBaselineRef.current.initialized) {
      advanceSaveBaselineAfterPut(
        saveBaselineRef.current,
        {
          metadata: {
            visionPhase: {
              script: sanitizedScript,
              ...(serverTranslations ? { translations: serverTranslations } : {}),
              ...(serverPlayerLabels ? { playerLabels: serverPlayerLabels } : {}),
            },
          },
        },
        finalScenes
      )
    }
  }, [persistVisionScriptScenes, updateProjectState])

  
  // Collapsible sidebar sections
  const [sectionsOpen, setSectionsOpen] = useState({
    workflow: true,
    progress: true,
    quickActions: true,
    reviewScores: true,
    projectStats: false,
    credits: true
  })
  const toggleSection = (section: keyof typeof sectionsOpen) => {
    setSectionsOpen(prev => ({ ...prev, [section]: !prev[section] }))
  }
  
  // Get user credits from store
  const user = useStore((state) => state.user)
  
  // Track if we've done initial production state load to avoid resetting during active generation
  const hasInitializedProductionState = useRef(false)
  // One in-flight generate-asset call per beat. A second click must not start another Omni job.
  const segmentGenerateInFlightRef = useRef(new Set<string>())
  
  // Calculate production readiness for workflow guards
  const productionReadiness = useMemo(() => {
    const speakingCharacters = Array.isArray(characters) ? characters.filter(c => c.type !== 'narrator') : []
    const voicesAssigned = speakingCharacters.filter(c => c.voiceConfig).length
    const charactersMissingVoices = speakingCharacters
      .filter(c => !c.voiceConfig)
      .map(c => c.name)
    
    const allScenes = script?.script?.scenes || []
    const scenesWithDirection = allScenes.filter((s: any) => s.sceneDirection).length
    const scenesWithImages = allScenes.filter((s: any) => s.imageUrl).length
    const scenesWithAudio = allScenes.filter((s: any) => 
      s.narrationAudioUrl || 
      (s.dialogue?.some((d: any) => d?.audioUrl))
    ).length
    
    return {
      voicesAssigned,
      totalCharacters: speakingCharacters.length,
      charactersMissingVoices,
      scenesWithDirection,
      totalScenes: allScenes.length,
      scenesWithImages,
      scenesWithAudio,
      isAudioReady: voicesAssigned === speakingCharacters.length && speakingCharacters.length >= 0,
      hasNarrationVoice: Array.isArray(characters) && !!characters.find(c => c.type === 'narrator')?.voiceConfig
    }
  }, [characters, script])

  const productionReadyChecklist = useMemo(
    () =>
      evaluateProductionReadyChecklist({
        characters: characters || [],
        scenes: script?.script?.scenes || [],
        objectReferences,
        locationReferences,
      }),
    [characters, script, objectReferences, locationReferences]
  )

  const expressGate = useMemo(
    () =>
      canRunExpress({
        checklist: productionReadyChecklist,
      }),
    [productionReadyChecklist]
  )

  /**
   * Project Run All / Gallery Express waits on the whole library.
   * Scene / beat / Direct paths use `blockedByMissingSceneReferences`.
   */
  const blockedByMissingReferences = useCallback((): boolean => {
    const readiness = productionReadyChecklist.referenceReadiness
    if (readiness.ready) return false
    toast.error(formatReferenceReadinessMessage(readiness), {
      description: 'Opening the Reference Library — use Library Agent to draw the missing references.',
    })
    openReferenceLibrary()
    return true
  }, [productionReadyChecklist.referenceReadiness, openReferenceLibrary])

  const focusSceneRefAgent = useCallback((sceneIndex: number) => {
    setPendingSceneReferencesIndex(sceneIndex)
    setSelectedSceneIndex?.(sceneIndex)
  }, [])

  const blockedByMissingSceneReferences = useCallback(
    (sceneIndex: number, beat?: Record<string, any> | null): boolean => {
      const scene = script?.script?.scenes?.[sceneIndex]
      if (!scene) return false
      const requirements =
        (beat
          ? resolveBeatReferenceRequirements({
              beat,
              scene,
              sceneIndex,
              characters,
              locationReferences,
              objectReferences,
            })
          : null) ??
        resolveSceneRequiredReferences({
          scene,
          sceneIndex,
          characters,
          locationReferences,
          objectReferences,
          overrides:
            (scene.referenceOverrides as SceneReferenceOverrides | undefined) ?? null,
        })
      const readiness = resolveSceneReferenceReadiness(requirements)
      if (readiness.ready) return false
      toast.error(formatReferenceReadinessMessage(readiness, 'scene'), {
        description:
          'Open this scene’s Continuity tab and run Continuity Agent to draw the missing stills.',
      })
      focusSceneRefAgent(sceneIndex)
      return true
    },
    [script, characters, locationReferences, objectReferences, focusSceneRefAgent]
  )

  /**
   * The server runs the same reference check, so a client whose reference state
   * is stale still gets the real reason instead of a raw 422 body.
   */
  const reportMissingReferenceImages = useCallback(
    (status: number, body: string, sceneIndex?: number): boolean => {
      if (status !== 422) return false
      let parsed: { code?: string; error?: string } | null = null
      try {
        parsed = JSON.parse(body)
      } catch {
        return false
      }
      if (parsed?.code !== 'MISSING_REFERENCE_IMAGES') return false
      if (sceneIndex != null) {
        toast.error(parsed.error || 'Generate this scene’s reference images first.', {
          description:
            'Open this scene’s Continuity tab and run Continuity Agent to draw the missing stills.',
        })
        focusSceneRefAgent(sceneIndex)
        return true
      }
      toast.error(parsed.error || 'Generate all reference images first.', {
        description: 'Opening the Reference Library — use Library Agent to draw the missing references.',
      })
      openReferenceLibrary()
      return true
    },
    [openReferenceLibrary, focusSceneRefAgent]
  )

  const lockedArtStyle = useMemo(
    () => resolveProjectArtStyle(project?.metadata),
    [project?.metadata]
  )

  const lockedArtStyleSpec = useMemo(
    () => resolveProjectArtStyleSpec(project?.metadata),
    [project?.metadata]
  )

  const [globalArtStyleDialogOpen, setGlobalArtStyleDialogOpen] = useState(false)

  const projectLookbook = useMemo((): ProjectLookbook | undefined => {
    const lookbook = (
      project?.metadata as { visionPhase?: { lookbook?: ProjectLookbook } } | undefined
    )?.visionPhase?.lookbook
    return lookbook && typeof lookbook === 'object' && lookbook.masterStyle
      ? lookbook
      : undefined
  }, [project?.metadata])

  const lockedAspectRatio = useMemo(
    () => resolveProjectAspectRatio(project?.metadata),
    [project?.metadata]
  )

  const [foundationReimagineOpen, setFoundationReimagineOpen] = useState(false)
  const [foundationReimagineField, setFoundationReimagineField] =
    useState<ReimagineFoundationField>('artStyle')

  const handleRefactorFoundation = useCallback(
    (field: ReimagineFoundationField = 'artStyle') => {
      setFoundationReimagineField(field)
      setFoundationReimagineOpen(true)
    },
    []
  )

  const navigateToBlueprintReimagine = useCallback(() => {
    const blueprintId = resolveBlueprintProjectId(
      project?.metadata as Record<string, unknown> | undefined
    )
    if (!blueprintId) {
      toast.error('No linked Blueprint project found. Open Blueprint from the project list.')
      return
    }
    router.push(
      buildBlueprintReimagineUrl({
        blueprintProjectId: blueprintId,
        productionProjectId: projectId,
        focus: foundationReimagineField,
      })
    )
  }, [project?.metadata, projectId, router, foundationReimagineField])

  const sceneProgressItems = useSceneProgressItems(
    script?.script?.scenes,
    sceneProductionState
  )

  useEffect(() => {
    // Only run sanitization on initial load, not on subsequent project changes
    // This prevents resetting GENERATING status during active video generation
    if (hasInitializedProductionState.current) {
      return
    }
    
    const productionScenes =
      project?.metadata?.visionPhase?.production?.scenes as Record<string, SceneProductionData> | undefined
    if (productionScenes && typeof productionScenes === 'object') {
      hasInitializedProductionState.current = true
      try {
        const cloned = JSON.parse(JSON.stringify(productionScenes)) as Record<string, SceneProductionData>
        
        // Debug: Log what we're loading
        const productionStreamsCount = Object.values(cloned).reduce((sum, scene) => 
          sum + (scene.productionStreams?.length || 0), 0
        )
        console.log('[VisionPage] Loading production data:', {
          sceneCount: Object.keys(cloned).length,
          totalProductionStreams: productionStreamsCount,
          sceneDetails: Object.entries(cloned).slice(0, 3).map(([sceneId, data]) => ({
            sceneId,
            segmentCount: data.segments?.length || 0,
            streamCount: data.productionStreams?.length || 0,
            hasRenderData: !!data.renderedSceneUrl
          }))
        })
        
        // Sanitize stuck 'GENERATING' statuses - reset them to 'PENDING'
        // This handles cases where generation was interrupted (page refresh, network error, etc.)
        // Only runs on initial load, not during active generation
        for (const sceneId of Object.keys(cloned)) {
          const production = cloned[sceneId]
          if (production?.segments) {
            production.segments = production.segments.map((segment) => {
              if (segment.status !== 'GENERATING') return segment
              if (segmentHasPlayableVideo(segment)) {
                return healMissingVideoPointer({
                  ...segment,
                  status: 'COMPLETE',
                  assetType: segment.assetType || 'video',
                })
              }
              console.log(`[VisionPage] Resetting stuck GENERATING status for shot ${segment.segmentId}`)
              return { ...segment, status: 'PENDING' as const }
            })
          }
        }
        
        sceneProductionStateRef.current = cloned
        setSceneProductionState(cloned)
      } catch {
        sceneProductionStateRef.current = productionScenes
        setSceneProductionState(productionScenes)
      }
    }
  }, [project?.metadata?.visionPhase?.production?.scenes])

  // Wrapper for setScript that also updates the edit timestamp AND saves to database
  // This ensures ScreeningRoom clears audio caches when script is edited via ScriptEditorModal
  // and that changes are persisted to the database
  // Reference Library opens in a dialog (see openReferenceLibrary below)

  const promptSyncInFlightCountRef = useRef(0)
  const promptSyncSafetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [isUpdatingScriptPrompts, setIsUpdatingScriptPrompts] = useState(false)
  const beginPromptSync = useCallback(() => {
    promptSyncInFlightCountRef.current += 1
    setIsUpdatingScriptPrompts(true)
    if (promptSyncSafetyTimerRef.current) {
      clearTimeout(promptSyncSafetyTimerRef.current)
    }
    promptSyncSafetyTimerRef.current = setTimeout(() => {
      promptSyncInFlightCountRef.current = 0
      setIsUpdatingScriptPrompts(false)
      promptSyncSafetyTimerRef.current = null
    }, 2500)
  }, [])
  const endPromptSync = useCallback(() => {
    promptSyncInFlightCountRef.current = Math.max(0, promptSyncInFlightCountRef.current - 1)
    if (promptSyncInFlightCountRef.current === 0) {
      if (promptSyncSafetyTimerRef.current) {
        clearTimeout(promptSyncSafetyTimerRef.current)
        promptSyncSafetyTimerRef.current = null
      }
      setIsUpdatingScriptPrompts(false)
    }
  }, [])
  const applySceneProductionUpdateRef = useRef<
    ((
      sceneId: string,
      updater:
        | SceneProductionData
        | ((current: SceneProductionData | undefined) => SceneProductionData | undefined)
    ) => void) | null
  >(null)

  const syncProductionPromptsForScenes = useCallback(
    (scenesList: any[], options?: { onlyBeatId?: string }) => {
      if (!Array.isArray(scenesList) || scenesList.length === 0) return
      const currentMap = sceneProductionStateRef.current
      if (!currentMap || Object.keys(currentMap).length === 0) return
      scenesList.forEach((sceneEntry, idx) => {
        if (!sceneEntry || typeof sceneEntry !== 'object') return
        const sceneKey = getSceneProductionKey(sceneEntry as Scene, idx)
        const currentProd = sceneProductionStateRef.current[sceneKey]
        if (!currentProd?.segments?.length) return
        const refreshedSegments = refreshProductionSegmentVideoPrompts(
          currentProd.segments,
          sceneEntry as Record<string, unknown>,
          {
            artStyleId: lockedArtStyle,
            ...(options?.onlyBeatId ? { onlyBeatId: options.onlyBeatId } : {}),
          }
        )
        if (!refreshedSegments) return
        const refreshed: SceneProductionData = {
          ...currentProd,
          segments: refreshedSegments,
        }
        if (applySceneProductionUpdateRef.current) {
          applySceneProductionUpdateRef.current(sceneKey, () => refreshed)
        } else {
          const nextState = { ...sceneProductionStateRef.current, [sceneKey]: refreshed }
          sceneProductionStateRef.current = nextState
          setSceneProductionState(nextState)
        }
      })
    },
    [lockedArtStyle]
  )

  const handleScriptChange = useCallback(async (
    updatedScript: any,
    options?: { trustIncomingAudio?: boolean; serverScriptUpdatedAt?: string }
  ) => {
    const canonical = scriptRef.current
    const incomingScenes = updatedScript?.script?.scenes || []
    const canonicalScenes = canonical?.script?.scenes || []

    const mergedScenes = syncPromoSharedBeatsToSourceScenes(
      canonicalScenes.length > 0 && incomingScenes.length > 0
        ? options?.trustIncomingAudio
          ? mergeScenesTrustingIncomingAudio(canonicalScenes, incomingScenes)
          : mergeScenesForScriptSave(canonicalScenes, incomingScenes, {
              preserveAudio: audioRegenInProgressRef.current,
            })
        : incomingScenes
    )

    const mergedScript = {
      ...updatedScript,
      script: {
        ...updatedScript?.script,
        scenes: mergedScenes,
      },
    }

    // Update local state immediately for responsive UI
    setScript(mergedScript)
    scriptRef.current = mergedScript
    setScriptEditedAt(Date.now())
    syncProductionPromptsForScenes(mergedScenes)

    if (typeof options?.serverScriptUpdatedAt === 'string' && options.serverScriptUpdatedAt) {
      updateProjectState({ scriptUpdatedAt: options.serverScriptUpdatedAt })
    }
    
    // Guard: Don't save if projectId is invalid
    if (!isValidProjectId(projectId)) {
      console.warn('[handleScriptChange] Skipping save - invalid projectId:', projectId)
      return
    }

    // Atomic audio PATCH already persisted; only sync local state
    if (options?.trustIncomingAudio) {
      return
    }
    
    // Save to database
    // RACE CONDITION FIX: Use projectRef for latest metadata instead of stale closure
    const currentProject = projectRef.current
    if (mergedScenes.length > 0 && currentProject) {
      beginPromptSync()
      try {
        const existingVisionPhase = currentProject?.metadata?.visionPhase || {}
        // Preserve existing timestamp unless this is a substantive script edit (not audio regen)
        const existingScriptUpdatedAt = existingVisionPhase.scriptUpdatedAt as string | undefined
        const scriptUpdatedAt = audioRegenInProgressRef.current
          ? existingScriptUpdatedAt || new Date().toISOString()
          : new Date().toISOString()
        
        const payload = visionPhasePut({
          script: mergedScript,
          scriptUpdatedAt,
        })
        
        const [response] = await Promise.all([
          serializedProjectSave(
            payload,
            'handleScriptChange',
            { refreshLiveScript: true, mintScriptUpdatedAt: !audioRegenInProgressRef.current }
          ),
          productionPersistDrainPromiseRef.current ?? Promise.resolve(),
        ])
        
        if (!response.ok) {
          console.error('[handleScriptChange] Failed to save script to database')
          try {
            const { toast } = require('sonner')
            toast.error('Failed to save script changes')
          } catch {}
        } else {
          const putAck = await response.clone().json().catch(() => null)
          if (!putAck?.staleScriptWriteBlocked) {
            const latestScript = scriptRef.current || mergedScript
            const latestScenes = latestScript?.script?.scenes ?? mergedScenes
            const syncedAt = !putAck?.skippedNoOp
              ? typeof putAck?.scriptUpdatedAt === 'string'
                ? putAck.scriptUpdatedAt
                : scriptUpdatedAt
              : undefined
            updateProjectState({
              script: latestScript,
              scenes: latestScenes,
              ...(syncedAt ? { scriptUpdatedAt: syncedAt } : {}),
            })
          }
          console.log('[handleScriptChange] Script saved to database')
        }
      } catch (error) {
        console.error('[handleScriptChange] Error saving script:', error)
        try {
          const { toast } = require('sonner')
          toast.error('Failed to save script changes')
        } catch {}
      } finally {
        endPromptSync()
      }
    }
  }, [projectId, serializedProjectSave, syncProductionPromptsForScenes, beginPromptSync, endPromptSync, updateProjectState])

  const handleAudioSlotSaved = useCallback((payload: AudioSlotSavedPayload) => {
    setScript((prev) => {
      const current = prev || scriptRef.current
      if (!current?.script?.scenes || payload.sceneIndex < 0) return current

      const scenes = [...current.script.scenes]
      if (payload.sceneIndex >= scenes.length) return current

      scenes[payload.sceneIndex] = applyAudioSlotToScene(scenes[payload.sceneIndex], payload)
      const updated = {
        ...current,
        script: {
          ...current.script,
          scenes,
        },
      }
      scriptRef.current = updated
      return updated
    })
    setScriptEditedAt(Date.now())
  }, [])

  const setProductionViewWithUrl = useCallback(
    (view: ProductionViewMode) => {
      setProductionView(view)
      const newParams = new URLSearchParams(searchParams.toString())
      if (view === 'studio') {
        newParams.delete('view')
      } else {
        newParams.set('view', view)
      }
      newParams.delete('playback')
      newParams.delete('lang')
      const newUrl = newParams.toString() ? `${pathname}?${newParams}` : pathname
      window.history.replaceState({}, '', newUrl)
    },
    [pathname, searchParams]
  )

  const openScreeningRoomFromVisionUi = useCallback(() => {
    setProductionViewWithUrl('screening')
  }, [setProductionViewWithUrl])

  const openScreeningRoomAtScene = useCallback(
    (sceneIndex: number, mode: 'animatic' | 'beats') => {
      setScreeningPlaybackHint({ mode, sceneIndex })
      setProductionView('screening')
      const newParams = new URLSearchParams(searchParams.toString())
      newParams.set('view', 'screening')
      newParams.set('playback', mode)
      newParams.set('scene', String(sceneIndex))
      newParams.delete('lang')
      window.history.replaceState({}, '', `${pathname}?${newParams}`)
    },
    [pathname, searchParams]
  )

  useEffect(() => {
    setProductionView(parseProductionView(searchParams))
    const playback = searchParams.get('playback')
    const lang = searchParams.get('lang')
    if (playback === 'stream' && lang) {
      setScreeningPlaybackHint({ mode: 'stream', language: lang })
    }
    if (playback === 'beats' || playback === 'animatic') {
      const scene = Number(searchParams.get('scene'))
      setScreeningPlaybackHint({
        mode: playback,
        sceneIndex: Number.isFinite(scene) && scene >= 0 ? scene : 0,
      })
    }
    if (searchParams.get('diag') === 'screening') {
      enableScreeningPlayerDiagnostics()
    }
  }, [searchParams])

  // Handle deep links: panel, openPlayer, youtube
  useEffect(() => {
    const panel = searchParams.get('panel')
    if (panel === 'render' || panel === 'publish') {
      setProductionView('streams')
      const newParams = new URLSearchParams(searchParams.toString())
      newParams.delete('panel')
      newParams.set('view', 'streams')
      const newUrl = newParams.toString()
        ? `${window.location.pathname}?${newParams}`
        : window.location.pathname
      window.history.replaceState({}, '', newUrl)
    }
    if (searchParams.get('openPlayer') === 'true') {
      setProductionView('screening')
      const newParams = new URLSearchParams(searchParams.toString())
      newParams.delete('openPlayer')
      newParams.delete('returnTo')
      newParams.set('view', 'screening')
      const newUrl = `${window.location.pathname}?${newParams}`
      window.history.replaceState({}, '', newUrl)
    }
    if (searchParams.get('youtube') === 'connected') {
      toast.success('YouTube account connected')
      setProductionView('streams')
      const newParams = new URLSearchParams(searchParams.toString())
      newParams.delete('youtube')
      newParams.set('view', 'streams')
      window.history.replaceState({}, '', `${window.location.pathname}?${newParams}`)
    }
    if (searchParams.get('youtube') === 'not_configured') {
      toast.error(
        'YouTube publishing is temporarily unavailable while SceneFlow platform authorization is being enabled.'
      )
      setProductionView('streams')
      const newParams = new URLSearchParams(searchParams.toString())
      newParams.delete('youtube')
      newParams.set('view', 'streams')
      window.history.replaceState({}, '', `${window.location.pathname}?${newParams}`)
    }
    const youtubeErrorStatus = searchParams.get('youtube')
    if (
      youtubeErrorStatus === 'error' ||
      youtubeErrorStatus === 'callback_failed' ||
      youtubeErrorStatus === 'missing_code'
    ) {
      toast.error(
        youtubeErrorStatus === 'callback_failed'
          ? 'YouTube authorization callback failed. Verify the Authorized Redirect URI in Google Cloud Console.'
          : 'YouTube authorization was canceled or did not complete.'
      )
      setProductionView('streams')
      const newParams = new URLSearchParams(searchParams.toString())
      newParams.delete('youtube')
      newParams.set('view', 'streams')
      window.history.replaceState({}, '', `${window.location.pathname}?${newParams}`)
    }
  }, [searchParams])

  const visionReferencesSlice = (project?.metadata?.visionPhase as any)?.references as
    | VisionReferencesPayload
    | undefined
  useEffect(() => {
    const references = visionReferencesSlice
    if (references) {
      const nextSceneRefs = repairDuplicateReferenceIds(references.sceneReferences ?? [], {
        fallbackPrefix: 'scene',
      }).rows
      const nextObjectRefs = repairDuplicateReferenceIds(references.objectReferences ?? [], {
        fallbackPrefix: 'prop',
      }).rows
      const nextDuplicateIgnores = references.objectDuplicateIgnores ?? []
      const nextLocationRefs = repairDuplicateReferenceIds(references.locationReferences ?? [], {
        fallbackPrefix: 'loc',
      }).rows
      sceneReferencesRef.current = nextSceneRefs
      objectReferencesRef.current = nextObjectRefs
      objectDuplicateIgnoresRef.current = nextDuplicateIgnores
      locationReferencesRef.current = nextLocationRefs
      setSceneReferences(nextSceneRefs)
      setObjectReferences(nextObjectRefs)
      setObjectDuplicateIgnores(nextDuplicateIgnores)
      setLocationReferences(nextLocationRefs)
      objectTombstoneIdsRef.current = mergeDroppedObjectReferenceIds(
        objectTombstoneIdsRef.current,
        references.droppedObjectReferenceIds
      )
    } else if (project?.id) {
      sceneReferencesRef.current = []
      objectReferencesRef.current = []
      objectDuplicateIgnoresRef.current = []
      locationReferencesRef.current = []
      setSceneReferences([])
      setObjectReferences([])
      setObjectDuplicateIgnores([])
      setLocationReferences([])
    }
  }, [project?.id, visionReferencesSlice])

  const visionBookmarkSlice = (project?.metadata?.visionPhase as any)?.bookmark as
    | SceneBookmark
    | undefined
  useEffect(() => {
    const bookmark = visionBookmarkSlice
    if (bookmark && (bookmark.sceneId || bookmark.sceneNumber)) {
      const normalizedBookmark: SceneBookmark = {
        sceneId: bookmark.sceneId || `scene-${bookmark.sceneNumber ?? 1}`,
        sceneNumber: Number(bookmark.sceneNumber) || 1
      }
      sceneBookmarkRef.current = normalizedBookmark
      setSceneBookmark(normalizedBookmark)
    } else {
      sceneBookmarkRef.current = null
      setSceneBookmark(null)
    }
  }, [project?.id, visionBookmarkSlice])

  // Load existing script reviews from project metadata
  useEffect(() => {
    const reviews = project?.metadata?.visionPhase?.reviews
    if (reviews) {
      if (reviews.director) {
        setDirectorReview(reviews.director)
      }
      if (reviews.audience) {
        setAudienceReview(reviews.audience)
      }
      // Check if reviews might be outdated (script changed since review)
      // We could compare script hash here if needed
      setReviewsOutdated(false)
    }
  }, [project?.metadata?.visionPhase?.reviews])
  
  // Load stored translations from project metadata
  const storedTranslations = useMemo(() => {
    return (project?.metadata?.visionPhase?.translations || {}) as Record<
      string,
      Record<
        number,
        {
          heading?: string
          description?: string
          action?: string
          narration?: string
          dialogue?: string[]
          beatsByBeatId?: Record<
            string,
            {
              overlayText?: string
              overlayEdited?: boolean
            }
          >
        }
      >
    >
  }, [project?.metadata?.visionPhase?.translations])

  const playerLabelsByLanguage = useMemo(() => {
    return (project?.metadata?.visionPhase?.playerLabels || {}) as Record<
      string,
      Record<string, string>
    >
  }, [project?.metadata?.visionPhase?.playerLabels])

  const beatCaptionSettings = useMemo(() => {
    return (project?.metadata?.visionPhase?.beatCaptionSettings || {}) as Record<
      string,
      boolean
    >
  }, [project?.metadata?.visionPhase?.beatCaptionSettings])
  
  // Save translations callback (delta PUT — sends only translations slice)
  const handleSaveTranslations = useCallback(async (langCode: string, translations: Record<number, { heading?: string; description?: string; action?: string; narration?: string; dialogue?: string[]; beatsByBeatId?: Record<string, { overlayText?: string; overlayEdited?: boolean }> }>) => {
    try {
      const currentProject = projectRef.current || project
      const existingMetadata = currentProject?.metadata || {}
      const existingVisionPhase = existingMetadata.visionPhase || {}
      const existingTranslations = existingVisionPhase.translations || {}
      const existingLangMap = existingTranslations?.[langCode] as Record<string, any> | undefined
      const mergedLangMap = mergeLanguageTranslationMaps(
        existingLangMap,
        translations as Record<string, any>
      )

      const updatedTranslations = {
        ...existingTranslations,
        [langCode]: mergedLangMap,
      }
      
      const response = await serializedProjectSave(
        visionPhasePut({ translations: updatedTranslations }),
        `handleSaveTranslations:${langCode}`
      )
      
      if (!response.ok) {
        throw new Error('Failed to save translations')
      }
      
      // Update local project state to reflect saved translations
      setProject(prev => {
        if (!prev) return prev
        const next = {
          ...prev,
          metadata: {
            ...prev.metadata,
            visionPhase: {
              ...prev.metadata?.visionPhase,
              translations: updatedTranslations
            }
          }
        }
        projectRef.current = next
        return next
      })
      
      console.log(`[VisionPage] Saved ${Object.keys(translations).length} scene translations for ${langCode}`)
    } catch (error) {
      console.error('[VisionPage] Error saving translations:', error)
      throw error
    }
  }, [project, serializedProjectSave])

  const handleBeatCaptionSettingsChange = useCallback(
    async (settings: Record<string, boolean>) => {
      try {
        const response = await serializedProjectSave(
          visionPhasePut({ beatCaptionSettings: settings }),
          'handleBeatCaptionSettingsChange'
        )

        if (!response.ok) {
          throw new Error('Failed to save shot caption settings')
        }

        setProject((prev) => {
          if (!prev) return prev
          const next = {
            ...prev,
            metadata: {
              ...prev.metadata,
              visionPhase: {
                ...prev.metadata?.visionPhase,
                beatCaptionSettings: settings,
              },
            },
          }
          projectRef.current = next
          return next
        })
      } catch (error) {
        console.error('[VisionPage] Error saving shot caption settings:', error)
        throw error
      }
    },
    [serializedProjectSave]
  )

  const projectStreams = useMemo(
    () => getProjectStreams(project?.metadata),
    [project?.metadata]
  )

  const handleSaveProjectStreams = useCallback(
    async (
      streams: ProjectStream[],
      compat?: { exportedVideoUrl?: string; exportedAnimaticUrl?: string }
    ) => {
      try {
        const currentProject = projectRef.current || project
        const existingMetadata = currentProject?.metadata || {}
        const nextMetadata = upsertPublishingState(
          {
            ...existingMetadata,
            ...(compat?.exportedVideoUrl ? { exportedVideoUrl: compat.exportedVideoUrl } : {}),
            ...(compat?.exportedAnimaticUrl
              ? { exportedAnimaticUrl: compat.exportedAnimaticUrl }
              : {}),
          } as Record<string, unknown>,
          { streams }
        )

        // Lightweight delta PATCH (~3 KB instead of resaving the entire 10+ MB project)
        await persistPublishingMetadataPatch(projectId, nextMetadata)
        saveBaselineRef.current.visionKeyDigests.set(
          'streams',
          fastJsonFingerprint((nextMetadata.visionPhase as any)?.streams)
        )
        saveBaselineRef.current.visionKeyDigests.set(
          'publishing',
          fastJsonFingerprint((nextMetadata.visionPhase as any)?.publishing)
        )

        setProject((prev) => {
          if (!prev) return prev
          const next = {
            ...prev,
            metadata: nextMetadata,
          }
          projectRef.current = next
          return next
        })
      } catch (error) {
        console.error('[VisionPage] Error saving project streams:', error)
        throw error
      }
    },
    [project, projectId]
  )

  const handleSavePublishingMetadata = useCallback(
    async (metadataPatch: Record<string, unknown>) => {
      try {
        // Lightweight delta PATCH (~3 KB instead of resaving the entire 10+ MB project)
        await persistPublishingMetadataPatch(projectId, metadataPatch)
        saveBaselineRef.current.visionKeyDigests.set(
          'streams',
          fastJsonFingerprint((metadataPatch.visionPhase as any)?.streams)
        )
        saveBaselineRef.current.visionKeyDigests.set(
          'publishing',
          fastJsonFingerprint((metadataPatch.visionPhase as any)?.publishing)
        )

        const patchedScenes = getSceneProductionStateFromMetadata(metadataPatch) as Record<
          string,
          SceneProductionData
        >
        if (Object.keys(patchedScenes).length > 0) {
          setSceneProductionState((prev) => {
            const next = { ...prev, ...patchedScenes }
            sceneProductionStateRef.current = next
            return next
          })
        }
        setProject((prev) => {
          if (!prev) return prev
          const prevMeta = (prev.metadata || {}) as Record<string, any>
          const prevVision = (prevMeta.visionPhase || {}) as Record<string, any>
          const patchVision = (metadataPatch.visionPhase as Record<string, any> | undefined) || {}
          const next = {
            ...prev,
            metadata: {
              ...prevMeta,
              ...metadataPatch,
              visionPhase: {
                ...prevVision,
                ...patchVision,
                // Keep live script/characters/references from local state if caller passed a partial patch
                script: patchVision.script ?? prevVision.script,
                scenes: patchVision.scenes ?? prevVision.scenes,
                characters: patchVision.characters ?? prevVision.characters,
                references: patchVision.references ?? prevVision.references,
              },
            },
          }
          projectRef.current = next
          return next
        })
      } catch (error) {
        console.error('[VisionPage] Error saving publishing metadata:', error)
        throw error
      }
    },
    [projectId]
  )

  const handlePromoServerPersisted = useCallback((delta: PromoServerPersistedDelta) => {
    const liveScenes: unknown[] =
      scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []
    let resolvedScenes: unknown[] | undefined
    if (delta.promoScene && typeof delta.promoScene === 'object') {
      resolvedScenes = upsertPromoSceneInScenes(liveScenes, delta.promoScene, {
        promoId: String(delta.promoScene.id || ''),
        createNew: Boolean(delta.createNew),
      })
    } else if (delta.deletedPromoId) {
      resolvedScenes = removePromoSceneFromScenes(liveScenes, delta.deletedPromoId)
    } else if (Array.isArray(delta.scenes)) {
      resolvedScenes = delta.scenes
    }

    if (resolvedScenes) {
      const nextScenes = resolvedScenes
      setScript((prev: any) => {
        if (!prev) return prev
        const updatedScript = prev.script?.scenes
          ? { ...prev, script: { ...prev.script, scenes: nextScenes } }
          : { ...prev, scenes: nextScenes }
        scriptRef.current = updatedScript
        return updatedScript
      })
    }

    const promoId =
      delta.promoScene && typeof delta.promoScene.id === 'string'
        ? delta.promoScene.id
        : undefined
    if ((promoId && delta.promoProductionSeed) || delta.deletedPromoId) {
      setSceneProductionState((prev) => {
        const next = { ...prev }
        if (delta.deletedPromoId) {
          delete next[delta.deletedPromoId]
        }
        if (promoId && delta.promoProductionSeed) {
          next[promoId] = {
            ...(next[promoId] || {}),
            ...(delta.promoProductionSeed as unknown as SceneProductionData),
          }
        }
        sceneProductionStateRef.current = next
        return next
      })
    }

    setProject((prev: any) => {
      if (!prev) return prev
      const prevMeta = (prev.metadata || {}) as Record<string, any>
      const prevVision = (prevMeta.visionPhase || {}) as Record<string, any>
      const prevProd = (prevVision.production || {}) as Record<string, any>
      const nextProdScenes = { ...(prevProd.scenes || {}) }
      if (delta.deletedPromoId) {
        delete nextProdScenes[delta.deletedPromoId]
      }
      if (promoId && delta.promoProductionSeed) {
        nextProdScenes[promoId] = {
          ...(nextProdScenes[promoId] || {}),
          ...delta.promoProductionSeed,
        }
      }
      const next = {
        ...prev,
        metadata: {
          ...prevMeta,
          visionPhase: {
            ...prevVision,
            ...(resolvedScenes
              ? {
                  scenes: resolvedScenes,
                  script: prevVision.script?.script
                    ? {
                        ...prevVision.script,
                        script: {
                          ...prevVision.script.script,
                          scenes: resolvedScenes,
                        },
                      }
                    : {
                        ...(prevVision.script || {}),
                        scenes: resolvedScenes,
                      },
                }
              : {}),
            ...(delta.publishing !== undefined ? { publishing: delta.publishing } : {}),
            ...(delta.scriptUpdatedAt ? { scriptUpdatedAt: delta.scriptUpdatedAt } : {}),
            ...((promoId && delta.promoProductionSeed) || delta.deletedPromoId
              ? {
                  production: {
                    ...prevProd,
                    scenes: nextProdScenes,
                  },
                }
              : {}),
          },
        },
      }
      projectRef.current = next
      return next
    })

    syncSaveBaselineAfterPromoMutation(saveBaselineRef.current, {
      fullScenesAfterSave: resolvedScenes,
      promoScene: delta.promoScene,
      promoProductionSeed: delta.promoProductionSeed,
      deletedPromoId: delta.deletedPromoId,
      publishing: delta.publishing,
    })
  }, [])

  const reloadSceneProduction = useCallback(async () => {
    const response = await fetch(`/api/projects/${projectId}/production`)
    if (!response.ok) {
      throw new Error('Failed to reload scene production')
    }
    const data = await response.json()
    const production = data.production ?? {}
    const metadata = {
      visionPhase: { production },
    }
    const scenes = getSceneProductionStateFromMetadata(metadata) as Record<
      string,
      SceneProductionData
    >
    sceneProductionStateRef.current = scenes
    setSceneProductionState(scenes)
    setProject((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        metadata: {
          ...prev.metadata,
          visionPhase: {
            ...prev.metadata?.visionPhase,
            production,
          },
        },
      }
    })
    return scenes
  }, [projectId])

  const handlePreviewStream = useCallback(
    (language: string) => {
      setScreeningPlaybackHint({ mode: 'stream', language })
      setProductionView('screening')
      const newParams = new URLSearchParams(searchParams.toString())
      newParams.set('view', 'screening')
      newParams.set('playback', 'stream')
      newParams.set('lang', language)
      window.history.replaceState({}, '', `${pathname}?${newParams}`)
    },
    [pathname, searchParams]
  )

  const handleShareStream = useCallback(
    async (language: string, opts?: { viewOnly?: boolean }) => {
      try {
        const res = await fetch('/api/vision/create-share-link', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId,
            linkType: 'screening-room',
            language,
            playbackMode: 'stream',
            viewOnly: opts?.viewOnly === true,
          }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Failed to create share link')

        const shareUrl = data.shareUrl || data.url
        if (shareUrl) {
          await navigator.clipboard.writeText(shareUrl)
          toast.success('Stream share link copied')
        }

        const streams = getProjectStreams(project?.metadata)
        const updated = streams.map((s) =>
          s.language === language
            ? {
                ...s,
                publish: {
                  ...s.publish,
                  shareUrl,
                  shareSlug: data.slug,
                  publishedAt: new Date().toISOString(),
                },
              }
            : s
        )
        await handleSaveProjectStreams(updated)
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Could not share stream'
        toast.error(message)
      }
    },
    [projectId, project?.metadata, handleSaveProjectStreams]
  )

  // Auto-select first scene when scenes are loaded
  useEffect(() => {
    const scriptScenes = script?.script?.scenes || []
    if (scriptScenes.length > 0 && selectedSceneIndex === null) {
      setSelectedSceneIndex(0)
    }
  }, [script?.script?.scenes, selectedSceneIndex])

  // Compute set of pinned location names for quick lookup in SceneGallery
  const pinnedLocations = useMemo(() => {
    return new Set(Array.isArray(locationReferences) ? locationReferences.map(ref => ref.location) : [])
  }, [locationReferences])

  // Compute bookmark index for quick actions
  const bookmarkedSceneIndex = useMemo(() => {
    if (!sceneBookmark) return -1
    const scriptScenes = normalizeScenes(script)
    if (!Array.isArray(scriptScenes)) return -1
    return scriptScenes.findIndex((s: any, idx: number) => {
      const sceneId = s.id || s.sceneId || `scene-${idx}`
      if (sceneBookmark?.sceneId) {
        return sceneId === sceneBookmark.sceneId
      }
      if (sceneBookmark?.sceneNumber != null) {
        return idx === Number(sceneBookmark.sceneNumber) - 1
      }
      return false
    })
  }, [sceneBookmark, script])

  // Handler to jump to bookmarked scene
  const handleJumpToBookmark = useCallback(() => {
    if (bookmarkedSceneIndex === -1) return
    setSelectedSceneIndex(bookmarkedSceneIndex)
    // Scroll to scene
    const sceneElement = document.getElementById(`scene-card-${bookmarkedSceneIndex}`)
    sceneElement?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [bookmarkedSceneIndex])

  // Scene keyboard nav (← →, 1-9); vertical keys scroll the active panel column
  useEffect(() => {
    const pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2 }
    const handlePointerMove = (e: MouseEvent) => {
      pointer.x = e.clientX
      pointer.y = e.clientY
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return
      }

      const scriptScenes = script?.script?.scenes || []
      const isVerticalKey =
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'PageUp' ||
        e.key === 'PageDown'

      if (isVerticalKey) {
        if (isInsideOpenDialog(document.activeElement as HTMLElement)) {
          return
        }
        const panel = resolveActiveVisionScrollPanel(pointer)
        if (panel) {
          const pageAmount = Math.max(120, Math.floor(panel.clientHeight * 0.8))
          const arrowAmount = 40
          const amount =
            e.key === 'PageUp' || e.key === 'PageDown' ? pageAmount : arrowAmount
          const direction = e.key === 'ArrowUp' || e.key === 'PageUp' ? 'up' : 'down'
          const delta = direction === 'down' ? amount : -amount
          if (canScrollVertically(panel, delta)) {
            if (scrollVisionPanel(panel, direction, amount)) {
              e.preventDefault()
            }
          }
        }
        return
      }

      if (scriptScenes.length === 0) return

      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setSelectedSceneIndex((prev) => {
          const current = prev ?? 0
          return Math.max(0, current - 1)
        })
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        setSelectedSceneIndex((prev) => {
          const current = prev ?? 0
          return Math.min(scriptScenes.length - 1, current + 1)
        })
      } else if (e.key >= '1' && e.key <= '9') {
        const sceneNum = parseInt(e.key, 10)
        if (sceneNum <= scriptScenes.length) {
          e.preventDefault()
          setSelectedSceneIndex(sceneNum - 1)
        }
      }
    }

    window.addEventListener('mousemove', handlePointerMove, { passive: true })
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousemove', handlePointerMove)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [script?.script?.scenes])

  useEffect(() => {
    const handleWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return
      }

      const hovered = (
        target instanceof HTMLElement
          ? target
          : document.elementFromPoint(e.clientX, e.clientY)
      ) as HTMLElement | null
      if (isInsideOpenDialog(hovered)) {
        return
      }

      const nestedScrollable = findNearestScrollableAncestor(hovered, e.deltaY)
      if (nestedScrollable) {
        nestedScrollable.scrollTop += e.deltaY
        e.preventDefault()
        return
      }

      const panel = resolveActiveVisionScrollPanel({ x: e.clientX, y: e.clientY }, hovered)
      if (!panel || !canScrollVertically(panel, e.deltaY)) return

      panel.scrollTop += e.deltaY
      e.preventDefault()
    }

    window.addEventListener('wheel', handleWheel, { passive: false })
    return () => window.removeEventListener('wheel', handleWheel)
  }, [])

  const handleBookmarkScene = useCallback(
    async (bookmark: SceneBookmark | null) => {
      if (!projectId) return
      const normalizedBookmark = bookmark ? bookmark : null
      const previousBookmark = sceneBookmarkRef.current
      const mutationSeq = ++bookmarkMutationSeqRef.current
      sceneBookmarkRef.current = normalizedBookmark
      setSceneBookmark(normalizedBookmark)
      updateProjectState({ bookmark: normalizedBookmark })
      pendingBookmarkSaveCountRef.current += 1

      try {
        const res = await serializedProjectSave(
          visionPhasePut({ bookmark: normalizedBookmark }),
          'handleSaveBookmark'
        )
        if (!res.ok) throw new Error(`Bookmark save failed: ${res.status}`)
      } catch (error) {
        console.error('[Bookmark] Failed to save bookmark', error)
        if (bookmarkMutationSeqRef.current === mutationSeq) {
          const rollbackBookmark = previousBookmark ?? null
          sceneBookmarkRef.current = rollbackBookmark
          setSceneBookmark(rollbackBookmark)
          updateProjectState({ bookmark: rollbackBookmark })
        }
        throw error
      } finally {
        pendingBookmarkSaveCountRef.current = Math.max(
          0,
          pendingBookmarkSaveCountRef.current - 1
        )
      }
    },
    [projectId, serializedProjectSave, updateProjectState]
  )

  // Handle marking workflow steps as complete
  const handleMarkWorkflowComplete = useCallback(
    async (sceneIdx: number, stepKey: string, isComplete: boolean) => {
      if (!script?.script?.scenes) return
      
      const updatedScenes = [...script.script.scenes]
      const currentScene = updatedScenes[sceneIdx]
      
      // Guard against invalid scene index
      if (!currentScene) {
        console.warn('[handleMarkWorkflowComplete] Invalid scene index:', sceneIdx)
        return
      }
      
      // Update workflow completions on the scene
      const workflowCompletions = currentScene.workflowCompletions || {}
      updatedScenes[sceneIdx] = {
        ...currentScene,
        workflowCompletions: {
          ...workflowCompletions,
          [stepKey]: isComplete
        },
        // Clear dismissed stale warning when unmarking (they may want to see the warning again)
        ...(isComplete ? {} : {
          dismissedStaleWarnings: {
            ...(currentScene.dismissedStaleWarnings || {}),
            [stepKey]: false
          }
        })
      }
      
      const ok = await persistVisionScriptScenes(updatedScenes, 'handleMarkWorkflowComplete')
      if (!ok) {
        const { toast } = require('sonner')
        toast.error('Failed to save workflow status')
      }
    },
    [script, persistVisionScriptScenes]
  )

  // Handle dismissing stale warnings
  const handleDismissStaleWarning = useCallback(
    async (sceneIdx: number, stepKey: string) => {
      if (!script?.script?.scenes) return
      
      const updatedScenes = [...script.script.scenes]
      const currentScene = updatedScenes[sceneIdx]
      if (!currentScene) return
      
      // Update dismissed stale warnings on the scene
      const dismissedStaleWarnings = currentScene.dismissedStaleWarnings || {}
      updatedScenes[sceneIdx] = {
        ...currentScene,
        dismissedStaleWarnings: {
          ...dismissedStaleWarnings,
          [stepKey]: true
        }
      }
      
      await persistVisionScriptScenes(updatedScenes, 'handleDismissStaleWarning')
    },
    [script, persistVisionScriptScenes]
  )

  // Scene production handlers
  // Lightweight persist function that only sends specific scene's production data
  // This avoids 413 errors by not sending the entire project metadata.
  // Requests are coalesced per sceneId and serialized so rapid edits never flood
  // `/api/projects/[id]/production` with concurrent PostgreSQL row-lock transactions.

  const persistSceneProductionLightweight = useCallback(
    async (sceneId: string, productionData: SceneProductionData) => {
      if (!project?.id) return
      const projectIdForPersist = project.id
      const payload = JSON.stringify({ sceneId, productionData })

      if (
        lastPersistedProductionPayloadsRef.current.get(sceneId) === payload &&
        !pendingProductionPayloadsRef.current.has(sceneId)
      ) {
        return
      }

      pendingProductionPayloadsRef.current.set(sceneId, { payload, productionData })

      if (productionPersistDrainPromiseRef.current) {
        await productionPersistDrainPromiseRef.current
        return
      }

      const drain = (async () => {
        try {
          while (pendingProductionPayloadsRef.current.size > 0) {
            const nextEntry = pendingProductionPayloadsRef.current.entries().next().value as
              | [string, { payload: string; productionData: SceneProductionData }]
              | undefined
            if (!nextEntry) break
            const [targetSceneId, { payload: targetPayload, productionData: targetData }] =
              nextEntry
            pendingProductionPayloadsRef.current.delete(targetSceneId)

            if (lastPersistedProductionPayloadsRef.current.get(targetSceneId) === targetPayload) {
              continue
            }

            try {
              console.log(
                `[SceneProduction] Payload size for ${targetSceneId}: ${(targetPayload.length / 1024).toFixed(2)} KB`
              )

              if (targetData.segments && Array.isArray(targetData.segments)) {
                targetData.segments.forEach((seg, i) => {
                  if (
                    seg.activeAssetUrl?.startsWith('data:') &&
                    !seg.activeAssetUrl.startsWith('data:image/svg+xml')
                  ) {
                    console.error(
                      `[SceneProduction] ERROR: Segment ${i} has base64 activeAssetUrl!`
                    )
                  }
                  if (seg.takes && Array.isArray(seg.takes)) {
                    seg.takes.forEach((take, j) => {
                      if (
                        take.assetUrl?.startsWith('data:') &&
                        !take.assetUrl.startsWith('data:image/svg+xml')
                      ) {
                        console.error(
                          `[SceneProduction] ERROR: Segment ${i} take ${j} has base64 assetUrl!`
                        )
                      }
                    })
                  }
                })
              }

              // Wait for any in-flight PUT in saveQueueRef so PATCH /production doesn't
              // contend on the same Postgres projects row FOR UPDATE lock.
              await saveQueueRef.current.catch(() => null)

              let response = await fetch(`/api/projects/${projectIdForPersist}/production`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: targetPayload,
              })
              if (response.status === 503) {
                await new Promise((resolve) => setTimeout(resolve, 1500))
                response = await fetch(`/api/projects/${projectIdForPersist}/production`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: targetPayload,
                })
              }

              if (!response.ok) {
                const errorText = await response.text()
                console.error(
                  '[SceneProduction] Lightweight persist failed:',
                  response.status,
                  errorText.substring(0, 200)
                )
                continue
              }

              lastPersistedProductionPayloadsRef.current.set(targetSceneId, targetPayload)
              console.log(
                '[SceneProduction] Lightweight persist successful for scene:',
                targetSceneId
              )
            } catch (error) {
              console.error(
                '[SceneProduction] Failed to persist production data (lightweight)',
                error
              )
            }
          }
        } finally {
          productionPersistDrainPromiseRef.current = null
        }
      })()

      productionPersistDrainPromiseRef.current = drain
      await drain
    },
    [project?.id]
  )
  
  const persistSceneProduction = useCallback(
    async (nextState: Record<string, SceneProductionData>, changedSceneId?: string) => {
      if (!project?.id) return
      
      // If we know which scene changed, use the lightweight endpoint
      if (changedSceneId && nextState[changedSceneId]) {
        await persistSceneProductionLightweight(changedSceneId, nextState[changedSceneId])
        
        // Update local project state without re-fetching
        setProject((prev) => {
          if (!prev) return prev
          const currentMetadata = prev.metadata ?? {}
          const currentVisionPhase = currentMetadata.visionPhase ?? {}
          const currentProduction = currentVisionPhase.production ?? {}
          const currentProductionScenes = currentProduction.scenes ?? {}
          
          return {
            ...prev,
            metadata: {
              ...currentMetadata,
              visionPhase: {
                ...currentVisionPhase,
                production: {
                  ...currentProduction,
                  lastUpdated: new Date().toISOString(),
                  scenes: {
                    ...currentProductionScenes,
                    [changedSceneId]: nextState[changedSceneId]
                  }
                }
              }
            }
          }
        })
        return
      }
      
      // Fallback: persist all scenes one by one (for bulk updates)
      // This is slower but avoids the 413 error
      for (const [sceneId, production] of Object.entries(nextState)) {
        if (production) {
          await persistSceneProductionLightweight(sceneId, production)
        }
      }
    },
    [project?.id, persistSceneProductionLightweight, setProject]
  )

  /**
   * Apply one scene's production data, mirror it onto the scene row, and save.
   *
   * The next state is read from `sceneProductionStateRef` rather than from a
   * `setState` updater. React may call an updater once per render attempt, and
   * the Screening Room drives state every animation frame while it plays, so an
   * updater that also saved and set other state turned a single slider change
   * into repeated scene rebuilds and repeated PATCHes of the whole scene.
   */
  const applySceneProductionUpdate = useCallback(
    (
      sceneId: string,
      updater:
        | SceneProductionData
        | ((current: SceneProductionData | undefined) => SceneProductionData | undefined)
    ) => {
      const prev = sceneProductionStateRef.current
      const nextSceneData = typeof updater === 'function' ? updater(prev[sceneId]) : updater
      // Callers signal "nothing to do" by returning the current value untouched.
      if (!nextSceneData || nextSceneData === prev[sceneId]) return
      if (prev[sceneId] && JSON.stringify(nextSceneData) === JSON.stringify(prev[sceneId])) return

      const nextState = { ...prev, [sceneId]: nextSceneData }
      sceneProductionStateRef.current = nextState
      setSceneProductionState(nextState)

      setScenes((prevScenes) => {
        let changed = false
        const nextScenes = prevScenes.map((sceneEntry, index) => {
          const key = getSceneProductionKey(sceneEntry as Scene, index)
          const production = nextState[key] ?? (sceneEntry as any)?.productionData
          if (!production || (sceneEntry as any)?.productionData === production) return sceneEntry
          changed = true
          return { ...sceneEntry, productionData: production }
        })
        return changed ? nextScenes : prevScenes
      })

      // Pass the changed sceneId so we can use lightweight persist
      void persistSceneProduction(nextState, sceneId)
    },
    [persistSceneProduction]
  )
  applySceneProductionUpdateRef.current = applySceneProductionUpdate

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          sceneId?: string
          beatId?: string
          sourceUrl?: string
          audioUrl?: string
        }>
      ).detail
      if (!detail?.sceneId || !detail.beatId || !detail.audioUrl || !detail.sourceUrl) return
      applySceneProductionUpdate(detail.sceneId, (current) => {
        if (!current?.segments?.length) return current
        let changed = false
        const segments = current.segments.map((segment) => {
          if (segment.beatId !== detail.beatId) return segment
          if ((segment.activeAssetUrl || '').trim() !== detail.sourceUrl) return segment
          if (
            segment.clipAudioUrl === detail.audioUrl &&
            segment.clipAudioSourceUrl === detail.sourceUrl
          ) {
            return segment
          }
          changed = true
          return {
            ...segment,
            clipAudioUrl: detail.audioUrl,
            clipAudioSourceUrl: detail.sourceUrl,
          }
        })
        return changed ? { ...current, segments } : current
      })
    }
    window.addEventListener('sceneflow:shot-clip-audio', handler)
    return () => window.removeEventListener('sceneflow:shot-clip-audio', handler)
  }, [applySceneProductionUpdate])

  const rememberAppendedSceneRender = useCallback((sceneId: string, stream: ProductionStream) => {
    const prev = sceneProductionStateRef.current
    const current = prev[sceneId] ?? ({} as SceneProductionData)

    const nextScene = withAppendedProductionStream(current, stream)
    const nextState = { ...prev, [sceneId]: nextScene }
    sceneProductionStateRef.current = nextState
    setSceneProductionState(nextState)

    setProject((prevProject: any) => {
      if (!prevProject) return prevProject
      const existingVisionPhase = prevProject.metadata?.visionPhase || {}
      const existingProduction = existingVisionPhase.production || {}
      const existingScenes = existingProduction.scenes || {}
      return {
        ...prevProject,
        metadata: {
          ...(prevProject.metadata || {}),
          visionPhase: {
            ...existingVisionPhase,
            production: {
              ...existingProduction,
              scenes: {
                ...existingScenes,
                [sceneId]: nextScene,
              },
            },
          },
        },
      }
    })

    setScenes((prevScenes) => {
      let changed = false
      const nextScenes = prevScenes.map((sceneEntry, index) => {
        const key = getSceneProductionKey(sceneEntry as Scene, index)
        if (key !== sceneId) return sceneEntry
        if ((sceneEntry as { productionData?: SceneProductionData }).productionData === nextScene) {
          return sceneEntry
        }
        changed = true
        return { ...sceneEntry, productionData: nextScene }
      })
      return changed ? nextScenes : prevScenes
    })
  }, [])

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ sceneId?: string; stream?: ProductionStream }>).detail
      if (!detail?.sceneId || !detail.stream?.id || !detail.stream.mp4Url) return
      rememberAppendedSceneRender(detail.sceneId, detail.stream)
    }
    window.addEventListener(SCENE_RENDER_APPENDED_EVENT, handler)
    return () => window.removeEventListener(SCENE_RENDER_APPENDED_EVENT, handler)
  }, [rememberAppendedSceneRender])

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (
        event as CustomEvent<{ projectId?: string; finalCut?: import('@/lib/types/finalCut').FinalCutSelection }>
      ).detail
      if (!detail?.finalCut || (detail.projectId && detail.projectId !== projectId)) return
      setProject((prev: any) => {
        if (!prev) return prev
        return {
          ...prev,
          metadata: {
            ...(prev.metadata || {}),
            finalCut: detail.finalCut,
          },
        }
      })
    }
    window.addEventListener(FINAL_CUT_SELECTION_UPDATED_EVENT, handler)
    return () => window.removeEventListener(FINAL_CUT_SELECTION_UPDATED_EVENT, handler)
  }, [projectId])

  const syncBeatStartFrameToProduction = useCallback(
    (sceneId: string, beatId: string, newUrl: string) => {
      if (!beatId?.trim() || !newUrl?.trim()) return
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current?.segments?.length) return current
        return {
          ...current,
          segments: applyStartFrameUrlToProductionSegments(
            current.segments,
            beatId,
            newUrl
          ),
        }
      })
    },
    [applySceneProductionUpdate]
  )

  const syncBeatEndFrameToProduction = useCallback(
    (sceneId: string, beatId: string, newUrl: string) => {
      if (!beatId?.trim() || !newUrl?.trim()) return
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current?.segments?.length) return current
        return {
          ...current,
          segments: applyEndFrameUrlToProductionSegments(
            current.segments,
            beatId,
            newUrl
          ),
        }
      })
    },
    [applySceneProductionUpdate]
  )

  const syncExpressBeatImageToProduction = useCallback(
    (
      sceneIndex: number,
      beatIndex: number,
      imageUrl: string,
      frameRole: 'start' | 'action-start' | 'end' = 'start'
    ) => {
      const scenes = scriptRef.current?.script?.scenes
      if (!Array.isArray(scenes) || !scenes[sceneIndex]) return
      const sceneRec = scenes[sceneIndex] as Record<string, unknown>
      const beat = getSceneBeats(sceneRec)[beatIndex]
      const sceneId =
        (typeof sceneRec.id === 'string' && sceneRec.id) ||
        (typeof sceneRec.sceneId === 'string' && sceneRec.sceneId) ||
        `scene-${sceneIndex}`
      if (beat?.beatId) {
        const hasDedicatedActionStart = Boolean(beat.storyboardStartImageUrl?.trim())
        if (frameRole === 'end') {
          syncBeatEndFrameToProduction(sceneId, beat.beatId, imageUrl)
        } else if (frameRole === 'action-start' || !hasDedicatedActionStart) {
          syncBeatStartFrameToProduction(sceneId, beat.beatId, imageUrl)
        }
        const promoBeat = beat as PromoSceneBeat
        if (typeof promoBeat.sourceSceneIndex === 'number' && promoBeat.sourceBeatId) {
          const srcScene = scenes[promoBeat.sourceSceneIndex] as Record<string, unknown> | undefined
          if (srcScene) {
            const srcSceneId =
              (typeof srcScene.id === 'string' && srcScene.id) ||
              (typeof srcScene.sceneId === 'string' && srcScene.sceneId) ||
              `scene-${promoBeat.sourceSceneIndex}`
            if (frameRole === 'end') {
              syncBeatEndFrameToProduction(srcSceneId, promoBeat.sourceBeatId, imageUrl)
            } else if (frameRole === 'action-start' || !hasDedicatedActionStart) {
              syncBeatStartFrameToProduction(srcSceneId, promoBeat.sourceBeatId, imageUrl)
            }
          }
        } else {
          scenes.forEach((candidate: unknown, cIdx: number) => {
            if (!isPromoCinematicScene(candidate)) return
            const cRec = candidate as Record<string, unknown>
            const cSceneId =
              (typeof cRec.id === 'string' && cRec.id) ||
              (typeof cRec.sceneId === 'string' && cRec.sceneId) ||
              `scene-${cIdx}`
            const cBeats = getSceneBeats(cRec) as PromoSceneBeat[]
            for (const pb of cBeats) {
              if (pb.sourceSceneIndex === sceneIndex && pb.sourceBeatId === beat.beatId) {
                if (frameRole === 'end') {
                  syncBeatEndFrameToProduction(cSceneId, pb.beatId, imageUrl)
                } else if (frameRole === 'action-start' || !hasDedicatedActionStart) {
                  syncBeatStartFrameToProduction(cSceneId, pb.beatId, imageUrl)
                }
              }
            }
          })
        }
      }
    },
    [syncBeatStartFrameToProduction, syncBeatEndFrameToProduction]
  )

  const syncProductionStartFrameToScript = useCallback(
    async (sceneId: string, beatId: string, newUrl: string) => {
      if (!beatId?.trim() || !newUrl?.trim()) return

      const scenes = scriptRef.current?.script?.scenes
      if (!Array.isArray(scenes)) return

      const sceneIdx = scenes.findIndex(
        (s: any, i: number) => (s.id || s.sceneId || `scene-${i}`) === sceneId
      )
      if (sceneIdx < 0) return

      const rawBeatIdx = resolveRawBeatIndex(scenes[sceneIdx], { beatId })
      if (rawBeatIdx === undefined) return

      const existingBeat = getSceneBeats(scenes[sceneIdx])[rawBeatIdx]
      const hasShotStill = Boolean(existingBeat?.storyboardImageUrl?.trim())
      const hasDedicatedActionStart = Boolean(existingBeat?.storyboardStartImageUrl?.trim())

      const updatedScenes = [...scenes]
      const targetFrameRole: 'start' | 'action-start' =
        hasDedicatedActionStart || hasShotStill ? 'action-start' : 'start'
      const nextScene = applyBeatStoryboardImageToScene(
        updatedScenes[sceneIdx],
        rawBeatIdx,
        newUrl,
        { frameRole: targetFrameRole, source: 'edit' }
      )
      updatedScenes[sceneIdx] = stampPreVisContentHash(nextScene)

      const currentScript = scriptRef.current
      if (currentScript?.script) {
        setScript({
          ...currentScript,
          script: { ...currentScript.script, scenes: updatedScenes },
        })
      }

      await persistVisionScriptScenes(updatedScenes, 'syncProductionStartFrameToScript')
    },
    [persistVisionScriptScenes]
  )

  const syncProductionEndFrameToScript = useCallback(
    async (sceneId: string, beatId: string, newUrl: string) => {
      if (!beatId?.trim() || !newUrl?.trim()) return

      const scenes = scriptRef.current?.script?.scenes
      if (!Array.isArray(scenes)) return

      const sceneIdx = scenes.findIndex(
        (s: any, i: number) => (s.id || s.sceneId || `scene-${i}`) === sceneId
      )
      if (sceneIdx < 0) return

      const rawBeatIdx = resolveRawBeatIndex(scenes[sceneIdx], { beatId })
      if (rawBeatIdx === undefined) return

      const updatedScenes = [...scenes]
      updatedScenes[sceneIdx] = stampPreVisContentHash(
        applyBeatStoryboardImageToScene(
          updatedScenes[sceneIdx],
          rawBeatIdx,
          newUrl,
          { frameRole: 'end', source: 'edit' }
        )
      )

      const currentScript = scriptRef.current
      if (currentScript?.script) {
        setScript({
          ...currentScript,
          script: { ...currentScript.script, scenes: updatedScenes },
        })
      }

      await persistVisionScriptScenes(updatedScenes, 'syncProductionEndFrameToScript')
    },
    [persistVisionScriptScenes]
  )

  const handleCreateReference = useCallback(
    async (
      type: VisualReferenceType,
      payload: { name: string; description?: string; file?: File | null }
    ) => {
      let imageUrl: string | undefined
      if (payload.file) {
        const activeProjectId = projectRef.current?.id || project?.id || projectId
        if (!activeProjectId) {
          throw new Error('Project must be loaded before adding references.')
        }
        const safeName = payload.file.name.replace(/\s+/g, '-').toLowerCase()
        const filename = `${type}-reference-${crypto.randomUUID()}-${safeName}`
        imageUrl = await uploadAssetViaAPI(payload.file, activeProjectId)
      }

      const newReference: VisualReference = {
        id: crypto.randomUUID(),
        type,
        name: payload.name,
        description: payload.description,
        imageUrl,
        createdAt: new Date().toISOString(),
      }

      // Update local state + refs synchronously so persistObjectLibrary sees the new entry immediately
      if (type === 'scene') {
        const updatedSceneRefs = [...sceneReferencesRef.current, newReference]
        sceneReferencesRef.current = updatedSceneRefs
        setSceneReferences(updatedSceneRefs)
      } else {
        const updatedObjectRefs = [...objectReferencesRef.current, newReference]
        objectReferencesRef.current = updatedObjectRefs
        setObjectReferences(updatedObjectRefs)
      }
      
      try {
        const response = await persistObjectLibrary(objectReferencesRef.current, {
          objectDuplicateIgnores: objectDuplicateIgnoresRef.current,
          debugLabel: 'handleCreateReference',
        })
        
        if (!response.ok) {
          console.error('[handleCreateReference] Failed to save reference to database')
        }
      } catch (error) {
        console.error('[handleCreateReference] Error saving reference:', error)
      }
    },
    [persistObjectLibrary, project?.id, projectId]
  )

  const handleRemoveReference = useCallback(
    async (type: VisualReferenceType, referenceId: string) => {
      if (type === 'scene') {
        const updatedSceneRefs = sceneReferencesRef.current.filter((reference) => reference.id !== referenceId)
        sceneReferencesRef.current = updatedSceneRefs
        setSceneReferences(updatedSceneRefs)
      } else {
        const updatedObjectRefs = objectReferencesRef.current.filter((reference) => reference.id !== referenceId)
        objectReferencesRef.current = updatedObjectRefs
        setObjectReferences(updatedObjectRefs)
      }

      try {
        const extraDroppedIds = type === 'object' ? [referenceId] : undefined
        const response = await persistObjectLibrary(objectReferencesRef.current, {
          objectDuplicateIgnores: objectDuplicateIgnoresRef.current,
          extraDroppedIds,
          debugLabel: 'handleRemoveReference',
        })

        if (!response.ok) {
          console.error('[handleRemoveReference] Failed to save reference removal to database')
        }
      } catch (error) {
        console.error('[handleRemoveReference] Error saving reference removal:', error)
      }
    },
    [persistObjectLibrary]
  )

  // Handler for updating a reference image after editing
  const handleUpdateReferenceImage = useCallback(
    async (
      type: 'scene' | 'object',
      referenceId: string,
      newImageUrl: string,
      options?: { quiet?: boolean }
    ) => {
      const updatedAt = new Date().toISOString()
      let updatedSceneRefs = sceneReferencesRef.current
      let updatedObjectRefs = objectReferencesRef.current

      if (type === 'scene') {
        updatedSceneRefs = sceneReferencesRef.current.map((ref) =>
          ref.id === referenceId
            ? { ...ref, imageUrl: newImageUrl, updatedAt }
            : ref
        )
        sceneReferencesRef.current = updatedSceneRefs
        setSceneReferences(updatedSceneRefs)
      } else {
        updatedObjectRefs = updateObjectReferenceInList(
          objectReferencesRef.current,
          referenceId,
          { imageUrl: newImageUrl, updatedAt }
        )
        objectReferencesRef.current = updatedObjectRefs
        setObjectReferences(updatedObjectRefs)
      }

      try {
        const response = await persistObjectLibrary(updatedObjectRefs, {
          objectDuplicateIgnores: objectDuplicateIgnoresRef.current,
          debugLabel: 'handleUpdateReferenceImage',
        })

        if (!response.ok) {
          console.error('[handleUpdateReferenceImage] Failed to save updated image to database')
        } else if (!options?.quiet) {
          toast.success(`${type === 'scene' ? 'Scene' : 'Prop'} image updated`)
        }
      } catch (error) {
        console.error('[handleUpdateReferenceImage] Error saving updated image:', error)
        if (!options?.quiet) {
          toast.error('Failed to save image update')
        }
      }
    },
    [persistObjectLibrary]
  )

  const handleSaveObjectPrompt = useCallback(
    async (referenceId: string, prompt: string) => {
      const updatedObjectRefs = updateObjectReferenceInList(
        objectReferencesRef.current,
        referenceId,
        { generationPrompt: prompt }
      )
      objectReferencesRef.current = updatedObjectRefs
      setObjectReferences(updatedObjectRefs)
      try {
        const response = await persistObjectLibrary(updatedObjectRefs, {
          objectDuplicateIgnores: objectDuplicateIgnoresRef.current,
          debugLabel: 'handleSaveObjectPrompt',
        })
        if (!response.ok) {
          toast.error('Failed to save prop prompt')
        }
      } catch (error) {
        console.error('[handleSaveObjectPrompt]', error)
        toast.error('Failed to save prop prompt')
      }
    },
    [persistObjectLibrary]
  )

  const handleUpdateObjectReference = useCallback(
    async (referenceId: string, patch: Partial<VisualReference>) => {
      const updatedObjectRefs = updateObjectReferenceInList(
        objectReferencesRef.current,
        referenceId,
        { ...patch, updatedAt: new Date().toISOString() }
      )
      objectReferencesRef.current = updatedObjectRefs
      setObjectReferences(updatedObjectRefs)
      try {
        const response = await persistObjectLibrary(updatedObjectRefs, {
          objectDuplicateIgnores: objectDuplicateIgnoresRef.current,
          debugLabel: 'handleUpdateObjectReference',
        })
        if (!response.ok) {
          toast.error('Failed to save prop update')
        }
      } catch (error) {
        console.error('[handleUpdateObjectReference]', error)
        toast.error('Failed to save prop update')
      }
    },
    [persistObjectLibrary]
  )

  // Handler for updating a character's reference image after editing
  const handleEditCharacterImage = useCallback(
    async (characterId: string, newImageUrl: string) => {
      const updatedCharacters = updateCharacterInList(
        charactersRef.current,
        characterId,
        { referenceImage: newImageUrl, imageApproved: false }
      )

      try {
        const response = await persistVisionCharacters(
          updatedCharacters,
          'handleEditCharacterImage'
        )

        if (!response.ok) {
          console.error('[handleEditCharacterImage] Failed to save updated image to database')
        } else {
          toast.success('Character image updated')
        }
      } catch (error) {
        console.error('[handleEditCharacterImage] Error saving updated image:', error)
        toast.error('Failed to save image update')
      }
    },
    [persistVisionCharacters]
  )

  // Handler for when a backdrop is generated via AI
  // Updates ref synchronously outside setState so React 18 deferred updaters cannot lag behind DB save
  const handleBackdropGenerated = useCallback(
    async (reference: { name: string; description?: string; imageUrl: string; sourceSceneNumber?: number; backdropMode?: string }) => {
      if (!reference.imageUrl) return
      const newReference: VisualReference = {
        id: crypto.randomUUID(),
        type: 'scene',
        name: reference.name,
        description: reference.description,
        imageUrl: reference.imageUrl,
        createdAt: new Date().toISOString(),
      }

      const updatedSceneRefs = [...sceneReferencesRef.current, newReference]
      sceneReferencesRef.current = updatedSceneRefs
      setSceneReferences(updatedSceneRefs)

      try {
        const response = await persistObjectLibrary(objectReferencesRef.current, {
          objectDuplicateIgnores: objectDuplicateIgnoresRef.current,
          debugLabel: 'handleBackdropGenerated',
        })

        if (!response.ok) {
          console.error('[handleBackdropGenerated] Failed to save reference to database')
        }
      } catch (error) {
        console.error('[handleBackdropGenerated] Error saving reference:', error)
      }
    },
    [persistObjectLibrary]
  )

  // Handler for when an object reference is generated via AI
  // Updates ref synchronously outside setState so React 18 deferred updaters cannot lag behind DB save
  const handleObjectGenerated = useCallback(
    async (object: { 
      name: string; 
      description: string; 
      imageUrl: string; 
      category: string;
      importance: string;
      generationPrompt: string;
      aiGenerated: boolean;
    }) => {
      if (!object.imageUrl) return

      const existingMatch = objectReferencesRef.current.find((row) =>
        objectNamesMatch(row.name, object.name)
      )
      let updatedObjectRefs: VisualReference[]
      if (existingMatch) {
        const updatedAt = new Date().toISOString()
        updatedObjectRefs = updateObjectReferenceInList(
          objectReferencesRef.current,
          existingMatch.id,
          {
            imageUrl: object.imageUrl,
            description: object.description || existingMatch.description,
            generationPrompt: object.generationPrompt || existingMatch.generationPrompt,
            aiGenerated: object.aiGenerated,
            updatedAt,
          }
        )
      } else {
        const newReference: VisualReference = {
          id: crypto.randomUUID(),
          type: 'object',
          name: object.name,
          description: object.description,
          imageUrl: object.imageUrl,
          createdAt: new Date().toISOString(),
          category: object.category as any,
          importance: object.importance as any,
          generationPrompt: object.generationPrompt,
          aiGenerated: object.aiGenerated,
        }
        updatedObjectRefs = [...objectReferencesRef.current, newReference]
      }

      objectReferencesRef.current = updatedObjectRefs
      setObjectReferences(updatedObjectRefs)

      try {
        const response = await persistObjectLibrary(updatedObjectRefs, {
          objectDuplicateIgnores: objectDuplicateIgnoresRef.current,
          debugLabel: 'handleObjectGenerated',
        })

        if (!response.ok) {
          console.error('[handleObjectGenerated] Failed to save reference to database')
        }
      } catch (error) {
        console.error('[handleObjectGenerated] Error saving reference:', error)
      }
    },
    [persistObjectLibrary]
  )

  // An object handled across several beats renders in every one of them, so it
  // is added to the library the moment the script says so — without an image,
  // because spending generation credits is the user's call, not ours.
  const handleObjectsAutoAdded = useCallback(
    async (objects: AutoAddedObject[]) => {
      if (objects.length === 0) return

      const createdAt = new Date().toISOString()
      const existingNames = objectReferencesRef.current.map((o) => o.name)
      const additions: VisualReference[] = selectCanonicalNewObjects(objects, existingNames)
        .map((object) => ({
          id: crypto.randomUUID(),
          type: 'object',
          name: object.name,
          createdAt,
          category: object.category,
          importance: object.importance,
          description: object.description,
          generationPrompt: object.generationPrompt,
          aiGenerated: false,
        }))
      if (additions.length === 0) return

      const updatedObjectRefs = [...objectReferencesRef.current, ...additions]
      objectReferencesRef.current = updatedObjectRefs
      setObjectReferences(updatedObjectRefs)

      try {
        const response = await persistObjectLibrary(updatedObjectRefs, {
          objectDuplicateIgnores: objectDuplicateIgnoresRef.current,
          debugLabel: 'handleObjectsAutoAdded',
        })

        if (!response.ok) {
          console.error('[handleObjectsAutoAdded] Failed to save references to database')
          return
        }

        toast.success(
          `Added ${additions.length} prop${additions.length === 1 ? '' : 's'} to the Continuity Library`
        )
      } catch (error) {
        console.error('[handleObjectsAutoAdded] Error saving references:', error)
      }
    },
    [persistObjectLibrary]
  )

  const handleMergeObjects = useCallback(
    async (primaryId: string, duplicateIds: string[]) => {
      if (duplicateIds.length === 0) return
      const current = objectReferencesRef.current
      const primary = current.find((row) => row.id === primaryId)
      if (!primary) {
        toast.error('Primary prop not found')
        return
      }

      const duplicates = current
        .filter((row) => duplicateIds.includes(row.id))
        .map((row) => ({ id: row.id, name: row.name }))
      const updatedObjectRefs = mergeObjectRows(current, primaryId, duplicateIds)
      const nextIgnores = pruneObjectDuplicateIgnores(
        objectDuplicateIgnoresRef.current,
        duplicateIds
      )
      const keeper = updatedObjectRefs.find((row) => row.id === primaryId) || primary
      const currentScript = scriptRef.current
      const updatedScenes = rewriteScenesForObjectMerge(
        currentScript?.script?.scenes || [],
        { id: keeper.id, name: keeper.name },
        duplicates
      )
      const nextScript = {
        ...currentScript,
        script: { ...currentScript?.script, scenes: updatedScenes },
      }

      objectReferencesRef.current = updatedObjectRefs
      objectDuplicateIgnoresRef.current = nextIgnores
      scriptRef.current = nextScript
      setObjectReferences(updatedObjectRefs)
      setObjectDuplicateIgnores(nextIgnores)
      setScript(nextScript)

      try {
        const response = await persistObjectLibrary(updatedObjectRefs, {
          objectDuplicateIgnores: nextIgnores,
          extraDroppedIds: duplicateIds,
          extraVisionPhase: {
            scenes: updatedScenes,
            script: { ...(currentScript?.script || {}), scenes: updatedScenes },
          },
          debugLabel: 'handleMergeObjects',
        })
        if (!response.ok) {
          console.error('[handleMergeObjects] Failed to save merged objects')
          toast.error('Failed to merge props')
          return
        }
        toast.success(
          `Merged ${duplicateIds.length} duplicate${duplicateIds.length === 1 ? '' : 's'} into ${keeper.name}`
        )
      } catch (error) {
        console.error('[handleMergeObjects] Failed to save merged objects', error)
        toast.error('Failed to merge props')
      }
    },
    [persistObjectLibrary]
  )

  const handleDeleteDuplicateObjects = useCallback(
    async (ids: string[], keeperId?: string) => {
      const droppedIds = [...new Set(ids.filter(Boolean))]
      if (droppedIds.length === 0) return

      const current = objectReferencesRef.current
      const droppedRows = current.filter((row) => droppedIds.includes(row.id))
      if (droppedRows.length === 0) return

      const keeper = keeperId ? current.find((row) => row.id === keeperId) : undefined
      const updatedObjectRefs = keeper
        ? mergeObjectRows(current, keeper.id, droppedIds)
        : current.filter((row) => !droppedIds.includes(row.id))
      const nextIgnores = pruneObjectDuplicateIgnores(
        objectDuplicateIgnoresRef.current,
        droppedIds
      )
      const currentScript = scriptRef.current
      const updatedScenes = keeper
        ? rewriteScenesForObjectMerge(
            currentScript?.script?.scenes || [],
            { id: keeper.id, name: keeper.name },
            droppedRows.map((row) => ({ id: row.id, name: row.name }))
          )
        : rewriteScenesForObjectDelete(currentScript?.script?.scenes || [], droppedIds)
      const nextScript = {
        ...currentScript,
        script: { ...currentScript?.script, scenes: updatedScenes },
      }

      objectReferencesRef.current = updatedObjectRefs
      objectDuplicateIgnoresRef.current = nextIgnores
      scriptRef.current = nextScript
      setObjectReferences(updatedObjectRefs)
      setObjectDuplicateIgnores(nextIgnores)
      setScript(nextScript)

      try {
        const response = await persistObjectLibrary(updatedObjectRefs, {
          objectDuplicateIgnores: nextIgnores,
          extraDroppedIds: droppedIds,
          extraVisionPhase: {
            scenes: updatedScenes,
            script: { ...(currentScript?.script || {}), scenes: updatedScenes },
          },
          debugLabel: 'handleDeleteDuplicateObjects',
        })
        if (!response.ok) {
          console.error('[handleDeleteDuplicateObjects] Failed to save deleted objects')
          toast.error('Failed to delete props')
          return
        }
        toast.success(
          `Deleted ${droppedIds.length} object${droppedIds.length === 1 ? '' : 's'} from the library`
        )
      } catch (error) {
        console.error('[handleDeleteDuplicateObjects] Failed to save deleted objects', error)
        toast.error('Failed to delete props')
      }
    },
    [persistObjectLibrary]
  )

  const handleDeleteAllObjectReferences = useCallback(async () => {
    const ids = objectReferencesRef.current.map((row) => row.id).filter(Boolean)
    if (ids.length === 0) return
    await handleDeleteDuplicateObjects(ids)
  }, [handleDeleteDuplicateObjects])

  const handleIgnoreObjectDuplicates = useCallback(
    async (pairs: string[]) => {
      const previous = mergeObjectDuplicateIgnores(objectDuplicateIgnoresRef.current, [])
      const nextIgnores = mergeObjectDuplicateIgnores(objectDuplicateIgnoresRef.current, pairs)
      if (nextIgnores.length === previous.length && nextIgnores.every((key, index) => key === previous[index])) {
        return
      }

      objectDuplicateIgnoresRef.current = nextIgnores
      setObjectDuplicateIgnores(nextIgnores)

      try {
        const response = await persistObjectLibrary(objectReferencesRef.current, {
          objectDuplicateIgnores: nextIgnores,
          debugLabel: 'handleIgnoreObjectDuplicates',
        })
        if (!response.ok) {
          console.error('[handleIgnoreObjectDuplicates] Failed to save ignored pairs')
          toast.error('Failed to ignore duplicate grouping')
          return
        }
        toast.success('Those names will stay separate')
      } catch (error) {
        console.error('[handleIgnoreObjectDuplicates] Failed to save ignored pairs', error)
        toast.error('Failed to ignore duplicate grouping')
      }
    },
    [persistObjectLibrary]
  )

  // Handler for inserting a backdrop segment at the beginning of a scene
  const handleInsertBackdropSegment = useCallback(
    async (sceneId: string, referenceId: string, imageUrl: string, name: string) => {
      const currentProduction = sceneProductionState[sceneId]
      
      // Create a new segment at the beginning
      const newSegment = {
        segmentId: `seg_${sceneId}_backdrop_${Date.now()}`,
        sequenceIndex: 0, // Insert at beginning
        startTime: 0,
        endTime: 5, // Default 5 second duration
        action: `Backdrop: ${name}`,
        shotType: 'establishing' as const,
        imageUrl: imageUrl,
        references: {
          sceneRefIds: [referenceId],
        },
      }

      if (!currentProduction || !currentProduction.segments || currentProduction.segments.length === 0) {
        // No existing production data, create new with just this segment
        const newData: SceneProductionData = {
          sceneId,
          lastGenerated: Date.now(),
          segments: [newSegment],
          audioTracks: { dialogue: [], sfx: [], music: [], narration: [] },
        }
        await applySceneProductionUpdate(sceneId, newData)
      } else {
        // Shift existing segments and insert at beginning
        const updatedSegments = currentProduction.segments.map((seg, idx) => ({
          ...seg,
          sequenceIndex: idx + 1,
          startTime: seg.startTime + 5, // Shift by 5 seconds
          endTime: seg.endTime + 5,
        }))
        
        const updatedData: SceneProductionData = {
          ...currentProduction,
          segments: [newSegment, ...updatedSegments],
        }
        await applySceneProductionUpdate(sceneId, updatedData)
      }
      
      toast.success(`Added "${name}" to the beginning of the scene timeline`)
    },
    [sceneProductionState, applySceneProductionUpdate]
  )

  // Handler for inserting a backdrop VIDEO segment before a specified segment index
  const handleBackdropVideoGenerated = useCallback(
    async (sceneId: string, beforeSegmentIndex: number, result: {
      videoUrl: string
      prompt: string
      backdropMode: string
      duration: number
    }) => {
      const currentProduction = sceneProductionState[sceneId]
      
      const duration = result.duration || 5
      
      // Calculate insertion point
      let insertTime = 0
      if (currentProduction?.segments && beforeSegmentIndex > 0) {
        const prevSegment = currentProduction.segments[beforeSegmentIndex - 1]
        if (prevSegment) {
          insertTime = prevSegment.endTime
        }
      } else if (currentProduction?.segments && beforeSegmentIndex === 0 && currentProduction.segments.length > 0) {
        insertTime = 0 // Insert at the very beginning
      }
      
      // Create a new segment with the generated video
      const newSegment = {
        segmentId: `seg_${sceneId}_backdrop_video_${Date.now()}`,
        sequenceIndex: beforeSegmentIndex,
        startTime: insertTime,
        endTime: insertTime + duration,
        action: `Backdrop Video: ${result.backdropMode}`,
        shotType: 'establishing' as const,
        assetType: 'video' as const,
        activeAssetUrl: result.videoUrl,
        status: 'COMPLETE' as const,
        generatedPrompt: result.prompt,
        isEstablishingShot: true,
        establishingShotType: result.backdropMode,
      }

      if (!currentProduction || !currentProduction.segments || currentProduction.segments.length === 0) {
        // No existing production data, create new with just this segment
        const newData: SceneProductionData = {
          sceneId,
          lastGenerated: Date.now(),
          segments: [newSegment],
          audioTracks: { dialogue: [], sfx: [], music: [], narration: [] },
        }
        await applySceneProductionUpdate(sceneId, newData)
      } else {
        // Insert at the specified position and shift subsequent segments
        const segmentsBefore = currentProduction.segments.slice(0, beforeSegmentIndex)
        const segmentsAfter = currentProduction.segments.slice(beforeSegmentIndex)
        
        // Update sequence indices and times for segments after insertion point
        const updatedSegmentsAfter = segmentsAfter.map((seg, idx) => ({
          ...seg,
          sequenceIndex: beforeSegmentIndex + 1 + idx,
          startTime: seg.startTime + duration,
          endTime: seg.endTime + duration,
        }))
        
        const updatedData: SceneProductionData = {
          ...currentProduction,
          segments: [...segmentsBefore, newSegment, ...updatedSegmentsAfter],
        }
        await applySceneProductionUpdate(sceneId, updatedData)
      }
      
      toast.success(`Backdrop video added before shot #${beforeSegmentIndex + 1}`)
    },
    [sceneProductionState, applySceneProductionUpdate]
  )

  // Handler for generating an end frame for a segment using Imagen 3
  // This enables Frame-Anchored Video Production for better character consistency
  const handleGenerateEndFrame = useCallback(
    async (sceneId: string, segmentId: string, startFrameUrl: string, segmentPrompt: string): Promise<string | null> => {
      try {
        console.log('[VisionPage] Generating end frame for segment:', segmentId)
        
        const response = await fetch(`/api/segments/${segmentId}/generate-end-frame`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            startFrameUrl,
            segmentPrompt,
            segmentDuration: DEFAULT_VEO_CLIP_DURATION,
            aspectRatio: '16:9'
          })
        })
        
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}))
          const err = new Error(
            errorData.error || errorData.details || 'Failed to generate end frame'
          ) as Error & { technicalDetails?: string; userGuidance?: any; status?: number }
          err.technicalDetails = errorData.technicalDetails || errorData.details || errorData.error
          err.userGuidance = errorData.userGuidance
          err.status = response.status
          throw err
        }
        
        const data = await response.json()
        console.log('[VisionPage] End frame generated:', data.endFrameUrl)
        
        toast.success('End frame generated successfully')
        return data.endFrameUrl
      } catch (error) {
        console.error('[VisionPage] Failed to generate end frame:', error)
        const guidance = evaluateGenerationError({
          mediaType: 'still',
          rawError: error,
          generationMethod: 'end',
        })
        toast.error(guidance.title, {
          description: guidance.explanation,
          duration: 12000,
        })
        return null
      }
    },
    []
  )

  // Handler for updating a segment's end frame URL in the production data
  const handleEndFrameGenerated = useCallback(
    async (sceneId: string, segmentId: string, endFrameUrl: string) => {
      const currentProduction = sceneProductionState[sceneId]
      if (!currentProduction?.segments) return
      
      const updatedSegments = currentProduction.segments.map(seg => {
        if (seg.segmentId !== segmentId) return seg
        return stampProductionFrameUrl(seg, 'end', endFrameUrl, 'generate')
      })
      
      const updatedData: SceneProductionData = {
        ...currentProduction,
        segments: updatedSegments
      }
      
      await applySceneProductionUpdate(sceneId, updatedData)
      console.log('[VisionPage] End frame URL saved for segment:', segmentId)
    },
    [sceneProductionState, applySceneProductionUpdate]
  )

  // Handler for updating a segment's frame URL after editing in ImageEditModal
  const handleEditFrame = useCallback(
    async (sceneId: string, segmentId: string, frameType: 'start' | 'end', newFrameUrl: string) => {
      const currentProduction = sceneProductionState[sceneId]
      if (!currentProduction?.segments) return
      
      const updatedSegments = currentProduction.segments.map(seg => {
        if (seg.segmentId !== segmentId) return seg
        return stampProductionFrameUrl(seg, frameType, newFrameUrl, 'edit')
      })
      
      const updatedData: SceneProductionData = {
        ...currentProduction,
        segments: updatedSegments
      }
      
      applySceneProductionUpdate(sceneId, () => updatedData)

      const beatId = updatedSegments.find((s) => s.segmentId === segmentId)?.beatId
      if (beatId) {
        if (frameType === 'start') {
          void syncProductionStartFrameToScript(sceneId, beatId, newFrameUrl)
        } else if (frameType === 'end') {
          void syncProductionEndFrameToScript(sceneId, beatId, newFrameUrl)
        }
      }

      toast.success(`${frameType === 'start' ? 'Start' : 'End'} frame updated`)
      console.log(`[VisionPage] ${frameType} frame edited for segment:`, segmentId)
    },
    [sceneProductionState, applySceneProductionUpdate, syncProductionStartFrameToScript, syncProductionEndFrameToScript]
  )
  const handleUploadFrame = useCallback(
    async (sceneId: string, segmentId: string, frameType: 'start' | 'end', file: File) => {
      try {
        const imageUrl = await uploadAssetViaAPI(file, projectId)

        // Update the segment with the uploaded frame URL
        await handleEditFrame(sceneId, segmentId, frameType, imageUrl)
        toast.success(`${frameType === 'start' ? 'Start' : 'End'} frame uploaded`)
        console.log(`[VisionPage] ${frameType} frame uploaded for segment:`, segmentId)
      } catch (error: any) {
        console.error('[VisionPage] Frame upload failed:', error)
        toast.error(`Failed to upload frame: ${error.message}`)
      }
    },
    [handleEditFrame, projectId]
  )

  // Keyframe State Machine: Generate frames for a specific segment
  // Uses the /api/production/generate-segment-frames endpoint
  const handleGenerateSegmentFrames = useCallback(
    async (sceneId: string, segmentId: string, frameType: 'start' | 'end' | 'both', options?: {
      customPrompt?: string
      negativePrompt?: string
      usePreviousEndFrame?: boolean
      /** F2V frames stay on the clip. Do not copy them onto the beat still. */
      keepBeatStill?: boolean
      previousEndFrameUrl?: string
      /** Whether this came from the dialog (user made explicit selections) */
      fromDialog?: boolean
      /** Selected characters with reference images for identity lock */
      selectedCharacters?: Array<{
        name: string
        referenceImageUrl?: string
        sceneHeadshotUrl?: string
        wardrobeReferenceUrl?: string
        hasDualReferences?: boolean
        hasCostumeReference?: boolean
        emotion?: string
        selectedWardrobeId?: string
      }>
      /** Visual setup options (from guided mode) */
      visualSetup?: {
        location: string
        timeOfDay: string
        weather: string
        atmosphere: string
        shotType: string
        cameraAngle: string
        lighting: string
      }
      /** Art style for frame generation */
      artStyle?: string
      /** Selected object/prop references with images */
      selectedObjectReferences?: Array<{
        id: string
        name: string
        imageUrl?: string
        description?: string
      }>
      /** Selected location references with images */
      selectedLocationReferences?: Array<{
        id: string
        name: string
        imageUrl?: string
        description?: string
        boundVersionId?: string
      }>
      /** Scene direction for intelligent prompt building (avoids fallback to PromptEnhancer) */
      sceneDirection?: any
      /** Model quality tier: 'eco' (Draft) or 'designer' (Final) */
      modelTier?: 'eco' | 'designer' | 'director'
      /** Thinking level for prompt complexity */
      thinkingLevel?: 'low' | 'high'
      stillPolicyMode?: 'safety' | 'creative' | 'standard'
      stillGenerationMode?: 'standard' | 'creative'
    }): Promise<{ startFrameUrl?: string; endFrameUrl?: string } | void> => {
      const scene = script?.script?.scenes?.find((s: any) => 
        (s.id || s.sceneId || `scene-${script?.script?.scenes?.indexOf(s)}`) === sceneId
      )
      const productionData = sceneProductionState[sceneId]
      const segment = productionData?.segments?.find(s => s.segmentId === segmentId)
      
      if (!segment) {
        toast.error('Shot not found')
        return
      }

      // Set generation state
      setGeneratingFrameForSegment(segmentId)
      setGeneratingFramePhase(frameType === 'both' ? 'start' : frameType)

      try {
        // Get previous segment's end frame for CONTINUE transitions
        const segmentIndex = productionData?.segments?.findIndex(s => s.segmentId === segmentId) ?? -1
        let previousEndFrameUrl: string | undefined = options?.previousEndFrameUrl
        if (!previousEndFrameUrl && segmentIndex > 0) {
          const prevSeg = productionData?.segments?.[segmentIndex - 1]
          previousEndFrameUrl =
            prevSeg?.endFrameUrl ||
            prevSeg?.references?.endFrameUrl ||
            resolveSegmentClipEndSource(prevSeg)?.cachedLastFrameUrl
        }
        
        const fromDialog = options?.fromDialog === true
        const stillGenerationMode =
          options?.stillGenerationMode ??
          (options?.stillPolicyMode === 'creative'
            ? 'creative'
            : options?.stillPolicyMode
              ? 'standard'
              : frameGenerationMode)
        const autoFillRefs = fromDialog && options?.selectedCharacters == null
        const liveStartFrameUrl = resolveEffectiveStartFrameUrl(
          segment,
          scene as Record<string, unknown> | undefined,
          scene?.imageUrl
        )

        const resolvedSceneIdxForSegment =
          script?.script?.scenes?.findIndex((s: any) =>
            (s.id || s.sceneId || `scene-${script?.script?.scenes?.indexOf(s)}`) === sceneId
          ) ?? -1
        const quickFrameActionPrompt = resolveQuickFrameActionPrompt(segment as any)
        const sceneBeatsForSegment = scene
          ? getSceneBeats(scene as Record<string, unknown>)
          : []
        const matchedBeatForSegment = segment.beatId
          ? sceneBeatsForSegment.find((b) => b.beatId === segment.beatId)
          : undefined
        const verifiedBeatRefsForQuickStill =
          !fromDialog && matchedBeatForSegment && scene
            ? resolveVerifiedBeatRefsForApi({
                beat: matchedBeatForSegment,
                scene: scene as Record<string, unknown>,
                sceneIndex: resolvedSceneIdxForSegment >= 0 ? resolvedSceneIdxForSegment : undefined,
                projectCharacters: characters,
                locationReferences,
                objectReferences,
                filmTitle: project?.title,
              })
            : null

        const resolvedBatchCharactersForStill =
          !fromDialog && !options?.selectedCharacters?.length
            ? (() => {
                if (verifiedBeatRefsForQuickStill) {
                  return verifiedBeatRefsForQuickStill.selectedCharacters
                    .map((idOrName) =>
                      characters.find(
                        (c) =>
                          c.id === idOrName ||
                          c.name === idOrName ||
                          c.name?.toLowerCase() === idOrName.toLowerCase()
                      )
                    )
                    .filter((c): c is NonNullable<typeof c> => Boolean(c))
                    .map((fullChar) => {
                      const charId = fullChar.id || fullChar.name
                      const wardrobeOverride = verifiedBeatRefsForQuickStill.characterWardrobes.find(
                        (cw) => cw.characterId === charId || cw.characterId === fullChar.name
                      )
                      const refPair = resolveCharacterReferencePair({
                        character: fullChar as any,
                        scene: scene as Record<string, unknown>,
                        sceneIndex:
                          resolvedSceneIdxForSegment >= 0 ? resolvedSceneIdxForSegment : undefined,
                        characterWardrobes: verifiedBeatRefsForQuickStill.characterWardrobes,
                        includeWardrobeReferenceImages: true,
                        includeWardrobeDiptych: false,
                      })
                      return {
                        name: fullChar.name,
                        referenceImageUrl:
                          refPair.identityUrl ||
                          fullChar.referenceImage ||
                          (fullChar as any)?.likenessImageUrl,
                        wardrobeReferenceUrl: refPair.wardrobeUrl,
                        hasDualReferences: refPair.hasDualReferences,
                        hasCostumeReference: Boolean(refPair.wardrobeUrl),
                        selectedWardrobeId: wardrobeOverride?.wardrobeId,
                      }
                    })
                }
                return detectCharactersInText(quickFrameActionPrompt, characters)
                  .filter((c) => c.referenceImage || (c as any)?.likenessImageUrl)
                  .map((c) => ({
                    name: c.name,
                    referenceImageUrl: c.referenceImage || (c as any)?.likenessImageUrl,
                    wardrobeReferenceUrl: undefined as string | undefined,
                    hasDualReferences: undefined as boolean | undefined,
                    hasCostumeReference: undefined as boolean | undefined,
                    selectedWardrobeId: undefined as string | undefined,
                  }))
              })()
            : undefined

        const autoCharactersForStill =
          autoFillRefs
            ? characters
                .filter((c) => c.referenceImage)
                .map((c) => ({
                  name: c.name,
                  referenceImageUrl: c.referenceImage,
                }))
            : options?.selectedCharacters ?? resolvedBatchCharactersForStill
        const autoObjectsForStill =
          fromDialog && options?.selectedObjectReferences == null
            ? objectReferences
                .filter((o) => o.imageUrl)
                .map((o) => ({
                  id: o.id,
                  name: o.name,
                  imageUrl: o.imageUrl,
                  description: o.description,
                }))
            : options?.selectedObjectReferences ??
              (verifiedBeatRefsForQuickStill
                ? verifiedBeatRefsForQuickStill.objectReferences
                    .filter((o) => o.imageUrl)
                    .map((o) => ({
                      id: o.id,
                      name: o.name,
                      imageUrl: o.imageUrl,
                      description: o.description,
                    }))
                : undefined)
        const autoLocationsForStill =
          fromDialog && options?.selectedLocationReferences == null
            ? locationReferences
                .filter((l) => l.imageUrl)
                .map((l) => ({
                  id: l.id,
                  name: l.location || l.locationDisplay || l.id,
                  imageUrl: l.imageUrl,
                  description: l.description,
                }))
            : options?.selectedLocationReferences ??
              (verifiedBeatRefsForQuickStill
                ? verifiedBeatRefsForQuickStill.locationReferences
                    .filter((l) => l.imageUrl)
                    .map((l) => ({
                      id: l.id,
                      name: l.location || l.locationDisplay || l.id,
                      imageUrl: l.imageUrl,
                      description: l.description,
                    }))
                : undefined)

        const response = await fetch('/api/production/generate-segment-frames', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sceneId,
            segmentId,
            projectId,
            stillGenerationMode,
            stillPolicyMode: stillGenerationMode,
            segmentIndex,
            actionPrompt: resolveQuickFrameActionPrompt(segment as any),
            duration: segment.endTime - segment.startTime,
            frameType,
            transitionType: segment.transitionType || (segmentIndex === 0 ? 'CUT' : 'CONTINUE'),
            previousEndFrameUrl,
            sceneImageUrl: scene?.imageUrl,
            startFrameUrl: liveStartFrameUrl,
            forceRegenerateStart: frameType === 'start',
            startFramePrompt:
              segment.startFramePrompt ?? segment.references?.startFrameDescription,
            endFramePrompt:
              segment.endFramePrompt ?? segment.references?.endFrameDescription,
            beatId: segment.beatId,
            aspectRatio: toVideoAspectRatio(lockedAspectRatio),
            // NEW: User customization options from FramePromptDialog
            customPrompt: options?.customPrompt,
            negativePrompt: options?.negativePrompt,
            usePreviousEndFrame: options?.usePreviousEndFrame,
            ...(options?.usePreviousEndFrame ? { startTransitionMode: 'continuous' as const } : {}),
            // NEW: Visual setup for prompt construction (from guided mode)
            visualSetup: options?.visualSetup,
            // Art style for frame generation
            artStyle: options?.artStyle || lockedArtStyle,
            // Model quality tier for image generation cost control
            modelTier:
              options?.modelTier ||
              resolveStoryboardGeneration({ storyboardQuality: frameGenerationQuality }).modelTier,
            // Thinking level for prompt complexity
            thinkingLevel: options?.thinkingLevel || 'low',
            // Phase 8: Per-segment direction with keyframe-specific descriptions
            segmentDirection: segment.segmentDirection || null,
            // Phase 11: Build segment content context for intelligent end frames
            segmentContent: (() => {
              const segDir = segment.segmentDirection
              const dialogueLines = segment.dialogueLines
                ?.filter(d => d.covered !== false)
                ?.map(d => ({ character: d.character || 'Unknown', text: d.text || '', emotion: d.emotion }))
                || []
              
              // Get narration text from scene if narration-driven
              const narrationText = scene?.narration || undefined
              
              return {
                dialogueLines: dialogueLines.length > 0 ? dialogueLines : undefined,
                narrationText: narrationText || undefined,
                emotionalArc: segDir?.emotionalBeat 
                  ? { start: segDir.emotionalBeat, end: segDir.emotionalBeat }
                  : undefined,
                cameraMovement: segDir?.cameraMovement || segment.cameraMovement || undefined,
                talentAction: segDir?.talentAction || undefined,
                startFrameDescription:
                  segment.startFramePrompt ||
                  segDir?.keyframeStartDescription ||
                  undefined,
              }
            })(),
            // CRITICAL: Pass scene direction for intelligent keyframe prompt building
            // Without this, the API falls back to PromptEnhancer which prepends character
            // identity text before the action prompt, burying the actual scene description
            sceneDirection: options?.sceneDirection || productionData?.sceneDirection || null,
            // Character data for identity lock
            // CRITICAL FIX: When fromDialog=true, the user explicitly chose which characters
            // to include (even if none). Only auto-populate for batch generation (fromDialog=false).
            characters: (autoCharactersForStill || []).map(selected => {
              const fullChar = characters.find(c => c.name === selected.name)
              return {
                name: selected.name,
                appearance: fullChar?.appearanceDescription || fullChar?.description,
                referenceUrl:
                  selected.referenceImageUrl ||
                  fullChar?.referenceImage ||
                  (fullChar as any)?.likenessImageUrl,
                sceneHeadshotUrl: (selected as any).sceneHeadshotUrl,
                wardrobeReferenceUrl: selected.wardrobeReferenceUrl,
                hasDualReferences: selected.hasDualReferences,
                hasCostumeReference: selected.hasCostumeReference,
                ethnicity: (fullChar as any)?.ethnicity,
                age: (fullChar as any)?.age,
                emotion: (selected as any).emotion,
                selectedWardrobeId: selected.selectedWardrobeId,
                hairStyle: (fullChar as any)?.hairStyle,
                hairColor: (fullChar as any)?.hairColor,
                characterRecord: fullChar as Record<string, unknown> | undefined,
              }
            }),
            sceneIndex: resolvedSceneIdxForSegment,
            sceneRecord: scene as Record<string, unknown> | undefined,
            sceneContext: {
              heading: typeof scene?.heading === 'string' ? scene.heading : scene?.heading?.text,
              location: typeof scene?.heading === 'string' ? scene.heading : scene?.heading?.text,
              timeOfDay: typeof scene?.heading === 'string' 
                ? (scene.heading.includes('NIGHT') ? 'NIGHT' : scene.heading.includes('DAY') ? 'DAY' : undefined)
                : undefined
            },
            // Object references for prop consistency
            objectReferences: (autoObjectsForStill || []).map(obj => ({
              name: obj.name,
              description: obj.description,
              category: 'prop' as const,
              importance: 'critical' as const,
              imageUrl: obj.imageUrl
            })),
            locationReferences: autoLocationsForStill?.length
              ? autoLocationsForStill.map(loc => ({
                  name: loc.name,
                  description: loc.description,
                  imageUrl: loc.imageUrl,
                  boundVersionId: (loc as any).boundVersionId,
                }))
              : fromDialog
                ? []
                : undefined
          })
        })

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}))
          if (errorData?.code === IMAGE_CONTENT_POLICY_CODE || isImageContentPolicyError(errorData)) {
            throw stillPolicyErrorWithCode(
              IMAGE_CONTENT_POLICY_USER_MESSAGE,
              IMAGE_CONTENT_POLICY_CODE
            )
          }
          if (errorData?.code === IMAGE_SAFETY_CODE || isImageSafetyError(errorData?.error)) {
            throw stillPolicyErrorWithCode(IMAGE_SAFETY_USER_MESSAGE, IMAGE_SAFETY_CODE)
          }
          const err = new Error(errorData.error || 'Failed to generate frames') as Error & {
            technicalDetails?: string
            userGuidance?: any
            status?: number
          }
          err.technicalDetails = errorData.technicalDetails || errorData.details || errorData.error
          err.userGuidance = errorData.userGuidance
          err.status = response.status
          throw err
        }

        const data = await response.json()

        // Update segment with new frame URLs and metadata
        applySceneProductionUpdate(sceneId, (current) => {
          if (!current) return current
          return {
            ...current,
            segments: current.segments.map(seg => 
              seg.segmentId === segmentId 
                ? (() => {
                    const preservedStart =
                      data.startFrameUrl ??
                      seg.startFrameUrl ??
                      seg.references?.startFrameUrl
                    const preservedEnd =
                      data.endFrameUrl ??
                      seg.endFrameUrl ??
                      seg.references?.endFrameUrl
                    return {
                      ...seg,
                      startFrameUrl: preservedStart,
                      endFrameUrl: preservedEnd,
                      anchorStatus: data.anchorStatus || seg.anchorStatus,
                      actionType: data.actionType || seg.actionType,
                      transitionType: data.transitionType || seg.transitionType,
                      references: {
                        ...seg.references,
                        startFrameUrl: preservedStart,
                        endFrameUrl: preservedEnd,
                      },
                    }
                  })()
                : seg
            )
          }
        })

        if (
          !options?.keepBeatStill &&
          segment.beatId &&
          (frameType === 'start' || frameType === 'both') &&
          data.startFrameUrl
        ) {
          void syncProductionStartFrameToScript(sceneId, segment.beatId, data.startFrameUrl)
        }
        if (
          segment.beatId &&
          (frameType === 'end' || frameType === 'both') &&
          data.endFrameUrl
        ) {
          void syncProductionEndFrameToScript(sceneId, segment.beatId, data.endFrameUrl)
        }

        toast.success(`Frame${frameType === 'both' ? 's' : ''} generated successfully`)
        return {
          startFrameUrl:
            data.startFrameUrl ??
            segment.startFrameUrl ??
            segment.references?.startFrameUrl,
          endFrameUrl:
            data.endFrameUrl ??
            segment.endFrameUrl ??
            segment.references?.endFrameUrl,
        }
      } catch (error) {
        console.error('[VisionPage] Failed to generate segment frames:', error)
        if (
          !toastStillPolicyFailure({
            error,
            openDirectorLabel: tStillPolicy('openDirector'),
          })
        ) {
          const guidance = evaluateGenerationError({
            mediaType: 'still',
            rawError: error,
            generationMethod: frameType,
          })
          toast.error(guidance.title, {
            description: guidance.explanation,
            duration: 12000,
          })
        }
      } finally {
        setGeneratingFrameForSegment(null)
        setGeneratingFramePhase(null)
      }
    },
    [script?.script?.scenes, sceneProductionState, characters, objectReferences, locationReferences, applySceneProductionUpdate, lockedAspectRatio, syncProductionStartFrameToScript, syncProductionEndFrameToScript, frameGenerationQuality, frameGenerationMode, tStillPolicy]
  )

  const handleInitializeSceneProduction = useCallback(
    async (sceneId: string, { targetDuration, generationOptions, segments: prePardsedSegments }: { targetDuration: number; generationOptions?: any; segments?: any[]; deriveFromBeats?: boolean }) => {
      const activeProjectId = projectRef.current?.id || project?.id || projectId
      if (!activeProjectId) {
        throw new Error('Project must be loaded before segmenting a scene.')
      }

      // If pre-parsed segments are provided (from Paste Results), skip API call
      if (prePardsedSegments && prePardsedSegments.length > 0) {
        console.log('[handleInitializeSceneProduction] Processing pasted segments:', {
          sceneId,
          segmentCount: prePardsedSegments.length,
          firstSegment: prePardsedSegments[0]?.segmentId,
          hasRequiredFields: {
            sequenceIndex: prePardsedSegments[0]?.sequenceIndex !== undefined,
            references: !!prePardsedSegments[0]?.references,
            takes: Array.isArray(prePardsedSegments[0]?.takes),
          }
        })
        
        const productionData: SceneProductionData = {
          isSegmented: true,
          targetSegmentDuration: targetDuration,
          segments: prePardsedSegments,
          lastGeneratedAt: new Date().toISOString(),
        }

        // Use applySceneProductionUpdate to update state and persist to DB
        console.log('[handleInitializeSceneProduction] Calling applySceneProductionUpdate for:', sceneId)
        applySceneProductionUpdate(sceneId, (current) =>
          mergeSegmentedProductionData(current, productionData)
        )

        try {
          const { toast } = require('sonner')
          toast.success(`Scene split into ${productionData.segments.length} blocks.`)
        } catch {}
        return
      }

      const beatFirst =
        typeof window !== 'undefined'
          ? (await import('@/lib/script/beatMigration')).isBeatFirstPipelineEnabled()
          : process.env.BEAT_FIRST_PIPELINE !== 'false'

      const shouldDeriveFromBeats = beatFirst

      if (shouldDeriveFromBeats) {
        const response = await fetch(
          `/api/scenes/${encodeURIComponent(sceneId)}/derive-segments`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              projectId: activeProjectId,
              language: 'en',
              existingSegments: sceneProductionStateRef.current[sceneId]?.segments ?? [],
            }),
          }
        )
        const data = await response.json().catch(() => ({}))
        if (!response.ok || !data.success) {
          throw new Error(
            data.errors?.join('; ') ||
              data.error ||
              (response.status === 504
                ? 'Deriving production shots timed out (504)'
                : `Failed to derive segments (HTTP ${response.status})`)
          )
        }
        const productionData: SceneProductionData = {
          isSegmented: true,
          targetSegmentDuration: targetDuration,
          segments: data.segments || [],
          lastGeneratedAt: new Date().toISOString(),
        }
        applySceneProductionUpdate(sceneId, (current) =>
          mergeSegmentedProductionData(current, productionData)
        )
        if (data.storyboardStatus === 'approved') {
          const currentScript = scriptRef.current ?? script
          const sceneList = currentScript?.script?.scenes
          if (Array.isArray(sceneList)) {
            const sceneIndex = sceneList.findIndex(
              (s: { id?: string; sceneId?: string }, i: number) =>
                (s.id || s.sceneId || `scene-${i}`) === sceneId
            )
            if (sceneIndex >= 0 && sceneList[sceneIndex]?.storyboardStatus !== 'approved') {
              const updatedScript = JSON.parse(JSON.stringify(currentScript))
              updatedScript.script.scenes[sceneIndex] = {
                ...updatedScript.script.scenes[sceneIndex],
                storyboardStatus: 'approved',
                storyboardApprovedAt: data.storyboardApprovedAt,
              }
              await handleScriptChange(updatedScript)
            }
          }
        }
        try {
          const { toast } = require('sonner')
          toast.success(`Created ${productionData.segments.length} production shots from Pre-Vis`)
        } catch {}
        return
      }

      const response = await fetch(`/api/scenes/${encodeURIComponent(sceneId)}/generate-segments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: activeProjectId,
          preferredDuration: targetDuration,
          // Pass establishing shot settings if provided
          establishingShot: generationOptions?.establishingShot,
          focusMode: generationOptions?.focusMode,
          customInstructions: generationOptions?.customInstructions,
          // Reference library integration options
          selectedCharacterIds: generationOptions?.selectedCharacterIds,
          includeReferencesInPrompts: generationOptions?.includeReferencesInPrompts,
          optimizeForTransitions: generationOptions?.optimizeForTransitions,
          // Narration-driven segmentation options
          narrationDriven: generationOptions?.narrationDriven,
          narrationText: generationOptions?.narrationText,
          narrationDuration: generationOptions?.narrationDuration,
          narrationAudioUrl: generationOptions?.narrationAudioUrl,
          // Audio-aware segmentation - ensures minimum segments for audio duration
          totalAudioDurationSeconds: generationOptions?.totalAudioDurationSeconds,
        }),
      })

      if (!response.ok) {
        const errorText = await response.text()
        throw new Error(errorText || 'Failed to segment scene')
      }

      const data = await response.json()
      if (!data?.success) {
        throw new Error(data?.error || 'Failed to segment scene')
      }

      // Transform API response to SceneProductionData format
      const productionData: SceneProductionData = {
        isSegmented: true,
        targetSegmentDuration: data.targetSegmentDuration || targetDuration,
        segments: data.segments || [],
        lastGeneratedAt: new Date().toISOString(),
      }

      // Use applySceneProductionUpdate to update state and persist to DB
      applySceneProductionUpdate(sceneId, (current) =>
        mergeSegmentedProductionData(current, productionData)
      )

      try {
        const { toast } = require('sonner')
        toast.success(`Scene split into ${productionData.segments.length} blocks.`)
      } catch {}
    },
    [project?.id, projectId, applySceneProductionUpdate, script?.script?.scenes, handleScriptChange, script]
  )

  const handleApproveStoryboard = useCallback(
    async (sceneIndex: number) => {
      if (!project?.id || !script?.script?.scenes?.[sceneIndex]) return
      const scene = script.script.scenes[sceneIndex]
      const sceneId = scene.id || scene.sceneId || `scene-${sceneIndex}`
      setApprovingStoryboardFor(sceneIndex)
      try {
        const response = await fetch(
          `/api/scenes/${encodeURIComponent(sceneId)}/approve-storyboard`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ projectId: project.id }),
          }
        )
        const data = await response.json()
        if (!response.ok) {
          throw new Error(data.error || 'Failed to approve Pre-Vis')
        }
        const updatedScript = JSON.parse(JSON.stringify(script))
        updatedScript.script.scenes[sceneIndex] = {
          ...updatedScript.script.scenes[sceneIndex],
          storyboardStatus: 'approved',
          storyboardApprovedAt: data.storyboardApprovedAt,
        }
        await handleScriptChange(updatedScript)

        if (isBeatFirstPipelineEnabled()) {
          await handleInitializeSceneProduction(sceneId, {
            targetDuration: DEFAULT_VEO_CLIP_DURATION,
            deriveFromBeats: true,
          })
        }

        toast.success('Pre-Vis approved — automated production is unlocked')
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err)
        toast.error(message)
      } finally {
        setApprovingStoryboardFor(null)
      }
    },
    [project?.id, script, handleScriptChange, handleInitializeSceneProduction]
  )

  const backfillDeriveAttemptedRef = useRef<Set<string>>(new Set())
  const backfillDeriveFailureCountRef = useRef<Map<string, number>>(new Map())
  const backfillDeriveChainRef = useRef<Promise<void>>(Promise.resolve())
  const mixerIncludeHealedRef = useRef<Set<string>>(new Set())
  const previousExcludedBeatIdsRef = useRef<Map<string, Set<string>>>(new Map())

  useEffect(() => {
    if (!project?.id || !script?.script?.scenes || !isBeatFirstPipelineEnabled()) return

    const dbScenes = project?.metadata?.visionPhase?.production?.scenes as
      | Record<string, SceneProductionData>
      | undefined
    const dbHasProduction = dbScenes && Object.keys(dbScenes).length > 0
    if (dbHasProduction && Object.keys(sceneProductionState).length === 0) return

    const pendingDerives: Array<{ sceneId: string; attemptKey: string }> = []
    script.script.scenes.forEach((scene: Record<string, unknown>, idx: number) => {
      const sceneId = getSceneProductionKey(scene as Scene, idx)
      const production = sceneProductionState[sceneId]
      if (!needsProductionDerive(scene, production?.segments)) return
      const attemptKey = productionDeriveAttemptKey(sceneId, scene)
      if (backfillDeriveAttemptedRef.current.has(attemptKey)) return
      if ((backfillDeriveFailureCountRef.current.get(attemptKey) ?? 0) >= 2) return

      backfillDeriveAttemptedRef.current.add(attemptKey)
      pendingDerives.push({ sceneId, attemptKey })
    })

    if (pendingDerives.length === 0) return

    // Serialize background derive-segments calls and let any active SAVE-QUEUE
    // migration batches settle first so they don't contend on Postgres FOR UPDATE locks.
    backfillDeriveChainRef.current = backfillDeriveChainRef.current.then(async () => {
      await saveQueueRef.current.catch(() => null)
      for (const { sceneId, attemptKey } of pendingDerives) {
        try {
          await handleInitializeSceneProduction(sceneId, {
            targetDuration: DEFAULT_VEO_CLIP_DURATION,
            deriveFromBeats: true,
          })
          backfillDeriveFailureCountRef.current.delete(attemptKey)
        } catch (err) {
          const failures = (backfillDeriveFailureCountRef.current.get(attemptKey) ?? 0) + 1
          backfillDeriveFailureCountRef.current.set(attemptKey, failures)
          console.warn(
            `[VisionPage] Backfill derive-segments failed for ${sceneId} (attempt ${failures}/2):`,
            err instanceof Error ? err.message : err
          )
          if (failures < 2) {
            backfillDeriveAttemptedRef.current.delete(attemptKey)
          }
        }
      }
    })
  }, [
    project?.id,
    project?.metadata?.visionPhase?.production?.scenes,
    script?.script?.scenes,
    sceneProductionState,
    handleInitializeSceneProduction,
  ])

  useEffect(() => {
    if (!script?.script?.scenes) return
    script.script.scenes.forEach((scene: Record<string, unknown>, idx: number) => {
      const sceneId = getSceneProductionKey(scene as Scene, idx)
      const production = sceneProductionState[sceneId]
      if (!production?.segments?.length) return
      const included = activeBeatIdOrder(scene)
      const excluded = new Set(
        getSceneBeats(scene).filter((beat) => isBeatExcluded(beat)).map((beat) => beat.beatId)
      )
      const previous = previousExcludedBeatIdsRef.current.get(sceneId)
      previousExcludedBeatIdsRef.current.set(sceneId, excluded)
      const justIncluded = previous ? included.filter((beatId) => previous.has(beatId)) : []
      const needsLoadHeal =
        !production.mixerLegacyIncludeHealedAt && !mixerIncludeHealedRef.current.has(sceneId)
      if (!needsLoadHeal && justIncluded.length === 0) return
      const ids = needsLoadHeal ? included : justIncluded
      mixerIncludeHealedRef.current.add(sceneId)
      const restored = restoreIncludedMixerBeats(production.segments, ids)
      if (!needsLoadHeal && !restored.changed) return
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current?.segments) return current
        const again = restoreIncludedMixerBeats(current.segments, ids)
        if (!needsLoadHeal && !again.changed) return current
        return {
          ...current,
          segments: again.segments,
          mixerLegacyIncludeHealedAt:
            current.mixerLegacyIncludeHealedAt || new Date().toISOString(),
        }
      })
    })
  }, [script?.script?.scenes, sceneProductionState, applySceneProductionUpdate])

  const handleSegmentPromptChange = useCallback(
    (sceneId: string, segmentId: string, prompt: string) => {
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        const segments = current.segments.map((segment) =>
          segment.segmentId === segmentId
            ? {
                ...segment,
                userEditedPrompt: prompt,
                status: segment.status === 'DRAFT' ? 'READY' : segment.status,
              }
            : segment
        )
        return { ...current, segments }
      })
    },
    [applySceneProductionUpdate]
  )

  // Phase 5: Handle segment keyframe settings changes (persists to DB)
  const handleSegmentKeyframeChange = useCallback(
    (sceneId: string, segmentId: string, keyframeSettings: SegmentKeyframeSettings) => {
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        const segments = current.segments.map((segment) =>
          segment.segmentId === segmentId
            ? { ...segment, keyframeSettings }
            : segment
        )
        return { ...current, segments }
      })
    },
    [applySceneProductionUpdate]
  )

  // Phase 6: Handle segment dialogue assignment changes (persists to DB)
  const handleSegmentDialogueAssignmentChange = useCallback(
    (sceneId: string, segmentId: string, dialogueLineIds: string[]) => {
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        const segments = current.segments.map((segment) =>
          segment.segmentId === segmentId
            ? { ...segment, dialogueLineIds }
            : segment
        )
        return { ...current, segments }
      })
    },
    [applySceneProductionUpdate]
  )

  const handleSegmentActionChange = useCallback(
    (sceneId: string, segmentId: string, action: string) => {
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        const segments = current.segments.map((segment) =>
          segment.segmentId === segmentId
            ? { ...segment, action, actionPrompt: action }
            : segment
        )
        return { ...current, segments }
      })
    },
    [applySceneProductionUpdate]
  )

  // Handle segment animatic settings changes for Screening Room player
  // Controls image duration
  const handleSegmentAnimaticSettingsChange = useCallback(
    (sceneId: string, segmentId: string, settings: { imageDuration?: number }) => {
      console.log('[handleSegmentAnimaticSettingsChange] Updating:', { sceneId, segmentId, settings })
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        const segments = current.segments.map((segment) =>
          segment.segmentId === segmentId
            ? { 
                ...segment, 
                ...(settings.imageDuration !== undefined && { imageDuration: settings.imageDuration })
              }
            : segment
        )
        return { ...current, segments }
      })
    },
    [applySceneProductionUpdate]
  )

  // Handle rendered scene URL changes (persists to DB for Play Scene button)
  const handleRenderedSceneUrlChange = useCallback(
    (sceneId: string, url: string | null) => {
      const downloadUrl = url?.trim()
      if (!downloadUrl || !project?.id) return
      console.log('[handleRenderedSceneUrlChange] Appending render:', { sceneId, url: downloadUrl.substring(0, 50) })
      const stream: ProductionStream = {
        id: `scene-render-url-${Date.now()}`,
        streamType: 'video',
        language: 'en',
        languageLabel: 'English',
        status: 'complete',
        source: 'render',
        mp4Url: downloadUrl,
        completedAt: new Date().toISOString(),
      }
      rememberAppendedSceneRender(sceneId, stream)
      void appendSceneRenderClient(project.id, sceneId, stream).catch((error) => {
        console.error('[handleRenderedSceneUrlChange] Failed to append render:', error)
      })
    },
    [project?.id, rememberAppendedSceneRender]
  )

  // Handle production data changes (persists production streams and other data)
  const handleProductionDataChange = useCallback(
    (sceneId: string, data: SceneProductionData) => {
      console.log('[handleProductionDataChange] Persisting production data:', { sceneId, hasStreams: !!data.productionStreams, streamCount: data.productionStreams?.length })
      applySceneProductionUpdate(sceneId, () => data)

      // Keep Promo scenes in lockstep when a source scene switches clip versions or updates takes
      const allScenes = (scriptRef.current?.script?.scenes ??
        scriptRef.current?.scenes ??
        []) as Array<Record<string, unknown>>
      const sourceSceneIdx = allScenes.findIndex(
        (s, i) => String(s.id || s.sceneId || `scene-${i}`) === sceneId
      )
      if (sourceSceneIdx >= 0 && !isPromoCinematicScene(allScenes[sourceSceneIdx])) {
        type SegmentRow = SceneProductionData['segments'][number]
        const sourceByBeatId = new Map<string, SegmentRow>()
        for (const seg of data.segments ?? []) {
          if (seg.beatId && !sourceByBeatId.has(seg.beatId)) {
            sourceByBeatId.set(seg.beatId, seg)
          }
        }
        if (sourceByBeatId.size > 0) {
          allScenes.forEach((cand, cIdx) => {
            if (!isPromoCinematicScene(cand)) return
            const promoKey = String(cand.id || cand.sceneId || `scene-${cIdx}`)
            if (promoKey === sceneId) return
            const promoBeats = getSceneBeats(cand) as PromoSceneBeat[]
            const linkedPromoBeatMap = new Map<string, SegmentRow>()
            for (const pb of promoBeats) {
              if (pb.sourceSceneIndex === sourceSceneIdx && pb.sourceBeatId) {
                const srcSeg = sourceByBeatId.get(pb.sourceBeatId)
                if (srcSeg) linkedPromoBeatMap.set(pb.beatId, srcSeg)
              }
            }
            if (linkedPromoBeatMap.size === 0) return
            applySceneProductionUpdate(promoKey, (currentPromo) => {
              if (!currentPromo?.segments?.length) return currentPromo
              let promoChanged = false
              const nextPromoSegments = currentPromo.segments.map((promoSeg) => {
                const srcSeg = promoSeg.beatId ? linkedPromoBeatMap.get(promoSeg.beatId) : undefined
                if (!srcSeg) return promoSeg
                const nextAssetUrl = srcSeg.activeAssetUrl ?? promoSeg.activeAssetUrl
                const nextCurrentTakeId = srcSeg.currentTakeId ?? promoSeg.currentTakeId
                const nextCurrentTakeSelectedAt =
                  srcSeg.currentTakeSelectedAt ?? promoSeg.currentTakeSelectedAt
                const unionedTakes = unionRowsById(
                  srcSeg.takes,
                  promoSeg.takes,
                  'id'
                ) as typeof promoSeg.takes
                const takesChanged =
                  JSON.stringify(unionedTakes ?? []) !== JSON.stringify(promoSeg.takes ?? [])
                const nextLanguageVersions = mergeLanguageClipVersions(
                  srcSeg.languageVersions,
                  promoSeg.languageVersions
                )
                const langChanged =
                  JSON.stringify(nextLanguageVersions ?? null) !==
                  JSON.stringify(promoSeg.languageVersions ?? null)
                if (
                  (nextAssetUrl || null) === (promoSeg.activeAssetUrl || null) &&
                  (nextCurrentTakeId || null) === (promoSeg.currentTakeId || null) &&
                  (nextCurrentTakeSelectedAt || null) ===
                    (promoSeg.currentTakeSelectedAt || null) &&
                  !takesChanged &&
                  !langChanged
                ) {
                  return promoSeg
                }
                promoChanged = true
                return {
                  ...promoSeg,
                  activeAssetUrl: nextAssetUrl,
                  currentTakeId: nextCurrentTakeId,
                  ...(nextCurrentTakeSelectedAt
                    ? { currentTakeSelectedAt: nextCurrentTakeSelectedAt }
                    : {}),
                  ...(srcSeg.resolution ? { resolution: srcSeg.resolution } : {}),
                  ...(srcSeg.qualityTier ? { qualityTier: srcSeg.qualityTier } : {}),
                  ...(srcSeg.actualVideoDuration != null
                    ? { actualVideoDuration: srcSeg.actualVideoDuration }
                    : {}),
                  takes: takesChanged ? unionedTakes : promoSeg.takes,
                  ...(nextLanguageVersions ? { languageVersions: nextLanguageVersions } : {}),
                }
              })
              return promoChanged
                ? { ...currentPromo, segments: nextPromoSegments }
                : currentPromo
            })
          })
        }
      }
    },
    [applySceneProductionUpdate]
  )

  const handleScreeningSceneMixChange = useCallback(
    (
      sceneId: string,
      language: string,
      volumes: { dialogue: number; music: number; sfx: number }
    ) => {
      applySceneProductionUpdate(sceneId, (current) =>
        patchMixerTrackVolumes(current, language, volumes)
      )
    },
    [applySceneProductionUpdate]
  )

  // Phase 7: Handle segment reordering (drag-and-drop)
  const handleReorderSegments = useCallback(
    (sceneId: string, oldIndex: number, newIndex: number) => {
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        
        // Create new array with reordered segments
        const newSegments = [...current.segments]
        const [removed] = newSegments.splice(oldIndex, 1)
        newSegments.splice(newIndex, 0, removed)
        
        // Recalculate sequenceIndex and timing for all segments
        let currentTime = 0
        const updatedSegments = newSegments.map((segment, idx) => {
          const duration = segment.endTime - segment.startTime
          const updated = {
            ...segment,
            sequenceIndex: idx,
            startTime: currentTime,
            endTime: currentTime + duration,
          }
          currentTime += duration
          return updated
        })
        
        return { ...current, segments: updatedSegments }
      })
    },
    [applySceneProductionUpdate]
  )

  const handleSegmentGenerate = useCallback(
    async (
      sceneId: string,
      segmentId: string,
      mode: 'T2V' | 'I2V' | 'T2I' | 'UPLOAD',
      options?: { 
        startFrameUrl?: string
        sourceVideoUrl?: string  // For EXT mode: Veo extends video directly (no FFmpeg needed)
        prompt?: string
        negativePrompt?: string
        duration?: number
        aspectRatio?: '16:9' | '9:16'
        resolution?: '360p' | '720p' | '1080p' | '4k' | '4K'
        frameRate?: 24 | 30
        thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high'
        omniMultiShot?: boolean
        preferOmni?: boolean
        generationMethod?: 'T2V' | 'I2V' | 'FTV' | 'EXT' | 'REF'
        endFrameUrl?: string
        referenceImages?: Array<{ url: string; type?: 'style' | 'character'; name?: string; role?: string }> | string[]
        guidePrompt?: string  // Voice/dialogue/SFX instructions for Veo 3.1 audio
        previousSegmentVeoRef?: string
        previousSegmentLastFrameUrl?: string
        qualityTier?: 'fast' | 'premium'
        apiPromptOverride?: string
        allowPolicyFallback?: boolean
        videoProvider?: 'kling' | 'vertex' | 'aggregator'
        videoModel?: string
        klingModel?: string
        klingQuality?: 'std' | 'pro' | '4k'
        cfgScale?: number
        sound?: boolean
        watermarkEnabled?: boolean
        elementList?: string[]
        voiceList?: Array<{ voice_id: string; name?: string }>
        multiShot?: boolean
        shotType?: 'customize' | 'intelligence'
        multiPrompt?: Array<{ index: number; prompt: string; duration: string | number }>
        preset?: string
        allowVeoFallback?: boolean
        expressMode?: boolean
        useBeatFrameAsStart?: boolean
        /** When set to a non-English stream, the finished clip is stored as that stream's version. */
        clipLanguage?: string
        /** When true, intentionally include burned-in captions in the clip prompt (default false). */
        includeCaptions?: boolean
      }
    ) => {
      const activeProjectId = projectRef.current?.id || project?.id || projectId
      if (!activeProjectId) {
        throw new Error('Project must be loaded before generating assets.')
      }
      const clipLanguage = options?.clipLanguage
      const languageClip = isLanguageClipTarget(clipLanguage)

      const inFlightKey = `${sceneId}:${segmentId}`
      if (segmentGenerateInFlightRef.current.has(inFlightKey)) {
        const message = 'Video generation is already running for this shot.'
        toast.info(message)
        throw new Error(message)
      }
      segmentGenerateInFlightRef.current.add(inFlightKey)

      try {
      await Promise.all([
        saveQueueRef.current ?? Promise.resolve(),
        productionPersistDrainPromiseRef.current ?? Promise.resolve(),
      ])
      // Language-stream clips must not mark the English master as rolling.
      if (!languageClip) {
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        const segments = current.segments.map((segment) =>
          segment.segmentId === segmentId ? { ...segment, status: 'GENERATING' } : segment
        )
        return { ...current, segments }
      })
      }

      try {
        const providerLabel =
          options?.videoProvider === 'aggregator'
            ? `Multiplatform${options.videoModel ? ` (${options.videoModel})` : ''}`
            : options?.videoProvider === 'vertex'
              ? 'Gemini Omni Flash'
              : `Kling${options.klingModel ? ` (${options.klingModel})` : ''}`
        toast.info(`Generating via ${providerLabel} · ${mode} · shot ${segmentId.slice(0, 6)}…`)
      } catch {}

      try {
        // Get the segment to get its prompt if not provided in options
        const currentProduction =
          sceneProductionStateRef.current[sceneId] ?? sceneProductionState[sceneId]
        const segment = currentProduction?.segments.find((s) => s.segmentId === segmentId)
        if (!segment) {
          throw new Error('Shot not found')
        }
        const segmentIndexForApi = currentProduction?.segments.findIndex((s) => s.segmentId === segmentId) ?? -1
        const totalSegmentsForApi = currentProduction?.segments.length ?? 0

        const scriptScenes = (scriptRef.current || script)?.script?.scenes ?? []
        const visionScene = scriptScenes.find(
          (s: any, i: number) => (s.id || s.sceneId || `scene-${i}`) === sceneId
        )
        const sceneImageUrlForApi =
          typeof visionScene?.imageUrl === 'string' && visionScene.imageUrl.trim()
            ? visionScene.imageUrl.trim()
            : undefined

        const segmentsForChain = currentProduction?.segments ?? []
        const prevSeg =
          segmentIndexForApi > 0 ? segmentsForChain[segmentIndexForApi - 1] : undefined
        const chainPrevSeg = findPreviousChainSegment(segmentsForChain, segment)
        const chainRefSource = chainPrevSeg ?? prevSeg
        const previousSegmentAssetUrl =
          chainRefSource?.activeAssetUrl && chainRefSource.assetType === 'video'
            ? chainRefSource.activeAssetUrl
            : undefined
        const previousSegmentVeoRef =
          options?.previousSegmentVeoRef ??
          resolveVeoRefForExtension(segmentsForChain, segment) ??
          chainPrevSeg?.takes?.[0]?.veoVideoRef ??
          prevSeg?.takes?.[0]?.veoVideoRef
        const previousSegmentVeoRefExpiry =
          chainPrevSeg?.takes?.[0]?.veoVideoRefExpiry ?? prevSeg?.takes?.[0]?.veoVideoRefExpiry
        const previousSegmentLastFrameUrl = resolvePriorChainLastFrameUrl(
          segmentsForChain,
          segment
        )

        const autoExtContinuation =
          (segment.veoTimelineContinuation ||
            segment.generationMethod === 'EXT') &&
          previousSegmentVeoRef &&
          !options?.generationMethod
        const rawGenerationMethod =
          options?.generationMethod ||
          (autoExtContinuation ? 'EXT' : undefined) ||
          mode

        const attachStart = shouldAttachBeatStartFrame({
          mode: rawGenerationMethod === 'FTV' ? 'I2V' : rawGenerationMethod,
          useBeatFrameAsStart: options?.useBeatFrameAsStart,
        })
        const resolvedStartFrameUrl = attachStart
          ? options?.startFrameUrl?.trim() ||
            segment.startFrameUrl ||
            segment.references?.startFrameUrl ||
            (segment.sequenceIndex === 0 && sceneImageUrlForApi ? sceneImageUrlForApi : undefined)
          : undefined

        const beatForEnd =
          segment.beatId && visionScene
            ? getSceneBeats(visionScene as Record<string, unknown>).find(
                (b) => b.beatId === segment.beatId
              )
            : undefined
        const beatDistinctEndUrl =
          beatForEnd?.storyboardEndImageUrl?.trim() &&
          beatForEnd.storyboardEndImageUrl.trim() !== resolvedStartFrameUrl
            ? beatForEnd.storyboardEndImageUrl.trim()
            : undefined

        const rawSegEndFrameUrl =
          segment.endFrameUrl || segment.references?.endFrameUrl || undefined
        const cleanSegEndFrameUrl =
          rawSegEndFrameUrl && !/last[_-]?frame/i.test(rawSegEndFrameUrl)
            ? rawSegEndFrameUrl
            : undefined

        const resolvedEndFrameUrl =
          rawGenerationMethod === 'FTV'
            ? options?.endFrameUrl?.trim() ||
              cleanSegEndFrameUrl ||
              beatDistinctEndUrl ||
              undefined
            : undefined

        const effectiveGenerationMethod =
          rawGenerationMethod === 'FTV'
            ? resolvedStartFrameUrl && resolvedEndFrameUrl
              ? 'FTV'
              : 'I2V'
            : rawGenerationMethod

        const normalizedReferenceImages =
          effectiveGenerationMethod === 'FTV' || effectiveGenerationMethod === 'I2V'
            ? []
            : normalizeReferenceImages(options?.referenceImages)

        // Use prompt from options (from prompt builder) or fall back to segment prompt
        const prompt = options?.prompt || segment.userEditedPrompt || segment.generatedPrompt || ''
        if (!prompt) {
          throw new Error('Shot prompt is required')
        }

        const sessionVideo = resolveVideoGeneration({
          quality: videoGenerationQuality,
          mode: videoGenerationMode,
        })
        const videoProvider = options?.videoProvider ?? sessionVideo.videoProvider
        const effectiveResolution = options?.resolution ?? sessionVideo.resolution
        const effectiveQualityTier = options?.qualityTier ?? sessionVideo.qualityTier
        const effectiveKlingModel = options?.klingModel ?? sessionVideo.klingModel
        const effectiveKlingQuality = options?.klingQuality ?? sessionVideo.klingQuality
        
        // Debug: Log which prompt source is being used
        console.log('[Segment Generate] Prompt source:', {
          hasOptionsPrompt: !!options?.prompt,
          hasUserEditedPrompt: !!segment.userEditedPrompt,
          hasGeneratedPrompt: !!segment.generatedPrompt,
          promptLength: prompt.length,
          promptPreview: prompt.substring(0, 100) + '...',
          generationMethod: options?.generationMethod,
          videoProvider,
          videoModel: options?.videoModel,
          resolution: effectiveResolution,
          qualityTier: effectiveQualityTier,
        })
        const isContinuation =
          segment.veoTimelineContinuation ||
          segment.generationMethod === 'EXT' ||
          (segment.dialoguePortion && segment.dialoguePortion.partIndex > 0)
        const dialogueText =
          segment.dialogueLines?.map((d) => d.line).join(' ') ||
          segment.dialoguePortion?.excerpt ||
          ''
        const estimatedDialogueSec = applySpokenDurationMargin(
          estimateSpokenDurationSeconds(dialogueText)
        )

        if (
          videoProvider === 'kling' &&
          !isContinuation &&
          segment.beatId &&
          shouldUseKlingLongTake(estimatedDialogueSec)
        ) {
          const longTakeRes = await fetch(
            `/api/scenes/${encodeURIComponent(sceneId)}/beats/${encodeURIComponent(segment.beatId)}/generate-longtake`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({
                projectId: activeProjectId,
                segmentId,
                prompt,
                negativePrompt: options?.negativePrompt,
                startFrameUrl: resolvedStartFrameUrl,
                klingModel: effectiveKlingModel,
                klingQuality: effectiveKlingQuality,
                cfgScale: options?.cfgScale,
                aspectRatio: options?.aspectRatio,
                resolution: effectiveResolution,
                faceConsistency: true,
              }),
            }
          )
          const longTakeData = await longTakeRes.json()
          if (!longTakeRes.ok) {
            throw new Error(longTakeData.error || 'Long-take enqueue failed')
          }
          toast.info(
            `Long-form dialogue pipeline queued (${longTakeData.plan?.totalSeconds ?? estimatedDialogueSec}s). Job ${String(longTakeData.jobId).slice(0, 8)}…`
          )
          applySceneProductionUpdate(sceneId, (current) => {
            if (!current) return current
            const segments = current.segments.map((seg) =>
              seg.segmentId === segmentId
                ? { ...seg, status: 'GENERATING' as const, longTakeJobId: longTakeData.jobId }
                : seg
            )
            return { ...current, segments }
          })
          return
        }

        // Call the asset generation API with all prompt builder options
        const response = await fetch(`/api/segments/${encodeURIComponent(segmentId)}/generate-asset`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include', // Ensure cookies/session tokens are sent
          body: JSON.stringify({
            prompt,
            genType: mode,
            startFrameUrl: resolvedStartFrameUrl,
            endFrameUrl: resolvedEndFrameUrl,
            sourceVideoUrl: options?.sourceVideoUrl,  // For EXT mode: Veo extends video directly
            referenceImages: normalizedReferenceImages,
            generationMethod: effectiveGenerationMethod,
            qualityTier: effectiveQualityTier,
            sceneId,
            projectId: activeProjectId,
            sceneImageUrl: sceneImageUrlForApi,
            previousSegmentAssetUrl,
            previousSegmentLastFrameUrl,
            previousSegmentVeoRef,
            previousSegmentVeoRefExpiry,
            isEstablishingShot: segment.isEstablishingShot,
            beatId: segment.beatId,
            // Pass video-specific options from prompt builder
            negativePrompt: options?.negativePrompt,
            duration: options?.duration,
            aspectRatio: options?.aspectRatio,
            resolution: effectiveResolution,
            frameRate: options?.frameRate,
            thinkingLevel: options?.thinkingLevel,
            omniMultiShot: options?.omniMultiShot,
            preferOmni: options?.preferOmni,
            // Pass guidePrompt containing voice/dialogue/SFX for Veo 3.1 audio generation
            guidePrompt: options?.guidePrompt,
            segmentIndex: segmentIndexForApi,
            totalSegments: totalSegmentsForApi,
            existingStemSourceAudioUrl: segment.stemSeparation?.sourceAudioUrl,
            existingStemSourceHash: segment.stemSeparation?.sourceHash,
            existingStemStatus: segment.stemSeparation?.status,
            existingStemJobId: segment.stemSeparation?.jobId,
            apiPromptOverride: options?.apiPromptOverride,
            allowPolicyFallback: options?.allowPolicyFallback === true,
            videoProvider,
            videoModel: options?.videoModel,
            klingModel: effectiveKlingModel,
            klingQuality: effectiveKlingQuality,
            cfgScale: options?.cfgScale,
            sound: options?.sound,
            watermarkEnabled: options?.watermarkEnabled,
            elementList: options?.elementList,
            voiceList: options?.voiceList,
            multiShot: options?.multiShot,
            shotType: options?.shotType,
            multiPrompt: options?.multiPrompt,
            preset: options?.preset,
            allowVeoFallback: options?.allowVeoFallback,
            expressMode: options?.expressMode,
            useBeatFrameAsStart: options?.useBeatFrameAsStart === true,
            clipLanguage: options?.clipLanguage,
            includeCaptions: options?.includeCaptions,
          }),
        })

        if (!response.ok) {
          // Parse error body as JSON to extract clean error message
          // Server returns { error: string, retryAfter?: number, isRateLimited?: boolean }
          const errorData = await response.json().catch(() => null)
          const errorMessage = errorData?.error || 'Failed to generate asset'
          const routingTrace = errorData?.routingTrace as
            | {
                requestedProvider?: string
                resolvedProvider?: string
                aggregatorEnabled?: boolean
                disabledReason?: string
              }
            | undefined
          if (routingTrace) {
            console.warn('[Segment Generate] routingTrace:', routingTrace)
          }
          const rawDiagParts = [
            errorData?.technicalDetails,
            errorData?.vertexDetails,
            errorData?.vertexRaiDetails
              ? `RAI / safety (from Vertex): ${errorData.vertexRaiDetails}`
              : undefined,
            routingTrace
              ? `Routing trace: requested=${routingTrace.requestedProvider}, resolved=${routingTrace.resolvedProvider}, aggregatorEnabled=${routingTrace.aggregatorEnabled}`
              : undefined,
          ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
          const rawTechnicalDetails =
            [...new Set(rawDiagParts)].join('\n\n') || errorMessage

          // Handle specific error codes with user-friendly messages
          if (response.status === 401) {
            throw new Error('Session expired. Please refresh the page and sign in again.')
          }
          if (response.status === 403) {
            if (errorData?.code === 'STORYBOARD_NOT_APPROVED') {
              throw new Error(errorMessage)
            }
            throw new Error('You do not have permission to generate assets.')
          }
          if (response.status === 422) {
            const vertexRaiDetails = errorData?.vertexRaiDetails as string | undefined
            const err = new Error(errorMessage) as any
            err.status = 422
            err.code = errorData?.code || 'CONTENT_POLICY_VIOLATION'
            err.technicalDetails = rawTechnicalDetails
            err.userGuidance = errorData?.userGuidance
            err.contentPolicyData = {
              code: errorData?.code || 'CONTENT_POLICY_VIOLATION',
              generationMethod: errorData?.generationMethod,
              isFTVRelated: errorData?.isFTVRelated || false,
              suggestion: errorData?.suggestion || 'REPHRASE_PROMPT',
              retryI2VData: errorData?.retryI2VData,
              hints: errorData?.hints,
              optionalSanitized: errorData?.optionalSanitized,
              sanitizationChanges: errorData?.sanitizationChanges,
              vertexRaiDetails: vertexRaiDetails || undefined,
            }
            throw err
          }
          if (response.status === 429) {
            const retrySec =
              typeof errorData?.retryAfter === 'number' && errorData.retryAfter > 0
                ? Math.max(60, Math.ceil(errorData.retryAfter))
                : 60
            const err = new Error(
              `Rate limit exceeded. Please wait ${retrySec} seconds and try again.`
            ) as any
            err.status = 429
            err.isRateLimited = true
            err.retryAfter = retrySec
            err.technicalDetails = rawTechnicalDetails
            err.userGuidance = errorData?.userGuidance
            throw err
          }
          const err = new Error(errorMessage) as any
          err.status = response.status
          err.code = errorData?.code
          err.technicalDetails = rawTechnicalDetails
          err.userGuidance = errorData?.userGuidance
          throw err
        }

        let data = await response.json()
        if (!data.success) {
          throw new Error(data.error || 'Asset generation failed')
        }

        if (data.status === 'PROCESSING' && data.klingJobId) {
          toast.info('Kling job submitted — waiting for completion…')
          const polled = await pollKlingJobForAsset(data.klingJobId)
          data = {
            ...data,
            status: 'COMPLETE',
            assetUrl: polled.assetUrl,
            assetType: 'video',
          }
        }

        if (data.status === 'PROCESSING' && data.aggregatorJobId) {
          toast.info('Multiplatform job submitted — waiting for Renderful…')
          const polled = await pollAggregatorJobForAsset(data.aggregatorJobId)
          data = {
            ...data,
            status: 'COMPLETE',
            assetUrl: polled.assetUrl,
            lastFrameUrl: polled.lastFrameUrl ?? data.lastFrameUrl,
            assetType: 'video',
          }
        }

        console.log('[Segment Generate] Completed via provider:', data.generationProvider ?? 'unknown', {
          videoModel: data.videoModel,
          aggregatorVendor: data.aggregatorVendor,
          routingTrace: data.routingTrace,
        })

        if (data.routingTrace) {
          console.log('[Segment Generate] routingTrace:', data.routingTrace)
        }

        if (data.generationProvider === 'kling') {
          toast.success(
            `Video ready via Kling${data.klingModel ? ` (${data.klingModel})` : ''}`
          )
        } else if (data.generationProvider === 'aggregator') {
          toast.success(
            `Video ready via Multiplatform${data.videoModel ? ` (${data.videoModel})` : ''}`
          )
        }
        // SAFETY CHECK: If server returned base64 data, something is wrong
        // The server should always upload to blob storage and return a URL
        if (data.assetUrl?.startsWith('data:')) {
          console.error('[Segment Generate] ERROR: Server returned base64 data instead of URL!')
          console.error('[Segment Generate] assetUrl length:', data.assetUrl.length)
          throw new Error('Server returned base64 data instead of uploaded URL. Please try again.')
        }

        // If video was generated but server couldn't extract last frame (FFmpeg not available),
        // extract it client-side for continuity
        let lastFrameUrl = data.lastFrameUrl
        if (data.assetType === 'video' && data.assetUrl && !lastFrameUrl) {
          try {
            console.log('[Segment Generate] Server did not return lastFrameUrl, extracting client-side...')
            const { extractAndUploadLastFrame } = await import('@/lib/video/clientVideoUtils')
            lastFrameUrl = await extractAndUploadLastFrame(data.assetUrl, segmentId, projectId)
            console.log('[Segment Generate] Client-side frame extracted:', lastFrameUrl)
          } catch (frameError) {
            console.warn('[Segment Generate] Client-side frame extraction failed:', frameError)
            // Not critical - continue without last frame
          }
        }

        // Update segment with generated asset
        let syncedGeneratedTake: SceneSegmentTake | undefined
        let syncedBeatId: string | undefined
        applySceneProductionUpdate(sceneId, (current) => {
          if (!current) return current
          const segments = current.segments.map((segment) => {
            if (segment.segmentId !== segmentId) return segment
            syncedBeatId = segment.beatId

            const measuredDuration =
              typeof data.actualDurationSeconds === 'number' && !Number.isNaN(data.actualDurationSeconds)
                ? data.actualDurationSeconds
                : undefined
            if (
              measuredDuration != null &&
              typeof data.requestedDurationSeconds === 'number' &&
              Math.abs(measuredDuration - data.requestedDurationSeconds) > 0.75
            ) {
              console.warn('[Segment Generate] Video duration vs request:', {
                requested: data.requestedDurationSeconds,
                actual: measuredDuration,
              })
            }

            const renderedResolution =
              data.assetType === 'video'
                ? (data.resolution ?? effectiveResolution)
                : undefined
            const renderedQualityTier =
              data.assetType === 'video'
                ? (data.qualityTier ?? effectiveQualityTier)
                : undefined

            const measuredSpeechStart =
              typeof data.detectedSpeechStartSec === 'number' &&
              !Number.isNaN(data.detectedSpeechStartSec)
                ? data.detectedSpeechStartSec
                : undefined
            const measuredSpeechEnd =
              typeof data.detectedSpeechEndSec === 'number' &&
              !Number.isNaN(data.detectedSpeechEndSec)
                ? data.detectedSpeechEndSec
                : undefined

            const newTake = {
              id: `${segmentId}-take-${Date.now()}`,
              createdAt: new Date().toISOString(),
              assetUrl: data.assetUrl,
              // For images, use the image itself as thumbnail. For videos, use the extracted last frame.
              thumbnailUrl: data.assetType === 'image' ? data.assetUrl : (lastFrameUrl || undefined),
              lastFrameUrl: data.assetType === 'video' ? (lastFrameUrl || undefined) : undefined,
              status: data.status === 'COMPLETE' ? 'COMPLETE' as const : 'GENERATING' as const,
              durationSec: measuredDuration ?? segment.endTime - segment.startTime,
              prompt:
                typeof data.effectivePrompt === 'string' && data.effectivePrompt.trim()
                  ? data.effectivePrompt.trim()
                  : prompt,
              ...(renderedResolution ? { resolution: renderedResolution } : {}),
              ...(renderedQualityTier ? { qualityTier: renderedQualityTier } : {}),
              ...(measuredSpeechStart != null ? { detectedSpeechStartSec: measuredSpeechStart } : {}),
              ...(measuredSpeechEnd != null ? { detectedSpeechEndSec: measuredSpeechEnd } : {}),
              // Store Veo video reference for future video extension
              veoVideoRef: data.veoVideoRef,
              veoVideoRefExpiry: data.veoVideoRefExpiry,
              stemSeparation: data.stemSeparation
                ? {
                    ...data.stemSeparation,
                    sourceAudioUrl: data.assetUrl,
                    processedAt: new Date().toISOString(),
                  }
                : undefined,
            }
            syncedGeneratedTake = newTake

            const languageVersion = applyGeneratedClipTake(segment, newTake, clipLanguage)
            if (languageVersion) return languageVersion

            const existingEndFrameUrl = segment.references?.endFrameUrl
            const preservedEndFrameUrl =
              existingEndFrameUrl && !/last[_-]?frame/i.test(existingEndFrameUrl)
                ? existingEndFrameUrl
                : undefined

            return {
              ...segment,
              status: data.status === 'COMPLETE' ? 'COMPLETE' : 'GENERATING',
              assetType: data.assetType,
              activeAssetUrl: data.assetUrl,
              isStale: false,
              generationProvider: data.generationProvider,
              wasPolicyFallback: data.wasPolicyFallback,
              usedBackupEngine: data.usedBackupEngine,
              provenanceId: data.provenanceId,
              contentHash: data.contentHash,
              ...(renderedResolution ? { resolution: renderedResolution } : {}),
              ...(renderedQualityTier ? { qualityTier: renderedQualityTier } : {}),
              ...(data.assetType === 'video' && measuredDuration != null
                ? { actualVideoDuration: measuredDuration }
                : {}),
              ...(data.assetType === 'video' && measuredSpeechStart != null
                ? { detectedSpeechStartSec: measuredSpeechStart }
                : {}),
              ...(data.assetType === 'video' && measuredSpeechEnd != null
                ? { detectedSpeechEndSec: measuredSpeechEnd }
                : {}),
              lastContentPolicyFailure: undefined,
              errorMessage: undefined,
              errorDetails: undefined,
              errorGuidance: undefined,
              takes: appendSegmentTake(segment.takes, newTake),
              currentTakeId: newTake.id,
              currentTakeSelectedAt: newTake.createdAt,
                references: {
                  ...segment.references,
                  startFrameUrl: resolvedStartFrameUrl || segment.references?.startFrameUrl,
                  endFrameUrl: resolvedEndFrameUrl || preservedEndFrameUrl,
                },
              stemSeparation: data.stemSeparation
                ? {
                    ...data.stemSeparation,
                    sourceAudioUrl: data.assetUrl,
                    processedAt: new Date().toISOString(),
                  }
                : segment.stemSeparation,
            }
          })
          if (languageClip && clipLanguage) {
            const langKey = clipLanguage.trim().toLowerCase()
            const existingByLang = current.mixerSettingsByLanguage ?? {}
            const existingLang = existingByLang[langKey] ?? {}
            const existingShotConfigs = existingLang.languageShotConfigs ?? {}
            return {
              ...current,
              segments,
              mixerSettingsByLanguage: {
                ...existingByLang,
                [langKey]: {
                  ...existingLang,
                  languageShotConfigs: {
                    ...existingShotConfigs,
                    [segmentId]: {
                      ...existingShotConfigs[segmentId],
                      method: 'regenerate',
                    },
                  },
                },
              },
            }
          }
          return { ...current, segments }
        })

        // Keep Promo <-> Source shared beat segments in lockstep for both master and language clips
        if (syncedGeneratedTake && syncedBeatId) {
          const allScenes = (scriptRef.current?.script?.scenes ??
            scriptRef.current?.scenes ??
            []) as Array<Record<string, unknown>>
          const currentSceneIdx = allScenes.findIndex(
            (s, i) => (s.id || s.sceneId || `scene-${i}`) === sceneId
          )
          const applySharedTake = (targetSceneKey: string, targetBeatId: string) => {
            if (!targetSceneKey || targetSceneKey === sceneId) return
            const takeToSync = syncedGeneratedTake!
            applySceneProductionUpdate(targetSceneKey, (current) => {
              if (!current?.segments?.length) return current
              let updatedSegId: string | undefined
              const nextSegments = current.segments.map((seg) => {
                if (seg.beatId !== targetBeatId) return seg
                updatedSegId = seg.segmentId
                const langUpdated = applyGeneratedClipTake(seg, takeToSync, clipLanguage)
                if (langUpdated) return langUpdated
                return {
                  ...seg,
                  status: data.status === 'COMPLETE' ? 'COMPLETE' : 'GENERATING',
                  assetType: data.assetType,
                  activeAssetUrl: data.assetUrl,
                  isStale: false,
                  takes: appendSegmentTake(seg.takes, takeToSync),
                  currentTakeId: takeToSync.id,
                  currentTakeSelectedAt: takeToSync.createdAt,
                }
              })
              if (!updatedSegId) return current
              if (languageClip && clipLanguage) {
                const langKey = clipLanguage.trim().toLowerCase()
                const existingByLang = current.mixerSettingsByLanguage ?? {}
                const existingLang = existingByLang[langKey] ?? {}
                const existingShotConfigs = existingLang.languageShotConfigs ?? {}
                return {
                  ...current,
                  segments: nextSegments,
                  mixerSettingsByLanguage: {
                    ...existingByLang,
                    [langKey]: {
                      ...existingLang,
                      languageShotConfigs: {
                        ...existingShotConfigs,
                        [updatedSegId]: {
                          ...existingShotConfigs[updatedSegId],
                          method: 'regenerate',
                        },
                      },
                    },
                  },
                }
              }
              return { ...current, segments: nextSegments }
            })
          }
          if (currentSceneIdx >= 0) {
            const currentSceneRec = allScenes[currentSceneIdx]
            const currentBeat = getSceneBeats(currentSceneRec).find(
              (b) => b.beatId === syncedBeatId
            ) as PromoSceneBeat | undefined
            if (
              currentBeat &&
              typeof currentBeat.sourceSceneIndex === 'number' &&
              currentBeat.sourceBeatId
            ) {
              const srcScene = allScenes[currentBeat.sourceSceneIndex]
              if (srcScene) {
                const srcKey = String(
                  srcScene.id || srcScene.sceneId || `scene-${currentBeat.sourceSceneIndex}`
                )
                applySharedTake(srcKey, currentBeat.sourceBeatId)
              }
            } else {
              allScenes.forEach((cand, cIdx) => {
                if (!isPromoCinematicScene(cand)) return
                const promoKey = String(cand.id || cand.sceneId || `scene-${cIdx}`)
                const promoBeats = getSceneBeats(cand) as PromoSceneBeat[]
                for (const pb of promoBeats) {
                  if (pb.sourceSceneIndex === currentSceneIdx && pb.sourceBeatId === syncedBeatId) {
                    applySharedTake(promoKey, pb.beatId)
                  }
                }
              })
            }
          }
        }

        try {
          const { toast } = require('sonner')
          if (data.usedBackupEngine || data.wasPolicyFallback) {
            toast.info('Generated with backup engine', {
              description: 'Primary video engine was unavailable; a backup model completed this clip.',
              duration: 6000,
            })
          } else if (languageClip) {
            toast.success(
              `${getLanguageName(clipLanguage || 'en')} clip version ready for Shot ${segmentIndexForApi + 1}`
            )
          } else {
            toast.success(`Asset generated successfully for shot ${segmentId.slice(0, 6)}`)
          }
          
          // After successful I2V/FTV generation, check if the next segment's start frame
          // was linked to this segment's end frame. If so, offer to update it with the 
          // actual video's last frame (especially important after I2V retries where
          // the end frame no longer matches the pre-generated keyframe).
          if (lastFrameUrl && data.assetType === 'video') {
            const currentProduction = sceneProductionState[sceneId]
            if (currentProduction?.segments) {
              const currentSegmentIndex = currentProduction.segments.findIndex(
                (s: any) => s.segmentId === segmentId
              )
              const nextSegment = currentSegmentIndex >= 0 
                ? currentProduction.segments[currentSegmentIndex + 1] 
                : null
              
              if (nextSegment) {
                // Check if next segment was using previous segment's end frame as its start frame
                const nextStartFrame = nextSegment.references?.startFrameUrl
                const currentEndFrame = currentProduction.segments[currentSegmentIndex]?.references?.endFrameUrl
                const wasLinked = nextStartFrame && currentEndFrame && nextStartFrame === currentEndFrame
                // Also offer update if the generation method was I2V (likely a retry from FTV)
                // since the video end frame will differ from the pre-generated keyframe
                const wasI2VRetry = options?.generationMethod === 'I2V' && nextStartFrame
                
                if (!languageClip && (wasLinked || wasI2VRetry)) {
                  const nextSegIdx = currentSegmentIndex + 2 // 1-based display
                  toast.info(`Shot ${nextSegIdx} start frame may be out of sync`, {
                    description: 'This video\'s end frame differs from the next segment\'s start keyframe. Update it for visual continuity.',
                    duration: 15000,
                    action: {
                      label: 'Update Next Start Frame',
                      onClick: () => {
                        applySceneProductionUpdate(sceneId, (current) => {
                          if (!current) return current
                          const segments = current.segments.map((seg, idx) => {
                            if (idx !== currentSegmentIndex + 1) return seg
                            return {
                              ...seg,
                              references: {
                                ...seg.references,
                                startFrameUrl: lastFrameUrl,
                              },
                              // Clear any cached start frame anchor since it's now stale
                              ...(seg.references?.startFrameAnchor && {
                                references: {
                                  ...seg.references,
                                  startFrameUrl: lastFrameUrl,
                                  startFrameAnchor: {
                                    ...seg.references.startFrameAnchor,
                                    status: 'stale' as any,
                                  },
                                },
                              }),
                            }
                          })
                          return { ...current, segments }
                        })
                        toast.success(`Updated Shot ${nextSegIdx} start frame with this video's end frame`)
                      }
                    }
                  })
                }
              }
            }
          }
        } catch {}
      } catch (error) {
        console.error('[Segment Generate] Error:', error)
        const errorMessage = error instanceof Error ? error.message : 'Failed to generate asset'
        // Extract structured content policy & guidance data if available
        const contentPolicyData = (error as any)?.contentPolicyData
        const errorDetails = (error as any)?.technicalDetails as string | undefined
        const evaluatedClipGuidance = evaluateGenerationError({
          mediaType: mode === 'T2I' ? 'still' : 'clip',
          rawError: error,
          statusCode: (error as any)?.status,
          errorCode: (error as any)?.code,
          generationMethod: options?.generationMethod || mode,
          provider: options?.videoProvider,
          hasStartFrame: Boolean(options?.startFrameUrl),
          isFTVRelated: Boolean(contentPolicyData?.isFTVRelated),
        })
        
        // Language-stream failures stay off the English master.
        if (!languageClip) {
        applySceneProductionUpdate(sceneId, (current) => {
          if (!current) return current
          const segments = current.segments.map((segment) =>
            segment.segmentId === segmentId ? { 
              ...segment, 
              status: 'ERROR', 
              errorMessage: evaluatedClipGuidance.explanation,
              errorDetails: errorDetails || errorMessage,
              errorGuidance: evaluatedClipGuidance,
              // Store content policy failure metadata for UI recovery and FTV deprioritization
              ...(contentPolicyData && {
                lastContentPolicyFailure: {
                  method: contentPolicyData.generationMethod,
                  isFTVRelated: contentPolicyData.isFTVRelated,
                  timestamp: new Date().toISOString(),
                  hints: contentPolicyData.hints,
                  optionalSanitized: contentPolicyData.optionalSanitized,
                  sanitizationChanges: contentPolicyData.sanitizationChanges,
                  vertexRaiDetails: contentPolicyData.vertexRaiDetails,
                }
              }),
            } : segment
          )
          return { ...current, segments }
        })
        }

        // Show toast with action button for content policy violations
        try {
          const { toast } = require('sonner')
          // Detect content policy violations (multiple patterns)
          const isContentPolicy = errorMessage.includes('Content Policy') ||
            errorMessage.includes('Content policy') ||
            errorMessage.includes('Content Safety Filter') ||
            errorMessage.includes('violate') ||
            errorMessage.includes('usage guidelines') ||
            errorMessage.includes('safety filters')
          
          if (isContentPolicy) {
            // Get the current prompt from production state
            const sceneState = sceneProductionState[sceneId]
            const segment = sceneState?.segments?.find((s: any) => s.segmentId === segmentId)
            const currentPrompt = options?.prompt || segment?.userEditedPrompt || segment?.generatedPrompt || ''
            
            // FTV-related content policy violation — suggest I2V retry first
            if (contentPolicyData?.isFTVRelated && (contentPolicyData?.retryI2VData?.startFrameUrl || options?.startFrameUrl)) {
              const i2vStartFrame = contentPolicyData?.retryI2VData?.startFrameUrl || options?.startFrameUrl
              
              toast.error('FTV Content Policy Violation', {
                description: 'Frame-to-Video interpolation between two images often triggers false-positive safety rejections. Retry with Image-to-Video (I2V) using your start frame — this preserves your prompt and starting frame.',
                duration: 20000,
                action: {
                  label: '⟳ Retry with I2V',
                  onClick: () => {
                    console.log('[I2V Retry] Retrying FTV content policy failure with I2V mode')
                    console.log('[I2V Retry] Start frame:', i2vStartFrame)
                    
                    if (!languageClip) {
                    applySceneProductionUpdate(sceneId, (current) => {
                      if (!current) return current
                      const segments = current.segments.map((seg) =>
                        seg.segmentId === segmentId 
                          ? { ...seg, status: 'IDLE' as const, errorMessage: undefined }
                          : seg
                      )
                      return { ...current, segments }
                    })
                    }
                    
                    toast.loading('Retrying with I2V (start frame only)...', { id: 'retry-i2v' })
                    const retryProduction = sceneProductionState[sceneId]
                    const retrySegmentIndexForApi =
                      retryProduction?.segments?.findIndex((s: any) => s.segmentId === segmentId) ?? -1
                    const retryTotalSegmentsForApi = retryProduction?.segments?.length ?? 0
                    
                    // Retry with I2V: same prompt, same start frame, no end frame
                    // Use direct fetch (matching Auto-Fix & Retry pattern) to avoid useCallback circular reference
                    fetch(`/api/segments/${encodeURIComponent(segmentId)}/generate-asset`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      credentials: 'include',
                      body: JSON.stringify({
                        prompt: currentPrompt,
                        genType: 'I2V',
                        startFrameUrl: i2vStartFrame,
                        // No endFrameUrl — this is the key difference from FTV
                        generationMethod: 'I2V',
                        sceneId,
                        projectId: activeProjectId,
                        negativePrompt: options?.negativePrompt,
                        duration: options?.duration,
                        aspectRatio: options?.aspectRatio,
                        resolution: options?.resolution,
                        guidePrompt: options?.guidePrompt,
                        segmentIndex: retrySegmentIndexForApi,
                        totalSegments: retryTotalSegmentsForApi,
                        existingStemSourceAudioUrl: segment?.stemSeparation?.sourceAudioUrl,
                        existingStemSourceHash: segment?.stemSeparation?.sourceHash,
                        existingStemStatus: segment?.stemSeparation?.status,
                        existingStemJobId: segment?.stemSeparation?.jobId,
                      }),
                    }).then(async (retryResponse) => {
                      toast.dismiss('retry-i2v')
                      if (retryResponse.ok) {
                        const retryData = await retryResponse.json()
                        if (retryData.success && retryData.status === 'COMPLETE') {
                          toast.success('Video generated successfully with I2V (start frame only)')
                          // Update segment with the completed asset
                          applySceneProductionUpdate(sceneId, (current) => {
                            if (!current) return current
                            const segments = current.segments.map((seg) => {
                              if (seg.segmentId !== segmentId) return seg
                              const newTake = {
                                id: `${segmentId}-take-${Date.now()}`,
                                createdAt: new Date().toISOString(),
                                assetUrl: retryData.assetUrl,
                                thumbnailUrl: retryData.assetType === 'image' ? retryData.assetUrl : (retryData.lastFrameUrl || undefined),
                                status: 'COMPLETE' as const,
                                durationSec: seg.endTime - seg.startTime,
                                veoVideoRef: retryData.veoVideoRef,
                                stemSeparation: retryData.stemSeparation
                                  ? {
                                      ...retryData.stemSeparation,
                                      sourceAudioUrl: retryData.assetUrl,
                                      processedAt: new Date().toISOString(),
                                    }
                                  : undefined,
                              }
                              const languageVersion = applyGeneratedClipTake(seg, newTake, clipLanguage)
                              if (languageVersion) return languageVersion
                              return {
                                ...seg,
                                status: 'COMPLETE' as const,
                                assetType: retryData.assetType,
                                activeAssetUrl: retryData.assetUrl,
                                isStale: false,
                                takes: appendSegmentTake(seg.takes, newTake),
                                currentTakeId: newTake.id,
                                currentTakeSelectedAt: newTake.createdAt,
                                errorMessage: undefined,
                                lastContentPolicyFailure: undefined, // Clear failure flag on success
                                stemSeparation: retryData.stemSeparation
                                  ? {
                                      ...retryData.stemSeparation,
                                      sourceAudioUrl: retryData.assetUrl,
                                      processedAt: new Date().toISOString(),
                                    }
                                  : seg.stemSeparation,
                                references: {
                                  ...seg.references,
                                  endFrameUrl: retryData.lastFrameUrl || seg.references?.endFrameUrl,
                                },
                              }
                            })
                            return { ...current, segments }
                          })
                          
                          // After successful I2V retry, offer to update next segment's start frame
                          if (!languageClip && retryData.lastFrameUrl) {
                            const currentProduction = sceneProductionState[sceneId]
                            if (currentProduction?.segments) {
                              const currentSegmentIndex = currentProduction.segments.findIndex(
                                (s: any) => s.segmentId === segmentId
                              )
                              const nextSegment = currentSegmentIndex >= 0 
                                ? currentProduction.segments[currentSegmentIndex + 1] 
                                : null
                              if (nextSegment?.references?.startFrameUrl) {
                                const nextSegIdx = currentSegmentIndex + 2
                                toast.info(`Update Shot ${nextSegIdx} start frame?`, {
                                  description: 'I2V video end frame differs from the next segment\'s start keyframe. Update for visual continuity.',
                                  duration: 15000,
                                  action: {
                                    label: 'Update Start Frame',
                                    onClick: () => {
                                      applySceneProductionUpdate(sceneId, (current) => {
                                        if (!current) return current
                                        const segments = current.segments.map((seg, idx) => {
                                          if (idx !== currentSegmentIndex + 1) return seg
                                          return {
                                            ...seg,
                                            references: {
                                              ...seg.references,
                                              startFrameUrl: retryData.lastFrameUrl,
                                            },
                                          }
                                        })
                                        return { ...current, segments }
                                      })
                                      toast.success(`Updated Shot ${nextSegIdx} start frame`)
                                    }
                                  }
                                })
                              }
                            }
                          }
                        } else {
                          toast.info('I2V retry accepted — video is being generated')
                          if (!languageClip) {
                          applySceneProductionUpdate(sceneId, (current) => {
                            if (!current) return current
                            const segments = current.segments.map((seg) =>
                              seg.segmentId === segmentId 
                                ? { ...seg, status: 'GENERATING' as const, errorMessage: undefined }
                                : seg
                            )
                            return { ...current, segments }
                          })
                          }
                        }
                      } else {
                        const errorData = await retryResponse.json().catch(() => ({ error: 'I2V retry failed' }))
                        toast.error('I2V retry failed', {
                          description: errorData.error || 'Please try editing the prompt manually.',
                          duration: 10000,
                        })
                        if (!languageClip) {
                        applySceneProductionUpdate(sceneId, (current) => {
                          if (!current) return current
                          const segments = current.segments.map((seg) =>
                            seg.segmentId === segmentId 
                              ? { ...seg, status: 'ERROR' as const, errorMessage: errorData.error || 'I2V retry failed' }
                              : seg
                          )
                          return { ...current, segments }
                        })
                        }
                      }
                    }).catch(() => {
                      toast.dismiss('retry-i2v')
                      toast.error('I2V retry failed — please try again')
                    })
                  }
                }
              })
              // FTV toast is the user-facing message; still fail the queue item.
            } else {

            toast.error('Content policy violation', {
              description: 'Your prompt was flagged by safety filters. Auto-fix replaces sensitive terms with cinematic alternatives.',
              duration: 15000, // Keep visible longer for user to decide
              action: {
                label: 'Auto-Fix & Retry',
                onClick: () => {
                  // Sanitize the prompt and retry
                  const { sanitizedPrompt, wasModified, changes } = autoSanitizePrompt(currentPrompt, { logChanges: true })
                  
                  if (wasModified) {
                    console.log('[Sanitize & Retry] Fixed terms:', changes)
                    if (!languageClip) {
                    applySceneProductionUpdate(sceneId, (current) => {
                      if (!current) return current
                      const segments = current.segments.map((seg) =>
                        seg.segmentId === segmentId 
                          ? { ...seg, userEditedPrompt: sanitizedPrompt, status: 'IDLE' as const, errorMessage: undefined } 
                          : seg
                      )
                      return { ...current, segments }
                    })
                    }
                    
                    // Show info about what was changed
                    toast.info(`Fixed ${changes.length} term(s): ${changes.slice(0, 2).join(', ')}${changes.length > 2 ? '...' : ''}`, {
                      duration: 5000
                    })
                    
                    // Retry generation with sanitized prompt
                    // Note: We re-call the API directly instead of handleSegmentGenerate to avoid circular deps
                    toast.loading('Retrying with sanitized prompt...', { id: 'retry-sanitized' })
                    const retryProduction = sceneProductionState[sceneId]
                    const retrySegmentIndexForApi =
                      retryProduction?.segments?.findIndex((s: any) => s.segmentId === segmentId) ?? -1
                    const retryTotalSegmentsForApi = retryProduction?.segments?.length ?? 0
                    fetch(`/api/segments/${encodeURIComponent(segmentId)}/generate-asset`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      credentials: 'include',
                      body: JSON.stringify({
                        prompt: sanitizedPrompt,
                        genType: mode,
                        startFrameUrl: options?.startFrameUrl,
                        sourceVideoUrl: options?.sourceVideoUrl,
                        referenceImages: options?.referenceImages,
                        generationMethod:
                          options?.generationMethod === 'FTV'
                            ? 'I2V'
                            : options?.generationMethod,
                        sceneId,
                        projectId: activeProjectId,
                        negativePrompt: options?.negativePrompt,
                        duration: options?.duration,
                        aspectRatio: options?.aspectRatio,
                        resolution: options?.resolution,
                        guidePrompt: options?.guidePrompt,
                        segmentIndex: retrySegmentIndexForApi,
                        totalSegments: retryTotalSegmentsForApi,
                        existingStemSourceAudioUrl: segment?.stemSeparation?.sourceAudioUrl,
                        existingStemSourceHash: segment?.stemSeparation?.sourceHash,
                        existingStemStatus: segment?.stemSeparation?.status,
                        existingStemJobId: segment?.stemSeparation?.jobId,
                      }),
                    }).then(async (retryResponse) => {
                      toast.dismiss('retry-sanitized')
                      if (retryResponse.ok) {
                        const retryData = await retryResponse.json()
                        if (retryData.success && retryData.status === 'COMPLETE') {
                          toast.success('Video generated successfully with sanitized prompt')
                          // Update segment with the completed asset
                          applySceneProductionUpdate(sceneId, (current) => {
                            if (!current) return current
                            const segments = current.segments.map((seg) => {
                              if (seg.segmentId !== segmentId) return seg
                              const newTake = {
                                id: `${segmentId}-take-${Date.now()}`,
                                createdAt: new Date().toISOString(),
                                assetUrl: retryData.assetUrl,
                                thumbnailUrl: retryData.assetType === 'image' ? retryData.assetUrl : (retryData.lastFrameUrl || undefined),
                                status: 'COMPLETE' as const,
                                durationSec: seg.endTime - seg.startTime,
                                veoVideoRef: retryData.veoVideoRef,
                                stemSeparation: retryData.stemSeparation
                                  ? {
                                      ...retryData.stemSeparation,
                                      sourceAudioUrl: retryData.assetUrl,
                                      processedAt: new Date().toISOString(),
                                    }
                                  : undefined,
                              }
                              const languageVersion = applyGeneratedClipTake(seg, newTake, clipLanguage)
                              if (languageVersion) return languageVersion
                              return {
                                ...seg,
                                status: 'COMPLETE' as const,
                                assetType: retryData.assetType,
                                activeAssetUrl: retryData.assetUrl,
                                isStale: false,
                                takes: appendSegmentTake(seg.takes, newTake),
                                currentTakeId: newTake.id,
                                currentTakeSelectedAt: newTake.createdAt,
                                errorMessage: undefined,
                                stemSeparation: retryData.stemSeparation
                                  ? {
                                      ...retryData.stemSeparation,
                                      sourceAudioUrl: retryData.assetUrl,
                                      processedAt: new Date().toISOString(),
                                    }
                                  : seg.stemSeparation,
                              }
                            })
                            return { ...current, segments }
                          })
                        } else if (retryData.success) {
                          // API accepted but video not complete yet
                          toast.info('Retry accepted \u2014 video is being generated with sanitized prompt')
                          if (!languageClip) {
                          applySceneProductionUpdate(sceneId, (current) => {
                            if (!current) return current
                            const segments = current.segments.map((seg) =>
                              seg.segmentId === segmentId 
                                ? { ...seg, status: 'GENERATING' as const, errorMessage: undefined } 
                                : seg
                            )
                            return { ...current, segments }
                          })
                          }
                        } else {
                          // API returned success:false \u2014 real error
                          const isContentError = retryData.error?.includes('Content') || retryData.error?.includes('safety') || retryData.error?.includes('filtered')
                          if (isContentError) {
                            toast.error('Sanitized prompt was still flagged by safety filters', {
                              description: 'Try manually editing the prompt to remove dramatic/violent/medical terms.',
                              duration: 10000
                            })
                          } else {
                            toast.error(retryData.error || 'Retry failed')
                          }
                          if (!languageClip) {
                          applySceneProductionUpdate(sceneId, (current) => {
                            if (!current) return current
                            const segments = current.segments.map((seg) =>
                              seg.segmentId === segmentId 
                                ? { ...seg, status: 'ERROR' as const, errorMessage: retryData.error || 'Retry failed' } 
                                : seg
                            )
                            return { ...current, segments }
                          })
                          }
                        }
                      } else {
                        const errorData = await retryResponse.json().catch(() => ({ error: 'Retry failed' }))
                        const errorMsg = errorData.error || 'Retry failed'
                        const isContentError = errorMsg.includes('Content') || errorMsg.includes('safety') || errorMsg.includes('filtered')
                        if (isContentError) {
                          toast.error('Sanitized prompt was still flagged', {
                            description: 'The auto-fix wasn\'t enough. Try manually editing the prompt with more neutral cinematic language.',
                            duration: 10000
                          })
                        } else {
                          toast.error(errorMsg)
                        }
                        if (!languageClip) {
                        applySceneProductionUpdate(sceneId, (current) => {
                          if (!current) return current
                          const segments = current.segments.map((seg) =>
                            seg.segmentId === segmentId 
                              ? { ...seg, status: 'ERROR' as const, errorMessage: errorMsg } 
                              : seg
                          )
                          return { ...current, segments }
                        })
                        }
                      }
                    }).catch(() => {
                      toast.dismiss('retry-sanitized')
                      toast.error('Retry failed \u2014 please try again')
                      if (!languageClip) {
                      applySceneProductionUpdate(sceneId, (current) => {
                        if (!current) return current
                        const segments = current.segments.map((seg) =>
                          seg.segmentId === segmentId 
                            ? { ...seg, status: 'ERROR' as const, errorMessage: 'Retry failed' } 
                            : seg
                        )
                        return { ...current, segments }
                      })
                      }
                    })
                  } else {
                    // Prompt moderator didn't find known trigger words - suggest AI rephrase
                    toast.warning('Could not auto-fix prompt. Try editing manually or use AI Rephrase in the Video Editor.', {
                      duration: 8000
                    })
                  }
                }
              }
            })
            }
          } else if (
            errorMessage.includes('Pre-vis must be approved')
          ) {
            toast.error(errorMessage)
          } else {
            const sceneState = sceneProductionState[sceneId]
            const failedSeg = sceneState?.segments?.find((s: any) => s.segmentId === segmentId)
            toast.error(evaluatedClipGuidance.title, {
              description: evaluatedClipGuidance.explanation,
              duration: 12000,
            })
          }
        } catch {}
        throw error
      }
      } finally {
        segmentGenerateInFlightRef.current.delete(inFlightKey)
      }
    },
    [applySceneProductionUpdate, project?.id, projectId, sceneProductionState, script, videoGenerationQuality, videoGenerationMode]
  )

  const promoDeriveInflightRef = useRef<
    Map<string, Promise<Array<{ segmentId?: string; beatId?: string }>>>
  >(new Map())

  const ensurePromoShotSegment = useCallback(
    async (sceneId: string, beatId: string, durationSec?: number) => {
      const existing = sceneProductionStateRef.current[sceneId]?.segments?.find(
        (segment) => segment.beatId === beatId && segment.segmentId
      )
      if (existing?.segmentId) return existing.segmentId
      const activeProjectId = projectRef.current?.id || project?.id || projectId
      if (!activeProjectId) {
        throw new Error('Project must be loaded before generating a promo clip.')
      }

      let pending = promoDeriveInflightRef.current.get(sceneId)
      if (!pending) {
        pending = (async () => {
          const response = await fetch(
            `/api/scenes/${encodeURIComponent(sceneId)}/derive-segments`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                projectId: activeProjectId,
                language: 'en',
                existingSegments: sceneProductionStateRef.current[sceneId]?.segments ?? [],
              }),
            }
          )
          const data = await response.json()
          if (!response.ok || !data.success) {
            const errors = Array.isArray(data.errors) ? data.errors.join('; ') : ''
            throw new Error(errors || data.error || 'Failed to derive segments')
          }
          const segments = Array.isArray(data.segments) ? data.segments : []
          const productionData: SceneProductionData = {
            isSegmented: true,
            targetSegmentDuration: durationSec || 5,
            segments,
            lastGeneratedAt: new Date().toISOString(),
          }
          applySceneProductionUpdate(sceneId, (current) =>
            mergeSegmentedProductionData(current, productionData)
          )
          return segments as Array<{ segmentId?: string; beatId?: string }>
        })()
        promoDeriveInflightRef.current.set(sceneId, pending)
        void pending.finally(() => {
          promoDeriveInflightRef.current.delete(sceneId)
        })
      }

      const segments = await pending
      const live = sceneProductionStateRef.current[sceneId]?.segments?.find(
        (segment) => segment.beatId === beatId && segment.segmentId
      )
      const segmentId =
        live?.segmentId || segments.find((segment) => segment.beatId === beatId)?.segmentId
      if (!segmentId) throw new Error('This shot has no production segment yet')
      return segmentId
    },
    [applySceneProductionUpdate, project?.id, projectId]
  )

  const generatePromoClip = useCallback(
    async ({
      sceneId,
      beatId,
      sceneIndex,
      segmentId,
      frameUrl,
      durationSec,
      aspectRatio,
      clipLanguage,
      beatKind,
    }: PromoBeatClipRequest & { segmentId: string }) => {
      const method = frameUrl?.trim() ? 'I2V' : 'T2V'
      const frame = aspectRatio === '9:16' ? '9:16' : '16:9'
      if (clipLanguage && isLanguageClipTarget(clipLanguage)) {
        const scenes = scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []
        const scene = scenes[sceneIndex ?? -1] as Record<string, unknown> | undefined
        const beat = getSceneBeats(scene).find((entry) => entry.beatId === beatId)
        const kind = promoShotLocalizes({
          beatKind: beat?.kind || beatKind,
          beatRole: beat?.beatRole,
          cinematicType: typeof scene?.cinematicType === 'string' ? scene.cinematicType : undefined,
          overlayText: beat?.overlayText,
        })
        const segments = sceneProductionStateRef.current[sceneId]?.segments
        const segment =
          segments?.find((row) => row.segmentId === segmentId) ||
          segments?.find((row) => row.beatId === beatId)
        const sourcePrompt = segment?.userEditedPrompt || segment?.generatedPrompt || ''
        if (kind === 'title') {
          const english = promoOnScreenEnglish({
            overlayText: beat?.overlayText,
            line: beat?.line,
            actionDescription: beat?.actionDescription,
          })
          const translated = english.trim()
            ? await translateGuideDialogueLine(english, clipLanguage, { adaptForTiming: false })
            : ''
          const prompt = replacePromoOnScreenText(sourcePrompt, english, translated)
          await handleSegmentGenerate(sceneId, segmentId, method, {
            prompt: prompt || sourcePrompt,
            startFrameUrl: frameUrl,
            duration: durationSec,
            aspectRatio: frame,
            generationMethod: method,
            clipLanguage,
          })
          return
        }
        if (kind === 'dialogue') {
          const englishLine = englishSpokenLine({
            excerpt: segment?.dialoguePortion?.excerpt,
            beatLine: beat?.line,
            dialogueLines: segment?.dialogueLines,
          })
          const isExcerpt = !beat?.line?.trim() && !!segment?.dialoguePortion?.excerpt?.trim()
          const targetDurationSeconds = Math.min(
            10,
            Math.max(3, durationSec || beat?.durationSeconds || 10)
          )
          let stored = preferStoredSpokenTranslation({
            translation: sceneIndex != null ? storedTranslations[clipLanguage]?.[sceneIndex] : undefined,
            kind: beat?.kind || beatKind,
            lineId: beat?.lineId || segment?.dialoguePortion?.lineId,
            beatId: beat?.beatId,
            dialogue: Array.isArray(scene?.dialogue) ? scene.dialogue : undefined,
            englishLine,
            isExcerpt,
          })
          const promoBeat = beat as { sourceSceneIndex?: number; sourceBeatId?: string } | undefined
          if (
            !stored &&
            promoBeat &&
            typeof promoBeat.sourceSceneIndex === 'number' &&
            promoBeat.sourceSceneIndex >= 0
          ) {
            const sourceScene = scenes[promoBeat.sourceSceneIndex] as
              | Record<string, unknown>
              | undefined
            const sourceBeats = sourceScene ? getSceneBeats(sourceScene) : []
            const sourceBeat = sourceBeats.find((b) => b.beatId === promoBeat.sourceBeatId)
            stored = preferStoredSpokenTranslation({
              translation: storedTranslations[clipLanguage]?.[promoBeat.sourceSceneIndex],
              kind: beat?.kind || beatKind,
              lineId:
                sourceBeat?.lineId ||
                beat?.lineId ||
                segment?.dialoguePortion?.lineId,
              beatId: promoBeat.sourceBeatId || beat?.beatId,
              dialogue: Array.isArray(sourceScene?.dialogue) ? sourceScene.dialogue : undefined,
              englishLine,
              isExcerpt,
            })
          }
          if (
            stored &&
            !isStoredTranslationTimedForShot(englishLine, stored, clipLanguage, targetDurationSeconds)
          ) {
            stored = undefined
          }
          let translated = stored
          if (!translated && englishLine.trim()) {
            translated = await translateGuideDialogueLine(englishLine, clipLanguage, {
              targetDurationSeconds,
            })
          }
          const signageSources = extractPromptSignageTexts(sourcePrompt, englishLine)
          const signageTranslations: Record<string, string> = {}
          const storedSignage =
            sceneIndex != null ? storedTranslations[clipLanguage]?.[sceneIndex]?.signageByText : undefined
          const sourceSignage =
            promoBeat &&
            typeof promoBeat.sourceSceneIndex === 'number' &&
            promoBeat.sourceSceneIndex >= 0
              ? storedTranslations[clipLanguage]?.[promoBeat.sourceSceneIndex]?.signageByText
              : undefined
          for (const srcSignage of signageSources) {
            const fromStored = storedSignage?.[srcSignage]?.trim() || sourceSignage?.[srcSignage]?.trim()
            if (fromStored) {
              signageTranslations[srcSignage] = preserveSignageCaseAndFormulaStyle(
                srcSignage,
                fromStored
              )
            } else {
              const translatedSignage = await translateGuideDialogueLine(srcSignage, clipLanguage, {
                adaptForTiming: false,
              })
              if (translatedSignage.trim()) {
                signageTranslations[srcSignage] = preserveSignageCaseAndFormulaStyle(
                  srcSignage,
                  translatedSignage.trim()
                )
              }
            }
          }
          const composed = composeLanguageClipPrompt({
            sourcePrompt,
            character: beat?.character || segment?.dialogueLines?.[0]?.character,
            kind: 'dialogue',
            englishLine,
            translatedLine: translated,
            signageTranslations,
            targetLanguage: clipLanguage,
          })
          await handleSegmentGenerate(sceneId, segmentId, method, {
            prompt: composed.prompt || sourcePrompt,
            guidePrompt: composed.guidePrompt,
            startFrameUrl: frameUrl,
            duration: durationSec,
            aspectRatio: frame,
            generationMethod: method,
            clipLanguage,
          })
          return
        }
      }
      await handleSegmentGenerate(sceneId, segmentId, method, {
        startFrameUrl: frameUrl,
        duration: durationSec,
        aspectRatio: frame,
        generationMethod: method,
      })
    },
    [handleSegmentGenerate, storedTranslations]
  )

  const handleGeneratePromoBeatClip = useCallback(
    async ({
      sceneId,
      beatId,
      sceneIndex,
      segmentId,
      frameUrl,
      durationSec,
      aspectRatio,
      clipLanguage,
      beatKind,
    }: PromoBeatClipRequest) => {
      const isLang = Boolean(clipLanguage && isLanguageClipTarget(clipLanguage))
      const langName = isLang && clipLanguage ? getLanguageName(clipLanguage) : 'English'
      const runLabel = isLang ? `Promo (${langName})` : 'Promo'
      const itemLabel = isLang ? `Promo shot (${langName})` : 'Promo shot'
      const toastId = `promo-clip-${sceneId}-${beatId}-${clipLanguage || 'en'}`
      const runId = toastId
      if (isLang) {
        toast.loading(`Translating & generating ${langName} promo clip…`, { id: toastId })
      }
      startAgentRun({
        id: runId,
        title: `Video Agent · ${runLabel}`,
        items: [{ key: beatId, label: itemLabel, status: 'running' }],
      })
      try {
        const id = segmentId || (await ensurePromoShotSegment(sceneId, beatId, durationSec))
        await generatePromoClip({
          sceneId,
          beatId,
          sceneIndex,
          segmentId: id,
          frameUrl,
          durationSec,
          aspectRatio,
          clipLanguage,
          beatKind,
        })
        if (isLang) toast.dismiss(toastId)
        finishAgentRun(runId)
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Promo clip generation failed'
        if (isLang) toast.error(msg, { id: toastId })
        failAgentRun(runId, msg)
        throw err
      }
    },
    [ensurePromoShotSegment, generatePromoClip, startAgentRun, finishAgentRun, failAgentRun]
  )

  const optimizePromoSourceShot = useCallback(
    async (shot: { sceneIndex: number; beatId: string; policyBlocked?: boolean }) => {
      const activeProjectId = projectRef.current?.id || project?.id || projectId
      if (!activeProjectId) throw new Error('Project must be loaded before optimizing direction.')
      const patch = await requestOptimizedShotDirection({
        projectId: activeProjectId,
        sceneIndex: shot.sceneIndex,
        beatId: shot.beatId,
        policyCompliance: shot.policyBlocked === true,
      })
      const current = scriptRef.current
      const scenes = current?.script?.scenes ?? current?.scenes ?? []
      const scene = scenes[shot.sceneIndex]
      const beat = getSceneBeats(scene).find((entry) => entry.beatId === shot.beatId)
      if (!beat) throw new Error('That shot is no longer in the script.')
      const castForSelection = (characters || []).map(
        (character: { id?: string; name?: string; referenceImage?: string; type?: string }) => ({
          id: character.id,
          name: character.name || '',
          referenceImage: character.referenceImage,
          type: character.type,
        })
      )
      const directed = {
        ...beat,
        actionDescription: patch.actionDescription?.trim() || beat.actionDescription,
        beatDirection: directionFromDirectorPatch(beat.beatDirection, patch, castForSelection),
      }
      const nextScenes = saveDirectorPatchToScenes({
        scenes,
        sceneIdx: shot.sceneIndex,
        beatId: shot.beatId,
        patch,
        referenceSelection: boundBeatReferenceSelection({
          scene,
          beat,
          directedBeat: directed,
          sceneIdx: shot.sceneIndex,
          characters: castForSelection,
          locationReferences: locationReferencesRef.current,
          objectReferences: objectReferencesRef.current,
        }),
        characters: castForSelection,
        objectReferences: objectReferencesRef.current.map((object) => ({
          id: object.id,
          name: object.name,
        })),
        promptComposition: {
          artStyleAnchor: lockedArtStyle,
          lookbook: projectLookbook,
        },
      })
      const nextScript = current?.script
        ? { ...current, script: { ...current.script, scenes: nextScenes } }
        : { ...current, scenes: nextScenes }
      await handleScriptChange(nextScript)
    },
    [project?.id, projectId, characters, handleScriptChange, lockedArtStyle, projectLookbook]
  )

  const focusStudioShot = useCallback(
    (request: DirectShotRequest) => {
      const target = resolveDirectShotTarget(scriptRef.current?.script?.scenes || [], request)
      if (!target) {
        toast.error('That shot is no longer in the script.')
        return
      }
      setPromoStudioOpen(false)
      setProductionViewWithUrl('studio')
      setSelectedSceneIndex(target.sceneIndex)
      setPendingDirectShot(target)
    },
    [setProductionViewWithUrl]
  )

  const ensurePromoContinuityRef = useRef<
    (beatPlan: Array<{ sceneIndex: number; beatId: string }>) => Promise<void>
  >(async () => {
    throw new Error('Continuity Agent is not ready')
  })

  const handleRunContinuityAgent = useCallback(
    async ({ beatPlan }: { beatPlan: Array<{ sceneIndex: number; beatId: string }> }) => {
      const activeProjectId = projectRef.current?.id || project?.id || projectId
      if (!activeProjectId) throw new Error('Project must be loaded before Continuity Agent runs.')
      const runId = `continuity-agent-${activeProjectId}`
      startAgentRun({
        id: runId,
        title: 'Continuity Agent',
        subtitle: 'Drawing wardrobe, location, and prop plates for the promo shots',
        items: [{ key: 'continuity', label: 'Continuity', status: 'running' }],
      })
      try {
        await ensurePromoContinuityRef.current(beatPlan)
        setAgentRunItem(runId, 'continuity', { status: 'done' })
        finishAgentRun(runId, {
          subtitle: 'Continuity plates are ready',
          tone: 'success',
        })
        toast.success('Continuity Agent finished')
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Continuity Agent failed'
        setAgentRunItem(runId, 'continuity', { status: 'error', error: message })
        failAgentRun(runId, message)
        throw error
      }
    },
    [project?.id, projectId]
  )

  const handleRunPromoAgent = useCallback(
    async ({
      promoId,
      beatPlan,
      targetDurationSec,
      language,
      aspectRatio,
      audienceDefinition,
    }: PromoAgentRunRequest) => {
      const activeProjectId = projectRef.current?.id || project?.id || projectId
      if (!activeProjectId) throw new Error('Project must be loaded before Promo Agent runs.')
      const runId = `promo-agent-${activeProjectId}`
      const promoLanguage = language || 'en'
      const frame = aspectRatio === '9:16' ? '9:16' : '16:9'
      const languageClips = new Set<string>()
      const beatKinds = new Map<string, string | undefined>()
      const scriptScenes = scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []
      const resolvedPromoSceneIdx = findPromoSceneIndex(scriptScenes, promoId)
      const resolvedPromoScene =
        resolvedPromoSceneIdx >= 0
          ? (scriptScenes[resolvedPromoSceneIdx] as Record<string, unknown>)
          : undefined
      const resolvedPromoSceneId =
        String(resolvedPromoScene?.id || resolvedPromoScene?.sceneId || promoId || '').trim() ||
        undefined
      const shots = beatPlan.map((beat) => {
        const isCustomBeat = beat.isCustomPromoShot === true || beat.sceneIndex < 0
        const effectiveSceneIndex =
          isCustomBeat && resolvedPromoSceneIdx >= 0 ? resolvedPromoSceneIdx : beat.sceneIndex
        const effectiveSceneId =
          isCustomBeat && resolvedPromoSceneId ? resolvedPromoSceneId : beat.sceneId
        const effectiveBeat: PromoTrailerBeatPlan = {
          ...beat,
          sceneIndex: effectiveSceneIndex,
          sceneId: effectiveSceneId,
        }
        const localizedBeat = { ...effectiveBeat, ...readPromoShotLocalization(scriptScenes, effectiveBeat) }
        const media = resolvePromoBeatMedia(
          localizedBeat,
          sceneProductionStateRef.current as Record<string, unknown>
        )
        const playback = resolvePromoPlayback(
          localizedBeat,
          sceneProductionStateRef.current as Record<string, unknown>,
          promoLanguage
        )
        const decision = promoAgentShotNeedsGeneration({
          ...readPromoShotLocalization(scriptScenes, effectiveBeat),
          language: promoLanguage,
          hasMasterClip: media.hasClip,
          hasLanguageClip: playback.hasLanguageClip,
        })
        const key = `clip:${beat.sceneIndex}:${beat.beatId}`
        if (decision.localized) languageClips.add(key)
        beatKinds.set(key, beat.beatKind)
        const sourceScene = effectiveSceneIndex >= 0 ? scriptScenes[effectiveSceneIndex] : undefined
        const sourceBeat = getSceneBeats(sourceScene).find((entry) => entry.beatId === beat.beatId)
        const optimizeDirection =
          decision.generate &&
          effectiveSceneIndex >= 0 &&
          (media.policyBlocked === true || !isOptimizedShotDirection(sourceBeat?.beatDirection))
        return {
          key,
          sceneId: effectiveSceneId,
          beatId: beat.beatId,
          sceneIndex: effectiveSceneIndex,
          label: beat.label || (isCustomBeat ? 'Original Promo Shot' : `Scene ${beat.sceneIndex + 1}`),
          durationSec: beat.durationSec ?? Math.max(0, beat.endSec - beat.startSec),
          frameUrl: media.thumbnailUrl || playback.thumbnailUrl || beat.frameUrl,
          hasClip: !decision.generate,
          segmentId: media.segmentId || playback.segmentId,
          optimizeDirection,
          policyBlocked: media.policyBlocked === true,
        }
      })

      const postPromo = async (action: 'upsert' | 'narration' | 'music') => {
        const res = await fetch('/api/publish/promo/scene', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: activeProjectId,
            action,
            ...(promoId ? { promoId } : {}),
            targetDurationSec,
            language: promoLanguage,
            aspect: frame,
            ...(audienceDefinition?.description?.trim() ? { audienceDefinition } : {}),
            ...(action === 'upsert' ? { beatPlan } : {}),
            ...(action === 'music'
              ? {}
              : {
                  sceneProductionState: slimPromoProductionStateForRequest(
                    sceneProductionStateRef.current
                  ),
                }),
          }),
        })
        const data = parsePromoSceneResponse(
          res.status,
          await res.text(),
          `Promo ${action} failed`
        )
        handlePromoServerPersisted({
          scenes: data.scenes,
          promoScene: data.promoScene,
          promoProductionSeed: data.promoProductionSeed,
          createNew: Boolean(data.createNew),
          publishing: data.publishing,
          scriptUpdatedAt: data.scriptUpdatedAt,
        })
      }

      startAgentRun({
        id: runId,
        title: 'Promo Agent',
        subtitle: 'Drawing continuity plates, then the trailer shots, narration, and music',
        items: [
          { key: 'continuity', label: 'Continuity', status: 'pending' as const },
          ...shots.map((shot) => ({
            key: shot.key,
            label: shot.sceneIndex >= 0 && shot.sceneIndex !== resolvedPromoSceneIdx
              ? `S${shot.sceneIndex + 1} · ${shot.label}`
              : `Promo · ${shot.label}`,
            status: (shot.hasClip ? 'done' : 'pending') as 'done' | 'pending',
          })),
          { key: 'narration', label: 'Narration', status: 'pending' as const },
          { key: 'music', label: 'Music', status: 'pending' as const },
        ],
      })

      try {
        const { failed } = await runPromoAgent(shots, {
          upsertScene: () => postPromo('upsert'),
          ensureSegment: (shot) =>
            ensurePromoShotSegment(shot.sceneId, shot.beatId, shot.durationSec),
          optimizeDirection: (shot) =>
            optimizePromoSourceShot({
              sceneIndex: shot.sceneIndex,
              beatId: shot.beatId,
              policyBlocked: shot.policyBlocked,
            }),
          ensureContinuity: () => {
            const liveScenes = scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []
            const promoIdxNow = findPromoSceneIndex(liveScenes, promoId)
            const targets = beatPlan
              .map((beat) => ({
                sceneIndex:
                  (beat.isCustomPromoShot === true || beat.sceneIndex < 0) && promoIdxNow >= 0
                    ? promoIdxNow
                    : beat.sceneIndex,
                beatId: beat.beatId,
              }))
              .filter((t) => t.sceneIndex >= 0)
            if (targets.length === 0) return Promise.resolve()
            return ensurePromoContinuityRef.current(targets)
          },
          generateClip: (shot, _method, segmentId) =>
            generatePromoClip({
              sceneId: shot.sceneId,
              beatId: shot.beatId,
              sceneIndex: shot.sceneIndex,
              segmentId,
              frameUrl: shot.frameUrl,
              durationSec: shot.durationSec,
              aspectRatio: frame,
              beatKind: beatKinds.get(shot.key),
              clipLanguage: languageClips.has(shot.key) ? promoLanguage : undefined,
            }),
          generateNarration: () => postPromo('narration'),
          generateMusic: () => postPromo('music'),
          onStatus: (key, status, error) => {
            setAgentRunItem(runId, key, { status, error })
          },
        })
        finishAgentRun(runId, {
          subtitle:
            failed > 0
              ? `Finished with ${failed} issue${failed === 1 ? '' : 's'}`
              : 'Promo shots, narration, and music are ready',
          tone: failed > 0 ? 'warning' : 'success',
        })
        if (failed > 0) {
          toast.error(`Promo Agent finished with ${failed} issue${failed === 1 ? '' : 's'}`)
        } else {
          toast.success('Promo Agent finished')
        }
      } catch (error) {
        failAgentRun(runId, error instanceof Error ? error.message : 'Promo Agent failed')
        throw error
      }
    },
    [
      project?.id,
      projectId,
      ensurePromoShotSegment,
      generatePromoClip,
      optimizePromoSourceShot,
      handlePromoServerPersisted,
    ]
  )

  const handleSegmentUpload = useCallback(
    async (sceneId: string, segmentId: string, file: File) => {
      // Show uploading state immediately
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        const segments = current.segments.map((segment) =>
          segment.segmentId === segmentId
            ? { ...segment, status: 'GENERATING' as const }
            : segment
        )
        return { ...current, segments }
      })

      try {
        // Use client-side upload to bypass serverless function size limit (4.5MB)
        // This uploads directly to Vercel Blob from the browser
        const fileExt = file.name.split('.').pop() || 'mp4'
        const blob = await upload(
          `segments/${segmentId}/video-${Date.now()}.${fileExt}`,
          file,
          {
            access: 'public',
            handleUploadUrl: '/api/segments/upload-video-url',
          }
        )

        const assetUrl = blob.url
        console.log('[Segment Upload] Success via client upload:', assetUrl, 'Size:', Math.round(file.size / 1024 / 1024), 'MB')

        // Extract actual video duration for uploaded videos
        let actualVideoDuration: number | undefined
        if (file.type.startsWith('video')) {
          try {
            actualVideoDuration = await new Promise<number>((resolve, reject) => {
              const video = document.createElement('video')
              video.preload = 'metadata'
              video.onloadedmetadata = () => {
                const duration = video.duration
                URL.revokeObjectURL(video.src)
                if (isFinite(duration) && duration > 0) {
                  console.log('[Segment Upload] Extracted video duration:', duration, 'seconds')
                  resolve(duration)
                } else {
                  reject(new Error('Invalid duration'))
                }
              }
              video.onerror = () => {
                URL.revokeObjectURL(video.src)
                reject(new Error('Failed to load video metadata'))
              }
              // Create object URL from file for duration extraction
              video.src = URL.createObjectURL(file)
            })
          } catch (err) {
            console.warn('[Segment Upload] Could not extract video duration, using segment bounds:', err)
          }
        }

        // Update segment with uploaded asset AND actual duration
        let nextProduction: SceneProductionData | undefined
        applySceneProductionUpdate(sceneId, (current) => {
          if (!current) return current
          
          // Find the current segment to get its startTime
          const currentSegment = current.segments.find(s => s.segmentId === segmentId)
          const startTime = currentSegment?.startTime || 0
          
          // Calculate new endTime based on actual video duration (if available)
          const newEndTime = actualVideoDuration 
            ? startTime + actualVideoDuration 
            : currentSegment?.endTime || startTime + 8
          
          // Find the index of this segment to update subsequent segments
          const segmentIndex = current.segments.findIndex(s => s.segmentId === segmentId)
          
          const segments = current.segments.map((segment, idx) => {
            if (segment.segmentId === segmentId) {
              const takeId = `${segmentId}-take-${Date.now()}`
              return {
                ...segment,
                status: 'COMPLETE' as const,
                assetType: file.type.startsWith('image') ? 'image' : 'video',
                activeAssetUrl: assetUrl,
                isStale: false,
                endTime: newEndTime,
                actualVideoDuration: actualVideoDuration,
                isUserUpload: true,
                takes: appendSegmentTake(segment.takes, {
                  id: takeId,
                  createdAt: new Date().toISOString(),
                  assetUrl: assetUrl,
                  thumbnailUrl: file.type.startsWith('image')
                    ? assetUrl
                    : segment.activeAssetUrl || undefined,
                  status: 'COMPLETE' as const,
                  notes: `User upload${actualVideoDuration ? ` (${actualVideoDuration.toFixed(1)}s)` : ''}`,
                }),
                currentTakeId: takeId,
                currentTakeSelectedAt: new Date().toISOString(),
              }
            }
            // Shift subsequent segments if this upload changed the timeline
            if (idx > segmentIndex && actualVideoDuration) {
              const durationDiff = newEndTime - (currentSegment?.endTime || startTime + 8)
              if (durationDiff !== 0) {
                return {
                  ...segment,
                  startTime: segment.startTime + durationDiff,
                  endTime: segment.endTime + durationDiff,
                }
              }
            }
            return segment
          })
          nextProduction = { ...current, segments }
          return nextProduction
        })

        if (!nextProduction) {
          throw new Error('Production data unavailable for upload')
        }

        await persistSceneProduction(
          { ...sceneProductionStateRef.current, [sceneId]: nextProduction },
          sceneId
        )

        const { toast } = await import('sonner')
        toast.success(`Uploaded ${file.type.startsWith('image') ? 'image' : 'video'} to shot`)
      } catch (error: any) {
        console.error('[Segment Upload] Error:', error)
        
        // Revert to draft state on error
        applySceneProductionUpdate(sceneId, (current) => {
          if (!current) return current
          const segments = current.segments.map((segment) =>
            segment.segmentId === segmentId
              ? { ...segment, status: 'DRAFT' as const }
              : segment
          )
          return { ...current, segments }
        })

        const { toast } = await import('sonner')
        toast.error(error.message || 'Upload failed')
      }
    },
    [applySceneProductionUpdate, persistSceneProduction, sceneProductionState]
  )
  
  // Handle adding a new segment
  const handleAddSegment = useCallback(
    (sceneId: string, afterSegmentId: string | null, duration: number) => {
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        
        const segments = [...current.segments]
        const afterIndex = afterSegmentId 
          ? segments.findIndex(s => s.segmentId === afterSegmentId)
          : segments.length - 1
        
        // Calculate start time based on last segment
        const lastSegment = segments[afterIndex]
        const newStartTime = lastSegment ? lastSegment.endTime : 0
        
        // Create new segment
        const newSegmentId = `seg_${sceneId}_${segments.length + 1}_${Date.now()}`
        const newSegment = {
          segmentId: newSegmentId,
          sequenceIndex: segments.length,
          startTime: newStartTime,
          endTime: newStartTime + duration,
          status: 'DRAFT' as const,
          assetType: undefined,
          activeAssetUrl: undefined,
          generatedPrompt: 'New segment - add a prompt',
          userEditedPrompt: '',
          references: {
            sceneImageUrl: lastSegment?.references?.sceneImageUrl,
            thumbnailUrl: undefined,
            startFrameUrl: lastSegment?.references?.endFrameUrl,
            endFrameUrl: undefined,
          },
          takes: [],
        }
        
        segments.push(newSegment)
        
        return { 
          ...current, 
          segments,
          targetSegmentDuration: current.targetSegmentDuration 
        }
      })

      try {
        const { toast } = require('sonner')
        toast.success(`Added new ${duration}s shot`)
      } catch {}
    },
    [applySceneProductionUpdate]
  )
  
  // Handle adding a complete segment with full data (from AddSegmentDialog/AddSegmentTypeDialog)
  // Supports insertPosition: 'start' | 'end' | 'before' | 'after' and insertIndex
  const handleAddFullSegment = useCallback(
    (sceneId: string, newSegment: any) => {
      const insertPosition = newSegment.insertPosition || 'end'
      const insertIndex = newSegment.insertIndex ?? -1
      const duration = (newSegment.endTime || 4) - (newSegment.startTime || 0)
      
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) {
          // Initialize production data if it doesn't exist
          return {
            isSegmented: true,
            segments: [{
              ...newSegment,
              segmentId: newSegment.segmentId || `seg_${sceneId}_1_${Date.now()}`,
              sequenceIndex: 0,
              startTime: 0,
              endTime: duration,
            }],
            targetSegmentDuration: duration,
          }
        }
        
        const segments = [...current.segments]
        
        // Determine insertion index based on position
        let targetIndex: number
        switch (insertPosition) {
          case 'start':
            targetIndex = 0
            break
          case 'before':
            targetIndex = insertIndex >= 0 ? insertIndex : 0
            break
          case 'after':
            targetIndex = insertIndex >= 0 ? insertIndex + 1 : segments.length
            break
          case 'end':
          default:
            targetIndex = segments.length
            break
        }
        
        // Create the segment to add (without timing - will be recalculated)
        const segmentToAdd = {
          ...newSegment,
          segmentId: newSegment.segmentId || `seg_${sceneId}_${segments.length + 1}_${Date.now()}`,
          status: newSegment.status || 'DRAFT',
        }
        
        // Insert at the target position
        segments.splice(targetIndex, 0, segmentToAdd)
        
        // Recalculate all times and indices after insertion
        let currentTime = 0
        const updatedSegments = segments.map((segment, idx) => {
          const segDuration = (segment.endTime || 4) - (segment.startTime || 0)
          const updated = {
            ...segment,
            sequenceIndex: idx,
            startTime: currentTime,
            endTime: currentTime + segDuration,
          }
          currentTime += segDuration
          return updated
        })
        
        return { 
          ...current, 
          isSegmented: true,
          segments: updatedSegments,
        }
      })

      try {
        const { toast } = require('sonner')
        const purposeLabel = newSegment.segmentPurpose ? ` ${newSegment.segmentPurpose}` : ''
        toast.success(`Added ${duration.toFixed(1)}s${purposeLabel} shot`)
      } catch {}
    },
    [applySceneProductionUpdate]
  )
  
  // Handle adding establishing shot segment(s) at the beginning of the scene
  // Supports: single-shot, beat-matched (AI splits narration), and legacy modes
  const handleAddEstablishingShot = useCallback(
    async (sceneId: string, type: 'single-shot' | 'beat-matched' | 'scale-switch' | 'living-painting' | 'b-roll-cutaway') => {
      // Find the scene to get image and heading for the establishing shot
      const scenes = script?.script?.scenes || []
      const scene = scenes.find((s: any) => (s.id || `scene-${scenes.indexOf(s)}`) === sceneId)
      if (!scene) {
        toast.error('Scene not found')
        return
      }
      
      const sceneImageUrl = scene.imageUrl || ''
      const heading = typeof scene.heading === 'string' ? scene.heading : scene.heading?.text || 'Unknown Location'
      const narrationText = scene.narration || scene.action || ''
      const narrationDuration = scene.narrationAudio?.en?.duration || scene.narrationDuration || 0
      const sceneDescription = scene.description || scene.action || ''
      
      // For beat-matched mode, use AI to analyze narration
      if (type === 'beat-matched' && narrationText) {
        toast.info('Analyzing narration for visual shots...')
        
        try {
          // Get character descriptions for reference
          const characterDescriptions: Record<string, string> = {}
          if (script?.script?.characters) {
            for (const char of script.script.characters) {
              if (char.name && char.visualDescription) {
                characterDescriptions[char.name] = char.visualDescription
              }
            }
          }
          
          const response = await fetch('/api/vision/analyze-narration-beats', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              narrationText,
              sceneHeading: heading,
              sceneDescription,
              sceneImageUrl,
              estimatedDuration: narrationDuration > 0 ? narrationDuration : undefined,
              mode: 'beat-matched',
              characterDescriptions,
            }),
          })
          
          if (!response.ok) {
            throw new Error('Failed to analyze narration')
          }
          
          const { analysis } = await response.json()
          
          // Create segments for each beat
          applySceneProductionUpdate(sceneId, (current) => {
            if (!current) return current
            
            if (current.segments.some(s => s.isEstablishingShot)) {
              toast.error('Scene already has an establishing shot')
              return current
            }
            
            const totalEstablishingDuration = analysis.narrationDurationEstimate || (analysis.beats.length * 5)
            const durationPerBeat = totalEstablishingDuration / analysis.beats.length
            
            // Create establishing shot segments for each beat
            const establishingSegments = analysis.beats.map((beat: any, idx: number) => {
              const startTime = idx * durationPerBeat
              const endTime = (idx + 1) * durationPerBeat
              
              return {
                segmentId: `seg_${sceneId}_establishing_shot${idx + 1}_${Date.now()}`,
                sequenceIndex: idx,
                startTime,
                endTime,
                status: 'DRAFT' as const,
                assetType: undefined,
                activeAssetUrl: undefined,
                isEstablishingShot: true,
                establishingShotType: 'beat-matched' as const,
                shotNumber: idx + 1,
                generatedPrompt: beat.videoPrompt,
                userEditedPrompt: '',
                cameraMovement: beat.cameraMotion,
                shotType: beat.shotType,
                emotionalBeat: beat.visualFocus,
                references: {
                  sceneImageUrl,
                  thumbnailUrl: sceneImageUrl,
                  startFrameUrl: sceneImageUrl,
                  endFrameUrl: undefined,
                  characterIds: [],
                  sceneRefIds: [],
                  objectRefIds: [],
                },
                takes: [],
              }
            })
            
            // Shift all existing segments forward in time
            const updatedSegments = current.segments.map((segment, idx) => ({
              ...segment,
              sequenceIndex: idx + establishingSegments.length,
              startTime: segment.startTime + totalEstablishingDuration,
              endTime: segment.endTime + totalEstablishingDuration,
            }))
            
            return {
              ...current,
              segments: [...establishingSegments, ...updatedSegments],
            }
          })
          
          toast.success(`Added ${analysis.beats.length} shot-matched establishing shots`)
          return
          
        } catch (error) {
          console.error('Failed to analyze narration shots:', error)
          toast.error('Failed to analyze narration, falling back to single shot')
          // Fall through to single-shot mode
        }
      }
      
      // Single-shot or legacy modes
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        
        // Don't add if already has an establishing shot
        if (current.segments.some(s => s.isEstablishingShot)) {
          toast.error('Scene already has an establishing shot')
          return current
        }
        
        // For single-shot, use narration duration if available, else 5 seconds
        // Cap at Omni Flash max for video generation
        // This is intentional for video - images edited later can have longer durations
        const establishingDuration = type === 'single-shot' && narrationDuration > 0 
          ? Math.min(narrationDuration, MAX_VEO_VIDEO_CLIP_SECONDS)
          : 5
        
        // Generate appropriate prompt based on type
        let generatedPrompt: string
        if (type === 'single-shot') {
          generatedPrompt = `Cinematic establishing shot of ${heading}. ${sceneDescription ? sceneDescription.substring(0, 100) + '. ' : ''}Slow, ambient camera motion revealing the environment. Atmospheric lighting, film grain. The camera slowly pushes in, capturing the mood and atmosphere of the scene.`
        } else {
          // Legacy prompts for backwards compatibility
          generatedPrompt = `Establishing shot of ${heading}. Camera ${
            type === 'scale-switch' ? 'slowly zooms out to reveal the full scene' 
            : type === 'living-painting' ? 'holds steady with subtle ambient motion' 
            : 'captures ambient details and atmosphere'
          }.`
        }
        
        const establishingSegmentId = `seg_${sceneId}_establishing_${Date.now()}`
        const establishingSegment = {
          segmentId: establishingSegmentId,
          sequenceIndex: 0,
          startTime: 0,
          endTime: establishingDuration,
          status: 'DRAFT' as const,
          assetType: undefined,
          activeAssetUrl: undefined,
          isEstablishingShot: true,
          establishingShotType: type,
          generatedPrompt,
          userEditedPrompt: '',
          cameraMovement: type === 'single-shot' ? 'slow-dolly-in' : undefined,
          references: {
            sceneImageUrl,
            thumbnailUrl: sceneImageUrl,
            startFrameUrl: sceneImageUrl,
            endFrameUrl: undefined,
            characterIds: [],
            sceneRefIds: [],
            objectRefIds: [],
          },
          takes: [],
        }
        
        // Shift all existing segments forward in time
        const updatedSegments = current.segments.map((segment, idx) => ({
          ...segment,
          sequenceIndex: idx + 1,
          startTime: segment.startTime + establishingDuration,
          endTime: segment.endTime + establishingDuration,
        }))
        
        return {
          ...current,
          segments: [establishingSegment, ...updatedSegments],
        }
      })
      
      toast.success(`Added ${type.replace('-', ' ')} establishing shot`)
    },
    [applySceneProductionUpdate, script?.script?.scenes, script?.script?.characters]
  )
  
  // Handle changing the establishing shot style/type
  const handleEstablishingShotStyleChange = useCallback(
    (sceneId: string, segmentId: string, style: 'single-shot' | 'beat-matched' | 'scale-switch' | 'living-painting' | 'b-roll-cutaway') => {
      // Find the scene to get heading for updated prompt
      const scenes = script?.script?.scenes || []
      const scene = scenes.find((s: any) => (s.id || `scene-${scenes.indexOf(s)}`) === sceneId)
      const heading = scene ? (typeof scene.heading === 'string' ? scene.heading : scene.heading?.text || 'Unknown Location') : 'Unknown Location'
      const sceneDescription = scene?.description || scene?.action || ''
      
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        
        const segments = current.segments.map((segment) => {
          if (segment.segmentId === segmentId && segment.isEstablishingShot) {
            // Generate new prompt based on style
            const stylePrompts: Record<string, string> = {
              'single-shot': `Cinematic establishing shot of ${heading}. ${sceneDescription ? sceneDescription.substring(0, 100) + '. ' : ''}Slow, ambient camera motion revealing the environment. Atmospheric lighting, film grain. The camera slowly pushes in, capturing the mood and atmosphere of the scene.`,
              'beat-matched': segment.generatedPrompt || `Establishing shot of ${heading}. Atmospheric, cinematic reveal.`,
              'scale-switch': `Establishing shot of ${heading}. Camera slowly zooms out to reveal the full scene, transitioning from detail to wide shot.`,
              'living-painting': `Establishing shot of ${heading}. Camera holds steady with subtle ambient motion - gentle wind, drifting clouds, or environmental details adding life to the frame.`,
              'b-roll-cutaway': `Establishing shot of ${heading}. Camera captures ambient details and atmosphere - environmental textures, lighting changes, or contextual elements that set the mood.`,
            }
            
            return {
              ...segment,
              establishingShotType: style,
              generatedPrompt: stylePrompts[style] || stylePrompts['single-shot'],
              // Clear user edited prompt so they see the new generated one
              userEditedPrompt: '',
              // Mark as draft since prompt changed
              status: 'DRAFT' as const,
            }
          }
          return segment
        })
        
        return { ...current, segments }
      })
      
      toast.success(`Changed establishing shot style to ${style.replace('-', ' ')}`)
    },
    [applySceneProductionUpdate, script?.script?.scenes]
  )

  // Handle selecting a take as the active asset for a segment
  const handleSelectTake = useCallback(
    (sceneId: string, segmentId: string, takeId: string, takeAssetUrl: string) => {
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        
        const segments = current.segments.map((segment) => {
          if (segment.segmentId === segmentId) {
            // Find the take to get its thumbnail
            const selectedTake = segment.takes?.find(t => t.id === takeId)
            
            return {
              ...segment,
              activeAssetUrl: takeAssetUrl,
              currentTakeId: takeId,
              currentTakeSelectedAt: new Date().toISOString(),
              isStale: false,
              thumbnailUrl: selectedTake?.thumbnailUrl || segment.thumbnailUrl,
            }
          }
          return segment
        })
        
        return { ...current, segments }
      })
    },
    [applySceneProductionUpdate]
  )
  
  // Handle deleting a take from a segment
  const handleDeleteTake = useCallback(
    (sceneId: string, segmentId: string, takeId: string) => {
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        
        const segments = current.segments.map((segment) => {
          if (segment.segmentId === segmentId) {
            const updatedTakes = (segment.takes || []).filter(t => t.id !== takeId)
            const nextCurrent =
              segment.currentTakeId === takeId
                ? updatedTakes.find((t) => t.status === 'COMPLETE' || t.assetUrl === segment.activeAssetUrl)?.id
                : segment.currentTakeId
            return {
              ...segment,
              takes: updatedTakes,
              currentTakeId: nextCurrent,
            }
          }
          return segment
        })
        
        return { ...current, segments }
      })
    },
    [applySceneProductionUpdate]
  )
  
  // Handle deleting a segment
  const handleDeleteSegment = useCallback(
    (sceneId: string, segmentId: string) => {
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        
        const segments = current.segments.filter(s => s.segmentId !== segmentId)
        
        // Recalculate times and indices
        let currentTime = 0
        const updatedSegments = segments.map((segment, idx) => {
          const duration = segment.endTime - segment.startTime
          const updated = {
            ...segment,
            sequenceIndex: idx,
            startTime: currentTime,
            endTime: currentTime + duration,
          }
          currentTime += duration
          return updated
        })
        
        return { ...current, segments: updatedSegments }
      })
    },
    [applySceneProductionUpdate]
  )
  
  // Handle segment resize/move (visual clip changes)
  const handleSegmentResize = useCallback(
    (sceneId: string, segmentId: string, changes: { startTime?: number; duration?: number }) => {
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        
        const segmentIndex = current.segments.findIndex(s => s.segmentId === segmentId)
        if (segmentIndex === -1) return current
        
        const segment = current.segments[segmentIndex]
        const originalDuration = segment.endTime - segment.startTime
        
        // Calculate new values - enforce minimum 0.5s for all
        let newStartTime = changes.startTime ?? segment.startTime
        let newDuration = changes.duration ?? originalDuration
        
        // Enforce maximum clip duration ONLY for video assets (Omni Flash limit)
        // Image-based keyframes have no upper duration limit
        const isVideoAsset = segment.assetType === 'video'
        newDuration = isVideoAsset 
          ? Math.min(MAX_VEO_VIDEO_CLIP_SECONDS, Math.max(0.5, newDuration))
          : Math.max(0.5, newDuration)
        
        // Ensure start time is not negative and doesn't overlap with previous segment
        if (segmentIndex > 0) {
          const prevSegment = current.segments[segmentIndex - 1]
          newStartTime = Math.max(prevSegment.endTime, newStartTime)
        } else {
          newStartTime = Math.max(0, newStartTime)
        }
        
        const newEndTime = newStartTime + newDuration
        
        // Update the segment and cascade timing changes to subsequent segments
        let currentTime = 0
        const updatedSegments = current.segments.map((seg, idx) => {
          if (idx < segmentIndex) {
            currentTime = seg.endTime
            return seg
          } else if (idx === segmentIndex) {
            currentTime = newEndTime
            return {
              ...seg,
              startTime: newStartTime,
              endTime: newEndTime,
            }
          } else {
            // Cascade: subsequent segments shift based on new position
            const segDuration = seg.endTime - seg.startTime
            const updated = {
              ...seg,
              startTime: currentTime,
              endTime: currentTime + segDuration,
            }
            currentTime += segDuration
            return updated
          }
        })
        
        return { ...current, segments: updatedSegments }
      })
    },
    [applySceneProductionUpdate]
  )
  
  // Handle intelligent auto-alignment of keyframes to audio
  // This also adjusts segment count to match audio duration requirements
  const handleApplyIntelligentAlignment = useCallback(
    async (sceneId: string, language: string = 'en') => {
      // Get the scene to access its audio tracks
      const sceneIndex = scenes.findIndex((s, i) => getSceneProductionKey(s, i) === sceneId)
      if (sceneIndex === -1) return
      
      const scene = scenes[sceneIndex]
      // Dynamic import to avoid TDZ scope-hoisting issues
      const { determineBaselineLanguage, buildAudioTracksWithBaselineTiming } = await import('@/components/vision/scene-production/audioTrackBuilder')
      // Use baseline timing to ensure consistent positions across languages
      const baselineLanguage = determineBaselineLanguage(scene)
      const audioTracks = buildAudioTracksWithBaselineTiming(scene, language, baselineLanguage)
      
      // Calculate total audio duration from narration + dialogue
      let totalAudioDuration = 0
      
      // Get narration/voiceover duration
      const narrationDuration = audioTracks.voiceover?.duration || 0
      totalAudioDuration = Math.max(totalAudioDuration, narrationDuration)
      
      // Get dialogue end time (last dialogue clip end)
      if (audioTracks.dialogue && audioTracks.dialogue.length > 0) {
        const lastDialogue = audioTracks.dialogue.reduce((latest, clip) => {
          const clipEnd = clip.startTime + clip.duration
          return clipEnd > latest ? clipEnd : latest
        }, 0)
        totalAudioDuration = Math.max(totalAudioDuration, lastDialogue)
      }
      
      // Calculate minimum segments required (max 8s per video segment)
      const MAX_SEGMENT_SECONDS = 12
      const minimumSegmentsRequired = Math.max(1, Math.ceil(totalAudioDuration / MAX_SEGMENT_SECONDS))
      
      console.log(`[Auto-Align] Audio duration: ${totalAudioDuration.toFixed(1)}s, minimum segments: ${minimumSegmentsRequired}`)
      
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current) return current
        
        let segments = [...current.segments]
        
        // If we need more segments, add them
        if (segments.length < minimumSegmentsRequired) {
          const segmentsToAdd = minimumSegmentsRequired - segments.length
          console.log(`[Auto-Align] Adding ${segmentsToAdd} segments to cover audio duration`)
          
          // Get the last segment's end time as starting point
          const lastSegment = segments[segments.length - 1]
          let nextStartTime = lastSegment ? lastSegment.endTime : 0
          
          // Calculate duration for new segments (split remaining time evenly)
          const remainingDuration = totalAudioDuration - nextStartTime
          const newSegmentDuration = Math.min(MAX_SEGMENT_SECONDS, remainingDuration / segmentsToAdd)
          
          for (let i = 0; i < segmentsToAdd; i++) {
            const newSegmentId = `segment-${Date.now()}-${segments.length + i}`
            const duration = Math.min(newSegmentDuration, MAX_SEGMENT_SECONDS)
            
            segments.push({
              segmentId: newSegmentId,
              sceneId: current.sceneId,
              sequenceIndex: segments.length,
              startTime: nextStartTime,
              endTime: nextStartTime + duration,
              status: 'DRAFT' as const,
              assetType: null,
              activeAssetUrl: null,
              references: {},
            })
            
            nextStartTime += duration
          }
          
          toast.success(`Added ${segmentsToAdd} shot${segmentsToAdd > 1 ? 's' : ''} to cover ${totalAudioDuration.toFixed(1)}s of audio`)
        }
        
        // Redistribute segment timing to cover audio duration evenly
        if (segments.length > 0 && totalAudioDuration > 0) {
          const segmentDuration = totalAudioDuration / segments.length
          segments = segments.map((seg, idx) => ({
            ...seg,
            sequenceIndex: idx,
            startTime: idx * segmentDuration,
            endTime: (idx + 1) * segmentDuration,
          }))
        }
        
        // Apply intelligent anchor defaults to segments
        const alignedSegments = applyIntelligentDefaults(segments, audioTracks)
        
        console.log('[Auto-Align] Applied intelligent alignment to', alignedSegments.length, 'keyframes')
        
        return { ...current, segments: alignedSegments }
      })
    },
    [applySceneProductionUpdate, scenes]
  )
  
  // Handle audio clip changes (start time, duration) with persistence
  const handleAudioClipChange = useCallback(
    (sceneIdOrIndex: string | number, trackType: string, clipId: string, changes: { startTime?: number; duration?: number }) => {
      const sceneIndex =
        typeof sceneIdOrIndex === 'number' && sceneIdOrIndex >= 0
          ? sceneIdOrIndex
          : scenes.findIndex((s, i) => getSceneProductionKey(s as Scene, i) === String(sceneIdOrIndex))

      if (sceneIndex < 0) {
        console.error('[Audio Clip Change] Scene not found:', sceneIdOrIndex)
        return
      }
      
      // Helper to update a scene with the changes
      const updateScene = (scene: any): any => {
        const updatedScene = { ...scene }
        
        if (trackType === 'voiceover') {
          if (clipId === 'description') {
            if (changes.startTime !== undefined) updatedScene.descriptionStartTime = changes.startTime
            if (changes.duration !== undefined) updatedScene.descriptionDuration = changes.duration
          } else if (clipId === 'narration') {
            if (changes.startTime !== undefined) updatedScene.narrationStartTime = changes.startTime
            if (changes.duration !== undefined) updatedScene.narrationDuration = changes.duration
          }
        } else if (trackType === 'dialogue') {
          const dialogueIdx = parseInt(clipId.replace(/^dialogue-/, ''), 10)
          if (
            !isNaN(dialogueIdx) &&
            updatedScene.dialogueAudio &&
            typeof updatedScene.dialogueAudio === 'object' &&
            !Array.isArray(updatedScene.dialogueAudio)
          ) {
            updatedScene.dialogueAudio = { ...updatedScene.dialogueAudio }
            for (const lang of Object.keys(updatedScene.dialogueAudio)) {
              const arr = updatedScene.dialogueAudio[lang]
              if (!Array.isArray(arr)) continue
              updatedScene.dialogueAudio[lang] = arr.map((d: any, i: number) => {
                const di = typeof d.dialogueIndex === 'number' ? d.dialogueIndex : i
                if (di !== dialogueIdx) return d
                const next = { ...d }
                if (changes.startTime !== undefined) {
                  // Persisted 0 on lines after the first re-triggers stacked-at-zero layout; omit so builder uses slots/sequence.
                  if (changes.startTime === 0 && dialogueIdx > 0) {
                    delete next.startTime
                  } else {
                    next.startTime = changes.startTime
                  }
                }
                if (changes.duration !== undefined) {
                  next.duration = changes.duration
                }
                return next
              })
            }
          }
        } else if (trackType === 'sfx') {
          const sfxIdx = parseInt(clipId.replace('sfx-', ''))
          if (!isNaN(sfxIdx) && updatedScene.sfx?.[sfxIdx]) {
            updatedScene.sfx = updatedScene.sfx.map((s: any, i: number) =>
              i === sfxIdx
                ? { ...s, time: changes.startTime ?? s.time, duration: changes.duration ?? s.duration }
                : s
            )
          }
        } else if (trackType === 'music') {
          if (changes.startTime !== undefined) updatedScene.musicStartTime = changes.startTime
          if (changes.duration !== undefined) updatedScene.musicDuration = changes.duration
        }
        
        return updatedScene
      }
      
      // Update scenes state
      setScenes((prevScenes) => {
        if (sceneIndex >= prevScenes.length) return prevScenes
        return prevScenes.map((scene, idx) => idx === sceneIndex ? updateScene(scene) : scene)
      })
      
      // Update script state separately to trigger ScriptPanel re-render
      setScript((prevScript: any) => {
        if (!prevScript?.script?.scenes) return prevScript
        const updatedScenes = prevScript.script.scenes.map((scene: any, idx: number) => 
          idx === sceneIndex ? updateScene(scene) : scene
        )
        return {
          ...prevScript,
          script: {
            ...prevScript.script,
            scenes: updatedScenes,
          },
        }
      })
      
      // Debounce persistence to database
      if (audioClipPersistDebounceRef.current) {
        clearTimeout(audioClipPersistDebounceRef.current)
      }
      
      if (project?.id) {
        audioClipPersistDebounceRef.current = setTimeout(async () => {
          try {
            // Get current scenes from state for persistence
            const currentScenes = (document as any).__sceneflowScenes || []
            const updatedScenes = currentScenes.map((scene: any, idx: number) => 
              idx === sceneIndex ? updateScene(scene) : scene
            )
            
            const currentMetadata = projectRef.current?.metadata ?? project.metadata ?? {}
            const currentVisionPhase = currentMetadata.visionPhase ?? {}
            
            const nextVisionPhase = {
              ...currentVisionPhase,
              scenes: updatedScenes,
              script: currentVisionPhase.script
                ? {
                    ...currentVisionPhase.script,
                    script: {
                      ...currentVisionPhase.script.script,
                      scenes: updatedScenes,
                    },
                  }
                : currentVisionPhase.script,
            }
            
            await serializedProjectSave(
              visionPhasePut({
                script: currentVisionPhase.script
                  ? {
                      ...currentVisionPhase.script,
                      script: {
                        ...currentVisionPhase.script.script,
                        scenes: updatedScenes,
                      },
                    }
                  : { script: { scenes: updatedScenes } },
                ...(currentVisionPhase.scriptUpdatedAt
                  ? { scriptUpdatedAt: currentVisionPhase.scriptUpdatedAt }
                  : {}),
              }),
              'handleAudioClipChange',
              { refreshLiveScript: true, mintScriptUpdatedAt: false }
            )
            
            console.log('[Audio Clip Change] Persisted to database', { sceneIndex, trackType, clipId, changes })
          } catch (error) {
            console.error('[Audio Clip Change] Failed to persist', error)
          }
        }, 500)
      }
      
      console.log('[Audio Clip Change]', { sceneIndex, trackType, clipId, changes })
    },
    [project?.id, project?.metadata, scenes, serializedProjectSave]
  )
  
  // Track stale URLs pending cleanup - used to avoid race conditions with regeneration
  const pendingStaleUrlCleanupRef = useRef<Map<string, Set<string>>>(new Map()) // sceneId -> Set<staleUrls>
  const staleCleanupTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  
  // Handle cleanup of stale audio URLs (404 errors) - removes the URL from scene data and persists
  // Uses a ref-based approach to avoid race conditions with audio regeneration
  const handleCleanupStaleAudioUrl = useCallback(
    (sceneId: string, staleUrl: string) => {
      console.log('[Stale Audio Cleanup] Queuing stale URL for cleanup:', staleUrl)
      
      // Add to pending cleanup set
      if (!pendingStaleUrlCleanupRef.current.has(sceneId)) {
        pendingStaleUrlCleanupRef.current.set(sceneId, new Set())
      }
      pendingStaleUrlCleanupRef.current.get(sceneId)!.add(staleUrl)
      
      // Debounce the actual cleanup to batch multiple stale URL removals
      // and allow time for regeneration to complete first.
      // Use 2-second delay (reduced from 10s) for faster cleanup while still batching.
      if (staleCleanupTimeoutRef.current) {
        clearTimeout(staleCleanupTimeoutRef.current)
      }
      
      staleCleanupTimeoutRef.current = setTimeout(() => {
        const urlsToClean = pendingStaleUrlCleanupRef.current
        if (urlsToClean.size === 0) return

        const canonicalScenes = normalizeScenes(scriptRef.current)
        if (canonicalScenes.length === 0) return

        let hasChanges = false
        const updatedScenes = canonicalScenes.map((scene, idx) => {
          const sceneKey = (scene as any).sceneId || (scene as any).id || `scene-${idx}`
          const staleUrlsForScene = urlsToClean.get(sceneKey)
          if (!staleUrlsForScene || staleUrlsForScene.size === 0) return scene

          let nextScene = scene
          for (const staleUrl of staleUrlsForScene) {
            const { cleanedScene, changed } = removeStaleAudioUrlFromScene(nextScene, staleUrl)
            if (changed) {
              nextScene = cleanedScene
              hasChanges = true
            }
          }
          return nextScene
        })

        pendingStaleUrlCleanupRef.current.clear()

        if (!hasChanges) {
          console.log('[Stale Audio Cleanup] No changes needed - URLs may have been regenerated')
          return
        }

        const canonicalScript = scriptRef.current
        const updatedScript = canonicalScript?.script
          ? {
              ...canonicalScript,
              script: { ...canonicalScript.script, scenes: updatedScenes },
            }
          : canonicalScript

        setScenes(updatedScenes)
        if (updatedScript) {
          setScript(updatedScript)
        }

        if (project?.id) {
          setTimeout(async () => {
            try {
              const currentMetadata = projectRef.current?.metadata ?? project.metadata ?? {}
              const currentVisionPhase = currentMetadata.visionPhase ?? {}

              await serializedProjectSave(
                visionPhasePut({
                  script: updatedScript ?? currentVisionPhase.script,
                  ...(currentVisionPhase.scriptUpdatedAt
                    ? { scriptUpdatedAt: currentVisionPhase.scriptUpdatedAt }
                    : {}),
                }),
                'handleCleanupStaleAudioUrl',
                { refreshLiveScript: true, mintScriptUpdatedAt: false }
              )

              console.log('[Stale Audio Cleanup] Persisted cleanup')
            } catch (error) {
              console.error('[Stale Audio Cleanup] Failed to persist', error)
            }
          }, 0)
        }
      }, 2000)
    },
    [project?.id, project?.metadata, serializedProjectSave]
  )
  
  // Revise script state
  const [reviseScriptInstruction, setReviseScriptInstruction] = useState<string>('')
  
  // Scene editor state
    const [editingSceneIndex, setEditingSceneIndex] = useState<number | null>(null)                                                                               
  const [isSceneEditorOpen, setIsSceneEditorOpen] = useState(false)
  const [sceneEditorInitialInstructions, setSceneEditorInitialInstructions] = useState<string>('')
  const [sceneEditorInitialRevisionDepth, setSceneEditorInitialRevisionDepth] = useState<RevisionDepth | undefined>(undefined)
  const [revealPolishSceneIndex, setRevealPolishSceneIndex] = useState<number | null>(null)
  const [recentlyUpdatedSceneIndex, setRecentlyUpdatedSceneIndex] = useState<number | null>(null)
  const recentlyUpdatedSceneClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [focusedSceneIndex, setFocusedSceneIndex] = useState<number | null>(null)
  const focusedSceneClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingAppliedRecIdsRef = useRef<{ sceneIndex: number; recIds: string[] } | null>(null)
  const setSidebarVoiceSelection = useStore((s) => s.setSidebarVoiceSelection)

  useEffect(() => {
    const persisted = loadPersistedAssistantVoice()
    if (persisted) {
      setSidebarVoiceSelection(persisted.voiceId, persisted.voiceName)
    }
    return () => {
      if (focusedSceneClearTimerRef.current) {
        clearTimeout(focusedSceneClearTimerRef.current)
      }
    }
  }, [setSidebarVoiceSelection])

  const handleJumpToSceneFromReview = useCallback((sceneIndex: number) => {
    if (!Number.isFinite(sceneIndex) || sceneIndex < 0) return
    setSelectedSceneIndex(sceneIndex)
    setFocusedSceneIndex(sceneIndex)
    setShowReviewModal(false)
    if (focusedSceneClearTimerRef.current) {
      clearTimeout(focusedSceneClearTimerRef.current)
    }
    focusedSceneClearTimerRef.current = setTimeout(() => {
      setFocusedSceneIndex(null)
      focusedSceneClearTimerRef.current = null
    }, 4000)
  }, [])

  const recIdsMatchingTexts = (
    scene: any,
    texts: string[],
    source: 'audience' | 'polish' | 'all' = 'all'
  ): string[] => {
    const wanted = new Set(texts.map((text) => text.trim().toLowerCase()).filter(Boolean))
    const recs = [
      ...(source !== 'polish' ? scene?.audienceAnalysis?.recommendations || [] : []),
      ...(source !== 'audience' ? scene?.polishAnalysis?.recommendations || [] : []),
    ]
    return recs
      .map((rec: unknown, i: number) => ({
        id: recommendationId(rec, i),
        text: recommendationText(rec).trim().toLowerCase(),
      }))
      .filter((rec: { id: string; text: string }) => rec.text && wanted.has(rec.text))
      .map((rec: { id: string }) => rec.id)
  }

  const pruneAppliedFromAudienceReview = (
    review: any,
    appliedBySceneIndex: ReadonlyArray<{ sceneIndex: number; recIds: string[] }>
  ) => {
    if (!review || !Array.isArray(review.sceneAnalysis) || appliedBySceneIndex.length === 0) {
      return review
    }
    const bySceneNumber = new Map<number, string[]>()
    for (const entry of appliedBySceneIndex) {
      if (!entry.recIds?.length) continue
      const sceneNum = entry.sceneIndex + 1
      const prev = bySceneNumber.get(sceneNum) || []
      bySceneNumber.set(sceneNum, mergeAppliedRecommendationIds(prev, entry.recIds))
    }
    if (bySceneNumber.size === 0) return review
    return {
      ...review,
      sceneAnalysis: review.sceneAnalysis.map((sa: any, idx: number) => {
        const sceneNum =
          typeof sa?.sceneNumber === 'number' && sa.sceneNumber >= 1 ? sa.sceneNumber : idx + 1
        const toRemove = bySceneNumber.get(sceneNum)
        if (!toRemove || toRemove.length === 0) return sa
        const mergedApplied = mergeAppliedRecommendationIds(sa.appliedRecommendationIds, toRemove)
        const nextRecs = Array.isArray(sa.recommendations)
          ? sa.recommendations.filter(
              (rec: unknown, rIdx: number) => !mergedApplied.includes(recommendationId(rec, rIdx))
            )
          : sa.recommendations
        return {
          ...sa,
          recommendations: nextRecs,
          appliedRecommendationIds: mergedApplied,
        }
      }),
    }
  }

  const handleToggleAudienceRecommendation = (sceneIndex: number, recId: string, applied: boolean) => {
    const currentScript = scriptRef.current
    if (!currentScript?.script?.scenes?.[sceneIndex]?.audienceAnalysis) return
    const scenes = [...currentScript.script.scenes]
    const scene = scenes[sceneIndex]
    const current = new Set(scene.audienceAnalysis.appliedRecommendationIds || [])
    if (applied) current.add(recId)
    else current.delete(recId)
    const appliedRecommendationIds = Array.from(current)
    const recommendations = Array.isArray(scene.audienceAnalysis.recommendations)
      ? scene.audienceAnalysis.recommendations.filter(
          (rec: unknown, idx: number) => !appliedRecommendationIds.includes(recommendationId(rec, idx))
        )
      : scene.audienceAnalysis.recommendations
    scenes[sceneIndex] = {
      ...scene,
      audienceAnalysis: {
        ...scene.audienceAnalysis,
        recommendations,
        appliedRecommendationIds,
      },
    }
    const updatedScript = {
      ...currentScript,
      script: { ...currentScript.script, scenes },
    }
    setScript(updatedScript)
    scriptRef.current = updatedScript
    let nextReviews: Record<string, any> | undefined
    if (applied && audienceReview) {
      const nextAudience = pruneAppliedFromAudienceReview(audienceReview, [
        { sceneIndex, recIds: [recId] },
      ])
      setAudienceReview(nextAudience)
      nextReviews = {
        ...(projectRef.current?.metadata?.visionPhase?.reviews || {}),
        audience: nextAudience,
      }
    }
    void saveScenesToDatabase(scenes, undefined, nextReviews)
  }

  const handleTogglePolishRecommendation = (sceneIndex: number, recId: string, applied: boolean) => {
    const currentScript = scriptRef.current
    if (!currentScript?.script?.scenes?.[sceneIndex]?.polishAnalysis) return
    const scenes = [...currentScript.script.scenes]
    const scene = scenes[sceneIndex]
    const current = new Set(scene.polishAnalysis.appliedRecommendationIds || [])
    if (applied) current.add(recId)
    else current.delete(recId)
    const appliedRecommendationIds = Array.from(current)
    const recommendations = Array.isArray(scene.polishAnalysis.recommendations)
      ? scene.polishAnalysis.recommendations.filter(
          (rec: { id?: string }, idx: number) =>
            !appliedRecommendationIds.includes(rec?.id || recommendationId(rec, idx))
        )
      : scene.polishAnalysis.recommendations
    scenes[sceneIndex] = {
      ...scene,
      polishAnalysis: {
        ...scene.polishAnalysis,
        recommendations,
        appliedRecommendationIds,
      },
    }
    const updatedScript = {
      ...currentScript,
      script: { ...currentScript.script, scenes },
    }
    setScript(updatedScript)
    scriptRef.current = updatedScript
    void saveScenesToDatabase(scenes)
  }

  const editorAudienceAnalysis = useMemo(() => {
    if (editingSceneIndex === null || !script?.script?.scenes?.[editingSceneIndex]) {
      return undefined
    }
    const editingScene = script.script.scenes[editingSceneIndex]
    if (editingScene?.audienceAnalysis) {
      return editingScene.audienceAnalysis
    }
    const reviewScene = audienceReview?.sceneAnalysis?.find(
      (sa: { sceneNumber: number }) => sa.sceneNumber === editingSceneIndex + 1
    )
    if (!reviewScene) return undefined
    return {
      score: reviewScene.score,
      pacing: reviewScene.pacing,
      tension: reviewScene.tension,
      characterDevelopment: reviewScene.characterDevelopment,
      visualPotential: reviewScene.visualPotential,
      notes: reviewScene.notes,
      recommendations: reviewScene.recommendations ?? [],
    }
  }, [editingSceneIndex, script?.script?.scenes, audienceReview?.sceneAnalysis])
  
  // Character deletion dialog state
  const [deletionDialogOpen, setDeletionDialogOpen] = useState(false)
  const [deletionCharacter, setDeletionCharacter] = useState<{id: string, name: string} | null>(null)
  const [affectedDialogueCount, setAffectedDialogueCount] = useState(0)
  const [deletionAction, setDeletionAction] = useState<'clear' | 'reassign' | null>(null)
  const [reassignmentCharacterId, setReassignmentCharacterId] = useState<string>('')
  
  // Character merge dialog state
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false)
  const [mergePrimaryCharId, setMergePrimaryCharId] = useState<string>('')
  const [mergeDuplicateCharIds, setMergeDuplicateCharIds] = useState<string[]>([])
  
  // Scene score generation state
  const [generatingScoreFor, setGeneratingScoreFor] = useState<number | null>(null)
  
  // Audio timing resync state
  const [resyncingAudioSceneIndex, setResyncingAudioSceneIndex] = useState<number | null>(null)
  const [approvingStoryboardFor, setApprovingStoryboardFor] = useState<number | null>(null)
  
  // Scene direction generation state
  const [generatingDirectionFor, setGeneratingDirectionFor] = useState<number | null>(null)
  // Track background direction generation to prevent duplicate concurrent calls
  const backgroundDirectionInFlight = useRef<Set<number>>(new Set())
  const [generationProgress, setGenerationProgress] = useState({
    script: { 
      complete: false, 
      progress: 0,
      status: '',
      scenesGenerated: 0,
      totalScenes: 0,
      batch: 0,
      elapsedSeconds: 0,
      estimatedRemainingSeconds: 0
    },
    characters: { complete: false, progress: 0, total: 0 },
    scenes: { complete: false, progress: 0, total: 0 }
  })
  
  // Audio generation state
  const [narrationVoice, setNarrationVoice] = useState<VoiceConfig | null>(null)
  const [descriptionVoice, setDescriptionVoice] = useState<VoiceConfig | null>(null)
  /** Focus ScriptPanel speaker assign control after a failed TTS toast CTA. */
  const [pendingSpeakerAssign, setPendingSpeakerAssign] = useState<{
    sceneIdx: number
    dialogueIndex: number
  } | null>(null)
  const [pendingSceneReferencesIndex, setPendingSceneReferencesIndex] = useState<number | null>(
    null
  )
  const [pendingDirectShot, setPendingDirectShot] = useState<DirectShotTarget | null>(null)
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false)
  
  // Generation lock mechanism to prevent race conditions
  const [generatingAudioLocks, setGeneratingAudioLocks] = useState<Set<string>>(new Set())
  
  // Storyboard Express state — driven by SSE events from /api/vision/express
  const [isExpressRunning, setIsExpressRunning] = useState(false)
  const [expressStatus, setExpressStatus] = useState<ExpressSceneStatusMap>({})
  const [expressBeatFrameOverlay, setExpressBeatFrameOverlay] = useState<{
    visible: boolean
    sceneIndex: number
    sceneNumber: number
    language: string
    items: ExpressBeatFrameItem[]
    phases: Record<ExpressOverlayPhase, ExpressPhaseStatus>
    startedAt: number | null
    finished: boolean
    preflightError?: string
    cancelled?: boolean
    /** Carried so Retry failed re-runs at the quality the user chose. */
    quality: StoryboardQuality
    generationMode: StillGenerationMode
  } | null>(null)
  const expressAbortRef = useRef<AbortController | null>(null)
  const expressRunningRef = useRef(false)

  /**
   * Project-wide Run All Agents run, reported into the dock stack.
   *
   * `expressStatus` above only reaches the Scene Gallery, so a user who
   * navigated away from the gallery mid-run had no way to tell whether it was
   * still going.
   */
  const [expressProjectRun, setExpressProjectRun] = useState<ExpressProjectRunState | null>(
    null
  )

  /**
   * Audio Agent batch, reported from the page instead of the blocking overlay.
   *
   * The run lives inside a scene card; the dock has to outlive that card being
   * scrolled past or collapsed, so the state is held here.
   */
  const [audioAgentRun, setAudioAgentRun] = useState<AudioAgentRunState | null>(null)

  const handleAudioRunReport = useCallback((report: AudioAgentRunReport) => {
    setAudioAgentRun({ ...report, visible: true })
  }, [])

  /**
   * Video Agent batch, owned by the page rather than the Director's Console.
   *
   * The console unmounts when the user closes it, which used to take the only
   * progress readout and the only cancel button with it while the worker pool
   * kept rendering.
   */
  const [videoAgentRun, setVideoAgentRun] = useState<VideoAgentRunState | null>(null)
  const videoAgentCancelRef = useRef<(() => void) | null>(null)

  const handleVideoRunReport = useCallback((report: VideoQueueRunReport) => {
    setVideoAgentRun({ ...report, visible: true })
  }, [])

  const handleVideoRunCancelReady = useCallback((cancel: () => void) => {
    videoAgentCancelRef.current = cancel
  }, [])

  /** Scene-direction batch — one row per scene it was asked to rewrite. */
  const [directionRun, setDirectionRun] = useState<{
    visible: boolean
    items: AgentRunItem[]
    finished: boolean
  } | null>(null)
  /** Scene direction, then shot direction, after a new script is saved. */
  const [inceptionRun, setInceptionRun] = useState<ScriptInceptionRunState | null>(null)
  const inceptionAbortRef = useRef<AbortController | null>(null)
  useEffect(() => () => inceptionAbortRef.current?.abort(), [])

  /**
   * Direct prompt-builder frame. One generate-image call, reported in the dock
   * so the gallery stays editable instead of sitting behind the freeze overlay.
   */
  const [directFrameRun, setDirectFrameRun] = useState<DirectFrameRunState | null>(null)

  /**
   * Project animatic stitch. One long poll with no per-item progress, so it
   * reports as a single line rather than a row list — but it reports, instead
   * of being a toast the user scrolls past and then cannot check on.
   */
  const [animaticRun, setAnimaticRun] = useState<{
    visible: boolean
    tone: AgentRunTone
    message: string
    meta?: string
  } | null>(null)

  // Share functionality state
  const [isSharing, setIsSharing] = useState(false)
  const [shareUrl, setShareUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  
  // Image quality setting
  const [imageQuality, setImageQuality] = useState<'max' | 'auto'>('auto')
  const [ttsProvider, setTtsProvider] = useState<'google' | 'elevenlabs'>('elevenlabs')
  
  // BYOK Settings
  const [showBYOKSettings, setShowBYOKSettings] = useState(false)
  const [byokSettings, setBYOKSettings] = useState<BYOKSettings>({
    imageProvider: 'google',
    imageModel: GEMINI_IMAGE_MODELS.flash,
    audioProvider: 'elevenlabs',
    audioModel: 'eleven_multilingual_v2',
    videoProvider: 'runway',
    videoModel: 'gen3-alpha'
  })
  
  // Batch image generation state
  const [isGeneratingAllImages, setIsGeneratingAllImages] = useState(false)

  // Single keyframe generation state (inline indicators; progress reports in the dock)
  const [isGeneratingKeyframe, setIsGeneratingKeyframe] = useState(false)
  const [generatingKeyframeSceneNumber, setGeneratingKeyframeSceneNumber] = useState<number | null>(null)
  
  // Batch generation state — when true, per-scene frame docks are skipped because
  // handleGenerateAllImages reports the whole batch into the dock stack.
  const batchGeneratingRef = useRef(false)

  const [preVisDirectDialog, setPreVisDirectDialog] = useState<{
    sceneIdx: number
    slot: StoryboardFrameSlot
  } | null>(null)
  const [preVisDirectorDialog, setPreVisDirectorDialog] = useState<{
    sceneIdx: number
    slot: StoryboardFrameSlot
  } | null>(null)
  
  // Scene reference generation state (for Reference Library Scene tab)
  const [generatingSceneReferenceIndex, setGeneratingSceneReferenceIndex] = useState<number | null>(null)
  const [isExpressGeneratingReferences, setIsExpressGeneratingReferences] = useState(false)
  const [isUpdatingAllDirections, setIsUpdatingAllDirections] = useState(false)
  
  // Keyframe State Machine - Frame step generation state
  const [generatingFrameForSegment, setGeneratingFrameForSegment] = useState<string | null>(null)
  const [generatingFramePhase, setGeneratingFramePhase] = useState<'start' | 'end' | 'video' | null>(null)
  
  // Handle quality setting change
  const handleQualityChange = async (quality: 'max' | 'auto') => {
    setImageQuality(quality)

    const currentProject = projectRef.current || project
    if (currentProject) {
      updateProjectState({}, { imageQuality: quality })

      try {
        await serializedProjectSave(
          { metadata: { imageQuality: quality } },
          'handleQualityChange'
        )
        console.log(`[Quality] Updated to ${quality} quality`)
      } catch (error) {
        console.error('[Quality] Failed to save quality setting:', error)
      }
    }
  }
  
  // Handle narration voice change
  const handleNarrationVoiceChange = async (voiceConfig: VoiceConfig) => {
    console.log('[Narration Voice] Setting narration voice:', voiceConfig)
    setNarrationVoice(voiceConfig)

    const sourceCharacters = charactersRef.current
    const narratorIndex = sourceCharacters.findIndex(c => c.type === 'narrator')
    let updatedCharacters = sourceCharacters
    if (narratorIndex >= 0) {
      updatedCharacters = sourceCharacters.map((c, i) =>
        i === narratorIndex ? { ...c, voiceConfig } : c
      )
      charactersRef.current = updatedCharacters
      setCharacters(updatedCharacters)
      console.log('[Narration Voice] Synced to narrator character')
    }

    const currentProject = projectRef.current || project
    if (currentProject) {
      updateProjectState({
        narrationVoice: voiceConfig,
        characters: updatedCharacters,
      })

      try {
        await serializedProjectSave(
          visionPhasePut({
            narrationVoice: voiceConfig,
            ...(narratorIndex >= 0 ? { characters: updatedCharacters } : {}),
          }),
          'handleNarrationVoiceChange'
        )
        console.log('[Narration Voice] Updated narration voice:', voiceConfig)
      } catch (error) {
        console.error('[Narration Voice] Failed to save narration voice:', error)
      }
    }
  }
  
  // Handle character voice update
  const handleUpdateCharacterVoice = async (
    characterId: string,
    voiceConfig: VoiceConfig,
    options?: { quiet?: boolean },
  ) => {
    const sourceCharacters = charactersRef.current
    console.log('[Character Voice] Updating:', { characterId, voiceConfig })
    console.log('[Character Voice] Current characters:', sourceCharacters.map(c => ({ id: c.id, name: c.name })))

    // Patch the live list. A stale render still holds the body description from
    // before the last save, and writing that list back would restore it.
    const characterIndex = sourceCharacters.findIndex(
      (c, idx) => resolveCharacterId(c, idx) === characterId
    )
    
    if (characterIndex === -1) {
      console.error('[Character Voice] Character not found with ID:', characterId)
      try { 
        const { toast } = require('sonner')
        toast.error('Character not found')
      } catch {}
      return
    }
    
    console.log('[Character Voice] Found character at index:', characterIndex)
    
    const updatedCharacters = sourceCharacters.map((char, idx) => 
      idx === characterIndex
        ? { ...char, voiceConfig }
        : char
    )

    charactersRef.current = updatedCharacters
    console.log('[Character Voice] Updated character:', updatedCharacters[characterIndex])
    setCharacters(updatedCharacters)
    
    // If this is the narrator character, also update the narration voice
    const updatedCharacter = updatedCharacters[characterIndex]
    if (updatedCharacter.type === 'narrator') {
      console.log('[Character Voice] Updating narration voice from narrator character')
      setNarrationVoice(voiceConfig)
    } else if (updatedCharacter.type === 'description') {
      console.log('[Character Voice] Updating description voice from description character')
      setDescriptionVoice(voiceConfig)
    }
    
    const currentProject = projectRef.current || project
    if (currentProject) {
      updateProjectState({
        characters: updatedCharacters,
        narrationVoice:
          updatedCharacter.type === 'narrator' ? voiceConfig : narrationVoice,
        descriptionVoice:
          updatedCharacter.type === 'description' ? voiceConfig : descriptionVoice,
      })

      // Save to database via delta PUT so unrelated slices are untouched
      try {
        const response = await serializedProjectSave(
          visionPhasePut({
            characters: updatedCharacters,
            ...(updatedCharacter.type === 'narrator'
              ? { narrationVoice: voiceConfig }
              : {}),
            ...(updatedCharacter.type === 'description'
              ? { descriptionVoice: voiceConfig }
              : {}),
          }),
          'handleUpdateCharacterVoice'
        )
        if (!response.ok) throw new Error(`Save failed: ${response.status}`)
        console.log('[Character Voice] Updated character voice:', characterId, voiceConfig)
        
        if (!options?.quiet) {
          try { 
            const { toast } = require('sonner')
            const char = updatedCharacters[characterIndex]
            toast.success(`Voice assigned to ${char?.name || 'character'}: ${voiceConfig.voiceName}`)
          } catch {}
        }
      } catch (error) {
        console.error('[Character Voice] Failed to save character voice:', error)
        try { 
          const { toast } = require('sonner')
          toast.error('Failed to save voice assignment')
        } catch {}
      }
    }
  }

  const handleUpdateCharacterEdgeVoice = async (
    characterId: string,
    lang: string,
    edgeVoiceConfig: { voiceId: string; voiceName: string } | null
  ) => {
    const sourceCharacters = charactersRef.current
    const characterIndex = sourceCharacters.findIndex(
      (c, idx) => resolveCharacterId(c, idx) === characterId
    )
    if (characterIndex === -1) {
      try {
        const { toast } = require('sonner')
        toast.error('Character not found')
      } catch {}
      return
    }

    const normalizedLang = (lang || 'en').trim().toLowerCase().split('-')[0] || 'en'

    const updatedCharacters = sourceCharacters.map((char, idx) => {
      if (idx !== characterIndex) return char

      const existingByLang = { ...(char.edgeVoiceConfigByLang || {}) }
      if (edgeVoiceConfig) {
        existingByLang[normalizedLang] = edgeVoiceConfig
      } else {
        delete existingByLang[normalizedLang]
      }

      const next: Character = {
        ...char,
        edgeVoiceConfigByLang:
          Object.keys(existingByLang).length > 0 ? existingByLang : undefined,
      }

      if (normalizedLang === 'en') {
        next.edgeVoiceConfig = edgeVoiceConfig || undefined
      }

      return next
    })

    if (projectRef.current || project) {
      try {
        const response = await persistVisionCharacters(
          updatedCharacters,
          'handleUpdateCharacterEdgeVoice'
        )
        if (!response.ok) throw new Error(`Save failed: ${response.status}`)
      } catch (error) {
        console.error('[Character Edge Voice] Failed to save:', error)
        try {
          const { toast } = require('sonner')
          toast.error('Failed to save Edge fallback voice')
        } catch {}
      }
    } else {
      charactersRef.current = updatedCharacters
      setCharacters(updatedCharacters)
    }
  }
  
  // Handle character appearance description update
  const handleUpdateCharacterAppearance = async (characterId: string, newDescription: string) => {
    try {
      const updatedCharacters = updateCharacterInList(
        charactersRef.current,
        characterId,
        (char) => ({ ...char, appearanceDescription: newDescription, imagePrompt: null })
      )

      if (projectRef.current || project) {
        const response = await persistVisionCharacters(
          updatedCharacters,
          'handleUpdateCharacterAppearance'
        )
        if (!response.ok) throw new Error('Failed to update appearance')

        try {
          const { toast } = require('sonner')
          toast.success('Appearance description updated')
        } catch {}
      } else {
        charactersRef.current = updatedCharacters
        setCharacters(updatedCharacters)
      }
    } catch (error) {
      console.error('[Update Appearance] Error:', error)
      try { 
        const { toast } = require('sonner')
        toast.error('Failed to update appearance description')
      } catch {}
    }
  }
  
  // Handle character name update (also propagates the rename across scenes so spellings stay in sync)
  const handleUpdateCharacterName = async (characterId: string, newName: string) => {
    try {
      const cleanName = newName.trim()
      if (!cleanName) return

      const currentChars = charactersRef.current
      const existingChar = currentChars.find((c: any) => String(c.id) === String(characterId))
      const oldName = typeof existingChar?.name === 'string' ? existingChar.name.trim() : ''
      const currentScenes = scriptRef.current?.script?.scenes || script?.script?.scenes || []

      if (oldName && oldName !== cleanName && currentScenes.length > 0) {
        await handleApplyCharacterSpellingUnifications([
          {
            targetName: cleanName,
            targetCharacterId: characterId,
            variantNames: [oldName],
            replaceInActionText: true,
          },
        ])
        return
      }

      const updatedCharacters = updateCharacterInList(
        currentChars,
        characterId,
        { name: cleanName }
      )

      if (projectRef.current || project) {
        const response = await persistVisionCharacters(
          updatedCharacters,
          'handleUpdateCharacterName'
        )
        if (!response.ok) throw new Error('Failed to update name')

        try {
          const { toast } = require('sonner')
          toast.success('Character name updated')
        } catch {}
      } else {
        charactersRef.current = updatedCharacters
        setCharacters(updatedCharacters)
      }
    } catch (error) {
      console.error('[Update Name] Error:', error)
      try { 
        const { toast } = require('sonner')
        toast.error('Failed to update character name')
      } catch {}
    }
  }
  
  // Handle character role update
  const handleUpdateCharacterRole = async (characterId: string, newRole: string) => {
    try {
      const updatedCharacters = updateCharacterInList(
        charactersRef.current,
        characterId,
        { role: newRole as Character['role'] }
      )

      if (projectRef.current || project) {
        const response = await persistVisionCharacters(
          updatedCharacters,
          'handleUpdateCharacterRole'
        )
        if (!response.ok) throw new Error('Failed to update role')

        try {
          const { toast } = require('sonner')
          toast.success('Character role updated')
        } catch {}
      } else {
        charactersRef.current = updatedCharacters
        setCharacters(updatedCharacters)
      }
    } catch (error) {
      console.error('[Update Role] Error:', error)
      try { 
        const { toast } = require('sonner')
        toast.error('Failed to update character role')
      } catch {}
    }
  }
  
  // Handle character wardrobe update - supports both legacy single wardrobe and new collection format
  const handleUpdateCharacterWardrobe = async (characterId: string, wardrobe: { 
    defaultWardrobe?: string; 
    wardrobeAccessories?: string;
    // New collection-based fields
    wardrobeId?: string;
    wardrobeName?: string;
    previewImageUrl?: string;
    headshotUrl?: string;
    fullBodyUrl?: string;
    combinedCharacterRefUrl?: string;
    sceneNumbers?: number[];
    appearanceNotes?: string;
    reason?: string;
    needsImageRegen?: boolean;
    generationPrompt?: string;
    action?: 'add' | 'update' | 'delete';
  }) => {
    const runUpdate = async () => {
      try {
        const updatedCharacters = applyCharacterWardrobeMutation(
          charactersRef.current,
          characterId,
          wardrobe
        )

        if (projectRef.current || project) {
          const response = await persistVisionCharacters(
            updatedCharacters,
            'handleUpdateCharacterWardrobe'
          )
          if (!response.ok) throw new Error('Failed to update wardrobe')
          console.log('[Vision] Character wardrobe saved:', characterId, wardrobe)
        } else {
          charactersRef.current = updatedCharacters
          setCharacters(updatedCharacters)
        }
      } catch (error) {
        console.error('[Update Wardrobe] Error:', error)
        try { 
          const { toast } = require('sonner')
          toast.error('Failed to update character wardrobe')
        } catch {}
        throw error
      }
    }

    const queues = wardrobePersistQueuesRef.current
    const prev = queues.get(characterId) || Promise.resolve()
    const next = prev.catch(() => {}).then(runUpdate)
    queues.set(characterId, next.catch(() => {}))
    return next
  }
  
  // Handle batch wardrobe updates from script analysis - replaces character wardrobes with AI suggestions
  const handleBatchUpdateWardrobes = async (characterId: string, wardrobes: Array<{
    name: string;
    description: string;
    accessories?: string;
    sceneNumbers: number[];
    appearanceNotes?: string;
    reason: string;
  }>) => {
    try {
      const updatedCharacters = applyBatchWardrobeSuggestions(
        charactersRef.current,
        characterId,
        wardrobes
      )

      if (projectRef.current || project) {
        const response = await persistVisionCharacters(
          updatedCharacters,
          'handleBatchUpdateWardrobes'
        )
        if (!response.ok) throw new Error('Failed to batch update wardrobes')

        const charName =
          updatedCharacters.find(
            (c, idx) => resolveCharacterId(c, idx) === characterId
          )?.name || characterId
        console.log('[Vision] Character wardrobes batch updated:', charName, wardrobes.length, 'outfits')
        toast.success(`Updated ${charName}'s wardrobes`, {
          description: `${wardrobes.length} outfit${wardrobes.length > 1 ? 's' : ''} assigned to scenes`
        })
      } else {
        charactersRef.current = updatedCharacters
        setCharacters(updatedCharacters)
      }
    } catch (error) {
      console.error('[Batch Update Wardrobes] Error:', error)
      toast.error('Failed to update character wardrobes')
    }
  }

  /** Non-destructive apply of script wardrobe sync diffs (preserves unchanged images). */
  const handleApplyWardrobeSyncDiffs = async (
    diffs: Array<{
      characterId: string
      characterName: string
      updates: Array<{
        wardrobeId: string
        patch: Partial<CharacterWardrobe>
        imageStale: boolean
        reason: string
      }>
      creates: Array<{
        name: string
        description: string
        accessories?: string
        appearanceNotes?: string
        sceneNumbers: number[]
        reason: string
      }>
      obsolete: Array<{ wardrobeId: string; name: string; reason: string }>
    }>
  ): Promise<{ staleWardrobeIdsByCharacter: Record<string, string[]> }> => {
    const { mergeWardrobeSyncDiff } = await import('@/lib/character/wardrobeScriptSync')
    const staleWardrobeIdsByCharacter: Record<string, string[]> = {}

    try {
      let updatedCharacters = [...charactersRef.current]
      for (const diff of diffs) {
        updatedCharacters = updatedCharacters.map((char, index) => {
          const charId = char.id || index.toString()
          if (charId !== diff.characterId && char.name !== diff.characterName) {
            return char
          }
          const existing = (char.wardrobes || []) as CharacterWardrobe[]
          const { wardrobes, staleWardrobeIds } = mergeWardrobeSyncDiff(existing, diff)
          staleWardrobeIdsByCharacter[charId] = [
            ...staleWardrobeIds,
            ...diff.creates.map((_, i) => `pending-create-${i}`),
          ]
          const staleFromMerge = wardrobes
            .filter((w) => w.needsImageRegen)
            .map((w) => w.id)
          staleWardrobeIdsByCharacter[charId] = staleFromMerge

          const firstWardrobe = wardrobes[0]
          return {
            ...char,
            wardrobes,
            defaultWardrobe: firstWardrobe?.description,
            wardrobeAccessories: firstWardrobe?.accessories,
          }
        })
      }

      if (projectRef.current || project) {
        const response = await persistVisionCharacters(
          updatedCharacters,
          'handleApplyWardrobeSyncDiffs'
        )
        if (!response.ok) throw new Error('Failed to apply wardrobe sync')
      } else {
        charactersRef.current = updatedCharacters
        setCharacters(updatedCharacters)
      }

      const totalUpdates = diffs.reduce((n, d) => n + d.updates.length, 0)
      const totalCreates = diffs.reduce((n, d) => n + d.creates.length, 0)
      toast.success('Wardrobes updated from script', {
        description: `${totalUpdates} updated, ${totalCreates} new look${totalCreates === 1 ? '' : 's'}`,
      })
      return { staleWardrobeIdsByCharacter }
    } catch (error) {
      console.error('[Apply Wardrobe Sync] Error:', error)
      toast.error('Failed to apply wardrobe sync')
      return { staleWardrobeIdsByCharacter: {} }
    }
  }
  
  // Handle validation warning dismiss
  const handleDismissValidationWarning = (sceneIdx: number) => {
    setValidationInfo(prev => ({
      ...prev,
      [sceneIdx]: {
        ...prev[sceneIdx],
        dismissed: true
      }
    }))
  }

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (mounted) {
      // Guard against placeholder project IDs - redirect to studio for proper project creation
      if (!projectId || projectId.startsWith('new-project')) {
        console.warn('[VisionPage] Invalid projectId, redirecting to studio:', projectId)
        router.replace('/dashboard/studio/new-project')
        return
      }
      hydrationAttemptedRef.current = false
      pendingPersistAfterHydrationRef.current = false
      setNeedsImageHydration(false)
      loadProject()
    }
  }, [projectId, mounted, router])

  // Phase 2: hydrate Pre-Vis + Reference Library images after first paint
  useEffect(() => {
    if (!needsImageHydration || !projectId || !project || hydrationAttemptedRef.current) return

    hydrationAttemptedRef.current = true

    const hydrateImages = async () => {
      setIsHydratingImages(true)
      const bookmarkSeqAtFetchStart = bookmarkMutationSeqRef.current
      try {
        console.log('[VisionPage] Phase 2: hydrating deferred images...')
        // Move leftover data URIs to Blob first. Project GET no longer echoes
        // inline images (that 413s), so hydration has to read the migrated URLs.
        try {
          const migrateRes = await fetch(`/api/projects/${projectId}/media`, { method: 'POST' })
          if (migrateRes.ok) {
            const migrateData = await migrateRes.json()
            console.log('[VisionPage] Phase 2: media migration complete:', migrateData.stats)
            if (migrateData.stats?.migrated > 0) {
              window.dispatchEvent(
                new CustomEvent('mediaUpdated', {
                  detail: { projectId, stats: migrateData.stats },
                })
              )
            }
          }
        } catch (migrateErr) {
          console.warn('[VisionPage] Phase 2: media migration failed (non-fatal):', migrateErr)
        }

        const res = await fetch(`/api/projects/${projectId}?_t=${Date.now()}`, {
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache',
          },
        })
        if (!res.ok) {
          throw new Error(`Failed to hydrate project images: ${res.status}`)
        }
        const data = await res.json()
        const fullProj = data.project || data

        const hydrated = hydrateVisionStateFromFullProject(fullProj, {
          characters: charactersRef.current,
          script: scriptRef.current,
          sceneReferences: sceneReferencesRef.current,
          objectReferences: objectReferencesRef.current,
          locationReferences: locationReferencesRef.current,
        })

        charactersRef.current = hydrated.characters
        setCharacters(hydrated.characters)
        if (hydrated.script) {
          const sanitizedHydratedScript = sanitizeScriptDialogueLines(hydrated.script)
          scriptRef.current = sanitizedHydratedScript
          setScript(sanitizedHydratedScript)
        }
        setScenes(hydrated.scenes)
        sceneReferencesRef.current = hydrated.sceneReferences
        objectReferencesRef.current = hydrated.objectReferences
        locationReferencesRef.current = hydrated.locationReferences
        setSceneReferences(hydrated.sceneReferences)
        setObjectReferences(hydrated.objectReferences)
        setLocationReferences(hydrated.locationReferences)

        // Normalize Postgres JSONB key order in script dialogue/segments before capturing
        // the server baseline so `sanitizeScriptDialogueLines` never falsely marks untouched
        // scenes dirty in delta saves.
        if (fullProj?.metadata?.visionPhase?.script) {
          sanitizeScriptDialogueLines(fullProj.metadata.visionPhase.script)
        }
        // Update server baseline from the full server snapshot so Phase 2 & subsequent
        // delta PUTs compare against real URLs rather than Phase 1 'deferred' sentinels.
        saveBaselineRef.current = captureSaveBaselineFromMetadata(fullProj.metadata)

        const bookmarkChangedDuringHydration =
          bookmarkMutationSeqRef.current !== bookmarkSeqAtFetchStart ||
          pendingBookmarkSaveCountRef.current > 0
        const { project: hydratedProject, preservedBookmark } =
          mergeFetchedProjectPreservingPendingBookmark(
            { ...fullProj, metadata: hydrated.projectMetadata },
            {
              bookmarkChangedDuringFetch: bookmarkChangedDuringHydration,
              pendingBookmark: sceneBookmarkRef.current,
            }
          )
        if (preservedBookmark && pendingBookmarkSaveCountRef.current === 0) {
          saveBaselineRef.current.visionKeyDigests.set(
            'bookmark',
            fastJsonFingerprint(sceneBookmarkRef.current ?? null)
          )
        }

        setProject(hydratedProject)
        projectRef.current = hydratedProject
        useStore.getState().setCurrentProject(hydratedProject)

        if (pendingPersistAfterHydrationRef.current) {
          pendingPersistAfterHydrationRef.current = false
          try {
            await serializedProjectSave(
              { metadata: hydratedProject.metadata },
              'phase2-hydrate-persist'
            )
          } catch (persistErr) {
            console.warn('[VisionPage] Phase 2: deferred persist failed:', persistErr)
          }
        }
      } catch (err) {
        console.error('[VisionPage] Phase 2 image hydration failed:', err)
        hydrationAttemptedRef.current = false
      } finally {
        setIsHydratingImages(false)
        setNeedsImageHydration(false)
      }
    }

    const scheduleHydration = () => {
      if (typeof requestIdleCallback !== 'undefined') {
        requestIdleCallback(() => { void hydrateImages() }, { timeout: 2000 })
      } else {
        setTimeout(() => { void hydrateImages() }, 100)
      }
    }
    scheduleHydration()
  }, [
    needsImageHydration,
    projectId,
    project,
    serializedProjectSave,
  ])

  // Script review functions
  //
  // Analysis of every scene exceeds a single request's budget on long scripts,
  // so it runs as a durable background job. `handleGenerateReviews` therefore
  // queues work and returns; results arrive via the job dock and a notification.

  /** Pulls just the review fields back from the server after a job finishes. */
  const refreshAudienceReviewFromServer = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}?lite=true&_t=${Date.now()}`, {
        cache: 'no-store',
      })
      if (!res.ok) return
      const data = await res.json()
      const reviews = data?.project?.metadata?.visionPhase?.reviews
      const nextAudience = reviews?.audience
      if (!nextAudience) return

      setAudienceReview(nextAudience)
      setDirectorReview(null)
      setReviewsOutdated(false)
      const nextHistory = data?.project?.metadata?.visionPhase?.reviewHistory
      const serverScriptUpdatedAt = data?.project?.metadata?.visionPhase?.scriptUpdatedAt
      setProject((prev) => {
        if (!prev) return prev
        const prevVisionPhase = (prev.metadata?.visionPhase || {}) as Record<string, any>
        const updated = {
          ...prev,
          metadata: {
            ...prev.metadata,
            visionPhase: {
              ...prevVisionPhase,
              reviews,
              reviewHistory: nextHistory ?? prevVisionPhase.reviewHistory,
              ...(typeof serverScriptUpdatedAt === 'string'
                ? { scriptUpdatedAt: serverScriptUpdatedAt }
                : {}),
            },
          },
        } as typeof prev
        projectRef.current = updated
        return updated
      })
    } catch (error) {
      console.error('[Script Review] Failed to refresh review after job:', error)
    }
  }, [projectId])

  /**
   * Pull cast and reference images back from the server.
   *
   * A background batch writes straight to project metadata, so the client has
   * no idea what landed. Only the reference slices are adopted — reloading the
   * script here would discard edits made while the batch ran.
   */
  const refreshReferencesFromServer = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}?lite=true&_t=${Date.now()}`, {
        cache: 'no-store',
      })
      if (!res.ok) {
        return {
          characters: charactersRef.current,
          locationReferences: locationReferencesRef.current,
          objectReferences: objectReferencesRef.current,
        }
      }
      const data = await res.json()
      const visionPhase = data?.project?.metadata?.visionPhase
      if (!visionPhase) {
        return {
          characters: charactersRef.current,
          locationReferences: locationReferencesRef.current,
          objectReferences: objectReferencesRef.current,
        }
      }

      const nextCharacters = visionPhase.characters
      if (Array.isArray(nextCharacters)) {
        charactersRef.current = nextCharacters
        setCharacters(nextCharacters)
        saveBaselineRef.current.visionKeyDigests.set(
          'characters',
          fastJsonFingerprint(nextCharacters)
        )
      }

      const references = visionPhase.references
      if (references) {
        if (Array.isArray(references.sceneReferences)) {
          const safeScenes = repairDuplicateReferenceIds(references.sceneReferences, {
            fallbackPrefix: 'scene',
          }).rows
          sceneReferencesRef.current = safeScenes
          setSceneReferences(safeScenes)
        }
        if (Array.isArray(references.locationReferences)) {
          const safeLocations = repairDuplicateReferenceIds(references.locationReferences, {
            fallbackPrefix: 'loc',
          }).rows
          locationReferencesRef.current = safeLocations
          setLocationReferences(safeLocations)
        }
        if (Array.isArray(references.objectReferences)) {
          const safeObjects = repairDuplicateReferenceIds(references.objectReferences, {
            fallbackPrefix: 'prop',
          }).rows
          objectReferencesRef.current = safeObjects
          setObjectReferences(safeObjects)
        }
        if (Array.isArray(references.objectDuplicateIgnores)) {
          objectDuplicateIgnoresRef.current = references.objectDuplicateIgnores
          setObjectDuplicateIgnores(references.objectDuplicateIgnores)
        }
        objectTombstoneIdsRef.current = mergeDroppedObjectReferenceIds(
          objectTombstoneIdsRef.current,
          references.droppedObjectReferenceIds
        )
        saveBaselineRef.current.visionKeyDigests.set(
          'references',
          fastJsonFingerprint(references)
        )
      }

      setProject((prev) => {
        if (!prev) return prev
        const prevVisionPhase = (prev.metadata?.visionPhase || {}) as Record<string, any>
        const updated = {
          ...prev,
          metadata: {
            ...prev.metadata,
            visionPhase: {
              ...prevVisionPhase,
              characters: Array.isArray(nextCharacters)
                ? nextCharacters
                : prevVisionPhase.characters,
              references: references ?? prevVisionPhase.references,
            },
          },
        } as typeof prev
        projectRef.current = updated
        return updated
      })
    } catch (error) {
      console.error('[Reference Express] Failed to refresh references after job:', error)
    }
    return {
      characters: charactersRef.current,
      locationReferences: locationReferencesRef.current,
      objectReferences: objectReferencesRef.current,
    }
  }, [projectId])

  const scriptAnalysisJob = useBackgroundJob({
    projectId,
    jobType: 'script_analysis',
    onCompleted: (job) => {
      setIsGeneratingReviews(false)
      useStore.getState().setIsGeneratingReviews(false)
      void refreshAudienceReviewFromServer()

      const score = job.result?.overallScore
      const stale = job.result?.stale === true
      const message = stale
        ? 'Script changed while analysis ran — results may be out of date.'
        : `Audience Resonance scored ${score ?? '—'}.`

      toast.success('Script analysis ready', {
        description: message,
        duration: 10000,
        action: { label: 'View results', onClick: () => setShowReviewModal(true) },
      })
      notifyIfHidden({
        title: 'Script analysis ready',
        body: message,
        tag: `script-analysis-${job.id}`,
      })
    },
    onFailed: (job) => {
      setIsGeneratingReviews(false)
      useStore.getState().setIsGeneratingReviews(false)
      const cancelled =
        job.status === 'cancelled' ||
        (typeof job.error === 'string' && job.error.toLowerCase().includes('cancelled'))
      if (cancelled) {
        toast.info('Analysis cancelled', {
          description: 'You can start Audience Resonance again anytime.',
          duration: 6000,
        })
        return
      }
      toast.error('Script analysis failed', {
        description: job.error || 'Please try again.',
        duration: 10000,
      })
      notifyIfHidden({
        title: 'Script analysis failed',
        body: job.error || 'Please try again.',
        tag: `script-analysis-${job.id}`,
      })
    },
  })

  // Keep the AR header button in sync with the tracked job (including starting state & cancel/dismiss).
  useEffect(() => {
    const active = scriptAnalysisJob.isActive || analysisStarting
    setIsGeneratingReviews(active)
    useStore.getState().setIsGeneratingReviews(active)
  }, [scriptAnalysisJob.isActive, analysisStarting])

  // Drive analysis forward from the client. Vercel returns 508 INFINITE_LOOP_DETECTED
  // when a serverless function fetches itself, so the internal worker never
  // self-chains. Each tick runs at most one lease-guarded phase server-side.
  const scriptAnalysisJobId = scriptAnalysisJob.job?.id
  const scriptAnalysisJobActive = scriptAnalysisJob.isActive
  const scriptAnalysisRefresh = scriptAnalysisJob.refresh
  useEffect(() => {
    if (!scriptAnalysisJobActive || !scriptAnalysisJobId) return

    let cancelled = false
    let inFlight = false
    let timerId: ReturnType<typeof setTimeout> | null = null

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return
      if (timerId !== null) clearTimeout(timerId)
      timerId = setTimeout(() => {
        timerId = null
        void advance()
      }, delayMs)
    }

    const advance = async () => {
      if (cancelled || inFlight) return
      inFlight = true
      const stepController = new AbortController()
      // Guard against international ISP/NAT gateways silently dropping idle TCP sockets
      // while a step awaits Gemini; exceeds the 75s server LLM timeout so healthy steps complete.
      const stepTimeoutId = setTimeout(() => stepController.abort(), 125_000)
      try {
        const res = await fetch('/api/vision/review-script/step', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          signal: stepController.signal,
          body: JSON.stringify({ jobId: scriptAnalysisJobId }),
        })
        const outcome = (await res.json().catch(() => null)) as {
          done?: boolean
          phase?: string
          error?: string
          inFlight?: boolean
        } | null

        if (cancelled) return

        // Refresh tracked job state right away so progress/status updates
        // immediately rather than waiting for the 4s background poll interval.
        void scriptAnalysisRefresh()

        // Only stop driving when the step confirmed a terminal phase (or succeeded
        // with done=true). Never abandon an active job on a non-terminal error.
        const isTerminalPhase =
          outcome?.phase === 'completed' ||
          outcome?.phase === 'failed' ||
          outcome?.phase === 'cancelled'
        if (outcome?.done && (isTerminalPhase || !outcome.error)) {
          return
        }

        if (res.ok && outcome && !outcome.inFlight) {
          // A phase just completed cleanly — chain the next phase immediately
          // instead of sitting idle for 5 seconds between phases.
          scheduleNext(150)
          return
        }

        // Another worker invocation currently holds the phase lease, or a
        // transient HTTP error occurred — check again shortly.
        scheduleNext(res.ok ? 2500 : 4000)
      } catch {
        // Network error or idle-socket abort — refresh job state and retry quickly.
        void scriptAnalysisRefresh()
        scheduleNext(3000)
      } finally {
        clearTimeout(stepTimeoutId)
        inFlight = false
      }
    }

    void advance()
    return () => {
      cancelled = true
      if (timerId !== null) clearTimeout(timerId)
    }
  }, [scriptAnalysisJobActive, scriptAnalysisJobId, scriptAnalysisRefresh])

  const scenePolishJob = useBackgroundJob({
    projectId,
    jobType: 'scene_polish',
    onCompleted: (job) => {
      const sceneIndex = Number(job.result?.sceneIndex ?? job.payload?.sceneIndex)
      const polishAnalysis = job.result?.polishAnalysis
      if (Number.isInteger(sceneIndex) && sceneIndex >= 0 && polishAnalysis) {
        setScript((prev: any) => {
          if (!prev?.script?.scenes?.[sceneIndex]) return prev
          const freshScenes = [...prev.script.scenes]
          freshScenes[sceneIndex] = {
            ...freshScenes[sceneIndex],
            polishAnalysis: {
              ...polishAnalysis,
              appliedRecommendationIds:
                (polishAnalysis as { appliedRecommendationIds?: string[] }).appliedRecommendationIds ||
                freshScenes[sceneIndex].polishAnalysis?.appliedRecommendationIds ||
                [],
            },
          }
          return {
            ...prev,
            script: { ...prev.script, scenes: freshScenes },
          }
        })
        setRevealPolishSceneIndex(sceneIndex)
      }

      const issueCount =
        typeof job.result?.issueCount === 'number'
          ? job.result.issueCount
          : Array.isArray((polishAnalysis as { recommendations?: unknown[] } | undefined)?.recommendations)
            ? (polishAnalysis as { recommendations: unknown[] }).recommendations.length
            : 0
      const message =
        issueCount === 0
          ? tStudio('polishSuccessAligned')
          : tStudio('polishSuccess', { count: issueCount })

      toast.success(tStudio('polishJobReady'), {
        description: message,
        duration: 10000,
        action: {
          label: tStudio('polishViewResults'),
          onClick: () => {
            if (Number.isInteger(sceneIndex)) setRevealPolishSceneIndex(sceneIndex)
          },
        },
      })
      notifyIfHidden({
        title: tStudio('polishJobReady'),
        body: message,
        tag: `scene-polish-${job.id}`,
      })
    },
    onFailed: (job) => {
      const cancelled =
        job.status === 'cancelled' ||
        (typeof job.error === 'string' && job.error.toLowerCase().includes('cancelled'))
      if (cancelled) {
        toast.info(tStudio('polishJobCancelled'), {
          description: tStudio('polishJobCancelledDescription'),
          duration: 6000,
        })
        return
      }
      toast.error(tStudio('polishJobFailedTitle'), {
        description: job.error || tStudio('polishFailed'),
        duration: 10000,
      })
      notifyIfHidden({
        title: tStudio('polishJobFailedTitle'),
        body: job.error || tStudio('polishFailed'),
        tag: `scene-polish-${job.id}`,
      })
    },
  })

  const polishingSceneIndex = useMemo(() => {
    if (!scenePolishJob.isActive) return null
    const idx = scenePolishJob.job?.payload?.sceneIndex
    return typeof idx === 'number' && Number.isInteger(idx) ? idx : null
  }, [scenePolishJob.isActive, scenePolishJob.job?.payload?.sceneIndex])

  const scenePolishJobId = scenePolishJob.job?.id
  const scenePolishJobActive = scenePolishJob.isActive
  useEffect(() => {
    if (!scenePolishJobActive || !scenePolishJobId) return

    let cancelled = false
    let inFlight = false

    const advance = async () => {
      if (cancelled || inFlight) return
      inFlight = true
      try {
        await fetch('/api/vision/polish-scene/step', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ jobId: scenePolishJobId }),
        })
      } catch {
        // The next tick retries; polling still reflects real job state.
      } finally {
        inFlight = false
      }
    }

    void advance()
    const interval = setInterval(advance, 5000)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [scenePolishJobActive, scenePolishJobId])

  const referenceExpressJob = useBackgroundJob({
    projectId,
    jobType: 'reference_express',
    onCompleted: (job) => {
      setIsExpressGeneratingReferences(false)
      void refreshReferencesFromServer()

      const result = (job.result ?? {}) as {
        total?: number
        succeeded?: number
        failed?: number
        staleCount?: number
        nothingToGenerate?: boolean
      }
      const total = Number(result.total ?? job.payload?.itemCount ?? 0)
      const succeeded = Number(result.succeeded ?? 0)
      const failed = Number(result.failed ?? 0)
      const stale = Number(result.staleCount ?? 0)

      const agentLabel =
        typeof job.payload?.agentLabel === 'string' && job.payload.agentLabel.trim()
          ? job.payload.agentLabel
          : 'Library Agent'

      if (result.nothingToGenerate && succeeded === 0 && failed === 0) {
        toast.success(`${agentLabel} finished`, {
          description: 'Locations already match the script — nothing to generate.',
          duration: 8000,
        })
        notifyIfHidden({
          title: `${agentLabel} finished`,
          body: 'Locations already match the script — nothing to generate.',
          tag: `reference-express-${job.id}`,
        })
        return
      }

      const details: string[] = []
      if (failed > 0) details.push(`${failed} failed — retry to fill the gaps.`)
      if (stale > 0) {
        details.push(
          `${stale} changed while the batch ran, so those images may not match your latest edits. Re-run ${agentLabel} to refresh them.`
        )
      }
      const message = details.length
        ? `${succeeded} of ${total} generated. ${details.join(' ')}`
        : `All ${succeeded} reference image${succeeded === 1 ? '' : 's'} generated.`

      if (failed > 0 && succeeded === 0) {
        toast.error(`${agentLabel} failed`, { description: message, duration: 12000 })
      } else if (failed > 0 || stale > 0) {
        toast.warning(`${agentLabel} finished`, { description: message, duration: 12000 })
      } else {
        toast.success('Reference images ready', { description: message, duration: 8000 })
      }

      notifyIfHidden({
        title: 'Reference images ready',
        body: message,
        tag: `reference-express-${job.id}`,
      })
    },
    onFailed: (job) => {
      setIsExpressGeneratingReferences(false)
      // Whatever landed before the failure is already saved, so adopt it.
      void refreshReferencesFromServer()

      const agentLabel =
        typeof job.payload?.agentLabel === 'string' && job.payload.agentLabel.trim()
          ? job.payload.agentLabel
          : 'Library Agent'

      const cancelled =
        job.status === 'cancelled' ||
        (typeof job.error === 'string' && job.error.toLowerCase().includes('cancelled'))
      if (cancelled) {
        toast.info(`${agentLabel} cancelled`, {
          description: 'Images generated so far were kept. You can start again anytime.',
          duration: 6000,
        })
        return
      }
      toast.error(`${agentLabel} failed`, {
        description: job.error || 'Please try again.',
        duration: 10000,
      })
      notifyIfHidden({
        title: `${agentLabel} failed`,
        body: job.error || 'Please try again.',
        tag: `reference-express-${job.id}`,
      })
    },
  })

  // Keep the Express button in sync with the tracked job so a reload that
  // re-attaches to a running batch still shows it as busy.
  useEffect(() => {
    setIsExpressGeneratingReferences(referenceExpressJob.isActive)
  }, [referenceExpressJob.isActive])

  // Same client-driven advance as analysis: one item per tick, server-side
  // lease guarded. Self-chaining inside the function would trip Vercel's 508.
  const referenceExpressJobId = referenceExpressJob.job?.id
  const referenceExpressJobActive = referenceExpressJob.isActive
  useEffect(() => {
    if (!referenceExpressJobActive || !referenceExpressJobId) return

    let cancelled = false
    let inFlight = false

    const advance = async () => {
      if (cancelled || inFlight) return
      inFlight = true
      try {
        await fetch('/api/vision/references/express/step', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ jobId: referenceExpressJobId }),
        })
      } catch {
        // The next tick retries; polling still reflects real job state.
      } finally {
        inFlight = false
      }
    }

    void advance()
    const interval = setInterval(advance, 5000)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [referenceExpressJobActive, referenceExpressJobId])

  const sceneRenderJob = useBackgroundJob({
    projectId,
    jobType: 'scene_render',
    onCompleted: (job) => {
      void (async () => {
        try {
          await promoteCompletedSceneRender(job)
        } catch (error) {
          console.error('[Scene render] Failed to save a permanent copy:', error)
        }
        try {
          await reloadSceneProduction()
        } catch (error) {
          console.error('[Scene render] Failed to reload production:', error)
        }

        const sceneNumber = job.payload?.sceneNumber
        const language =
          typeof job.payload?.language === 'string' ? job.payload.language : 'en'
        const message =
          typeof sceneNumber === 'number'
            ? `Scene ${sceneNumber} is ready to watch.`
            : 'Your scene is ready to watch.'

        toast.success('Scene render ready', {
          description: message,
          duration: 10000,
          action: {
            label: 'View stream',
            onClick: () => {
              void reloadSceneProduction()
                .catch(() => undefined)
                .finally(() => handlePreviewStream(language))
            },
          },
        })
        notifyIfHidden({
          title: 'Scene render ready',
          body: message,
          tag: `scene-render-${job.id}`,
        })
      })()
    },
    onFailed: (job) => {
      const cancelled =
        job.status === 'cancelled' ||
        (typeof job.error === 'string' && job.error.toLowerCase().includes('cancelled'))
      if (cancelled) return
      toast.error('Scene render failed', {
        description: job.error || 'Please try again.',
        duration: 10000,
      })
      notifyIfHidden({
        title: 'Scene render failed',
        body: job.error || 'Please try again.',
        tag: `scene-render-${job.id}`,
      })
    },
  })

  const scriptCompleteHandledForJobRef = useRef<Set<string>>(new Set())
  const isGeneratingScriptRef = useRef<boolean>(false)
  const autoGenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastAdoptedPartialScenesCountRef = useRef<number>(0)
  const firstSceneHandoffDoneRef = useRef<boolean>(false)

  useEffect(() => {
    return () => {
      if (autoGenTimerRef.current) {
        clearTimeout(autoGenTimerRef.current)
      }
    }
  }, [])

  /**
   * Pulls incremental partial scenes from the server as each chunk completes
   * so Scene 1 is immediately reviewable after the initial processing toast,
   * and subsequent scenes append in place without resetting user edits or selection.
   */
  const adoptPartialScriptFromServer = useCallback(
    async (opts?: { selectFirstNarrativeScene?: boolean }): Promise<number> => {
      try {
        const res = await fetch(`/api/projects/${projectId}?lite=true&_t=${Date.now()}`, {
          cache: 'no-store',
        })
        if (!res.ok) return 0
        const data = await res.json()
        const proj = data?.project || data
        const visionPhase = proj?.metadata?.visionPhase
        if (!visionPhase) return 0

        const incomingScript = visionPhase.script
        const incomingScenes: any[] =
          incomingScript?.script?.scenes || visionPhase.scenes || []
        if (!Array.isArray(incomingScenes) || incomingScenes.length === 0) return 0

        const existingScenes = Array.isArray(scriptRef.current?.script?.scenes)
          ? scriptRef.current.script.scenes
          : []
        const mergedScenes = incomingScenes.map((incomingScene: any, idx: number) => {
          const existing = existingScenes[idx]
          if (
            existing &&
            typeof existing.heading === 'string' &&
            existing.heading === incomingScene?.heading
          ) {
            return existing
          }
          return incomingScene
        })

        const nextScript = sanitizeScriptDialogueLines({
          ...(incomingScript || {}),
          script: {
            ...(incomingScript?.script || {}),
            scenes: mergedScenes,
          },
        })
        scriptRef.current = nextScript
        setScript(nextScript)
        setScenes(mergedScenes)

        if (Array.isArray(visionPhase.characters) && visionPhase.characters.length > 0) {
          const narratorChar = ensureNarratorCharacter(
            visionPhase.characters,
            narrationVoice || undefined
          )
          const withNarrator = visionPhase.characters.some((c: any) => c.type === 'narrator')
            ? visionPhase.characters
            : [...visionPhase.characters, narratorChar]
          const filteredChars = withNarrator.filter((c: any) => c.type !== 'description')
          charactersRef.current = filteredChars
          setCharacters(filteredChars)
        }

        setProject((prev) => {
          if (!prev) return proj
          const prevVp = (prev.metadata?.visionPhase || {}) as Record<string, any>
          const updated = {
            ...prev,
            metadata: {
              ...prev.metadata,
              visionPhase: {
                ...prevVp,
                script: nextScript,
                scenes: mergedScenes,
                characters: Array.isArray(visionPhase.characters)
                  ? visionPhase.characters
                  : prevVp.characters,
              },
            },
          } as typeof prev
          projectRef.current = updated
          return updated
        })

        if (opts?.selectFirstNarrativeScene) {
          const firstNarrativeIdx =
            mergedScenes[0]?.cinematicType === 'title' && mergedScenes.length > 1 ? 1 : 0
          setSelectedSceneIndex((prev) => prev ?? firstNarrativeIdx)
        }

        return mergedScenes.length
      } catch (err) {
        console.warn('[Vision] Failed to adopt partial script scenes:', err)
        return 0
      }
    },
    [projectId, narrationVoice]
  )

  const scriptGenerationJob = useBackgroundJob({
    projectId,
    jobType: 'script_generation',
    enabled: !!projectId,
    onCompleted: (job) => {
      if (scriptCompleteHandledForJobRef.current.has(job.id)) return
      scriptCompleteHandledForJobRef.current.add(job.id)
      const totalScenes = Number((job.result as any)?.totalScenes || 0)
      overlayStore.hide()
      setIsGenerating(false)
      toast.success(
        totalScenes > 0
          ? `Script generated with ${totalScenes} scenes!`
          : 'Script generation complete!'
      )
      notifyIfHidden({
        title: 'Script ready for Production',
        body:
          totalScenes > 0
            ? `Generated ${totalScenes} scenes.`
            : 'Your production script is ready.',
        tag: `script-gen-${job.id}`,
      })
      void (async () => {
        try {
          await loadProject(true, { quiet: firstSceneHandoffDoneRef.current })
          if (totalScenes > 0) {
            startScriptInceptionFollowups(totalScenes)
          }
        } catch (err) {
          console.warn('[Vision] Failed to reload project after background script completion:', err)
        }
      })()
    },
    onFailed: (job) => {
      if (scriptCompleteHandledForJobRef.current.has(job.id)) return
      const cancelled =
        job.status === 'cancelled' ||
        (typeof job.error === 'string' && job.error.toLowerCase().includes('cancelled'))
      if (cancelled) return
      scriptCompleteHandledForJobRef.current.add(job.id)
      overlayStore.hide()
      setIsGenerating(false)
      toast.error('Script generation failed', {
        description: job.error || 'Please try again.',
        duration: 10000,
      })
      notifyIfHidden({
        title: 'Script generation failed',
        body: job.error || 'Please try again.',
        tag: `script-gen-${job.id}`,
      })
    },
  })

  const polledPersistedScenesCount = Number(
    scriptGenerationJob.job?.payload?.persistedScenesCount ?? 0
  )
  useEffect(() => {
    if (
      !scriptGenerationJob.isActive ||
      polledPersistedScenesCount <= 0 ||
      polledPersistedScenesCount <= lastAdoptedPartialScenesCountRef.current
    ) {
      return
    }
    lastAdoptedPartialScenesCountRef.current = polledPersistedScenesCount
    const isFirstHandoff = !firstSceneHandoffDoneRef.current
    firstSceneHandoffDoneRef.current = true
    void (async () => {
      const count = await adoptPartialScriptFromServer({
        selectFirstNarrativeScene: isFirstHandoff,
      })
      if (count > 0) {
        overlayStore.hide()
        setIsGenerating(false)
        if (isFirstHandoff) {
          toast.info(
            'Scene 1 is ready! Remaining scenes are generating in the background — you can begin reviewing now.',
            { duration: 8000 }
          )
        }
      }
    })()
  }, [
    scriptGenerationJob.isActive,
    polledPersistedScenesCount,
    adoptPartialScriptFromServer,
    overlayStore,
  ])

  const handleSceneRenderQueued = useCallback(
    (info: SceneRenderQueuedInfo) => {
      sceneRenderJob.track(info.generationJobId, {
        status: 'processing',
        progress: 5,
        payload: {
          sceneId: info.sceneId,
          sceneNumber: info.sceneNumber,
          language: info.language,
          languageLabel: info.languageLabel,
          streamType: info.streamType,
          durationSeconds: info.durationSeconds,
          mode: info.mode,
        },
      })
      void ensureBrowserNotificationPermission()
      toast.success("Keep working — we'll notify you when the render is ready.", {
        duration: 8000,
      })
    },
    [sceneRenderJob]
  )

  // A finished render stores a signed URL immediately. If this visit is the
  // first time the studio is open after that, copy it to permanent storage.
  useEffect(() => {
    if (!projectId || !initialLoadComplete || !project) return
    let cancelled = false

    const promoteFinishedRenders = async () => {
      try {
        const res = await fetch(`/api/jobs?projectId=${encodeURIComponent(projectId)}`, {
          credentials: 'include',
        })
        if (!res.ok || cancelled) return
        const data = await res.json()
        const pending = (data.jobs || []).filter(
          (job: {
            job_type?: string
            status?: string
            result?: { promoted?: boolean; downloadUrl?: string }
          }) =>
            job.job_type === 'scene_render' &&
            job.status === 'completed' &&
            job.result?.promoted !== true &&
            typeof job.result?.downloadUrl === 'string'
        )
        let promoted = false
        for (const job of pending) {
          if (cancelled) return
          try {
            promoted = (await promoteCompletedSceneRender(job)) || promoted
          } catch (error) {
            console.error('[Scene render] Failed to save a permanent copy:', error)
          }
        }
        if (promoted && !cancelled) await reloadSceneProduction()
      } catch (error) {
        console.error('[Scene render] Failed to promote a finished render:', error)
      }
    }

    void promoteFinishedRenders()
    return () => {
      cancelled = true
    }
  }, [projectId, initialLoadComplete, Boolean(project), reloadSceneProduction])

  const handleSaveFilmingStyle = useCallback(
    async (nextStyle: GlobalFilmingStyle) => {
      if (!projectId) return
      const currentMeta = (projectRef.current?.metadata || project?.metadata || {}) as Record<
        string,
        any
      >
      const existingStyle = readFilmingStyleFromMetadata(currentMeta)
      if (existingStyle && JSON.stringify(existingStyle) === JSON.stringify(nextStyle)) {
        return
      }
      const nextMeta = {
        ...currentMeta,
        visionPhase: {
          ...(currentMeta.visionPhase || {}),
          filmingStyle: nextStyle,
        },
      }
      setProject((prev: any) => (prev ? { ...prev, metadata: nextMeta } : prev))
      try {
        await serializedProjectSave({ metadata: nextMeta }, 'saveFilmingStyle')
      } catch (err) {
        console.error('[FilmingStyle] Failed to persist filming style:', err)
        toast.error('Failed to save filming style')
      }
    },
    [projectId, project?.metadata, serializedProjectSave]
  )

  const startScriptAnalysis = useCallback(
    async (
      targetDemographic?: string,
      options?: { filmingStyle?: GlobalFilmingStyle | null }
    ) => {
      if (!projectId || analysisStartingRef.current) return
      analysisStartingRef.current = true
      setAnalysisStarting(true)
      setIsGeneratingReviews(true)
      useStore.getState().setIsGeneratingReviews(true)
      try {
        const effectiveFilmingStyle =
          options?.filmingStyle !== undefined ? options.filmingStyle : projectFilmingStyle
        const res = await fetch('/api/vision/review-script/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId,
            targetDemographic,
            ...(effectiveFilmingStyle ? { filmingStyle: effectiveFilmingStyle } : {}),
          }),
        })
        const data = await res.json().catch(() => ({}))

        if (!res.ok) {
          throw new Error(data?.error || 'Failed to start analysis')
        }

        scriptAnalysisJob.track(data.jobId, {
          status: data.status || 'queued',
          progress: data.progress ?? 0,
          payload: { sceneCount: data.sceneCount },
        })
        setIsGeneratingReviews(true)
        useStore.getState().setIsGeneratingReviews(true)
        setAnalysisHandoffOpen(false)

        // Permission is requested here, on an explicit user action, so the
        // browser prompt is tied to something the user just asked for.
        void ensureBrowserNotificationPermission()

        const replaced = Number(data.replacedPreviousCount || 0) > 0
        toast.success(replaced ? 'Analysis restarted' : 'Analysis started', {
          description: replaced
            ? 'Previous analysis was cancelled. Keep working — we will notify you when the new run is ready.'
            : 'Keep working — we will notify you when it is ready.',
          duration: 8000,
        })
      } catch (error) {
        console.error('[Script Review] Failed to queue analysis:', error)
        toast.error(error instanceof Error ? error.message : 'Failed to start analysis')
        setIsGeneratingReviews(false)
        useStore.getState().setIsGeneratingReviews(false)
        setAnalysisHandoffOpen(false)
      } finally {
        analysisStartingRef.current = false
        setAnalysisStarting(false)
      }
    },
    [projectId, projectFilmingStyle, scriptAnalysisJob]
  )

  const handleGenerateReviews = async (
    targetDemographic?: string,
    options?: { filmingStyle?: GlobalFilmingStyle | null }
  ) => {
    const currentScript = scriptRef.current || script
    if (!currentScript || !projectId || analysisStartingRef.current) return

    const sceneCount = currentScript.script?.scenes?.length || 0
    setAnalysisEstimate(sceneCount ? Math.round((sceneCount / 10) * 40 + 45) : undefined)
    pendingAnalysisAudienceRef.current = targetDemographic
    pendingAnalysisFilmingStyleRef.current = options?.filmingStyle

    // First run explains the background handoff; afterwards the toast suffices.
    // If an analysis is already active, start still replaces it server-side.
    if (hasAcknowledgedAnalysisHandoff()) {
      await startScriptAnalysis(targetDemographic, options)
      return
    }
    setAnalysisHandoffOpen(true)
  }

  const handleAudienceHeaderClick = useCallback(() => {
    if (audienceReview?.overallScore == null) {
      if (!isGeneratingReviews) {
        void handleGenerateReviews()
      }
    } else {
      setShowReviewModal(true)
    }
  }, [audienceReview?.overallScore, isGeneratingReviews])

  // Debounced save function for scene analysis persistence
  // Prevents rapid-fire API calls when multiple state updates occur
  const debouncedSaveSceneAnalysis = useMemo(
    () => debounce(async (scriptData: any, metadata: any, _projId: string, changedSceneIds?: string[]) => {
      // Guard: Don't save if script has no scenes (prevents accidental data loss)
      const sceneCount = scriptData?.script?.scenes?.length || 0
      if (sceneCount === 0) {
        console.warn('[SceneAnalysis] Skipping save - no scenes in script data')
        return
      }
      
      try {
        // Persisting per-scene AR badges/scores is NOT a script edit; preserve
        // the server's scriptUpdatedAt instead of minting a new one, otherwise
        // saving AR's own results immediately flags the review as "Out of date".
        const liveScriptUpdatedAt = (
          projectRef.current?.metadata?.visionPhase as Record<string, any> | undefined
        )?.scriptUpdatedAt ?? metadata?.visionPhase?.scriptUpdatedAt
        const persistSceneIds =
          Array.isArray(changedSceneIds) && changedSceneIds.length > 0 && changedSceneIds.length < sceneCount
            ? changedSceneIds
            : undefined
        const scenesToSend = persistSceneIds
          ? (scriptData.script.scenes as any[]).filter((s: any, idx: number) => {
              const id = sceneIdentity(s) || `scene-${s?.sceneNumber || idx + 1}`
              return persistSceneIds.includes(id)
            })
          : scriptData.script.scenes
        const putScript = persistSceneIds
          ? { ...scriptData, script: { ...scriptData.script, scenes: scenesToSend } }
          : scriptData
        await serializedProjectSave({
            ...(persistSceneIds ? { partialSceneBatch: true } : {}),
            metadata: {
              visionPhase: {
                script: putScript,
                ...(typeof liveScriptUpdatedAt === 'string'
                  ? { scriptUpdatedAt: liveScriptUpdatedAt }
                  : {}),
              }
            }
          }, 'debouncedSaveSceneAnalysis', { refreshLiveScript: true, mintScriptUpdatedAt: false })
      } catch (err) {
        console.error('[SceneAnalysis] Failed to persist scene analysis:', err)
      }
    }, 1000), // 1 second debounce
    [serializedProjectSave]
  )
  
  // Cleanup debounced saves on unmount to prevent race conditions
  useEffect(() => {
    return () => {
      debouncedSaveSceneAnalysis.cancel()
      if (audioClipPersistDebounceRef.current) {
        clearTimeout(audioClipPersistDebounceRef.current)
      }
    }
  }, [debouncedSaveSceneAnalysis])

  // Memoized callback for persisting scene analysis from ScriptReviewModal
  // CRITICAL: This must be memoized to prevent infinite re-render loops
  // The callback is passed to ScriptReviewModal which has a useEffect dependency on it
  const handleSceneAnalysisComplete = useCallback((sceneAnalyses: Array<{
    sceneIndex: number
    analysis: {
      score: number
      pacing: 'slow' | 'moderate' | 'fast'
      tension: 'low' | 'medium' | 'high'
      characterDevelopment: 'minimal' | 'moderate' | 'strong'
      visualPotential: 'low' | 'medium' | 'high'
      notes: string
      recommendations: Array<string | Record<string, any>>
      appliedRecommendationIds?: string[]
      analyzedAt: string
    }
  }>) => {
    // STABILITY FIX: Read latest state from refs instead of closure-captured
    // `script` and `project`. This prevents the callback from being recreated
    // every time script/project state changes, which was causing the
    // ScriptReviewModal useEffect (audienceReview dep) to re-fire and
    // trigger redundant scene analysis persistence cycles.
    const currentScript = scriptRef.current
    const currentProject = projectRef.current
    
    // Persist scene-level analysis to each scene in the script
    if (!currentScript?.script?.scenes || sceneAnalyses.length === 0) return
    
    const updatedScenes = [...currentScript.script.scenes]
    const changedSceneIds: string[] = []
    let hasChanges = false
    
    for (const { sceneIndex, analysis } of sceneAnalyses) {
      if (sceneIndex >= 0 && sceneIndex < updatedScenes.length) {
        // Check if this is a score improvement (for delta display)
        const existingAnalysis = updatedScenes[sceneIndex].audienceAnalysis
        // If this scene already has an optimized analysis from the exact same review timestamp,
        // keep the pruned recommendations and appliedRecommendationIds instead of overwriting them.
        if (
          existingAnalysis?.analyzedAt &&
          analysis.analyzedAt &&
          existingAnalysis.analyzedAt === analysis.analyzedAt &&
          (existingAnalysis.optimizedAt ||
            (Array.isArray(existingAnalysis.appliedRecommendationIds) &&
              existingAnalysis.appliedRecommendationIds.length > 0))
        ) {
          continue
        }
        const previousScore = existingAnalysis?.score
        const preservedApplied = mergeAppliedRecommendationIds(
          preserveAppliedRecommendationIds(existingAnalysis, analysis.recommendations || []),
          (analysis as { appliedRecommendationIds?: string[] }).appliedRecommendationIds || []
        )
        const filteredRecommendations = Array.isArray(analysis.recommendations)
          ? analysis.recommendations.filter(
              (rec: unknown, idx: number) =>
                !preservedApplied.includes(recommendationId(rec, idx))
            )
          : []

        // Skip scenes whose persisted audienceAnalysis already matches this review so
        // opening a project with an existing review does NOT fire a redundant 3-batch PUT on mount.
        const existingRecsLen = Array.isArray(existingAnalysis?.recommendations)
          ? existingAnalysis.recommendations.length
          : 0
        const existingAppliedLen = Array.isArray(existingAnalysis?.appliedRecommendationIds)
          ? existingAnalysis.appliedRecommendationIds.length
          : 0
        if (
          existingAnalysis &&
          existingAnalysis.analyzedAt === analysis.analyzedAt &&
          existingAnalysis.score === analysis.score &&
          existingAnalysis.pacing === analysis.pacing &&
          existingAnalysis.tension === analysis.tension &&
          existingAnalysis.characterDevelopment === analysis.characterDevelopment &&
          existingAnalysis.visualPotential === analysis.visualPotential &&
          existingAnalysis.notes === analysis.notes &&
          existingRecsLen === filteredRecommendations.length &&
          existingAppliedLen === preservedApplied.length
        ) {
          continue
        }

        updatedScenes[sceneIndex] = {
          ...updatedScenes[sceneIndex],
          audienceAnalysis: {
            ...analysis,
            recommendations: filteredRecommendations,
            appliedRecommendationIds: preservedApplied,
            previousScore: previousScore !== undefined && previousScore !== analysis.score
              ? previousScore
              : undefined
          }
        }
        changedSceneIds.push(
          sceneIdentity(updatedScenes[sceneIndex]) ||
            `scene-${updatedScenes[sceneIndex]?.sceneNumber || sceneIndex + 1}`
        )
        hasChanges = true
      }
    }
    
    if (hasChanges) {
      const updatedScript = {
        ...currentScript,
        script: {
          ...currentScript.script,
          scenes: updatedScenes
        }
      }
      scriptRef.current = updatedScript
      setScript(updatedScript)
      
      // Auto-save scene analysis to database with debounce (no toast - silent save)
      debouncedSaveSceneAnalysis(updatedScript, currentProject?.metadata, projectId, changedSceneIds)
    }
  }, [projectId, debouncedSaveSceneAnalysis])

  // ============================================================================
  // UNIFIED SIDEBAR DATA - Populate global sidebar with Production phase data
  // ============================================================================
  
  // Compute sidebar data for the unified GlobalSidebar
  // Director review removed - user is the director. Only Audience Resonance is shown.
  const sidebarReviewScores = useMemo(() => {
    return {
      director: null, // Deprecated - user is the director
      audience: audienceReview?.overallScore ?? null
    }
  }, [audienceReview?.overallScore])
  
  // Compute audience review details for sidebar chart/demographic/emotional impact
  const sidebarAudienceReviewDetails = useMemo(() => {
    return {
      categories: audienceReview?.categories || [],
      targetDemographic: audienceReview?.targetDemographic,
      emotionalImpact: audienceReview?.emotionalImpact
    }
  }, [audienceReview?.categories, audienceReview?.targetDemographic, audienceReview?.emotionalImpact])

  const directionReadiness = useMemo(
    () => getScriptDirectionReadiness(script?.script?.scenes || []),
    [script?.script?.scenes]
  )

  const sidebarProjectStats = useMemo(() => {
    const scriptScenes = normalizeScenes(script)
    const sceneCount = Array.isArray(scriptScenes) ? scriptScenes.length : 0
    const castCount = Array.isArray(characters) ? characters.length : 0
    const durationMinutes = Math.round(Array.isArray(scriptScenes) ? scriptScenes.reduce((sum: number, s: any) => sum + (s.estimatedDuration || s.duration || 15), 0) / 60 : 0)
    const imageCredits = sceneCount * 5
    const charCredits = castCount * 2
    const audioCredits = sceneCount * 1
    const estimatedCredits = imageCredits + charCredits + audioCredits
    
    return { sceneCount, castCount, durationMinutes, estimatedCredits }
  }, [script, characters])

  /** Merged storyboard scenes for gallery/player (unifies script + legacy visionPhase.scenes). */
  const storyboardGalleryScenes = useMemo(
    () =>
      resolveStoryboardScenes({
        script,
        visionPhaseScenes: isExpressRunning
          ? undefined
          : project?.metadata?.visionPhase?.scenes,
      }),
    [script, isExpressRunning, project?.metadata?.visionPhase?.scenes]
  )
  
  const sidebarProgressData = useMemo(() => {
    const scriptScenes = normalizeScenes(script)
    const isScenesArray = Array.isArray(scriptScenes)
    const sceneCount = isScenesArray ? scriptScenes.length : 0
    const hasFilmTreatment = !!(project?.metadata?.filmTreatment || project?.metadata?.filmTreatmentVariant)
    const hasScreenplay = sceneCount > 0
    const refLibraryCount = (Array.isArray(sceneReferences) ? sceneReferences.length : 0) + (Array.isArray(objectReferences) ? objectReferences.length : 0)
    const scenesWithImages = isScenesArray ? scriptScenes.filter((s: any) => s.imageUrl).length : 0
    const scenesWithAudio = isScenesArray ? scriptScenes.filter((s: any) => 
      s.narrationAudioUrl || s.dialogueAudio?.en?.length || (Array.isArray(s.dialogueAudio) && s.dialogueAudio.length)
    ).length : 0
    const imageProgress = sceneCount > 0 ? Math.round((scenesWithImages / sceneCount) * 100) : 0
    const audioProgress = sceneCount > 0 ? Math.round((scenesWithAudio / sceneCount) * 100) : 0
    
    return { hasFilmTreatment, hasScreenplay, sceneCount, refLibraryCount, imageProgress, audioProgress }
  }, [script, project?.metadata, sceneReferences, objectReferences])
  
  // Push data to global sidebar via store
  useSidebarData({
    reviewScores: sidebarReviewScores,
    audienceReviewDetails: sidebarAudienceReviewDetails,
    projectStats: sidebarProjectStats,
    progressData: sidebarProgressData
  })
  
  // Register quick action handlers for the global sidebar
  // These handlers are called when user clicks quick action buttons in the sidebar
  useSidebarQuickActions(useMemo(() => ({
    'goto-bookmark': handleJumpToBookmark,
    'scene-gallery': () => openScreeningRoomFromVisionUi(),
    'screening-room': () => openScreeningRoomFromVisionUi(),
    'update-reviews': handleGenerateReviews,
    'review-analysis': () => setShowReviewModal(true),
    'review-treatment': () => setShowTreatmentReview(true),
  }), [handleJumpToBookmark, handleGenerateReviews, openScreeningRoomFromVisionUi]))
  
  // Refs to hold latest handlers for event listeners (avoids stale closures)
  const handlersRef = useRef({
    jumpToBookmark: handleJumpToBookmark,
    generateReviews: handleGenerateReviews,
  })
  
  // Keep refs updated with latest handlers
  useEffect(() => {
    handlersRef.current = {
      jumpToBookmark: handleJumpToBookmark,
      generateReviews: handleGenerateReviews,
    }
  }, [handleJumpToBookmark, handleGenerateReviews])
  
  // Listen for custom events from header dropdowns (Guide and Actions)
  // These events are dispatched by ScriptPanel dropdown menus
  useEffect(() => {
    const eventHandlers: Record<string, () => void> = {
      // Actions dropdown events
      'production:goto-bookmark': () => handlersRef.current.jumpToBookmark(),
      'production:scene-gallery': () => openScreeningRoomFromVisionUi(),
      'production:screening-room': () => setProductionViewWithUrl('screening'),
      'production:streams': () => setProductionViewWithUrl('streams'),
      'production:render-all': () => setProductionViewWithUrl('streams'),
      'production:publish': () => {
        setProductionViewWithUrl('streams')
        setPackageShipSignal((n) => n + 1)
      },
      'screening-room:preview': () => setProductionViewWithUrl('screening'),
      'screening-room:assemble': () => setProductionViewWithUrl('streams'),
      'screening-room:publish': () => {
        setProductionViewWithUrl('streams')
        setPackageShipSignal((n) => n + 1)
      },
      'studio:open-promo': () => openPromo(),
      'screening-room:create-screening': () => setProductionViewWithUrl('screening'),
      'production:update-reviews': () => handlersRef.current.generateReviews(),
      'production:review-analysis': () => setShowReviewModal(true),
      'production:assign-voices': () => openReferenceLibrary('cast'),
      'production:review-treatment': () => setShowTreatmentReview(true),
      // Guide dropdown events
      'vision:scenes': () => {
        // Scroll to first scene
        const firstScene = document.getElementById('scene-0')
        if (firstScene) {
          firstScene.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
      },
      'vision:characters': () => {
        openReferenceLibrary('cast')
      },
      'vision:locations': () => {
        openReferenceLibrary('locations')
      },
      'vision:objects': () => {
        openReferenceLibrary('object')
      },
      'vision:script-preview': () => openScreeningRoomFromVisionUi(),
      'vision:gallery': () => openScreeningRoomFromVisionUi(),
      'vision:cost-estimate': () => {
        // Show cost calculator modal (dispatches event for ScriptPanel to handle)
        window.dispatchEvent(new CustomEvent('open-cost-calculator'))
      },
    }
    
    // Create event handler functions
    const eventListeners = Object.entries(eventHandlers).map(([eventName, handler]) => {
      const listener = () => handler()
      window.addEventListener(eventName, listener)
      return { eventName, listener }
    })
    
    // Cleanup
    return () => {
      eventListeners.forEach(({ eventName, listener }) => {
        window.removeEventListener(eventName, listener)
      })
    }
  }, [openScreeningRoomFromVisionUi, openReferenceLibrary, openPromo, setProductionViewWithUrl])
  // ============================================================================

  const loadProject = async (
    skipAutoGeneration: boolean = false,
    options?: { quiet?: boolean }
  ) => {
    if (!options?.quiet) {
      setInitialLoadComplete(false)
      setProjectLoadError(null)
    }
    try {
      // Phase 1: fetch lite project metadata and production takes in parallel
      // to eliminate the sequential network + DB roundtrip waterfall.
      const bookmarkSeqAtLoadStart = bookmarkMutationSeqRef.current
      const cacheBuster = `_t=${Date.now()}`
      const [res, productionRes] = await Promise.all([
        fetch(`/api/projects/${projectId}?lite=true&${cacheBuster}`, {
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache',
            'Expires': '0'
          }
        }),
        fetch(`/api/projects/${projectId}/production`, {
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache',
          },
        }).catch(() => null),
      ])

      if (!res.ok) {
        const errorText = await res.text()
        console.error('[Load Project] Error response:', errorText)
        let parsedError: { error?: string; details?: string; code?: string } | null = null
        try {
          parsedError = JSON.parse(errorText)
        } catch {
          parsedError = null
        }
        const serverMessage =
          parsedError?.error || `Failed to load project: ${res.status} ${res.statusText}`.trim()
        setProjectLoadError({
          message: serverMessage,
          details: parsedError?.details,
          code: parsedError?.code,
          status: res.status,
        })
        throw new Error(serverMessage)
      }
      
      const contentType = res.headers.get('content-type')
      if (!contentType?.includes('application/json')) {
        const text = await res.text()
        console.error('[Load Project] Non-JSON response:', text.substring(0, 500))
        throw new Error('Server returned non-JSON response')
      }
      
      const data = await res.json()
      
      const rawProj = data.project || data
      if (productionRes && productionRes.ok) {
        try {
          const productionData = await productionRes.json()
          const production = productionData.production
          if (production && typeof production === 'object') {
            rawProj.metadata = {
              ...rawProj.metadata,
              visionPhase: {
                ...rawProj.metadata?.visionPhase,
                production,
              },
            }
          }
        } catch (productionError) {
          console.warn('[Load Project] Production fetch failed (non-fatal):', productionError)
        }
      } else {
        console.warn('[Load Project] Production GET skipped:', productionRes?.status ?? 'network_error')
      }
      // Normalize Postgres JSONB key order in script dialogue/segments before capturing
      // the server baseline so `sanitizeScriptDialogueLines` does not reorder keys on
      // every scene and cause delta saves to re-upload all 26 unchanged scenes.
      if (rawProj?.metadata?.visionPhase?.script) {
        sanitizeScriptDialogueLines(rawProj.metadata.visionPhase.script)
      }
      // Capture raw server-loaded metadata & production baseline BEFORE client migrations
      // so delta saves only upload scenes & slices that actually changed.
      saveBaselineRef.current = captureSaveBaselineFromMetadata(rawProj.metadata)

      const bookmarkChangedDuringLoad =
        bookmarkMutationSeqRef.current !== bookmarkSeqAtLoadStart ||
        pendingBookmarkSaveCountRef.current > 0
      const { project: proj, preservedBookmark } =
        mergeFetchedProjectPreservingPendingBookmark(rawProj, {
          bookmarkChangedDuringFetch: bookmarkChangedDuringLoad,
          pendingBookmark: sceneBookmarkRef.current,
        })
      if (preservedBookmark && pendingBookmarkSaveCountRef.current === 0) {
        saveBaselineRef.current.visionKeyDigests.set(
          'bookmark',
          fastJsonFingerprint(sceneBookmarkRef.current ?? null)
        )
      }

      const liteMode = !!data.liteMode
      const base64Size = typeof data.base64Size === 'number' ? data.base64Size : 0
      const skipLitePersist = liteMode && base64Size > 0

      if (skipLitePersist) {
        console.log(
          `[Load Project] Lite mode: deferring ${Math.round(base64Size / 1024)}KB of image data to Phase 2`
        )
        hydrationAttemptedRef.current = false
        setNeedsImageHydration(true)
      } else {
        setNeedsImageHydration(false)
      }

      const markDeferredPersist = () => {
        if (skipLitePersist) pendingPersistAfterHydrationRef.current = true
      }

      const queuePersist = (body: Record<string, any>, label: string) => {
        if (skipLitePersist) {
          markDeferredPersist()
          return
        }
        void serializedProjectSave(body, label).catch((error) => {
          console.warn(`[Load Project] Background save failed (${label}):`, error)
        })
      }

      projectRef.current = proj
      setProject(proj)
      // Keep global store in sync so Final Cut / sidebar links that rely on `currentProject` work
      useStore.getState().setCurrentProject(proj)
      
      // Fetch series info in background (non-blocking)
      if (proj.series_id) {
        void fetch(`/api/series/${proj.series_id}`)
          .then(async (seriesRes) => {
            if (!seriesRes.ok) return
            const seriesData = await seriesRes.json()
            setSeriesInfo({
              seriesTitle: seriesData.series?.title || seriesData.title || 'Untitled Series',
              episodeNumber: proj.episode_number || 1,
              seriesBibleVersion: seriesData.series?.production_bible?.version,
            })
            const seriesRecord = seriesData.series || seriesData
            const seriesMeta = (seriesRecord?.metadata || {}) as Record<string, unknown>
            const seriesDef = seriesMeta.audienceDefinition as
              | Partial<AudienceDefinition>
              | undefined
            const seriesAudienceText =
              (seriesDef?.description as string | undefined) ||
              (seriesRecord?.targetAudience as string | undefined) ||
              (seriesRecord?.target_audience as string | undefined)
            if (seriesDef?.description || seriesAudienceText) {
              setSeriesAudienceDefinition(
                createAudienceDefinition({
                  ...(seriesDef || {}),
                  description: seriesDef?.description || seriesAudienceText || '',
                  source: 'series',
                })
              )
            } else {
              setSeriesAudienceDefinition(null)
            }
          })
          .catch((seriesError) => {
            console.error('[Load Series] Failed to load series info:', seriesError)
          })
      } else {
        setSeriesInfo(null)
        setSeriesAudienceDefinition(null)
      }
      
      // DEBUG: Log loaded scene assets from BOTH locations
      const loadedScenesFromVisionPhase = proj.metadata?.visionPhase?.scenes || []
      const loadedScenesFromScript = proj.metadata?.visionPhase?.script?.script?.scenes || []
      
      // Load image quality setting from project metadata
      if (proj.metadata?.imageQuality) {
        setImageQuality(proj.metadata.imageQuality)
      }
      
      // Load BYOK settings from project metadata
      if (proj.metadata?.byokSettings) {
        setBYOKSettings(proj.metadata.byokSettings)
        // Update ttsProvider from BYOK settings
        setTtsProvider(proj.metadata.byokSettings.audioProvider)
      }
      
      // Load existing Vision data if available
      const visionPhase = proj.metadata?.visionPhase
      console.log('[loadProject] visionPhase loaded:', {
        hasVisionPhase: !!visionPhase,
        hasScript: !!visionPhase?.script,
        hasScriptScriptScenes: !!visionPhase?.script?.script?.scenes,
        scriptScriptScenesLength: visionPhase?.script?.script?.scenes?.length,
        hasScenes: !!visionPhase?.scenes,
        scenesLength: visionPhase?.scenes?.length,
        hasCharacters: !!visionPhase?.characters,
        charactersLength: visionPhase?.characters?.length
      })
      if (visionPhase) {
        let loadedScript: any = visionPhase.script ?? null
        let hasLoadMigration = false
        let finalMetadata: Record<string, any> | null = null

        if (visionPhase.script) {
          // Migrate audio structure if needed
          const { migrateScriptAudio } = await import('@/lib/audio/audioMigration')
          const { script: migratedScript, needsMigration } = migrateScriptAudio(visionPhase.script)
          
          console.log('[loadProject] Script after migration:', {
            hasScript: !!migratedScript,
            hasScriptScenes: !!migratedScript?.script?.scenes,
            scriptScenesLength: migratedScript?.script?.scenes?.length,
            needsMigration
          })
          
          // Segmented-script migration: convert flat dialogue + production segments
          // into script.scenes[i].segments[] with stable lineIds. Idempotent.
          const { migrateProjectToSegmented } = await import('@/lib/script/migrateToSegmented')
          const interimMetadata = {
            ...proj.metadata,
            visionPhase: { ...visionPhase, script: migratedScript },
          }
          const segmentMigration = migrateProjectToSegmented(interimMetadata)
          const {
            migrateProjectToBeats,
            migrateProjectBeatsToStartFrameOnly,
            migrateProjectBeatSetContext,
          } = await import('@/lib/script/beatMigration')
          const beatMigration = migrateProjectToBeats(segmentMigration.metadata)
          const startFrameMigration = migrateProjectBeatsToStartFrameOnly(beatMigration.metadata)
          const setContextMigration = migrateProjectBeatSetContext(startFrameMigration.metadata)
          finalMetadata = setContextMigration.metadata
          const finalScript = finalMetadata.visionPhase?.script ?? migratedScript
          loadedScript = finalScript

          // Only persist beatMigration back to Postgres when legacy beatless scenes were actually
          // converted (`migratedSceneCount > 0`). Modern beat-first projects already have beats[]
          // on every scene; GET's response slimming (stripping versionPrompts/versionArrays) makes
          // `beatMigration.changed` perpetually true, firing 5 multi-MB PUT batches on every open.
          const beatMigrationNeedsPersist = beatMigration.migratedSceneCount > 0

          if (
            needsMigration ||
            segmentMigration.changed ||
            beatMigrationNeedsPersist ||
            startFrameMigration.changed ||
            setContextMigration.changed
          ) {
            if (segmentMigration.changed) {
              console.log('[loadProject] Segmented-script migration applied:', {
                migratedSceneCount: segmentMigration.migratedSceneCount,
                alreadyMigratedSceneCount: segmentMigration.alreadyMigratedSceneCount,
                audioEntriesRewritten: segmentMigration.audioEntriesRewritten,
                translationLinesWritten: segmentMigration.translationLinesWritten,
              })
            }
            if (beatMigrationNeedsPersist) {
              console.log('[loadProject] Shot-first migration applied:', {
                migratedSceneCount: beatMigration.migratedSceneCount,
              })
            }
            if (startFrameMigration.changed) {
              console.log('[loadProject] Start-frame-only migration applied:', {
                migratedSceneCount: startFrameMigration.migratedSceneCount,
              })
            }
            if (setContextMigration.changed) {
              console.log('[loadProject] Shot set-context cleanup applied:', {
                migratedSceneCount: setContextMigration.migratedSceneCount,
              })
            }
            hasLoadMigration = true
          }
          
          const sanitizedFinalScript = sanitizeScriptDialogueLines(finalScript)
          setScript(sanitizedFinalScript)
          if (!hasLoadMigration && beatMigration.changed) {
            // Re-baseline digests after in-memory beat key-order normalization (migratedSceneCount === 0)
            // so later delta saves don't treat untouched scenes as dirty and split into multi-batch PUTs.
            saveBaselineRef.current = captureSaveBaselineFromMetadata({
              ...finalMetadata,
              visionPhase: {
                ...(finalMetadata?.visionPhase || {}),
                script: sanitizedFinalScript,
              },
            })
            if (preservedBookmark && pendingBookmarkSaveCountRef.current === 0) {
              saveBaselineRef.current.visionKeyDigests.set(
                'bookmark',
                fastJsonFingerprint(sceneBookmarkRef.current ?? null)
              )
            }
          }
        }
        
        // Load existing reviews
        if (visionPhase.reviews) {
          setDirectorReview(visionPhase.reviews.director || null)
          setAudienceReview(visionPhase.reviews.audience || null)
          setReviewsOutdated(false)
        }
        
        // Process characters first (needed for dialogue migration)
        let charactersWithIds: any[] = []
        if (visionPhase.characters) {
          // Ensure character roles are preserved (default to supporting if not specified)
          const charactersWithRole = visionPhase.characters.map((c: any) => {
            const char = {
              ...c,
              role: c.role || 'supporting'
            }
            
            // FIX: Detect and correct provider mismatch
            if (char.voiceConfig && char.voiceConfig.provider === 'elevenlabs') {
              // Check if voiceId looks like a Google voice (contains "Studio" or starts with language code)
              const isGoogleVoice = char.voiceConfig.voiceId?.includes('Studio') || 
                                    /^[a-z]{2}-[A-Z]{2}/.test(char.voiceConfig.voiceId)
              
              if (isGoogleVoice) {
                console.warn(`[Load Project] Fixing provider mismatch for ${char.name}: ${char.voiceConfig.voiceId} is Google voice but marked as ElevenLabs`)
                char.voiceConfig = {
                  ...char.voiceConfig,
                  provider: 'google'
                }
              }
            }

            // FIX: ElevenLabs library voice ids incorrectly marked google (e.g. after Gemini TTS experiments)
            if (char.voiceConfig && char.voiceConfig.provider === 'google') {
              const vid = char.voiceConfig.voiceId || ''
              const looksLikeElevenLabsLibrary =
                vid.length >= 20 &&
                vid.length <= 24 &&
                /^[a-zA-Z0-9]+$/.test(vid) &&
                !vid.startsWith('gemini')
              if (looksLikeElevenLabsLibrary) {
                console.warn(
                  `[Load Project] Fixing provider for ${char.name}: ElevenLabs-style voice id marked as google (${vid})`
                )
                char.voiceConfig = {
                  ...char.voiceConfig,
                  provider: 'elevenlabs',
                }
              }
            }
            
            return char
          })
          
          // Persist any automatic provider corrections back to the project
          const needsSaving = charactersWithRole.some((c: any) => {
            const orig = visionPhase.characters.find((o: any) => o.name === c.name)
            return (
              orig?.voiceConfig &&
              c.voiceConfig &&
              orig.voiceConfig.provider !== c.voiceConfig.provider
            )
          })

          if (needsSaving) {
            console.log('[Load Project] Saving voice config fix, preserving script:', {
              hasScript: !!visionPhase.script,
              sceneCount: visionPhase.script?.script?.scenes?.length || 0
            })
            queuePersist(
              visionPhasePut({ characters: charactersWithRole }),
              'loadProject-voiceConfigFix'
            )
          }

          // MIGRATION: Ensure all characters have UUIDs
          charactersWithIds = charactersWithRole.map((c: any) => ({
            ...c,
            id: c.id || uuidv4() // Assign UUID if missing
          }))
          
          // Check if any characters needed UUIDs
          const needsIdMigration = charactersWithIds.some((c: any, idx: number) => 
            c.id !== charactersWithRole[idx].id
          )
          
          if (needsIdMigration) {
            console.log('[Load Project] Saving character ID migration, preserving script:', {
              hasScript: !!visionPhase.script,
              sceneCount: visionPhase.script?.script?.scenes?.length || 0
            })
            queuePersist(
              visionPhasePut({ characters: charactersWithIds }),
              'loadProject-characterIdMigration'
            )
          }

          // MIGRATION: Deduplicate wardrobes within each character
          // Fixes bug where legacy migration created a "Default Outfit" alongside
          // the first user-added wardrobe when both shared the same description
          let needsWardrobeDedup = false
          charactersWithIds = charactersWithIds.map((c: any) => {
            if (!c.wardrobes || !Array.isArray(c.wardrobes) || c.wardrobes.length <= 1) return c
            
            // Deduplicate by description (normalized) — keep the one with more data (images, sceneNumbers)
            const seen = new Map<string, any>()
            for (const w of c.wardrobes) {
              const key = (w.description || '').trim().toLowerCase()
              if (!key) {
                // Keep wardrobes with empty descriptions (shouldn't happen, but safe)
                seen.set(w.id, w)
                continue
              }
              const existing = seen.get(key)
              if (existing) {
                // Merge: keep the one with more data (costume images, sceneNumbers)
                needsWardrobeDedup = true
                const existingScore = (existing.fullBodyUrl ? 10 : 0) + (existing.headshotUrl ? 5 : 0) + (existing.sceneNumbers?.length || 0)
                const currentScore = (w.fullBodyUrl ? 10 : 0) + (w.headshotUrl ? 5 : 0) + (w.sceneNumbers?.length || 0)
                if (currentScore > existingScore) {
                  // Current wardrobe has more data — replace, preserving isDefault from either
                  seen.set(key, { ...w, isDefault: w.isDefault || existing.isDefault })
                } else {
                  // Existing has more data — merge sceneNumbers and isDefault
                  seen.set(key, { 
                    ...existing, 
                    isDefault: existing.isDefault || w.isDefault,
                    sceneNumbers: [...new Set([...(existing.sceneNumbers || []), ...(w.sceneNumbers || [])])]
                  })
                }
              } else {
                seen.set(key, w)
              }
            }
            
            const deduped = Array.from(seen.values())
            if (deduped.length < c.wardrobes.length) {
              console.log(`[Load Project] Deduplicated wardrobes for ${c.name}: ${c.wardrobes.length} → ${deduped.length}`)
              // Ensure exactly one default
              if (!deduped.some((w: any) => w.isDefault) && deduped.length > 0) {
                deduped[0].isDefault = true
              }
              return { ...c, wardrobes: deduped }
            }
            return c
          })
          
          if (needsWardrobeDedup) {
            console.log('[Load Project] Saving wardrobe deduplication')
            queuePersist(
              visionPhasePut({ characters: charactersWithIds }),
              'loadProject-wardrobeDedup'
            )
          }

          // Ensure narrator character exists so voice can be configured independently
          const narratorCharacter = ensureNarratorCharacter(charactersWithIds, narrationVoice || undefined)
          const charactersWithNarrator = charactersWithIds.some(c => c.type === 'narrator') 
            ? charactersWithIds 
            : [...charactersWithIds, narratorCharacter]
          
          // Filter out deprecated description characters
          const charactersFiltered = charactersWithNarrator.filter(c => c.type !== 'description')
          
          setCharacters(charactersFiltered)
          
          // Sync narration voice from narrator character (single source of truth)
          const narratorChar = charactersFiltered.find(c => c.type === 'narrator')
          if (narratorChar?.voiceConfig) {
            const finalNarratorVoice = narratorChar.voiceConfig
            setNarrationVoice(finalNarratorVoice)
            
                        // Save to visionPhase.narrationVoice for backward compatibility
            if (!visionPhase.narrationVoice || visionPhase.narrationVoice.voiceId !== narratorChar.voiceConfig.voiceId) {
              queuePersist(
                visionPhasePut({ narrationVoice: narratorChar.voiceConfig }),
                'loadProject-narrationVoiceSync'
              )
            }
          }

          // Sync description voice from dedicated character
          const descriptionChar = charactersWithIds.find(c => c.type === 'description')
          if (descriptionChar?.voiceConfig) {
            const finalDescriptionVoice = descriptionChar.voiceConfig
            setDescriptionVoice(finalDescriptionVoice)

            if (!visionPhase.descriptionVoice || visionPhase.descriptionVoice.voiceId !== descriptionChar.voiceConfig.voiceId) {
              queuePersist(
                visionPhasePut({ descriptionVoice: descriptionChar.voiceConfig }),
                'loadProject-descriptionVoiceSync'
              )
            }
          }
        }
        if (loadedScript?.script?.scenes?.length || visionPhase.scenes?.length) {
          // Validate and clean audio on canonical script scenes (not stale visionPhase.scenes copy)
          const { validateAndCleanSceneAudio } = await import('@/lib/audio/cleanupAudio');
          const sourceScenes =
            loadedScript?.script?.scenes || visionPhase.scenes || [];
          let allDeletedUrls: string[] = [];
          const cleanedScenes = sourceScenes.map((scene: any) => {
            const { cleanedScene, deletedUrls } = validateAndCleanSceneAudio(scene);
            if (deletedUrls.length > 0) {
              allDeletedUrls = [...allDeletedUrls, ...deletedUrls];
            }
            return cleanedScene;
          });

          // If any stale audio files were found and removed, delete them from blob storage
          if (allDeletedUrls.length > 0) {
            console.log(`[loadProject] Deleting ${allDeletedUrls.length} stale audio file(s)`);
            fetch('/api/blobs/delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ urls: allDeletedUrls }),
            });
          }

          // MIGRATION: Add characterId to dialogue if missing
          const scenesWithCharacterIds = cleanedScenes.map((scene: any) => ({
            ...scene,
            dialogue: scene.dialogue?.map((d: any) => {
              if (d.characterId) return d // Already has ID
              
              // Find character by name and add ID
              const matchedChar = charactersWithIds?.find((c: any) => 
                c.name.toLowerCase() === d.character.toLowerCase()
              )
              
              return {
                ...d,
                characterId: matchedChar?.id
              }
            })
          }))
          
          const priorScenes =
            loadedScript?.script?.scenes || visionPhase.scenes || [];

          const resolvedScenes = resolveStoryboardScenes({
            script: loadedScript
              ? {
                  ...loadedScript,
                  script: { ...loadedScript.script, scenes: scenesWithCharacterIds },
                  scenes: scenesWithCharacterIds,
                }
              : { script: { scenes: scenesWithCharacterIds }, scenes: scenesWithCharacterIds },
            visionPhaseScenes: visionPhase.scenes,
          })

          const canonicalMediaScore = totalStoryboardMediaScore(scenesWithCharacterIds)
          const resolvedMediaScore = totalStoryboardMediaScore(resolvedScenes)
          const needsMediaMergePersist = resolvedMediaScore > canonicalMediaScore

          const rawFinalScenes = needsMediaMergePersist ? resolvedScenes : scenesWithCharacterIds
          const { scenes: finalScenes, changed: renumberedOnLoad } =
            syncSequentialSceneNumbers(rawFinalScenes)

          // Check if any dialogue needed characterId migration, audio cleanup, media merge, or scene numbering repair
          const needsScenePersist =
            allDeletedUrls.length > 0 ||
            needsMediaMergePersist ||
            renumberedOnLoad ||
            finalScenes.some((scene: any, sceneIdx: number) =>
              scene.dialogue?.some((d: any, dIdx: number) =>
                d.characterId !== priorScenes[sceneIdx]?.dialogue?.[dIdx]?.characterId
              )
            )

          if (needsScenePersist) {
            const nextScript = loadedScript
              ? {
                  ...loadedScript,
                  script: {
                    ...loadedScript.script,
                    scenes: finalScenes,
                  },
                }
              : loadedScript

            const sanitizedNextScript = nextScript
              ? sanitizeScriptDialogueLines(nextScript)
              : loadedScript
            if (nextScript) {
              loadedScript = sanitizedNextScript
              setScript(sanitizedNextScript)
            }
            setScenes(finalScenes)

            updateProjectState({
              scenes: finalScenes,
              script: sanitizedNextScript,
            })

            if (hasLoadMigration && finalMetadata) {
              finalMetadata = {
                ...finalMetadata,
                visionPhase: {
                  ...(finalMetadata?.visionPhase || {}),
                  scenes: finalScenes,
                  script: sanitizedNextScript,
                },
              }
              queuePersist(
                { metadata: finalMetadata, persistProduction: true },
                'loadProject-migration'
              )
              hasLoadMigration = false
            } else {
              queuePersist(
                visionPhasePut({
                  scenes: finalScenes,
                  script: sanitizedNextScript,
                }),
                'loadProject-mediaRepair'
              )
            }
          } else {
            setScenes(finalScenes)
          }
        }

        if (hasLoadMigration && finalMetadata) {
          queuePersist(
            { metadata: finalMetadata, persistProduction: true },
            'loadProject-migration'
          )
          hasLoadMigration = false
        }
        
        // Handle case where there are no characters but narrationVoice exists
        if (!visionPhase.characters && visionPhase.narrationVoice) {
          let correctedNarrationVoice = visionPhase.narrationVoice
          
          // FIX: Detect and correct provider mismatch for narration voice
          if (correctedNarrationVoice.provider === 'elevenlabs') {
            const isGoogleVoice = correctedNarrationVoice.voiceId?.includes('Studio') || 
                                  /^[a-z]{2}-[A-Z]{2}/.test(correctedNarrationVoice.voiceId)
            
            if (isGoogleVoice) {
              console.warn(`[Load Project] Fixing narration provider mismatch: ${correctedNarrationVoice.voiceId} is Google voice but marked as ElevenLabs`)
              correctedNarrationVoice = {
                ...correctedNarrationVoice,
                provider: 'google'
              }
            }
          }

          if (correctedNarrationVoice.provider === 'google') {
            const vid = correctedNarrationVoice.voiceId || ''
            const looksLikeElevenLabsLibrary =
              vid.length >= 20 &&
              vid.length <= 24 &&
              /^[a-zA-Z0-9]+$/.test(vid) &&
              !vid.startsWith('gemini')
            if (looksLikeElevenLabsLibrary) {
              console.warn(
                `[Load Project] Fixing narration provider: ElevenLabs-style voice id marked as google (${vid})`
              )
              correctedNarrationVoice = {
                ...correctedNarrationVoice,
                provider: 'elevenlabs',
              }
            }
          }

          const narrationNeedsSave =
            correctedNarrationVoice.provider !== visionPhase.narrationVoice.provider

          if (narrationNeedsSave) {
            queuePersist(
              visionPhasePut({ narrationVoice: correctedNarrationVoice }),
              'loadProject-narrationVoiceConfig'
            )
          }
          
          setNarrationVoice(correctedNarrationVoice)
        }
        
        // Update generation progress to reflect saved state
        setGenerationProgress({
          script: { 
            complete: visionPhase.scriptGenerated || false, 
            progress: visionPhase.scriptGenerated ? 100 : 0,
            status: visionPhase.scriptGenerated ? 'Complete' : '',
            scenesGenerated: visionPhase.scriptGenerated ? (visionPhase.scenes?.length || 0) : 0,
            totalScenes: visionPhase.scenes?.length || 0,
            batch: 0
          },
          characters: { 
            complete: visionPhase.charactersGenerated || false, 
            progress: visionPhase.charactersGenerated ? 100 : 0,
            total: visionPhase.characters?.length || 0
          },
          scenes: { 
            complete: visionPhase.scenesGenerated || false, 
            progress: visionPhase.scenesGenerated ? 100 : 0,
            total: visionPhase.scenes?.length || 0
          }
        })
        
        // Check if script generation is complete (skip if explicitly requested)
        if (!skipAutoGeneration && !visionPhase.scriptGenerated) {
          // Defer generation until after hydration to prevent hydration mismatch
          // Use 500ms delay to allow Vercel serverless DB connection pool to warm up
          if (autoGenTimerRef.current) clearTimeout(autoGenTimerRef.current)
          autoGenTimerRef.current = setTimeout(() => {
            autoGenTimerRef.current = null
            if (!isGeneratingScriptRef.current) {
              void initiateGeneration(proj)
            }
          }, 500)
        }
      } else {
        // No Vision data yet, start generation (skip if explicitly requested)
        if (!skipAutoGeneration) {
          // Defer generation until after hydration to prevent hydration mismatch
          // Use 500ms delay to allow Vercel serverless DB connection pool to warm up
          if (autoGenTimerRef.current) clearTimeout(autoGenTimerRef.current)
          autoGenTimerRef.current = setTimeout(() => {
            autoGenTimerRef.current = null
            if (!isGeneratingScriptRef.current) {
              void initiateGeneration(proj)
            }
          }, 500)
        }
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      console.error('Failed to load project:', error)
      setProjectLoadError((prev) => prev ?? { message: msg || 'Failed to load project' })
      toast.error(msg || 'Failed to reload project data')
    } finally {
      setInitialLoadComplete(true)
    }
  }

  // Handler to regenerate script when scenes are empty (data recovery)
  const handleRegenerateScript = async () => {
    if (!project) return
    
    setIsRegeneratingScript(true)
    
    try {
      // First, clear the scriptGenerated flag in the database so generation will proceed
      const metadata = project.metadata || {}
      const visionPhase = metadata.visionPhase || {}
      
      // Clear scriptGenerated so generation runs. Do not null a long script first:
      // that delete is permanent if generation then returns only a title sequence.
      const storedSceneCount = visionPhase.script?.script?.scenes?.length || 0
      await fetch(`/api/projects/${projectId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: stringifyProjectPut({
          metadata: {
            ...metadata,
            visionPhase: {
              ...visionPhase,
              scriptGenerated: false,
              ...(storedSceneCount > 10 ? {} : { script: null }),
            }
          },
          ...(storedSceneCount > 10 ? {} : { confirmScriptReplace: true }),
        })
      })
      
      // Reload project to get fresh state
      await loadProject(true) // skip auto-generation
      
      // Create updated project reference with cleared flag
      const updatedProj = {
        ...project,
        metadata: {
          ...metadata,
          visionPhase: {
            ...visionPhase,
            scriptGenerated: false
          }
        }
      }
      
      // Now call generation with updated project. This button is an explicit
      // replace; generation still refuses a short result unless this flag is set.
      await initiateGeneration(updatedProj as Project, { confirmScriptReplace: true })
      
      // Reload to get the newly generated script
      await loadProject(true)
      
      const { toast } = await import('sonner')
      toast.success('Script regenerated successfully')
    } catch (error) {
      console.error('[Regenerate Script] Error:', error)
      const { toast } = await import('sonner')
      toast.error('Failed to regenerate script: ' + (error as Error).message)
    } finally {
      setIsRegeneratingScript(false)
    }
  }

  const initiateGeneration = async (
    proj: Project,
    options?: { confirmScriptReplace?: boolean }
  ) => {
    if (isGeneratingScriptRef.current) {
      console.log('[Vision] Script generation already in progress; skipping duplicate initiateGeneration call')
      return
    }
    if (autoGenTimerRef.current) {
      clearTimeout(autoGenTimerRef.current)
      autoGenTimerRef.current = null
    }
    isGeneratingScriptRef.current = true
    firstSceneHandoffDoneRef.current = false
    lastAdoptedPartialScenesCountRef.current = 0
    setIsGenerating(true)
    
    try {
      const visionPhase = proj.metadata?.visionPhase
      
      // ONLY generate script text (not images)
      if (!visionPhase?.scriptGenerated || options?.confirmScriptReplace) {
        void ensureBrowserNotificationPermission()
        // Wrap with execute for blocking overlay while Scene 1 generates;
        // once Scene 1 is persisted (`first-scene-ready`), the overlay hides
        // automatically so the user can review Scene 1 while the rest build in background.
        await execute(
          async () => {
            await generateScript(proj, options)
          },
          { 
            message: 'Writing Scene 1... Remaining scenes will continue in the background.',
            estimatedDuration: 20,
            operationType: 'script-generation'
          }
        )
        
        // Script data is now loaded via loadProject() in the complete handler
        // No need to set characters/scenes here as they're loaded from DB
      }
      
      // Mark progress complete (not generating images automatically)
      setGenerationProgress(prev => ({
        ...prev,
        characters: { complete: true, progress: 0, total: 0 },
        scenes: { complete: true, progress: 0, total: 0 }
      }))
    } catch (error) {
      console.error('[Vision] Generation error:', error)
      const errorMsg = (error as Error).message || 'Unknown error'
      const isFilmTreatmentError = errorMsg.toLowerCase().includes('film treatment') || errorMsg.toLowerCase().includes('no film treatment')
      
      try {
        const { toast } = require('sonner')
        if (isFilmTreatmentError) {
          // Specific handling for intermittent "No film treatment found" error
          toast.error('Film treatment not found — this may be a temporary issue.', {
            duration: 15000,
            action: {
              label: 'Retry',
              onClick: () => {
                // Reload project data and retry generation
                loadProject()
              }
            },
            description: 'Click Retry to reload project data and try again.'
          })
        } else {
          toast.error('Generation failed: ' + errorMsg, {
            duration: 10000,
            action: {
              label: 'Retry',
              onClick: () => {
                loadProject()
              }
            }
          })
        }
      } catch {}
    } finally {
      isGeneratingScriptRef.current = false
      setIsGenerating(false)
    }
  }

  const startScriptInceptionFollowups = (sceneCount: number) => {
    if (!projectId || sceneCount <= 0) return
    inceptionAbortRef.current?.abort()
    const controller = new AbortController()
    inceptionAbortRef.current = controller
    setInceptionRun({
      visible: true,
      finished: false,
      cancelled: false,
      phase: 'scene-direction',
      done: 0,
      total: sceneCount,
      failed: 0,
    })
    void (async () => {
      try {
        const followup = await runScriptInceptionFollowups({
          projectId,
          sceneCount,
          signal: controller.signal,
          onSceneDirectionProgress: (done, total) => {
            setInceptionRun((current) =>
              current
                ? { ...current, phase: 'scene-direction', done, total: total || current.total }
                : current
            )
          },
          onShotDirectionProgress: (done, total) => {
            setInceptionRun((current) =>
              current
                ? { ...current, phase: 'shot-direction', done, total: total || current.total }
                : current
            )
          },
          onSceneDirected: (directedIdx, directedScene) => {
            if (!directedScene || typeof directedScene !== 'object') return
            setScript((currentScript: any) => {
              if (!currentScript?.script?.scenes) return currentScript
              const updatedScenes = [...currentScript.script.scenes]
              if (!updatedScenes[directedIdx]) return currentScript
              updatedScenes[directedIdx] = mergeScenePreservingMedia(
                updatedScenes[directedIdx],
                directedScene
              )
              const updatedScript = {
                ...currentScript,
                script: { ...currentScript.script, scenes: updatedScenes },
              }
              scriptRef.current = updatedScript
              setProject((p: any) => {
                if (!p) return p
                const updated = {
                  ...p,
                  metadata: {
                    ...p.metadata,
                    visionPhase: {
                      ...p.metadata?.visionPhase,
                      script: updatedScript,
                      scenes: updatedScenes,
                    },
                  },
                }
                projectRef.current = updated
                return updated
              })
              return updatedScript
            })
          },
        })
        try {
          await loadProject(true, { quiet: true })
        } catch (reloadError) {
          console.warn('[Script inception] Reload after direction failed', reloadError)
        }
        const sceneProblems =
          followup.sceneDirection.failures + (followup.sceneDirection.error ? 1 : 0)
        const shotProblems = followup.shotDirection.failed
        const failed = sceneProblems + (shotProblems > 0 ? 1 : 0)
        const stoppedDuringShots = followup.shotDirection.scenesCompleted > 0
        setInceptionRun((current) =>
          current
            ? {
                ...current,
                finished: true,
                cancelled: followup.cancelled,
                failed,
                phase: followup.cancelled
                  ? stoppedDuringShots
                    ? 'shot-direction'
                    : 'scene-direction'
                  : 'done',
                done: followup.cancelled ? current.done : current.total,
              }
            : current
        )
        try {
          const { toast } = require('sonner')
          if (followup.cancelled) {
            toast.info('Script inception stopped. Direction already saved is kept.')
          } else if (followup.sceneDirection.error) {
            toast.warning(`Scene direction: ${followup.sceneDirection.error}`)
          } else if (sceneProblems > 0 || shotProblems > 0) {
            const parts = [
              sceneProblems > 0
                ? `${sceneProblems} scene direction${sceneProblems === 1 ? '' : 's'}`
                : '',
              shotProblems > 0
                ? `${shotProblems} shot${shotProblems === 1 ? '' : 's'}`
                : '',
            ].filter(Boolean)
            toast.warning(`Direction finished with ${parts.join(' and ')} to retry.`)
          } else {
            toast.success('Scene direction and shot direction are ready.')
          }
        } catch {}
      } catch (error) {
        console.error('[Script inception] Follow-up failed', error)
        setInceptionRun((current) =>
          current ? { ...current, finished: true, failed: current.failed + 1 } : current
        )
      }
    })()
  }

  const generateScript = async (
    proj: Project,
    options?: { confirmScriptReplace?: boolean }
  ): Promise<{ characters: any[], scenes: any[] } | null> => {
    try {
      console.log('[Vision] Generating script with progress tracking...')
      setGenerationProgress(prev => ({ 
        ...prev, 
        script: { complete: false, progress: 10, status: 'Starting...', scenesGenerated: 0, totalScenes: 0, batch: 0 }
      }))

      const response = await fetch('/api/vision/generate-script-v2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: proj.id,
          ...(options?.confirmScriptReplace ? { confirmScriptReplace: true } : {}),
        }),
      })
      
      if (!response.ok) {
        throw new Error('Script generation failed')
      }
      
      const reader = response.body?.getReader()
      const decoder = new TextDecoder()

      if (!reader) {
        throw new Error('No response stream')
      }

      let scriptData: any = null
      let sseBuffer = ''

      // Read SSE stream
      while (true) {
        const { done, value } = await reader.read()
        if (done) {
          sseBuffer += decoder.decode()
        } else {
          sseBuffer += decoder.decode(value, { stream: true })
        }

        const lines = sseBuffer.split('\n')
        sseBuffer = done ? '' : (lines.pop() ?? '')

        for (const rawLine of lines) {
          const line = rawLine.trim()
          if (line.startsWith('data: ')) {
            let data: any
            try {
              data = JSON.parse(line.slice(6))
            } catch (e) {
              console.error('[Vision] Parse error:', e)
              continue
            }

            if (data.type === 'progress') {
              // Use API's progress field if available (for estimated progress during Gemini call)
              // Otherwise calculate based on scenesGenerated (for actual scene parsing progress)
              const progress = data.progress !== undefined 
                ? data.progress 
                : Math.min(90, 10 + (data.scenesGenerated / data.totalScenes) * 80)
              if (typeof data.jobId === 'string' && data.jobId) {
                scriptGenerationJob.track(data.jobId, {
                  status: 'processing',
                  progress,
                  payload: {
                    status: data.status,
                    scenesGenerated: data.scenesGenerated,
                    totalScenes: data.totalScenes,
                  },
                })
              }
              setGenerationProgress(prev => ({ 
                ...prev, 
                script: { 
                  complete: false, 
                  progress,
                  status: data.status,
                  scenesGenerated: data.scenesGenerated,
                  totalScenes: data.totalScenes,
                  batch: data.batch,
                  elapsedSeconds: data.elapsedSeconds || 0,
                  estimatedRemainingSeconds: data.estimatedRemainingSeconds || 0
                }
              }))
              
              // Update overlay with detailed progress
              const statusText = data.scenesGenerated > 0 
                ? `Building scenes ${data.scenesGenerated} of ${data.totalScenes}...`
                : data.status || 'Analyzing story structure...'
              overlayStore.setProgress(progress)
              overlayStore.setStatus(statusText, data.estimatedRemainingSeconds || 0)
              
              console.log(`[Vision] ${data.status} (${data.scenesGenerated}/${data.totalScenes}) ${progress}%${data.estimatedRemainingSeconds ? ` ~${data.estimatedRemainingSeconds}s remaining` : ''}`)
            } else if (data.type === 'first-scene-ready' || data.type === 'scenes-updated') {
              if (typeof data.jobId === 'string' && data.jobId) {
                scriptGenerationJob.track(data.jobId, {
                  status: 'processing',
                  progress: data.progress ?? 20,
                  payload: {
                    status: `Building scenes ${data.scenesGenerated || 1} of ${data.totalScenes || 0}...`,
                    scenesGenerated: data.scenesGenerated,
                    persistedScenesCount: data.persistedScenesCount,
                    totalScenes: data.totalScenes,
                  },
                })
              }
              const isFirstHandoff = !firstSceneHandoffDoneRef.current
              firstSceneHandoffDoneRef.current = true
              if (typeof data.persistedScenesCount === 'number') {
                lastAdoptedPartialScenesCountRef.current = Math.max(
                  lastAdoptedPartialScenesCountRef.current,
                  data.persistedScenesCount
                )
              }
              await adoptPartialScriptFromServer({ selectFirstNarrativeScene: isFirstHandoff })
              overlayStore.hide()
              setIsGenerating(false)
              if (isFirstHandoff) {
                try {
                  const { toast } = require('sonner')
                  toast.info(
                    'Scene 1 is ready! Remaining scenes are generating in the background — you can begin reviewing now.',
                    { duration: 8000 }
                  )
                } catch {}
              }
            } else if (data.type === 'warning') {
              console.warn(`[Vision] Warning: ${data.message}`)
              try {
                const { toast } = require('sonner')
                toast.warning(data.message, { duration: 10000 })
              } catch {}
            } else if (data.type === 'complete') {
              if (typeof data.jobId === 'string' && data.jobId) {
                scriptCompleteHandledForJobRef.current.add(data.jobId)
              }
              scriptGenerationJob.dismiss()

              if (data.alreadyGenerated) {
                await loadProject(true, { quiet: true })
                scriptData = { characters: [], scenes: [] }
                continue
              }

              // Don't use script data from SSE - reload from database instead
              console.log(`[Vision] Script generation complete: ${data.totalScenes} scenes`)

              notifyIfHidden({
                title: 'Script ready for Production',
                body: `Generated ${data.totalScenes} scenes.`,
                tag: `script-gen-${proj.id}`,
              })

              if (data.sceneLimitWarning) {
                try {
                  const { toast } = require('sonner')
                  toast.warning(
                    `Script has ${data.sceneLimitWarning.generated} scenes but your plan allows ${data.sceneLimitWarning.allowed}. Full script was saved — upgrade or split manually to generate all scenes.`,
                    { duration: 15000 }
                  )
                } catch {}
              }
              
              // Show warning if partial generation
              if (data.partial) {
                console.warn(`[Vision] Partial generation: ${data.totalScenes}/${data.expectedScenes} scenes`)
                try {
                  const { toast } = require('sonner')
                  toast.warning(`Script generated with ${data.totalScenes} of ${data.expectedScenes} scenes. You can regenerate to get the remaining scenes.`, { duration: 12000 })
                } catch {}
              } else {
                try {
                  const { toast } = require('sonner')
                  toast.success(`Script generated with ${data.totalScenes} scenes!`)
                } catch {}
              }
              
              setGenerationProgress(prev => ({ 
                ...prev, 
                script: { 
                  complete: true, 
                  progress: 100, 
                  status: data.partial ? 'Partial' : 'Complete',
                  scenesGenerated: data.totalScenes,
                  totalScenes: data.expectedScenes || data.totalScenes,
                  batch: 0
                }
              }))
              
              // Reload project data from database with retry
              let retries = 3
              let reloadSucceeded = false
              while (retries > 0) {
                try {
                  await loadProject(true, { quiet: firstSceneHandoffDoneRef.current })
                  reloadSucceeded = true
                  break
                } catch (error) {
                  retries--
                  if (retries > 0) {
                    await new Promise(resolve => setTimeout(resolve, 1000))
                  } else {
                    try { 
                      const { toast } = require('sonner')
                      toast.warning('Script generated but page reload failed. Please refresh manually.') 
                    } catch {}
                  }
                }
              }
              
              // Scene direction and shot direction are separate passes so the
              // script route can spend its budget on scenes.
              if (reloadSucceeded && data.totalScenes > 0) {
                startScriptInceptionFollowups(data.totalScenes)
              }
              
              // Return empty scriptData - not used anymore
              scriptData = { characters: [], scenes: [] }
            } else if (data.type === 'error') {
              if (typeof data.jobId === 'string' && data.jobId) {
                scriptCompleteHandledForJobRef.current.add(data.jobId)
              }
              scriptGenerationJob.dismiss()
              throw new Error(data.error || 'Script generation failed')
            }
          }
        }

        if (done) break
      }

      return scriptData
    } catch (error) {
      console.error('[Vision] Script error:', error)
      throw error
    }
  }

  const generateCharacters = async () => {
    if (characters.length === 0) {
      console.log('[Vision] No characters to generate images for, marking complete')
      setGenerationProgress(prev => ({
        ...prev,
        characters: { complete: true, progress: 0, total: 0 }
      }))
      return
    }
    
    try {
      console.log(`[Vision] Generating ${characters.length} character reference images...`)
      const userId = getUserId()
      
      const res = await fetch('/api/vision/generate-characters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          characters,
          userId
        })
      })
      
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        console.error('[Vision] Character API error:', res.status, errorData)
        throw new Error(errorData.error || 'Character generation failed')
      }
      
      const data = await res.json()
      console.log(`[Vision] Generated ${data.characters?.length || 0} character images`)
      setCharacters(data.characters)
      
      setGenerationProgress(prev => ({ 
        ...prev, 
        characters: { complete: true, progress: data.characters.length, total: data.characters.length }
      }))
    } catch (error) {
      console.error('[Vision] Character generation error:', error)
      try { const { toast } = require('sonner'); toast.error('Character generation failed') } catch {}
      throw error
    }
  }

  const generateScenes = async () => {
    if (scenes.length === 0) {
      console.log('[Vision] No scenes to generate images for, marking complete')
      setGenerationProgress(prev => ({
        ...prev,
        scenes: { complete: true, progress: 0, total: 0 }
      }))
      return
    }
    
    try {
      console.log(`[Vision] Generating ${scenes.length} scene images...`)
      const userId = getUserId()
      
      const res = await fetch('/api/vision/generate-scenes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          scenes,
          characters,
          userId
        })
      })
      
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        console.error('[Vision] Scene API error:', res.status, errorData)
        throw new Error(errorData.error || 'Scene generation failed')
      }
      
      const data = await res.json()
      console.log(`[Vision] Generated ${data.scenes?.length || 0} scene images`)
      setScenes(data.scenes)
      
      setGenerationProgress(prev => ({ 
        ...prev, 
        scenes: { complete: true, progress: data.scenes.length, total: data.scenes.length }
      }))
    } catch (error) {
      console.error('[Vision] Scene generation error:', error)
      try { const { toast } = require('sonner'); toast.error('Scene generation failed') } catch {}
      throw error
    }
  }

  const expandScene = async (sceneNumber: number) => {
    try {
      console.log(`[Vision] Expanding scene ${sceneNumber}...`)
      
      const res = await fetch('/api/vision/expand-scene', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, sceneNumber })
      })
      
      if (!res.ok) {
        throw new Error('Failed to expand scene')
      }
      
      const data = await res.json()
      
      if (data.success) {
        // Update the specific scene in the scenes array
        setScenes(prevScenes => 
          prevScenes.map(s => 
            s.sceneNumber === sceneNumber ? data.scene : s
          )
        )
        
        // Also update in script object
        setScript((prevScript: any) => ({
          ...prevScript,
          script: {
            ...prevScript.script,
            scenes: prevScript.script.scenes.map((s: any) => 
              s.sceneNumber === sceneNumber ? data.scene : s
            )
          }
        }))
        
        try { const { toast } = require('sonner'); toast.success(`Scene ${sceneNumber} expanded!`) } catch {}
      }
    } catch (error) {
      console.error(`[Vision] Failed to expand scene ${sceneNumber}:`, error)
      try { const { toast } = require('sonner'); toast.error('Failed to expand scene') } catch {}
    }
  }

  const expandAllScenes = async () => {
    try {
      console.log('[Vision] Expanding all scenes...')
      const allScenes = script?.script?.scenes || []
      const unexpandedScenes = allScenes.filter((s: any) => !s.isExpanded)
      
      if (unexpandedScenes.length === 0) {
        try { const { toast } = require('sonner'); toast.info('All scenes already expanded') } catch {}
        return
      }
      
      setIsGenerating(true)
      
      // Expand scenes sequentially to avoid overwhelming the API
      for (const scene of unexpandedScenes) {
        await expandScene(scene.sceneNumber)
        // Small delay between expansions
        await new Promise(resolve => setTimeout(resolve, 500))
      }
      
      try { const { toast } = require('sonner'); toast.success(`Expanded ${unexpandedScenes.length} scenes!`) } catch {}
    } catch (error) {
      console.error('[Vision] Failed to expand all scenes:', error)
      try { const { toast } = require('sonner'); toast.error('Failed to expand all scenes') } catch {}
    } finally {
      setIsGenerating(false)
    }
  }

  const handleRegenerateCharacter = async (characterId: string) => {
    const targetChar = charactersRef.current.find(
      (c, idx) => resolveCharacterId(c, idx) === characterId
    )
    if (!targetChar) return
    const resolved = resolveCastIdentityGenerationPrompt(targetChar, lockedArtStyle)
    const likeness = resolveCharacterLikenessInput(targetChar, charactersRef.current, characterId)
    await handleGenerateCharacter(characterId, {
      characterPrompt: resolved.prompt,
      ...(resolved.rawMode ? { rawMode: true } : {}),
      artStyle: lockedArtStyle,
      ...(likeness.likenessReferenceImageUrl
        ? {
            likenessReferenceImageUrl: likeness.likenessReferenceImageUrl,
            likenessTransformNote: likeness.likenessTransformNote,
            donorCharacterName: likeness.donorCharacterName,
          }
        : {}),
      ...(targetChar.age ? { targetAge: targetChar.age } : {}),
    })
  }

  const visionScreenplayContext = () => ({
    genre: project?.genre,
    tone:
      project?.tone ||
      project?.metadata?.filmTreatmentVariant?.tone_description ||
      project?.metadata?.filmTreatmentVariant?.tone,
    setting: project?.metadata?.filmTreatmentVariant?.setting,
    logline: script?.logline || project?.description,
  })

  const castingBriefFieldsFromAppearance = async (
    character: any,
    appearanceDescription: string,
    hasPortrait: boolean,
  ) => {
    try {
      const applied = await refreshCastingBriefForAppearance({
        character,
        appearanceDescription,
        screenplayContext: visionScreenplayContext(),
        hasPortrait,
      })
      if (!applied) return {}
      return {
        voiceDescription: applied.voiceDescription,
        ...(applied.voiceConfig ? { voiceConfig: applied.voiceConfig } : {}),
      }
    } catch (error) {
      console.warn('[Casting Brief] Appearance sync failed:', error)
      try {
        const { toast } = require('sonner')
        toast.error('Appearance saved, but the casting brief could not be refreshed.')
      } catch {}
      return {}
    }
  }

  const handleUploadCharacter = async (characterId: string, file: File) => {
    try {
      setUploadingRef(prev => ({ ...prev, [characterId]: true }))
      
      const character = charactersRef.current.find((c, idx) => {
        const charId = resolveCharacterId(c, idx)
        return charId === characterId
      })
      
      // Step 1: Upload directly to Vercel Blob (client-side)
      const newBlob = await upload(file.name, file, {
        access: 'public',
        handleUploadUrl: '/api/character/upload-url',
      })
      
      const blobUrl = newBlob.url
      
      // Step 2: Process upload and analyze with Gemini Vision
      const processRes = await fetch('/api/character/process-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          blobUrl,
          characterName: character?.name || 'character',
        }),
      })
      
      if (!processRes.ok) {
        throw new Error('Processing failed')
      }
      
      const { visionDescription } = await processRes.json()
      
      // Use visionDescription from process-upload (already includes AI analysis)
      const analysisData = visionDescription ? {
        success: true,
        appearanceDescription: visionDescription,
        // Parse individual attributes if needed in future
      } : null

      const castingFields = analysisData?.success
        ? await castingBriefFieldsFromAppearance(
            { ...character, appearanceDescription: visionDescription },
            visionDescription,
            true,
          )
        : {}
      
      // Update character with the Blob URL and analysis results
        const updatedCharacters = updateCharacterInList(
          charactersRef.current,
          characterId,
          (char) => ({
            ...char,
            referenceImage: blobUrl,
            imageApproved: false,
            ...(analysisData?.success
              ? {
                  appearanceDescription: analysisData.appearanceDescription,
                  ethnicity: analysisData.ethnicity || char.ethnicity,
                  hairStyle: analysisData.hairStyle || char.hairStyle,
                  hairColor: analysisData.hairColor || char.hairColor,
                  eyeColor: analysisData.eyeColor || char.eyeColor,
                  expression: analysisData.expression || char.expression,
                  build: analysisData.build || char.build,
                  keyFeature: analysisData.keyFeature || char.keyFeature,
                }
              : {}),
            ...castingFields,
          })
        )
        
        // Persist to project metadata
        try {
          console.log('[Character Upload] Saving to project:', projectId)
          console.log('[Character Upload] Updated characters:', updatedCharacters.map(c => ({ 
            name: c.name, 
            hasRefImage: !!c.referenceImage,
            refImageUrl: c.referenceImage?.substring(0, 50)
          })))
          
          console.log('[REVERSION-DEBUG][CharUpload] Saving script:', getScriptFingerprint(scriptRef.current || script), 'refFP:', getScriptFingerprint(scriptRef.current), 'closureFP:', getScriptFingerprint(script))
          const saveResponse = await persistVisionCharacters(
            updatedCharacters,
            'handleCharacterUpload'
          )
          
          if (!saveResponse.ok) {
            const errorText = await saveResponse.text()
            console.error('[Character Upload] Save failed:', saveResponse.status, errorText)
            throw new Error(`Failed to save: ${saveResponse.status}`)
          }
          
          console.log('[Character Upload] Save successful')
        } catch (saveError) {
          console.error('Failed to save uploaded character to project:', saveError)
          try { const { toast } = require('sonner'); toast.error('Failed to save character image') } catch {}
        }
        
      setUploadingRef(prev => ({ ...prev, [characterId]: false }))
      
      const successMessage = analysisData?.success 
        ? 'Character image uploaded and analyzed!'
        : 'Character image uploaded!'
      try { const { toast } = require('sonner'); toast.success(successMessage) } catch {}
    } catch (error) {
      console.error('Character image upload failed:', error)
      setUploadingRef(prev => ({ ...prev, [characterId]: false }))
      try { const { toast } = require('sonner'); toast.error('Failed to upload image') } catch {}
    }
  }

  const handleApproveCharacter = async (characterId: string) => {
    try {
      const updatedCharacters = updateCharacterInList(
        charactersRef.current,
        characterId,
        (char) => ({ ...char, imageApproved: !char.imageApproved })
      )
      
      try {
        console.log('[REVERSION-DEBUG][ApproveChar] Saving script:', getScriptFingerprint(scriptRef.current || script), 'refFP:', getScriptFingerprint(scriptRef.current), 'closureFP:', getScriptFingerprint(script))
        await persistVisionCharacters(updatedCharacters, 'handleApproveCharacter')
        
        const char = updatedCharacters.find((c, idx) => resolveCharacterId(c, idx) === characterId)
        const msg = char?.imageApproved ? 'Character image approved!' : 'Character image unlocked for editing'
        try { toast.success(msg) } catch {}
      } catch (saveError) {
        console.error('Failed to save character approval to project:', saveError)
      }
    } catch (error) {
      console.error('Character approval failed:', error)
      try { const { toast } = require('sonner'); toast.error('Failed to update approval status') } catch {}
    }
  }

  const handleApplyEnhancedReference = async (
    characterId: string,
    payload: {
      referenceImageUrl: string
      visionDescription?: string | null
      enhanceIterationCount?: number
      syncAppearance?: boolean
    }
  ) => {
    try {
      const existing = charactersRef.current.find((c, idx) => resolveCharacterId(c, idx) === characterId)
      const trimmedVision = payload.visionDescription?.trim() || ''
      const appearance =
        payload.syncAppearance === true && trimmedVision
          ? {
              patch: {
                visionDescription: trimmedVision,
                appearanceDescription: trimmedVision,
              },
              briefAppearance: trimmedVision,
              appearanceChanged: true,
            }
          : payload.syncAppearance === false
            ? {
                patch: trimmedVision ? { visionDescription: trimmedVision } : {},
                briefAppearance: undefined,
                appearanceChanged: false,
              }
            : castAppearanceAfterImage({
                existingAppearance: existing?.appearanceDescription,
                visionDescription: payload.visionDescription,
              })
      const castingFields = appearance.briefAppearance
        ? await castingBriefFieldsFromAppearance(
            { ...existing, appearanceDescription: appearance.briefAppearance },
            appearance.briefAppearance,
            true,
          )
        : {}
      const updatedCharacters = updateCharacterInList(
        charactersRef.current,
        characterId,
        (char) => {
          const refChanged =
            Boolean(char.referenceImage) && char.referenceImage !== payload.referenceImageUrl
          const nextWardrobes =
            refChanged && Array.isArray(char.wardrobes)
              ? char.wardrobes.map((w: any) => {
                  const hasWardrobeStill = Boolean(
                    w?.fullBodyUrl || w?.headshotUrl || w?.previewImageUrl || w?.combinedCharacterRefUrl
                  )
                  if (!hasWardrobeStill) return w
                  return {
                    ...w,
                    combinedCharacterRefUrl: undefined,
                    needsImageRegen: true,
                  }
                })
              : char.wardrobes

          return {
            ...char,
            referenceImage: payload.referenceImageUrl,
            imageApproved: false,
            ...(nextWardrobes ? { wardrobes: nextWardrobes } : {}),
            ...appearance.patch,
            ...castingFields,
            ...(payload.enhanceIterationCount != null
              ? { enhanceIterationCount: payload.enhanceIterationCount }
              : {}),
          }
        }
      )

      const saveResponse = await persistVisionCharacters(
        updatedCharacters,
        'handleApplyEnhancedReference'
      )

      if (!saveResponse.ok) {
        const errorText = await saveResponse.text()
        throw new Error(`Save failed: ${saveResponse.status} ${errorText}`)
      }

      try {
        toast.success('Character identity reference saved')
      } catch {}
    } catch (error) {
      console.error('[Apply Enhanced Reference] Error:', error)
      try {
        toast.error('Failed to save character identity reference')
      } catch {}
    }
  }

  const handleGenerateCharacter = async (
    characterId: string,
    promptOrPayload: any,
    options?: { quiet?: boolean }
  ) => {
    const isObjectPayload = promptOrPayload && typeof promptOrPayload === 'object'
    const prompt: string = isObjectPayload ? (promptOrPayload.characterPrompt || '') : (promptOrPayload || '')
    if (!prompt?.trim()) return
    const rawMode = isObjectPayload ? Boolean(promptOrPayload.rawMode) : false
    const saveOnly = isObjectPayload ? Boolean(promptOrPayload.saveOnly) : false

    if (saveOnly) {
      const updatedCharacters = updateCharacterInList(
        charactersRef.current,
        characterId,
        (char) => ({ ...char, imagePrompt: prompt })
      )
      try {
        const saveResponse = await persistVisionCharacters(
          updatedCharacters,
          'handleSaveCharacterImagePrompt'
        )
        if (!saveResponse.ok) throw new Error(`Save failed: ${saveResponse.status}`)
        if (!options?.quiet) {
          try { toast.success('Prompt saved') } catch {}
        }
      } catch (saveError) {
        console.error('[Character Save] Failed to save directed prompt:', saveError)
        if (!options?.quiet) {
          try { toast.error('Failed to save prompt') } catch {}
        }
      }
      return
    }
    
    try {
      const namedCharacter = charactersRef.current.find(
        (c, idx) => resolveCharacterId(c, idx) === characterId
      )
      const fallbackLikeness = namedCharacter
        ? resolveCharacterLikenessInput(namedCharacter, charactersRef.current, characterId)
        : undefined
      const likenessReferenceImageUrl =
        (isObjectPayload ? promptOrPayload.likenessReferenceImageUrl : undefined) ||
        fallbackLikeness?.likenessReferenceImageUrl
      const likenessDonors =
        (isObjectPayload ? promptOrPayload.likenessDonors : undefined) ||
        fallbackLikeness?.donors
      const likenessMode =
        (isObjectPayload ? promptOrPayload.likenessMode : undefined) ||
        fallbackLikeness?.likenessMode
      const likenessTransformNote =
        (isObjectPayload ? promptOrPayload.likenessTransformNote : undefined) ??
        fallbackLikeness?.likenessTransformNote
      const donorCharacterName =
        (isObjectPayload ? promptOrPayload.donorCharacterName : undefined) ||
        fallbackLikeness?.donorCharacterName
      const targetAge =
        (isObjectPayload ? promptOrPayload.targetAge : undefined) ?? namedCharacter?.age
      const targetGender =
        (isObjectPayload ? promptOrPayload.targetGender : undefined) ?? namedCharacter?.gender
      const wardrobeDescription =
        (isObjectPayload ? promptOrPayload.wardrobeDescription : undefined) ||
        (namedCharacter ? resolveDefaultWardrobeDescription(namedCharacter) : undefined)
      const res = await fetch('/api/character/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          prompt,
          characterName: namedCharacter?.name,
          // Use builder selections if provided; fall back to Global Art Style
          artStyle: (isObjectPayload ? promptOrPayload.artStyle : undefined) || lockedArtStyle,
          shotType: isObjectPayload ? promptOrPayload.shotType : undefined,
          cameraAngle: isObjectPayload ? promptOrPayload.cameraAngle : undefined,
          lighting: isObjectPayload ? promptOrPayload.lighting : undefined,
          additionalDetails: isObjectPayload ? promptOrPayload.additionalDetails : undefined,
          quality: imageQuality,
          rawMode,
          ...(likenessReferenceImageUrl ? { likenessReferenceImageUrl } : {}),
          ...(Array.isArray(likenessDonors) && likenessDonors.length > 0 ? { likenessDonors } : {}),
          ...(likenessMode ? { likenessMode } : {}),
          ...(likenessTransformNote ? { likenessTransformNote } : {}),
          ...(donorCharacterName ? { donorCharacterName } : {}),
          ...(targetAge != null && targetAge !== '' ? { targetAge } : {}),
          ...(targetGender ? { targetGender } : {}),
          ...(wardrobeDescription ? { wardrobeDescription } : {}),
        })
      })
      
      const json = await res.json()
      
      if (json?.imageUrl) {
        const existing = charactersRef.current.find((c, idx) => resolveCharacterId(c, idx) === characterId)
        const appearance = castAppearanceAfterImage({
          existingAppearance: existing?.appearanceDescription,
          visionDescription: json.visionDescription,
        })
        const castingFields = appearance.briefAppearance
          ? await castingBriefFieldsFromAppearance(
              { ...existing, appearanceDescription: appearance.briefAppearance },
              appearance.briefAppearance,
              true,
            )
          : {}
        const updatedCharacters = updateCharacterInList(
          charactersRef.current,
          characterId,
          (char) => ({
            ...char,
            referenceImage: json.imageUrl,
            ...(likenessReferenceImageUrl && !rawMode ? {} : { imagePrompt: prompt }),
            ...appearance.patch,
            ...castingFields,
          })
        )
        
        // Persist to project metadata
        try {
          console.log('[Character Save] Saving character image to project:', {
            projectId,
            characterId,
            characterName: updatedCharacters.find((c, idx) => resolveCharacterId(c, idx) === characterId)?.name,
            hasImageUrl: !!json.imageUrl,
            imageUrl: json.imageUrl?.substring(0, 50)
          })
          
          console.log('[REVERSION-DEBUG][GenerateChar] Saving script:', getScriptFingerprint(scriptRef.current || script), 'refFP:', getScriptFingerprint(scriptRef.current), 'closureFP:', getScriptFingerprint(script))
          const saveResponse = await persistVisionCharacters(
            updatedCharacters,
            'handleGenerateCharacter'
          )
          
          if (!saveResponse.ok) {
            const errorText = await saveResponse.text()
            console.error('[Character Save] Failed to save:', saveResponse.status, errorText)
            throw new Error(`Save failed: ${saveResponse.status}`)
          }
          
          console.log('[Character Save] Successfully saved character image to database')
        } catch (saveError) {
          console.error('[Character Save] Failed to save character to project:', saveError)
          if (!options?.quiet) {
            try { toast.error('Character image generated but failed to save to project') } catch {}
          }
        }
        
        if (!options?.quiet) {
          try { toast.success('Character image generated!') } catch {}
        }
      } else {
        const errorMsg = json?.error || 'Failed to generate image'
        throw new Error(errorMsg)
      }
    } catch (error) {
      console.error('Character image generation failed:', error)
      const errorMessage = error instanceof Error ? error.message : 'Failed to generate character image'
      if (!options?.quiet) {
        try { toast.error(errorMessage, { duration: Infinity }) } catch {}
      } else {
        throw error
      }
    }
  }

  // NOTE: Legacy handleGenerateScene removed — all scene generation now routes through
  // handleGenerateSceneImage which provides: character auto-detection via findSceneCharacters(),
  // wardrobe/costume reference resolution, and reliable DB persistence.
  // SceneGallery's onGenerateScene is wired as: (sceneIdx, _prompt) => handleGenerateSceneImage(sceneIdx)

  const handleUploadScene = async (sceneIndex: number, file: File) => {
    if (!script?.script?.scenes) return

    try {
      const uploadedUrl = await uploadAssetViaAPI(file, projectId)
      const updatedScenes = script.script.scenes.map((s: any, idx: number) =>
        idx === sceneIndex ? applyEstablishingImageToScene(s, uploadedUrl) : s
      )

      setScript((prev: any) => ({
        ...prev,
        script: { ...prev?.script, scenes: updatedScenes },
      }))

      const saved = await persistVisionScriptScenes(updatedScenes, 'handleUploadScene')
      if (saved) {
        try { const { toast } = require('sonner'); toast.success('Scene image uploaded') } catch {}
      } else {
        try { const { toast } = require('sonner'); toast.error('Failed to save uploaded image') } catch {}
      }
    } catch (error) {
      console.error('Scene image upload failed:', error)
      try { const { toast } = require('sonner'); toast.error('Failed to upload image') } catch {}
    }
  }

  // Handler for saving edited scene images from ImageEditModal
  const handleSaveEditedScene = async (sceneIndex: number, newImageUrl: string) => {
    const sourceScenes = scriptRef.current?.script?.scenes ?? script?.script?.scenes
    if (!Array.isArray(sourceScenes)) return

    console.log('[handleSaveEditedScene] Saving edited scene:', {
      sceneIndex,
      newImageUrl: newImageUrl.substring(0, 80),
    })

    const updatedScenes = sourceScenes.map((s: any, idx: number) =>
      idx === sceneIndex ? applyEstablishingImageToScene(s, newImageUrl) : s
    )

    try {
      const saved = await persistVisionScriptScenes(updatedScenes, 'handleSaveEditedScene')
      if (!saved) throw new Error('Failed to persist edited scene')
      console.log('[handleSaveEditedScene] Successfully saved to database')
      try { const { toast } = require('sonner'); toast.success('Scene image updated') } catch {}
    } catch (saveError) {
      console.error('[handleSaveEditedScene] Failed to save:', saveError)
      try { const { toast } = require('sonner'); toast.error('Failed to save edited image') } catch {}
    }
  }

  const handleAddToReferenceLibrary = async (imageUrl: string, name: string, sceneNumber: number) => {
    const newReference: VisualReference = {
      id: crypto.randomUUID(),
      type: 'scene',
      name,
      description: `Scene ${sceneNumber} keyframe`,
      imageUrl,
      createdAt: new Date().toISOString(),
    }
    const updatedSceneRefs = [...sceneReferencesRef.current, newReference]
    sceneReferencesRef.current = updatedSceneRefs
    setSceneReferences(updatedSceneRefs)

    try {
      const response = await persistObjectLibrary(objectReferencesRef.current, {
        objectDuplicateIgnores: objectDuplicateIgnoresRef.current,
        debugLabel: 'handleAddToReferenceLibrary',
      })
      if (!response.ok) throw new Error(`Save failed: ${response.status}`)
      try { const { toast } = require('sonner'); toast.success(`Added "${name}" to Reference Library`) } catch {}
    } catch (error) {
      console.error('[handleAddToReferenceLibrary] Error saving:', error)
      try { const { toast } = require('sonner'); toast.error('Failed to add reference to library') } catch {}
    }
  }

  const handleUpdateCharacterAttributes = async (
    characterId: string,
    attributes: any,
    options?: { quiet?: boolean }
  ) => {
    try {
      console.log('[Vision] Updating character attributes:', characterId, attributes)

      const sourceCharacters = charactersRef.current
      const updatedCharacters = updateCharacterAttributesInList(
        sourceCharacters,
        characterId,
        attributes || {}
      )

      if (updatedCharacters === sourceCharacters) {
        throw new Error(`Character not found: ${characterId}`)
      }

      if (projectRef.current || project) {
        const res = await persistVisionCharacters(
          updatedCharacters,
          'handleUpdateCharacterAttributes'
        )
        if (!res.ok) {
          const error = await res.json().catch(() => ({}))
          throw new Error(error.error || 'Failed to save character attributes')
        }
      } else {
        charactersRef.current = updatedCharacters
        setCharacters(updatedCharacters)
      }

      console.log('[Vision] Character attributes saved successfully')

      if (!options?.quiet) {
        try {
          const { toast } = require('sonner')
          toast.success('Character attributes saved!')
        } catch {}
      }
    } catch (error) {
      console.error('[Vision] Error updating character:', error)
      if (!options?.quiet) {
        try {
          const { toast } = require('sonner')
          toast.error('Failed to save character attributes')
        } catch {}
      }
    }
  }

  const handleAddCharacter = async (characterData: any) => {
    try {
      console.log('[Vision] Adding character:', characterData)
      
      // Ensure character has an ID
      const characterWithId = {
        ...characterData,
        id: characterData.id || uuidv4()
      }
      
      const response = await fetch('/api/vision/characters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          character: characterWithId
        })
      })
      
      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Failed to add character')
      }
      
      const { toast } = require('sonner')
      toast.success('Character added successfully!')
      
      // Reload project to get updated characters
      await loadProject()
      
      console.log('[Vision] Character added and project reloaded')
    } catch (error: any) {
      console.error('[Vision] Error adding character:', error)
      try {
        const { toast } = require('sonner')
        toast.error(error.message || 'Failed to add character')
      } catch {}
    }
  }

    const handleRemoveCharacter = async (characterIdOrName: string) => {
    try {
      console.log('[Vision] Removing character:', characterIdOrName)
      
      // Match exact ID first so age variants never collide with base characters; fall back to exact canonical name
      const characterToDelete =
        characters.find((c, idx) => resolveCharacterId(c, idx) === characterIdOrName || c.id === characterIdOrName) ||
        characters.find(c =>
          toCanonicalName(c.name) === toCanonicalName(characterIdOrName) || c.name === characterIdOrName
        )
      
      if (!characterToDelete) {
        try { 
          const { toast } = require('sonner')
          toast.error('Character not found')
        } catch {}
        return
      }
      
      // Check for dialogue references
      const affectedScenes = script?.script?.scenes?.filter((scene: any) => 
        scene.dialogue?.some((d: any) => d.characterId === characterToDelete.id)
      ) || []
      
      const dialogueCount = affectedScenes.reduce((count: number, scene: any) => 
        count + (scene.dialogue?.filter((d: any) => d.characterId === characterToDelete.id).length || 0), 0
      )
      
      if (dialogueCount > 0) {
        // Show warning dialog with options
        setDeletionCharacter({ id: characterToDelete.id, name: characterToDelete.name })
        setAffectedDialogueCount(dialogueCount)
        setDeletionAction(null)
        setReassignmentCharacterId('')
        setDeletionDialogOpen(true)
        return
      }
      
      // No dialogue references - proceed with deletion directly
      await performCharacterDeletion(characterToDelete.id, null, null)
    } catch (error) {
      console.error('[Vision] Error removing character:', error)
      try {
        const { toast } = require('sonner')
        toast.error('Failed to remove character')
      } catch {}
    }
  }
  
  // Helper function to actually perform the character deletion
  const performCharacterDeletion = async (
    characterId: string, 
    action: 'clear' | 'reassign' | null,
    reassignmentCharId: string | null
  ) => {
    try {
      const characterToDelete = characters.find(c => c.id === characterId)
      if (!characterToDelete) return
      
      // If reassigning, update dialogue references first
      if (action === 'reassign' && reassignmentCharId) {
        const replacementChar = characters.find(c => c.id === reassignmentCharId)
        if (!replacementChar) {
          try { 
            const { toast } = require('sonner')
            toast.error('Replacement character not found')
          } catch {}
          return
        }
        
        // Update all dialogue references
        const currentScriptR = scriptRef.current || script
        const updatedScenes = currentScriptR.script.scenes.map((scene: any) => ({
          ...scene,
          dialogue: scene.dialogue?.map((d: any) => 
            d.characterId === characterId 
              ? { ...d, characterId: reassignmentCharId, character: replacementChar.name }
              : d
          )
        }))
        
        // Save updated scenes
        const currentMetadata1 = (projectRef.current || project)?.metadata || {}
        await serializedProjectSave({
          metadata: {
            ...currentMetadata1,
            visionPhase: {
              ...currentMetadata1?.visionPhase,
              scenes: updatedScenes,
              script: { ...(scriptRef.current || script).script, scenes: updatedScenes }
            }
          }
        }, 'performCharacterDeletion-reassign')
          
          // Update local state
          setScript((prev: any) => ({
            ...prev,
            script: { ...prev.script, scenes: updatedScenes }
          }))
      } else if (action === 'clear') {
        // Clear characterId from affected dialogue lines
        const currentScriptC = scriptRef.current || script
        const updatedScenes = currentScriptC.script.scenes.map((scene: any) => ({
          ...scene,
          dialogue: scene.dialogue?.map((d: any) => 
            d.characterId === characterId 
              ? { ...d, characterId: undefined }
              : d
          )
        }))
        
        // Save updated scenes
        const currentMetadata2 = (projectRef.current || project)?.metadata || {}
        await serializedProjectSave({
          metadata: {
            ...currentMetadata2,
            visionPhase: {
              ...currentMetadata2?.visionPhase,
              scenes: updatedScenes,
              script: { ...(scriptRef.current || script).script, scenes: updatedScenes }
            }
          }
        }, 'performCharacterDeletion-clear')
          
          // Update local state
          setScript((prev: any) => ({
            ...prev,
            script: { ...prev.script, scenes: updatedScenes }
          }))
      }
      
      // Now delete the character by exact characterId (with characterName fallback)
      const deleteParams = new URLSearchParams({
        projectId,
        ...(characterToDelete.id ? { characterId: String(characterToDelete.id) } : {}),
        characterName: String(characterToDelete.name || ''),
      })
      const response = await fetch(`/api/vision/characters?${deleteParams.toString()}`, {                        
        method: 'DELETE'
      })
      
      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Failed to remove character')
      }
      
      // Reload project to get updated characters
      await loadProject(true) // Skip auto-generation
      
      // Close dialog
      setDeletionDialogOpen(false)
      setDeletionCharacter(null)
      setAffectedDialogueCount(0)
      setDeletionAction(null)
      setReassignmentCharacterId('')
      
      try {
        const { toast } = require('sonner')
        toast.success(`Character removed successfully${action === 'reassign' ? ' and dialogue reassigned' : action === 'clear' ? ' - dialogue will match by name' : ''}!`)
      } catch {}
    } catch (error) {
      console.error('[Vision] Error performing character deletion:', error)
      try {
        const { toast } = require('sonner')
        toast.error('Failed to remove character')
      } catch {}
    }
  }

  const handleResetContinuityFromScript = async (options: {
    preservePortraitsAndVoices: boolean
  }) => {
    setIsResettingContinuity(true)
    try {
      await saveQueueRef.current.catch(() => null)
      const res = await fetch('/api/vision/references/reset-from-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          preservePortraitsAndVoices: options.preservePortraitsAndVoices,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data?.error || `Reset failed (${res.status})`)
      }

      const nextCharacters = Array.isArray(data.characters) ? data.characters : []
      const nextLocations = Array.isArray(data.locationReferences) ? data.locationReferences : []
      const nextObjects = Array.isArray(data.objectReferences) ? data.objectReferences : []
      const nextScenes = Array.isArray(data.scenes) ? data.scenes : []
      const nextMetadata =
        data.metadata && typeof data.metadata === 'object' ? data.metadata : undefined

      // Clear tombstones BEFORE setProject so the references useEffect does not re-union old dropped IDs
      objectTombstoneIdsRef.current = []
      sceneReferencesRef.current = []
      objectDuplicateIgnoresRef.current = []
      objectReferencesRef.current = nextObjects
      locationReferencesRef.current = nextLocations
      charactersRef.current = nextCharacters

      setSceneReferences([])
      setObjectDuplicateIgnores([])
      setObjectReferences(nextObjects)
      setLocationReferences(nextLocations)
      setCharacters(nextCharacters)
      if (nextScenes.length > 0) {
        setScenes(nextScenes)
        setScript((prev: any) => {
          if (!prev) return prev
          const updatedScript = prev.script?.scenes
            ? {
                ...prev,
                script: {
                  ...prev.script,
                  scenes: nextScenes,
                },
              }
            : { ...prev, scenes: nextScenes }
          scriptRef.current = updatedScript
          return updatedScript
        })
      }

      if (nextMetadata) {
        const nextProdState = getSceneProductionStateFromMetadata(
          nextMetadata
        ) as Record<string, SceneProductionData>
        sceneProductionStateRef.current = nextProdState
        setSceneProductionState(nextProdState)
        saveBaselineRef.current = captureSaveBaselineFromMetadata(nextMetadata)
        setProject((prev: any) => {
          if (!prev) return prev
          const updated = { ...prev, metadata: nextMetadata }
          projectRef.current = updated
          return updated
        })
      }

      const c = data.counts || {}
      toast.success(
        `Continuity reset from script: ${c.characters ?? nextCharacters.length} cast, ${c.locations ?? nextLocations.length} locations, ${c.props ?? nextObjects.length} props`
      )
    } catch (err: any) {
      console.error('[ResetContinuity] Error:', err)
      toast.error(err?.message || 'Failed to reset Continuity Library from script')
      throw err
    } finally {
      setIsResettingContinuity(false)
    }
  }
  
  // Handler for deletion dialog actions
  const handleDeletionDialogAction = async () => {
    if (!deletionCharacter) return
    
    if (deletionAction === null) {
      // User hasn't selected an action yet
      try { 
        const { toast } = require('sonner')
        toast.error('Please select an option')
      } catch {}
      return
    }
    
    if (deletionAction === 'reassign' && !reassignmentCharacterId) {
      try { 
        const { toast } = require('sonner')
        toast.error('Please select a character to reassign dialogue to')
      } catch {}
      return
    }
    
    await performCharacterDeletion(
      deletionCharacter.id,
      deletionAction,
      deletionAction === 'reassign' ? reassignmentCharacterId : null
    )
  }
  
  // Helper function to find potential duplicate characters
  const findPotentialDuplicates = (characters: any[]): any[][] => {
    if (!Array.isArray(characters)) return []
    const groups = new Map<string, any[]>()
    
    characters.forEach(char => {
      // Skip narrator characters
      if (char.type === 'narrator') return
      
      const canonical = toCanonicalName(char.name)
      if (!groups.has(canonical)) {
        groups.set(canonical, [])
      }
      groups.get(canonical)!.push(char)
    })
    
    // Return groups with 2+ characters (potential duplicates)
    return Array.from(groups.values()).filter(group => group.length > 1)
  }
  
  // Apply one or more character spelling unifications across Cast Library & all script scenes
  const handleApplyCharacterSpellingUnifications = async (
    unifications: CharacterSpellingUnification[]
  ) => {
    if (!Array.isArray(unifications) || unifications.length === 0) return
    try {
      const currentChars = charactersRef.current || characters
      const activeScript = scriptRef.current || script
      const currentScenes = activeScript?.script?.scenes || []

      const { characters: updatedCharacters, scenes: updatedScenes, summary } =
        applyCharacterSpellingUnifications(currentChars, currentScenes, unifications)

      const currentMetadata = (projectRef.current || project)?.metadata || {}
      await serializedProjectSave(
        {
          metadata: {
            ...currentMetadata,
            visionPhase: {
              ...currentMetadata?.visionPhase,
              characters: updatedCharacters,
              scenes: updatedScenes,
              script: {
                ...(activeScript?.script || currentMetadata?.visionPhase?.script || {}),
                scenes: updatedScenes,
              },
            },
          },
        },
        'handleApplyCharacterSpellingUnifications'
      )

      charactersRef.current = updatedCharacters
      setCharacters(updatedCharacters)
      setScript((prev: any) => {
        const next = prev
          ? { ...prev, script: { ...prev.script, scenes: updatedScenes } }
          : prev
        scriptRef.current = next
        return next
      })

      try {
        const { toast } = require('sonner')
        const details: string[] = []
        if (summary.scenesUpdated > 0) {
          details.push(`${summary.scenesUpdated} scene${summary.scenesUpdated === 1 ? '' : 's'}`)
        }
        if (summary.dialogueLinesUpdated > 0) {
          details.push(
            `${summary.dialogueLinesUpdated} dialogue line${summary.dialogueLinesUpdated === 1 ? '' : 's'}`
          )
        }
        if (summary.charactersMerged > 0) {
          details.push(
            `${summary.charactersMerged} duplicate card${summary.charactersMerged === 1 ? '' : 's'} merged`
          )
        }
        const targetLabel =
          unifications.length === 1
            ? `"${unifications[0]!.targetName}"`
            : `${unifications.length} characters`
        toast.success(
          details.length > 0
            ? `Unified ${targetLabel} (${details.join(', ')})`
            : `Standardized character spellings for ${targetLabel}`
        )
      } catch {}
    } catch (error) {
      console.error('[Vision] Error unifying character spellings:', error)
      try {
        const { toast } = require('sonner')
        toast.error('Failed to unify character spellings')
      } catch {}
    }
  }

  // Handler to merge duplicate characters (delegates to full spelling unification engine)
  const handleMergeCharacters = async (primaryCharId: string, duplicateCharIds: string[]) => {
    const primaryChar = (charactersRef.current || characters).find(
      (c: any) => c.id === primaryCharId
    )
    if (!primaryChar) {
      try {
        const { toast } = require('sonner')
        toast.error('Primary character not found')
      } catch {}
      return
    }
    const dupNames = (charactersRef.current || characters)
      .filter((c: any) => duplicateCharIds.includes(c.id))
      .map((c: any) => c.name)
      .filter(Boolean)

    await handleApplyCharacterSpellingUnifications([
      {
        targetName: primaryChar.name,
        targetCharacterId: primaryCharId,
        variantNames: dupNames,
        mergeCharacterIds: duplicateCharIds,
        replaceInActionText: true,
      },
    ])
    setMergeDialogOpen(false)
    setMergePrimaryCharId('')
    setMergeDuplicateCharIds([])
  }

  /**
   * Generate a scene reference image (environment-only, no characters)
   * Uses intelligent prompt builder based on scene direction data
   */
  const handleGenerateSceneReferenceImage = async (sceneIdx: number) => {
    const initialScript = scriptRef.current ?? script
    const scene = initialScript?.script?.scenes?.[sceneIdx]
    if (!scene) {
      try { const { toast } = require('sonner'); toast.error('Scene not found') } catch {}
      return
    }
    
    // Require scene direction for intelligent generation
    if (!scene.sceneDirection) {
      try { 
        const { toast } = require('sonner')
        toast.error('Generate scene direction first', {
          description: 'Scene direction provides the location, atmosphere, and lighting details needed for reference generation.'
        })
      } catch {}
      return
    }
    
    setGeneratingSceneReferenceIndex(sceneIdx)
    const runId = `scene-ref:${sceneIdx}`
    startAgentRun({
      id: runId,
      title: 'Scene reference',
      subtitle: 'you can keep editing',
      itemLabel: `Scene ${sceneIdx + 1}`,
    })
    
    try {
      // Build intelligent prompt using scene direction
      const promptResult = buildSceneReferencePrompt(
        scene,
        objectReferencesRef.current || objectReferences
      )
      console.log('[handleGenerateSceneReferenceImage] Built prompt:', promptResult)
      
      // Make API call with the intelligent prompt
      const response = await fetch('/api/scene/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: projectId,
          sceneIndex: sceneIdx,
          customPrompt: promptResult.prompt,
          // Pass matched prop references for style consistency
          objectReferences: promptResult.matchedPropRefs,
          // CRITICAL: Exclude characters for scene references
          excludeCharacters: true,
          characters: [],
          quality: imageQuality,
        })
      })
      
      const data = await response.json()
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to generate scene reference')
      }
      
      // Update scene with the generated reference image
      // NOTE: Only set sceneReferenceImageUrl - NOT imageUrl (storyboard image)
      // Scene references are environment-only shots without actors
      if (data.imageUrl) {
        const latestScript = scriptRef.current ?? script
        const updatedScenes = [...(latestScript?.script?.scenes || [])]
        updatedScenes[sceneIdx] = {
          ...updatedScenes[sceneIdx],
          sceneReferenceImageUrl: data.imageUrl
        }
        
        const updatedScript = {
          ...latestScript,
          script: {
            ...latestScript?.script,
            scenes: updatedScenes
          }
        }
        
        scriptRef.current = updatedScript
        setScript(updatedScript)
        
        // Persist changed scene via delta save queue so scene references survive refresh
        try {
          await persistVisionScriptScenes(updatedScenes, 'handleGenerateSceneReferenceImage')
        } catch (saveError) {
          console.error('[handleGenerateSceneReferenceImage] Failed to persist:', saveError)
        }
        
        try { const { toast } = require('sonner'); toast.success('Scene reference generated!') } catch {}
        finishAgentRun(runId, { subtitle: `Scene ${sceneIdx + 1} reference ready` })
      }
    } catch (error: any) {
      console.error('[handleGenerateSceneReferenceImage] Error:', error)
      const guidance = evaluateGenerationError({ mediaType: 'still', rawError: error })
      try {
        toast.error(guidance.title, {
          description: guidance.explanation,
          duration: 12000,
        })
      } catch {}
      failAgentRun(runId, guidance.shortSummary)
    } finally {
      setGeneratingSceneReferenceIndex(null)
    }
  }

  /**
   * Upload a scene reference image (environment-only, no actors)
   * NOTE: Only updates sceneReferenceImageUrl - NOT imageUrl (storyboard image)
   */
  const handleUploadSceneReferenceImage = async (sceneIdx: number, file: File) => {
    try {
      const uploadedUrl = await uploadAssetViaAPI(file, projectId)
      
      const latestScript = scriptRef.current ?? script
      const updatedScenes = [...(latestScript?.script?.scenes || [])]
      updatedScenes[sceneIdx] = {
        ...updatedScenes[sceneIdx],
        sceneReferenceImageUrl: uploadedUrl
      }
      
      const updatedScript = {
        ...latestScript,
        script: {
          ...latestScript?.script,
          scenes: updatedScenes
        }
      }
      
      scriptRef.current = updatedScript
      setScript(updatedScript)
      
      // Persist changed scene via delta save queue so uploaded references survive refresh
      try {
        await persistVisionScriptScenes(updatedScenes, 'handleUploadSceneReferenceImage')
      } catch (saveError) {
        console.error('[handleUploadSceneReferenceImage] Failed to persist:', saveError)
      }
      
      try { const { toast } = require('sonner'); toast.success('Scene reference uploaded!') } catch {}
    } catch (error: any) {
      console.error('[handleUploadSceneReferenceImage] Error:', error)
      try { const { toast } = require('sonner'); toast.error('Failed to upload image') } catch {}
    }
  }

  const persistLocationReferences = async (updatedLocationRefs: LocationReference[]) => {
    locationReferencesRef.current = updatedLocationRefs
    const response = await persistObjectLibrary(objectReferencesRef.current, {
      objectDuplicateIgnores: objectDuplicateIgnoresRef.current,
      debugLabel: 'persistLocationReferences',
    })

    if (!response.ok) {
      throw new Error('Failed to persist location references')
    }
  }

  /** Sync live reference library + cast to project metadata before Express (server resolver source). */
  const syncVisionReferencesForExpress = async (options?: { includeScript?: boolean }) => {
    if (!projectId) return
    const storedDropped = projectRef.current?.metadata?.visionPhase?.references
      ?.droppedObjectReferenceIds as string[] | undefined
    const previousDropped = mergeDroppedObjectReferenceIds(
      objectTombstoneIdsRef.current,
      storedDropped
    )
    const references = visionReferencesPutPayload({
      sceneReferences: sceneReferencesRef.current,
      objectReferences: objectReferencesRef.current,
      locationReferences: locationReferencesRef.current,
      objectDuplicateIgnores: objectDuplicateIgnoresRef.current,
      previousObjectReferences: projectRef.current?.metadata?.visionPhase?.references
        ?.objectReferences,
      extraDroppedIds: objectTombstoneIdsRef.current,
      previousDroppedObjectReferenceIds: previousDropped,
      replaceObjectReferences: true,
    })
    objectTombstoneIdsRef.current = mergeDroppedObjectReferenceIds(
      previousDropped,
      references.droppedObjectReferenceIds
    )
    const persistedReferences = { ...references }
    delete persistedReferences.replaceObjectReferences

    const response = await serializedProjectSave(
      visionPhasePut({
        characters: charactersRef.current,
        references,
        ...(options?.includeScript && scriptRef.current ? { script: scriptRef.current } : {}),
      }),
      'syncVisionReferencesForExpress'
    )

    if (!response.ok) {
      throw new Error('Failed to sync references for Library Agent')
    }

    updateProjectState((prevVision) => ({
      characters: charactersRef.current,
      references: {
        ...(prevVision.references || {}),
        ...persistedReferences,
      },
    }))
  }

  const upsertLocationInList = (
    list: LocationReference[],
    nextLoc: LocationReference
  ): LocationReference[] =>
    list.some((ref) => ref.id === nextLoc.id)
      ? list.map((ref) => (ref.id === nextLoc.id ? nextLoc : ref))
      : [...list, nextLoc]

  /**
   * Pin a storyboard image as a location reference for visual consistency
   * across scenes at the same location.
   */
  const handlePinAsLocationReference = async (sceneIndex: number, imageUrl: string, sceneHeading: string) => {
    const location = extractLocation(sceneHeading)
    if (!location) {
      try { const { toast } = require('sonner'); toast.error('Could not determine location from scene heading') } catch {}
      return
    }
    
    const currentLocations = locationReferencesRef.current
    // Check if this location is already pinned
    const existingRef = currentLocations.find(ref => ref.location === location)
    if (existingRef) {
      try { const { toast } = require('sonner'); toast.info(`${location} already has a location reference`) } catch {}
      return
    }
    
    const newLocationRef: LocationReference = {
      id: uuidv4(),
      location,
      locationDisplay: sceneHeading,
      imageUrl,
      sourceSceneIndex: sceneIndex,
      sourceSceneHeading: sceneHeading,
      pinnedAt: new Date().toISOString()
    }
    
    const updatedLocationRefs = [...currentLocations, newLocationRef]
    locationReferencesRef.current = updatedLocationRefs
    setLocationReferences(updatedLocationRefs)
    
    // Persist to project metadata
    try {
      await persistLocationReferences(updatedLocationRefs)
      try { const { toast } = require('sonner'); toast.success(`📍 Pinned ${location} as location reference`) } catch {}
    } catch (error) {
      console.error('[handlePinAsLocationReference] Failed to save:', error)
      // Revert on error
      locationReferencesRef.current = currentLocations
      setLocationReferences(currentLocations)
      try { const { toast } = require('sonner'); toast.error('Failed to save location reference') } catch {}
    }
  }

  /**
   * Remove a location reference
   */
  const handleRemoveLocationReference = async (locationId: string) => {
    const currentLocations = locationReferencesRef.current
    const refToRemove = currentLocations.find(ref => ref.id === locationId)
    const updatedLocationRefs = currentLocations.filter(ref => ref.id !== locationId)
    locationReferencesRef.current = updatedLocationRefs
    setLocationReferences(updatedLocationRefs)
    
    // Persist to project metadata
    try {
      await persistLocationReferences(updatedLocationRefs)
      try { const { toast } = require('sonner'); toast.success(`Removed location reference for ${refToRemove?.location || 'location'}`) } catch {}
    } catch (error) {
      console.error('[handleRemoveLocationReference] Failed to save:', error)
      // Revert on error
      locationReferencesRef.current = currentLocations
      setLocationReferences(currentLocations)
      try { const { toast } = require('sonner'); toast.error('Failed to remove location reference') } catch {}
    }
  }

  /**
   * Batch update all location references (used by LocationLibrary for auto-extraction)
   */
  const handleUpdateLocationReferences = async (updatedLocations: LocationReference[]) => {
    const prevLocations = locationReferencesRef.current
    locationReferencesRef.current = updatedLocations
    setLocationReferences(updatedLocations)
    
    try {
      await persistLocationReferences(updatedLocations)
    } catch (error) {
      console.error('[handleUpdateLocationReferences] Failed to save:', error)
      locationReferencesRef.current = prevLocations
      setLocationReferences(prevLocations)
      try { const { toast } = require('sonner'); toast.error('Failed to save location references') } catch {}
    }
  }

  /**
   * Sequentially generate/update connected location set versions in strict
   * chronological order (`Base -> Step 1 -> Step 2 -> ...`), feeding each step's
   * newly generated image into the next step so no downstream version is left
   * out of order or stuck in a `Changed` (`needsImageRegen`) state.
   */
  const cascadeLocationVersionsSequentially = async (
    initialLocation: LocationReference,
    options: {
      runId: string
      catalogPropNames: string[]
      /** Chronological index to begin cascading from (0 = all versions after Base). */
      startChronologicalIndex: number
    }
  ): Promise<LocationReference> => {
    let workingLocation = initialLocation
    const sortedVersions = sortLocationVersionsChronologically(workingLocation.versions || [])
    const queue = sortedVersions
      .slice(options.startChronologicalIndex)
      .filter(
        (v) =>
          Boolean(v.id && v.stateNotes?.trim()) &&
          (Boolean(v.imageUrl?.trim()) || Boolean(v.needsImageRegen))
      )

    for (let idx = 0; idx < queue.length; idx++) {
      const targetVer = queue[idx]!
      const verLabel = `${workingLocation.location} — ${targetVer.name || `Step ${idx + 1}`}`
      setGeneratingLocationId(`${workingLocation.id}::${targetVer.id}`)
      patchAgentRun(options.runId, {
        subtitle: `Updating connected set step ${idx + 1}/${queue.length}: ${verLabel}...`,
        progressPct: Math.min(90, 65 + Math.round(((idx + 0.5) / queue.length) * 25)),
      })

      const anchor = resolveAnchorForLocationVersion(workingLocation, targetVer.id)
      const resolvedVerPrompt = resolveLocationVersionGenerationPrompt({
        storedPrompt: targetVer.generationPrompt?.trim(),
        locationName: workingLocation.location,
        stateNotes: targetVer.stateNotes,
        description: workingLocation.description,
        catalogPropNames: options.catalogPropNames,
        artStyle: lockedArtStyle,
      })
      const verResponse = await fetch('/api/vision/generate-location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          artStyle: lockedArtStyle,
          locationName: workingLocation.location,
          intExt: workingLocation.intExt,
          timeOfDay: workingLocation.timeOfDay,
          description: workingLocation.description,
          locationPrompt: resolvedVerPrompt,
          baseImageUrl: anchor.anchorImageUrl || workingLocation.imageUrl,
          stateNotes: targetVer.stateNotes,
          previousStateNotes: anchor.previousVersion?.stateNotes,
          versionId: targetVer.id,
          catalogPropNames: options.catalogPropNames,
        }),
      })
      if (!verResponse.ok) {
        const err = await verResponse.json().catch(() => ({}))
        throw new Error(err.error || `Failed to generate set version ${targetVer.name}`)
      }
      const verResult = await verResponse.json()
      workingLocation = patchLocationVersion(workingLocation, targetVer.id, {
        imageUrl: verResult.imageUrl,
        generationPrompt: resolvedVerPrompt ? verResult.prompt : undefined,
        needsImageRegen: false,
      })
      const nextList = upsertLocationInList(
        locationReferencesRef.current || locationReferences,
        workingLocation
      )
      locationReferencesRef.current = nextList
      setLocationReferences(nextList)
    }

    return workingLocation
  }

  /**
   * Generate a location reference image via AI
   * Uses animated overlay to block UI during generation (~15-30s)
   */
  const handleGenerateLocationImage = async (location: LocationReference) => {
    if (!location?.id) return
    
    setGeneratingLocationId(location.id)
    
    const locationLabel = location.location || 'Location'
    const runId = `location:${location.id}`
    startAgentRun({
      id: runId,
      title: 'Location',
      subtitle: 'you can keep editing',
      itemLabel: locationLabel,
    })
    
    try {
      patchAgentRun(runId, {
        subtitle: `Preparing prompt for ${locationLabel}...`,
        progressPct: 10,
      })

      const scenes = scriptRef.current?.script?.scenes ?? script?.script?.scenes ?? []
      const fixtures = mountedFixturesForLocation(location, scenes)
      const description = withMountedFixturesInLocationDescription(location.description, fixtures)
      const parentAnchor = resolveParentLocationAnchor(location, locationReferencesRef.current || locationReferences)
      const parentLoc = parentAnchor?.parentLocation
      const storedPrompt = resolveLocationBaseGenerationPrompt({
        storedPrompt: location.generationPrompt?.trim(),
        locationName: location.location,
        description,
        parentLocationName: parentLoc?.location || parentLoc?.locationDisplay,
        artStyle: lockedArtStyle,
      })
      const locationPrompt = storedPrompt
        ? withMountedFixturesInLocationDescription(storedPrompt, fixtures)
        : undefined
      const catalogPropNames = (objectReferencesRef.current || [])
        .map((obj) => obj.name)
        .filter((name): name is string => Boolean(name?.trim()))
      
      const response = await fetch('/api/vision/generate-location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          artStyle: lockedArtStyle,
          locationName: location.location,
          intExt: location.intExt,
          timeOfDay: location.timeOfDay,
          description,
          locationPrompt,
          parentLocationName: parentLoc?.location || parentLoc?.locationDisplay,
          parentLocationDescription: parentLoc?.description,
          subZoneLabel: parentAnchor?.subZoneLabel,
          parentReferenceImageUrl: parentLoc?.imageUrl,
          screenplayContext: {
            genre: project?.genre,
            tone: project?.tone || project?.metadata?.filmTreatmentVariant?.tone_description,
            setting: project?.metadata?.filmTreatmentVariant?.setting,
            visualStyle: project?.metadata?.filmTreatmentVariant?.visual_style || project?.metadata?.filmTreatmentVariant?.style,
          }
        })
      })
      
      patchAgentRun(runId, { subtitle: 'Rendering location image...', progressPct: 60 })
      
      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Failed to generate location image')
      }
      
      const result = await response.json()
      const latestBase =
        (locationReferencesRef.current || []).find((ref) => ref.id === location.id) || location
      
      let nextLoc = withStaleVersionsAfterBaseChange({
        ...latestBase,
        imageUrl: result.imageUrl,
        generationPrompt: storedPrompt ? result.prompt : undefined,
        description,
      })
      let updatedLocations = upsertLocationInList(
        locationReferencesRef.current || locationReferences,
        nextLoc
      )
      locationReferencesRef.current = updatedLocations
      setLocationReferences(updatedLocations)

      // Sequentially cascade any connected set versions on top of the new Base image
      nextLoc = await cascadeLocationVersionsSequentially(nextLoc, {
        runId,
        catalogPropNames,
        startChronologicalIndex: 0,
      })
      updatedLocations = upsertLocationInList(
        locationReferencesRef.current || locationReferences,
        nextLoc
      )
      locationReferencesRef.current = updatedLocations
      setLocationReferences(updatedLocations)
      
      patchAgentRun(runId, { subtitle: 'Saving location reference...', progressPct: 95 })
      // Persist
      await persistLocationReferences(updatedLocations)
      
      finishAgentRun(runId, { subtitle: `${locationLabel} image generated` })
      try { const { toast } = require('sonner'); toast.success(`Generated image for ${locationLabel}`) } catch {}
    } catch (error: any) {
      console.error('[handleGenerateLocationImage] Error:', error)
      try { const { toast } = require('sonner'); toast.error(error.message || 'Failed to generate location image') } catch {}
      failAgentRun(runId, error.message || 'Failed to generate location image')
    } finally {
      setGeneratingLocationId(null)
    }
  }

  /**
   * Generate a location reference image via AI with LocationPromptBuilder payload.
   * Forwards the user-composed prompt, art style, camera settings to the API.
   * When `versionId` is set, patches that nested version instead of the base still.
   */
  const handleGenerateLocationImageWithPrompt = async (payload: {
    location: LocationReference
    locationPrompt: string
    artStyle?: string
    shotType?: string
    cameraAngle?: string
    lighting?: string
    additionalDetails?: string
    rawMode?: boolean
    versionId?: string
  }) => {
    const { location } = payload
    if (!location?.id) return

    const version = payload.versionId
      ? location.versions?.find((entry) => entry.id === payload.versionId)
      : undefined
    if (payload.versionId && !version) return
    if (version && !location.imageUrl) {
      try { const { toast } = require('sonner'); toast.error('Generate the base location image first') } catch {}
      return
    }

    const catalogPropNames = (objectReferencesRef.current || [])
      .map((obj) => obj.name)
      .filter((name): name is string => Boolean(name?.trim()))

    setGeneratingLocationId(
      version ? `${location.id}::${version.id}` : location.id
    )

    const locationLabel = version
      ? `${location.location} — ${version.name}`
      : location.location || 'Location'
    const runId = `location:${version ? `${location.id}::${version.id}` : location.id}`
    startAgentRun({
      id: runId,
      title: 'Location',
      subtitle: 'you can keep editing',
      itemLabel: locationLabel,
    })

    try {
      patchAgentRun(runId, {
        subtitle: `Preparing prompt for ${locationLabel}...`,
        progressPct: 10,
      })

      const scenes = scriptRef.current?.script?.scenes ?? script?.script?.scenes ?? []
      const fixtures = mountedFixturesForLocation(location, scenes)
      const description = withMountedFixturesInLocationDescription(location.description, fixtures)
      const cleanedPayloadPrompt = sanitizeLegacyLocationPromptPriming(payload.locationPrompt)
      const locationPrompt = version
        ? cleanedPayloadPrompt
        : withMountedFixturesInLocationDescription(cleanedPayloadPrompt, fixtures)
      const parentAnchor = !version
        ? resolveParentLocationAnchor(location, locationReferencesRef.current || locationReferences)
        : null
      const parentLoc = parentAnchor?.parentLocation
      const versionAnchor = version
        ? resolveAnchorForLocationVersion(location, version.id)
        : null
      const previousVersion = versionAnchor?.previousVersion

      const response = await fetch('/api/vision/generate-location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          locationName: location.location,
          intExt: location.intExt,
          timeOfDay: location.timeOfDay,
          description,
          locationPrompt,
          artStyle: payload.artStyle || lockedArtStyle,
          shotType: payload.shotType,
          cameraAngle: payload.cameraAngle,
          lighting: payload.lighting,
          additionalDetails: payload.additionalDetails,
          rawMode: payload.rawMode,
          ...(parentLoc
            ? {
                parentLocationName: parentLoc.location || parentLoc.locationDisplay,
                parentLocationDescription: parentLoc.description,
                subZoneLabel: parentAnchor?.subZoneLabel,
                parentReferenceImageUrl: parentLoc.imageUrl,
              }
            : {}),
          screenplayContext: {
            genre: project?.genre,
            tone: project?.tone || project?.metadata?.filmTreatmentVariant?.tone_description,
            setting: project?.metadata?.filmTreatmentVariant?.setting,
            visualStyle: project?.metadata?.filmTreatmentVariant?.visual_style || project?.metadata?.filmTreatmentVariant?.style,
          },
          ...(version
            ? {
                baseImageUrl: versionAnchor?.anchorImageUrl || location.imageUrl,
                stateNotes: version.stateNotes,
                previousStateNotes: previousVersion?.stateNotes,
                versionId: version.id,
                catalogPropNames,
              }
            : {}),
        })
      })

      patchAgentRun(runId, { subtitle: 'Rendering location image...', progressPct: 60 })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Failed to generate location image')
      }

      const result = await response.json()
      const latestInRef = (locationReferencesRef.current || []).find(
        (ref) => ref.id === location.id
      )
      const baseForPatch =
        version && !latestInRef?.versions?.some((entry) => entry.id === version.id)
          ? location
          : latestInRef || location

      let nextLoc: LocationReference
      let startCascadeIdx = 0
      if (version) {
        nextLoc = withStaleDownstreamVersionsAfterVersionChange(
          patchLocationVersion(baseForPatch, version.id, {
            imageUrl: result.imageUrl,
            generationPrompt: result.prompt,
            needsImageRegen: false,
          }),
          version.id
        )
        startCascadeIdx = (versionAnchor?.chronologicalIndex ?? 0) + 1
      } else {
        nextLoc = withStaleVersionsAfterBaseChange({
          ...baseForPatch,
          imageUrl: result.imageUrl,
          generationPrompt: result.prompt,
          description,
        })
        startCascadeIdx = 0
      }

      let updatedLocations = upsertLocationInList(
        locationReferencesRef.current || locationReferences,
        nextLoc
      )
      locationReferencesRef.current = updatedLocations
      setLocationReferences(updatedLocations)

      // Cascade any downstream connected set versions sequentially
      nextLoc = await cascadeLocationVersionsSequentially(nextLoc, {
        runId,
        catalogPropNames,
        startChronologicalIndex: startCascadeIdx,
      })
      updatedLocations = upsertLocationInList(
        locationReferencesRef.current || locationReferences,
        nextLoc
      )
      locationReferencesRef.current = updatedLocations
      setLocationReferences(updatedLocations)

      patchAgentRun(runId, { subtitle: 'Saving location reference...', progressPct: 95 })
      await persistLocationReferences(updatedLocations)

      finishAgentRun(runId, { subtitle: `${locationLabel} image generated` })
      try { const { toast } = require('sonner'); toast.success(`Generated image for ${locationLabel}`) } catch {}
    } catch (error: any) {
      console.error('[handleGenerateLocationImageWithPrompt] Error:', error)
      try { const { toast } = require('sonner'); toast.error(error.message || 'Failed to generate location image') } catch {}
      failAgentRun(runId, error.message || 'Failed to generate location image')
    } finally {
      setGeneratingLocationId(null)
    }
  }

  /**
   * Upload a location reference image
   */
  const handleUploadLocationImage = async (locationId: string, file: File) => {
    const location =
      (locationReferencesRef.current || locationReferences).find(ref => ref.id === locationId)
    if (!location) return
    
    try {
      // Upload via the blob upload utility
      const imageUrl = await uploadAssetViaAPI(file, projectId)
      if (!imageUrl) throw new Error('Upload failed')
      
      // Update location with the uploaded image using latest ref state
      const latestLocations = locationReferencesRef.current || locationReferences
      const updatedLocations = latestLocations.some(ref => ref.id === locationId)
        ? latestLocations.map(ref =>
            ref.id === locationId
              ? withStaleVersionsAfterBaseChange({ ...ref, imageUrl })
              : ref
          )
        : [...latestLocations, withStaleVersionsAfterBaseChange({ ...location, imageUrl })]
      locationReferencesRef.current = updatedLocations
      setLocationReferences(updatedLocations)
      
      // Persist
      await persistLocationReferences(updatedLocations)
      try { const { toast } = require('sonner'); toast.success(`Uploaded image for ${location.location}`) } catch {}
    } catch (error: any) {
      console.error('[handleUploadLocationImage] Error:', error)
      try { const { toast } = require('sonner'); toast.error(error?.message || 'Failed to upload location image') } catch {}
    }
  }

  const handleGenerateLocationVersion = async (
    location: LocationReference,
    version: LocationVersion
  ) => {
    if (!location?.id || !version?.id) return
    if (!location.imageUrl) {
      try { const { toast } = require('sonner'); toast.error('Generate the base location image first') } catch {}
      return
    }

    const catalogPropNames = (objectReferencesRef.current || [])
      .map((obj) => obj.name)
      .filter((name): name is string => Boolean(name?.trim()))
    const sortedVersions = sortLocationVersionsChronologically(location.versions || [])
    const requestedIdx = sortedVersions.findIndex((entry) => entry.id === version.id)
    const firstPendingIdx = sortedVersions.findIndex(
      (entry) =>
        Boolean(entry.id && entry.stateNotes?.trim()) &&
        (!entry.imageUrl?.trim() || Boolean(entry.needsImageRegen))
    )
    // Never update a later set version out of order while an earlier step is still missing/stale
    const startIdx =
      firstPendingIdx >= 0 && requestedIdx >= 0
        ? Math.min(firstPendingIdx, requestedIdx)
        : requestedIdx >= 0
          ? requestedIdx
          : 0
    const startVersion = sortedVersions[startIdx] || version

    setGeneratingLocationId(`${location.id}::${startVersion.id}`)
    const locationLabel = `${location.location} — ${startVersion.name}`
    const runId = `location:${location.id}::${startVersion.id}`
    startAgentRun({
      id: runId,
      title: 'Location',
      subtitle: 'you can keep editing',
      itemLabel: locationLabel,
    })

    try {
      patchAgentRun(runId, {
        subtitle: `Preparing set-state version for ${locationLabel}...`,
        progressPct: 10,
      })

      const startAnchor = resolveAnchorForLocationVersion(location, startVersion.id)
      const resolvedStartVerPrompt = resolveLocationVersionGenerationPrompt({
        storedPrompt: startVersion.generationPrompt?.trim(),
        locationName: location.location,
        stateNotes: startVersion.stateNotes,
        description: location.description,
        catalogPropNames,
        artStyle: lockedArtStyle,
      })
      const response = await fetch('/api/vision/generate-location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          artStyle: lockedArtStyle,
          locationName: location.location,
          intExt: location.intExt,
          timeOfDay: location.timeOfDay,
          description: location.description,
          locationPrompt: resolvedStartVerPrompt,
          baseImageUrl: startAnchor.anchorImageUrl || location.imageUrl,
          stateNotes: startVersion.stateNotes,
          previousStateNotes: startAnchor.previousVersion?.stateNotes,
          versionId: startVersion.id,
          catalogPropNames,
        }),
      })

      patchAgentRun(runId, { subtitle: 'Rendering set-state version...', progressPct: 60 })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Failed to generate location version')
      }

      const result = await response.json()
      const latestInRef = (locationReferencesRef.current || []).find(
        (ref) => ref.id === location.id
      )
      const baseForPatch = latestInRef?.versions?.some((entry) => entry.id === startVersion.id)
        ? latestInRef
        : location
      let nextLoc = withStaleDownstreamVersionsAfterVersionChange(
        patchLocationVersion(baseForPatch, startVersion.id, {
          imageUrl: result.imageUrl,
          generationPrompt: resolvedStartVerPrompt ? result.prompt : undefined,
          needsImageRegen: false,
        }),
        startVersion.id
      )
      // Also ensure the user's explicitly requested version (if later than startIdx) is marked to run in the cascade
      if (requestedIdx > startIdx) {
        nextLoc = patchLocationVersion(nextLoc, version.id, { needsImageRegen: true })
      }
      let updatedLocations = upsertLocationInList(
        locationReferencesRef.current || locationReferences,
        nextLoc
      )
      locationReferencesRef.current = updatedLocations
      setLocationReferences(updatedLocations)

      // Sequentially cascade all subsequent connected set versions in chronological order
      nextLoc = await cascadeLocationVersionsSequentially(nextLoc, {
        runId,
        catalogPropNames,
        startChronologicalIndex: startIdx + 1,
      })
      updatedLocations = upsertLocationInList(
        locationReferencesRef.current || locationReferences,
        nextLoc
      )
      locationReferencesRef.current = updatedLocations
      setLocationReferences(updatedLocations)

      patchAgentRun(runId, { subtitle: 'Saving location version...', progressPct: 95 })
      await persistLocationReferences(updatedLocations)

      finishAgentRun(runId, { subtitle: `${locationLabel} generated` })
      try { const { toast } = require('sonner'); toast.success(`Generated version for ${locationLabel}`) } catch {}
    } catch (error: any) {
      console.error('[handleGenerateLocationVersion] Error:', error)
      try { const { toast } = require('sonner'); toast.error(error.message || 'Failed to generate location version') } catch {}
      failAgentRun(runId, error.message || 'Failed to generate location version')
    } finally {
      setGeneratingLocationId(null)
    }
  }

  const handleAddDirectedLocationVersion = async (
    payload: {
      locationId: string
      name: string
      stateNotes: string
      appliesFrom: { sceneNumber: number; beatIndex: number; beatId?: string }
    }
  ) => {
    const latest = locationReferencesRef.current
    const loc = latest.find((ref) => ref.id === payload.locationId)
    if (!loc) {
      try { const { toast } = require('sonner'); toast.error('Location not found') } catch {}
      return
    }
    const { location: nextLoc, version } = appendDirectedLocationVersion(loc, payload)
    const updatedLocations = latest.map((ref) => (ref.id === loc.id ? nextLoc : ref))
    locationReferencesRef.current = updatedLocations
    setLocationReferences(updatedLocations)
    try {
      await persistLocationReferences(updatedLocations)
    } catch (error: any) {
      console.error('[handleAddDirectedLocationVersion] Error:', error)
      try { const { toast } = require('sonner'); toast.error(error?.message || 'Failed to add directed set version') } catch {}
      return
    }
    await handleGenerateLocationVersion(nextLoc, version)
  }

  const handleUpdateRequirementInline = async (payload: JitRequirementUpdatePayload) => {
    if (payload.kind === 'cast') {
      if (payload.appearanceDescription !== undefined) {
        await handleUpdateCharacterAppearance(payload.characterId, payload.appearanceDescription)
      }
      if (payload.height !== undefined) {
        await handleUpdateCharacterAttributes(payload.characterId, { height: payload.height })
      }
      return
    }
    if (payload.kind === 'wardrobe') {
      await handleUpdateCharacterWardrobe(payload.characterId, {
        action: 'update',
        wardrobeId: payload.wardrobeId,
        defaultWardrobe: payload.description,
        wardrobeAccessories: payload.accessories,
        needsImageRegen: true,
      })
      return
    }
    if (payload.kind === 'location') {
      const latest = locationReferencesRef.current
      const updated = latest.map((loc) =>
        loc.id === payload.locationId
          ? {
              ...loc,
              ...(payload.description !== undefined ? { description: payload.description } : {}),
              ...(payload.canonicalScale ? { canonicalScale: payload.canonicalScale } : {}),
            }
          : loc
      )
      await handleUpdateLocationReferences(updated)
      return
    }
    if (payload.kind === 'location-version') {
      const latest = locationReferencesRef.current
      const updated = latest.map((loc) =>
        loc.id === payload.locationId
          ? patchLocationVersion(loc, payload.versionId, {
              stateNotes: payload.stateNotes,
              needsImageRegen: true,
            })
          : loc
      )
      await handleUpdateLocationReferences(updated)
      return
    }
    if (payload.kind === 'prop') {
      await handleUpdateObjectReference(payload.objectId, {
        ...(payload.description !== undefined ? { description: payload.description } : {}),
        ...(payload.dimensions !== undefined ? { dimensions: payload.dimensions } : {}),
      })
    }
  }

  const handleSyncContinuityCatalog = async (payload: {
    characters?: any[]
    locationReferences?: LocationReference[]
    objectReferences?: VisualReference[]
  }) => {
    if (payload.characters) {
      charactersRef.current = payload.characters
      setCharacters(payload.characters)
    }
    if (payload.locationReferences) {
      locationReferencesRef.current = payload.locationReferences
      setLocationReferences(payload.locationReferences)
    }
    if (payload.objectReferences) {
      objectReferencesRef.current = payload.objectReferences
      setObjectReferences(payload.objectReferences)
    }
    try {
      if (payload.characters) {
        await persistVisionCharacters(payload.characters, 'handleSyncContinuityCatalog')
      }
      await persistObjectLibrary(objectReferencesRef.current, {
        objectDuplicateIgnores: objectDuplicateIgnoresRef.current,
        debugLabel: 'handleSyncContinuityCatalog',
      })
    } catch (error) {
      console.error('[handleSyncContinuityCatalog] Failed to persist:', error)
    }
  }

  const handleUploadLocationVersionImage = async (
    locationId: string,
    versionId: string,
    file: File
  ) => {
    const location = (locationReferencesRef.current || locationReferences).find(
      (ref) => ref.id === locationId
    )
    if (!location) return

    try {
      const imageUrl = await uploadAssetViaAPI(file, projectId)
      if (!imageUrl) throw new Error('Upload failed')

      const latestLocations = locationReferencesRef.current || locationReferences
      const updatedLocations = latestLocations.some((ref) => ref.id === locationId)
        ? latestLocations.map((ref) =>
            ref.id === locationId
              ? patchLocationVersion(ref, versionId, {
                  imageUrl,
                  needsImageRegen: false,
                })
              : ref
          )
        : [
            ...latestLocations,
            patchLocationVersion(location, versionId, {
              imageUrl,
              needsImageRegen: false,
            }),
          ]
      locationReferencesRef.current = updatedLocations
      setLocationReferences(updatedLocations)
      await persistLocationReferences(updatedLocations)
      try { const { toast } = require('sonner'); toast.success(`Uploaded version image for ${location.location}`) } catch {}
    } catch (error: any) {
      console.error('[handleUploadLocationVersionImage] Error:', error)
      try { const { toast } = require('sonner'); toast.error(error?.message || 'Failed to upload location version image') } catch {}
    }
  }

  /**
   * Add scene reference to the Reference Library
   */
  const handleAddSceneReferenceToLibrary = async (
    sceneIdx: number,
    imageUrl: string,
    name: string
  ) => {
    const newRef: VisualReference = {
      id: uuidv4(),
      type: 'scene',
      name: `Scene ${sceneIdx + 1}: ${name}`,
      description: `Scene reference from Scene ${sceneIdx + 1}`,
      imageUrl,
      createdAt: new Date().toISOString(),
    }
    const updatedSceneRefs = [...sceneReferencesRef.current, newRef]
    sceneReferencesRef.current = updatedSceneRefs
    setSceneReferences(updatedSceneRefs)
    try {
      const response = await persistObjectLibrary(objectReferencesRef.current, {
        objectDuplicateIgnores: objectDuplicateIgnoresRef.current,
        debugLabel: 'handleAddSceneReferenceToLibrary',
      })
      if (!response.ok) {
        throw new Error('Failed to save scene reference')
      }
      try { const { toast } = require('sonner'); toast.success('Added to Reference Library') } catch {}
    } catch (error) {
      console.error('[handleAddSceneReferenceToLibrary] Failed to persist:', error)
      try { const { toast } = require('sonner'); toast.error('Failed to save scene reference') } catch {}
    }
  }

  /**
   * Queue missing Cast, Location, and Prop reference images as a background batch.
   *
   * The old version drove every image from this component behind a blocking
   * overlay, which meant a 26-item run froze the page for minutes and a reload
   * lost the whole thing. Now the server owns the queue and the user keeps
   * editing while it runs.
   */
  const handleExpressGenerateReferences = async (
    scope?: ReferenceExpressScope,
    options?: ReferenceExpressStartOptions
  ): Promise<ReferenceExpressStartOutcome> => {
    if (!projectId) return { outcome: 'error', error: 'No project loaded' }

    const continuityRun = !!scope?.continuityShots?.length
    const agentLabel = referenceExpressAgentLabel(scope?.kinds, {
      sceneScoped: !!scope?.sceneIndices?.length,
      continuity: continuityRun,
    })

    if (referenceExpressJob.isActive) {
      toast.info(`${agentLabel} is already running`, {
        description: 'Watch the status card in the corner — you can keep working.',
      })
      return { outcome: 'already-running' }
    }

    const sceneScoped = !!scope?.sceneIndices?.length

    setIsExpressGeneratingReferences(true)
    try {
      await syncVisionReferencesForExpress({
        includeScript: options?.includeScriptInSync,
      })

      const res = await fetch('/api/vision/references/express/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          projectId,
          sceneIndices: scope?.sceneIndices,
          itemKeys: continuityRun ? undefined : scope?.itemKeys,
          kinds: scope?.kinds,
          locationIds: scope?.locationIds,
          ...(continuityRun ? { continuityShots: scope?.continuityShots } : {}),
        }),
      })
      const data = await res.json().catch(() => ({}))

      if (res.status === 409 && data?.code === 'SCRIPT_NOT_READY') {
        toast.info('This scene’s script is not finalized yet', {
          description:
            'Finish the scene script and its direction before drawing references. Generating now would be redrawn when the script changes.',
        })
        setIsExpressGeneratingReferences(false)
        return { outcome: 'script-not-ready' }
      }
      if (res.status === 409 && data?.code === 'NOTHING_TO_GENERATE') {
        toast.info(
          sceneScoped
            ? 'This scene already has every reference it needs'
            : 'All reference images are already generated'
        )
        setIsExpressGeneratingReferences(false)
        return { outcome: 'nothing-to-do' }
      }
      if (!res.ok) {
        throw new Error(data?.error || `Failed to start ${agentLabel}`)
      }

      referenceExpressJob.track(data.jobId, {
        status: data.status || 'queued',
        progress: 0,
        payload: {
          itemCount: data.itemCount,
          agentLabel,
          catalogSync: data.catalogSync,
        },
      })

      // Tied to an explicit user action so the browser prompt has context.
      void ensureBrowserNotificationPermission()

      const count = Number(data.itemCount || 0)
      const sceneLabel = scope?.sceneIndices?.length === 1 ? ` for scene ${scope.sceneIndices[0] + 1}` : ''
      const catalogSync = data.catalogSync === 'location'
      const selectedLocations = scope?.locationIds?.length ?? 0
      const description = catalogSync
        ? selectedLocations > 0
          ? `Refreshing ${selectedLocations} location${selectedLocations === 1 ? '' : 's'} from the script, then generating ${count} reference image${count === 1 ? '' : 's'} in the background. Keep working — we'll notify you when they're ready.`
          : count > 0
          ? `Updating locations from the script, then generating ${count} reference image${count === 1 ? '' : 's'}${sceneLabel} in the background. Keep working — we'll notify you when they're ready.`
          : 'Updating locations from the script in the background. We\'ll generate any missing stills next.'
        : `Generating ${count} reference image${count === 1 ? '' : 's'}${sceneLabel} in the background. Keep working — we'll notify you when they're ready.`
      toast.success(`${agentLabel} started`, {
        description,
        duration: 8000,
      })

      if (options?.waitUntilDone) {
        await referenceExpressJob.waitUntilSettled()
        await refreshReferencesFromServer()
      }

      return { outcome: 'started', itemCount: count }
    } catch (error) {
      console.error('[handleExpressGenerateReferences] Error:', error)
      const message =
        error instanceof Error ? error.message : `Failed to start ${agentLabel}`
      toast.error(message)
      setIsExpressGeneratingReferences(false)
      return { outcome: 'error', error: message }
    }
  }

  const refreshPromoSceneDirection = async (sceneIndex: number) => {
    const scenes = scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []
    const scene = scenes[sceneIndex] as Record<string, unknown> | undefined
    if (!scene || isSceneOutline(scene) || !sceneHasScreenplayBody(scene)) return
    if (isSceneScriptReadyForReferences(scene)) return
    const activeProjectId = projectRef.current?.id || project?.id || projectId
    if (!activeProjectId) throw new Error('Project must be loaded before Continuity Agent runs.')
    const directionResponse = await fetch('/api/scene/generate-direction', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: activeProjectId,
        sceneIndex,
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
        typeof data?.error === 'string'
          ? data.error
          : 'Scene direction has to match the script before continuity plates are drawn.'
      )
    }
    const nextScene = ensureSceneBeats({
      ...scene,
      sceneDirection: {
        ...data.sceneDirection,
        basedOnContentHash: generateSceneContentHash(scene),
      },
    } as Record<string, unknown>) as Record<string, unknown>
    setScript((currentScript: any) => {
      if (!currentScript) return currentScript
      const list = currentScript.script?.scenes ?? currentScript.scenes
      if (!Array.isArray(list)) return currentScript
      const updatedScenes = [...list]
      updatedScenes[sceneIndex] = nextScene
      const next = currentScript.script?.scenes
        ? { ...currentScript, script: { ...currentScript.script, scenes: updatedScenes } }
        : { ...currentScript, scenes: updatedScenes }
      scriptRef.current = next
      return next
    })
  }

  const ensurePromoContinuityPlates = async (
    beatPlan: Array<{ sceneIndex: number; beatId: string }>
  ) => {
    const scenes = scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []
    const shots = beatPlan.filter((beat) => {
      const scene = scenes[beat.sceneIndex] as Record<string, unknown> | undefined
      return !!scene && !isSceneOutline(scene) && sceneHasScreenplayBody(scene)
    })
    if (shots.length === 0) return

    const sceneIndices = [...new Set(shots.map((shot) => shot.sceneIndex))].sort((a, b) => a - b)
    for (const sceneIndex of sceneIndices) {
      await refreshPromoSceneDirection(sceneIndex)
    }

    const start = () =>
      handleExpressGenerateReferences({
        sceneIndices,
        continuityShots: shots.map((shot) => ({
          sceneIndex: shot.sceneIndex,
          beatId: shot.beatId,
        })),
      })

    let started = await start()
    if (started.outcome === 'already-running') {
      await referenceExpressJob.waitUntilSettled()
      await refreshReferencesFromServer()
      started = await start()
    }
    if (started.outcome === 'nothing-to-do') return
    if (started.outcome === 'script-not-ready') {
      throw new Error('Finish the promo scenes’ scripts before drawing continuity plates.')
    }
    if (started.outcome === 'error') throw new Error(started.error)
    if (started.outcome !== 'started') {
      throw new Error('Continuity Agent is already running.')
    }

    const settled = await referenceExpressJob.waitUntilSettled()
    await refreshReferencesFromServer()
    if (!settled || settled.status !== 'completed') {
      throw new Error(settled?.error || 'Continuity plates failed')
    }
  }
  ensurePromoContinuityRef.current = ensurePromoContinuityPlates

  const refreshPromoSceneDirectionRef = useRef(refreshPromoSceneDirection)
  refreshPromoSceneDirectionRef.current = refreshPromoSceneDirection
  const handleExpressGenerateReferencesRef = useRef(handleExpressGenerateReferences)
  handleExpressGenerateReferencesRef.current = handleExpressGenerateReferences

  /**
   * The scene card's Continuity Agent — updates scene direction if needed,
   * syncs continuity references from scene & shot direction, and draws any
   * missing reference stills for this scene.
   */
  const handleExpressSceneReferences = useCallback(
    async (sceneIndex: number, options?: { itemKeys?: string[] }): Promise<ReferenceExpressStartOutcome> => {
      const scenes = scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []
      const scene = scenes[sceneIndex] as Record<string, unknown> | undefined
      const continuity = sceneContinuityActions(scene)
      if (scene && !continuity.canGenerate) {
        toast.info('This scene’s script is not finalized yet', {
          description:
            'Finish the scene script before running Continuity Agent. Generating now would be redrawn when the script changes.',
        })
        return { outcome: 'script-not-ready' as const }
      }
      if (referenceExpressJob.isActive) {
        toast.info('Continuity Agent is already running', {
          description: 'Watch the status card in the corner — you can keep working.',
        })
        return { outcome: 'already-running' as const }
      }

      setIsExpressGeneratingReferences(true)
      try {
        if (continuity.needsSceneDirection) {
          toast.info(`Updating scene direction for Scene ${sceneIndex + 1}…`)
          await refreshPromoSceneDirectionRef.current(sceneIndex)
        }

        const currentScenes = scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []
        if (Array.isArray(currentScenes) && currentScenes[sceneIndex]) {
          const synced = syncSceneDirectionToContinuityCatalog({
            scenes: currentScenes,
            sceneIdx: sceneIndex,
            characters: charactersRef.current ?? [],
            locationReferences: (locationReferencesRef.current ?? []) as LocationReference[],
            objectReferences: (objectReferencesRef.current ?? []) as VisualReference[],
          })
          if (synced.charactersChanged) {
            charactersRef.current = synced.characters as any
            setCharacters(synced.characters as any)
          }
          if (synced.locationsChanged) {
            locationReferencesRef.current = synced.locationReferences
            setLocationReferences(synced.locationReferences)
          }
          if (synced.objectsChanged) {
            objectReferencesRef.current = synced.objectReferences
            setObjectReferences(synced.objectReferences)
          }
          setScript((currentScript: any) => {
            if (!currentScript) return currentScript
            const next = currentScript.script?.scenes
              ? { ...currentScript, script: { ...currentScript.script, scenes: synced.scenes } }
              : { ...currentScript, scenes: synced.scenes }
            scriptRef.current = next
            return next
          })
        }

        return await handleExpressGenerateReferencesRef.current(
          {
            sceneIndices: [sceneIndex],
            itemKeys: options?.itemKeys,
          },
          { includeScriptInSync: true }
        )
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to run Continuity Agent'
        toast.error(message)
        setIsExpressGeneratingReferences(false)
        return { outcome: 'error' as const, error: message }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectId, project?.id, referenceExpressJob.isActive]
  )

  const handleRegenerateScene = async (sceneIndex: number) => {
    // Implement scene regeneration
    console.log('Regenerate scene:', sceneIndex)
  }

  const handleGenerateSceneImage = async (sceneIdx: number, selectedCharacters?: any[] | any, options?: { excludeCharacters?: boolean }) => {
    console.log('[handleGenerateSceneImage] Called with sceneIdx:', sceneIdx)
    console.log('[handleGenerateSceneImage] selectedCharacters:', selectedCharacters)
    console.log('[handleGenerateSceneImage] options:', options)
    
    const currentScript = scriptRef.current || script
    const scene = currentScript?.script?.scenes?.[sceneIdx]
    console.log('[handleGenerateSceneImage] Scene found:', !!scene)
    console.log('[handleGenerateSceneImage] Scene fields:', scene ? {
      hasVisualDescription: !!scene.visualDescription,
      hasAction: !!scene.action,
      hasSummary: !!scene.summary,
      hasHeading: !!scene.heading
    } : 'no scene')
    
    // Accept any scene description field: visualDescription, action, summary, or heading
    const sceneDescription = scene?.visualDescription || scene?.action || scene?.summary || scene?.heading
    if (!scene || !sceneDescription) {
      console.warn('[handleGenerateSceneImage] No visual description available for scene', sceneIdx)
      try { const { toast } = require('sonner'); toast.error('Scene must have a description to generate image') } catch {}
      return
    }
    
    console.log('[handleGenerateSceneImage] Scene description found, proceeding with generation...')
    
    const frameRunId = `gallery-frame:scene-${sceneIdx}`
    if (!batchGeneratingRef.current) {
      startAgentRun({
        id: frameRunId,
        title: 'Frame',
        subtitle: 'you can keep editing',
        itemLabel: `Scene ${sceneIdx + 1}`,
      })
    }
    setGeneratingKeyframeSceneNumber(sceneIdx + 1)
    
    try {
      // Check if we received prompt data object (from Scene Prompt Builder)
      let sceneCharacters: any[] = []
      let promptData: any = {}
      
      if (selectedCharacters && typeof selectedCharacters === 'object') {
        // Check if it's a prompt data object from Scene Prompt Builder
        if (selectedCharacters.characters && Array.isArray(selectedCharacters.characters)) {
          promptData = selectedCharacters  // Contains customPrompt, artStyle, shotType, etc.
          promptData.characterSelectionExplicit = true  // User made explicit choice (even if empty = no characters wanted)
          sceneCharacters = selectedCharacters.characters
        } else if (Array.isArray(selectedCharacters)) {
          // Legacy: Just character array — still explicit since caller passed specific characters
          promptData.characterSelectionExplicit = true
          sceneCharacters = selectedCharacters
        } else {
          // Single character object
          promptData.characterSelectionExplicit = true
          sceneCharacters = [selectedCharacters]
        }
      } else {
        const scenes = script?.script?.scenes ?? []
        const storyboardNoCharacterScene = isStoryboardNoCharacterScene(
          scene,
          sceneIdx + 1,
          scenes.length
        )

        if (storyboardNoCharacterScene || options?.excludeCharacters) {
          console.log('[handleGenerateSceneImage] Title/credits/no-talent scene — skipping character auto-detection')
          sceneCharacters = []
          promptData.characterSelectionExplicit = true
        } else {
          const sceneText = [
            scene.heading || '',
            scene.action || '',
            scene.visualDescription || '',
            ...(scene.dialogue || []).map((d: any) => d.character || ''),
          ].join(' ')

          sceneCharacters = findSceneCharacters(sceneText, characters, {
            maskPhrases: [
              ...objectReferences.map((ref) => ref.name).filter(Boolean),
              ...locationReferences.map((ref) => ref.location || ref.locationDisplay || '').filter(Boolean),
            ],
          })
        }
      }
      
      // DEBUG: Log character referenceImage status before sending to API
      console.log('[generateSceneImage] Characters state referenceImage status:', 
        characters.map(c => ({ name: c.name, hasReferenceImage: !!c.referenceImage })))
      console.log('[generateSceneImage] Scene characters being sent:', 
        sceneCharacters.map((c: any) => ({ 
          name: c.name, 
          hasReferenceImage: !!c.referenceImage,
          referenceImageUrl: c.referenceImage ? c.referenceImage.substring(0, 50) + '...' : 'none' 
        })))
      
      // Log object references if provided
      if (promptData.objectReferences?.length > 0) {
        console.log('[generateSceneImage] Object references being sent:', 
          promptData.objectReferences.map((o: any) => ({ 
            name: o.name, 
            hasImage: !!o.imageUrl,
            importance: o.importance 
          })))
      }
      
      console.log('[handleGenerateSceneImage] Making API call to /api/scene/generate-image...')
      const requestBody = { 
        projectId: projectId,
        sceneIndex: sceneIdx,
        // Use scenePrompt from prompt builder if provided, otherwise use scene description
        scenePrompt: promptData.scenePrompt || scene.visualDescription || scene.action || scene.heading,
        // Legacy support: customPrompt (if provided, will be used by API)
        customPrompt: promptData.customPrompt,
        artStyle: promptData.artStyle || lockedArtStyle,
        shotType: promptData.shotType,
        cameraAngle: promptData.cameraAngle,
        lighting: promptData.lighting,
        // Reference library data
        sceneReferences: promptData.sceneReferences,
        objectReferences: promptData.objectReferences,
        characters: options?.excludeCharacters ? [] : sceneCharacters,  // Skip characters if excludeCharacters
        quality: imageQuality,
        // Scene reference mode: no people, focus on environment
        excludeCharacters:
          options?.excludeCharacters ||
          isStoryboardNoCharacterScene(scene, sceneIdx + 1, script?.script?.scenes?.length),
        // Signal that character selection was explicit (from dialog or no-talent detection)
        // When true, API will NOT auto-detect characters — empty array means "no characters wanted"
        characterSelectionExplicit: promptData.characterSelectionExplicit || false,
        // Wardrobe assignments — from prompt builder (explicit selection) or scene-level assignments (auto-fallback)
        characterWardrobes: promptData.characterWardrobes || scene.characterWardrobes || [],
        ...GALLERY_MANUAL_GENERATE_OPTS,
        regenerate: !!(scene.imageUrl?.trim() || scene.storyboardImageUrl?.trim()),
      }
      console.log('[handleGenerateSceneImage] Request body:', JSON.stringify(requestBody).substring(0, 500))
      
      const response = await fetch('/api/scene/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
      })
      
      console.log('[handleGenerateSceneImage] Response status:', response.status)
      const data = await response.json()
      console.log('[handleGenerateSceneImage] Response data:', JSON.stringify(data).substring(0, 500))
      
      if (!response.ok) {
        const errorMsg = data?.error || 'Image generation failed'
        const err = new Error(errorMsg) as Error & {
          technicalDetails?: string
          userGuidance?: any
          status?: number
          errorType?: string
        }
        err.technicalDetails = data?.technicalDetails || data?.googleError || errorMsg
        err.userGuidance = data?.userGuidance
        err.status = response.status
        err.errorType = data?.errorType
        throw err
      }
      
      // Handle validation info based on response
      if (data.validationPassed === false && data.validationWarning) {
        // Validation failed - show warning
        setValidationInfo(prev => ({
          ...prev,
          [sceneIdx]: {
            passed: false,
            confidence: data.validationConfidence,
            warning: data.validationWarning,
            dismissed: false
          }
        }))
        
        // Also set legacy warning for backward compatibility
        setValidationWarnings(prev => ({
          ...prev,
          [sceneIdx]: data.validationWarning
        }))
      } else if (data.validationPassed === true) {
        // Validation passed - clear any existing warning and set success info
        setValidationInfo(prev => ({
          ...prev,
          [sceneIdx]: {
            passed: true,
            confidence: data.validationConfidence,
            message: data.validationMessage,
            dismissed: false
          }
        }))
        
        // Clear legacy warning
        setValidationWarnings(prev => {
          const newWarnings = { ...prev }
          delete newWarnings[sceneIdx]
          return newWarnings
        })
      }
      
      // Update scene with image and workflow sync hashes
      const latestScript = scriptRef.current || script
      const updatedScenes = [...(latestScript?.script?.scenes || [])]
      updatedScenes[sceneIdx] = stampPreVisContentHash({
        ...applyEstablishingImageToScene(
          updatedScenes[sceneIdx],
          data.imageUrl,
          { imagePrompt: data.prompt || requestBody.scenePrompt || requestBody.customPrompt || '' }
        ),
        basedOnDirectionHash: data.basedOnDirectionHash,
        basedOnReferencesHash: data.basedOnReferencesHash,
      })
      
      // Update local state
      setScript({
        ...latestScript,
        script: {
          ...latestScript.script,
          scenes: updatedScenes
        }
      })
      
      const saved = await persistVisionScriptScenes(updatedScenes, 'handleGenerateSceneImage')
      if (!saved) {
        try { const { toast } = require('sonner'); toast.error('Scene image generated but failed to save') } catch {}
        if (!batchGeneratingRef.current) {
          finishAgentRun(frameRunId, {
            tone: 'warning',
            subtitle: `Scene ${sceneIdx + 1} generated but failed to save`,
          })
        }
        return
      }
      
      try { const { toast } = require('sonner'); toast.success('Scene image generated!') } catch {}
      if (!batchGeneratingRef.current) {
        finishAgentRun(frameRunId, { subtitle: `Scene ${sceneIdx + 1} — frame ready` })
      }
    } catch (error) {
      console.error('Failed to generate scene image:', error)
      
      // Check for quota error
      const sceneErrText = error instanceof Error ? error.message : String(error)
      const isQuota =
        (error as any)?.status === 429 ||
        (error as any)?.errorType === 'quota' ||
        sceneErrText.includes('quota') ||
        sceneErrText.includes('RESOURCE_EXHAUSTED') ||
        sceneErrText.includes('rate-limited')
      const guidance = evaluateGenerationError({ mediaType: 'still', rawError: error })
      if (isQuota) {
        try { 
          toast.error(
            <SceneImageQuotaToast
              onRetry={() => handleGenerateSceneImage(sceneIdx)}
            />,
            { duration: 10000, position: 'top-center' }
          )
        } catch {}
      } else {
        try {
          toast.error(guidance.title, {
            description: guidance.explanation,
            duration: 12000,
          })
        } catch {}
      }
      if (!batchGeneratingRef.current) {
        failAgentRun(frameRunId, guidance.shortSummary)
      }
    } finally {
      setGeneratingKeyframeSceneNumber(null)
    }
  }

  /**
   * Regenerate one beat's start frame through Express, scoped to that beat.
   *
   * This used to post its own payload straight to the image route, which pinned
   * the frame to the pro tier and bypassed the beat planner — so the same beat
   * came out different depending on which button started it. Running the scene
   * pipeline for a single frame key keeps one code path for every beat frame.
   */
  const handleGenerateBeatFrameImage = async (
    sceneIdx: number,
    beatId: string,
    referenceSelection?: BeatReferenceSelection
  ) => {
    // handleExpressSceneGenerate no-ops silently while a run is in flight, and
    // this button sits outside the progress overlay, so say so.
    if (expressRunningRef.current || isExpressRunning) {
      try { const { toast } = require('sonner'); toast.info('A scene generation is already running') } catch {}
      return
    }

    const currentScript = scriptRef.current || script
    const scene = currentScript?.script?.scenes?.[sceneIdx]
    if (!scene) {
      try { const { toast } = require('sonner'); toast.error('Scene not found') } catch {}
      return
    }

    const rawBeatIdx = resolveRawBeatIndex(scene, { beatId })
    if (rawBeatIdx === undefined || !getSceneBeats(scene)[rawBeatIdx]) {
      try { const { toast } = require('sonner'); toast.error('Shot not found') } catch {}
      return
    }

    if (blockedByMissingSceneReferences(sceneIdx, getSceneBeats(scene)[rawBeatIdx])) return

    // Saved before the run, because Express reads the selection off the stored
    // beat — a choice just made in the reference dialog would otherwise be
    // invisible to the server.
    if (referenceSelection) {
      const latestScript = scriptRef.current || script
      const updatedScenes = [...(latestScript.script.scenes || [])]
      updatedScenes[sceneIdx] = applyBeatReferenceSelectionToScene(
        updatedScenes[sceneIdx],
        beatId,
        referenceSelection
      )
      setScript({ ...latestScript, script: { ...latestScript.script, scenes: updatedScenes } })
      const saved = await persistVisionScriptScenes(updatedScenes, 'handleGenerateBeatFrameImage')
      if (!saved) {
        try { const { toast } = require('sonner'); toast.error('Failed to save reference selection') } catch {}
        return
      }
    }

    // framesOnly skips the audio phase, so no generator ever reads the locale.
    await handleExpressSceneGenerate(sceneIdx, 'en', {
      scope: 'selected',
      includeEndFrames: false,
      selectedFrameKeys: [beatFrameSlotKey(beatId, 'start')],
      quality: frameGenerationQuality,
      generationMode: frameGenerationMode,
    })
  }

  const handleRequestGenerateBeatFrame = async (sceneIdx: number, beatId: string) => {
    const scene = (scriptRef.current || script)?.script?.scenes?.[sceneIdx]
    if (!scene) {
      await handleGenerateBeatFrameImage(sceneIdx, beatId)
      return
    }

    const beats = getSceneBeats(scene)
    const beat = beats.find((b) => b.beatId === beatId)
    if (!beat) {
      await handleGenerateBeatFrameImage(sceneIdx, beatId)
      return
    }

    const auto = resolveBeatFrameGenerationContext({
      scene,
      beat,
      sceneIndex: sceneIdx,
      projectCharacters: characters,
      locationReferences,
      objectReferences,
      filmTitle: project?.title,
    })

    let referenceSelection: BeatReferenceSelection
    if (shouldUseExplicitBeatReferences(beat)) {
      const explicit = explicitBeatReferenceSelection({ beat, objectReferences })
      const explicitWardrobes = explicit.characterWardrobes ?? []
      const coveredLower = new Set(
        explicitWardrobes.flatMap((cw) => {
          const key = cw.characterId.trim().toLowerCase()
          const matched = characters.find(
            (c) => c.id?.toLowerCase() === key || c.name?.toLowerCase() === key
          )
          return [
            key,
            ...(matched?.id ? [String(matched.id).toLowerCase()] : []),
            ...(matched?.name ? [String(matched.name).toLowerCase()] : []),
          ]
        })
      )
      referenceSelection = {
        ...explicit,
        characterWardrobes: [
          ...explicitWardrobes,
          ...(auto.characterWardrobes ?? []).filter(
            (cw) => !coveredLower.has(cw.characterId.trim().toLowerCase())
          ),
        ],
      }
    } else {
      referenceSelection = toBeatReferenceSelection(auto)
    }

    await handleGenerateBeatFrameImage(sceneIdx, beatId, referenceSelection)
  }

  /** Action Start Frame (t=0s) regen, on the same scoped Express run. */
  const handleGenerateBeatStartFrameImage = async (sceneIdx: number, beatId: string) => {
    if (expressRunningRef.current || isExpressRunning) {
      try { const { toast } = require('sonner'); toast.info('A scene generation is already running') } catch {}
      return
    }

    const scene = script?.script?.scenes?.[sceneIdx]
    if (!scene) {
      try { const { toast } = require('sonner'); toast.error('Scene not found') } catch {}
      return
    }

    const rawBeatIdx = resolveRawBeatIndex(scene, { beatId })
    const beat = rawBeatIdx === undefined ? undefined : getSceneBeats(scene)[rawBeatIdx]
    if (!beat) {
      try { const { toast } = require('sonner'); toast.error('Shot not found') } catch {}
      return
    }

    if (blockedByMissingSceneReferences(sceneIdx, beat)) return

    await handleExpressSceneGenerate(sceneIdx, 'en', {
      scope: 'selected',
      includeEndFrames: false,
      selectedFrameKeys: [beatFrameSlotKey(beatId, 'action-start')],
      quality: frameGenerationQuality,
      generationMode: frameGenerationMode,
    })
  }

  const handleRequestGenerateBeatStartFrame = async (sceneIdx: number, beatId: string) => {
    await handleGenerateBeatStartFrameImage(sceneIdx, beatId)
  }

  /** End-frame regen, on the same scoped Express run as the start frame. */
  const handleGenerateBeatEndFrameImage = async (sceneIdx: number, beatId: string) => {
    if (expressRunningRef.current || isExpressRunning) {
      try { const { toast } = require('sonner'); toast.info('A scene generation is already running') } catch {}
      return
    }

    const scene = script?.script?.scenes?.[sceneIdx]
    if (!scene) {
      try { const { toast } = require('sonner'); toast.error('Scene not found') } catch {}
      return
    }

    const rawBeatIdx = resolveRawBeatIndex(scene, { beatId })
    const beat = rawBeatIdx === undefined ? undefined : getSceneBeats(scene)[rawBeatIdx]
    if (!beat) {
      try { const { toast } = require('sonner'); toast.error('Shot not found') } catch {}
      return
    }

    if (blockedByMissingSceneReferences(sceneIdx, beat)) return

    // Express interpolates the end frame from the start frame (or shot still fallback), so there has to
    // be one to interpolate from.
    if (!beat.storyboardStartImageUrl?.trim() && !beat.storyboardImageUrl?.trim()) {
      try { const { toast } = require('sonner'); toast.error('Generate the start frame or shot still first') } catch {}
      return
    }

    await handleExpressSceneGenerate(sceneIdx, 'en', {
      scope: 'selected',
      includeEndFrames: true,
      selectedFrameKeys: [beatFrameSlotKey(beatId, 'end')],
      quality: frameGenerationQuality,
      generationMode: frameGenerationMode,
    })
  }

  const handleRequestGenerateBeatEndFrame = async (sceneIdx: number, beatId: string) => {
    await handleGenerateBeatEndFrameImage(sceneIdx, beatId)
  }

  /**
   * Generate both Start Frame (t=0s) and End Frame (t=T) of action for a shot,
   * preserving the Pre-Vis Shot Still (`storyboardImageUrl`).
   */
  const handleRequestGenerateBeatFrames = async (sceneIdx: number, beatId: string) => {
    if (expressRunningRef.current || isExpressRunning) {
      try { const { toast } = require('sonner'); toast.info('A scene generation is already running') } catch {}
      return
    }

    const scene = script?.script?.scenes?.[sceneIdx]
    if (!scene) {
      try { const { toast } = require('sonner'); toast.error('Scene not found') } catch {}
      return
    }

    const rawBeatIdx = resolveRawBeatIndex(scene, { beatId })
    const beat = rawBeatIdx === undefined ? undefined : getSceneBeats(scene)[rawBeatIdx]
    if (!beat) {
      try { const { toast } = require('sonner'); toast.error('Shot not found') } catch {}
      return
    }

    if (blockedByMissingSceneReferences(sceneIdx, beat)) return

    const hasActionStart = Boolean(beat.storyboardStartImageUrl?.trim())
    const anchorStartUrl =
      beat.storyboardStartImageUrl?.trim() || beat.storyboardImageUrl?.trim()
    const hasEnd = Boolean(
      beat.storyboardEndImageUrl?.trim() &&
        beat.storyboardEndImageUrl.trim() !== anchorStartUrl
    )

    // If a dedicated Start Frame (t=0s) already exists and End Frame does not, keep Start Frame and generate End Frame.
    // Otherwise (neither exists, or only Shot Still exists, or both exist and user clicked "Regen Frames"),
    // generate both the dedicated Start Frame (t=0s) and End Frame (t=T) without overwriting the Shot Still.
    const selectedFrameKeys =
      hasActionStart && !hasEnd
        ? [beatFrameSlotKey(beatId, 'end')]
        : [beatFrameSlotKey(beatId, 'action-start'), beatFrameSlotKey(beatId, 'end')]

    await handleExpressSceneGenerate(sceneIdx, 'en', {
      scope: 'selected',
      includeEndFrames: true,
      selectedFrameKeys,
      quality: frameGenerationQuality,
      generationMode: frameGenerationMode,
    })
  }

  /**
   * Cross-shot continuity: copy the previous shot's End Frame (or Start Frame / Shot Still fallback)
   * into the current shot's dedicated Start Frame (`storyboardStartImageUrl`), preserving the Shot Still.
   */
  const handleUsePrevEndFrameAsStart = async (sceneIdx: number, beatId: string) => {
    if (!script?.script?.scenes) return
    const scene = script.script.scenes[sceneIdx]
    if (!scene) return

    const rawBeatIdx = resolveRawBeatIndex(scene, { beatId })
    if (rawBeatIdx === undefined || rawBeatIdx <= 0) {
      try { const { toast } = require('sonner'); toast.error('No previous shot available') } catch {}
      return
    }

    const beats = getSceneBeats(scene)
    const prevBeat = beats[rawBeatIdx - 1]
    const prevUrl =
      prevBeat?.storyboardEndImageUrl?.trim() ||
      prevBeat?.storyboardStartImageUrl?.trim() ||
      prevBeat?.storyboardImageUrl?.trim()
    if (!prevUrl) {
      try { const { toast } = require('sonner'); toast.error('Previous shot has no frame to copy') } catch {}
      return
    }

    const updatedScenes = script.script.scenes.map((s: any, idx: number) =>
      idx === sceneIdx
        ? stampPreVisContentHash(
            applyBeatStoryboardImageToScene(s, rawBeatIdx, prevUrl, {
              frameRole: 'action-start',
              source: 'edit',
            })
          )
        : s
    )

    setScript((prev: any) => ({
      ...prev,
      script: { ...prev?.script, scenes: updatedScenes },
    }))

    try {
      await persistVisionScriptScenes(updatedScenes, 'handleUsePrevEndFrameAsStart')
      const sceneId = scene.id || scene.sceneId || `scene-${sceneIdx}`
      syncBeatStartFrameToProduction(sceneId, beatId, prevUrl)
      try {
        const { toast } = require('sonner')
        toast.success(`Set Shot ${rawBeatIdx + 1} Start Frame from Shot ${rawBeatIdx} End Frame`)
      } catch {}
    } catch (err) {
      console.error('[handleUsePrevEndFrameAsStart] Failed to save:', err)
      try { const { toast } = require('sonner'); toast.error('Failed to update start frame') } catch {}
    }
  }

  /**
   * Cross-shot clip continuity: pull the actual final frame of the previous shot's rendered
   * video clip (reusing cached `lastFrameUrl` when aligned with the active take, or extracting
   * & uploading on demand) and stamp it onto the current shot's dedicated Start Frame so a user
   * can generate Shot N with References and continue Shot N+1 using Frames.
   */
  const handleUsePrevClipEndFrameAsStart = async (
    sceneIdx: number,
    beatId: string,
    options?: { streamLanguage?: string }
  ): Promise<string | null> => {
    const initialScenes = scriptRef.current?.script?.scenes ?? script?.script?.scenes
    if (!Array.isArray(initialScenes)) return null
    const scene = initialScenes[sceneIdx]
    if (!scene) return null

    const rawBeatIdx = resolveRawBeatIndex(scene, { beatId })
    if (rawBeatIdx === undefined || rawBeatIdx <= 0) {
      toast.error('No previous shot available')
      return null
    }

    const prodMap = sceneProductionStateRef.current ?? sceneProductionState
    const sceneKeyCandidates = [scene.sceneId, scene.id, `scene-${sceneIdx}`].filter(
      (k): k is string => typeof k === 'string' && k.trim().length > 0
    )
    const sceneId =
      sceneKeyCandidates.find((k) => Boolean(prodMap[k]?.segments?.length)) ||
      sceneKeyCandidates[0] ||
      `scene-${sceneIdx}`
    const beats = getSceneBeats(scene)
    const segments = prodMap[sceneId]?.segments ?? []
    let clipSource = resolvePreviousShotClipEndSource({
      beats,
      currentBeatId: beatId,
      segments,
      streamLanguage: options?.streamLanguage,
    })
    let clipOwnerSceneId = sceneId

    // Promo scenes can share shots from story scenes; if the previous shot is shared
    // and its rendered clip lives on the source scene's production data, resolve it there.
    if (!clipSource?.hasRenderedClip) {
      const prevBeat = findPreviousActiveBeat(beats, beatId)
      const promoPrev = prevBeat?.prevBeat as
        | { sourceSceneIndex?: number; sourceBeatId?: string }
        | undefined
      if (
        prevBeat &&
        promoPrev?.sourceBeatId &&
        typeof promoPrev.sourceSceneIndex === 'number' &&
        promoPrev.sourceSceneIndex >= 0
      ) {
        const sourceScene = initialScenes[promoPrev.sourceSceneIndex]
        if (sourceScene) {
          const sourceKeys = [
            sourceScene.sceneId,
            sourceScene.id,
            `scene-${promoPrev.sourceSceneIndex}`,
          ].filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
          const sourceSceneId =
            sourceKeys.find((k) => Boolean(prodMap[k]?.segments?.length)) || sourceKeys[0]
          const sourceSegments = sourceSceneId ? prodMap[sourceSceneId]?.segments ?? [] : []
          const matchingSourceSegments = sourceSegments
            .filter((s) => s.beatId === promoPrev.sourceBeatId)
            .sort((a, b) => {
              const partA = a.dialoguePortion?.partIndex ?? 0
              const partB = b.dialoguePortion?.partIndex ?? 0
              if (partA !== partB) return partA - partB
              return (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0)
            })
          for (let i = matchingSourceSegments.length - 1; i >= 0; i -= 1) {
            const resolved = resolveSegmentClipEndSource(matchingSourceSegments[i], {
              streamLanguage: options?.streamLanguage,
            })
            if (resolved?.hasRenderedClip && sourceSceneId) {
              clipSource = {
                prevBeatNumber: prevBeat.prevBeatNumber,
                prevBeatId: prevBeat.prevBeat.beatId,
                ...resolved,
              }
              clipOwnerSceneId = sourceSceneId
              break
            }
          }
        }
      }
    }

    if (!clipSource?.hasRenderedClip) {
      toast.error('Previous shot does not have a rendered clip yet')
      return null
    }
    const resolvedClipSource = clipSource

    let loadingToastId: string | number | undefined
    let clipLastFrameUrl: string
    let extractedNow = false
    try {
      const resolved = await resolveOrExtractClipLastFrameUrl(
        resolvedClipSource,
        async (videoUrl, segmentId) => {
          loadingToastId = toast.loading(
            `Extracting final frame from Shot ${resolvedClipSource.prevBeatNumber} clip…`
          )
          const { extractAndUploadLastFrame } = await import('@/lib/video/clientVideoUtils')
          return extractAndUploadLastFrame(videoUrl, segmentId, projectId)
        }
      )
      clipLastFrameUrl = resolved.url
      extractedNow = resolved.extractedNow
    } catch (err: any) {
      if (loadingToastId !== undefined) toast.dismiss(loadingToastId)
      console.error('[handleUsePrevClipEndFrameAsStart] Failed to extract clip end frame:', err)
      toast.error(err?.message || 'Failed to extract end frame from previous shot clip')
      return null
    } finally {
      if (loadingToastId !== undefined) toast.dismiss(loadingToastId)
    }

    if (extractedNow) {
      applySceneProductionUpdate(clipOwnerSceneId, (current) => {
        if (!current?.segments?.length) return current
        return {
          ...current,
          segments: cacheLastFrameUrlOnSegments(current.segments, {
            segmentId: resolvedClipSource.segmentId,
            lastFrameUrl: clipLastFrameUrl,
            takeId: resolvedClipSource.takeId,
            videoUrl: resolvedClipSource.videoUrl,
            languageKey: resolvedClipSource.languageKey,
          }),
        }
      })
    }

    const latestScenes = scriptRef.current?.script?.scenes ?? initialScenes
    const latestScene = latestScenes[sceneIdx]
    const latestRawBeatIdx = latestScene ? resolveRawBeatIndex(latestScene, { beatId }) : rawBeatIdx
    if (latestRawBeatIdx === undefined) return null

    const currentBeatNumber =
      (typeof beats[rawBeatIdx]?.sequenceIndex === 'number'
        ? beats[rawBeatIdx].sequenceIndex
        : rawBeatIdx) + 1

    const updatedScenes = latestScenes.map((s: any, idx: number) =>
      idx === sceneIdx
        ? stampPreVisContentHash(
            applyBeatStoryboardImageToScene(s, latestRawBeatIdx, clipLastFrameUrl, {
              frameRole: 'action-start',
              source: 'edit',
            })
          )
        : s
    )

    setScript((prev: any) => ({
      ...prev,
      script: { ...prev?.script, scenes: updatedScenes },
    }))

    try {
      await persistVisionScriptScenes(updatedScenes, 'handleUsePrevClipEndFrameAsStart')
      syncBeatStartFrameToProduction(sceneId, beatId, clipLastFrameUrl)
      toast.success(
        `Set Shot ${currentBeatNumber} Start Frame from Shot ${resolvedClipSource.prevBeatNumber} Clip End`
      )
      return clipLastFrameUrl
    } catch (err) {
      console.error('[handleUsePrevClipEndFrameAsStart] Failed to save:', err)
      toast.error('Failed to update start frame from clip end')
      return null
    }
  }

  const handleDeleteBeatStartFrame = async (sceneIdx: number, beatId: string) => {
    if (!script?.script?.scenes) return
    const scene = script.script.scenes[sceneIdx]
    const rawBeatIdx = scene ? resolveRawBeatIndex(scene, { beatId }) : undefined
    if (rawBeatIdx === undefined) return

    const updatedScenes = script.script.scenes.map((s: any, idx: number) => {
      if (idx !== sceneIdx) return s
      return stampPreVisContentHash(clearBeatStoryboardStartImageFromScene(s, rawBeatIdx))
    })

    setScript((prev: any) => ({
      ...prev,
      script: { ...prev?.script, scenes: updatedScenes },
    }))

    try {
      await persistVisionScriptScenes(updatedScenes, 'handleDeleteBeatStartFrame')
      const sceneId = scene.id || scene.sceneId || `scene-${sceneIdx}`
      const beat = getSceneBeats(scene)[rawBeatIdx]
      const fallbackStillUrl = beat?.storyboardImageUrl?.trim() || null
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current?.segments?.length) return current
        return {
          ...current,
          segments: current.segments.map((seg) =>
            seg.beatId === beatId
              ? {
                  ...seg,
                  startFrameUrl: fallbackStillUrl,
                  references: {
                    ...seg.references,
                    startFrameUrl: fallbackStillUrl,
                  },
                }
              : seg
          ),
        }
      })
      try { const { toast } = require('sonner'); toast.success('Start frame removed') } catch {}
    } catch (err) {
      console.error('[handleDeleteBeatStartFrame] Failed to save:', err)
      try { const { toast } = require('sonner'); toast.error('Failed to remove start frame') } catch {}
    }
  }

  const handleDeleteBeatEndFrame = async (sceneIdx: number, beatId: string) => {
    if (!script?.script?.scenes) return
    const scene = script.script.scenes[sceneIdx]
    const rawBeatIdx = scene ? resolveRawBeatIndex(scene, { beatId }) : undefined
    if (rawBeatIdx === undefined) return

    const updatedScenes = script.script.scenes.map((s: any, idx: number) => {
      if (idx !== sceneIdx) return s
      return stampPreVisContentHash(clearBeatStoryboardEndImageFromScene(s, rawBeatIdx))
    })

    setScript((prev: any) => ({
      ...prev,
      script: { ...prev?.script, scenes: updatedScenes },
    }))

    try {
      await persistVisionScriptScenes(updatedScenes, 'handleDeleteBeatEndFrame')
      const sceneId = scene.id || scene.sceneId || `scene-${sceneIdx}`
      applySceneProductionUpdate(sceneId, (current) => {
        if (!current?.segments?.length) return current
        return {
          ...current,
          segments: current.segments.map((seg) =>
            seg.beatId === beatId
              ? {
                  ...seg,
                  endFrameUrl: null,
                  references: {
                    ...seg.references,
                    endFrameUrl: null,
                  },
                }
              : seg
          ),
        }
      })
      try { const { toast } = require('sonner'); toast.success('End frame removed') } catch {}
    } catch (err) {
      console.error('[handleDeleteBeatEndFrame] Failed to save:', err)
      try { const { toast } = require('sonner'); toast.error('Failed to remove end frame') } catch {}
    }
  }

  const persistStillDirectorPatch = async (
    sceneIndex: number,
    beatId: string,
    patch: StillDirectorPatch,
    extraScene?: Record<string, unknown>
  ): Promise<boolean> => {
    const latestScript = scriptRef.current || script
    const currentScene = extraScene ?? latestScript?.script?.scenes?.[sceneIndex]
    if (!currentScene || !latestScript?.script) {
      toast.error('Scene not found')
      return false
    }
    const applied = applyStillDirectorPatchToScene(
      currentScene as Record<string, unknown>,
      beatId,
      patch,
      {
        generatedBy: 'user',
        lookbook: projectLookbook,
        sceneIndex,
        artStyleAnchor: lockedArtStyle,
      }
    )
    const updatedScenes = [...(latestScript.script.scenes || [])]
    updatedScenes[sceneIndex] = restampPreVisHashIfScriptCurrent(
      currentScene as Record<string, unknown>,
      applied.scene
    )
    const nextScript = {
      ...latestScript,
      script: { ...latestScript.script, scenes: updatedScenes },
    }
    setScript(nextScript)
    scriptRef.current = nextScript
    syncProductionPromptsForScenes(updatedScenes)
    beginPromptSync()
    try {
      const [saved] = await Promise.all([
        persistVisionScriptScenes(updatedScenes, 'persistStillDirectorPatch'),
        productionPersistDrainPromiseRef.current ?? Promise.resolve(),
      ])
      if (!saved) {
        toast.error('Failed to save directed still')
        return false
      }
      return true
    } finally {
      endPromptSync()
    }
  }

  const persistBeatImageSafetyError = async (
    sceneIndex: number,
    beatIndex: number,
    error: string = IMAGE_SAFETY_BOARD_MESSAGE
  ) => {
    const latestScript = scriptRef.current || script
    if (!latestScript?.script?.scenes?.[sceneIndex]) return
    const updatedScenes = [...(latestScript.script.scenes || [])]
    updatedScenes[sceneIndex] = applyExpressStoryboardImageErrorToScene(updatedScenes[sceneIndex], {
      error,
      beatIndex,
    })
    const nextScript = {
      ...latestScript,
      script: { ...latestScript.script, scenes: updatedScenes },
    }
    setScript(nextScript)
    await persistVisionScriptScenes(updatedScenes, 'persistShotImageSafetyError')
  }

  const handleOpenDirectFrame = (sceneIdx: number, slot: StoryboardFrameSlot) => {
    const scene = script?.script?.scenes?.[sceneIdx]
    const beat =
      slot.beatId && scene
        ? getSceneBeats(scene).find((row) => row.beatId === slot.beatId)
        : undefined
    if (blockedByMissingSceneReferences(sceneIdx, beat)) return
    setPreVisDirectDialog({ sceneIdx, slot })
  }

  const handleOpenDirectorFrame = (sceneIdx: number, slot: StoryboardFrameSlot) => {
    const scene = script?.script?.scenes?.[sceneIdx]
    const beat =
      slot.beatId && scene
        ? getSceneBeats(scene).find((row) => row.beatId === slot.beatId)
        : undefined
    if (blockedByMissingSceneReferences(sceneIdx, beat)) return
    if (!slot.beatId) {
      toast.info('Director is available on shot frames')
      return
    }
    setPreVisDirectorDialog({ sceneIdx, slot })
  }

  const handleDirectFrameGenerate = async (options: PreVisDirectGenerationOptions) => {
    const { sceneIndex, slot } = options
    await Promise.all([
      saveQueueRef.current ?? Promise.resolve(),
      productionPersistDrainPromiseRef.current ?? Promise.resolve(),
    ])
    const scene = (scriptRef.current || script)?.script?.scenes?.[sceneIndex]
    if (!scene) {
      toast.error('Scene not found')
      return
    }
    const beat =
      slot.beatId
        ? getSceneBeats(scene).find((row) => row.beatId === slot.beatId)
        : undefined
    if (blockedByMissingSceneReferences(sceneIndex, beat)) return

    if (directFrameRun && !directFrameRun.finished) {
      toast.info('Direct generation is already running')
      return
    }

    const sceneNumber = sceneIndex + 1
    const generatingKey = storyboardGeneratingSlotKey(sceneIndex, slot)
    const startedAt = Date.now()
    // Close the builder so the gallery stays editable; the dock reports the fetch.
    setPreVisDirectDialog(null)
    setDirectFrameRun({
      visible: true,
      sceneNumber,
      label: slot.label,
      generatingKey,
      status: 'running',
      finished: false,
      startedAt,
    })

    const finishDirectFrameRun = (next: {
      status: DirectFrameRunState['status']
      error?: string
    }) => {
      setDirectFrameRun((prev) => {
        if (!prev || prev.startedAt !== startedAt) return prev
        const finishedRun = {
          ...prev,
          status: next.status,
          error: next.error,
          finished: true,
        }
        if (next.status !== 'error') {
          window.setTimeout(() => {
            setDirectFrameRun((current) =>
              current?.startedAt === startedAt ? null : current
            )
          }, 1500)
        }
        return finishedRun
      })
    }

    try {
      const selectedVersionId =
        options.beatReferenceSelection?.locationVersionId ?? options.locationVersionId
      const selectedLocationId =
        options.beatReferenceSelection?.locationRefId ?? options.locationRefId
      if (selectedVersionId && selectedLocationId && slot.beatId) {
        const latestLocations = locationReferencesRef.current
        const loc = latestLocations.find((item) => item.id === selectedLocationId)
        const version = loc?.versions?.find((item) => item.id === selectedVersionId)
        if (loc && version && !version.appliesFrom) {
          const beatIndex = resolveRawBeatIndex(scene, { beatId: slot.beatId }) ?? 0
          const stamped = stampLocationVersionAppliesFrom(loc, selectedVersionId, {
            sceneNumber,
            beatIndex,
            beatId: slot.beatId,
          })
          const updatedLocations = latestLocations.map((item) =>
            item.id === loc.id ? stamped : item
          )
          setLocationReferences(updatedLocations)
          try {
            await persistLocationReferences(updatedLocations)
          } catch (stampError) {
            console.warn(
              '[Direct Frame] Failed to stamp location version appliesFrom',
              stampError
            )
          }
        }
      }

      const selectedChars = options.selectedCharacterNames
        .map((name) => characters.find((c) => c.name === name))
        .filter(Boolean)

      const explicitRefs = options.beatReferenceSelection
        ? mapBeatReferenceSelectionForApi(
            options.beatReferenceSelection,
            characters,
            locationReferences,
            objectReferences
          )
        : null

      const locRefs =
        explicitRefs?.locationReferences?.length
          ? explicitRefs.locationReferences
          : options.locationRefId
            ? locationReferences
                .filter((l) => l.id === options.locationRefId)
                .map((l) => locationReferenceForGeneration(l, options.locationVersionId))
            : []

      const objRefs =
        explicitRefs?.objectReferences?.length
          ? explicitRefs.objectReferences
          : objectReferences.filter((o) => options.objectRefIds.includes(o.id))

      const payload: Record<string, unknown> = {
        projectId,
        sceneIndex,
        quality: imageQuality,
        ...buildPreVisDirectApiFields({
          visualSetup: options.visualSetup,
          talentDirection: options.talentDirection,
          userDirection: options.userDirection,
          artStyle: options.artStyle || lockedArtStyle,
          modelTier: options.modelTier,
          thinkingLevel: options.thinkingLevel,
          negativePrompt: options.negativePrompt,
        }),
        regenerate: !!slot.ownImageUrl?.trim(),
        wardrobeTextOverrides: options.wardrobeTextOverrides,
        characterWardrobes: options.characterWardrobes,
        characterSelectionExplicit: true,
        characters: selectedChars,
        locationReferences: locRefs,
        objectReferences: objRefs,
        skipObjectAutoDetection: explicitRefs?.skipObjectAutoDetection ?? true,
        stillGenerationMode: frameGenerationMode,
        stillPolicyMode: frameGenerationMode,
      }

      // Any beat-backed slot is a beat frame, dialogue beats included. Routing
      // spoken beats to frameType 'dialogue' sent them down a path with no
      // structured still and no [REFERENCES] legend, so the same beat rendered
      // differently depending on which button started it. Quick regen has always
      // sent 'beat' for every kind; this matches it.
      if (slot.beatId) {
        const rawBeatIdx = resolveRawBeatIndex(scene, { beatId: slot.beatId })
        payload.frameType = 'beat'
        payload.beatId = slot.beatId
        payload.beatIndex = rawBeatIdx
        if (slot.frameRole === 'end' || slot.frameRole === 'action-start') {
          payload.frameRole = slot.frameRole
        }
        let workingScene = scene as Record<string, unknown>
        if (options.beatReferenceSelection) {
          workingScene = applyBeatReferenceSelectionToScene(
            workingScene,
            slot.beatId,
            options.beatReferenceSelection
          )
        }
        if (slot.frameRole !== 'action-start' && slot.frameRole !== 'end') {
          try {
            const rewriteResponse = await fetch('/api/scene/direct-beat-still', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                projectId,
                sceneIndex,
                beatId: slot.beatId,
                mode: options.userDirection?.trim() ? 'rewrite' : 'optimize',
                userDirection: options.userDirection,
                visualSetup: options.visualSetup,
                talentDirection: options.talentDirection,
                ...(options.beatReferenceSelection
                  ? { referenceSelection: options.beatReferenceSelection }
                  : {}),
              }),
            })
            const rewriteData = await rewriteResponse.json()
            if (rewriteResponse.ok && rewriteData.patch) {
              const saved = await persistStillDirectorPatch(
                sceneIndex,
                slot.beatId,
                rewriteData.patch as StillDirectorPatch,
                workingScene
              )
              if (!saved) {
                finishDirectFrameRun({ status: 'error', error: 'Failed to save directed still' })
                return
              }
            } else if (options.beatReferenceSelection) {
              const latestScript = scriptRef.current || script
              const updatedScenes = [...(latestScript.script.scenes || [])]
              updatedScenes[sceneIndex] = workingScene
              const nextScript = {
                ...latestScript,
                script: { ...latestScript.script, scenes: updatedScenes },
              }
              scriptRef.current = nextScript
              setScript(nextScript)
            }
          } catch (rewriteError) {
            console.warn(
              '[Direct Frame] Still rewrite failed, generating from composed direction:',
              rewriteError
            )
            if (options.beatReferenceSelection) {
              const latestScript = scriptRef.current || script
              const updatedScenes = [...(latestScript.script.scenes || [])]
              updatedScenes[sceneIndex] = workingScene
              const nextScript = {
                ...latestScript,
                script: { ...latestScript.script, scenes: updatedScenes },
              }
              scriptRef.current = nextScript
              setScript(nextScript)
            }
          }
        } else if (options.beatReferenceSelection) {
          const latestScript = scriptRef.current || script
          const updatedScenes = [...(latestScript.script.scenes || [])]
          updatedScenes[sceneIndex] = workingScene
          const nextScript = {
            ...latestScript,
            script: { ...latestScript.script, scenes: updatedScenes },
          }
          scriptRef.current = nextScript
          setScript(nextScript)
        }
      } else if (slot.kind === 'custom' && slot.customFrameId) {
        payload.frameType = 'custom'
        payload.customFrameId = slot.customFrameId
      } else if (typeof slot.dialogueIndex === 'number') {
        payload.frameType = 'dialogue'
        payload.dialogueIndex = slot.dialogueIndex
      } else {
        payload.frameType = 'establishing'
      }

      const response = await fetch('/api/scene/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await response.json()
      if (!response.ok) {
        if (
          payload.frameType === 'beat' &&
          typeof payload.beatIndex === 'number' &&
          (data?.code === IMAGE_CONTENT_POLICY_CODE || isImageContentPolicyError(data))
        ) {
          await persistBeatImageSafetyError(
            sceneIndex,
            payload.beatIndex as number,
            IMAGE_CONTENT_POLICY_BOARD_MESSAGE
          )
          throw stillPolicyErrorWithCode(
            IMAGE_CONTENT_POLICY_USER_MESSAGE,
            IMAGE_CONTENT_POLICY_CODE
          )
        }
        if (
          payload.frameType === 'beat' &&
          typeof payload.beatIndex === 'number' &&
          (data?.code === IMAGE_SAFETY_CODE || isImageSafetyError(data?.error))
        ) {
          await persistBeatImageSafetyError(sceneIndex, payload.beatIndex as number)
          throw stillPolicyErrorWithCode(IMAGE_SAFETY_USER_MESSAGE, IMAGE_SAFETY_CODE)
        }
        const err = new Error(data?.error || 'Direct generation failed') as Error & {
          technicalDetails?: string
          userGuidance?: any
          status?: number
        }
        err.technicalDetails = data?.technicalDetails || data?.googleError || data?.error
        err.userGuidance = data?.userGuidance
        err.status = response.status
        if (payload.frameType === 'beat' && typeof payload.beatIndex === 'number') {
          const evalBoard = evaluateGenerationError({
            mediaType: 'still',
            rawError: err,
            statusCode: response.status,
            errorCode: data?.code,
          })
          await persistBeatImageSafetyError(
            sceneIndex,
            payload.beatIndex as number,
            evalBoard.shortSummary
          )
        }
        throw err
      }

      const latestAfterGenerate = scriptRef.current || script
      let updatedScenes = [...(latestAfterGenerate.script.scenes || [])]
      if (payload.frameType === 'beat' && typeof payload.beatIndex === 'number') {
        updatedScenes[sceneIndex] = stampPreVisContentHash(
          applyBeatStoryboardImageToScene(
            updatedScenes[sceneIndex],
            payload.beatIndex as number,
            data.imageUrl,
            {
              frameRole:
                slot.frameRole === 'end'
                  ? 'end'
                  : slot.frameRole === 'action-start'
                    ? 'action-start'
                    : 'start',
              imagePrompt: data.prompt || '',
              referenceStatus: data.referenceStatus,
              referenceReason: data.referenceReason,
            }
          )
        )
      } else if (payload.frameType === 'dialogue') {
        updatedScenes[sceneIndex] = applyDialogueStoryboardImageToScene(
          updatedScenes[sceneIndex],
          payload.dialogueIndex as number,
          data.imageUrl,
          { imagePrompt: data.prompt || '' }
        )
      } else if (payload.frameType === 'custom') {
        const sceneCopy = { ...updatedScenes[sceneIndex] }
        const frames = Array.isArray(sceneCopy.storyboardFrames) ? [...sceneCopy.storyboardFrames] : []
        const frameIdx = frames.findIndex((f: { id?: string }) => f.id === slot.customFrameId)
        if (frameIdx >= 0) {
          frames[frameIdx] = assignStillUrl(
          {
            ...frames[frameIdx],
            imagePrompt: data.prompt || '',
          },
          CUSTOM_FRAME_STILL_SLOT,
          data.imageUrl,
          { source: 'generate', prompt: data.prompt || '' }
        )
          sceneCopy.storyboardFrames = frames
        }
        updatedScenes[sceneIndex] = sceneCopy
      } else {
        updatedScenes[sceneIndex] = stampPreVisContentHash(
          applyEstablishingImageToScene(updatedScenes[sceneIndex], data.imageUrl, {
            imagePrompt: data.prompt || '',
          })
        )
      }

      const nextScript = {
        ...latestAfterGenerate,
        script: { ...latestAfterGenerate.script, scenes: updatedScenes },
      }
      setScript(nextScript)
      const saved = await persistVisionScriptScenes(updatedScenes, 'handleDirectFrameGenerate')
      if (
        saved &&
        payload.frameType === 'beat' &&
        typeof payload.beatId === 'string'
      ) {
        const sceneId =
          (scene.id as string) ||
          (scene.sceneId as string) ||
          `scene-${sceneIndex}`
        const updatedBeat =
          typeof payload.beatIndex === 'number'
            ? getSceneBeats(updatedScenes[sceneIndex])[payload.beatIndex]
            : undefined
        const hasDedicatedActionStart = Boolean(updatedBeat?.storyboardStartImageUrl?.trim())
        if (slot.frameRole === 'end') {
          syncBeatEndFrameToProduction(sceneId, payload.beatId, data.imageUrl)
        } else if (slot.frameRole === 'action-start' || !hasDedicatedActionStart) {
          syncBeatStartFrameToProduction(sceneId, payload.beatId, data.imageUrl)
        }
      }
      const directReferenceNotice = frameReferenceNotice(data.referenceStatus, data.referenceReason)
      if (directReferenceNotice?.level === 'error') toast.error(directReferenceNotice.message)
      else if (directReferenceNotice) toast.warning(directReferenceNotice.message)
      else toast.success('Frame generated with Direct')
      finishDirectFrameRun({ status: 'done' })
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Direct generation failed'
      const tech = (error as { technicalDetails?: string })?.technicalDetails || message
      const guidance = evaluateGenerationError({
        mediaType: 'still',
        rawError: error,
        generationMethod: slot.frameRole || 'start',
        provider: frameGenerationMode === 'creative' ? 'kling' : 'vertex',
      })
      if (
        !toastStillPolicyFailure({
          error,
          onOpenDirector: () => handleOpenDirectorFrame(sceneIndex, slot),
          openDirectorLabel: tStillPolicy('openDirector'),
        })
      ) {
        toast.error(guidance.title, {
          description: guidance.explanation,
          duration: 12000,
        })
      }
      finishDirectFrameRun({ status: 'error', error: tech })
    }
  }

  const handleGenerateDialogueFrameImage = async (sceneIdx: number, dialogueIdx: number) => {
    const scene = script?.script?.scenes?.[sceneIdx]
    const dialogueLine = scene?.dialogue?.[dialogueIdx]
    if (!scene || !dialogueLine) {
      try { const { toast } = require('sonner'); toast.error('Dialogue line not found') } catch {}
      return
    }

    const sceneDescription = scene?.visualDescription || scene?.action || scene?.summary || scene?.heading
    if (!sceneDescription) {
      try { const { toast } = require('sonner'); toast.error('Scene must have a description to generate dialogue frame') } catch {}
      return
    }

    const dialogueRunId = `gallery-frame:dialogue-${sceneIdx}-${dialogueIdx}`
    if (!batchGeneratingRef.current) {
      startAgentRun({
        id: dialogueRunId,
        title: 'Frame',
        subtitle: 'you can keep editing',
        itemLabel: `Scene ${sceneIdx + 1}, line ${dialogueIdx + 1}`,
      })
    }
    setGeneratingKeyframeSceneNumber(sceneIdx + 1)

    try {
      const response = await fetch('/api/scene/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          sceneIndex: sceneIdx,
          frameType: 'dialogue',
          dialogueIndex: dialogueIdx,
          quality: imageQuality,
          ...GALLERY_MANUAL_GENERATE_OPTS,
        }),
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data?.error || 'Dialogue frame generation failed')
      }

      const updatedScenes = [...(script.script.scenes || [])]
      updatedScenes[sceneIdx] = applyDialogueStoryboardImageToScene(
        updatedScenes[sceneIdx],
        dialogueIdx,
        data.imageUrl,
        { imagePrompt: data.prompt || '' }
      )

      setScript({
        ...script,
        script: { ...script.script, scenes: updatedScenes },
      })

      const saved = await persistVisionScriptScenes(updatedScenes, 'handleGenerateDialogueFrameImage')
      if (!saved) {
        try { const { toast } = require('sonner'); toast.error('Dialogue frame generated but failed to save') } catch {}
        if (!batchGeneratingRef.current) {
          finishAgentRun(dialogueRunId, {
            tone: 'warning',
            subtitle: 'Dialogue frame generated but failed to save',
          })
        }
        return
      }

      try { const { toast } = require('sonner'); toast.success('Dialogue frame generated!') } catch {}
      if (!batchGeneratingRef.current) {
        finishAgentRun(dialogueRunId, { subtitle: `Scene ${sceneIdx + 1} — dialogue frame ready` })
      }
    } catch (error: any) {
      console.error('Failed to generate dialogue frame:', error)
      try { const { toast } = require('sonner'); toast.error(error?.message || 'Failed to generate dialogue frame') } catch {}
      if (!batchGeneratingRef.current) {
        failAgentRun(dialogueRunId, error?.message || 'Failed to generate dialogue frame')
      }
    } finally {
      setGeneratingKeyframeSceneNumber(null)
    }
  }

  const handleUploadDialogueFrame = async (sceneIndex: number, dialogueIdx: number, file: File) => {
    if (!script?.script?.scenes) return

    try {
      const uploadedUrl = await uploadAssetViaAPI(file, projectId)
      const updatedScenes = script.script.scenes.map((s: any, idx: number) => {
        if (idx !== sceneIndex) return s
        return applyDialogueStoryboardImageToScene(s, dialogueIdx, uploadedUrl)
      })

      setScript((prev: any) => ({
        ...prev,
        script: { ...prev?.script, scenes: updatedScenes },
      }))

      const saved = await persistVisionScriptScenes(updatedScenes, 'handleUploadDialogueFrame')
      if (saved) {
        try { const { toast } = require('sonner'); toast.success('Dialogue frame uploaded') } catch {}
      } else {
        try { const { toast } = require('sonner'); toast.error('Failed to save dialogue frame') } catch {}
      }
    } catch (error) {
      console.error('[handleUploadDialogueFrame] Error:', error)
      try { const { toast } = require('sonner'); toast.error('Failed to upload dialogue frame') } catch {}
    }
  }

  const handleUploadBeatFrame = async (
    sceneIndex: number,
    beatId: string,
    file: File,
    frameRole: 'start' | 'action-start' | 'end' = 'start'
  ) => {
    if (!script?.script?.scenes) return

    const scene = script.script.scenes[sceneIndex]
    const rawBeatIdx = scene ? resolveRawBeatIndex(scene, { beatId }) : undefined
    if (rawBeatIdx === undefined) {
      try { const { toast } = require('sonner'); toast.error('Shot not found') } catch {}
      return
    }

    try {
      const uploadedUrl = await uploadAssetViaAPI(file, projectId)
      const updatedScenes = script.script.scenes.map((s: any, idx: number) => {
        if (idx !== sceneIndex) return s
        return applyBeatStoryboardImageToScene(s, rawBeatIdx, uploadedUrl, {
          frameRole,
          source: 'upload',
        })
      })

      setScript((prev: any) => ({
        ...prev,
        script: { ...prev?.script, scenes: updatedScenes },
      }))

      const saved = await persistVisionScriptScenes(updatedScenes, 'handleUploadBeatFrame')
      if (saved) {
        const sceneId = scene.id || scene.sceneId || `scene-${sceneIndex}`
        const updatedBeat = getSceneBeats(updatedScenes[sceneIndex])[rawBeatIdx]
        const hasDedicatedActionStart = Boolean(updatedBeat?.storyboardStartImageUrl?.trim())
        if (frameRole === 'end') {
          syncBeatEndFrameToProduction(sceneId, beatId, uploadedUrl)
        } else if (frameRole === 'action-start' || !hasDedicatedActionStart) {
          syncBeatStartFrameToProduction(sceneId, beatId, uploadedUrl)
        }
        try {
          const { toast } = require('sonner')
          toast.success(
            `${frameRole === 'end' ? 'End frame' : frameRole === 'action-start' ? 'Start frame' : 'Shot still'} uploaded`
          )
        } catch {}
      } else {
        try { const { toast } = require('sonner'); toast.error('Failed to save shot frame') } catch {}
      }
    } catch (error) {
      console.error('[handleUploadBeatFrame] Error:', error)
      try {
        const { toast } = require('sonner')
        toast.error(error instanceof Error ? error.message : 'Failed to upload shot frame')
      } catch {}
    }
  }

  const handleSaveEditedBeatFrame = async (
    sceneIndex: number,
    beatId: string,
    newImageUrl: string,
    frameRole: 'start' | 'action-start' | 'end' = 'start'
  ) => {
    if (!script?.script?.scenes) return

    const scene = script.script.scenes[sceneIndex]
    const rawBeatIdx = scene ? resolveRawBeatIndex(scene, { beatId }) : undefined
    if (rawBeatIdx === undefined) {
      try { const { toast } = require('sonner'); toast.error('Shot not found') } catch {}
      return
    }

    const updatedScenes = script.script.scenes.map((s: any, idx: number) =>
      idx === sceneIndex
        ? applyBeatStoryboardImageToScene(s, rawBeatIdx, newImageUrl, {
            frameRole,
            source: 'edit',
          })
        : s
    )

    setScript((prev: any) => ({
      ...prev,
      script: { ...prev?.script, scenes: updatedScenes },
    }))

    try {
      await persistVisionScriptScenes(updatedScenes, 'handleSaveEditedBeatFrame')
      const sceneId = scene.id || scene.sceneId || `scene-${sceneIndex}`
      const updatedBeat = getSceneBeats(updatedScenes[sceneIndex])[rawBeatIdx]
      const hasDedicatedActionStart = Boolean(updatedBeat?.storyboardStartImageUrl?.trim())
      if (frameRole === 'end') {
        syncBeatEndFrameToProduction(sceneId, beatId, newImageUrl)
      } else if (frameRole === 'action-start' || !hasDedicatedActionStart) {
        syncBeatStartFrameToProduction(sceneId, beatId, newImageUrl)
      }
      try {
        const { toast } = require('sonner')
        toast.success(
          `${frameRole === 'end' ? 'End frame' : frameRole === 'action-start' ? 'Start frame' : 'Shot still'} updated`
        )
      } catch {}
    } catch (saveError) {
      console.error('[handleSaveEditedBeatFrame] Failed to save:', saveError)
      try { const { toast } = require('sonner'); toast.error('Failed to save edited shot frame') } catch {}
    }
  }

  const handleRestoreStillVersion = async (
    sceneIndex: number,
    slot: StoryboardFrameSlot,
    versionId: string
  ) => {
    if (!script?.script?.scenes) return
    const scene = script.script.scenes[sceneIndex]
    if (!scene) return

    let updated = scene
    if (slot.customFrameId) {
      const frames = Array.isArray(scene.storyboardFrames) ? [...scene.storyboardFrames] : []
      const frameIdx = frames.findIndex((frame: { id?: string }) => frame.id === slot.customFrameId)
      if (frameIdx < 0) return
      frames[frameIdx] = assignStillUrl(frames[frameIdx], CUSTOM_FRAME_STILL_SLOT, '', {
        restoreVersionId: versionId,
        source: 'restore',
      })
      updated = { ...scene, storyboardFrames: frames }
    } else if (slot.beatId) {
      const rawBeatIdx = resolveRawBeatIndex(scene, { beatId: slot.beatId })
      if (rawBeatIdx === undefined) return
      updated = applyBeatStoryboardImageToScene(scene, rawBeatIdx, '', {
        restoreVersionId: versionId,
        frameRole:
          slot.frameRole === 'end'
            ? 'end'
            : slot.frameRole === 'action-start'
              ? 'action-start'
              : 'start',
        source: 'restore',
      })
    } else if (typeof slot.dialogueIndex === 'number') {
      updated = applyDialogueStoryboardImageToScene(scene, slot.dialogueIndex, '', {
        restoreVersionId: versionId,
        source: 'restore',
      })
    } else {
      updated = applyEstablishingImageToScene(scene, '', {
        restoreVersionId: versionId,
        source: 'restore',
      })
    }

    const updatedScenes = script.script.scenes.map((s: any, idx: number) =>
      idx === sceneIndex ? stampPreVisContentHash(updated) : s
    )
    setScript((prev: any) => ({
      ...prev,
      script: { ...prev?.script, scenes: updatedScenes },
    }))

    try {
      await persistVisionScriptScenes(updatedScenes, 'handleRestoreStillVersion')
      if (slot.beatId) {
        const rawBeatIdx = resolveRawBeatIndex(updated, { beatId: slot.beatId })
        const beatRow =
          typeof rawBeatIdx === 'number'
            ? getSceneBeats(updated)[rawBeatIdx]
            : undefined
        const restoredUrl =
          slot.frameRole === 'end'
            ? beatRow?.storyboardEndImageUrl
            : slot.frameRole === 'action-start'
              ? beatRow?.storyboardStartImageUrl
              : beatRow?.storyboardImageUrl
        if (restoredUrl) {
          const sceneId = scene.id || scene.sceneId || `scene-${sceneIndex}`
          const hasDedicatedActionStart = Boolean(beatRow?.storyboardStartImageUrl?.trim())
          if (slot.frameRole === 'end') {
            syncBeatEndFrameToProduction(sceneId, slot.beatId, restoredUrl)
          } else if (slot.frameRole === 'action-start' || !hasDedicatedActionStart) {
            syncBeatStartFrameToProduction(sceneId, slot.beatId, restoredUrl)
          }
        }
      }
      try { const { toast } = require('sonner'); toast.success('Restored previous still') } catch {}
    } catch (error) {
      console.error('[handleRestoreStillVersion] Failed to save:', error)
      try { const { toast } = require('sonner'); toast.error('Failed to restore still') } catch {}
    }
  }

  const handleSaveBeatKenBurns = async (
    sceneIndex: number,
    beatId: string,
    settings: import('@/lib/storyboard/kenBurnsFrame').BeatKenBurnsSettings
  ) => {
    if (!script?.script?.scenes) return

    const scene = script.script.scenes[sceneIndex]
    const rawBeatIdx = scene ? resolveRawBeatIndex(scene, { beatId }) : undefined
    if (rawBeatIdx === undefined) {
      try { const { toast } = require('sonner'); toast.error('Shot not found') } catch {}
      return
    }

    const updatedScenes = script.script.scenes.map((s: any, idx: number) => {
      if (idx !== sceneIndex || !Array.isArray(s.beats)) return s
      const beats = [...s.beats]
      const beat = beats[rawBeatIdx]
      if (!beat) return s
      beats[rawBeatIdx] = { ...beat, kenBurns: settings }
      return { ...s, beats }
    })

    setScript((prev: any) => ({
      ...prev,
      script: { ...prev?.script, scenes: updatedScenes },
    }))

    try {
      await persistVisionScriptScenes(updatedScenes, 'handleSaveShotKenBurns')
      try { const { toast } = require('sonner'); toast.success('Frame motion saved') } catch {}
    } catch (saveError) {
      console.error('[handleSaveShotKenBurns] Failed to save:', saveError)
      try { const { toast } = require('sonner'); toast.error('Failed to save frame motion') } catch {}
    }
  }

  const handleSetScreeningPoster = async (
    sceneIndex: number,
    frameKey: string | null,
    imageUrl: string | null
  ) => {
    if (!script?.script?.scenes) return

    const updatedScenes = script.script.scenes.map((s: any, idx: number) =>
      idx === sceneIndex
        ? {
            ...s,
            screeningPosterFrameKey: frameKey ?? undefined,
            screeningPosterImageUrl: imageUrl ?? undefined,
          }
        : s
    )

    setScript((prev: any) => ({
      ...prev,
      script: { ...prev?.script, scenes: updatedScenes },
    }))

    try {
      await persistVisionScriptScenes(updatedScenes, 'handleSetScreeningPoster')
      try {
        const { toast } = require('sonner')
        toast.success(frameKey ? 'Screening Room poster set' : 'Screening Room poster cleared')
      } catch {}
    } catch (saveError) {
      console.error('[handleSetScreeningPoster] Failed to save:', saveError)
      try {
        const { toast } = require('sonner')
        toast.error('Failed to save Screening Room poster')
      } catch {}
    }
  }

  const handleSaveEditedDialogueFrame = async (
    sceneIndex: number,
    dialogueIdx: number,
    newImageUrl: string
  ) => {
    if (!script?.script?.scenes) return

    const updatedScenes = script.script.scenes.map((s: any, idx: number) =>
      idx === sceneIndex
        ? applyDialogueStoryboardImageToScene(s, dialogueIdx, newImageUrl)
        : s
    )

    setScript((prev: any) => ({
      ...prev,
      script: { ...prev?.script, scenes: updatedScenes },
    }))

    try {
      await persistVisionScriptScenes(updatedScenes, 'handleSaveEditedDialogueFrame')
      try { const { toast } = require('sonner'); toast.success('Dialogue frame updated') } catch {}
    } catch (saveError) {
      console.error('[handleSaveEditedDialogueFrame] Failed to save:', saveError)
      try { const { toast } = require('sonner'); toast.error('Failed to save edited dialogue frame') } catch {}
    }
  }

  const handleSaveEditedCustomFrame = async (
    sceneIndex: number,
    customFrameId: string,
    newImageUrl: string
  ) => {
    if (!script?.script?.scenes) return

    const updatedScenes = script.script.scenes.map((s: any, idx: number) => {
      if (idx !== sceneIndex) return s
      const sceneCopy = { ...s }
      const frames = Array.isArray(sceneCopy.storyboardFrames) ? [...sceneCopy.storyboardFrames] : []
      const frameIdx = frames.findIndex((f: { id?: string }) => f.id === customFrameId)
      if (frameIdx >= 0) {
        frames[frameIdx] = assignStillUrl(frames[frameIdx], CUSTOM_FRAME_STILL_SLOT, newImageUrl, {
          source: 'edit',
        })
        sceneCopy.storyboardFrames = frames
      }
      return sceneCopy
    })

    setScript((prev: any) => ({
      ...prev,
      script: { ...prev?.script, scenes: updatedScenes },
    }))

    try {
      await persistVisionScriptScenes(updatedScenes, 'handleSaveEditedCustomFrame')
      toast.success('Custom frame updated')
    } catch (saveError) {
      console.error('[handleSaveEditedCustomFrame] Failed to save:', saveError)
      toast.error('Failed to save edited custom frame')
    }
  }

  const handleAddStoryboardFrame = async (sceneIdx: number) => {
    if (!script?.script?.scenes) return

    const updatedScenes = script.script.scenes.map((s: any, idx: number) => {
      if (idx !== sceneIdx) return s
      const sceneCopy = { ...s }
      appendStoryboardFrame(sceneCopy)
      return sceneCopy
    })

    setScript({
      ...script,
      script: { ...script.script, scenes: updatedScenes },
    })

    try {
      await persistVisionScriptScenes(updatedScenes)
      try { const { toast } = require('sonner'); toast.success('Pre-vis frame added') } catch {}
    } catch (error) {
      console.error('[handleAddStoryboardFrame] Failed to persist:', error)
      try { const { toast } = require('sonner'); toast.error('Failed to save new frame') } catch {}
    }
  }

  const handleDeleteStoryboardFrame = async (sceneIdx: number, frameId: string) => {
    if (!script?.script?.scenes) return

    const scene = script.script.scenes[sceneIdx]
    const frame = findStoryboardFrame(scene, frameId)
    const imageUrl = frame?.imageUrl

    const updatedScenes = script.script.scenes.map((s: any, idx: number) => {
      if (idx !== sceneIdx) return s
      const sceneCopy = { ...s }
      removeStoryboardFrame(sceneCopy, frameId)
      return sceneCopy
    })

    setScript({
      ...script,
      script: { ...script.script, scenes: updatedScenes },
    })

    try {
      await persistVisionScriptScenes(updatedScenes)
      if (
        imageUrl &&
        (imageUrl.includes('.vercel-storage.com') ||
          imageUrl.includes('.public.blob.vercel-storage.com'))
      ) {
        fetch('/api/blobs/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ urls: [imageUrl] }),
        }).catch((err) => console.warn('[handleDeleteStoryboardFrame] Blob cleanup failed:', err))
      }
      try { const { toast } = require('sonner'); toast.success('Pre-vis frame deleted') } catch {}
    } catch (error) {
      console.error('[handleDeleteStoryboardFrame] Failed to persist:', error)
      try { const { toast } = require('sonner'); toast.error('Failed to delete frame') } catch {}
    }
  }

  const handleGenerateCustomFrame = async (sceneIdx: number, frameId: string) => {
    const scene = script?.script?.scenes?.[sceneIdx]
    const frame = findStoryboardFrame(scene, frameId)
    if (!scene || !frame) {
      try { const { toast } = require('sonner'); toast.error('Pre-vis frame not found') } catch {}
      return
    }

    const sceneDescription = scene?.visualDescription || scene?.action || scene?.summary || scene?.heading
    if (!sceneDescription) {
      try { const { toast } = require('sonner'); toast.error('Scene must have a description to generate frame') } catch {}
      return
    }

    const customRunId = `gallery-frame:custom-${sceneIdx}-${frameId}`
    if (!batchGeneratingRef.current) {
      startAgentRun({
        id: customRunId,
        title: 'Frame',
        subtitle: 'you can keep editing',
        itemLabel: `Scene ${sceneIdx + 1} custom frame`,
      })
    }
    setGeneratingKeyframeSceneNumber(sceneIdx + 1)

    try {
      const response = await fetch('/api/scene/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          sceneIndex: sceneIdx,
          frameType: 'custom',
          customFrameId: frameId,
          quality: imageQuality,
          characterSelectionExplicit: !!frame.character,
          ...GALLERY_MANUAL_GENERATE_OPTS,
        }),
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data?.error || 'Custom frame generation failed')
      }

      const updatedScenes = [...(script.script.scenes || [])]
      const sceneCopy = { ...updatedScenes[sceneIdx] }
      const frames = Array.isArray(sceneCopy.storyboardFrames)
        ? [...(sceneCopy.storyboardFrames as ReturnType<typeof getOrderedStoryboardFrames>)]
        : []
      const frameIdx = frames.findIndex((f) => f.id === frameId)
      if (frameIdx >= 0) {
          frames[frameIdx] = assignStillUrl(
            { ...frames[frameIdx], imagePrompt: data.prompt || '' },
            CUSTOM_FRAME_STILL_SLOT,
            data.imageUrl,
            { source: 'generate', prompt: data.prompt || '' }
          )
        sceneCopy.storyboardFrames = frames
      }
      updatedScenes[sceneIdx] = sceneCopy

      setScript({
        ...script,
        script: { ...script.script, scenes: updatedScenes },
      })

      await persistVisionScriptScenes(updatedScenes)
      try { const { toast } = require('sonner'); toast.success('Custom frame generated!') } catch {}
      if (!batchGeneratingRef.current) {
        finishAgentRun(customRunId, { subtitle: `Scene ${sceneIdx + 1} — custom frame ready` })
      }
    } catch (error: any) {
      console.error('Failed to generate custom frame:', error)
      try { const { toast } = require('sonner'); toast.error(error?.message || 'Failed to generate custom frame') } catch {}
      if (!batchGeneratingRef.current) {
        failAgentRun(customRunId, error?.message || 'Failed to generate custom frame')
      }
    } finally {
      setGeneratingKeyframeSceneNumber(null)
    }
  }

  const handleUploadCustomFrame = async (sceneIndex: number, frameId: string, file: File) => {
    if (!script?.script?.scenes) return

    try {
      const uploadedUrl = await uploadAssetViaAPI(file, projectId)
      const updatedScenes = script.script.scenes.map((s: any, idx: number) => {
        if (idx !== sceneIndex) return s
        const sceneCopy = { ...s }
        const frames = Array.isArray(sceneCopy.storyboardFrames)
          ? [...sceneCopy.storyboardFrames]
          : []
        const frameIdx = frames.findIndex((f: any) => f?.id === frameId)
        if (frameIdx >= 0) {
          frames[frameIdx] = assignStillUrl(frames[frameIdx], CUSTOM_FRAME_STILL_SLOT, uploadedUrl, {
            source: 'upload',
          })
          sceneCopy.storyboardFrames = frames
        }
        return sceneCopy
      })

      setScript((prev: any) => ({
        ...prev,
        script: { ...prev?.script, scenes: updatedScenes },
      }))

      const saved = await persistVisionScriptScenes(updatedScenes, 'handleUploadCustomFrame')
      if (saved) {
        try { const { toast } = require('sonner'); toast.success('Custom frame uploaded') } catch {}
      } else {
        try { const { toast } = require('sonner'); toast.error('Failed to save custom frame') } catch {}
      }
    } catch (error) {
      console.error('[handleUploadCustomFrame] Error:', error)
      try { const { toast } = require('sonner'); toast.error('Failed to upload custom frame') } catch {}
    }
  }

  // Handle manual save project - forces save of all current state to database
  const handleSaveProject = async () => {
    if (!project || !script) {
      try { const { toast } = require('sonner'); toast.error('No project data to save') } catch {}
      return
    }

    setIsSaving(true)
    try {
      const currentScenes = script?.script?.scenes || []
      
      console.log('[SaveProject] Saving project with scenes:', currentScenes.map((s: any, idx: number) => ({
        idx,
        hasImage: !!s.imageUrl,
        hasNarration: !!s.narrationAudioUrl,
        hasSceneDirection: !!s.sceneDirection,
        sceneDirectionKeys: s.sceneDirection ? Object.keys(s.sceneDirection) : []
      })))

      const liveScript = scriptRef.current || script
      const liveCharacters = charactersRef.current.length > 0 ? charactersRef.current : characters
      const liveScenes = liveScript?.script?.scenes || currentScenes
      const manualSaveAt = new Date().toISOString()
      const payload = visionPhasePut({
        script: liveScript,
        characters: liveCharacters,
        scriptUpdatedAt: manualSaveAt,
      })

      console.log('[REVERSION-DEBUG][SaveProject] Saving script:', getScriptFingerprint(liveScript), 'refFP:', getScriptFingerprint(scriptRef.current), 'closureFP:', getScriptFingerprint(script))
      const response = await serializedProjectSave(payload, 'handleSaveProject', {
        refreshLiveScript: true,
        mintScriptUpdatedAt: true,
      })

      if (!response.ok) {
        const errorText = await response.text()
        console.error('[SaveProject] Failed:', errorText)
        throw new Error(`Save failed: ${response.status}`)
      }

      const putAck = await response.clone().json().catch(() => null)
      if (!putAck?.staleScriptWriteBlocked) {
        const syncedAt = !putAck?.skippedNoOp
          ? typeof putAck?.scriptUpdatedAt === 'string'
            ? putAck.scriptUpdatedAt
            : manualSaveAt
          : undefined
        updateProjectState({
          script: scriptRef.current || liveScript,
          scenes: (scriptRef.current || liveScript)?.script?.scenes ?? liveScenes,
          characters: liveCharacters,
          ...(syncedAt ? { scriptUpdatedAt: syncedAt } : {}),
        })
      }

      console.log('[SaveProject] Successfully saved project')
      try { const { toast } = require('sonner'); toast.success('Project saved successfully!') } catch {}
    } catch (error: any) {
      console.error('[SaveProject] Error:', error)
      try { const { toast } = require('sonner'); toast.error(`Failed to save project: ${error.message}`) } catch {}
    } finally {
      setIsSaving(false)
    }
  }

  // Background direction + concurrent shot optimization generator - runs after Scene Director updates
  // Does NOT use the blocking overlay, shows live progress dock & toast notifications
  const handleBackgroundDirectionGeneration = async (
    sceneIdx: number,
    sceneOverride?: any,
    options?: {
      skipSceneDirection?: boolean
      skipShotOptimization?: boolean
      forceShotOptimization?: boolean
    }
  ) => {
    // Guard: skip if already generating direction for this scene
    if (backgroundDirectionInFlight.current.has(sceneIdx) || generatingDirectionFor === sceneIdx) {
      console.log(`[AutoDirection] Skipping Scene ${sceneIdx + 1} - already generating`)
      return
    }
    
    const scene = sceneOverride ?? script?.script?.scenes?.[sceneIdx]
    if (!scene) return
    const runSceneDirection = options?.skipSceneDirection !== true
    const runShotOptimization = options?.skipShotOptimization !== true && Boolean(projectId)
    if (!runSceneDirection && !runShotOptimization) return

    backgroundDirectionInFlight.current.add(sceneIdx)
    setGeneratingDirectionFor(sceneIdx)

    const beatCount = getSceneBeats(scene as Record<string, unknown>).length
    const runId = `scene-apply-direction-${sceneIdx}`
    const controller = new AbortController()
    const startedAt = Date.now()
    let activeStep: 'direction' | 'shots' = runSceneDirection ? 'direction' : 'shots'
    let directionStatus: 'pending' | 'running' | 'done' | 'error' = runSceneDirection
      ? 'running'
      : 'done'
    let shotsStatus: 'pending' | 'running' | 'done' | 'error' = runShotOptimization
      ? runSceneDirection
        ? 'pending'
        : 'running'
      : 'done'
    let directionErrorText: string | undefined
    let shotErrorText: string | undefined

    const buildDockState = (elapsedMs: number) => {
      const phases: Array<{
        key: string
        label: string
        status: 'pending' | 'running' | 'done' | 'error'
      }> = []
      const items: Array<{
        key: string
        label: string
        status: 'pending' | 'running' | 'done' | 'error'
        error?: string
      }> = []
      if (runSceneDirection) {
        phases.push({ key: 'direction', label: 'Scene Direction', status: directionStatus })
        items.push({
          key: 'direction',
          label: `Generate Scene ${sceneIdx + 1} camera, blocking & coverage`,
          status: directionStatus,
          ...(directionErrorText ? { error: directionErrorText } : {}),
        })
      }
      if (runShotOptimization) {
        phases.push({ key: 'shots', label: 'Optimize Shots', status: shotsStatus })
        items.push({
          key: 'shots',
          label:
            beatCount > 0
              ? `Optimize ${beatCount} shot${beatCount === 1 ? '' : 's'} for continuity`
              : `Optimize Scene ${sceneIdx + 1} shots`,
          status: shotsStatus,
          ...(shotErrorText ? { error: shotErrorText } : {}),
        })
      }

      const estimatedDirMs = 45_000
      const estimatedShotsMs = Math.max(25_000, Math.ceil(Math.max(1, beatCount) / 2) * 10_000)
      let progressPct: number
      if (runSceneDirection && runShotOptimization) {
        if (activeStep === 'direction') {
          progressPct = Math.min(44, Math.max(8, Math.round(8 + 36 * (1 - Math.exp(-elapsedMs / estimatedDirMs)))))
        } else {
          const shotElapsed = Math.max(0, elapsedMs - 15_000)
          progressPct = Math.min(95, Math.max(50, Math.round(50 + 45 * (1 - Math.exp(-shotElapsed / estimatedShotsMs)))))
        }
      } else {
        const est = runSceneDirection ? estimatedDirMs : estimatedShotsMs
        progressPct = Math.min(95, Math.max(8, Math.round(8 + 87 * (1 - Math.exp(-elapsedMs / est)))))
      }

      const subtitle =
        activeStep === 'direction'
          ? `Generating Scene ${sceneIdx + 1} direction…`
          : beatCount > 0
            ? `Optimizing ${beatCount} shot${beatCount === 1 ? '' : 's'} for Scene ${sceneIdx + 1}…`
            : `Optimizing Scene ${sceneIdx + 1} shots…`
      const meta = `${formatElapsedClock(elapsedMs)} · ${progressPct}% · you can keep editing`
      return { phases, items, progressPct, subtitle, meta }
    }

    const initialDock = buildDockState(0)
    startAgentRun({
      id: runId,
      title:
        runSceneDirection && runShotOptimization
          ? `Scene ${sceneIdx + 1} · Direction & Shots`
          : runSceneDirection
            ? `Scene ${sceneIdx + 1} · Scene Direction`
            : `Scene ${sceneIdx + 1} · Shot Optimization`,
      subtitle: initialDock.subtitle,
      meta: initialDock.meta,
      phases: initialDock.phases,
      items: initialDock.items,
      progressPct: initialDock.progressPct,
      onCancel: () => {
        controller.abort()
      },
      cancelLabel: 'Cancel',
    })

    const progressTimer = setInterval(() => {
      if (controller.signal.aborted) return
      const snap = buildDockState(Date.now() - startedAt)
      patchAgentRun(runId, {
        subtitle: snap.subtitle,
        meta: snap.meta,
        phases: snap.phases,
        items: snap.items,
        progressPct: snap.progressPct,
      })
    }, 1000)
    
    try {
      let shotWarningMessage: string | undefined
      let shotOptimizedCount = 0
      let shotFailedCount = 0
      let shotDeferredCount = 0

      if (runSceneDirection) {
        console.log(`[AutoDirection] Auto-generating direction for Scene ${sceneIdx + 1}...`)
        
        const directionResponse = await fetch('/api/scene/generate-direction', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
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
            }
          })
        })

        if (!directionResponse.ok) {
          const errorData = await directionResponse.json().catch(() => null)
          const fallbackStatusErr =
            directionResponse.status === 504
              ? 'Scene direction timed out (HTTP 504)'
              : `Failed to generate scene direction (HTTP ${directionResponse.status})`
          const apiErr =
            typeof errorData?.error === 'string'
              ? errorData.error
              : typeof errorData?.message === 'string'
                ? errorData.message
                : errorData?.error != null
                  ? JSON.stringify(errorData.error)
                  : fallbackStatusErr
          throw new Error(apiErr)
        }

        const data = await directionResponse.json()
        
        if (!data.success || !data.sceneDirection) {
          const apiErr =
            typeof data.error === 'string'
              ? data.error
              : data.error != null
                ? JSON.stringify(data.error)
                : 'Failed to generate scene direction'
          throw new Error(apiErr)
        }

        // Re-read current script state (may have changed during async operation)
        // LOCAL STATE ONLY — the API route (/api/scene/generate-direction) already
        // saved the direction to DB server-side via project.update(). No client DB
        // write needed here, which eliminates the double-save race condition that was
        // causing ghost script reversions.
        setScript((currentScript: any) => {
          if (!currentScript?.script?.scenes) return currentScript
          const updatedScenes = [...currentScript.script.scenes]
          updatedScenes[sceneIdx] = ensureSceneBeats({
            ...updatedScenes[sceneIdx],
            sceneDirection: {
              ...data.sceneDirection,
              basedOnContentHash: generateSceneContentHash(updatedScenes[sceneIdx]),
            },
          } as Record<string, unknown>)
          const updatedScript = {
            ...currentScript,
            script: { ...currentScript.script, scenes: updatedScenes }
          }
          scriptRef.current = updatedScript
          
          // Update project state with the new direction (local only, no DB write)
          // Use functional setProject to read latest state, preventing stale closure
          setProject((p: any) => {
            if (!p) return p
            const updated = {
              ...p,
              metadata: {
                ...p.metadata,
                visionPhase: {
                  ...p.metadata?.visionPhase,
                  script: updatedScript,
                  scenes: updatedScenes,
                }
              }
            }
            projectRef.current = updated
            return updated
          })
          
          return updatedScript
        })

        directionStatus = 'done'
        if (runShotOptimization) {
          activeStep = 'shots'
          shotsStatus = 'running'
          const snap = buildDockState(Date.now() - startedAt)
          patchAgentRun(runId, {
            subtitle: snap.subtitle,
            meta: snap.meta,
            phases: snap.phases,
            items: snap.items,
            progressPct: snap.progressPct,
          })
        }
      }

      if (runShotOptimization && projectId) {
        try {
          const shotRes = await requestSceneShotDirection({
            projectId,
            sceneIndex: sceneIdx,
            force: options?.forceShotOptimization ?? true,
            signal: controller.signal,
          })
          shotOptimizedCount = shotRes.optimized ?? 0
          shotFailedCount = shotRes.failed ?? 0
          shotDeferredCount = shotRes.deferred ?? 0
          if (shotRes.scene && typeof shotRes.scene === 'object') {
            setScript((currentScript: any) => {
              if (!currentScript?.script?.scenes) return currentScript
              const updatedScenes = [...currentScript.script.scenes]
              updatedScenes[sceneIdx] = mergeScenePreservingMedia(updatedScenes[sceneIdx], {
                ...(shotRes.scene as Record<string, unknown>),
                shotDirectionNeedsRefresh: shotDeferredCount > 0,
              })
              const updatedScript = {
                ...currentScript,
                script: { ...currentScript.script, scenes: updatedScenes },
              }
              scriptRef.current = updatedScript
              setProject((p: any) => {
                if (!p) return p
                const updated = {
                  ...p,
                  metadata: {
                    ...p.metadata,
                    visionPhase: {
                      ...p.metadata?.visionPhase,
                      script: updatedScript,
                      scenes: updatedScenes,
                    },
                  },
                }
                projectRef.current = updated
                return updated
              })
              return updatedScript
            })
          }
          if (shotFailedCount > 0 || shotDeferredCount > 0) {
            shotsStatus = shotOptimizedCount > 0 ? 'done' : 'error'
            const parts: string[] = []
            if (shotOptimizedCount > 0) parts.push(`${shotOptimizedCount} optimized`)
            if (shotDeferredCount > 0) parts.push(`${shotDeferredCount} deferred`)
            if (shotFailedCount > 0) parts.push(`${shotFailedCount} failed`)
            shotWarningMessage = `Shot optimization partially completed (${parts.join(', ')})`
            shotErrorText = shotWarningMessage
          } else {
            shotsStatus = 'done'
          }
        } catch (shotErr) {
          if (controller.signal.aborted || isAbortError(shotErr)) {
            throw shotErr
          }
          console.warn(`[AutoDirection] Shot optimization warning for Scene ${sceneIdx + 1}:`, shotErr)
          shotsStatus = 'error'
          shotWarningMessage =
            shotErr instanceof Error ? shotErr.message : 'Shot optimization failed'
          shotErrorText = shotWarningMessage
        }
      }

      const elapsedMs = Date.now() - startedAt
      const settled = buildDockState(elapsedMs)
      if (shotWarningMessage) {
        finishAgentRun(runId, {
          tone: 'warning',
          subtitle: shotWarningMessage,
          meta: `Finished in ${formatElapsedClock(elapsedMs)}`,
          phases: settled.phases,
          items: settled.items,
          actionLabel: 'Retry Shots',
          onAction: () => {
            void handleBackgroundDirectionGeneration(sceneIdx, undefined, {
              skipSceneDirection: true,
              skipShotOptimization: false,
              forceShotOptimization: shotDeferredCount === 0,
            })
          },
          secondaryActionLabel: 'Dismiss',
          onSecondaryAction: () => dismissAgentRun(runId),
        })
        try {
          const { toast } = require('sonner')
          toast.warning(`Scene ${sceneIdx + 1}: ${shotWarningMessage}`)
        } catch {}
      } else {
        finishAgentRun(runId, {
          tone: 'success',
          subtitle:
            runSceneDirection && runShotOptimization
              ? `Scene ${sceneIdx + 1} direction & ${shotOptimizedCount || beatCount || 'all'} shots optimized`
              : runSceneDirection
                ? `Scene ${sceneIdx + 1} direction updated`
                : `Scene ${sceneIdx + 1} shots optimized`,
          meta: `Completed in ${formatElapsedClock(elapsedMs)} · 100%`,
          phases: settled.phases,
          items: settled.items,
          actionLabel: 'Dismiss',
          onAction: () => dismissAgentRun(runId),
        })
        console.log(`[AutoDirection] Scene ${sceneIdx + 1} direction & shot optimization updated successfully`)
        try { const { toast } = require('sonner'); toast.success(`Scene ${sceneIdx + 1} direction & shots optimized`) } catch {}
      }
      
      // NOTE: Removed auto handleGenerateSceneScore() call.
      // It was reading `script` from a stale closure, building updatedScenes from
      // pre-edit data, and saving that to DB via saveScenesToDatabase — overwriting
      // the user's edit (ghost reversion bug). Score analysis should be triggered
      // manually by the user via the Analyze button, not automatically after every
      // background direction update.
    } catch (error: any) {
      const elapsedMs = Date.now() - startedAt
      const cancelled = controller.signal.aborted || isAbortError(error)
      if (activeStep === 'direction') {
        directionStatus = 'error'
        directionErrorText = cancelled ? 'Cancelled' : error?.message || 'Direction failed'
      } else {
        shotsStatus = 'error'
        shotErrorText = cancelled ? 'Cancelled' : error?.message || 'Shot optimization failed'
      }
      const failedDock = buildDockState(elapsedMs)
      if (cancelled) {
        finishAgentRun(runId, {
          tone: 'warning',
          subtitle: `Cancelled after ${formatElapsedClock(elapsedMs)}`,
          meta: 'Scene edits remain saved',
          phases: failedDock.phases,
          items: failedDock.items,
          actionLabel: 'Retry',
          onAction: () => {
            void handleBackgroundDirectionGeneration(sceneIdx, undefined, options)
          },
          secondaryActionLabel: 'Dismiss',
          onSecondaryAction: () => dismissAgentRun(runId),
        })
      } else {
        const errMsg = error instanceof Error ? error.message : 'Failed to update scene direction'
        console.error(`[AutoDirection] Failed for Scene ${sceneIdx + 1}:`, error)
        finishAgentRun(runId, {
          tone: 'error',
          subtitle: errMsg,
          meta: `Failed after ${formatElapsedClock(elapsedMs)}`,
          phases: failedDock.phases,
          items: failedDock.items,
          actionLabel: 'Retry',
          onAction: () => {
            void handleBackgroundDirectionGeneration(sceneIdx, undefined, options)
          },
          secondaryActionLabel: 'Dismiss',
          onSecondaryAction: () => dismissAgentRun(runId),
        })
        try { const { toast } = require('sonner'); toast.error(`Scene ${sceneIdx + 1}: ${errMsg}`) } catch {}
      }
    } finally {
      clearInterval(progressTimer)
      backgroundDirectionInFlight.current.delete(sceneIdx)
      setGeneratingDirectionFor((cur) => (cur === sceneIdx ? null : cur))
    }
  }

  const handleUpdateAllDirections = async () => {
    const scenes = script?.script?.scenes || []
    const scenesNeedingDirection = scenes.map((scene: any, idx: number) => ({ scene, idx }))

    if (scenesNeedingDirection.length === 0) {
      try {
        const { toast } = require('sonner')
        toast.info('No scenes to direct')
      } catch {}
      return
    }

    setIsUpdatingAllDirections(true)
    const total = scenesNeedingDirection.length

    const runItems: AgentRunItem[] = scenesNeedingDirection.map(
      ({ scene, idx }: { scene: any; idx: number }) => {
        const headingText =
          typeof scene.heading === 'string' ? scene.heading : scene.heading?.text
        return {
          key: `scene-${idx}`,
          label: headingText ? `Scene ${idx + 1} — ${headingText}` : `Scene ${idx + 1}`,
          status: 'pending' as const,
        }
      }
    )
    const reportDirections = (finished: boolean) => {
      setDirectionRun({ visible: true, items: [...runItems], finished })
    }
    const markScene = (idx: number, status: AgentRunItem['status'], error?: string) => {
      const position = runItems.findIndex((item) => item.key === `scene-${idx}`)
      if (position >= 0) {
        runItems[position] = { ...runItems[position], status, ...(error ? { error } : {}) }
      }
      reportDirections(false)
    }
    reportDirections(false)

    let completed = 0
    let failures = 0

    try {
      for (const { scene, idx } of scenesNeedingDirection) {
        completed += 1
        markScene(idx, 'running')

        try {
          const directionResponse = await fetch('/api/scene/generate-direction', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              projectId,
              sceneIndex: idx,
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

          if (!directionResponse.ok) {
            const errorData = await directionResponse.json().catch(() => ({ error: 'Unknown error' }))
            throw new Error(
              typeof errorData.error === 'string'
                ? errorData.error
                : 'Failed to generate scene direction'
            )
          }

          const data = await directionResponse.json()
          if (!data.success || !data.sceneDirection) {
            throw new Error('Failed to generate scene direction')
          }

          setScript((currentScript: any) => {
            if (!currentScript?.script?.scenes) return currentScript
            const updatedScenes = [...currentScript.script.scenes]
            updatedScenes[idx] = ensureSceneBeats({
              ...updatedScenes[idx],
              sceneDirection: {
                ...data.sceneDirection,
                basedOnContentHash: generateSceneContentHash(updatedScenes[idx]),
              },
            } as Record<string, unknown>)
            const updatedScript = {
              ...currentScript,
              script: { ...currentScript.script, scenes: updatedScenes },
            }

            setProject((p: any) => {
              if (!p) return p
              const updated = {
                ...p,
                metadata: {
                  ...p.metadata,
                  visionPhase: {
                    ...p.metadata?.visionPhase,
                    script: updatedScript,
                  },
                },
              }
              projectRef.current = updated
              return updated
            })

            return updatedScript
          })

          if (projectId) {
            try {
              const shotRes = await requestSceneShotDirection({
                projectId,
                sceneIndex: idx,
                force: true,
              })
              if (shotRes.scene && typeof shotRes.scene === 'object') {
                setScript((currentScript: any) => {
                  if (!currentScript?.script?.scenes) return currentScript
                  const updatedScenes = [...currentScript.script.scenes]
                  updatedScenes[idx] = mergeScenePreservingMedia(updatedScenes[idx], {
                    ...(shotRes.scene as Record<string, unknown>),
                    shotDirectionNeedsRefresh: false,
                  })
                  const updatedScript = {
                    ...currentScript,
                    script: { ...currentScript.script, scenes: updatedScenes },
                  }
                  scriptRef.current = updatedScript
                  setProject((p: any) => {
                    if (!p) return p
                    const updated = {
                      ...p,
                      metadata: {
                        ...p.metadata,
                        visionPhase: {
                          ...p.metadata?.visionPhase,
                          script: updatedScript,
                          scenes: updatedScenes,
                        },
                      },
                    }
                    projectRef.current = updated
                    return updated
                  })
                  return updatedScript
                })
              }
            } catch (shotErr) {
              console.warn(`[UpdateAllDirections] Shot optimization warning for Scene ${idx + 1}:`, shotErr)
            }
          }

          markScene(idx, 'done')
        } catch (err) {
          failures += 1
          markScene(
            idx,
            'error',
            String((err as Error)?.message || err || 'Direction failed').slice(0, 140)
          )
          console.error(`[UpdateAllDirections] Failed for Scene ${idx + 1}:`, err)
        }

        if (completed < total) {
          await new Promise((r) => setTimeout(r, 500))
        }
      }

      const succeeded = total - failures
      try {
        const { toast } = require('sonner')
        if (failures === 0) {
          toast.success(
            `Updated scene direction for ${succeeded} scene${succeeded === 1 ? '' : 's'}`
          )
        } else if (succeeded > 0) {
          toast.warning(
            `Updated ${succeeded} of ${total} scene directions (${failures} failed)`
          )
        } else {
          toast.error('Failed to update scene directions')
        }
      } catch {}
    } catch (error) {
      console.error('[handleUpdateAllDirections] Error:', error)
      try {
        const { toast } = require('sonner')
        toast.error('Failed to update scene directions')
      } catch {}
    } finally {
      setIsUpdatingAllDirections(false)
      reportDirections(true)
    }
  }

  // Handle generate all audio - supports multi-language via translation
  // Handle generate scene audio
  // Optional sceneOverride parameter allows passing scene data directly (avoids stale state issues in sequential operations)
  // NOTE: 'description' audioType is deprecated - scene description is now read-only context, not an audio track
  const handleGenerateSceneAudio = async (sceneIdx: number, audioType: 'narration' | 'dialogue' | 'description', characterName?: string, dialogueIndex?: number, language?: string, sceneOverride?: any) => {
    // Debug logging for audio generation diagnostics
    console.log('[Generate Scene Audio] START:', {
      sceneIdx,
      audioType,
      characterName,
      dialogueIndex,
      language: language || 'en',
      hasSceneOverride: !!sceneOverride,
      hasNarrationVoice: !!narrationVoice,
      narrationVoiceId: narrationVoice?.voiceId,
      characterCount: characters?.length || 0
    })

    // Description audio generation is deprecated - scene description is for user context only
    if (audioType === 'description') {
      console.warn('[Generate Scene Audio] Description audio generation is deprecated. Use Enhance Details instead.')
      toast.info('Scene description is now read-only. Use "Enhance Details" for story context.')
      return
    }
    
    // Robust scene lookup using normalizeScenes helper that checks 6 different paths
    // Priority: sceneOverride > normalizeScenes(script)
    const scenes = normalizeScenes(script)
    const rawScene = sceneOverride ?? scenes[sceneIdx]
    if (!rawScene) {
      console.error('[Generate Scene Audio] Scene not found at index:', sceneIdx, 
        '| Total scenes:', scenes.length, 
        '| Script structure:', script ? Object.keys(script) : 'null',
        '| script.script:', script?.script ? Object.keys(script.script) : 'undefined')
      return
    }
    const scene: any = isPromoCinematicScene(rawScene)
      ? hydratePromoSceneWithSharedShots(
          rawScene as Record<string, unknown>,
          scenes,
          sceneProductionStateRef.current ?? sceneProductionState
        ).scene
      : rawScene

    // For dialogue, find the specific line and corresponding spoken beat first so we can
    // resolve any missing speaker characterName (e.g. on hydrated Promo shots or beats with castInFrame).
    let dialogueLine: any = null
    let spokenBeat: any = null
    if (audioType === 'dialogue') {
      const spokenBeats = getSceneBeats(scene).filter(
        (b) => b.kind === 'dialogue' || b.kind === 'narration'
      )
      if (dialogueIndex !== undefined) {
        dialogueLine = scene.dialogue?.[dialogueIndex]
        spokenBeat =
          (dialogueLine?.lineId &&
            spokenBeats.find((b) => b.lineId && b.lineId === dialogueLine.lineId)) ||
          spokenBeats[dialogueIndex] ||
          null
      } else {
        dialogueLine = scene.dialogue?.find((d: any) => d.character === characterName)
        spokenBeat =
          (dialogueLine?.lineId &&
            spokenBeats.find((b) => b.lineId && b.lineId === dialogueLine.lineId)) ||
          (characterName
            ? spokenBeats.find((b) => b.character === characterName)
            : null) ||
          null
      }

      if (!dialogueLine && spokenBeat) {
        dialogueLine = {
          character: spokenBeat.character,
          characterId: spokenBeat.characterId,
          line: spokenBeat.line,
          lineId: spokenBeat.lineId,
          kind: spokenBeat.kind,
          voiceDirection: spokenBeat.voiceDirection,
        }
      } else if (dialogueLine && spokenBeat) {
        dialogueLine = {
          ...dialogueLine,
          character:
            (typeof dialogueLine.character === 'string' && dialogueLine.character.trim()) ||
            spokenBeat.character ||
            dialogueLine.character,
          characterId: dialogueLine.characterId || spokenBeat.characterId,
          line: dialogueLine.line || spokenBeat.line,
          lineId: dialogueLine.lineId || spokenBeat.lineId,
          kind: dialogueLine.kind || spokenBeat.kind,
          voiceDirection:
            spokenBeat.voiceDirection?.trim() ||
            (typeof dialogueLine.voiceDirection === 'string' && dialogueLine.voiceDirection.trim()) ||
            undefined,
        }
      }

      if (!characterName?.trim()) {
        const lineChar =
          typeof dialogueLine?.character === 'string' ? dialogueLine.character.trim() : ''
        const beatChar =
          typeof spokenBeat?.character === 'string' ? spokenBeat.character.trim() : ''
        const candidateCharId =
          (typeof dialogueLine?.characterId === 'string' && dialogueLine.characterId.trim()) ||
          (typeof spokenBeat?.characterId === 'string' && spokenBeat.characterId.trim()) ||
          undefined
        const charFromId = candidateCharId
          ? characters?.find((c) => c.id === candidateCharId)?.name?.trim()
          : undefined
        const isNarratorKind =
          dialogueLine?.kind === 'narration' || spokenBeat?.kind === 'narration'
        const castFallback = Array.isArray(spokenBeat?.beatDirection?.castInFrame)
          ? spokenBeat.beatDirection.castInFrame
              .find((n: unknown) => typeof n === 'string' && n.trim().length > 0)
              ?.trim()
          : undefined
        characterName =
          lineChar ||
          beatChar ||
          charFromId ||
          (isNarratorKind ? 'NARRATOR' : '') ||
          castFallback ||
          ''
      }
    }

    // Add a lock mechanism to prevent concurrent dialogue generations
    const lockKey = `${sceneIdx}-${audioType === 'dialogue' ? `${characterName}-${dialogueIndex}` : audioType}`
    if (generatingAudioLocks.has(lockKey)) {
      console.warn('[Generate Scene Audio] Already generating for:', lockKey)
      return
    }
    
    setGeneratingAudioLocks(prev => new Set(prev).add(lockKey))

    try {
      // Critical: Ensure character name is resolved for dialogue
      if (audioType === 'dialogue' && !characterName?.trim()) {
        console.warn('[Generate Scene Audio] Speaker not assigned for dialogue line:', {
          sceneIdx,
          dialogueIndex,
          dialogueLine,
          spokenBeatId: spokenBeat?.beatId,
        })
        try {
          const { toast } = require('sonner')
          const dialogueIndexForAssign =
            typeof dialogueIndex === 'number' ? dialogueIndex : undefined
          toast.error(
            'No speaker is assigned to this line yet. Pick a character on this shot before generating dialogue audio.',
            {
              duration: 8000,
              ...(dialogueIndexForAssign !== undefined
                ? {
                    action: {
                      label: 'Assign speaker',
                      onClick: () => {
                        setPendingSpeakerAssign({
                          sceneIdx,
                          dialogueIndex: dialogueIndexForAssign,
                        })
                      },
                    },
                  }
                : {}),
            }
          )
        } catch {}
        return
      }
      
      let text: string | undefined
      let isPreTranslated = false // Track if we're sending pre-translated text (skip server translation)
      const targetLanguage = language || 'en'
      
      // PRIORITY: Check stored translations first for non-English languages
      // This allows audio generation to use imported translations (via ScriptPanel)
      // When found, we set isPreTranslated=true so the server doesn't double-translate
      const sceneTranslation = storedTranslations?.[targetLanguage]?.[sceneIdx]
      const useStoredTranslation = targetLanguage !== 'en' && sceneTranslation
      
      if (audioType === 'narration') {
        // Use stored translation if available, otherwise fall back to English
        if (useStoredTranslation && sceneTranslation?.narration) {
          text = sceneTranslation.narration
          isPreTranslated = true
          console.log('[Generate Scene Audio] Using stored translation for narration:', {
            language: targetLanguage,
            sceneIdx,
            textPreview: text?.substring(0, 50)
          })
        } else {
          const preferred = getBatchNarrationTtsText(scene, undefined)
          if (preferred) {
            text = preferred
          } else if (!String(scene.narration || '').trim()) {
            // Legacy: some scripts only store voiceover in action when narration is blank
            text = scene.action
          } else {
            text = undefined
          }
          if (targetLanguage !== 'en') {
            console.log('[Generate Scene Audio] No stored translation for narration — server will translate via Vertex AI:', {
              language: targetLanguage,
              sceneIdx,
              hasStoredTranslations: !!storedTranslations,
              hasLanguage: !!storedTranslations?.[targetLanguage],
              hasScene: !!storedTranslations?.[targetLanguage]?.[sceneIdx]
            })
          }
        }
      } else if (audioType === 'description') {
        text = scene.visualDescription || scene.action || scene.summary || scene.heading
      } else {
        // Dialogue: prefer lookup by stable lineId, then fall back to legacy
        // positional dialogueIndex.
        const linkedLineId: string | undefined = (dialogueLine as any)?.lineId
        let translatedLine: string | undefined
        if (useStoredTranslation && linkedLineId && (sceneTranslation as any)?.dialogueByLineId?.[linkedLineId]) {
          translatedLine = (sceneTranslation as any).dialogueByLineId[linkedLineId]
        } else if (useStoredTranslation && sceneTranslation?.dialogue && dialogueIndex !== undefined) {
          translatedLine = sceneTranslation.dialogue[dialogueIndex]
        }

        if (useStoredTranslation && translatedLine) {
          text = translatedLine
          isPreTranslated = true
          console.log('[Generate Scene Audio] Using stored translation for dialogue:', {
            language: targetLanguage,
            sceneIdx,
            dialogueIndex,
            lineId: linkedLineId,
            via: linkedLineId && (sceneTranslation as any)?.dialogueByLineId?.[linkedLineId] ? 'lineId' : 'index',
            textPreview: text?.substring(0, 50)
          })
        } else {
          text = dialogueLine?.line
          if (useStoredTranslation) {
            console.warn('[Generate Scene Audio] No stored translation for dialogue line, falling back:', {
              language: targetLanguage,
              sceneIdx,
              dialogueIndex,
              lineId: linkedLineId,
              availableTranslations: sceneTranslation?.dialogue?.length || 0
            })
          } else if (targetLanguage !== 'en') {
            console.log('[Generate Scene Audio] No stored translation for dialogue — server will translate via Vertex AI')
          }
        }
      }

      // Debug logging for text extraction
      console.log('[Generate Scene Audio] Text extraction:', {
        audioType,
        hasText: !!text,
        textLength: text?.length || 0,
        textPreview: text?.substring(0, 50) || 'EMPTY',
        sceneHasNarration: !!scene.narration,
        sceneHasAction: !!scene.action,
        dialogueLineFound: !!dialogueLine,
        dialogueLine: dialogueLine ? { character: dialogueLine.character, line: dialogueLine.line?.substring(0, 50) } : null
      })
      
      if (!text) {
        console.error('[Generate Scene Audio] No text found for audio generation:', {
          audioType,
          sceneNarration: scene.narration?.substring(0, 50),
          sceneAction: scene.action?.substring(0, 50),
          dialogueEntries: scene.dialogue?.length || 0
        })
        try { const { toast } = require('sonner'); toast.error('No text found to generate audio') } catch {}
        return
      }

      // Primary: ID when it matches the line/request speaker; else name match
      // (mistrusts stale characterId left by Restructure remapping).
      // Narrator lines fall back to project narrationVoice (parity with generateAudio.ts).
      let character: Character | null = null
      let voiceConfig: VoiceConfig | null | undefined =
        audioType === 'description'
          ? descriptionVoice
          : audioType === 'narration'
            ? narrationVoice
            : null
      let usedNarrationVoiceFallback = false

      if (audioType === 'dialogue') {
        const resolved = resolveDialogueTtsVoice({
          characters,
          characterId: dialogueLine?.characterId,
          characterName: characterName || dialogueLine?.character,
          kind: dialogueLine?.kind,
          narrationVoice,
          logContext: `scene ${sceneIdx + 1} dialogue`,
        })
        character = (resolved.character as Character | null) ?? null
        voiceConfig = (resolved.voiceConfig as VoiceConfig | null) ?? null
        usedNarrationVoiceFallback = resolved.usedNarrationVoiceFallback

        if (!voiceConfig) {
          const displayName =
            toCanonicalName(characterName || dialogueLine?.character || '') || 'Unknown'
          console.error('[Generate Scene Audio] Speaker not linked to a voice:', {
            original: characterName,
            normalized: displayName,
            availableCharacters: characters.map((c) => ({
              name: c.name,
              hasVoice: !!c.voiceConfig,
              type: c.type,
            })),
            hasNarrationVoice: !!narrationVoice,
          })
          try {
            const { toast } = require('sonner')
            const dialogueIndexForAssign =
              typeof dialogueIndex === 'number' ? dialogueIndex : undefined
            toast.error(
              `Speaker "${displayName}" isn’t linked to a cast member with a voice. Assign a speaker on this line, or give that character a voice in Character Library.`,
              {
                duration: 10000,
                action: {
                  label: dialogueIndexForAssign !== undefined ? 'Assign speaker' : 'Open cast',
                  onClick: () => {
                    if (dialogueIndexForAssign !== undefined) {
                      setPendingSpeakerAssign({
                        sceneIdx,
                        dialogueIndex: dialogueIndexForAssign,
                      })
                    }
                    openReferenceLibrary('cast')
                  },
                },
              }
            )
          } catch {}
          return
        }
      }

      const edgeVoiceConfig =
        audioType === 'dialogue' && character
          ? getEdgeVoiceConfigForResolution(character, targetLanguage)
          : undefined
      const characterGender =
        character?.gender ??
        (character as { attributes?: { gender?: string } } | undefined)?.attributes?.gender

      // Debug logging for voice config resolution
      console.log('[Generate Scene Audio] Voice config resolution:', {
        audioType,
        hasVoiceConfig: !!voiceConfig,
        voiceId: voiceConfig?.voiceId,
        provider: voiceConfig?.provider,
        promptLength: voiceConfig?.prompt?.length ?? 0,
        promptPreview: voiceConfig?.prompt?.slice(0, 80) ?? '(none)',
        characterName: character?.name,
        characterHasVoice: !!character?.voiceConfig,
        usedNarrationVoiceFallback,
        edgeVoiceId: edgeVoiceConfig?.voiceId,
        edgeVoiceName: edgeVoiceConfig?.voiceName,
        characterGender,
        targetLanguage,
        narrationVoiceConfigured: !!narrationVoice,
        descriptionVoiceConfigured: !!descriptionVoice
      })

      if (!voiceConfig) {
        // Show specific error message based on audio type
        if (audioType === 'narration') {
          console.error('[Generate Scene Audio] No narration voice configured')
          try { 
            const { toast } = require('sonner')
            toast.error('Please select a narration voice in the sidebar before generating audio', {
              duration: 8000,
              action: {
                label: 'Open cast',
                onClick: () => openReferenceLibrary('cast'),
              },
            })
          } catch {}
        } else if (audioType === 'description') {
          console.error('[Generate Scene Audio] No description voice configured')
          try {
            const { toast } = require('sonner')
            toast.error('Please select a scene description voice before generating audio')
          } catch {}
        }
        return
      }

      const narrationFallbackBeat =
        audioType === 'narration' && !dialogueLine
          ? getSceneBeats(scene).find((b) => b.kind === 'narration')
          : undefined
      const effectiveVoiceDirection =
        resolveLineVoiceDirection(dialogueLine ?? narrationFallbackBeat, scene) ||
        narrationFallbackBeat?.voiceDirection?.trim() ||
        undefined

      const MAX_CLIENT_429_RETRIES = 2
      const audioRequestBody = {
        projectId,
        sceneIndex: sceneIdx,
        audioType,
        text,
        voiceConfig,
        characterName,
        dialogueIndex,
        lineId: (dialogueLine as any)?.lineId,
        lineKind: (dialogueLine as any)?.kind ?? (audioType === 'dialogue' ? 'dialogue' : undefined),
        characterId: character?.id ?? (dialogueLine as any)?.characterId,
        language: language || 'en',
        edgeVoiceConfig,
        characterGender,
        // Skip server-side translation if we already have pre-translated text from stored translations
        // This prevents double-translation (translating already-translated text)
        skipTranslation: isPreTranslated,
        voiceDirection: effectiveVoiceDirection,
      }

      let response!: Response
      let data!: Record<string, any>
      let retryToastId: string | number | undefined

      for (let attempt = 0; attempt <= MAX_CLIENT_429_RETRIES; attempt++) {
        if (retryToastId !== undefined) {
          try {
            toast.dismiss(retryToastId)
          } catch {}
          retryToastId = undefined
        }

        response = await fetch('/api/vision/generate-scene-audio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(audioRequestBody),
        })

        try {
          data = await response.json()
        } catch {
          throw new Error('Audio generation failed (could not read server response)')
        }

        if (data.policyBlocked === true) {
          try {
            const tips: string[] = Array.isArray(data.tips) ? data.tips : []
            const description =
              tips.length > 0
                ? tips.map((t: string, i: number) => `${i + 1}. ${t}`).join('\n')
                : undefined
            const characterLabel =
              audioType === 'dialogue'
                ? (characterName || dialogueLine?.character || 'the character')
                : 'the narrator'
            const rephraseInstruction =
              `Rephrase ${characterLabel}'s line so it passes Google's text-to-speech safety filter while preserving meaning, tone, and subtext. Keep it in-character. Line: "${text}"`
            const toastOptions: Record<string, unknown> = {
              description,
              duration: 16000,
            }
            if (data.action === 'enhance_dialogue_direct') {
              toastOptions.action = {
                label: 'Enhance dialogue (Direct)',
                onClick: () => openSceneDirectWithInstruction(sceneIdx, rephraseInstruction),
              }
            }
            toast.error(data.error || 'This line was blocked by speech safety filters', toastOptions)
          } catch {}
          return
        }

        const isRateLimited = response.status === 429 || data.rateLimited === true
        if (isRateLimited) {
          if (attempt < MAX_CLIENT_429_RETRIES) {
            const delayMs = backoffMsFor429Attempt(attempt, response.headers.get('retry-after'))
            try {
              retryToastId = toast.loading(
                `Speech service busy — retrying (${attempt + 1}/${MAX_CLIENT_429_RETRIES})…`
              )
            } catch {}
            await sleep(delayMs)
            continue
          }

          try {
            const tips: string[] = Array.isArray(data.tips) ? data.tips : []
            const description =
              tips.length > 0
                ? tips.map((t: string, i: number) => `${i + 1}. ${t}`).join('\n')
                : undefined
            toast.error(data.error || 'Speech service rate limit — try again shortly', {
              description,
              duration: 14000,
            })
          } catch {}
          return
        }

        break
      }

      if (!response.ok) {
        throw new Error(data?.error || data?.details || `Audio generation failed (${response.status})`)
      }

      if (data.success) {
        console.log('[Generate Scene Audio] Synthesis result:', {
          provider: data.provider,
          voiceId: data.voiceId,
          fallback: data.fallback ?? false,
          edgeVoiceSent: edgeVoiceConfig?.voiceId ?? null,
          characterGender: characterGender ?? null,
          targetLanguage,
        })
        if (data.fallback && data.provider === 'edge') {
          try {
            const { toast } = require('sonner')
            toast.info(`Used Edge TTS fallback (${data.voiceId})`, { duration: 5000 })
          } catch {}
        }

        // Use functional update to ensure we're working with latest state
        // This is critical when multiple audio generations run sequentially
        // NOTE: We do NOT save to database here - the API's updateSceneAudio() already
        // persisted the Vercel Blob URL. Saving here would overwrite with stale state.
        
        setScript((prevScript: any) => {
          // Robust scene lookup using normalizeScenes helper
          const currentScenes = normalizeScenes(prevScript)
          if (!currentScenes[sceneIdx]) {
            console.error('[Generate Scene Audio] Scene not found in setScript callback at index:', sceneIdx,
              '| Total scenes:', currentScenes.length)
            return prevScript
          }
          
          const updatedScenes = [...currentScenes]
          const scene = { ...updatedScenes[sceneIdx] }
          
          // Use the language parameter for storing audio (default to 'en')
          const targetLanguage = language || 'en'
          
          if (audioType === 'narration') {
            // Initialize narrationAudio if it doesn't exist
            if (!scene.narrationAudio) {
              scene.narrationAudio = {}
            } else {
              scene.narrationAudio = { ...scene.narrationAudio }
            }
            
            const narrationBeatInScene = getSceneBeats(scene).find((b) => b.kind === 'narration')
            const narrationVoiceDir =
              resolveLineVoiceDirection(dialogueLine ?? narrationBeatInScene, scene) ||
              narrationBeatInScene?.voiceDirection?.trim() ||
              undefined
            const narrationCharacter =
              characterName || narrationBeatInScene?.character || 'NARRATOR'
            const canonicalNarrationText =
              typeof scene.narration === 'string' && scene.narration.trim()
                ? scene.narration.trim()
                : narrationBeatInScene?.line || text
            const narrationFingerprint = audioSourceFingerprintForSpoken({
              kind: 'narration',
              character: narrationCharacter,
              line: canonicalNarrationText,
              voiceDirection: narrationVoiceDir,
            })

            // Store narration audio under the target language key
            scene.narrationAudio[targetLanguage] = {
              url: data.audioUrl,
              duration: data.duration || undefined,
              generatedAt: new Date().toISOString(),
              voiceId: voiceConfig.voiceId,
              sourceFingerprint: narrationFingerprint,
              audioStale: false,
            }
            
            // Maintain backward compatibility: set narrationAudioUrl only for English
            if (targetLanguage === 'en') {
              scene.narrationAudioUrl = data.audioUrl
              scene.narrationAudioGeneratedAt = new Date().toISOString()
            }

            // Keep matching narration entry in scene.dialogueAudio[targetLanguage] synchronized
            if (
              scene.dialogueAudio &&
              typeof scene.dialogueAudio === 'object' &&
              !Array.isArray(scene.dialogueAudio) &&
              Array.isArray(scene.dialogueAudio[targetLanguage])
            ) {
              scene.dialogueAudio = {
                ...scene.dialogueAudio,
                [targetLanguage]: scene.dialogueAudio[targetLanguage].map((entry: any) => {
                  if (!entry || typeof entry !== 'object') return entry
                  const isNarr =
                    entry.kind === 'narration' ||
                    String(entry.character ?? '')
                      .trim()
                      .toUpperCase() === 'NARRATOR'
                  if (!isNarr) return entry
                  return {
                    ...entry,
                    audioUrl: data.audioUrl,
                    ...(data.duration ? { duration: data.duration } : {}),
                    sourceFingerprint: narrationFingerprint,
                    audioStale: false,
                  }
                }),
              }
            }
            
            updatedScenes[sceneIdx] = scene
          } else if (audioType === 'description') {
            if (!scene.descriptionAudio) {
              scene.descriptionAudio = {}
            } else {
              scene.descriptionAudio = { ...scene.descriptionAudio }
            }

            // Store description audio under the target language key
            scene.descriptionAudio[targetLanguage] = {
              url: data.audioUrl,
              duration: data.duration || undefined,
              generatedAt: new Date().toISOString(),
              voiceId: voiceConfig.voiceId
            }

            // Maintain backward compatibility: set descriptionAudioUrl only for English
            if (targetLanguage === 'en') {
              scene.descriptionAudioUrl = data.audioUrl
              scene.descriptionAudioGeneratedAt = new Date().toISOString()
            }

            updatedScenes[sceneIdx] = scene
          } else if (audioType === 'dialogue' && characterName) {
            // Initialize dialogueAudio object if needed
            if (!scene.dialogueAudio || Array.isArray(scene.dialogueAudio)) {
              // Migrate old array format if exists
              if (Array.isArray(scene.dialogueAudio) && scene.dialogueAudio.length > 0) {
                scene.dialogueAudio = { en: scene.dialogueAudio }
              } else {
                scene.dialogueAudio = {}
              }
            } else {
              scene.dialogueAudio = { ...scene.dialogueAudio }
            }
            
            // Initialize dialogue array for target language if it doesn't exist
            if (!scene.dialogueAudio[targetLanguage]) {
              scene.dialogueAudio[targetLanguage] = []
            }
            
            const dialogueArray = [...scene.dialogueAudio[targetLanguage]]
            const targetLineId = (dialogueLine as any)?.lineId
            let existingIndex = -1
            if (targetLineId) {
              existingIndex = dialogueArray.findIndex((d: any) => d.lineId === targetLineId)
            }
            if (existingIndex < 0 && dialogueIndex !== undefined) {
              existingIndex = dialogueArray.findIndex(
                (d: any) =>
                  d.dialogueIndex === dialogueIndex &&
                  d.character?.toLowerCase() === characterName?.toLowerCase()
              )
            }
            if (existingIndex < 0 && dialogueIndex !== undefined) {
              existingIndex = dialogueArray.findIndex((d: any) => d.dialogueIndex === dialogueIndex)
            }
            
            const canonicalLineText =
              typeof (dialogueLine as any)?.line === 'string' && (dialogueLine as any).line.trim()
                ? (dialogueLine as any).line
                : typeof spokenBeat?.line === 'string' && spokenBeat.line.trim()
                  ? spokenBeat.line
                  : text
            const dialogueFingerprint = audioSourceFingerprintForSpoken({
              kind: (dialogueLine as any)?.kind === 'narration' ? 'narration' : 'dialogue',
              character: characterName,
              line: canonicalLineText,
              voiceDirection: resolveLineVoiceDirection(dialogueLine, scene),
            })
            const dialogueEntry = {
              character: characterName,
              dialogueIndex: dialogueIndex!,
              ...(targetLineId ? { lineId: targetLineId } : {}),
              ...((dialogueLine as any)?.kind ? { kind: (dialogueLine as any).kind } : {}),
              ...((dialogueLine as any)?.characterId ? { characterId: (dialogueLine as any).characterId } : {}),
              audioUrl: data.audioUrl,
              duration: data.duration || undefined,
              voiceId: voiceConfig.voiceId,
              sourceFingerprint: dialogueFingerprint,
              audioStale: false,
            }
            
            if (existingIndex >= 0) {
              dialogueArray[existingIndex] = dialogueEntry
            } else {
              dialogueArray.push(dialogueEntry)
            }
            
            scene.dialogueAudio[targetLanguage] = dialogueArray
            scene.dialogueAudioGeneratedAt = new Date().toISOString()

            // When this dialogue line is the scene's narration, keep scene.narrationAudio synchronized
            const isNarrationDialogue =
              (dialogueLine as any)?.kind === 'narration' ||
              spokenBeat?.kind === 'narration' ||
              String(characterName).trim().toUpperCase() === 'NARRATOR'
            const sceneNarrationStr =
              typeof scene.narration === 'string' ? scene.narration.trim() : ''
            if (
              isNarrationDialogue &&
              sceneNarrationStr &&
              (!canonicalLineText || String(canonicalLineText).trim() === sceneNarrationStr)
            ) {
              scene.narrationAudio = {
                ...(scene.narrationAudio && typeof scene.narrationAudio === 'object'
                  ? scene.narrationAudio
                  : {}),
                [targetLanguage]: {
                  ...(scene.narrationAudio?.[targetLanguage] || {}),
                  url: data.audioUrl,
                  duration: data.duration || undefined,
                  generatedAt: new Date().toISOString(),
                  voiceId: voiceConfig.voiceId,
                  sourceFingerprint: dialogueFingerprint,
                  audioStale: false,
                },
              }
              if (targetLanguage === 'en') {
                scene.narrationAudioUrl = data.audioUrl
                scene.narrationAudioGeneratedAt = new Date().toISOString()
              }
            }

            // Self-heal missing character on persisted scene.dialogue / scene.beats (e.g. Promo shared shots)
            if (Array.isArray(scene.dialogue) && dialogueIndex !== undefined && scene.dialogue[dialogueIndex]) {
              const existingEntry = scene.dialogue[dialogueIndex]
              if (!existingEntry.character?.trim()) {
                const nextDialogue = [...scene.dialogue]
                nextDialogue[dialogueIndex] = {
                  ...existingEntry,
                  character: characterName,
                  ...(character?.id && !existingEntry.characterId ? { characterId: character.id } : {}),
                }
                scene.dialogue = nextDialogue
              }
            }
            if (Array.isArray(scene.beats) && spokenBeat?.beatId) {
              scene.beats = scene.beats.map((b: any) =>
                b?.beatId === spokenBeat.beatId
                  ? {
                      ...b,
                      ...(b?.character?.trim() ? {} : { character: characterName }),
                      ...(character?.id && !b.characterId ? { characterId: character.id } : {}),
                      ...(targetLanguage === 'en' && data.audioUrl ? { audioUrl: data.audioUrl } : {}),
                    }
                  : b
              )
            }
            
            updatedScenes[sceneIdx] = scene
          }
          
          // DEBUG: Log what we're about to set in state
          console.log('[Generate Scene Audio] Updating script state with new audio:', {
            sceneIdx,
            audioType,
            updatedScene: {
              narrationAudioUrl: updatedScenes[sceneIdx]?.narrationAudioUrl?.substring(0, 60),
              narrationAudioEn: updatedScenes[sceneIdx]?.narrationAudio?.en?.url?.substring(0, 60),
              dialogueAudioEnLength: updatedScenes[sceneIdx]?.dialogueAudio?.en?.length,
            }
          })
          
          const syncedScenes = syncPromoSharedBeatsToSourceScenes(updatedScenes)
          
          // Preserve original script structure when updating
          // Check which path the original data used
          let nextScript: any
          if (prevScript?.script?.scenes) {
            nextScript = {
              ...prevScript,
              script: {
                ...prevScript.script,
                scenes: syncedScenes
              }
            }
          } else if (prevScript?.scenes) {
            nextScript = {
              ...prevScript,
              scenes: syncedScenes
            }
          } else {
            // Fallback: create nested structure
            nextScript = {
              ...prevScript,
              script: {
                ...prevScript?.script,
                scenes: syncedScenes
              }
            }
          }
          scriptRef.current = nextScript
          return nextScript
        })
        
        // NOTE: Database save is handled by the API's updateSceneAudio() function.
        // Do NOT call saveScenesToDatabase here - it would overwrite with stale state
        // and lose the Vercel Blob URLs that the API just persisted.
      } else {
        throw new Error(data.error || 'Failed to generate audio')
      }
    } catch (error) {
      console.error('[Generate Scene Audio] Error:', error)
      try {
        const { toast } = require('sonner')
        toast.error(error instanceof Error ? error.message : 'Failed to generate audio')
      } catch {}
      throw error
    } finally {
      // Clean up the lock
      setGeneratingAudioLocks(prev => {
        const newSet = new Set(prev)
        newSet.delete(lockKey)
        return newSet
      })
    }
  }

  // Handle generate all scene images
  const handleGenerateAllImages = async () => {
    if (!projectId || !script?.script?.scenes || script.script.scenes.length === 0) {
      try { const { toast } = require('sonner'); toast.error('No scenes to generate images for') } catch {}
      return
    }

    setIsGeneratingAllImages(true)
    const batchRunId = 'gallery-batch-images'
    const sceneCount = script.script.scenes.length
    startAgentRun({
      id: batchRunId,
      title: 'Scene images',
      subtitle: 'Generating scene stills — you can keep editing',
      itemLabel: `${sceneCount} scenes`,
      progressPct: 0,
    })
    let batchSettled = false

    try {
      const response = await fetch('/api/vision/generate-all-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          imageQuality
        })
      })

      if (!response.ok) {
        throw new Error('Failed to start batch image generation')
      }

      const reader = response.body?.getReader()
      const decoder = new TextDecoder()

      if (!reader) {
        throw new Error('No response stream')
      }

      // Read SSE stream
      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        const chunk = decoder.decode(value)
        const lines = chunk.split('\n')

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = JSON.parse(line.slice(6))

            if (data.type === 'validation-complete') {
              patchAgentRun(batchRunId, {
                subtitle: `Validated ${data.validScenes} scenes for generation`,
                progressPct: 4,
                items: [
                  {
                    key: 'batch',
                    label: `${data.validScenes} to generate` +
                      (data.skippedScenes ? ` · ${data.skippedScenes} skipped` : ''),
                    status: 'running',
                  },
                ],
              })
            } else if (data.type === 'progress') {
              const pct =
                data.total > 0 ? Math.round((data.scene / data.total) * 100) : 0
              const inFlight =
                data.inProgressScenes && data.inProgressScenes.length > 0
                  ? `Generating scenes ${data.inProgressScenes.join(', ')}`
                  : data.sceneHeading || data.status || `Scene ${data.scene} of ${data.total}`
              patchAgentRun(batchRunId, {
                subtitle: `${inFlight} — you can keep editing`,
                progressPct: Math.max(4, pct),
                items: [
                  {
                    key: 'batch',
                    label: data.status || `Scene ${data.scene} of ${data.total}`,
                    status: 'running',
                  },
                ],
              })
            } else if (data.type === 'complete') {
              if (data.quotaErrorDetected) {
                const quotaErrorMsg = `⚠️ Google Cloud quota limit reached!\n\nGenerated ${data.generatedCount} of ${data.totalScenes} images before quota limit.\n\nFailed scenes: ${data.quotaErrorCount}\n\nSolutions:\n1. Wait and retry later\n2. Request quota increase from Google Cloud\n3. Use fewer images per batch\n\nDocumentation: https://cloud.google.com/vertex-ai/docs/quotas`
                
                try { 
                  const { toast } = require('sonner')
                  toast.error(quotaErrorMsg, {
                    duration: 20000,
                    style: {
                      background: '#dc2626',
                      color: 'white',
                      fontSize: '14px',
                      fontWeight: '500',
                      whiteSpace: 'pre-line'
                    }
                  })
                } catch {}
                finishAgentRun(batchRunId, {
                  tone: 'warning',
                  subtitle: `Generated ${data.generatedCount} of ${data.totalScenes} before quota limit`,
                })
              } else {
                const skippedMsg = data.skipped?.length > 0
                  ? `\n\nSkipped ${data.skipped.length} scenes:\n${data.skipped.map((s: any) => `Scene ${s.scene}: ${s.reason}`).join('\n')}`
                  : ''
                
                try { 
                  const { toast } = require('sonner')
                  toast.success(`Generated ${data.generatedCount} of ${data.totalScenes} scene images!${skippedMsg}`, {
                    duration: 8000
                  })
                } catch {}
                finishAgentRun(batchRunId, {
                  subtitle: `Generated ${data.generatedCount} of ${data.totalScenes} scene images`,
                })
              }
              batchSettled = true
              
              // Reload project to get updated image URLs
              let retries = 3
              while (retries > 0) {
                try {
                  await loadProject()
                  break
                } catch (error) {
                  retries--
                  if (retries > 0) {
                    await new Promise(resolve => setTimeout(resolve, 1000))
                  } else {
                    try { const { toast } = require('sonner'); toast.warning('Images generated but page reload failed. Please refresh manually.') } catch {}
                  }
                }
              }
            } else if (data.type === 'error') {
              // Handle quota errors in real-time
              if (data.errorType === 'quota') {
                const quotaErrorMsg = `⚠️ Google Cloud Quota Limit Reached!\n\nScene ${data.scene}: ${data.sceneHeading}\n\n${data.error}\n\nSolutions:\n1. Wait and retry later\n2. Request quota increase from Google Cloud\n3. Use fewer images per batch\n\nDocumentation: ${data.documentation}`
                
                try { 
                  const { toast } = require('sonner')
                  toast.error(quotaErrorMsg, {
                    duration: 20000,
                    style: {
                      background: '#dc2626',
                      color: 'white',
                      fontSize: '14px',
                      fontWeight: '500',
                      whiteSpace: 'pre-line'
                    }
                  })
                } catch {}
              } else {
                try { const { toast } = require('sonner'); toast.error(`Batch generation failed: ${data.error}`) } catch {}
              }
              failAgentRun(batchRunId, data.error || 'Batch generation failed')
              batchSettled = true
            }
          }
        }
      }
    } catch (error: any) {
      console.error('Batch image generation error:', error)
      try { const { toast } = require('sonner'); toast.error('Failed to generate images') } catch {}
      if (!batchSettled) {
        failAgentRun(batchRunId, error?.message || 'Failed to generate images')
      }
    } finally {
      setIsGeneratingAllImages(false)
    }
  }

  const handleExport = () => {
    console.log('Export Vision')
  }


  const handleShare = async () => {
    if (!project) {
      console.error('[Share] No project available')
      return
    }
    
    setIsSharing(true)
    try {
      const response = await fetch('/api/vision/create-share-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: project.id })
      })

      const data = await response.json()
      if (data.success) {
        setShareUrl(data.shareUrl)
        console.log('[Share] Share link created:', data.shareUrl)
      } else {
        throw new Error(data.error || 'Failed to create share link')
      }
    } catch (error) {
      console.error('[Share] Error:', error)
      try {
        const { toast } = require('sonner')
        toast.error('Failed to create share link. Please try again.')
      } catch {}
    } finally {
      setIsSharing(false)
    }
  }

  const copyToClipboard = async () => {
    if (shareUrl) {
      try {
        await navigator.clipboard.writeText(shareUrl)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
        try {
          const { toast } = require('sonner')
          toast.success('Link copied to clipboard!')
        } catch {}
      } catch (error) {
        console.error('[Copy] Error:', error)
        try {
          const { toast } = require('sonner')
          toast.error('Failed to copy link. Please copy manually.')
        } catch {}
      }
    }
  }

  // Scene management handlers
  const handleAddScene = async (afterIndex?: number) => {
    if (!script) return
    
    // Ensure we're working with the full scene objects from script.script.scenes
    const currentScenes = script?.script?.scenes || []
    
    // DEBUG: Log assets before adding
    console.log('[handleAddScene] Assets BEFORE:', currentScenes.slice(0, 3).map((s: any) => ({
      sceneNumber: s.sceneNumber,
      hasImage: !!s.imageUrl,
      imageUrl: s.imageUrl?.substring(0, 100)
    })))
    
    const newScene = {
      sceneNumber: (afterIndex !== undefined ? afterIndex + 2 : currentScenes.length + 1),
      heading: `INT. NEW LOCATION - DAY`,
      action: 'Description of what happens in this scene.',
      dialogue: [],
      narration: '',
      visualDescription: '',
      imagePrompt: '',
      isExpanded: true
    }
    
    // Use shallow copy to preserve object references and avoid breaking ORM
    const updatedScenes = [...currentScenes]
    const insertIndex = afterIndex !== undefined ? afterIndex + 1 : currentScenes.length
    updatedScenes.splice(insertIndex, 0, newScene)
    
    // Renumber scenes
    updatedScenes.forEach((scene: any, idx: number) => {
      scene.sceneNumber = idx + 1
    })
    
    // DEBUG: Log assets after adding and renumbering
    console.log('[handleAddScene] Assets AFTER:', updatedScenes.slice(0, 3).map((s: any) => ({
      sceneNumber: s.sceneNumber,
      hasImage: !!s.imageUrl,
      imageUrl: s.imageUrl?.substring(0, 100)
    })))
    
    try {
      // Save to database FIRST
      await saveScenesToDatabase(updatedScenes)
      
      // Reload project from database to ensure UI matches database state
      await loadProject()
      try {
        const { toast } = require('sonner')
        toast.success('Scene added!')
      } catch {}
    } catch (error) {
      console.error('[Vision] handleAddScene - Failed:', error)
      // Don't update local state if save failed
    }
  }

  const handleDeleteScene = async (sceneIndex: number) => {
    if (!script) return
    
    // Ensure we're working with the full scene objects from script.script.scenes
    const currentScenes = script?.script?.scenes || []
    
    if (currentScenes.length <= 1) {
      try {
        const { toast } = require('sonner')
        toast.error('Cannot delete the last scene')
      } catch {}
      return
    }
    
    // Capture the deleted scene's ID BEFORE filtering so the server knows
    // this deletion was intentional and won't re-add the scene via its
    // preservation logic.
    const deletedScene = currentScenes[sceneIndex]
    const deletedSceneId = deletedScene?.id || deletedScene?.sceneId
    
    console.log('[handleDeleteScene] Deleting scene:', {
      sceneIndex,
      deletedSceneId,
      heading: deletedScene?.heading,
      cinematicType: deletedScene?.cinematicType,
    })
    
    // Use shallow copy to preserve object references and avoid breaking ORM
    const updatedScenes = currentScenes.filter((_: any, idx: number) => idx !== sceneIndex)
    
    // Renumber scenes
    updatedScenes.forEach((scene: any, idx: number) => {
      scene.sceneNumber = idx + 1
    })
    
    try {
      // Save to database — pass deletedSceneIds so server won't re-add the scene
      await saveScenesToDatabase(updatedScenes, deletedSceneId ? [deletedSceneId] : [])
      
      // Reload project from database to ensure UI matches database state
      await loadProject()
      try {
        const { toast } = require('sonner')
        toast.success('Scene deleted')
      } catch {}
    } catch (error) {
      console.error('[Vision] handleDeleteScene - Failed:', error)
      // Don't update local state if save failed
    }
  }

  const handleReorderScenes = async (startIndex: number, endIndex: number) => {
    if (!script) return
    
    // Ensure we're working with the full scene objects from script.script.scenes
    const currentScenes = script?.script?.scenes || []
    
    // DEBUG: Log assets before reordering
    console.log('[handleReorderScenes] Assets BEFORE:', currentScenes.slice(0, 3).map((s: any) => ({
      sceneNumber: s.sceneNumber,
      hasImage: !!s.imageUrl,
      imageUrl: s.imageUrl?.substring(0, 100)
    })))
    
    // Use shallow copy to preserve object references and avoid breaking ORM
    const updatedScenes = [...currentScenes]
    const [movedScene] = updatedScenes.splice(startIndex, 1)
    updatedScenes.splice(endIndex, 0, movedScene)
    
    // Renumber scenes
    updatedScenes.forEach((scene: any, idx: number) => {
      scene.sceneNumber = idx + 1
    })
    
    // DEBUG: Log assets after reordering and renumbering
    console.log('[handleReorderScenes] Assets AFTER:', updatedScenes.slice(0, 3).map((s: any) => ({
      sceneNumber: s.sceneNumber,
      hasImage: !!s.imageUrl,
      imageUrl: s.imageUrl?.substring(0, 100)
    })))
    
    try {
      // Save to database FIRST
      await saveScenesToDatabase(updatedScenes)
      
      // Reload project from database to ensure UI matches database state
      await loadProject()
      try {
        const { toast } = require('sonner')
        toast.success('Scenes reordered')
      } catch {}
    } catch (error) {
      console.error('[Vision] handleReorderScenes - Failed:', error)
      // Don't update local state if save failed
    }
  }

  /**
   * Move a beat within a scene, taking its frames, video and audio with it.
   *
   * The script and the production segments are two separate saves, and
   * `needsProductionDerive` now watches beat order, so a render where only one
   * of them has landed would look like a scene that needs re-deriving. Both
   * state updates are therefore made synchronously, before the first await, so
   * React commits them together and the auto-derive never sees a half-move.
   */
  const handleReorderBeats = async (
    sceneIndex: number,
    fromBeatId: string,
    toBeatId: string
  ) => {
    if (!script?.script?.scenes || fromBeatId === toBeatId) return

    const scene = script.script.scenes[sceneIndex]
    if (!scene) return

    const fromIndex = resolveRawBeatIndex(scene, { beatId: fromBeatId })
    const toIndex = resolveRawBeatIndex(scene, { beatId: toBeatId })
    if (fromIndex === undefined || toIndex === undefined || fromIndex === toIndex) return

    const reorderedScene = reorderSceneBeats(scene, fromIndex, toIndex)
    if (reorderedScene === scene) return

    const updatedScenes = script.script.scenes.map((entry: any, idx: number) =>
      idx === sceneIndex ? reorderedScene : entry
    )
    const nextScript = { ...script, script: { ...script.script, scenes: updatedScenes } }

    setScript(nextScript)
    scriptRef.current = nextScript

    const sceneId = getSceneProductionKey(scene as Scene, sceneIndex)
    applySceneProductionUpdate(sceneId, (current) => {
      if (!current?.segments?.length) return current
      const segments = reorderSegmentsToMatchBeats(reorderedScene, current.segments)
      return segments === current.segments ? current : { ...current, segments }
    })

    try {
      await persistVisionScriptScenes(updatedScenes, 'handleReorderShots')
      toast.success('Shots reordered')
    } catch (error) {
      console.error('[Vision] handleReorderShots - Failed:', error)
      toast.error('Failed to save the new shot order')
    }
  }

  // Scene editor handlers
  const openSceneDirectWithInstruction = (
    sceneIndex: number,
    instruction: string,
    revisionDepth?: RevisionDepth
  ) => {
    setEditingSceneIndex(sceneIndex)
    setSceneEditorInitialInstructions(instruction)
    setSceneEditorInitialRevisionDepth(revisionDepth)
    setIsSceneEditorOpen(true)
  }

  const handleEditScene = (sceneIndex: number) => {
    openSceneDirectWithInstruction(sceneIndex, '')
  }

  // Handler for Apply Recommendations - opens Edit dialog with pre-populated instructions
  const handleEditSceneWithRecommendations = (
    sceneIndex: number,
    recommendations: string[],
    options?: { revisionDepth?: RevisionDepth; recSource?: 'audience' | 'polish' }
  ) => {
    const scene = scriptRef.current?.script?.scenes?.[sceneIndex]
    pendingAppliedRecIdsRef.current = {
      sceneIndex,
      recIds: recIdsMatchingTexts(scene, recommendations, options?.recSource ?? 'all'),
    }
    const formattedInstructions = recommendations
      .map((rec, idx) => `${idx + 1}. ${rec}`)
      .join('\n')
    
    openSceneDirectWithInstruction(sceneIndex, formattedInstructions, options?.revisionDepth)
  }

  const handlePolishScene = async (sceneIndex: number) => {
    const currentScript = scriptRef.current || script
    if (!currentScript?.script?.scenes) return

    const scene = currentScript.script.scenes[sceneIndex]
    if (!scene) {
      throw new Error('Scene not found')
    }

    const slimScene = slimPolishScene(scene) ?? scene
    const response = await fetch('/api/vision/polish-scene/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        projectId,
        sceneIndex,
        scene: slimScene,
        context: {
          previousScene: slimPolishScene(currentScript.script.scenes[sceneIndex - 1]),
          nextScene: slimPolishScene(currentScript.script.scenes[sceneIndex + 1]),
        },
      }),
    })

    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      const message = typeof data.error === 'string' ? data.error : tStudio('polishFailed')
      toast.error(message)
      throw new Error(message)
    }

    scenePolishJob.track(data.jobId, {
      status: data.status || 'queued',
      progress: data.progress ?? 8,
      payload: {
        sceneIndex,
        beatCount: data.beatCount,
        activity: data.activity,
      },
    })
    setRevealPolishSceneIndex(sceneIndex)
    void ensureBrowserNotificationPermission()

    const replaced = Number(data.replacedPreviousCount || 0) > 0
    toast.success(replaced ? tStudio('polishJobRestarted') : tStudio('polishJobStarted'), {
      description: replaced
        ? tStudio('polishJobRestartedDescription')
        : tStudio('polishJobStartedDescription'),
      duration: 8000,
    })
  }

  // Handler for immediate score updates from dialog (without closing it)
  const handleUpdateSceneScores = async (sceneIndex: number, directorScore: number, audienceScore: number, dialogReviews: any) => {
    if (!script) return
    
    const updatedScenes = [...(script.script?.scenes || [])]
    const scene = updatedScenes[sceneIndex]
    
    // Update the scene's scoreAnalysis and dialogReviews
    updatedScenes[sceneIndex] = {
      ...scene,
      scoreAnalysis: {
        ...(scene.scoreAnalysis || {}),
        overallScore: Math.round((directorScore + audienceScore) / 2),
        directorScore,
        audienceScore,
        generatedAt: new Date().toISOString()
      },
      dialogReviews
    }
    
    // Update local state immediately
    setScript({
      ...script,
      script: {
        ...script.script,
        scenes: updatedScenes
      }
    })
    
    // Save to database in background
    try {
      await saveScenesToDatabase(updatedScenes)
      console.log(`[Vision] Updated scores for scene ${sceneIndex + 1}: Director ${directorScore}, Audience ${audienceScore}`)
    } catch (error) {
      console.error('[Vision] Failed to save scene scores:', error)
    }
  }

  const handleApplySceneChanges = async (
    sceneIndex: number,
    revisedScene: any,
    options?: {
      preserveElements?: PreserveElement[]
      revisionDepth?: RevisionDepth
      appliedRecommendationIds?: string[]
      continuationScenes?: any[]
    }
  ) => {
    if (!script) return

    const updatedScenes = [...(script.script?.scenes || [])]
    const originalScene = updatedScenes[sceneIndex]

    const preserveElements = options?.preserveElements ?? []
    const revisionDepth: RevisionDepth | undefined =
      options?.revisionDepth ??
      (revisedScene?.[REVISION_DEPTH_SCENE_KEY] as RevisionDepth | undefined)
    const isDeepRestructure = revisionDepth === 'deep'

    let audioCleanedScene: any
    let allDeletedUrls: string[] = []

    if (isDeepRestructure) {
      const deepResult = applyDeepRestructureAssetClear(
        originalScene,
        revisedScene,
        preserveElements,
        characters
      )
      audioCleanedScene = deepResult.cleanedScene
      allDeletedUrls = deepResult.deletedUrls
    } else {
      const editResult = applySceneEditAudioPolicy(
        originalScene,
        revisedScene,
        preserveElements
      )
      audioCleanedScene = editResult.cleanedScene
      allDeletedUrls = editResult.deletedUrls
    }

    let cleanedScene = applyScenePreservation(originalScene, audioCleanedScene, preserveElements)

    const pending = pendingAppliedRecIdsRef.current
    const pendingIds = [
      ...(pending && pending.sceneIndex === sceneIndex ? pending.recIds : []),
      ...(options?.appliedRecommendationIds || []),
    ]
    if (pending && pending.sceneIndex === sceneIndex) {
      pendingAppliedRecIdsRef.current = null
    }
    
    // Preserve audienceAnalysis from original scene (or fallback to audienceReview) and mark as optimized
    // so progressive analysis knows the scene was edited since last analysis
    const fallbackReviewSceneForSingle = audienceReview?.sceneAnalysis?.find(
      (sa: { sceneNumber?: number }) => sa.sceneNumber === sceneIndex + 1
    )
    const baseAudienceAnalysisForSingle =
      originalScene?.audienceAnalysis ??
      (fallbackReviewSceneForSingle
        ? {
            score: fallbackReviewSceneForSingle.score,
            pacing: fallbackReviewSceneForSingle.pacing,
            tension: fallbackReviewSceneForSingle.tension,
            characterDevelopment: fallbackReviewSceneForSingle.characterDevelopment,
            visualPotential: fallbackReviewSceneForSingle.visualPotential,
            notes: fallbackReviewSceneForSingle.notes,
            recommendations: fallbackReviewSceneForSingle.recommendations || [],
            appliedRecommendationIds: fallbackReviewSceneForSingle.appliedRecommendationIds || [],
            analyzedAt: audienceReview?.generatedAt,
          }
        : undefined)
    if (baseAudienceAnalysisForSingle) {
      const appliedRecommendationIds = mergeAppliedRecommendationIds(
        baseAudienceAnalysisForSingle.appliedRecommendationIds,
        pendingIds
      )
      const recommendations = Array.isArray(baseAudienceAnalysisForSingle.recommendations)
        ? baseAudienceAnalysisForSingle.recommendations.filter(
            (rec: unknown, index: number) => !appliedRecommendationIds.includes(recommendationId(rec, index))
          )
        : baseAudienceAnalysisForSingle.recommendations
      cleanedScene.audienceAnalysis = {
        ...baseAudienceAnalysisForSingle,
        recommendations,
        appliedRecommendationIds,
        optimizedAt: new Date().toISOString()
      }
    }

    if (originalScene?.polishAnalysis) {
      const appliedRecommendationIds = mergeAppliedRecommendationIds(
        originalScene.polishAnalysis.appliedRecommendationIds,
        pendingIds
      )
      const recommendations = Array.isArray(originalScene.polishAnalysis.recommendations)
        ? originalScene.polishAnalysis.recommendations.filter(
            (rec: { id?: string }, index: number) =>
              !appliedRecommendationIds.includes(rec?.id || recommendationId(rec, index))
          )
        : originalScene.polishAnalysis.recommendations
      cleanedScene.polishAnalysis = {
        ...originalScene.polishAnalysis,
        recommendations,
        appliedRecommendationIds,
        optimizedAt: new Date().toISOString()
      }
    }
    
    // Force re-segmentation; for deep Restructure frames are already cleared.
    // For light/moderate, invalidate storyboard frames only for beats whose content changed.
    if (!shouldSkipBeatRederivation(preserveElements)) {
      cleanedScene.segments = undefined
      cleanedScene.shotDirectionNeedsRefresh = true
      if (!isDeepRestructure && getSceneBeats(cleanedScene).length > 0) {
        cleanedScene = invalidateChangedBeatFramesOnScene(cleanedScene, originalScene)
      }
    }

    delete cleanedScene[REVISION_DEPTH_SCENE_KEY]

    const continuationScenes = (options?.continuationScenes ?? []).map((scene) => {
      let part = { ...scene }
      delete part[REVISION_DEPTH_SCENE_KEY]
      delete part.segments
      if (!shouldSkipBeatRederivation(preserveElements)) {
        part.shotDirectionNeedsRefresh = true
      }
      if (!shouldSkipBeatRederivation(preserveElements) && !isDeepRestructure && getSceneBeats(part).length > 0) {
        part = invalidateChangedBeatFramesOnScene(part, originalScene)
      }
      return part
    })

    if (continuationScenes.length > 0) {
      const renumberedScenes = replaceSceneWithSplit(
        updatedScenes,
        sceneIndex,
        cleanedScene,
        continuationScenes
      )
      updatedScenes.splice(0, updatedScenes.length, ...renumberedScenes)
    } else {
      updatedScenes[sceneIndex] = cleanedScene
      const { scenes: syncedScenes, changed } = syncSequentialSceneNumbers(updatedScenes)
      if (changed) {
        updatedScenes.splice(0, updatedScenes.length, ...syncedScenes)
      }
    }

    let nextReviewsForSingle: Record<string, any> | undefined
    let nextAudienceForSingle: any
    if (pendingIds.length > 0 && audienceReview) {
      nextAudienceForSingle = pruneAppliedFromAudienceReview(audienceReview, [
        { sceneIndex, recIds: pendingIds },
      ])
      nextReviewsForSingle = {
        ...(projectRef.current?.metadata?.visionPhase?.reviews || {}),
        audience: nextAudienceForSingle,
      }
    }

    // Cancel any pending background scene-analysis debounce so user's explicit Apply Changes
    // save isn't queued behind a multi-batch background AR persist.
    debouncedSaveSceneAnalysis.cancel()

    // Save to database FIRST
    try {
      const singleEditedSceneId =
        continuationScenes.length === 0 && updatedScenes[sceneIndex]
          ? sceneIdentity(updatedScenes[sceneIndex]) ||
            `scene-${updatedScenes[sceneIndex]?.sceneNumber || sceneIndex + 1}`
          : undefined
      const saveResult = await saveScenesToDatabase(
        updatedScenes,
        undefined,
        nextReviewsForSingle,
        singleEditedSceneId ? { targetSceneIds: [singleEditedSceneId] } : undefined
      )
      const persistedScenes =
        saveResult?.metadata?.visionPhase?.script?.script?.scenes ??
        saveResult?.metadata?.visionPhase?.scenes ??
        updatedScenes
      
      // Delete orphaned audio blobs in background (don't block UI)
      if (allDeletedUrls.length > 0) {
        console.log(`[Vision] Deleting ${allDeletedUrls.length} scene audio blob(s)...`)
        fetch('/api/blobs/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ urls: allDeletedUrls })
        }).then(res => res.json()).then(result => {
          if (result.success) {
            console.log(`[Vision] Deleted ${result.deleted} audio blob(s)`)
          } else {
            console.warn('[Vision] Failed to delete some audio blobs:', result.error)
          }
        }).catch(err => {
          console.warn('[Vision] Error deleting audio blobs:', err)
        })
      }
      
      // Then update local state
      const updatedScript = {
        ...script,
        script: {
          ...script.script,
          scenes: persistedScenes
        }
      }
      setScript(sanitizeScriptDialogueLines(updatedScript))
      
      // CRITICAL: Sync project state so subsequent saves don't overwrite with stale metadata.
      // Without this, handleBackgroundDirectionGeneration (and any save triggered after)
      // would spread project.metadata containing the OLD scenes, reverting the edit.
      const savedVision = saveResult?.metadata?.visionPhase as Record<string, any> | undefined
      updateProjectState({
        script: savedVision?.script ?? updatedScript,
        scenes: persistedScenes,
        ...(typeof savedVision?.scriptUpdatedAt === 'string'
          ? { scriptUpdatedAt: savedVision.scriptUpdatedAt }
          : {}),
        ...(nextReviewsForSingle ? { reviews: nextReviewsForSingle } : {}),
      })

      if (nextAudienceForSingle) {
        setAudienceReview(nextAudienceForSingle)
      }
      
      // Update script edit timestamp to force cache clear in ScreeningRoom
      setScriptEditedAt(Date.now())

      const insertedCount = continuationScenes.length
      const regenerateSceneDir = shouldRegenerateSceneDirection(preserveElements)
      const optimizeShots = !shouldSkipBeatRederivation(preserveElements)
      if (regenerateSceneDir || optimizeShots) {
        void (async () => {
          for (let offset = 0; offset <= insertedCount; offset++) {
            const idx = sceneIndex + offset
            await handleBackgroundDirectionGeneration(idx, persistedScenes[idx], {
              skipSceneDirection: !regenerateSceneDir,
              skipShotOptimization: !optimizeShots,
              forceShotOptimization: true,
            })
          }
        })()
      }

      setIsSceneEditorOpen(false)
      setEditingSceneIndex(null)

      setRecentlyUpdatedSceneIndex(sceneIndex)
      if (recentlyUpdatedSceneClearTimerRef.current) {
        clearTimeout(recentlyUpdatedSceneClearTimerRef.current)
      }
      recentlyUpdatedSceneClearTimerRef.current = setTimeout(() => {
        setRecentlyUpdatedSceneIndex(null)
        recentlyUpdatedSceneClearTimerRef.current = null
      }, 2500)

      await waitForUiPaint(250)

      try {
        const { toast } = require('sonner')
        const insertedNote =
          insertedCount > 0
            ? ` — ${insertedCount} scene${insertedCount === 1 ? '' : 's'} inserted after this one`
            : ''
        if (allDeletedUrls.length > 0) {
          toast.success(`Scene changes applied${insertedNote} — use Update Audio to regenerate invalidated tracks`)
        } else {
          toast.success(`Scene changes applied${insertedNote} — existing audio preserved`)
        }
      } catch {}

      // NOTE: Removed loadProject() call - it was causing race condition
      // where stale data would be reloaded before DB write completed.
      // Local state update above is sufficient since saveScenesToDatabase was awaited.
    } catch (error) {
      console.error('[Vision] Failed to save scene changes:', error)
      try {
        const { toast } = require('sonner')
        toast.error('Failed to save scene changes')
      } catch {}
    }
  }

  const handleBatchApplySceneRevisions = async (
    revisions: Array<{
      sceneIndex: number
      revisedScene: any
      continuationScenes?: any[]
      appliedRecommendationIds: string[]
      preserveElements?: PreserveElementInput[]
    }>
  ): Promise<{ sceneCount: number } | void> => {
    const activeScript = scriptRef.current || script
    if (!activeScript || !Array.isArray(revisions) || revisions.length === 0) return

    const updatedScenes = [...(activeScript.script?.scenes || [])]
    const allDeletedUrls: string[] = []

    // Process in descending sceneIndex order so any continuation scene insertions do not shift earlier indices
    const sortedRevisions = [...revisions].sort((a, b) => b.sceneIndex - a.sceneIndex)

    for (const rev of sortedRevisions) {
      const {
        sceneIndex,
        revisedScene,
        appliedRecommendationIds: recIds = [],
        preserveElements: revPreserveElements = [],
      } = rev
      const originalScene = updatedScenes[sceneIndex]
      if (!originalScene || !revisedScene) continue

      const editResult = applySceneEditAudioPolicy(
        originalScene,
        revisedScene,
        revPreserveElements
      )
      allDeletedUrls.push(...editResult.deletedUrls)

      let cleanedScene = applyScenePreservation(
        originalScene,
        editResult.cleanedScene,
        revPreserveElements
      )

      const fallbackReviewScene = audienceReview?.sceneAnalysis?.find(
        (sa: { sceneNumber?: number }) => sa.sceneNumber === sceneIndex + 1
      )
      const baseAudienceAnalysis =
        originalScene?.audienceAnalysis ??
        (fallbackReviewScene
          ? {
              score: fallbackReviewScene.score,
              pacing: fallbackReviewScene.pacing,
              tension: fallbackReviewScene.tension,
              characterDevelopment: fallbackReviewScene.characterDevelopment,
              visualPotential: fallbackReviewScene.visualPotential,
              notes: fallbackReviewScene.notes,
              recommendations: fallbackReviewScene.recommendations || [],
              appliedRecommendationIds: fallbackReviewScene.appliedRecommendationIds || [],
              analyzedAt: audienceReview?.generatedAt,
            }
          : undefined)

      if (baseAudienceAnalysis) {
        const appliedRecommendationIds = mergeAppliedRecommendationIds(
          baseAudienceAnalysis.appliedRecommendationIds,
          recIds
        )
        const recommendations = Array.isArray(baseAudienceAnalysis.recommendations)
          ? baseAudienceAnalysis.recommendations.filter(
              (rec: unknown, index: number) =>
                !appliedRecommendationIds.includes(recommendationId(rec, index))
            )
          : baseAudienceAnalysis.recommendations
        cleanedScene.audienceAnalysis = {
          ...baseAudienceAnalysis,
          recommendations,
          appliedRecommendationIds,
          optimizedAt: new Date().toISOString(),
        }
      }

      if (originalScene?.polishAnalysis) {
        const appliedRecommendationIds = mergeAppliedRecommendationIds(
          originalScene.polishAnalysis.appliedRecommendationIds,
          recIds
        )
        const recommendations = Array.isArray(originalScene.polishAnalysis.recommendations)
          ? originalScene.polishAnalysis.recommendations.filter(
              (rec: { id?: string }, index: number) =>
                !appliedRecommendationIds.includes(rec?.id || recommendationId(rec, index))
            )
          : originalScene.polishAnalysis.recommendations
        cleanedScene.polishAnalysis = {
          ...originalScene.polishAnalysis,
          recommendations,
          appliedRecommendationIds,
          optimizedAt: new Date().toISOString(),
        }
      }

      cleanedScene.segments = undefined
      // Mark for concurrent single-shot optimization pass after Scene Director revision.
      cleanedScene.shotDirectionNeedsRefresh = true
      if (getSceneBeats(cleanedScene).length > 0) {
        cleanedScene = invalidateChangedBeatFramesOnScene(cleanedScene, originalScene)
      }
      delete cleanedScene[REVISION_DEPTH_SCENE_KEY]

      const continuationScenes = (rev.continuationScenes ?? []).map((scene) => {
        let part = { ...scene }
        delete part[REVISION_DEPTH_SCENE_KEY]
        delete part.segments
        part.shotDirectionNeedsRefresh = true
        if (getSceneBeats(part).length > 0) {
          part = invalidateChangedBeatFramesOnScene(part, originalScene)
        }
        return part
      })

      if (continuationScenes.length > 0) {
        const renumberedScenes = replaceSceneWithSplit(
          updatedScenes,
          sceneIndex,
          cleanedScene,
          continuationScenes
        )
        updatedScenes.splice(0, updatedScenes.length, ...renumberedScenes)
      } else {
        updatedScenes[sceneIndex] = cleanedScene
      }
    }

    const { scenes: syncedBatchScenes, changed: batchRenumbered } =
      syncSequentialSceneNumbers(updatedScenes)
    if (batchRenumbered) {
      updatedScenes.splice(0, updatedScenes.length, ...syncedBatchScenes)
    }

    let nextReviewsForBatch: Record<string, any> | undefined
    let nextAudienceForBatch: any
    if (audienceReview) {
      nextAudienceForBatch = pruneAppliedFromAudienceReview(
        audienceReview,
        revisions.map((r) => ({
          sceneIndex: r.sceneIndex,
          recIds: r.appliedRecommendationIds || [],
        }))
      )
      nextReviewsForBatch = {
        ...(projectRef.current?.metadata?.visionPhase?.reviews || {}),
        audience: nextAudienceForBatch,
      }
    }

    const saveResult = await saveScenesToDatabase(updatedScenes, undefined, nextReviewsForBatch)
    const persistedScenes =
      saveResult?.metadata?.visionPhase?.script?.script?.scenes ??
      saveResult?.metadata?.visionPhase?.scenes ??
      updatedScenes

    if (allDeletedUrls.length > 0) {
      fetch('/api/blobs/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: allDeletedUrls }),
      }).catch(() => {})
    }

    const updatedScript = sanitizeScriptDialogueLines({
      ...activeScript,
      script: {
        ...activeScript.script,
        scenes: persistedScenes,
      },
    })
    scriptRef.current = updatedScript
    setScript(updatedScript)

    const batchSavedVision = saveResult?.metadata?.visionPhase as Record<string, any> | undefined
    updateProjectState({
      script: batchSavedVision?.script ?? updatedScript,
      scenes: persistedScenes,
      ...(typeof batchSavedVision?.scriptUpdatedAt === 'string'
        ? { scriptUpdatedAt: batchSavedVision.scriptUpdatedAt }
        : {}),
      ...(nextReviewsForBatch ? { reviews: nextReviewsForBatch } : {}),
    })

    if (nextAudienceForBatch) {
      setAudienceReview(nextAudienceForBatch)
    }

    setScriptEditedAt(Date.now())

    const revisedSceneIndices = persistedScenes
      .map((s: any, idx: number) => (s?.shotDirectionNeedsRefresh ? idx : -1))
      .filter((idx: number) => idx >= 0)
    if (revisedSceneIndices.length > 0) {
      void (async () => {
        for (const idx of revisedSceneIndices) {
          await handleBackgroundDirectionGeneration(idx, persistedScenes[idx], {
            forceShotOptimization: true,
          })
        }
      })()
    }

    return { sceneCount: persistedScenes.length }
  }

  // Generate music for a scene (used by handleUpdateSceneAudio)
  const generateMusicForScene = async (sceneIndex: number, scene: any) => {
    const music = scene.music
    if (!music) return
    
    const description = typeof music === 'string' ? music : music.description
    const { resolveMusicRequestDuration } = await import('@/lib/audio/lyriaClient')
    const { getSceneBeats } = await import('@/lib/script/beatMigration')
    const duration = resolveMusicRequestDuration({
      beats: getSceneBeats(scene),
      duration: scene.duration,
    })
    
    console.log(`[Update Scene Audio] Generating music for Scene ${sceneIndex + 1}...`)
    
    const { generateMusicTrack } = await import('@/lib/audio/musicClient')
    const data = await generateMusicTrack({
      text: description,
      duration,
      saveToBlob: true,
      projectId,
      sceneId: `scene-${sceneIndex}`,
    })
    const audioUrl = data.url
    
    setScript((prevScript: any) => {
      const updatedScenes = [...(prevScript?.script?.scenes || [])]
      if (updatedScenes[sceneIndex]) {
        updatedScenes[sceneIndex] = {
          ...updatedScenes[sceneIndex],
          musicAudio: audioUrl,
          musicDuration: duration,
          ...(typeof data.duration === 'number' && data.duration > 0
            ? { musicFileDuration: data.duration }
            : {}),
        }
      }
      
      // Save to DB in background
      setTimeout(() => {
        saveScenesToDatabase(updatedScenes).catch(err => {
          console.error('[Update Scene Audio] Failed to save music to database:', err)
        })
      }, 100)
      
      return {
        ...prevScript,
        script: {
          ...prevScript?.script,
          scenes: updatedScenes
        }
      }
    })
    
    console.log(`[Update Scene Audio] Music generated for Scene ${sceneIndex + 1}`)
  }
  
  // Update all scene audio - clears existing audio and regenerates sequentially
  const handleUpdateSceneAudio = async (sceneIndex: number) => {
    if (!script?.script?.scenes?.[sceneIndex]) {
      console.error('[Update Scene Audio] Scene not found')
      return
    }

    // Get the CURRENT scene from state (has all audio references)
    const currentScene = script.script.scenes[sceneIndex]
    audioRegenInProgressRef.current = true

    const runItems: AudioRunItem[] = []
    const reportAudio = (finished: boolean, runError?: string) => {
      handleAudioRunReport({
        sceneIndex,
        sceneLabel: `Scene ${sceneIndex + 1}`,
        items: [...runItems],
        finished,
        ...(runError ? { runError } : {}),
      })
    }
    const addAudioItem = (key: string, label: string, lane: AudioRunItem['lane']) => {
      runItems.push({ key, label, lane, status: 'pending' })
    }
    const markAudioItem = (key: string, status: AudioRunItem['status'], error?: string) => {
      const index = runItems.findIndex((item) => item.key === key)
      if (index >= 0) {
        runItems[index] = { ...runItems[index], status, ...(error ? { error } : {}) }
      }
      reportAudio(false)
    }

    try {
        // First, clear ALL existing audio from the scene
        // This removes all audio URLs from the scene object AND from dialogue items
        const { cleanedScene, deletedUrls } = clearAllSceneAudio(currentScene)
        
        console.log(`[Update Scene Audio] Clearing ${deletedUrls.length} audio reference(s) from Scene ${sceneIndex + 1}`)
        
        // Update state with cleaned scene FIRST to stop any playback attempts
        const updatedScenes = [...script.script.scenes]
        updatedScenes[sceneIndex] = cleanedScene
        
        setScript({
          ...script,
          script: {
            ...script.script,
            scenes: updatedScenes
          }
        })
        
        // Force cache clear in ScreeningRoom
        setScriptEditedAt(Date.now())
        
        // Save cleaned scene to database — do NOT delete blobs until regen completes
        await saveScenesToDatabase(updatedScenes)
        console.log(`[Update Scene Audio] Saved cleaned scene to database`)
        
        // Now build list of audio to generate based on CLEANED scene content
        // Include TTS audio (description, narration, dialogue) and also music/SFX
        const generationTasks: Array<{type: 'description' | 'narration' | 'dialogue' | 'music', character?: string, dialogueIndex?: number, label: string}> = []
        
        // Add description if scene has visual content
        if (cleanedScene.visualDescription || cleanedScene.action || cleanedScene.summary) {
          generationTasks.push({ type: 'description', label: 'description' })
        }
        
        // Add narration if scene has narration text
        if (cleanedScene.narration) {
          generationTasks.push({ type: 'narration', label: 'narration' })
        }
        
        // Add all dialogue lines
        if (cleanedScene.dialogue && cleanedScene.dialogue.length > 0) {
          cleanedScene.dialogue.forEach((d: any, idx: number) => {
            if (d.line && d.character) {
              generationTasks.push({ 
                type: 'dialogue', 
                character: d.character, 
                dialogueIndex: idx,
                label: `dialogue (${d.character})`
              })
            }
          })
        }
        
        // Add music if scene has music description
        const musicDescription = cleanedScene.music 
          ? (typeof cleanedScene.music === 'string' ? cleanedScene.music : cleanedScene.music.description)
          : null
        if (musicDescription) {
          generationTasks.push({ type: 'music', label: 'background music' })
        }
        
        // SFX: use Browse sounds / Upload in the scene card (not regenerated here)

        if (generationTasks.length === 0) {
          toast.info(`No audio content to generate for Scene ${sceneIndex + 1}`)
          return
        }

        for (const task of generationTasks) {
          const key =
            task.type === 'dialogue' ? `dialogue-${task.dialogueIndex}` : task.type
          addAudioItem(key, task.label, task.type === 'music' ? 'music' : 'tts')
        }
        reportAudio(false)
        
        // Generate audio sequentially
        let successCount = 0
        for (let i = 0; i < generationTasks.length; i++) {
          const task = generationTasks[i]
          const key =
            task.type === 'dialogue' ? `dialogue-${task.dialogueIndex}` : task.type
          markAudioItem(key, 'running')
          try {
            if (task.type === 'description' || task.type === 'narration' || task.type === 'dialogue') {
              // Pass cleanedScene directly to avoid stale state issues (language defaults to 'en')
              await handleGenerateSceneAudio(sceneIndex, task.type, task.character, task.dialogueIndex, undefined, cleanedScene)
            } else if (task.type === 'music') {
              await generateMusicForScene(sceneIndex, cleanedScene)
            }
            markAudioItem(key, 'done')
            successCount++
          } catch (error) {
            console.error(`[Update Scene Audio] Failed to generate ${task.label}:`, error)
            markAudioItem(
              key,
              'error',
              error instanceof Error ? error.message : 'Failed'
            )
          }
        }
        
        // Show completion message
        if (successCount === generationTasks.length) {
          toast.success(`All audio regenerated for Scene ${sceneIndex + 1}`)
        } else if (successCount > 0) {
          toast.warning(`Regenerated ${successCount}/${generationTasks.length} audio files for Scene ${sceneIndex + 1}`)
        } else {
          toast.error('Failed to regenerate audio')
        }

        // Delete orphaned blobs only after regen completes (metadata no longer references them)
        if (deletedUrls.length > 0) {
          console.log(`[Update Scene Audio] Deleting ${deletedUrls.length} orphaned audio blob(s)...`)
          fetch('/api/blobs/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ urls: deletedUrls })
          }).then(res => res.json()).then(result => {
            if (result.success) {
              console.log(`[Update Scene Audio] Deleted ${result.deleted} orphaned blob(s)`)
            }
          }).catch(err => {
            console.warn('[Update Scene Audio] Error deleting orphaned blobs:', err)
          })
        }
        
        // NOTE: Removed loadProject() - it was causing race condition where
        // state would be overwritten with stale data before all DB writes completed.
        // Each handleGenerateSceneAudio call updates state with functional updates.
        reportAudio(true)
    } catch (error) {
      console.error('[Update Scene Audio] Error:', error)
      reportAudio(true, error instanceof Error ? error.message : 'Failed to regenerate audio')
    } finally {
      audioRegenInProgressRef.current = false
    }
  }

  /**
   * Apply Express SSE storyboard image updates (beats, dialogue, establishing).
   */
  const applyExpressSceneImage = useCallback(
    (
      sceneIndex: number,
      imageUrl: string,
      params?: {
        dialogueIndex?: number
        beatIndex?: number
        imageTier?: 'draft' | 'final'
        imagePrompt?: string
        gcsPath?: string
        frameRole?: 'start' | 'action-start' | 'end'
        referenceStatus?: 'pass' | 'drift' | 'miss'
        referenceReason?: string | null
      }
    ) => {
      setScript((prev: any) => {
        if (!prev?.script?.scenes?.[sceneIndex]) return prev
        const scenes = [...prev.script.scenes]
        scenes[sceneIndex] = applyExpressStoryboardImageToScene(scenes[sceneIndex], {
          imageUrl,
          beatIndex: params?.beatIndex,
          dialogueIndex: params?.dialogueIndex,
          imageTier: params?.imageTier,
          imagePrompt: params?.imagePrompt,
          imageGcsPath: params?.gcsPath,
          frameRole: params?.frameRole,
          referenceStatus: params?.referenceStatus,
          referenceReason: params?.referenceReason,
        })
        const syncedScenes = syncPromoSharedBeatsToSourceScenes(scenes)
        const next = { ...prev, script: { ...prev.script, scenes: syncedScenes } }
        scriptRef.current = next
        return next
      })
    },
    []
  )

  const applyExpressSceneImageError = useCallback(
    (
      sceneIndex: number,
      error: string,
      params?: { beatIndex?: number; frameRole?: 'start' | 'action-start' | 'end' }
    ) => {
      if (typeof params?.beatIndex !== 'number') return
      setScript((prev: any) => {
        if (!prev?.script?.scenes?.[sceneIndex]) return prev
        const scenes = [...prev.script.scenes]
        scenes[sceneIndex] = applyExpressStoryboardImageErrorToScene(scenes[sceneIndex], {
          error,
          beatIndex: params.beatIndex,
          frameRole: params.frameRole,
        })
        const next = { ...prev, script: { ...prev.script, scenes } }
        scriptRef.current = next
        return next
      })
    },
    []
  )

  /**
   * Run the Storyboard Express pipeline (Direction, then Audio ∥ Image per scene;
   * multiple scenes in parallel per EXPRESS_SCENE_CONCURRENCY). A traffic cop
   * throttles Vertex/TTS lanes on 429 bursts. Streams SSE from /api/vision/express
   * and updates `expressStatus` + `script` in-place per scene.
   */
  const handleExpressGenerate = useCallback(
    async (options: ExpressConfirmOptions) => {
      if (!projectId || !script?.script?.scenes?.length) return
      if (expressRunningRef.current || isExpressRunning) return
      if (!options.dialogueOnly && blockedByMissingReferences()) return

      expressRunningRef.current = true
      expressAbortRef.current?.abort()
      const abortController = new AbortController()
      expressAbortRef.current = abortController

      const sceneCount = script.script.scenes.length
      const initial: ExpressSceneStatusMap = {}
      for (let i = 0; i < sceneCount; i++) {
        initial[i] = { direction: 'pending', audio: 'pending', image: 'pending' }
      }
      setExpressStatus(initial)
      setIsExpressRunning(true)
      setExpressProjectRun({
        visible: true,
        startedAt: Date.now(),
        sceneCount,
        finished: false,
      })

      /** Settle the dock so its close button appears and the tone stops spinning. */
      const finishProjectRun = (summary: {
        cancelled?: boolean
        runError?: string
        successScenes?: number
        failedScenes?: number
        rateLimitedFailures?: number
      }) => {
        setExpressProjectRun((prev) =>
          prev ? { ...prev, ...summary, finished: true } : prev
        )
      }

      const setPhase = (
        sceneIndex: number,
        phase: ExpressPhase,
        next: ExpressPhaseStatus,
        extra?: Partial<ExpressSceneStatus>
      ) => {
        setExpressStatus((prev) => {
          const current: ExpressSceneStatus =
            prev[sceneIndex] ||
            ({ direction: 'pending', audio: 'pending', image: 'pending' } as ExpressSceneStatus)
          const rateLimitedPhases = {
            ...current.rateLimitedPhases,
            ...(extra?.rateLimitedPhases ?? {}),
          }
          if (extra?.rateLimited) {
            rateLimitedPhases[phase] = true
          }
          const rateLimited =
            extra?.rateLimited ??
            current.rateLimited ??
            Object.values(rateLimitedPhases).some(Boolean)
          return {
            ...prev,
            [sceneIndex]: {
              ...current,
              [phase]: next,
              ...extra,
              rateLimited,
              rateLimitedPhases,
            },
          }
        })
      }

      const refreshProjectScript = async () => {
        try {
          const refreshed = await fetch(`/api/projects/${projectId}?_t=${Date.now()}`, {
            cache: 'no-store',
            headers: { 'Cache-Control': 'no-cache' },
          })
          if (refreshed.ok) {
            const data = await refreshed.json()
            const proj = data.project || data
            await rehydrateScriptFromProject(proj, {
              mergeClientScenes: true,
              repairIfRicher: true,
            })
          }
        } catch (refreshErr) {
          console.warn('[Express] Failed to refresh project after persist:', refreshErr)
        }
      }

      try {
        if (!options.dialogueOnly) {
          await Promise.all([
          saveQueueRef.current ?? Promise.resolve(),
          productionPersistDrainPromiseRef.current ?? Promise.resolve(),
        ])
        await syncVisionReferencesForExpress({ includeScript: true })
        }
        if (abortController.signal.aborted) {
          finishProjectRun({ cancelled: true })
          return
        }
        const response = await fetch('/api/vision/express', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: abortController.signal,
          body: JSON.stringify({
            projectId,
            language: options.language || 'en',
            artStyle: options.artStyle || lockedArtStyle || 'photorealistic',
            includeMusic: !!options.includeMusic,
            includeSFX: !!options.includeSFX,
            includeEndFrames: !!options.includeEndFrames,
            missingFramesOnly: !!options.missingFramesOnly,
            framesOnly: !!options.framesOnly,
            regenerate: !!options.regenerate,
            storyboardQuality: options.storyboardQuality ?? 'draft',
            dialogueOnly: !!options.dialogueOnly,
            imageQuality,
            stillGenerationMode: frameGenerationMode,
          }),
        })

        if (!response.ok || !response.body) {
          const errText = await response.text().catch(() => '')
          console.error('[Express] Request failed:', response.status, errText)
          if (reportMissingReferenceImages(response.status, errText)) {
            finishProjectRun({ runError: 'Missing reference images' })
            return
          }
          finishProjectRun({
            runError: `Failed to start: ${response.status} ${errText.slice(0, 120)}`,
          })
          toast.error(`Run All Agents failed: ${response.status} ${errText.slice(0, 120)}`)
          return
        }

        const reader = response.body.getReader()
        const cancelReaderOnAbort = () => {
          void reader.cancel().catch(() => {})
        }
        abortController.signal.addEventListener('abort', cancelReaderOnAbort, { once: true })
        const decoder = new TextDecoder()
        let buffer = ''
        let successScenes = 0
        let failedScenes = 0
        let regulatorToastShown = false
        let rateLimitedFailureCount = 0
        let degradedToastShown = false
        let streamError: string | undefined

        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() || ''
          for (const line of lines) {
            if (!line.startsWith('data: ')) continue
            try {
              const event = JSON.parse(line.slice(6))
              switch (event.type) {
                case 'phase-start':
                  if (
                    event.phase === 'direction' ||
                    event.phase === 'audio' ||
                    event.phase === 'image'
                  ) {
                    setPhase(event.sceneIndex, event.phase, 'running')
                  }
                  break
                case 'phase-done': {
                  const isSceneLevelPhaseDone =
                    event.beatIndex == null && event.dialogueIndex == null
                  const isExpressPhase =
                    event.phase === 'direction' ||
                    event.phase === 'audio' ||
                    event.phase === 'image'
                  if (event.ok) {
                    if (isExpressPhase && isSceneLevelPhaseDone) {
                      setPhase(event.sceneIndex, event.phase, 'done', {
                        ...(event.rateLimited
                          ? { rateLimited: true, rateLimitedPhases: { [event.phase]: true } }
                          : {}),
                      })
                    } else if (isExpressPhase && event.rateLimited) {
                      setPhase(event.sceneIndex, event.phase, 'running', {
                        rateLimited: true,
                        rateLimitedPhases: { [event.phase]: true },
                      })
                    }
                    // A degraded phase still produces frames, so the run looks
                    // clean while the prompts behind it are the deterministic
                    // fallback's. One toast per run, every scene in the log.
                    if (event.degraded) {
                      console.warn(
                        `[Express] Scene ${event.sceneNumber} ${event.phase}: ${event.degraded}`
                      )
                      if (!degradedToastShown) {
                        degradedToastShown = true
                        toast.warning(event.degraded)
                      }
                    }
                    if (event.phase === 'image' && event.imageUrl) {
                      applyExpressSceneImage(event.sceneIndex, event.imageUrl, {
                        dialogueIndex: event.dialogueIndex,
                        beatIndex: event.beatIndex,
                        imageTier:
                          event.imageTier ?? options.storyboardQuality ?? 'draft',
                        imagePrompt: event.imagePrompt ?? undefined,
                        gcsPath: event.gcsPath ?? undefined,
                        frameRole: event.frameRole ?? 'start',
                        referenceStatus: event.referenceStatus,
                        referenceReason: event.referenceReason,
                      })
                      if (typeof event.beatIndex === 'number') {
                        syncExpressBeatImageToProduction(
                          event.sceneIndex,
                          event.beatIndex,
                          event.imageUrl,
                          event.frameRole ?? 'start'
                        )
                      }
                    }
                  } else {
                    const phaseError = event.error || 'phase failed'
                    if (isExpressPhase && isSceneLevelPhaseDone) {
                      setPhase(event.sceneIndex, event.phase, 'error', {
                        error: phaseError,
                        ...(event.rateLimited
                          ? { rateLimited: true, rateLimitedPhases: { [event.phase]: true } }
                          : {}),
                      })
                    } else if (isExpressPhase && event.rateLimited) {
                      setPhase(event.sceneIndex, event.phase, 'running', {
                        rateLimited: true,
                        rateLimitedPhases: { [event.phase]: true },
                      })
                    }
                    if (event.phase === 'image' && event.beatIndex != null) {
                      applyExpressSceneImageError(event.sceneIndex, phaseError, {
                        beatIndex: event.beatIndex,
                        frameRole: event.frameRole ?? 'start',
                      })
                    }
                  }
                  break
                }
                case 'complete':
                  successScenes = event.successScenes ?? 0
                  failedScenes = event.failedScenes ?? 0
                  rateLimitedFailureCount = event.rateLimitedFailures?.length ?? 0
                  break
                case 'preflight-failed':
                  setPhase(event.sceneIndex, 'direction', 'error', {
                    error: event.errors?.join(' ') || 'preflight failed',
                  })
                  toast.error(event.errors?.[0] || 'Run All Agents preflight failed')
                  break
                case 'scene-persisted':
                  await refreshProjectScript()
                  break
                case 'throttle':
                  console.info(
                    `[Express] Throttling ${event.lane} lane (max=${event.max}${event.cooldownMs ? `, cooldown ${event.cooldownMs}ms` : ''})`
                  )
                  break
                case 'regulator':
                  if (event.engaged && !regulatorToastShown) {
                    regulatorToastShown = true
                    toast.info('High demand — slowing generation to improve reliability', {
                      duration: 6000,
                    })
                  }
                  break
                case 'error':
                  console.error('[Express] Stream error:', event.error)
                  {
                    streamError = String(event.error || 'stream error')
                    const streamErrLower = String(event.error || '').toLowerCase()
                    const isQuotaError =
                      streamErrLower.includes('429') ||
                      streamErrLower.includes('resource_exhausted') ||
                      streamErrLower.includes('quota')
                    toast.error(
                      isQuotaError ? VERTEX_QUOTA_EXHAUSTED_USER_MESSAGE : `Run All Agents error: ${event.error}`
                    )
                  }
                  break
                default:
                  break
              }
            } catch (parseErr) {
              console.warn('[Express] Failed to parse SSE event:', parseErr)
            }
          }
        }

        if (abortController.signal.aborted) {
          finishProjectRun({ cancelled: true })
          return
        }

        finishProjectRun({
          ...(streamError ? { runError: streamError } : {}),
          successScenes,
          failedScenes,
          rateLimitedFailures: rateLimitedFailureCount,
        })

        if (failedScenes === 0 && successScenes > 0) {
          toast.success(`Run All Agents complete — ${successScenes} scene${successScenes === 1 ? '' : 's'}`, {
            action: {
              label: 'Share for review',
              onClick: () => {
                window.dispatchEvent(new CustomEvent('production:share-link'))
              },
            },
          })
          if (!options.dialogueOnly) {
            openScreeningRoomFromVisionUi()
          }
        } else if (failedScenes > 0 && successScenes > 0) {
          toast.warning(
            `Run All Agents finished — ${successScenes} ok, ${failedScenes} with errors${
              rateLimitedFailureCount > 0
                ? ` (${rateLimitedFailureCount} rate limited)`
                : ''
            }`,
            {
              action: {
                label: 'Retry failed',
                onClick: () => {
                  void handleExpressGenerate({
                    includeMusic: false,
                    includeSFX: false,
                    regenerate: false,
                    missingFramesOnly: true,
                    framesOnly: true,
                    language: options.language || 'en',
                    artStyle: options.artStyle || lockedArtStyle,
                    storyboardQuality: options.storyboardQuality ?? 'draft',
                  })
                },
              },
            }
          )
        } else if (failedScenes > 0) {
          toast.error(
            `Run All Agents failed for ${failedScenes} scene${failedScenes === 1 ? '' : 's'}${
              rateLimitedFailureCount > 0
                ? ` — ${rateLimitedFailureCount} item${rateLimitedFailureCount === 1 ? '' : 's'} hit rate limits`
                : ''
            }`,
            {
              action: {
                label: 'Retry failed',
                onClick: () => {
                  void handleExpressGenerate({
                    includeMusic: false,
                    includeSFX: false,
                    regenerate: false,
                    missingFramesOnly: true,
                    framesOnly: true,
                    language: options.language || 'en',
                    artStyle: options.artStyle || lockedArtStyle,
                    storyboardQuality: options.storyboardQuality ?? 'draft',
                  })
                },
              },
            }
          )
        } else if (rateLimitedFailureCount > 0) {
          toast.warning(
            `Run All Agents complete with ${rateLimitedFailureCount} rate-limited item${rateLimitedFailureCount === 1 ? '' : 's'}.`,
            {
              action: {
                label: 'Retry failed',
                onClick: () => {
                  void handleExpressGenerate({
                    includeMusic: false,
                    includeSFX: false,
                    regenerate: false,
                    missingFramesOnly: true,
                    framesOnly: true,
                    language: options.language || 'en',
                    artStyle: options.artStyle || lockedArtStyle,
                    storyboardQuality: options.storyboardQuality ?? 'draft',
                  })
                },
              },
            }
          )
        }

        // Reload project to pick up direction/audio mutations the orchestrator
        // wrote atomically at the end. Image URLs were already merged in-flight
        // via applySceneImage, so this rehydrates everything else without a
        // browser-level reload.
        try {
          const refreshed = await fetch(`/api/projects/${projectId}?_t=${Date.now()}`, {
            cache: 'no-store',
            headers: { 'Cache-Control': 'no-cache' },
          })
          if (refreshed.ok) {
            const data = await refreshed.json()
            const proj = data.project || data
            await rehydrateScriptFromProject(proj, {
              mergeClientScenes: true,
              repairIfRicher: true,
            })
          }
        } catch (refreshErr) {
          console.warn('[Express] Failed to refresh project after run:', refreshErr)
        }
      } catch (err: any) {
        const aborted =
          abortController.signal.aborted ||
          err?.name === 'AbortError' ||
          err?.code === 'ABORT_ERR'
        if (aborted) {
          finishProjectRun({ cancelled: true })
          return
        }
        console.error('[Express] Unexpected error:', err)
        finishProjectRun({ runError: err?.message || String(err) })
        toast.error(`Run All Agents error: ${err?.message || String(err)}`)
      } finally {
        expressRunningRef.current = false
        if (expressAbortRef.current === abortController) {
          expressAbortRef.current = null
        }
        setIsExpressRunning(false)
      }
    },
    [projectId, script, isExpressRunning, blockedByMissingReferences, reportMissingReferenceImages, openScreeningRoomFromVisionUi, imageQuality, rehydrateScriptFromProject, applyExpressSceneImage, syncExpressBeatImageToProduction]
  )

  /**
   * The one path that adds a language. The Screening Room, the Production
   * Streams manager and the mixer's language picker all come through here, so
   * a new language always gets the same dialogue run plus the same caption and
   * mixer-text backfills.
   */
  const handleGenerateLanguageStream = useCallback(
    async (language: string) => {
      setIsGeneratingAudio(true)
      try {
        await handleExpressGenerate({
          includeMusic: false,
          includeSFX: false,
          regenerate: true,
          language,
          dialogueOnly: true,
          storyboardQuality: 'draft',
        })
      } finally {
        setIsGeneratingAudio(false)
      }

      const scenes = scriptRef.current?.script?.scenes ?? script?.script?.scenes
      const latestTranslations =
        (projectRef.current?.metadata?.visionPhase?.translations as typeof storedTranslations | undefined) ??
        storedTranslations
      if (!scenes?.length || !handleSaveTranslations) return

      try {
        const count = await backfillBeatCaptionsForLanguage({
          language,
          scenes,
          storedTranslations: latestTranslations,
          onSaveTranslations: handleSaveTranslations,
        })
        if (count > 0) {
          toast.success(
            `Caption translations updated for ${getLanguageName(language)} (${count} shot${count === 1 ? '' : 's'})`
          )
        }
      } catch (err) {
        console.warn('[Streams] Shot caption backfill failed:', err)
        toast.error(`Failed to translate captions for ${getLanguageName(language)}`)
      }

      try {
        let mixerTextCount = 0
        const latestProduction = sceneProductionStateRef.current ?? sceneProductionState
        for (const [sceneId, productionData] of Object.entries(latestProduction)) {
          if (!productionData) continue
          const { productionData: updated, count } = await backfillMixerTextForScene(
            language,
            productionData
          )
          if (count > 0) {
            mixerTextCount += count
            applySceneProductionUpdate(sceneId, () => updated)
          }
        }
        if (mixerTextCount > 0) {
          toast.success(
            `Mixer text translations updated for ${getLanguageName(language)} (${mixerTextCount} item${mixerTextCount === 1 ? '' : 's'})`
          )
        }
      } catch (err) {
        console.warn('[Streams] Mixer text backfill failed:', err)
        toast.error(`Failed to translate mixer text for ${getLanguageName(language)}`)
      }
    },
    [
      handleExpressGenerate,
      script?.script?.scenes,
      storedTranslations,
      handleSaveTranslations,
      sceneProductionState,
      applySceneProductionUpdate,
    ]
  )

  const [multilanguageAgentOpen, setMultilanguageAgentOpen] = useState(false)
  const [multilanguageAgentRunning, setMultilanguageAgentRunning] = useState(false)

  const handleRunMultilanguageAgent = useCallback(
    async (options: MultilanguageAgentOptions) => {
      const activeProjectId = projectRef.current?.id || project?.id || projectId
      if (!activeProjectId || multilanguageAgentRunning) return

      setMultilanguageAgentRunning(true)
      try {
        const result = await runMultilanguageAgent({
          projectId: activeProjectId,
          options,
          callbacks: {
            getLatestScenes: () =>
              scriptRef.current?.script?.scenes ??
              scriptRef.current?.scenes ??
              script?.script?.scenes ??
              [],
            getLatestStreams: () => getProjectStreams(projectRef.current?.metadata),
            ensureDraftStreams: async (targetLanguages) => {
              const current = getProjectStreams(projectRef.current?.metadata)
              const existingSet = new Set(current.map((s) => s.language))
              const missingDrafts = targetLanguages
                .filter((lang) => lang !== 'en' && !existingSet.has(lang))
                .map((lang) => buildDraftStream(lang))
              if (missingDrafts.length > 0) {
                await handleSaveProjectStreams([...current, ...missingDrafts])
              }
            },
            executeLanguageAudioPass: async ({
              language,
              regenerate,
              sceneIndices,
              concurrencyProfile,
              signal,
              onSceneProgress,
            }) => {
              const response = await fetch('/api/vision/express', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal,
                body: JSON.stringify({
                  projectId: activeProjectId,
                  language,
                  artStyle: lockedArtStyle || 'photorealistic',
                  includeMusic: false,
                  includeSFX: false,
                  dialogueOnly: true,
                  regenerate,
                  storyboardQuality: 'draft',
                  ...(Array.isArray(sceneIndices) && sceneIndices.length > 0
                    ? { sceneIndices }
                    : {}),
                  ...(concurrencyProfile === 'safe' ? { concurrencyOverride: 1 } : {}),
                }),
              })

              if (!response.ok || !response.body) {
                const errText = await response.text().catch(() => '')
                throw new Error(
                  `Failed to start ${getLanguageName(language)} audio (${response.status}): ${errText.slice(0, 120)}`
                )
              }

              const reader = response.body.getReader()
              const cancelOnAbort = () => {
                void reader.cancel().catch(() => {})
              }
              signal.addEventListener('abort', cancelOnAbort, { once: true })
              const decoder = new TextDecoder()
              let buffer = ''
              let totalScenes =
                (scriptRef.current?.script?.scenes ?? script?.script?.scenes ?? []).length || 1
              let completedScenes = 0
              let succeededScenes = 0
              let failedScenes = 0
              let firstSceneFailure: string | undefined
              let streamError: string | undefined

              try {
                while (true) {
                  const { done, value } = await reader.read()
                  if (done) break
                  buffer += decoder.decode(value, { stream: true })
                  const lines = buffer.split('\n')
                  buffer = lines.pop() || ''
                  for (const line of lines) {
                    if (!line.startsWith('data: ')) continue
                    try {
                      const event = JSON.parse(line.slice(6))
                      if (event.type === 'start' && typeof event.sceneCount === 'number') {
                        totalScenes = Math.max(1, event.sceneCount)
                      } else if (event.type === 'phase-done') {
                        if (event.phase === 'audio' && event.ok === false && !firstSceneFailure && event.error) {
                          firstSceneFailure = String(event.error)
                        }
                      } else if (event.type === 'scene-done') {
                        completedScenes += 1
                        if (event.ok === false) {
                          failedScenes += 1
                          if (!firstSceneFailure && event.error) {
                            firstSceneFailure = String(event.error)
                          }
                        } else {
                          succeededScenes += 1
                        }
                        onSceneProgress?.(completedScenes, totalScenes)
                      } else if (event.type === 'complete') {
                        if (typeof event.successScenes === 'number') {
                          succeededScenes = event.successScenes
                        }
                        if (typeof event.failedScenes === 'number') {
                          failedScenes = event.failedScenes
                        }
                      } else if (event.type === 'error') {
                        streamError = String(event.error || 'Language audio stream error')
                      }
                    } catch {
                      // Ignore malformed SSE lines
                    }
                  }
                }
              } finally {
                signal.removeEventListener('abort', cancelOnAbort)
              }

              if (signal.aborted) {
                throw new Error('Cancelled')
              }
              if (streamError) {
                throw new Error(streamError)
              }
              if (failedScenes > 0 && succeededScenes === 0) {
                throw new Error(
                  firstSceneFailure || `Audio generation failed for ${getLanguageName(language)}`
                )
              }

              const refreshed = await fetch(`/api/projects/${activeProjectId}?_t=${Date.now()}`, {
                cache: 'no-store',
                headers: { 'Cache-Control': 'no-cache' },
              })
              if (refreshed.ok) {
                const data = await refreshed.json()
                const proj = data.project || data
                await rehydrateScriptFromProject(proj, {
                  mergeClientScenes: true,
                  repairIfRicher: true,
                })
              }
            },
            postProcessLanguage: async ({
              language,
              includeCaptionsAndLabels,
              includePromoNarration,
            }) => {
              const latestScenes =
                scriptRef.current?.script?.scenes ?? script?.script?.scenes ?? []
              if (includeCaptionsAndLabels && latestScenes.length > 0) {
                const latestTranslations =
                  (projectRef.current?.metadata?.visionPhase?.translations as
                    | typeof storedTranslations
                    | undefined) ?? storedTranslations
                if (handleSaveTranslations) {
                  await backfillBeatCaptionsForLanguage({
                    language,
                    scenes: latestScenes,
                    storedTranslations: latestTranslations,
                    onSaveTranslations: handleSaveTranslations,
                  }).catch((err) =>
                    console.warn('[MultiLangAgent] Caption backfill warning:', err)
                  )
                }

                const latestProd = sceneProductionStateRef.current ?? sceneProductionState
                for (const [sceneId, productionData] of Object.entries(latestProd)) {
                  if (!productionData) continue
                  const { productionData: updated, count } = await backfillMixerTextForScene(
                    language,
                    productionData
                  ).catch(() => ({ productionData, count: 0 }))
                  if (count > 0) {
                    applySceneProductionUpdate(sceneId, () => updated)
                  }
                }
              }

              if (includePromoNarration && latestScenes.length > 0) {
                const promos = findPromoScenes(latestScenes)
                for (const promo of promos) {
                  await fetch('/api/publish/promo/scene', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      projectId: activeProjectId,
                      action: 'narration',
                      promoId: promo.promoId,
                      language,
                      targetLanguages: [language],
                    }),
                  }).catch((err) =>
                    console.warn('[MultiLangAgent] Promo narration sync warning:', err)
                  )
                }
              }
            },
            onOpenStreams: () => setProductionViewWithUrl('streams'),
            onOpenScreeningRoom: () => setProductionViewWithUrl('screening'),
          },
        })

        const readyCount = result.succeededLanguages.length + result.skippedLanguages.length
        if (result.cancelled) {
          toast.info(`Multi-Language Agent stopped (${readyCount} completed)`)
        } else if (result.failedLanguages.length > 0) {
          toast.warning(
            `Multi-Language Agent finished: ${readyCount} ready, ${result.failedLanguages.length} failed`
          )
        } else if (readyCount > 0) {
          toast.success(
            options.mode === 'full_motion_dub' || options.mode === 'full_motion_clips'
              ? `Dialogue audio ready for ${readyCount} language${readyCount === 1 ? '' : 's'} — open Production Streams to dub or generate clips`
              : `Multi-Language Agent complete — ${readyCount} language${readyCount === 1 ? '' : 's'} ready for Pre-Vis & Screening`
          )
        }
      } finally {
        setMultilanguageAgentRunning(false)
      }
    },
    [
      project?.id,
      projectId,
      multilanguageAgentRunning,
      script?.script?.scenes,
      handleSaveProjectStreams,
      lockedArtStyle,
      rehydrateScriptFromProject,
      storedTranslations,
      handleSaveTranslations,
      sceneProductionState,
      applySceneProductionUpdate,
      setProductionViewWithUrl,
    ]
  )

  const handleSyncPreVisToScript = useCallback(
    async (sceneIndex: number) => {
      const scenes = script?.script?.scenes
      if (!scenes?.[sceneIndex]) return

      /**
       * Prompts drifting is not the script drifting. A full sync clears frames,
       * cleans up audio and drops the scene's Director's Console segments —
       * right when the prose moved, wrong when all that happened is that the
       * composer moved on from the wording a beat is carrying.
       */
      const promptsOnly = !isPreVisStale(scenes[sceneIndex])

      const { scene: synced, promptsUpdated } = promptsOnly
        ? refreshSceneBeatStillPrompts(scenes[sceneIndex], {
            sceneNumber: sceneIndex + 1,
            artStyle: lockedArtStyle,
            lookbook: projectLookbook,
          })
        : syncPreVisToScript(scenes[sceneIndex], {
            sceneNumber: sceneIndex + 1,
            totalScenes: scenes.length,
            filmTitle: project?.title,
            artStyle: lockedArtStyle,
            lookbook: projectLookbook,
          })

      if (promptsOnly && promptsUpdated === 0) {
        toast.info('Frame prompts are already up to date')
        return
      }

      const updatedScenes = [...scenes]
      updatedScenes[sceneIndex] = synced

      setScript({
        ...script,
        script: { ...script.script, scenes: updatedScenes },
      })
      setScriptEditedAt(Date.now())

      const saved = await persistVisionScriptScenes(updatedScenes, 'handleSyncPreVisToScript')
      if (!saved) {
        toast.error('Failed to save pre-vis sync')
        return
      }

      toast.success(
        promptsOnly
          ? `Updated ${promptsUpdated} frame prompt${promptsUpdated === 1 ? '' : 's'}. Existing frames are kept — re-render the ones you want.`
          : `Updated ${promptsUpdated} frame prompt${promptsUpdated === 1 ? '' : 's'}. Run agents to regenerate images and audio.`
      )
    },
    [script, project?.title, lockedArtStyle, projectLookbook, persistVisionScriptScenes]
  )

  /**
   * Recompose every scene's stale frame prompts in one pass.
   *
   * Refreshing a 26-scene script one Update Frames button at a time is not a
   * thing anyone will finish, and the per-scene control only appears on scenes
   * whose card is open. Prompts only — frames, audio and segments are left
   * alone, same as the per-scene prompts-only path.
   */
  const refreshAllStalePrompts = useCallback(
    async (options?: { silent?: boolean }): Promise<number> => {
      const activeScript = scriptRef.current || script
      const scenes = activeScript?.script?.scenes
      if (!Array.isArray(scenes) || scenes.length === 0) return 0

      let promptsUpdated = 0
      let scenesTouched = 0
      const updatedScenes = scenes.map((scene: any, index: number) => {
        const result = refreshSceneBeatStillPrompts(scene, {
          sceneNumber: index + 1,
          artStyle: lockedArtStyle,
          lookbook: projectLookbook,
        })
        if (result.promptsUpdated > 0) {
          promptsUpdated += result.promptsUpdated
          scenesTouched++
          return result.scene
        }
        return scene
      })

      if (promptsUpdated === 0) {
        if (!options?.silent) toast.info('Frame prompts are already up to date')
        return 0
      }

      setScript((prev: any) =>
        prev?.script
          ? { ...prev, script: { ...prev.script, scenes: updatedScenes } }
          : prev
      )
      setScriptEditedAt(Date.now())

      const saved = await persistVisionScriptScenes(
        updatedScenes,
        'refreshAllStalePrompts',
        { preserveScriptUpdatedAt: true }
      )
      if (!saved) {
        if (!options?.silent) toast.error('Failed to save refreshed frame prompts')
        return 0
      }

      if (!options?.silent) {
        toast.success(
          `Refreshed ${promptsUpdated} frame prompt${promptsUpdated === 1 ? '' : 's'} across ${scenesTouched} scene${scenesTouched === 1 ? '' : 's'}. Existing frames are kept.`
        )
      } else {
        console.log(
          `[PromptRefresh] Recomposed ${promptsUpdated} stale frame prompt(s) across ${scenesTouched} scene(s) on load`
        )
      }
      return promptsUpdated
    },
    [script, lockedArtStyle, projectLookbook, persistVisionScriptScenes]
  )

  /**
   * Recompose stale prompts once per project, on load.
   *
   * The version bump that invalidated every stored prompt key had no migration:
   * beats started reporting "Prompt changed" and waited for someone to press a
   * per-scene button. Nothing else recomposes them, so a project opened and
   * never touched stays that way, and the Frame Agent renders the scenes it was
   * asked for from whatever wording each beat happens to hold.
   *
   * One shot per project id — this writes to the database, so it must not run
   * again on every rehydrate — and never while an agent run is mid-flight,
   * whose own writes it would race.
   */
  const autoPromptRefreshForProject = useRef<string | null>(null)
  useEffect(() => {
    if (!projectId || !initialLoadComplete) return
    if (autoPromptRefreshForProject.current === projectId) return
    if (isExpressRunning || isUpdatingAllDirections) return

    const scenes = script?.script?.scenes
    if (!Array.isArray(scenes) || scenes.length === 0) return
    if (!scenes.some((scene: any) => sceneHasStalePromptKeys(scene))) return

    // Defer silent load-time prompt refreshes briefly and wait for initial save/derive
    // chains so background prompt syncing never competes with load-time DB traffic.
    let cancelled = false
    const timer = setTimeout(() => {
      if (cancelled || autoPromptRefreshForProject.current === projectId) return
      autoPromptRefreshForProject.current = projectId
      void Promise.all([
        saveQueueRef.current.catch(() => null),
        backfillDeriveChainRef.current.catch(() => null),
      ]).then(() => {
        if (!cancelled) return refreshAllStalePrompts({ silent: true })
      })
    }, 4000)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [
    projectId,
    initialLoadComplete,
    isExpressRunning,
    isUpdatingAllDirections,
    script,
    refreshAllStalePrompts,
  ])

  /**
   * Per-scene Scene Express (mode=scene): fail-fast preflight, parallel audio+images,
   * per-scene checkpoint persist. Target <60s for a typical scene.
   */
  const handleExpressSceneGenerate = useCallback(
    async (
      sceneIndex: number,
      language: string,
      options?: import('@/components/vision/ExpressSceneConfirmDialog').ExpressSceneConfirmOptions & {
        concurrencyOverride?: number
        failFastOnRateLimit?: boolean
        /** When true (Production Agent multi-scene run), avoid popping up the single-scene overlay */
        silentOverlay?: boolean
      }
    ): Promise<
      | {
          count: number
          rateLimitedFailures: Array<{
            sceneIndex: number
            frameKey?: string
            beatIndex?: number
            frameRole?: 'start' | 'action-start' | 'end'
            message?: string
            error?: string
            retryAfterSec?: number
          }>
          failedItems: Array<{ key: string; message: string }>
        }
      | undefined
    > => {
      const liveScenes = scriptRef.current?.script?.scenes ?? script?.script?.scenes
      if (!projectId || !liveScenes?.[sceneIndex]) {
        return {
          count: 0,
          rateLimitedFailures: [],
          failedItems: [{ key: 'scene-all', message: 'Scene not loaded yet' }],
        }
      }
      if (expressRunningRef.current || isExpressRunning) {
        return {
          count: 0,
          rateLimitedFailures: [],
          failedItems: [{ key: 'scene-all', message: 'Another Stills run is already in progress' }],
        }
      }

      expressRunningRef.current = true
      expressAbortRef.current?.abort()
      const abortController = new AbortController()
      expressAbortRef.current = abortController

      const rawSceneRecord = liveScenes[sceneIndex] as Record<string, unknown>
      const sceneRecord = isPromoCinematicScene(rawSceneRecord)
        ? hydratePromoSceneWithSharedShots(
            rawSceneRecord,
            liveScenes,
            sceneProductionState,
            { artStyleId: lockedArtStyle }
          ).scene
        : rawSceneRecord
      const sceneNumber = sceneIndex + 1
      const imageTier: 'draft' | 'final' = options?.quality === 'final' ? 'final' : 'draft'
      const generationMode: StillGenerationMode = options?.generationMode ?? frameGenerationMode

      const isOverlayPhase = (phase: string): phase is ExpressOverlayPhase =>
        phase === 'direction' ||
        phase === 'audio' ||
        phase === 'image-plan' ||
        phase === 'still-direct' ||
        phase === 'image'

      const mapToExpressPhase = (phase: string): ExpressPhase | null => {
        if (phase === 'direction' || phase === 'audio' || phase === 'image') return phase
        return null
      }

      const updateOverlayPhase = (phase: ExpressOverlayPhase, status: ExpressPhaseStatus) => {
        setExpressBeatFrameOverlay((prev) =>
          prev ? { ...prev, phases: { ...prev.phases, [phase]: status } } : prev
        )
      }

      const updateOverlayBeatFrame = (
        beatIndex: number,
        frameRole: 'start' | 'action-start' | 'end',
        status: ExpressBeatFrameStatus,
        error?: string
      ) => {
        const currentScene = (scriptRef.current?.script?.scenes?.[sceneIndex] ??
          sceneRecord) as Record<string, unknown>
        const key = slotKeyFromBeat(currentScene, beatIndex, frameRole)
        setExpressBeatFrameOverlay((prev) =>
          prev
            ? {
                ...prev,
                items: updateBeatFrameItemStatus(prev.items, key, status, error, {
                  beatIndex,
                  frameRole,
                }),
              }
            : prev
        )
      }

      const finishBeatFrameOverlay = (opts?: {
        preflightError?: string
        cancelled?: boolean
        incompleteError?: string
      }) => {
        setExpressBeatFrameOverlay((prev) => {
          if (!prev) return prev
          const settledItems = opts?.cancelled
            ? prev.items.map((item) =>
                item.status === 'done'
                  ? item
                  : { ...item, status: 'error' as const, error: 'Cancelled' }
              )
            : opts?.preflightError
              ? prev.items
              : prev.items.map((item) =>
                  item.status === 'pending' || item.status === 'running'
                    ? {
                        ...item,
                        status: 'error' as const,
                        error:
                          opts?.incompleteError ||
                          item.error ||
                          'Did not complete — use Retry failed',
                      }
                    : item
                )
          return {
            ...prev,
            finished: true,
            ...(opts?.preflightError ? { preflightError: opts.preflightError } : {}),
            ...(opts?.cancelled ? { cancelled: true } : {}),
            items: settledItems,
          }
        })
      }

      setExpressStatus({
        [sceneIndex]: { direction: 'pending', audio: 'pending', image: 'pending' },
      })
      setIsExpressRunning(true)
      const rawOverlayItems = buildExpressBeatFrameItems(sceneRecord, {
        selectedFrameKeys: options?.selectedFrameKeys,
        includeEndFrames: options?.includeEndFrames,
        // Mirrors the request below, or the overlay would list a different
        // set of frames than the run actually draws.
        scope: options?.scope,
        storyboardQuality: imageTier,
      })
      const overlayItems = isPromoCinematicScene(sceneRecord)
        ? rawOverlayItems
        : (() => {
            const sceneBeats = getSceneBeats(sceneRecord)
            const allScenes = script.script.scenes || []
            return rawOverlayItems.map((item) => {
              const beat = sceneBeats[item.beatIndex]
              if (!beat?.beatId) return item
              for (const candidate of allScenes) {
                if (!isPromoCinematicScene(candidate)) continue
                const promoBeats = getSceneBeats(candidate as Record<string, unknown>) as PromoSceneBeat[]
                const pIdx = promoBeats.findIndex(
                  (pb) => pb.sourceSceneIndex === sceneIndex && pb.sourceBeatId === beat.beatId
                )
                if (pIdx >= 0) {
                  return {
                    ...item,
                    label: `${item.label} (Promo Shot ${pIdx + 1})`,
                  }
                }
              }
              return item
            })
          })()

      if (!options?.silentOverlay) {
        setExpressBeatFrameOverlay({
          visible: true,
          sceneIndex,
          sceneNumber,
          language: language || 'en',
          items: overlayItems,
          phases: {
            references: 'pending',
            direction: 'pending',
            audio: 'pending',
            'image-plan': 'pending',
            'still-direct': 'pending',
            image: 'pending',
          },
          startedAt: Date.now(),
          finished: false,
          quality: imageTier,
          generationMode,
        })
      }

      const setPhase = (
        idx: number,
        phase: ExpressPhase,
        next: ExpressPhaseStatus,
        extra?: Partial<ExpressSceneStatus>
      ) => {
        setExpressStatus((prev) => {
          const current: ExpressSceneStatus =
            prev[idx] ||
            ({ direction: 'pending', audio: 'pending', image: 'pending' } as ExpressSceneStatus)
          const rateLimitedPhases = {
            ...current.rateLimitedPhases,
            ...(extra?.rateLimitedPhases ?? {}),
          }
          if (extra?.rateLimited) {
            rateLimitedPhases[phase] = true
          }
          const rateLimited =
            extra?.rateLimited ??
            current.rateLimited ??
            Object.values(rateLimitedPhases).some(Boolean)
          return {
            ...prev,
            [idx]: {
              ...current,
              [phase]: next,
              ...extra,
              rateLimited,
              rateLimitedPhases,
            },
          }
        })
      }

      const refreshSceneDirectionForReferences = async (
        index: number,
        scene: Record<string, unknown>
      ): Promise<Record<string, unknown> | null> => {
        const directionResponse = await fetch('/api/scene/generate-direction', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: abortController.signal,
          body: JSON.stringify({
            projectId,
            sceneIndex: index,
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
        if (!directionResponse.ok || !data?.success || !data?.sceneDirection) return null
        const nextScene = ensureSceneBeats({
          ...scene,
          sceneDirection: {
            ...data.sceneDirection,
            basedOnContentHash: generateSceneContentHash(scene),
          },
        } as Record<string, unknown>) as Record<string, unknown>
        setScript((currentScript: any) => {
          if (!currentScript?.script?.scenes) return currentScript
          const updatedScenes = [...currentScript.script.scenes]
          updatedScenes[index] = nextScene
          const updatedScript = {
            ...currentScript,
            script: { ...currentScript.script, scenes: updatedScenes },
          }
          scriptRef.current = updatedScript
          return updatedScript
        })
        const current = scriptRef.current
        if (current?.script?.scenes && current.script.scenes[index] !== nextScene) {
          const updatedScenes = [...current.script.scenes]
          updatedScenes[index] = nextScene
          scriptRef.current = {
            ...current,
            script: { ...current.script, scenes: updatedScenes },
          }
        }
        return nextScene
      }

      const refreshProjectScript = async () => {
        try {
          const refreshed = await fetch(`/api/projects/${projectId}?_t=${Date.now()}`, {
            cache: 'no-store',
            headers: { 'Cache-Control': 'no-cache' },
          })
          if (refreshed.ok) {
            const data = await refreshed.json()
            const proj = data.project || data
            await rehydrateScriptFromProject(proj, {
              mergeClientScenes: true,
              repairIfRicher: true,
            })
          }
        } catch (refreshErr) {
          console.warn('[Scene Express] Failed to refresh project:', refreshErr)
        }
      }

      try {
        /**
         * Just-in-time references, after the scene script is finalized.
         * An outline is skipped. A written scene whose direction is missing
         * or stale is directed first, then its stills are drawn, then frames.
         */
        let sceneForRefs = (scriptRef.current?.script?.scenes?.[sceneIndex] ??
          sceneRecord) as Record<string, unknown>
        if (isSceneOutline(sceneForRefs) || !sceneHasScreenplayBody(sceneForRefs)) {
          const missingWhileDraft = selectUndrawnExpressableRequirements(
            resolveSceneRequiredReferences({
              scene: sceneForRefs,
              sceneIndex,
              characters,
              locationReferences,
              objectReferences,
              overrides:
                (sceneForRefs.referenceOverrides as SceneReferenceOverrides | undefined) ?? null,
            })
          )
          if (missingWhileDraft.length > 0) {
            updateOverlayPhase('references', 'error')
            finishBeatFrameOverlay({
              preflightError: 'Finish this scene’s script before drawing references.',
            })
            return
          }
          updateOverlayPhase('references', 'done')
        } else if (
          !isSceneScriptReadyForReferences(sceneForRefs) &&
          !(
            Boolean(sceneForRefs.sceneDirection && typeof sceneForRefs.sceneDirection === 'object') &&
            (options?.scope === 'selected' ||
              options?.scope === 'missing' ||
              Boolean(options?.selectedFrameKeys?.length))
          )
        ) {
          updateOverlayPhase('direction', 'running')
          setPhase(sceneIndex, 'direction', 'running')
          const refreshed = await refreshSceneDirectionForReferences(sceneIndex, sceneForRefs)
          if (abortController.signal.aborted) {
            finishBeatFrameOverlay({ cancelled: true })
            return
          }
          if (!refreshed || !isSceneScriptReadyForReferences(refreshed)) {
            updateOverlayPhase('direction', 'error')
            finishBeatFrameOverlay({
              preflightError:
                'Scene direction has to match the script before references are drawn.',
            })
            return
          }
          sceneForRefs = refreshed
          setExpressBeatFrameOverlay((prev) =>
            prev
              ? {
                  ...prev,
                  items: buildExpressBeatFrameItems(refreshed, {
                    selectedFrameKeys: options?.selectedFrameKeys,
                    includeEndFrames: options?.includeEndFrames,
                    scope: options?.scope,
                    storyboardQuality: imageTier,
                  }),
                }
              : prev
          )
          updateOverlayPhase('direction', 'done')
          setPhase(sceneIndex, 'direction', 'done')
        }

        const missingReferences =
          isSceneOutline(sceneForRefs) || !sceneHasScreenplayBody(sceneForRefs)
            ? []
            : selectUndrawnExpressableRequirements(
                resolveSceneRequiredReferences({
                  scene: sceneForRefs,
                  sceneIndex,
                  characters,
                  locationReferences,
                  objectReferences,
                  overrides:
                    (sceneForRefs.referenceOverrides as SceneReferenceOverrides | undefined) ??
                    null,
                })
              )

        if (missingReferences.length === 0) {
          updateOverlayPhase('references', 'done')
        } else {
          updateOverlayPhase('references', 'running')
          const started = await handleExpressSceneReferences(sceneIndex)

          if (started.outcome === 'script-not-ready') {
            updateOverlayPhase('references', 'error')
            finishBeatFrameOverlay({
              preflightError: 'Finish this scene’s script before drawing references.',
            })
            return
          }

          if (started.outcome === 'error') {
            updateOverlayPhase('references', 'error')
            finishBeatFrameOverlay({
              preflightError: `Could not draw this scene's references: ${started.error}`,
            })
            return
          }

          if (started.outcome === 'started' || started.outcome === 'already-running') {
            // The images land in `project.metadata`, which
            // `/api/vision/express` re-reads server-side, so the frame run
            // cannot start until the job settles.
            const settled = await referenceExpressJob.waitUntilSettled()
            if (abortController.signal.aborted) {
              finishBeatFrameOverlay({ cancelled: true })
              return
            }
            if (settled && settled.status !== 'completed') {
              updateOverlayPhase('references', 'error')
              finishBeatFrameOverlay({
                preflightError:
                  settled.status === 'cancelled'
                    ? 'Reference generation was cancelled, so no frames were drawn.'
                    : `Reference generation failed: ${settled.error || 'unknown error'}`,
              })
              return
            }
          }

          // Whether the batch ran or the server said there was nothing left to
          // draw, this client's reference state is behind — and the sync below
          // writes that state back. Pull the images in first, or the sync
          // overwrites them with the blanks we still hold.
          await refreshReferencesFromServer()
          updateOverlayPhase('references', 'done')
        }

        await Promise.all([
          saveQueueRef.current ?? Promise.resolve(),
          productionPersistDrainPromiseRef.current ?? Promise.resolve(),
        ])
        await syncVisionReferencesForExpress({ includeScript: true })
        if (abortController.signal.aborted) {
          finishBeatFrameOverlay({ cancelled: true })
          return
        }
        const response = await fetch('/api/vision/express', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: abortController.signal,
          body: JSON.stringify({
            projectId,
            mode: 'scene',
            sceneIndices: [sceneIndex],
            language: language || 'en',
            artStyle: lockedArtStyle || 'photorealistic',
            includeMusic: false,
            includeSFX: false,
            includeEndFrames: !!options?.includeEndFrames,
            missingFramesOnly: options?.scope === 'missing',
            regenerate:
              options?.scope === 'selected' || Boolean(options?.selectedFrameKeys?.length),
            framesOnly: options?.scope === 'selected' || options?.scope === 'missing',
            ...(options?.selectedFrameKeys?.length
              ? { selectedFrameKeys: options.selectedFrameKeys }
              : {}),
            ...(typeof options?.concurrencyOverride === 'number'
              ? { concurrencyOverride: options.concurrencyOverride }
              : {}),
            ...(typeof options?.failFastOnRateLimit === 'boolean'
              ? { failFastOnRateLimit: options.failFastOnRateLimit }
              : {}),
            storyboardQuality: imageTier,
            imageQuality,
            stillGenerationMode: generationMode,
          }),
        })

        if (!response.ok || !response.body) {
          const errText = await response.text().catch(() => '')
          console.error('[Scene Express] Request failed:', response.status, errText)
          setExpressBeatFrameOverlay(null)
          if (reportMissingReferenceImages(response.status, errText, sceneIndex)) return
          toast.error(`Stills Agent failed: ${response.status} ${errText.slice(0, 120)}`)
          if (response.status === 429) {
            return {
              count: 0,
              rateLimitedFailures: [
                {
                  sceneIndex,
                  frameKey: 'scene-all',
                  message: errText.slice(0, 200) || 'Rate limited (429)',
                },
              ],
              failedItems: [],
            }
          }
          return {
            count: 0,
            rateLimitedFailures: [],
            failedItems: [
              {
                key: 'scene-all',
                message: `Stills Agent failed: ${response.status} ${errText.slice(0, 120)}`,
              },
            ],
          }
        }

        const reader = response.body.getReader()
        const cancelReaderOnAbort = () => {
          void reader.cancel().catch(() => {})
        }
        abortController.signal.addEventListener('abort', cancelReaderOnAbort, { once: true })
        const decoder = new TextDecoder()
        let buffer = ''
        let successScenes = 0
        let failedScenes = 0
        let regulatorToastShown = false
        let rateLimitedFailureCount = 0
        let succeededImageCount = 0
        let capturedRateLimitedFailures: Array<{
          sceneIndex: number
          frameKey?: string
          beatIndex?: number
          frameRole?: 'start' | 'action-start' | 'end'
          message?: string
          error?: string
          retryAfterSec?: number
        }> = []
        const capturedFailedItems: Array<{ key: string; message: string }> = []
        let scenePersisted = false
        let lastSceneError: string | undefined
        let degradedToastShown = false
        let receivedComplete = false

        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() || ''
          for (const line of lines) {
            if (!line.startsWith('data: ')) continue
            try {
              const event = JSON.parse(line.slice(6))
              switch (event.type) {
                case 'phase-start': {
                  const expressPhase = mapToExpressPhase(event.phase)
                  if (expressPhase) {
                    setPhase(event.sceneIndex, expressPhase, 'running')
                  }
                  if (isOverlayPhase(event.phase)) {
                    updateOverlayPhase(event.phase, 'running')
                  }
                  break
                }
                case 'phase-done': {
                  const isSceneLevelPhaseDone =
                    event.beatIndex == null && event.dialogueIndex == null
                  if (event.ok) {
                    const expressPhase = mapToExpressPhase(event.phase)
                    if (expressPhase && isSceneLevelPhaseDone) {
                      setPhase(event.sceneIndex, expressPhase, 'done', {
                        ...(event.rateLimited
                          ? { rateLimited: true, rateLimitedPhases: { [expressPhase]: true } }
                          : {}),
                      })
                    } else if (expressPhase && event.rateLimited) {
                      setPhase(event.sceneIndex, expressPhase, 'running', {
                        rateLimited: true,
                        rateLimitedPhases: { [expressPhase]: true },
                      })
                    }
                    if (isOverlayPhase(event.phase) && isSceneLevelPhaseDone) {
                      updateOverlayPhase(event.phase, 'done')
                    }
                    // A degraded phase still produces frames, so the run looks
                    // clean while the prompts behind it are the deterministic
                    // fallback's. One toast per run, every scene in the log.
                    if (event.degraded) {
                      console.warn(
                        `[Express] Scene ${event.sceneNumber} ${event.phase}: ${event.degraded}`
                      )
                      if (!degradedToastShown) {
                        degradedToastShown = true
                        toast.warning(event.degraded)
                      }
                    }
                    if (event.phase === 'image' && event.imageUrl) {
                      succeededImageCount += 1
                      applyExpressSceneImage(event.sceneIndex, event.imageUrl, {
                        dialogueIndex: event.dialogueIndex,
                        beatIndex: event.beatIndex,
                        imageTier: event.imageTier ?? imageTier,
                        imagePrompt: event.imagePrompt ?? undefined,
                        gcsPath: event.gcsPath ?? undefined,
                        frameRole: event.frameRole ?? 'start',
                        referenceStatus: event.referenceStatus,
                        referenceReason: event.referenceReason,
                      })
                      if (typeof event.beatIndex === 'number') {
                        syncExpressBeatImageToProduction(
                          event.sceneIndex,
                          event.beatIndex,
                          event.imageUrl,
                          event.frameRole ?? 'start'
                        )
                      }
                    }
                    if (event.phase === 'image' && event.beatIndex != null) {
                      updateOverlayBeatFrame(
                        event.beatIndex,
                        event.frameRole ?? 'start',
                        'done'
                      )
                    }
                  } else {
                    const phaseError = event.error || 'phase failed'
                    lastSceneError = phaseError
                    const expressPhase = mapToExpressPhase(event.phase)
                    if (expressPhase && isSceneLevelPhaseDone) {
                      setPhase(event.sceneIndex, expressPhase, 'error', {
                        error: phaseError,
                        ...(event.rateLimited
                          ? { rateLimited: true, rateLimitedPhases: { [expressPhase]: true } }
                          : {}),
                      })
                    } else if (expressPhase && event.rateLimited) {
                      setPhase(event.sceneIndex, expressPhase, 'running', {
                        rateLimited: true,
                        rateLimitedPhases: { [expressPhase]: true },
                      })
                    }
                    if (isOverlayPhase(event.phase) && isSceneLevelPhaseDone) {
                      updateOverlayPhase(event.phase, 'error')
                    }
                    if (event.phase === 'image' && event.beatIndex != null) {
                      updateOverlayBeatFrame(
                        event.beatIndex,
                        event.frameRole ?? 'start',
                        'error',
                        phaseError
                      )
                      applyExpressSceneImageError(event.sceneIndex, phaseError, {
                        beatIndex: event.beatIndex,
                        frameRole: event.frameRole ?? 'start',
                      })
                      if (!event.rateLimited) {
                        const curScene = (scriptRef.current?.script?.scenes?.[event.sceneIndex] ??
                          sceneRecord) as Record<string, unknown>
                        capturedFailedItems.push({
                          key: slotKeyFromBeat(curScene, event.beatIndex, event.frameRole ?? 'start'),
                          message: phaseError,
                        })
                      }
                    }
                  }
                  break
                }
                case 'frame-start':
                  updateOverlayBeatFrame(
                    event.beatIndex,
                    event.frameRole ?? 'start',
                    'running'
                  )
                  break
                case 'preflight-failed': {
                  receivedComplete = true
                  const preflightMsg = event.errors?.join(' ') || 'preflight failed'
                  lastSceneError = preflightMsg
                  setPhase(event.sceneIndex, 'direction', 'error', { error: preflightMsg })
                  setExpressBeatFrameOverlay((prev) =>
                    prev
                      ? {
                          ...prev,
                          finished: true,
                          preflightError: preflightMsg,
                          phases: {
                            // References already ran ahead of the frames, so
                            // their outcome survives a frame-side failure.
                            ...prev.phases,
                            direction: 'error',
                            audio: 'error',
                            'image-plan': 'error',
                            'still-direct': 'error',
                            image: 'error',
                          },
                        }
                      : prev
                  )
                  toast.error(event.errors?.[0] || 'Stills Agent preflight failed')
                  failedScenes = 1
                  break
                }
                case 'scene-persisted':
                  scenePersisted = true
                  await refreshProjectScript()
                  break
                case 'throttle':
                  console.info(
                    `[Scene Express] Throttling ${event.lane} lane (max=${event.max}${event.cooldownMs ? `, cooldown ${event.cooldownMs}ms` : ''})`
                  )
                  break
                case 'regulator':
                  if (event.engaged && !regulatorToastShown) {
                    regulatorToastShown = true
                    toast.info('High demand — slowing generation to improve reliability', {
                      duration: 6000,
                    })
                  }
                  break
                case 'complete':
                  receivedComplete = true
                  successScenes = event.successScenes ?? 0
                  failedScenes = event.failedScenes ?? 0
                  capturedRateLimitedFailures = Array.isArray(event.rateLimitedFailures)
                    ? event.rateLimitedFailures
                    : []
                  rateLimitedFailureCount = capturedRateLimitedFailures.length
                  finishBeatFrameOverlay()
                  break
                case 'error':
                  console.error('[Scene Express] Stream error:', event.error)
                  lastSceneError = String(event.error || 'stream error')
                  toast.error(`Stills Agent error: ${event.error}`)
                  break
                default:
                  break
              }
            } catch (parseErr) {
              console.warn('[Scene Express] Failed to parse SSE event:', parseErr)
            }
          }
        }

        if (abortController.signal.aborted) {
          finishBeatFrameOverlay({ cancelled: true })
          return
        }

        if (!receivedComplete) {
          finishBeatFrameOverlay({
            incompleteError:
              lastSceneError || 'Connection closed before all shots completed — use Retry failed',
          })
          await refreshProjectScript()
          return
        }

        if (!scenePersisted && successScenes > 0) {
          await refreshProjectScript()
        }

        if (rateLimitedFailureCount > 0) {
          toast.warning(
            `Scene ${sceneIndex + 1} Stills Agent complete with ${rateLimitedFailureCount} rate-limited frame${rateLimitedFailureCount === 1 ? '' : 's'}. Use Retry failed.`
          )
        } else if (failedScenes === 0 && successScenes > 0) {
          toast.success(`Scene ${sceneIndex + 1} Stills Agent complete`)
        } else if (failedScenes > 0 && lastSceneError) {
          toast.error(lastSceneError.slice(0, 200))
        }

        return {
          count: succeededImageCount,
          rateLimitedFailures: capturedRateLimitedFailures,
          failedItems: capturedFailedItems,
        }
      } catch (err: any) {
        const aborted =
          abortController.signal.aborted ||
          err?.name === 'AbortError' ||
          err?.code === 'ABORT_ERR'
        if (aborted) {
          finishBeatFrameOverlay({ cancelled: true })
          return
        }
        console.error('[Scene Express] Unexpected error:', err)
        toast.error(`Stills Agent error: ${err?.message || String(err)}`)
        setExpressBeatFrameOverlay((prev) =>
          prev
            ? {
                ...prev,
                finished: true,
                preflightError: err?.message || String(err),
              }
            : prev
        )
      } finally {
        expressRunningRef.current = false
        if (expressAbortRef.current === abortController) {
          expressAbortRef.current = null
        }
        setIsExpressRunning(false)
        setExpressBeatFrameOverlay((prev) => {
          if (!prev || prev.finished) return prev
          return {
            ...prev,
            finished: true,
            items: prev.items.map((item) =>
              item.status === 'pending' || item.status === 'running'
                ? {
                    ...item,
                    status: 'error' as const,
                    error: item.error || 'Did not complete — use Retry failed',
                  }
                : item
            ),
          }
        })
      }
    },
    [projectId, script, isExpressRunning, characters, locationReferences, objectReferences, handleExpressSceneReferences, referenceExpressJob.waitUntilSettled, refreshReferencesFromServer, reportMissingReferenceImages, lockedArtStyle, imageQuality, rehydrateScriptFromProject, applyExpressSceneImage, syncExpressBeatImageToProduction]
  )

  const exportedAnimaticUrl =
    (project?.metadata as { exportedAnimaticUrl?: string } | undefined)?.exportedAnimaticUrl ?? null

  const handleGenProjectVideo = useCallback(async (language: string = 'en') => {
    if (!projectId || !script?.script?.scenes?.length || isGenVideoRunning) return
    setIsGenVideoRunning(true)
    setAnimaticRun({ visible: true, tone: 'running', message: 'Queuing render…' })

    try {
      const response = await fetch('/api/export/project-animatic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          projectTitle: project?.title || 'Project Animatic',
          language: language || 'en',
          resolution: '1080p',
          scenes: script.script.scenes,
          audioMode: 'lofi',
          clipAudioByBeatId: (() => {
            let cache: Record<string, { audioUrl: string; sourceUrl: string }> = {}
            try {
              cache = JSON.parse(window.sessionStorage.getItem('sceneflow-shot-clip-audio') || '{}')
            } catch {
              cache = {}
            }
            const merged: Record<string, string> = {}
            script.script.scenes.forEach((scene: { id?: string; sceneId?: string }, index: number) => {
              const sceneId = scene.id || scene.sceneId || `scene-${index}`
              const segments = sceneProductionStateRef.current[sceneId]?.segments
              if (!Array.isArray(segments)) return
              for (const segment of segments) {
                const beatId = segment.beatId?.trim()
                const videoUrl = segment.activeAssetUrl?.trim()
                if (!beatId || !videoUrl || segment.assetType === 'image') continue
                const stored =
                  segment.clipAudioUrl &&
                  (!segment.clipAudioSourceUrl || segment.clipAudioSourceUrl === videoUrl)
                    ? segment.clipAudioUrl
                    : undefined
                const cached =
                  cache[beatId]?.sourceUrl === videoUrl ? cache[beatId]?.audioUrl : undefined
                const audioUrl = stored || cached
                if (audioUrl) merged[`${index}:${beatId}`] = audioUrl
              }
            })
            return merged
          })(),
          settings: {
            kenBurnsIntensity: 'subtle',
            transitionStyle: 'crossfade',
            transitionDuration: 0.5,
            includeSubtitles: false,
            type: 'animatic',
          },
        }),
      })

      const data = await response.json()
      if (!response.ok || !data.success) {
        throw new Error(data?.error || data?.details || 'Failed to queue animatic render')
      }

      const jobId = data.jobId as string

      const pollStart = Date.now()
      const reportElapsed = () => {
        const elapsedSec = Math.floor((Date.now() - pollStart) / 1000)
        setAnimaticRun({
          visible: true,
          tone: 'running',
          message: 'Stitching every scene — you can keep editing',
          meta:
            elapsedSec < 60
              ? `${elapsedSec}s elapsed`
              : `${Math.floor(elapsedSec / 60)}m ${elapsedSec % 60}s elapsed`,
        })
      }
      reportElapsed()

      const poll = async (): Promise<void> => {
        if (Date.now() - pollStart > 30 * 60 * 1000) {
          throw new Error('Animatic render timed out')
        }
        reportElapsed()
        const statusRes = await fetch(`/api/export/animatics/${projectId}`)
        if (!statusRes.ok) {
          await new Promise((r) => setTimeout(r, 5000))
          return poll()
        }
        const statusData = await statusRes.json()
        const stream = (statusData.streams || []).find((s: { id: string }) => s.id === jobId)
        if (stream?.status === 'complete' && stream.mp4Url) {
          setProject((prev: any) =>
            prev
              ? {
                  ...prev,
                  metadata: {
                    ...prev.metadata,
                    exportedAnimaticUrl: stream.mp4Url,
                    exportedAnimaticJobId: jobId,
                  },
                }
              : prev
          )
          setAnimaticRun({
            visible: true,
            tone: 'success',
            message: 'Ready — open Premiere to screen it',
          })
          toast.success('Project animatic ready — open Premiere to screen it.')
          return
        }
        if (stream?.status === 'failed') {
          throw new Error(stream.error || 'Animatic render failed')
        }
        await new Promise((r) => setTimeout(r, 5000))
        return poll()
      }

      await poll()
    } catch (err: any) {
      console.error('[Gen Video] Error:', err)
      setAnimaticRun({
        visible: true,
        tone: 'error',
        message: err?.message || 'Failed to generate project animatic',
      })
      toast.error(err?.message || 'Failed to generate project animatic')
    } finally {
      setIsGenVideoRunning(false)
    }
  }, [
    projectId,
    project?.title,
    script?.script?.scenes,
    isGenVideoRunning,
    setProject,
  ])

  // Delete specific audio from a scene
  const handleDeleteSceneAudio = async (
    sceneIndex: number, 
    audioType: 'description' | 'narration' | 'dialogue' | 'music' | 'sfx',
    dialogueIndex?: number,
    sfxIndex?: number,
    silent?: boolean // Skip toast notification when deleting in batch
  ) => {
    if (!script?.script?.scenes?.[sceneIndex]) {
      console.error('[Delete Scene Audio] Scene not found')
      return
    }

    const currentScene = script.script.scenes[sceneIndex]
    const selectedLang = 'en' // Default language for now
    
    // Collect URLs to delete from blob storage
    const urlsToDelete: string[] = []
    
    // Create updated scene based on audio type
    const updatedScene = { ...currentScene }
    
    if (audioType === 'description') {
      if (updatedScene.descriptionAudioUrl) {
        urlsToDelete.push(updatedScene.descriptionAudioUrl)
        delete updatedScene.descriptionAudioUrl
      }
      if (updatedScene.descriptionAudio?.[selectedLang]?.url) {
        urlsToDelete.push(updatedScene.descriptionAudio[selectedLang].url)
        delete updatedScene.descriptionAudio
      }
    } else if (audioType === 'narration') {
      if (updatedScene.narrationAudioUrl) {
        urlsToDelete.push(updatedScene.narrationAudioUrl)
        delete updatedScene.narrationAudioUrl
      }
      if (updatedScene.narrationAudio?.[selectedLang]?.url) {
        urlsToDelete.push(updatedScene.narrationAudio[selectedLang].url)
        delete updatedScene.narrationAudio
      }
    } else if (audioType === 'dialogue') {
      // Get dialogue audio array
      let dialogueAudioArray: any[] = []
      if (Array.isArray(updatedScene.dialogueAudio)) {
        dialogueAudioArray = [...updatedScene.dialogueAudio]
      } else if (updatedScene.dialogueAudio && typeof updatedScene.dialogueAudio === 'object') {
        dialogueAudioArray = [...(updatedScene.dialogueAudio[selectedLang] || [])]
      }
      
      // dialogueIndex === -1 means delete ALL dialogue audio (for regenerate all)
      if (dialogueIndex === -1) {
        // Delete all dialogue audio entries
        dialogueAudioArray.forEach((a: any) => {
          if (a?.audioUrl) urlsToDelete.push(a.audioUrl)
        })
        dialogueAudioArray = []
      } else if (dialogueIndex !== undefined) {
        // Find and remove the matching dialogue audio
        const audioIdx = dialogueAudioArray.findIndex((a: any) => 
          a.dialogueIndex === dialogueIndex
        )
        if (audioIdx !== -1 && dialogueAudioArray[audioIdx]?.audioUrl) {
          urlsToDelete.push(dialogueAudioArray[audioIdx].audioUrl)
          dialogueAudioArray.splice(audioIdx, 1)
        }
      }
      
      // Update the scene
      if (Array.isArray(updatedScene.dialogueAudio)) {
        updatedScene.dialogueAudio = dialogueAudioArray
      } else {
        updatedScene.dialogueAudio = { ...updatedScene.dialogueAudio, [selectedLang]: dialogueAudioArray }
      }
    } else if (audioType === 'music') {
      if (updatedScene.musicAudio?.url) {
        urlsToDelete.push(updatedScene.musicAudio.url)
      }
      delete updatedScene.musicAudio
    } else if (audioType === 'sfx') {
      // sfxIndex === -1 means delete ALL SFX audio (for regenerate all)
      if (sfxIndex === -1) {
        // Delete all SFX audio entries
        if (Array.isArray(updatedScene.sfxAudio)) {
          updatedScene.sfxAudio.forEach((url: string | null) => {
            if (url) urlsToDelete.push(url)
          })
          updatedScene.sfxAudio = []
        }
        // Also clear audioUrl from all sfx objects
        if (Array.isArray(updatedScene.sfx)) {
          updatedScene.sfx = updatedScene.sfx.map((s: any) => {
            if (s?.audioUrl) urlsToDelete.push(s.audioUrl)
            return { ...s, audioUrl: undefined }
          })
        }
        delete updatedScene.sfxSourceMeta
      } else if (sfxIndex !== undefined) {
        if (updatedScene.sfxAudio?.[sfxIndex]) {
          urlsToDelete.push(updatedScene.sfxAudio[sfxIndex])
          const newSfxAudio = [...(updatedScene.sfxAudio || [])]
          newSfxAudio[sfxIndex] = null
          updatedScene.sfxAudio = newSfxAudio
        }
        // Also clear from sfx object if it has audioUrl
        if (updatedScene.sfx?.[sfxIndex]?.audioUrl) {
          const newSfx = [...(updatedScene.sfx || [])]
          newSfx[sfxIndex] = { ...newSfx[sfxIndex], audioUrl: undefined }
          updatedScene.sfx = newSfx
        }
        if (Array.isArray(updatedScene.sfxSourceMeta) && updatedScene.sfxSourceMeta.length > sfxIndex) {
          const meta = [...updatedScene.sfxSourceMeta]
          meta[sfxIndex] = null
          updatedScene.sfxSourceMeta = meta
        }
      }
    }
    
    // Update state
    const updatedScenes = [...script.script.scenes]
    updatedScenes[sceneIndex] = updatedScene
    
    setScript({
      ...script,
      script: {
        ...script.script,
        scenes: updatedScenes
      }
    })
    
    // Force cache clear in ScreeningRoom
    setScriptEditedAt(Date.now())
    
    // Save to database
    try {
      await saveScenesToDatabase(updatedScenes)
      console.log(`[Delete Scene Audio] Deleted ${audioType} audio from Scene ${sceneIndex + 1}`)
      if (!silent) {
        toast.success(`${audioType.charAt(0).toUpperCase() + audioType.slice(1)} audio deleted`)
      }
    } catch (error) {
      console.error('[Delete Scene Audio] Failed to save:', error)
      toast.error('Failed to delete audio')
    }
    
    // Delete blobs in background
    if (urlsToDelete.length > 0) {
      fetch('/api/blobs/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: urlsToDelete })
      }).catch(err => {
        console.warn('[Delete Scene Audio] Error deleting blobs:', err)
      })
    }
  }

  // Enhance scene context with AI-generated beat, character arc, and thematic context
  const handleEnhanceSceneContext = async (sceneIndex: number) => {
    if (!script?.script?.scenes?.[sceneIndex]) {
      console.error('[Enhance Scene Context] Scene not found')
      toast.error('Scene not found')
      return
    }

    const currentScene = script.script.scenes[sceneIndex]
    const allScenes = script.script.scenes

    try {
      const response = await fetch('/api/scene/generate-context', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          sceneIndex,
          scene: currentScene,
          allScenes: allScenes.map((s: any) => ({
            heading: s.heading,
            action: s.action,
            visualDescription: s.visualDescription,
            narration: s.narration,
          })),
        }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || 'Failed to enhance scene context')
      }

      const data = await response.json()
      
      if (data.success && data.sceneContext) {
        // Update local state with the new scene context
        const updatedScenes = [...script.script.scenes]
        updatedScenes[sceneIndex] = {
          ...currentScene,
          sceneContext: data.sceneContext,
        }

        const updatedScript = {
          ...script,
          script: {
            ...script.script,
            scenes: updatedScenes,
          },
        }

        setScript(updatedScript)

        // Persist to database
        try {
          const currentMetadata = (projectRef.current || project)?.metadata || {}
          const currentVisionPhase = currentMetadata.visionPhase || {}
          
          await serializedProjectSave({
            metadata: {
              ...currentMetadata,
              visionPhase: {
                ...currentVisionPhase,
                script: updatedScript
              }
            }
          }, 'handleEnhanceSceneContext')
          
          console.log(`[Enhance Scene Context] Saved enhanced context for Scene ${sceneIndex + 1}`)
          toast.success('Scene details enhanced and saved')
        } catch (dbError) {
          console.error('[Enhance Scene Context] Database save error:', dbError)
          toast.error('Enhanced context generated but failed to save. Please try refreshing.')
        }

        console.log(`[Enhance Scene Context] Enhanced context for Scene ${sceneIndex + 1}`)
      }
    } catch (error) {
      console.error('[Enhance Scene Context] Error:', error)
      toast.error(error instanceof Error ? error.message : 'Failed to enhance scene context')
    }
  }

  // Update audio start time offset for playback timing
  const handleUpdateAudioStartTime = async (
    sceneIndex: number,
    audioType: 'description' | 'narration' | 'dialogue',
    startTime: number,
    dialogueIndex?: number
  ) => {
    if (!script?.script?.scenes?.[sceneIndex]) {
      console.error('[Update Audio Start Time] Scene not found')
      return
    }

    const currentScene = script.script.scenes[sceneIndex]
    const selectedLang = 'en' // Default language for now
    
    // Create updated scene based on audio type
    const updatedScene = { ...currentScene }
    
    if (audioType === 'description') {
      if (updatedScene.descriptionAudio?.[selectedLang]) {
        updatedScene.descriptionAudio = {
          ...updatedScene.descriptionAudio,
          [selectedLang]: {
            ...updatedScene.descriptionAudio[selectedLang],
            startTime
          }
        }
      }
    } else if (audioType === 'narration') {
      if (updatedScene.narrationAudio?.[selectedLang]) {
        updatedScene.narrationAudio = {
          ...updatedScene.narrationAudio,
          [selectedLang]: {
            ...updatedScene.narrationAudio[selectedLang],
            startTime
          }
        }
      }
    } else if (audioType === 'dialogue' && dialogueIndex !== undefined) {
      // Get dialogue audio array
      let dialogueAudioArray: any[] = []
      if (Array.isArray(updatedScene.dialogueAudio)) {
        dialogueAudioArray = [...updatedScene.dialogueAudio]
      } else if (updatedScene.dialogueAudio && typeof updatedScene.dialogueAudio === 'object') {
        dialogueAudioArray = [...(updatedScene.dialogueAudio[selectedLang] || [])]
      }
      
      // Find and update the matching dialogue audio
      const audioIdx = dialogueAudioArray.findIndex((a: any) => 
        a.dialogueIndex === dialogueIndex
      )
      if (audioIdx !== -1) {
        dialogueAudioArray[audioIdx] = {
          ...dialogueAudioArray[audioIdx],
          startTime
        }
      }
      
      // Update the scene
      if (Array.isArray(updatedScene.dialogueAudio)) {
        updatedScene.dialogueAudio = dialogueAudioArray
      } else {
        updatedScene.dialogueAudio = { ...updatedScene.dialogueAudio, [selectedLang]: dialogueAudioArray }
      }
    }
    
    // Update state
    const updatedScenes = [...script.script.scenes]
    updatedScenes[sceneIndex] = updatedScene
    
    setScript({
      ...script,
      script: {
        ...script.script,
        scenes: updatedScenes
      }
    })
    
    // Save to database (debounced - no toast for subtle updates)
    try {
      await saveScenesToDatabase(updatedScenes)
      console.log(`[Update Audio Start Time] Updated ${audioType} start time to ${startTime}s for Scene ${sceneIndex + 1}`)
    } catch (error) {
      console.error('[Update Audio Start Time] Failed to save:', error)
    }
  }

  // Resync audio timing - recalculates startTime for all audio clips based on sequential alignment
  // Use this after editing dialogue/narration durations to fix overlapping audio
  const handleResyncAudioTiming = async (sceneIndex: number, language: string = 'en') => {
    if (!script?.script?.scenes?.[sceneIndex]) {
      console.error('[Resync Audio Timing] Scene not found')
      return
    }

    setResyncingAudioSceneIndex(sceneIndex)
    
    try {
      const currentScene = script.script.scenes[sceneIndex]
      
      // Dynamic import to avoid TDZ scope-hoisting issues
      const { applySequentialAlignmentToScene } = await import('@/components/vision/scene-production/audioTrackBuilder')
      // Calculate proper sequential timing using the audio track builder
      const alignment = applySequentialAlignmentToScene(currentScene, language, new Set())
      
      console.log('[Resync Audio Timing] Calculated alignment:', {
        sceneIndex,
        language,
        narrationStartTime: alignment.narrationStartTime,
        dialogueTimings: alignment.dialogueTimings,
        sfxTimings: alignment.sfxTimings,
        totalDuration: alignment.totalDuration
      })
      
      // Build updated scene with new timing values
      const updatedScene = { ...currentScene }
      
      // Update narration timing
      if (updatedScene.narrationAudio?.[language]) {
        updatedScene.narrationAudio = {
          ...updatedScene.narrationAudio,
          [language]: {
            ...updatedScene.narrationAudio[language],
            startTime: alignment.narrationStartTime
          }
        }
      }
      
      // Update dialogue timing
      if (updatedScene.dialogueAudio) {
        let dialogueAudioArray: any[] = []
        if (Array.isArray(updatedScene.dialogueAudio)) {
          dialogueAudioArray = [...updatedScene.dialogueAudio]
        } else if (typeof updatedScene.dialogueAudio === 'object') {
          dialogueAudioArray = [...(updatedScene.dialogueAudio[language] || [])]
        }
        
        // Apply new start times from alignment
        for (const timing of alignment.dialogueTimings) {
          const audioIdx = dialogueAudioArray.findIndex((a: any) => 
            a.dialogueIndex === timing.index
          )
          if (audioIdx !== -1) {
            dialogueAudioArray[audioIdx] = {
              ...dialogueAudioArray[audioIdx],
              startTime: timing.startTime
            }
          }
        }
        
        // Update the scene with new dialogue audio
        if (Array.isArray(updatedScene.dialogueAudio)) {
          updatedScene.dialogueAudio = dialogueAudioArray
        } else {
          updatedScene.dialogueAudio = { ...updatedScene.dialogueAudio, [language]: dialogueAudioArray }
        }
      }
      
      // Update SFX timing
      if (updatedScene.sfxAudio && Array.isArray(updatedScene.sfxAudio)) {
        const sfxArray = [...updatedScene.sfxAudio]
        for (const timing of alignment.sfxTimings) {
          // SFX timing uses index directly into the array
          if (sfxArray[timing.index]) {
            // sfxAudio entries are typically just URLs, but if we store timing info:
            // For now, log the timing - may need to add startTime field to sfx data structure
            console.log(`[Resync Audio Timing] SFX ${timing.index} should start at ${timing.startTime}s`)
          }
        }
      }
      
      // Update scene duration
      if (alignment.totalDuration > 0) {
        updatedScene.duration = alignment.totalDuration
      }
      
      // Update state
      const updatedScenes = [...script.script.scenes]
      updatedScenes[sceneIndex] = updatedScene
      
      setScript({
        ...script,
        script: {
          ...script.script,
          scenes: updatedScenes
        }
      })
      
      // Save to database
      await saveScenesToDatabase(updatedScenes)
      
      console.log(`[Resync Audio Timing] Successfully resynced audio timing for Scene ${sceneIndex + 1}`)
      toast.success(`Audio timing resynced for Scene ${sceneIndex + 1}`)
      
    } catch (error) {
      console.error('[Resync Audio Timing] Failed:', error)
      toast.error('Failed to resync audio timing')
    } finally {
      setResyncingAudioSceneIndex(null)
    }
  }

  // Scene score generation handler
  const handleGenerateSceneScore = async (sceneIndex: number) => {
    // RACE CONDITION FIX: Use scriptRef.current instead of stale closure-captured `script`.
    // When called from handleBackgroundDirectionGeneration, the closure `script` may
    // contain pre-edit scene data, causing saveScenesToDatabase to overwrite the DB
    // with old scenes (ghost reversion bug).
    const currentScript = scriptRef.current || script
    if (!currentScript || !currentScript.script?.scenes) return
    
    setGeneratingScoreFor(sceneIndex)
    try {
      const scene = currentScript.script.scenes[sceneIndex]
      if (!scene) {
        console.warn(`[handleGenerateSceneScore] Scene ${sceneIndex} not found in current script`)
        return
      }
      
      // Score stabilization: Get previous analysis with iteration tracking
      const currentIteration = scene.analysisIterationCount || scene.scoreAnalysis?.iterationCount || 0
      const appliedRecIds = scene.appliedRecommendationIds || scene.scoreAnalysis?.appliedRecommendationIds || []
      
      const previousAnalysis = scene.scoreAnalysis ? {
        score: scene.scoreAnalysis.overallScore || scene.scoreAnalysis.directorScore,
        directorScore: scene.scoreAnalysis.directorScore,
        audienceScore: scene.scoreAnalysis.audienceScore,
        appliedRecommendations: scene.appliedRecommendations || [],
        appliedRecommendationIds: appliedRecIds,
        iterationCount: currentIteration
      } : undefined
      
      console.log('[Vision] Score stabilization context:', { 
        sceneIndex, 
        currentIteration, 
        appliedRecIds: appliedRecIds.length,
        previousScore: previousAnalysis?.score 
      })
      
      const response = await fetch('/api/vision/analyze-scene', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          sceneIndex,
          scene,
          context: {
            previousScene: currentScript.script.scenes[sceneIndex - 1],
            nextScene: currentScript.script.scenes[sceneIndex + 1],
            characters,
            previousAnalysis  // Pass previous analysis context with iteration tracking
          }
        })
      })
      
      if (!response.ok) {
        throw new Error('Failed to analyze scene')
      }
      
      const data = await response.json()
      
      // Re-read latest script from ref (may have changed during async API call)
      const latestScript = scriptRef.current || currentScript
      const updatedScenes = [...latestScript.script.scenes]
      updatedScenes[sceneIndex] = {
        ...updatedScenes[sceneIndex],  // Use latest scene data, not stale `scene`
        scoreAnalysis: {
          overallScore: data.analysis.overallScore,
          directorScore: data.analysis.directorScore || data.analysis.overallScore,
          audienceScore: data.analysis.audienceScore || data.analysis.overallScore,
          generatedAt: new Date().toISOString(),
          recommendations: [
            ...data.analysis.directorRecommendations,
            ...data.analysis.audienceRecommendations
          ],
          iterationCount: currentIteration + 1,  // Increment iteration for score stabilization
          appliedRecommendationIds: appliedRecIds  // Preserve applied recommendations
        },
        analysisIterationCount: currentIteration + 1  // Also store at scene level
      }
      
      // Save to database
      await saveScenesToDatabase(updatedScenes)
      
      // Update local state using functional updater to avoid overwriting concurrent changes
      setScript((prev: any) => {
        if (!prev?.script?.scenes) return prev
        const freshScenes = [...prev.script.scenes]
        freshScenes[sceneIndex] = {
          ...freshScenes[sceneIndex],
          scoreAnalysis: updatedScenes[sceneIndex].scoreAnalysis,
          analysisIterationCount: updatedScenes[sceneIndex].analysisIterationCount
        }
        return {
          ...prev,
          script: { ...prev.script, scenes: freshScenes }
        }
      })
      
      // Show success message
      try {
        const { toast } = require('sonner')
        toast.success('Scene score generated')
      } catch {}
      
    } catch (error) {
      console.error('[Vision] Failed to generate scene score:', error)
      try {
        const { toast } = require('sonner')
        toast.error('Failed to generate scene score')
      } catch {}
    } finally {
      setGeneratingScoreFor(null)
    }
  }

  // Helper function to get score color class
  const getScoreColorClass = (score: number): string => {
    if (score >= 85) {
      return 'bg-green-500 text-white dark:bg-green-600'
    } else if (score >= 75) {
      return 'bg-yellow-500 text-white dark:bg-yellow-600'
    } else {
      return 'bg-red-500 text-white dark:bg-red-600'
    }
  }

  // Helper function to get stoplight gradient colors for score cards
  const getScoreCardClasses = (score: number): { gradient: string; border: string; text: string; label: string } => {
    if (score >= 85) {
      return {
        gradient: 'bg-gradient-to-br from-green-500/10 to-green-600/5 dark:from-green-500/20 dark:to-green-600/10',
        border: 'border-green-200/50 dark:border-green-500/20',
        text: 'text-green-600 dark:text-green-400',
        label: 'text-green-500/70 dark:text-green-400/60'
      }
    } else if (score >= 75) {
      return {
        gradient: 'bg-gradient-to-br from-yellow-500/10 to-yellow-600/5 dark:from-yellow-500/20 dark:to-yellow-600/10',
        border: 'border-yellow-200/50 dark:border-yellow-500/20',
        text: 'text-yellow-600 dark:text-yellow-400',
        label: 'text-yellow-500/70 dark:text-yellow-400/60'
      }
    } else {
      return {
        gradient: 'bg-gradient-to-br from-red-500/10 to-red-600/5 dark:from-red-500/20 dark:to-red-600/10',
        border: 'border-red-200/50 dark:border-red-500/20',
        text: 'text-red-600 dark:text-red-400',
        label: 'text-red-500/70 dark:text-red-400/60'
      }
    }
  }
  const saveScenesToDatabase = async (
    updatedScenes: any[],
    deletedSceneIds?: string[],
    updatedReviews?: Record<string, any>,
    options?: { targetSceneIds?: string[] }
  ): Promise<{ metadata: Record<string, any> } | null> => {
    // Guard: refuse to save if script state is null/stale — spreading null produces
    // { script: { scenes: [...] } } which loses title, format, metadata, etc.
    if (!script) {
      console.error('[saveScenesToDatabase] BLOCKED: script state is null — would cause data loss. Skipping save.')
      try {
        const { toast } = require('sonner')
        toast.error('Cannot save: script data not loaded. Try refreshing the page.')
      } catch {}
      return null
    }
    
    try {
      // RACE CONDITION FIX: Use refs for latest state instead of stale closures
      const currentProject = projectRef.current || project
      const currentScript = scriptRef.current || script
      const existingMetadata = currentProject?.metadata || {}
      const existingVisionPhase = existingMetadata.visionPhase || {}

      const canonicalScenes = currentScript?.script?.scenes || []
      const rawMergedScenes =
        canonicalScenes.length > 0 && updatedScenes.length > 0
          ? mergeScenesForScriptSave(canonicalScenes, updatedScenes)
          : updatedScenes
      const mergedScenes = syncSequentialSceneNumbers(rawMergedScenes).scenes
      
      const scriptUpdatedAt = new Date().toISOString()
      const explicitTargetIdList =
        Array.isArray(options?.targetSceneIds) &&
        options.targetSceneIds.length > 0 &&
        !(deletedSceneIds && deletedSceneIds.length > 0) &&
        canonicalScenes.length === mergedScenes.length
          ? options.targetSceneIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          : []
      const explicitTargetIdSet = explicitTargetIdList.length > 0 ? new Set(explicitTargetIdList) : null
      const targetIndexPairs: Array<{ index: number; id: string; scene: any }> = []
      if (explicitTargetIdSet) {
        mergedScenes.forEach((scene: any, idx: number) => {
          const id = sceneIdentity(scene) || `scene-${scene?.sceneNumber || idx + 1}`
          if (explicitTargetIdSet.has(id)) {
            targetIndexPairs.push({ index: idx, id, scene })
          }
        })
      }
      const useTargetedSingleSceneSave =
        explicitTargetIdSet !== null &&
        targetIndexPairs.length > 0 &&
        targetIndexPairs.length === explicitTargetIdSet.size &&
        targetIndexPairs.length < mergedScenes.length

      const interimMetadata = {
        ...existingMetadata,
        visionPhase: {
          ...existingVisionPhase,
          ...(updatedReviews ? { reviews: updatedReviews } : {}),
          script: {
            ...currentScript,
            script: {
              ...currentScript?.script,
              scenes: mergedScenes
            }
          },
          scenes: mergedScenes,
          scriptUpdatedAt
        }
      }

      // Re-derive segments + sync production-state segments + bump stream
      // sourceHashes for any scene whose creative content changed (or whose
      // segments were cleared by an Edit-Script save).
      // When targeting specific scene(s) (e.g. Scene Director Apply Changes), run
      // migrations ONLY on the edited scene(s) so untouched scenes are never deep-cloned
      // or dirtied into a 5-batch full-project PUT.
      let metadataToPersist: any = interimMetadata
      try {
        const { migrateProjectToSegmented } = await import('@/lib/script/migrateToSegmented')
        const {
          migrateProjectToBeats,
          migrateProjectBeatsToStartFrameOnly,
          migrateProjectBeatSetContext,
        } = await import('@/lib/script/beatMigration')
        if (useTargetedSingleSceneSave) {
          const targetedInterim = {
            visionPhase: {
              script: {
                script: {
                  scenes: targetIndexPairs.map((p) => p.scene),
                },
              },
              scriptUpdatedAt,
            },
          }
          const segmentResult = migrateProjectToSegmented(targetedInterim)
          const beatResult = migrateProjectToBeats(segmentResult.metadata)
          const startFrameResult = migrateProjectBeatsToStartFrameOnly(beatResult.metadata)
          const setContextResult = migrateProjectBeatSetContext(startFrameResult.metadata)
          const migratedSubset =
            (setContextResult.metadata as any)?.visionPhase?.script?.script?.scenes || []
          if (migratedSubset.length === targetIndexPairs.length) {
            const nextMergedScenes = [...mergedScenes]
            targetIndexPairs.forEach((pair, subIdx) => {
              nextMergedScenes[pair.index] = migratedSubset[subIdx]
            })
            metadataToPersist = {
              ...interimMetadata,
              visionPhase: {
                ...interimMetadata.visionPhase,
                script: {
                  ...interimMetadata.visionPhase.script,
                  script: {
                    ...interimMetadata.visionPhase.script.script,
                    scenes: nextMergedScenes,
                  },
                },
                scenes: nextMergedScenes,
              },
            }
          }
        } else {
          const segmentResult = migrateProjectToSegmented(interimMetadata)
          const beatResult = migrateProjectToBeats(segmentResult.metadata)
          const startFrameResult = migrateProjectBeatsToStartFrameOnly(beatResult.metadata)
          metadataToPersist = migrateProjectBeatSetContext(startFrameResult.metadata).metadata
          if (segmentResult.changed) {
            console.log('[saveScenesToDatabase] Re-derived segments:', {
              migratedSceneCount: segmentResult.migratedSceneCount,
              audioEntriesRewritten: segmentResult.audioEntriesRewritten,
            })
          }
          if (beatResult.changed) {
            console.log('[saveScenesToDatabase] Shot hydration:', {
              migratedSceneCount: beatResult.migratedSceneCount,
            })
          }
          if (startFrameResult.changed) {
            console.log('[saveScenesToDatabase] Start-frame-only migration:', {
              migratedSceneCount: startFrameResult.migratedSceneCount,
            })
          }
        }
      } catch (segErr) {
        console.warn('[saveScenesToDatabase] Segment/shot re-derivation failed; persisting flat shape only', segErr)
      }

      const derivedScript = metadataToPersist?.visionPhase?.script
      const derivedScenes = derivedScript?.script?.scenes || mergedScenes

      // Auto-push newly introduced script cast members and wardrobe staleness flags
      const currentCharacters =
        charactersRef.current ||
        existingVisionPhase.characters ||
        characters ||
        []
      const castAutoSync = autoSyncCharactersFromScriptScenes(
        derivedScenes,
        currentCharacters,
        useTargetedSingleSceneSave
          ? { onlySceneIndices: new Set(targetIndexPairs.map((pair) => pair.index)) }
          : undefined
      )
      if (castAutoSync.changed) {
        charactersRef.current = castAutoSync.characters
        setCharacters(castAutoSync.characters)
        if (metadataToPersist?.visionPhase) {
          metadataToPersist = {
            ...metadataToPersist,
            visionPhase: {
              ...metadataToPersist.visionPhase,
              characters: castAutoSync.characters,
            },
          }
        }
      }

      // Auto-push newly introduced scene-heading locations into the Location Library.
      // When saving a single targeted scene whose heading did not change, skip scanning
      // untouched scenes so pre-existing location drift doesn't attach `references` and
      // bypass the targeted `jsonb_set` fast path.
      const currentLocations =
        locationReferencesRef.current ||
        existingVisionPhase.references?.locationReferences ||
        locationReferences ||
        []
      const targetedHeadingChanged =
        !useTargetedSingleSceneSave ||
        targetIndexPairs.some((pair) => {
          const prevHeading = String(canonicalScenes[pair.index]?.heading || '').trim()
          const nextHeading = String(derivedScenes[pair.index]?.heading || '').trim()
          return prevHeading !== nextHeading
        })
      const locationAutoSync = targetedHeadingChanged
        ? autoSyncLocationsFromScriptScenes(derivedScenes, currentLocations)
        : { locations: currentLocations, addedCount: 0, changed: false }
      if (locationAutoSync.changed) {
        locationReferencesRef.current = locationAutoSync.locations
        setLocationReferences(locationAutoSync.locations)
        if (metadataToPersist?.visionPhase) {
          metadataToPersist = {
            ...metadataToPersist,
            visionPhase: {
              ...metadataToPersist.visionPhase,
              references: {
                ...(metadataToPersist.visionPhase.references || {}),
                locationReferences: locationAutoSync.locations,
              },
            },
          }
        }
      }

      const inferredChangeSet = useTargetedSingleSceneSave
        ? {
            scenes: targetIndexPairs.map((pair) => derivedScenes[pair.index]),
            persistSceneIds: targetIndexPairs.map((pair) => pair.id),
          }
        : persistSceneIdsForChangedScenes(canonicalScenes, derivedScenes)
      const { scenes: scenesToSend, persistSceneIds } = inferredChangeSet
      const putScript = persistSceneIds
        ? {
            ...derivedScript,
            script: { ...derivedScript?.script, scenes: scenesToSend },
          }
        : derivedScript
      // refreshLiveScript reads scriptRef at send time. Callers often set
      // React state only after this save returns, so the ref has to carry the
      // derived script or the PUT would replace it with the pre-edit snapshot.
      scriptRef.current = derivedScript

      const payload: Record<string, any> = {
        ...(persistSceneIds && persistSceneIds.length < derivedScenes.length
          ? { partialSceneBatch: true }
          : {}),
        metadata: {
          visionPhase: {
            script: putScript,
            scriptUpdatedAt,
            ...(updatedReviews ? { reviews: updatedReviews } : {}),
            ...(castAutoSync.changed ? { characters: castAutoSync.characters } : {}),
            ...(locationAutoSync.changed
              ? {
                  references: {
                    ...(existingVisionPhase.references || {}),
                    locationReferences: locationAutoSync.locations,
                  },
                }
              : {}),
          },
        },
      }
      
      // Signal to the server which scenes were intentionally deleted.
      // Without this, the server's preservation logic re-adds any scene
      // whose ID is missing from the incoming payload.
      if (deletedSceneIds && deletedSceneIds.length > 0) {
        payload.deletedSceneIds = deletedSceneIds
        console.log('[saveScenesToDatabase] Including deletedSceneIds:', deletedSceneIds)
      }
      
      const response = await serializedProjectSave(
        payload,
        'saveScenesToDatabase',
        { refreshLiveScript: true, mintScriptUpdatedAt: true, persistSceneIds }
      )
      
      if (!response.ok) {
        const errorText = await response.text()
        console.error('[saveScenesToDatabase] Error response:', errorText)
        throw new Error(`Failed to save: ${response.status} ${errorText}`)
      }
      
      const putAck = await response.json().catch(() => null)
      if (typeof putAck?.scriptUpdatedAt === 'string' && metadataToPersist?.visionPhase) {
        metadataToPersist.visionPhase.scriptUpdatedAt = putAck.scriptUpdatedAt
      }
      if (!putAck?.staleScriptWriteBlocked) {
        const syncedAt = !putAck?.skippedNoOp
          ? typeof putAck?.scriptUpdatedAt === 'string'
            ? putAck.scriptUpdatedAt
            : scriptUpdatedAt
          : undefined
        updateProjectState((prevVision) => ({
          script: derivedScript,
          scenes: derivedScenes,
          ...(syncedAt ? { scriptUpdatedAt: syncedAt } : {}),
          ...(updatedReviews ? { reviews: updatedReviews } : {}),
          ...(castAutoSync.changed ? { characters: castAutoSync.characters } : {}),
          ...(locationAutoSync.changed
            ? {
                references: {
                  ...(prevVision.references || {}),
                  locationReferences: locationAutoSync.locations,
                },
              }
            : {}),
        }))
      }
      return { metadata: metadataToPersist }
      
    } catch (error) {
      console.error('[saveScenesToDatabase] Failed to save scenes:', error)
      try {
        const { toast } = require('sonner')
        toast.error(`Failed to save changes: ${error instanceof Error ? error.message : 'Unknown error'}`)
      } catch {}
      throw error // Re-throw to let caller know it failed
    }
  }

  // The session identity is the only one the server can resolve. Minting a
  // random UUID here (the previous behaviour) produced an id that matched no
  // user row, so server-written notifications could never be read back.
  const getUserId = () => {
    const sessionUser = session?.user as { id?: string; email?: string } | undefined
    const sessionKey = sessionUser?.id || sessionUser?.email
    if (sessionKey) return sessionKey
    if (typeof window !== 'undefined') {
      return localStorage.getItem('authUserId') || ''
    }
    return ''
  }

  const sceneProductionReferencesMap = useMemo(() => {
    const defaultReferences: SceneProductionReferences = {
      characters,
      sceneReferences,
      objectReferences,
      locationReferences,
    }
    const scriptScenes = script?.script?.scenes || scenes || []
    const referencesMap: Record<string, SceneProductionReferences> = {}
    scriptScenes.forEach((scene: any, idx: number) => {
      const sceneId = scene.id || `scene-${idx}`
      referencesMap[sceneId] = defaultReferences
    })
    Object.keys(sceneProductionState).forEach((sceneId) => {
      if (!referencesMap[sceneId]) {
        referencesMap[sceneId] = defaultReferences
      }
    })
    return referencesMap
  }, [
    characters,
    sceneReferences,
    objectReferences,
    locationReferences,
    script?.script?.scenes,
    scenes,
    sceneProductionState,
  ])

  const characterSpellingAudit = useMemo(
    () => detectCharacterSpellingIssues(characters, script?.script?.scenes || []),
    [characters, script?.script?.scenes]
  )

  const duplicateCastCount = characterSpellingAudit.issueCount

  const backdropCharacters = useMemo(
    () =>
      characters.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        appearance: c.appearance,
      })),
    [characters]
  )

  // Production Agent ("Production Builder") state & orchestrator
  const [productionBuilderOpen, setProductionBuilderOpen] = useState(false)
  const [productionBuilderLaunchContext, setProductionBuilderLaunchContext] =
    useState<ProductionBuilderLaunchContext | null>(null)
  const [productionAgentState, setProductionAgentState] =
    useState<ProductionAgentDockState | null>(null)
  const productionAgentAbortRef = useRef<AbortController | null>(null)
  const productionCheckpointResolverRef = useRef<((approved: boolean) => void) | null>(
    null
  )
  const resumableProductionOptionsRef = useRef<ProductionBuilderOptions | null>(null)

  useEffect(() => {
    const onOpenBuilderEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<ProductionBuilderLaunchContext | undefined>)?.detail
      setProductionBuilderLaunchContext(detail ?? null)
      setProductionBuilderOpen(true)
    }
    window.addEventListener('sceneflow:open-production-builder', onOpenBuilderEvent)
    return () =>
      window.removeEventListener('sceneflow:open-production-builder', onOpenBuilderEvent)
  }, [])

  // Restore any active server-durable Production Agent job (or local interrupted checkpoint) after page reload
  useEffect(() => {
    if (!projectId) return
    let cancelled = false

    const restore = async () => {
      try {
        const res = await fetch(
          `/api/production/agent/start?projectId=${encodeURIComponent(projectId)}`,
          { cache: 'no-store' }
        )
        if (res.ok) {
          const data = await res.json().catch(() => null)
          const active = data?.activeJob
          if (!cancelled && active?.jobId) {
            setProductionAgentState({
              visible: true,
              running: true,
              finished: false,
              interrupted: false,
              serverJobId: active.jobId,
              isServerDurable: true,
              startedAt: Date.now(),
              stage: active.stage && active.stage !== 'done' ? active.stage : 'previs',
              subtitle:
                active.lastSubtitle || 'Reconnected to server-durable Production Agent run…',
              progressPct: typeof active.progress === 'number' ? active.progress : 5,
              telemetry: active.telemetry || {
                scenesCompleted: 0,
                totalScenes: 0,
                stillsGenerated: 0,
                audioTracksGenerated: 0,
                clipsGenerated: 0,
                shotsOptimized: 0,
                failedShotsRerun: 0,
                creativeFallbacksUsed: 0,
                scenesRendered: 0,
                errors: [],
              },
              checkpointGate: active.awaitingCheckpoint || null,
            })
            return
          }
        }
      } catch {
        /* fallback to local checkpoint */
      }

      if (cancelled) return
      const saved = loadProductionAgentCheckpoint(projectId)
      if (!saved) return
      if (saved.status === 'interrupted' || (saved.status === 'failed' && saved.telemetry.errors.length > 0)) {
        resumableProductionOptionsRef.current = { ...saved.options, missingOnly: true }
        setProductionAgentState({
          visible: true,
          running: false,
          finished: saved.status === 'failed',
          interrupted: saved.status === 'interrupted',
          startedAt: saved.startedAt,
          stage: saved.stage,
          subtitle:
            saved.status === 'interrupted'
              ? `Interrupted during ${saved.stage} (${saved.progressPct}%)`
              : saved.subtitle,
          progressPct: saved.progressPct,
          telemetry: saved.telemetry,
          checkpointGate: null,
        })
      }
    }

    void restore()
    return () => {
      cancelled = true
    }
  }, [projectId])

  // Live poll active server-durable Production Agent job
  const activeServerProductionJobId = productionAgentState?.serverJobId ?? null
  const activeServerProductionRunning = Boolean(
    productionAgentState?.running && activeServerProductionJobId
  )
  useEffect(() => {
    if (!activeServerProductionJobId || !activeServerProductionRunning) return
    let cancelled = false
    const poll = async () => {
      try {
        const res = await fetch(
          `/api/production/agent/${encodeURIComponent(activeServerProductionJobId)}`,
          { cache: 'no-store' }
        )
        if (!res.ok || cancelled) return
        const data = await res.json().catch(() => null)
        if (!data?.job || cancelled) return
        const status = String(data.job.status || '')
        const isTerminal =
          status === 'completed' || status === 'failed' || status === 'cancelled'
        const w = data.worker
        const nextTelemetry = data.telemetry
        setProductionAgentState((prev) => {
          if (!prev) return prev
          return {
            ...prev,
            running: !isTerminal,
            finished: isTerminal,
            interrupted: false,
            stage: w?.stage && w.stage !== 'done' ? w.stage : prev.stage,
            subtitle:
              status === 'failed'
                ? data.job.error || 'Production Agent failed'
                : status === 'cancelled'
                  ? 'Production Agent cancelled'
                  : w?.lastSubtitle || prev.subtitle,
            progressPct:
              status === 'completed'
                ? 100
                : typeof data.job.progress === 'number'
                  ? data.job.progress
                  : prev.progressPct,
            telemetry: nextTelemetry || prev.telemetry,
            checkpointGate: isTerminal ? null : w?.awaitingCheckpoint || null,
          }
        })
        if (isTerminal) {
          if (status === 'completed') {
            toast.success('Server-durable Production Agent run complete!')
          } else if (status === 'failed') {
            toast.error(data.job.error || 'Production Agent run failed')
          }
        }
      } catch {
        /* non-fatal poll */
      }
    }
    void poll()
    const id = window.setInterval(() => {
      void poll()
    }, 4000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [activeServerProductionJobId, activeServerProductionRunning])

  const handleStartProductionAgent = useCallback(
    async (options: ProductionBuilderOptions) => {
      const liveProject = projectRef.current || project
      const activeProjectId = liveProject?.id || projectId
      if (!activeProjectId) {
        toast.error('Save or load the project before starting the Production Agent.')
        return
      }
      setProductionBuilderOpen(false)
      void ensureBrowserNotificationPermission()

      const abortController = new AbortController()
      productionAgentAbortRef.current = abortController

      const initialTelemetry = {
        scenesCompleted: 0,
        totalScenes: options.selectedSceneIndices.length,
        stillsGenerated: 0,
        audioTracksGenerated: 0,
        clipsGenerated: 0,
        shotsOptimized: 0,
        failedShotsRerun: 0,
        creativeFallbacksUsed: 0,
        scenesRendered: 0,
        errors: [] as string[],
      }

      setProductionAgentState({
        visible: true,
        running: true,
        finished: false,
        startedAt: Date.now(),
        stage: options.stages[0] || 'previs',
        subtitle: `Starting Production Agent across ${options.selectedSceneIndices.length} scene${options.selectedSceneIndices.length === 1 ? '' : 's'}…`,
        progressPct: 4,
        telemetry: initialTelemetry,
        checkpointGate: null,
      })

      // Prefer Server-Durable Inngest execution when enabled (survives laptop sleep / tab close)
      if (options.runOnServer !== false) {
        try {
          const startRes = await fetch('/api/production/agent/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              projectId: activeProjectId,
              options,
            }),
          })
          const startData = await startRes.json().catch(() => ({}))
          if (startRes.status === 402 || startRes.status === 403) {
            setProductionAgentState(null)
            toast.error(startData.error || 'Credit cap or workspace permission blocked this run.')
            return
          }
          if (startRes.ok && startData.jobId && (startData.dispatched || startData.alreadyRunning)) {
            setProductionAgentState((prev) =>
              prev
                ? {
                    ...prev,
                    serverJobId: startData.jobId,
                    isServerDurable: true,
                    subtitle: startData.alreadyRunning
                      ? 'Reconnected to active server-durable Production Agent run'
                      : 'Running durably on server — safe to close tab or switch projects',
                  }
                : prev
            )
            toast.success(
              startData.alreadyRunning
                ? 'Reconnected to running server Production Agent'
                : 'Production Agent launched on server — safe to close this tab!'
            )
            return
          }
        } catch (serverErr) {
          console.warn(
            '[ProductionAgent] Server start unavailable; falling back to in-browser runner:',
            serverErr
          )
        }
      }

      try {
        const finalTelemetry = await runProductionAgent(options, {
          projectId: activeProjectId,
          projectTitle: liveProject?.title || scriptRef.current?.title || script?.title || 'Project',
          signal: abortController.signal,
          ensureSceneDirection: async (sceneIndex) => {
            const currentScenes =
              scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []
            const scene = currentScenes[sceneIndex]
            if (!scene) return
            const hasDir = Boolean(
              scene?.sceneDirection &&
                scene.sceneDirection.camera &&
                scene.sceneDirection.scene
            )
            const needsRefresh = Boolean(scene?.shotDirectionNeedsRefresh)
            if (!hasDir || needsRefresh || !options.missingOnly) {
              const res = await fetch('/api/scene/generate-direction', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  projectId: activeProjectId,
                  sceneIndex,
                  scene,
                }),
                signal: abortController.signal,
              })
              if (res.ok) {
                const data = await res.json().catch(() => null)
                const direction = data?.sceneDirection || data?.direction
                if (direction) {
                  const updatedScenes = [...currentScenes]
                  updatedScenes[sceneIndex] = {
                    ...updatedScenes[sceneIndex],
                    sceneDirection: direction,
                  }
                  const nextScript = scriptRef.current?.script
                    ? {
                        ...scriptRef.current,
                        script: { ...scriptRef.current.script, scenes: updatedScenes },
                      }
                    : { ...scriptRef.current, scenes: updatedScenes }
                  await handleScriptChange(nextScript)
                }
              }
            }

            // Ensure Shot Direction Agent runs for scenes whose script was revised or whose beats lack shot direction
            const latestScenes =
              scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []
            const latestScene = latestScenes[sceneIndex]
            if (!latestScene) return
            const activeBeats = getSceneBeats(latestScene).filter((b) => !b?.excluded)
            const missingShotDir = activeBeats.some(
              (b) => !b?.beatDirection?.shotType && !b?.beatDirection?.frozenMoment
            )
            if (
              activeBeats.length > 0 &&
              (needsRefresh || missingShotDir || !options.missingOnly)
            ) {
              try {
                const shotRes = await requestSceneShotDirection({
                  projectId: activeProjectId,
                  sceneIndex,
                  force: needsRefresh || !options.missingOnly,
                  signal: abortController.signal,
                })
                if (shotRes.scene) {
                  const refreshedScenes = [
                    ...(scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []),
                  ]
                  refreshedScenes[sceneIndex] = mergeScenePreservingMedia(
                    refreshedScenes[sceneIndex],
                    {
                      ...(shotRes.scene as Record<string, any>),
                      shotDirectionNeedsRefresh: false,
                    }
                  )
                  const nextScript = scriptRef.current?.script
                    ? {
                        ...scriptRef.current,
                        script: { ...scriptRef.current.script, scenes: refreshedScenes },
                      }
                    : { ...scriptRef.current, scenes: refreshedScenes }
                  await handleScriptChange(nextScript)
                }
              } catch (err) {
                console.warn('[ProductionAgent] Shot direction warning for scene', sceneIndex + 1, err)
              }
            }
          },
          ensureSceneReferences: async (sceneIndex) => {
            try {
              await handleExpressSceneReferences(sceneIndex)
              await referenceExpressJob.waitUntilSettled()
              await refreshReferencesFromServer()
            } catch {
              // Non-fatal if references already exist
            }
          },
          runSceneAudio: async (
            sceneIndex,
            { language: lang, missingOnly, concurrencyOverride, onlyKeys }
          ) => {
            const currentScenes =
              scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []
            const scene = currentScenes[sceneIndex]
            if (!scene) return { count: 0, rateLimitedItems: [], failedItems: [] }
            let generatedCount = 0
            const onlyKeySet = onlyKeys?.length ? new Set(onlyKeys) : null
            const rateLimitedItems: RateLimitedProductionItem[] = []
            const failedItems: Array<{ key: string; message: string }> = []

            const audioTasks: Array<{ key: string; run: () => Promise<void> }> = []

            const hasNarration =
              Boolean(scene?.narration) &&
              (!onlyKeySet || onlyKeySet.has('narration')) &&
              (!missingOnly ||
                Boolean(onlyKeySet) ||
                !(
                  scene?.narrationAudio?.[lang]?.url ||
                  (lang === 'en' && scene?.narrationAudioUrl)
                ))
            if (hasNarration) {
              audioTasks.push({
                key: 'narration',
                run: async () => {
                  await handleGenerateSceneAudio(sceneIndex, 'narration', undefined, undefined, lang)
                  generatedCount += 1
                },
              })
            }

            const dialogue = Array.isArray(scene?.dialogue) ? scene.dialogue : []
            const dialogueAudio = scene?.dialogueAudio?.[lang] || []
            for (let dIdx = 0; dIdx < dialogue.length; dIdx++) {
              const lineKey = `dialogue:${dIdx}`
              if (onlyKeySet && !onlyKeySet.has(lineKey)) continue
              const existingUrl = dialogueAudio[dIdx]?.audioUrl
              if (missingOnly && !onlyKeySet && existingUrl) continue
              const speaker = dialogue[dIdx]?.character
              audioTasks.push({
                key: lineKey,
                run: async () => {
                  await handleGenerateSceneAudio(sceneIndex, 'dialogue', speaker, dIdx, lang)
                  generatedCount += 1
                },
              })
            }

            // Bounded concurrency (default 3 for background agent, 1 during sequential recovery)
            const AUDIO_CONCURRENCY = Math.max(1, Math.min(6, concurrencyOverride ?? 3))
            let cursor = 0
            await Promise.all(
              Array.from({ length: Math.min(AUDIO_CONCURRENCY, audioTasks.length) }, async () => {
                while (cursor < audioTasks.length && !abortController.signal.aborted) {
                  const task = audioTasks[cursor++]
                  if (!task) break
                  try {
                    await task.run()
                  } catch (err) {
                    const message = err instanceof Error ? err.message : String(err ?? 'Audio generation failed')
                    if (isRateLimitProductionError(err)) {
                      const retryMatch = message.match(/(\d+)\s*(?:seconds?|secs?)/i)
                      rateLimitedItems.push({
                        kind: 'audio',
                        sceneIndex,
                        key: task.key,
                        retryAfterSec: retryMatch ? parseInt(retryMatch[1], 10) : undefined,
                        message,
                      })
                    } else {
                      failedItems.push({ key: task.key, message })
                    }
                  }
                }
              })
            )
            return {
              count: generatedCount,
              rateLimitedItems,
              failedItems,
            }
          },
          runSceneStills: async (
            sceneIndex,
            {
              language: lang,
              quality,
              includeEndFrames,
              missingOnly,
              generationMode,
              concurrencyOverride,
              failFastOnRateLimit,
              onlyKeys,
            }
          ) => {
            const currentScenes =
              scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []
            const scene = currentScenes[sceneIndex]
            if (!scene) return { count: 0, rateLimitedItems: [], failedItems: [] }
            const beats = getSceneBeats(scene)
            const activeBeats = beats.filter((b) => !b?.excluded)
            if (missingOnly && !onlyKeys?.length) {
              const hasMissingStill =
                activeBeats.length > 0
                  ? activeBeats.some(
                      (b) =>
                        (!b?.storyboardImageUrl && !b?.startFrameUrl) ||
                        (includeEndFrames && !b?.storyboardEndImageUrl)
                    )
                  : !scene?.imageUrl
              if (!hasMissingStill) {
                return { count: 0, rateLimitedItems: [], failedItems: [] }
              }
            }
            const expressOutcome = await handleExpressSceneGenerate(sceneIndex, lang, {
              scope: onlyKeys?.length ? 'selected' : missingOnly ? 'missing' : 'selected',
              includeEndFrames,
              selectedFrameKeys: onlyKeys ?? [],
              quality,
              generationMode: generationMode ?? 'standard',
              concurrencyOverride,
              failFastOnRateLimit,
              silentOverlay: true,
            })

            const rateLimitedItems: RateLimitedProductionItem[] = (
              expressOutcome?.rateLimitedFailures ?? []
            ).map((failure) => {
              const role = failure.frameRole ?? 'start'
              const resolvedKey =
                failure.frameKey ||
                (typeof failure.beatIndex === 'number' && beats[failure.beatIndex]?.beatId
                  ? beatFrameSlotKey(beats[failure.beatIndex].beatId!, role)
                  : typeof failure.beatIndex === 'number'
                    ? `beat-${failure.beatIndex}:${role}`
                    : 'scene-all')
              return {
                kind: 'still',
                sceneIndex: failure.sceneIndex ?? sceneIndex,
                key: resolvedKey,
                retryAfterSec: failure.retryAfterSec,
                message: failure.message ?? failure.error,
              }
            })

            const failedItems = [...(expressOutcome?.failedItems ?? [])]
            if (!expressOutcome && rateLimitedItems.length === 0 && failedItems.length === 0) {
              failedItems.push({
                key: 'scene-all',
                message: 'Stills run stopped before completing — check scene references or try Stills Agent',
              })
            }

            return {
              count: expressOutcome?.count ?? 0,
              rateLimitedItems,
              failedItems,
            }
          },
          ensureSceneSegments: async (sceneIndex) => {
            const currentScenes =
              scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []
            const scene = currentScenes[sceneIndex]
            const sceneId = String(
              scene?.id || scene?.sceneId || `scene-${sceneIndex}`
            )
            const beats = getSceneBeats(scene)
            let segments = sceneProductionStateRef.current[sceneId]?.segments ?? []

            if (beats.length > 0) {
              const existingBeatIds = new Set(
                segments
                  .map((s: any) => s?.beatId)
                  .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
              )
              const missingBeats = beats.filter((b) => b?.beatId && !existingBeatIds.has(b.beatId))
              for (const missingBeat of missingBeats) {
                if (abortController.signal.aborted) break
                await ensurePromoShotSegment(
                  sceneId,
                  missingBeat.beatId,
                  missingBeat.durationSeconds || 8
                )
              }
              if (missingBeats.length > 0) {
                segments = sceneProductionStateRef.current[sceneId]?.segments ?? []
              }
            }

            return segments.map((seg: any, idx: number): ProductionAgentShotDescriptor => {
              const beat = beats.find((b) => b.beatId === seg.beatId)
              const startFrameUrl =
                seg.startFrameUrl ||
                seg.references?.startFrameUrl ||
                beat?.storyboardImageUrl ||
                scene?.imageUrl
              const endFrameUrl =
                seg.endFrameUrl ||
                seg.references?.endFrameUrl ||
                beat?.storyboardEndImageUrl
              const hasClip = Boolean(
                seg.activeAssetUrl ||
                  seg.videoUrl ||
                  (Array.isArray(seg.takes) &&
                    seg.takes.some((t: any) => t?.assetUrl || t?.videoUrl))
              )
              return {
                segmentId: seg.segmentId,
                beatId: seg.beatId,
                sequenceIndex: typeof seg.sequenceIndex === 'number' ? seg.sequenceIndex : idx,
                label: seg.label || beat?.actionDescription || `Shot ${idx + 1}`,
                durationSec: seg.duration || beat?.durationSeconds || 6,
                hasClip,
                hasStartFrame: Boolean(startFrameUrl),
                hasEndFrame: Boolean(endFrameUrl),
                startFrameUrl,
                endFrameUrl,
                policyBlocked: Boolean(seg.lastContentPolicyFailure),
                directionOptimized: Boolean(beat?.beatDirection?.frozenMoment),
              }
            })
          },
          optimizeShotDirection: async ({ sceneIndex, beatId, policyCompliance }) => {
            await optimizePromoSourceShot({
              sceneIndex,
              beatId,
              policyBlocked: policyCompliance,
            })
          },
          generateSegmentClip: async ({
            sceneIndex,
            segmentId,
            mode,
            quality,
            sourceMethod,
            preferOmni,
            startFrameUrl,
            endFrameUrl,
            durationSec,
          }) => {
            const currentScenes =
              scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []
            const scene = currentScenes[sceneIndex]
            const sceneId = String(
              scene?.id || scene?.sceneId || `scene-${sceneIndex}`
            )
            const policy = resolveVideoGeneration({
              quality,
              mode,
              sourceMethod,
            })
            const effectiveMethodIsFrame =
              policy.sourceMethod === 'frame' ||
              (policy.sourceMethod === 'auto' && Boolean(startFrameUrl && endFrameUrl))
            const genMethod =
              effectiveMethodIsFrame
                ? startFrameUrl && endFrameUrl
                  ? 'FTV'
                  : startFrameUrl
                    ? 'I2V'
                    : 'T2V'
                : 'REF'
            const existingSeg = (sceneProductionStateRef.current[sceneId]?.segments ?? []).find(
              (s: any) => s?.segmentId === segmentId
            )
            const resolvedPrompt =
              existingSeg?.userEditedPrompt?.trim() ||
              existingSeg?.generatedPrompt?.trim() ||
              undefined
            const resolvedRefImages = Array.isArray(existingSeg?.references?.referenceImages)
              ? existingSeg.references.referenceImages
              : undefined
            await handleSegmentGenerate(
              sceneId,
              segmentId,
              genMethod === 'FTV' || genMethod === 'I2V' ? 'I2V' : 'T2V',
              {
                ...(resolvedPrompt ? { prompt: resolvedPrompt } : {}),
                ...(resolvedRefImages?.length ? { referenceImages: resolvedRefImages } : {}),
                videoProvider: policy.videoProvider,
                klingModel: policy.klingModel,
                klingQuality: policy.klingQuality,
                qualityTier: policy.qualityTier,
                resolution: policy.resolution,
                generationMethod: genMethod,
                ...(preferOmni !== undefined ? { preferOmni } : {}),
                startFrameUrl,
                endFrameUrl,
                duration: durationSec,
                allowPolicyFallback: mode === 'creative',
              }
            )
          },
          renderSceneMp4: async (sceneIndex) => {
            const currentScenes =
              scriptRef.current?.script?.scenes ?? scriptRef.current?.scenes ?? []
            const scene = currentScenes[sceneIndex]
            const sceneId = String(
              scene?.id || scene?.sceneId || `scene-${sceneIndex}`
            )
            const prod = sceneProductionStateRef.current[sceneId]
            if (prod?.renderedSceneUrl && options.missingOnly) {
              return prod.renderedSceneUrl
            }
            const readySegments = (prod?.segments ?? [])
              .filter((s: any) => Boolean(s?.activeAssetUrl || s?.videoUrl))
              .map((s: any, idx: number) => ({
                segmentId: s.segmentId,
                sequenceIndex: typeof s.sequenceIndex === 'number' ? s.sequenceIndex : idx,
                videoUrl: s.activeAssetUrl || s.videoUrl,
                startTime: s.startTime ?? idx * 8,
                endTime: s.endTime ?? (idx + 1) * 8,
                duration: s.duration ?? 8,
              }))
            if (readySegments.length === 0) {
              return prod?.renderedSceneUrl || undefined
            }
            try {
              const res = await fetch(`/api/scene/${sceneId}/render`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  projectId: activeProjectId,
                  sceneId,
                  sceneNumber: sceneIndex + 1,
                  resolution: options.quality === 'final' ? '1080p' : '720p',
                  audioConfig: {
                    includeNarration: true,
                    includeDialogue: true,
                    includeMusic: true,
                    includeSfx: true,
                    includeSegmentAudio: true,
                    language: options.language || 'en',
                  },
                  segments: readySegments,
                }),
              })
              if (!res.ok) return prod?.renderedSceneUrl || undefined
              const queued = await res.json().catch(() => null)
              if (queued?.downloadUrl || queued?.outputUrl) {
                return queued.downloadUrl || queued.outputUrl
              }
              const jobId = queued?.jobId
              if (!jobId) return prod?.renderedSceneUrl || undefined
              // Poll up to 4 minutes for Cloud Run scene MP4 render completion
              for (let poll = 0; poll < 48; poll++) {
                if (abortController.signal.aborted) break
                await new Promise((r) => setTimeout(r, 5000))
                const statusRes = await fetch(`/api/scene/${sceneId}/render?jobId=${encodeURIComponent(jobId)}`)
                if (!statusRes.ok) continue
                const statusData = await statusRes.json().catch(() => null)
                if (statusData?.status === 'completed' || statusData?.status === 'COMPLETED') {
                  return statusData.downloadUrl || statusData.outputUrl || prod?.renderedSceneUrl || undefined
                }
                if (statusData?.status === 'failed' || statusData?.status === 'FAILED') {
                  break
                }
              }
            } catch {
              // Non-fatal; return any previously rendered URL
            }
            return prod?.renderedSceneUrl || undefined
          },
          assembleMasterStream: async ({ language: lang, streamType }) => {
            if (streamType === 'animatic') {
              await handleGenProjectVideo(lang)
              return exportedAnimaticUrl || undefined
            }
            const readyStream = projectStreams.find(
              (s) => s.language === lang && s.mp4Url
            )
            return readyStream?.mp4Url || exportedAnimaticUrl || undefined
          },
          mintScreeningLink: async ({ stage, language: lang }) => {
            const res = await fetch('/api/vision/create-share-link', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                projectId: activeProjectId,
                linkType: 'screening-room',
                language: lang,
                playbackMode: stage === 'promo' ? 'promo' : 'stream',
                viewOnly: false,
              }),
            })
            if (!res.ok) return undefined
            const data = await res.json().catch(() => null)
            return data?.shareUrl || undefined
          },
          runPromoStage: async ({ language: lang }) => {
            const planRes = await fetch('/api/publish/promo/scene', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                projectId: activeProjectId,
                action: 'plan',
                targetDurationSec: 60,
                language: lang,
                aspect: '16:9',
              }),
            })
            const rawPlanText = await planRes.text()
            if (!planRes.ok) return undefined
            let planData: ReturnType<typeof parsePromoSceneResponse> | null = null
            try {
              planData = parsePromoSceneResponse(planRes.status, rawPlanText, 'Promo plan failed')
            } catch {
              return undefined
            }
            if (planData?.publishing) {
              handlePromoServerPersisted({ publishing: planData.publishing })
            }
            const beatPlan = Array.isArray(planData?.beatPlan)
              ? planData.beatPlan
              : []
            if (beatPlan.length > 0) {
              await handleRunPromoAgent({
                beatPlan,
                targetDurationSec: 60,
                language: lang,
                aspectRatio: '16:9',
              })
            }
            return undefined
          },
          onNotify: async (notification) => {
            // 1. Persist to Notifications DB + Web Push
            try {
              await fetch('/api/notifications', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  projectId: activeProjectId,
                  type:
                    notification.kind === 'run_completed'
                      ? 'job_completed'
                      : notification.kind === 'run_failed'
                        ? 'job_failed'
                        : 'job_progress',
                  title: notification.title,
                  message: notification.message,
                  metadata: {
                    screeningUrl: notification.screeningUrl,
                    stage: notification.stage,
                    sceneNumber: notification.sceneNumber,
                  },
                }),
              })
            } catch {}

            // 2. Browser OS notification when tab is hidden
            notifyIfHidden({
              title: notification.title,
              body: notification.message,
              tag: `production-agent-${activeProjectId}`,
            })

            // 3. In-app toast with direct Screening Room link
            if (notification.screeningUrl) {
              toast.success(notification.title, {
                description: notification.message,
                action: {
                  label: 'Open Screening Room',
                  onClick: () => {
                    window.open(notification.screeningUrl, '_blank', 'noopener,noreferrer')
                  },
                },
              })
            } else {
              toast.info(notification.title, {
                description: notification.message,
              })
            }
          },
          onProgress: (update) => {
            saveProductionAgentCheckpoint({
              projectId: activeProjectId,
              status: 'running',
              options,
              stage: update.stage,
              subtitle: update.subtitle,
              progressPct: update.progressPct,
              telemetry: update.telemetry,
              startedAt: Date.now(),
              updatedAt: Date.now(),
            })
            setProductionAgentState((prev) =>
              prev
                ? {
                    ...prev,
                    interrupted: false,
                    stage: update.stage,
                    subtitle: update.subtitle,
                    progressPct: update.progressPct,
                    telemetry: update.telemetry,
                  }
                : prev
            )
          },
          awaitCheckpoint: (gate) =>
            new Promise<boolean>((resolve) => {
              productionCheckpointResolverRef.current = resolve
              setProductionAgentState((prev) =>
                prev ? { ...prev, checkpointGate: gate } : prev
              )
            }),
        })

        clearProductionAgentCheckpoint(activeProjectId)
        setProductionAgentState((prev) =>
          prev
            ? {
                ...prev,
                running: false,
                finished: true,
                interrupted: false,
                progressPct: 100,
                checkpointGate: null,
                subtitle:
                  finalTelemetry.errors.length > 0
                    ? `Completed with ${finalTelemetry.errors.length} note(s)`
                    : `Production complete (${finalTelemetry.scenesCompleted} scenes built)`,
                telemetry: finalTelemetry,
              }
            : prev
        )
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Production Agent stopped'
        saveProductionAgentCheckpoint({
          projectId: activeProjectId,
          status: 'failed',
          options,
          stage: options.stages[0] || 'previs',
          subtitle: msg,
          progressPct: 100,
          telemetry: {
            ...initialTelemetry,
            errors: [msg],
          },
          startedAt: Date.now(),
          updatedAt: Date.now(),
        })
        setProductionAgentState((prev) =>
          prev
            ? {
                ...prev,
                running: false,
                finished: true,
                checkpointGate: null,
                subtitle: msg,
                telemetry: {
                  ...prev.telemetry,
                  errors: [...prev.telemetry.errors, msg],
                },
              }
            : prev
        )
      }
    },
    [
      project?.id,
      projectId,
      project?.title,
      script?.title,
      handleScriptChange,
      handleExpressSceneReferences,
      handleGenerateSceneAudio,
      handleExpressSceneGenerate,
      ensurePromoShotSegment,
      optimizePromoSourceShot,
      handleSegmentGenerate,
      handleGenProjectVideo,
      exportedAnimaticUrl,
      projectStreams,
      handleRunPromoAgent,
    ]
  )

  if (!mounted || !initialLoadComplete) {
    return (
      <VisionLoadingOverlay
        visible
        title={!mounted ? tStudio('initializing') : tStudio('opening')}
      />
    )
  }

  if (!project) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-950 px-4 py-12 text-gray-100">
        <div className="w-full max-w-lg rounded-2xl border border-red-500/30 bg-gray-900/90 p-6 shadow-2xl space-y-4">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-red-500/15 p-2 text-red-400 shrink-0">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="space-y-1.5 min-w-0">
              <h2 className="text-base font-semibold text-white">Unable to Load Project</h2>
              <p className="text-sm text-gray-300 leading-relaxed">
                {projectLoadError?.message || 'The project could not be loaded from the database.'}
              </p>
              {projectLoadError?.details && (
                <p className="text-xs text-gray-400 font-mono bg-gray-950/80 border border-gray-800 rounded-lg px-3 py-2 break-words">
                  {projectLoadError.details}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push('/dashboard/projects')}
              className="border-gray-700 text-gray-200 hover:bg-gray-800"
            >
              Back to Projects
            </Button>
            <Button
              size="sm"
              onClick={() => void loadProject()}
              className="bg-cyan-600 hover:bg-cyan-500 text-white"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              Retry
            </Button>
          </div>
        </div>
      </div>
    )
  }

  // Extract Blueprint data for header display
  const filmTreatment = project?.metadata?.filmTreatmentVariant
  const projectTitle = filmTreatment?.title || project?.title || tStudio('untitledProject')
  const projectLogline = filmTreatment?.logline || project?.description
  const projectDuration = filmTreatment?.total_duration_seconds 
    ? `${Math.floor(filmTreatment.total_duration_seconds / 60)}:${String(filmTreatment.total_duration_seconds % 60).padStart(2, '0')}`
    : null

  return (
    <div className="h-full min-h-0 flex flex-col bg-slate-950 text-slate-50 overflow-hidden overflow-x-hidden max-w-full">
      {isHydratingImages && (
        <div
          className="fixed bottom-4 right-4 z-[80] flex items-center gap-2 rounded-full border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-slate-200 shadow-lg backdrop-blur-sm"
          role="status"
          aria-live="polite"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
          {tStudio('loadingImages')}
        </div>
      )}
      
      {/* Workflow Navigation Header */}
      <header className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-800 bg-slate-950/90 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="hidden sm:flex items-center gap-1.5 shrink-0" aria-hidden="true">
            <Video className="w-3.5 h-3.5 text-indigo-400" />
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {tStudio('productionLabel')}
            </span>
          </div>

          <div
            role="tablist"
            aria-label={tStudio('viewsAriaLabel')}
            className="inline-flex max-w-full gap-1 rounded-xl p-1 border border-slate-800 bg-slate-900/90 overflow-x-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={productionView === 'studio'}
              onClick={() => setProductionViewWithUrl('studio')}
              className={`flex shrink-0 items-center gap-2 h-8 px-3.5 rounded-lg text-sm font-semibold transition-colors ${
                productionView === 'studio'
                  ? 'bg-slate-800 text-indigo-200 shadow-sm ring-1 ring-indigo-500/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Clapperboard className="w-4 h-4" />
              <span>{tStudio('viewStudio')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={productionView === 'screening'}
              onClick={() => setProductionViewWithUrl('screening')}
              className={`flex shrink-0 items-center gap-2 h-8 px-3.5 rounded-lg text-sm font-semibold transition-colors ${
                productionView === 'screening'
                  ? 'bg-slate-800 text-indigo-200 shadow-sm ring-1 ring-indigo-500/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Play className="w-4 h-4" />
              <span>{tStudio('viewScreening')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={productionView === 'streams'}
              onClick={() => setProductionViewWithUrl('streams')}
              className={`flex shrink-0 items-center gap-2 h-8 px-3.5 rounded-lg text-sm font-semibold transition-colors ${
                productionView === 'streams'
                  ? 'bg-slate-800 text-indigo-200 shadow-sm ring-1 ring-indigo-500/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>{tStudio('viewStreams')}</span>
            </button>
          </div>
        </div>
        
        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="agent"
            size="sm"
            data-testid="header-multilang-agent-btn"
            onClick={() => setMultilanguageAgentOpen(true)}
            title="Open Multi-Language Agent — Add translated dialogue, narration cues & language streams after baseline 4K or Full Motion"
            className="h-8 rounded-full font-semibold"
          >
            {multilanguageAgentRunning ? (
              <Loader2 className="w-4 h-4 mr-1.5 text-indigo-300 animate-spin" />
            ) : (
              <Languages className="w-4 h-4 mr-1.5 text-indigo-300" />
            )}
            <span className="hidden md:inline">Multi-Language Agent</span>
            <span className="md:hidden">Languages</span>
          </Button>
          <Button
            type="button"
            variant="agent"
            size="sm"
            onClick={() => setProductionBuilderOpen(true)}
            title="Open Production Agent — Build Stills, Clips, Scenes, Master & Screening Link autonomously"
            className="h-8 rounded-full border-indigo-400/50 bg-gradient-to-r from-indigo-600/25 to-cyan-500/20 text-indigo-100 hover:from-indigo-600/35 hover:to-cyan-500/30 font-semibold"
          >
            {productionAgentState?.running ? (
              <Loader2 className="w-4 h-4 mr-1.5 text-cyan-300 animate-spin" />
            ) : (
              <Bot className="w-4 h-4 mr-1.5 text-cyan-300" />
            )}
            <span className="hidden sm:inline">Production Agent</span>
            <span className="sm:hidden">Agent</span>
          </Button>
          <Link href={`/dashboard/studio/${projectId}`} className="shrink-0">
            <Button
              variant="outline"
              size="sm"
              aria-label={tStudio('backToBlueprint')}
              className="h-8 rounded-full border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 hover:text-emerald-200 hover:border-emerald-400/50"
            >
              <ArrowLeft className="w-4 h-4 mr-1.5" />
              <span className="hidden sm:inline">{tStudio('backToBlueprint')}</span>
              <span className="sm:hidden">{tStudio('blueprintShort')}</span>
            </Button>
          </Link>
          <NotificationCenter />
        </div>
      </header>
      
      <div className="flex-1 min-h-0 overflow-hidden overflow-x-hidden px-4 py-1 max-w-full min-w-0">
        <div className="h-full max-w-full min-w-0 overflow-x-hidden flex flex-col">
          <div className="flex-1 min-h-0 h-full flex flex-col overflow-hidden px-4 pt-2 min-w-0 w-full overflow-x-hidden">
              {showScriptImportOnboarding && (
                <div className="shrink-0">
                <ScriptImportOnboardingBanner
                  onOpenScriptReview={() => setShowReviewModal(true)}
                  onOpenStoryboard={() => openScreeningRoomFromVisionUi()}
                  onDismiss={handleDismissImportOnboarding}
                  isDismissing={isDismissingImportOnboarding}
                />
                </div>
              )}
              <div className="flex-1 min-h-0 h-full flex flex-col min-w-0">
              {productionView === 'studio' && (
              <ScriptPanel 
                script={script}
                onScriptChange={handleScriptChange}
                isUpdatingPrompts={isUpdatingScriptPrompts}
                onAudioSlotSaved={handleAudioSlotSaved}
                isGenerating={isGenerating}
                onExpandScene={expandScene}
                onExpandAllScenes={expandAllScenes}
                onGenerateSceneImage={handleGenerateSceneImage}
                characters={characters}
                projectId={projectId}
                projectMetadata={(project?.metadata ?? null) as Record<string, unknown> | null}
                visualStyle={project?.tone || project?.metadata?.filmTreatmentVariant?.tone}
                projectAspectRatio={lockedAspectRatio}                                                                        
                validationWarnings={validationWarnings}
                validationInfo={validationInfo}
                onDismissValidationWarning={handleDismissValidationWarning}
                onGenerateSceneAudio={handleGenerateSceneAudio}
                pendingSpeakerAssign={pendingSpeakerAssign}
                onPendingSpeakerAssignHandled={() => setPendingSpeakerAssign(null)}
                pendingSceneReferencesIndex={pendingSceneReferencesIndex}
                onPendingSceneReferencesHandled={() => setPendingSceneReferencesIndex(null)}
                pendingDirectShot={pendingDirectShot}
                onPendingDirectShotHandled={() => setPendingDirectShot(null)}
                pendingWorkflowTab={pendingSceneWorkflowTab}
                onPendingWorkflowTabHandled={() => setPendingSceneWorkflowTab(null)}
                onOpenDirectShot={focusStudioShot}
                onGenerateLanguageStream={handleGenerateLanguageStream}
                isGeneratingAudio={isGeneratingAudio}
                productionReadiness={productionReadiness}
                projectTitle={projectTitle}
                projectLogline={projectLogline}
                projectDuration={projectDuration || undefined}
                seriesInfo={seriesInfo}
                productionProgressSlot={
                  <SceneProgressDashboard
                    scenes={sceneProgressItems}
                    bookmarkedSceneId={sceneBookmark?.sceneId}
                    selectedSceneId={
                      selectedSceneIndex !== null
                        ? (script?.script?.scenes?.[selectedSceneIndex]?.id ||
                           script?.script?.scenes?.[selectedSceneIndex]?.sceneId ||
                           `scene-${selectedSceneIndex}`)
                        : undefined
                    }
                    onSelectScene={(sceneId) => {
                      const scenes = script?.script?.scenes || []
                      const idx = scenes.findIndex(
                        (s: any, i: number) =>
                          (s.id || s.sceneId || `scene-${i}`) === sceneId
                      )
                      if (idx !== -1) {
                        setSelectedSceneIndex(idx)
                      }
                    }}
                    className="mb-3"
                  />
                }
                onPlayScript={() => openScreeningRoomFromVisionUi()}
                onOpenScreeningRoom={openScreeningRoomAtScene}
                onAddScene={handleAddScene}
                onDeleteScene={handleDeleteScene}
                onReorderScenes={handleReorderScenes}
                onReorderBeats={handleReorderBeats}
                onEditScene={handleEditScene}
                onEditSceneWithRecommendations={handleEditSceneWithRecommendations}
                onPolishScene={handlePolishScene}
                polishingSceneIndex={polishingSceneIndex}
                revealPolishSceneIndex={revealPolishSceneIndex}
                onTogglePolishRecommendation={handleTogglePolishRecommendation}
                recentlyUpdatedSceneIndex={recentlyUpdatedSceneIndex}
                focusedSceneIndex={focusedSceneIndex}
                onJumpToImpactScene={handleJumpToSceneFromReview}
                onToggleAudienceRecommendation={handleToggleAudienceRecommendation}
                onUpdateSceneAudio={handleUpdateSceneAudio}
                onDeleteSceneAudio={handleDeleteSceneAudio}
                onEnhanceSceneContext={handleEnhanceSceneContext}
                onUpdateAudioStartTime={handleUpdateAudioStartTime}
                onGenerateSceneScore={handleGenerateSceneScore}
                generatingScoreFor={generatingScoreFor}
                getScoreColorClass={getScoreColorClass}
                directorScore={directorReview?.overallScore}                audienceScore={audienceReview?.overallScore}
                onGenerateReviews={handleGenerateReviews}
                isGeneratingReviews={isGeneratingReviews}
                onCancelReviews={() => void scriptAnalysisJob.cancel()}
                onShowReviews={handleAudienceHeaderClick}
                onOpenReferences={() => openReferenceLibrary('cast')}
                characterSpellingIssueCount={characterSpellingAudit.issueCount}
                onOpenUnifyCharacterNames={() => setMergeDialogOpen(true)}
                onOpenPromo={openPromo}
                onOpenProductionBuilder={() => setProductionBuilderOpen(true)}
                isProductionAgentRunning={Boolean(productionAgentState?.running)}
                directionReadiness={directionReadiness}
                onUpdateAllDirections={handleUpdateAllDirections}
                isUpdatingAllDirections={isUpdatingAllDirections}
                onShowTreatmentReview={() => setShowTreatmentReview(true)}
                onOpenGlobalArtStyle={() => setGlobalArtStyleDialogOpen(true)}
                onRefactorFoundation={() => handleRefactorFoundation('artStyle')}
                hasBYOK={!!byokSettings?.videoProvider}
                onOpenBYOK={() => setShowBYOKSettings(true)}
                generatingDirectionFor={generatingDirectionFor}
                onGenerateAllCharacters={generateCharacters}
                sceneProductionData={sceneProductionState}
                sceneProductionReferences={sceneProductionReferencesMap}
                onInitializeSceneProduction={handleInitializeSceneProduction}
                onSegmentPromptChange={handleSegmentPromptChange}
                onSegmentKeyframeChange={handleSegmentKeyframeChange}
                onSegmentDialogueAssignmentChange={handleSegmentDialogueAssignmentChange}
                onSegmentActionChange={handleSegmentActionChange}
                onSegmentGenerate={handleSegmentGenerate}
                onSegmentUpload={handleSegmentUpload}
                onSegmentAnimaticSettingsChange={handleSegmentAnimaticSettingsChange}
                onRenderedSceneUrlChange={handleRenderedSceneUrlChange}
                onProductionDataChange={handleProductionDataChange}
                onResetSegments={async (sceneId) => {
                  try {
                    await applySceneProductionUpdate(sceneId, (current) => ({
                      ...current,
                      segments: [],
                      isSegmented: false
                    }))
                    const { toast } = require('sonner')
                    toast.success('Shots reset successfully')
                  } catch (error) {
                    console.error('Failed to reset shots:', error)
                    const { toast } = require('sonner')
                    toast.error('Failed to reset shots')
                  }
                }}
                onAddSegment={handleAddSegment}
                onAddFullSegment={handleAddFullSegment}
                onDeleteSegment={handleDeleteSegment}
                onSegmentResize={handleSegmentResize}
                onApplyIntelligentAlignment={handleApplyIntelligentAlignment}
                onReorderSegments={handleReorderSegments}
                onAudioClipChange={handleAudioClipChange}
                onCleanupStaleAudioUrl={handleCleanupStaleAudioUrl}
                onAddEstablishingShot={handleAddEstablishingShot}
                onEstablishingShotStyleChange={handleEstablishingShotStyleChange}
                onBackdropVideoGenerated={handleBackdropVideoGenerated}
                onGenerateEndFrame={handleGenerateEndFrame}
                onEndFrameGenerated={handleEndFrameGenerated}
                onSelectTake={handleSelectTake}
                onDeleteTake={handleDeleteTake}
                onGenerateSegmentFrames={handleGenerateSegmentFrames}
                onEditFrame={handleEditFrame}
                onUploadFrame={handleUploadFrame}
                generatingFrameForSegment={generatingFrameForSegment}
                generatingFramePhase={generatingFramePhase}
                sceneAudioTracks={{}}
                  bookmarkedScene={sceneBookmark}
                  onBookmarkScene={handleBookmarkScene}
                  onJumpToBookmark={handleJumpToBookmark}
                  onMarkWorkflowComplete={handleMarkWorkflowComplete}
                  onDismissStaleWarning={handleDismissStaleWarning}
                  onSyncPreVisToScript={handleSyncPreVisToScript}
                sceneReferences={sceneReferences}
                objectReferences={objectReferences}
                locationReferences={locationReferences}
                onExpressSceneReferences={handleExpressSceneReferences}
                isExpressGeneratingReferences={isExpressGeneratingReferences}
                onOpenReferenceLibrary={openReferenceLibrary}
                onAddDirectedLocationVersion={handleAddDirectedLocationVersion}
                onUpdateRequirementInline={handleUpdateRequirementInline}
                onSyncContinuityCatalog={handleSyncContinuityCatalog}
                showDashboard={showDashboard}
                onToggleDashboard={() => setShowDashboard(!showDashboard)}
                isGeneratingKeyframe={isGeneratingKeyframe}
                generatingKeyframeSceneNumber={generatingKeyframeSceneNumber}
                selectedSceneIndex={selectedSceneIndex}
                onSelectSceneIndex={setSelectedSceneIndex}
                onAddToReferenceLibrary={handleAddToReferenceLibrary}
                openScriptEditorWithInstruction={reviseScriptInstruction || null}
                onClearScriptEditorInstruction={() => setReviseScriptInstruction('')}
                storedTranslations={storedTranslations}
                onSaveTranslations={handleSaveTranslations}
                onResyncAudioTiming={handleResyncAudioTiming}
                resyncingAudioSceneIndex={resyncingAudioSceneIndex}
                onApproveStoryboard={handleApproveStoryboard}
                approvingStoryboardFor={approvingStoryboardFor}
                onRegenerateScript={handleRegenerateScript}
                isRegeneratingScript={isRegeneratingScript}
                onModerationReport={setLatestModerationReport}
                onAudioRunReport={handleAudioRunReport}
                onVideoRunReport={handleVideoRunReport}
                onVideoRunCancelReady={handleVideoRunCancelReady}
                onSceneRenderQueued={handleSceneRenderQueued}
                onGenerateBeatFrame={handleRequestGenerateBeatFrame}
                onGenerateBeatStartFrame={handleRequestGenerateBeatStartFrame}
                onGenerateBeatEndFrame={handleRequestGenerateBeatEndFrame}
                onGenerateBeatFrames={handleRequestGenerateBeatFrames}
                onUsePrevEndFrameAsStart={handleUsePrevEndFrameAsStart}
                onUsePrevClipEndFrameAsStart={handleUsePrevClipEndFrameAsStart}
                onDeleteBeatStartFrame={handleDeleteBeatStartFrame}
                onDeleteBeatEndFrame={handleDeleteBeatEndFrame}
                onGenerateDialogueFrame={handleGenerateDialogueFrameImage}
                onUploadBeatFrame={handleUploadBeatFrame}
                onUploadDialogueFrame={handleUploadDialogueFrame}
                onSaveEditedBeatFrame={handleSaveEditedBeatFrame}
                onRestoreStillVersion={handleRestoreStillVersion}
                onSaveBeatKenBurns={handleSaveBeatKenBurns}
                onSetScreeningPoster={handleSetScreeningPoster}
                onSaveEditedDialogueFrame={handleSaveEditedDialogueFrame}
                onSaveEditedCustomFrame={handleSaveEditedCustomFrame}
                onSaveEditedStoryboardScene={handleSaveEditedScene}
                onDirectorFrame={handleOpenDirectorFrame}
                generatingDirectSlotKey={
                  directFrameRun && !directFrameRun.finished
                    ? directFrameRun.generatingKey
                    : null
                }
                onAddStoryboardFrame={handleAddStoryboardFrame}
                onDeleteStoryboardFrame={handleDeleteStoryboardFrame}
                onGenerateCustomFrame={handleGenerateCustomFrame}
                onUploadCustomFrame={handleUploadCustomFrame}
                onUploadStoryboardScene={handleUploadScene}
                onExpressSceneGenerate={handleExpressSceneGenerate}
                frameGenerationQuality={frameGenerationQuality}
                onFrameGenerationQualityChange={setFrameGenerationQuality}
                frameGenerationMode={frameGenerationMode}
                onFrameGenerationModeChange={setFrameGenerationMode}
                videoGenerationQuality={videoGenerationQuality}
                onVideoGenerationQualityChange={setVideoGenerationQuality}
                videoGenerationMode={videoGenerationMode}
                onVideoGenerationModeChange={setVideoGenerationMode}
                videoSourceMethod={videoSourceMethod}
                onVideoSourceMethodChange={setVideoSourceMethod}
                expressStatus={expressStatus}
                expressGateBlocked={!expressGate.allowed && !expressGate.blockedOnlyByReferences}
                onExpressGateBlocked={() => {
                  const { toast } = require('sonner')
                  toast.error(expressGate.reasons[0] || 'Complete the Pre-Vis ready checklist before running agents.')
                  openReferenceLibrary()
                }}
                isExpressRunning={isExpressRunning}
                narrationVoice={narrationVoice}
                projectStreams={projectStreams}
              />
              )}
              {productionView === 'streams' && (
                <div className="flex-1 min-h-0 h-full flex flex-col min-w-0 overflow-hidden">
                  <ProductionStreamsManager
                    projectId={projectId}
                    projectTitle={project?.title || script?.title}
                    metadata={project?.metadata}
                    script={script}
                    userId={getUserId()}
                    streams={projectStreams}
                    onSaveStreams={handleSaveProjectStreams}
                    onSaveMetadata={handleSavePublishingMetadata}
                    onOpenPromo={openPromo}
                    openPackageShipSignal={packageShipSignal}
                    onGenerateLanguage={handleGenerateLanguageStream}
                    onOpenMultilanguageAgent={() => setMultilanguageAgentOpen(true)}
                    isMultilanguageAgentRunning={multilanguageAgentRunning}
                    onPreviewStream={handlePreviewStream}
                    sceneProductionState={sceneProductionState}
                    onPersistSceneProduction={applySceneProductionUpdate}
                    reloadSceneProduction={reloadSceneProduction}
                  />
                </div>
              )}
              {productionView === 'screening' && (
                <div className="flex-1 min-h-0 h-full flex flex-col min-w-0 overflow-hidden">
                  <SceneGallery
                    mode="screening"
                    scenes={storyboardGalleryScenes}
                    projectTitle={project?.title}
                    onClose={() => setProductionViewWithUrl('studio')}
                    productionReadyChecklist={productionReadyChecklist}
                    onOpenReferences={() => openReferenceLibrary()}
                    onAssignVoices={() => openReferenceLibrary('cast')}
                    onExpressGenerate={handleExpressGenerate}
                    onRefreshStalePrompts={refreshAllStalePrompts}
                    isExpressRunning={isExpressRunning}
                    expressStatus={expressStatus}
                    expressGateBlocked={!expressGate.allowed}
                    expressGateReasons={expressGate.reasons}
                    lockedArtStyle={lockedArtStyle}
                    onGenVideo={handleGenProjectVideo}
                    isGenVideoRunning={isGenVideoRunning}
                    exportedAnimaticUrl={exportedAnimaticUrl}
                    sceneTranslationsByLanguage={storedTranslations}
                    playerLabelsByLanguage={playerLabelsByLanguage}
                    onGenerateLanguage={handleGenerateLanguageStream}
                    onOpenMultilanguageAgent={() => setMultilanguageAgentOpen(true)}
                    isMultilanguageAgentRunning={multilanguageAgentRunning}
                    sceneProductionState={sceneProductionState}
                    onSceneMixChange={handleScreeningSceneMixChange}
                    beatCaptionSettings={beatCaptionSettings}
                    onBeatCaptionSettingsChange={handleBeatCaptionSettingsChange}
                    projectStreams={projectStreams}
                    onShareStream={handleShareStream}
                    screeningPlaybackHint={screeningPlaybackHint}
                    onScreeningPlaybackHintConsumed={() => setScreeningPlaybackHint(null)}
                    promoTrailerUrl={
                      resolvePromoScreeningVideoUrl({
                        scenes: storyboardGalleryScenes,
                        sceneProductionState: sceneProductionState as Record<string, unknown>,
                        language: 'en',
                        finalCut: readFinalCutSelection(project?.metadata),
                        activePromoId: getPublishingState(project?.metadata).promo?.activePromoId,
                        fallbackPromoTrailerUrl:
                          getPublishingState(project?.metadata).promo?.trailer?.mp4Url || null,
                      })
                    }
                  />
                </div>
              )}
              </div>
            </div>
          </div>
        </div>
      
      <ReferenceLibraryDialog
        open={referenceLibraryOpen}
        onOpenChange={(open) => {
          setReferenceLibraryOpen(open)
          if (!open) {
            setReferenceLibraryInitialTab(undefined)
            setReferenceLibraryDeepLink(null)
          }
        }}
        initialTab={referenceLibraryInitialTab}
        deepLink={referenceLibraryDeepLink}
        duplicateCastCount={duplicateCastCount}
        onMergeDuplicateCast={() => {
          setMergeDialogOpen(true)
        }}
        projectId={projectId}
        artStyle={lockedArtStyle}
        seriesId={project?.series_id}
        seriesTitle={seriesInfo?.seriesTitle}
        seriesBibleVersion={seriesInfo?.seriesBibleVersion}
        projectBibleVersion={
          (project?.metadata as { seriesBibleRef?: { version?: string } } | undefined)
            ?.seriesBibleRef?.version
        }
        onReferenceLibrarySynced={() => loadProject(true)}
        characters={characters}
        onRegenerateCharacter={handleRegenerateCharacter}
        onGenerateCharacter={handleGenerateCharacter}
        onUploadCharacter={handleUploadCharacter}
        onApproveCharacter={handleApproveCharacter}
        onUpdateCharacterAttributes={handleUpdateCharacterAttributes}
        onUpdateCharacterVoice={handleUpdateCharacterVoice}
        onUpdateCharacterEdgeVoice={handleUpdateCharacterEdgeVoice}
        onUpdateCharacterAppearance={handleUpdateCharacterAppearance}
        onUpdateCharacterName={handleUpdateCharacterName}
        onUpdateCharacterRole={handleUpdateCharacterRole}
        onUpdateCharacterWardrobe={handleUpdateCharacterWardrobe}
        onBatchUpdateWardrobes={handleBatchUpdateWardrobes}
        onApplyWardrobeSyncDiffs={handleApplyWardrobeSyncDiffs}
        onAddCharacter={handleAddCharacter}
        onRemoveCharacter={handleRemoveCharacter}
        ttsProvider={ttsProvider}
        uploadingRef={uploadingRef}
        setUploadingRef={setUploadingRef}
        sceneReferences={sceneReferences}
        objectReferences={objectReferences}
        onCreateReference={(type, payload) => handleCreateReference(type, payload)}
        onRemoveReference={(type, referenceId) => {
          if (type === 'object') {
            void handleDeleteDuplicateObjects([referenceId])
            return
          }
          handleRemoveReference(type, referenceId)
        }}
        onDeleteAllObjectReferences={handleDeleteAllObjectReferences}
        onUpdateReferenceImage={handleUpdateReferenceImage}
        onSaveObjectPrompt={handleSaveObjectPrompt}
        onUpdateObjectReference={handleUpdateObjectReference}
        onEditCharacterImage={handleEditCharacterImage}
        onApplyEnhancedReference={handleApplyEnhancedReference}
        scenes={script?.script?.scenes || []}
        allScenes={script?.script?.scenes || []}
        showProductionReadiness={true}
        backdropCharacters={backdropCharacters}
        onBackdropGenerated={handleBackdropGenerated}
        onInsertBackdropSegment={handleInsertBackdropSegment}
        onObjectGenerated={handleObjectGenerated}
        onObjectsAutoAdded={handleObjectsAutoAdded}
        onMergeObjects={handleMergeObjects}
        onDeleteDuplicateObjects={handleDeleteDuplicateObjects}
        onIgnoreObjectDuplicates={handleIgnoreObjectDuplicates}
        objectDuplicateIgnores={objectDuplicateIgnores}
        screenplayContext={{
          genre: project?.genre,
          tone: project?.tone || project?.metadata?.filmTreatmentVariant?.tone_description || project?.metadata?.filmTreatmentVariant?.tone,
          setting: project?.metadata?.filmTreatmentVariant?.setting,
          logline: script?.logline || project?.description,
          visualStyle: project?.metadata?.filmTreatmentVariant?.visual_style || project?.metadata?.filmTreatmentVariant?.style,
        }}
        onGenerateSceneReferenceImage={handleGenerateSceneReferenceImage}
        onUploadSceneReferenceImage={handleUploadSceneReferenceImage}
        onAddSceneReferenceToLibrary={handleAddSceneReferenceToLibrary}
        generatingReferenceForScene={generatingSceneReferenceIndex}
        onGenerateSceneImage={(sceneIdx) => handleGenerateSceneImage(sceneIdx, undefined, { excludeCharacters: true })}
        onUploadSceneImage={handleUploadScene}
        generatingImageForScene={generatingKeyframeSceneNumber !== null ? generatingKeyframeSceneNumber - 1 : null}
        onGenerateAllSceneImages={handleGenerateAllImages}
        isGeneratingAllSceneImages={isGeneratingAllImages}
        onAddToReferenceLibrary={handleAddToReferenceLibrary}
        locationReferences={locationReferences}
        onRemoveLocationReference={handleRemoveLocationReference}
        onUpdateLocationReferences={handleUpdateLocationReferences}
        onGenerateLocationImage={handleGenerateLocationImage}
        onGenerateLocationImageWithPrompt={handleGenerateLocationImageWithPrompt}
        onUploadLocationImage={handleUploadLocationImage}
        onGenerateLocationVersion={handleGenerateLocationVersion}
        onUploadLocationVersionImage={handleUploadLocationVersionImage}
        generatingLocationId={generatingLocationId}
        onGenerateSceneDirection={async (sceneIdx, generatedDirection) => {
          if (generatedDirection) {
            setScript((currentScript: any) => {
              if (!currentScript?.script?.scenes) return currentScript
              const updatedScenes = [...currentScript.script.scenes]
              updatedScenes[sceneIdx] = ensureSceneBeats({
                ...updatedScenes[sceneIdx],
                sceneDirection: {
                  ...generatedDirection,
                  basedOnContentHash: generateSceneContentHash(updatedScenes[sceneIdx]),
                },
              } as Record<string, unknown>)
              const updatedScript = {
                ...currentScript,
                script: { ...currentScript.script, scenes: updatedScenes },
              }
              scriptRef.current = updatedScript
              setProject((p: any) => {
                if (!p) return p
                const updated = {
                  ...p,
                  metadata: {
                    ...p.metadata,
                    visionPhase: {
                      ...p.metadata?.visionPhase,
                      script: updatedScript,
                      scenes: updatedScenes,
                    },
                  },
                }
                projectRef.current = updated
                return updated
              })
              return updatedScript
            })
            await handleBackgroundDirectionGeneration(sceneIdx, undefined, {
              skipSceneDirection: true,
              forceShotOptimization: true,
            })
          } else {
            await handleBackgroundDirectionGeneration(sceneIdx)
          }
        }}
        onExpressGenerateReferences={handleExpressGenerateReferences}
        isExpressGeneratingReferences={isExpressGeneratingReferences}
        onResetContinuityFromScript={handleResetContinuityFromScript}
        isResettingContinuity={isResettingContinuity}
        getLatestCharacters={() => charactersRef.current}
        getLatestLocations={() => locationReferencesRef.current}
      />

      <PromoStudioDialog
        open={promoStudioOpen}
        onOpenChange={setPromoStudioOpen}
        projectId={projectId}
        projectTitle={project?.title || script?.title}
        metadata={project?.metadata}
        script={script}
        userId={getUserId()}
        streams={projectStreams}
        sceneProductionState={sceneProductionState}
        onSaveMetadata={handleSavePublishingMetadata}
        onPromoServerPersisted={handlePromoServerPersisted}
        onPreviewPromo={(language) => {
          setPromoStudioOpen(false)
          setScreeningPlaybackHint({ mode: 'promo', language: language || 'en' })
          setProductionViewWithUrl('screening')
        }}
        onScriptScenesUpdated={(scenes) => {
          setScript((prev: any) => {
            if (!prev) return prev
            const updatedScript = prev.script?.scenes
              ? {
                  ...prev,
                  script: {
                    ...prev.script,
                    scenes,
                  },
                }
              : { ...prev, scenes }
            scriptRef.current = updatedScript
            return updatedScript
          })
          setProject((p: any) => {
            if (!p) return p
            const updated = {
              ...p,
              metadata: {
                ...p.metadata,
                visionPhase: {
                  ...p.metadata?.visionPhase,
                  scenes,
                  script: p.metadata?.visionPhase?.script?.script
                    ? {
                        ...p.metadata.visionPhase.script,
                        script: {
                          ...p.metadata.visionPhase.script.script,
                          scenes,
                        },
                      }
                    : {
                        ...(p.metadata?.visionPhase?.script || {}),
                        scenes,
                      },
                },
              },
            }
            projectRef.current = updated
            return updated
          })
        }}
        onOpenPromoInStudio={(promoSceneId, targetTab) => {
          setPromoStudioOpen(false)
          setProductionViewWithUrl('studio')
          const currentScenes = scriptRef.current?.script?.scenes || script?.script?.scenes || []
          const targetIdx =
            findPromoSceneIndex(currentScenes, promoSceneId) >= 0
              ? findPromoSceneIndex(currentScenes, promoSceneId)
              : findPromoSceneIndex(currentScenes)
          if (targetIdx >= 0) {
            setSelectedSceneIndex(targetIdx)
            if (targetTab) {
              setPendingSceneWorkflowTab(targetTab)
            }
          }
        }}
        onGenerateBeatClip={handleGeneratePromoBeatClip}
        onRunPromoAgent={handleRunPromoAgent}
        onRunContinuityAgent={handleRunContinuityAgent}
        onOpenDirectShot={focusStudioShot}
        onOptimizeDirection={async (request) => {
          await optimizePromoSourceShot({
            sceneIndex: request.sceneIndex,
            beatId: request.beatId,
            policyBlocked: request.policyBlocked,
          })
          toast.success('Direction optimized. Generate the clip when you are ready.')
        }}
      />
      
      <ProductionBuilderDialog
        open={productionBuilderOpen}
        onOpenChange={(nextOpen) => {
          setProductionBuilderOpen(nextOpen)
          if (!nextOpen) setProductionBuilderLaunchContext(null)
        }}
        scenes={script?.script?.scenes || []}
        sceneProductionState={sceneProductionState}
        language="en"
        isRunning={Boolean(productionAgentState?.running)}
        launchContext={productionBuilderLaunchContext}
        projectBudgetInfo={{
          clientPriceUsd: Number((project?.metadata as any)?.clientOrder?.clientPriceUsd || 0) || null,
          creditBudgetCap: Number((project?.metadata as any)?.clientOrder?.creditBudgetCap || 0) || null,
          creditsUsed: Number((project?.metadata as any)?.creditsUsed || 0),
        }}
        onStartProduction={(opts) => {
          resumableProductionOptionsRef.current = opts
          void handleStartProductionAgent(opts)
        }}
      />

      <MultilanguageAgentDialog
        open={multilanguageAgentOpen}
        onOpenChange={setMultilanguageAgentOpen}
        scenes={script?.script?.scenes || []}
        sceneProductionState={sceneProductionState}
        streams={projectStreams}
        isRunning={multilanguageAgentRunning}
        onStart={handleRunMultilanguageAgent}
      />

      {/* Generation Progress Indicator */}
      <div suppressHydrationWarning>
        {isGenerating && (
          <GenerationProgress progress={generationProgress} />
        )}
      </div>

      {/* Navigation Warning Dialog */}
      <NavigationWarningDialog
        open={showNavigationWarning}
        onOpenChange={setShowNavigationWarning}
        targetHref={projectId ? `/dashboard/studio/${projectId}` : '/dashboard/studio/new-project'}
        targetLabel="The Blueprint"
      />

      {/* Film Treatment Review Modal */}
      <FilmTreatmentReviewModal
        open={showTreatmentReview}
        onOpenChange={setShowTreatmentReview}
        filmTreatmentVariant={project?.metadata?.filmTreatmentVariant}
        filmTreatmentHtml={project?.metadata?.filmTreatment}
        script={script}
        characters={characters}
      />

      {/* Script Review Modal */}
      <ScriptReviewModal
        isOpen={showReviewModal}
        onClose={() => setShowReviewModal(false)}
        onJumpToScene={handleJumpToSceneFromReview}
        directorReview={directorReview}
        audienceReview={audienceReview}
        onRegenerate={handleGenerateReviews}
        isGenerating={isGeneratingReviews}
        analysisProgress={
          analysisStarting
            ? 4
            : scriptAnalysisJob.isActive
              ? (scriptAnalysisJob.job?.progress ?? 0)
              : null
        }
        analysisStatusLabel={
          analysisStarting
            ? 'Starting Audience Resonance analysis…'
            : scriptAnalysisJob.job?.status === 'queued'
              ? 'Starting Audience Resonance analysis…'
              : scriptAnalysisJob.isActive
                ? 'Analyzing every scene…'
                : null
        }
        onCancelAnalysis={
          scriptAnalysisJob.isActive ? () => void scriptAnalysisJob.cancel() : undefined
        }
        projectId={projectId}
        script={script?.script}
        characters={characters}
        audienceDefinition={projectAudienceDefinition}
        filmingStyle={projectFilmingStyle}
        onSaveFilmingStyle={handleSaveFilmingStyle}
        scriptUpdatedAt={
          (project?.metadata?.visionPhase as Record<string, any> | undefined)?.scriptUpdatedAt ??
          null
        }
        scoreOutdated={reviewsOutdated}
        reviewHistory={project?.metadata?.visionPhase?.reviewHistory || []}
        onSceneAnalysisComplete={handleSceneAnalysisComplete}
        onBatchApplySceneRevisions={handleBatchApplySceneRevisions}
        onRefreshProject={async () => {
          await loadProject(true, { quiet: true })
        }}
      />

      {/* Background script analysis: handoff explanation + non-blocking status */}
      <BackgroundAnalysisHandoffDialog
        open={analysisHandoffOpen}
        sceneCount={script?.script?.scenes?.length || 0}
        estimatedSeconds={analysisEstimate}
        starting={analysisStarting}
        onConfirm={() =>
          void startScriptAnalysis(pendingAnalysisAudienceRef.current, {
            filmingStyle: pendingAnalysisFilmingStyleRef.current,
          })
        }
        onCancel={() => setAnalysisHandoffOpen(false)}
      />

      {/* Scene Editor Modal */}
      {editingSceneIndex !== null && script?.script?.scenes?.[editingSceneIndex] && (
        <SceneEditorModal
          isOpen={isSceneEditorOpen}
          onClose={() => {
            setIsSceneEditorOpen(false)
            setEditingSceneIndex(null)
            setSceneEditorInitialInstructions('')
            setSceneEditorInitialRevisionDepth(undefined)
          }}
          onMinimize={() => {
            setIsSceneEditorOpen(false)
          }}
          onRestore={() => {
            setIsSceneEditorOpen(true)
          }}
          scene={script.script.scenes[editingSceneIndex]}
          sceneIndex={editingSceneIndex}
          projectId={projectId}
          characters={characters}
          previousScene={editingSceneIndex > 0 ? script.script.scenes[editingSceneIndex - 1] : undefined}
          nextScene={editingSceneIndex < script.script.scenes.length - 1 ? script.script.scenes[editingSceneIndex + 1] : undefined}
          onApplyChanges={handleApplySceneChanges}
          initialInstructions={sceneEditorInitialInstructions}
          initialRevisionDepth={sceneEditorInitialRevisionDepth}
          audienceAnalysis={editorAudienceAnalysis}
          polishAnalysis={script.script.scenes[editingSceneIndex]?.polishAnalysis ?? null}
          targetDemographic={
            projectAudienceDefinition
              ? formatAudienceDefinitionForPrompt(projectAudienceDefinition)
              : undefined
          }
          logline={script?.logline}
          scriptTitle={script?.title}
        />
      )}

      {/* Share Modal */}
      {shareUrl && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-gray-800 rounded-lg p-6 max-w-md w-full mx-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                {tStudio('shareScreeningTitle')}
              </h3>
              <button
                onClick={() => setShareUrl(null)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
              {tStudio('shareScreeningDescription')}
            </p>
            
            <div className="flex items-center gap-2 mb-4">
              <input
                type="text"
                value={shareUrl}
                readOnly
                className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded text-sm bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-gray-100"
              />
              <button
                onClick={copyToClipboard}
                className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors flex items-center gap-2"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? tStudio('copied') : tCommon('actions.copy')}
              </button>
            </div>
            
            <div className="text-xs text-gray-500 dark:text-gray-400">
              <p>• {tStudio('shareBulletView')}</p>
              <p>• {tStudio('shareBulletNoEdit')}</p>
              <p>• {tStudio('shareBulletDisable')}</p>
            </div>
            
            <button
              onClick={() => setShareUrl(null)}
              className="w-full mt-4 px-4 py-2 bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
            >
              {tCommon('actions.close')}
            </button>
          </div>
        </div>
      )}
      
      {preVisDirectDialog && (() => {
        const scene = script?.script?.scenes?.[preVisDirectDialog.sceneIdx]
        if (!scene) return null
        return (
          <PreVisFramePromptDialog
            open
            onOpenChange={(open) => {
              if (!open) setPreVisDirectDialog(null)
            }}
            projectId={projectId}
            slot={preVisDirectDialog.slot}
            scene={scene}
            sceneIndex={preVisDirectDialog.sceneIdx}
            characters={characters}
            locationReferences={locationReferences}
            objectReferences={objectReferences}
            filmTitle={project?.title}
            lockedArtStyle={lockedArtStyle}
            defaultModelTier={
              resolveStoryboardGeneration({ storyboardQuality: frameGenerationQuality }).modelTier
            }
            onGenerate={handleDirectFrameGenerate}
          />
        )
      })()}

      {preVisDirectorDialog && (() => {
        const scene = script?.script?.scenes?.[preVisDirectorDialog.sceneIdx]
        if (!scene) return null
        const beat =
          getSceneBeats(scene as Record<string, unknown>).find(
            (entry) => entry.beatId === preVisDirectorDialog.slot.beatId
          ) ?? null
        if (!beat) return null
        const dialogSlot = preVisDirectorDialog.slot
        const slotFrameRole: 'start' | 'action-start' | 'end' =
          dialogSlot.frameRole === 'action-start'
            ? 'action-start'
            : dialogSlot.frameRole === 'end'
              ? 'end'
              : 'start'
        const targetSurface =
          slotFrameRole === 'action-start'
            ? 'action-start'
            : slotFrameRole === 'end'
              ? 'end'
              : 'still'
        const currentFrameImageUrl =
          slotFrameRole === 'action-start'
            ? beat.storyboardStartImageUrl?.trim() || dialogSlot.ownImageUrl || undefined
            : slotFrameRole === 'end'
              ? beat.storyboardEndImageUrl?.trim() || dialogSlot.ownImageUrl || undefined
              : beat.storyboardImageUrl?.trim() ||
                dialogSlot.ownImageUrl ||
                (!dialogSlot.isPlaceholder ? dialogSlot.displayImageUrl : undefined)
        const targetSceneIdx = preVisDirectorDialog.sceneIdx
        return (
          <BeatDirectionEditor
            layout="dialog"
            directorOpen
            onDirectorOpenChange={(open) => {
              if (!open) setPreVisDirectorDialog(null)
            }}
            beat={beat}
            sceneIdx={targetSceneIdx}
            scenes={script?.script?.scenes ?? []}
            script={script}
            onScriptChange={handleScriptChange}
            promptComposition={{
              artStyleAnchor: lockedArtStyle,
              lookbook: projectLookbook,
            }}
            characters={characters}
            locationReferences={locationReferences}
            objectReferences={objectReferences}
            projectId={projectId}
            targetSurface={targetSurface}
            currentFrameImageUrl={currentFrameImageUrl}
            aspectRatio={lockedAspectRatio}
            onSaveEditedFrame={(newImageUrl) =>
              handleSaveEditedBeatFrame(targetSceneIdx, beat.beatId, newImageUrl, slotFrameRole)
            }
            onSaveAndGenerate={async () => {
              if (slotFrameRole === 'action-start') {
                await handleRequestGenerateBeatStartFrame(targetSceneIdx, beat.beatId)
              } else if (slotFrameRole === 'end') {
                await handleRequestGenerateBeatEndFrame(targetSceneIdx, beat.beatId)
              } else {
                await handleRequestGenerateBeatFrame(targetSceneIdx, beat.beatId)
              }
            }}
          />
        )
      })()}

      {/* BYOK Settings Panel */}
      <BYOKSettingsPanel
        isOpen={showBYOKSettings}
        onClose={() => setShowBYOKSettings(false)}
        settings={byokSettings}
        onUpdateSettings={setBYOKSettings}
        project={project}
        projectId={projectId}
      />
      
      {/* Character Deletion Warning Dialog */}
      <Dialog open={deletionDialogOpen} onOpenChange={setDeletionDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{tStudio('deleteCharacterTitle')}</DialogTitle>
            <DialogDescription>
              {tStudio('deleteCharacterDescription', {
                name: deletionCharacter?.name ?? '',
                count: affectedDialogueCount,
              })}
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            {/* Action Selection */}
            <div className="space-y-3">
              <button
                onClick={() => {
                  setDeletionAction('clear')
                  setReassignmentCharacterId('')
                }}
                className={`w-full text-left p-3 rounded-lg border-2 transition-colors ${
                  deletionAction === 'clear'
                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-900/20'
                    : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                }`}
              >
                <div className="font-semibold text-gray-900 dark:text-gray-100">
                  {tStudio('clearCharacterIds')}
                </div>
                <div className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                  {tStudio('clearCharacterIdsHint')}
                </div>
              </button>
              
              <button
                onClick={() => setDeletionAction('reassign')}
                className={`w-full text-left p-3 rounded-lg border-2 transition-colors ${
                  deletionAction === 'reassign'
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                    : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                }`}
              >
                <div className="font-semibold text-gray-900 dark:text-gray-100">
                  {tStudio('reassignToAnother')}
                </div>
                <div className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                  {tStudio('reassignToAnotherHint')}
                </div>
              </button>
              
              {deletionAction === 'reassign' && (
                <div className="ml-4 mt-2">
                  <Select
                    value={reassignmentCharacterId}
                    onValueChange={setReassignmentCharacterId}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder={tStudio('selectCharacterReassign')} />
                    </SelectTrigger>
                    <SelectContent>
                      {characters
                        .filter(c => c.id !== deletionCharacter?.id && c.type !== 'narrator')
                        .map(char => (
                          <SelectItem key={char.id} value={char.id}>
                            {char.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          </div>
          
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setDeletionDialogOpen(false)
                setDeletionCharacter(null)
                setAffectedDialogueCount(0)
                setDeletionAction(null)
                setReassignmentCharacterId('')
              }}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button
              onClick={handleDeletionDialogAction}
              disabled={!deletionAction || (deletionAction === 'reassign' && !reassignmentCharacterId)}
              className={
                deletionAction === 'clear' 
                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              }
            >
              {deletionAction === 'reassign'
                ? tStudio('reassignAndDelete')
                : deletionAction === 'clear'
                  ? tStudio('clearIdsAndDelete')
                  : tCommon('actions.delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      
      {/* Character Spelling Unification & Duplicate Merge Dialog */}
      <CharacterSpellingUnifyDialog
        open={mergeDialogOpen}
        onOpenChange={setMergeDialogOpen}
        characters={characters}
        scenes={script?.script?.scenes || []}
        audit={characterSpellingAudit}
        onApplyUnifications={handleApplyCharacterSpellingUnifications}
      />

      {/* Hive moderation warnings (copyright / NIL — informational) */}
      {latestModerationReport && (
        <div className="fixed bottom-4 right-4 z-50 max-w-md">
          <ModerationReportPanel
            report={latestModerationReport}
            onDismiss={() => setLatestModerationReport(null)}
          />
        </div>
      )}

      <ReimagineFoundationDialog
        open={foundationReimagineOpen}
        onOpenChange={setFoundationReimagineOpen}
        field={foundationReimagineField}
        currentArtStyle={lockedArtStyle}
        currentAspectRatio={lockedAspectRatio}
        onConfirm={navigateToBlueprintReimagine}
      />

      <GlobalArtStyleDialog
        open={globalArtStyleDialogOpen}
        onClose={() => setGlobalArtStyleDialogOpen(false)}
        artStyle={lockedArtStyle}
        artStyleSpec={lockedArtStyleSpec}
        storyContext={{
          title: project?.title || script?.title || '',
          logline: script?.logline || project?.description || '',
          storyline:
            project?.metadata?.filmTreatmentVariant?.synopsis ||
            project?.description ||
            '',
          genre: project?.genre || '',
          tone:
            project?.tone ||
            project?.metadata?.filmTreatmentVariant?.tone_description ||
            '',
          format: project?.series_id ? 'series' : 'film',
          isSeries: Boolean(project?.series_id),
        }}
        lockedBySeries={
          project?.series_id || lockedArtStyleSpec.lockedBySeriesId
            ? {
                seriesId:
                  String(project?.series_id || lockedArtStyleSpec.lockedBySeriesId || ''),
                seriesTitle:
                  seriesInfo?.seriesTitle || lockedArtStyleSpec.lockedBySeriesTitle,
              }
            : null
        }
        existingReferenceCount={
          characters.filter((c: any) => c.type !== 'narrator' && Boolean(c.referenceImage)).length +
          locationReferences.filter((l) => Boolean(l.imageUrl)).length +
          objectReferences.filter((o) => Boolean(o.imageUrl)).length
        }
        onSaveGlobalArtStyle={async (nextArtStyle: string, nextSpec: ArtStyleSpec) => {
          const nextMetadata = applyArtStyleToProjectMetadata(
            project?.metadata as Record<string, unknown> | undefined,
            nextArtStyle,
            nextSpec
          )
          const res = await fetch(`/api/projects/${projectId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              metadata: {
                artStyle: nextArtStyle,
                artStyleSpec: nextSpec,
                visionPhase: {
                  artStyle: nextArtStyle,
                  artStyleSpec: nextSpec,
                  lookbook: null,
                },
                ...(nextMetadata.filmTreatmentVariant
                  ? { filmTreatmentVariant: nextMetadata.filmTreatmentVariant }
                  : {}),
              },
            }),
          })
          if (!res.ok) {
            const err = await res.json().catch(() => ({}))
            toast.error(err.error || 'Failed to save Global Art Style')
            throw new Error(err.error || 'Failed to save Global Art Style')
          }
          const blueprintId = resolveBlueprintProjectId(
            project?.metadata as Record<string, unknown> | undefined
          )
          if (blueprintId && blueprintId !== projectId) {
            void fetch(`/api/projects/${blueprintId}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                metadata: {
                  artStyle: nextArtStyle,
                  artStyleSpec: nextSpec,
                  visionPhase: {
                    artStyle: nextArtStyle,
                    artStyleSpec: nextSpec,
                    lookbook: null,
                  },
                },
              }),
            }).catch(() => {})
          }
          setProject((prev: any) =>
            prev
              ? {
                  ...prev,
                  metadata: nextMetadata,
                }
              : prev
          )
          toast.success(`Global Art Style locked: ${nextSpec.title}`)
        }}
        onSyncFromSeriesBible={
          project?.series_id
            ? async () => {
                const res = await fetch(`/api/series/${project.series_id}/bible`, {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    projectId,
                    action: 'syncFromBible',
                    syncCharacters: false,
                    syncLocations: false,
                    syncProps: false,
                    syncAesthetic: true,
                  }),
                })
                if (!res.ok) {
                  const err = await res.json().catch(() => ({}))
                  toast.error(err.error || 'Failed to sync Series Art Style')
                  throw new Error(err.error || 'Failed to sync Series Art Style')
                }
                await loadProject(true)
                toast.success('Synced Global Art Style from Series Continuity Library')
              }
            : undefined
        }
      />

      {/*
        Every agent run reports into one column, newest nearest the corner, so a
        user who starts a second agent while the first is still working does not
        end up with two cards on top of each other.
      */}
      <AgentDockStack>
        <AgentRunStoreDocks />
        {productionAgentState?.visible && (
          <ProductionAgentDock
            state={productionAgentState}
            onResume={() => {
              const opts = resumableProductionOptionsRef.current
              if (opts) {
                void handleStartProductionAgent({ ...opts, missingOnly: true })
              } else {
                setProductionBuilderOpen(true)
              }
            }}
            onApproveCheckpoint={(opts) => {
              const serverJobId = productionAgentState?.serverJobId
              if (serverJobId) {
                setProductionAgentState((prev) =>
                  prev
                    ? { ...prev, checkpointGate: null, subtitle: 'Checkpoint approved — resuming on server…' }
                    : prev
                )
                void fetch(`/api/production/agent/${encodeURIComponent(serverJobId)}/checkpoint`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    decision: 'approve',
                    ...(opts?.bumpCreditCapTo ? { bumpCreditCapTo: opts.bumpCreditCapTo } : {}),
                  }),
                })
                  .then((r) => r.json().catch(() => null))
                  .then((data) => {
                    if (data?.error) toast.error(data.error)
                    else toast.success('Checkpoint approved — Production Agent resumed')
                  })
                  .catch(() => toast.error('Failed to approve server checkpoint'))
                return
              }
              const resolver = productionCheckpointResolverRef.current
              productionCheckpointResolverRef.current = null
              setProductionAgentState((prev) =>
                prev ? { ...prev, checkpointGate: null } : prev
              )
              resolver?.(true)
            }}
            onStopCheckpoint={() => {
              const serverJobId = productionAgentState?.serverJobId
              if (serverJobId) {
                void fetch(`/api/production/agent/${encodeURIComponent(serverJobId)}/checkpoint`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ decision: 'stop' }),
                }).catch(() => undefined)
                setProductionAgentState((prev) =>
                  prev
                    ? {
                        ...prev,
                        running: false,
                        finished: true,
                        checkpointGate: null,
                        subtitle: 'Stopped at checkpoint',
                      }
                    : prev
                )
                return
              }
              const resolver = productionCheckpointResolverRef.current
              productionCheckpointResolverRef.current = null
              setProductionAgentState((prev) =>
                prev
                  ? {
                      ...prev,
                      running: false,
                      finished: true,
                      checkpointGate: null,
                      subtitle: 'Stopped at Director checkpoint',
                    }
                  : prev
              )
              resolver?.(false)
            }}
            onCancel={() => {
              const serverJobId = productionAgentState?.serverJobId
              if (serverJobId) {
                void fetch(`/api/production/agent/${encodeURIComponent(serverJobId)}`, {
                  method: 'DELETE',
                }).catch(() => undefined)
                setProductionAgentState((prev) =>
                  prev
                    ? {
                        ...prev,
                        running: false,
                        finished: true,
                        checkpointGate: null,
                        subtitle: 'Production Agent cancelled',
                      }
                    : prev
                )
                return
              }
              productionAgentAbortRef.current?.abort()
              expressAbortRef.current?.abort()
              void referenceExpressJob.cancel()
              videoAgentCancelRef.current?.()
              const resolver = productionCheckpointResolverRef.current
              productionCheckpointResolverRef.current = null
              resolver?.(false)
            }}
            onClose={() => {
              if (projectId) clearProductionAgentCheckpoint(projectId)
              setProductionAgentState(null)
            }}
            onOpenScreeningView={() => setProductionViewWithUrl('screening')}
          />
        )}
        <BackgroundJobDock
          job={scriptGenerationJob.job}
          title="Writing Script"
          activeLabel={
            typeof scriptGenerationJob.job?.payload?.status === 'string' &&
            scriptGenerationJob.job.payload.status.trim()
              ? String(scriptGenerationJob.job.payload.status)
              : scriptGenerationJob.job?.status === 'queued'
                ? 'Queued'
                : 'Writing remaining scenes in background'
          }
          preventDismissWhileActive
          describeResult={(job) => {
            const total = Number(job.result?.totalScenes ?? job.payload?.totalScenes ?? 0)
            return total > 0 ? `All ${total} scenes are ready` : 'Script generation complete'
          }}
          onDismiss={scriptGenerationJob.dismiss}
        />

        <BackgroundJobDock
          job={
            analysisStarting
              ? {
                  id: 'starting-script-analysis',
                  job_type: 'script_analysis',
                  status: 'queued',
                  progress: 4,
                }
              : scriptAnalysisJob.job
          }
          title="Audience Resonance analysis"
          activeLabel={
            analysisStarting
              ? 'Starting analysis'
              : scriptAnalysisJob.job?.status === 'queued'
                ? 'Starting analysis'
                : 'Analyzing every scene'
          }
          onDismiss={scriptAnalysisJob.dismiss}
          onCancel={() => void scriptAnalysisJob.cancel()}
          onViewResult={() => {
            setShowReviewModal(true)
            scriptAnalysisJob.dismiss()
          }}
        />

        <BackgroundJobDock
          job={scenePolishJob.job}
          title={tStudio('polish')}
          activeLabel={
            typeof scenePolishJob.job?.payload?.activity === 'string' &&
            scenePolishJob.job.payload.activity.trim()
              ? String(scenePolishJob.job.payload.activity)
              : scenePolishJob.job?.status === 'queued'
                ? tStudio('polishQueued')
                : tStudio('polishWalkingBeats', {
                    count: Number(scenePolishJob.job?.payload?.beatCount || 0),
                  })
          }
          cancelLabel={tStudio('polishCancel')}
          viewResultLabel={tStudio('polishViewResults')}
          describeResult={(job) => {
            const issueCount = Number(job.result?.issueCount ?? 0)
            return issueCount === 0
              ? tStudio('polishSuccessAligned')
              : tStudio('polishSuccess', { count: issueCount })
          }}
          onDismiss={scenePolishJob.dismiss}
          onCancel={() => void scenePolishJob.cancel()}
          onViewResult={() => {
            const idx = Number(
              scenePolishJob.job?.result?.sceneIndex ?? scenePolishJob.job?.payload?.sceneIndex
            )
            if (Number.isInteger(idx) && idx >= 0) setRevealPolishSceneIndex(idx)
            scenePolishJob.dismiss()
          }}
        />

        <BackgroundJobDock
          job={referenceExpressJob.job}
          title={
            typeof referenceExpressJob.job?.payload?.agentLabel === 'string' &&
            referenceExpressJob.job.payload.agentLabel.trim()
              ? String(referenceExpressJob.job.payload.agentLabel)
              : 'Library Agent'
          }
          activeLabel={
            referenceExpressJob.job?.status === 'queued'
              ? 'Queued'
              : referenceExpressJob.job?.payload?.catalogSync === 'location' &&
                  (referenceExpressJob.job.payload as { _worker?: { catalogSync?: { status?: string } } })
                    ._worker?.catalogSync?.status !== 'done'
                ? 'Updating locations from the script'
                : `Generating references${
                    referenceExpressJob.job?.payload?.itemCount
                      ? ` (${referenceExpressJob.job.payload.itemCount} items)`
                      : ''
                  }`
          }
          cancelLabel="Cancel generation"
          describeResult={describeReferenceExpressResult}
          onDismiss={referenceExpressJob.dismiss}
          onCancel={() => void referenceExpressJob.cancel()}
        />

        <BackgroundJobDock
          job={sceneRenderJob.job}
          title="Scene render"
          activeLabel={
            sceneRenderJob.job?.status === 'queued' ? 'Queued' : 'Rendering the scene'
          }
          viewResultLabel="View stream"
          preventDismissWhileActive
          describeResult={(job) => {
            const sceneNumber = job.payload?.sceneNumber
            return typeof sceneNumber === 'number'
              ? `Scene ${sceneNumber} is ready to watch`
              : 'Scene render is ready to watch'
          }}
          onDismiss={sceneRenderJob.dismiss}
          onViewResult={() => {
            const language =
              typeof sceneRenderJob.job?.payload?.language === 'string'
                ? sceneRenderJob.job.payload.language
                : 'en'
            void reloadSceneProduction()
              .catch(() => undefined)
              .finally(() => {
                handlePreviewStream(language)
                sceneRenderJob.dismiss()
              })
          }}
        />

        {directionRun?.visible && (
          <DirectionRunDock
            items={directionRun.items}
            finished={directionRun.finished}
            onClose={() => setDirectionRun(null)}
          />
        )}

        {inceptionRun?.visible && (
          <ScriptInceptionDock
            run={inceptionRun}
            onClose={() => setInceptionRun(null)}
            onCancel={() => inceptionAbortRef.current?.abort()}
          />
        )}

        {directFrameRun?.visible && (
          <DirectFrameRunDock
            run={directFrameRun}
            onClose={() => setDirectFrameRun(null)}
          />
        )}

        {expressProjectRun?.visible && (
          <ExpressProjectRunDock
            run={expressProjectRun}
            status={expressStatus}
            onClose={() => setExpressProjectRun(null)}
            onCancel={
              expressProjectRun.finished
                ? undefined
                : () => {
                    expressAbortRef.current?.abort()
                    void referenceExpressJob.cancel()
                  }
            }
          />
        )}

        {audioAgentRun?.visible && (
          <AudioAgentRunDock
            run={audioAgentRun}
            onClose={() => setAudioAgentRun(null)}
          />
        )}

        {videoAgentRun?.visible && (
          <VideoAgentRunDock
            run={videoAgentRun}
            onClose={() => setVideoAgentRun(null)}
            onCancel={videoAgentCancelRef.current ?? undefined}
          />
        )}

        {animaticRun?.visible && (
          <AgentRunDock
            title="Project animatic"
            tone={animaticRun.tone}
            subtitle={animaticRun.message}
            meta={animaticRun.meta}
            onClose={
              animaticRun.tone === 'running' ? undefined : () => setAnimaticRun(null)
            }
          />
        )}

        {expressBeatFrameOverlay?.visible && (
          <ExpressBeatFrameProgressOverlay
            visible={expressBeatFrameOverlay.visible}
            sceneNumber={expressBeatFrameOverlay.sceneNumber}
            items={expressBeatFrameOverlay.items}
            phases={expressBeatFrameOverlay.phases}
            startedAt={expressBeatFrameOverlay.startedAt}
            finished={expressBeatFrameOverlay.finished}
            preflightError={expressBeatFrameOverlay.preflightError}
            cancelled={expressBeatFrameOverlay.cancelled}
            onClose={() => setExpressBeatFrameOverlay(null)}
            onCancel={
              expressBeatFrameOverlay.finished
                ? undefined
                : () => {
                    expressAbortRef.current?.abort()
                    void referenceExpressJob.cancel()
                  }
            }
            onRetryFailed={(failedKeys) => {
              const overlay = expressBeatFrameOverlay
              setExpressBeatFrameOverlay(null)
              void handleExpressSceneGenerate(overlay.sceneIndex, overlay.language, {
                scope: 'selected',
                includeEndFrames: false,
                selectedFrameKeys: failedKeys,
                quality: overlay.quality,
                generationMode: overlay.generationMode,
                concurrencyOverride: 1,
              })
            }}
            onDirectFailed={(failedKeys) => {
              const overlay = expressBeatFrameOverlay
              const scene = script?.script?.scenes?.[overlay.sceneIndex]
              setExpressBeatFrameOverlay(null)
              if (!scene) return
              const slots = enumerateStoryboardFrameSlots(scene as Record<string, unknown>)
              const slot = slots.find((s) => failedKeys.includes(s.key))
              if (slot) handleOpenDirectFrame(overlay.sceneIndex, slot)
            }}
            onAutoFailed={(failedKeys) => {
              const overlay = expressBeatFrameOverlay
              const scene = script?.script?.scenes?.[overlay.sceneIndex]
              setExpressBeatFrameOverlay(null)
              if (!scene) return
              const slots = enumerateStoryboardFrameSlots(scene as Record<string, unknown>)
              void (async () => {
                for (const key of failedKeys) {
                  const slot = slots.find((s) => s.key === key)
                  if (slot?.beatId) {
                    await handleGenerateBeatFrameImage(overlay.sceneIndex, slot.beatId)
                  }
                }
              })()
            }}
          />
        )}
      </AgentDockStack>

      {/* First-time onboarding tour */}
      <ProductionOnboarding />
    </div>
  )
}

