/**
 * Multimodal Scene Video Reviewer — Client-Safe Types & Pure Helpers
 *
 * Provides types and pure transformation helpers for reviewing rendered scene MP4s
 * and/or shot clips from both an Audience (AR Score) and Director perspective,
 * detecting visual/temporal/script anomalies, and routing optional recommendations
 * to either the Shot Director (beat direction + frame/video prompts) or the
 * Scene Director (script, dialogue, pacing, structural revision).
 */

import type { StillDirectorPatch } from '@/lib/intelligence/beat-still-director-fallback'
import type { ProjectLookbook } from '@/lib/intelligence/project-lookbook-fallback'
import { normalizeStreamLanguage } from '@/lib/scene/languageClipVersions'
import { getSceneBeats, isBeatExcluded } from '@/lib/script/beatMigration'
import type { SceneBeat } from '@/lib/script/segmentTypes'
import {
  boundBeatReferenceSelection,
  directionFromDirectorPatch,
  freshBeatReferenceSelection,
  saveDirectorPatchToScenes,
} from '@/lib/vision/saveBeatDirection'

// ============================================================================
// Core Review Enums & Types
// ============================================================================

export type SceneVideoReviewSourceMode =
  | 'stills'
  | 'shot_clips'
  | 'rendered_mp4'
  | 'auto'

/** Explicit production stage for independent FlowDirector review storage and currency. */
export type FlowDirectorReviewStage = 'stills' | 'clips' | 'scene'

/** Audience quality tolerance tier controlling scoring calibration and ship verdicts. */
export type FlowDirectorToleranceTier = 'social' | 'standard' | 'cinema'

export type FlowDirectorVerdict = 'ready' | 'polish' | 'needs_pickup'

export type ResolvedReviewSource = 'rendered_mp4' | 'shot_clips' | 'hybrid' | 'keyframes_only'

export const FLOWDIRECTOR_STAGE_LABELS: Record<FlowDirectorReviewStage, string> = {
  stills: 'Stills',
  clips: 'Clips',
  scene: 'Scene',
}

export function reviewStageFromSource(
  source?: ResolvedReviewSource | SceneVideoReviewSourceMode | FlowDirectorReviewStage | string | null
): FlowDirectorReviewStage {
  if (source === 'stills' || source === 'keyframes_only') return 'stills'
  if (source === 'clips' || source === 'shot_clips') return 'clips'
  if (source === 'scene' || source === 'rendered_mp4' || source === 'hybrid') return 'scene'
  return 'clips'
}

export function sourceModeFromReviewStage(
  stage: FlowDirectorReviewStage
): 'stills' | 'shot_clips' | 'rendered_mp4' {
  if (stage === 'stills') return 'stills'
  if (stage === 'scene') return 'rendered_mp4'
  return 'shot_clips'
}

export interface FlowDirectorToleranceSpec {
  id: FlowDirectorToleranceTier
  label: string
  shortLabel: string
  subtitle: string
  /** Score at or above which the stage is considered Ready to Ship. */
  shipThreshold: number
  /** Score at or above which only optional quick polish is suggested. */
  polishThreshold: number
  /** Shot score below which FlowDirector recommends a pickup fix. */
  shotFixThreshold: number
  /** Calibration baseline offset relative to strict Cinema scoring. */
  calibrationOffset: number
  /** Whether a single minor anomaly downgrades a passing shot to 'warning'. */
  minorCountsAsWarning: boolean
  /** Rubric guidance injected into Gemini system/user prompt. */
  rubricGuidance: string
}

export const FLOWDIRECTOR_TOLERANCE_PRESETS: Record<
  FlowDirectorToleranceTier,
  FlowDirectorToleranceSpec
> = {
  social: {
    id: 'social',
    label: 'Social / Casual',
    shortLabel: 'Social',
    subtitle: 'Quick Ship — Reels, Shorts, drafts & casual viewers (70+ ships)',
    shipThreshold: 70,
    polishThreshold: 55,
    shotFixThreshold: 68,
    calibrationOffset: 10,
    minorCountsAsWarning: false,
    rubricGuidance:
      'AUDIENCE TOLERANCE — SOCIAL / CASUAL (Quick Ship): Grade as a real social media / YouTube Shorts / casual viewer watching on a phone or laptop. Focus ONLY on story-breaking glitches, severe character identity swaps, garbled on-screen text, jarring cuts, or obvious audio desync. Forgive subtle AI texture shimmer, minor background quirks, slight framing variance, or small wardrobe/lighting differences that casual viewers never notice. A clean, watchable, engaging scene should score 82–94; solid scenes with minor imperfections should score 74–84.',
  },
  standard: {
    id: 'standard',
    label: 'Creator / Pro Web',
    shortLabel: 'Creator',
    subtitle: 'Balanced — YouTube, explainers, indie & branded video (78+ ships)',
    shipThreshold: 78,
    polishThreshold: 65,
    shotFixThreshold: 75,
    calibrationOffset: 5,
    minorCountsAsWarning: false,
    rubricGuidance:
      'AUDIENCE TOLERANCE — CREATOR / PRO WEB (Balanced): Grade as a discerning YouTube, branded video, or indie streaming viewer. Reward clear visual storytelling, recognizable character/world continuity, and natural motion. Flag noticeable continuity breaks, anatomy/morphing artifacts, unreadable signage, or off-beat staging — while treating subtle micro-imperfections as minor optional polish rather than heavy penalties. A strong creator-ready scene should score 80–92; decent scenes needing targeted touch-ups should score 70–79.',
  },
  cinema: {
    id: 'cinema',
    label: 'Cinema / Broadcast',
    shortLabel: 'Cinema',
    subtitle: 'Strict — Festival films, client deliverables & masters (88+ ships)',
    shipThreshold: 88,
    polishThreshold: 75,
    shotFixThreshold: 85,
    calibrationOffset: 0,
    minorCountsAsWarning: true,
    rubricGuidance:
      'AUDIENCE TOLERANCE — CINEMA / BROADCAST (Strict): Grade with high theatrical and broadcast craft standards — scrutinizing character identity locks, wardrobe/prop fidelity, 180-degree spatial axis, eyeline accuracy, lighting match, clean anatomy/physics, and tight audio-visual cadence. Reserve 88+ for truly polished, artifact-free craft.',
  },
}

export function normalizeToleranceTier(
  tier?: string | null
): FlowDirectorToleranceTier {
  const normalized = String(tier || '').trim().toLowerCase()
  if (normalized === 'social' || normalized === 'casual') return 'social'
  if (normalized === 'cinema' || normalized === 'strict' || normalized === 'broadcast') {
    return 'cinema'
  }
  return 'standard'
}

export interface StageDimensionDefinition {
  id: string
  name: string
  weight: number
  description: string
  defaultFeedback: string
}

export const STAGE_DIMENSION_DEFINITIONS: Record<
  FlowDirectorReviewStage,
  readonly StageDimensionDefinition[]
