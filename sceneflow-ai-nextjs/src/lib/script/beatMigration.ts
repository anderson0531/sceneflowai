/**
 * Beat-first pipeline migration: flat scenes ↔ ordered beats[] timeline.
 */

import { toCanonicalName } from '@/lib/character/canonical'
import { isCreditsScene, isTitleOrCinematicScene } from '@/lib/script/sceneClassification'
import {
  NARRATOR_CHARACTER,
  NARRATOR_CHARACTER_ID,
  type BeatDirection,
  type BeatDirectionSource,
  type BeatDirectionTransition,
  type BeatKind,
  type BeatReferenceSelection,
  type SceneBeat,
  type SceneMovement,
  type SceneMusicCue,
  type StoryboardReferenceStatus,
  type StoryboardStatus,
} from '@/lib/script/segmentTypes'
import { mintLineId } from '@/lib/script/segmentScript'
import {
  applySpokenDurationMargin,
  estimateSpokenDurationSeconds,
  planDialogueLineSplits,
  VEO_DIALOGUE_CLIP_MAX_SEC,
} from '@/lib/scene/dialogueSegmentSplit'
import { applyDerivedSfxToScene } from '@/lib/script/deriveSfxFromSceneContent'
import { dedupeRedundantActionBeats } from '@/lib/script/actionBeatDedupe'
import {
  clampKling45Duration,
  parseBeatKlingReason,
  parseBeatProductionLane,
} from '@/lib/script/klingActionDirectives'
import {
  applyDirectionCoverageToBeats,
  backfillBeatDirectionsOnScene,
} from '@/lib/script/beatDirectionDerive'
import {
  beatStillDirectionFingerprint,
  beatStillImageStamp,
  storedStillDirectionContentMatches,
  storedStillDirectionKeyMatches,
} from '@/lib/script/beatDirectionFingerprint'
import {
  assignStillUrl,
  BEAT_ACTION_START_STILL_SLOT,
  BEAT_END_STILL_SLOT,
  BEAT_START_STILL_SLOT,
  DIALOGUE_STILL_SLOT,
  restoredStillTier,
  SCENE_STILL_SLOT,
  type MediaVersionSource,
  type StillSlotSpec,
} from '@/lib/storyboard/mediaVersions'
import {
  applySceneMovements,
  ensureSceneMovements,
  getSceneMovements,
  parsePersistedSceneMovements,
} from '@/lib/script/sceneMovements'
import {
  ensureSceneMusicCues,
  parsePersistedMusicCues,
} from '@/lib/script/sceneMusicCues'
import {
  generateSceneContentHash,
  stampSceneDirectionContentHash,
} from '@/lib/utils/contentHash'
import {
  isLiveStudioBeat,
  isValidShotCaptureMode,
  normalizeLiveShotDirection,
} from '@/lib/production/productionStrategy'

const BEAT_MIGRATION_FLAG = 'beatsMigratedAt'
const START_FRAME_ONLY_MIGRATION_FLAG = 'startFrameOnlyMigrationAt'
const BEAT_DIRECTION_MIGRATION_FLAG = 'beatDirectionMigratedAt'
const BEAT_SET_CONTEXT_MIGRATION_FLAG = 'beatSetContextMigratedAt'
const BEAT_DURATION_SEC = 15
/** Same ceiling as MAX_BEATS_PER_SCENE in sceneDecomposition (avoid a circular import). */
const MAX_DERIVED_BEATS = 18

/** True when a beat is excluded from image/video/render (audio preserved for spoken beats). */
export function isBeatExcluded(beat: SceneBeat | null | undefined): boolean {
  return beat?.excluded === true
}

type SceneDirectionShape = {
  sceneDescription?: string
  camera?: { shots?: string[]; angle?: string; movement?: string; focus?: string }
  lighting?: {
    overallMood?: string
    timeOfDay?: string
    colorTemperature?: string
    keyLight?: string
  }
  scene?: { location?: string; keyProps?: string[]; atmosphere?: string }
  talent?: { blocking?: string; keyActions?: string[]; emotionalBeat?: string }
  audio?: { priorities?: string; considerations?: string }
}

export function mintBeatId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `bt_${crypto.randomUUID().slice(0, 12)}`
  }
  return `bt_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
}

const BEAT_DIRECTION_TRANSITIONS: readonly BeatDirectionTransition[] = [
  'CUT',
  'CONTINUE',
  'DISSOLVE',
  'FADE',
  'MATCH_CUT',
]
const BEAT_DIRECTION_SOURCES: readonly BeatDirectionSource[] = [
  'llm',
  'planner',
  'derived',
  'user',
  'director',
]

function trimmedString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed ? trimmed : undefined
}

function normalizeTransition(value: unknown): BeatDirectionTransition | undefined {
  const s = trimmedString(value)
  if (!s) return undefined
  const upper = s.toUpperCase().replace(/[\s-]+/g, '_')
  return (BEAT_DIRECTION_TRANSITIONS as readonly string[]).includes(upper)
    ? (upper as BeatDirectionTransition)
    : undefined
}

function normalizeSource(value: unknown): BeatDirectionSource | undefined {
  const s = trimmedString(value)
  if (!s) return undefined
  const lower = s.toLowerCase()
  return (BEAT_DIRECTION_SOURCES as readonly string[]).includes(lower)
    ? (lower as BeatDirectionSource)
    : undefined
}

/**
 * Trim, drop empties and dedupe a list field.
 *
 * `keepEmpty` is for fields where an empty list says something the absent field
 * does not — `castInFrame: []` is "nobody on camera", where a missing
 * `castInFrame` is a record written before the field existed.
 */
function normalizeStringArray(
  value: unknown,
  options: { keepEmpty?: boolean } = {}
): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    const s = trimmedString(item)
    if (!s) continue
    const key = s.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(s)
  }
  if (out.length > 0) return out
  return options.keepEmpty ? [] : undefined
}

const SPOKEN_DELIVERY_CLAUSE_RE =
  /(?:,\s*)?\b(?:(?:as|while)\s+(?:he|she|they)\s+)?(?:deliver(?:s|ing)|speak(?:s|ing)|say(?:s|ing)|utter(?:s|ing)|recit(?:es|ing))(?:\s+the\s+(?:line|words|dialogue|phrase))?\s*:?\s*(?:"[^"\n]{3,}"|“[^”\n]{3,}”|'[^'\n]{3,}')/gi

/**
 * Strips spoken dialogue delivery clauses (e.g. `delivering the line: "..."`)
 * from visual staging fields (`frozenMoment`, `startFrame`, `clipAction`, `endFrame`)
 * while preserving genuine physical inscriptions/signage.
 */
export function stripSpokenDeliveryClause(value?: string | null): string | undefined {
  const raw = trimmedString(value)
  if (!raw) return undefined
  if (!SPOKEN_DELIVERY_CLAUSE_RE.test(raw)) {
    SPOKEN_DELIVERY_CLAUSE_RE.lastIndex = 0
    return raw
  }
  SPOKEN_DELIVERY_CLAUSE_RE.lastIndex = 0
  const endedWithTerminalPunctuation = /[.!?]["”']?$/.test(raw)
  let cleaned = raw
    .replace(SPOKEN_DELIVERY_CLAUSE_RE, '')
    .replace(/\s+([.,;!?])/g, '$1')
    .replace(/([.,;])\s*\1+/g, '$1')
    .replace(/,\s*\./g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim()
  if (!cleaned) return raw
  if (endedWithTerminalPunctuation && !/[.!?]$/.test(cleaned)) {
    cleaned = `${cleaned.replace(/[,;:]$/, '')}.`
  }
  return cleaned
}

const CAST_TITLE_STOPWORDS = new Set([
  'dr',
  'mr',
  'mrs',
  'ms',
  'miss',
  'prof',
  'professor',
  'sir',
  'lady',
  'lord',
  'father',
  'mother',
  'sister',
  'brother',
  'captain',
  'general',
  'colonel',
  'major',
  'lieutenant',
  'sergeant',
  'detective',
  'inspector',
  'officer',
  'agent',
  'saint',
  'st',
])

const MULTI_CHARACTER_SHOT_TYPE_RE =
  /\b(?:two[- ]shot|three[- ]shot|group\s+shot|over[- ]the[- ]shoulder|ots)\b/i

const OFF_CAMERA_LISTENER_GAZE_RE =
  /\b(?:off[- ]camera|outside\s+the\s+frame|out\s+of\s+frame|unseen\s+listener)\b/i

const COLLECTIVE_STAGING_RE =
  /\b(?:both\s+of\s+them|both\s+figures|both\s+men|both\s+women|both\s+characters|all\s+three|all\s+four|all\s+of\s+them|each\s+other|one\s+another|two\s+figures|three\s+figures|crowd|group\s+of)\b/i

function escapeRegexLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function hasVisualStagingForCastFilter(direction: BeatDirection | undefined): boolean {
  if (!direction) return false
  const hasOpening = Boolean(direction.frozenMoment?.trim() || direction.startFrame?.trim())
  const hasBlocking = Boolean(direction.blocking?.trim())
  const hasMotion = Boolean(direction.clipAction?.trim() || direction.endFrame?.trim())
  const isMultiShotType = Boolean(
    direction.shotType && MULTI_CHARACTER_SHOT_TYPE_RE.test(direction.shotType)
  )
  const hasOffCameraListenerGaze = Boolean(
    direction.gaze && OFF_CAMERA_LISTENER_GAZE_RE.test(direction.gaze)
  )
  if (isMultiShotType && !hasOffCameraListenerGaze) {
    return hasOpening && hasBlocking && hasMotion
  }
  return hasOpening || hasBlocking || hasMotion
}

/**
 * Prunes characters from `castInFrame` when the shot's visual staging fields
 * (`Still`, `Start Frame`, `Clip Action`, `Blocking`, `Emotion`, `End Frame`,
 * `Gaze`, `Interaction`) only stage a subset of `castInFrame` on camera (e.g.
 * when other characters were only mentioned in spoken dialogue, off-camera
 * eyelines, or possessive prop names).
 */
export function filterCastInFrameByVisualStaging(
  direction: BeatDirection | undefined
): string[] | undefined {
  if (!direction || !Array.isArray(direction.castInFrame)) return direction?.castInFrame
  if (direction.castInFrame.length <= 1) return direction.castInFrame
  if (!hasVisualStagingForCastFilter(direction)) return direction.castInFrame

  const cleanedGaze = direction.gaze
    ? direction.gaze.replace(
        /\b(?:toward|towards|at|to|on)\s+[^.,;]+?\s+(?:off[- ]camera|outside\s+the\s+frame|out\s+of\s+frame)\b/gi,
        ' '
      )
    : ''

  let visualStagingText = [
    stripSpokenDeliveryClause(direction.frozenMoment),
    stripSpokenDeliveryClause(direction.startFrame),
    stripSpokenDeliveryClause(direction.clipAction),
    stripSpokenDeliveryClause(direction.endFrame),
    direction.blocking,
    direction.emotion,
    direction.propInteraction,
    cleanedGaze,
  ]
    .filter((part): part is string => Boolean(part?.trim()))
    .join(' ')

  if (!visualStagingText.trim()) return direction.castInFrame

  // Strip any remaining long quoted speech so names inside spoken dialogue never count as visual staging
  visualStagingText = visualStagingText
    .replace(/"[^"\n]{10,}"/g, ' ')
    .replace(/“[^”\n]{10,}”/g, ' ')

  // Mask keyProps (e.g. "Clara's Atmospheric Induction Coil") so possessive prop names do not count as cast
  for (const prop of direction.keyProps ?? []) {
    const trimmedProp = prop?.trim()
    if (!trimmedProp) continue
    visualStagingText = visualStagingText.replace(
      new RegExp(escapeRegexLiteral(trimmedProp), 'gi'),
      ' '
    )
  }

  if (COLLECTIVE_STAGING_RE.test(visualStagingText)) {
    return direction.castInFrame
  }

  const matched = direction.castInFrame.filter((rawMember) => {
    const member = rawMember?.trim()
    if (!member) return false
    if (
      new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegexLiteral(member)}(?![\\p{L}\\p{N}_])`, 'iu').test(
        visualStagingText
      )
    ) {
      return true
    }
    const strippedMember = member.replace(/\s*\([^)]*\)/g, ' ')
    const rawTokens = strippedMember
      .split(/[\s.,'()\-]+/)
      .map((tok) => tok.trim().toLowerCase())
      .filter(
        (tok) =>
          tok.length >= 2 &&
          !CAST_TITLE_STOPWORDS.has(tok) &&
          !/^(?:sr|jr|ii|iii|iv|age|aged)$/.test(tok)
      )
    const tokens =
      rawTokens.some((tok) => tok.length >= 3)
        ? rawTokens.filter((tok) => tok.length >= 3)
        : rawTokens
    return tokens.some((tok) =>
      new RegExp(`\\b${escapeRegexLiteral(tok)}(?:'s|’s)?\\b`, 'i').test(visualStagingText)
    )
  })

  if (matched.length > 0 && matched.length < direction.castInFrame.length) {
    return matched
  }
  return direction.castInFrame
}

/**
 * Normalize a raw beatDirection payload from the LLM (or persisted JSON).
 *
 * - Trims strings, drops empties.
 * - Coerces `transition` to the enum (accepts "match cut" → "MATCH_CUT").
 * - Dedupes `keyProps`.
 * - Returns `undefined` when no usable fields remain.
 */
