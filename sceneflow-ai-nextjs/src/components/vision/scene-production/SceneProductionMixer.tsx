/**
 * SceneProductionMixer - Unified Audio/Video Production Console
 * 
 * Replaces the separate "Audio Tracks" section and "Render Scene" dialog
 * with a single, cohesive "Studio Monitor" experience.
 * 
 * Key Features:
 * - Stream-First Logic: Select language BEFORE mixing to preview the correct audio
 * - WYHIWYG: What You Hear Is What You Get - configure on the timeline
 * - Integrated Preview: Video player with real-time audio sync
 * - Direct Render: No confirmation dialogs - single-click render
 * 
 * @see /SCENEFLOW_AI_DESIGN_DOCUMENT.md for architecture decisions
 */

'use client'

import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import debounce from 'lodash/debounce'
import { coerceSceneSfxFlatArray } from '@/lib/script/segmentScript'
import {
  computeClipAudioTime,
  loopingDrift,
  clampAudioPlaybackRate,
  computeCueMusicGain,
  MUSIC_FADE_MAX_SEC,
} from '@/lib/audio/loopingAudioSync'
import {
  isMusicActiveInBeatWindow,
} from '@/lib/scene/mixerMusicTiming'
import {
  computeSpeechDuckMultiplier,
  mixerMusicClipsToRenderPayload,
  resolveMixerMusicClips,
  type MixerMusicClip,
  type SpeechDuckWindow,
} from '@/lib/scene/mixerScoreMusic'
import {
  buildCombinedSpeechDuckWindows,
  computeNarrationElasticAdjustments,
  mixerNarrationClipsToRenderPayload,
  resolveMixerNarrationClips,
  resolveUnifiedManualVideoRate,
} from '@/lib/scene/mixerNarrationCues'
import {
  getNarrationCueLanguages,
  getNarrationOwnedLineIds,
  getSceneNarrationCues,
} from '@/lib/script/sceneNarrationCues'
import {
  DEFAULT_MUSIC_FILE_DURATION_SEC,
  isBeatMusicEnabled,
  isCuedBeatMusicEnabled,
} from '@/lib/storyboard/musicPlayback'
import { getSceneBeats } from '@/lib/script/beatMigration'
import { isLiveStudioSegment } from '@/lib/production/productionStrategy'
import {
  applySceneMusicCues,
  isMusicCueScored,
  parsePersistedMusicCues,
  resolveActiveBeatScoreCue,
  resolveBeatMusicCue,
  resolveFallbackMusicCue,
  setBeatsMusicEnabled,
} from '@/lib/script/sceneMusicCues'
import {
  renderTransitionFromPreviousShot,
  resolveMixerSceneEnd,
  sceneOpeningFrameUrl,
  type ShotJoin,
} from '@/lib/storyboard/transitions'
import { SceneTransitionSelect } from '@/components/vision/SceneTransitionSelect'
import { toast } from 'sonner'
import { 
  Play, 
  Pause, 
  Volume2, 
  VolumeX,
  Globe,
  Film,
  MessageSquare,
  Music,
  Sparkles,
  Download,
  Loader2,
  CheckCircle2,
  Clock,
  SkipBack,
  SkipForward,
  AlertTriangle,
  Type,
  Plus,
  Trash2,
  X,
  Zap,
  Monitor,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  Video,
  PanelRightClose,
  PanelRightOpen,
  Languages,
  RefreshCw,
  RotateCcw,
  Clapperboard,
  Mic,
  Gauge,
  Repeat,
  Crop,
  Eye,
  EyeOff,
  Scissors,
  Layers,
  Sliders,
  ArrowRightLeft,
} from 'lucide-react'
import {
  applyFlowDirectorMixerRecommendationsToProductionData,
  extractFlowDirectorMixerSuggestions,
  formatMixerPatchSummaryEntries,
  markFlowDirectorMixerRecommendationOnScene,
  resolveSegmentForRecommendation,
  revertFlowDirectorMixerSnapshot,
  type FlowDirectorMixerEditSnapshot,
  type SceneVideoRecommendation,
} from '@/lib/intelligence/scene-video-reviewer-types'
import {
  listPlayableTakes,
  chronologicalPlayableTakes,
  resolveLiveTake,
  applyVideoTakeSelection,
} from '@/lib/storyboard/mediaVersions'
import { Button } from '@/components/ui/Button'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/Input'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from '@/components/ui/select'
import { Progress } from '@/components/ui/progress'
import { GroupedLanguageSelector } from '@/components/vision/GroupedLanguageSelector'
import {
  isMasterStreamLanguage,
  listLanguageClipVersionOptions,
  resolveLanguageClipPlayback,
  streamLanguageLabel,
  withSelectedLanguageClip,
} from '@/lib/scene/languageClipVersions'
import {
  AUTO_SLOW_VIDEO_MIN_RATE,
  HYBRID_DUB_VIDEO_MIN_RATE,
  HYBRID_SLOW_VIDEO_MIN_RATE,
  MAX_DUB_AUDIO_PLAYBACK_RATE,
  computeDubAudioSpeedForVideo,
  computeSlowVideoRateForDub,
  presentSegmentForShotMethod,
  resolveDubTimingStrategy,
  resolveHybridDubTiming,
  resolveLanguageShotMethod,
  resolveShotVideoPlaybackRate,
  videoWallDurationSec,
} from '@/lib/scene/languageShotLocalize'
import { processWithConcurrency } from '@/lib/utils/concurrent-processor'
import {
  extractPromptSignageText,
  extractSpokenLineFromPrompt,
} from '@/lib/scene/languageClipPrompt'
import { cn, forceDownload } from '@/lib/utils'
import { SUPPORTED_LANGUAGES, FLAG_EMOJIS } from '@/constants/languages'
import {
  mergeStreamSelectorLanguages,
  type ProjectStream,
} from '@/lib/streams/projectStreams'
import { MixerTimeline } from './MixerTimeline'
import { NarrationCueControls } from './NarrationCueControls'
import { ScoreMusicControls, type ScoreShotRow } from './ScoreMusicControls'
import { ScenePreviewPlayer } from './ScenePreviewPlayer'
import { ProductionSectionHeader } from './ProductionSectionHeader'
import type { SceneRenderQueuedInfo } from '@/lib/video/sceneRenderQueue'
import type { AudioClipInfo } from './MixerTimeline'

// =============================================================================
import type {
  ProductionStreamType,
  ProductionTarget,
  SceneSegment,
  SceneProductionData,
  ProductionStream,
  TextOverlay,
  TextOverlayStyle,
  TextOverlayPosition,
  TextOverlayTiming,
  AudioTrackConfig,
  MixerAudioTracks,
  MixerDialogueClipConfig,
  MixerLanguageShotConfig,
  MixerLoudnessTarget,
  MixerMusicShotConfig,
  MixerNarrationCueConfig,
  MixerSegmentAudioConfig,
  MixerSettingsPersistPayload,
  SceneEndTransitionOverride,
  SceneIntroTransition,
  ShotHoldStyle,
  ShotPreHoldStyle,
  TextOverlayTranslationsByLanguage,
  WatermarkAnchor,
  WatermarkConfig,
} from './types'
import {
  BACKGROUND_MUSIC_DEFAULT_VOLUME,
  BACKGROUND_MUSIC_LEVEL_PRESETS,
  buildLanguageMixerSnapshot,
  buildSegmentAudioConfigsForSegments,
  DEFAULT_MIXER_AUDIO_TRACKS,
  DEFAULT_MIXER_COLLAPSED_SECTIONS,
  DEFAULT_WATERMARK_CONFIG,
  getSharedMixerUiSettings,
  mergeMixerSettings,
  mergeMixerSettingsForLanguage,
  migrateLegacyLocalStorageSettings,
  migrateMixerSettingsByLanguage,
} from '@/lib/scene/mixerSettings'
import {
  applyResolvedOverlaysForLanguage,
  applyResolvedWatermarkForLanguage,
  autoTranslateMixerTextOverlays,
  autoTranslateWatermarkText,
  getOverlayTranslationStatus,
  getWatermarkTranslationStatus,
  resolveOverlayText,
} from '@/lib/storyboard/mixerTextTranslations'
import {
  getResolvedDialogueClipsForScene,
  inferNarrationTimelinePrefixCount,
} from './audioTrackBuilder'
import {
  alignSegmentsToDialogueTimeline,
  clipMatchesDialogueLineId,
  computePlaybackSegmentDuration,
  computeSegmentContentDuration,
  getClipsAssignedToSegment,
  MIXER_DIALOGUE_INTRA_GAP_SEC,
} from '@/lib/scene/mixerTiming'
import {
  clampWatermarkCropPercent,
  getFrameCropClipPath,
  WATERMARK_CROP_DEFAULT,
  WATERMARK_CROP_MAX,
  WATERMARK_CROP_MIN,
} from '@/lib/video/segmentVideoCrop'
import {
  filterMixerIncludedSegments,
  isMixerBeatIncluded,
  listIncludedBeatVideos,
  listMixerBeatRows,
  segmentHasMixerPlayableVideo,
  type MixerBeatRow,
} from '@/lib/scene/mixerBeatInclude'
import {
  anySegmentEmbedAudioIncluded,
  isBeatEmbedAudioIncluded,
  resolveBeatPreviewVolume,
  resolveSegmentEmbedAudioForRender,
} from '@/lib/scene/segmentAudioPreview'
import {
  formatTrimTimeSec,
  parseTrimTimeInput,
  resolveSegmentSourceDurationSec,
  resolveVideoTrimWindow,
  MIN_TRIM_PLAYABLE_SEC,
} from '@/lib/video/segmentVideoTrim'

export type { ProductionTarget, TextOverlay, TextOverlayStyle, TextOverlayPosition, TextOverlayTiming, AudioTrackConfig, MixerAudioTracks }

/** Treat 0 as a valid dialogue start time (unlike `||` fallbacks). */
function mixerDialogueStart(clip: { startTime?: number }, idx: number, fallbackStep: number): number {
  if (clip.startTime != null && Number.isFinite(clip.startTime)) return clip.startTime
  return idx * fallbackStep
}

/** Decoded file length can exceed stored DB duration; correct above this delta (seconds). */
const DIALOGUE_DURATION_METADATA_DELTA_SEC = 0.5

/** Stable key for per-line mixer state (must match audioTrackBuilder clip ids). */
function dialogueClipConfigKey(clip: { id?: string; clipId?: string }, idx: number): string {
  return clip.id ?? clip.clipId ?? `dialogue-${idx}`
}

const DIALOGUE_PLAYBACK_RATE_MIN = 0.5
const DIALOGUE_PLAYBACK_RATE_MAX = 1.5

const DIALOGUE_SPEED_PRESETS = [0.5, 0.75, 1, 1.25, 1.5] as const

function clampDialoguePlaybackRate(r: number | undefined): number {
  if (r == null || !Number.isFinite(r) || r <= 0) return 1
  return Math.min(DIALOGUE_PLAYBACK_RATE_MAX, Math.max(DIALOGUE_PLAYBACK_RATE_MIN, r))
}

/** Wall-clock span for a dialogue file played at `playbackRate` (source seconds / rate). */
function dialogueClipWallDuration(sourceSeconds: number | undefined, playbackRate: number | undefined): number {
  const src = sourceSeconds ?? 3
  return src / clampDialoguePlaybackRate(playbackRate)
}

import { type RenderMode } from '@/lib/video/RenderStrategyRouter'

// NOTE: IndexedDB functions are imported dynamically to avoid SSR bundling issues
// Use: const { storeVideo } = await import('@/lib/storage/indexedDB')

// Text overlay presets
const TEXT_OVERLAY_PRESETS: Record<string, Partial<TextOverlay>> = {
  'title': {
    position: { x: 50, y: 50, anchor: 'center' },
    style: {
      preset: 'title',
      fontFamily: 'Inter',
      fontSize: 10,
      fontWeight: 700,
      color: '#FFFFFF',
      textShadow: true,
      padding: 0,
    },
    timing: { startTime: 0, duration: -1, fadeInMs: 500, fadeOutMs: 500 },
    animation: { enter: 'fade', exit: 'fade' },
  },
  'lower-third': {
    position: { x: 5, y: 80, anchor: 'bottom-left' },
    style: {
      preset: 'lower-third',
      fontFamily: 'Inter',
      fontSize: 4,
      fontWeight: 600,
      color: '#FFFFFF',
      backgroundColor: '#000000',
      backgroundOpacity: 0.7,
      textShadow: false,
      padding: 12,
    },
    timing: { startTime: 0, duration: 5, fadeInMs: 300, fadeOutMs: 300 },
    animation: { enter: 'slide-left', exit: 'fade' },
  },
  'subtitle': {
    position: { x: 50, y: 90, anchor: 'bottom-center' },
    style: {
      preset: 'subtitle',
      fontFamily: 'Inter',
      fontSize: 3.5,
      fontWeight: 500,
      color: '#FFFFFF',
      backgroundColor: '#000000',
      backgroundOpacity: 0.6,
      textShadow: false,
      padding: 8,
    },
    timing: { startTime: 0, duration: -1, fadeInMs: 200, fadeOutMs: 200 },
    animation: { enter: 'fade', exit: 'fade' },
  },
}

// ============================================================================
// Mixer persistence type aliases (canonical types in ./types.ts)
// ============================================================================

export type {
  WatermarkAnchor,
  WatermarkConfig,
} from './types'
export { DEFAULT_WATERMARK_CONFIG } from '@/lib/scene/mixerSettings'

/** Individual dialogue line control in the mixer */
export type AudioClipConfig = MixerDialogueClipConfig

export type SegmentAudioConfig = MixerSegmentAudioConfig

export interface SceneAudioAssets {
  /** Narration audio per language: { en: { url, duration }, th: { url, duration } } */
  narrationAudio?: Record<string, { url?: string; duration?: number }>
  /** Legacy narration URL */
  narrationAudioUrl?: string
  /** Narration text for display */
  narration?: string
  /** Dialogue audio per language */
  dialogueAudio?: Record<string, Array<{
    audioUrl?: string
    duration?: number
    character?: string
    line?: string
  }>>
  /** Dialogue lines (text) */
  dialogue?: Array<{ character?: string; line?: string; text?: string }>
  /** Music audio URL (global, not language-specific) */
  musicAudio?: string
  /** Target play duration for scene music (loops clip) */
  musicDuration?: number
  /** Probed/generated clip file length in seconds */
  musicFileDuration?: number
  /** Music description */
  music?: string | { description?: string }
  /**
   * Scene record with beats + sceneMusicCues so Mixer can schedule Score
   * against the playback timeline. Absent means legacy musicAudio only.
   */
  scoreScene?: Record<string, unknown>
  /** SFX entries (global, not language-specific) */
  sfx?: Array<{
    audioUrl?: string
    description?: string
    startTime?: number
    duration?: number
  }>
}

type RenderStatus = 'idle' | 'preparing' | 'rendering' | 'complete' | 'error'
type ActiveRenderMode = 'local' | 'server' | 'headless'

const RESOLUTION_TRIGGER_LABELS: Record<'720p' | '1080p' | '4K', string> = {
  '720p': '720p (Standard HD)',
  '1080p': '1080p (Full HD)',
  '4K': '4K (Ultra HD)',
}

interface SceneProductionMixerProps {
  sceneId: string
  sceneNumber: number
  projectId: string
  segments: SceneSegment[]
  productionData: SceneProductionData | null
  audioAssets: SceneAudioAssets
  /** Text overlays for the scene */
  textOverlays?: TextOverlay[]
  /** Callback when text overlays change */
  onTextOverlaysChange?: (overlays: TextOverlay[]) => void
  /** Cloud or headless render was accepted and can be tracked outside this panel. */
  onSceneRenderQueued?: (info: SceneRenderQueuedInfo) => void
  /** Callback when render completes successfully */
  onRenderComplete?: (
    downloadUrl: string,
    language: string,
    streamType?: ProductionStreamType,
    meta?: { durationSeconds?: number }
  ) => void
  /** Callback to update production streams in parent */
  onProductionStreamsChange?: (streams: ProductionStream[]) => void
  /** Whether segment generation is in progress */
  isGeneratingBeats?: boolean
  /** User's subscription tier for render routing */
  userTier?: 'trial' | 'starter' | 'pro' | 'studio' | 'enterprise'
  /** Remaining server renders this month (for trial/starter tiers) */
  remainingServerRenders?: number
  /** Scene index (0-based) for audio generation API calls */
  sceneIndex?: number
  /** Generate audio for a specific scene, audio type, and language */
  onGenerateSceneAudio?: (sceneIdx: number, audioType: 'narration' | 'dialogue', characterName?: string, dialogueIndex?: number, language?: string) => void | Promise<void>
  /**
   * Generate the dialogue and narration stream for one language across every
   * scene, then backfill caption and mixer-text translations.
   */
  onGenerateLanguageStream?: (language: string) => void | Promise<void>
  /** Whether audio generation is in progress */
  isGeneratingAudio?: boolean
  /** Current production target: animatic vs video preview + language for audio */
  productionTarget: ProductionTarget
  onProductionTargetChange: (target: ProductionTarget) => void
  /** Beat videos exist — enables Video output target */
  videoGenerationAvailable: boolean
  /** Persist segment timing after auto-align or manual edits */
  onSegmentsChange?: (segments: SceneSegment[]) => void
  /** Persist mixer UI settings to scene production data (per language) */
  onMixerSettingsChange?: (payload: MixerSettingsPersistPayload) => void
  /** Project-level configured language streams (visionPhase.streams). */
  projectStreams?: ProjectStream[]
  /** Script scenes, so the end-of-scene join can be saved on transitionToNext. */
  scenes?: any[]
  script?: any
  onScriptChange?: (script: any) => void
  /** Generate a language clip for one shot from the translated line. */
  onGenerateLanguageVersion?: (segment: SceneSegment) => void
  /** Segment ID currently generating a language clip version */
  generatingLanguageClipId?: string | null
  /** Project Master Stream language (any of the 14 UI languages; defaults to 'en'). */
  masterLanguage?: string
}

// ============================================================================
// Constants
// ============================================================================

const TRACK_COLORS = {
  narration: { icon: 'text-purple-400', bg: 'bg-purple-500/10', border: 'border-purple-500/30', slider: 'bg-purple-500' },
  dialogue: { icon: 'text-blue-400', bg: 'bg-blue-500/10', border: 'border-blue-500/30', slider: 'bg-blue-500' },
  sfx: { icon: 'text-amber-400', bg: 'bg-amber-500/10', border: 'border-amber-500/30', slider: 'bg-amber-500' },
  music: { icon: 'text-green-400', bg: 'bg-green-500/10', border: 'border-green-500/30', slider: 'bg-green-500' },
}

// ============================================================================
// Utility Functions
// ============================================================================

function formatTime(secs: number): string {
  // Handle invalid values
  if (!Number.isFinite(secs) || secs < 0) {
    return '0:00'
  }
  const m = Math.floor(secs / 60)
  const s = Math.floor(secs % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

function formatTimeWithMs(secs: number): string {
  // Handle invalid values
  if (!Number.isFinite(secs) || secs < 0) {
    return '0:00.0'
  }
  const m = Math.floor(secs / 60)
  const s = Math.floor(secs % 60)
  const ms = Math.round((secs % 1) * 10)
  return `${m}:${s.toString().padStart(2, '0')}.${ms}`
}

/**
 * Parse time string in format "M:SS", "M:SS.s", or just seconds number
 * Returns seconds as float, or NaN if invalid
 */
function parseTime(input: string): number {
  const trimmed = input.trim()
  
  // Try parsing as plain number first (seconds)
  const asNumber = parseFloat(trimmed)
  if (!isNaN(asNumber) && !trimmed.includes(':')) {
    return Math.max(0, asNumber)
  }
  
  // Parse M:SS or M:SS.s format
  const match = trimmed.match(/^(\d+):(\d{1,2})(?:\.(\d))?$/)
  if (match) {
    const minutes = parseInt(match[1], 10)
    const seconds = parseInt(match[2], 10)
    const tenths = match[3] ? parseInt(match[3], 10) / 10 : 0
    if (seconds < 60) {
      return Math.max(0, minutes * 60 + seconds + tenths)
    }
  }
  
  return NaN
}

// ============================================================================
// Sub-Components
// ============================================================================

function animaticKeyframeUrl(segment: SceneSegment): string | null {
  const ext = segment as SceneSegment & { keyframeUrl?: string | null; thumbnailUrl?: string | null }
  const u =
    segment.startFrameUrl ||
    segment.references?.startFrameUrl ||
    segment.visualFrame ||
    (segment.assetType === 'image' ? segment.activeAssetUrl : null) ||
    ext.keyframeUrl ||
    ext.thumbnailUrl ||
    null
  return u && String(u).trim() ? String(u) : null
}

/**
 * Stream type tabs for mixer/streams navigation.
 */
function ProductionTargetSelector({
  productionTarget,
  onProductionTargetChange,
  videoGenerationAvailable,
  availableLanguages,
  disabled,
}: {
  productionTarget: ProductionTarget
  onProductionTargetChange: (target: ProductionTarget) => void
  videoGenerationAvailable: boolean
  availableLanguages: string[]
  disabled?: boolean
}) {
  const { streamType } = productionTarget

  return (
    <div className="flex items-center gap-2 flex-wrap justify-end">
      <div className="flex gap-1 p-1 bg-gray-800/60 rounded-lg border border-gray-700/80">
        <button
          type="button"
          onClick={() => onProductionTargetChange({ ...productionTarget, streamType: 'video' })}
          disabled={disabled || !videoGenerationAvailable}
          className={cn(
            'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors',
            streamType === 'video'
              ? 'bg-indigo-600 text-white'
              : 'text-gray-400 hover:text-gray-200 hover:bg-gray-700/60',
            !videoGenerationAvailable && 'opacity-50 cursor-not-allowed'
          )}
          title={!videoGenerationAvailable ? 'Generate shot videos to enable Video output.' : undefined}
        >
          <Video className="w-3.5 h-3.5" />
          Video
        </button>
      </div>
      {availableLanguages.length > 0 && (
        <GroupedLanguageSelector
          value={productionTarget.language}
          onValueChange={(code) => onProductionTargetChange({ ...productionTarget, language: code })}
          filterCodes={availableLanguages}
          size="sm"
          intent="navigate"
          showFlags={true}
          disabled={disabled}
          className="min-w-[140px]"
          placeholder="Select language..."
          formatName={(lang) => streamLanguageLabel(lang.code, lang.name)}
        />
      )}
    </div>
  )
}

function AudioTrackRow({
  type,
  label,
  icon: Icon,
  config,
  onConfigChange,
  audioUrl,
  audioDuration,
  videoTotalDuration,
  segmentCount,
  subtitle,
  clipCount,
  hasAudio,
  disabled,
  // New props for individual audio controls
  dialogueClips,
  dialogueClipConfigs,
  onDialogueClipConfigChange,
  isCollapsed = false,
  onToggleCollapse,
  onRegenerate,
  isRegenerating,
  scoreMode = false,
  scorePanel,
  narrationCueMode = false,
  narrationPanel,
}: {
  type: 'narration' | 'dialogue' | 'music' | 'sfx'
  label: string
  icon: React.ElementType
  config: AudioTrackConfig
  onConfigChange: (config: AudioTrackConfig) => void
  audioUrl?: string
  audioDuration?: number
  videoTotalDuration?: number
  segmentCount?: number
  subtitle?: string
  clipCount?: number
  hasAudio: boolean
  disabled?: boolean
  // New props
  dialogueClips?: Array<{
    id?: string
    audioUrl?: string
    duration?: number
    startTime?: number
    character?: string
    line?: string
  }>
  dialogueClipConfigs?: Record<string, AudioClipConfig>
  onDialogueClipConfigChange?: (configs: Record<string, AudioClipConfig>) => void
  isCollapsed?: boolean
  onToggleCollapse?: () => void
  onRegenerate?: () => void
  isRegenerating?: boolean
  /** Score cues own shot coverage, loop, and fades — hide Mixer copies. */
  scoreMode?: boolean
  /** Per-track and per-shot score controls, shown under the master Score row. */
  scorePanel?: React.ReactNode
  /** Shot-aligned Narration cues own shot spans and per-cue previews — hide legacy single-clip range selector. */
  narrationCueMode?: boolean
  /** Per-cue narration controls and broadcast warmth EQ, shown under the master Narration row. */
  narrationPanel?: React.ReactNode
}) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false)
  const colors = TRACK_COLORS[type]
  
  // Calculate effective end segment (-1 means last segment)
  const effectiveEndSegment = config.endSegment === -1
    ? (segmentCount || 1) - 1
    : Math.min(config.endSegment, (segmentCount || 1) - 1)
  
  // Calculate time delta for elastic timing warning (background music is trimmed to video duration and never extends playback)
  const timeDelta = (type !== 'music' && audioDuration && videoTotalDuration && audioDuration > videoTotalDuration) 
    ? audioDuration - videoTotalDuration 
    : 0
  
  const togglePreview = () => {
    if (!audioRef.current) return
    if (isPreviewPlaying) {
      audioRef.current.pause()
      setIsPreviewPlaying(false)
    } else {
      audioRef.current.currentTime = config.startOffset
      if (type === 'music') {
        audioRef.current.playbackRate = clampAudioPlaybackRate(config.playbackRate)
        audioRef.current.loop = config.loop !== false
      }
      audioRef.current.volume = config.volume
      audioRef.current.play().catch(() => {})
      setIsPreviewPlaying(true)
    }
  }
  
  useEffect(() => {
    const audio = audioRef.current
    if (audio) {
      const handleEnded = () => setIsPreviewPlaying(false)
      audio.addEventListener('ended', handleEnded)
      return () => audio.removeEventListener('ended', handleEnded)
    }
  }, [])
  
  const bgClass = config.enabled ? `${colors.bg} ${colors.border}` : 'bg-gray-800/30 border-gray-700/50 opacity-60'
  
  return (
    <div className={`rounded-lg border transition-all ${bgClass}`}>
      {/* Header Row - Clickable for collapse */}
      <div 
        className={`flex items-center gap-3 p-4 ${onToggleCollapse ? 'cursor-pointer hover:bg-white/5' : ''}`}
        onClick={onToggleCollapse}
      >
        {/* Collapse Toggle */}
        {onToggleCollapse && (
          <button
            onClick={(e) => { e.stopPropagation(); onToggleCollapse(); }}
            className="w-5 h-5 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
          >
            {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        )}
        
        <div className={`w-9 h-9 rounded-full bg-gray-700/50 flex items-center justify-center`}>
          <Icon className={`w-4 h-4 ${colors.icon}`} />
        </div>
        
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`font-medium whitespace-nowrap ${config.enabled ? 'text-white' : 'text-gray-400'}`}>
              {label}
            </span>
            {hasAudio ? (
              <Badge variant="outline" className={`text-[10px] ${colors.icon} border-current/30 bg-current/10`}>
                Ready
              </Badge>
            ) : (
              <Badge variant="outline" className="text-[10px] text-gray-500 border-gray-600">
                No Audio
              </Badge>
            )}
            {clipCount && clipCount > 1 && (
              <Badge variant="outline" className="text-[10px] text-gray-400 border-gray-600">
                {clipCount} clips
              </Badge>
            )}
            {audioDuration && (
              <span className="text-xs text-gray-500">
                {formatTime(audioDuration)}
              </span>
            )}
            {timeDelta > 0 && (
              <Badge variant="outline" className="text-[10px] text-amber-400 border-amber-500/30 bg-amber-500/10 flex items-center gap-1 whitespace-nowrap">
                <AlertTriangle className="w-3 h-3 flex-shrink-0" />
                +{timeDelta.toFixed(1)}s extended
              </Badge>
            )}
          </div>
          {subtitle && (
            <p className="text-xs text-gray-500 truncate mt-0.5">{subtitle}</p>
          )}
          {timeDelta > 0 && (
            <p className="text-xs text-amber-400/80 mt-0.5">
              Audio exceeds video • Video will freeze on last frame
            </p>
          )}
        </div>
        
        {/* Regenerate Button */}
        {onRegenerate && (
          <button
            onClick={(e) => { e.stopPropagation(); onRegenerate(); }}
            disabled={disabled || isRegenerating}
            className="p-2 rounded-lg transition-colors bg-gray-700/50 text-gray-400 hover:bg-gray-600 hover:text-white disabled:opacity-40"
            title={`Regenerate ${label} audio`}
          >
            {isRegenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          </button>
        )}
        
        {/* Preview Button */}
        {hasAudio && audioUrl && !narrationCueMode && (
          <button
            onClick={(e) => { e.stopPropagation(); togglePreview(); }}
            disabled={disabled}
            className={`
              p-2 rounded-lg transition-colors
              ${isPreviewPlaying 
                ? 'bg-purple-600 text-white' 
                : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
              }
            `}
          >
            {isPreviewPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
        )}
        
        {/* Enable Toggle */}
        <div onClick={(e) => e.stopPropagation()}>
          <Switch
            checked={config.enabled}
            onCheckedChange={(enabled) => onConfigChange({ ...config, enabled })}
            disabled={disabled || !hasAudio}
          />
        </div>
      </div>
      
      {/* Controls Row - Only visible when enabled and not collapsed */}
      {config.enabled && hasAudio && !isCollapsed && (
        <div className="flex flex-col gap-3 px-4 pb-4 pt-3 border-t border-gray-700/50">
          {/* Beat Range Selector */}
          {!scoreMode && !narrationCueMode && segmentCount && segmentCount > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-gray-500 uppercase w-16">Shots</span>
              <div className="flex items-center gap-1 flex-wrap">
                {Array.from({ length: segmentCount }).map((_, i) => {
                  const isInRange = i >= config.startSegment && i <= effectiveEndSegment
                  const isStart = i === config.startSegment
                  const isEnd = i === effectiveEndSegment
                  
                  return (
                    <button
                      key={i}
                      onClick={() => {
                        if (i < config.startSegment) {
                          // Clicked before range - extend start backward
                          onConfigChange({ ...config, startSegment: i })
                        } else if (i > effectiveEndSegment) {
                          // Clicked after range - extend end forward
                          onConfigChange({ ...config, endSegment: i })
                        } else if (isStart && config.startSegment < effectiveEndSegment) {
                          // Clicked start - shrink from start
                          onConfigChange({ ...config, startSegment: i + 1 })
                        } else if (isEnd && effectiveEndSegment > config.startSegment) {
                          // Clicked end - shrink from end  
                          onConfigChange({ ...config, endSegment: i - 1 })
                        } else if (isStart && isEnd) {
                          // Single segment selected - reset to all
                          onConfigChange({ ...config, startSegment: 0, endSegment: -1 })
                        }
                      }}
                      disabled={disabled}
                      className={`
                        w-8 h-7 rounded text-[10px] font-medium transition-colors
                        ${isInRange 
                          ? 'bg-purple-600/40 text-purple-200 border border-purple-500/50' 
                          : 'bg-gray-700/50 text-gray-500 border border-gray-600/40 hover:bg-gray-600/50'
                        }
                        ${isStart && isEnd ? 'rounded-lg' : isStart ? 'rounded-l-lg rounded-r-none' : isEnd ? 'rounded-r-lg rounded-l-none' : 'rounded-none'}
                      `}
                    >
                      #{i + 1}
                    </button>
                  )
                })}
              </div>
              <span className="text-[10px] text-gray-500 ml-1">
                {config.startSegment === 0 && effectiveEndSegment === (segmentCount - 1)
                  ? 'All'
                  : `#${config.startSegment + 1}${config.startSegment !== effectiveEndSegment ? ` → #${effectiveEndSegment + 1}` : ''}`
                }
              </span>
            </div>
          )}
          
          {/* Volume */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-gray-500 uppercase w-16">Volume</span>
            <Slider
              value={[config.volume * 100]}
              onValueChange={([v]) => onConfigChange({ ...config, volume: v / 100 })}
              max={100}
              step={1}
              className="flex-1"
              disabled={disabled}
            />
            <span className="text-xs text-gray-400 w-10 text-right font-mono">
              {Math.round(config.volume * 100)}%
            </span>
          </div>

          {/* Background Music Level Presets & One-Click Auto-Reduce */}
          {type === 'music' && (
            <div className="flex flex-col gap-2 px-2.5 py-2 rounded-md bg-zinc-950/80 border border-zinc-800/80">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-purple-300">
                    Background Music Level
                  </span>
                  {config.autoDuck && (
                    <span className="text-[10px] text-emerald-400/90 font-mono">
                      (~{Math.max(1, Math.round(config.volume * 0.398 * 100))}% under clip audio)
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    onConfigChange({
                      ...config,
                      volume: BACKGROUND_MUSIC_DEFAULT_VOLUME,
                      autoDuck: true,
                      duckDb: -8,
                    })
                  }
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors border ${
                    Math.abs(config.volume - BACKGROUND_MUSIC_DEFAULT_VOLUME) < 0.015 && !!config.autoDuck
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/50'
                      : 'bg-purple-500/20 text-purple-200 border-purple-500/40 hover:bg-purple-500/30'
                  }`}
                  title="Auto-reduce music to recommended 15% background bed level and duck -8 dB under principal video clip audio"
                >
                  Auto-Reduce Background (15%)
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {BACKGROUND_MUSIC_LEVEL_PRESETS.map((preset) => {
                  const isActive = Math.abs(config.volume - preset.volume) < 0.015
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        onConfigChange({
                          ...config,
                          volume: preset.volume,
                          autoDuck: preset.volume <= 0.25 ? true : config.autoDuck,
                          duckDb: config.duckDb ?? -8,
                        })
                      }
                      title={preset.description}
                      className={`px-2 py-1 rounded text-[10px] font-medium transition-colors border text-center ${
                        isActive
                          ? 'bg-purple-600/35 text-purple-100 border-purple-400/60'
                          : 'bg-zinc-900/90 text-zinc-400 border-zinc-800 hover:bg-zinc-800 hover:text-zinc-200'
                      }`}
                    >
                      {preset.label} ({Math.round(preset.volume * 100)}%)
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Auto-Ducking (-8 dB under Principal Clip Audio / Dialogue / Narration) for Music & SFX */}
          {(type === 'music' || type === 'sfx') && (
            <div
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-zinc-950/70 border border-zinc-800/80"
              title="Auto-Ducking (-8 dB sidechain gain reduction under principal video clip audio, A1 Dialogue & A2 Narration)"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                  {type === 'music' ? 'Auto-Lower Under Clip Audio & Speech' : 'Auto-Lower During Speech'}
                </span>
                <span className="text-[10px] text-zinc-500 truncate">
                  {type === 'music'
                    ? 'Reduces music by -8 dB under principal video clip audio & dialogue'
                    : 'Gently lowers volume while someone is speaking'}
                </span>
              </div>
              <Switch
                checked={!!config.autoDuck}
                onCheckedChange={(autoDuck) =>
                  onConfigChange({
                    ...config,
                    autoDuck,
                    duckDb: config.duckDb ?? -8,
                    ...(type === 'music' && autoDuck && config.volume > 0.25
                      ? { volume: BACKGROUND_MUSIC_DEFAULT_VOLUME }
                      : {}),
                  })
                }
                disabled={disabled}
                className="scale-90"
              />
            </div>
          )}

          {/* Music: repeat, fade, speed */}
          {type === 'music' && (
            <>
              {!scoreMode && (
                <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-gray-500 w-16 shrink-0">
                  <Repeat className="w-3 h-3" />
                  <span className="text-[10px] uppercase">Repeat</span>
                </div>
                <Switch
                  checked={config.loop !== false}
                  onCheckedChange={(loop) => onConfigChange({ ...config, loop })}
                  disabled={disabled}
                  className="scale-90"
                />
              </div>
                </>
              )}

              <div className="flex items-center gap-2">
                <span className="text-[10px] text-gray-500 uppercase w-16 shrink-0">Fade In</span>
                <Slider
                  value={[Math.round((config.fadeInSec ?? 0) * 10) / 10]}
                  onValueChange={([v]) =>
                    onConfigChange({
                      ...config,
                      fadeInSec: Math.max(0, Math.min(MUSIC_FADE_MAX_SEC, v)),
                    })
                  }
                  max={Math.min(MUSIC_FADE_MAX_SEC, Math.max(1, videoTotalDuration ?? MUSIC_FADE_MAX_SEC))}
                  step={0.5}
                  className="flex-1"
                  disabled={disabled}
                />
                <span className="text-xs text-gray-400 w-10 text-right font-mono tabular-nums">
                  {(config.fadeInSec ?? 0).toFixed(1)}s
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[10px] text-gray-500 uppercase w-16 shrink-0">Fade Out</span>
                <Slider
                  value={[Math.round((config.fadeOutSec ?? 0) * 10) / 10]}
                  onValueChange={([v]) =>
                    onConfigChange({
                      ...config,
                      fadeOutSec: Math.max(0, Math.min(MUSIC_FADE_MAX_SEC, v)),
                    })
                  }
                  max={Math.min(MUSIC_FADE_MAX_SEC, Math.max(1, videoTotalDuration ?? MUSIC_FADE_MAX_SEC))}
                  step={0.5}
                  className="flex-1"
                  disabled={disabled}
                />
                <span className="text-xs text-gray-400 w-10 text-right font-mono tabular-nums">
                  {(config.fadeOutSec ?? 0).toFixed(1)}s
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-gray-500 w-16 shrink-0">
                    <Gauge className="w-3 h-3" />
                    <span className="text-[10px] uppercase">Speed</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1 max-w-[220px] sm:max-w-none">
                    {DIALOGUE_SPEED_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={disabled}
                        onClick={() => onConfigChange({ ...config, playbackRate: preset })}
                        className={cn(
                          'px-1.5 py-0.5 rounded text-[9px] font-medium transition-colors tabular-nums',
                          Math.abs((config.playbackRate ?? 1) - preset) < 0.02
                            ? 'bg-purple-600 text-white'
                            : 'bg-gray-700/80 text-gray-300 hover:bg-gray-600'
                        )}
                      >
                        {preset}×
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={disabled || Math.abs((config.playbackRate ?? 1) - 1) < 0.02}
                      onClick={() => onConfigChange({ ...config, playbackRate: 1 })}
                      className="text-[9px] text-gray-500 hover:text-gray-300 px-1 disabled:opacity-40"
                    >
                      Reset
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Slider
                    value={[Math.round((config.playbackRate ?? 1) * 100)]}
                    onValueChange={([v]) =>
                      onConfigChange({
                        ...config,
                        playbackRate: clampAudioPlaybackRate(v / 100),
                      })
                    }
                    min={50}
                    max={150}
                    step={5}
                    className="flex-1"
                    disabled={disabled}
                  />
                  <span className="text-[10px] text-gray-400 w-11 text-right tabular-nums">
                    {Math.round((config.playbackRate ?? 1) * 100)}%
                  </span>
                </div>
              </div>
            </>
          )}
          
          {scoreMode && scorePanel}
          {narrationCueMode && narrationPanel}

          {/* Individual Dialogue Line Controls */}
          {type === 'dialogue' && dialogueClips && dialogueClips.length > 0 && dialogueClipConfigs && onDialogueClipConfigChange && (
            <DialogueLineControls
              dialogueClips={dialogueClips}
              clipConfigs={dialogueClipConfigs}
              onConfigChange={onDialogueClipConfigChange}
              globalVolume={config.volume}
              disabled={disabled}
            />
          )}
          
          {/* Timing warnings */}
          {config.startOffset > 0 && videoTotalDuration && config.startOffset >= videoTotalDuration && (
            <div className="flex items-center gap-2 px-2 py-1.5 rounded bg-red-500/10 border border-red-500/30">
              <AlertTriangle className="w-3.5 h-3.5 text-red-400 flex-shrink-0" />
              <span className="text-[11px] text-red-400">
                Audio starts at {formatTime(config.startOffset)} but video is only {formatTime(videoTotalDuration)} long
              </span>
            </div>
          )}
        </div>
      )}
      
      {/* Hidden Audio Element */}
      {audioUrl && <audio ref={audioRef} src={audioUrl} preload="metadata" />}
    </div>
  )
}

/**
 * DialogueLineControls - Individual audio controls for each dialogue line
 * Allows users to adjust timing and volume for each voice over clip
 */
function DialogueLineControls({
  dialogueClips,
  clipConfigs,
  onConfigChange,
  globalVolume,
  disabled,
}: {
  dialogueClips: Array<{
    id?: string
    audioUrl?: string
    duration?: number
    startTime?: number
    character?: string
    line?: string
  }>
  clipConfigs: Record<string, AudioClipConfig>
  onConfigChange: (configs: Record<string, AudioClipConfig>) => void
  globalVolume: number
  disabled?: boolean
}) {
  const audioRefs = useRef<(HTMLAudioElement | null)[]>([])
  const [playingIndex, setPlayingIndex] = useState<number | null>(null)

  useEffect(() => {
    if (playingIndex === null) return
    const audio = audioRefs.current[playingIndex]
    if (!audio) return
    const clip = dialogueClips[playingIndex]
    const key = dialogueClipConfigKey(clip, playingIndex)
    audio.playbackRate = clampDialoguePlaybackRate(clipConfigs[key]?.playbackRate)
  }, [clipConfigs, playingIndex, dialogueClips])
  
  if (!dialogueClips || dialogueClips.length === 0) {
    return null
  }
  
  const togglePreview = (index: number) => {
    const audio = audioRefs.current[index]
    if (!audio) return
    
    if (playingIndex === index) {
      audio.pause()
      setPlayingIndex(null)
    } else {
      // Stop any playing audio
      if (playingIndex !== null && audioRefs.current[playingIndex]) {
        audioRefs.current[playingIndex]?.pause()
      }
      audio.currentTime = 0
      const clip = dialogueClips[index]
      const key = dialogueClipConfigKey(clip, index)
      audio.volume = Math.max(0, Math.min(1, (clipConfigs[key]?.volume ?? 1) * globalVolume))
      audio.playbackRate = clampDialoguePlaybackRate(clipConfigs[key]?.playbackRate)
      audio.play().catch(() => {})
      setPlayingIndex(index)
    }
  }
  
  const handleAudioEnded = (index: number) => {
    if (playingIndex === index) {
      setPlayingIndex(null)
    }
  }
  
  const updateClipConfig = (index: number, updates: Partial<AudioClipConfig>) => {
    const clip = dialogueClips[index]
    const clipId = dialogueClipConfigKey(clip, index)
    const current = clipConfigs[clipId] || {
      id: clipId,
      enabled: true,
      volume: 1,
      startTime: clip.startTime ?? 0,
      duration: clip.duration || 3,
      playbackRate: 1,
    }
    onConfigChange({
      ...clipConfigs,
      [clipId]: { ...current, ...updates }
    })
  }
  
  return (
    <div className="mt-3 pt-3 border-t border-gray-700/50 space-y-2">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] text-gray-500 uppercase tracking-wide">Individual Dialogue Lines</span>
        <span className="text-[10px] text-gray-500">{dialogueClips.length} clips</span>
      </div>
      <p className="text-[10px] text-gray-500 leading-snug -mt-1 mb-2">
        Speed fits each line to the cut. English from Veo is already time-fit per shot; use this mainly for translated dubs.
      </p>
      
      {dialogueClips.map((clip, index) => {
        const clipId = dialogueClipConfigKey(clip, index)
        const startT = clip.startTime ?? 0
        const dur = clip.duration || 3
        const wallDur = dialogueClipWallDuration(dur, clipConfigs[clipId]?.playbackRate)
        const config = clipConfigs[clipId] || {
          id: clipId,
          enabled: true,
          volume: 1,
          startTime: startT,
          duration: dur,
          playbackRate: 1,
        }
        const isPlaying = playingIndex === index
        
        return (
          <div
            key={clipId}
            className={`
              p-2.5 rounded-lg border transition-all
              ${config.enabled 
                ? 'bg-blue-500/10 border-blue-500/30' 
                : 'bg-gray-800/30 border-gray-700/50 opacity-60'
              }
            `}
          >
            {/* Clip Header */}
            <div className="flex items-center gap-2 mb-2">
              {/* Preview Button */}
              {clip.audioUrl && (
                <button
                  onClick={() => togglePreview(index)}
                  disabled={disabled || !config.enabled}
                  className={`
                    w-7 h-7 rounded-full flex items-center justify-center transition-colors flex-shrink-0
                    ${isPlaying 
                      ? 'bg-blue-600 text-white' 
                      : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                    }
                    ${!config.enabled ? 'opacity-50' : ''}
                  `}
                >
                  {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                </button>
              )}
              
              {/* Clip Info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-white">
                    {clip.character || `Line ${index + 1}`}
                  </span>
                  <span className="text-[10px] text-gray-500">
                    {formatTime(startT)} – {formatTime(startT + wallDur)}
                    {Math.abs((config.playbackRate ?? 1) - 1) > 0.02 && (
                      <span className="text-gray-600"> · {dur.toFixed(1)}s src</span>
                    )}
                  </span>
                </div>
                {clip.line && (
                  <p className="text-[10px] text-gray-400 truncate">&quot;{clip.line.slice(0, 40)}{clip.line.length > 40 ? '...' : ''}&quot;</p>
                )}
              </div>
              
              {/* Enable Toggle */}
              <Switch
                checked={config.enabled}
                onCheckedChange={(enabled) => updateClipConfig(index, { enabled })}
                disabled={disabled}
                className="scale-75"
              />
            </div>
            
            {/* Controls - Only visible when enabled */}
            {config.enabled && (
              <div className="space-y-2">
                {/* Volume Control */}
                <div className="flex items-center gap-2">
                  <Volume2 className="w-3 h-3 text-gray-500 flex-shrink-0" />
                  <Slider
                    value={[config.volume * 100]}
                    onValueChange={([v]) => updateClipConfig(index, { volume: v / 100 })}
                    max={100}
                    step={1}
                    className="flex-1"
                    disabled={disabled}
                  />
                  <span className="text-[10px] text-gray-400 w-8 text-right">
                    {Math.round(config.volume * 100)}%
                  </span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-gray-500">
                      <Gauge className="w-3 h-3 flex-shrink-0" />
                      <span className="text-[10px]">Speed</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1 max-w-[220px] sm:max-w-none">
                      {DIALOGUE_SPEED_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          disabled={disabled}
                          onClick={() => updateClipConfig(index, { playbackRate: preset })}
                          className={cn(
                            'px-1.5 py-0.5 rounded text-[9px] font-medium transition-colors tabular-nums',
                            Math.abs((config.playbackRate ?? 1) - preset) < 0.02
                              ? 'bg-blue-600 text-white'
                              : 'bg-gray-700/80 text-gray-300 hover:bg-gray-600'
                          )}
                        >
                          {preset}×
                        </button>
                      ))}
                      <button
                        type="button"
                        disabled={disabled || Math.abs((config.playbackRate ?? 1) - 1) < 0.02}
                        onClick={() => updateClipConfig(index, { playbackRate: 1 })}
                        className="text-[9px] text-gray-500 hover:text-gray-300 px-1 disabled:opacity-40"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Slider
                      value={[Math.round((config.playbackRate ?? 1) * 100)]}
                      onValueChange={([v]) =>
                        updateClipConfig(index, {
                          playbackRate: Math.min(
                            DIALOGUE_PLAYBACK_RATE_MAX,
                            Math.max(DIALOGUE_PLAYBACK_RATE_MIN, v / 100)
                          ),
                        })
                      }
                      min={50}
                      max={150}
                      step={5}
                      className="flex-1"
                      disabled={disabled}
                    />
                    <span className="text-[10px] text-gray-400 w-11 text-right tabular-nums">
                      {Math.round((config.playbackRate ?? 1) * 100)}%
                    </span>
                  </div>
                </div>
              </div>
            )}
            
            {/* Hidden Audio Element */}
            {clip.audioUrl && (
              <audio 
                ref={el => { audioRefs.current[index] = el }}
                src={clip.audioUrl} 
                preload="metadata"
                onEnded={() => handleAudioEnded(index)}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

/**
 * SegmentBeatVideoControls - Include/exclude beat videos from mixer preview and render
 */
function SegmentBeatVideoControls({
  rows,
  onBeatIncludeChange,
  onBeatIncludeAll,
  disabled,
  isCollapsed = false,
  onToggleCollapse,
  languageActive = false,
  languageCode,
  languageLabel,
  legacyLipsync = false,
  shotConfigs = {},
  onShotConfigChange,
  onRegenerateShot,
  onShotJoinChange,
  onApplyAllShotJoins,
  onTakeSelect,
  measuredDurations = {},
  onTrimChange,
  onResetTrim,
  onPreviewBeat,
  generatingLanguageClipId,
  onSelectLanguageTake,
  dubAudioBySegmentId = {},
  onAutoAlignShotVideoSpeed,
  onAutoAlignShotAudioSpeed,
  onAutoAlignAllShots,
  onBatchRegenerateShots,
  onSelectDialogueSignageShots,
  onRetainAllMasterShots,
}: {
  rows: MixerBeatRow[]
  onBeatIncludeChange: (segmentId: string, included: boolean) => void
  onBeatIncludeAll: (included: boolean) => void
  disabled?: boolean
  isCollapsed?: boolean
  onToggleCollapse?: () => void
  languageActive?: boolean
  languageCode?: string
  languageLabel?: string
  legacyLipsync?: boolean
  shotConfigs?: Record<string, MixerLanguageShotConfig>
  onShotConfigChange?: (segmentId: string, patch: MixerLanguageShotConfig) => void
  onRegenerateShot?: (segment: SceneSegment) => void
  onShotJoinChange?: (segmentId: string, shotJoin: ShotJoin) => void
  onApplyAllShotJoins?: (shotJoin: ShotJoin) => void
  onTakeSelect?: (segmentId: string, takeId: string) => void
  measuredDurations?: Record<string, number>
  onTrimChange?: (segmentId: string, inSec: number, outSec: number) => void
  onResetTrim?: (segmentId: string) => void
  onPreviewBeat?: (segmentId: string) => void
  generatingLanguageClipId?: string | null
  onSelectLanguageTake?: (segmentId: string, clipId: string) => void
  dubAudioBySegmentId?: Record<string, { naturalSec: number; effectiveSec: number; clipIds: string[] }>
  onAutoAlignShotVideoSpeed?: (segmentId: string) => void
  onAutoAlignShotAudioSpeed?: (segmentId: string) => void
  onAutoAlignAllShots?: (mode: 'slow-video' | 'hybrid' | 'audio-speed' | 'reset') => void
  onBatchRegenerateShots?: () => void
  onSelectDialogueSignageShots?: () => void
  onRetainAllMasterShots?: () => void
}) {
  const [expandedTrimSegmentId, setExpandedTrimSegmentId] = useState<string | null>(null)

  if (rows.length === 0) return null

  const togglable = rows.filter((row) => row.segment)
  const allIncluded = togglable.length > 0 && togglable.every((row) => isMixerBeatIncluded(row.segment!))
  const excludedCount = rows.filter((row) => !row.segment || !isMixerBeatIncluded(row.segment)).length

  const methodCounts = togglable.reduce(
    (acc, row) => {
      const hasLanguageClip =
        languageActive &&
        !!languageCode &&
        !resolveLanguageClipPlayback(row.segment!, languageCode).usingMaster
      const m = resolveLanguageShotMethod({
        config: shotConfigs[row.segment!.segmentId],
        klingLipsyncEnabled: legacyLipsync,
        hasLanguageClip,
      })
      if (m === 'regenerate') acc.regenerate += 1
      else acc.double += 1
      return acc
    },
    { double: 0, regenerate: 0 }
  )

  const toggleSegment = (segmentId: string) => {
    const seg = rows.find((row) => row.segment?.segmentId === segmentId)?.segment
    if (!seg) return
    onBeatIncludeChange(segmentId, !isMixerBeatIncluded(seg))
  }

  return (
    <div className="bg-zinc-900/80 border border-zinc-800 rounded-lg">
      <div
        className={`flex items-center justify-between p-3 ${onToggleCollapse ? 'cursor-pointer hover:bg-white/[0.03]' : ''}`}
        onClick={onToggleCollapse}
      >
        <div className="flex items-center gap-2">
          {onToggleCollapse && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                onToggleCollapse()
              }}
              className="w-5 h-5 flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
            >
              {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          )}
          <Video className="w-4 h-4 text-cyan-400" />
          <span className="text-xs font-semibold text-zinc-200 uppercase tracking-wider">Shot Video</span>
          <span className="text-[11px] text-zinc-500 font-mono">
            {rows.length} {rows.length === 1 ? 'shot' : 'shots'}
            {excludedCount > 0 ? ` · ${excludedCount} excluded` : ''}
          </span>
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation()
            onBeatIncludeAll(!allIncluded)
          }}
          disabled={disabled}
          className="text-xs text-cyan-400 hover:text-cyan-300 transition-colors"
        >
          {allIncluded ? 'Exclude All' : 'Include All'}
        </button>
      </div>

      {!isCollapsed && (
        <div className="px-3 pb-3 space-y-2.5 border-t border-zinc-800/80 pt-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Excluded shots stay in your project but are hidden from preview and scene render.
            </p>
            {rows.length > 1 && onApplyAllShotJoins && (
              <div className="flex items-center gap-1 bg-zinc-950/80 border border-zinc-800 rounded px-1.5 py-0.5">
                <span className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500 mr-1">
                  Batch Join:
                </span>
                {([
                  ['cut', 'All Cut'],
                  ['dissolve', 'All Dissolve'],
                  ['fade', 'All Fade'],
                ] as const).map(([joinVal, joinLabel]) => (
                  <button
                    key={joinVal}
                    type="button"
                    disabled={disabled}
                    onClick={() => onApplyAllShotJoins(joinVal)}
                    className="px-1.5 py-0.5 rounded text-[9px] font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                  >
                    {joinLabel}
                  </button>
                ))}
              </div>
            )}
          </div>
          {languageActive && (
            <div className="rounded-md bg-zinc-950/90 border border-violet-500/30 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Languages className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-violet-200">
                    {languageLabel || 'Language'} Stream Shot Planner
                  </span>
                  <span className="text-[10px] font-mono text-zinc-400">
                    Dub Master: {methodCounts.double} · Regenerate: {methodCounts.regenerate}
                  </span>
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  {onSelectDialogueSignageShots && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={onSelectDialogueSignageShots}
                      className="px-2 py-0.5 rounded text-[10px] font-medium bg-violet-500/20 border border-violet-500/40 text-violet-200 hover:bg-violet-500/30 transition-colors"
                      title="Mark shots with dialogue or visible signage for Regenerate while retaining all other master shots"
                    >
                      Select Dialogue &amp; Signage Shots
                    </button>
                  )}
                  {onRetainAllMasterShots && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={onRetainAllMasterShots}
                      className="px-2 py-0.5 rounded text-[10px] font-medium bg-zinc-900 border border-zinc-700 text-zinc-300 hover:text-white transition-colors"
                      title="Retain all master shots and dub audio over them"
                    >
                      Retain All Master
                    </button>
                  )}
                  {methodCounts.regenerate > 0 && onBatchRegenerateShots && (
                    <button
                      type="button"
                      disabled={disabled || !!generatingLanguageClipId}
                      onClick={onBatchRegenerateShots}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/30 transition-colors disabled:opacity-50"
                      title="Regenerate selected shots in the target language while retaining unselected shots"
                    >
                      {generatingLanguageClipId ? (
                        <Loader2 className="w-2.5 h-2.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-2.5 h-2.5" />
                      )}
                      <span>Regenerate Selected ({methodCounts.regenerate})</span>
                    </button>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-amber-200/90 leading-relaxed">
                {languageLabel || 'This language'} is often 10–30% longer than the Master stream.
                <strong className="text-zinc-100"> Dub Master</strong> retains the 15s master shot and fits dubbed audio (15s handle → ≥85% video → ≤1.15× audio cap), while{' '}
                <strong className="text-zinc-100">Regenerate</strong> builds a native localized 15s clip (on-camera dialogue &amp; optional signage).
              </p>
              {onAutoAlignAllShots && (
                <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-zinc-800/80">
                  <span className="text-[9px] font-semibold uppercase tracking-wider text-zinc-400 mr-1">
                    Align Dub Duration:
                  </span>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onAutoAlignAllShots('hybrid')}
                    className="px-2 py-0.5 rounded text-[10px] font-medium bg-amber-500/15 border border-amber-500/40 text-amber-200 hover:bg-amber-500/25 transition-colors"
                    title="Expand 15s master handle first, gently slow video down to 85% floor, and cap audio at 1.15× with optical Push Hold"
                  >
                    15s Hybrid Align (Handle → 85% Video → ≤1.15× Audio)
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onAutoAlignAllShots('slow-video')}
                    className="px-2 py-0.5 rounded text-[10px] font-medium bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/25 transition-colors"
                    title="Slow each shot down to match dubbed dialogue duration"
                  >
                    Slow Videos to Fit Dub
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onAutoAlignAllShots('audio-speed')}
                    className="px-2 py-0.5 rounded text-[10px] font-medium bg-blue-500/15 border border-blue-500/40 text-blue-200 hover:bg-blue-500/25 transition-colors"
                    title="Speed up dubbed dialogue audio (hard-capped at 1.15×) so it fits naturally"
                  >
                    Fit Dub Audio Speed (≤1.15×)
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onAutoAlignAllShots('reset')}
                    className="px-1.5 py-0.5 rounded text-[10px] font-mono text-zinc-400 hover:text-zinc-200 bg-zinc-900 border border-zinc-800"
                    title="Reset all shot video speeds and dialogue speeds to 100%"
                  >
                    Reset 1.0×
                  </button>
                </div>
              )}
            </div>
          )}
          {rows.map((row, i) => {
            const seg = row.segment
            const included = !!seg && isMixerBeatIncluded(seg)
            const hasPlayableClip = !!seg && segmentHasMixerPlayableVideo(seg)
            const trimSource = seg
              ? resolveSegmentSourceDurationSec(seg, measuredDurations[seg.segmentId])
              : 0
            const trimWindow = seg ? resolveVideoTrimWindow(seg, trimSource) : null
            const isTrimExpanded = !!seg && expandedTrimSegmentId === seg.segmentId
            const playableTakes = seg
              ? chronologicalPlayableTakes(seg.takes, seg.activeAssetUrl)
              : []
            const activeLiveTakeId = seg
              ? resolveLiveTake(seg.takes, seg.currentTakeId, seg.activeAssetUrl)?.id
              : undefined
            const langPlayback =
              languageActive && seg && languageCode
                ? resolveLanguageClipPlayback(seg, languageCode)
                : null
            const method = seg
              ? resolveLanguageShotMethod({
                  config: shotConfigs[seg.segmentId],
                  klingLipsyncEnabled: legacyLipsync,
                  hasLanguageClip: !!langPlayback && !langPlayback.usingMaster,
                })
              : 'double'
            const videoRate = resolveShotVideoPlaybackRate(seg ? shotConfigs[seg.segmentId] : undefined)
            const langTakeOptions =
              languageActive && seg && languageCode
                ? listLanguageClipVersionOptions(seg.languageVersions?.[languageCode])
                : []
            const currentLangOption = langTakeOptions.find((o) => o.isCurrent)
            const dubInfo = seg ? dubAudioBySegmentId[seg.segmentId] : undefined
            const playableSec = trimWindow?.playableSec ?? 0
            const stretchedVideoSec = videoWallDurationSec(playableSec, videoRate)
            const promptSignage = seg
              ? extractPromptSignageText(seg.userEditedPrompt || seg.generatedPrompt)
              : undefined
            const hasShotDialogue =
              !!seg &&
              ((seg.dialogueLineIds?.length ?? 0) > 0 ||
                (seg.dialogueLines?.length ?? 0) > 0 ||
                (dubInfo?.clipIds.length ?? 0) > 0)
            const isGeneratingThisShot = !!seg && generatingLanguageClipId === seg.segmentId
            return (
              <div
                key={row.beatId}
                className={cn(
                  'flex flex-col gap-2 p-2.5 rounded-md transition-colors border',
                  included
                    ? 'bg-zinc-950/70 border-zinc-800 hover:border-zinc-700'
                    : 'bg-zinc-950/30 border-zinc-800/50 opacity-65'
                )}
              >
                <div className="flex items-center gap-2">
                <button
                  onClick={() => seg && toggleSegment(seg.segmentId)}
                  disabled={disabled || !seg}
                  className={cn(
                    'w-9 h-7 rounded text-xs font-medium transition-colors flex-shrink-0 flex items-center justify-center border',
                    included
                      ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/25'
                      : 'bg-zinc-800/60 border-zinc-700 text-zinc-500 hover:text-zinc-300'
                  )}
                  title={seg ? (included ? 'Exclude from mixer' : 'Include in mixer') : 'This shot has no clip yet'}
                >
                  {included ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                </button>
                <div className="flex-1 min-w-0 flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs text-zinc-200 font-semibold font-mono">
                    Shot #{row.beatNumber ?? i + 1}
                  </span>
                  {!seg ? (
                    <span className="text-[10px] uppercase tracking-wide text-zinc-500">
                      No clip
                    </span>
                  ) : !included ? (
                    <span className="text-[10px] uppercase tracking-wide text-zinc-500">
                      Excluded
                    </span>
                  ) : trimWindow?.isTrimmed ? (
                    <span className="text-[10px] uppercase tracking-wide text-amber-400/90 font-mono">
                      Trimmed ({trimWindow.playableSec.toFixed(1)}s)
                    </span>
                  ) : trimWindow ? (
                    <span className="text-[10px] text-zinc-500 font-mono">
                      {trimWindow.playableSec.toFixed(1)}s
                    </span>
                  ) : null}

                  {/* Stream Source Status Badge when mixing a localized stream */}
                  {languageActive && seg && included && (
                    <span
                      className={cn(
                        'px-1.5 py-0.2 rounded text-[9px] font-mono font-semibold uppercase border',
                        method !== 'regenerate'
                          ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                          : langPlayback && !langPlayback.usingMaster
                            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                            : 'bg-violet-500/20 border-violet-500/40 text-violet-200'
                      )}
                      title={
                        method !== 'regenerate'
                          ? 'Retaining original master clip and dubbing audio'
                          : langPlayback && !langPlayback.usingMaster
                            ? `Using localized ${languageCode?.toUpperCase()} regenerated video clip`
                            : 'Marked for localized regeneration — click Regenerate to build clip'
                      }
                    >
                      {method !== 'regenerate'
                        ? 'Dub Master'
                        : langPlayback && !langPlayback.usingMaster
                          ? `Localized (${languageCode?.toUpperCase()} ${currentLangOption?.label ?? 'v1'})`
                          : 'Needs Regen'}
                    </span>
                  )}

                  {/* Content hints (Dialogue / Signage) */}
                  {languageActive && seg && hasShotDialogue && (
                    <span className="px-1.5 py-0.2 rounded bg-blue-500/10 border border-blue-500/30 text-[9px] font-mono text-blue-300">
                      Dialogue
                    </span>
                  )}
                  {languageActive && seg && promptSignage && (
                    <span
                      className="px-1.5 py-0.2 rounded bg-amber-500/10 border border-amber-500/30 text-[9px] font-mono text-amber-300 truncate max-w-[140px]"
                      title={`Detected on-screen signage in prompt: "${promptSignage}"`}
                    >
                      Signage: &ldquo;{promptSignage}&rdquo;
                    </span>
                  )}

                  {/* Take Switcher pills when multiple takes exist */}
                  {seg && playableTakes.length > 1 && onTakeSelect && (
                    <div className="inline-flex items-center gap-0.5 ml-1 bg-zinc-900 border border-zinc-800 rounded px-1 py-0.5">
                      {playableTakes.map((take, tIdx) => {
                        const isCurrentTake = activeLiveTakeId
                          ? take.id === activeLiveTakeId
                          : tIdx === playableTakes.length - 1
                        return (
                          <button
                            key={take.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => onTakeSelect(seg.segmentId, take.id)}
                            className={cn(
                              'px-1.5 py-0.2 rounded text-[9px] font-mono font-semibold transition-colors',
                              isCurrentTake
                                ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-500/40'
                                : 'text-zinc-400 hover:text-zinc-200'
                            )}
                            title={`Switch to Take ${tIdx + 1}${take.durationSec ? ` (${take.durationSec.toFixed(1)}s)` : ''}`}
                          >
                            T{tIdx + 1}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
                {seg && hasPlayableClip && onTrimChange && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      setExpandedTrimSegmentId((prev) =>
                        prev === seg.segmentId ? null : seg.segmentId
                      )
                    }
                    className={cn(
                      'inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium border transition-colors',
                      isTrimExpanded || trimWindow?.isTrimmed
                        ? 'bg-amber-500/20 border-amber-500/40 text-amber-200 hover:bg-amber-500/30'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:text-white hover:border-zinc-600'
                    )}
                    title="Trim start and end of this shot clip"
                  >
                    <Scissors className="w-3 h-3 text-amber-400" />
                    <span>Trim</span>
                  </button>
                )}
                <Switch
                  checked={included}
                  onCheckedChange={(checked) => seg && onBeatIncludeChange(seg.segmentId, checked)}
                  disabled={disabled || !seg}
                />
                </div>
                {seg && hasPlayableClip && isTrimExpanded && onTrimChange && (
                  <div className="pt-1">
                    <BeatTrimRangeEditor
                      segment={seg}
                      sourceDurationSec={trimSource}
                      measuredDurations={measuredDurations}
                      onTrimChange={(inSec, outSec) => onTrimChange(seg.segmentId, inSec, outSec)}
                      onReset={() => onResetTrim?.(seg.segmentId)}
                      onPreview={() => onPreviewBeat?.(seg.segmentId)}
                      disabled={disabled}
                    />
                  </div>
                )}
                {languageActive && seg && (
                  <div className="space-y-2 pl-11">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {([
                          ['double', 'Dub Master'],
                          ['regenerate', 'Regenerate'],
                        ] as const).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              const alreadyRegenerate = method === 'regenerate'
                              onShotConfigChange?.(seg.segmentId, { method: value })
                              if (value !== 'regenerate' || !languageCode) return
                              const playback = resolveLanguageClipPlayback(seg, languageCode)
                              if (playback.usingMaster || alreadyRegenerate) onRegenerateShot?.(seg)
                            }}
                            className={cn(
                              'px-2 py-0.5 rounded text-[10px] border transition-colors',
                              method === value || (value === 'double' && method !== 'regenerate')
                                ? 'bg-violet-600/40 border-violet-400/50 text-violet-100'
                                : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                            )}
                          >
                            {label}
                          </button>
                        ))}

                        {/* Regenerate action + Localized Language Take Switcher */}
                        {method === 'regenerate' && (
                          <>
                            <button
                              type="button"
                              disabled={disabled || isGeneratingThisShot}
                              onClick={() => onRegenerateShot?.(seg)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/30 transition-colors disabled:opacity-50"
                              title="Generate or re-generate a localized clip for this shot in the selected language"
                            >
                              {isGeneratingThisShot ? (
                                <Loader2 className="w-2.5 h-2.5 animate-spin" />
                              ) : (
                                <RefreshCw className="w-2.5 h-2.5" />
                              )}
                              <span>
                                {langPlayback && !langPlayback.usingMaster ? 'Regen New Take' : 'Generate Localized Clip'}
                              </span>
                            </button>

                            {langTakeOptions.length > 0 && onSelectLanguageTake && (
                              <div className="inline-flex items-center gap-0.5 bg-zinc-900 border border-zinc-800 rounded px-1 py-0.5">
                                <span className="text-[9px] text-zinc-500 font-mono mr-0.5">
                                  {languageCode?.toUpperCase()}:
                                </span>
                                {langTakeOptions.map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    disabled={disabled}
                                    onClick={() => onSelectLanguageTake(seg.segmentId, opt.id)}
                                    className={cn(
                                      'px-1.5 py-0.2 rounded text-[9px] font-mono font-semibold transition-colors',
                                      opt.isCurrent
                                        ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-500/40'
                                        : 'text-zinc-400 hover:text-zinc-200'
                                    )}
                                    title={`Switch to localized take ${opt.label}`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      {/* Video vs. Dub Duration Comparison & Quick Align Buttons */}
                      <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono">
                        <span className="text-zinc-400">
                          Clip: {playableSec.toFixed(1)}s
                          {Math.abs(videoRate - 1) > 0.01 ? (
                            <span className="text-cyan-300">
                              {' '}→ {stretchedVideoSec.toFixed(1)}s @ {Math.round(videoRate * 100)}%
                            </span>
                          ) : null}
                        </span>
                        {dubInfo && dubInfo.effectiveSec > 0 && (
                          <>
                            <span className="text-zinc-600">|</span>
                            <span
                              className={cn(
                                dubInfo.effectiveSec > stretchedVideoSec + 0.15
                                  ? 'text-amber-300 font-semibold'
                                  : 'text-emerald-300'
                              )}
                            >
                              Dub: {dubInfo.effectiveSec.toFixed(1)}s
                            </span>
                            {onAutoAlignShotVideoSpeed && (
                              <button
                                type="button"
                                disabled={disabled}
                                onClick={() => onAutoAlignShotVideoSpeed(seg.segmentId)}
                                className="px-1.5 py-0.2 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/25 font-sans text-[9px]"
                                title="Slow this shot's video (down to 67% / 1.5× duration) to match its dubbed dialogue"
                              >
                                Slow Video to Fit
                              </button>
                            )}
                            {onAutoAlignShotAudioSpeed && (
                              <button
                                type="button"
                                disabled={disabled}
                                onClick={() => onAutoAlignShotAudioSpeed(seg.segmentId)}
                                className="px-1.5 py-0.2 rounded bg-blue-500/15 border border-blue-500/40 text-blue-200 hover:bg-blue-500/25 font-sans text-[9px]"
                                title="Speed up this shot's dubbed dialogue (hard-capped at 1.15×) to fit the video clip"
                              >
                                Fit Audio Speed (≤1.15×)
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Signage / On-Screen Text Override when Regenerate is selected */}
                    {method === 'regenerate' && (
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-zinc-500 w-16 shrink-0">Signage</span>
                        <Input
                          value={shotConfigs[seg.segmentId]?.signageText ?? ''}
                          onChange={(e) =>
                            onShotConfigChange?.(seg.segmentId, {
                              signageText: e.target.value,
                            })
                          }
                          disabled={disabled}
                          placeholder={
                            promptSignage
                              ? `Detected "${promptSignage}" — enter translated ${languageLabel || ''} signage (or leave blank to auto-translate)`
                              : `Optional translated on-screen signage / text for ${languageLabel || 'this language'} video regen`
                          }
                          className="h-6 text-[11px] bg-zinc-900/90 border-zinc-800 text-zinc-200 placeholder:text-zinc-600"
                        />
                      </div>
                    )}

                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] text-zinc-500 w-16 shrink-0">Video speed</span>
                      <Slider
                        value={[Math.round(videoRate * 100)]}
                        onValueChange={([v]) =>
                          onShotConfigChange?.(seg.segmentId, {
                            videoPlaybackRate: Math.min(1.5, Math.max(0.5, v / 100)),
                          })
                        }
                        min={50}
                        max={150}
                        step={1}
                        className="flex-1 min-w-[120px]"
                        disabled={disabled}
                      />
                      <span className="text-[10px] text-zinc-400 w-10 text-right tabular-nums">
                        {Math.round(videoRate * 100)}%
                      </span>
                      <div className="flex items-center gap-0.5">
                        {([
                          [0.67, '67% (1.5×)'],
                          [0.75, '75%'],
                          [0.85, '85%'],
                          [1.0, '100%'],
                        ] as const).map(([presetRate, presetLabel]) => {
                          const isPresetActive = Math.abs(videoRate - presetRate) < 0.02
                          return (
                            <button
                              key={presetRate}
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                onShotConfigChange?.(seg.segmentId, {
                                  videoPlaybackRate: presetRate,
                                })
                              }
                              className={cn(
                                'px-1.5 py-0.2 rounded text-[9px] font-mono border transition-colors',
                                isPresetActive
                                  ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                                  : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-zinc-300'
                              )}
                              title={`Set shot video playback rate to ${presetLabel}`}
                            >
                              {presetLabel}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                )}
                {i < rows.length - 1 && seg && (
                  <label
                    className="flex items-center gap-2 pl-11 text-[10px] text-zinc-400"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <span>Into next</span>
                    <select
                      value={seg.shotJoin === 'dissolve' || seg.shotJoin === 'fade' ? seg.shotJoin : 'cut'}
                      disabled={disabled}
                      onChange={(event) =>
                        onShotJoinChange?.(seg.segmentId, event.target.value as ShotJoin)
                      }
                      aria-label={`Transition from shot ${i + 1} to shot ${i + 2}`}
                      className="bg-zinc-900 border border-zinc-700 rounded px-2 py-0.5 text-[10px] text-zinc-200 disabled:opacity-60"
                    >
                      <option value="cut">Cut</option>
                      <option value="dissolve">Dissolve</option>
                      <option value="fade">Fade to black</option>
                    </select>
                  </label>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function BeatTrimRangeEditor({
  segment,
  sourceDurationSec,
  measuredDurations,
  onTrimChange,
  onReset,
  onPreview,
  disabled,
}: {
  segment: SceneSegment
  sourceDurationSec: number
  measuredDurations: Record<string, number>
  onTrimChange: (inSec: number, outSec: number) => void
  onReset: () => void
  onPreview: () => void
  disabled?: boolean
}) {
  const source = resolveSegmentSourceDurationSec(
    segment,
    measuredDurations[segment.segmentId] ?? sourceDurationSec
  )
  const trim = resolveVideoTrimWindow(segment, source)
  const maxEnd = source
  const minGap = MIN_TRIM_PLAYABLE_SEC

  const setIn = (inSec: number) => {
    const nextIn = Math.max(0, Math.min(inSec, trim.outSec - minGap))
    onTrimChange(nextIn, trim.outSec)
  }

  const setOut = (outSec: number) => {
    const nextOut = Math.min(maxEnd, Math.max(outSec, trim.inSec + minGap))
    onTrimChange(trim.inSec, nextOut)
  }

  const inPct = source > 0 ? (trim.inSec / source) * 100 : 0
  const outPct = source > 0 ? (trim.outSec / source) * 100 : 100

  return (
    <div className="space-y-3 rounded-md border border-amber-500/25 bg-zinc-950/90 p-3">
      <div className="relative h-8 rounded bg-zinc-900 overflow-hidden border border-zinc-800">
        <div className="absolute inset-y-0 left-0 bg-zinc-950/90" style={{ width: `${inPct}%` }} />
        <div
          className="absolute inset-y-0 bg-amber-500/30 border-x-2 border-amber-400"
          style={{ left: `${inPct}%`, width: `${Math.max(0, outPct - inPct)}%` }}
        />
        <div
          className="absolute inset-y-0 right-0 bg-zinc-950/90"
          style={{ width: `${100 - outPct}%` }}
        />
        <div className="absolute inset-0 flex items-center justify-between px-2.5 text-[10px] font-mono">
          <span className="text-zinc-400">IN {formatTrimTimeSec(trim.inSec)}s</span>
          <span className="text-amber-200 font-semibold">
            {trim.playableSec.toFixed(1)}s playable
          </span>
          <span className="text-zinc-400">OUT {formatTrimTimeSec(trim.outSec)}s</span>
        </div>
      </div>

      {/* Quick Trim Presets */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[9px] uppercase tracking-wider text-zinc-500 mr-1">Quick Trim:</span>
        <button
          type="button"
          disabled={disabled || source <= minGap + 0.5}
          onClick={() => setIn(Math.min(trim.outSec - minGap, 0.5))}
          className="px-2 py-0.5 rounded text-[10px] font-mono bg-zinc-900 border border-zinc-700/80 text-zinc-300 hover:text-white hover:border-amber-500/40 disabled:opacity-40"
          title="Trim 0.5s off the start (head) of the clip"
        >
          Trim 0.5s Start
        </button>
        <button
          type="button"
          disabled={disabled || source <= minGap + 0.5}
          onClick={() => setOut(Math.max(trim.inSec + minGap, source - 0.5))}
          className="px-2 py-0.5 rounded text-[10px] font-mono bg-zinc-900 border border-zinc-700/80 text-zinc-300 hover:text-white hover:border-amber-500/40 disabled:opacity-40"
          title="Trim 0.5s off the end (tail) of the clip"
        >
          Trim 0.5s End
        </button>
        <button
          type="button"
          disabled={disabled || source <= minGap * 1.5}
          onClick={() => {
            const margin = Math.max(0.1, Number((source * 0.1).toFixed(1)))
            const nextIn = Math.min(margin, source - minGap)
            const nextOut = Math.max(nextIn + minGap, source - margin)
            onTrimChange(nextIn, nextOut)
          }}
          className="px-2 py-0.5 rounded text-[10px] font-mono bg-zinc-900 border border-zinc-700/80 text-zinc-300 hover:text-white hover:border-amber-500/40 disabled:opacity-40"
          title="Keep the center 80% of the clip (trim 10% head and 10% tail)"
        >
          Center 80%
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-[10px] text-zinc-400 uppercase tracking-wide mb-1 block">Start (In)</label>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={disabled}
              onClick={() => setIn(trim.inSec - 0.5)}
            >
              -0.5s
            </Button>
            <Input
              value={formatTrimTimeSec(trim.inSec)}
              disabled={disabled}
              className="h-8 text-xs font-mono bg-zinc-900 border-zinc-700"
              onChange={(e) => {
                const parsed = parseTrimTimeInput(e.target.value)
                if (parsed != null) setIn(parsed)
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={disabled}
              onClick={() => setIn(trim.inSec + 0.5)}
            >
              +0.5s
            </Button>
          </div>
          <Slider
            className="mt-2"
            value={[trim.inSec]}
            min={0}
            max={Math.max(minGap, trim.outSec - minGap)}
            step={0.1}
            disabled={disabled}
            onValueChange={([v]) => setIn(v)}
          />
        </div>
        <div>
          <label className="text-[10px] text-zinc-400 uppercase tracking-wide mb-1 block">End (Out)</label>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={disabled}
              onClick={() => setOut(trim.outSec - 0.5)}
            >
              -0.5s
            </Button>
            <Input
              value={formatTrimTimeSec(trim.outSec)}
              disabled={disabled}
              className="h-8 text-xs font-mono bg-zinc-900 border-zinc-700"
              onChange={(e) => {
                const parsed = parseTrimTimeInput(e.target.value)
                if (parsed != null) setOut(parsed)
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={disabled}
              onClick={() => setOut(trim.outSec + 0.5)}
            >
              +0.5s
            </Button>
          </div>
          <Slider
            className="mt-2"
            value={[trim.outSec]}
            min={trim.inSec + minGap}
            max={maxEnd}
            step={0.1}
            disabled={disabled}
            onValueChange={([v]) => setOut(v)}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
        <span className="font-mono">
          Source {source.toFixed(1)}s · Trimmed {trim.playableSec.toFixed(1)}s
          {trim.isTrimmed ? ' · Trimmed' : ''}
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={disabled || !trim.isTrimmed}
            onClick={onReset}
            className="text-amber-400 hover:text-amber-300 disabled:opacity-40"
          >
            Reset trim
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onPreview}
            className="text-cyan-400 hover:text-cyan-300"
          >
            Preview shot
          </button>
        </div>
      </div>
    </div>
  )
}

function SegmentBeatTrimControls({
  segments,
  shotNumbers,
  selectedSegmentId,
  onSelectSegment,
  measuredDurations,
  onTrimChange,
  onResetTrim,
  onPreviewBeat,
  disabled,
  isCollapsed = false,
  onToggleCollapse,
}: {
  segments: SceneSegment[]
  shotNumbers?: Record<string, number>
  selectedSegmentId: string | null
  onSelectSegment: (segmentId: string) => void
  measuredDurations: Record<string, number>
  onTrimChange: (segmentId: string, inSec: number, outSec: number) => void
  onResetTrim: (segmentId: string) => void
  onPreviewBeat: (segmentId: string) => void
  disabled?: boolean
  isCollapsed?: boolean
  onToggleCollapse?: () => void
}) {
  if (segments.length === 0) return null

  const selected =
    segments.find((s) => s.segmentId === selectedSegmentId) ?? segments[0]

  return (
    <div className="bg-zinc-900/80 border border-zinc-800 rounded-lg">
      <div
        className={`flex items-center justify-between p-3 ${onToggleCollapse ? 'cursor-pointer hover:bg-white/[0.03]' : ''}`}
        onClick={onToggleCollapse}
      >
        <div className="flex items-center gap-2">
          {onToggleCollapse && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                onToggleCollapse()
              }}
              className="w-5 h-5 flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
            >
              {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          )}
          <Scissors className="w-4 h-4 text-amber-400" />
          <span className="text-xs font-semibold text-zinc-200 uppercase tracking-wider">Shot Trim</span>
          <span className="text-[11px] text-zinc-500 font-mono">
            {segments.length} {segments.length === 1 ? 'shot' : 'shots'}
          </span>
        </div>
      </div>

      {!isCollapsed && (
        <div className="px-3 pb-3 space-y-3 border-t border-zinc-800/80 pt-2.5">
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Set where each shot video starts and ends in the source file. Trimming is non-destructive.
          </p>
          <div className="flex flex-wrap gap-2">
            {segments.map((seg, i) => {
              const source = resolveSegmentSourceDurationSec(
                seg,
                measuredDurations[seg.segmentId]
              )
              const { isTrimmed } = resolveVideoTrimWindow(seg, source)
              const active = seg.segmentId === selected.segmentId
              const shotNum = shotNumbers?.[seg.segmentId] ?? i + 1
              return (
                <button
                  key={seg.segmentId}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelectSegment(seg.segmentId)}
                  className={cn(
                    'px-2.5 py-1 rounded text-xs font-mono border transition-colors',
                    active
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  )}
                >
                  Shot #{shotNum}
                  {isTrimmed && (
                    <span className="ml-1 text-[9px] uppercase text-amber-400/80">Trimmed</span>
                  )}
                </button>
              )
            })}
          </div>
          <BeatTrimRangeEditor
            segment={selected}
            sourceDurationSec={resolveSegmentSourceDurationSec(
              selected,
              measuredDurations[selected.segmentId]
            )}
            measuredDurations={measuredDurations}
            onTrimChange={(inSec, outSec) => onTrimChange(selected.segmentId, inSec, outSec)}
            onReset={() => onResetTrim(selected.segmentId)}
            onPreview={() => onPreviewBeat(selected.segmentId)}
            disabled={disabled}
          />
        </div>
      )}
    </div>
  )
}

/**
 * SegmentAudioControls - Shot Audio, Intro/Close Freeze, Slow-Mo Speed, and Scene Bookend Alignment
 */
function SegmentAudioControls({
  segments,
  segmentConfigs,
  onConfigChange,
  masterVolume,
  onMasterVolumeChange,
  disabled,
  isCollapsed = false,
  onToggleCollapse,
  getPlaybackSegmentDuration,
  getEffectiveVideoRate,
  getEffectivePreHoldSec,
  audioTracks,
  languageActive = false,
  preserveBackgroundStem = true,
  extractingStemIds = {},
  onExtractSegmentStem,
  sceneIntroTransition,
  onSceneIntroChange,
  sceneEndTransition,
  onSceneEndChange,
}: {
  segments: SceneSegment[]
  segmentConfigs: Record<string, SegmentAudioConfig>
  onConfigChange: (configs: Record<string, SegmentAudioConfig>) => void
  masterVolume: number
  onMasterVolumeChange: (volume: number) => void
  disabled?: boolean
  isCollapsed?: boolean
  onToggleCollapse?: () => void
  getPlaybackSegmentDuration: (segment: SceneSegment) => number
  getEffectiveVideoRate?: (segmentId: string) => number
  getEffectivePreHoldSec?: (segmentId: string) => number
  audioTracks?: MixerAudioTracks
  languageActive?: boolean
  preserveBackgroundStem?: boolean
  extractingStemIds?: Record<string, boolean>
  onExtractSegmentStem?: (segment: SceneSegment) => void
  sceneIntroTransition?: SceneIntroTransition
  onSceneIntroChange?: (next: SceneIntroTransition) => void
  sceneEndTransition?: SceneEndTransitionOverride | null
  onSceneEndChange?: (next: SceneEndTransitionOverride | null) => void
}) {
  const allMuted = segments.length > 0 && segments.every(
    (seg) => !(segmentConfigs[seg.segmentId]?.includeAudio ?? true)
  )
  
  const toggleAll = () => {
    const newConfigs = { ...segmentConfigs }
    segments.forEach((seg) => {
      const current = newConfigs[seg.segmentId] || { includeAudio: true, volume: 1.0 }
      newConfigs[seg.segmentId] = { ...current, includeAudio: allMuted }
    })
    onConfigChange(newConfigs)
  }
  
  const toggleSegment = (segmentId: string) => {
    const current = segmentConfigs[segmentId] || { includeAudio: true, volume: 1.0 }
    onConfigChange({
      ...segmentConfigs,
      [segmentId]: { ...current, includeAudio: !current.includeAudio }
    })
  }
  
  const updateSegmentVolume = (segmentId: string, volume: number) => {
    const current = segmentConfigs[segmentId] || { includeAudio: true, volume: 1.0 }
    onConfigChange({
      ...segmentConfigs,
      [segmentId]: { ...current, volume }
    })
  }

  const patchSegmentConfig = (segmentId: string, patch: Partial<SegmentAudioConfig>) => {
    const current = segmentConfigs[segmentId] || { includeAudio: true, volume: 1.0 }
    onConfigChange({
      ...segmentConfigs,
      [segmentId]: { ...current, ...patch },
    })
  }

  const updateSegmentPreHold = (segmentId: string, preSegmentHoldSec: number) => {
    const clamped = Math.max(0, Math.min(10, Math.round(preSegmentHoldSec * 10) / 10))
    patchSegmentConfig(segmentId, {
      preSegmentHoldSec: clamped > 0 ? clamped : undefined,
      preHoldStyle: segmentConfigs[segmentId]?.preHoldStyle ?? 'push',
    })
  }

  const updateSegmentPreHoldStyle = (segmentId: string, preHoldStyle: ShotPreHoldStyle) => {
    patchSegmentConfig(segmentId, { preHoldStyle })
  }

  const updateSegmentVideoRate = (segmentId: string, rate: number) => {
    const clamped = Math.max(0.5, Math.min(1.5, Math.round(rate * 100) / 100))
    patchSegmentConfig(segmentId, {
      videoPlaybackRate: Math.abs(clamped - 1) < 0.01 ? undefined : clamped,
    })
  }

  const updateSegmentHold = (segmentId: string, postSegmentPause: number) => {
    const clamped = Math.max(0, Math.min(15, Math.round(postSegmentPause * 10) / 10))
    patchSegmentConfig(segmentId, {
      postSegmentPause: clamped > 0 ? clamped : undefined,
    })
  }

  const updateSegmentHoldStyle = (segmentId: string, holdStyle: ShotHoldStyle) => {
    patchSegmentConfig(segmentId, { holdStyle })
  }

  const updateSegmentLeadIn = (segmentId: string, audioLeadInSec: number) => {
    const clamped = Math.max(0, Math.min(1.0, Math.round(audioLeadInSec * 10) / 10))
    patchSegmentConfig(segmentId, {
      audioLeadInSec: clamped > 0 ? clamped : undefined,
    })
  }

  const updateSegmentTailOut = (segmentId: string, audioTailOutSec: number) => {
    const clamped = Math.max(0, Math.min(1.0, Math.round(audioTailOutSec * 10) / 10))
    patchSegmentConfig(segmentId, {
      audioTailOutSec: clamped > 0 ? clamped : undefined,
    })
  }
  
  return (
    <div className="bg-zinc-900/80 border border-zinc-800 rounded-lg">
      {/* Header with master volume */}
      <div 
        className={`flex items-center justify-between p-3 ${onToggleCollapse ? 'cursor-pointer hover:bg-white/[0.03]' : ''}`}
        onClick={onToggleCollapse}
      >
        <div className="flex items-center gap-2">
          {onToggleCollapse && (
            <button
              onClick={(e) => { e.stopPropagation(); onToggleCollapse(); }}
              className="w-5 h-5 flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
            >
              {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          )}
          <Sliders className="w-4 h-4 text-purple-400" />
          <span className="text-xs font-semibold text-zinc-200 uppercase tracking-wider">Shot Audio &amp; Pacing Alignment</span>
          <span className="text-[11px] text-zinc-500 font-mono">
            {segments.length} {segments.length === 1 ? 'shot' : 'shots'}
          </span>
        </div>
        <button
          onClick={(e) => { e.stopPropagation(); toggleAll(); }}
          disabled={disabled}
          className="text-xs text-purple-400 hover:text-purple-300 transition-colors"
        >
          {allMuted ? 'Unmute All' : 'Mute All'}
        </button>
      </div>
      
      {!isCollapsed && (
        <div className="px-3 pb-3 space-y-3 border-t border-zinc-800/80 pt-2.5">
          {/* Scene Bookends: Intro & Close Alignment */}
          {(onSceneIntroChange || onSceneEndChange) && (
            <div className="rounded-md border border-zinc-800 bg-zinc-950/75 p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                  Scene Bookends (Intro &amp; Close)
                </span>
                <span className="text-[9px] text-zinc-500">
                  Opening &amp; closing transitions + holds
                </span>
              </div>
              {onSceneIntroChange && sceneIntroTransition && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                  <div className="flex items-center gap-1">
                    <span className="text-zinc-500 uppercase w-11 shrink-0">Intro:</span>
                    {(
                      [
                        ['cut', 'Cut In'],
                        ['fade_in', 'Fade In'],
                      ] as const
                    ).map(([fx, lbl]) => {
                      const active = sceneIntroTransition.effect === fx
                      return (
                        <button
                          key={fx}
                          type="button"
                          disabled={disabled}
                          onClick={() =>
                            onSceneIntroChange({
                              ...sceneIntroTransition,
                              effect: fx,
                              durationSec: fx === 'fade_in' ? (sceneIntroTransition.durationSec || 0.8) : 0,
                            })
                          }
                          className={cn(
                            'px-2 py-0.5 rounded border font-medium transition-colors',
                            active
                              ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          )}
                        >
                          {lbl}
                        </button>
                      )
                    })}
                  </div>
                  <div className="flex items-center gap-1" title="Hold opening frame at the start of the scene before Shot 1 motion begins">
                    <span className="text-zinc-500 uppercase">Lead Hold:</span>
                    {[0, 1.0, 2.0].map((holdVal) => {
                      const active = Math.abs((sceneIntroTransition.leadInHoldSec ?? 0) - holdVal) < 0.05
                      return (
                        <button
                          key={holdVal}
                          type="button"
                          disabled={disabled}
                          onClick={() =>
                            onSceneIntroChange({
                              ...sceneIntroTransition,
                              leadInHoldSec: holdVal > 0 ? holdVal : undefined,
                            })
                          }
                          className={cn(
                            'px-1.5 py-0.5 rounded font-mono border transition-colors',
                            active
                              ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          )}
                        >
                          {holdVal === 0 ? '0s' : `+${holdVal.toFixed(0)}s`}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
              {onSceneEndChange && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                  <div className="flex items-center gap-1">
                    <span className="text-zinc-500 uppercase w-11 shrink-0">Close:</span>
                    {(
                      [
                        ['auto', 'Auto'],
                        ['cut', 'Cut'],
                        ['fade', 'Fade Out'],
                        ['dissolve', 'Dissolve'],
                      ] as const
                    ).map(([fx, lbl]) => {
                      const currentFx = sceneEndTransition?.effect ?? 'auto'
                      const active = currentFx === fx
                      return (
                        <button
                          key={fx}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            if (fx === 'auto') {
                              onSceneEndChange(null)
                            } else {
                              onSceneEndChange({
                                effect: fx,
                                durationSec: fx === 'cut' ? 0 : (sceneEndTransition?.durationSec || 1.0),
                                holdSec: sceneEndTransition?.holdSec ?? 0,
                              })
                            }
                          }}
                          className={cn(
                            'px-1.5 py-0.5 rounded border font-medium transition-colors',
                            active
                              ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          )}
                        >
                          {lbl}
                        </button>
                      )
                    })}
                  </div>
                  <div className="flex items-center gap-1" title="Hold final frame at the end of the scene">
                    <span className="text-zinc-500 uppercase">Tail Hold:</span>
                    {[0, 1.5, 3.0].map((holdVal) => {
                      const active = Math.abs((sceneEndTransition?.holdSec ?? 0) - holdVal) < 0.05
                      return (
                        <button
                          key={holdVal}
                          type="button"
                          disabled={disabled}
                          onClick={() =>
                            onSceneEndChange({
                              effect: sceneEndTransition?.effect ?? 'fade',
                              durationSec:
                                (sceneEndTransition?.effect ?? 'fade') === 'cut'
                                  ? 0
                                  : (sceneEndTransition?.durationSec || 1.0),
                              holdSec: holdVal,
                            })
                          }
                          className={cn(
                            'px-1.5 py-0.5 rounded font-mono border transition-colors',
                            active
                              ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          )}
                        >
                          {holdVal === 0 ? '0s' : `+${holdVal.toFixed(1)}s`}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Master Volume Slider */}
          <div className="flex items-center gap-3">
            <Volume2 className="w-4 h-4 text-zinc-400 flex-shrink-0" />
            <Slider
              value={[masterVolume * 100]}
              onValueChange={([v]) => onMasterVolumeChange(v / 100)}
              max={100}
              step={1}
              disabled={disabled}
              className="flex-1"
            />
            <span className="text-xs text-zinc-400 font-mono w-10 text-right">{Math.round(masterVolume * 100)}%</span>
          </div>
          
          {/* Individual shot controls */}
          <div className="space-y-2">
            {segments.map((seg, i) => {
              const config = segmentConfigs[seg.segmentId] || { includeAudio: true, volume: 1.0 }
              const manualPreHold = config.preSegmentHoldSec ?? 0
              const effectivePreHold = getEffectivePreHoldSec?.(seg.segmentId) ?? manualPreHold
              const elasticIntroSec = Math.max(0, effectivePreHold - manualPreHold)
              const manualHold = config.postSegmentPause ?? 0
              const effectiveRate =
                getEffectiveVideoRate?.(seg.segmentId) ?? config.videoPlaybackRate ?? 1
              const baseClipDur =
                (seg.actualVideoDuration ?? seg.imageDuration ?? ((seg.endTime - seg.startTime) || 4)) /
                Math.max(0.5, effectiveRate)
              const autoPauseSec =
                audioTracks?.dialogue?.enabled || audioTracks?.narration?.enabled
                  ? Math.max(
                      0,
                      getPlaybackSegmentDuration(seg) - effectivePreHold - baseClipDur - manualHold
                    )
                  : 0
              return (
                <div 
                  key={seg.segmentId}
                  className={cn(
                    'flex flex-col gap-2 p-2.5 rounded-md transition-colors border',
                    config.includeAudio 
                      ? 'bg-zinc-950/70 border-zinc-800' 
                      : 'bg-zinc-950/30 border-zinc-800/50 opacity-85'
                  )}
                >
                  <div className="flex items-center gap-2">
                    {/* Mute/Unmute Button */}
                    <button
                      onClick={() => toggleSegment(seg.segmentId)}
                      disabled={disabled}
                      className={cn(
                        'w-9 h-7 rounded text-xs font-mono font-semibold transition-colors flex-shrink-0 border',
                        config.includeAudio 
                          ? 'bg-purple-500/20 border-purple-500/40 text-purple-200 hover:bg-purple-500/30' 
                          : 'bg-zinc-800/60 border-zinc-700 text-zinc-500 hover:text-zinc-300'
                      )}
                      title={config.includeAudio ? 'Mute embedded shot audio' : 'Unmute embedded shot audio'}
                    >
                      #{i + 1}
                    </button>
                    
                    {/* Volume Slider (only when enabled) */}
                    {config.includeAudio ? (
                      <>
                        <Slider
                          value={[config.volume * 100]}
                          onValueChange={([v]) => updateSegmentVolume(seg.segmentId, v / 100)}
                          max={100}
                          step={1}
                          disabled={disabled}
                          className="flex-1"
                        />
                        <span className="text-xs text-zinc-400 font-mono w-10 text-right">{Math.round(config.volume * 100)}%</span>
                      </>
                    ) : (
                      <span className="flex-1 text-xs text-zinc-500 italic">Embedded Audio Muted</span>
                    )}

                    {/* Dialogue Removal / Background Stem Extraction Badge & Action */}
                    {languageActive && preserveBackgroundStem && (
                      <div className="flex items-center gap-1 shrink-0">
                        {seg.stemSeparation?.backgroundStemUrl ? (
                          <span
                            className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-[9px] font-medium"
                            title="Demucs stem separation complete: original speech removed — SFX, music, and ambience stem is retained for dubbing"
                          >
                            ✓ Background Only
                          </span>
                        ) : extractingStemIds[seg.segmentId] ||
                          seg.stemSeparation?.status === 'processing' ? (
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[9px] font-medium"
                            title="Extracting dialogue-free background stem (Demucs stem separation)"
                          >
                            <Loader2 className="w-2.5 h-2.5 animate-spin" />
                            <span>Removing Voice…</span>
                          </span>
                        ) : onExtractSegmentStem ? (
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onExtractSegmentStem(seg)}
                            className="px-1.5 py-0.5 rounded bg-purple-500/15 border border-purple-500/40 text-purple-200 hover:bg-purple-500/25 text-[9px] font-medium transition-colors"
                            title="Demucs stem separation: extract video audio and remove spoken dialogue while retaining generated SFX, ambience, and music"
                          >
                            Keep Background Sounds Only
                          </button>
                        ) : null}
                      </div>
                    )}
                  </div>

                  {/* Quick Shot Alignment Presets */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 pl-11 text-[10px]">
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="text-zinc-500 uppercase tracking-wider mr-0.5">Preset:</span>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          patchSegmentConfig(seg.segmentId, {
                            preSegmentHoldSec: undefined,
                            videoPlaybackRate: undefined,
                            postSegmentPause: undefined,
                          })
                        }
                        className={cn(
                          'px-1.5 py-0.5 rounded border font-medium transition-colors',
                          manualPreHold <= 0 &&
                            manualHold <= 0 &&
                            Math.abs((config.videoPlaybackRate ?? 1) - 1) < 0.02
                            ? 'bg-zinc-800 border-zinc-600 text-zinc-100'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        )}
                        title="Reset manual Intro Freeze, Speed, and Close Hold to 1.0x Normal"
                      >
                        1.0× Normal
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          patchSegmentConfig(seg.segmentId, {
                            preSegmentHoldSec: 2.0,
                            preHoldStyle: 'push',
                          })
                        }
                        className={cn(
                          'px-1.5 py-0.5 rounded border font-medium transition-colors',
                          manualPreHold >= 1.5
                            ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        )}
                        title="Hold opening frame for 2.0s with subtle Slow Push so narration introduces the shot before motion starts"
                      >
                        Intro Freeze (+2s)
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          patchSegmentConfig(seg.segmentId, {
                            postSegmentPause: 2.5,
                            holdStyle: 'push',
                          })
                        }
                        className={cn(
                          'px-1.5 py-0.5 rounded border font-medium transition-colors',
                          manualHold >= 2.0
                            ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        )}
                        title="Hold closing frame for 2.5s with Slow Zoom for after-shot explanation"
                      >
                        Close Freeze (+2.5s)
                      </button>
                      {seg.assetType !== 'image' && (
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => updateSegmentVideoRate(seg.segmentId, 0.75)}
                          className={cn(
                            'px-1.5 py-0.5 rounded border font-medium transition-colors',
                            Math.abs((config.videoPlaybackRate ?? 1) - 0.75) < 0.03
                              ? 'bg-purple-500/20 border-purple-400/50 text-purple-200'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          )}
                          title="Play shot in smooth 0.75× slow motion (extends 8s clip to 10.7s)"
                        >
                          Slow-Mo (0.75×)
                        </button>
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-cyan-300/90">
                      Total {getPlaybackSegmentDuration(seg).toFixed(1)}s
                    </span>
                  </div>

                  {/* Intro Freeze Row (preSegmentHoldSec + preHoldStyle) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pl-11 text-[10px]">
                    <div
                      className="flex items-center gap-1.5"
                      title="Intro Freeze: hold Frame 0 before shot motion begins so narration can introduce the visual"
                    >
                      <span className="text-zinc-500 uppercase tracking-wider w-20 shrink-0">
                        Intro Freeze:
                      </span>
                      <button
                        type="button"
                        disabled={disabled || manualPreHold <= 0}
                        onClick={() => updateSegmentPreHold(seg.segmentId, manualPreHold - 0.5)}
                        className="px-1.5 py-0.2 rounded bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white disabled:opacity-40"
                      >
                        -0.5s
                      </button>
                      <span
                        className={cn(
                          'font-mono w-11 text-center',
                          effectivePreHold > 0.05 ? 'text-indigo-300 font-semibold' : 'text-zinc-400'
                        )}
                      >
                        +{manualPreHold.toFixed(1)}s
                      </span>
                      <button
                        type="button"
                        disabled={disabled || manualPreHold >= 10}
                        onClick={() => updateSegmentPreHold(seg.segmentId, manualPreHold + 0.5)}
                        className="px-1.5 py-0.2 rounded bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white disabled:opacity-40"
                      >
                        +0.5s
                      </button>
                      {elasticIntroSec > 0.05 && (
                        <span
                          className="text-[9px] font-mono text-purple-300"
                          title="Added automatically by Narration Cue Intro Freeze mode"
                        >
                          (+{elasticIntroSec.toFixed(1)}s VO)
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          ['freeze', 'Still'],
                          ['push', 'Slow Push'],
                        ] as const
                      ).map(([pVal, pLbl]) => {
                        const activeP = (config.preHoldStyle ?? 'push') === pVal
                        return (
                          <button
                            key={pVal}
                            type="button"
                            disabled={disabled}
                            onClick={() => updateSegmentPreHoldStyle(seg.segmentId, pVal)}
                            className={cn(
                              'px-1.5 py-0.5 rounded font-medium border transition-colors',
                              activeP
                                ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
                                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                            )}
                          >
                            {pLbl}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Motion Speed Row (0.5x - 1.5x unlocked for English & all languages) */}
                  {seg.assetType !== 'image' && (
                    <div className="flex flex-wrap items-center gap-2 pl-11 text-[10px]">
                      <span className="text-zinc-500 uppercase tracking-wider w-20 shrink-0">
                        Motion Speed:
                      </span>
                      <Slider
                        value={[Math.round(effectiveRate * 100)]}
                        onValueChange={([v]) => updateSegmentVideoRate(seg.segmentId, v / 100)}
                        min={50}
                        max={150}
                        step={5}
                        disabled={disabled}
                        className="flex-1 min-w-[90px]"
                      />
                      <span className="font-mono w-10 text-right text-purple-200 tabular-nums">
                        {effectiveRate.toFixed(2).replace(/0$/, '')}×
                      </span>
                      <div className="flex items-center gap-1">
                        {([0.67, 0.75, 0.85, 1.0, 1.25] as const).map((rVal) => {
                          const activeR = Math.abs(effectiveRate - rVal) < 0.02
                          return (
                            <button
                              key={rVal}
                              type="button"
                              disabled={disabled}
                              onClick={() => updateSegmentVideoRate(seg.segmentId, rVal)}
                              className={cn(
                                'px-1.5 py-0.2 rounded font-mono border transition-colors text-[9px]',
                                activeR
                                  ? 'bg-purple-500/25 border-purple-400/50 text-purple-200'
                                  : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-zinc-200'
                              )}
                            >
                              {rVal === 1 ? '1.0×' : `${rVal}×`}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  {/* Close Hold & Auto Pause Row */}
                  <div className="flex items-center justify-between gap-2 pl-11 text-[10px]">
                    <div className="flex items-center gap-1.5" title="Close Hold: hold the last frame at the end of this shot for after-shot explanation or L-cut overlap (0–15s)">
                      <span className="text-zinc-500 uppercase tracking-wider w-20 shrink-0">Close Hold:</span>
                      <button
                        type="button"
                        disabled={disabled || manualHold <= 0}
                        onClick={() => updateSegmentHold(seg.segmentId, manualHold - 0.5)}
                        className="px-1.5 py-0.2 rounded bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white disabled:opacity-40"
                      >
                        -0.5s
                      </button>
                      <span className={cn(
                        'font-mono w-11 text-center',
                        manualHold > 0 ? 'text-amber-300 font-semibold' : 'text-zinc-400'
                      )}>
                        +{manualHold.toFixed(1)}s
                      </span>
                      <button
                        type="button"
                        disabled={disabled || manualHold >= 15}
                        onClick={() => updateSegmentHold(seg.segmentId, manualHold + 0.5)}
                        className="px-1.5 py-0.2 rounded bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white disabled:opacity-40"
                      >
                        +0.5s
                      </button>
                    </div>
                    <div className="flex items-center gap-1 text-zinc-500" title="Automatic hold added to sync with Dialogue or Narration Cue duration">
                      <span>Elastic Sync:</span>
                      <span className="text-zinc-300 font-mono">
                        +{autoPauseSec.toFixed(1)}s
                      </span>
                    </div>
                  </div>

                  {/* Hold Motion Style (Freeze vs. Ken Burns Push vs. Ping-Pong Tail) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pl-11 text-[10px]">
                    <div className="flex items-center gap-1">
                      <span className="text-zinc-500 uppercase tracking-wider mr-0.5">Close Style:</span>
                      {(
                        [
                          ['freeze', 'Still Frame'],
                          ['push', 'Slow Zoom'],
                          ['pingpong', 'Subtle Motion'],
                        ] as const
                      ).map(([modeVal, modeLabel]) => {
                        const activeMode = (config.holdStyle || 'freeze') === modeVal
                        return (
                          <button
                            key={modeVal}
                            type="button"
                            disabled={disabled}
                            onClick={() => updateSegmentHoldStyle(seg.segmentId, modeVal)}
                            className={cn(
                              'px-1.5 py-0.5 rounded font-medium border transition-colors',
                              activeMode
                                ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                            )}
                            title={
                              modeVal === 'push'
                                ? '103% Ken Burns Push: subtle slow zoom during extended dialogue/narration/manual hold'
                                : modeVal === 'pingpong'
                                  ? 'Ping-Pong Tail: micro-motion loop during extended hold so the frame never looks static'
                                  : 'Freeze Frame: standard static last-frame freeze during extended hold'
                            }
                          >
                            {modeLabel}
                          </button>
                        )
                      })}
                    </div>

                    {/* J-Cut & L-Cut Audio Overlap Offsets */}
                    <div className="flex items-center gap-2">
                      {i > 0 && (
                        <div className="flex items-center gap-1" title="J-Cut (Audio Lead-In): start this shot's dialogue/ambience before the visual cut">
                          <span className="text-zinc-500 uppercase tracking-wider">Early Audio:</span>
                          {[0, 0.3, 0.6].map((val) => {
                            const activeJ = Math.abs((config.audioLeadInSec ?? 0) - val) < 0.05
                            return (
                              <button
                                key={val}
                                type="button"
                                disabled={disabled}
                                onClick={() => updateSegmentLeadIn(seg.segmentId, val)}
                                title={val === 0 ? 'No J-Cut audio lead-in (0s)' : `J-Cut (-${val.toFixed(1)}s): start audio ${val.toFixed(1)}s before visual cut`}
                                className={cn(
                                  'px-1.5 py-0.5 rounded font-mono border transition-colors',
                                  activeJ
                                    ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                                )}
                              >
                                {val === 0 ? '0s' : `-${val.toFixed(1)}s`}
                              </button>
                            )
                          })}
                        </div>
                      )}
                      {i < segments.length - 1 && (
                        <div className="flex items-center gap-1" title="L-Cut (Audio Tail-Out): let this shot's audio continue softly under the next shot">
                          <span className="text-zinc-500 uppercase tracking-wider">Trailing Audio:</span>
                          {[0, 0.3, 0.6].map((val) => {
                            const activeL = Math.abs((config.audioTailOutSec ?? 0) - val) < 0.05
                            return (
                              <button
                                key={val}
                                type="button"
                                disabled={disabled}
                                onClick={() => updateSegmentTailOut(seg.segmentId, val)}
                                title={val === 0 ? 'No L-Cut audio trail (0s)' : `L-Cut (+${val.toFixed(1)}s): let audio trail ${val.toFixed(1)}s into next shot`}
                                className={cn(
                                  'px-1.5 py-0.5 rounded font-mono border transition-colors',
                                  activeL
                                    ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-200'
                                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                                )}
                              >
                                {val === 0 ? '0s' : `+${val.toFixed(1)}s`}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Per-beat bottom crop for uploaded videos.
 */
function SegmentWatermarkCropControls({
  segments,
  onSegmentCropChange,
  disabled,
  isCollapsed = false,
  onToggleCollapse,
}: {
  segments: SceneSegment[]
  onSegmentCropChange: (segmentId: string, cropPercent: number | undefined) => void
  disabled?: boolean
  isCollapsed?: boolean
  onToggleCollapse?: () => void
}) {
  const uploadedVideoSegments = segments.filter(
    (seg) => seg.isUserUpload && seg.assetType === 'video' && seg.activeAssetUrl
  )

  if (uploadedVideoSegments.length === 0) return null

  return (
    <div className="bg-gray-800/50 rounded-lg">
      <div
        className={`flex items-center justify-between p-3 ${onToggleCollapse ? 'cursor-pointer hover:bg-white/5' : ''}`}
        onClick={onToggleCollapse}
      >
        <div className="flex items-center gap-2">
          {onToggleCollapse && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                onToggleCollapse()
              }}
              className="w-5 h-5 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
            >
              {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          )}
          <Crop className="w-4 h-4 text-amber-400" />
          <span className="text-xs text-gray-400 uppercase tracking-wide">Crop Frame</span>
          <span className="text-xs text-gray-500">{uploadedVideoSegments.length} uploaded</span>
        </div>
      </div>

      {!isCollapsed && (
        <div className="px-3 pb-3 space-y-3">
          <p className="text-[11px] text-gray-500 leading-relaxed">
            Removes the bottom band of uploaded clips before preview and render.
          </p>
          <div className="space-y-2">
            {uploadedVideoSegments.map((seg, i) => {
              const enabled = seg.watermarkCropPercent != null
              const value = clampWatermarkCropPercent(seg.watermarkCropPercent) ?? WATERMARK_CROP_DEFAULT
              return (
                <div
                  key={seg.segmentId}
                  className={`flex flex-col gap-2 p-2 rounded border ${
                    enabled
                      ? 'bg-amber-600/10 border-amber-500/30'
                      : 'bg-gray-700/30 border-gray-600/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-gray-300 font-medium">Shot #{i + 1}</span>
                    <label className="flex items-center gap-2 text-xs text-gray-400 cursor-pointer">
                      <Checkbox
                        checked={enabled}
                        disabled={disabled}
                        onCheckedChange={(checked) => {
                          onSegmentCropChange(
                            seg.segmentId,
                            checked === true ? WATERMARK_CROP_DEFAULT : undefined
                          )
                        }}
                      />
                      Crop frame
                    </label>
                  </div>
                  {enabled && (
                    <div className="flex items-center gap-2">
                      <Slider
                        value={[value]}
                        onValueChange={([v]) => onSegmentCropChange(seg.segmentId, Math.round(v))}
                        min={WATERMARK_CROP_MIN}
                        max={WATERMARK_CROP_MAX}
                        step={1}
                        disabled={disabled}
                        className="flex-1"
                      />
                      <span className="text-xs text-gray-400 w-10 text-right tabular-nums">{value}%</span>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

// ============================================================================
// Main Component
// ============================================================================

export function SceneProductionMixer({
  sceneId,
  sceneNumber,
  projectId,
  segments,
  productionData,
  audioAssets,
  textOverlays: externalTextOverlays,
  onTextOverlaysChange,
  onRenderComplete,
  onSceneRenderQueued,
  onProductionStreamsChange,
  isGeneratingBeats,
  sceneIndex,
  onGenerateSceneAudio,
  onGenerateLanguageStream,
  isGeneratingAudio,
  productionTarget,
  onProductionTargetChange,
  videoGenerationAvailable,
  onSegmentsChange,
  onMixerSettingsChange,
  projectStreams,
  scenes,
  script,
  onScriptChange,
  onGenerateLanguageVersion,
  generatingLanguageClipId,
  masterLanguage = 'en',
}: SceneProductionMixerProps) {
  const selectedLanguage = productionTarget.language
  const isEnglish = isMasterStreamLanguage(selectedLanguage, masterLanguage)
  const [isGeneratingLanguageAudio, setIsGeneratingLanguageAudio] = useState(false)
  const [isRegeneratingNarration, setIsRegeneratingNarration] = useState(false)
  const [resolution, setResolution] = useState<'720p' | '1080p' | '4K'>('1080p')
  const [encodeQuality, setEncodeQuality] = useState<'delivery' | 'draft'>('delivery')
  const [loudnessTarget, setLoudnessTarget] = useState<MixerLoudnessTarget>('web-14lufs')
  const [inspectedBoundaryIndex, setInspectedBoundaryIndex] = useState<number | null>(null)

  // === Measured Durations (Lifted from Player for timeline sync) ===
  const [measuredSegmentDurations, setMeasuredSegmentDurations] = useState<Record<string, number>>({})
  
  // === Editable Dialogue Clips (derived from audio assets) ===
  const [probedDurations, setProbedDurations] = useState<Record<string, number>>({})
  
  // === Beat Audio Configs ===
  const [segmentAudioConfigs, setSegmentAudioConfigs] = useState<Record<string, SegmentAudioConfig>>({})

  // === Audio Track Configs ===
  const [audioTracks, setAudioTracks] = useState<MixerAudioTracks>(() => DEFAULT_MIXER_AUDIO_TRACKS)
  
  // === Dialogue Clip Configs (individual line control) ===
  const [dialogueClipConfigs, setDialogueClipConfigs] = useState<Record<string, AudioClipConfig>>({})
  const [musicShotConfigs, setMusicShotConfigs] = useState<Record<string, MixerMusicShotConfig>>({})
  const [languageShotConfigs, setLanguageShotConfigs] = useState<Record<string, MixerLanguageShotConfig>>({})
  const [narrationCueConfigs, setNarrationCueConfigs] = useState<
    Record<string, Partial<MixerNarrationCueConfig>>
  >({})
  const [sceneIntroTransition, setSceneIntroTransition] = useState<SceneIntroTransition>({
    effect: 'cut',
    durationSec: 0,
  })
  const [sceneEndTransition, setSceneEndTransition] = useState<SceneEndTransitionOverride | null>(
    null
  )
  
  // Handle Dialogue Clip updates from timeline (declared early to avoid TDZ in minified production builds)
  const handleDialogueClipChange = useCallback((clipId: string, newStartTime: number, newDuration?: number) => {
    // Deprecated: Audio tracks are auto-aligned, no manual dragging
  }, [])


  const normalizedSceneSfx = useMemo(
    () => coerceSceneSfxFlatArray(audioAssets.sfx),
    [audioAssets.sfx]
  )

  const mixerBeatRows = useMemo(
    () => listMixerBeatRows(audioAssets.scoreScene, segments),
    [audioAssets.scoreScene, segments]
  )

  const mixerBeatSegments = useMemo(
    () =>
      mixerBeatRows
        .map((row) => row.segment)
        .filter((segment): segment is SceneSegment => !!segment),
    [mixerBeatRows]
  )

  const mixerIncludedSegments = useMemo(
    () => filterMixerIncludedSegments(mixerBeatSegments),
    [mixerBeatSegments]
  )

  const sceneNarrationCues = useMemo(() => {
    if (!audioAssets.scoreScene) return []
    return getSceneNarrationCues(audioAssets.scoreScene, getSceneBeats(audioAssets.scoreScene))
  }, [audioAssets.scoreScene])

  const narrationOwnedLineIds = useMemo(
    () => getNarrationOwnedLineIds(audioAssets.scoreScene),
    [audioAssets.scoreScene]
  )

  /** Minimal scene shape for shared audio layout (segment dialogueLineIds + multi-lang audio). */
  const mixerAudioSceneStub = useMemo(
    () => ({
      segments: mixerIncludedSegments,
      dialogueAudio: audioAssets.dialogueAudio,
      narrationAudio: audioAssets.narrationAudio,
      narrationAudioUrl: audioAssets.narrationAudioUrl,
      dialogue: audioAssets.dialogue ?? [],
      musicAudio: audioAssets.musicAudio,
      sfxAudio: normalizedSceneSfx
        .map((s) => (typeof s === 'object' && s ? s.audioUrl : undefined))
        .filter((u): u is string => !!u),
      sfx: normalizedSceneSfx,
    }),
    [mixerIncludedSegments, audioAssets, normalizedSceneSfx]
  )

  const resolvedDialogueClips = useMemo(
    () => getResolvedDialogueClipsForScene(mixerAudioSceneStub, selectedLanguage, {
      segmentPlaybackOffsetSeconds: 1.0,
      packDialogueToSegmentTimeline: true,
    }),
    [mixerAudioSceneStub, selectedLanguage]
  )

  const narrationPrefix = useMemo(
    () => inferNarrationTimelinePrefixCount(mixerAudioSceneStub),
    [mixerAudioSceneStub]
  )

  const getDialoguePlaybackRate = useCallback(
    (clipId: string) => clampDialoguePlaybackRate(dialogueClipConfigs[clipId]?.playbackRate),
    [dialogueClipConfigs]
  )

  // Before shotMethodFor. Its dependency array reads this binding during render.
  // A later const is a temporal dead zone and crashes the Mixer
  // (`Cannot access '…' before initialization`).
  const [klingLipsyncEnabled, setKlingLipsyncEnabled] = useState(false)
  const [preserveBackgroundStem, setPreserveBackgroundStem] = useState(true)
  const [includeSpeechStem, setIncludeSpeechStem] = useState(false)
  const [masterSegmentVolume, setMasterSegmentVolume] = useState(0.8)

  const shotMethodFor = useCallback(
    (segmentId: string) => {
      if (isEnglish) return 'double'
      const seg =
        mixerBeatSegments.find((s) => s.segmentId === segmentId) ??
        segments.find((s) => s.segmentId === segmentId)
      const hasLanguageClip =
        !!seg && !resolveLanguageClipPlayback(seg, selectedLanguage).usingMaster
      return resolveLanguageShotMethod({
        config: languageShotConfigs[segmentId],
        klingLipsyncEnabled,
        hasLanguageClip,
      })
    },
    [isEnglish, mixerBeatSegments, segments, selectedLanguage, languageShotConfigs, klingLipsyncEnabled]
  )

  const activeSegmentsForElastic = useMemo(() => {
    const presented = mixerBeatSegments.map((segment) =>
      presentSegmentForShotMethod(
        segment,
        productionTarget.language,
        shotMethodFor(segment.segmentId)
      )
    )
    const videos = listIncludedBeatVideos(presented, audioAssets.scoreScene)
    return videos.length > 0 ? videos : filterMixerIncludedSegments(presented)
  }, [mixerBeatSegments, productionTarget.language, shotMethodFor, audioAssets.scoreScene])

  const narrationElasticAdjustments = useMemo(
    () =>
      computeNarrationElasticAdjustments({
        scene: audioAssets.scoreScene,
        segments: activeSegmentsForElastic,
        language: selectedLanguage,
        narrationEnabled: audioTracks.narration.enabled,
        narrationCueConfigs,
        segmentAudioConfigs,
        languageShotConfigs,
        measuredVideoDurations: measuredSegmentDurations,
        probedDurations,
        getBaseShotDuration: (seg, manualRate) => {
          const isEmbedActive =
            isBeatEmbedAudioIncluded(segmentAudioConfigs[seg.segmentId]) &&
            masterSegmentVolume > 0
          const isLocalizedRegenWithEmbedAudio =
            !isEnglish &&
            shotMethodFor(seg.segmentId) === 'regenerate' &&
            !resolveLanguageClipPlayback(seg, selectedLanguage).usingMaster &&
            isEmbedActive
          const isLiveOrUploadWithEmbedAudio =
            (isLiveStudioSegment(seg) || Boolean(seg.isUserUpload)) && isEmbedActive
          return computePlaybackSegmentDuration({
            segment: seg,
            dialogueClips: resolvedDialogueClips,
            probedDurations,
            measuredVideoDuration: measuredSegmentDurations[seg.segmentId],
            preSegmentHoldSec: segmentAudioConfigs[seg.segmentId]?.preSegmentHoldSec,
            manualPostPause: segmentAudioConfigs[seg.segmentId]?.postSegmentPause,
            dialogueEnabled:
              audioTracks.dialogue.enabled &&
              !isLocalizedRegenWithEmbedAudio &&
              !isLiveOrUploadWithEmbedAudio,
            narrationPrefix,
            getPlaybackRate: getDialoguePlaybackRate,
            videoPlaybackRate: manualRate,
            excludedLineIds: narrationOwnedLineIds,
          })
        },
      }),
    [
      audioAssets.scoreScene,
      activeSegmentsForElastic,
      selectedLanguage,
      audioTracks.narration.enabled,
      audioTracks.dialogue.enabled,
      narrationCueConfigs,
      segmentAudioConfigs,
      languageShotConfigs,
      measuredSegmentDurations,
      probedDurations,
      isEnglish,
      shotMethodFor,
      masterSegmentVolume,
      resolvedDialogueClips,
      narrationPrefix,
      getDialoguePlaybackRate,
      narrationOwnedLineIds,
    ]
  )

  const shotVideoRateFor = useCallback(
    (segmentId: string) =>
      narrationElasticAdjustments[segmentId]?.effectiveVideoPlaybackRate ??
      resolveUnifiedManualVideoRate(segmentId, segmentAudioConfigs, languageShotConfigs),
    [narrationElasticAdjustments, segmentAudioConfigs, languageShotConfigs]
  )

  const shotPreHoldSecFor = useCallback(
    (segmentId: string) =>
      Math.max(
        0,
        (segmentAudioConfigs[segmentId]?.preSegmentHoldSec ?? 0) +
          (narrationElasticAdjustments[segmentId]?.addedPreHoldSec ?? 0)
      ),
    [segmentAudioConfigs, narrationElasticAdjustments]
  )

  const shotPreHoldStyleFor = useCallback(
    (segmentId: string): ShotPreHoldStyle =>
      segmentAudioConfigs[segmentId]?.preHoldStyle ??
      narrationElasticAdjustments[segmentId]?.suggestedPreHoldStyle ??
      'push',
    [segmentAudioConfigs, narrationElasticAdjustments]
  )

  const buildSegmentDurationInput = useCallback(
    (segment: SceneSegment) => {
      const isEmbedActive =
        isBeatEmbedAudioIncluded(segmentAudioConfigs[segment.segmentId]) &&
        masterSegmentVolume > 0
      const isLocalizedRegenWithEmbedAudio =
        !isEnglish &&
        shotMethodFor(segment.segmentId) === 'regenerate' &&
        !resolveLanguageClipPlayback(segment, selectedLanguage).usingMaster &&
        isEmbedActive
      const isLiveOrUploadWithEmbedAudio =
        (isLiveStudioSegment(segment) || Boolean(segment.isUserUpload)) && isEmbedActive
      return {
        segment,
        dialogueClips: resolvedDialogueClips,
        probedDurations,
        measuredVideoDuration: measuredSegmentDurations[segment.segmentId],
        preSegmentHoldSec: shotPreHoldSecFor(segment.segmentId),
        manualPostPause: segmentAudioConfigs[segment.segmentId]?.postSegmentPause,
        narrationPostPause: narrationElasticAdjustments[segment.segmentId]?.addedPostHoldSec,
        dialogueEnabled:
          audioTracks.dialogue.enabled &&
          !isLocalizedRegenWithEmbedAudio &&
          !isLiveOrUploadWithEmbedAudio,
        narrationPrefix,
        getPlaybackRate: getDialoguePlaybackRate,
        videoPlaybackRate: shotVideoRateFor(segment.segmentId),
        excludedLineIds: narrationOwnedLineIds,
      }
    },
    [
      resolvedDialogueClips,
      probedDurations,
      measuredSegmentDurations,
      shotPreHoldSecFor,
      segmentAudioConfigs,
      narrationElasticAdjustments,
      audioTracks.dialogue.enabled,
      narrationPrefix,
      getDialoguePlaybackRate,
      shotVideoRateFor,
      narrationOwnedLineIds,
      isEnglish,
      selectedLanguage,
      shotMethodFor,
      masterSegmentVolume,
    ]
  )

  const getSegmentDuration = useCallback(
    (segment: SceneSegment) => computeSegmentContentDuration(buildSegmentDurationInput(segment)),
    [buildSegmentDurationInput]
  )

  const getPlaybackSegmentDuration = useCallback(
    (segment: SceneSegment) => {
      return computePlaybackSegmentDuration(buildSegmentDurationInput(segment))
    },
    [buildSegmentDurationInput]
  )

  const [playbackTime, setPlaybackTime] = useState(0)
  const handlePlaybackTimeChange = useCallback((time: number) => {
    setPlaybackTime(time)
  }, [])

  const handleAlignBeatsToDialogue = useCallback(() => {
    const aligned = alignSegmentsToDialogueTimeline({
      segments,
      dialogueClips: resolvedDialogueClips,
      probedDurations,
      narrationPrefix,
      extendAnimaticToDialogue: true,
    })
    onSegmentsChange?.(aligned)
    toast.success('Shot timing aligned to dialogue')
  }, [segments, resolvedDialogueClips, probedDurations, narrationPrefix, onSegmentsChange])

  const handleSegmentCropChange = useCallback(
    (segmentId: string, cropPercent: number | undefined) => {
      const nextCrop = clampWatermarkCropPercent(cropPercent)
      onSegmentsChange?.(
        segments.map((seg) =>
          seg.segmentId === segmentId
            ? {
                ...seg,
                watermarkCropPercent: nextCrop,
              }
            : seg
        )
      )
    },
    [segments, onSegmentsChange]
  )

  const handleMixerBeatIncludeChange = useCallback(
    (segmentId: string, included: boolean) => {
      onSegmentsChange?.(
        segments.map((seg) =>
          seg.segmentId === segmentId
            ? { ...seg, mixerBeatIncluded: included }
            : seg
        )
      )
    },
    [segments, onSegmentsChange]
  )

  const handleShotJoinChange = useCallback(
    (segmentId: string, shotJoin: ShotJoin) => {
      onSegmentsChange?.(
        segments.map((seg) =>
          seg.segmentId === segmentId
            ? { ...seg, shotJoin: shotJoin === 'cut' ? null : shotJoin }
            : seg
        )
      )
    },
    [segments, onSegmentsChange]
  )

  const handleCycleShotJoin = useCallback(
    (segmentId: string) => {
      const seg = segments.find((s) => s.segmentId === segmentId)
      if (!seg) return
      const current: ShotJoin =
        seg.shotJoin === 'dissolve' || seg.shotJoin === 'fade' ? seg.shotJoin : 'cut'
      const next: ShotJoin =
        current === 'cut' ? 'dissolve' : current === 'dissolve' ? 'fade' : 'cut'
      handleShotJoinChange(segmentId, next)
    },
    [segments, handleShotJoinChange]
  )

  const handleApplyAllShotJoins = useCallback(
    (shotJoin: ShotJoin) => {
      const ids = new Set(mixerBeatSegments.map((s) => s.segmentId))
      onSegmentsChange?.(
        segments.map((seg) =>
          ids.has(seg.segmentId)
            ? { ...seg, shotJoin: shotJoin === 'cut' ? null : shotJoin }
            : seg
        )
      )
      toast.success(
        shotJoin === 'cut'
          ? 'Applied Cut to all shot joins'
          : shotJoin === 'dissolve'
            ? 'Applied Dissolve to all shot joins'
            : 'Applied Fade to Black to all shot joins'
      )
    },
    [mixerBeatSegments, segments, onSegmentsChange]
  )

  const handleTakeSelect = useCallback(
    (segmentId: string, takeId: string) => {
      onSegmentsChange?.(
        segments.map((seg) =>
          seg.segmentId === segmentId ? applyVideoTakeSelection(seg, takeId) : seg
        )
      )
      toast.success('Switched active shot take')
    },
    [segments, onSegmentsChange]
  )

  const handleSelectLanguageTake = useCallback(
    (segmentId: string, clipId: string) => {
      if (isEnglish) return
      setLanguageShotConfigs((prev) => ({
        ...prev,
        [segmentId]: {
          ...prev[segmentId],
          method: 'regenerate',
        },
      }))
      onSegmentsChange?.(
        segments.map((seg) =>
          seg.segmentId === segmentId
            ? withSelectedLanguageClip(seg, selectedLanguage, clipId)
            : seg
        )
      )
      toast.success(`Switched active ${selectedLanguage.toUpperCase()} take`)
    },
    [isEnglish, selectedLanguage, segments, onSegmentsChange]
  )

  const dubAudioBySegmentId = useMemo(() => {
    const map: Record<string, { naturalSec: number; effectiveSec: number; clipIds: string[] }> = {}
    mixerBeatSegments.forEach((seg) => {
      const assigned = getClipsAssignedToSegment(
        seg,
        resolvedDialogueClips,
        narrationPrefix,
        mixerAudioSceneStub,
        narrationOwnedLineIds
      )
      if (assigned.length === 0) {
        map[seg.segmentId] = { naturalSec: 0, effectiveSec: 0, clipIds: [] }
        return
      }
      const gaps = Math.max(0, assigned.length - 1) * MIXER_DIALOGUE_INTRA_GAP_SEC
      let naturalSec = gaps
      let effectiveSec = gaps
      const clipIds: string[] = []
      assigned.forEach((clip) => {
        const dur = probedDurations[clip.id] ?? clip.duration ?? 3
        const rate = getDialoguePlaybackRate(clip.id)
        naturalSec += dur
        effectiveSec += dur / rate
        clipIds.push(clip.id)
      })
      map[seg.segmentId] = { naturalSec, effectiveSec, clipIds }
    })
    return map
  }, [
    mixerBeatSegments,
    resolvedDialogueClips,
    narrationPrefix,
    mixerAudioSceneStub,
    probedDurations,
    getDialoguePlaybackRate,
    narrationOwnedLineIds,
  ])

  const handleSelectDialogueSignageShots = useCallback(() => {
    if (isEnglish) return
    let regenMarked = 0
    setLanguageShotConfigs((prev) => {
      const next = { ...prev }
      mixerBeatSegments.forEach((seg) => {
        const hasLanguageClip = !resolveLanguageClipPlayback(seg, selectedLanguage).usingMaster
        const promptText = seg.userEditedPrompt || seg.generatedPrompt
        const hasDialogue =
          (seg.dialogueLineIds?.length ?? 0) > 0 ||
          (seg.dialogueLines?.length ?? 0) > 0 ||
          !!seg.dialoguePortion?.excerpt?.trim() ||
          !!extractSpokenLineFromPrompt(promptText) ||
          (dubAudioBySegmentId[seg.segmentId]?.clipIds.length ?? 0) > 0
        const detectedSignage = extractPromptSignageText(promptText)
        const shouldRegen = hasLanguageClip || hasDialogue || !!detectedSignage
        if (shouldRegen) regenMarked += 1
        next[seg.segmentId] = {
          ...next[seg.segmentId],
          method: shouldRegen ? 'regenerate' : 'double',
        }
      })
      return next
    })
    toast.success(
      regenMarked > 0
        ? `Marked ${regenMarked} dialogue/signage shot${regenMarked > 1 ? 's' : ''} for Regenerate; unselected shots retain Master`
        : 'No dialogue or signage detected — all shots retained on Master'
    )
  }, [isEnglish, selectedLanguage, mixerBeatSegments, dubAudioBySegmentId])

  const handleRetainAllMasterShots = useCallback(() => {
    if (isEnglish) return
    setLanguageShotConfigs((prev) => {
      const next = { ...prev }
      mixerBeatSegments.forEach((seg) => {
        next[seg.segmentId] = {
          ...next[seg.segmentId],
          method: 'double',
        }
      })
      return next
    })
    toast.success('All shots set to Retain Master (Dub)')
  }, [isEnglish, mixerBeatSegments])

  const handleBatchRegenerateShots = useCallback(async () => {
    if (isEnglish || !onGenerateLanguageVersion) return
    const regenTargets = mixerBeatSegments.filter(
      (seg) => isMixerBeatIncluded(seg) && shotMethodFor(seg.segmentId) === 'regenerate'
    )
    if (regenTargets.length === 0) {
      toast.info('Mark at least one shot as Regenerate first')
      return
    }
    const langUpper = selectedLanguage.toUpperCase()
    const batchToastId = `mixer-batch-regen-${selectedLanguage}`
    let completed = 0
    toast.loading(
      `Regenerating ${regenTargets.length} ${langUpper} clip${regenTargets.length > 1 ? 's' : ''} concurrently (up to 3×)…`,
      { id: batchToastId }
    )
    await processWithConcurrency(
      regenTargets.map((seg, i) => ({
        id: seg.segmentId,
        execute: async () => {
          await Promise.resolve(onGenerateLanguageVersion(seg))
          completed += 1
          toast.loading(
            `Regenerated ${completed}/${regenTargets.length} ${langUpper} clip(s) (Shot ${(seg.sequenceIndex ?? i) + 1})…`,
            { id: batchToastId }
          )
        },
      })),
      3,
      undefined,
      false
    )
    toast.success(
      `Finished regenerating ${completed}/${regenTargets.length} ${langUpper} clip${regenTargets.length > 1 ? 's' : ''}`,
      { id: batchToastId }
    )
  }, [
    isEnglish,
    onGenerateLanguageVersion,
    mixerBeatSegments,
    shotMethodFor,
    selectedLanguage,
  ])

  const handleAutoAlignShotVideoSpeed = useCallback(
    (segmentId: string) => {
      if (isEnglish) return
      const seg = mixerBeatSegments.find((s) => s.segmentId === segmentId)
      if (!seg) return
      const sourceDur = resolveSegmentSourceDurationSec(seg, measuredSegmentDurations[segmentId])
      const trimWin = resolveVideoTrimWindow(seg, sourceDur)
      const dubSec = dubAudioBySegmentId[segmentId]?.effectiveSec ?? 0
      const plan = resolveDubTimingStrategy({
        trimmedPlayableSec: trimWin.playableSec,
        rawMasterDurationSec: sourceDur,
        trimInSec: trimWin.inSec,
        dubAudioSec: dubSec,
        minRate: AUTO_SLOW_VIDEO_MIN_RATE,
      })
      setLanguageShotConfigs((prev) => ({
        ...prev,
        [segmentId]: {
          ...prev[segmentId],
          videoPlaybackRate: plan.videoPlaybackRate,
          ...(plan.strategy === 'expand_master_handle' || plan.strategy === 'slow_video'
            ? { videoTrimOutSec: plan.effectiveTrimOutSec }
            : {}),
        },
      }))
      if (plan.strategy === 'expand_master_handle') {
        toast.success(
          `Expanded master handle to ${plan.playableVideoSec.toFixed(1)}s at 100% speed (no slow-mo needed)`
        )
      } else {
        toast.success(
          `Shot video speed set to ${Math.round(plan.videoPlaybackRate * 100)}% (${plan.playableVideoSec.toFixed(1)}s → ${plan.stretchedVideoSec.toFixed(1)}s)`
        )
      }
    },
    [isEnglish, mixerBeatSegments, measuredSegmentDurations, dubAudioBySegmentId]
  )

  const handleAutoAlignShotAudioSpeed = useCallback(
    (segmentId: string) => {
      const seg = mixerBeatSegments.find((s) => s.segmentId === segmentId)
      if (!seg) return
      const sourceDur = resolveSegmentSourceDurationSec(seg, measuredSegmentDurations[segmentId])
      const playableSec = resolveVideoTrimWindow(seg, sourceDur).playableSec
      const dubInfo = dubAudioBySegmentId[segmentId]
      if (!dubInfo || dubInfo.clipIds.length === 0) return
      const { audioPlaybackRate } = computeDubAudioSpeedForVideo(
        playableSec,
        dubInfo.naturalSec,
        MAX_DUB_AUDIO_PLAYBACK_RATE
      )
      setDialogueClipConfigs((prev) => {
        const next = { ...prev }
        dubInfo.clipIds.forEach((clipId) => {
          next[clipId] = {
            ...(next[clipId] || { volume: 1, enabled: true }),
            playbackRate: audioPlaybackRate,
          }
        })
        return next
      })
      toast.success(
        `Dub dialogue speed set to ${Math.round(audioPlaybackRate * 100)}% to fit ${playableSec.toFixed(1)}s clip`
      )
    },
    [mixerBeatSegments, measuredSegmentDurations, dubAudioBySegmentId]
  )

  const handleAutoAlignAllShots = useCallback(
    (mode: 'slow-video' | 'hybrid' | 'audio-speed' | 'reset') => {
      if (mode === 'reset') {
        setLanguageShotConfigs((prev) => {
          const next = { ...prev }
          mixerBeatSegments.forEach((seg) => {
            const { videoTrimOutSec: _clearTrimOut, ...rest } = next[seg.segmentId] ?? {}
            next[seg.segmentId] = { ...rest, videoPlaybackRate: 1 }
          })
          return next
        })
        setDialogueClipConfigs((prev) => {
          const next = { ...prev }
          Object.keys(next).forEach((key) => {
            next[key] = { ...next[key], playbackRate: 1 }
          })
          return next
        })
        toast.success('Reset all shot video and dialogue speeds to 100%')
        return
      }

      if (mode === 'slow-video' || mode === 'hybrid') {
        const minRate =
          mode === 'slow-video' ? AUTO_SLOW_VIDEO_MIN_RATE : HYBRID_DUB_VIDEO_MIN_RATE
        const audioAdjustments: Record<string, number> = {}
        setLanguageShotConfigs((prev) => {
          const next = { ...prev }
          mixerBeatSegments.forEach((seg) => {
            const sourceDur = resolveSegmentSourceDurationSec(
              seg,
              measuredSegmentDurations[seg.segmentId]
            )
            const trimWin = resolveVideoTrimWindow(seg, sourceDur)
            const dubInfo = dubAudioBySegmentId[seg.segmentId]
            const dubSec = dubInfo?.naturalSec ?? dubInfo?.effectiveSec ?? 0
            if (mode === 'hybrid') {
              const timing = resolveHybridDubTiming({
                trimmedPlayableSec: trimWin.playableSec,
                rawMasterDurationSec: sourceDur,
                trimInSec: trimWin.inSec,
                dubAudioSec: dubSec,
                minVideoRate: HYBRID_DUB_VIDEO_MIN_RATE,
                maxAudioRate: MAX_DUB_AUDIO_PLAYBACK_RATE,
              })
              next[seg.segmentId] = {
                ...next[seg.segmentId],
                videoPlaybackRate: timing.videoPlaybackRate,
                ...(timing.strategy !== 'fits_trimmed'
                  ? { videoTrimOutSec: timing.effectiveTrimOutSec }
                  : {}),
              }
              if (dubInfo?.clipIds.length) {
                dubInfo.clipIds.forEach((cid) => {
                  audioAdjustments[cid] = timing.audioPlaybackRate
                })
              }
            } else {
              const plan = resolveDubTimingStrategy({
                trimmedPlayableSec: trimWin.playableSec,
                rawMasterDurationSec: sourceDur,
                trimInSec: trimWin.inSec,
                dubAudioSec: dubSec,
                minRate,
              })
              next[seg.segmentId] = {
                ...next[seg.segmentId],
                videoPlaybackRate: plan.videoPlaybackRate,
                ...(plan.strategy === 'expand_master_handle' || plan.strategy === 'slow_video'
                  ? { videoTrimOutSec: plan.effectiveTrimOutSec }
                  : {}),
              }
            }
          })
          return next
        })
        if (mode === 'hybrid') {
          if (Object.keys(audioAdjustments).length > 0) {
            setDialogueClipConfigs((prev) => {
              const next = { ...prev }
              for (const [cid, rate] of Object.entries(audioAdjustments)) {
                next[cid] = {
                  ...(next[cid] || { volume: 1, enabled: true }),
                  playbackRate: rate,
                }
              }
              return next
            })
          }
          setSegmentAudioConfigs((prev) => {
            const next = { ...prev }
            mixerBeatSegments.forEach((seg) => {
              const current = next[seg.segmentId] || { includeAudio: true, volume: 1.0 }
              next[seg.segmentId] = { ...current, holdStyle: 'push' }
            })
            return next
          })
          toast.success(
            'Applied 15s Hybrid Dub Alignment (Master handle → ≥85% video → ≤1.15× audio + Push Hold)'
          )
        } else {
          toast.success(
            'Slowed shot videos to match dubbed dialogue duration'
          )
        }
        return
      }

      if (mode === 'audio-speed') {
        setLanguageShotConfigs((prev) => {
          const next = { ...prev }
          mixerBeatSegments.forEach((seg) => {
            const { videoTrimOutSec: _clearTrimOut, ...rest } = next[seg.segmentId] ?? {}
            next[seg.segmentId] = { ...rest, videoPlaybackRate: 1 }
          })
          return next
        })
        setDialogueClipConfigs((prev) => {
          const next = { ...prev }
          mixerBeatSegments.forEach((seg) => {
            const sourceDur = resolveSegmentSourceDurationSec(
              seg,
              measuredSegmentDurations[seg.segmentId]
            )
            const playableSec = resolveVideoTrimWindow(seg, sourceDur).playableSec
            const dubInfo = dubAudioBySegmentId[seg.segmentId]
            if (!dubInfo || dubInfo.clipIds.length === 0) return
            const { audioPlaybackRate } = computeDubAudioSpeedForVideo(
              playableSec,
              dubInfo.naturalSec,
              MAX_DUB_AUDIO_PLAYBACK_RATE
            )
            dubInfo.clipIds.forEach((clipId) => {
              next[clipId] = {
                ...(next[clipId] || { volume: 1, enabled: true }),
                playbackRate: audioPlaybackRate,
              }
            })
          })
          return next
        })
        toast.success('Adjusted dubbed dialogue speeds (hard-capped at 1.15×) to fit shot durations')
      }
    },
    [mixerBeatSegments, measuredSegmentDurations, dubAudioBySegmentId]
  )

  const [extractingStemIds, setExtractingStemIds] = useState<Record<string, boolean>>({})
  const [isExtractingAllStems, setIsExtractingAllStems] = useState(false)
  const segmentsRef = useRef(segments)
  segmentsRef.current = segments

  const handleExtractSegmentStem = useCallback(
    async (segment: SceneSegment) => {
      const sourceVideoUrl = segment.activeAssetUrl
      if (!sourceVideoUrl) {
        toast.error('Shot has no video URL to extract audio from')
        return
      }
      setExtractingStemIds((prev) => ({ ...prev, [segment.segmentId]: true }))
      try {
        const res = await fetch('/api/audio/stems', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId,
            sceneId,
            segmentId: segment.segmentId,
            sourceVideoUrl,
          }),
        })
        const data = await res.json()
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || 'Failed to start stem separation')
        }

        let finalStatus = data.status as 'processing' | 'complete' | 'failed'
        let backgroundStemUrl = data.backgroundStemUrl as string | undefined
        let speechStemUrl = data.speechStemUrl as string | undefined
        const jobId = data.jobId as string | undefined

        if (finalStatus === 'processing' && jobId) {
          for (let attempt = 0; attempt < 24; attempt++) {
            await new Promise((r) => setTimeout(r, 3000))
            const pollRes = await fetch(
              `/api/audio/stems?jobId=${encodeURIComponent(jobId)}&projectId=${encodeURIComponent(
                projectId
              )}&sceneId=${encodeURIComponent(sceneId)}&segmentId=${encodeURIComponent(
                segment.segmentId
              )}`
            )
            const pollData = await pollRes.json()
            if (pollData?.status === 'complete') {
              finalStatus = 'complete'
              backgroundStemUrl = pollData.backgroundStemUrl
              speechStemUrl = pollData.speechStemUrl
              break
            }
            if (pollData?.status === 'failed') {
              throw new Error(pollData?.error || 'Stem separation failed')
            }
          }
        }

        if (finalStatus === 'complete' && backgroundStemUrl) {
          onSegmentsChange?.(
            segmentsRef.current.map((s) =>
              s.segmentId === segment.segmentId
                ? {
                    ...s,
                    stemSeparation: {
                      status: 'complete',
                      backgroundStemUrl,
                      speechStemUrl,
                      jobId,
                      provider: 'demucs',
                      updatedAt: new Date().toISOString(),
                    },
                  }
                : s
            )
          )
          toast.success('Extracted dialogue-free SFX/music stem for shot')
        } else {
          toast.info('Stem extraction queued in background')
        }
      } catch (err) {
        console.error('[SceneProductionMixer] Stem separation error:', err)
        toast.error(
          `Stem extraction failed: ${err instanceof Error ? err.message : 'Unknown error'}`
        )
      } finally {
        setExtractingStemIds((prev) => {
          const next = { ...prev }
          delete next[segment.segmentId]
          return next
        })
      }
    },
    [projectId, sceneId, onSegmentsChange]
  )

  const [externalSeekRequest, setExternalSeekRequest] = useState<{
    time: number
    seq: number
  } | null>(null)

  const handleTimelineSeek = useCallback((timeSec: number) => {
    setExternalSeekRequest((prev) => ({ time: timeSec, seq: (prev?.seq ?? 0) + 1 }))
  }, [])

  const [inspectorTab, setInspectorTab] = useState<'all' | 'shots' | 'audio' | 'graphics'>('all')

  const handleMixerBeatIncludeAll = useCallback(
    (included: boolean) => {
      const ids = new Set(mixerBeatSegments.map((segment) => segment.segmentId))
      onSegmentsChange?.(
        segments.map((seg) =>
          ids.has(seg.segmentId) ? { ...seg, mixerBeatIncluded: included } : seg
        )
      )
    },
    [mixerBeatSegments, segments, onSegmentsChange]
  )

  const patchScoreScene = useCallback(
    (nextScene: Record<string, unknown>) => {
      if (!onScriptChange || !script || !Array.isArray(scenes) || sceneIndex == null) return
      const updatedScenes = [...scenes]
      updatedScenes[sceneIndex] = nextScene
      onScriptChange({
        ...script,
        script: { ...script.script, scenes: updatedScenes },
      })
    },
    [onScriptChange, script, scenes, sceneIndex]
  )

  const handleScoreCueMixChange = useCallback(
    (cueId: string, mix: { volume?: number; fadeInSec?: number; fadeOutSec?: number }) => {
      const current = audioAssets.scoreScene
      if (!current) return
      const beats = getSceneBeats(current)
      const cues = parsePersistedMusicCues(current.sceneMusicCues, beats).map((cue) =>
        cue.cueId === cueId ? { ...cue, ...mix } : cue
      )
      const applied = applySceneMusicCues(current, cues, beats)
      patchScoreScene({ ...applied.scene, beats: applied.beats })
    },
    [audioAssets.scoreScene, patchScoreScene]
  )

  const handleScoreShotEnabledChange = useCallback(
    (beatId: string, enabled: boolean) => {
      const current = audioAssets.scoreScene
      if (!current) return
      const beats = setBeatsMusicEnabled(getSceneBeats(current), [beatId], enabled)
      patchScoreScene({ ...current, beats })
    },
    [audioAssets.scoreScene, patchScoreScene]
  )

  const handleScoreShotVolumeChange = useCallback((beatId: string, volume: number) => {
    setMusicShotConfigs((prev) => ({
      ...prev,
      [beatId]: { volume },
    }))
  }, [])

  const handleNarrationCueConfigChange = useCallback(
    (cueId: string, patch: Partial<MixerNarrationCueConfig>) => {
      setNarrationCueConfigs((prev) => ({
        ...prev,
        [cueId]: {
          ...prev[cueId],
          ...patch,
          cueId,
        },
      }))
    },
    []
  )

  const [selectedTrimSegmentId, setSelectedTrimSegmentId] = useState<string | null>(null)
  const [focusBeatSegmentId, setFocusBeatSegmentId] = useState<string | null>(null)

  const handleSegmentTrimChange = useCallback(
    (segmentId: string, inSec: number, outSec: number) => {
      const seg =
        segments.find((s) => s.segmentId === segmentId) ??
        mixerBeatSegments.find((s) => s.segmentId === segmentId)
      if (!seg) return
      const source = resolveSegmentSourceDurationSec(
        seg,
        measuredSegmentDurations[segmentId]
      )
      const matchesTarget = (s: SceneSegment) =>
        s.segmentId === segmentId ||
        (!!seg.beatId &&
          s.beatId === seg.beatId &&
          (s.dialoguePortion?.partIndex ?? 0) === (seg.dialoguePortion?.partIndex ?? 0))
      onSegmentsChange?.(
        segments.map((s) =>
          matchesTarget(s)
            ? {
                ...s,
                videoTrimInSec: inSec > 0.001 ? inSec : null,
                videoTrimOutSec: outSec < source - 0.001 ? outSec : null,
              }
            : s
        )
      )
    },
    [segments, mixerBeatSegments, measuredSegmentDurations, onSegmentsChange]
  )

  const handleSegmentTrimReset = useCallback(
    (segmentId: string) => {
      const target =
        segments.find((s) => s.segmentId === segmentId) ??
        mixerBeatSegments.find((s) => s.segmentId === segmentId)
      const matchesTarget = (s: SceneSegment) =>
        s.segmentId === segmentId ||
        (!!target?.beatId &&
          s.beatId === target.beatId &&
          (s.dialoguePortion?.partIndex ?? 0) === (target.dialoguePortion?.partIndex ?? 0))
      onSegmentsChange?.(
        segments.map((seg) =>
          matchesTarget(seg)
            ? { ...seg, videoTrimInSec: null, videoTrimOutSec: null }
            : seg
        )
      )
    },
    [segments, mixerBeatSegments, onSegmentsChange]
  )

  const handlePreviewTrimBeat = useCallback((segmentId: string) => {
    setFocusBeatSegmentId(segmentId)
  }, [])

  // === FlowDirector Economical Auto-Edits (0 cr, non-destructive) ===
  const flowDirectorMixerSuggestions = useMemo(
    () => extractFlowDirectorMixerSuggestions(audioAssets.scoreScene, selectedLanguage),
    [audioAssets.scoreScene, selectedLanguage]
  )
  const [fdMixerPanelExpanded, setFdMixerPanelExpanded] = useState(true)
  const [fdSelectedRecIds, setFdSelectedRecIds] = useState<Set<string>>(() => new Set())
  const [fdMixerSnapshots, setFdMixerSnapshots] = useState<
    Record<string, FlowDirectorMixerEditSnapshot>
  >({})
  const lastFdSuggestionKeyRef = useRef<string>('')

  useEffect(() => {
    const key = flowDirectorMixerSuggestions
      .map((s) => `${s.recommendation.id}:${s.recommendation.applied ? '1' : '0'}`)
      .join('|')
    if (key === lastFdSuggestionKeyRef.current) return
    lastFdSuggestionKeyRef.current = key
    setFdSelectedRecIds(
      new Set(
        flowDirectorMixerSuggestions
          .filter((s) => !s.recommendation.applied)
          .map((s) => s.recommendation.id)
      )
    )
  }, [flowDirectorMixerSuggestions])

  const buildCurrentMixerProductionSnapshot = useCallback((): SceneProductionData => {
    const langKey = selectedLanguage.trim().toLowerCase() || 'en'
    const baseByLang = migrateMixerSettingsByLanguage(productionData)
    const currentLangSettings = {
      ...(baseByLang[langKey] ?? (langKey === 'en' ? productionData?.mixerSettings : undefined) ?? {}),
      segmentAudioConfigs,
      musicShotConfigs,
      languageShotConfigs,
    }
    return {
      ...(productionData ?? {
        isSegmented: true,
        targetDuration: 0,
        segments,
        lastUpdated: new Date().toISOString(),
      }),
      segments,
      mixerSettings:
        langKey === 'en'
          ? { ...(productionData?.mixerSettings ?? {}), ...currentLangSettings }
          : productionData?.mixerSettings,
      mixerSettingsByLanguage: {
        ...baseByLang,
        [langKey]: currentLangSettings,
      },
    }
  }, [
    productionData,
    segments,
    selectedLanguage,
    segmentAudioConfigs,
    musicShotConfigs,
    languageShotConfigs,
  ])

  const handleApplyFlowDirectorMixerEdits = useCallback(
    (recs: SceneVideoRecommendation[]) => {
      if (recs.length === 0) return
      const langKey = selectedLanguage.trim().toLowerCase() || 'en'
      const snapshotData = buildCurrentMixerProductionSnapshot()
      const result = applyFlowDirectorMixerRecommendationsToProductionData({
        productionData: snapshotData,
        recommendations: recs,
        scene: audioAssets.scoreScene,
        language: langKey,
        measuredDurations: measuredSegmentDurations,
      })

      if (result.appliedIds.length === 0) {
        toast.error('Could not match FlowDirector auto-edits to shots in this scene.')
        return
      }

      onSegmentsChange?.(result.productionData.segments)

      const updatedLangSettings =
        result.productionData.mixerSettingsByLanguage?.[langKey] ??
        result.productionData.mixerSettings
      if (updatedLangSettings?.segmentAudioConfigs) {
        setSegmentAudioConfigs((prev) => {
          const next = { ...prev }
          for (const [segId, cfg] of Object.entries(updatedLangSettings.segmentAudioConfigs!)) {
            next[segId] = {
              includeAudio: cfg.includeAudio ?? prev[segId]?.includeAudio ?? true,
              volume: cfg.volume ?? prev[segId]?.volume ?? 1,
              ...cfg,
            }
          }
          return next
        })
      }
      if (updatedLangSettings?.musicShotConfigs) {
        setMusicShotConfigs((prev) => {
          const next = { ...prev }
          for (const [k, cfg] of Object.entries(updatedLangSettings.musicShotConfigs!)) {
            if (typeof cfg.volume === 'number') {
              next[k] = { volume: cfg.volume }
            }
          }
          return next
        })
      }
      if (updatedLangSettings?.languageShotConfigs) {
        setLanguageShotConfigs(updatedLangSettings.languageShotConfigs)
      }

      setFdMixerSnapshots((prev) => {
        const next = { ...prev }
        for (const snap of result.snapshots) {
          next[snap.recommendationId] = snap
        }
        return next
      })

      if (audioAssets.scoreScene) {
        const updatedScene = markFlowDirectorMixerRecommendationOnScene(
          audioAssets.scoreScene,
          result.appliedIds,
          { applied: true, language: langKey }
        )
        patchScoreScene(updatedScene)
      }

      setFdSelectedRecIds((prev) => {
        const next = new Set(prev)
        for (const id of result.appliedIds) next.delete(id)
        return next
      })

      const detail =
        result.appliedSummaries.length === 1
          ? `${result.appliedSummaries[0].shotNumber ? `Shot #${result.appliedSummaries[0].shotNumber} · ` : ''}${result.appliedSummaries[0].summary}`
          : `${result.appliedSummaries.length} non-destructive Mixer auto-edits applied`
      toast.success(`Applied in Mixer (0 cr): ${detail}`)
    },
    [
      selectedLanguage,
      buildCurrentMixerProductionSnapshot,
      audioAssets.scoreScene,
      measuredSegmentDurations,
      onSegmentsChange,
      patchScoreScene,
    ]
  )

  const handleUndoFlowDirectorMixerEdit = useCallback(
    (rec: SceneVideoRecommendation) => {
      const snap = fdMixerSnapshots[rec.id]
      if (!snap) return
      const langKey = selectedLanguage.trim().toLowerCase() || 'en'
      const snapshotData = buildCurrentMixerProductionSnapshot()
      const reverted = revertFlowDirectorMixerSnapshot({
        productionData: snapshotData,
        snapshot: snap,
      })

      onSegmentsChange?.(reverted.segments)
      const revertedLangSettings =
        reverted.mixerSettingsByLanguage?.[langKey] ?? reverted.mixerSettings
      if (revertedLangSettings?.segmentAudioConfigs) {
        setSegmentAudioConfigs(() => {
          const next: Record<string, SegmentAudioConfig> = {}
          for (const [segId, cfg] of Object.entries(revertedLangSettings.segmentAudioConfigs!)) {
            next[segId] = {
              includeAudio: cfg.includeAudio ?? true,
              volume: cfg.volume ?? 1,
              ...cfg,
            }
          }
          return next
        })
      }
      if (revertedLangSettings?.musicShotConfigs) {
        setMusicShotConfigs(() => {
          const next: Record<string, MixerMusicShotConfig> = {}
          for (const [k, cfg] of Object.entries(revertedLangSettings.musicShotConfigs!)) {
            if (typeof cfg.volume === 'number') {
              next[k] = { volume: cfg.volume }
            }
          }
          return next
        })
      }
      if (revertedLangSettings?.languageShotConfigs) {
        setLanguageShotConfigs(revertedLangSettings.languageShotConfigs)
      }

      setFdMixerSnapshots((prev) => {
        const next = { ...prev }
        delete next[rec.id]
        return next
      })

      if (audioAssets.scoreScene) {
        const updatedScene = markFlowDirectorMixerRecommendationOnScene(
          audioAssets.scoreScene,
          [rec.id],
          { applied: false, language: langKey }
        )
        patchScoreScene(updatedScene)
      }

      toast.info(`Undid Mixer auto-edit${rec.shotNumber ? ` on Shot #${rec.shotNumber}` : ''}.`)
    },
    [
      fdMixerSnapshots,
      selectedLanguage,
      buildCurrentMixerProductionSnapshot,
      onSegmentsChange,
      audioAssets.scoreScene,
      patchScoreScene,
    ]
  )

  
  // === Theater Mode State ===
  // Theater mode collapses the right sidebar and expands video+timeline to full width,
  // giving accurate text overlay placement preview and a practical timeline for long scenes.
  const [theaterMode, setTheaterMode] = useState(false)
  const [collapsedSections, setCollapsedSections] = useState(DEFAULT_MIXER_COLLAPSED_SECTIONS)
  
  // === Text Overlay State ===
  const [textOverlays, setTextOverlays] = useState<TextOverlay[]>(externalTextOverlays || [])
  const [textOverlayTranslations, setTextOverlayTranslations] = useState<TextOverlayTranslationsByLanguage>(
    () => productionData?.textOverlayTranslations || {}
  )
  const [showOverlayPanel, setShowOverlayPanel] = useState(false)
  const [editingOverlay, setEditingOverlay] = useState<TextOverlay | null>(null)
  const previousEnglishOverlaysRef = useRef<TextOverlay[]>(externalTextOverlays || [])
  const previousEnglishWatermarkRef = useRef(DEFAULT_WATERMARK_CONFIG.text || '')

  const getTranslationTargetLanguages = useCallback(() => {
    const langs = new Set<string>()
    if (audioAssets.narrationAudio) {
      Object.keys(audioAssets.narrationAudio).forEach((l) => langs.add(l))
    }
    if (audioAssets.dialogueAudio) {
      Object.keys(audioAssets.dialogueAudio).forEach((l) => langs.add(l))
    }
    return mergeStreamSelectorLanguages(projectStreams, langs).filter((l) => l !== 'en')
  }, [audioAssets, projectStreams])

  const persistOverlayTranslations = useCallback(
    async (translations: TextOverlayTranslationsByLanguage) => {
      setTextOverlayTranslations(translations)
    },
    []
  )

  const triggerOverlayAutoTranslate = useCallback(
    async (overlays: TextOverlay[], previousOverlays?: TextOverlay[]) => {
      const targets = getTranslationTargetLanguages()
      if (!targets.length) return
      await autoTranslateMixerTextOverlays({
        overlays,
        targetLanguages: targets,
        translations: textOverlayTranslations,
        previousOverlays,
        onSave: persistOverlayTranslations,
      })
    },
    [getTranslationTargetLanguages, textOverlayTranslations, persistOverlayTranslations]
  )

  const triggerWatermarkAutoTranslate = useCallback(
    async (englishText: string, previousEnglishText?: string) => {
      const targets = getTranslationTargetLanguages()
      if (!targets.length || !onMixerSettingsChange) return
      const byLang = migrateMixerSettingsByLanguage(productionData)
      await autoTranslateWatermarkText({
        englishText,
        targetLanguages: targets,
        mixerSettingsByLanguage: byLang,
        previousEnglishText,
        onSaveLanguageSettings: async (lang, settings) => {
          onMixerSettingsChange({
            language: lang,
            languageSettings: settings,
            productionTarget,
            collapsedSections,
            theaterMode,
            textOverlayTranslations,
          })
        },
      })
    },
    [
      getTranslationTargetLanguages,
      onMixerSettingsChange,
      productionData,
      productionTarget,
      collapsedSections,
      theaterMode,
      textOverlayTranslations,
    ]
  )

  // Text overlay handlers (declared early to avoid TDZ in minified production builds)
  const addTextOverlay = useCallback((preset: 'title' | 'lower-third' | 'subtitle') => {
    const presetConfig = TEXT_OVERLAY_PRESETS[preset]
    const newOverlay: TextOverlay = {
      id: `overlay-${Date.now()}`,
      text: preset === 'title' ? 'Title Text' : preset === 'lower-third' ? 'Name Here' : 'Subtitle text',
      subtext: preset === 'lower-third' ? 'Title or Role' : undefined,
      position: presetConfig.position as TextOverlayPosition,
      style: presetConfig.style as TextOverlayStyle,
      timing: presetConfig.timing as TextOverlayTiming,
      animation: presetConfig.animation as TextOverlay['animation'],
    }
    setTextOverlays(prevOverlays => {
      const newOverlays = [...prevOverlays, newOverlay]
      onTextOverlaysChange?.(newOverlays)
      if (isEnglish) {
        void triggerOverlayAutoTranslate(newOverlays, prevOverlays)
        previousEnglishOverlaysRef.current = newOverlays
      }
      return newOverlays
    })
    setEditingOverlay(newOverlay)
    setShowOverlayPanel(true)
  }, [onTextOverlaysChange, isEnglish, triggerOverlayAutoTranslate])

  const updateOverlay = useCallback((updatedOverlay: TextOverlay) => {
    if (isEnglish) {
      setTextOverlays(prevOverlays => {
        const newOverlays = prevOverlays.map(o => o.id === updatedOverlay.id ? updatedOverlay : o)
        onTextOverlaysChange?.(newOverlays)
        void triggerOverlayAutoTranslate(newOverlays, previousEnglishOverlaysRef.current)
        previousEnglishOverlaysRef.current = newOverlays
        return newOverlays
      })
      setEditingOverlay(updatedOverlay)
      return
    }

    const langMap = { ...(textOverlayTranslations[selectedLanguage] || {}) }
    langMap[updatedOverlay.id] = {
      text: updatedOverlay.text,
      subtext: updatedOverlay.subtext,
      edited: true,
    }
    const nextTranslations = {
      ...textOverlayTranslations,
      [selectedLanguage]: langMap,
    }
    void persistOverlayTranslations(nextTranslations)
    setEditingOverlay(updatedOverlay)
  }, [
    isEnglish,
    onTextOverlaysChange,
    triggerOverlayAutoTranslate,
    textOverlayTranslations,
    selectedLanguage,
    persistOverlayTranslations,
  ])

  const autoTranslateOverlayFromEnglish = useCallback(
    async (overlayId: string) => {
      const overlay = textOverlays.find((o) => o.id === overlayId)
      if (!overlay?.text?.trim()) return
      await autoTranslateMixerTextOverlays({
        overlays: [overlay],
        targetLanguages: [selectedLanguage],
        translations: textOverlayTranslations,
        forceRetranslate: true,
        onSave: persistOverlayTranslations,
      })
    },
    [textOverlays, selectedLanguage, textOverlayTranslations, persistOverlayTranslations]
  )

  const deleteOverlay = useCallback((overlayId: string) => {
    setTextOverlays(prevOverlays => {
      const newOverlays = prevOverlays.filter(o => o.id !== overlayId)
      onTextOverlaysChange?.(newOverlays)
      if (isEnglish) {
        previousEnglishOverlaysRef.current = newOverlays
        void triggerOverlayAutoTranslate(newOverlays, prevOverlays)
      }
      return newOverlays
    })
    if (editingOverlay?.id === overlayId) {
      setEditingOverlay(null)
    }
  }, [onTextOverlaysChange, editingOverlay?.id, isEnglish, triggerOverlayAutoTranslate])
  
  // === Render State (declared early to avoid TDZ in useEffect dependency arrays) ===
  const [renderStatus, setRenderStatus] = useState<RenderStatus>('idle')
  const [renderProgress, setRenderProgress] = useState(0)
  const [renderError, setRenderError] = useState<string | null>(null)
  const [isQueueingRender, setIsQueueingRender] = useState(false)
  // Initialize from persisted production data if available
  const [lastRenderedUrl, setLastRenderedUrl] = useState<string | null>(
    productionData?.renderedSceneUrl || null
  )
  
  // Watermark state
  const [watermarkConfig, setWatermarkConfig] = useState<WatermarkConfig>(() => DEFAULT_WATERMARK_CONFIG)
  
  const toggleSection = useCallback((section: keyof typeof collapsedSections) => {
    setCollapsedSections(prev => ({ ...prev, [section]: !prev[section] }))
  }, [])
  
  const hydratedSettingsTokenRef = useRef<string | null>(null)
  const hasHydratedMixerSettingsRef = useRef(false)
  const activeLanguageRef = useRef(selectedLanguage)
  const lastPersistedSnapshotJsonRef = useRef<string | null>(null)
  const languageClipCountsRef = useRef<Record<string, number>>({})

  const applyMergedSettingsToState = useCallback(
    (
      merged: ReturnType<typeof mergeMixerSettings>,
      language: string
    ) => {
      const nextLanguageShotConfigs = { ...merged.languageShotConfigs }
      if (language !== 'en') {
        for (const seg of segmentsRef.current) {
          const takeCount = seg.languageVersions?.[language]?.takes?.length ?? 0
          languageClipCountsRef.current[`${language}:${seg.segmentId}`] = takeCount
          const hasClip = !resolveLanguageClipPlayback(seg, language).usingMaster
          if (
            hasClip &&
            (nextLanguageShotConfigs[seg.segmentId]?.method === 'double' ||
              nextLanguageShotConfigs[seg.segmentId]?.method === undefined)
          ) {
            nextLanguageShotConfigs[seg.segmentId] = {
              ...nextLanguageShotConfigs[seg.segmentId],
              method: 'regenerate',
            }
          }
        }
      }
      setAudioTracks(merged.audioTracks)
      setDialogueClipConfigs(merged.dialogueClipConfigs)
      setMusicShotConfigs(merged.musicShotConfigs)
      setNarrationCueConfigs(merged.narrationCueConfigs)
      setSceneIntroTransition(merged.sceneIntroTransition)
      setSceneEndTransition(merged.sceneEndTransition)
      setMasterSegmentVolume(merged.masterSegmentVolume)
      setResolution(merged.resolution)
      setPreserveBackgroundStem(merged.preserveBackgroundStem)
      setIncludeSpeechStem(merged.includeSpeechStem)
      setKlingLipsyncEnabled(merged.klingLipsyncEnabled)
      setLanguageShotConfigs(nextLanguageShotConfigs)
      setWatermarkConfig(merged.watermarkConfig)
      setLoudnessTarget(merged.loudnessTarget)
      const nextSegmentAudioConfigs = buildSegmentAudioConfigsForSegments(
        segmentsRef.current.map((seg) => seg.segmentId),
        merged.segmentAudioConfigs
      )
      setSegmentAudioConfigs(nextSegmentAudioConfigs)
      previousEnglishWatermarkRef.current = merged.watermarkConfig.text?.trim() || ''
      return { nextSegmentAudioConfigs, nextLanguageShotConfigs }
    },
    []
  )

  const hydrateLanguageSettings = useCallback(
    (language: string) => {
      const byLang = migrateMixerSettingsByLanguage(productionData)
      const hasByLang = Object.keys(byLang).length > 0
      const merged = hasByLang
        ? mergeMixerSettingsForLanguage(productionData, language)
        : mergeMixerSettings(
            productionData?.mixerSettings ?? migrateLegacyLocalStorageSettings()
          )
      const {
        nextSegmentAudioConfigs: hydratedSegmentAudioConfigs,
        nextLanguageShotConfigs: hydratedLanguageShotConfigs,
      } = applyMergedSettingsToState(merged, language)

      const shared = getSharedMixerUiSettings(productionData)
      setCollapsedSections(shared.collapsedSections)
      setTheaterMode(shared.theaterMode)

      const nextTranslations = productionData?.textOverlayTranslations ?? textOverlayTranslations
      if (productionData?.textOverlayTranslations) {
        setTextOverlayTranslations(productionData.textOverlayTranslations)
      }
      previousEnglishOverlaysRef.current = externalTextOverlays || productionData?.textOverlays || []

      lastPersistedSnapshotJsonRef.current = JSON.stringify({
        language,
        languageSettings: buildLanguageMixerSnapshot({
          audioTracks: merged.audioTracks,
          segmentAudioConfigs: hydratedSegmentAudioConfigs,
          dialogueClipConfigs: merged.dialogueClipConfigs,
          musicShotConfigs: merged.musicShotConfigs,
          narrationCueConfigs: merged.narrationCueConfigs,
          sceneIntroTransition: merged.sceneIntroTransition,
          sceneEndTransition: merged.sceneEndTransition,
          masterSegmentVolume: merged.masterSegmentVolume,
          resolution: merged.resolution,
          preserveBackgroundStem: merged.preserveBackgroundStem,
          includeSpeechStem: merged.includeSpeechStem,
          klingLipsyncEnabled: merged.klingLipsyncEnabled,
          languageShotConfigs: hydratedLanguageShotConfigs,
          watermarkConfig: merged.watermarkConfig,
          loudnessTarget: merged.loudnessTarget,
        }),
        productionTarget,
        collapsedSections: shared.collapsedSections,
        theaterMode: shared.theaterMode,
        textOverlayTranslations: nextTranslations,
      })
    },
    [productionData, applyMergedSettingsToState, externalTextOverlays, productionTarget, textOverlayTranslations]
  )

  // Hydrate mixer settings when scene changes or FlowDirector applies external Mixer auto-edits
  useEffect(() => {
    const fdAppliedStamp =
      productionData?.mixerSettingsByLanguage?.[selectedLanguage]?.flowDirectorMixerAppliedAt ||
      productionData?.mixerSettings?.flowDirectorMixerAppliedAt ||
      ''
    const token = `scene:${sceneId}:${fdAppliedStamp}`
    if (hydratedSettingsTokenRef.current === token && hasHydratedMixerSettingsRef.current) return

    hydrateLanguageSettings(selectedLanguage)

    hydratedSettingsTokenRef.current = token
    hasHydratedMixerSettingsRef.current = true
    activeLanguageRef.current = selectedLanguage
  }, [
    sceneId,
    productionData?.mixerSettingsByLanguage,
    productionData?.mixerSettings,
    productionData?.textOverlayTranslations,
    hydrateLanguageSettings,
    onProductionTargetChange,
    productionData,
    selectedLanguage,
  ])

  // Auto-upgrade shot method to 'regenerate' when a new language clip take arrives for the selected language
  useEffect(() => {
    if (isEnglish) return
    setLanguageShotConfigs((prev) => {
      let changed = false
      const next = { ...prev }
      for (const seg of segments) {
        const key = `${selectedLanguage}:${seg.segmentId}`
        const count = seg.languageVersions?.[selectedLanguage]?.takes?.length ?? 0
        const prevCount = languageClipCountsRef.current[key] ?? 0
        languageClipCountsRef.current[key] = count
        const hasClip = !resolveLanguageClipPlayback(seg, selectedLanguage).usingMaster
        if (
          hasClip &&
          (count > prevCount || next[seg.segmentId]?.method === undefined) &&
          next[seg.segmentId]?.method !== 'regenerate'
        ) {
          next[seg.segmentId] = {
            ...next[seg.segmentId],
            method: 'regenerate',
          }
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [isEnglish, selectedLanguage, segments])

  const onMixerSettingsChangeRef = useRef(onMixerSettingsChange)
  onMixerSettingsChangeRef.current = onMixerSettingsChange

  const schedulePersistMixerSettings = useMemo(
    () =>
      debounce((payload: MixerSettingsPersistPayload) => {
        onMixerSettingsChangeRef.current?.(payload)
      }, 400),
    []
  )

  useEffect(() => () => schedulePersistMixerSettings.cancel(), [schedulePersistMixerSettings])

  // Flush previous language snapshot when switching streams
  useEffect(() => {
    if (!hasHydratedMixerSettingsRef.current) return
    if (activeLanguageRef.current === selectedLanguage) return

    schedulePersistMixerSettings.flush()
    hydrateLanguageSettings(selectedLanguage)
    activeLanguageRef.current = selectedLanguage
  }, [selectedLanguage, hydrateLanguageSettings, schedulePersistMixerSettings])

  useEffect(() => {
    if (!hasHydratedMixerSettingsRef.current || !onMixerSettingsChange) return
    const nextPayload: MixerSettingsPersistPayload = {
      language: selectedLanguage,
      languageSettings: buildLanguageMixerSnapshot({
        audioTracks,
        segmentAudioConfigs,
        dialogueClipConfigs,
        musicShotConfigs,
        narrationCueConfigs,
        sceneIntroTransition,
        sceneEndTransition,
        masterSegmentVolume,
        resolution,
        preserveBackgroundStem,
        includeSpeechStem,
        klingLipsyncEnabled,
        languageShotConfigs,
        watermarkConfig,
        loudnessTarget,
      }),
      productionTarget,
      collapsedSections,
      theaterMode,
      textOverlayTranslations,
    }
    const nextSnapshotJson = JSON.stringify(nextPayload)
    if (lastPersistedSnapshotJsonRef.current === nextSnapshotJson) return
    lastPersistedSnapshotJsonRef.current = nextSnapshotJson
    schedulePersistMixerSettings(nextPayload)
  }, [
    audioTracks,
    segmentAudioConfigs,
    dialogueClipConfigs,
    musicShotConfigs,
    narrationCueConfigs,
    sceneIntroTransition,
    sceneEndTransition,
    masterSegmentVolume,
    resolution,
    preserveBackgroundStem,
    includeSpeechStem,
    klingLipsyncEnabled,
    languageShotConfigs,
    watermarkConfig,
    loudnessTarget,
    collapsedSections,
    theaterMode,
    productionTarget,
    selectedLanguage,
    textOverlayTranslations,
    // Read through the ref updated each render. A fresh callback identity
    // re-saved the whole scene on every parent render.
    schedulePersistMixerSettings,
  ])
  
  // Sync with external overlays
  useEffect(() => {
    if (externalTextOverlays) {
      setTextOverlays(externalTextOverlays)
    }
  }, [externalTextOverlays])
  
  // Sync lastRenderedUrl when productionData changes (e.g., after page reload)
  useEffect(() => {
    if (productionData?.renderedSceneUrl && productionData.renderedSceneUrl !== lastRenderedUrl) {
      console.log('[SceneProductionMixer] Syncing lastRenderedUrl from productionData:', productionData.renderedSceneUrl)
      setLastRenderedUrl(productionData.renderedSceneUrl)
      // Set render status to complete if we have a URL (restored from DB)
      if (renderStatus === 'idle') {
        setRenderStatus('complete')
      }
    }
  }, [productionData?.renderedSceneUrl, lastRenderedUrl, renderStatus])
  
  // Try to load cached video from IndexedDB on mount
  useEffect(() => {
    const loadCachedVideo = async () => {
      // Only try to cache if we have a cloud URL but no local blob URL
      if (lastRenderedUrl && !lastRenderedUrl.startsWith('blob:')) {
        try {
          const { getVideo } = await import('@/lib/storage/indexedDB')
          const cached = await getVideo(projectId, sceneId, selectedLanguage)
          if (cached) {
            console.log('[SceneProductionMixer] Using cached video from IndexedDB')
            // We have a local copy, but keep using the cloud URL for consistency
            // The cached blob can be used for faster playback
          }
        } catch (error) {
          console.warn('[SceneProductionMixer] Failed to check video cache:', error)
        }
      }
    }
    loadCachedVideo()
  }, [projectId, sceneId, selectedLanguage, lastRenderedUrl])

  const segmentIdsKey = useMemo(
    () => segments.map((seg) => seg.segmentId).join(','),
    [segments]
  )

  // Initialize segment configs when beat list changes (preserve user volume/mute edits)
  useEffect(() => {
    setSegmentAudioConfigs((prev) =>
      buildSegmentAudioConfigsForSegments(
        segmentsRef.current.map((seg) => seg.segmentId),
        prev
      )
    )
  }, [segmentIdsKey])
  
  // Languages available in the mixer: configured streams + per-scene audio keys + narration cues + segment language clips
  const availableLanguages = useMemo(() => {
    const langs = new Set<string>()
    if (audioAssets.narrationAudio) {
      Object.keys(audioAssets.narrationAudio).forEach((l) => langs.add(l))
    }
    if (audioAssets.dialogueAudio && !Array.isArray(audioAssets.dialogueAudio)) {
      Object.keys(audioAssets.dialogueAudio).forEach((l) => langs.add(l))
    }
    for (const cueLang of getNarrationCueLanguages(sceneNarrationCues)) {
      langs.add(cueLang)
    }
    for (const seg of segments) {
      Object.keys(seg.languageVersions || {}).forEach((l) => langs.add(l))
    }
    if (selectedLanguage) langs.add(selectedLanguage)
    return mergeStreamSelectorLanguages(projectStreams, langs)
  }, [audioAssets, sceneNarrationCues, segments, projectStreams, selectedLanguage])

  const languagesNotYetGenerated = useMemo(
    () =>
      SUPPORTED_LANGUAGES.map((lang) => lang.code).filter(
        (code) => !availableLanguages.includes(code)
      ),
    [availableLanguages]
  )

  const displayOverlays = useMemo(
    () => applyResolvedOverlaysForLanguage(textOverlays, selectedLanguage, textOverlayTranslations),
    [textOverlays, selectedLanguage, textOverlayTranslations]
  )

  const displayWatermarkConfig = useMemo(
    () => applyResolvedWatermarkForLanguage(watermarkConfig, selectedLanguage, productionData),
    [watermarkConfig, selectedLanguage, productionData]
  )

  const englishWatermarkConfig = useMemo(
    () =>
      applyResolvedWatermarkForLanguage(
        mergeMixerSettingsForLanguage(productionData, 'en').watermarkConfig,
        'en',
        productionData
      ),
    [productionData]
  )

  const handleWatermarkTextChange = useCallback(
    (text: string) => {
      if (isEnglish) {
        const prev = previousEnglishWatermarkRef.current
        setWatermarkConfig((prevCfg) => ({ ...prevCfg, text, textEdited: false }))
        void triggerWatermarkAutoTranslate(text, prev)
        previousEnglishWatermarkRef.current = text
        return
      }
      setWatermarkConfig((prevCfg) => ({ ...prevCfg, text, textEdited: true }))
    },
    [isEnglish, triggerWatermarkAutoTranslate]
  )

  const autoTranslateWatermarkFromEnglish = useCallback(async () => {
    const englishText = englishWatermarkConfig.text?.trim()
    if (!englishText || isEnglish) return
    const translated = await autoTranslateWatermarkText({
      englishText,
      targetLanguages: [selectedLanguage],
      mixerSettingsByLanguage: migrateMixerSettingsByLanguage(productionData),
      forceRetranslate: true,
      onSaveLanguageSettings: async (lang, settings) => {
        if (lang === selectedLanguage && settings.watermarkConfig) {
          setWatermarkConfig((prevCfg) => ({
            ...prevCfg,
            ...settings.watermarkConfig,
            textStyle: { ...prevCfg.textStyle, ...settings.watermarkConfig?.textStyle },
            imageStyle: { ...prevCfg.imageStyle, ...settings.watermarkConfig?.imageStyle },
          }))
        }
        onMixerSettingsChange?.({
          language: lang,
          languageSettings: settings,
          productionTarget,
          collapsedSections,
          theaterMode,
          textOverlayTranslations,
        })
      },
    })
    void translated
  }, [
    englishWatermarkConfig.text,
    isEnglish,
    selectedLanguage,
    productionData,
    onMixerSettingsChange,
    productionTarget,
    collapsedSections,
    theaterMode,
    textOverlayTranslations,
  ])
  // Removed unused dialogueLayoutSignature useMemo here

  // Get audio URLs for selected language (never fall back to English audio when mixing a non-English stream)
  const currentAudioUrls = useMemo(() => {
    const narrationUrl = isEnglish
      ? audioAssets.narrationAudio?.en?.url || audioAssets.narrationAudioUrl
      : audioAssets.narrationAudio?.[selectedLanguage]?.url

    const rawDialogue = isEnglish
      ? audioAssets.dialogueAudio?.en ||
        (Array.isArray(audioAssets.dialogueAudio) ? audioAssets.dialogueAudio : [])
      : audioAssets.dialogueAudio?.[selectedLanguage] || []

    const dialogueEntries = resolvedDialogueClips
      .filter((c) => {
        if (!c.url) return false
        if (narrationOwnedLineIds.size > 0) {
          for (const ownedLineId of narrationOwnedLineIds) {
            if (
              c.id === ownedLineId ||
              c.id === `dialogue-${ownedLineId}` ||
              clipMatchesDialogueLineId(c, ownedLineId, narrationPrefix, mixerAudioSceneStub)
            ) {
              return false
            }
          }
        }
        return true
      })
      .map(clip => {
        const di = clip.dialogueIndex
        const raw = (Array.isArray(rawDialogue)
          ? rawDialogue.find(
              (r: { dialogueIndex?: number }) =>
                typeof r?.dialogueIndex === 'number' && r.dialogueIndex === di
            )
          : undefined) ??
          rawDialogue[typeof di === 'number' ? di : 0] as
          | { audioUrl?: string; character?: string; line?: string; text?: string }
          | undefined
        return {
          id: clip.id,
          audioUrl: clip.url ?? undefined,
          character: clip.characterName ?? raw?.character,
          text: raw?.line ?? raw?.text,
          startTime: clip.startTime,
          duration: clip.duration,
        }
      })
    
    const musicUrl = audioAssets.musicAudio
    
    const sfxEntries = normalizedSceneSfx.filter(
      (s) => typeof s === 'object' && s && (s as { audioUrl?: string }).audioUrl
    )
    
    return {
      narration: narrationUrl,
      narrationDuration: audioAssets.narrationAudio?.[selectedLanguage]?.duration,
      dialogue: dialogueEntries,
      music: musicUrl,
      sfx: sfxEntries,
    }
  }, [
    audioAssets,
    isEnglish,
    selectedLanguage,
    resolvedDialogueClips,
    normalizedSceneSfx,
    narrationOwnedLineIds,
    narrationPrefix,
    mixerAudioSceneStub,
  ])

  /** Dialogue start/duration from timeline drags override layout engine for preview + render. */
  const dialoguePlaybackAudioUrls = useMemo(() => {
    if (currentAudioUrls.dialogue.length === 0) return currentAudioUrls
    
    // Build a map of dialogue clip id -> segment index
    const clipIdToSegmentIndex = new Map<string, number>()
    segments.forEach((seg, idx) => {
      const lineIds = [
        ...(seg.dialogueLineIds || []),
        ...((seg.dialogueLines || [])
          .map((line) => line?.id)
          .filter((id): id is string => typeof id === 'string' && !!id)),
      ]
      resolvedDialogueClips.forEach((c) => {
        if (lineIds.some((lineId) => clipMatchesDialogueLineId(c, lineId, narrationPrefix, mixerAudioSceneStub))) {
          clipIdToSegmentIndex.set(c.id, idx)
        }
      })
    })

    // Track offset within the same segment (if multiple clips in one segment)
    const segmentTimeCursors = new Map<number, number>()

    const dialogue = currentAudioUrls.dialogue
      .filter((d) => {
        if (!d.id) return true
        const segIdx = clipIdToSegmentIndex.get(d.id)
        const seg = segIdx !== undefined ? segments[segIdx] : undefined
        if (!seg) return true
        const isEmbedActive =
          isBeatEmbedAudioIncluded(segmentAudioConfigs[seg.segmentId]) &&
          masterSegmentVolume > 0
        // Suppress duplicate AI Dialogue TTS on Live Studio / user-uploaded clips whose
        // native recorded microphone audio is active in the mix (all languages including English).
        if ((isLiveStudioSegment(seg) || Boolean(seg.isUserUpload)) && isEmbedActive) {
          return false
        }
        if (isEnglish) return true
        const isLocalizedRegenWithEmbedAudio =
          shotMethodFor(seg.segmentId) === 'regenerate' &&
          !resolveLanguageClipPlayback(seg, selectedLanguage).usingMaster &&
          isEmbedActive
        return !isLocalizedRegenWithEmbedAudio
      })
      .map((d, idx) => {
        const clipKey = d.id || `dialogue-${idx}`
        const sourceDur = probedDurations[clipKey] ?? d.duration ?? 3
        const rate = getDialoguePlaybackRate(clipKey)
        const wallDur = dialogueClipWallDuration(sourceDur, rate)

        let startTime = d.startTime ?? 0
        if (d.id) {
          const segIdx = clipIdToSegmentIndex.get(d.id)
          if (segIdx !== undefined) {
            let segStart = 0
            for (let i = 0; i < Math.min(segIdx, segments.length); i++) {
              segStart += getPlaybackSegmentDuration(segments[i])
            }

            const segId = segments[segIdx]?.segmentId
            const jCutLeadIn = segIdx > 0 && segId ? (segmentAudioConfigs[segId]?.audioLeadInSec ?? 0) : 0
            const effectiveSegStart = Math.max(0, segStart - jCutLeadIn)
            const cursor = segmentTimeCursors.get(segIdx) ?? effectiveSegStart
            startTime = cursor
            segmentTimeCursors.set(segIdx, cursor + wallDur + MIXER_DIALOGUE_INTRA_GAP_SEC)
          }
        }

        return { ...d, startTime, duration: sourceDur }
      })
    return { ...currentAudioUrls, dialogue }
  }, [
    currentAudioUrls,
    isEnglish,
    selectedLanguage,
    shotMethodFor,
    masterSegmentVolume,
    probedDurations,
    segments,
    resolvedDialogueClips,
    getPlaybackSegmentDuration,
    narrationPrefix,
    getDialoguePlaybackRate,
    mixerAudioSceneStub,
    segmentAudioConfigs,
  ])

  /** Timeline bars reflect wall-clock span (source duration / playback rate). */
  const dialogueClipsForTimeline = useMemo(() => {
    return dialoguePlaybackAudioUrls.dialogue.map((c, idx) => {
      const key = dialogueClipConfigKey(c, idx)
      const sourceDur = probedDurations[key] ?? c.duration ?? 3
      const rate = clampDialoguePlaybackRate(dialogueClipConfigs[key]?.playbackRate)
      return {
        id: c.id || `dialogue-${idx}`,
        label: c.character,
        startTime: c.startTime ?? 0,
        duration: sourceDur,
        audioUrl: c.audioUrl,
        character: c.character,
        playbackRate: rate,
      }
    })
  }, [dialoguePlaybackAudioUrls.dialogue, dialogueClipConfigs, probedDurations])

  const segmentDurationsForTimeline = useMemo(() => {
    const map: Record<string, number> = {}
    segments.forEach(seg => {
      map[seg.segmentId] = getPlaybackSegmentDuration(seg)
    })
    return map
  }, [segments, getPlaybackSegmentDuration])

  const dialogueAudioProbeKey = useMemo(
    () =>
      dialoguePlaybackAudioUrls.dialogue
        .filter(d => d.audioUrl && d.id)
        .map(d => `${d.id}:${d.audioUrl}`)
        .join('|'),
    [dialoguePlaybackAudioUrls.dialogue]
  )

  useEffect(() => {
    if (!dialogueAudioProbeKey) return
    const clips = dialoguePlaybackAudioUrls.dialogue.filter(
      (d): d is typeof d & { audioUrl: string; id: string } => !!d.audioUrl && !!d.id
    )
    const cleaners: Array<() => void> = []
    for (const clip of clips) {
      const audio = document.createElement('audio')
      audio.preload = 'metadata'
      audio.src = clip.audioUrl
      const clipId = clip.id
      const onMeta = () => {
        const decoded = audio.duration
        if (!Number.isFinite(decoded) || decoded <= 0) return
        setProbedDurations(prev => {
          const stored = prev[clipId] ?? clip.duration ?? 0
          if (decoded <= stored + DIALOGUE_DURATION_METADATA_DELTA_SEC) return prev
          return { ...prev, [clipId]: decoded }
        })
      }
      audio.addEventListener('loadedmetadata', onMeta)
      cleaners.push(() => {
        audio.removeEventListener('loadedmetadata', onMeta)
        audio.removeAttribute('src')
        audio.load()
      })
    }
    return () => cleaners.forEach(fn => fn())
    // eslint-disable-next-line react-hooks/exhaustive-deps -- probe only when id:url set changes; clip list matches key
  }, [dialogueAudioProbeKey])

  useEffect(() => {
    const musicUrl = currentAudioUrls.music
    if (!musicUrl) return
    const audio = document.createElement('audio')
    audio.preload = 'metadata'
    audio.src = musicUrl
    const onMeta = () => {
      const decoded = audio.duration
      if (!Number.isFinite(decoded) || decoded <= 0) return
      setProbedDurations((prev) => {
        if (prev.music === decoded) return prev
        return { ...prev, music: decoded }
      })
    }
    audio.addEventListener('loadedmetadata', onMeta)
    return () => {
      audio.removeEventListener('loadedmetadata', onMeta)
      audio.removeAttribute('src')
      audio.load()
    }
  }, [currentAudioUrls.music])

  const musicFileDuration = useMemo(
    () =>
      probedDurations.music ??
      audioAssets.musicFileDuration ??
      DEFAULT_MUSIC_FILE_DURATION_SEC,
    [probedDurations.music, audioAssets.musicFileDuration]
  )

  useEffect(() => {
    if (!currentAudioUrls.dialogue?.length) return
    setDialogueClipConfigs(prev => {
      const next = { ...prev }
      let changed = false
      currentAudioUrls.dialogue.forEach((d, idx) => {
        const key = dialogueClipConfigKey(d, idx)
        for (const legacyKey of [`dialogue-${idx}`, `clip-${idx}`] as const) {
          if (legacyKey !== key && next[key] === undefined && next[legacyKey] !== undefined) {
            next[key] = next[legacyKey]
            delete next[legacyKey]
            changed = true
          }
        }
      })
      return changed ? next : prev
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- migrate when layout-derived dialogue list identity changes
  }, [currentAudioUrls.dialogue])
  
  // === Preview State ===
  const [isMuted, setIsMuted] = useState(false)
  
  // (Render State declared earlier to avoid TDZ — see above text overlay block)
  
  // === Render Mode State (Local vs Server) ===
  const selectedRenderMode: RenderMode = 'auto'
  const [activeRenderMode, setActiveRenderMode] = useState<ActiveRenderMode>('server')
  
  // === Derived Data ===

  // Rendered segments (includes both video and image assets)
  const renderedSegments = useMemo(() => {
    return filterMixerIncludedSegments(mixerBeatSegments).map((segment) =>
      presentSegmentForShotMethod(
        segment,
        productionTarget.language,
        shotMethodFor(segment.segmentId)
      )
    )
  }, [mixerBeatSegments, productionTarget.language, shotMethodFor])
  
  // Video-only segments for Video render mode (excludes image-only segments)
  const videoSegments = useMemo(
    () =>
      listIncludedBeatVideos(
        mixerBeatSegments.map((segment) =>
          presentSegmentForShotMethod(
            segment,
            productionTarget.language,
            shotMethodFor(segment.segmentId)
          )
        ),
        audioAssets.scoreScene
      ),
    [mixerBeatSegments, productionTarget.language, shotMethodFor, audioAssets.scoreScene]
  )

  const completeRenderableSegments = useMemo(() => {
    if (videoSegments.length > 0) return videoSegments
    return mixerBeatSegments.filter((s) => segmentHasMixerPlayableVideo(s))
  }, [videoSegments, mixerBeatSegments])

  const shotNumberBySegmentId = useMemo(() => {
    const map: Record<string, number> = {}
    mixerBeatRows.forEach((row, idx) => {
      if (row.segment) {
        map[row.segment.segmentId] = row.beatNumber ?? idx + 1
      }
    })
    return map
  }, [mixerBeatRows])

  useEffect(() => {
    if (completeRenderableSegments.length === 0) {
      setSelectedTrimSegmentId(null)
      return
    }
    if (
      !selectedTrimSegmentId ||
      !completeRenderableSegments.some((s) => s.segmentId === selectedTrimSegmentId)
    ) {
      setSelectedTrimSegmentId(completeRenderableSegments[0].segmentId)
    }
  }, [completeRenderableSegments, selectedTrimSegmentId])

  const canMixerStitchRender = videoSegments.length > 0

  const animaticPreviewSegments = useMemo(() => {
    return filterMixerIncludedSegments(
      segments
        .map((s) => {
          const url = animaticKeyframeUrl(s)
          if (!url) return null
          return { ...s, activeAssetUrl: url } as SceneSegment
        })
        .filter((s): s is SceneSegment => s != null)
    )
  }, [segments])

  const previewSegments = useMemo(() => {
    if (videoSegments.length > 0) return videoSegments
    return renderedSegments
  }, [videoSegments, renderedSegments])

  const videoSegmentProbeKey = useMemo(
    () =>
      previewSegments
        .filter((s) => !!s.activeAssetUrl)
        .map((s) => `${s.segmentId}:${s.activeAssetUrl}`)
        .join('|'),
    [previewSegments]
  )

  const previewPlaybackKind: 'video' | 'image-sequence' = 'video'

  // Probe decoded MP4 durations for any active video segments not already preloaded by
  // ScenePreviewPlayer's preloadSceneVideoClips manager. When previewPlaybackKind === 'video',
  // ScenePreviewPlayer preloads and measures durations directly to avoid duplicate network fetches.
  useEffect(() => {
    if (!videoSegmentProbeKey || previewPlaybackKind === 'video') return
    const cleaners: Array<() => void> = []
    for (const seg of previewSegments) {
      const url = seg.activeAssetUrl
      if (!url) continue
      const segId = seg.segmentId
      if (measuredSegmentDurations[segId] != null) continue
      const video = document.createElement('video')
      video.preload = 'metadata'
      video.muted = true
      video.playsInline = true
      video.src = url
      const onMeta = () => {
        const d = video.duration
        if (!Number.isFinite(d) || d <= 0) return
        setMeasuredSegmentDurations((prev) => {
          if (prev[segId] != null && Math.abs(prev[segId] - d) < 0.02) return prev
          return { ...prev, [segId]: d }
        })
      }
      video.addEventListener('loadedmetadata', onMeta)
      cleaners.push(() => {
        video.removeEventListener('loadedmetadata', onMeta)
        video.removeAttribute('src')
        video.load()
      })
    }
    return () => cleaners.forEach((fn) => fn())
    // eslint-disable-next-line react-hooks/exhaustive-deps -- probe when segmentId:url set changes
  }, [videoSegmentProbeKey, previewPlaybackKind])

  const mixerMusic = useMemo(
    () =>
      resolveMixerMusicClips({
        scene: audioAssets.scoreScene,
        segments: previewSegments,
        getPlaybackSegmentDuration,
        musicConfig: audioTracks.music,
        legacyMusicUrl: audioAssets.musicAudio,
        musicFileDuration:
          probedDurations.music ??
          audioAssets.musicFileDuration ??
          DEFAULT_MUSIC_FILE_DURATION_SEC,
        musicShotVolumes: Object.fromEntries(
          Object.entries(musicShotConfigs).map(([shotId, config]) => [shotId, config.volume])
        ),
      }),
    [
      audioAssets.scoreScene,
      audioAssets.musicAudio,
      audioAssets.musicFileDuration,
      previewSegments,
      getPlaybackSegmentDuration,
      audioTracks.music,
      probedDurations.music,
      musicShotConfigs,
    ]
  )

  const scoredMusicCues = useMemo(() => {
    const scene = audioAssets.scoreScene
    if (!scene) return []
    return parsePersistedMusicCues(scene.sceneMusicCues, getSceneBeats(scene)).filter(isMusicCueScored)
  }, [audioAssets.scoreScene])

  const scoreShotRows = useMemo((): ScoreShotRow[] => {
    if (!mixerMusic.usingScore) return []
    const scene = audioAssets.scoreScene
    const beats = scene ? getSceneBeats(scene) : []
    const allCues = scene ? parsePersistedMusicCues(scene.sceneMusicCues, beats) : []
    const beatIndexById = new Map(beats.map((beat, index) => [beat.beatId, index]))
    const beatById = new Map(beats.map((beat) => [beat.beatId, beat]))
    return previewSegments.flatMap((segment, index) => {
      const beatId = segment.beatId
      if (!beatId) return []
      const beatIndex = beatIndexById.get(beatId)
      const beat = beatById.get(beatId)
      const directCue =
        beatIndex == null ? undefined : resolveBeatMusicCue(allCues, beatIndex)
      const activeCue = resolveActiveBeatScoreCue(
        beat,
        beatIndex,
        allCues,
        scoredMusicCues
      )
      const fallbackCue =
        beatIndex == null
          ? undefined
          : resolveFallbackMusicCue(scoredMusicCues, beatIndex)
      const enabled = directCue
        ? isCuedBeatMusicEnabled(beat)
        : isBeatMusicEnabled(beat)
      const displayCue = activeCue ?? directCue ?? fallbackCue
      return [
        {
          beatId,
          number: index + 1,
          enabled: !!activeCue || (enabled && !!displayCue),
          covered: !!activeCue || (!!directCue && isMusicCueScored(directCue)),
          cueLabel: displayCue?.intent?.trim() || 'Score',
          volume: musicShotConfigs[beatId]?.volume ?? 1,
        },
      ]
    })
  }, [mixerMusic.usingScore, audioAssets.scoreScene, previewSegments, scoredMusicCues, musicShotConfigs])

  const mixerNarration = useMemo(
    () =>
      resolveMixerNarrationClips({
        scene: audioAssets.scoreScene,
        segments: previewSegments,
        language: selectedLanguage,
        getPlaybackSegmentDuration,
        narrationConfig: audioTracks.narration,
        narrationCueConfigs,
        probedDurations,
        legacyNarrationUrl: currentAudioUrls.narration,
        legacyNarrationDuration: currentAudioUrls.narrationDuration,
      }),
    [
      audioAssets.scoreScene,
      previewSegments,
      selectedLanguage,
      getPlaybackSegmentDuration,
      audioTracks.narration,
      narrationCueConfigs,
      probedDurations,
      currentAudioUrls.narration,
      currentAudioUrls.narrationDuration,
    ]
  )

  // Auto-enable Track A2 Narration once per scene/language when shot-aligned narration cues
  // with synthesized audio arrive and the user has not yet persisted explicit cue overrides.
  const autoEnabledNarrationKeysRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    const langKey = selectedLanguage.trim().toLowerCase() || 'en'
    const token = `${sceneId}:${langKey}`
    if (autoEnabledNarrationKeysRef.current.has(token)) return
    if (!mixerNarration.usingCues || !mixerNarration.hasAnyCueForLanguage) return
    autoEnabledNarrationKeysRef.current.add(token)
    const persistedByLang = migrateMixerSettingsByLanguage(productionData)
    const savedForLang = persistedByLang[langKey] ?? (langKey === 'en' ? productionData?.mixerSettings : undefined)
    const explicitlyConfiguredNarration =
      savedForLang?.narrationCueConfigs !== undefined &&
      Object.keys(savedForLang.narrationCueConfigs).length > 0
    if (!audioTracks.narration.enabled && !explicitlyConfiguredNarration) {
      setAudioTracks((prev) => ({
        ...prev,
        narration: {
          ...prev.narration,
          enabled: true,
        },
      }))
    }
  }, [
    sceneId,
    selectedLanguage,
    mixerNarration.usingCues,
    mixerNarration.hasAnyCueForLanguage,
    audioTracks.narration.enabled,
    productionData,
  ])

  const narrationAudioProbeKey = useMemo(
    () =>
      mixerNarration.clips
        .filter((c) => Boolean(c.url))
        .map((c) => `${c.id}:${c.url}`)
        .join('|'),
    [mixerNarration.clips]
  )

  useEffect(() => {
    if (!narrationAudioProbeKey) return
    const cleaners: Array<() => void> = []
    for (const clip of mixerNarration.clips) {
      if (!clip.url) continue
      const audio = document.createElement('audio')
      audio.preload = 'metadata'
      audio.src = clip.url
      const clipId = clip.id
      const storedDur = clip.duration
      const onMeta = () => {
        const decoded = audio.duration
        if (!Number.isFinite(decoded) || decoded <= 0) return
        setProbedDurations((prev) => {
          const prevVal = prev[clipId]
          if (prevVal != null && Math.abs(prevVal - decoded) < 0.05) return prev
          if (prevVal == null && Math.abs(storedDur - decoded) < 0.05) return prev
          return { ...prev, [clipId]: decoded }
        })
      }
      audio.addEventListener('loadedmetadata', onMeta)
      cleaners.push(() => {
        audio.removeEventListener('loadedmetadata', onMeta)
        audio.removeAttribute('src')
        audio.load()
      })
    }
    return () => cleaners.forEach((fn) => fn())
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by narrationAudioProbeKey
  }, [narrationAudioProbeKey])

  const playbackAudioUrls = useMemo(
    () => ({
      ...dialoguePlaybackAudioUrls,
      narrationClips: mixerNarration.clips,
      music: mixerMusic.clips[0]?.url ?? dialoguePlaybackAudioUrls.music,
      musicClips: mixerMusic.clips,
    }),
    [dialoguePlaybackAudioUrls, mixerNarration.clips, mixerMusic]
  )

  const nonEnglishBeatsMissingBackgroundStem = useMemo(() => {
    if (productionTarget.language === 'en') return 0
    return previewSegments.filter((seg) => {
      const isLocalizedRegen =
        shotMethodFor(seg.segmentId) === 'regenerate' &&
        !resolveLanguageClipPlayback(seg, productionTarget.language).usingMaster
      if (isLocalizedRegen) return false
      return !seg.stemSeparation?.backgroundStemUrl
    }).length
  }, [previewSegments, productionTarget.language, shotMethodFor])

  const handleExtractAllMissingStems = useCallback(async () => {
    if (productionTarget.language === 'en') return
    const missing = previewSegments.filter((seg) => {
      const isLocalizedRegen =
        shotMethodFor(seg.segmentId) === 'regenerate' &&
        !resolveLanguageClipPlayback(seg, productionTarget.language).usingMaster
      return !isLocalizedRegen && !seg.stemSeparation?.backgroundStemUrl
    })
    if (missing.length === 0) return
    setIsExtractingAllStems(true)
    try {
      toast.info(
        `Extracting audio & removing original dialogue for ${missing.length} shot${missing.length > 1 ? 's' : ''}…`
      )
      for (const seg of missing) {
        await handleExtractSegmentStem(seg)
      }
    } finally {
      setIsExtractingAllStems(false)
    }
  }, [productionTarget.language, previewSegments, shotMethodFor, handleExtractSegmentStem])

  // Playback timeline length (dialogue-aware segment durations, matches preview scrubber)
  const videoTotalDuration = useMemo(() => {
    return previewSegments.reduce((sum, seg) => sum + getPlaybackSegmentDuration(seg), 0)
  }, [previewSegments, getPlaybackSegmentDuration])
  
  // Calculate max audio duration across all enabled tracks
  const maxAudioDuration = useMemo(() => {
    let maxDuration = 0
    
    // Narration duration (shot-aligned cues or legacy stream)
    if (audioTracks.narration.enabled) {
      if (mixerNarration.clips.length > 0) {
        const narrEndTimes = mixerNarration.clips.map((c) => c.startTime + c.duration)
        maxDuration = Math.max(maxDuration, ...narrEndTimes)
      } else if (playbackAudioUrls.narration) {
        maxDuration = Math.max(
          maxDuration,
          audioTracks.narration.startOffset + (playbackAudioUrls.narrationDuration ?? 0)
        )
      }
    }
    
    // Dialogue duration - sum of all clips or last clip end time
    if (audioTracks.dialogue.enabled && playbackAudioUrls.dialogue.length > 0) {
      const dialogueEndTimes = playbackAudioUrls.dialogue.map((clip, idx) => {
        if (dialogueClipConfigs[dialogueClipConfigKey(clip, idx)]?.enabled === false) return 0
        const startTime = mixerDialogueStart(clip, idx, 3)
        const rate = dialogueClipConfigs[dialogueClipConfigKey(clip, idx)]?.playbackRate
        return startTime + dialogueClipWallDuration(clip.duration, rate)
      })
      maxDuration = Math.max(maxDuration, ...dialogueEndTimes)
    }
    
    // Music typically loops, so doesn't extend duration
    // SFX duration
    if (audioTracks.sfx.enabled && playbackAudioUrls.sfx.length > 0) {
      const sfxEndTimes = playbackAudioUrls.sfx.map(clip => {
        const startTime = clip.startTime ?? 0
        const duration = clip.duration ?? 2
        return startTime + duration
      })
      maxDuration = Math.max(maxDuration, ...sfxEndTimes)
    }
    
    return maxDuration
  }, [audioTracks, playbackAudioUrls, dialogueClipConfigs, mixerNarration.clips])
  
  // Total duration = max of video and audio (Elastic Timing)
  const totalDuration = useMemo(() => {
    return Math.max(videoTotalDuration, maxAudioDuration)
  }, [videoTotalDuration, maxAudioDuration])

  const narrationClipsForTimeline = useMemo(() => {
    if (!audioTracks.narration.enabled || mixerNarration.clips.length === 0) return []
    return mixerNarration.clips.map((c) => ({
      id: c.id,
      label: c.label,
      startTime: c.startTime,
      duration: c.duration,
      audioUrl: c.url,
      character: c.speakerLabel,
    }))
  }, [audioTracks.narration.enabled, mixerNarration.clips])

  const narrationClipForTimeline = useMemo(() => {
    if (
      !audioTracks.narration.enabled ||
      mixerNarration.clips.length > 0 ||
      !playbackAudioUrls.narration
    ) {
      return null
    }
    return {
      id: 'narration-main',
      label: 'Voiceover Narration',
      startTime: audioTracks.narration.startOffset || 0,
      duration: playbackAudioUrls.narrationDuration || Math.max(3, videoTotalDuration),
      audioUrl: playbackAudioUrls.narration,
    }
  }, [
    audioTracks.narration.enabled,
    audioTracks.narration.startOffset,
    mixerNarration.clips.length,
    playbackAudioUrls.narration,
    playbackAudioUrls.narrationDuration,
    videoTotalDuration,
  ])

  const videoPlaybackRatesForTimeline = useMemo(() => {
    const map: Record<string, number> = {}
    previewSegments.forEach((seg) => {
      map[seg.segmentId] = shotVideoRateFor(seg.segmentId)
    })
    return map
  }, [previewSegments, shotVideoRateFor])

  const preHoldDurationsForTimeline = useMemo(() => {
    const map: Record<string, number> = {}
    previewSegments.forEach((seg, idx) => {
      const lead = idx === 0 ? (sceneIntroTransition.leadInHoldSec ?? 0) : 0
      map[seg.segmentId] = shotPreHoldSecFor(seg.segmentId) + lead
    })
    return map
  }, [previewSegments, shotPreHoldSecFor, sceneIntroTransition.leadInHoldSec])

  const sfxClipsForTimeline = useMemo(() => {
    if (!audioTracks.sfx.enabled || !playbackAudioUrls.sfx?.length) return []
    return playbackAudioUrls.sfx.map((s, idx) => ({
      id: `sfx-${idx}`,
      label: s.description || `SFX #${idx + 1}`,
      startTime: s.startTime ?? 0,
      duration: s.duration ?? 2,
      audioUrl: s.audioUrl,
    }))
  }, [audioTracks.sfx.enabled, playbackAudioUrls.sfx])

  const musicClipsForTimeline = useMemo(() => {
    if (!audioTracks.music.enabled || !mixerMusic.clips.length) return []
    return mixerMusic.clips.map((c) => ({
      id: c.id,
      label: c.label || (mixerMusic.usingScore ? 'Score Cue' : 'Music'),
      startTime: c.startTime,
      duration: c.duration,
      fadeInSec: c.fadeInSec,
      fadeOutSec: c.fadeOutSec,
    }))
  }, [audioTracks.music.enabled, mixerMusic.clips, mixerMusic.usingScore])

  const shotStartTimesBySegmentId = useMemo(() => {
    const map: Record<string, number> = {}
    let acc = 0
    previewSegments.forEach((seg) => {
      map[seg.segmentId] = acc
      acc += getPlaybackSegmentDuration(seg)
    })
    return map
  }, [previewSegments, getPlaybackSegmentDuration])

  const activePlaybackSegmentId = useMemo(() => {
    if (previewSegments.length === 0) return null
    let acc = 0
    for (const seg of previewSegments) {
      const dur = getPlaybackSegmentDuration(seg)
      if (playbackTime >= acc && playbackTime < acc + dur) {
        return seg.segmentId
      }
      acc += dur
    }
    return previewSegments[previewSegments.length - 1]?.segmentId ?? null
  }, [previewSegments, playbackTime, getPlaybackSegmentDuration])

  const languageDurationDeltaPct = useMemo(() => {
    if (productionTarget.language === 'en' || videoTotalDuration <= 0) return 0
    const stretch = maxAudioDuration / videoTotalDuration
    if (!Number.isFinite(stretch) || stretch <= 1) return 0
    return Math.round((stretch - 1) * 100)
  }, [productionTarget.language, maxAudioDuration, videoTotalDuration])
  
  // Get language label
  const languageLabel = useMemo(() => {
    return SUPPORTED_LANGUAGES.find(l => l.code === selectedLanguage)?.name || selectedLanguage.toUpperCase()
  }, [selectedLanguage])
  
  // Derive sceneIdx from sceneIndex prop or sceneNumber (1-based → 0-based)
  const effectiveSceneIdx = sceneIndex ?? (sceneNumber - 1)

  const nextScene = scenes?.[effectiveSceneIdx + 1]
  const nextSceneFrameUrl = sceneOpeningFrameUrl(nextScene)
  const sceneEnd = useMemo(() => {
    const scriptResolved = resolveMixerSceneEnd(
      scenes?.[effectiveSceneIdx]?.transitionToNext,
      !!nextSceneFrameUrl
    )
    if (!sceneEndTransition) return scriptResolved
    if (sceneEndTransition.effect === 'dissolve' && !nextSceneFrameUrl) {
      return {
        effect: 'fade' as const,
        durationSec: sceneEndTransition.durationSec || 1.0,
        holdSec: sceneEndTransition.holdSec || 0,
      }
    }
    return {
      effect: sceneEndTransition.effect,
      durationSec: sceneEndTransition.effect === 'cut' ? 0 : (sceneEndTransition.durationSec || 1.0),
      holdSec: sceneEndTransition.holdSec || 0,
    }
  }, [scenes, effectiveSceneIdx, nextSceneFrameUrl, sceneEndTransition])
  const timelineDuration = totalDuration + sceneEnd.holdSec
  
  // === Language Audio Generation Handler ===
  // Generates dialogue audio for the current scene in a specific language
  const handleGenerateLanguageAudio = useCallback(async (language: string) => {
    if (!onGenerateSceneAudio) return
    
    setIsGeneratingLanguageAudio(true)
    const langName = SUPPORTED_LANGUAGES.find(l => l.code === language)?.name || language
    
    try {
      toast.info(`⚡ Translating & generating ${langName} audio...`, { duration: 4000 })
      
      // Generate dialogue audio for each line sequentially
      const dialogueLines = audioAssets.dialogue || []
      for (let i = 0; i < dialogueLines.length; i++) {
        const line = dialogueLines[i]
        const characterName = line.character || line.text?.split(':')?.[0]
        if (characterName) {
          await onGenerateSceneAudio(effectiveSceneIdx, 'dialogue', characterName, i, language)
        }
      }
      
      toast.success(`✅ ${langName} audio generated for Scene ${sceneNumber}`)
    } catch (err) {
      console.error('[SceneProductionMixer] Language audio generation error:', err)
      toast.error(`Failed to generate ${langName} audio: ${err instanceof Error ? err.message : 'Unknown error'}`)
    } finally {
      setIsGeneratingLanguageAudio(false)
    }
  }, [onGenerateSceneAudio, effectiveSceneIdx, audioAssets, sceneNumber])

  const handleRegenerateNarration = useCallback(async () => {
    if (!onGenerateSceneAudio || !audioAssets.narration) return
    setIsRegeneratingNarration(true)
    try {
      toast.info('Generating narration audio…', { duration: 3000 })
      await onGenerateSceneAudio(effectiveSceneIdx, 'narration', undefined, undefined, selectedLanguage)
      toast.success('Narration audio updated')
    } catch (err) {
      console.error('[SceneProductionMixer] Narration regeneration error:', err)
      toast.error(
        `Failed to generate narration: ${err instanceof Error ? err.message : 'Unknown error'}`
      )
    } finally {
      setIsRegeneratingNarration(false)
    }
  }, [
    onGenerateSceneAudio,
    effectiveSceneIdx,
    audioAssets.narration,
    selectedLanguage,
  ])
  
  // === Handlers ===
  
  const updateTrackConfig = useCallback((
    track: keyof MixerAudioTracks, 
    config: AudioTrackConfig
  ) => {
    setAudioTracks(prev => ({ ...prev, [track]: config }))
  }, [])
  
  // Render Scene Handler
  const handleRender = useCallback(async () => {
    const serverRenderSegments =
      productionTarget.streamType === 'video' ? videoSegments : renderedSegments

    if (serverRenderSegments.length === 0) {
      setRenderError('No rendered video segments available')
      return
    }
    
    setActiveRenderMode('server')
    setRenderError(null)
    setIsQueueingRender(true)
    
    try {
      // Build segment data (clean 2-way model: Dub Master vs Regenerated Localized Clip)
      const useStemDubbingPolicy = !isEnglish && preserveBackgroundStem
      let runningRenderStartSec = 0
      const segmentData = serverRenderSegments.map((seg, index) => {
        const audioConfig = segmentAudioConfigs[seg.segmentId] || { includeAudio: true, volume: 1.0, postSegmentPause: 0 }
        const hasBackgroundStem = !!seg.stemSeparation?.backgroundStemUrl
        const isLocalizedRegenClip =
          !isEnglish &&
          shotMethodFor(seg.segmentId) === 'regenerate' &&
          !resolveLanguageClipPlayback(seg, selectedLanguage).usingMaster
        const embedAudio = resolveSegmentEmbedAudioForRender(audioConfig, masterSegmentVolume, {
          useStemDubbingPolicy: useStemDubbingPolicy && !isLocalizedRegenClip,
          includeSpeechStem,
          hasBackgroundStem,
        })
        const sourceDur = resolveSegmentSourceDurationSec(
          seg,
          measuredSegmentDurations[seg.segmentId]
        )
        const trimWin = resolveVideoTrimWindow(seg, sourceDur)
        const videoRate = shotVideoRateFor(seg.segmentId)
        const videoWall = videoWallDurationSec(trimWin.playableSec, videoRate)
        const preSegmentHoldSec =
          shotPreHoldSecFor(seg.segmentId) +
          (index === 0 ? Math.max(0, sceneIntroTransition.leadInHoldSec ?? 0) : 0)
        const preHoldStyle = shotPreHoldStyleFor(seg.segmentId)
        const pauseDuration = Math.max(
          0,
          getPlaybackSegmentDuration(seg) - shotPreHoldSecFor(seg.segmentId) - videoWall
        )
        const segStartTime = runningRenderStartSec
        const segEndTime = segStartTime + preSegmentHoldSec + videoWall + pauseDuration
        runningRenderStartSec = segEndTime
        const previous = index > 0 ? serverRenderSegments[index - 1] : undefined
        const join = renderTransitionFromPreviousShot(
          previous,
          previous ? getPlaybackSegmentDuration(previous) : undefined
        )
        return {
          segmentId: seg.segmentId,
          sequenceIndex: seg.sequenceIndex,
          videoUrl: seg.activeAssetUrl!,
          assetType: (seg.assetType === 'image' ? 'image' : 'video') as 'video' | 'image',
          startTime: segStartTime,
          endTime: segEndTime,
          audioSource: embedAudio.audioSource,
          audioVolume: embedAudio.audioVolume,
          preSegmentHoldSec: preSegmentHoldSec > 0.01 ? preSegmentHoldSec : undefined,
          preHoldStyle,
          pauseDuration,
          holdStyle:
            audioConfig.holdStyle ||
            narrationElasticAdjustments[seg.segmentId]?.suggestedHoldStyle ||
            'freeze',
          audioLeadInSec: audioConfig.audioLeadInSec,
          audioTailOutSec: audioConfig.audioTailOutSec,
          watermarkCropPercent: seg.watermarkCropPercent,
          videoTrimInSec: trimWin.inSec > 0.001 ? trimWin.inSec : undefined,
          videoTrimOutSec: trimWin.isTrimmed ? trimWin.outSec : undefined,
          playbackRate: videoRate,
          ...join,
        }
      })
      let renderVideoTotalDuration = runningRenderStartSec
      
      // Build audio tracks payload
      const audioTracksPayload: Record<
        string,
        Array<{
          url: string
          startTime: number
          duration: number
          volume: number
          character?: string
          playbackRate?: number
          loop?: boolean
          fadeInSec?: number
          fadeOutSec?: number
          trimStart?: number
          warmBroadcastEq?: boolean
        }>
      > = {}

      const rawSpeechWindows: SpeechDuckWindow[] = []

      // Include active embedded video clip audio spans so Auto-Reduce ducks music under principal video clip audio
      for (const seg of segmentData) {
        const preHold = seg.preSegmentHoldSec || 0
        const clipAudioDur = Math.max(
          0,
          (seg.endTime - seg.startTime) - preHold - (seg.pauseDuration || 0)
        )
        if (seg.audioSource !== 'none' && (seg.audioVolume ?? 1) > 0 && clipAudioDur > 0) {
          rawSpeechWindows.push({
            startTime: Math.max(0, seg.startTime + preHold),
            endTime: Math.max(0, seg.startTime + preHold) + clipAudioDur,
          })
        }
      }
      
      if (audioTracks.narration.enabled) {
        if (mixerNarration.clips.length > 0) {
          const { narrationRenderClips, extraFinalHoldSec } =
            mixerNarrationClipsToRenderPayload(
              mixerNarration.clips,
              audioTracks.narration,
              renderVideoTotalDuration
            )
          if (narrationRenderClips.length > 0) {
            audioTracksPayload.narration = narrationRenderClips
            if (extraFinalHoldSec > 0 && segmentData.length > 0) {
              const lastSeg = segmentData[segmentData.length - 1]
              lastSeg.pauseDuration = (lastSeg.pauseDuration || 0) + extraFinalHoldSec
              lastSeg.endTime += extraFinalHoldSec
              renderVideoTotalDuration += extraFinalHoldSec
            }
          }
        } else if (playbackAudioUrls.narration) {
          const narrStart = audioTracks.narration.startOffset
          const narrDur = playbackAudioUrls.narrationDuration || renderVideoTotalDuration || totalDuration
          audioTracksPayload.narration = [{
            url: playbackAudioUrls.narration,
            startTime: narrStart,
            duration: narrDur,
            volume: audioTracks.narration.volume,
            warmBroadcastEq: audioTracks.narration.warmBroadcastEq !== false,
          }]
        }
      }
      
      if (audioTracks.dialogue.enabled && playbackAudioUrls.dialogue.length > 0) {
        audioTracksPayload.dialogue = playbackAudioUrls.dialogue
          .filter(d => d?.audioUrl)
          .map((d, i) => ({ d, i }))
          .filter(({ d, i }) => dialogueClipConfigs[dialogueClipConfigKey(d, i)]?.enabled !== false)
          .map(({ d, i }) => {
            const key = dialogueClipConfigKey(d, i)
            const startTime = audioTracks.dialogue.startOffset + mixerDialogueStart(d, i, 2)
            const duration = (d as { duration?: number }).duration || 3
            const playbackRate = clampDialoguePlaybackRate(dialogueClipConfigs[key]?.playbackRate)
            const wallDur = dialogueClipWallDuration(duration, playbackRate)
            rawSpeechWindows.push({
              startTime: Math.max(0, startTime - 0.1),
              endTime: Math.max(0, startTime) + wallDur + 0.15,
            })
            return {
              url: d.audioUrl!,
              startTime,
              duration,
              volume: (dialogueClipConfigs[key]?.volume ?? 1) * audioTracks.dialogue.volume,
              character: (d as { character?: string }).character,
              playbackRate,
            }
          })
      }

      const speechWindows = buildCombinedSpeechDuckWindows({
        dialogueWindows: rawSpeechWindows,
        narrationClips: audioTracksPayload.narration,
        narrationEnabled: audioTracks.narration.enabled,
      })
      
      if (audioTracks.music.enabled && (playbackAudioUrls.musicClips?.length ?? 0) > 0) {
        audioTracksPayload.music = mixerMusicClipsToRenderPayload(
          playbackAudioUrls.musicClips!,
          audioTracks.music,
          speechWindows,
          renderVideoTotalDuration
        )
      }
      
      if (audioTracks.sfx.enabled && playbackAudioUrls.sfx.length > 0) {
        audioTracksPayload.sfx = playbackAudioUrls.sfx.filter(s => s?.audioUrl).map(s => {
          const startTime = audioTracks.sfx.startOffset + (s.startTime ?? 0)
          const duration = s.duration || 5
          const duckMult = audioTracks.sfx.autoDuck
            ? computeSpeechDuckMultiplier(startTime, duration, speechWindows)
            : 1
          return {
            url: s.audioUrl!,
            startTime,
            duration,
            volume: Math.max(0, Math.min(1, audioTracks.sfx.volume * duckMult)),
          }
        })
      }

      if (useStemDubbingPolicy) {
        const stemClips = serverRenderSegments
          .filter((seg) => {
            const audioConfig = segmentAudioConfigs[seg.segmentId]
            const isLocalizedRegenClip =
              !isEnglish &&
              shotMethodFor(seg.segmentId) === 'regenerate' &&
              !resolveLanguageClipPlayback(seg, selectedLanguage).usingMaster
            return (
              !isLocalizedRegenClip &&
              isBeatEmbedAudioIncluded(audioConfig) &&
              !!seg.stemSeparation?.backgroundStemUrl
            )
          })
          .map((seg) => {
            const audioConfig = segmentAudioConfigs[seg.segmentId]
            const sourceDur = resolveSegmentSourceDurationSec(
              seg,
              measuredSegmentDurations[seg.segmentId]
            )
            const trimWin = resolveVideoTrimWindow(seg, sourceDur)
            const videoRate = shotVideoRateFor(seg.segmentId)
            const videoWall = videoWallDurationSec(trimWin.playableSec, videoRate)
            const preHold = shotPreHoldSecFor(seg.segmentId)
            const startTime =
              (shotStartTimesBySegmentId[seg.segmentId] ?? seg.startTime ?? 0) + preHold
            return {
              url: seg.stemSeparation!.backgroundStemUrl!,
              startTime,
              duration: Math.max(0.5, videoWall),
              trimStart: trimWin.inSec > 0.001 ? trimWin.inSec : undefined,
              volume: (audioConfig?.volume ?? 1.0) * masterSegmentVolume,
              playbackRate: videoRate !== 1 ? videoRate : undefined,
            }
          })
        if (stemClips.length > 0) {
          audioTracksPayload.sfx = [...(audioTracksPayload.sfx || []), ...stemClips]
        }
      }
      
      const response = await fetch(`/api/scene/${sceneId}/render`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          sceneId,
          sceneNumber,
          languageLabel,
          streamType: productionTarget.streamType === 'animatic' ? 'animatic' : 'video',
          resolution,
          encodeQuality,
          audioConfig: {
            includeNarration: audioTracks.narration.enabled,
            includeDialogue: audioTracks.dialogue.enabled,
            includeMusic: audioTracks.music.enabled,
            includeSfx: audioTracks.sfx.enabled || (audioTracksPayload.sfx?.length ?? 0) > 0,
            includeSegmentAudio: anySegmentEmbedAudioIncluded(
              serverRenderSegments,
              segmentAudioConfigs,
              masterSegmentVolume,
              useStemDubbingPolicy,
              includeSpeechStem
            ),
            language: selectedLanguage,
            narrationVolume: audioTracks.narration.volume,
            dialogueVolume: audioTracks.dialogue.volume,
            musicVolume: audioTracks.music.volume,
            sfxVolume: audioTracks.sfx.volume,
            segmentAudioVolume: 1,
            autoDuckMusic: !!audioTracks.music.autoDuck,
            autoDuckSfx: !!audioTracks.sfx.autoDuck,
            loudnessTarget,
          },
          segments: segmentData,
          audioTracks: audioTracksPayload,
          // Include text overlays for FFmpeg drawtext burning
          textOverlays: displayOverlays.map(overlay => ({
            id: overlay.id,
            text: overlay.text,
            subtext: overlay.subtext,
            position: overlay.position,
            style: {
              fontFamily: overlay.style.fontFamily,
              fontSize: overlay.style.fontSize,
              fontWeight: overlay.style.fontWeight,
              color: overlay.style.color,
              backgroundColor: overlay.style.backgroundColor,
              backgroundOpacity: overlay.style.backgroundOpacity,
              textShadow: overlay.style.textShadow,
            },
            timing: overlay.timing,
          })),
          // Include scene intro & end transitions and watermark config for FFmpeg burning
          sceneIntroTransition:
            sceneIntroTransition.effect === 'fade_in' && sceneIntroTransition.durationSec > 0
              ? {
                  effect: sceneIntroTransition.effect,
                  durationSec: sceneIntroTransition.durationSec,
                  leadInHoldSec: sceneIntroTransition.leadInHoldSec,
                }
              : undefined,
          sceneEndTransition:
            sceneEnd.effect === 'cut'
              ? undefined
              : {
                  effect: sceneEnd.effect,
                  durationSec: sceneEnd.durationSec,
                  holdSec: sceneEnd.holdSec,
                  nextFrameUrl:
                    sceneEnd.effect === 'dissolve' ? nextSceneFrameUrl ?? undefined : undefined,
                },
          watermark: displayWatermarkConfig.enabled ? {
            type: displayWatermarkConfig.type,
            text: displayWatermarkConfig.text,
            imageUrl: displayWatermarkConfig.imageUrl,
            anchor: displayWatermarkConfig.anchor,
            padding: displayWatermarkConfig.padding,
            textStyle: displayWatermarkConfig.textStyle,
            imageStyle: displayWatermarkConfig.imageStyle,
          } : null,
        }),
      })
      
      if (response.status === 409) {
        toast.info('A scene render is already running', {
          description: "We'll notify you when it finishes.",
        })
        return
      }

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || `Render failed: ${response.status}`)
      }
      
      const result = await response.json()
      if (!result.generationJobId) {
        throw new Error(result.error || 'Scene render did not start a background job')
      }

      onSceneRenderQueued?.({
        generationJobId: result.generationJobId,
        sceneId,
        sceneNumber,
        language: selectedLanguage,
        languageLabel,
        streamType: productionTarget.streamType === 'animatic' ? 'animatic' : 'video',
        durationSeconds: totalDuration,
        mode: 'cloud',
      })
      
    } catch (err) {
      console.error('[SceneProductionMixer] Render error:', err)
      setRenderError(err instanceof Error ? err.message : 'Unknown error')
      setRenderStatus('error')
    } finally {
      setIsQueueingRender(false)
    }
  }, [
    renderedSegments, videoSegments, productionTarget.streamType, segmentAudioConfigs, audioTracks, playbackAudioUrls,
    dialogueClipConfigs,
    totalDuration, sceneId, projectId, sceneNumber, resolution, encodeQuality, selectedLanguage, languageLabel,
    textOverlays, displayOverlays, masterSegmentVolume, watermarkConfig, displayWatermarkConfig,
    preserveBackgroundStem, includeSpeechStem, klingLipsyncEnabled, resolvedDialogueClips,
    shotMethodFor, shotVideoRateFor, shotPreHoldSecFor, shotPreHoldStyleFor,
    narrationElasticAdjustments, mixerNarration.clips, sceneIntroTransition,
    measuredSegmentDurations, getPlaybackSegmentDuration,
    onSceneRenderQueued, sceneEnd, nextSceneFrameUrl, loudnessTarget,
    isEnglish, shotStartTimesBySegmentId, timelineDuration,
  ])

  /**
   * Forces a direct download of the last rendered video file.
   * This bypasses the browser's default behavior of playing the video in a new tab.
   */
  const handleDownload = useCallback(async (e: React.MouseEvent) => {
    e.preventDefault()
    if (!lastRenderedUrl) return
    const extension = activeRenderMode === 'local' || activeRenderMode === 'headless' ? 'webm' : 'mp4'
    const filename = `scene-${sceneNumber}-${selectedLanguage}-${Date.now()}.${extension}`
    await forceDownload(lastRenderedUrl, filename)
  }, [lastRenderedUrl, activeRenderMode, sceneNumber, selectedLanguage])
  
  // === Headless Render Handler (GCP Cloud Run) ===
  const handleHeadlessRender = useCallback(async () => {
    if (videoSegments.length === 0) {
      setRenderError('No video segments available for headless rendering')
      return
    }
    
    setActiveRenderMode('headless')
    setRenderError(null)
    setIsQueueingRender(true)
    
    try {
      // Build segments for headless render
      const segmentsForHeadless = videoSegments.map(seg => {
        const audioConfig = segmentAudioConfigs[seg.segmentId] || { includeAudio: true, volume: 1.0 }
        const hasBackgroundStem = !!seg.stemSeparation?.backgroundStemUrl
        const isLocalizedRegenClip =
          !isEnglish &&
          shotMethodFor(seg.segmentId) === 'regenerate' &&
          !resolveLanguageClipPlayback(seg, selectedLanguage).usingMaster
        const useStemDubbingPolicy =
          productionTarget.language !== 'en' && preserveBackgroundStem && !isLocalizedRegenClip
        const embedAudio = resolveSegmentEmbedAudioForRender(audioConfig, masterSegmentVolume, {
          useStemDubbingPolicy,
          includeSpeechStem,
          hasBackgroundStem,
        })
        const sourceDur = resolveSegmentSourceDurationSec(
          seg,
          measuredSegmentDurations[seg.segmentId]
        )
        const trimWin = resolveVideoTrimWindow(seg, sourceDur)
        return {
          segmentId: seg.segmentId,
          assetUrl: seg.activeAssetUrl!,
          assetType: (seg.assetType || 'video') as 'video' | 'image',
          startTime: seg.startTime,
          duration: getPlaybackSegmentDuration(seg),
          volume: embedAudio.audioVolume,
          includeVideoAudio: embedAudio.includeVideoAudio,
          watermarkCropPercent: seg.watermarkCropPercent,
          videoTrimInSec: trimWin.inSec > 0.001 ? trimWin.inSec : undefined,
          videoTrimOutSec: trimWin.isTrimmed ? trimWin.outSec : undefined,
          playbackRate: shotVideoRateFor(seg.segmentId),
        }
      })
      
      // Build audio clips
      const audioClips: Array<{
        url: string
        startTime: number
        duration: number
        volume: number
        type: 'narration' | 'dialogue' | 'music' | 'sfx'
        playbackRate?: number
        loop?: boolean
        fadeInSec?: number
        fadeOutSec?: number
      }> = []
      
      const headlessVideoTotalDuration = segmentsForHeadless.reduce((sum, s) => sum + (s.duration || 0), 0)
      const headlessSpeechWindows: SpeechDuckWindow[] = []
      let headlessRunningStart = 0
      for (const seg of segmentsForHeadless) {
        const segDur = seg.duration || 0
        if (seg.includeVideoAudio && (seg.volume ?? 1) > 0 && segDur > 0) {
          headlessSpeechWindows.push({
            startTime: headlessRunningStart,
            endTime: headlessRunningStart + segDur,
          })
        }
        headlessRunningStart += segDur
      }

      if (audioTracks.narration.enabled) {
        if (mixerNarration.clips.length > 0) {
          const { narrationRenderClips } = mixerNarrationClipsToRenderPayload(
            mixerNarration.clips,
            audioTracks.narration,
            headlessVideoTotalDuration
          )
          narrationRenderClips.forEach((nc) => {
            headlessSpeechWindows.push({
              startTime: Math.max(0, nc.startTime - 0.1),
              endTime: Math.max(0, nc.startTime) + nc.duration + 0.15,
            })
            audioClips.push({
              url: nc.url,
              startTime: nc.startTime,
              duration: nc.duration,
              volume: nc.volume,
              type: 'narration',
              fadeInSec: nc.fadeInSec,
              fadeOutSec: nc.fadeOutSec,
            })
          })
        } else if (playbackAudioUrls.narration) {
          const narrStart = audioTracks.narration.startOffset
          const narrDur =
            playbackAudioUrls.narrationDuration ||
            Math.max(0, totalDuration - audioTracks.narration.startOffset)
          if (narrDur > 0) {
            headlessSpeechWindows.push({
              startTime: Math.max(0, narrStart),
              endTime: Math.max(0, narrStart) + narrDur,
            })
          }
          audioClips.push({
            url: playbackAudioUrls.narration,
            startTime: narrStart,
            duration: narrDur,
            volume: audioTracks.narration.volume,
            type: 'narration',
          })
        }
      }
      
      if (audioTracks.dialogue.enabled && playbackAudioUrls.dialogue.length > 0) {
        playbackAudioUrls.dialogue.forEach((clip, idx) => {
          if (!clip.audioUrl) return
          const clipConfig = dialogueClipConfigs[dialogueClipConfigKey(clip, idx)]
          if (clipConfig?.enabled === false) return
          const startTime = audioTracks.dialogue.startOffset + mixerDialogueStart(clip, idx, 2)
          const pr = clampDialoguePlaybackRate(clipConfig?.playbackRate)
          const duration = clip.duration || Math.max(0, totalDuration - startTime)
          const wallDur = dialogueClipWallDuration(duration, pr)
          headlessSpeechWindows.push({
            startTime: Math.max(0, startTime - 0.1),
            endTime: Math.max(0, startTime) + wallDur + 0.15,
          })
          audioClips.push({
            url: clip.audioUrl,
            startTime,
            duration,
            volume: (clipConfig?.volume ?? 1.0) * audioTracks.dialogue.volume,
            type: 'dialogue',
            playbackRate: pr,
          })
        })
      }
      
      if (audioTracks.music.enabled && (playbackAudioUrls.musicClips?.length ?? 0) > 0) {
        mixerMusicClipsToRenderPayload(
          playbackAudioUrls.musicClips!,
          audioTracks.music,
          headlessSpeechWindows,
          headlessVideoTotalDuration
        ).forEach((clip) => {
          audioClips.push({
            ...clip,
            type: 'music',
          })
        })
      }
      
      if (audioTracks.sfx.enabled && playbackAudioUrls.sfx.length > 0) {
        playbackAudioUrls.sfx.forEach(s => {
          if (!s.audioUrl) return
          const startTime = audioTracks.sfx.startOffset + (s.startTime ?? 0)
          const duration = s.duration || Math.max(0, totalDuration - startTime)
          const duckMult = audioTracks.sfx.autoDuck
            ? computeSpeechDuckMultiplier(startTime, duration, headlessSpeechWindows)
            : 1
          audioClips.push({
            url: s.audioUrl,
            startTime,
            duration,
            volume: Math.max(0, Math.min(1, audioTracks.sfx.volume * duckMult)),
            type: 'sfx',
          })
        })
      }
      
      console.log('[HeadlessRender] Starting Pro Cloud render:', {
        segments: segmentsForHeadless.length,
        audioClips: audioClips.length,
        duration: totalDuration,
        resolution,
        hasWatermark: watermarkConfig.enabled,
      })
      
      const headlessResolution =
        resolution === '4K' ? '4k' : (resolution.toLowerCase() as '720p' | '1080p')

      const headlessWatermark =
        watermarkConfig.enabled
          ? {
              type: watermarkConfig.type,
              text: watermarkConfig.text,
              imageUrl: watermarkConfig.imageUrl || undefined,
              anchor: watermarkConfig.anchor,
              padding: watermarkConfig.padding,
              textStyle: {
                fontFamily: watermarkConfig.textStyle.fontFamily,
                fontSize: watermarkConfig.textStyle.fontSize,
                fontWeight: watermarkConfig.textStyle.fontWeight,
                color: watermarkConfig.textStyle.color,
                opacity: watermarkConfig.textStyle.opacity,
                textShadow: watermarkConfig.textStyle.textShadow,
              },
              imageStyle: {
                width: watermarkConfig.imageStyle.width,
                opacity: watermarkConfig.imageStyle.opacity,
              },
            }
          : undefined

      // Call headless render API
      const response = await fetch('/api/render/headless', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          segments: segmentsForHeadless,
          audioClips,
          textOverlays: textOverlays.map((overlay) => ({
            id: overlay.id,
            text: overlay.text,
            subtext: overlay.subtext,
            position: {
              x: overlay.position.x,
              y: overlay.position.y,
              anchor: overlay.position.anchor,
            },
            style: {
              fontFamily: overlay.style.fontFamily,
              fontSize: overlay.style.fontSize,
              fontWeight: overlay.style.fontWeight,
              color: overlay.style.color,
              backgroundColor: overlay.style.backgroundColor,
              backgroundOpacity: overlay.style.backgroundOpacity,
              textShadow: overlay.style.textShadow,
            },
            timing: {
              startTime: overlay.timing.startTime,
              duration: overlay.timing.duration,
              fadeInMs: overlay.timing.fadeInMs,
              fadeOutMs: overlay.timing.fadeOutMs,
            },
          })),
          resolution: headlessResolution,
          fps: 30,
          totalDuration,
          projectId,
          sceneId,
          sceneNumber,
          language: selectedLanguage,
          languageLabel,
          streamType: productionTarget.streamType === 'animatic' ? 'animatic' : 'video',
          ...(headlessWatermark ? { watermark: headlessWatermark } : {}),
        }),
      })
      
      if (response.status === 409) {
        toast.info('A scene render is already running', {
          description: "We'll notify you when it finishes.",
        })
        return
      }

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || `Headless render failed: ${response.status}`)
      }
      
      const result = await response.json()
      if (!result.generationJobId) {
        throw new Error(result.error || 'Headless render did not start a background job')
      }

      onSceneRenderQueued?.({
        generationJobId: result.generationJobId,
        sceneId,
        sceneNumber,
        language: selectedLanguage,
        languageLabel,
        streamType: productionTarget.streamType === 'animatic' ? 'animatic' : 'video',
        durationSeconds: totalDuration,
        mode: 'headless',
      })
      
    } catch (err) {
      console.error('[SceneProductionMixer] Headless render error:', err)
      setRenderError(err instanceof Error ? err.message : 'Headless rendering failed')
      setRenderStatus('error')
    } finally {
      setIsQueueingRender(false)
    }
  }, [
    videoSegments, segmentAudioConfigs, audioTracks, playbackAudioUrls,
    totalDuration, resolution, textOverlays, masterSegmentVolume,
    dialogueClipConfigs, watermarkConfig,
    preserveBackgroundStem, includeSpeechStem, productionTarget.language,
    productionTarget.streamType,
    measuredSegmentDurations, getPlaybackSegmentDuration,
    shotVideoRateFor, isEnglish, shotMethodFor, mixerNarration.clips,
    projectId, sceneId, sceneNumber, selectedLanguage, languageLabel, onSceneRenderQueued,
  ])
  
  // Mixer Render always queues the cloud MP4. The browser WebM encoder is not
  // a fallback: it freezes the studio and can stretch beat 1 across the timeline.
  const handleSmartRender = useCallback(async () => {
    setActiveRenderMode('server')
    await handleRender()
  }, [handleRender])
  
  // === Render ===
  
  const isRendering = renderStatus === 'preparing' || renderStatus === 'rendering'
  const hasRenderablePreview = previewSegments.length > 0
  const allBeatsExcluded =
    completeRenderableSegments.length > 0 && previewSegments.length === 0

  return (
    <div className="bg-slate-950 rounded-xl border border-slate-700/60 shadow-2xl overflow-hidden">
      {/* Scene Mixer Header */}
      <div className="px-4 py-2.5 bg-slate-900/95 border-b border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center">
            <Film className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="!text-sm sm:!text-base !leading-normal !mb-0 font-semibold tracking-tight text-slate-100">
                Scene Mixer &amp; Video Stitcher
              </h3>
              <span className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[9px] font-mono uppercase tracking-wider text-slate-300">
                SCENE {sceneNumber} • {previewSegments.length} {previewSegments.length === 1 ? 'SHOT' : 'SHOTS'} • {formatTimeWithMs(timelineDuration)}
              </span>
            </div>
            <p
              className="text-xs text-slate-400"
              title="Non-linear scene finishing console: H.264 MP4 / AAC master export with EBU R128 loudness normalization"
            >
              Trim shots, switch takes, choose transitions, balance audio tracks, and export MP4 video.
            </p>
          </div>
        </div>
        
        <div className="flex items-center gap-2.5 sm:gap-3 w-full sm:w-auto justify-end">
          {/* Theater Mode Toggle */}
          {hasRenderablePreview && (
            <button
              onClick={() => setTheaterMode(prev => !prev)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all border ${
                theaterMode
                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                  : 'bg-zinc-950/80 border-zinc-800 text-zinc-400 hover:text-zinc-100 hover:border-zinc-700'
              }`}
              title={theaterMode ? 'Exit Theater Mode' : 'Theater Mode — expand monitor + sequence timeline to full width'}
            >
              {theaterMode ? <PanelRightOpen className="w-3.5 h-3.5" /> : <PanelRightClose className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isGeneratingLanguageAudio ? 'Generating...' : theaterMode ? 'Show Inspector' : 'Wide Workspace'}</span>
            </button>
          )}
          <ProductionTargetSelector
            productionTarget={productionTarget}
            onProductionTargetChange={onProductionTargetChange}
            videoGenerationAvailable={videoGenerationAvailable}
            availableLanguages={availableLanguages}
            disabled={isRendering}
          />
        </div>
      </div>

      {/* Technical Timing & Stream Status Bar */}
      <div className="px-4 py-1.5 border-b border-zinc-800/80 bg-zinc-950/90 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-medium text-cyan-200">
            Timing baseline: English — other languages follow this timeline
          </span>
          {productionTarget.language !== 'en' && (
            <span className="text-zinc-400 text-[11px]">
              {languageLabel}
              {languageDurationDeltaPct > 0
                ? ` +${languageDurationDeltaPct}% longer vs baseline — holds extended automatically`
                : ' — aligned to baseline timing'}
            </span>
          )}
        </div>
        <div className="hidden sm:flex items-center gap-3 text-[10px] font-mono text-zinc-500">
          <span title="Total stitched video shot duration">VIDEO {formatTimeWithMs(videoTotalDuration)}</span>
          <span>•</span>
          <span title="Total audio track duration">AUDIO {formatTimeWithMs(maxAudioDuration)}</span>
          <span>•</span>
          <span className="text-zinc-300" title="Combined scene runtime">TOTAL {formatTimeWithMs(timelineDuration)}</span>
        </div>
      </div>
      
      {/* Main Content */}
      <div className="p-3 sm:p-4 space-y-3">
        {flowDirectorMixerSuggestions.length > 0 && (() => {
          const unappliedSuggestions = flowDirectorMixerSuggestions.filter(
            (s) => !s.recommendation.applied
          )
          const selectedToApply = flowDirectorMixerSuggestions
            .filter((s) => fdSelectedRecIds.has(s.recommendation.id))
            .map((s) => s.recommendation)
          return (
            <div
              data-testid="mixer-flowdirector-auto-edits"
              className="rounded-lg border border-emerald-500/35 bg-emerald-950/20 overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-emerald-950/35 border-b border-emerald-500/20">
                <button
                  type="button"
                  onClick={() => setFdMixerPanelExpanded((prev) => !prev)}
                  className="flex items-center gap-2 text-left min-w-0"
                >
                  <Scissors className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span className="text-xs font-semibold text-emerald-100">
                    FlowDirector Auto-Edits ({flowDirectorMixerSuggestions.length})
                  </span>
                  <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-200">
                    0 cr · Non-destructive
                  </span>
                  {unappliedSuggestions.length > 0 ? (
                    <span className="text-[11px] text-emerald-200/80 hidden sm:inline">
                      {unappliedSuggestions.length} ready — fix clip tails/timing here instead of regenerating
                    </span>
                  ) : (
                    <span className="text-[11px] text-emerald-300/80 hidden sm:inline">
                      All suggestions applied
                    </span>
                  )}
                  {fdMixerPanelExpanded ? (
                    <ChevronUp className="h-3.5 w-3.5 text-emerald-300/70" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-emerald-300/70" />
                  )}
                </button>
                <div className="flex items-center gap-2">
                  {selectedToApply.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isRendering}
                      onClick={() => handleApplyFlowDirectorMixerEdits(selectedToApply)}
                      className="h-7 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] px-2.5 gap-1"
                    >
                      <Scissors className="h-3 w-3" />
                      Apply Selected ({selectedToApply.length} · 0 cr)
                    </Button>
                  )}
                </div>
              </div>

              {fdMixerPanelExpanded && (
                <div className="divide-y divide-emerald-500/15">
                  {flowDirectorMixerSuggestions.map(({ recommendation: rec }) => {
                    const matchedSeg = resolveSegmentForRecommendation(
                      segments,
                      audioAssets.scoreScene,
                      rec
                    )
                    const entries = formatMixerPatchSummaryEntries(rec.mixerPatch, {
                      segment: matchedSeg ?? undefined,
                      measuredDurationSec: matchedSeg
                        ? measuredSegmentDurations[matchedSeg.segmentId]
                        : undefined,
                    })
                    const isChecked = fdSelectedRecIds.has(rec.id)
                    const hasUndo = Boolean(fdMixerSnapshots[rec.id])
                    const shotLabel =
                      rec.shotNumber ??
                      (matchedSeg ? matchedSeg.sequenceIndex + 1 : undefined)

                    return (
                      <div
                        key={rec.id}
                        className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2 text-xs"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <Checkbox
                            checked={isChecked}
                            disabled={isRendering || !matchedSeg}
                            onCheckedChange={(checked) => {
                              setFdSelectedRecIds((prev) => {
                                const next = new Set(prev)
                                if (checked === true) next.add(rec.id)
                                else next.delete(rec.id)
                                return next
                              })
                            }}
                            aria-label={`Select Mixer auto-edit ${rec.title}`}
                            className="mt-0.5"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {shotLabel !== undefined && (
                                <span className="rounded border border-cyan-500/40 bg-cyan-950/50 px-1.5 py-0.5 text-[10px] font-medium text-cyan-200">
                                  Shot #{shotLabel}
                                </span>
                              )}
                              <span className="font-medium text-slate-100 truncate">
                                {rec.title}
                              </span>
                              {rec.applied && (
                                <span className="inline-flex items-center gap-1 rounded border border-emerald-500/50 bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-medium text-emerald-200">
                                  <CheckCircle2 className="h-2.5 w-2.5" />
                                  Applied
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {entries.map((entry) => (
                                <span
                                  key={`${entry.label}-${entry.value}`}
                                  className="rounded border border-emerald-500/35 bg-slate-950/70 px-1.5 py-0.5 text-[10px] text-emerald-100"
                                >
                                  <span className="text-emerald-300/80">{entry.label}: </span>
                                  {entry.value}
                                </span>
                              ))}
                              {rec.description && (
                                <span className="text-[11px] text-slate-400 truncate max-w-xl">
                                  {rec.description}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {matchedSeg && (
                            <button
                              type="button"
                              onClick={() => handlePreviewTrimBeat(matchedSeg.segmentId)}
                              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-200 hover:bg-slate-800"
                              title="Focus this shot in the Mixer preview monitor"
                            >
                              <Eye className="h-3 w-3 text-cyan-400" />
                              Preview
                            </button>
                          )}
                          {hasUndo && (
                            <button
                              type="button"
                              onClick={() => handleUndoFlowDirectorMixerEdit(rec)}
                              className="inline-flex items-center gap-1 rounded border border-amber-500/45 bg-amber-950/50 px-2 py-1 text-[10px] font-medium text-amber-200 hover:bg-amber-900/60"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Undo
                            </button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            disabled={isRendering || !matchedSeg}
                            onClick={() => handleApplyFlowDirectorMixerEdits([rec])}
                            className="h-7 bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] px-2.5 gap-1"
                          >
                            <Scissors className="h-3 w-3" />
                            {rec.applied ? 'Re-Apply' : 'Apply'}
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })()}
        {hasRenderablePreview ? (
          <div className={`grid items-start gap-3.5 sm:gap-4 transition-all duration-300 ${
            theaterMode 
              ? 'grid-cols-1' 
              : 'grid-cols-1 lg:grid-cols-[1fr,460px] xl:grid-cols-[1fr,500px]'
          }`}>
            {/* Left Column: Video Preview + Shot Stitch Strip + Sequence Timeline */}
            <div className="space-y-3 min-w-0">
              <ScenePreviewPlayer
                segments={previewSegments}
                playbackKind={previewPlaybackKind}
                audioTracks={audioTracks}
                currentAudioUrls={playbackAudioUrls}
                dialogueClipConfigs={dialogueClipConfigs}
                totalDuration={timelineDuration}
                sceneIntro={sceneIntroTransition}
                sceneEnd={sceneEnd}
                nextSceneFrameUrl={sceneEnd.effect === 'dissolve' ? nextSceneFrameUrl : null}
                isMuted={isMuted}
                onToggleMute={() => setIsMuted(prev => !prev)}
                segmentAudioConfigs={segmentAudioConfigs}
                masterSegmentVolume={masterSegmentVolume}
                getPlaybackSegmentDuration={getPlaybackSegmentDuration}
                getVideoPlaybackRate={shotVideoRateFor}
                getPreSegmentHoldSec={shotPreHoldSecFor}
                getPreHoldStyle={shotPreHoldStyleFor}
                getSegmentDuration={getSegmentDuration}
                measuredSegmentDurations={measuredSegmentDurations}
                onMeasuredDurationsChange={setMeasuredSegmentDurations}
                onPlaybackTimeChange={handlePlaybackTimeChange}
                externalSeekRequest={externalSeekRequest}
                loudnessTarget={loudnessTarget}
                useStemDubbingPolicy={!isEnglish && preserveBackgroundStem}
                includeSpeechStem={includeSpeechStem}
                textOverlays={displayOverlays}
                watermarkConfig={displayWatermarkConfig}
                onEditOverlay={(overlay) => {
                  const source = textOverlays.find((o) => o.id === overlay.id) || overlay
                  const resolved = resolveOverlayText(source, selectedLanguage, textOverlayTranslations)
                  setEditingOverlay({ ...source, text: resolved.text, subtext: resolved.subtext })
                  setShowOverlayPanel(true)
                }}
                onDeleteOverlay={deleteOverlay}
                musicFileDuration={musicFileDuration}
                scoreStemFade={mixerMusic.usingScore}
                focusBeatSegmentId={focusBeatSegmentId}
                onFocusBeatHandled={() => setFocusBeatSegmentId(null)}
              />

              {/* Visual Shot Sequence & Stitch Strip */}
              {mixerBeatRows.length > 0 && (
                <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Layers className="w-3.5 h-3.5 text-cyan-400" />
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-200">
                        Shot Sequence &amp; Stitch Strip
                      </span>
                      <span className="text-[10px] text-zinc-500">
                        Click a shot to jump &amp; trim • Click transition between shots to switch Cut / Dissolve / Fade
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {mixerBeatRows.length > 1 && onSegmentsChange && (
                        <div className="flex items-center gap-1 bg-zinc-950 border border-zinc-800 rounded px-1.5 py-0.5">
                          <ArrowRightLeft className="w-3 h-3 text-zinc-500 mr-0.5" />
                          {([
                            ['cut', 'All Cut'],
                            ['dissolve', 'All Dissolve'],
                            ['fade', 'All Fade'],
                          ] as const).map(([joinVal, joinLabel]) => (
                            <button
                              key={joinVal}
                              type="button"
                              disabled={isRendering}
                              onClick={() => handleApplyAllShotJoins(joinVal)}
                              className="px-1.5 py-0.5 rounded text-[9px] font-mono font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                            >
                              {joinLabel}
                            </button>
                          ))}
                        </div>
                      )}
                      {onSegmentsChange && audioTracks.dialogue.enabled && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isRendering || resolvedDialogueClips.length === 0}
                          onClick={handleAlignBeatsToDialogue}
                          className="h-6 shrink-0 text-[10px] px-2 bg-cyan-500/10 border-cyan-500/30 text-cyan-200 hover:bg-cyan-500/20"
                          title="Extend segment holds and rebuild start/end times to match dialogue audio"
                        >
                          <Zap className="w-3 h-3 mr-1" />
                          Align to dialogue
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Horizontal Storyboard Shot Cards + Transition Connectors */}
                  <div className="flex items-stretch gap-1 overflow-x-auto pb-1">
                    {mixerBeatRows.map((row, idx) => {
                      const seg = row.segment
                      const shotNum = row.beatNumber ?? idx + 1
                      const included = !!seg && isMixerBeatIncluded(seg)
                      const isPlayheadHere = !!seg && activePlaybackSegmentId === seg.segmentId
                      const isTrimSelected = !!seg && selectedTrimSegmentId === seg.segmentId
                      const thumbUrl = seg ? animaticKeyframeUrl(seg) : null
                      const sourceDur = seg
                        ? resolveSegmentSourceDurationSec(seg, measuredSegmentDurations[seg.segmentId])
                        : 0
                      const trimWin = seg ? resolveVideoTrimWindow(seg, sourceDur) : null
                      const playDur = seg && included ? getPlaybackSegmentDuration(seg) : trimWin?.playableSec ?? 0
                      const takes = seg
                        ? chronologicalPlayableTakes(seg.takes, seg.activeAssetUrl)
                        : []
                      const activeTimelineTakeId = seg
                        ? resolveLiveTake(seg.takes, seg.currentTakeId, seg.activeAssetUrl)?.id
                        : undefined
                      const isLangRegenShot =
                        !isEnglish &&
                        !!seg &&
                        shotMethodFor(seg.segmentId) === 'regenerate' &&
                        !resolveLanguageClipPlayback(seg, selectedLanguage).usingMaster
                      const langTakeOpts =
                        isLangRegenShot && seg
                          ? listLanguageClipVersionOptions(seg.languageVersions?.[selectedLanguage])
                          : []
                      const joinToNext: ShotJoin =
                        seg?.shotJoin === 'dissolve' || seg?.shotJoin === 'fade' ? seg.shotJoin : 'cut'

                      return (
                        <React.Fragment key={row.beatId}>
                          <div
                            onClick={() => {
                              if (!seg) return
                              setSelectedTrimSegmentId(seg.segmentId)
                              const seekTarget = shotStartTimesBySegmentId[seg.segmentId]
                              if (seekTarget !== undefined) {
                                handleTimelineSeek(seekTarget)
                              }
                            }}
                            className={cn(
                              'group relative flex flex-col justify-between min-w-[132px] max-w-[156px] rounded-md border p-1.5 transition-all cursor-pointer select-none shrink-0',
                              !included
                                ? 'bg-zinc-950/40 border-zinc-800/60 opacity-55'
                                : isPlayheadHere
                                  ? 'bg-zinc-900 border-cyan-400 ring-1 ring-cyan-400/30 shadow-md'
                                  : isTrimSelected
                                    ? 'bg-zinc-900/90 border-amber-500/60'
                                    : 'bg-zinc-950/80 border-zinc-800 hover:border-zinc-700'
                            )}
                          >
                            {/* Thumbnail / Header */}
                            <div className="relative h-14 w-full rounded bg-zinc-900 overflow-hidden mb-1.5 border border-zinc-800/80">
                              {thumbUrl ? (
                                <img
                                  src={thumbUrl}
                                  alt={`Shot ${shotNum}`}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-zinc-600">
                                  <Film className="w-4 h-4" />
                                </div>
                              )}
                              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                              <div className="absolute top-1 left-1 right-1 flex items-center justify-between">
                                <span
                                  className={cn(
                                    'px-1.5 py-0.2 rounded text-[9px] font-mono font-bold uppercase',
                                    isPlayheadHere
                                      ? 'bg-cyan-500 text-zinc-950'
                                      : 'bg-black/75 text-zinc-200 border border-white/10'
                                  )}
                                >
                                  #{shotNum}
                                </span>
                                {seg && onSegmentsChange && (
                                  <button
                                    type="button"
                                    disabled={isRendering}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      handleMixerBeatIncludeChange(seg.segmentId, !included)
                                    }}
                                    className={cn(
                                      'w-5 h-5 rounded flex items-center justify-center transition-colors',
                                      included
                                        ? 'bg-black/70 text-cyan-300 hover:bg-black'
                                        : 'bg-black/80 text-zinc-500 hover:text-zinc-300'
                                    )}
                                    title={included ? 'Exclude shot from scene' : 'Include shot in scene'}
                                  >
                                    {included ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                                  </button>
                                )}
                              </div>
                              <div className="absolute bottom-1 left-1 right-1 flex items-center justify-between text-[9px] font-mono">
                                <span className="text-zinc-200 font-semibold">
                                  {playDur > 0 ? `${playDur.toFixed(1)}s` : '—'}
                                </span>
                                <div className="flex items-center gap-0.5">
                                  {!isEnglish && seg && included && (() => {
                                    const m = shotMethodFor(seg.segmentId)
                                    const lp = resolveLanguageClipPlayback(seg, selectedLanguage)
                                    return (
                                      <span
                                        className={cn(
                                          'px-1 rounded text-[7px] uppercase border',
                                          m !== 'regenerate'
                                            ? 'bg-cyan-500/30 border-cyan-400/50 text-cyan-100'
                                            : !lp.usingMaster
                                              ? 'bg-emerald-500/30 border-emerald-400/50 text-emerald-100'
                                              : 'bg-violet-500/30 border-violet-400/50 text-violet-100'
                                        )}
                                      >
                                        {m !== 'regenerate'
                                          ? 'DUB'
                                          : !lp.usingMaster
                                            ? `${selectedLanguage.toUpperCase()}`
                                            : 'REGEN'}
                                      </span>
                                    )
                                  })()}
                                  {trimWin?.isTrimmed && (
                                    <span className="px-1 rounded bg-amber-500/30 border border-amber-400/50 text-amber-200 text-[8px] uppercase">
                                      Trim
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Footer: Take Switcher or Status */}
                            <div className="flex items-center justify-between gap-1 text-[9px] font-mono">
                              {seg && isLangRegenShot && langTakeOpts.length > 1 && onSegmentsChange ? (
                                <div
                                  className="flex items-center gap-0.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {langTakeOpts.map((opt) => (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      disabled={isRendering}
                                      onClick={() => handleSelectLanguageTake(seg.segmentId, opt.id)}
                                      className={cn(
                                        'px-1 py-0.2 rounded text-[8px] font-semibold transition-colors',
                                        opt.isCurrent
                                          ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-500/40'
                                          : 'bg-zinc-900 text-zinc-500 hover:text-zinc-300'
                                      )}
                                      title={`Select ${selectedLanguage.toUpperCase()} ${opt.label}`}
                                    >
                                      {opt.label}
                                    </button>
                                  ))}
                                </div>
                              ) : seg && isLangRegenShot ? (
                                <span className="text-emerald-400/90 truncate">
                                  {selectedLanguage.toUpperCase()} {langTakeOpts[0]?.label ?? 'v1'}
                                </span>
                              ) : seg && takes.length > 1 && onSegmentsChange ? (
                                <div
                                  className="flex items-center gap-0.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {takes.map((t, tIdx) => {
                                    const activeTake = activeTimelineTakeId
                                      ? t.id === activeTimelineTakeId
                                      : tIdx === takes.length - 1
                                    return (
                                      <button
                                        key={t.id}
                                        type="button"
                                        disabled={isRendering}
                                        onClick={() => handleTakeSelect(seg.segmentId, t.id)}
                                        className={cn(
                                          'px-1 py-0.2 rounded text-[8px] font-semibold transition-colors',
                                          activeTake
                                            ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-500/40'
                                            : 'bg-zinc-900 text-zinc-500 hover:text-zinc-300'
                                        )}
                                        title={`Select Take ${tIdx + 1}`}
                                      >
                                        T{tIdx + 1}
                                      </button>
                                    )
                                  })}
                                </div>
                              ) : (
                                <span className="text-zinc-500 truncate">
                                  {!seg ? 'No clip' : !included ? 'Excluded' : '1 Take'}
                                </span>
                              )}
                              {seg && included && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setSelectedTrimSegmentId(seg.segmentId)
                                    if (collapsedSections.beatTrim) {
                                      toggleSection('beatTrim')
                                    }
                                  }}
                                  className="text-zinc-400 hover:text-amber-300 flex items-center gap-0.5"
                                  title="Open Shot Trim inspector for this clip"
                                >
                                  <Scissors className="w-2.5 h-2.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Transition Connector Pill between shots */}
                          {idx < mixerBeatRows.length - 1 && seg && (
                            <div className="flex flex-col items-center justify-center gap-1 shrink-0 px-0.5">
                              <button
                                type="button"
                                disabled={isRendering || !onSegmentsChange}
                                onClick={() => handleCycleShotJoin(seg.segmentId)}
                                className={cn(
                                  'px-1.5 py-1 rounded text-[8px] font-semibold uppercase tracking-wider border transition-colors',
                                  joinToNext === 'dissolve'
                                    ? 'bg-purple-950/90 border-purple-500/50 text-purple-200 hover:bg-purple-900'
                                    : joinToNext === 'fade'
                                      ? 'bg-amber-950/90 border-amber-500/50 text-amber-200 hover:bg-amber-900'
                                      : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-zinc-200 hover:border-zinc-500'
                                )}
                                title={`Transition from Shot #${shotNum} into Shot #${shotNum + 1}: ${joinToNext.toUpperCase()} (click to cycle Cut / Dissolve / Fade to Black)`}
                              >
                                {joinToNext === 'dissolve'
                                  ? 'Dissolve'
                                  : joinToNext === 'fade'
                                    ? 'Fade'
                                    : 'Cut'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setInspectedBoundaryIndex((prev) => (prev === idx ? null : idx))
                                }
                                className={cn(
                                  'px-1.5 py-0.5 rounded text-[8px] font-medium border transition-colors',
                                  inspectedBoundaryIndex === idx
                                    ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                                    : 'bg-zinc-950 border-zinc-800 text-zinc-500 hover:text-cyan-300 hover:border-cyan-500/40'
                                )}
                                title={`Match-Cut Continuity Inspector: Compare end frame of Shot #${shotNum} vs. start frame of Shot #${shotNum + 1}`}
                              >
                                Compare
                              </button>
                            </div>
                          )}
                        </React.Fragment>
                      )
                    })}
                  </div>

                  {/* Match-Cut & Continuity Boundary Inspector Panel */}
                  {inspectedBoundaryIndex !== null &&
                    mixerBeatRows[inspectedBoundaryIndex]?.segment &&
                    mixerBeatRows[inspectedBoundaryIndex + 1]?.segment && (() => {
                      const outRow = mixerBeatRows[inspectedBoundaryIndex]
                      const inRow = mixerBeatRows[inspectedBoundaryIndex + 1]
                      const outSeg = outRow.segment!
                      const inSeg = inRow.segment!
                      const outShotNum = outRow.beatNumber ?? inspectedBoundaryIndex + 1
                      const inShotNum = inRow.beatNumber ?? inspectedBoundaryIndex + 2
                      const outSourceDur = resolveSegmentSourceDurationSec(
                        outSeg,
                        measuredSegmentDurations[outSeg.segmentId]
                      )
                      const inSourceDur = resolveSegmentSourceDurationSec(
                        inSeg,
                        measuredSegmentDurations[inSeg.segmentId]
                      )
                      const outTrim = resolveVideoTrimWindow(outSeg, outSourceDur)
                      const inTrim = resolveVideoTrimWindow(inSeg, inSourceDur)
                      const joinVal: ShotJoin =
                        outSeg.shotJoin === 'dissolve' || outSeg.shotJoin === 'fade'
                          ? outSeg.shotJoin
                          : 'cut'
                      const inAudioCfg = segmentAudioConfigs[inSeg.segmentId] || {
                        includeAudio: true,
                        volume: 1.0,
                      }
                      const outAudioCfg = segmentAudioConfigs[outSeg.segmentId] || {
                        includeAudio: true,
                        volume: 1.0,
                      }
                      const cutTimelineSec =
                        (shotStartTimesBySegmentId[outSeg.segmentId] ?? 0) +
                        getPlaybackSegmentDuration(outSeg)

                      return (
                        <div className="mt-2 pt-2.5 border-t border-zinc-800/90 bg-zinc-950/90 rounded-lg p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Badge
                                variant="outline"
                                className="bg-cyan-500/15 border-cyan-500/40 text-cyan-200 text-[10px] font-semibold uppercase"
                                title="Match-Cut Continuity Inspector — side-by-side outgoing tail frame vs. incoming head frame"
                              >
                                Transition Frame Preview
                              </Badge>
                              <span className="text-xs text-zinc-300">
                                End of Shot #{outShotNum} → Start of Shot #{inShotNum}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleTimelineSeek(Math.max(0, cutTimelineSec - 1.5))}
                                className="px-2 py-1 rounded text-[10px] font-semibold bg-cyan-500/20 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/30 transition-colors"
                                title="Seek main player 1.5s before this cut to preview the transition (-1.5s pre-roll)"
                              >
                                ▶ Preview Transition
                              </button>
                              <button
                                type="button"
                                onClick={() => setInspectedBoundaryIndex(null)}
                                className="p-1 rounded text-zinc-400 hover:text-white hover:bg-zinc-800"
                                title="Close Transition Frame Preview"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* Outgoing Shot N Out-Frame */}
                            <div className="rounded border border-zinc-800 bg-zinc-900/70 p-2 space-y-1.5">
                              <div className="flex items-center justify-between text-[10px]">
                                <span
                                  className="text-amber-300 font-semibold"
                                  title="Outgoing frame at the end of this shot (Out-Frame)"
                                >
                                  End of Shot #{outShotNum}
                                </span>
                                <span className="text-zinc-400 font-mono">
                                  End {outTrim.outSec.toFixed(2)}s / {outSourceDur.toFixed(2)}s
                                </span>
                              </div>
                              <div className="relative aspect-video rounded bg-black overflow-hidden border border-zinc-800">
                                {outSeg.activeAssetUrl ? (
                                  <video
                                    key={`${outSeg.segmentId}-${outTrim.outSec}`}
                                    src={outSeg.activeAssetUrl}
                                    muted
                                    playsInline
                                    preload="metadata"
                                    className="w-full h-full object-contain"
                                    onLoadedMetadata={(e) => {
                                      e.currentTarget.currentTime = Math.max(
                                        0,
                                        outTrim.outSec - 0.05
                                      )
                                    }}
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-zinc-600 text-xs">
                                    No clip
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center justify-between gap-1 pt-0.5">
                                <span className="text-[9px] text-zinc-500 uppercase" title="Fine-tune the outgoing end point (Out-Point)">
                                  Adjust End Time:
                                </span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isRendering || !onSegmentsChange}
                                    onClick={() =>
                                      handleSegmentTrimChange(
                                        outSeg.segmentId,
                                        outTrim.inSec,
                                        Math.max(outTrim.inSec + 0.5, outTrim.outSec - 0.1)
                                      )
                                    }
                                    className="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-[10px] font-mono text-zinc-300 hover:text-white"
                                  >
                                    -0.1s
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isRendering || !onSegmentsChange}
                                    onClick={() =>
                                      handleSegmentTrimChange(
                                        outSeg.segmentId,
                                        outTrim.inSec,
                                        Math.min(outSourceDur, outTrim.outSec + 0.1)
                                      )
                                    }
                                    className="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-[10px] font-mono text-zinc-300 hover:text-white"
                                  >
                                    +0.1s
                                  </button>
                                </div>
                              </div>
                            </div>

                            {/* Incoming Shot N+1 In-Frame */}
                            <div className="rounded border border-zinc-800 bg-zinc-900/70 p-2 space-y-1.5">
                              <div className="flex items-center justify-between text-[10px]">
                                <span
                                  className="text-cyan-300 font-semibold"
                                  title="Incoming frame at the start of the next shot (In-Frame)"
                                >
                                  Start of Shot #{inShotNum}
                                </span>
                                <span className="text-zinc-400 font-mono">
                                  Start {inTrim.inSec.toFixed(2)}s / {inSourceDur.toFixed(2)}s
                                </span>
                              </div>
                              <div className="relative aspect-video rounded bg-black overflow-hidden border border-zinc-800">
                                {inSeg.activeAssetUrl ? (
                                  <video
                                    key={`${inSeg.segmentId}-${inTrim.inSec}`}
                                    src={inSeg.activeAssetUrl}
                                    muted
                                    playsInline
                                    preload="metadata"
                                    className="w-full h-full object-contain"
                                    onLoadedMetadata={(e) => {
                                      e.currentTarget.currentTime = Math.min(
                                        inSourceDur,
                                        inTrim.inSec + 0.04
                                      )
                                    }}
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-zinc-600 text-xs">
                                    No clip
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center justify-between gap-1 pt-0.5">
                                <span className="text-[9px] text-zinc-500 uppercase" title="Fine-tune the incoming start point (In-Point)">
                                  Adjust Start Time:
                                </span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isRendering || !onSegmentsChange}
                                    onClick={() =>
                                      handleSegmentTrimChange(
                                        inSeg.segmentId,
                                        Math.max(0, inTrim.inSec - 0.1),
                                        inTrim.outSec
                                      )
                                    }
                                    className="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-[10px] font-mono text-zinc-300 hover:text-white"
                                  >
                                    -0.1s
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isRendering || !onSegmentsChange}
                                    onClick={() =>
                                      handleSegmentTrimChange(
                                        inSeg.segmentId,
                                        Math.min(inTrim.outSec - 0.5, inTrim.inSec + 0.1),
                                        inTrim.outSec
                                      )
                                    }
                                    className="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-[10px] font-mono text-zinc-300 hover:text-white"
                                  >
                                    +0.1s
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Boundary Transition & J/L-Cut Quick Controls */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px]">
                            <div className="flex items-center gap-1.5">
                              <span className="text-zinc-500 uppercase">Transition:</span>
                              {(['cut', 'dissolve', 'fade'] as const).map((jMode) => (
                                <button
                                  key={jMode}
                                  type="button"
                                  disabled={isRendering || !onSegmentsChange}
                                  onClick={() => handleShotJoinChange(outSeg.segmentId, jMode)}
                                  className={cn(
                                    'px-2 py-0.5 rounded capitalize border transition-colors',
                                    joinVal === jMode
                                      ? 'bg-violet-500/20 border-violet-400 text-violet-200'
                                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                                  )}
                                >
                                  {jMode === 'fade' ? 'Fade to Black' : jMode}
                                </button>
                              ))}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-zinc-500 uppercase" title="Split audio edit (J-Cut / L-Cut)">
                                Audio Overlap:
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSegmentAudioConfigs((prev) => ({
                                    ...prev,
                                    [inSeg.segmentId]: {
                                      ...inAudioCfg,
                                      audioLeadInSec:
                                        (inAudioCfg.audioLeadInSec ?? 0) > 0 ? undefined : 0.4,
                                    },
                                  }))
                                }
                                title="J-Cut (-0.4s): start the next shot's audio 0.4s before the visual cut"
                                className={cn(
                                  'px-2 py-0.5 rounded border transition-colors',
                                  (inAudioCfg.audioLeadInSec ?? 0) > 0
                                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                                )}
                              >
                                Early Audio (-0.4s)
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setSegmentAudioConfigs((prev) => ({
                                    ...prev,
                                    [outSeg.segmentId]: {
                                      ...outAudioCfg,
                                      audioTailOutSec:
                                        (outAudioCfg.audioTailOutSec ?? 0) > 0 ? undefined : 0.4,
                                    },
                                  }))
                                }
                                title="L-Cut (+0.4s): let this shot's audio trail 0.4s into the next shot"
                                className={cn(
                                  'px-2 py-0.5 rounded border transition-colors',
                                  (outAudioCfg.audioTailOutSec ?? 0) > 0
                                    ? 'bg-indigo-500/20 border-indigo-400 text-indigo-200'
                                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                                )}
                              >
                                Trailing Audio (+0.4s)
                              </button>
                            </div>
                          </div>
                        </div>
                      )
                    })()}
                </div>
              )}
              
              {/* Timeline Overview - directly under video for spatial continuity */}
              <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg">
                <div 
                  className="flex items-center justify-between p-3 cursor-pointer hover:bg-white/[0.03]"
                  onClick={() => toggleSection('timeline')}
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      onClick={(e) => { e.stopPropagation(); toggleSection('timeline'); }}
                      className="w-5 h-5 flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
                    >
                      {collapsedSections.timeline ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                    </button>
                    <Clock className="w-4 h-4 text-cyan-400" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-zinc-200">Timeline</span>
                    <span className="text-[11px] font-mono text-zinc-500 truncate">
                      Visual: {formatTime(videoTotalDuration)} | Total: {formatTime(timelineDuration)}
                    </span>
                    <SceneTransitionSelect
                      sceneIdx={effectiveSceneIdx}
                      scenes={scenes}
                      script={script}
                      onScriptChange={onScriptChange}
                    />
                  </div>
                  {onSegmentsChange && audioTracks.dialogue.enabled && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isRendering || resolvedDialogueClips.length === 0}
                      onClick={(e) => {
                        e.stopPropagation()
                        handleAlignBeatsToDialogue()
                      }}
                      className="h-7 shrink-0 text-[11px] px-2 bg-cyan-500/10 border-cyan-500/30 text-cyan-200 hover:bg-cyan-500/20"
                      title="Extend segment holds and rebuild start/end times to match dialogue audio"
                    >
                      <Zap className="w-3 h-3 mr-1" />
                      Align to dialogue
                    </Button>
                  )}
                </div>
                {!collapsedSections.timeline && (
                  <div className="px-3 pb-3">
                    <MixerTimeline
                      videoTotalDuration={videoTotalDuration}
                      timelineDuration={timelineDuration}
                      textOverlays={textOverlays}
                      onTextOverlayChange={updateOverlay}
                      segments={previewSegments}
                      segmentDurations={segmentDurationsForTimeline}
                      measuredDurations={measuredSegmentDurations}
                      segmentAudioConfigs={segmentAudioConfigs}
                      videoPlaybackRates={videoPlaybackRatesForTimeline}
                      preHoldDurations={preHoldDurationsForTimeline}
                      dialogueClips={audioTracks.dialogue.enabled ? dialogueClipsForTimeline : []}
                      narrationClips={narrationClipsForTimeline}
                      narrationClip={narrationClipForTimeline}
                      sfxClips={sfxClipsForTimeline}
                      musicClips={musicClipsForTimeline}
                      musicAutoDuck={!!audioTracks.music.autoDuck}
                      sfxAutoDuck={!!audioTracks.sfx.autoDuck}
                      currentPlaybackTime={playbackTime}
                      selectedSegmentId={selectedTrimSegmentId ?? activePlaybackSegmentId}
                      onSelectSegment={(segmentId) => setSelectedTrimSegmentId(segmentId)}
                      onCycleShotJoin={onSegmentsChange ? handleCycleShotJoin : undefined}
                      onInspectShotBoundary={(idx) =>
                        setInspectedBoundaryIndex((prev) => (prev === idx ? null : idx))
                      }
                      onSeekTime={handleTimelineSeek}
                      disabled={isRendering}
                    />
                  </div>
                )}
              </div>
            </div>
            
            {/* Right Column: Controls Panel — collapses in Theater Mode */}
            {!theaterMode && (
            <div className="space-y-3 min-w-0">
              {/* Inspector Workspace Filter Tabs */}
              <div className="flex items-center gap-1 p-1.5 bg-zinc-900/90 border border-zinc-800 rounded-lg shadow-sm">
                {([
                  ['all', 'All Controls', 'Show all mixer panels'],
                  ['shots', 'Shots & Cuts', 'Shot selection, trimming, and transitions'],
                  ['audio', 'Audio Tracks', 'Dialogue, narration, sound effects, and music stems'],
                  ['graphics', 'Text & Languages', 'Text overlays, watermarks, and dubbed language versions'],
                ] as const).map(([tabKey, tabLabel, tabTooltip]) => (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => setInspectorTab(tabKey)}
                    title={tabTooltip}
                    className={cn(
                      'flex-1 py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors text-center',
                      inspectorTab === tabKey
                        ? 'bg-zinc-800 text-cyan-300 border border-zinc-700 shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-200'
                    )}
                  >
                    {tabLabel}
                  </button>
                ))}
              </div>

              <div className={cn('space-y-3', inspectorTab !== 'all' && inspectorTab !== 'graphics' && 'hidden')}>
              {/* Text Overlay Controls */}
              <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg">
                <div 
                  className="flex items-center justify-between p-3 cursor-pointer hover:bg-white/5"
                  onClick={() => toggleSection('textOverlays')}
                >
                  <div className="flex items-center gap-2">
                    <button
                      onClick={(e) => { e.stopPropagation(); toggleSection('textOverlays'); }}
                      className="w-5 h-5 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
                    >
                      {collapsedSections.textOverlays ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                    </button>
                    <Type className="w-4 h-4 text-amber-400 flex-shrink-0" />
                    <span className="text-sm font-medium text-white">Text Overlays</span>
                    {textOverlays.length > 0 && (
                      <Badge variant="outline" className="text-xs bg-amber-500/20 border-amber-500/50 text-amber-300">
                        {textOverlays.length}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap" onClick={(e) => e.stopPropagation()}>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => addTextOverlay('title')}
                      className="h-6 text-[11px] px-2 bg-gray-700/50 border-gray-600 hover:bg-gray-700"
                    >
                      <Plus className="w-3 h-3 mr-0.5" />
                      Title
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => addTextOverlay('lower-third')}
                      className="h-6 text-[11px] px-2 bg-gray-700/50 border-gray-600 hover:bg-gray-700"
                    >
                      <Plus className="w-3 h-3 mr-0.5" />
                      Lower Third
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => addTextOverlay('subtitle')}
                      className="h-6 text-[11px] px-2 bg-gray-700/50 border-gray-600 hover:bg-gray-700"
                    >
                      <Plus className="w-3 h-3 mr-1" />
                      Subtitle
                    </Button>
                  </div>
                </div>
                
                {/* Overlay List - Collapsible */}
                {!collapsedSections.textOverlays && (
                  <div className="px-3 pb-3">
                {textOverlays.length > 0 ? (
                  <div className="space-y-2">
                    {textOverlays.map((overlay) => {
                      const resolved = resolveOverlayText(overlay, selectedLanguage, textOverlayTranslations)
                      const status = getOverlayTranslationStatus(overlay, selectedLanguage, textOverlayTranslations)
                      return (
                      <div
                        key={overlay.id}
                        className={`flex items-center gap-3 p-2 rounded-md border transition-colors cursor-pointer ${
                          editingOverlay?.id === overlay.id 
                            ? 'bg-amber-500/20 border-amber-500/50' 
                            : 'bg-gray-900/50 border-gray-700 hover:border-gray-600'
                        }`}
                        onClick={() => {
                          setEditingOverlay({ ...overlay, text: resolved.text, subtext: resolved.subtext })
                          setShowOverlayPanel(true)
                        }}
                      >
                        <Type className="w-4 h-4 text-amber-400 flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm text-white truncate">{resolved.text}</div>
                          {resolved.subtext && (
                            <div className="text-xs text-gray-400 truncate">{resolved.subtext}</div>
                          )}
                        </div>
                        {status && (
                          <Badge variant="outline" className="text-[9px] border-violet-500/30 text-violet-200">
                            {status}
                          </Badge>
                        )}
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {overlay.style.preset}
                        </Badge>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={(e) => {
                            e.stopPropagation()
                            deleteOverlay(overlay.id)
                          }}
                          className="h-6 w-6 p-0 text-gray-400 hover:text-red-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    )})}
                  </div>
                ) : (
                  <div className="text-center py-4 text-gray-500 text-sm">
                    Captions for export — burned into the rendered MP4. Preview captions separately in Screening Room (not exported).
                  </div>
                )}
                
                {/* Overlay Editor Panel */}
                {showOverlayPanel && editingOverlay && (
                  <div className="mt-3 pt-3 border-t border-gray-700">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-sm font-medium text-white">Edit Overlay</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setShowOverlayPanel(false)
                          setEditingOverlay(null)
                        }}
                        className="h-6 w-6 p-0 text-gray-400 hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                    <div className="space-y-3">
                      {/* Text Input */}
                      <div>
                        <label className="text-xs text-gray-400 mb-1 block">Text</label>
                        <Input
                          value={editingOverlay.text}
                          onChange={(e) => updateOverlay({ ...editingOverlay, text: e.target.value })}
                          className="h-8 bg-gray-900 border-gray-600 text-white text-sm"
                          placeholder={isEnglish ? 'Enter text...' : 'Translated overlay text…'}
                        />
                      </div>
                      {!isEnglish && editingOverlay.text && getOverlayTranslationStatus(
                        textOverlays.find((o) => o.id === editingOverlay.id) || editingOverlay,
                        selectedLanguage,
                        textOverlayTranslations
                      ) === 'Using English' && (
                        <button
                          type="button"
                          onClick={() => void autoTranslateOverlayFromEnglish(editingOverlay.id)}
                          className="rounded-md border border-violet-500/40 bg-violet-500/10 px-2 py-1 text-[10px] text-violet-200 hover:bg-violet-500/20"
                        >
                          Auto-translate from English
                        </button>
                      )}
                      {!isEnglish && (
                        <p className="text-[10px] text-slate-500">
                          Editing the {selectedLanguage.toUpperCase()} stream. English source overlay is unchanged.
                        </p>
                      )}
                      {/* Subtext Input (for lower-thirds) */}
                      {editingOverlay.style.preset === 'lower-third' && (
                        <div>
                          <label className="text-xs text-gray-400 mb-1 block">Subtitle / Role</label>
                          <Input
                            value={editingOverlay.subtext || ''}
                            onChange={(e) => updateOverlay({ ...editingOverlay, subtext: e.target.value })}
                            className="h-8 bg-gray-900 border-gray-600 text-white text-sm"
                            placeholder="Title or role..."
                          />
                        </div>
                      )}
                      {/* Position Controls */}
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-xs text-gray-400 mb-1 block">X Position (%)</label>
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            value={editingOverlay.position.x}
                            onChange={(e) => updateOverlay({ 
                              ...editingOverlay, 
                              position: { ...editingOverlay.position, x: Number(e.target.value) }
                            })}
                            className="h-8 bg-gray-900 border-gray-600 text-white text-sm"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-gray-400 mb-1 block">Y Position (%)</label>
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            value={editingOverlay.position.y}
                            onChange={(e) => updateOverlay({ 
                              ...editingOverlay, 
                              position: { ...editingOverlay.position, y: Number(e.target.value) }
                            })}
                            className="h-8 bg-gray-900 border-gray-600 text-white text-sm"
                          />
                        </div>
                      </div>
                      {/* Font Size */}
                      <div>
                        <label className="text-xs text-gray-400 mb-1 block">Font Size ({editingOverlay.style.fontSize}%)</label>
                        <Slider
                          value={[editingOverlay.style.fontSize]}
                          onValueChange={([v]) => updateOverlay({
                            ...editingOverlay,
                            style: { ...editingOverlay.style, fontSize: v }
                          })}
                          min={2}
                          max={20}
                          step={0.5}
                          className="w-full"
                        />
                      </div>
                      
                      {/* Font Family */}
                      <div>
                        <label className="text-xs text-gray-400 mb-1 block">Font Family</label>
                        <select
                          value={editingOverlay.style.fontFamily}
                          onChange={(e) => updateOverlay({
                            ...editingOverlay,
                            style: { ...editingOverlay.style, fontFamily: e.target.value }
                          })}
                          className="w-full h-8 px-2 bg-gray-900 border border-gray-600 rounded-md text-white text-xs"
                        >
                          <option value="Inter">Inter (Sans)</option>
                          <option value="Montserrat">Montserrat (Display)</option>
                          <option value="Roboto">Roboto (Sans)</option>
                          <option value="Georgia">Georgia (Serif)</option>
                          <option value="monospace">Monospace</option>
                        </select>
                      </div>
                      
                      {/* Text Style Controls */}
                      <div className="space-y-2">
                        <label className="text-xs text-gray-400 block">Text Style</label>
                        <div className="grid grid-cols-2 gap-2">
                          {/* Text Color */}
                          <div>
                            <label className="text-xs text-gray-500 mb-1 block">Color</label>
                            <div className="flex items-center gap-2">
                              <input
                                type="color"
                                value={editingOverlay.style.color}
                                onChange={(e) => updateOverlay({
                                  ...editingOverlay,
                                  style: { ...editingOverlay.style, color: e.target.value }
                                })}
                                className="w-8 h-8 rounded cursor-pointer bg-transparent border border-gray-600"
                              />
                              <Input
                                value={editingOverlay.style.color}
                                onChange={(e) => updateOverlay({
                                  ...editingOverlay,
                                  style: { ...editingOverlay.style, color: e.target.value }
                                })}
                                className="h-8 bg-gray-900 border-gray-600 text-white text-xs flex-1"
                                placeholder="#FFFFFF"
                              />
                            </div>
                          </div>
                          {/* Font Weight / Bold */}
                          <div>
                            <label className="text-xs text-gray-500 mb-1 block">Weight</label>
                            <select
                              value={editingOverlay.style.fontWeight}
                              onChange={(e) => updateOverlay({
                                ...editingOverlay,
                                style: { ...editingOverlay.style, fontWeight: Number(e.target.value) as 400 | 500 | 600 | 700 | 800 }
                              })}
                              className="w-full h-8 px-2 bg-gray-900 border border-gray-600 rounded-md text-white text-xs"
                            >
                              <option value={400}>Regular</option>
                              <option value={500}>Medium</option>
                              <option value={600}>Semibold</option>
                              <option value={700}>Bold</option>
                              <option value={800}>Extra Bold</option>
                            </select>
                          </div>
                        </div>
                        
                        {/* Background Color & Opacity */}
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-xs text-gray-500 mb-1 block">Background</label>
                            <div className="flex items-center gap-2">
                              <input
                                type="color"
                                value={editingOverlay.style.backgroundColor || '#000000'}
                                onChange={(e) => updateOverlay({
                                  ...editingOverlay,
                                  style: { ...editingOverlay.style, backgroundColor: e.target.value }
                                })}
                                className="w-8 h-8 rounded cursor-pointer bg-transparent border border-gray-600"
                                disabled={isRendering}
                              />
                              <Input
                                value={editingOverlay.style.backgroundColor || '#000000'}
                               
                                onChange={(e) => updateOverlay({
                                  ...editingOverlay,
                                  style: { ...editingOverlay.style, backgroundColor: e.target.value }
                                })}
                                className="h-8 bg-gray-900 border-gray-600 text-white text-xs flex-1"
                                placeholder="#000000"
                                disabled={isRendering}
                              />
                            </div>
                          </div>
                          <div>
                            <label className="text-xs text-gray-500 mb-1 block">Opacity ({Math.round((editingOverlay.style.backgroundOpacity || 0.5) * 100)}%)</label>
                            <Slider
                              value={[(editingOverlay.style.backgroundOpacity ?? 0.5) * 100]}
                              onValueChange={([v]) => updateOverlay({
                                ...editingOverlay,
                                style: { ...editingOverlay.style, backgroundOpacity: v / 100 }
                              })}
                              min={10}
                              max={100}
                              step={5}
                              disabled={isRendering}
                            />
                          </div>
                        </div>
                        
                        {/* Text Shadow Toggle */}
                        <div className="flex items-center justify-between">
                          <label className="text-xs text-gray-400">Text Shadow</label>
                          <button
                            onClick={() => updateOverlay({
                              ...editingOverlay,
                              style: { ...editingOverlay.style, textShadow: !editingOverlay.style.textShadow }
                            })}
                            className={`w-10 h-5 rounded-full transition-colors ${
                              editingOverlay.style.textShadow ? 'bg-purple-500' : 'bg-gray-600'
                            }`}
                          >
                            <div className={`w-4 h-4 rounded-full bg-white transition-transform mx-0.5 ${
                              editingOverlay.style.textShadow ? 'translate-x-5' : 'translate-x-0'
                            }`} />
                          </button>
                        </div>
                      </div>
                      
                      {/* Timing */}
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-xs text-gray-400 mb-1 block">Start (seconds)</label>
                            <Input
                              type="number"
                              min={0}
                              step={0.1}
                              value={editingOverlay.timing.startTime}
                              onChange={(e) => updateOverlay({
                                ...editingOverlay,
                                timing: { ...editingOverlay.timing, startTime: Number(e.target.value) }
                              })}
                              className="h-8 bg-gray-900 border-gray-600 text-white text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-gray-400 mb-1 block">Duration (s, -1=full)</label>
                            <Input
                              type="number"
                              min={-1}
                              step={0.5}
                              value={editingOverlay.timing.duration}
                              onChange={(e) => updateOverlay({
                                ...editingOverlay,
                                timing: { ...editingOverlay.timing, duration: Number(e.target.value) }
                              })}
                              className="h-8 bg-gray-900 border-gray-600 text-white text-sm"
                            />
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isRendering}
                            className="h-6 text-[10px] px-2"
                            onClick={() => updateOverlay({
                              ...editingOverlay,
                              timing: {
                                ...editingOverlay.timing,
                                startTime: Math.round(playbackTime * 10) / 10,
                              },
                            })}
                          >
                            Snap to playhead
                          </Button>
                          {[3, 5, 10].map((sec) => (
                            <Button
                              key={sec}
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={isRendering}
                              className="h-6 text-[10px] px-2 text-gray-400"
                              onClick={() => updateOverlay({
                                ...editingOverlay,
                                timing: { ...editingOverlay.timing, duration: sec },
                              })}
                            >
                              {sec}s
                            </Button>
                          ))}
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={isRendering}
                            className="h-6 text-[10px] px-2 text-gray-400"
                            onClick={() => updateOverlay({
                              ...editingOverlay,
                              timing: { ...editingOverlay.timing, duration: -1 },
                            })}
                          >
                            Full scene
                          </Button>
                        </div>
                      </div>
                      
                      {/* Animation Controls */}
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-xs text-gray-400 mb-1 block">Enter Animation</label>
                          <select
                            value={editingOverlay.animation?.enter || 'fade'}
                            onChange={(e) => updateOverlay({
                              ...editingOverlay,
                              animation: { 
                                enter: e.target.value as 'fade' | 'slide-up' | 'slide-left' | 'typewriter' | 'none',
                                exit: editingOverlay.animation?.exit || 'fade'
                              }
                            })}
                            className="w-full h-8 px-2 bg-gray-900 border border-gray-600 rounded-md text-white text-xs"
                          >
                            <option value="none">None</option>
                            <option value="fade">Fade In</option>
                            <option value="slide-up">Slide Up</option>
                            <option value="slide-left">Slide Left</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-xs text-gray-400 mb-1 block">Exit Animation</label>
                          <select
                            value={editingOverlay.animation?.exit || 'fade'}
                            onChange={(e) => updateOverlay({
                              ...editingOverlay,
                              animation: { 
                                enter: editingOverlay.animation?.enter || 'fade',
                                exit: e.target.value as 'fade' | 'slide-down' | 'slide-right' | 'none'
                              }
                            })}
                            className="w-full h-8 px-2 bg-gray-900 border border-gray-600 rounded-md text-white text-xs"
                          >
                            <option value="none">None</option>
                            <option value="fade">Fade Out</option>
                            <option value="slide-down">Slide Down</option>
                            <option value="slide-right">Slide Right</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                  </div>
                )}
              </div>
              
              {/* Watermark Controls */}
              <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg">
                <div 
                  className="flex items-center justify-between p-3 cursor-pointer hover:bg-white/5"
                  onClick={() => toggleSection('watermark')}
                >
                  <div className="flex items-center gap-2">
                    <button
                      onClick={(e) => { e.stopPropagation(); toggleSection('watermark'); }}
                      className="w-5 h-5 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
                    >
                      {collapsedSections.watermark ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                    </button>
                    <Sparkles className="w-4 h-4 text-yellow-400" />
                    <span className="text-sm font-medium text-white">Watermark</span>
                    <Badge variant="outline" className="text-xs border-yellow-500/30 text-yellow-400">
                      {watermarkConfig.enabled ? 'On' : 'Off'}
                    </Badge>
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>
                    <Switch
                      checked={watermarkConfig.enabled}
                      onCheckedChange={(enabled) => setWatermarkConfig(prev => ({ ...prev, enabled }))}
                      disabled={isRendering}
                    />
                  </div>
                </div>
                
                {!collapsedSections.watermark && (
                <div className="px-3 pb-3">
                {watermarkConfig.enabled && (
                  <div className="space-y-3">
                    {/* Watermark Type Toggle */}
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant={watermarkConfig.type === 'text' ? 'default' : 'outline'}
                        onClick={() => setWatermarkConfig(prev => ({ ...prev, type: 'text' }))}
                        className={`flex-1 h-8 ${watermarkConfig.type === 'text' ? 'bg-purple-600 hover:bg-purple-700' : 'border-gray-600'}`}
                        disabled={isRendering}
                      >
                        <Type className="w-3 h-3 mr-1" />
                        Text
                      </Button>
                      <Button
                        size="sm"
                        variant={watermarkConfig.type === 'image' ? 'default' : 'outline'}
                        onClick={() => setWatermarkConfig(prev => ({ ...prev, type: 'image' }))}
                        className={`flex-1 h-8 ${watermarkConfig.type === 'image' ? 'bg-purple-600 hover:bg-purple-700' : 'border-gray-600'}`}
                        disabled={isRendering}
                      >
                        <Film className="w-3 h-3 mr-1" />
                        Image
                      </Button>
                    </div>
                    
                    {/* Text Watermark Controls */}
                    {watermarkConfig.type === 'text' && (
                      <>
                        <div>
                          <label className="text-xs text-gray-400 mb-1 block">Watermark Text</label>
                          <Input
                            value={displayWatermarkConfig.text || ''}
                            onChange={(e) => handleWatermarkTextChange(e.target.value)}
                            className="h-8 bg-gray-900 border-gray-600 text-white text-sm"
                            placeholder={isEnglish ? '© Your Name or Company' : 'Translated watermark…'}
                            disabled={isRendering}
                          />
                          {!isEnglish && getWatermarkTranslationStatus(watermarkConfig, selectedLanguage, englishWatermarkConfig) && (
                            <span className="mt-1 inline-block rounded-full border border-violet-500/30 bg-violet-500/10 px-1.5 py-0.5 text-[9px] text-violet-200">
                              {getWatermarkTranslationStatus(watermarkConfig, selectedLanguage, englishWatermarkConfig)}
                            </span>
                          )}
                          {!isEnglish && getWatermarkTranslationStatus(watermarkConfig, selectedLanguage, englishWatermarkConfig) === 'Using English' && (
                            <button
                              type="button"
                              disabled={isRendering}
                              onClick={() => void autoTranslateWatermarkFromEnglish()}
                              className="mt-2 rounded-md border border-violet-500/40 bg-violet-500/10 px-2 py-1 text-[10px] text-violet-200 hover:bg-violet-500/20"
                            >
                              Auto-translate from English
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs text-gray-400 mb-1 block">Opacity ({Math.round(watermarkConfig.textStyle.opacity * 100)}%)</label>
                            <Slider
                              value={[watermarkConfig.textStyle.opacity * 100]}
                              onValueChange={([v]) => setWatermarkConfig(prev => ({
                                ...prev,
                                textStyle: { ...prev.textStyle, opacity: v / 100 }
                              }))}
                              max={100}
                              min={10}
                              step={5}
                              disabled={isRendering}
                            />
                          </div>
                          <div>
                            <label className="text-xs text-gray-400 mb-1 block">Size ({watermarkConfig.textStyle.fontSize}%)</label>
                            <Slider
                              value={[watermarkConfig.textStyle.fontSize * 10]}
                              onValueChange={([v]) => setWatermarkConfig(prev => ({
                                ...prev,
                                textStyle: { ...prev.textStyle, fontSize: v / 10 }
                              }))}
                              min={10}
                              max={80}
                              step={5}
                              disabled={isRendering}
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs text-gray-400 mb-1 block">Color</label>
                            <div className="flex items-center gap-2">
                              <input
                                type="color"
                                value={watermarkConfig.textStyle.color}
                                onChange={(e) => setWatermarkConfig(prev => ({
                                  ...prev,
                                  textStyle: { ...prev.textStyle, color: e.target.value }
                                }))}
                                className="w-8 h-8 rounded cursor-pointer bg-transparent border border-gray-600"
                                disabled={isRendering}
                              />
                              <Input
                                value={watermarkConfig.textStyle.color}
                                onChange={(e) => setWatermarkConfig(prev => ({
                                  ...prev,
                                  textStyle: { ...prev.textStyle, color: e.target.value }
                                }))}
                                className="h-8 bg-gray-900 border-gray-600 text-white text-xs flex-1"
                                placeholder="#FFFFFF"
                                disabled={isRendering}
                              />
                            </div>
                          </div>
                          <div className="flex items-end">
                            <label className="flex items-center gap-2 text-xs text-gray-400 cursor-pointer">
                              <Switch
                                checked={watermarkConfig.textStyle.textShadow || false}
                                onCheckedChange={(checked) => setWatermarkConfig(prev => ({
                                  ...prev,
                                  textStyle: { ...prev.textStyle, textShadow: checked }
                                }))}
                                disabled={isRendering}
                              />
                              Text Shadow
                            </label>
                          </div>
                        </div>
                        
                        {/* Background Controls */}
                        <div className="space-y-2 pt-2 border-t border-gray-700">
                          <div className="flex items-center justify-between">
                            <label className="flex items-center gap-2 text-xs text-gray-400 cursor-pointer">
                              <Switch
                                checked={watermarkConfig.textStyle.background || false}
                                onCheckedChange={(checked) => setWatermarkConfig(prev => ({
                                  ...prev,
                                  textStyle: { ...prev.textStyle, background: checked }
                                }))}
                                disabled={isRendering}
                              />
                              Background
                            </label>
                          </div>
                          
                          {watermarkConfig.textStyle.background && (
                            <div className="grid grid-cols-2 gap-3 pl-4">
                              <div>
                                <label className="text-xs text-gray-500 mb-1 block">Color</label>
                                <div className="flex gap-2">
                                  <input
                                    type="color"
                                    value={watermarkConfig.textStyle.backgroundColor || '#000000'}
                                    onChange={(e) => setWatermarkConfig(prev => ({
                                      ...prev,
                                      textStyle: { ...prev.textStyle, backgroundColor: e.target.value }
                                    }))}
                                    className="w-8 h-8 rounded cursor-pointer bg-transparent border border-gray-600"
                                    disabled={isRendering}
                                  />
                                  <Input
                                    value={watermarkConfig.textStyle.backgroundColor || '#000000'}
                                    onChange={(e) => setWatermarkConfig(prev => ({
                                      ...prev,
                                      textStyle: { ...prev.textStyle, backgroundColor: e.target.value }
                                    }))}
                                    className="h-8 bg-gray-900 border-gray-600 text-white text-xs flex-1"
                                    placeholder="#000000"
                                    disabled={isRendering}
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="text-xs text-gray-500 mb-1 block">Opacity ({Math.round((watermarkConfig.textStyle.backgroundOpacity ?? 0.5) * 100)}%)</label>
                                <Slider
                                  value={[(watermarkConfig.textStyle.backgroundOpacity ?? 0.5) * 100]}
                                  onValueChange={([v]) => setWatermarkConfig(prev => ({
                                    ...prev,
                                    textStyle: { ...prev.textStyle, backgroundOpacity: v / 100 }
                                  }))}
                                  min={10}
                                  max={100}
                                  step={5}
                                  disabled={isRendering}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                    
                    {/* Image Watermark Controls */}
                    {watermarkConfig.type === 'image' && (
                      <>
                        <div>
                          <label className="text-xs text-gray-400 mb-1 block">Image URL</label>
                          <Input
                            value={watermarkConfig.imageUrl || ''}
                            onChange={(e) => setWatermarkConfig(prev => ({ ...prev, imageUrl: e.target.value }))}
                            className="h-8 bg-gray-900 border-gray-600 text-white text-sm"
                            placeholder="https://... (PNG with transparency recommended)"
                            disabled={isRendering}
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs text-gray-400 mb-1 block">Size ({watermarkConfig.imageStyle.width}% width)</label>
                            <Slider
                              value={[watermarkConfig.imageStyle.width]}
                              onValueChange={([v]) => setWatermarkConfig(prev => ({
                                ...prev,
                                imageStyle: { ...prev.imageStyle, width: v }
                              }))}
                              min={3}
                              max={30}
                              step={1}
                              disabled={isRendering}
                            />
                          </div>
                          <div>
                            <label className="text-xs text-gray-400 mb-1 block">Opacity ({Math.round(watermarkConfig.imageStyle.opacity * 100)}%)</label>
                            <Slider
                              value={[watermarkConfig.imageStyle.opacity * 100]}
                              onValueChange={([v]) => setWatermarkConfig(prev => ({
                                ...prev,
                                imageStyle: { ...prev.imageStyle, opacity: v / 100 }
                              }))}
                              min={10}
                              max={100}
                              step={5}
                              disabled={isRendering}
                            />
                          </div>
                        </div>
                      </>
                    )}
                    
                    {/* Position Selector */}
                    <div>
                      <label className="text-xs text-gray-400 mb-1 block">Position</label>
                      <select
                        value={watermarkConfig.anchor}
                        onChange={(e) => setWatermarkConfig(prev => ({ ...prev, anchor: e.target.value as WatermarkAnchor }))}
                        className="w-full h-8 px-2 bg-gray-900 border border-gray-600 rounded-md text-white text-sm"
                        disabled={isRendering}
                      >
                        <option value="top-left">Top Left</option>
                        <option value="top-center">Top Center</option>
                        <option value="top-right">Top Right</option>
                        <option value="bottom-left">Bottom Left</option>
                        <option value="bottom-center">Bottom Center</option>
                        <option value="bottom-right">Bottom Right</option>
                      </select>
                    </div>
                    
                    {/* Padding Control */}
                    <div>
                      <label className="text-xs text-gray-400 mb-1 block">Edge Padding ({watermarkConfig.padding}px)</label>
                      <Slider
                        value={[watermarkConfig.padding]}
                        onValueChange={([v]) => setWatermarkConfig(prev => ({ ...prev, padding: v }))}
                        min={0}
                        max={60}
                        step={5}
                        disabled={isRendering}
                      />
                    </div>
                  </div>
                )}
                </div>
                )}
              </div>
              </div>

              <div className={cn('space-y-3', inspectorTab !== 'all' && inspectorTab !== 'shots' && 'hidden')}>
              {mixerBeatRows.length > 0 && (
                <SegmentBeatVideoControls
                  rows={mixerBeatRows}
                  onBeatIncludeChange={handleMixerBeatIncludeChange}
                  onBeatIncludeAll={handleMixerBeatIncludeAll}
                  disabled={isRendering || !onSegmentsChange}
                  isCollapsed={collapsedSections.beatVideo}
                  onToggleCollapse={() => toggleSection('beatVideo')}
                  onShotJoinChange={handleShotJoinChange}
                  onApplyAllShotJoins={handleApplyAllShotJoins}
                  onTakeSelect={handleTakeSelect}
                  measuredDurations={measuredSegmentDurations}
                  onTrimChange={handleSegmentTrimChange}
                  onResetTrim={handleSegmentTrimReset}
                  onPreviewBeat={handlePreviewTrimBeat}
                  languageActive={!isEnglish}
                  languageCode={selectedLanguage}
                  languageLabel={languageLabel}
                  legacyLipsync={klingLipsyncEnabled}
                  shotConfigs={languageShotConfigs}
                  onShotConfigChange={(segmentId, patch) =>
                    setLanguageShotConfigs((current) => ({
                      ...current,
                      [segmentId]: { ...current[segmentId], ...patch },
                    }))
                  }
                  onRegenerateShot={onGenerateLanguageVersion}
                  generatingLanguageClipId={generatingLanguageClipId}
                  onSelectLanguageTake={handleSelectLanguageTake}
                  dubAudioBySegmentId={dubAudioBySegmentId}
                  onAutoAlignShotVideoSpeed={handleAutoAlignShotVideoSpeed}
                  onAutoAlignShotAudioSpeed={handleAutoAlignShotAudioSpeed}
                  onAutoAlignAllShots={handleAutoAlignAllShots}
                  onBatchRegenerateShots={onGenerateLanguageVersion ? handleBatchRegenerateShots : undefined}
                  onSelectDialogueSignageShots={handleSelectDialogueSignageShots}
                  onRetainAllMasterShots={handleRetainAllMasterShots}
                />
              )}

              {completeRenderableSegments.length > 0 && (
                <SegmentBeatTrimControls
                  segments={completeRenderableSegments}
                  shotNumbers={shotNumberBySegmentId}
                  selectedSegmentId={selectedTrimSegmentId}
                  onSelectSegment={setSelectedTrimSegmentId}
                  measuredDurations={measuredSegmentDurations}
                  onTrimChange={handleSegmentTrimChange}
                  onResetTrim={handleSegmentTrimReset}
                  onPreviewBeat={handlePreviewTrimBeat}
                  disabled={isRendering || !onSegmentsChange}
                  isCollapsed={collapsedSections.beatTrim}
                  onToggleCollapse={() => toggleSection('beatTrim')}
                />
              )}

              <SegmentWatermarkCropControls
                segments={previewSegments}
                onSegmentCropChange={handleSegmentCropChange}
                disabled={isRendering || !onSegmentsChange}
                isCollapsed={collapsedSections.watermarkCrop}
                onToggleCollapse={() => toggleSection('watermarkCrop')}
              />
              </div>

              <div className={cn('space-y-3', inspectorTab !== 'all' && inspectorTab !== 'audio' && 'hidden')}>
              <SegmentAudioControls
                segments={previewSegments}
                segmentConfigs={segmentAudioConfigs}
                onConfigChange={setSegmentAudioConfigs}
                masterVolume={masterSegmentVolume}
                onMasterVolumeChange={setMasterSegmentVolume}
                disabled={isRendering}
                isCollapsed={collapsedSections.segmentAudio}
                onToggleCollapse={() => toggleSection('segmentAudio')}
                getPlaybackSegmentDuration={getPlaybackSegmentDuration}
                getEffectiveVideoRate={shotVideoRateFor}
                getEffectivePreHoldSec={shotPreHoldSecFor}
                audioTracks={audioTracks}
                languageActive={!isEnglish}
                preserveBackgroundStem={preserveBackgroundStem}
                extractingStemIds={extractingStemIds}
                onExtractSegmentStem={onSegmentsChange ? handleExtractSegmentStem : undefined}
                sceneIntroTransition={sceneIntroTransition}
                onSceneIntroChange={setSceneIntroTransition}
                sceneEndTransition={sceneEndTransition}
                onSceneEndChange={setSceneEndTransition}
              />
              <div className="bg-zinc-900/80 border border-zinc-800 rounded-lg px-3 py-2.5 space-y-2">
                <div
                  className="flex items-center justify-between"
                  title="Preserve generated ambience, SFX, and music from the original Veo video clip while muting original spoken dialogue"
                >
                  <div className="text-[11px] text-zinc-400">
                    Keep Scene Background Sounds
                  </div>
                  <Switch
                    checked={preserveBackgroundStem}
                    onCheckedChange={setPreserveBackgroundStem}
                    disabled={isRendering}
                  />
                </div>
                {preserveBackgroundStem && (
                  <div
                    className="flex items-center justify-between"
                    title="Keep original spoken dialogue stem from the master video clip"
                  >
                    <div className="text-[11px] text-zinc-500">
                      Keep Original Spoken Voice
                    </div>
                    <Switch
                      checked={includeSpeechStem}
                      onCheckedChange={setIncludeSpeechStem}
                      disabled={isRendering}
                    />
                  </div>
                )}
                {preserveBackgroundStem && productionTarget.language !== 'en' && nonEnglishBeatsMissingBackgroundStem > 0 && (
                  <div className="space-y-1.5 rounded-md bg-amber-500/10 border border-amber-500/30 p-2">
                    <p className="text-[11px] text-amber-200/90 leading-snug">
                      {nonEnglishBeatsMissingBackgroundStem} shot{nonEnglishBeatsMissingBackgroundStem > 1 ? 's still have' : ' still has'} original English speech in the video clip. Remove the original voice so background sounds and music play cleanly under your {languageLabel} dub.
                    </p>
                    {onSegmentsChange && (
                      <button
                        type="button"
                        disabled={isRendering || isExtractingAllStems}
                        onClick={() => void handleExtractAllMissingStems()}
                        title="Run Demucs stem separation on shots to isolate background SFX/music and remove original speech"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[10px] font-semibold bg-amber-500/20 border border-amber-400/50 text-amber-100 hover:bg-amber-500/30 transition-colors disabled:opacity-50"
                      >
                        {isExtractingAllStems ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Sparkles className="w-3 h-3 text-amber-300" />
                        )}
                        <span>
                          {isExtractingAllStems
                            ? 'Removing Original Voice…'
                            : `Keep Background Sounds Only (${nonEnglishBeatsMissingBackgroundStem})`}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
              </div>
              
              <div className={cn('space-y-3', inspectorTab !== 'all' && inspectorTab !== 'audio' && 'hidden')}>
              {/* Audio Track Controls */}
              <AudioTrackRow
                type="dialogue"
                label="Dialogue"
                icon={MessageSquare}
                config={audioTracks.dialogue}
                onConfigChange={(c) => updateTrackConfig('dialogue', c)}
                audioUrl={playbackAudioUrls.dialogue[0]?.audioUrl}
                videoTotalDuration={videoTotalDuration}
                segmentCount={previewSegments.length}
                clipCount={playbackAudioUrls.dialogue.length}
                subtitle={playbackAudioUrls.dialogue.length > 0 
                  ? `${playbackAudioUrls.dialogue.length} clip${playbackAudioUrls.dialogue.length > 1 ? 's' : ''} • ${languageLabel}`
                  : undefined
                }
                hasAudio={playbackAudioUrls.dialogue.length > 0}
                disabled={isRendering}
                dialogueClips={playbackAudioUrls.dialogue}
                dialogueClipConfigs={dialogueClipConfigs}
                onDialogueClipConfigChange={setDialogueClipConfigs}
                isCollapsed={collapsedSections.dialogue}
                onToggleCollapse={() => toggleSection('dialogue')}
                onRegenerate={onGenerateSceneAudio ? () => handleGenerateLanguageAudio(selectedLanguage) : undefined}
                isRegenerating={isGeneratingAudio || isGeneratingLanguageAudio}
              />

              <AudioTrackRow
                type="narration"
                label="Narration"
                icon={Mic}
                config={audioTracks.narration}
                onConfigChange={(c) => updateTrackConfig('narration', c)}
                audioUrl={mixerNarration.clips[0]?.url ?? playbackAudioUrls.narration}
                videoTotalDuration={videoTotalDuration}
                audioDuration={
                  mixerNarration.clips.length > 0
                    ? mixerNarration.clips.reduce((sum, clip) => sum + clip.duration, 0)
                    : playbackAudioUrls.narrationDuration
                }
                segmentCount={previewSegments.length}
                clipCount={mixerNarration.clips.length > 1 ? mixerNarration.clips.length : undefined}
                narrationCueMode={mixerNarration.usingCues}
                subtitle={
                  mixerNarration.usingCues
                    ? `${sceneNarrationCues.length} shot-aligned cue${sceneNarrationCues.length === 1 ? '' : 's'} • ${languageLabel}`
                    : playbackAudioUrls.narration
                      ? `Voiceover stream • ${languageLabel}`
                      : 'Direct shot-aligned voiceover in the Narration tab'
                }
                hasAudio={
                  mixerNarration.hasAnyCueForLanguage ||
                  mixerNarration.clips.length > 0 ||
                  Boolean(playbackAudioUrls.narration)
                }
                disabled={isRendering}
                isCollapsed={collapsedSections.narration}
                onToggleCollapse={() => toggleSection('narration')}
                onRegenerate={
                  !mixerNarration.usingCues && onGenerateSceneAudio && audioAssets.narration
                    ? () => void handleRegenerateNarration()
                    : undefined
                }
                isRegenerating={isRegeneratingNarration}
                narrationPanel={
                  mixerNarration.usingCues ? (
                    <NarrationCueControls
                      cues={sceneNarrationCues}
                      clips={mixerNarration.clips}
                      language={selectedLanguage}
                      cueConfigs={narrationCueConfigs}
                      warmBroadcastEq={audioTracks.narration.warmBroadcastEq !== false}
                      disabled={isRendering}
                      onWarmBroadcastEqChange={(warmBroadcastEq) =>
                        updateTrackConfig('narration', {
                          ...audioTracks.narration,
                          warmBroadcastEq,
                        })
                      }
                      onCueConfigChange={handleNarrationCueConfigChange}
                      onSeekToTime={handleTimelineSeek}
                    />
                  ) : undefined
                }
              />
              
              <AudioTrackRow
                type="sfx"
                label="Sound Effects"
                icon={Sparkles}
                config={audioTracks.sfx}
                onConfigChange={(c) => updateTrackConfig('sfx', c)}
                audioUrl={playbackAudioUrls.sfx[0]?.audioUrl}
                segmentCount={previewSegments.length}
                clipCount={playbackAudioUrls.sfx.length}
                subtitle={playbackAudioUrls.sfx.length > 0 
                  ? playbackAudioUrls.sfx.map(s => s.description).filter(Boolean).join(', ').slice(0, 50)
                  : undefined
                }
                hasAudio={playbackAudioUrls.sfx.length > 0}
                disabled={isRendering}
                isCollapsed={collapsedSections.sfx}
                onToggleCollapse={() => toggleSection('sfx')}
              />
              
              <AudioTrackRow
                type="music"
                label={mixerMusic.usingScore ? 'Score' : 'Background Music'}
                icon={Music}
                config={audioTracks.music}
                onConfigChange={(c) => updateTrackConfig('music', c)}
                audioUrl={playbackAudioUrls.music}
                videoTotalDuration={videoTotalDuration}
                audioDuration={
                  mixerMusic.usingScore
                    ? mixerMusic.clips.reduce((sum, clip) => sum + clip.duration, 0)
                    : musicFileDuration
                }
                segmentCount={previewSegments.length}
                clipCount={mixerMusic.clips.length > 1 ? mixerMusic.clips.length : undefined}
                scoreMode={mixerMusic.usingScore}
                subtitle={
                  mixerMusic.usingScore
                    ? mixerMusic.clips
                        .map((clip) => clip.label)
                        .filter(Boolean)
                        .join(' · ')
                        .slice(0, 80) || `${mixerMusic.clips.length} cues`
                    : (() => {
                        const desc =
                          typeof audioAssets.music === 'string'
                            ? audioAssets.music.slice(0, 50)
                            : audioAssets.music?.description?.slice(0, 50)
                        const clipInfo =
                          musicFileDuration > 0 && videoTotalDuration > 0
                            ? `~${Math.round(musicFileDuration)}s clip · plays for ${Math.round(videoTotalDuration)}s`
                            : musicFileDuration > 0
                              ? `~${Math.round(musicFileDuration)}s clip`
                              : ''
                        return [desc, clipInfo].filter(Boolean).join(' · ').slice(0, 80) || undefined
                      })()
                }
                hasAudio={mixerMusic.clips.length > 0}
                disabled={isRendering}
                isCollapsed={collapsedSections.music}
                onToggleCollapse={() => toggleSection('music')}
                scorePanel={
                  mixerMusic.usingScore ? (
                    <ScoreMusicControls
                      cues={scoredMusicCues}
                      shots={scoreShotRows}
                      disabled={isRendering}
                      onCueMixChange={onScriptChange ? handleScoreCueMixChange : undefined}
                      onShotEnabledChange={onScriptChange ? handleScoreShotEnabledChange : undefined}
                      onShotVolumeChange={handleScoreShotVolumeChange}
                    />
                  ) : undefined
                }
              />
              </div>
            </div>
            )}
          </div>
        ) : (
          /* Empty State */
          <div className="py-12 text-center space-y-6">
            <Film className="w-16 h-16 mx-auto mb-4 text-zinc-600 opacity-40" />
            {allBeatsExcluded ? (
              <>
                <h4 className="text-lg font-medium text-zinc-300 mb-2">All shots are excluded</h4>
                <p className="text-sm text-zinc-500 max-w-md mx-auto">
                  Include at least one shot to preview or render. Excluded shots keep their video — they are only hidden from the mixer.
                </p>
                {productionTarget.streamType !== 'animatic' && (
                  <div className="max-w-md mx-auto text-left">
                    <SegmentBeatVideoControls
                      rows={mixerBeatRows}
                      onBeatIncludeChange={handleMixerBeatIncludeChange}
                      onBeatIncludeAll={handleMixerBeatIncludeAll}
                      disabled={isRendering || !onSegmentsChange}
                      isCollapsed={false}
                      languageActive={!isEnglish}
                      languageCode={selectedLanguage}
                      languageLabel={languageLabel}
                      legacyLipsync={klingLipsyncEnabled}
                      shotConfigs={languageShotConfigs}
                      onShotConfigChange={(segmentId, patch) =>
                        setLanguageShotConfigs((current) => ({
                          ...current,
                          [segmentId]: { ...current[segmentId], ...patch },
                        }))
                      }
                      onRegenerateShot={onGenerateLanguageVersion}
                    />
                  </div>
                )}
              </>
            ) : (
              <>
                <h4 className="text-lg font-medium text-zinc-300 mb-2">Nothing to preview yet</h4>
                <p className="text-sm text-zinc-500 max-w-md mx-auto">
                  {animaticPreviewSegments.length > 0
                    ? 'Use Preview output → Animatic above to preview keyframes, or generate shot videos in the Director’s Console for full video output and stitching.'
                    : 'Generate keyframes or video segments in the Director’s Console above, then mix and render from this panel.'}
                </p>
              </>
            )}
          </div>
        )}
      </div>
      
      {/* Commercial Master Export Footer */}
      {hasRenderablePreview && (
        <div className="px-4 sm:px-5 py-4 bg-zinc-900/95 border-t border-zinc-800">
          {/* Render Status Row */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              {renderStatus === 'complete' && lastRenderedUrl && (
                <>
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  <span className="text-sm text-emerald-400 font-medium">
                    Render complete! ({activeRenderMode === 'local' ? 'Fast (WebM)' : activeRenderMode === 'headless' ? 'Cloud (long scenes)' : 'Broadcast (MP4)'})
                  </span>
                  <button 
                    onClick={handleDownload}
                    className="text-sm text-cyan-400 hover:text-cyan-300 underline bg-transparent border-none p-0 cursor-pointer"
                  >
                    Download {activeRenderMode === 'local' ? 'WebM' : activeRenderMode === 'headless' ? 'WebM' : 'MP4'}
                  </button>
                </>
              )}
              {renderStatus === 'error' && renderError && (
                <>
                  <span className="text-sm text-red-400">Error: {renderError}</span>
                  <button
                    onClick={() => setRenderStatus('idle')}
                    className="text-xs text-zinc-400 hover:text-white"
                  >
                    Dismiss
                  </button>
                </>
              )}
              {isRendering && (
                <div className="flex items-center gap-3">
                  <Loader2 className="w-5 h-5 text-cyan-400 animate-spin" />
                  <div className="w-32 sm:w-48">
                    <Progress value={renderProgress} className="h-2" />
                  </div>
                  <span className="text-sm text-zinc-400 font-mono">
                    {Math.round(renderProgress)}%{activeRenderMode === 'headless' ? ' (Pro Cloud)' : ''}
                  </span>
                </div>
              )}
            </div>
            
            {/* Render Button */}
            <div className="flex items-center gap-2 w-full sm:w-auto">
              {/* Resolution Selector */}
              <Select
                value={resolution}
                onValueChange={(value) => setResolution(value as '720p' | '1080p' | '4K')}
                disabled={isRendering}
              >
                <SelectTrigger
                  className="w-[172px] h-9 shrink-0 bg-zinc-950 border-zinc-700 [&>span]:text-left text-xs"
                  title="Output video resolution (720p: 1280×720 HD • 1080p: 1920×1080 Full HD • 4K: 3840×2160 Ultra HD)"
                >
                  <SelectValue placeholder="Res">
                    {RESOLUTION_TRIGGER_LABELS[resolution]}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="720p" title="1280×720 Standard HD">720p (Standard HD)</SelectItem>
                  <SelectItem value="1080p" title="1920×1080 Full HD">1080p (Full HD)</SelectItem>
                  <SelectItem value="2K" disabled>2K (coming soon)</SelectItem>
                  <SelectItem value="4K" title="3840×2160 Ultra HD">4K (Ultra HD)</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={encodeQuality}
                onValueChange={(value) => setEncodeQuality(value as 'delivery' | 'draft')}
                disabled={isRendering}
              >
                <SelectTrigger
                  className="w-[156px] h-9 shrink-0 bg-zinc-950 border-zinc-700 [&>span]:text-left text-xs"
                  title="Video Encoding Quality Preset (High Quality: full-bitrate H.264 MP4 master • Fast Draft: quicker H.264 MP4 preview encode)"
                >
                  <SelectValue placeholder="Quality">
                    {encodeQuality === 'draft' ? 'Quality: Fast Draft' : 'Quality: High'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="delivery" title="Delivery preset — full-bitrate H.264 MP4 master encode">
                    High Quality (Best for Sharing)
                  </SelectItem>
                  <SelectItem value="draft" title="Draft preset — faster H.264 MP4 encode for quick review">
                    Fast Draft (Quick Preview)
                  </SelectItem>
                </SelectContent>
              </Select>

              {/* Volume / Loudness Leveling Target (EBU R128 / -14 LUFS) */}
              <Select
                value={loudnessTarget}
                onValueChange={(value) => setLoudnessTarget(value as MixerLoudnessTarget)}
                disabled={isRendering}
              >
                <SelectTrigger
                  className="w-[176px] h-9 shrink-0 bg-zinc-950 border-zinc-700 [&>span]:text-left text-xs"
                  title="Automatic Volume Leveling — Web & Social: -14 LUFS (YouTube/TikTok/Streaming) • TV & Cinema: -24 LKFS (EBU R128 Broadcast) • Original Mix: Unnormalized raw levels"
                >
                  <SelectValue placeholder="Volume Level">
                    {loudnessTarget === 'broadcast-24lkfs'
                      ? 'Volume: TV & Cinema'
                      : loudnessTarget === 'podcast-16lufs'
                        ? 'Volume: Podcast (-16 LUFS)'
                        : loudnessTarget === 'web-14lufs'
                          ? 'Volume: Web & Social'
                          : 'Volume: Original Mix'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="web-14lufs" title="-14 LUFS loudness normalization (EBU R128 web & streaming standard)">
                    Web &amp; Social (-14 LUFS · YouTube)
                  </SelectItem>
                  <SelectItem value="podcast-16lufs" title="-16 LUFS loudness normalization (Apple Podcasts & Spotify stereo standard)">
                    Podcast Studio (-16 LUFS)
                  </SelectItem>
                  <SelectItem value="broadcast-24lkfs" title="-24 LKFS loudness normalization (EBU R128 broadcast TV & theatrical standard)">
                    TV &amp; Cinema (-24 LKFS)
                  </SelectItem>
                  <SelectItem value="off" title="Unnormalized raw mix — no automatic LUFS loudness normalization">
                    Original Mix (No Auto-Leveling)
                  </SelectItem>
                </SelectContent>
              </Select>

              {/* Smart Render Button */}
              <Button
                onClick={handleSmartRender}
                disabled={isRendering || isQueueingRender || !hasRenderablePreview}
                size="lg"
                className={`px-6 whitespace-nowrap min-w-[160px] font-semibold ${
                  selectedRenderMode === 'local' 
                    ? 'bg-amber-600 hover:bg-amber-500' 
                    : selectedRenderMode === 'headless'
                    ? 'bg-blue-600 hover:bg-blue-500'
                    : 'bg-cyan-600 hover:bg-cyan-500'
                } text-white shadow-lg`}
                title={
                  selectedRenderMode === 'local'
                    ? 'Fast (WebM): browser export up to 1080p. Quick drafts — use Broadcast (MP4) for delivery.'
                    : selectedRenderMode === 'headless'
                    ? `Cloud (long scenes): headless render at ${resolution} with frame-accurate overlays when configured`
                    : encodeQuality === 'draft'
                    ? `Draft (MP4): faster server export at ${resolution}. Use Delivery for the master.`
                    : `Delivery (MP4): server export at ${resolution} for delivery-grade output`
                }
              >
                {isRendering || isQueueingRender ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Rendering...
                  </>
                ) : (
                  <>
                    {selectedRenderMode === 'local' && <Zap className="w-4 h-4 mr-2" />}
                    {selectedRenderMode === 'server' && <Video className="w-4 h-4 mr-2" />}
                    {selectedRenderMode === 'headless' && <Monitor className="w-4 h-4 mr-2" />}
                    {selectedRenderMode === 'auto' && <Sparkles className="w-4 h-4 mr-2" />}
                    {selectedRenderMode === 'local' ? 'Fast (WebM)' : 
                     selectedRenderMode === 'headless' ? 'Cloud' : 
                     'Render Stream'} {languageLabel}
                  </>
                )}
              </Button>
            </div>
          </div>
          
          {/* Render Info */}
          {renderStatus === 'idle' && (
            <div className="mt-3 pt-3 border-t border-zinc-800/80 flex flex-col gap-2 text-xs text-zinc-500">
              <div className="flex items-center gap-4 flex-wrap">
                {selectedRenderMode === 'local' && (
                  <>
                    <div
                      className="flex items-center gap-1"
                      title="Browser WebM encode (up to 1080p)"
                    >
                      <Zap className="w-3 h-3 text-yellow-400" />
                      <span className="text-yellow-300">Quick Browser Video:</span>
                      <span>
                        Fast in-browser export up to 1080p • Best for quick previews
                      </span>
                    </div>
                    {watermarkConfig.enabled && (
                      <div className="flex items-center gap-1 text-emerald-400">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Watermark enabled</span>
                      </div>
                    )}
                  </>
                )}
                {selectedRenderMode === 'server' && (
                  <>
                    <div
                      className="flex items-center gap-1"
                      title="Cloud FFmpeg render: H.264 MP4 video + AAC audio with EBU R128 loudness normalization"
                    >
                      <Video className="w-3 h-3 text-cyan-400" />
                      <span className="text-cyan-300">Standard MP4 Video:</span>
                      <span>Universal MP4 video at {resolution} • Ready for sharing and publishing</span>
                    </div>
                    {watermarkConfig.enabled && (
                      <div className="flex items-center gap-1 text-emerald-400">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Watermark burned in</span>
                      </div>
                    )}
                  </>
                )}
                {selectedRenderMode === 'headless' && (
                  <>
                    <div
                      className="flex items-center gap-1"
                      title="Cloud headless browser render (Puppeteer WebM) for frame-accurate animated overlays"
                    >
                      <Monitor className="w-3 h-3 text-blue-400" />
                      <span className="text-blue-300">Animated Overlays Export:</span>
                      <span>Cloud render at {resolution} with animated text overlays and watermarks</span>
                    </div>
                    {watermarkConfig.enabled && (
                      <div className="flex items-center gap-1 text-emerald-400">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Guaranteed watermark (frame-by-frame)</span>
                      </div>
                    )}
                  </>
                )}
                {selectedRenderMode === 'auto' && (
                  <div
                    className="flex items-center gap-1.5 text-[11px]"
                    title="Master Cloud Export: FFmpeg H.264 MP4 video + AAC audio with EBU R128 loudness normalization (-14 LUFS Web / -24 LKFS Broadcast)"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="text-zinc-300 font-semibold">Standard Video Export (MP4):</span>
                    <span>
                      Combines your shots, transitions, and audio in the background at {resolution} ({encodeQuality === 'draft' ? 'Fast Draft' : 'High Quality'})
                    </span>
                  </div>
                )}
              </div>
              {!hasRenderablePreview && (
                <p className="text-amber-300/90 leading-snug">
                  {allBeatsExcluded
                    ? 'All shots are excluded — include at least one shot to preview or render.'
                    : 'Mixer quick/server stitch needs generated shot videos. For animatic (keyframes), use Render in the mixer footer.'}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