> = {
  stills: [
    {
      id: 'script_fidelity',
      name: 'Script & Beat Fidelity',
      weight: 25,
      description: 'Does each still clearly depict the scripted action, staging, and story beat?',
      defaultFeedback: 'Keyframes reflect the written action and beat intent.',
    },
    {
      id: 'character_world_continuity',
      name: 'Character & World Continuity',
      weight: 25,
      description: 'Do faces, wardrobes, key props, and locations stay consistent with reference plates across shots?',
      defaultFeedback: 'Characters, wardrobe, props, and location stay aligned with scene references.',
    },
    {
      id: 'framing_composition',
      name: 'Framing & Composition',
      weight: 20,
      description: 'Are shot scale, camera angle, subject focus, and screen geography clear without awkward cropping?',
      defaultFeedback: 'Composition and shot scale frame the subjects clearly.',
    },
    {
      id: 'lighting_visual_style',
      name: 'Lighting & Visual Style',
      weight: 15,
      description: 'Do exposure, color temperature, mood, and art style remain cohesive across stills?',
      defaultFeedback: 'Lighting mood and visual palette stay consistent across the sequence.',
    },
    {
      id: 'emotional_storytelling',
      name: 'Emotional Storytelling',
      weight: 15,
      description: 'Do character poses, expressions, gaze, and subtext read cleanly at a glance?',
      defaultFeedback: 'Staging and gaze convey the beat’s emotional turn.',
    },
  ],
  clips: [
    {
      id: 'motion_realism',
      name: 'Motion & Realism',
      weight: 25,
      description: 'Is subject and environment movement fluid and natural without morphing, jitter, or frozen frames?',
      defaultFeedback: 'Clip motion plays naturally with stable anatomy and physics.',
    },
    {
      id: 'character_shot_continuity',
      name: 'Character & Shot Continuity',
      weight: 25,
      description: 'Do character identity, wardrobe, props, and eyelines hold steadily across shot cuts?',
      defaultFeedback: 'Character likeness, wardrobe, and props carry cleanly between clips.',
    },
    {
      id: 'script_action_execution',
      name: 'Script & Action Execution',
      weight: 20,
      description: 'Do physical performance and camera movement deliver the written beat and shot direction?',
      defaultFeedback: 'Performance and camera direction follow the scripted beat.',
    },
    {
      id: 'framing_camera_craft',
      name: 'Framing & Camera Craft',
      weight: 15,
      description: 'Are camera moves smooth, intentional, and visually legible without awkward clipping?',
      defaultFeedback: 'Camera movement and framing support visual clarity.',
    },
    {
      id: 'emotional_performance',
      name: 'Emotional Performance',
      weight: 15,
      description: 'Do acting timing, energy, and visual rhythm keep the viewer engaged across clips?',
      defaultFeedback: 'Performances land the scene’s emotional beats naturally.',
    },
  ],
  scene: [
    {
      id: 'story_emotional_arc',
      name: 'Story & Emotional Arc',
      weight: 25,
      description: 'Does the assembled scene clearly communicate the story beat and land its emotional turn?',
      defaultFeedback: 'The assembled sequence delivers a clear narrative and emotional arc.',
    },
    {
      id: 'pacing_cut_rhythm',
      name: 'Pacing & Cut Rhythm',
      weight: 20,
      description: 'Do shot durations, cut timing, and transitions sustain smooth viewer momentum?',
      defaultFeedback: 'Cut cadence and shot durations hold steady momentum.',
    },
    {
      id: 'audiovisual_lipsync',
      name: 'Audio-Visual & Lip Sync',
      weight: 20,
      description: 'Do spoken dialogue cadence, lip movement, SFX, and music align naturally with visuals?',
      defaultFeedback: 'Dialogue timing, audio cues, and visuals stay synchronized.',
    },
    {
      id: 'visual_world_continuity',
      name: 'Visual & World Continuity',
      weight: 20,
      description: 'Do characters, lighting, props, and setting remain cohesive from opening frame to final cut?',
      defaultFeedback: 'Characters, lighting, and setting hold together across the full scene.',
    },
    {
      id: 'overall_polish_craft',
      name: 'Overall Polish & Craft',
      weight: 15,
      description: 'Is the final render free of distracting artifacts, garbled signage, or jarring visual jumps?',
      defaultFeedback: 'Overall visual polish is clean and viewer-ready.',
    },
  ],
}

export function evaluateScoreForTolerance(
  score: number,
  tier: FlowDirectorToleranceTier = 'standard'
): {
  verdict: FlowDirectorVerdict
  label: string
  badgeClassName: string
  barClassName: string
  textClassName: string
} {
  const preset = FLOWDIRECTOR_TOLERANCE_PRESETS[tier]
  if (score >= preset.shipThreshold) {
    return {
      verdict: 'ready',
      label: 'Ready to Ship',
      badgeClassName: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/15',
      barClassName: 'bg-emerald-500',
      textClassName: 'text-emerald-300',
    }
  }
  if (score >= preset.polishThreshold) {
    return {
      verdict: 'polish',
      label: 'Quick Polish Optional',
      badgeClassName: 'text-amber-300 border-amber-500/40 bg-amber-500/15',
      barClassName: 'bg-amber-500',
      textClassName: 'text-amber-300',
    }
  }
  return {
    verdict: 'needs_pickup',
    label: 'Needs Pickup',
    badgeClassName: 'text-rose-300 border-rose-500/40 bg-rose-500/15',
    barClassName: 'bg-rose-500',
    textClassName: 'text-rose-300',
  }
}

/**
 * Project a review's score when the user switches Tolerance Tier in the UI without
 * re-running Gemini immediately. Uses the relative calibration offset between the
 * tier the review was scored under (legacy reviews default to 'cinema') and the
 * currently selected display tier.
 */
export function resolveToleranceAdjustedScore(
  score: number,
  reviewTier: FlowDirectorToleranceTier | undefined,
  displayTier: FlowDirectorToleranceTier
): number {
  const baseTier: FlowDirectorToleranceTier = reviewTier ?? 'cinema'
  const delta =
    FLOWDIRECTOR_TOLERANCE_PRESETS[displayTier].calibrationOffset -
    FLOWDIRECTOR_TOLERANCE_PRESETS[baseTier].calibrationOffset
  return Math.max(0, Math.min(99, Math.round(score + delta)))
}

export function resolveToleranceAdjustedShotStatus(args: {
  shot: Pick<ShotReviewAssessment, 'score' | 'status' | 'anomalyIds'>
  anomalies?: SceneVideoAnomaly[]
  reviewTier?: FlowDirectorToleranceTier
  displayTier: FlowDirectorToleranceTier
}): {
  adjustedScore: number
  status: 'pass' | 'warning' | 'fail'
} {
  const { shot, anomalies = [], reviewTier, displayTier } = args
  const preset = FLOWDIRECTOR_TOLERANCE_PRESETS[displayTier]
  const adjustedScore = resolveToleranceAdjustedScore(shot.score, reviewTier, displayTier)
  const shotAnoms = anomalies.filter((a) => shot.anomalyIds.includes(a.id))
  const hasCritical = shotAnoms.some((a) => a.severity === 'critical')
  const hasMajor = shotAnoms.some((a) => a.severity === 'major')
  const hasMinor = shotAnoms.some((a) => a.severity === 'minor')

  if (hasCritical || adjustedScore < preset.polishThreshold) {
    return { adjustedScore, status: 'fail' }
  }
  if (
    hasMajor ||
    adjustedScore < preset.shipThreshold ||
    (preset.minorCountsAsWarning && hasMinor)
  ) {
    return { adjustedScore, status: 'warning' }
  }
  return { adjustedScore, status: 'pass' }
}

export type AnomalyCategory =
  | 'identity_drift'
  | 'wardrobe_mismatch'
  | 'prop_inconsistency'
  | 'axis_180_violation'
  | 'morphing_artifact'
  | 'frozen_motion'
  | 'gibberish_text'
  | 'lighting_jump'
  | 'script_deviation'
  | 'audio_sync_mismatch'
  | 'framing_clipping'

export type AnomalySeverity = 'critical' | 'major' | 'minor'

export type AnomalyOrigin = 'frame' | 'motion' | 'both' | 'script' | 'audio'

export type RecommendationTarget = 'shot_director' | 'scene_director' | 'audio_mixer'

export type RecommendationCategory =
  | 'visual_prompt'
  | 'camera_blocking'
  | 'continuity_fix'
  | 'motion_retake'
  | 'script_pacing'
  | 'dialogue_polish'
  | 'audio_sync'

export interface PerspectiveDimension {
  id: string
  name: string
  score: number // 0-100
  weight?: number
  /** Static explanation of what this visual dimension measures. */
  description?: string
  /** Specific review rationale explaining why the scene received this score. */
  feedback: string
}

export interface AudiencePerspectiveReview {
  /** Audience Resonance (AR) Score (0-100) */
  arScore: number
  summary: string
  emotionalArcAssessment: string
  narrativeClarity: string
  pacingAndMomentum: string
   dimensions: PerspectiveDimension[]
}

export interface DirectorPerspectiveReview {
  /** Director Execution & Compliance Score (0-100) */
  directorScore: number
  summary: string
  scriptComplianceScore: number // 0-100
  continuityScore: number // 0-100
  technicalExecutionScore: number // 0-100
  coverageAndBlockingNotes: string
  dimensions: PerspectiveDimension[]
}