export function normalizeBeatDirection(raw: unknown): BeatDirection | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const b = raw as Record<string, unknown>
  const direction: BeatDirection = {}

  const shotType = trimmedString(b.shotType ?? b.shot ?? b.shot_type)
  if (shotType) direction.shotType = shotType

  const coveragePurpose = trimmedString(b.coveragePurpose ?? b.coverage_purpose)
  if (coveragePurpose) direction.coveragePurpose = coveragePurpose
  const lensEnergy = trimmedString(b.lensEnergy ?? b.lens_energy)
  if (lensEnergy) direction.lensEnergy = lensEnergy
  const spatialRelationship = trimmedString(
    b.spatialRelationship ?? b.spatial_relationship
  )
  if (spatialRelationship) direction.spatialRelationship = spatialRelationship

  const cameraAngle = trimmedString(b.cameraAngle ?? b.camera_angle ?? b.angle)
  if (cameraAngle) direction.cameraAngle = cameraAngle

  const cameraMovement = trimmedString(
    b.cameraMovement ?? b.camera_movement ?? b.movement
  )
  if (cameraMovement) direction.cameraMovement = cameraMovement

  // An empty list here is a statement — "nobody is on camera" — so it survives
  // where `keyProps: []` would be dropped as an absence.
  const castInFrame = normalizeStringArray(b.castInFrame ?? b.cast_in_frame ?? b.cast, {
    keepEmpty: true,
  })
  if (castInFrame) direction.castInFrame = castInFrame

  const blocking = trimmedString(b.blocking)
  if (blocking) direction.blocking = blocking

  const emotion = trimmedString(b.emotion)
  if (emotion) direction.emotion = emotion

  const gaze = trimmedString(b.gaze)
  if (gaze) direction.gaze = gaze

  const keyProps = normalizeStringArray(b.keyProps ?? b.key_props ?? b.props)
  if (keyProps) direction.keyProps = keyProps

  const propInteraction = trimmedString(
    b.propInteraction ?? b.prop_interaction ?? b.propHandling
  )
  if (propInteraction) direction.propInteraction = propInteraction

  const lightingAccent = trimmedString(
    b.lightingAccent ?? b.lighting_accent ?? b.lighting
  )
  if (lightingAccent) direction.lightingAccent = lightingAccent

  const frozenMoment = stripSpokenDeliveryClause(
    trimmedString(b.frozenMoment ?? b.frozen_moment ?? b.moment)
  )
  if (frozenMoment) direction.frozenMoment = frozenMoment

  const startFrame = stripSpokenDeliveryClause(
    trimmedString(b.startFrame ?? b.start_frame ?? b.openingFrame)
  )
  if (startFrame) direction.startFrame = startFrame

  const clipAction = stripSpokenDeliveryClause(
    trimmedString(b.clipAction ?? b.clip_action ?? b.motionAction)
  )
  if (clipAction) direction.clipAction = clipAction

  const endFrame = stripSpokenDeliveryClause(
    trimmedString(b.endFrame ?? b.end_frame ?? b.closingFrame ?? b.endOn)
  )
  if (endFrame) direction.endFrame = endFrame

  const audioCue = trimmedString(b.audioCue ?? b.audio_cue ?? b.sfx)
  if (audioCue) direction.audioCue = audioCue

  const audioDirection = trimmedString(b.audioDirection ?? b.audio_direction)
  if (audioDirection) direction.audioDirection = audioDirection

  const framePrompt = trimmedString(b.framePrompt ?? b.frame_prompt)
  if (framePrompt) direction.framePrompt = framePrompt

  const videoPrompt = trimmedString(b.videoPrompt ?? b.video_prompt)
  if (videoPrompt) direction.videoPrompt = videoPrompt

  const transition = normalizeTransition(b.transition)
  if (transition) direction.transition = transition

  const generatedBy = normalizeSource(b.generatedBy ?? b.source)
  if (generatedBy) direction.generatedBy = generatedBy

  const updatedAt = trimmedString(b.updatedAt ?? b.updated_at)
  if (updatedAt) direction.updatedAt = updatedAt

  if (b.unboundContinuity === true) direction.unboundContinuity = true
  if (b.policyCompliance === true) direction.policyCompliance = true
  if (b.physicalRealism === true) direction.physicalRealism = true

  const productionLane = parseBeatProductionLane(b.productionLane ?? b.production_lane)
  if (productionLane) direction.productionLane = productionLane
  const klingReason = parseBeatKlingReason(b.klingReason ?? b.kling_reason)
  if (klingReason) direction.klingReason = klingReason
  const rawTargetDur = Number(b.targetDurationSeconds ?? b.target_duration_seconds)
  if (Number.isFinite(rawTargetDur) && rawTargetDur >= 3) {
    direction.targetDurationSeconds = clampKling45Duration(rawTargetDur)
  }

  if (direction.castInFrame) {
    direction.castInFrame = filterCastInFrameByVisualStaging(direction)
  }

  return Object.keys(direction).length > 0 ? direction : undefined
}

function isSpokenBeatKind(kind: BeatKind): boolean {
  return kind === 'dialogue' || kind === 'narration'
}

/** Flag spoken beats that exceed the Omni clip budget so they can be split, not shortened. Live studio shots are uncapped. */
function computeSplitFlags(beat: SceneBeat): SceneBeat {
  if (beat.kind === 'action' || isLiveStudioBeat(beat)) {
    return { ...beat, needsSplit: false, splitRecommendation: undefined }
  }
  const text = beat.line?.trim() ?? ''
  if (!text) {
    return { ...beat, needsSplit: false, splitRecommendation: undefined }
  }
  const spoken =
    typeof beat.durationSeconds === 'number' && beat.durationSeconds > 0
      ? applySpokenDurationMargin(beat.durationSeconds)
      : applySpokenDurationMargin(estimateSpokenDurationSeconds(text))
  if (spoken <= VEO_DIALOGUE_CLIP_MAX_SEC) {
    return { ...beat, needsSplit: false, splitRecommendation: undefined }
  }
  const parts = planDialogueLineSplits(text, VEO_DIALOGUE_CLIP_MAX_SEC)
  if (parts.length <= 1) {
    return { ...beat, needsSplit: false, splitRecommendation: undefined }
  }
  return {
    ...beat,
    needsSplit: true,
    splitRecommendation: {
      partCount: parts.length,
      excerpts: parts.map((part) => part.excerpt),
    },
  }
}

/** Assign stable beatIds, sequenceIndex, and split flags. */
export function normalizeBeatsForProduction(beats: SceneBeat[]): SceneBeat[] {
  const seenBeatIds = new Set<string>()
  return beats.map((raw, index) => {
    let beatId = raw.beatId?.trim() || mintBeatId()
    if (seenBeatIds.has(beatId)) {
      beatId = mintBeatId()
    }
    seenBeatIds.add(beatId)
    let beatDirection = raw.beatDirection
    if (beatDirection) {
      const hasCompletedMatchingStill =
        Boolean(raw.storyboardImageUrl?.trim()) &&
        ((raw.storyboardImageDirectionKey !== undefined &&
          storedStillDirectionContentMatches(raw.storyboardImageDirectionKey, beatDirection)) ||
          (raw.storyboardImageDirectionKey === undefined &&
            raw.storyboardImagePromptDirectionKey !== undefined &&
            storedStillDirectionContentMatches(
              raw.storyboardImagePromptDirectionKey,
              beatDirection
            )))
      if (!hasCompletedMatchingStill) {
        const nextFrozen = stripSpokenDeliveryClause(beatDirection.frozenMoment)
        const nextStart = stripSpokenDeliveryClause(beatDirection.startFrame)
        const nextClip = stripSpokenDeliveryClause(beatDirection.clipAction)
        const nextEnd = stripSpokenDeliveryClause(beatDirection.endFrame)
        const nextCast = filterCastInFrameByVisualStaging(beatDirection)
        const strippedDelivery =
          nextFrozen !== beatDirection.frozenMoment ||
          nextStart !== beatDirection.startFrame ||
          nextClip !== beatDirection.clipAction ||
          nextEnd !== beatDirection.endFrame
        const prunedCast =
          Array.isArray(beatDirection.castInFrame) &&
          Array.isArray(nextCast) &&
          nextCast.length < beatDirection.castInFrame.length
        if (strippedDelivery || prunedCast) {
          beatDirection = {
            ...beatDirection,
            ...(nextFrozen !== undefined ? { frozenMoment: nextFrozen } : {}),
            ...(nextStart !== undefined ? { startFrame: nextStart } : {}),
            ...(nextClip !== undefined ? { clipAction: nextClip } : {}),
            ...(nextEnd !== undefined ? { endFrame: nextEnd } : {}),
            ...(nextCast !== undefined ? { castInFrame: nextCast } : {}),
          }
          // Clear cached prompt overrides if they baked in pruned cast or spoken delivery quotes
          if (prunedCast || strippedDelivery) {
            delete beatDirection.framePrompt
            delete beatDirection.videoPrompt
          }
        }
      }
    }
    const beat: SceneBeat = {
      ...raw,
      ...(beatDirection ? { beatDirection } : {}),
      beatId,
      sequenceIndex: index,
    }
    return computeSplitFlags(beat)
  })
}

function pickStoryboardString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return undefined
}

/** Persisted still/audio/overlay fields `parseLlmBeats` does not copy. */
const PERSISTED_BEAT_MEDIA_KEYS = [
  'storyboardImageUrl',
  'storyboardImageGcsPath',
  'storyboardImagePrompt',
  'storyboardImagePromptDirectionKey',
  'storyboardImageDirectionKey',
  'storyboardImageContentKey',
  'storyboardImageTier',
  'storyboardImageReferenceStatus',
  'storyboardImageReferenceReason',
  'storyboardImageError',
  'storyboardImageVersions',
  'storyboardImageVersionId',
  'storyboardStartImageUrl',
  'storyboardStartImageGcsPath',
  'storyboardStartImagePrompt',
  'storyboardStartImageTier',
  'storyboardStartImageError',
  'storyboardStartImageVersions',
  'storyboardStartImageVersionId',
  'storyboardEndImageUrl',
  'storyboardEndImageGcsPath',
  'storyboardEndImagePrompt',
  'storyboardEndImageTier',
  'storyboardEndImageError',
  'storyboardEndImageVersions',
  'storyboardEndImageVersionId',
  'kenBurns',
  'overlayText',
  'overlayType',
  'excluded',
  'audioUrl',
  'durationSeconds',
  'voiceId',
  'beatRole',
  'musicEnabled',
  'referenceSelection',
  'sourceSceneId',
  'sourceBeatId',
  'sourceSceneIndex',
  'promoVideoUrl',
  'actionDescription',
  'stillVersions',
  'endStillVersions',
  'characterIds',
  'locationId',
  'propIds',
  'captureMode',
  'liveDirection',
  'deliveryFormatHint',
] as const

function pickPersistedBeatMedia(source: Record<string, unknown>): Partial<SceneBeat> {
  const out: Record<string, unknown> = {}
  for (const key of PERSISTED_BEAT_MEDIA_KEYS) {
    const value = source[key]
    if (value === undefined || value === null || value === '') continue
    out[key] = value
  }
  return out as Partial<SceneBeat>
}

function overlayPersistedBeatFields(parsed: SceneBeat, source: unknown): SceneBeat {
  if (!source || typeof source !== 'object') return parsed
  return {
    ...parsed,
    ...pickPersistedBeatMedia(source as Record<string, unknown>),
  }
}

function overlayMissingStillHistory(
  beat: SceneBeat,
  source: Record<string, unknown> | undefined
): SceneBeat {
  if (!source) return beat
  const beatVersions = Array.isArray(beat.storyboardImageVersions)
    ? beat.storyboardImageVersions
    : undefined
  const sourceVersions = Array.isArray(source.storyboardImageVersions)
    ? (source.storyboardImageVersions as SceneBeat['storyboardImageVersions'])
    : undefined
  const nextVersions =
    beatVersions && beatVersions.length > 0 ? beatVersions : sourceVersions
  const beatVersionId =
    typeof beat.storyboardImageVersionId === 'string' && beat.storyboardImageVersionId.trim()
      ? beat.storyboardImageVersionId.trim()
      : undefined
  const sourceVersionId =
    typeof source.storyboardImageVersionId === 'string' && source.storyboardImageVersionId.trim()
      ? source.storyboardImageVersionId.trim()
      : undefined
  const nextVersionId = beatVersionId || sourceVersionId
  if (nextVersions === beatVersions && nextVersionId === beatVersionId) return beat
  return {
    ...beat,
    ...(nextVersions && nextVersions.length > 0 ? { storyboardImageVersions: nextVersions } : {}),
    ...(nextVersionId ? { storyboardImageVersionId: nextVersionId } : {}),
  }
}

/**
 * Copy storyboard media from legacy scene fields into beats when beats lack URLs.
 * Covers projects where images were generated on dialogue[] / imageUrl before beats[] existed.
 */
export function hydrateBeatStoryboardMediaFromLegacy(
  scene: Record<string, unknown>,
  beats: SceneBeat[]
): SceneBeat[] {
  const dialogue = Array.isArray(scene.dialogue)
    ? (scene.dialogue as Array<Record<string, unknown>>)
    : []
  let dialogueIdx = 0

  return beats.map((beat, beatIndex) => {
    if (beat.kind === 'action') {
      const beatImageUrl = pickStoryboardString(beat.storyboardImageUrl)
      if (beatImageUrl) {
        return {
          ...beat,
          storyboardImageUrl: beatImageUrl,
          storyboardImageGcsPath: pickStoryboardString(
            beat.storyboardImageGcsPath,
            scene.imageGcsPath
          ),
          storyboardImagePrompt: pickStoryboardString(
            beat.storyboardImagePrompt,
            scene.imagePrompt
          ),
        }
      }

      // scene.imageUrl applies only to legacy auto-establishing beat 0.
      if (beatIndex === 0 && isAutoLeadingEstablishingBeat(beat, scene, 0, beats)) {
        const sceneImageUrl = pickStoryboardString(scene.imageUrl)
        if (sceneImageUrl) {
          return overlayMissingStillHistory(
            {
              ...beat,
              storyboardImageUrl: sceneImageUrl,
              storyboardImageGcsPath: pickStoryboardString(
                scene.imageGcsPath,
                beat.storyboardImageGcsPath
              ),
              storyboardImagePrompt: pickStoryboardString(
                scene.imagePrompt,
                beat.storyboardImagePrompt
              ),
            },
            scene
          )
        }
      }

      return beat
    }

    if (!isSpokenBeatKind(beat.kind)) return beat

    const lineEntry = beat.lineId?.trim()
      ? dialogue.find((entry) => entry?.lineId === beat.lineId)
      : dialogue[dialogueIdx]

    if (!beat.lineId?.trim()) {
      dialogueIdx++
    }

    if (!lineEntry) return beat

    const lineImageUrl = pickStoryboardString(lineEntry.storyboardImageUrl)
    const beatImageUrl = pickStoryboardString(beat.storyboardImageUrl)
    // Fill from dialogue[] only when the beat has no still of its own. Preferring
    // the legacy line URL overwrote a newer regen after parseLlmBeats dropped
    // versions and left the dual-written dialogue pointer stale.
    if (beatImageUrl) return overlayMissingStillHistory(beat, lineEntry)
    if (!lineImageUrl) return overlayMissingStillHistory(beat, lineEntry)

    return overlayMissingStillHistory(
      {
        ...beat,
        storyboardImageUrl: lineImageUrl,
        storyboardImageGcsPath: pickStoryboardString(
          lineEntry.storyboardImageGcsPath,
          beat.storyboardImageGcsPath
        ),
        storyboardImagePrompt: pickStoryboardString(
          lineEntry.storyboardImagePrompt,
          beat.storyboardImagePrompt
        ),
      },
      lineEntry
    )
  })
}

function getDialogueAudioEntries(
  scene: Record<string, unknown>,
  language = 'en'
): Array<Record<string, unknown>> {
  const da = scene.dialogueAudio
  if (!da) return []
  if (Array.isArray(da)) return da as Array<Record<string, unknown>>
  if (typeof da !== 'object') return []
  const langArr = (da as Record<string, unknown>)[language]
  if (Array.isArray(langArr)) return langArr as Array<Record<string, unknown>>
  const enArr = (da as Record<string, unknown>).en
  if (Array.isArray(enArr)) return enArr as Array<Record<string, unknown>>
  return []
}

export function isNarratorBeat(beat: SceneBeat): boolean {
  if (beat.kind === 'narration') return true
  if (beat.characterId === NARRATOR_CHARACTER_ID) return true
  if (
    beat.character &&
    toCanonicalName(beat.character) === toCanonicalName(NARRATOR_CHARACTER)
  ) {
    return true
  }
  return false
}

/** Copy TTS URLs from dialogue[] / dialogueAudio[] onto beats (dialogueAudio wins over stale beat.audioUrl). */
export function hydrateBeatAudioFromLegacy(
  scene: Record<string, unknown>,
  beats: SceneBeat[]
): SceneBeat[] {
  const dialogue = Array.isArray(scene.dialogue)
    ? (scene.dialogue as Array<Record<string, unknown>>)
    : []
  const audioEntries = getDialogueAudioEntries(scene, 'en')
  let spokenIdx = 0

  return beats.map((beat) => {
    if (beat.kind === 'action' || !isSpokenBeatKind(beat.kind)) return beat

    let resolvedDialogueIdx = beat.lineId?.trim()
      ? dialogue.findIndex((entry) => entry?.lineId === beat.lineId)
      : spokenIdx
    if (resolvedDialogueIdx < 0 && !beat.lineId?.trim()) {
      resolvedDialogueIdx = spokenIdx
    }

    const lineEntry =
      resolvedDialogueIdx >= 0 && resolvedDialogueIdx < dialogue.length
        ? dialogue[resolvedDialogueIdx]
        : undefined
    const lineMatchesBeat =
      !!lineEntry &&
      (!beat.lineId?.trim() || lineEntry?.lineId === beat.lineId)

    if (!beat.lineId?.trim()) {
      spokenIdx++
    } else if (resolvedDialogueIdx >= 0) {
      spokenIdx = Math.max(spokenIdx, resolvedDialogueIdx + 1)
    }

    const lineAudioUrl = lineMatchesBeat
      ? (typeof lineEntry?.audioUrl === 'string' && lineEntry.audioUrl) ||
        (typeof lineEntry?.url === 'string' && lineEntry.url) ||
        undefined
      : undefined
    const lineDuration = lineMatchesBeat
      ? typeof lineEntry?.duration === 'number'
        ? lineEntry.duration
        : typeof lineEntry?.durationSeconds === 'number'
          ? lineEntry.durationSeconds
          : undefined
      : undefined

    let audioMatch: Record<string, unknown> | undefined
    if (beat.lineId?.trim()) {
      for (let i = audioEntries.length - 1; i >= 0; i--) {
        const entry = audioEntries[i]
        if (entry?.lineId !== beat.lineId) continue
        const entryUrl =
          (typeof entry.audioUrl === 'string' && entry.audioUrl) ||
          (typeof entry.url === 'string' && entry.url) ||
          undefined
        if (entryUrl?.trim()) {
          audioMatch = entry
          break
        }
      }
    }
    if (!audioMatch && isNarratorBeat(beat)) {
      audioMatch = audioEntries.find(
        (entry) =>
          entry?.kind === 'narration' || entry?.characterId === NARRATOR_CHARACTER_ID
      )
    }
    if (!audioMatch && resolvedDialogueIdx >= 0 && lineMatchesBeat) {
      audioMatch = audioEntries.find(
        (entry) =>
          typeof entry?.dialogueIndex === 'number' && entry.dialogueIndex === resolvedDialogueIdx
      )
    }
    if (!audioMatch && beat.character?.trim()) {
      const canonical = toCanonicalName(beat.character)
      audioMatch = audioEntries.find((entry) => {
        if (typeof entry?.character !== 'string') return false
        if (toCanonicalName(entry.character) !== canonical) return false
        if (typeof entry.dialogueIndex === 'number' && resolvedDialogueIdx >= 0) {
          return entry.dialogueIndex === resolvedDialogueIdx
        }
        return true
      })
    }

    const audioUrl =
      lineAudioUrl?.trim() ||
      (typeof audioMatch?.audioUrl === 'string' && audioMatch.audioUrl) ||
      (typeof audioMatch?.url === 'string' && audioMatch.url) ||
      beat.audioUrl?.trim() ||
      undefined

    if (!audioUrl) return beat

    const durationSeconds =
      lineDuration ??
      (typeof audioMatch?.duration === 'number' ? audioMatch.duration : undefined) ??
      beat.durationSeconds

    if (beat.audioUrl?.trim() === audioUrl && beat.durationSeconds === durationSeconds) {
      return beat
    }

    return {
      ...beat,
      audioUrl,
      ...(durationSeconds != null ? { durationSeconds } : {}),
    }
  })
}

function dialogueEntryToBeat(
  entry: Record<string, unknown>,
  sequenceIndex: number
): SceneBeat {
  const kind: BeatKind =
    entry.kind === 'narration' || entry.characterId === NARRATOR_CHARACTER_ID
      ? 'narration'
      : 'dialogue'
  const lineId =
    typeof entry.lineId === 'string' && entry.lineId.trim()
      ? entry.lineId.trim()
      : mintLineId()
  return {
    beatId: mintBeatId(),
    sequenceIndex,
    kind,
    character: String(entry.character ?? (kind === 'narration' ? NARRATOR_CHARACTER : '')),
    characterId:
      typeof entry.characterId === 'string'
        ? entry.characterId
        : kind === 'narration'
          ? NARRATOR_CHARACTER_ID
          : undefined,
    line: String(entry.line ?? entry.text ?? ''),
    voiceDirection:
      typeof entry.voiceDirection === 'string' ? entry.voiceDirection : undefined,
    lineId,
    storyboardImageUrl:
      typeof entry.storyboardImageUrl === 'string' ? entry.storyboardImageUrl : undefined,
    storyboardImagePrompt:
      typeof entry.storyboardImagePrompt === 'string'
        ? entry.storyboardImagePrompt
        : undefined,
    storyboardImageGcsPath:
      typeof entry.storyboardImageGcsPath === 'string'
        ? entry.storyboardImageGcsPath
        : undefined,
    storyboardImageVersions: Array.isArray(entry.storyboardImageVersions)
      ? (entry.storyboardImageVersions as SceneBeat['storyboardImageVersions'])
      : undefined,
    storyboardImageVersionId:
      typeof entry.storyboardImageVersionId === 'string' && entry.storyboardImageVersionId.trim()
        ? entry.storyboardImageVersionId.trim()
        : undefined,
    audioUrl:
      typeof entry.audioUrl === 'string'
        ? entry.audioUrl
        : typeof (entry as { url?: string }).url === 'string'
          ? (entry as { url: string }).url
          : undefined,
    durationSeconds:
      typeof entry.duration === 'number'
        ? entry.duration
        : typeof entry.durationSeconds === 'number'
          ? entry.durationSeconds
          : undefined,
  }
}

/** Scene-direction / summary fallback text used for legacy action beats (not scene.action). */
export function deriveSceneActionFallbackText(scene: Record<string, unknown>): string {
  const sceneDirection = scene.sceneDirection as
    | { talent?: { blocking?: string }; sceneDescription?: string }
    | undefined
  return String(
    sceneDirection?.talent?.blocking ??
      sceneDirection?.sceneDescription ??
      scene.visualDescription ??
      scene.summary ??
      ''
  ).trim()
}

function isNarratorDialogueLine(line: Record<string, unknown> | undefined): boolean {
  if (!line) return false
  if (line.kind === 'narration') return true
  if (line.characterId === NARRATOR_CHARACTER_ID) return true
  if (
    typeof line.character === 'string' &&
    toCanonicalName(line.character) === toCanonicalName(NARRATOR_CHARACTER)
  ) {
    return true
  }
  return false
}

function beatAlignsWithDialogueLine(
  beat: SceneBeat,
  line: Record<string, unknown> | undefined
): boolean {
  if (!line) return false
  if (beat.lineId?.trim() && beat.lineId === line.lineId) return true
  if (isNarratorBeat(beat) && isNarratorDialogueLine(line)) return true
  if (
    beat.character &&
    typeof line.character === 'string' &&
    toCanonicalName(beat.character) === toCanonicalName(line.character)
  ) {
    return true
  }
  return false
}

/** True when the first beat is a migration-injected establishing action, not a scripted beat. */
export function isAutoLeadingEstablishingBeat(
  beat: SceneBeat,
  scene: Record<string, unknown>,
  beatIndex: number,
  allBeats?: SceneBeat[]
): boolean {
  if (beatIndex !== 0 || beat.kind !== 'action') return false

  const desc = String(beat.actionDescription ?? '').trim()
  const fallback = deriveSceneActionFallbackText(scene)
  const hasImage = typeof scene.imageUrl === 'string' && scene.imageUrl.trim().length > 0

  if (!desc || desc === 'Establishing shot') return true

  if (fallback && desc === fallback) return true

  if (hasImage && /^establishing(\s*shot)?$/i.test(desc)) return true

  return false
}

function getSceneDirection(scene: Record<string, unknown>): SceneDirectionShape | undefined {
  const raw = scene.sceneDirection
  return raw && typeof raw === 'object' ? (raw as SceneDirectionShape) : undefined
}

/** Target beat count from scene duration (~8s per beat). */
export function computeTargetBeatCount(scene: Record<string, unknown>): number {
  const duration =
    typeof scene.duration === 'number' && scene.duration > 0 ? scene.duration : BEAT_DURATION_SEC
  return Math.min(MAX_DERIVED_BEATS, Math.max(1, Math.round(duration / BEAT_DURATION_SEC)))
}

/** Smarter beat target — avoids duration padding on dialogue/title scenes. */
export function computeTargetBeatCountForScene(scene: Record<string, unknown>): number {
  const existing = tryParseExistingBeats(scene)
  if (existing.length > 0) return existing.length

  const direction = getSceneDirection(scene)
  const shots = Array.isArray(direction?.camera?.shots)
    ? direction!.camera!.shots!.filter((s) => String(s).trim()).length
    : 0

  if (isTitleOrCinematicScene(scene) || isCreditsScene(scene)) {
    if (shots > 0) return Math.min(shots, 4)
    const duration =
      typeof scene.duration === 'number' && scene.duration > 0 ? scene.duration : 20
    return Math.min(4, Math.max(2, Math.round(duration / BEAT_DURATION_SEC)))
  }

  const legacyBeats = buildLegacyBeats(scene)
  const spokenCount = legacyBeats.filter((b) => isSpokenBeatKind(b.kind)).length
  if (spokenCount > 0) {
    if (shots > legacyBeats.length) return Math.min(shots, MAX_DERIVED_BEATS)
    return legacyBeats.length
  }

  const durationBased = computeTargetBeatCount(scene)
  if (shots > 0) return Math.min(shots, durationBased, MAX_DERIVED_BEATS)
  return durationBased
}

function pickIndexedItem<T>(items: T[], beatIndex: number, totalBeats: number): T | undefined {
  if (items.length === 0) return undefined
  if (items.length >= totalBeats) return items[beatIndex]
  const idx = Math.floor((beatIndex / totalBeats) * items.length)
  return items[Math.min(idx, items.length - 1)]
}

/**
 * Where the beat is and what the air is like — not the scene's prop catalog.
 *
 * `scene.keyProps` lists the props present somewhere in the scene; which of
 * them a given beat stages is the beat's business. Appending the list to a
 * beat's `actionDescription` put props from the middle of a scene into the
 * frames at both ends of it, and that text is the source every later prompt
 * composes from.
 */
function buildSetContext(direction: SceneDirectionShape | undefined): string {
  return [direction?.scene?.location, direction?.scene?.atmosphere]
    .map((value) => value?.trim() || '')
    .filter(Boolean)
    .join('. ')
    .trim()
}

/** Derive action beats from sceneDirection / visual fields for action-only scenes. */
export function deriveActionBeatsFromDirection(
  scene: Record<string, unknown>,
  targetBeats: number,
  startIndex = 0
): SceneBeat[] {
  const direction = getSceneDirection(scene)
  const visualDescription = String(scene.visualDescription ?? '').trim()
  const sceneDescription = String(direction?.sceneDescription ?? '').trim()
  const shots = Array.isArray(direction?.camera?.shots)
    ? direction!.camera!.shots!.map((s) => String(s).trim()).filter(Boolean)
    : []
  const keyActions = Array.isArray(direction?.talent?.keyActions)
    ? direction!.talent!.keyActions!.map((s) => String(s).trim()).filter(Boolean)
    : []
  const blocking = String(direction?.talent?.blocking ?? '').trim()
  const emotionalBeat = String(direction?.talent?.emotionalBeat ?? '').trim()
  const setContext = buildSetContext(direction)
  const sentences = sceneDescription
    ? sceneDescription.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 8)
    : []

  const totalSpan = startIndex + targetBeats
  const beats: SceneBeat[] = []
  for (let i = 0; i < targetBeats; i++) {
    const globalIndex = startIndex + i
    const shot =
      shots.length >= totalSpan
        ? shots[globalIndex]
        : pickIndexedItem(shots, globalIndex, totalSpan) ?? 'Medium shot'
    const keyAction = pickIndexedItem(keyActions, globalIndex, totalSpan)
    const momentParts: string[] = []
    if (keyAction) momentParts.push(keyAction)
    else if (blocking && i === Math.floor(targetBeats / 2)) momentParts.push(blocking)
    else if (sentences.length >= totalSpan) {
      momentParts.push(sentences[globalIndex])
    } else if (sentences.length > 0) {
      momentParts.push(pickIndexedItem(sentences, globalIndex, totalSpan) ?? sceneDescription)
    } else if (sceneDescription) {
      momentParts.push(sceneDescription)
    } else if (blocking) momentParts.push(blocking)
    if (emotionalBeat && globalIndex === totalSpan - 1) momentParts.push(emotionalBeat)

    let momentText = momentParts.join(' ').trim() || 'Scene action unfolds'
    const prev = beats[beats.length - 1]
    if (prev?.actionDescription && prev.actionDescription.includes(momentText) && momentText.length < 40) {
      momentText = `${momentText} (${shot})`
    }

    const isBookendBeat = globalIndex === 0 || globalIndex === totalSpan - 1
    const actionParts = [`${shot}: ${momentText}`]
    if (setContext && isBookendBeat) actionParts.push(setContext)
    // The scene's own visual description, but not the lighting grammar that
    // used to ride along with it — that belongs to `beatDirection.lightingAccent`
    // and the project lookbook, not to one beat's action text.
    if (visualDescription && isBookendBeat) actionParts.push(visualDescription)

    beats.push({
      beatId: mintBeatId(),
      sequenceIndex: globalIndex,
      kind: 'action',
      actionDescription: actionParts.join('. ').replace(/\.\s*\./g, '.').trim(),
      storyboardImageUrl:
        globalIndex === 0 && typeof scene.imageUrl === 'string' ? scene.imageUrl : undefined,
      storyboardImagePrompt:
        globalIndex === 0 && typeof scene.imagePrompt === 'string' ? scene.imagePrompt : undefined,
      storyboardImageGcsPath:
        globalIndex === 0 && typeof scene.imageGcsPath === 'string' ? scene.imageGcsPath : undefined,
    })
  }

  return normalizeBeatsForProduction(beats)
}