export interface SceneVideoAnomaly {
  id: string
  shotNumber?: number // 1-based shot index
  beatId?: string
  segmentId?: string
  timecode?: string // e.g. "00:04 - 00:08"
  category: AnomalyCategory
  severity: AnomalySeverity
  origin: AnomalyOrigin
  title: string
  description: string
  evidence: string
}

export interface ShotReviewAssessment {
  shotNumber: number // 1-based
  beatId?: string
  segmentId?: string
  timecodeRange?: string
  score: number // 0-100
  status: 'pass' | 'warning' | 'fail'
  scriptComplianceScore: number // 0-100
  scriptComplianceNote: string
  visualQualityNote: string
  continuityNote: string
  hasVideoClip: boolean
  hasKeyframe: boolean
  anomalyIds: string[]
  /** Ready-to-run Shot Director instruction fixing the cause(s) of a low score or anomaly on this shot. */
  fixInstruction?: string
  /** True once Shot Direction or Frame Refinement has been applied after this review. */
  fixApplied?: boolean
  fixAppliedAt?: string
}

export interface SceneVideoRecommendation {
  id: string
  title: string
  description: string
  rationale: string
  priority: 'high' | 'medium' | 'low'
  /** Estimated Audience Resonance (AR) score gain when applied */
  estimatedArImpact: number
  /** Where this recommendation should be applied */
  target: RecommendationTarget
  category: RecommendationCategory
  /** 1-based shot number when target === 'shot_director' */
  shotNumber?: number
  beatId?: string
  segmentId?: string
  timecode?: string
  /** Ready-to-run natural language instruction for Shot Director or Scene Director */
  directorInstruction: string
  /**
   * Structured Shot Director patch when target === 'shot_director'.
   * Saving this via saveDirectorPatchToScenes updates beatDirection and
   * automatically recomposes both framePrompt (storyboardImagePrompt) and videoPrompt.
   */
  shotPatch?: StillDirectorPatch
  /** Additional negative prompt tokens to suppress motion/visual artifacts on the shot */
  negativePromptAdditions?: string
  /** Optional clip motion guidance note appended to or refining video generation */
  videoMotionGuidance?: string
  /** Whether the start keyframe should be regenerated after updating Shot Direction */
  regenerateKeyframeRecommended?: boolean
  /** Suggested revision depth when target === 'scene_director' */
  revisionDepth?: 'light' | 'moderate' | 'deep'
  /** Client state tracking whether the user has applied this recommendation */
  applied?: boolean
  appliedAt?: string
}

export interface SceneVideoReviewResult {
  sceneId: string
  sceneNumber: number
  sceneHeading?: string
  /** Normalized language code of the reviewed version (e.g. 'en', 'es', 'th') */
  reviewedLanguage?: string
  /** Display name of the reviewed language (e.g. 'English', 'Spanish') */
  reviewedLanguageLabel?: string
  reviewedSource: ResolvedReviewSource
  /** Explicit stage key ('stills' | 'clips' | 'scene') for per-stage score currency. */
  reviewedStage?: FlowDirectorReviewStage
  /** Audience tolerance tier active when this review was generated. */
  toleranceTier?: FlowDirectorToleranceTier
  /** Deterministic fingerprint of the inspected stage media URLs for staleness detection. */
  mediaHash?: string
  /** Per-shot inspected URL map (`shotNumber` or `scene` -> url fingerprint) for exact diff counts. */
  inspectedShotUrls?: Record<string, string>
  /** 1-based shot numbers that were NOT visually attached (e.g. exceeded inline cap). */
  uninspectedShotNumbers?: number[]
  reviewedStreamId?: string
  reviewedStreamLabel?: string
  reviewedVideoUrl?: string
  reviewedClipCount: number
  totalShotCount: number
  reviewedKeyframeCount: number
  referencePlateCount: number
  modelId: string
  generatedAt: string
  /** Unified Visual Resonance Score (0-100) for this stage. */
  arScore: number
  /** Previous score from prior review of the SAME stage and language, if any. */
  previousArScore?: number
  /** @deprecated Legacy Director Score retained for backward compatibility with stored reviews. */
  directorScore: number
  /** Composite overall production quality score (0-100) — equals unified `arScore`. */
  overallScore: number
  executiveSummary: string
  /** Unified 5 stage-specific visual dimensions with definitions and inline feedback. */
  visualDimensions?: PerspectiveDimension[]
  audiencePerspective: AudiencePerspectiveReview
  /** @deprecated Legacy Director perspective retained only for backward compatibility. */
  directorPerspective?: DirectorPerspectiveReview
  shotBreakdown: ShotReviewAssessment[]
  anomalies: SceneVideoAnomaly[]
  recommendations: SceneVideoRecommendation[]
}

/**
 * Resolve the 5 explained visual dimensions to display for any FlowDirector review
 * (new unified `visualDimensions` or legacy stored reviews).
 */
export function resolveDisplayVisualDimensions(
  review: SceneVideoReviewResult | null | undefined
): PerspectiveDimension[] {
  if (!review) return []
  const stage = review.reviewedStage ?? reviewStageFromSource(review.reviewedSource)
  const defs = STAGE_DIMENSION_DEFINITIONS[stage]

  if (Array.isArray(review.visualDimensions) && review.visualDimensions.length > 0) {
    return review.visualDimensions.slice(0, 5).map((dim, idx) => {
      const def = defs.find((d) => d.id === dim.id) ?? defs[idx]
      return {
        ...dim,
        weight: dim.weight ?? def?.weight,
        description: dim.description?.trim() || def?.description,
        feedback: dim.feedback?.trim() || def?.defaultFeedback || '',
      }
    })
  }

  // Backward compatibility for legacy reviews stored prior to unified visualDimensions
  const legacyAud = review.audiencePerspective?.dimensions ?? []
  if (legacyAud.length > 0) {
    return legacyAud.slice(0, 5).map((dim, idx) => {
      const def = defs[idx]
      return {
        ...dim,
        weight: dim.weight ?? def?.weight,
        description: dim.description?.trim() || def?.description,
        feedback: dim.feedback?.trim() || def?.defaultFeedback || '',
      }
    })
  }

  return defs.map((def) => ({
    id: def.id,
    name: def.name,
    score: review.arScore,
    weight: def.weight,
    description: def.description,
    feedback: def.defaultFeedback,
  }))
}

// ============================================================================
// Stage Media Currency (Staleness Detection) Helpers
// ============================================================================