function needsDirectionBeatExpansion(
  legacyBeats: SceneBeat[],
  scene: Record<string, unknown>,
  targetBeats: number
): boolean {
  if (legacyBeats.length === 0) return true

  const existing = tryParseExistingBeats(scene)
  if (existing.length > 0 && existing.length >= targetBeats) return false

  const spoken = legacyBeats.filter((b) => isSpokenBeatKind(b.kind))
  if (spoken.length > 0) {
    const direction = getSceneDirection(scene)
    const shotCount = direction?.camera?.shots?.length ?? 0
    return shotCount > legacyBeats.length
  }

  if (legacyBeats.length === 1 && legacyBeats[0].kind === 'action') {
    const direction = getSceneDirection(scene)
    const hasRichDirection =
      (direction?.camera?.shots?.length ?? 0) > 1 ||
      (direction?.talent?.keyActions?.length ?? 0) > 1 ||
      !!direction?.sceneDescription
    return hasRichDirection && targetBeats > 1
  }
  return legacyBeats.length < targetBeats
}

function appendDirectionActionBeats(
  existing: SceneBeat[],
  scene: Record<string, unknown>,
  targetBeats: number
): SceneBeat[] {
  const needed = Math.max(0, targetBeats - existing.length)
  if (needed === 0) return existing
  const extra = deriveActionBeatsFromDirection(scene, needed, existing.length)
  const merged = [
    ...existing,
    ...extra.map((beat, offset) => ({
      ...beat,
      sequenceIndex: existing.length + offset,
    })),
  ]
  return normalizeBeatsForProduction(merged)
}

/**
 * Derive beats from scene content when beats[] is missing or invalid.
 * Uses legacy fields first, then sceneDirection for duration-sized action timelines.
 */
export function deriveBeatsFromSceneContent(scene: Record<string, unknown>): SceneBeat[] {
  const existing = tryParseExistingBeats(scene)
  if (existing.length > 0) {
    return existing
  }

  const targetBeats = computeTargetBeatCountForScene(scene)
  const legacyBeats = buildLegacyBeats(scene)

  if (needsDirectionBeatExpansion(legacyBeats, scene, targetBeats)) {
    const spoken = legacyBeats.filter((b) => isSpokenBeatKind(b.kind))
    if (spoken.length > 0) {
      return appendDirectionActionBeats(legacyBeats, scene, targetBeats)
    }
    return deriveActionBeatsFromDirection(scene, targetBeats)
  }

  return legacyBeats
}

function buildDefaultPromoNarrationDirection(narrationLine?: string, firstShotLabel?: string): BeatDirection {
  const line = narrationLine?.trim() || 'Promotional trailer voice-over'
  const visualFocus = firstShotLabel?.trim()
    ? `Opening trailer montage image: ${firstShotLabel.trim()}`
    : `Trailer opening frame accompanying voice-over: "${line}"`
  return {
    shotType: 'Wide establishing shot',
    cameraAngle: 'Eye-level cinematic framing',
    cameraMovement: 'Slow push-in establishing trailer tone',
    frozenMoment: visualFocus,
    blocking: 'Voice-over narration plays over the opening promotional montage sequence.',
    emotion: 'Anticipation and cinematic intrigue',
    lightingAccent: 'High-contrast dramatic trailer lighting',
    audioCue: 'Trailer voice-over with atmospheric score swell',
    transition: 'DISSOLVE',
    castInFrame: [],
    generatedBy: 'planner',
  }
}

function buildDefaultPromoShotDirection(label?: string, isClimax?: boolean): BeatDirection {
  const cleanLabel = label?.trim() || 'Promotional highlight moment'
  return {
    shotType: isClimax ? 'Dynamic medium close-up' : 'Medium cinematic shot',
    cameraAngle: isClimax ? 'Low heroic angle' : 'Eye-level cinematic framing',
    cameraMovement: isClimax ? 'Rapid dramatic push-in' : 'Controlled tracking movement',
    frozenMoment: cleanLabel,
    blocking: cleanLabel,
    emotion: isClimax ? 'Peak dramatic tension' : 'Heightened trailer momentum',
    lightingAccent: 'High-contrast cinematic lighting',
    transition: 'CUT',
    generatedBy: 'planner',
  }
}

/**
 * Self-heal Promo scenes whose beats[] were partially stripped by earlier migrations
 * while `promoBeatPlan` is still present on the scene, and ensure the narration beat
 * always carries an initial `beatDirection`.
 */
export function reconcilePromoBeatsWithPlan(
  scene: Record<string, unknown>,
  beats: SceneBeat[]
): SceneBeat[] {
  const isPromo =
    scene.cinematicType === 'promo' ||
    (Array.isArray(scene.promoBeatPlan) && scene.promoBeatPlan.length > 0)
  if (!isPromo) return beats

  const fullPlan = Array.isArray(scene.promoBeatPlan)
    ? (scene.promoBeatPlan as Array<Record<string, unknown>>)
    : []
  const excludedSourceKeys = new Set<string>()
  for (const plan of fullPlan) {
    if (!plan || plan.included !== false) continue
    const sIdx = typeof plan.sceneIndex === 'number' ? plan.sceneIndex : Number(plan.sceneIndex)
    const bId = typeof plan.beatId === 'string' ? plan.beatId.trim() : ''
    if (Number.isFinite(sIdx) && bId) {
      excludedSourceKeys.add(`${sIdx}:${bId}`)
    }
  }
  const rawPlan = fullPlan.filter((plan) => plan && plan.included !== false)
  const isBeatExcludedByPlan = (beat: SceneBeat): boolean => {
    if (beat.excluded) return true
    const sIdx = (beat as { sourceSceneIndex?: unknown }).sourceSceneIndex
    const bId = (beat as { sourceBeatId?: unknown }).sourceBeatId
    if (typeof sIdx === 'number' && typeof bId === 'string' && bId.trim()) {
      return excludedSourceKeys.has(`${sIdx}:${bId.trim()}`)
    }
    return false
  }
  const firstPlanFrame =
    typeof rawPlan[0]?.frameUrl === 'string' && rawPlan[0].frameUrl.trim()
      ? rawPlan[0].frameUrl.trim()
      : undefined
  const firstPlanLabel =
    typeof rawPlan[0]?.label === 'string' && rawPlan[0].label.trim()
      ? rawPlan[0].label.trim()
      : undefined

  // Ensure any narration beat on a Promo scene has initial beatDirection & fallback frame
  const withNarrationDirected = beats.map((beat) => {
    if (beat.kind !== 'narration') return beat
    const hasDir = beat.beatDirection && Object.keys(beat.beatDirection).length > 0
    const nextBeat: SceneBeat = {
      ...beat,
      actionDescription: beat.actionDescription?.trim() || 'Promo trailer voice-over',
      ...(hasDir
        ? {}
        : {
            beatDirection: buildDefaultPromoNarrationDirection(beat.line, firstPlanLabel),
          }),
      ...(!beat.storyboardImageUrl && firstPlanFrame
        ? { storyboardImageUrl: firstPlanFrame }
        : {}),
    }
    return nextBeat
  })

  if (fullPlan.length === 0) {
    return withNarrationDirected.filter((b) => !b.excluded)
  }
  if (rawPlan.length === 0) {
    return []
  }

  // Separate legacy unlinked narration beats (`bt_promo_narration_0`) or narration beats on
  // excluded shots from active shared shots (`sourceSceneIndex`, `sourceBeatId`).
  const displacedNarrationBeats = withNarrationDirected.filter(
    (b) =>
      b.kind === 'narration' &&
      (typeof (b as { sourceSceneIndex?: unknown }).sourceSceneIndex !== 'number' ||
        !(b as { sourceBeatId?: unknown }).sourceBeatId ||
        isBeatExcludedByPlan(b))
  )
  const linkedCandidateBeats = withNarrationDirected.filter(
    (b) => !displacedNarrationBeats.includes(b) && !isBeatExcludedByPlan(b)
  )

  const dubNarrationOntoShots = (shots: SceneBeat[]): SceneBeat[] => {
    if (shots.some((b) => b.kind === 'narration')) {
      return shots
    }
    const legacyNarr = displacedNarrationBeats[0]
    const fallbackSceneNarration =
      typeof scene.narration === 'string' && scene.narration.trim()
        ? scene.narration.trim()
        : undefined
    const narrationLine = legacyNarr?.line?.trim() || fallbackSceneNarration
    if (!narrationLine) return shots
    const targetIdx = shots.findIndex((b) => b.kind !== 'dialogue')
    if (targetIdx < 0) return shots
    const target = shots[targetIdx]!
    const next = [...shots]
    next[targetIdx] = {
      ...target,
      kind: 'narration',
      character: legacyNarr?.character?.trim() || 'NARRATOR',
      characterId: legacyNarr?.characterId?.trim() || 'narrator',
      line: narrationLine,
      lineId: legacyNarr?.lineId?.trim() || 'ln_promo_narration_0',
      ...(legacyNarr?.voiceDirection?.trim()
        ? { voiceDirection: legacyNarr.voiceDirection.trim() }
        : {}),
      ...(legacyNarr?.audioUrl?.trim() ? { audioUrl: legacyNarr.audioUrl.trim() } : {}),
      beatDirection:
        target.beatDirection && Object.keys(target.beatDirection).length > 0
          ? {
              ...target.beatDirection,
              audioCue:
                target.beatDirection.audioCue ||
                'Trailer voice-over narration dubbed over establishing shot with atmospheric score swell',
            }
          : buildDefaultPromoNarrationDirection(narrationLine, target.actionDescription),
    }
    return next
  }

  // If all planned shots are already present and still carry source links, keep their current order
  const allLinkedPresent =
    linkedCandidateBeats.length >= rawPlan.length &&
    linkedCandidateBeats.every(
      (b) =>
        typeof (b as { sourceSceneIndex?: unknown }).sourceSceneIndex === 'number' &&
        typeof (b as { sourceBeatId?: unknown }).sourceBeatId === 'string'
    )
  if (allLinkedPresent) {
    return normalizeBeatsForProduction(dubNarrationOntoShots(linkedCandidateBeats))
  }

  // Reconstruct missing or unlinked Promo shots from promoBeatPlan while preserving surviving beats
  const usedExistingIds = new Set<string>()
  const reconstructedShots: SceneBeat[] = rawPlan.map((plan, index) => {
    const planSceneIndex =
      typeof plan.sceneIndex === 'number' ? plan.sceneIndex : Number(plan.sceneIndex ?? 0)
    const planBeatId = typeof plan.beatId === 'string' ? plan.beatId : undefined
    const planSceneId =
      typeof plan.sceneId === 'string' ? plan.sceneId : `scene-${planSceneIndex}`
    const planLabel =
      typeof plan.label === 'string' && plan.label.trim()
        ? plan.label.trim()
        : `Promo moment ${index + 1}`
    const planKind: BeatKind = plan.beatKind === 'dialogue' ? 'dialogue' : 'action'
    const planCharacter =
      typeof plan.character === 'string' && plan.character.trim()
        ? plan.character.trim()
        : undefined
    const planCharacterId =
      typeof plan.characterId === 'string' && plan.characterId.trim()
        ? plan.characterId.trim()
        : undefined
    const planLineId =
      typeof plan.lineId === 'string' && plan.lineId.trim() ? plan.lineId.trim() : undefined
    const planVoiceDirection =
      typeof plan.voiceDirection === 'string' && plan.voiceDirection.trim()
        ? plan.voiceDirection.trim()
        : undefined
    const durationSec =
      typeof plan.durationSec === 'number' && plan.durationSec > 0
        ? plan.durationSec
        : typeof plan.endSec === 'number' && typeof plan.startSec === 'number'
          ? Math.max(2, plan.endSec - plan.startSec)
          : 5
    const frameUrl =
      typeof plan.frameUrl === 'string' && plan.frameUrl.trim() ? plan.frameUrl.trim() : undefined
    const videoUrl =
      typeof plan.videoUrl === 'string' && plan.videoUrl.trim() ? plan.videoUrl.trim() : undefined
    const isClimax = Boolean(plan.isClimaxCandidate)

    const existingMatch = linkedCandidateBeats.find((candidate) => {
      if (usedExistingIds.has(candidate.beatId)) return false
      const candSourceBeatId = (candidate as { sourceBeatId?: string }).sourceBeatId
      const candSourceSceneIdx = (candidate as { sourceSceneIndex?: number }).sourceSceneIndex
      if (planBeatId && candSourceBeatId === planBeatId && candSourceSceneIdx === planSceneIndex) {
        return true
      }
      if (
        candSourceSceneIdx === planSceneIndex &&
        (candidate.actionDescription?.trim() === planLabel ||
          candidate.line?.trim() === planLabel)
      ) {
        return true
      }
      return false
    })

    if (existingMatch) {
      usedExistingIds.add(existingMatch.beatId)
      const hasDir =
        existingMatch.beatDirection && Object.keys(existingMatch.beatDirection).length > 0
      return {
        ...existingMatch,
        kind: existingMatch.kind || planKind,
        actionDescription: existingMatch.actionDescription?.trim() || planLabel,
        ...(planKind === 'dialogue'
          ? {
              line: existingMatch.line?.trim() || planLabel,
              ...(existingMatch.character?.trim() || planCharacter
                ? { character: existingMatch.character?.trim() || planCharacter }
                : {}),
              ...(existingMatch.characterId?.trim() || planCharacterId
                ? { characterId: existingMatch.characterId?.trim() || planCharacterId }
                : {}),
              ...(existingMatch.voiceDirection?.trim() || planVoiceDirection
                ? { voiceDirection: existingMatch.voiceDirection?.trim() || planVoiceDirection }
                : {}),
            }
          : {}),
        beatRole:
          existingMatch.beatRole ||
          (typeof plan.beatRole === 'string' ? plan.beatRole : 'progression'),
        storyboardImageUrl: existingMatch.storyboardImageUrl || frameUrl,
        durationSeconds: existingMatch.durationSeconds ?? durationSec,
        musicEnabled: existingMatch.musicEnabled ?? true,
        sourceSceneId:
          (existingMatch as { sourceSceneId?: string }).sourceSceneId || planSceneId,
        sourceBeatId:
          (existingMatch as { sourceBeatId?: string }).sourceBeatId || planBeatId,
        sourceSceneIndex:
          typeof (existingMatch as { sourceSceneIndex?: number }).sourceSceneIndex === 'number'
            ? (existingMatch as { sourceSceneIndex?: number }).sourceSceneIndex
            : planSceneIndex,
        promoVideoUrl:
          (existingMatch as { promoVideoUrl?: string }).promoVideoUrl || videoUrl,
        ...(hasDir
          ? {}
          : { beatDirection: buildDefaultPromoShotDirection(planLabel, isClimax) }),
      } as SceneBeat
    }

    const deterministicId = `bt_promo_${planSceneIndex}_${planBeatId || 'shot'}_${index}`
    return {
      beatId: deterministicId,
      sequenceIndex: index,
      kind: planKind,
      actionDescription: planLabel,
      ...(planKind === 'dialogue'
        ? {
            line: planLabel,
            lineId: planLineId || `ln_promo_${planSceneIndex}_${index}`,
            ...(planCharacter ? { character: planCharacter } : {}),
            ...(planCharacterId ? { characterId: planCharacterId } : {}),
            ...(planVoiceDirection ? { voiceDirection: planVoiceDirection } : {}),
          }
        : {}),
      beatRole: typeof plan.beatRole === 'string' ? plan.beatRole : 'progression',
      storyboardImageUrl: frameUrl,
      durationSeconds: durationSec,
      musicEnabled: true,
      sourceSceneId: planSceneId,
      sourceBeatId: planBeatId,
      sourceSceneIndex: planSceneIndex,
      promoVideoUrl: videoUrl,
      beatDirection: buildDefaultPromoShotDirection(planLabel, isClimax),
    } as SceneBeat
  })

  return normalizeBeatsForProduction(dubNarrationOntoShots(reconstructedShots))
}

function tryParseExistingBeats(scene: Record<string, unknown>): SceneBeat[] {
  if (!Array.isArray(scene.beats) || scene.beats.length === 0) {
    if (scene.cinematicType === 'promo' && Array.isArray(scene.promoBeatPlan) && scene.promoBeatPlan.length > 0) {
      return reconcilePromoBeatsWithPlan(scene, [])
    }
    return []
  }
  const raw = scene.beats as unknown[]
  const parsed =
    typeof (raw[0] as Record<string, unknown>)?.kind === 'string'
      ? parseLlmBeats(raw)
      : normalizeBeatsForProduction(raw as SceneBeat[])
  const rawById = new Map<string, unknown>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const id = (item as { beatId?: unknown }).beatId
    if (typeof id === 'string' && id.trim() && !rawById.has(id.trim())) {
      rawById.set(id.trim(), item)
    }
  }
  const filtered = parsed
    .map((beat, index) =>
      overlayPersistedBeatFields(beat, (beat.beatId && rawById.get(beat.beatId)) || raw[index])
    )
    .filter((beat) => {
      if ((beat as { sourceBeatId?: string }).sourceBeatId) return true
      if (beat.kind === 'action') return !!beat.actionDescription?.trim()
      return !!(beat.line?.trim() || beat.actionDescription?.trim())
    })
  return reconcilePromoBeatsWithPlan(scene, filtered)
}

/**
 * Build beats from legacy flat fields (action, narration, dialogue).
 * Does not read scene.beats[].
 */
function buildLegacyBeats(scene: Record<string, unknown>): SceneBeat[] {
  const beats: SceneBeat[] = []
  let seq = 0

  const direction = getSceneDirection(scene)
  const explicitAction = String(
    scene.action ?? scene.visualDescription ?? direction?.sceneDescription ?? ''
  ).trim()

  if (explicitAction) {
    beats.push({
      beatId: mintBeatId(),
      sequenceIndex: seq++,
      kind: 'action',
      actionDescription: explicitAction,
      storyboardImageUrl:
        typeof scene.imageUrl === 'string' ? scene.imageUrl : undefined,
      storyboardImagePrompt:
        typeof scene.imagePrompt === 'string' ? scene.imagePrompt : undefined,
      storyboardImageGcsPath:
        typeof scene.imageGcsPath === 'string' ? scene.imageGcsPath : undefined,
    })
  }

  const narrationText = String(scene.narration ?? '').trim()
  const dialogue = Array.isArray(scene.dialogue) ? scene.dialogue : []
  const hasNarratorInDialogue = dialogue.some(
    (d: Record<string, unknown>) =>
      d?.kind === 'narration' || d?.characterId === NARRATOR_CHARACTER_ID
  )

  if (narrationText && !hasNarratorInDialogue) {
    beats.push({
      beatId: mintBeatId(),
      sequenceIndex: seq++,
      kind: 'narration',
      character: NARRATOR_CHARACTER,
      characterId: NARRATOR_CHARACTER_ID,
      line: narrationText,
      lineId: mintLineId(),
    })
  }

  for (const raw of dialogue) {
    beats.push(dialogueEntryToBeat(raw as Record<string, unknown>, seq++))
  }

  return normalizeBeatsForProduction(beats)
}

/**
 * Convert a legacy flat scene into an ordered beats[] timeline.
 * Order: optional establishing action → standalone narration → dialogue beats.
 */
export function flatSceneToBeats(scene: Record<string, unknown>): SceneBeat[] {
  if (Array.isArray(scene.beats) && scene.beats.length > 0) {
    return normalizeBeatsForProduction(scene.beats as SceneBeat[])
  }
  return buildLegacyBeats(scene)
}

/** Sync legacy dialogue[] / narration from beats for backward compatibility. */
export function beatsToLegacyFields(beats: SceneBeat[]): {
  dialogue: Array<Record<string, unknown>>
  narration?: string
  action?: string
} {
  const dialogue: Array<Record<string, unknown>> = []
  let narration: string | undefined
  const actionParts: string[] = []

  for (const beat of beats) {
    if (beat.kind === 'action') {
      if (beat.actionDescription?.trim()) {
        actionParts.push(beat.actionDescription.trim())
      }
      continue
    }
    if (beat.kind === 'narration') {
      if (beat.line?.trim()) narration = beat.line.trim()
      dialogue.push({
        lineId: beat.lineId ?? mintLineId(),
        character: beat.character ?? NARRATOR_CHARACTER,
        characterId: beat.characterId ?? NARRATOR_CHARACTER_ID,
        line: beat.line ?? '',
        kind: 'narration',
        voiceDirection: beat.voiceDirection,
        storyboardImageUrl: beat.storyboardImageUrl,
        storyboardImagePrompt: beat.storyboardImagePrompt,
        storyboardImageGcsPath: beat.storyboardImageGcsPath,
        storyboardImageVersions: beat.storyboardImageVersions,
        storyboardImageVersionId: beat.storyboardImageVersionId,
        storyboardImageTier: beat.storyboardImageTier,
        audioUrl: beat.audioUrl,
        duration: beat.durationSeconds,
      })
      continue
    }
    dialogue.push({
      lineId: beat.lineId ?? mintLineId(),
      character: beat.character ?? '',
      characterId: beat.characterId,
      line: beat.line ?? '',
      kind: 'dialogue',
      voiceDirection: beat.voiceDirection,
      storyboardImageUrl: beat.storyboardImageUrl,
      storyboardImagePrompt: beat.storyboardImagePrompt,
      storyboardImageGcsPath: beat.storyboardImageGcsPath,
      storyboardImageVersions: beat.storyboardImageVersions,
      storyboardImageVersionId: beat.storyboardImageVersionId,
      storyboardImageTier: beat.storyboardImageTier,
      audioUrl: beat.audioUrl,
      duration: beat.durationSeconds,
    })
  }

  return {
    dialogue,
    narration,
    action: actionParts.length > 0 ? actionParts.join('\n\n') : undefined,
  }
}

/** Apply beats to a scene object and dual-write legacy fields. */
export function applyBeatsToScene(
  scene: Record<string, unknown>,
  beats: SceneBeat[]
): Record<string, unknown> {
  const dir = scene?.sceneDirection as Record<string, unknown> | undefined
  const priorHashMatched =
    Boolean(dir && typeof dir === 'object' && typeof dir.basedOnContentHash === 'string') &&
    dir!.basedOnContentHash === generateSceneContentHash(scene)

  const normalized = normalizeBeatsForProduction(beats)
  const legacy = beatsToLegacyFields(normalized)
  const next: Record<string, unknown> = {
    ...scene,
    beats: normalized,
    dialogue: legacy.dialogue,
    ...(legacy.narration !== undefined ? { narration: legacy.narration } : {}),
    ...(legacy.action !== undefined ? { action: legacy.action } : {}),
  }
  return priorHashMatched ? stampSceneDirectionContentHash(next) : next
}

/** Move `list[from]` to index `to`, leaving the rest in order. */
function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

function isBeatCoveredByCue(cues: SceneMusicCue[], beatIndex: number): boolean {
  return cues.some((cue) => beatIndex >= cue.beatStart && beatIndex <= cue.beatEnd)
}

/**
 * Re-derive `musicEnabled` for beats the move carried across a cue boundary.
 *
 * Cue ranges are positional — a cue scores this stretch of the scene, not
 * these particular beats — so a beat dragged into a scored stretch should
 * start playing it and one dragged out should stop. Beats that land on the
 * same side of every boundary keep whatever flag they had, because there the
 * flag is the user's per-beat override from the script panel and the move says
 * nothing about it.
 */
function reconcileMusicEnabledAfterMove(
  beats: SceneBeat[],
  cues: SceneMusicCue[],
  indexBefore: Map<string, number>
): SceneBeat[] {
  if (cues.length === 0) return beats

  return beats.map((beat, index) => {
    const before = indexBefore.get(beat.beatId)
    if (before === undefined) return beat
    const covered = isBeatCoveredByCue(cues, index)
    if (isBeatCoveredByCue(cues, before) === covered) return beat
    return beat.musicEnabled === covered ? beat : { ...beat, musicEnabled: covered }
  })
}

/**
 * Beats whose `CONTINUE` transition no longer describes the beat above them.
 *
 * `CONTINUE` and the end frame it is shot against are a statement about the
 * *previous* beat, so a move silently re-points them at a new neighbour. The
 * frames themselves are still valid images and are left alone; this names the
 * joins so the UI can ask the user to re-shoot them rather than quietly
 * regenerating work they paid for.
 */
export function findBrokenContinuityBeats(
  beatsBefore: SceneBeat[],
  beatsAfter: SceneBeat[]
): string[] {
  const previousBefore = new Map<string, string | undefined>()
  beatsBefore.forEach((beat, index) => {
    previousBefore.set(beat.beatId, beatsBefore[index - 1]?.beatId)
  })

  const broken: string[] = []
  beatsAfter.forEach((beat, index) => {
    if (beat.beatDirection?.transition !== 'CONTINUE') return
    if (!previousBefore.has(beat.beatId)) return
    if (previousBefore.get(beat.beatId) === beatsAfter[index - 1]?.beatId) return
    broken.push(beat.beatId)
  })
  return broken
}

/**
 * Move one beat to a new position, keeping every positional derivative in step.
 *
 * A `beatId` encodes no position, so the beat's own frames, audio, reference
 * selection and direction travel with it for free. What has to be reconciled
 * is everything keyed by *where* a beat sits: `sequenceIndex` and the legacy
 * `dialogue[]` / `action` mirrors (rewritten by `applyBeatsToScene`), the
 * movement each beat belongs to, and which beats a music cue now covers.
 *
 * Movement and cue ranges deliberately stay where they are and the beats move
 * through them — both describe a stretch of the scene's running order, not a
 * set of beats.
 */
export function reorderSceneBeats(
  scene: Record<string, unknown>,
  fromIndex: number,
  toIndex: number
): Record<string, unknown> {
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex)) return scene
  if (fromIndex === toIndex) return scene

  const beats = getSceneBeats(scene)
  if (beats.length < 2) return scene
  if (fromIndex < 0 || fromIndex >= beats.length) return scene
  if (toIndex < 0 || toIndex >= beats.length) return scene

  const indexBefore = new Map(beats.map((beat, index) => [beat.beatId, index]))
  const cues = parsePersistedMusicCues(scene.sceneMusicCues, beats)
  const moved = reconcileMusicEnabledAfterMove(
    moveItem(beats, fromIndex, toIndex),
    cues,
    indexBefore
  )

  // An authored arc is the scene's intent and is never recut, and a beat count
  // that has not changed means a derived one still fits, so the persisted
  // ranges are reused as-is when there are any. Only `movementIndex` moves.
  const persistedMovements = parsePersistedSceneMovements(scene.sceneMovements, moved)
  const movements =
    persistedMovements.length > 0 ? persistedMovements : getSceneMovements(scene, moved)
  const tagged = applySceneMovements(scene, movements, moved)

  return applyBeatsToScene(tagged.scene, tagged.beats)
}

/** Persist establishing / scene-card image to scene.imageUrl and the action beat. */
export function applyEstablishingImageToScene(
  scene: Record<string, unknown>,
  imageUrl: string,
  extras?: {
    imagePrompt?: string
    imageGcsPath?: string
    source?: MediaVersionSource
    restoreVersionId?: string
  }
): Record<string, unknown> {
  const source = extras?.source ?? 'generate'
  const withSceneStill = assignStillUrl(scene, SCENE_STILL_SLOT, imageUrl, {
    source,
    prompt: extras?.imagePrompt,
    restoreVersionId: extras?.restoreVersionId,
  })
  const resolvedSceneUrl =
    (typeof withSceneStill.imageUrl === 'string' && withSceneStill.imageUrl.trim()) || imageUrl
  const beats = getSceneBeats(scene).map((beat) => {
    if (beat.kind !== 'action') return beat
    const stamped = assignStillUrl(
      beat as unknown as Record<string, unknown>,
      BEAT_START_STILL_SLOT,
      resolvedSceneUrl,
      {
        source,
        prompt: extras?.imagePrompt,
        ...(resolvedSceneUrl ? {} : { restoreVersionId: extras?.restoreVersionId }),
      }
    )
    const startTier = tierForAssignedStill(stamped, BEAT_START_STILL_SLOT)
    return {
      ...stamped,
      ...(startTier ? { storyboardImageTier: startTier } : {}),
      ...(extras?.imageGcsPath
        ? { storyboardImageGcsPath: extras.imageGcsPath }
        : {}),
      ...(extras?.imagePrompt
        ? { storyboardImagePrompt: extras.imagePrompt }
        : {}),
      ...beatStillImageStamp(beat, { imagePrompt: extras?.imagePrompt }),
    } as SceneBeat
  })
  return applyBeatsToScene(
    {
      ...withSceneStill,
      ...(extras?.imagePrompt ? { imagePrompt: extras.imagePrompt } : {}),
      ...(extras?.imageGcsPath ? { imageGcsPath: extras.imageGcsPath } : {}),
    },
    beats
  )
}

/**
 * Resolve the spoken beat that corresponds to dialogue[] index.
 * Prefers lineId match, then spoken-order index, then line-text / Nth spoken beat.
 */