function simpleDeterministicHash(input: string): string {
  let hash = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export function buildStageInspectedUrlMap(args: {
  stage: FlowDirectorReviewStage
  shots: Array<{
    shotNumber: number
    startFrameUrl?: string | null
    endFrameUrl?: string | null
    videoClipUrl?: string | null
  }>
  renderedStreamUrl?: string | null
}): Record<string, string> {
  const map: Record<string, string> = {}
  if (args.stage === 'scene') {
    map.scene = (args.renderedStreamUrl || '').trim()
    return map
  }
  for (const shot of args.shots) {
    const key = `shot-${shot.shotNumber}`
    if (args.stage === 'stills') {
      const start = (shot.startFrameUrl || '').trim()
      const end = (shot.endFrameUrl || '').trim()
      map[key] = end ? `${start}|${end}` : start
    } else {
      map[key] = (shot.videoClipUrl || '').trim()
    }
  }
  return map
}

export function computeFlowDirectorStageMediaHash(args: {
  stage: FlowDirectorReviewStage
  shots: Array<{
    shotNumber: number
    startFrameUrl?: string | null
    endFrameUrl?: string | null
    videoClipUrl?: string | null
  }>
  renderedStreamUrl?: string | null
}): { mediaHash: string; inspectedShotUrls: Record<string, string> } {
  const inspectedShotUrls = buildStageInspectedUrlMap(args)
  const serialized = Object.keys(inspectedShotUrls)
    .sort()
    .map((k) => `${k}=${inspectedShotUrls[k]}`)
    .join('\n')
  return {
    mediaHash: `${args.stage}:${simpleDeterministicHash(serialized)}`,
    inspectedShotUrls,
  }
}

export function evaluateFlowDirectorReviewCurrency(args: {
  review: SceneVideoReviewResult | null | undefined
  stage: FlowDirectorReviewStage
  shots: Array<{
    shotNumber: number
    startFrameUrl?: string | null
    endFrameUrl?: string | null
    videoClipUrl?: string | null
  }>
  renderedStreamUrl?: string | null
}): {
  isOutdated: boolean
  changedCount: number
  summary?: string
} {
  const { review, stage, shots, renderedStreamUrl } = args
  if (!review || !review.mediaHash) {
    return { isOutdated: false, changedCount: 0 }
  }
  const current = computeFlowDirectorStageMediaHash({ stage, shots, renderedStreamUrl })
  if (current.mediaHash === review.mediaHash) {
    return { isOutdated: false, changedCount: 0 }
  }
  if (stage === 'scene') {
    return {
      isOutdated: true,
      changedCount: 1,
      summary: 'Scene MP4 updated since review',
    }
  }
  const prevUrls = review.inspectedShotUrls ?? {}
  const allKeys = new Set([...Object.keys(prevUrls), ...Object.keys(current.inspectedShotUrls)])
  let changedCount = 0
  for (const key of allKeys) {
    if ((prevUrls[key] || '') !== (current.inspectedShotUrls[key] || '')) {
      changedCount += 1
    }
  }
  const effectiveChanged = Math.max(1, changedCount)
  const noun = stage === 'stills' ? 'still' : 'clip'
  return {
    isOutdated: true,
    changedCount: effectiveChanged,
    summary: `${effectiveChanged} ${noun}${effectiveChanged === 1 ? '' : 's'} updated since review`,
  }
}

// ============================================================================
// Per-Language Review Storage Helpers
// ============================================================================

export function normalizeReviewLanguageCode(language?: string | null): string {
  return normalizeStreamLanguage(language || 'en')
}

export function inferReviewLanguageFromResult(
  review: SceneVideoReviewResult | null | undefined
): string {
  if (!review || typeof review !== 'object') return 'en'
  if (typeof review.reviewedLanguage === 'string' && review.reviewedLanguage.trim()) {
    return normalizeReviewLanguageCode(review.reviewedLanguage)
  }
  if (typeof review.reviewedStreamLabel === 'string') {
    const match = review.reviewedStreamLabel.match(/\(([a-zA-Z]{2,5})\)\s*$/)
    if (match?.[1]) {
      return normalizeReviewLanguageCode(match[1])
    }
  }
  return 'en'
}

/**
 * Return all saved per-language FlowDirector reviews for a scene, migrating any
 * legacy `scene.videoReview` entry into its corresponding language key.
 */
export function getSceneVideoReviewsMap(
  scene: Record<string, any> | null | undefined
): Record<string, SceneVideoReviewResult> {
  if (!scene || typeof scene !== 'object') return {}
  const map: Record<string, SceneVideoReviewResult> = {}

  const rawByLang = scene.videoReviewsByLanguage
  if (rawByLang && typeof rawByLang === 'object' && !Array.isArray(rawByLang)) {
    for (const [key, val] of Object.entries(rawByLang)) {
      if (val && typeof val === 'object' && typeof (val as any).arScore === 'number') {
        const langKey = normalizeReviewLanguageCode(key)
        map[langKey] = {
          ...(val as SceneVideoReviewResult),
          reviewedLanguage: langKey,
        }
      }
    }
  }

  const legacy = scene.videoReview as SceneVideoReviewResult | undefined
  if (legacy && typeof legacy === 'object' && typeof legacy.arScore === 'number') {
    const legacyLang = inferReviewLanguageFromResult(legacy)
    const existing = map[legacyLang]
    const existingMs = existing?.generatedAt ? Date.parse(existing.generatedAt) || 0 : 0
    const legacyMs = legacy.generatedAt ? Date.parse(legacy.generatedAt) || 0 : 0
    if (!existing || legacyMs > existingMs) {
      map[legacyLang] = {
        ...legacy,
        reviewedLanguage: legacyLang,
      }
    }
  }

  return map
}

/**
 * Retrieve the saved FlowDirector review for a specific language version of a scene.
 * Does NOT return an English review when asking for a non-English language (e.g. 'es').
 */
export function getSceneVideoReviewForLanguage(
  scene: Record<string, any> | null | undefined,
  language?: string | null
): SceneVideoReviewResult | null {
  const langKey = normalizeReviewLanguageCode(language)
  const map = getSceneVideoReviewsMap(scene)
  return map[langKey] ?? null
}

/**
 * Return all saved per-stage (`stills` | `clips` | `scene`) FlowDirector reviews
 * for a given scene and language, auto-migrating any legacy single-slot review
 * (`videoReviewsByLanguage[lang]` or `videoReview`) into its matching stage key.
 */
export function getSceneVideoReviewsByStageForLanguage(
  scene: Record<string, any> | null | undefined,
  language?: string | null
): Partial<Record<FlowDirectorReviewStage, SceneVideoReviewResult>> {
  if (!scene || typeof scene !== 'object') return {}
  const langKey = normalizeReviewLanguageCode(language)
  const out: Partial<Record<FlowDirectorReviewStage, SceneVideoReviewResult>> = {}

  const mergeEntry = (stage: FlowDirectorReviewStage, candidate: SceneVideoReviewResult) => {
    const existing = out[stage]
    const existingMs = existing?.generatedAt ? Date.parse(existing.generatedAt) || 0 : 0
    const candMs = candidate.generatedAt ? Date.parse(candidate.generatedAt) || 0 : 0
    if (!existing || candMs >= existingMs) {
      out[stage] = {
        ...candidate,
        reviewedLanguage: langKey,
        reviewedStage: stage,
      }
    }
  }

  const rawByStageRoot = scene.videoReviewsByStage
  if (rawByStageRoot && typeof rawByStageRoot === 'object' && !Array.isArray(rawByStageRoot)) {
    const langBucket = rawByStageRoot[langKey]
    if (langBucket && typeof langBucket === 'object' && !Array.isArray(langBucket)) {
      for (const [stageKey, val] of Object.entries(langBucket)) {
        if (val && typeof val === 'object' && typeof (val as any).arScore === 'number') {
          const normalizedStage = reviewStageFromSource(stageKey)
          mergeEntry(normalizedStage, val as SceneVideoReviewResult)
        }
      }
    }
  }

  // Migrate any legacy per-language single-slot review into its corresponding stage
  const legacyMap = getSceneVideoReviewsMap(scene)
  const legacyForLang = legacyMap[langKey]
  if (legacyForLang && typeof legacyForLang.arScore === 'number') {
    const stage = legacyForLang.reviewedStage ?? reviewStageFromSource(legacyForLang.reviewedSource)
    mergeEntry(stage, legacyForLang)
  }

  return out
}

/**
 * Retrieve the saved FlowDirector review for a specific language AND stage
 * (`stills` | `clips` | `scene`). Never leaks a Stills review when requesting Clips.
 */
export function getSceneVideoReviewForStage(
  scene: Record<string, any> | null | undefined,
  language: string | null | undefined,
  stage: FlowDirectorReviewStage
): SceneVideoReviewResult | null {
  const byStage = getSceneVideoReviewsByStageForLanguage(scene, language)
  return byStage[stage] ?? null
}

/**
 * Persist a FlowDirector review onto a scene keyed by BOTH language and stage
 * (`scene.videoReviewsByStage[lang][stage]`), while keeping legacy
 * `scene.videoReviewsByLanguage[lang]` and `scene.videoReview` updated for
 * backward compatibility.
 */
export function setSceneVideoReviewForStage<T extends Record<string, any>>(
  scene: T,
  language: string | undefined | null,
  stage: FlowDirectorReviewStage | undefined | null,
  review: SceneVideoReviewResult
): T {
  const langKey = normalizeReviewLanguageCode(language || review.reviewedLanguage)
  const resolvedStage: FlowDirectorReviewStage =
    stage ?? review.reviewedStage ?? reviewStageFromSource(review.reviewedSource)
  const stampedReview: SceneVideoReviewResult = {
    ...review,
    reviewedLanguage: langKey,
    reviewedStage: resolvedStage,
  }

  const existingByLang = getSceneVideoReviewsByStageForLanguage(scene, langKey)
  const existingStageRoot =
    scene?.videoReviewsByStage &&
    typeof scene.videoReviewsByStage === 'object' &&
    !Array.isArray(scene.videoReviewsByStage)
      ? scene.videoReviewsByStage
      : {}

  const nextStageRoot = {
    ...existingStageRoot,
    [langKey]: {
      ...existingByLang,
      [resolvedStage]: stampedReview,
    },
  }

  const withLegacy = setSceneVideoReviewForLanguage(scene, langKey, stampedReview)
  return {
    ...withLegacy,
    videoReviewsByStage: nextStageRoot,
  }
}

/**
 * Pick the highest-stage reviewed FlowDirector result for tab badge display
 * (`scene` -> `clips` -> `stills`) so the tab explicitly labels what the score is for
 * (e.g. `Stills 86`, `Clips 78`, `Scene 84`) and never collides with Script `AR`.
 */
export function getBestSceneFlowDirectorBadge(
  scene: Record<string, any> | null | undefined,
  language?: string | null
): {
  stage: FlowDirectorReviewStage
  stageLabel: string
  score: number
  toleranceTier?: FlowDirectorToleranceTier
  review: SceneVideoReviewResult
} | null {
  const byStage = getSceneVideoReviewsByStageForLanguage(scene, language)
  for (const stage of ['scene', 'clips', 'stills'] as const) {
    const rev = byStage[stage]
    if (rev && typeof rev.arScore === 'number') {
      return {
        stage,
        stageLabel: FLOWDIRECTOR_STAGE_LABELS[stage],
        score: rev.arScore,
        toleranceTier: rev.toleranceTier,
        review: rev,
      }
    }
  }
  return null
}

/**
 * Persist a FlowDirector review onto a scene for a specific language version,
 * maintaining `scene.videoReviewsByLanguage[langKey]` alongside `scene.videoReview`
 * for backward compatibility.
 */
export function setSceneVideoReviewForLanguage<T extends Record<string, any>>(
  scene: T,
  language: string | undefined | null,
  review: SceneVideoReviewResult
): T {
  const langKey = normalizeReviewLanguageCode(language || review.reviewedLanguage)
  const resolvedStage: FlowDirectorReviewStage =
    review.reviewedStage ?? reviewStageFromSource(review.reviewedSource)
  const stampedReview: SceneVideoReviewResult = {
    ...review,
    reviewedLanguage: langKey,
    reviewedStage: resolvedStage,
  }
  const existingMap = getSceneVideoReviewsMap(scene)
  const nextMap: Record<string, SceneVideoReviewResult> = {
    ...existingMap,
    [langKey]: stampedReview,
  }

  // Keep `scene.videoReview` pointing to the English master review if one exists,
  // or to the newly saved review if no English review exists or if English was just reviewed.
  const currentLegacyLang = inferReviewLanguageFromResult(scene?.videoReview)
  const shouldUpdateLegacyPointer =
    langKey === 'en' || !scene?.videoReview || currentLegacyLang === langKey

  return {
    ...scene,
    videoReviewsByLanguage: nextMap,
    videoReview: shouldUpdateLegacyPointer ? stampedReview : scene.videoReview,
  }
}

// ============================================================================
// Pure Helper Functions
// ============================================================================

const PATCH_STRING_KEYS = [
  'actionFraming',
  'actionDescription',
  'shotType',
  'cameraAngle',
  'frozenMoment',
  'startFrame',
  'clipAction',
  'endFrame',
  'blocking',
  'gaze',
  'emotion',
  'propInteraction',
  'lightingAccent',
  'cameraMovement',
  'audioCue',
] as const

/**
 * Normalize a raw object into a valid `StillDirectorPatch`, dropping empty fields.
 */
export function normalizeRecommendationShotPatch(
  raw: unknown
): StillDirectorPatch | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const source = raw as Record<string, unknown>
  const patch: StillDirectorPatch = {}
  let hasField = false

  for (const key of PATCH_STRING_KEYS) {
    const val = source[key]
    if (typeof val === 'string' && val.trim().length > 0) {
      patch[key] = val.trim()
      hasField = true
    }
  }

  if (typeof source.transition === 'string') {
    const upper = source.transition.trim().toUpperCase()
    if (['CUT', 'CONTINUE', 'DISSOLVE', 'FADE', 'MATCH_CUT'].includes(upper)) {
      patch.transition = upper as StillDirectorPatch['transition']
      hasField = true
    }
  }

  if (Array.isArray(source.castInFrame)) {
    const cast = source.castInFrame
      .map((item) => String(item ?? '').trim())
      .filter(Boolean)
    if (cast.length > 0) {
      patch.castInFrame = cast
      hasField = true
    }
  }

  if (Array.isArray(source.keyProps)) {
    const props = source.keyProps
      .map((item) => String(item ?? '').trim())
      .filter(Boolean)
    if (props.length > 0) {
      patch.keyProps = props
      hasField = true
    }
  }

  return hasField ? patch : undefined
}