export function resolveDialogueBeat(
  scene: Record<string, unknown>,
  dialogueIndex: number
): { beat: SceneBeat; beatIndex: number } | null {
  if (!Number.isInteger(dialogueIndex) || dialogueIndex < 0) return null

  const dialogue = Array.isArray(scene.dialogue)
    ? (scene.dialogue as Array<Record<string, unknown>>)
    : []
  const targetEntry = dialogue[dialogueIndex]
  if (!targetEntry) return null

  const targetLineId =
    typeof targetEntry.lineId === 'string' ? targetEntry.lineId.trim() : undefined
  const targetLine = String(targetEntry.line ?? targetEntry.text ?? '').trim()

  const beats = getSceneBeats(scene)
  let spokenIdx = 0
  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i]
    if (beat.kind === 'action') continue

    let matches = false
    if (targetLineId && beat.lineId === targetLineId) {
      matches = true
    } else if (!targetLineId) {
      const resolvedIdx = beat.lineId?.trim()
        ? dialogue.findIndex((entry) => entry?.lineId === beat.lineId)
        : spokenIdx
      matches = resolvedIdx === dialogueIndex
    }

    if (!beat.lineId?.trim()) {
      spokenIdx++
    }

    if (matches) return { beat, beatIndex: i }
  }

  const spoken = beats
    .map((beat, beatIndex) => ({ beat, beatIndex }))
    .filter(({ beat }) => beat.kind === 'dialogue' || beat.kind === 'narration')

  if (targetLine) {
    const byText = spoken.find(({ beat }) => (beat.line || '').trim() === targetLine)
    if (byText) return byText
  }

  return spoken[dialogueIndex] ?? null
}

/** Persist a dialogue-line storyboard image to beats[] and dialogue[]. */
export function applyDialogueStoryboardImageToScene(
  scene: Record<string, unknown>,
  dialogueIndex: number,
  imageUrl: string,
  extras?: {
    imagePrompt?: string
    imageGcsPath?: string
    source?: MediaVersionSource
    restoreVersionId?: string
  }
): Record<string, unknown> {
  const resolved = resolveDialogueBeat(scene, dialogueIndex)
  const beats = getSceneBeats(scene).map((beat, beatIndex) => {
    if (!resolved || beatIndex !== resolved.beatIndex) return beat
    const stamped = assignStillUrl(
      beat as unknown as Record<string, unknown>,
      DIALOGUE_STILL_SLOT,
      imageUrl,
      {
        source: extras?.source ?? 'generate',
        prompt: extras?.imagePrompt,
        restoreVersionId: extras?.restoreVersionId,
      }
    )
    return {
      ...stamped,
      ...(extras?.imageGcsPath
        ? { storyboardImageGcsPath: extras.imageGcsPath }
        : {}),
      ...(extras?.imagePrompt
        ? { storyboardImagePrompt: extras.imagePrompt }
        : {}),
      ...beatStillImageStamp(beat, { imagePrompt: extras?.imagePrompt }),
    } as SceneBeat
  })

  return applyBeatsToScene(scene, beats)
}

export interface BeatStoryboardImageExtras {
  imagePrompt?: string
  imageGcsPath?: string
  imageTier?: 'draft' | 'final'
  frameRole?: 'start' | 'action-start' | 'end'
  source?: MediaVersionSource
  restoreVersionId?: string
  /** Pass, drift, or miss from the adherence check. Null clears a previous band. */
  referenceStatus?: StoryboardReferenceStatus | null
  referenceReason?: string | null
}

function referenceStatusFromExtras(
  extras?: BeatStoryboardImageExtras
): StoryboardReferenceStatus | undefined {
  const status = extras?.referenceStatus
  if (status === 'pass' || status === 'drift' || status === 'miss') return status
  return undefined
}

function referenceReasonFromExtras(extras?: BeatStoryboardImageExtras): string | undefined {
  if (!referenceStatusFromExtras(extras)) return undefined
  const reason = extras?.referenceReason?.trim()
  return reason || undefined
}

function stillAssignOptions(extras?: BeatStoryboardImageExtras) {
  return {
    source: extras?.source ?? 'generate',
    prompt: extras?.imagePrompt,
    restoreVersionId: extras?.restoreVersionId,
    ...(extras?.restoreVersionId ? {} : { tier: extras?.imageTier }),
  }
}

/** Beat-level tier follows the version that is current, including after restore. */
function tierForAssignedStill(
  row: Record<string, unknown>,
  spec: StillSlotSpec,
  extras?: BeatStoryboardImageExtras
): 'draft' | 'final' | undefined {
  if (extras?.restoreVersionId) {
    return restoredStillTier(row[spec.versionsKey], extras.restoreVersionId)
  }
  return extras?.imageTier
}

/** Persist a beat-index storyboard image to beats[] and legacy dialogue[]. */
export function applyBeatStoryboardImageToScene(
  scene: Record<string, unknown>,
  beatIndex: number,
  imageUrl: string,
  extras?: BeatStoryboardImageExtras
): Record<string, unknown> {
  const beats = getSceneBeats(scene)
  if (!beats[beatIndex]) return scene

  const frameRole = extras?.frameRole ?? 'start'
  const source = extras?.source ?? 'generate'

  if (frameRole === 'action-start') {
    const stamped = assignStillUrl(
      beats[beatIndex] as unknown as Record<string, unknown>,
      BEAT_ACTION_START_STILL_SLOT,
      imageUrl,
      stillAssignOptions(extras)
    )
    const actionStartTier = tierForAssignedStill(
      stamped,
      BEAT_ACTION_START_STILL_SLOT,
      extras
    )
    beats[beatIndex] = {
      ...stamped,
      storyboardStartImageError: undefined,
      ...(actionStartTier ? { storyboardStartImageTier: actionStartTier } : {}),
      ...(extras?.imageGcsPath
        ? { storyboardStartImageGcsPath: extras.imageGcsPath }
        : {}),
      ...(extras?.imagePrompt
        ? { storyboardStartImagePrompt: extras.imagePrompt }
        : {}),
      ...beatStillImageStamp(beats[beatIndex], { imagePrompt: extras?.imagePrompt }),
    } as SceneBeat
    return applyBeatsToScene(scene, beats)
  }

  if (frameRole === 'end') {
    const stamped = assignStillUrl(
      beats[beatIndex] as unknown as Record<string, unknown>,
      BEAT_END_STILL_SLOT,
      imageUrl,
      stillAssignOptions(extras)
    )
    const endTier = tierForAssignedStill(
      stamped,
      BEAT_END_STILL_SLOT,
      extras
    )
    beats[beatIndex] = {
      ...stamped,
      storyboardEndImageError: undefined,
      ...(endTier ? { storyboardEndImageTier: endTier } : {}),
      ...(extras?.imageGcsPath
        ? { storyboardEndImageGcsPath: extras.imageGcsPath }
        : {}),
      ...(extras?.imagePrompt
        ? { storyboardEndImagePrompt: extras.imagePrompt }
        : {}),
    } as SceneBeat
    return applyBeatsToScene(scene, beats)
  }

  const previous = beats[beatIndex]
  const stamp = beatStillImageStamp(previous, { imagePrompt: extras?.imagePrompt })
  const withVersion = assignStillUrl(
    previous as unknown as Record<string, unknown>,
    BEAT_START_STILL_SLOT,
    imageUrl,
    stillAssignOptions(extras)
  )
  const startTier = tierForAssignedStill(withVersion, BEAT_START_STILL_SLOT, extras)
  beats[beatIndex] = {
    ...withVersion,
    storyboardImageError: undefined,
    ...stamp,
    ...(startTier ? { storyboardImageTier: startTier } : {}),
    ...(extras?.imageGcsPath
      ? { storyboardImageGcsPath: extras.imageGcsPath }
      : {}),
    ...(extras?.imagePrompt
      ? { storyboardImagePrompt: extras.imagePrompt }
      : {}),
    storyboardImageReferenceStatus: referenceStatusFromExtras(extras),
    storyboardImageReferenceReason: referenceReasonFromExtras(extras),
  } as SceneBeat

  let updated = applyBeatsToScene(scene, beats)
  if (beatIndex === 0 && beats[0]?.kind === 'action') {
    const resolvedSceneUrl = beats[0]?.storyboardImageUrl || imageUrl
    updated = assignStillUrl(updated, SCENE_STILL_SLOT, resolvedSceneUrl, {
      source,
      prompt: extras?.imagePrompt,
      tier: startTier,
      ...(resolvedSceneUrl ? {} : { restoreVersionId: extras?.restoreVersionId }),
    })
    return {
      ...updated,
      ...(extras?.imagePrompt ? { imagePrompt: extras.imagePrompt } : {}),
      ...(extras?.imageGcsPath ? { imageGcsPath: extras.imageGcsPath } : {}),
    }
  }
  return updated
}

/** Remove the optional F2V start frame (t=0s action start) from a beat. */
export function clearBeatStoryboardStartImageFromScene(
  scene: Record<string, unknown>,
  beatIndex: number
): Record<string, unknown> {
  const beats = getSceneBeats(scene)
  if (!beats[beatIndex]) return scene

  const {
    storyboardStartImageUrl,
    storyboardStartImagePrompt,
    storyboardStartImageGcsPath,
    storyboardStartImageTier,
    storyboardStartImageError,
    storyboardStartImageVersionId,
    ...rest
  } = beats[beatIndex]
  beats[beatIndex] = rest as SceneBeat

  return applyBeatsToScene(scene, beats)
}

/** Remove the optional end frame from a beat. */
export function clearBeatStoryboardEndImageFromScene(
  scene: Record<string, unknown>,
  beatIndex: number
): Record<string, unknown> {
  const beats = getSceneBeats(scene)
  if (!beats[beatIndex]) return scene

  const {
    storyboardEndImageUrl,
    storyboardEndImagePrompt,
    storyboardEndImageGcsPath,
    storyboardEndImageTier,
    storyboardEndImageError,
    storyboardEndImageVersionId,
    ...rest
  } = beats[beatIndex]
  beats[beatIndex] = rest as SceneBeat

  return applyBeatsToScene(scene, beats)
}

/** Persist user-verified reference selection on a beat by beatId. */
export function applyBeatReferenceSelectionToScene(
  scene: Record<string, unknown>,
  beatId: string,
  selection: BeatReferenceSelection
): Record<string, unknown> {
  const beats = getSceneBeats(scene)
  const beatIndex = beats.findIndex((b) => b.beatId === beatId)
  if (beatIndex < 0) return scene

  beats[beatIndex] = {
    ...beats[beatIndex],
    referenceSelection: {
      ...selection,
      resolvedAt: selection.resolvedAt || new Date().toISOString(),
      source: selection.source ?? 'user',
    },
  }

  return applyBeatsToScene(scene, beats)
}

/** Apply Express SSE / manual storyboard image updates to a single scene. */
export function applyExpressStoryboardImageToScene(
  scene: Record<string, unknown>,
  params: {
    imageUrl: string
    beatIndex?: number
    dialogueIndex?: number
    imageTier?: 'draft' | 'final'
    imagePrompt?: string
    imageGcsPath?: string
    frameRole?: 'start' | 'action-start' | 'end'
    referenceStatus?: StoryboardReferenceStatus | null
    referenceReason?: string | null
  }
): Record<string, unknown> {
  const { imageUrl, beatIndex, dialogueIndex, imageTier, imagePrompt, imageGcsPath, frameRole } =
    params

  if (typeof beatIndex === 'number') {
    return applyExpressStoryboardStatus(
      applyBeatStoryboardImageToScene(scene, beatIndex, imageUrl, {
        imagePrompt,
        imageGcsPath,
        imageTier,
        frameRole,
        source: 'express',
        referenceStatus: params.referenceStatus,
        referenceReason: params.referenceReason,
      })
    )
  }

  if (typeof dialogueIndex === 'number') {
    const dialogue = [...(Array.isArray(scene.dialogue) ? (scene.dialogue as unknown[]) : [])]
    const line = dialogue[dialogueIndex] as Record<string, unknown> | undefined
    if (line) {
      dialogue[dialogueIndex] = assignStillUrl(
        {
          ...line,
          ...(imageTier ? { storyboardImageTier: imageTier } : {}),
          ...(imagePrompt ? { storyboardImagePrompt: imagePrompt } : {}),
          ...(imageGcsPath ? { storyboardImageGcsPath: imageGcsPath } : {}),
        },
        DIALOGUE_STILL_SLOT,
        imageUrl,
        { source: 'express', prompt: imagePrompt }
      )
    }
    return applyExpressStoryboardStatus({ ...scene, dialogue })
  }

  return {
    ...assignStillUrl(scene, SCENE_STILL_SLOT, imageUrl, {
      source: 'express',
      prompt: imagePrompt,
    }),
    ...(imagePrompt ? { imagePrompt } : {}),
    ...(imageGcsPath ? { imageGcsPath } : {}),
  }
}

/** Persist a beat-frame generation error from Express SSE (cleared on later success). */
export function applyExpressStoryboardImageErrorToScene(
  scene: Record<string, unknown>,
  params: {
    error: string
    beatIndex?: number
    frameRole?: 'start' | 'action-start' | 'end'
  }
): Record<string, unknown> {
  const { error, beatIndex, frameRole = 'start' } = params
  if (typeof beatIndex !== 'number') return scene
  const beats = getSceneBeats(scene)
  if (!beats[beatIndex]) return scene
  beats[beatIndex] =
    frameRole === 'end'
      ? { ...beats[beatIndex], storyboardEndImageError: error }
      : frameRole === 'action-start'
        ? { ...beats[beatIndex], storyboardStartImageError: error }
        : { ...beats[beatIndex], storyboardImageError: error }
  return applyBeatsToScene(scene, beats)
}

/** Stable fingerprint of beat script prose for pre-vis invalidation. */
export function beatContentFingerprint(beat: SceneBeat): string {
  if (beat.kind === 'action') {
    return (beat.actionDescription ?? '').trim()
  }
  const character = (beat.character ?? '').trim().toUpperCase()
  const line = (beat.line ?? '').trim()
  return `${beat.kind}|${character}|${line}`
}

function beatMatchKey(beat: SceneBeat, index: number): string {
  const character = (beat.character ?? '').trim().toUpperCase()
  return `${index}|${beat.kind}|${character}`
}

export interface ReconcileBeatsResult {
  beats: SceneBeat[]
  /** Fingerprints before reconciliation keyed by beatId. */
  priorFingerprints: Map<string, string>
  /** Fingerprints after reconciliation keyed by beatId. */
  newFingerprints: Map<string, string>
}

/**
 * Reconcile existing beats with current script fields (heading, action, dialogue).
 * Preserves beatIds and storyboard media when beat text is unchanged.
 */
export function reconcileBeatsWithScriptContent(
  scene: Record<string, unknown>
): ReconcileBeatsResult {
  const existing = getSceneBeats(scene)
  const derived = deriveBeatsFromSceneContent(scene)

  const priorFingerprints = new Map<string, string>()
  for (const beat of existing) {
    priorFingerprints.set(beat.beatId, beatContentFingerprint(beat))
  }

  const existingByKey = new Map<string, SceneBeat>()
  existing.forEach((beat, index) => {
    existingByKey.set(beatMatchKey(beat, index), beat)
  })

  const reconciled: SceneBeat[] = derived.map((derivedBeat, index) => {
    const key = beatMatchKey(derivedBeat, index)
    const match = existingByKey.get(key)

    if (match) {
      return {
        ...match,
        sequenceIndex: index,
        kind: derivedBeat.kind,
        actionDescription: derivedBeat.actionDescription,
        character: derivedBeat.character,
        characterId: derivedBeat.characterId ?? match.characterId,
        line: derivedBeat.line,
        lineId: derivedBeat.lineId ?? match.lineId,
      }
    }

    return {
      ...derivedBeat,
      beatId: mintBeatId(),
      sequenceIndex: index,
    }
  })

  const normalized = normalizeBeatsForProduction(reconciled)
  const newFingerprints = new Map<string, string>()
  for (const beat of normalized) {
    newFingerprints.set(beat.beatId, beatContentFingerprint(beat))
  }

  return { beats: normalized, priorFingerprints, newFingerprints }
}

function beatFingerprintChanged(
  beat: SceneBeat,
  priorFingerprints: Map<string, string>,
  newFingerprints: Map<string, string>
): boolean {
  const prior = priorFingerprints.get(beat.beatId)
  const next = newFingerprints.get(beat.beatId)
  if (prior === undefined || next === undefined) return true
  return prior !== next
}

function clearBeatStoryboardFrames(beat: SceneBeat): SceneBeat {
  const next = { ...beat }
  delete next.storyboardImageUrl
  delete next.storyboardImageGcsPath
  delete next.storyboardImagePrompt
  delete next.storyboardImagePromptDirectionKey
  delete next.storyboardImageDirectionKey
  delete next.storyboardImageContentKey
  delete next.storyboardImageTier
  delete next.storyboardImageReferenceStatus
  delete next.storyboardImageReferenceReason
  delete next.storyboardStartImageUrl
  delete next.storyboardStartImageGcsPath
  delete next.storyboardStartImagePrompt
  delete next.storyboardStartImageTier
  delete next.storyboardEndImageUrl
  delete next.storyboardEndImageGcsPath
  delete next.storyboardEndImagePrompt
  delete next.storyboardEndImageTier
  return next
}

/**
 * After a scene edit, align beats[] with revised flat script fields and clear
 * storyboard frames for beats whose content changed.
 */
export function reconcileSceneBeatsFromScript(
  scene: Record<string, unknown>,
  originalScene: Record<string, unknown>
): Record<string, unknown> {
  const { beats, priorFingerprints, newFingerprints } = reconcileBeatsWithScriptContent(scene)
  let working = applyBeatsToScene(scene, beats)

  const updatedBeats = getSceneBeats(working).map((beat) => {
    if (!beatFingerprintChanged(beat, priorFingerprints, newFingerprints)) {
      return beat
    }
    return clearBeatStoryboardFrames(beat)
  })
  working = applyBeatsToScene(working, updatedBeats)

  const priorAction = String(originalScene.action ?? originalScene.visualDescription ?? '').trim()
  const nextAction = String(working.action ?? working.visualDescription ?? '').trim()
  if (priorAction !== nextAction || !priorFingerprints.size) {
    delete working.imageUrl
    delete working.imageGcsPath
    delete working.imagePrompt
    delete working.imageGeneratedAt
  }

  return working
}

export function getSceneBeats(scene: Record<string, unknown> | null | undefined): SceneBeat[] {
  if (!scene) return []
  const rawBeats =
    Array.isArray(scene.beats) && scene.beats.length > 0
      ? normalizeBeatsForProduction(scene.beats as SceneBeat[])
      : flatSceneToBeats(scene)
  const beats = reconcilePromoBeatsWithPlan(scene, rawBeats)
  return hydrateBeatAudioFromLegacy(
    scene,
    hydrateBeatStoryboardMediaFromLegacy(scene, beats)
  )
}

/** Beats used for storyboard frame slots and playback (full beat timeline). */
export function getStoryboardTimelineBeats(
  scene: Record<string, unknown> | null | undefined
): SceneBeat[] {
  if (!scene) return []
  return getSceneBeats(scene)
}

/** Map gallery timeline slot or beatId to raw getSceneBeats() index. */
export function resolveRawBeatIndex(
  scene: Record<string, unknown>,
  params: { beatId: string } | { timelineBeatIndex: number }
): number | undefined {
  const beats = getSceneBeats(scene)

  if ('beatId' in params) {
    const idx = beats.findIndex((beat) => beat.beatId === params.beatId)
    return idx >= 0 ? idx : undefined
  }

  const timelineBeat = getStoryboardTimelineBeats(scene)[params.timelineBeatIndex]
  if (!timelineBeat?.beatId) return undefined

  const idx = beats.findIndex((beat) => beat.beatId === timelineBeat.beatId)
  return idx >= 0 ? idx : undefined
}

export function getStoryboardStatus(
  scene: Record<string, unknown> | null | undefined
): StoryboardStatus {
  const status = scene?.storyboardStatus
  if (status === 'approved' || status === 'pending_review' || status === 'none') {
    return status
  }
  return 'none'
}

export function isStoryboardApproved(scene: Record<string, unknown> | null | undefined): boolean {
  return getStoryboardStatus(scene) === 'approved'
}

/** Every active (non-excluded) beat has a start-frame still. */
export function sceneHasCompletePreVisFrames(
  scene: Record<string, unknown> | null | undefined
): boolean {
  if (!scene) return false
  const beats = getSceneBeats(scene).filter((beat) => !isBeatExcluded(beat))
  return beats.length > 0 && beats.every((beat) => Boolean(beat.storyboardImageUrl?.trim()))
}

/**
 * Beat-first clip generation does not wait on Pre-Vis approval.
 * A scene can generate as soon as it exists.
 */
export function isVideoGenerationUnlocked(
  scene: Record<string, unknown> | null | undefined
): boolean {
  return !!scene
}

/** Stamp approved when a bookend already has a start frame on every beat. */
export function stampApprovedIfVideoUnlocked(
  scene: Record<string, unknown>
): { scene: Record<string, unknown>; stamped: boolean } {
  if (isStoryboardApproved(scene)) return { scene, stamped: false }
  if (!isTitleOrCinematicScene(scene) || !sceneHasCompletePreVisFrames(scene)) {
    return { scene, stamped: false }
  }
  return {
    scene: {
      ...scene,
      storyboardStatus: 'approved',
      storyboardApprovedAt: new Date().toISOString(),
    },
    stamped: true,
  }
}

/**
 * After Express writes a still, bookends with complete frames become approved.
 * Other scenes keep the status they already have. Pre-Vis approval is not a clip gate.
 */
export function applyExpressStoryboardStatus(
  scene: Record<string, unknown>
): Record<string, unknown> {
  if (isTitleOrCinematicScene(scene) && sceneHasCompletePreVisFrames(scene)) {
    return {
      ...scene,
      storyboardStatus: 'approved',
      storyboardApprovedAt:
        typeof scene.storyboardApprovedAt === 'string' && scene.storyboardApprovedAt.trim()
          ? scene.storyboardApprovedAt
          : new Date().toISOString(),
    }
  }
  return scene
}

export function sceneBeatsNeedStoryboard(scene: Record<string, unknown>): boolean {
  const beats = getSceneBeats(scene)
  return beats.some((b) => !b.storyboardImageUrl?.trim())
}

export function isProjectBeatsMigrated(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== 'object') return false
  const visionPhase = (metadata as Record<string, unknown>).visionPhase
  if (!visionPhase || typeof visionPhase !== 'object') return false
  const flag = (visionPhase as Record<string, unknown>)[BEAT_MIGRATION_FLAG]
  return typeof flag === 'string' && flag.length > 0
}

export interface MigrateBeatsResult {
  metadata: Record<string, unknown>
  migratedSceneCount: number
  changed: boolean
}

/** Idempotent: ensure every scene has beats[] derived from legacy fields. */
export function migrateProjectToBeats(metadata: unknown): MigrateBeatsResult {
  const empty: MigrateBeatsResult = {
    metadata: (metadata && typeof metadata === 'object'
      ? JSON.parse(JSON.stringify(metadata))
      : {}) as Record<string, unknown>,
    migratedSceneCount: 0,
    changed: false,
  }
  if (!metadata || typeof metadata !== 'object') return empty

  const cloned = JSON.parse(JSON.stringify(metadata)) as Record<string, unknown>
  const visionPhase = cloned.visionPhase as Record<string, unknown> | undefined
  if (!visionPhase) return empty

  const scriptRoot = visionPhase.script as Record<string, unknown> | undefined
  const nested = scriptRoot?.script as Record<string, unknown> | undefined
  const scenes = (nested?.scenes ?? scriptRoot?.scenes) as unknown[]
  if (!Array.isArray(scenes) || scenes.length === 0) return empty

  let migratedSceneCount = 0
  let changed = false

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i] as Record<string, unknown>
    const parsed = tryParseExistingBeats(scene)
    const hadValidBeats = parsed.length > 0
    const baseBeats = hadValidBeats ? parsed : deriveBeatsFromSceneContent(scene)
    const hydratedBeats = hydrateBeatStoryboardMediaFromLegacy(scene, baseBeats)
    const nextScene = applyDerivedSfxToScene(
      applyBeatsToScene(scene, hydratedBeats),
      hydratedBeats
    )
    const sceneChanged = JSON.stringify(scene) !== JSON.stringify(nextScene)
    if (sceneChanged) {
      scenes[i] = nextScene
      changed = true
      if (!hadValidBeats && baseBeats.length > 0) migratedSceneCount++
    }
  }

  if (changed) {
    visionPhase[BEAT_MIGRATION_FLAG] = new Date().toISOString()
  }

  return { metadata: cloned, migratedSceneCount, changed }
}

/**
 * Promote legacy end frames to start when start is missing; preserve distinct
 * end frames (`storyboardEndImageUrl !== storyboardImageUrl`) for F2V interpolation,
 * and strip duplicate or orphan storyboardEndImage* fields.
 */
export function migrateSceneBeatsToStartFrameOnly(
  scene: Record<string, unknown>
): Record<string, unknown> {
  const beats = getSceneBeats(scene)
  if (beats.length === 0) return scene

  let changed = false
  const nextBeats = beats.map((beat) => {
    const startUrl = pickStoryboardString(beat.storyboardImageUrl)
    const actionStartUrl = pickStoryboardString(beat.storyboardStartImageUrl)
    const endUrl = pickStoryboardString(beat.storyboardEndImageUrl)
    const hasEndFields =
      !!endUrl ||
      !!pickStoryboardString(beat.storyboardEndImageGcsPath) ||
      !!pickStoryboardString(beat.storyboardEndImagePrompt) ||
      beat.storyboardEndImageTier != null

    if (!hasEndFields) return beat

    // Preserve valid, distinct End Frames when Shot Still or Start Frame is also present (F2V support)
    if ((startUrl || actionStartUrl) && endUrl && endUrl !== startUrl) {
      return beat
    }

    changed = true
    const {
      storyboardEndImageUrl: _endUrl,
      storyboardEndImageGcsPath: _endGcs,
      storyboardEndImagePrompt: _endPrompt,
      storyboardEndImageTier: _endTier,
      ...rest
    } = beat

    if (!startUrl && endUrl) {
      return {
        ...rest,
        storyboardImageUrl: endUrl,
        ...(pickStoryboardString(beat.storyboardEndImageGcsPath)
          ? { storyboardImageGcsPath: pickStoryboardString(beat.storyboardEndImageGcsPath) }
          : {}),
        ...(pickStoryboardString(beat.storyboardEndImagePrompt)
          ? { storyboardImagePrompt: pickStoryboardString(beat.storyboardEndImagePrompt) }
          : {}),
        ...(beat.storyboardEndImageTier
          ? { storyboardImageTier: beat.storyboardEndImageTier }
          : {}),
      }
    }

    return rest as SceneBeat
  })

  if (!changed) return scene
  return applyBeatsToScene(scene, nextBeats)
}

const SET_CONTEXT_LABEL = /^(Props|Atmosphere|Lighting|Colou?r|Location|Set)\s*:\s*/i

/**
 * Is this clause scene-wide detail rather than this beat's staging?
 *
 * Matched against the scene's own direction so only text a previous pass
 * copied out of it is removed — a writer who mentions the atmosphere in a
 * beat's action keeps it.
 */