/**
 * Merge two `StillDirectorPatch` objects (e.g., AI-refined patch over recommendation's baseline patch).
 */
export function mergeShotDirectorPatches(
  base: StillDirectorPatch | undefined,
  override: StillDirectorPatch | undefined
): StillDirectorPatch {
  if (!base && !override) return {}
  if (!base) return { ...override }
  if (!override) return { ...base }
  const merged: StillDirectorPatch = { ...base }
  for (const key of PATCH_STRING_KEYS) {
    const val = override[key]
    if (typeof val === 'string' && val.trim().length > 0) {
      merged[key] = val.trim()
    }
  }
  if (override.transition) merged.transition = override.transition
  if (Array.isArray(override.castInFrame) && override.castInFrame.length > 0) {
    merged.castInFrame = override.castInFrame
  }
  if (Array.isArray(override.keyProps) && override.keyProps.length > 0) {
    merged.keyProps = override.keyProps
  }
  return merged
}

/**
 * Resolve the target `SceneBeat` for a recommendation by `beatId`, `segmentId`, or 1-based `shotNumber`.
 */
export function resolveBeatForRecommendation(
  scene: Record<string, unknown> | undefined,
  recommendation: Pick<SceneVideoRecommendation, 'beatId' | 'segmentId' | 'shotNumber'>,
  segments?: Array<{ segmentId: string; beatId?: string; sequenceIndex?: number }>
): { beat: SceneBeat; beatIndex: number } | null {
  if (!scene) return null
  const beats = getSceneBeats(scene)
  if (beats.length === 0) return null

  if (recommendation.beatId) {
    const idx = beats.findIndex((b) => b.beatId === recommendation.beatId)
    if (idx >= 0) return { beat: beats[idx], beatIndex: idx }
  }

  if (recommendation.segmentId && Array.isArray(segments)) {
    const seg = segments.find((s) => s.segmentId === recommendation.segmentId)
    if (seg?.beatId) {
      const idx = beats.findIndex((b) => b.beatId === seg.beatId)
      if (idx >= 0) return { beat: beats[idx], beatIndex: idx }
    }
  }

  const activeBeats = beats
    .map((beat, beatIndex) => ({ beat, beatIndex }))
    .filter(({ beat }) => !isBeatExcluded(beat))

  if (typeof recommendation.shotNumber === 'number' && recommendation.shotNumber >= 1) {
    const targetActive = activeBeats[recommendation.shotNumber - 1]
    if (targetActive) return targetActive
    const fallbackIdx = recommendation.shotNumber - 1
    if (beats[fallbackIdx]) return { beat: beats[fallbackIdx], beatIndex: fallbackIdx }
  }

  return null
}

/**
 * Apply one or more Shot Director recommendations onto `scenes`, updating `beatDirection`,
 * `storyboardImagePrompt` (`framePrompt`), and `segment.videoPrompt` via `saveDirectorPatchToScenes`.
 * Also merges any `negativePromptAdditions` onto matching scene segments.
 */