function isSceneSetContextClause(
  clause: string,
  direction: SceneDirectionShape | undefined
): boolean {
  const body = clause.replace(SET_CONTEXT_LABEL, '').trim().replace(/[.\s]+$/, '')
  if (!body) return true

  // Both dumps comma-joined their fields, and a field can itself contain a
  // comma ("cold, teal-cyan accents"), so the clause is consumed value by
  // value rather than split on the separator.
  const fragments = [
    direction?.lighting?.overallMood,
    direction?.lighting?.timeOfDay,
    direction?.lighting?.colorTemperature,
    ...(direction?.scene?.keyProps ?? []),
  ]
    .map((value) => value?.trim())
    .filter((value): value is string => !!value && value.length > 2)
    .sort((a, b) => b.length - a.length)
  if (fragments.length === 0) return false

  let remaining = body
  for (const fragment of fragments) {
    remaining = remaining.replace(
      new RegExp(fragment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'),
      ''
    )
  }
  return !/[\p{L}\p{N}]/u.test(remaining)
}

/**
 * Remove scene-wide detail a previous pass dumped onto one beat, and anything
 * it then said twice.
 *
 * Earlier versions of `buildSetContext` and `buildLightingCue` appended the
 * scene's prop catalog and its lighting grammar to the first and last beat of
 * every scene. That text lands in `actionDescription`, is copied into
 * `beatDirection.frozenMoment`, and is re-matched into `beatDirection.keyProps`
 * — so a beat framing one object asked the image model for three it never
 * staged, on every regeneration. Idempotent, and a no-op for beats that were
 * never dumped on.
 */
export function stripSceneSetContextFromText(
  text: string | undefined,
  direction: SceneDirectionShape | undefined
): string {
  const trimmed = text?.trim()
  if (!trimmed) return ''

  const clauses = trimmed.split(/(?<=[.!?])\s+/).filter((clause) => clause.trim())
  const kept: string[] = []
  const seen = new Set<string>()

  for (const clause of clauses) {
    if (isSceneSetContextClause(clause, direction)) continue
    const key = clause
      .replace(SET_CONTEXT_LABEL, '')
      .trim()
      .replace(/[.\s]+$/, '')
      .toLowerCase()
    if (key && seen.has(key)) continue
    if (key) seen.add(key)
    kept.push(clause.trim())
  }

  // Every clause was scene-level: the beat still needs its own text, so the
  // original stands rather than being emptied out.
  if (kept.length === 0) return trimmed
  return kept.join(' ').replace(/\s{2,}/g, ' ').trim()
}

function stripSceneSetContextFromBeat(
  beat: SceneBeat,
  direction: SceneDirectionShape | undefined
): SceneBeat {
  const next = { ...beat }
  let changed = false

  const action = stripSceneSetContextFromText(beat.actionDescription, direction)
  if (action && action !== beat.actionDescription?.trim()) {
    next.actionDescription = action
    changed = true
  }

  const moment = stripSceneSetContextFromText(beat.beatDirection?.frozenMoment, direction)
  if (moment && moment !== beat.beatDirection?.frozenMoment?.trim()) {
    next.beatDirection = { ...beat.beatDirection, frozenMoment: moment }
    changed = true
  }

  // `collectKeyPropsForBeat` matched the dumped catalog back out of the action
  // text, so the props it recorded have to go with it.
  const keyProps = next.beatDirection?.keyProps
  if (Array.isArray(keyProps) && keyProps.length > 0) {
    const beatText = [next.actionDescription, next.line, next.beatDirection?.propInteraction]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    const stillStaged = keyProps.filter((prop) => beatText.includes(prop.trim().toLowerCase()))
    if (stillStaged.length !== keyProps.length) {
      next.beatDirection = { ...next.beatDirection, keyProps: stillStaged }
      changed = true
    }
  }

  if (!changed) return beat

  // A prompt composed from the old text no longer describes this direction.
  delete next.storyboardImagePrompt
  delete next.storyboardImagePromptDirectionKey
  return next
}

/** Idempotent: drop dumped scene detail from every beat across all script scenes. */
export function migrateProjectBeatSetContext(metadata: unknown): MigrateBeatsResult {
  const empty: MigrateBeatsResult = {
    metadata: (metadata && typeof metadata === 'object'
      ? JSON.parse(JSON.stringify(metadata))
      : {}) as Record<string, unknown>,
    migratedSceneCount: 0,
    changed: false,
  }
  if (!metadata || typeof metadata !== 'object') return empty

  const cloned = JSON.parse(JSON.stringify(metadata)) as Record<string, unknown>
  const visionPhase = cloned.visionPhase as Record<string, unknown> | undefined
  if (!visionPhase) return empty

  const scriptRoot = visionPhase.script as Record<string, unknown> | undefined
  const nested = scriptRoot?.script as Record<string, unknown> | undefined
  const scenes = (nested?.scenes ?? scriptRoot?.scenes) as unknown[]
  if (!Array.isArray(scenes) || scenes.length === 0) return empty

  let migratedSceneCount = 0
  let changed = false

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i] as Record<string, unknown>
    const beats = Array.isArray(scene.beats) ? (scene.beats as SceneBeat[]) : []
    if (beats.length === 0) continue

    const direction = getSceneDirection(scene)
    const nextBeats = beats.map((beat) => stripSceneSetContextFromBeat(beat, direction))
    if (nextBeats.every((beat, idx) => beat === beats[idx])) continue

    scenes[i] = applyBeatsToScene(scene, nextBeats)
    changed = true
    migratedSceneCount++
  }

  if (changed) {
    visionPhase[BEAT_SET_CONTEXT_MIGRATION_FLAG] = new Date().toISOString()
  }

  return { metadata: cloned, migratedSceneCount, changed }
}

export function isProjectBeatDirectionMigrated(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== 'object') return false
  const visionPhase = (metadata as Record<string, unknown>).visionPhase
  if (!visionPhase || typeof visionPhase !== 'object') return false
  const flag = (visionPhase as Record<string, unknown>)[BEAT_DIRECTION_MIGRATION_FLAG]
  return typeof flag === 'string' && flag.length > 0
}

/**
 * Idempotent: resolve each scene's movement arc, then fill in `beatDirection`
 * on every beat across all script scenes.
 *
 * Non-destructive — LLM- and user-authored beat directions are preserved; only
 * gaps are filled from the beat's movement, performance cues, and beat text.
 */
export function migrateProjectBeatDirection(metadata: unknown): MigrateBeatsResult {
  const empty: MigrateBeatsResult = {
    metadata: (metadata && typeof metadata === 'object'
      ? JSON.parse(JSON.stringify(metadata))
      : {}) as Record<string, unknown>,
    migratedSceneCount: 0,
    changed: false,
  }
  if (!metadata || typeof metadata !== 'object') return empty

  const cloned = JSON.parse(JSON.stringify(metadata)) as Record<string, unknown>
  const visionPhase = cloned.visionPhase as Record<string, unknown> | undefined
  if (!visionPhase) return empty

  const scriptRoot = visionPhase.script as Record<string, unknown> | undefined
  const nested = scriptRoot?.script as Record<string, unknown> | undefined
  const scenes = (nested?.scenes ?? scriptRoot?.scenes) as unknown[]
  if (!Array.isArray(scenes) || scenes.length === 0) return empty

  let migratedSceneCount = 0
  let changed = false

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i] as Record<string, unknown>
    const priorBeats = Array.isArray(scene.beats) ? (scene.beats as SceneBeat[]) : []
    if (priorBeats.length === 0) continue

    const withArc = ensureSceneMovements(scene, priorBeats)
    const coveredBeats = applyDirectionCoverageToBeats(withArc.scene, withArc.beats)
    const backfilled = backfillBeatDirectionsOnScene({
      ...withArc.scene,
      beats: coveredBeats,
    })
    if (backfilled.length === 0) continue

    // Placed after the backfill: a cue is cut from the emotion the backfill
    // writes onto each beat, so running it first would score nothing.
    const withCues = ensureSceneMusicCues(
      withArc.scene,
      backfilled,
      (withArc.scene.sceneMovements as SceneMovement[] | undefined) ?? []
    )

    const priorJson = JSON.stringify([
      scene.sceneMovements ?? null,
      scene.sceneMusicCues ?? null,
      priorBeats.map((b) => [
        b.beatDirection ?? null,
        b.movementIndex ?? null,
        b.musicEnabled ?? null,
      ]),
    ])
    const nextJson = JSON.stringify([
      withCues.scene.sceneMovements ?? null,
      withCues.scene.sceneMusicCues ?? null,
      withCues.beats.map((b) => [
        b.beatDirection ?? null,
        b.movementIndex ?? null,
        b.musicEnabled ?? null,
      ]),
    ])
    if (priorJson === nextJson) continue

    scenes[i] = applyBeatsToScene(withCues.scene, withCues.beats)
    changed = true
    migratedSceneCount++
  }

  if (changed) {
    visionPhase[BEAT_DIRECTION_MIGRATION_FLAG] = new Date().toISOString()
  }

  return { metadata: cloned, migratedSceneCount, changed }
}

/** Idempotent: one start frame per beat across all script scenes. */
export function migrateProjectBeatsToStartFrameOnly(metadata: unknown): MigrateBeatsResult {
  const empty: MigrateBeatsResult = {
    metadata: (metadata && typeof metadata === 'object'
      ? JSON.parse(JSON.stringify(metadata))
      : {}) as Record<string, unknown>,
    migratedSceneCount: 0,
    changed: false,
  }
  if (!metadata || typeof metadata !== 'object') return empty

  const cloned = JSON.parse(JSON.stringify(metadata)) as Record<string, unknown>
  const visionPhase = cloned.visionPhase as Record<string, unknown> | undefined
  if (!visionPhase) return empty

  const scriptRoot = visionPhase.script as Record<string, unknown> | undefined
  const nested = scriptRoot?.script as Record<string, unknown> | undefined
  const scenes = (nested?.scenes ?? scriptRoot?.scenes) as unknown[]
  if (!Array.isArray(scenes) || scenes.length === 0) return empty

  let migratedSceneCount = 0
  let changed = false

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i] as Record<string, unknown>
    const nextScene = migrateSceneBeatsToStartFrameOnly(scene)
    if (JSON.stringify(scene) !== JSON.stringify(nextScene)) {
      scenes[i] = nextScene
      changed = true
      migratedSceneCount++
    }
  }

  if (changed) {
    visionPhase[START_FRAME_ONLY_MIGRATION_FLAG] = new Date().toISOString()
  }

  return { metadata: cloned, migratedSceneCount, changed }
}

/** Match beat characters to project character ids. */
export function embedCharacterIdsInSceneBeats(
  scene: Record<string, unknown>,
  characters: Array<{ id?: string; name?: string }>
): Record<string, unknown> {
  const beats = getSceneBeats(scene).map((beat) => {
    if (beat.kind === 'action' || !beat.character) return beat
    const canonical = toCanonicalName(beat.character)
    const match = characters.find(
      (c) => c.name && toCanonicalName(c.name) === canonical
    )
    if (!match) return beat
    return {
      ...beat,
      characterId: match.id,
      character: match.name?.toUpperCase() ?? beat.character,
    }
  })
  return applyBeatsToScene(scene, beats)
}

export function isBeatFirstPipelineEnabled(): boolean {
  const v = process.env.NEXT_PUBLIC_BEAT_FIRST_PIPELINE?.trim().toLowerCase()
  if (v === 'false' || v === '0' || v === 'no') return false
  if (v === 'true' || v === '1' || v === 'yes') return true
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage?.getItem('BEAT_FIRST_PIPELINE')
      if (stored === 'false') return false
      if (stored === 'true') return true
    } catch {
      /* ignore */
    }
  }
  const serverV = process.env.BEAT_FIRST_PIPELINE?.trim().toLowerCase()
  if (serverV === 'false' || serverV === '0' || serverV === 'no') return false
  return true
}

/** Parse beats[] from LLM script output into normalized SceneBeat[]. */
export function parseLlmBeats(raw: unknown[]): SceneBeat[] {
  const beats: SceneBeat[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const b = item as Record<string, unknown>
    const kind = b.kind as BeatKind | undefined
    if (kind !== 'dialogue' && kind !== 'action' && kind !== 'narration') continue

    const beat: SceneBeat = {
      beatId: typeof b.beatId === 'string' ? b.beatId : mintBeatId(),
      sequenceIndex: beats.length,
      kind,
    }

    if (kind === 'action') {
      beat.actionDescription = String(
        b.actionDescription ?? b.description ?? b.action ?? ''
      ).trim()
    } else {
      beat.character = String(b.character ?? (kind === 'narration' ? NARRATOR_CHARACTER : ''))
      beat.characterId =
        typeof b.characterId === 'string'
          ? b.characterId
          : kind === 'narration'
            ? NARRATOR_CHARACTER_ID
            : undefined
      const fallbackPromoLine =
        typeof b.sourceBeatId === 'string' && typeof b.actionDescription === 'string'
          ? b.actionDescription
          : ''
      beat.line = String(b.line ?? b.text ?? fallbackPromoLine ?? '').trim()
      if (typeof b.actionDescription === 'string' && b.actionDescription.trim()) {
        beat.actionDescription = b.actionDescription.trim()
      }
      beat.voiceDirection =
        typeof b.voiceDirection === 'string' ? b.voiceDirection : undefined
      beat.lineId =
        typeof b.lineId === 'string' && b.lineId.trim() ? b.lineId.trim() : mintLineId()
    }

    const beatDirection = normalizeBeatDirection(b.beatDirection ?? b.direction)
    if (beatDirection) {
      if (!beatDirection.generatedBy) beatDirection.generatedBy = 'llm'
      beat.beatDirection = beatDirection
    }

    const rawCaptureMode = b.captureMode ?? b.capture_mode
    if (isValidShotCaptureMode(rawCaptureMode)) {
      beat.captureMode = rawCaptureMode
    }
    const rawDeliveryFormat = b.deliveryFormatHint ?? b.deliveryFormat ?? b.delivery_format_hint
    if (typeof rawDeliveryFormat === 'string' && rawDeliveryFormat.trim()) {
      beat.deliveryFormatHint = rawDeliveryFormat.trim()
    }
    const parsedLiveDirection = normalizeLiveShotDirection(
      b.liveDirection ??
        b.live_direction ??
        (b.beatDirection && typeof b.beatDirection === 'object'
          ? (b.beatDirection as Record<string, unknown>).liveDirection
          : undefined)
    )
    if (parsedLiveDirection) {
      beat.liveDirection = parsedLiveDirection
      if (!beat.captureMode) {
        beat.captureMode = 'live_studio'
      }
      if (beat.beatDirection) {
        beat.beatDirection.liveDirection = parsedLiveDirection
      }
    }
    if (beat.captureMode === 'live_studio' && !beat.deliveryFormatHint) {
      beat.deliveryFormatHint = 'live_studio'
    }

    if (typeof b.beatRole === 'string' && b.beatRole.trim()) {
      beat.beatRole = b.beatRole.trim()
    } else if (
      beats.length === 0 &&
      kind === 'action' &&
      (/\bestablishing\b/i.test(beatDirection?.shotType || '') ||
        /\b(establish|spatial\s+geography)\b/i.test(beatDirection?.coveragePurpose || ''))
    ) {
      beat.beatRole = 'establishing'
    }

    const movementIndex = Number(b.movementIndex)
    if (Number.isInteger(movementIndex) && movementIndex >= 0) {
      beat.movementIndex = movementIndex
    }

    beats.push(beat)
  }
  return normalizeBeatsForProduction(beats)
}

/** Ensure scene has beats — prefer valid beats[], else derive from scene content. */
export function ensureSceneBeats(scene: Record<string, unknown>): Record<string, unknown> {
  const parsed = tryParseExistingBeats(scene)
  const rawBeats = parsed.length > 0 ? parsed : deriveBeatsFromSceneContent(scene)
  const isPromo =
    scene.cinematicType === 'promo' ||
    (Array.isArray(scene.promoBeatPlan) && scene.promoBeatPlan.length > 0)
  const beats = isPromo ? reconcilePromoBeatsWithPlan(scene, rawBeats) : dedupeRedundantActionBeats(rawBeats)
  const withBeats = applyBeatsToScene(scene, beats)
  const withSfx = applyDerivedSfxToScene(withBeats, beats)
  // The arc is resolved before direction backfill so per-beat direction can be
  // scoped to the movement the beat belongs to instead of the whole scene.
  const withArc = ensureSceneMovements(withSfx, beats)
  const coveredBeats = applyDirectionCoverageToBeats(withArc.scene, withArc.beats)
  const beatsWithDirection = backfillBeatDirectionsOnScene({
    ...withArc.scene,
    beats: coveredBeats,
  })
  // Cues read the emotion the direction backfill writes onto each beat, so
  // they are placed last. Run before it, the first pass sees no emotion and
  // scores nothing, and only a second pass over the same scene finds the cues.
  const withCues = ensureSceneMusicCues(
    withArc.scene,
    beatsWithDirection,
    (withArc.scene.sceneMovements as SceneMovement[] | undefined) ?? []
  )
  return applyBeatsToScene(withCues.scene, withCues.beats)
}