export function applyShotDirectorRecommendationsToScenes(args: {
  scenes: any[]
  sceneIdx: number
  recommendations: Array<{
    recommendation: SceneVideoRecommendation
    resolvedPatch?: StillDirectorPatch
  }>
  characters: Array<{ id?: string; name: string; referenceImage?: string; type?: string }>
  locationReferences: Array<{ id: string }>
  objectReferences: Array<{ id: string; name: string }>
  promptComposition?: { artStyleAnchor?: string; lookbook?: ProjectLookbook }
  segments?: Array<{ segmentId: string; beatId?: string; sequenceIndex?: number }>
}): {
  scenes: any[]
  appliedIds: string[]
  updatedBeatIds: string[]
  segmentPromptUpdates: Array<{
    segmentId: string
    beatId: string
    videoPrompt?: string
    negativePrompt?: string
  }>
} {
  let workingScenes = Array.isArray(args.scenes) ? [...args.scenes] : []
  const appliedIds: string[] = []
  const updatedBeatIds: string[] = []
  const segmentPromptUpdates: Array<{
    segmentId: string
    beatId: string
    videoPrompt?: string
    negativePrompt?: string
  }> = []

  if (!workingScenes[args.sceneIdx]) {
    return { scenes: workingScenes, appliedIds, updatedBeatIds, segmentPromptUpdates }
  }

  for (const item of args.recommendations) {
    const { recommendation, resolvedPatch } = item
    if (recommendation.target !== 'shot_director') continue

    const scene = workingScenes[args.sceneIdx]
    const resolved = resolveBeatForRecommendation(scene, recommendation, args.segments)
    if (!resolved) continue

    const { beat } = resolved
    const effectivePatch = mergeShotDirectorPatches(recommendation.shotPatch, resolvedPatch)

    // Fold videoMotionGuidance into clipAction so motion-specific FlowDirector guidance
    // reaches clip prompt compilation instead of being discarded.
    const motionGuidance = recommendation.videoMotionGuidance?.trim()
    if (motionGuidance) {
      const existingClipAction = effectivePatch.clipAction?.trim() || beat.beatDirection?.clipAction?.trim() || ''
      if (!existingClipAction) {
        effectivePatch.clipAction = motionGuidance
      } else if (!existingClipAction.toLowerCase().includes(motionGuidance.toLowerCase().slice(0, 28))) {
        effectivePatch.clipAction = `${existingClipAction.replace(/[. ]*$/, '')}. ${motionGuidance}`
      }
    }

    // Ensure if only directorInstruction was provided without structured fields,
    // we still fold it into blocking or actionFraming so direction updates deterministically.
    if (
      Object.keys(effectivePatch).length === 0 &&
      recommendation.directorInstruction.trim().length > 0
    ) {
      effectivePatch.blocking = recommendation.directorInstruction.trim()
    }

    if (Object.keys(effectivePatch).length === 0) continue

    const directedBeat: SceneBeat = {
      ...beat,
      actionDescription:
        effectivePatch.actionDescription?.trim() || beat.actionDescription,
      beatDirection: directionFromDirectorPatch(
        beat.beatDirection,
        effectivePatch,
        args.characters
      ),
    }

    const appliedAtIso = new Date().toISOString()
    workingScenes = saveDirectorPatchToScenes({
      scenes: workingScenes,
      sceneIdx: args.sceneIdx,
      beatId: beat.beatId,
      patch: effectivePatch,
      generatedBy: 'director',
      flowDirectorAppliedAt: appliedAtIso,
      referenceSelection: boundBeatReferenceSelection({
        scene,
        beat,
        directedBeat,
        sceneIdx: args.sceneIdx,
        characters: args.characters,
        locationReferences: args.locationReferences,
        objectReferences: args.objectReferences,
      }),
      characters: args.characters,
      objectReferences: args.objectReferences,
      promptComposition: args.promptComposition,
    })

    // Check updated scene segments and merge negativePromptAdditions if provided
    const updatedScene = workingScenes[args.sceneIdx]
    const updatedBeats = getSceneBeats(updatedScene)
    const updatedBeat = updatedBeats.find((b) => b.beatId === beat.beatId)
    const updatedVideoPrompt =
      updatedBeat?.beatDirection?.videoPrompt?.trim() || undefined

    const negAdditions = recommendation.negativePromptAdditions?.trim()
    if (Array.isArray(updatedScene?.segments)) {
      const nextSegments = updatedScene.segments.map((seg: any) => {
        if (seg?.beatId !== beat.beatId && seg?.segmentId !== recommendation.segmentId) {
          return seg
        }
        const existingNeg = typeof seg.negativePrompt === 'string' ? seg.negativePrompt.trim() : ''
        const mergedNeg = negAdditions
          ? existingNeg
            ? existingNeg.includes(negAdditions)
              ? existingNeg
              : `${existingNeg}, ${negAdditions}`
            : negAdditions
          : existingNeg || undefined
        const nextVideoPrompt = updatedVideoPrompt || seg.videoPrompt
        segmentPromptUpdates.push({
          segmentId: seg.segmentId,
          beatId: beat.beatId,
          videoPrompt: nextVideoPrompt,
          negativePrompt: mergedNeg,
        })
        return {
          ...seg,
          isStale: true,
          ...(nextVideoPrompt ? { videoPrompt: nextVideoPrompt, generatedPrompt: nextVideoPrompt } : {}),
          ...(mergedNeg ? { negativePrompt: mergedNeg } : {}),
        }
      })
      workingScenes[args.sceneIdx] = {
        ...updatedScene,
        segments: nextSegments,
      }
    } else if (Array.isArray(args.segments)) {
      const matchSeg = args.segments.find(
        (s) => s.beatId === beat.beatId || s.segmentId === recommendation.segmentId
      )
      if (matchSeg) {
        segmentPromptUpdates.push({
          segmentId: matchSeg.segmentId,
          beatId: beat.beatId,
          videoPrompt: updatedVideoPrompt,
          negativePrompt: negAdditions,
        })
      }
    }

    appliedIds.push(recommendation.id)
    if (!updatedBeatIds.includes(beat.beatId)) {
      updatedBeatIds.push(beat.beatId)
    }
  }

  return {
    scenes: workingScenes,
    appliedIds,
    updatedBeatIds,
    segmentPromptUpdates,
  }
}

// ============================================================================
// Shot-Level FlowDirector Auto-Fix Synthesis & Resolution Helpers
// ============================================================================

export const FLOWDIRECTOR_LOW_SHOT_SCORE_THRESHOLD = 85

export interface FlowDirectorShotFix {
  beatId?: string
  shotNumber: number
  score: number
  status: ShotReviewAssessment['status']
  isLowScore: boolean
  instruction: string
  causes: string[]
  patch?: StillDirectorPatch
  recommendationIds: string[]
  reviewGeneratedAt?: string
  applied: boolean
}

const DEFECT_CLAUSE_PATTERN =
  /\b(?:drift\w*|degrad\w*|jitter\w*|blur\w*|flicker\w*|artifact\w*|morph\w*|garbl\w*|gibberish|distort\w*|clip(?:ping|ped)?|cut\s*off|missing|lack\w*|inconsist\w*|mismatch\w*|incorrect\w*|wrong|weak\w*|unstabl\w*|frozen|stiff\w*|static|offset\w*|underexpos\w*|overexpos\w*|washed\s*out|muddy|pixelat\w*|noise|grainy|warping|unreadable|illegible|sloppy|jump\w*|pop\w*|violat\w*|deviat\w*|fail\w*|issue\w*|problem\w*|poor\w*|needs?\s+(?:fix|work|improv|adjust|refin)|too\s+(?:fast|slow|dark|bright|tight|loose)|out\s+of\s+sync|not\s+(?:clear|visible|accurate|match\w*|align\w*)|does\s+not|doesn't|fails\s+to|unable\s+to|obstruct\w*|extra\s+(?:object|person|limb|finger|hand)|duplicate\w*|hallucinat\w*|smear\w*|tear\w*|shimmer\w*|strobe\w*)/i

const NEGATED_NON_DEFECT_PATTERN =
  /\b(?:no|without|zero|free\s+of)\s+(?:significant\s+|major\s+|noticeable\s+|critical\s+)?(?:jitter|drift|degrad\w*|artifact\w*|blur\w*|flicker\w*|issue\w*|problem\w*|anomal\w*|defect\w*|error\w*)/i

const PURELY_POSITIVE_CLAUSE_PATTERN =
  /\b(?:maintains?|matches?|matching|accurate\w*|displays?\s+required|consistent\w*|clean\w*|sharp\w*|crisp\w*|well[- ]lit|good|solid|strong|cohesiv\w*|natural\w*|fluid\w*|smooth\w*|proper\w*|faithful\w*|intact|stays?\s+consistent|holds?\s+steady|persists?\s+accurately|passes?)\b/i

function splitFeedbackClauses(note: string): string[] {
  const normalized = note.replace(/\s+/g, ' ').trim()
  if (!normalized) return []
  const coarseParts = normalized
    .split(/(?:;\s*|\.\s+|\s*[—–]\s*|,\s*but\s+|\s+\bbut\b\s+|,\s*however\s+|;\s*however\s+|,\s*although\s+|,\s*yet\s+)/i)
    .map((part) => part.replace(/^[.,;:\s]+|[.,;:\s]+$/g, '').trim())
    .filter(Boolean)

  const clauses: string[] = []
  for (const part of coarseParts) {
    const whileMatch = part.match(/^(.+?),\s+while\s+(.+)$/i)
    if (
      whileMatch &&
      (PURELY_POSITIVE_CLAUSE_PATTERN.test(whileMatch[1]) || DEFECT_CLAUSE_PATTERN.test(whileMatch[2]))
    ) {
      clauses.push(whileMatch[1].trim(), whileMatch[2].trim())
    } else {
      clauses.push(part)
    }
  }
  return clauses
}

function isClausePurelyPositive(clause: string): boolean {
  const cleaned = clause.trim()
  if (!cleaned) return true
  if (NEGATED_NON_DEFECT_PATTERN.test(cleaned)) return true
  if (DEFECT_CLAUSE_PATTERN.test(cleaned)) return false
  return PURELY_POSITIVE_CLAUSE_PATTERN.test(cleaned)
}

/**
 * Extract concrete low-score / defect clauses from FlowDirector's shot feedback notes
 * (`Script Compliance`, `Visual & Motion`, `Continuity`), filtering out purely positive remarks.
 */
export function extractLowScoreCauseClauses(
  shot: Pick<
    ShotReviewAssessment,
    | 'score'
    | 'scriptComplianceScore'
    | 'status'
    | 'scriptComplianceNote'
    | 'visualQualityNote'
    | 'continuityNote'
  >
): Array<{ area: string; clause: string }> {
  const notes: Array<{ area: string; text?: string }> = [
    { area: 'Script Compliance', text: shot.scriptComplianceNote },
    { area: 'Visual & Motion', text: shot.visualQualityNote },
    { area: 'Continuity', text: shot.continuityNote },
  ]
  const lowScore =
    shot.status !== 'pass' ||
    shot.score < FLOWDIRECTOR_LOW_SHOT_SCORE_THRESHOLD ||
    shot.scriptComplianceScore < FLOWDIRECTOR_LOW_SHOT_SCORE_THRESHOLD

  const explicitDefects: Array<{ area: string; clause: string }> = []
  const nonPositiveFallback: Array<{ area: string; clause: string }> = []

  for (const note of notes) {
    if (!note.text?.trim()) continue
    for (const clause of splitFeedbackClauses(note.text)) {
      if (NEGATED_NON_DEFECT_PATTERN.test(clause)) continue
      if (DEFECT_CLAUSE_PATTERN.test(clause)) {
        explicitDefects.push({ area: note.area, clause })
      } else if (lowScore && !isClausePurelyPositive(clause)) {
        nonPositiveFallback.push({ area: note.area, clause })
      }
    }
  }

  return explicitDefects.length > 0 ? explicitDefects : nonPositiveFallback
}

function shotMatchesBeatOrNumber(
  candidate: { beatId?: string; segmentId?: string; shotNumber?: number },
  target: { beatId?: string; segmentId?: string; shotNumber?: number }
): boolean {
  if (target.beatId && candidate.beatId && candidate.beatId === target.beatId) return true
  if (target.segmentId && candidate.segmentId && candidate.segmentId === target.segmentId) return true
  if (
    typeof target.shotNumber === 'number' &&
    typeof candidate.shotNumber === 'number' &&
    candidate.shotNumber === target.shotNumber
  ) {
    return true
  }
  return false
}

/**
 * Build a clear, actionable Shot Director instruction to fix the cause(s) of a low score
 * on a shot while keeping passing visual, script, and continuity traits intact.
 */
export function synthesizeFlowDirectorShotFixInstruction(args: {
  shot: ShotReviewAssessment
  anomalies?: SceneVideoAnomaly[]
  recommendations?: SceneVideoRecommendation[]
  toleranceTier?: FlowDirectorToleranceTier
}): { instruction: string; causes: string[] } | null {
  const { shot, anomalies = [], recommendations = [], toleranceTier } = args
  const shotThreshold = toleranceTier
    ? FLOWDIRECTOR_TOLERANCE_PRESETS[toleranceTier].shotFixThreshold
    : FLOWDIRECTOR_LOW_SHOT_SCORE_THRESHOLD
  const shotAnomalies = anomalies.filter(
    (anom) =>
      shot.anomalyIds.includes(anom.id) ||
      shotMatchesBeatOrNumber(anom, {
        beatId: shot.beatId,
        segmentId: shot.segmentId,
        shotNumber: shot.shotNumber,
      })
  )
  const matchingRecs = recommendations.filter(
    (rec) =>
      rec.target === 'shot_director' &&
      !rec.applied &&
      shotMatchesBeatOrNumber(rec, {
        beatId: shot.beatId,
        segmentId: shot.segmentId,
        shotNumber: shot.shotNumber,
      })
  )

  const extractedClauses = extractLowScoreCauseClauses(shot)
  const causes: string[] = []
  const seenLower = new Set<string>()
  const pushCause = (label: string) => {
    const trimmed = label.trim()
    const key = trimmed.toLowerCase()
    if (!trimmed || seenLower.has(key)) return
    seenLower.add(key)
    causes.push(trimmed)
  }

  for (const entry of extractedClauses) {
    pushCause(`${entry.area}: ${entry.clause}`)
  }
  for (const anom of shotAnomalies) {
    const text = (anom.description || anom.title || '').trim()
    if (text) pushCause(text)
  }

  const isLowScore =
    shot.status !== 'pass' ||
    shot.score < shotThreshold ||
    shot.scriptComplianceScore < shotThreshold ||
    shotAnomalies.length > 0 ||
    matchingRecs.length > 0 ||
    extractedClauses.length > 0 ||
    Boolean(shot.fixInstruction?.trim())

  if (!isLowScore) return null

  const explicitFix = shot.fixInstruction?.trim()
  const recInstructions = matchingRecs
    .map((r) => r.directorInstruction?.trim())
    .filter((text): text is string => Boolean(text))

  if (explicitFix) {
    const extras = recInstructions.filter(
      (instr) => !explicitFix.toLowerCase().includes(instr.toLowerCase())
    )
    const combined = extras.length > 0 ? `${explicitFix} ${extras.join(' ')}` : explicitFix
    return { instruction: combined.trim(), causes }
  }

  if (recInstructions.length > 0) {
    const base = recInstructions.join(' ')
    const unmentionedClauses = extractedClauses.filter(
      ({ clause }) => !base.toLowerCase().includes(clause.toLowerCase().slice(0, 24))
    )
    if (unmentionedClauses.length > 0) {
      const detail = unmentionedClauses.map((c) => `${c.clause} (${c.area})`).join('; ')
      return {
        instruction: `${base.replace(/[. ]*$/, '')}. Also fix: ${detail}.`,
        causes,
      }
    }
    return { instruction: base, causes }
  }

  if (extractedClauses.length > 0) {
    const issueSummary = extractedClauses
      .map((entry) => `${entry.clause} (${entry.area})`)
      .join('; ')
    return {
      instruction: `Fix FlowDirector issues for Shot #${shot.shotNumber} (Score ${shot.score}/100): Resolve ${issueSummary}. Keep passing framing, lighting, and continuity intact.`,
      causes,
    }
  }

  if (shotAnomalies.length > 0) {
    const anomalySummary = shotAnomalies
      .map((a) => (a.description || a.title).trim())
      .filter(Boolean)
      .join('; ')
    return {
      instruction: `Fix FlowDirector anomalies for Shot #${shot.shotNumber} (Score ${shot.score}/100): ${anomalySummary}.`,
      causes,
    }
  }

  return {
    instruction: `Refine Shot #${shot.shotNumber} direction to improve FlowDirector score (${shot.score}/100) — sharpen script beat compliance, visual clarity, and continuity.`,
    causes,
  }
}

/**
 * Resolve actionable Shot Director fix instructions and optional patch for a specific shot
 * within a FlowDirector `SceneVideoReviewResult`.
 */
export function resolveFlowDirectorShotFix(args: {
  review: SceneVideoReviewResult | null | undefined
  shot?: ShotReviewAssessment | null
  beatId?: string
  segmentId?: string
  shotNumber?: number
  onlyUnapplied?: boolean
  toleranceTier?: FlowDirectorToleranceTier
}): FlowDirectorShotFix | null {
  const { review, beatId, segmentId, shotNumber, onlyUnapplied = false, toleranceTier } = args
  if (!review) return null
  const effectiveTier = toleranceTier ?? review.toleranceTier
  const shotThreshold = effectiveTier
    ? FLOWDIRECTOR_TOLERANCE_PRESETS[effectiveTier].shotFixThreshold
    : FLOWDIRECTOR_LOW_SHOT_SCORE_THRESHOLD

  const shot =
    args.shot ??
    review.shotBreakdown?.find((s) =>
      shotMatchesBeatOrNumber(s, { beatId, segmentId, shotNumber })
    ) ??
    null

  if (!shot) return null

  const shotRecs = (review.recommendations ?? []).filter(
    (rec) =>
      rec.target === 'shot_director' &&
      shotMatchesBeatOrNumber(rec, {
        beatId: shot.beatId || beatId,
        segmentId: shot.segmentId || segmentId,
        shotNumber: shot.shotNumber || shotNumber,
      })
  )

  const unappliedRecs = shotRecs.filter((r) => !r.applied)
  const recsApplied = shotRecs.length > 0 && unappliedRecs.length === 0
  const applied = Boolean(shot.fixApplied || recsApplied)
  if (onlyUnapplied && applied) return null

  const synthesized = synthesizeFlowDirectorShotFixInstruction({
    shot,
    anomalies: review.anomalies ?? [],
    recommendations: review.recommendations ?? [],
    toleranceTier: effectiveTier,
  })
  if (!synthesized) return null

  const primaryPatch = unappliedRecs
    .map((r) => normalizeRecommendationShotPatch(r.shotPatch))
    .find((p): p is StillDirectorPatch => Boolean(p))

  return {
    beatId: shot.beatId || beatId,
    shotNumber: shot.shotNumber,
    score: shot.score,
    status: shot.status,
    isLowScore:
      shot.status !== 'pass' ||
      shot.score < shotThreshold ||
      shot.scriptComplianceScore < shotThreshold,
    instruction: synthesized.instruction,
    causes: synthesized.causes,
    patch: primaryPatch,
    recommendationIds: unappliedRecs.map((r) => r.id),
    reviewGeneratedAt: review.generatedAt,
    applied,
  }
}

/**
 * Look up the active FlowDirector fix instructions for a `SceneBeat` on a scene
 * (for auto-populating Shot Director whenever a shot scored poorly or has unresolved issues).
 */
export function resolveFlowDirectorShotFixForBeat(args: {
  scene: Record<string, any> | null | undefined
  beatId: string
  shotNumber?: number
  language?: string | null
}): FlowDirectorShotFix | null {
  const { scene, beatId, shotNumber, language } = args
  if (!scene || !beatId) return null

  const review =
    getSceneVideoReviewForLanguage(scene, language || 'en') ??
    getSceneVideoReviewForLanguage(scene, 'en')
  if (!review) return null

  const beats = getSceneBeats(scene)
  const beat = beats.find((b) => b.beatId === beatId)
  const appliedAt = beat?.beatDirection?.flowDirectorAppliedAt
  if (appliedAt && review.generatedAt) {
    const appliedMs = Date.parse(appliedAt)
    const reviewMs = Date.parse(review.generatedAt)
    if (Number.isFinite(appliedMs) && Number.isFinite(reviewMs) && appliedMs >= reviewMs) {
      return null
    }
  }

  return resolveFlowDirectorShotFix({
    review,
    beatId,
    shotNumber,
    onlyUnapplied: true,
  })
}

/**
 * Mark matching FlowDirector shot assessments & recommendations as applied on a scene
 * after Shot Director saves or refines the beat.
 */
export function markFlowDirectorShotFixAppliedOnScene<T extends Record<string, any>>(
  scene: T,
  beatId: string,
  language?: string | null
): T {
  if (!scene || typeof scene !== 'object' || !beatId) return scene
  const nowIso = new Date().toISOString()
  const reviewsMap = getSceneVideoReviewsMap(scene)
  const targetLang = language ? normalizeReviewLanguageCode(language) : null
  let nextScene: T = { ...scene }

  const markReview = (rev: SceneVideoReviewResult): SceneVideoReviewResult => ({
    ...rev,
    shotBreakdown: (rev.shotBreakdown ?? []).map((shot) =>
      shot.beatId === beatId ? { ...shot, fixApplied: true, fixAppliedAt: nowIso } : shot
    ),
    recommendations: (rev.recommendations ?? []).map((rec) =>
      rec.target === 'shot_director' && rec.beatId === beatId && !rec.applied
        ? { ...rec, applied: true, appliedAt: nowIso }
        : rec
    ),
  })

  for (const [langKey, rev] of Object.entries(reviewsMap)) {
    if (targetLang && langKey !== targetLang && langKey !== 'en') continue
    nextScene = setSceneVideoReviewForLanguage(nextScene, langKey, markReview(rev))
  }

  const stageLangs = new Set<string>(Object.keys(reviewsMap))
  if (
    scene.videoReviewsByStage &&
    typeof scene.videoReviewsByStage === 'object' &&
    !Array.isArray(scene.videoReviewsByStage)
  ) {
    for (const k of Object.keys(scene.videoReviewsByStage)) stageLangs.add(k)
  }
  for (const langKey of stageLangs) {
    if (targetLang && langKey !== targetLang && langKey !== 'en') continue
    const byStage = getSceneVideoReviewsByStageForLanguage(nextScene, langKey)
    for (const [stageKey, rev] of Object.entries(byStage)) {
      if (!rev) continue
      nextScene = setSceneVideoReviewForStage(
        nextScene,
        langKey,
        stageKey as FlowDirectorReviewStage,
        markReview(rev)
      )
    }
  }

  return nextScene
}

/**
 * Format human-readable category labels for anomalies and recommendations.
 */
export const ANOMALY_CATEGORY_LABELS: Record<AnomalyCategory, string> = {
  identity_drift: 'Character Identity Drift',
  wardrobe_mismatch: 'Wardrobe Continuity',
  prop_inconsistency: 'Prop Inconsistency',
  axis_180_violation: '180° Axis / Eyeline Violation',
  morphing_artifact: 'Morphing / Anatomy Artifact',
  frozen_motion: 'Dead / Frozen Motion',
  gibberish_text: 'Hallucinated Text / Signage',
  lighting_jump: 'Lighting / Exposure Jump',
  script_deviation: 'Script / Action Deviation',
  audio_sync_mismatch: 'Audio / Lip-Sync Drift',
  framing_clipping: 'Framing / Subject Clipping',
}

export const RECOMMENDATION_CATEGORY_LABELS: Record<RecommendationCategory, string> = {
  visual_prompt: 'Visual & Frame Prompt',
  camera_blocking: 'Camera & Blocking',
  continuity_fix: 'Continuity & References',
  motion_retake: 'Motion & Clip Retake',
  script_pacing: 'Script & Pacing',
  dialogue_polish: 'Dialogue Polish',
  audio_sync: 'Audio & Timing Sync',
}
