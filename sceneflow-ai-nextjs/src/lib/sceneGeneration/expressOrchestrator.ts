/**
 * Storyboard Express orchestrator.
 *
 * Per scene: Direction first, then Audio and Image in parallel.
 * Multiple scenes run concurrently (EXPRESS_SCENE_CONCURRENCY, default 3).
 * A per-run ExpressTrafficCop caps global Vertex/TTS in-flight work and
 * throttles lanes on 429 bursts. Partial beat/scene failures are acceptable.
 *
 * All work is done against an in-memory `scenes` array; the orchestrator
 * does NOT touch the DB.
 *
 * Callers (e.g. `[api/vision/express/route.ts]`) are responsible for:
 *  - Loading the project once at the start.
 *  - Persisting the mutated `scenes` array atomically once `runExpress`
 *    resolves.
 */

import { processWithConcurrency } from '../utils/concurrent-processor'
import {
  FRAME_AGENT_STILL_CONCURRENCY,
  getSceneExpressBeat429CooldownMs,
  getSceneExpressInitialStaggerMs,
  getSceneExpressPostShotDelayMs,
  runAdaptiveBeatPool,
  type AdaptiveBeatPoolOptions,
  type AdaptiveBeatPoolResult,
} from './adaptiveBeatScheduler'
import {
  isExpressBeatPoolRetryable,
  isExpressImageCanaryAbortError,
  isExpressImageRateLimitError,
  formatExpressImageErrorForUser,
  FRAME_AGENT_CANCELLED_MESSAGE,
  createFrameAgentCancelledError,
  resolveExpressImageErrorStatus,
} from './expressImageErrors'
import {
  ExpressTrafficCop,
  getExpressSceneConcurrency,
} from './expressTrafficCop'
import {
  expressFrameNodeKey,
  type ExpressEmit,
  type ExpressEvent,
  type ExpressFrameNode,
  type ExpressMode,
  type ExpressOptions,
  type ExpressPerSceneSummary,
  type ExpressPhase,
  type ExpressRateLimitedFailure,
  type ExpressResult,
  type ExpressRunTelemetry,
  type SceneAudioCounts,
  type SceneImageResult,
} from './types'
import { runSceneExpressPreflight } from './sceneExpressPreflight'
import {
  formatReferenceReadinessMessage,
  resolveProjectSceneReferenceReadiness,
} from '@/lib/vision/referenceReadiness'
import { generateSceneDirection } from './generateDirection'
import { generateSceneAudio, applyAudioAssetsToScene } from './generateAudio'
import { generateSceneImage } from './generateImage'
import { shouldScheduleStandaloneNarration } from '../script/narration'
import {
  detectCharactersNamedInBeat,
  mapBeatReferenceSelectionForApi,
  resolveBeatFrameGenerationContext,
  shouldUseExplicitBeatReferences,
  titleBeatNeedsCastClarify,
  toBeatReferenceSelection,
  unionBeatSelectionWithPromptText,
} from '../vision/beatFrameGenerationContext'
import {
  applyBeatReferenceSelectionToScene,
  applyBeatStoryboardImageToScene,
  applyDialogueStoryboardImageToScene,
  applyExpressStoryboardStatus,
  getSceneBeats,
  applyBeatsToScene,
  isBeatExcluded,
} from '../script/beatMigration'
import { beatFrameSlotKey, countExpressFrameScope } from '../storyboard/types'
import { assignStillUrl, DIALOGUE_STILL_SLOT, SCENE_STILL_SLOT } from '../storyboard/mediaVersions'
import { stampPreVisContentHash } from '../storyboard/preVisSync'
import type { BeatReferenceSelection, SceneBeat } from '../script/segmentTypes'
import {
  planBeatSequence,
  applyBeatKeyframePlansToScene,
  asBeatRole,
  composeBeatActionFraming,
  ensureSceneMusicFromDirection,
  isTitleOrCinematicScene,
  roleAllowsTypography,
  storedPromptMatchesDirection,
  type BeatKeyframePlan,
  type BeatPlannerContinuityAnchor,
} from '../intelligence/beat-sequence-planner'
import {
  ensureProjectLookbook,
  summarizeScenesForLookbook,
  type LookbookSceneSummary,
  type ProjectLookbook,
} from '../intelligence/project-lookbook'
import { parseStillPromptSource } from '../imagen/structuredStillPrompt'
import {
  shotNeedsDirectionRewrite,
  STILL_DIRECTOR_BEAT_CHUNK,
} from '../intelligence/beat-sequence-planner-fallback'
import { directBeatStills } from '../intelligence/beat-still-director'
import {
  expectsUnstatedCast,
  hasCompleteAuthoredBeatDirection,
  plateNamesFromSelection,
  rewriteThinStillBeat,
} from '../intelligence/shotDirectionPreflight'
import {
  applyStillDirectorPatch,
  buildPreviousBeatContinuity,
  buildStillDirectorSceneContext,
  shouldRunStillDirectorAuto,
} from '../intelligence/beat-still-director-fallback'
import {
  buildBeatBoundContinuity,
  scopeShotDirectionCatalogForContinuity,
} from '../vision/shotDirectionBatch'
import { readFilmingStyleFromMetadata } from '../script/filmingStyle'
import {
  resolveStoryboardGeneration,
  beatFrameNeedsGeneration,
  beatActionStartFrameNeedsGeneration,
  beatEndFrameNeedsGeneration,
  dialogueFrameNeedsGeneration,
  type StoryboardQuality,
} from '../storyboard/storyboardQuality'
import { isStoryboardNoCharacterScene } from '../script/sceneClassification'
import { buildEndFramePrompt, buildStartFramePrompt } from '../scene/deriveSegmentsFromBeats'
import { ensureLanguageStreamTranslations } from '../storyboard/playerTranslations.server'
import {
  isMasterStreamLanguage,
  resolveProjectMasterLanguage,
} from '../scene/languageClipVersions'
import {
  DEFAULT_BLUEPRINT_GEMINI_VOICE,
  DEFAULT_BLUEPRINT_GEMINI_VOICE_LABEL,
} from '../tts/blueprintTtsConstants'
import {
  applySceneNarrationCues,
  getSceneNarrationCues,
} from '../script/sceneNarrationCues'
import { synthesizeCuesForLanguages } from '../audio/narrationCueServerService'
import { hasDialogueAudioForLine } from '@/components/vision/scene-production/audioTrackBuilder'

const EXPRESS_SKIP_LIKENESS = { skipLikenessValidation: true }

/**
 * The library the beat planner is allowed to name, restricted to references
 * that have a generated image.
 *
 * The catalog is handed to the planner as "use these exact labels; do not
 * invent appearance — they have reference images". A row with no image breaks
 * that promise: the planner names the object, no reference is attached because
 * there is nothing to attach, and the image model invents an appearance for it.
 * The same prop then looks different in every frame that mentions it.
 */
export function buildExpressReferenceCatalog(project: any): {
  characterNames: string[]
  propNames: string[]
  locationNames: string[]
} {
  const visionPhase = project?.metadata?.visionPhase || {}
  const references = visionPhase.references || {}
  const characters = Array.isArray(visionPhase.characters) ? visionPhase.characters : []
  const objectReferences = Array.isArray(references.objectReferences)
    ? references.objectReferences
    : []
  const locationReferences = Array.isArray(references.locationReferences)
    ? references.locationReferences
    : []
  const hasImage = (url?: string): boolean => Boolean(url && url.trim())

  return {
    characterNames: characters
      .filter((c: { referenceImage?: string }) => hasImage(c?.referenceImage))
      .map((c: { name?: string }) => String(c?.name ?? '').trim())
      .filter(Boolean),
    propNames: objectReferences
      .filter((o: { imageUrl?: string }) => hasImage(o?.imageUrl))
      .map((o: { name?: string }) => String(o?.name ?? '').trim())
      .filter(Boolean),
    locationNames: locationReferences
      .filter((l: { imageUrl?: string }) => hasImage(l?.imageUrl))
      .map((l: { location?: string; name?: string }) =>
        String(l?.location || l?.name || '').trim()
      )
      .filter(Boolean),
  }
}

function getExpressImageParams(options: ExpressOptions) {
  const gen = resolveStoryboardGeneration({
    storyboardQuality: options.storyboardQuality,
    legacyImageQuality:
      options.imageQuality === 'max' || options.imageQuality === 'auto'
        ? options.imageQuality
        : undefined,
  })
  // Draft beats are animatic coverage — the image route may serve them from flash.
  return { ...gen, animaticDraft: gen.modelTier === 'eco', ...EXPRESS_SKIP_LIKENESS }
}

function getBeatGenerationContext(options: ExpressOptions) {
  return {
    storyboardQuality: (options.storyboardQuality ?? 'draft') as StoryboardQuality,
    finalizeOnly: !!options.finalizeOnly,
    regenerate: !!options.regenerate,
    missingOnly: !!options.missingFramesOnly,
  }
}

function getSelectedFrameKeySet(options: ExpressOptions): Set<string> | null {
  if (!options.selectedFrameKeys?.length) return null
  return new Set(options.selectedFrameKeys)
}

function isBeatStartSlotSelected(beat: SceneBeat, selectedKeys: Set<string> | null): boolean {
  if (!selectedKeys) return true
  if (!beat.beatId) return false
  return selectedKeys.has(beatFrameSlotKey(beat.beatId, 'start'))
}

function isBeatActionStartSlotSelected(beat: SceneBeat, selectedKeys: Set<string> | null): boolean {
  if (!selectedKeys) return true
  if (!beat.beatId) return false
  return selectedKeys.has(beatFrameSlotKey(beat.beatId, 'action-start'))
}

function isBeatEndSlotSelected(beat: SceneBeat, selectedKeys: Set<string> | null): boolean {
  if (!selectedKeys) return true
  if (!beat.beatId) return false
  return selectedKeys.has(beatFrameSlotKey(beat.beatId, 'end'))
}

function isLegacySlotSelected(key: string, selectedKeys: Set<string> | null): boolean {
  if (!selectedKeys) return true
  return selectedKeys.has(key)
}

export type ExpressBeatRefsResolved = {
  api: ReturnType<typeof mapBeatReferenceSelectionForApi>
  selection: BeatReferenceSelection
  fromSavedSelection: boolean
}

/** Resolve beat references for Express — user Direct selection wins, else dialog-parity auto-resolve. */
export function resolveExpressBeatReferences(args: {
  beat: SceneBeat
  scene: Record<string, unknown>
  sceneIndex: number
  beatIdx: number
  sceneNumber: number
  project: any
  promptText?: string
}): ExpressBeatRefsResolved | null {
  const { beat, scene, sceneIndex, beatIdx, sceneNumber, project, promptText } = args
  const visionPhase = project?.metadata?.visionPhase || {}
  const references = visionPhase.references || {}
  const projectCharacters = visionPhase.characters || []
  const locationReferences = references.locationReferences || []
  const objectReferences = references.objectReferences || []
  const filmTitle = project?.metadata?.title || project?.title

  const finish = (
    selection: BeatReferenceSelection,
    fromSavedSelection: boolean
  ): ExpressBeatRefsResolved => {
    const unioned = unionBeatSelectionWithPromptText({
      selection,
      promptText,
      beat,
      projectCharacters,
      scene,
      sceneIndex,
      filmTitle,
      objectReferences,
      locationReferences,
    })
    return {
      api: mapBeatReferenceSelectionForApi(
        unioned,
        projectCharacters,
        locationReferences,
        objectReferences
      ),
      selection: unioned,
      fromSavedSelection,
    }
  }

  if (shouldUseExplicitBeatReferences(beat)) {
    console.log(
      `[expressOrchestrator] Beat ${beatIdx + 1} scene ${sceneNumber} — using saved user reference selection`
    )
    return finish(beat.referenceSelection, true)
  }

  const autoCtx = resolveBeatFrameGenerationContext({
    scene,
    beat,
    sceneIndex,
    projectCharacters,
    locationReferences,
    objectReferences,
    filmTitle,
  })

  if (autoCtx.warnings.length > 0) {
    console.log(
      `[expressOrchestrator] Beat ${beatIdx + 1} scene ${sceneNumber} — reference warnings: ${autoCtx.warnings.join('; ')}`
    )
  } else {
    console.log(
      `[expressOrchestrator] Beat ${beatIdx + 1} scene ${sceneNumber} — auto-resolved references (dialog parity)`
    )
  }

  return finish(toBeatReferenceSelection({ ...autoCtx, source: 'auto' }), false)
}

export interface BeatCharacterPolicy {
  excludeCharacters: boolean
  /**
   * Cast this beat is allowed to reference, as id/name tokens. Non-null only
   * inside a no-talent scene, where the beat earns references by naming people
   * and must not inherit the rest of the scene cast.
   */
  restrictToCharacterIds: string[] | null
}

/**
 * Narrow a scene-level no-talent verdict down to one beat.
 *
 * `isStoryboardNoCharacterScene` answers for the whole scene, so a heading
 * containing "TITLE SEQUENCE" stripped the cast from every beat inside it —
 * including beats whose own text names a character. Those frames reached Vertex
 * with zero identity references and came back with a stranger's face.
 *
 * The beat has to name someone itself. The ordinary auto-resolver is too loose
 * here: when a beat names nobody it falls back to the scene cast, and in a
 * one-character project to that character, which would put a face on a title
 * card. A beat that names nobody stays reference-free.
 */
export function resolveBeatCharacterPolicy(args: {
  sceneExcludesCharacters: boolean
  beat: SceneBeat | undefined
  promptText?: string
  project: any
  beatIdx: number
  sceneNumber: number
}): BeatCharacterPolicy {
  if (!args.sceneExcludesCharacters) {
    return { excludeCharacters: false, restrictToCharacterIds: null }
  }
  if (!args.beat) return { excludeCharacters: true, restrictToCharacterIds: null }

  const visionPhase = args.project?.metadata?.visionPhase || {}
  const references = visionPhase.references || {}
  const named = detectCharactersNamedInBeat({
    beat: args.beat,
    promptText: args.promptText,
    projectCharacters: visionPhase.characters || [],
    filmTitle: args.project?.metadata?.title || args.project?.title,
    objectReferences: references.objectReferences || [],
    locationReferences: references.locationReferences || [],
  })

  if (named.length === 0) {
    return { excludeCharacters: true, restrictToCharacterIds: null }
  }

  const restrictToCharacterIds = named
    .flatMap((char) => [char.id, char.name])
    .filter((token): token is string => !!token)

  console.log(
    `[expressOrchestrator] Beat ${args.beatIdx + 1} scene ${args.sceneNumber} — no-talent scene, but this beat names ${named
      .map((c) => c.name || c.id)
      .join(', ')}; attaching character references`
  )
  return { excludeCharacters: false, restrictToCharacterIds }
}

/**
 * Build the reference fields for one beat's generate-image call.
 *
 * Owns `excludeCharacters` as well as the selection so the exclusion decision
 * has a single source of truth. `characterSelectionExplicit` locks the route out
 * of its own auto-detection, so it is only ever set alongside a real cast or a
 * deliberate exclusion — an explicit-but-empty selection reaches the route as
 * "zero valid character objects" with no way to recover.
 */
export function buildExpressBeatRefPayload(
  verifiedBeatRefs: ReturnType<typeof mapBeatReferenceSelectionForApi> | null,
  policy: BeatCharacterPolicy
): Record<string, unknown> {
  const { excludeCharacters, restrictToCharacterIds } = policy
  const exclusion: Record<string, unknown> = excludeCharacters
    ? { excludeCharacters: true, characterSelectionExplicit: true }
    : {}

  if (!verifiedBeatRefs) return exclusion

  const allowed = restrictToCharacterIds
    ? new Set(restrictToCharacterIds.map((token) => token.toLowerCase()))
    : null
  const selectedCharacters = excludeCharacters
    ? []
    : allowed
      ? verifiedBeatRefs.selectedCharacters.filter((token) =>
          allowed.has(token.toLowerCase())
        )
      : verifiedBeatRefs.selectedCharacters

  const payload: Record<string, unknown> = {
    ...exclusion,
    locationReferences: verifiedBeatRefs.locationReferences,
    objectReferences: verifiedBeatRefs.objectReferences,
    skipObjectAutoDetection: true,
  }

  if (selectedCharacters.length > 0) {
    const selectedKeys = new Set(selectedCharacters.map((token) => token.toLowerCase()))
    const characterWardrobes = allowed
      ? verifiedBeatRefs.characterWardrobes.filter((cw) =>
          selectedKeys.has(cw.characterId.toLowerCase())
        )
      : verifiedBeatRefs.characterWardrobes

    payload.characterSelectionExplicit = true
    payload.selectedCharacters = selectedCharacters
    if (characterWardrobes.length > 0) {
      payload.characterWardrobes = characterWardrobes
    }
  }

  return payload
}

export type ExpressOptionsWithOverrides = ExpressOptions & {
  concurrencyOverride?: number
  failFastOnRateLimit?: boolean
}

function resolveExpressConcurrencyOverride(options: ExpressOptionsWithOverrides): number | undefined {
  const raw = options.concurrencyOverride
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined
  return Math.max(1, Math.min(6, Math.floor(raw)))
}

function resolveExpressFailFastOnRateLimit(options: ExpressOptionsWithOverrides): boolean | undefined {
  if (typeof options.failFastOnRateLimit === 'boolean') {
    return options.failFastOnRateLimit
  }
  const concurrency = resolveExpressConcurrencyOverride(options)
  if (concurrency === 1) return false
  return undefined
}

function extractRetryAfterSecFromError(err: unknown): number | undefined {
  if (err && typeof err === 'object') {
    const rec = err as { retryAfterSec?: number; retryAfterMs?: number; payload?: { retryAfterSec?: number; retryAfterSeconds?: number } }
    if (typeof rec.retryAfterSec === 'number' && Number.isFinite(rec.retryAfterSec) && rec.retryAfterSec > 0) {
      return Math.ceil(rec.retryAfterSec)
    }
    if (typeof rec.retryAfterMs === 'number' && Number.isFinite(rec.retryAfterMs) && rec.retryAfterMs > 0) {
      return Math.ceil(rec.retryAfterMs / 1000)
    }
    if (typeof rec.payload?.retryAfterSec === 'number' && rec.payload.retryAfterSec > 0) {
      return Math.ceil(rec.payload.retryAfterSec)
    }
    if (typeof rec.payload?.retryAfterSeconds === 'number' && rec.payload.retryAfterSeconds > 0) {
      return Math.ceil(rec.payload.retryAfterSeconds)
    }
  }
  const msg = err instanceof Error ? err.message : String(err ?? '')
  const match = msg.match(/(\d+)\s*(?:seconds?|secs?)/i)
  if (match) {
    const sec = parseInt(match[1], 10)
    if (Number.isFinite(sec) && sec > 0) return sec
  }
  return undefined
}

export interface RunExpressParams {
  /** Already-loaded project. The orchestrator mutates `metadata.visionPhase.script` in-memory. */
  project: any
  options: ExpressOptionsWithOverrides
  baseUrl: string
  authCookie?: string
  emit: ExpressEmit
  /** Optional hook invoked after each scene completes (used for checkpoint DB persist). */
  onSceneComplete?: (
    sceneIndex: number,
    summary: ExpressPerSceneSummary
  ) => void | Promise<void>
  /** Optional incremental checkpoint hook invoked after a shot or audio track settles within a scene. */
  onSceneCheckpoint?: (sceneIndex: number) => void | Promise<void>
  /** Abort remaining work when the client cancels the Frame Agent SSE run. */
  signal?: AbortSignal
}

interface SceneRunContext {
  sceneIndex: number
  sceneNumber: number
  scene: any
  /** The one look every frame in this run shares. */
  lookbook?: ProjectLookbook
  /** One line per scene, so beats are planned against the whole film. */
  storySpine?: LookbookSceneSummary[]
  /** Last beat of the preceding scene, for continuity across the cut. */
  previousSceneLastBeat?: BeatPlannerContinuityAnchor
  /** Incremental DB checkpoint callback for mid-scene progress. */
  onSceneCheckpoint?: (sceneIndex: number) => void | Promise<void>
  /** Same abort signal as the Express run. */
  signal?: AbortSignal
}

function getScenes(project: any): { scenes: any[]; nested: boolean } {
  const visionPhase = project?.metadata?.visionPhase || {}
  const nested = !!visionPhase?.script?.script?.scenes?.length
  const scenes = nested
    ? visionPhase.script.script.scenes
    : visionPhase?.script?.scenes || []
  return { scenes: Array.isArray(scenes) ? scenes : [], nested }
}

function safeEmit(emit: ExpressEmit, event: ExpressEvent) {
  try {
    emit(event)
  } catch (err: any) {
    console.error('[expressOrchestrator] emit failed:', err?.message || err)
  }
}

/**
 * Resolve the project's look once per run and stash it on the in-memory
 * project, so the route's atomic metadata write persists it and later
 * single-frame regenerations resolve to the same look.
 */
async function resolveRunLookbook(
  project: any,
  options: ExpressOptions
): Promise<ProjectLookbook | undefined> {
  try {
    const lookbook = await ensureProjectLookbook(project, options.artStyle)
    if (!lookbook) return undefined
    if (!project.metadata) project.metadata = {}
    if (!project.metadata.visionPhase) project.metadata.visionPhase = {}
    project.metadata.visionPhase.lookbook = lookbook
    console.log(
      `[expressOrchestrator] Lookbook ${lookbook.fingerprint} (AI: ${lookbook.usedAI !== false})`
    )
    return lookbook
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.warn(`[expressOrchestrator] Lookbook unavailable, frames run unanchored: ${message}`)
    return undefined
  }
}

/**
 * Last beat of the preceding scene, read from stored direction rather than the
 * in-flight plan: scenes run concurrently, so the previous scene may not have
 * been planned yet in this run.
 */
function getPreviousSceneContinuityAnchor(
  scenes: any[],
  sceneIndex: number
): BeatPlannerContinuityAnchor | undefined {
  if (sceneIndex <= 0) return undefined
  const previous = scenes[sceneIndex - 1]
  if (!previous) return undefined
  const beats = getSceneBeats(previous)
  const lastBeat = beats[beats.length - 1]
  if (!lastBeat) return undefined

  const shotType = lastBeat.beatDirection?.shotType?.trim() || undefined
  const frozenMoment =
    lastBeat.beatDirection?.frozenMoment?.trim() || lastBeat.actionDescription?.trim() || undefined
  if (!shotType && !frozenMoment) return undefined
  return { shotType, frozenMoment }
}

/**
 * A plan that stands in for a planner call the beat does not need.
 *
 * Used on a scoped run so a regen renders the beat as it stands rather than the
 * planner's fresh interpretation of it. `beatRole` and `shotType` are inert
 * here — nothing downstream reads them off a reused plan, and the beat keeps
 * its own stored values because `applyBeatKeyframePlansToScene` is not called
 * for it.
 *
 * The prompt is composed from the direction rather than read back from
 * `storyboardImagePrompt`: it feeds reference matching, and matching a frame's
 * references against wording the frame is no longer built from is how cast the
 * beat never mentions kept its place.
 */
function reusedBeatPlan(beat: SceneBeat, beatIndex: number): BeatKeyframePlan {
  const beatRole = asBeatRole(beat.beatRole) ?? 'progression'
  return {
    beatIndex,
    beatRole,
    shotType: beat.beatDirection?.shotType ?? '',
    frozenMoment: beat.beatDirection?.frozenMoment ?? '',
    prompt: composeBeatActionFraming(beat),
    allowTypography: roleAllowsTypography(beat.beatRole),
    ...(beat.durationSeconds ? { durationSeconds: beat.durationSeconds } : {}),
    ...(beat.beatDirection?.lightingAccent
      ? { lighting: beat.beatDirection.lightingAccent }
      : {}),
  }
}

/** Action/Framing text only — style prose must not drive reference matching. */
function beatPlanActionText(plan?: BeatKeyframePlan): string | undefined {
  const prompt = plan?.prompt?.trim()
  if (!prompt) return undefined
  return parseStillPromptSource(prompt).actionFraming || prompt
}

function sceneNeedsDirection(scene: any): boolean {
  const direction = scene?.sceneDirection
  if (!direction) return true
  const hasCore =
    direction.camera &&
    direction.scene &&
    direction.talent &&
    Array.isArray(direction.segmentPromptBundle)
  return !hasCore
}

function sceneNeedsAudio(scene: any, language: string): boolean {
  const wantsStandaloneNarration = shouldScheduleStandaloneNarration(scene)
  const narrationOk =
    !wantsStandaloneNarration ||
    !!scene?.narrationAudio?.[language]?.url
  const dialogue = Array.isArray(scene?.dialogue) ? scene.dialogue : []
  const dialogueOk =
    dialogue.length === 0 ||
    dialogue.every((d: any, dIdx: number) => {
      const text = String(d?.line ?? d?.text ?? '').trim()
      if (!text) return true
      return hasDialogueAudioForLine(scene, {
        language,
        lineId: d?.lineId,
        dialogueIndex: dIdx,
        character: d?.character,
      })
    })
  const narrationCues = getSceneNarrationCues(scene)
  const cuesOk =
    narrationCues.length === 0 ||
    narrationCues.every((cue) => {
      const hasAnyBaselineText = Boolean(
        cue.byLanguage?.[language]?.text?.trim() ||
          cue.byLanguage?.en?.text?.trim() ||
          Object.values(cue.byLanguage || {}).some((entry) => entry?.text?.trim())
      )
      if (!hasAnyBaselineText) return true
      return Boolean(cue.byLanguage?.[language]?.audioUrl?.trim())
    })
  return !(narrationOk && dialogueOk && cuesOk)
}

function sceneNeedsEstablishingImage(scene: any): boolean {
  return !scene?.imageUrl
}

function sceneNeedsDialogueImages(scene: any): boolean {
  const dialogue = Array.isArray(scene?.dialogue) ? scene.dialogue : []
  return dialogue.some((d: any) => !d?.storyboardImageUrl)
}

function sceneNeedsImage(scene: any): boolean {
  return sceneNeedsEstablishingImage(scene) || sceneNeedsDialogueImages(scene)
}

function sceneNeedsLegacyImages(scene: any, options: ExpressOptions): boolean {
  const genCtx = getBeatGenerationContext(options)
  const selectedKeys = getSelectedFrameKeySet(options)

  if (isLegacySlotSelected('establishing', selectedKeys)) {
    if (
      beatFrameNeedsGeneration(
        {
          storyboardImageUrl: scene.imageUrl,
          storyboardImageTier: scene.storyboardImageTier,
        },
        genCtx
      )
    ) {
      return true
    }
  }

  const dialogue = Array.isArray(scene?.dialogue) ? scene.dialogue : []
  for (let dialogueIdx = 0; dialogueIdx < dialogue.length; dialogueIdx++) {
    if (!isLegacySlotSelected(`dialogue-${dialogueIdx}`, selectedKeys)) continue
    if (dialogueFrameNeedsGeneration(dialogue[dialogueIdx] || {}, genCtx)) return true
  }

  return false
}

function getExpressMode(options: ExpressOptions): ExpressMode {
  return options.mode === 'scene' ? 'scene' : 'batch'
}

function isRateLimitError(err: unknown): boolean {
  const msg = String((err as any)?.message || err).toLowerCase()
  return (
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('quota')
  )
}

function recordRateLimitedFailure(
  failures: ExpressRateLimitedFailure[],
  entry: ExpressRateLimitedFailure & {
    frameKey?: string
    message?: string
    retryAfterSec?: number
  }
): void {
  failures.push({
    ...entry,
    ...(entry.error && !entry.message ? { message: entry.error } : {}),
  } as ExpressRateLimitedFailure)
}

function resolveBeatFrameKey(
  scene: any,
  sceneIndex: number,
  beatIdx: number,
  frameRole: 'start' | 'action-start' | 'end'
): string {
  const beat = getSceneBeats(scene)[beatIdx]
  if (beat?.beatId) {
    return beatFrameSlotKey(beat.beatId, frameRole)
  }
  return expressFrameNodeKey(sceneIndex, { beatIndex: beatIdx, frameRole })
}

function buildAdaptiveBeatPoolOptions(
  emit: ExpressEmit,
  options: ExpressOptionsWithOverrides,
  signal?: AbortSignal,
  onBeatFailed?: AdaptiveBeatPoolOptions['onBeatFailed'],
  trafficCop?: ExpressTrafficCop
): AdaptiveBeatPoolOptions {
  const concurrencyOverride = resolveExpressConcurrencyOverride(options)
  const baseConcurrency = concurrencyOverride ?? FRAME_AGENT_STILL_CONCURRENCY
  const trafficCopImageMax = trafficCop?.getSnapshot().image.max
  const effectiveConcurrency =
    trafficCopImageMax !== undefined
      ? Math.max(1, Math.min(baseConcurrency, trafficCopImageMax))
      : baseConcurrency
  return {
    initialConcurrency: effectiveConcurrency,
    maxConcurrency: effectiveConcurrency,
    minConcurrency: 1,
    maxAttempts: 1,
    postShotDelayMs: getSceneExpressPostShotDelayMs(),
    initialLaunchStaggerMs:
      effectiveConcurrency === 1 ? 0 : getSceneExpressInitialStaggerMs(),
    isRetryable: isExpressBeatPoolRetryable,
    isCanaryAbort: isExpressImageCanaryAbortError,
    onConcurrencyChange: (max, reason) => {
      if (reason === 'decrease') {
        safeEmit(emit, { type: 'throttle', lane: 'image', max })
      }
    },
    abortOnNonRetryableCanary: true,
    cooldownMsAfterError: (err) => {
      const rateLimitCooldownMs = isExpressImageRateLimitError(err) ? getSceneExpressBeat429CooldownMs() : 0
      if (rateLimitCooldownMs > 0) return rateLimitCooldownMs
      return getSceneExpressPostShotDelayMs() * 2
    },
    ...(onBeatFailed ? { onBeatFailed } : {}),
    ...(signal ? { signal } : {}),
  }
}

function recordFrameNodeFromEvent(
  event: ExpressEvent,
  scenes: any[],
  frames: Record<string, ExpressFrameNode>
): void {
  if (event.type !== 'phase-done' || event.phase !== 'image') return
  if (typeof event.beatIndex !== 'number' && typeof event.dialogueIndex !== 'number') {
    if (getSceneBeats(scenes[event.sceneIndex]).length > 0) return
    if (!event.ok && !event.skipped) {
      const key = expressFrameNodeKey(event.sceneIndex, {})
      frames[key] = {
        status: 'failed',
        code: event.rateLimited ? 429 : resolveExpressImageErrorStatus(event.error) ?? 500,
        payload: { sceneIndex: event.sceneIndex },
      }
    } else if (event.ok && event.imageUrl) {
      frames[expressFrameNodeKey(event.sceneIndex, {})] = {
        status: 'ok',
        imageUrl: event.imageUrl,
      }
    }
    return
  }

  const key = expressFrameNodeKey(event.sceneIndex, {
    beatIndex: event.beatIndex,
    dialogueIndex: event.dialogueIndex,
    frameRole: event.frameRole,
  })
  if (event.ok) {
    frames[key] = {
      status: 'ok',
      ...(event.imageUrl ? { imageUrl: event.imageUrl } : {}),
    }
    return
  }

  const beat =
    typeof event.beatIndex === 'number'
      ? getSceneBeats(scenes[event.sceneIndex])[event.beatIndex]
      : undefined
  frames[key] = {
    status: 'failed',
    code: event.rateLimited ? 429 : resolveExpressImageErrorStatus(event.error) ?? 500,
    payload: {
      sceneIndex: event.sceneIndex,
      ...(typeof event.beatIndex === 'number' ? { beatIndex: event.beatIndex } : {}),
      ...(typeof event.dialogueIndex === 'number' ? { dialogueIndex: event.dialogueIndex } : {}),
      frameRole: event.frameRole ?? 'start',
      ...(beat?.storyboardImagePrompt ? { prompt: beat.storyboardImagePrompt } : {}),
    },
  }
}

async function emitOrphanBeatFailures(
  emit: ExpressEmit,
  ctx: SceneRunContext,
  beatIndices: number[],
  pool: AdaptiveBeatPoolResult,
  frameRole: 'start' | 'action-start' | 'end',
  rateLimitedFailures: ExpressRateLimitedFailure[],
  onBeatFailed?: (beatIdx: number) => void
): Promise<string | undefined> {
  const { sceneIndex, sceneNumber } = ctx
  let lastError: string | undefined

  for (const beatIdx of beatIndices) {
    if (pool.succeeded.has(beatIdx) || pool.failed.has(beatIdx)) continue
    const err = pool.aborted?.error ?? new Error('Beat generation did not run')
    onBeatFailed?.(beatIdx)
    const failure = emitImageFailure(emit, ctx, err, beatIdx, frameRole)
    await failure.persisted
    lastError = failure.error
    if (isExpressImageRateLimitError(err)) {
      recordRateLimitedFailure(rateLimitedFailures, {
        sceneIndex,
        sceneNumber,
        phase: 'image',
        beatIndex: beatIdx,
        frameRole,
        frameKey: resolveBeatFrameKey(ctx.scene, sceneIndex, beatIdx, frameRole),
        message: lastError,
        retryAfterSec: extractRetryAfterSecFromError(err),
        error: lastError,
      })
    }
  }

  return lastError
}

function emitImageFailure(
  emit: ExpressEmit,
  ctx: SceneRunContext,
  err: unknown,
  beatIndex?: number,
  frameRole: 'start' | 'action-start' | 'end' = 'start'
): { error: string; persisted: Promise<void> } {
  const { sceneIndex, sceneNumber, scene } = ctx
  const error = formatExpressImageErrorForUser(err)
  const rateLimited = isExpressImageRateLimitError(err)
  // SSE first. The scene write joins the persist chain so it cannot drop a
  // sibling URL, but the dock must not wait for that chain or for other beats.
  safeEmit(emit, {
    type: 'phase-done',
    sceneIndex,
    sceneNumber,
    phase: 'image',
    ok: false,
    error,
    beatIndex,
    frameRole,
    rateLimited,
  })
  const persisted =
    typeof beatIndex === 'number'
      ? enqueueSceneWrite(scene, () => writeBeatFrameErrorToScene(scene, beatIndex, error, frameRole))
      : Promise.resolve()
  return { error, persisted }
}

async function runDirectionPhase(
  ctx: SceneRunContext,
  options: ExpressOptions,
  emit: ExpressEmit,
  trafficCop: ExpressTrafficCop
): Promise<{ ok: boolean; skipped: boolean; error?: string }> {
  const { sceneIndex, sceneNumber, scene } = ctx
  if (ctx.signal?.aborted) {
    return { ok: false, skipped: false, error: FRAME_AGENT_CANCELLED_MESSAGE }
  }
  if (!options.regenerate && !sceneNeedsDirection(scene)) {
    safeEmit(emit, {
      type: 'phase-done',
      sceneIndex,
      sceneNumber,
      phase: 'direction',
      ok: true,
      skipped: true,
    })
    return { ok: true, skipped: true }
  }

  safeEmit(emit, {
    type: 'phase-start',
    sceneIndex,
    sceneNumber,
    phase: 'direction',
  })

  try {
    const result = await trafficCop.runInLane(
      'text',
      () =>
        generateSceneDirection({
          scene,
          sceneIndex,
          ...(ctx.signal ? { signal: ctx.signal } : {}),
        }),
      ctx.signal
    )
    scene.sceneDirection = result.sceneDirection
    safeEmit(emit, {
      type: 'phase-done',
      sceneIndex,
      sceneNumber,
      phase: 'direction',
      ok: true,
    })
    return { ok: true, skipped: false }
  } catch (err: any) {
    const error = err?.message || String(err)
    safeEmit(emit, {
      type: 'phase-done',
      sceneIndex,
      sceneNumber,
      phase: 'direction',
      ok: false,
      error,
    })
    return { ok: false, skipped: false, error }
  }
}

function resolveExpressIncludeMusic(scene: any, options: ExpressOptions): boolean {
  if (options.includeMusic) return true
  return isTitleOrCinematicScene(scene)
}

async function runAudioPhase(
  ctx: SceneRunContext,
  options: ExpressOptions,
  project: any,
  baseUrl: string,
  authCookie: string | undefined,
  emit: ExpressEmit,
  trafficCop: ExpressTrafficCop,
  rateLimitedFailures: ExpressRateLimitedFailure[]
): Promise<{ ok: boolean; skipped: boolean; counts?: SceneAudioCounts; error?: string; rateLimited?: boolean }> {
  const { sceneIndex, sceneNumber, scene } = ctx
  if (ctx.signal?.aborted) {
    return { ok: false, skipped: false, error: FRAME_AGENT_CANCELLED_MESSAGE }
  }
  const language = options.language || 'en'

  const musicReadyScene = ensureSceneMusicFromDirection(scene)
  Object.assign(scene, musicReadyScene)

  if (!options.regenerate && !sceneNeedsAudio(scene, language)) {
    safeEmit(emit, {
      type: 'phase-done',
      sceneIndex,
      sceneNumber,
      phase: 'audio',
      ok: true,
      skipped: true,
      counts: { narration: 0, dialogue: 0, music: 0, sfx: 0 },
    })
    return { ok: true, skipped: true }
  }

  safeEmit(emit, {
    type: 'phase-start',
    sceneIndex,
    sceneNumber,
    phase: 'audio',
  })

  try {
    const visionPhase = project?.metadata?.visionPhase || {}
    const characters = visionPhase.characters || []
    const narrationVoice = visionPhase.narrationVoice || {
      provider: 'google',
      voiceId: DEFAULT_BLUEPRINT_GEMINI_VOICE,
      voiceName: DEFAULT_BLUEPRINT_GEMINI_VOICE_LABEL,
    }
    const masterLanguage = resolveProjectMasterLanguage(project?.metadata)
    const storedTranslations =
      (language !== masterLanguage && visionPhase.translations?.[language]) || {}

    const result = await generateSceneAudio({
        projectId: options.projectId,
        sceneIndex,
        scene,
        characters,
        narrationVoice,
        language,
        sourceLanguage: masterLanguage,
        ...(options.skipLineIds?.length ? { skipLineIds: options.skipLineIds } : {}),
        storedTranslations: storedTranslations as Record<
          number,
          { narration?: string; dialogue?: string[]; dialogueByLineId?: Record<string, string> }
        >,
        includeMusic: options.dialogueOnly
          ? false
          : resolveExpressIncludeMusic(scene, options),
        includeSFX: options.dialogueOnly ? false : !!options.includeSFX,
        baseUrl,
        authCookie,
        parallelMode: true,
        trafficCop,
        skipExisting: !options.regenerate,
        ...(ctx.signal ? { signal: ctx.signal } : {}),
      })

    applyAudioAssetsToScene(scene, language, result)

    const existingNarrationCues = getSceneNarrationCues(scene)
    if (existingNarrationCues.length > 0 && !ctx.signal?.aborted) {
      try {
        const beforeUrls = new Map(
          existingNarrationCues.map((c) => [c.cueId, c.byLanguage?.[language]?.audioUrl || ''])
        )
        const sceneContextSummary =
          (typeof scene.action === 'string' && scene.action.trim()) ||
          (typeof scene.visualDescription === 'string' && scene.visualDescription.trim()) ||
          undefined
        const updatedCues = await synthesizeCuesForLanguages({
          cues: existingNarrationCues,
          languages: [language],
          beats: getSceneBeats(scene),
          characters,
          narrationVoice,
          contextSummary: sceneContextSummary,
          forceRegenerate: !!options.regenerate,
        })
        Object.assign(scene, applySceneNarrationCues(scene, updatedCues))
        const newlyGeneratedCueCount = updatedCues.filter((c) => {
          const nextUrl = c.byLanguage?.[language]?.audioUrl?.trim() || ''
          return nextUrl.length > 0 && nextUrl !== (beforeUrls.get(c.cueId) || '')
        }).length
        if (newlyGeneratedCueCount > 0) {
          result.counts.narration += newlyGeneratedCueCount
        }
      } catch (cueErr: any) {
        console.warn(
          `[runAudioPhase] Narration cue synthesis warning for scene ${sceneIndex + 1} (${language}):`,
          cueErr?.message || String(cueErr)
        )
      }
    }

    if (result.failures?.length) {
      for (const failure of result.failures) {
        if (failure.rateLimited) {
          recordRateLimitedFailure(rateLimitedFailures, {
            sceneIndex,
            sceneNumber,
            phase: 'audio',
            dialogueIndex: failure.dialogueIndex,
            error: failure.error,
          })
        }
      }
    }

    const hasRateLimitedFailures = result.failures?.some((f) => f.rateLimited) ?? false
    const failureCount = result.failures?.length ?? 0
    const generatedSpokenCount = result.counts.dialogue + result.counts.narration
    if (failureCount > 0 && generatedSpokenCount === 0) {
      const firstError = result.failures![0]?.error || 'Audio generation failed'
      safeEmit(emit, {
        type: 'phase-done',
        sceneIndex,
        sceneNumber,
        phase: 'audio',
        ok: false,
        counts: result.counts,
        error: firstError,
        rateLimited: hasRateLimitedFailures,
      })
      return {
        ok: false,
        skipped: false,
        counts: result.counts,
        error: firstError,
        rateLimited: hasRateLimitedFailures,
      }
    }

    safeEmit(emit, {
      type: 'phase-done',
      sceneIndex,
      sceneNumber,
      phase: 'audio',
      ok: true,
      counts: result.counts,
      rateLimited: hasRateLimitedFailures,
    })
    return { ok: true, skipped: false, counts: result.counts, rateLimited: hasRateLimitedFailures }
  } catch (err: any) {
    const error = err?.message || String(err)
    const rateLimited = isRateLimitError(err)
    if (rateLimited) {
      recordRateLimitedFailure(rateLimitedFailures, {
        sceneIndex,
        sceneNumber,
        phase: 'audio',
        error,
      })
    }
    safeEmit(emit, {
      type: 'phase-done',
      sceneIndex,
      sceneNumber,
      phase: 'audio',
      ok: false,
      error,
      rateLimited,
    })
    return { ok: false, skipped: false, error, rateLimited }
  }
}

function sceneNeedsBeatImages(scene: any, options: ExpressOptions): boolean {
  const genCtx = getBeatGenerationContext(options)
  const selectedKeys = getSelectedFrameKeySet(options)
  const beats = getSceneBeats(scene)
  for (const beat of beats) {
    if (isBeatStartSlotSelected(beat, selectedKeys) && beatFrameNeedsGeneration(beat, genCtx)) {
      return true
    }
    if (
      (options.includeEndFrames || selectedKeys) &&
      isBeatActionStartSlotSelected(beat, selectedKeys) &&
      beatActionStartFrameNeedsGeneration(beat, genCtx)
    ) {
      return true
    }
    if (
      options.includeEndFrames &&
      isBeatEndSlotSelected(beat, selectedKeys) &&
      (beat.storyboardStartImageUrl?.trim() || beat.storyboardImageUrl?.trim()) &&
      beatEndFrameNeedsGeneration(beat, genCtx)
    ) {
      return true
    }
  }
  if (selectedKeys) return false
  return countExpressFrameScope(scene, {
    includeEndFrames: options.includeEndFrames,
    regenerate: false,
  }) > 0
}

function stillGenerationFields(options: ExpressOptionsWithOverrides): Record<string, unknown> {
  const failFast = resolveExpressFailFastOnRateLimit(options)
  return {
    ...(options.stillGenerationMode
      ? {
          stillGenerationMode: options.stillGenerationMode,
          stillPolicyMode: options.stillGenerationMode,
        }
      : {}),
    ...(typeof failFast === 'boolean' ? { failFastOnRateLimit: failFast } : {}),
  }
}

function logImageLaneAdmission(
  trafficCop: ExpressTrafficCop,
  beatIdx: number,
  frameRole: 'start' | 'action-start' | 'end'
): void {
  const snap = trafficCop.getSnapshot().image
  console.log(
    `[ExpressTrafficCop] image admit beat=${beatIdx} role=${frameRole} inFlight=${snap.inFlight} max=${snap.max} waiting=${snap.waiting}`
  )
}

async function ensureDirectedBeatBeforeStill(
  ctx: SceneRunContext,
  project: any,
  trafficCop: ExpressTrafficCop,
  beatIdx: number
): Promise<void> {
  if (ctx.signal?.aborted) return
  const { scene, sceneNumber } = ctx
  const beats = getSceneBeats(scene)
  const beat = beats[beatIdx]
  if (!beat || hasCompleteAuthoredBeatDirection(beat)) return

  const visionPhase = project?.metadata?.visionPhase || {}
  const references = visionPhase.references || {}
  const projectCharacters = visionPhase.characters || []
  const composed = composeBeatActionFraming(beat)
  const previewRefs = resolveExpressBeatReferences({
    beat,
    scene,
    sceneIndex: ctx.sceneIndex,
    beatIdx,
    sceneNumber,
    project,
    promptText: composed,
  })
  const plateNames = previewRefs
    ? plateNamesFromSelection({
        selectedCharacters: previewRefs.api.selectedCharacters,
        objectReferences: previewRefs.api.objectReferences,
        projectCharacters,
      })
    : []
  const expectsCast = expectsUnstatedCast({
    scene,
    beat,
    sceneNumber,
    projectCharacters,
    filmTitle: project?.metadata?.title || project?.title,
    objectReferences: references.objectReferences || [],
    locationReferences: references.locationReferences || [],
    promptText: composed,
  })
  if (!shotNeedsDirectionRewrite(beat, { composedText: composed, plateNames, expectsCast })) return

  try {
    const rewritten = await trafficCop.runInLane(
      'text',
      () =>
        rewriteThinStillBeat({
          beat,
          beats,
          beatIndex: beatIdx,
          catalog: buildExpressReferenceCatalog(project),
          check: { composedText: composed, plateNames, expectsCast },
        }),
      ctx.signal
    )
    if (rewritten === beat) return
    const next = [...beats]
    next[beatIdx] = rewritten
    Object.assign(scene, applyBeatsToScene(scene, next))
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    console.warn(
      `[expressOrchestrator] Preflight still rewrite failed for beat ${beatIdx + 1} scene ${sceneNumber}: ${message}`
    )
  }
}

async function generateSingleBeatImage(
  ctx: SceneRunContext,
  options: ExpressOptions,
  project: any,
  baseUrl: string,
  authCookie: string | undefined,
  emit: ExpressEmit,
  trafficCop: ExpressTrafficCop,
  beatIdx: number,
  artStyle: string,
  beatPlan?: BeatKeyframePlan
): Promise<{ imageUrl: string }> {
  if (ctx.signal?.aborted) {
    throw createFrameAgentCancelledError()
  }
  const { sceneIndex, sceneNumber, scene } = ctx
  const imageParams = getExpressImageParams(options)
  const sceneExcludesCharacters = isStoryboardNoCharacterScene(scene, sceneNumber)
  await ensureDirectedBeatBeforeStill(ctx, project, trafficCop, beatIdx)
  const beats = getSceneBeats(scene)
  const beat = beats[beatIdx]

  const verifiedBeatRefs = beat
    ? resolveExpressBeatReferences({
        beat,
        scene,
        sceneIndex,
        beatIdx,
        sceneNumber,
        project,
        promptText: beatPlanActionText(beatPlan),
      })
    : null
  if (beat && verifiedBeatRefs?.selection && !verifiedBeatRefs.fromSavedSelection) {
    persistBeatReferenceSelection(scene, beatIdx, verifiedBeatRefs.selection)
  }
  const characterPolicy = resolveBeatCharacterPolicy({
    sceneExcludesCharacters,
    beat,
    promptText: beatPlanActionText(beatPlan),
    project,
    beatIdx,
    sceneNumber,
  })
  const beatRefPayload = buildExpressBeatRefPayload(verifiedBeatRefs?.api ?? null, characterPolicy)

  // Emitted after the lane grants a slot, so the UI shows what is generating
  // rather than every queued beat at once.
  const result = await trafficCop.runInLane('image', () => {
    logImageLaneAdmission(trafficCop, beatIdx, 'start')
    safeEmit(emit, {
      type: 'frame-start',
      sceneIndex,
      sceneNumber,
      beatIndex: beatIdx,
      frameRole: 'start',
    })
    return generateSceneImage({
      projectId: options.projectId,
      sceneIndex,
      baseUrl,
      authCookie,
      quality: imageParams.quality,
      storyboardQuality: imageParams.storyboardQuality,
      artStyle,
      frameType: 'beat',
      beatIndex: beatIdx,
      ...(beat?.beatId ? { beatId: beat.beatId } : {}),
      sceneOverride: scene,
      ...beatRefPayload,
      // No customPrompt and no intelligence: the route composes the start frame
      // from this beat's direction. Sending the planner's wording here is what
      // let prose the direction never asked for reach the image model.
      useAIPrompt: false,
      ...(typeof beatPlan?.allowTypography === 'boolean'
        ? { allowTypography: beatPlan.allowTypography }
        : {}),
      modelTier: imageParams.modelTier,
      animaticDraft: imageParams.animaticDraft,
      skipLikenessValidation:
        resolveExpressFailFastOnRateLimit(options) === false ? false : true,
      ...stillGenerationFields(options),
      ...(ctx.lookbook ? { lookbook: ctx.lookbook } : {}),
      ...(ctx.signal ? { signal: ctx.signal } : {}),
    } as Parameters<typeof generateSceneImage>[0])
  }, ctx.signal)
  await persistBeatFrame(scene, beatIdx, result, imageParams.storyboardQuality)
  safeEmit(emit, {
    type: 'phase-done',
    sceneIndex,
    sceneNumber,
    phase: 'image',
    ok: true,
    imageUrl: result.imageUrl,
    beatIndex: beatIdx,
    imageTier: imageParams.storyboardQuality,
    imagePrompt: result.imagePrompt ?? undefined,
    gcsPath: result.gcsPath ?? undefined,
    ...(result.referenceStatus ? { referenceStatus: result.referenceStatus } : {}),
    ...(result.referenceReason ? { referenceReason: result.referenceReason } : {}),
  })
  console.log(
    `[expressOrchestrator] Beat ${beatIdx + 1} scene ${sceneNumber} — ${imageParams.storyboardQuality} (${imageParams.modelTier})`
  )

  return { imageUrl: result.imageUrl }
}

async function generateSingleBeatActionStartImage(
  ctx: SceneRunContext,
  options: ExpressOptions,
  project: any,
  baseUrl: string,
  authCookie: string | undefined,
  emit: ExpressEmit,
  trafficCop: ExpressTrafficCop,
  beatIdx: number,
  artStyle: string
): Promise<{ imageUrl: string }> {
  if (ctx.signal?.aborted) {
    throw createFrameAgentCancelledError()
  }
  const { sceneIndex, sceneNumber, scene } = ctx
  const imageParams = getExpressImageParams(options)
  const sceneExcludesCharacters = isStoryboardNoCharacterScene(scene, sceneNumber)
  const beats = getSceneBeats(scene)
  const beat = beats[beatIdx]
  if (!beat) return { imageUrl: '' }

  const startPrompt = buildStartFramePrompt(beat, { scene })
  const verifiedBeatRefs = resolveExpressBeatReferences({
    beat,
    scene,
    sceneIndex,
    beatIdx,
    sceneNumber,
    project,
    promptText: startPrompt,
  })
  if (verifiedBeatRefs?.selection && !verifiedBeatRefs.fromSavedSelection) {
    persistBeatReferenceSelection(scene, beatIdx, verifiedBeatRefs.selection)
  }
  const characterPolicy = resolveBeatCharacterPolicy({
    sceneExcludesCharacters,
    beat,
    promptText: startPrompt,
    project,
    beatIdx,
    sceneNumber,
  })
  const beatRefPayload = buildExpressBeatRefPayload(verifiedBeatRefs?.api ?? null, characterPolicy)
  const shotStillUrl = beat.storyboardImageUrl?.trim() || undefined

  const result = await trafficCop.runInLane('image', () => {
    logImageLaneAdmission(trafficCop, beatIdx, 'action-start')
    safeEmit(emit, {
      type: 'frame-start',
      sceneIndex,
      sceneNumber,
      beatIndex: beatIdx,
      frameRole: 'action-start',
    })
    return generateSceneImage({
      projectId: options.projectId,
      sceneIndex,
      baseUrl,
      authCookie,
      quality: imageParams.quality,
      storyboardQuality: imageParams.storyboardQuality,
      artStyle,
      frameType: 'beat',
      frameRole: 'action-start',
      ...(shotStillUrl ? { startFrameUrl: shotStillUrl } : {}),
      beatIndex: beatIdx,
      ...(beat?.beatId ? { beatId: beat.beatId } : {}),
      sceneOverride: scene,
      ...beatRefPayload,
      useAIPrompt: false,
      modelTier: imageParams.modelTier,
      animaticDraft: imageParams.animaticDraft,
      skipLikenessValidation:
        resolveExpressFailFastOnRateLimit(options) === false
          ? false
          : imageParams.skipLikenessValidation,
      ...stillGenerationFields(options),
      ...(ctx.lookbook ? { lookbook: ctx.lookbook } : {}),
      ...(ctx.signal ? { signal: ctx.signal } : {}),
    } as Parameters<typeof generateSceneImage>[0])
  }, ctx.signal)

  await persistBeatActionStartFrame(scene, beatIdx, result, imageParams.storyboardQuality)
  safeEmit(emit, {
    type: 'phase-done',
    sceneIndex,
    sceneNumber,
    phase: 'image',
    ok: true,
    imageUrl: result.imageUrl,
    beatIndex: beatIdx,
    frameRole: 'action-start',
    imageTier: imageParams.storyboardQuality,
    imagePrompt: result.imagePrompt ?? undefined,
    gcsPath: result.gcsPath ?? undefined,
  })
  console.log(
    `[expressOrchestrator] Beat ${beatIdx + 1} scene ${sceneNumber} action-start frame — ${imageParams.storyboardQuality}`
  )
  return { imageUrl: result.imageUrl }
}

async function runSupplementalActionStartFrames(
  ctx: SceneRunContext,
  options: ExpressOptions,
  project: any,
  baseUrl: string,
  authCookie: string | undefined,
  emit: ExpressEmit,
  trafficCop: ExpressTrafficCop,
  beats: SceneBeat[],
  artStyle: string,
  genCtx: ReturnType<typeof getBeatGenerationContext>,
  failedStartBeatIndices: Set<number>,
  rateLimitedFailures: ExpressRateLimitedFailure[]
): Promise<{ hadFailure: boolean; lastError?: string; lastImageUrl?: string }> {
  const { scene, sceneIndex, sceneNumber } = ctx
  if (ctx.signal?.aborted) {
    return { hadFailure: true, lastError: FRAME_AGENT_CANCELLED_MESSAGE, lastImageUrl: scene.imageUrl }
  }
  const selectedKeys = getSelectedFrameKeySet(options)
  const hasExplicitActionStartSelection =
    !!selectedKeys && Array.from(selectedKeys).some((k) => k.endsWith('-start'))
  if (!options.includeEndFrames && !hasExplicitActionStartSelection) {
    return { hadFailure: false, lastImageUrl: scene.imageUrl }
  }

  const startBeatsToGenerate: number[] = []
  let hadFailure = false
  let lastError: string | undefined
  for (let beatIdx = 0; beatIdx < beats.length; beatIdx++) {
    const beat = beats[beatIdx]
    if (isBeatExcluded(beat)) continue
    if (!isBeatActionStartSlotSelected(beat, selectedKeys)) continue
    if (!beatActionStartFrameNeedsGeneration(beat, genCtx)) continue
    if (failedStartBeatIndices.has(beatIdx)) {
      hadFailure = true
      const failure = emitImageFailure(
        emit,
        ctx,
        new Error('Skipped because shot still failed'),
        beatIdx,
        'action-start'
      )
      await failure.persisted
      lastError = failure.error
      continue
    }
    startBeatsToGenerate.push(beatIdx)
  }

  if (startBeatsToGenerate.length === 0) {
    return { hadFailure, lastError, lastImageUrl: scene.imageUrl }
  }

  let lastImageUrl = scene.imageUrl as string | undefined

  const pool = await runAdaptiveBeatPool(
    startBeatsToGenerate,
    async (beatIdx) => {
      const result = await generateSingleBeatActionStartImage(
        ctx,
        options,
        project,
        baseUrl,
        authCookie,
        emit,
        trafficCop,
        beatIdx,
        artStyle
      )
      lastImageUrl = result.imageUrl
    },
    buildAdaptiveBeatPoolOptions(
      emit,
      options,
      ctx.signal,
      (beatIdx, err) => {
        hadFailure = true
        const failure = emitImageFailure(emit, ctx, err, beatIdx, 'action-start')
        lastError = failure.error
        if (isExpressImageRateLimitError(err)) {
          recordRateLimitedFailure(rateLimitedFailures, {
            sceneIndex,
            sceneNumber,
            phase: 'image',
            beatIndex: beatIdx,
            frameRole: 'action-start',
            frameKey: resolveBeatFrameKey(ctx.scene, sceneIndex, beatIdx, 'action-start'),
            message: failure.error,
            retryAfterSec: extractRetryAfterSecFromError(err),
            error: failure.error,
          })
        }
        return failure.persisted
      },
      trafficCop
    )
  )

  const orphanError = await emitOrphanBeatFailures(
    emit,
    ctx,
    startBeatsToGenerate,
    pool,
    'action-start',
    rateLimitedFailures
  )
  if (orphanError) {
    hadFailure = true
    lastError = orphanError
  }

  return { hadFailure, lastError, lastImageUrl }
}

async function generateSingleBeatEndImage(
  ctx: SceneRunContext,
  options: ExpressOptions,
  project: any,
  baseUrl: string,
  authCookie: string | undefined,
  emit: ExpressEmit,
  trafficCop: ExpressTrafficCop,
  beatIdx: number,
  artStyle: string,
  startFrameUrl: string
): Promise<{ imageUrl: string }> {
  if (ctx.signal?.aborted) {
    throw createFrameAgentCancelledError()
  }
  const { sceneIndex, sceneNumber, scene } = ctx
  const imageParams = getExpressImageParams(options)
  const sceneExcludesCharacters = isStoryboardNoCharacterScene(scene, sceneNumber)
  const beats = getSceneBeats(scene)
  const beat = beats[beatIdx]
  if (!beat) return { imageUrl: startFrameUrl }

  const endPrompt = buildEndFramePrompt(beat, { scene })
  const verifiedBeatRefs = resolveExpressBeatReferences({
    beat,
    scene,
    sceneIndex,
    beatIdx,
    sceneNumber,
    project,
    promptText: endPrompt,
  })
  if (verifiedBeatRefs?.selection && !verifiedBeatRefs.fromSavedSelection) {
    persistBeatReferenceSelection(scene, beatIdx, verifiedBeatRefs.selection)
  }
  const characterPolicy = resolveBeatCharacterPolicy({
    sceneExcludesCharacters,
    beat,
    promptText: endPrompt,
    project,
    beatIdx,
    sceneNumber,
  })
  const beatRefPayload = buildExpressBeatRefPayload(verifiedBeatRefs?.api ?? null, characterPolicy)

  const result = await trafficCop.runInLane('image', () => {
    logImageLaneAdmission(trafficCop, beatIdx, 'end')
    safeEmit(emit, {
      type: 'frame-start',
      sceneIndex,
      sceneNumber,
      beatIndex: beatIdx,
      frameRole: 'end',
    })
    return generateSceneImage({
      projectId: options.projectId,
      sceneIndex,
      baseUrl,
      authCookie,
      quality: imageParams.quality,
      storyboardQuality: imageParams.storyboardQuality,
      artStyle,
      frameType: 'beat',
      frameRole: 'end',
      startFrameUrl,
      beatIndex: beatIdx,
      ...(beat?.beatId ? { beatId: beat.beatId } : {}),
      sceneOverride: scene,
      ...beatRefPayload,
      useAIPrompt: false,
      modelTier: imageParams.modelTier,
      animaticDraft: imageParams.animaticDraft,
      skipLikenessValidation:
        resolveExpressFailFastOnRateLimit(options) === false
          ? false
          : imageParams.skipLikenessValidation,
      ...stillGenerationFields(options),
      ...(ctx.lookbook ? { lookbook: ctx.lookbook } : {}),
      ...(ctx.signal ? { signal: ctx.signal } : {}),
    } as Parameters<typeof generateSceneImage>[0])
  }, ctx.signal)

  await persistBeatEndFrame(scene, beatIdx, result, imageParams.storyboardQuality)
  safeEmit(emit, {
    type: 'phase-done',
    sceneIndex,
    sceneNumber,
    phase: 'image',
    ok: true,
    imageUrl: result.imageUrl,
    beatIndex: beatIdx,
    frameRole: 'end',
    imageTier: imageParams.storyboardQuality,
    imagePrompt: result.imagePrompt ?? undefined,
    gcsPath: result.gcsPath ?? undefined,
  })
  console.log(
    `[expressOrchestrator] Beat ${beatIdx + 1} scene ${sceneNumber} end frame — ${imageParams.storyboardQuality}`
  )
  return { imageUrl: result.imageUrl }
}

async function runSupplementalEndFrames(
  ctx: SceneRunContext,
  options: ExpressOptions,
  project: any,
  baseUrl: string,
  authCookie: string | undefined,
  emit: ExpressEmit,
  trafficCop: ExpressTrafficCop,
  beats: SceneBeat[],
  artStyle: string,
  genCtx: ReturnType<typeof getBeatGenerationContext>,
  failedStartBeatIndices: Set<number>,
  rateLimitedFailures: ExpressRateLimitedFailure[]
): Promise<{ hadFailure: boolean; lastError?: string; lastImageUrl?: string }> {
  const { scene, sceneIndex, sceneNumber } = ctx
  if (ctx.signal?.aborted) {
    return { hadFailure: true, lastError: FRAME_AGENT_CANCELLED_MESSAGE, lastImageUrl: scene.imageUrl }
  }
  if (!options.includeEndFrames) {
    return { hadFailure: false, lastImageUrl: scene.imageUrl }
  }

  const endBeatsToGenerate: number[] = []
  const selectedKeys = getSelectedFrameKeySet(options)
  let hadFailure = false
  let lastError: string | undefined
  for (let beatIdx = 0; beatIdx < beats.length; beatIdx++) {
    const beat = beats[beatIdx]
    if (isBeatExcluded(beat)) continue
    if (!isBeatEndSlotSelected(beat, selectedKeys)) continue
    if (!beatEndFrameNeedsGeneration(beat, genCtx)) continue
    const anchorUrl =
      beat.storyboardStartImageUrl?.trim() || beat.storyboardImageUrl?.trim()
    if (failedStartBeatIndices.has(beatIdx) || !anchorUrl) {
      hadFailure = true
      const failure = emitImageFailure(
        emit,
        ctx,
        new Error('Skipped because shot start frame failed'),
        beatIdx,
        'end'
      )
      await failure.persisted
      lastError = failure.error
      continue
    }
    endBeatsToGenerate.push(beatIdx)
  }

  if (endBeatsToGenerate.length === 0) {
    return { hadFailure, lastError, lastImageUrl: scene.imageUrl }
  }

  let lastImageUrl = scene.imageUrl as string | undefined

  const pool = await runAdaptiveBeatPool(
    endBeatsToGenerate,
    async (beatIdx) => {
      const currentBeat = getSceneBeats(scene)[beatIdx]
      const startUrl =
        currentBeat?.storyboardStartImageUrl?.trim() ||
        currentBeat?.storyboardImageUrl?.trim()
      if (!startUrl) {
        throw new Error(`Missing start frame URL for beat ${beatIdx + 1}`)
      }
      const result = await generateSingleBeatEndImage(
        ctx,
        options,
        project,
        baseUrl,
        authCookie,
        emit,
        trafficCop,
        beatIdx,
        artStyle,
        startUrl
      )
      lastImageUrl = result.imageUrl
    },
    buildAdaptiveBeatPoolOptions(
      emit,
      options,
      ctx.signal,
      (beatIdx, err) => {
        hadFailure = true
        const failure = emitImageFailure(emit, ctx, err, beatIdx, 'end')
        lastError = failure.error
        if (isExpressImageRateLimitError(err)) {
          recordRateLimitedFailure(rateLimitedFailures, {
            sceneIndex,
            sceneNumber,
            phase: 'image',
            beatIndex: beatIdx,
            frameRole: 'end',
            frameKey: resolveBeatFrameKey(ctx.scene, sceneIndex, beatIdx, 'end'),
            message: failure.error,
            retryAfterSec: extractRetryAfterSecFromError(err),
            error: failure.error,
          })
        }
        return failure.persisted
      },
      trafficCop
    )
  )

  const orphanError = await emitOrphanBeatFailures(
    emit,
    ctx,
    endBeatsToGenerate,
    pool,
    'end',
    rateLimitedFailures
  )
  if (orphanError) {
    hadFailure = true
    lastError = orphanError
  }

  return { hadFailure, lastError, lastImageUrl }
}

async function runBeatImages(
  ctx: SceneRunContext,
  options: ExpressOptions,
  project: any,
  baseUrl: string,
  authCookie: string | undefined,
  emit: ExpressEmit,
  trafficCop: ExpressTrafficCop,
  beats: SceneBeat[],
  artStyle: string,
  beatPlansByIndex: Map<number, BeatKeyframePlan>,
  rateLimitedFailures: ExpressRateLimitedFailure[]
): Promise<{ hadFailure: boolean; lastError?: string; lastImageUrl?: string }> {
  const { scene, sceneIndex, sceneNumber } = ctx
  if (ctx.signal?.aborted) {
    return { hadFailure: true, lastError: FRAME_AGENT_CANCELLED_MESSAGE, lastImageUrl: scene.imageUrl }
  }
  const genCtx = getBeatGenerationContext(options)
  const selectedKeys = getSelectedFrameKeySet(options)
  const beatsToGenerate: number[] = []
  for (let beatIdx = 0; beatIdx < beats.length; beatIdx++) {
    const beat = beats[beatIdx]
    if (isBeatExcluded(beat)) continue
    if (!isBeatStartSlotSelected(beat, selectedKeys)) continue
    if (!beatFrameNeedsGeneration(beat, genCtx)) continue
    beatsToGenerate.push(beatIdx)
  }

  let lastImageUrl = scene.imageUrl as string | undefined
  let lastError: string | undefined
  let hadFailure = false
  const failedStartBeatIndices = new Set<number>()

  if (beatsToGenerate.length > 0) {
    const pool = await runAdaptiveBeatPool(
      beatsToGenerate,
      async (beatIdx) => {
        const result = await generateSingleBeatImage(
          ctx,
          options,
          project,
          baseUrl,
          authCookie,
          emit,
          trafficCop,
          beatIdx,
          artStyle,
          beatPlansByIndex.get(beatIdx)
        )
        lastImageUrl = result.imageUrl
        if (!ctx.signal?.aborted) {
          await ctx.onSceneCheckpoint?.(sceneIndex)
        }
      },
      buildAdaptiveBeatPoolOptions(
        emit,
        options,
        ctx.signal,
        (beatIdx, err) => {
          failedStartBeatIndices.add(beatIdx)
          hadFailure = true
          const failure = emitImageFailure(emit, ctx, err, beatIdx, 'start')
          lastError = failure.error
          if (isExpressImageRateLimitError(err)) {
            recordRateLimitedFailure(rateLimitedFailures, {
              sceneIndex,
              sceneNumber,
              phase: 'image',
              beatIndex: beatIdx,
              frameRole: 'start',
              frameKey: resolveBeatFrameKey(ctx.scene, sceneIndex, beatIdx, 'start'),
              message: failure.error,
              retryAfterSec: extractRetryAfterSecFromError(err),
              error: failure.error,
            })
          }
          return failure.persisted
        },
        trafficCop
      )
    )

    const orphanError = await emitOrphanBeatFailures(
      emit,
      ctx,
      beatsToGenerate,
      pool,
      'start',
      rateLimitedFailures,
      (beatIdx) => failedStartBeatIndices.add(beatIdx)
    )
    if (orphanError) {
      hadFailure = true
      lastError = orphanError
    }
  }

  const actionStartResult = await runSupplementalActionStartFrames(
    ctx,
    options,
    project,
    baseUrl,
    authCookie,
    emit,
    trafficCop,
    getSceneBeats(scene),
    artStyle,
    genCtx,
    failedStartBeatIndices,
    rateLimitedFailures
  )

  const endResult = await runSupplementalEndFrames(
    ctx,
    options,
    project,
    baseUrl,
    authCookie,
    emit,
    trafficCop,
    getSceneBeats(scene),
    artStyle,
    genCtx,
    failedStartBeatIndices,
    rateLimitedFailures
  )

  return {
    hadFailure:
      hadFailure || actionStartResult.hadFailure || endResult.hadFailure,
    lastError:
      endResult.lastError ?? actionStartResult.lastError ?? lastError,
    lastImageUrl:
      endResult.lastImageUrl ?? actionStartResult.lastImageUrl ?? lastImageUrl,
  }
}

/** Serialize in-memory beat persist so parallel generations do not drop sibling URLs. */
const beatPersistChains = new WeakMap<object, Promise<void>>()

function enqueueSceneWrite(scene: object, write: () => void): Promise<void> {
  const previous = beatPersistChains.get(scene) ?? Promise.resolve()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  beatPersistChains.set(scene, previous.then(() => gate))
  return previous.then(() => {
    try {
      write()
    } catch (err) {
      console.warn('[expressOrchestrator] Beat frame write failed:', err)
    } finally {
      release()
    }
  })
}

function persistBeatReferenceSelection(
  scene: Record<string, unknown>,
  beatIndex: number,
  selection: BeatReferenceSelection
): void {
  const beats = getSceneBeats(scene)
  const beat = beats[beatIndex]
  if (!beat?.beatId) return
  const updated = applyBeatReferenceSelectionToScene(scene, beat.beatId, selection)
  Object.assign(scene, updated)
}

function writeBeatFrameToScene(
  scene: any,
  beatIndex: number,
  result: SceneImageResult,
  tier: StoryboardQuality
): void {
  const updated = applyBeatStoryboardImageToScene(scene, beatIndex, result.imageUrl, {
    imagePrompt: result.imagePrompt ?? undefined,
    imageGcsPath: result.gcsPath ?? undefined,
    imageTier: tier,
    source: 'express',
    referenceStatus: result.referenceStatus,
    referenceReason: result.referenceReason,
  })
  Object.assign(scene, updated)
}

function writeBeatFrameErrorToScene(
  scene: any,
  beatIndex: number,
  error: string,
  frameRole: 'start' | 'action-start' | 'end' = 'start'
): void {
  const beats = getSceneBeats(scene)
  if (!beats[beatIndex]) return
  beats[beatIndex] =
    frameRole === 'end'
      ? { ...beats[beatIndex], storyboardEndImageError: error }
      : frameRole === 'action-start'
        ? { ...beats[beatIndex], storyboardStartImageError: error }
        : { ...beats[beatIndex], storyboardImageError: error }
  const updated = applyBeatsToScene(scene, beats)
  Object.assign(scene, updated)
}

function writeBeatActionStartFrameToScene(
  scene: any,
  beatIndex: number,
  result: { imageUrl: string; gcsPath?: string | null; imagePrompt?: string | null },
  tier: StoryboardQuality
): void {
  const updated = applyBeatStoryboardImageToScene(scene, beatIndex, result.imageUrl, {
    frameRole: 'action-start',
    imagePrompt: result.imagePrompt ?? undefined,
    imageGcsPath: result.gcsPath ?? undefined,
    imageTier: tier,
    source: 'express',
  })
  Object.assign(scene, updated)
}

async function persistBeatActionStartFrame(
  scene: any,
  beatIndex: number,
  result: { imageUrl: string; gcsPath?: string | null; imagePrompt?: string | null },
  tier: StoryboardQuality
): Promise<void> {
  const previous = beatPersistChains.get(scene) ?? Promise.resolve()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  beatPersistChains.set(scene, previous.then(() => gate))
  await previous
  try {
    writeBeatActionStartFrameToScene(scene, beatIndex, result, tier)
  } finally {
    release()
  }
}

function writeBeatEndFrameToScene(
  scene: any,
  beatIndex: number,
  result: { imageUrl: string; gcsPath?: string | null; imagePrompt?: string | null },
  tier: StoryboardQuality
): void {
  const updated = applyBeatStoryboardImageToScene(scene, beatIndex, result.imageUrl, {
    frameRole: 'end',
    imagePrompt: result.imagePrompt ?? undefined,
    imageGcsPath: result.gcsPath ?? undefined,
    imageTier: tier,
    source: 'express',
  })
  Object.assign(scene, updated)
}

async function persistBeatEndFrame(
  scene: any,
  beatIndex: number,
  result: { imageUrl: string; gcsPath?: string | null; imagePrompt?: string | null },
  tier: StoryboardQuality
): Promise<void> {
  const previous = beatPersistChains.get(scene) ?? Promise.resolve()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  beatPersistChains.set(scene, previous.then(() => gate))
  await previous
  try {
    writeBeatEndFrameToScene(scene, beatIndex, result, tier)
  } finally {
    release()
  }
}

async function persistBeatFrame(
  scene: any,
  beatIndex: number,
  result: SceneImageResult,
  tier: StoryboardQuality
): Promise<void> {
  const previous = beatPersistChains.get(scene) ?? Promise.resolve()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  beatPersistChains.set(scene, previous.then(() => gate))
  await previous
  try {
    writeBeatFrameToScene(scene, beatIndex, result, tier)
  } finally {
    release()
  }
}

/** Exported for tests; the run path calls it through runImagePhase. */
export async function planSceneBeatKeyframes(
  ctx: SceneRunContext,
  options: ExpressOptions,
  project: any,
  emit: ExpressEmit,
  trafficCop: ExpressTrafficCop,
  beats: SceneBeat[],
  artStyle: string
): Promise<Map<number, BeatKeyframePlan>> {
  const { sceneIndex, sceneNumber, scene } = ctx
  const beatPlansByIndex = new Map<number, BeatKeyframePlan>()
  if (ctx.signal?.aborted) {
    return beatPlansByIndex
  }

  safeEmit(emit, {
    type: 'phase-start',
    sceneIndex,
    sceneNumber,
    phase: 'image-plan',
  })

  try {
    const selectedKeys = getSelectedFrameKeySet(options)
    const genCtx = getBeatGenerationContext(options)
    const isScopedRun = Boolean(selectedKeys || options.missingFramesOnly)
    const activeEntries = beats
      .map((beat, beatIndex) => ({ beat, beatIndex }))
      .filter(({ beat }) => !isBeatExcluded(beat))

    // A scoped run plans only the frames it was asked to render. Planning writes
    // storyboardImagePrompt on every beat it covers, so planning a whole scene
    // in order to regenerate one frame would overwrite its siblings' prompts —
    // including any authored by hand in the prompt builder.
    const inScope = selectedKeys
      ? activeEntries.filter(
          ({ beat }) =>
            isBeatStartSlotSelected(beat, selectedKeys) ||
            isBeatActionStartSlotSelected(beat, selectedKeys) ||
            isBeatEndSlotSelected(beat, selectedKeys)
        )
      : options.missingFramesOnly
        ? activeEntries.filter(
            ({ beat }) =>
              beatFrameNeedsGeneration(beat, genCtx) ||
              (options.includeEndFrames &&
                (beatActionStartFrameNeedsGeneration(beat, genCtx) ||
                  beatEndFrameNeedsGeneration(beat, genCtx)))
          )
        : activeEntries

    // A stored prompt whose direction fingerprint still matches describes the
    // beat as it stands, so it is replayed instead of re-planned on scoped runs.
    // Beats that already carry complete authored direction from Scene Director /
    // Shot Director also reuse their composed direction rather than firing a
    // redundant scene-wide planner LLM pass.
    const canReuseBeatDirection = (beat: SceneBeat): boolean =>
      isScopedRun
        ? storedPromptMatchesDirection(beat) || hasCompleteAuthoredBeatDirection(beat)
        : hasCompleteAuthoredBeatDirection(beat)

    const toPlan = inScope.filter(({ beat }) => !canReuseBeatDirection(beat))

    for (const { beat, beatIndex } of inScope) {
      if (canReuseBeatDirection(beat)) {
        beatPlansByIndex.set(beatIndex, reusedBeatPlan(beat, beatIndex))
      }
    }

    if (toPlan.length === 0) {
      safeEmit(emit, {
        type: 'phase-done',
        sceneIndex,
        sceneNumber,
        phase: 'image-plan',
        ok: true,
        skipped: true,
      })
      console.log(
        `[expressOrchestrator] Reused ${beatPlansByIndex.size} stored beat prompt(s) scene ${sceneNumber} — planner skipped`
      )
      return beatPlansByIndex
    }

    const visionPhase = project?.metadata?.visionPhase || {}
    const treatment = visionPhase.treatment || project?.metadata?.treatmentPhase
    const scenes =
      project?.metadata?.visionPhase?.script?.script?.scenes ||
      visionPhase?.script?.scenes ||
      []
    const planResult = await trafficCop.runInLane('text', () =>
      planBeatSequence({
        scene,
        beats: toPlan.map((entry) => entry.beat),
        sceneNumber,
        totalScenes: Array.isArray(scenes) ? scenes.length : undefined,
        filmContext: {
          title: project?.metadata?.title || project?.title,
          logline: treatment?.logline || treatment?.synopsis,
          genre: treatment?.genre
            ? Array.isArray(treatment.genre)
              ? treatment.genre
              : [treatment.genre]
            : undefined,
          tone: treatment?.tone,
          visualStyle: treatment?.visualStyle,
        },
        artStyle,
        projectId: options.projectId,
        referenceCatalog: buildExpressReferenceCatalog(project),
        lookbook: ctx.lookbook,
        storySpine: ctx.storySpine,
        previousSceneLastBeat: ctx.previousSceneLastBeat,
      }),
      ctx.signal
    )
    const remappedPlans = planResult.plans.map((plan) => ({
      ...plan,
      beatIndex: toPlan[plan.beatIndex]?.beatIndex ?? plan.beatIndex,
    }))
    Object.assign(scene, applyBeatKeyframePlansToScene(scene, remappedPlans))
    for (const plan of remappedPlans) {
      beatPlansByIndex.set(plan.beatIndex, plan)
    }
    safeEmit(emit, {
      type: 'phase-done',
      sceneIndex,
      sceneNumber,
      phase: 'image-plan',
      ok: true,
      ...(planResult.fallbackReason
        ? { degraded: `Beat direction fell back: ${planResult.fallbackReason}` }
        : {}),
    })
    console.log(
      `[expressOrchestrator] Planned ${remappedPlans.length} keyframes (AI: ${planResult.usedAI}) scene ${sceneNumber}` +
        (planResult.fallbackReason ? ` — fallback: ${planResult.fallbackReason}` : '')
    )
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err)
    safeEmit(emit, {
      type: 'phase-done',
      sceneIndex,
      sceneNumber,
      phase: 'image-plan',
      ok: false,
      error,
    })
    console.warn(`[expressOrchestrator] Beat plan failed, continuing without plan: ${error}`)
  }

  return beatPlansByIndex
}

async function runStillDirectorPhase(
  ctx: SceneRunContext,
  options: ExpressOptions,
  project: any,
  emit: ExpressEmit,
  trafficCop: ExpressTrafficCop,
  beatPlansByIndex: Map<number, BeatKeyframePlan>
): Promise<void> {
  if (ctx.signal?.aborted) return
  const { sceneIndex, sceneNumber, scene } = ctx
  safeEmit(emit, {
    type: 'phase-start',
    sceneIndex,
    sceneNumber,
    phase: 'still-direct',
  })

  try {
    const genCtx = getBeatGenerationContext(options)
    const selectedKeys = getSelectedFrameKeySet(options)
    const beats = getSceneBeats(scene)
    const visionPhase = project?.metadata?.visionPhase || {}
    const references = visionPhase.references || {}
    const projectCharacters = visionPhase.characters || []
    const filmTitle = project?.metadata?.title || project?.title
    const eligible = beats
      .map((beat, beatIndex) => ({ beat, beatIndex }))
      .filter(({ beat }) => {
        if (isBeatExcluded(beat)) return false
        if (!isBeatStartSlotSelected(beat, selectedKeys)) return false
        return shouldRunStillDirectorAuto(beat, {
          needsNewStartFrame: beatFrameNeedsGeneration(beat, genCtx),
          reusedStoredPrompt:
            storedPromptMatchesDirection(beat) || hasCompleteAuthoredBeatDirection(beat),
          unnamedTitleBeat: titleBeatNeedsCastClarify({
            scene,
            beat,
            sceneNumber,
            projectCharacters,
            filmTitle,
            objectReferences: references.objectReferences || [],
            locationReferences: references.locationReferences || [],
            promptText: composeBeatActionFraming(beat),
          }),
        })
      })

    if (eligible.length === 0) {
      safeEmit(emit, {
        type: 'phase-done',
        sceneIndex,
        sceneNumber,
        phase: 'still-direct',
        ok: true,
        skipped: true,
      })
      return
    }

    const catalog = buildExpressReferenceCatalog(project)
    const sceneContext = buildStillDirectorSceneContext(scene, beats)
    const filmingStyle = readFilmingStyleFromMetadata(
      project.metadata as Record<string, unknown> | undefined
    )
    const workingBeats: SceneBeat[] = [...beats]
    const patches: Array<{ beatIndex: number; patch: Parameters<typeof applyStillDirectorPatch>[1] }> = []
    let fallbackReason: string | undefined
    for (let offset = 0; offset < eligible.length; offset += STILL_DIRECTOR_BEAT_CHUNK) {
      if (ctx.signal?.aborted) break
      const chunk = eligible.slice(offset, offset + STILL_DIRECTOR_BEAT_CHUNK)
      try {
        const chunkBeats = chunk.map(({ beat, beatIndex }) => {
          const boundContinuity = buildBeatBoundContinuity({
            scene,
            beat,
            sceneIdx: sceneIndex,
            characters: projectCharacters,
            locationReferences: references.locationReferences || [],
            objectReferences: references.objectReferences || [],
          })
          const prevBeat = beatIndex > 0 ? workingBeats[beatIndex - 1] : undefined
          const nextBeat =
            beatIndex + 1 < workingBeats.length ? workingBeats[beatIndex + 1] : undefined
          const previousBeatContinuity =
            beatIndex > 0 ? buildPreviousBeatContinuity(prevBeat, beatIndex - 1) : undefined
          return {
            beatIndex,
            beat,
            ...(boundContinuity ? { boundContinuity } : {}),
            ...(previousBeatContinuity ? { previousBeatContinuity } : {}),
            previousMoment: prevBeat ? composeBeatActionFraming(prevBeat) : undefined,
            nextMoment: nextBeat ? composeBeatActionFraming(nextBeat) : undefined,
          }
        })
        const chunkBoundCastNames = chunkBeats.flatMap(
          (entry) => entry.boundContinuity?.castNames ?? []
        )
        const scopedCatalog = scopeShotDirectionCatalogForContinuity({
          catalog,
          scene,
          boundCastNames: chunkBoundCastNames,
        })
        const result = await trafficCop.runInLane(
          'text',
          () =>
            directBeatStills({
              mode: 'optimize',
              beats: chunkBeats,
              catalog: scopedCatalog,
              ...(filmingStyle ? { filmingStyle } : {}),
              ...(sceneContext ? { sceneContext } : {}),
            }),
          ctx.signal
        )
        patches.push(...result.patches)
        for (const directed of result.patches) {
          const current = workingBeats[directed.beatIndex]
          if (!current) continue
          const applied = applyStillDirectorPatch(current, directed.patch, {
            generatedBy: 'director',
            skipIfProtected: true,
            lookbook: ctx.lookbook,
            sceneIndex,
          })
          workingBeats[directed.beatIndex] = applied.beat
        }
        if (result.fallbackReason) fallbackReason = result.fallbackReason
      } catch (chunkError: unknown) {
        fallbackReason = chunkError instanceof Error ? chunkError.message : String(chunkError)
        console.warn(
          `[expressOrchestrator] Still director chunk failed at beat ${chunk[0]?.beatIndex ?? offset}: ${fallbackReason}`
        )
      }
    }

    let nextBeats = [...beats]
    for (const directed of patches) {
      const current = nextBeats[directed.beatIndex]
      if (!current) continue
      const applied = applyStillDirectorPatch(current, directed.patch, {
        generatedBy: 'director',
        skipIfProtected: true,
        lookbook: ctx.lookbook,
        sceneIndex,
      })
      nextBeats[directed.beatIndex] = applied.beat
      if (applied.skipped) continue
      const previousPlan = beatPlansByIndex.get(directed.beatIndex)
      beatPlansByIndex.set(directed.beatIndex, {
        ...(previousPlan ?? reusedBeatPlan(applied.beat, directed.beatIndex)),
        prompt: composeBeatActionFraming(applied.beat),
        frozenMoment:
          applied.beat.beatDirection?.frozenMoment ?? previousPlan?.frozenMoment ?? '',
        shotType: applied.beat.beatDirection?.shotType ?? previousPlan?.shotType ?? '',
      })
    }
    Object.assign(scene, applyBeatsToScene(scene, nextBeats))

    safeEmit(emit, {
      type: 'phase-done',
      sceneIndex,
      sceneNumber,
      phase: 'still-direct',
      ok: true,
      ...(fallbackReason ? { degraded: fallbackReason } : {}),
    })
    console.log(
      `[expressOrchestrator] Still director rewrote ${patches.length} beat(s) scene ${sceneNumber}` +
        (fallbackReason ? ` — ${fallbackReason}` : '')
    )
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err)
    safeEmit(emit, {
      type: 'phase-done',
      sceneIndex,
      sceneNumber,
      phase: 'still-direct',
      ok: true,
      skipped: true,
      degraded: error,
    })
    console.warn(`[expressOrchestrator] Still director failed, generating from composed direction: ${error}`)
  }
}

async function generateLegacySceneImage(
  trafficCop: ExpressTrafficCop,
  params: Parameters<typeof generateSceneImage>[0]
) {
  return trafficCop.runInLane('image', () => generateSceneImage(params), params.signal)
}

async function runImagePhase(
  ctx: SceneRunContext,
  options: ExpressOptions,
  project: any,
  baseUrl: string,
  authCookie: string | undefined,
  emit: ExpressEmit,
  trafficCop: ExpressTrafficCop,
  rateLimitedFailures: ExpressRateLimitedFailure[]
): Promise<{ ok: boolean; skipped: boolean; imageUrl?: string; error?: string; rateLimited?: boolean }> {
  const { sceneIndex, sceneNumber, scene } = ctx
  const beats = getSceneBeats(scene)
  const useBeatPipeline = beats.length > 0
  const artStyle = options.artStyle || 'photorealistic'

  const needsImages =
    options.regenerate ||
    options.finalizeOnly ||
    (options.selectedFrameKeys?.length
      ? useBeatPipeline
        ? sceneNeedsBeatImages(scene, options)
        : sceneNeedsLegacyImages(scene, options)
      : useBeatPipeline
        ? sceneNeedsBeatImages(scene, options)
        : sceneNeedsImage(scene))

  if (!needsImages) {
    safeEmit(emit, {
      type: 'phase-done',
      sceneIndex,
      sceneNumber,
      phase: 'image',
      ok: true,
      skipped: true,
      imageUrl: scene.imageUrl,
    })
    return { ok: true, skipped: true, imageUrl: scene.imageUrl }
  }

  safeEmit(emit, { type: 'phase-start', sceneIndex, sceneNumber, phase: 'image' })

  let lastImageUrl = scene.imageUrl as string | undefined
  let hadFailure = false
  let lastError: string | undefined

  try {
    if (useBeatPipeline) {
      const beatPlansByIndex = await planSceneBeatKeyframes(
        ctx,
        options,
        project,
        emit,
        trafficCop,
        beats,
        artStyle
      )
      await runStillDirectorPhase(
        ctx,
        options,
        project,
        emit,
        trafficCop,
        beatPlansByIndex
      )

      const beatResult = await runBeatImages(
        ctx,
        options,
        project,
        baseUrl,
        authCookie,
        emit,
        trafficCop,
        getSceneBeats(scene),
        artStyle,
        beatPlansByIndex,
        rateLimitedFailures
      )
      hadFailure = beatResult.hadFailure
      lastError = beatResult.lastError
      lastImageUrl = beatResult.lastImageUrl ?? lastImageUrl
      Object.assign(scene, applyExpressStoryboardStatus(scene))
      const sceneRateLimited = rateLimitedFailures.some(
        (f) => f.sceneIndex === sceneIndex && f.phase === 'image'
      )
      safeEmit(emit, {
        type: 'phase-done',
        sceneIndex,
        sceneNumber,
        phase: 'image',
        ok: !hadFailure,
        ...(lastError ? { error: lastError } : {}),
        ...(sceneRateLimited ? { rateLimited: true } : {}),
      })
    } else {
      const dialogue = Array.isArray(scene?.dialogue) ? scene.dialogue : []
      const imageParams = getExpressImageParams(options)
      const genCtx = getBeatGenerationContext(options)
      const selectedKeys = getSelectedFrameKeySet(options)
      const needsEstablishing =
        (options.regenerate || sceneNeedsEstablishingImage(scene)) &&
        isLegacySlotSelected('establishing', selectedKeys)

      const persistDialogueFrame = (
        idx: number,
        result: { imageUrl: string; gcsPath?: string | null; imagePrompt?: string | null },
        tier: StoryboardQuality
      ) => {
        if (!Array.isArray(scene.dialogue)) scene.dialogue = []
        scene.dialogue[idx] = assignStillUrl(
          {
            ...scene.dialogue[idx],
            storyboardImageTier: tier,
            ...(result.gcsPath ? { storyboardImageGcsPath: result.gcsPath } : {}),
            ...(result.imagePrompt ? { storyboardImagePrompt: result.imagePrompt } : {}),
          },
          DIALOGUE_STILL_SLOT,
          result.imageUrl,
          { source: 'express', prompt: result.imagePrompt ?? undefined }
        )
      }

      if (needsEstablishing) {
        try {
          const result = await generateLegacySceneImage(trafficCop, {
            projectId: options.projectId,
            sceneIndex,
            baseUrl,
            authCookie,
            quality: imageParams.quality,
            storyboardQuality: imageParams.storyboardQuality,
            artStyle,
            frameType: 'establishing',
            sceneOverride: scene,
            modelTier: imageParams.modelTier,
            skipLikenessValidation: true,
            useAIPrompt: false,
            ...stillGenerationFields(options),
            ...(ctx.lookbook ? { lookbook: ctx.lookbook } : {}),
            ...(ctx.signal ? { signal: ctx.signal } : {}),
          })
          Object.assign(
            scene,
            assignStillUrl(scene, SCENE_STILL_SLOT, result.imageUrl, {
              source: 'express',
              prompt: result.imagePrompt ?? undefined,
            })
          )
          lastImageUrl = result.imageUrl
          if (result.gcsPath) scene.imageGcsPath = result.gcsPath
          if (result.imagePrompt) scene.imagePrompt = result.imagePrompt
          safeEmit(emit, {
            type: 'phase-done',
            sceneIndex,
            sceneNumber,
            phase: 'image',
            ok: true,
            imageUrl: result.imageUrl,
          })
        } catch (err: any) {
          hadFailure = true
          lastError = err?.message || String(err)
          safeEmit(emit, {
            type: 'phase-done',
            sceneIndex,
            sceneNumber,
            phase: 'image',
            ok: false,
            error: lastError,
          })
        }
      }

      for (let dialogueIdx = 0; dialogueIdx < dialogue.length; dialogueIdx++) {
        if (!isLegacySlotSelected(`dialogue-${dialogueIdx}`, selectedKeys)) continue
        if (!dialogueFrameNeedsGeneration(dialogue[dialogueIdx] || {}, genCtx)) continue

        try {
          const result = await generateLegacySceneImage(trafficCop, {
            projectId: options.projectId,
            sceneIndex,
            baseUrl,
            authCookie,
            quality: imageParams.quality,
            storyboardQuality: imageParams.storyboardQuality,
            artStyle,
            frameType: 'dialogue',
            dialogueIndex: dialogueIdx,
            sceneOverride: scene,
            modelTier: imageParams.modelTier,
            skipLikenessValidation: true,
            useAIPrompt: false,
            ...stillGenerationFields(options),
            ...(ctx.lookbook ? { lookbook: ctx.lookbook } : {}),
            ...(ctx.signal ? { signal: ctx.signal } : {}),
          })
          persistDialogueFrame(dialogueIdx, result, imageParams.storyboardQuality)
          lastImageUrl = result.imageUrl
          safeEmit(emit, {
            type: 'phase-done',
            sceneIndex,
            sceneNumber,
            phase: 'image',
            ok: true,
            imageUrl: result.imageUrl,
            dialogueIndex: dialogueIdx,
          })
        } catch (err: any) {
          hadFailure = true
          lastError = err?.message || String(err)
          safeEmit(emit, {
            type: 'phase-done',
            sceneIndex,
            sceneNumber,
            phase: 'image',
            ok: false,
            error: lastError,
            dialogueIndex: dialogueIdx,
          })
        }
      }
    }

    if (hadFailure) {
      return { ok: false, skipped: false, imageUrl: lastImageUrl, error: lastError }
    }
    Object.assign(scene, stampPreVisContentHash(scene))
    return { ok: true, skipped: false, imageUrl: lastImageUrl }
  } catch (err: any) {
    const error = err?.message || String(err)
    safeEmit(emit, {
      type: 'phase-done',
      sceneIndex,
      sceneNumber,
      phase: 'image',
      ok: false,
      error,
    })
    return { ok: false, skipped: false, error }
  }
}

async function runScene(
  ctx: SceneRunContext,
  options: ExpressOptions,
  project: any,
  baseUrl: string,
  authCookie: string | undefined,
  emit: ExpressEmit,
  trafficCop: ExpressTrafficCop,
  rateLimitedFailures: ExpressRateLimitedFailure[]
): Promise<ExpressPerSceneSummary> {
  const { sceneIndex, sceneNumber } = ctx
  const phasesRun: ExpressPhase[] = []
  const phasesSkipped: ExpressPhase[] = []
  const phasesFailed: ExpressPhase[] = []
  const sceneMode = getExpressMode(options) === 'scene'

  safeEmit(emit, { type: 'scene-start', sceneIndex, sceneNumber })

  if (ctx.signal?.aborted) {
    const error = FRAME_AGENT_CANCELLED_MESSAGE
    safeEmit(emit, { type: 'scene-done', sceneIndex, sceneNumber, ok: false, error })
    return {
      sceneIndex,
      sceneNumber,
      ok: false,
      error,
      phasesRun,
      phasesSkipped,
      phasesFailed: ['direction', 'audio', 'image'],
    }
  }

  if (sceneMode && !options.dialogueOnly) {
    const visionPhase = project?.metadata?.visionPhase || {}
    const preflight = runSceneExpressPreflight({
      scene: ctx.scene,
      sceneIndex,
      characters: visionPhase.characters || [],
      narrationVoice: visionPhase.narrationVoice,
      language: options.language || 'en',
      regenerate: options.regenerate,
      framesOnly: options.framesOnly,
      locationReferences: visionPhase.references?.locationReferences,
      objectReferences: visionPhase.references?.objectReferences,
    })

    if (!preflight.ok) {
      safeEmit(emit, {
        type: 'preflight-failed',
        sceneIndex,
        sceneNumber,
        errors: preflight.errors,
      })
      for (const phase of ['direction', 'audio', 'image'] as ExpressPhase[]) {
        safeEmit(emit, {
          type: 'phase-done',
          sceneIndex,
          sceneNumber,
          phase,
          ok: false,
          error: preflight.errors[0],
        })
        phasesFailed.push(phase)
      }
      const error = preflight.errors.join(' ')
      safeEmit(emit, { type: 'scene-done', sceneIndex, sceneNumber, ok: false, error })
      return {
        sceneIndex,
        sceneNumber,
        ok: false,
        error,
        phasesRun,
        phasesSkipped,
        phasesFailed,
      }
    }

    if (
      preflight.nothingToDo &&
      !(options.framesOnly && (options.selectedFrameKeys?.length ?? 0) > 0)
    ) {
      for (const phase of ['direction', 'audio', 'image'] as ExpressPhase[]) {
        safeEmit(emit, {
          type: 'phase-done',
          sceneIndex,
          sceneNumber,
          phase,
          ok: true,
          skipped: true,
        })
        phasesSkipped.push(phase)
      }
      safeEmit(emit, { type: 'scene-done', sceneIndex, sceneNumber, ok: true })
      return {
        sceneIndex,
        sceneNumber,
        ok: true,
        phasesRun,
        phasesSkipped,
        phasesFailed,
      }
    }
  }

  if (options.finalizeOnly) {
    for (const phase of ['direction', 'audio'] as ExpressPhase[]) {
      safeEmit(emit, {
        type: 'phase-done',
        sceneIndex,
        sceneNumber,
        phase,
        ok: true,
        skipped: true,
      })
      phasesSkipped.push(phase)
    }

    const iRes = await runImagePhase(
      ctx,
      options,
      project,
      baseUrl,
      authCookie,
      emit,
      trafficCop,
      rateLimitedFailures
    )
    if (iRes.skipped) phasesSkipped.push('image')
    else if (iRes.ok) phasesRun.push('image')
    else phasesFailed.push('image')

    const ok = phasesFailed.length === 0
    const error = phasesFailed.length > 0 ? `Failed phases: ${phasesFailed.join(', ')}` : undefined
    safeEmit(emit, { type: 'scene-done', sceneIndex, sceneNumber, ok, error })
    return {
      sceneIndex,
      sceneNumber,
      ok,
      error,
      phasesRun,
      phasesSkipped,
      phasesFailed,
    }
  }

  if (options.framesOnly) {
    for (const phase of ['direction', 'audio'] as ExpressPhase[]) {
      safeEmit(emit, {
        type: 'phase-done',
        sceneIndex,
        sceneNumber,
        phase,
        ok: true,
        skipped: true,
      })
      phasesSkipped.push(phase)
    }

    const iRes = await runImagePhase(
      ctx,
      options,
      project,
      baseUrl,
      authCookie,
      emit,
      trafficCop,
      rateLimitedFailures
    )
    if (iRes.skipped) phasesSkipped.push('image')
    else if (iRes.ok) phasesRun.push('image')
    else phasesFailed.push('image')

    const ok = phasesFailed.length === 0
    const error = phasesFailed.length > 0 ? `Failed phases: ${phasesFailed.join(', ')}` : undefined
    safeEmit(emit, { type: 'scene-done', sceneIndex, sceneNumber, ok, error })
    return {
      sceneIndex,
      sceneNumber,
      ok,
      error,
      phasesRun,
      phasesSkipped,
      phasesFailed,
    }
  }

  if (options.dialogueOnly) {
    for (const phase of ['direction', 'image'] as ExpressPhase[]) {
      safeEmit(emit, {
        type: 'phase-done',
        sceneIndex,
        sceneNumber,
        phase,
        ok: true,
        skipped: true,
      })
      phasesSkipped.push(phase)
    }

    const aRes = await runAudioPhase(
      ctx,
      { ...options, regenerate: options.regenerate ?? false },
      project,
      baseUrl,
      authCookie,
      emit,
      trafficCop,
      rateLimitedFailures
    )

    if (aRes.skipped) phasesSkipped.push('audio')
    else if (aRes.ok) phasesRun.push('audio')
    else phasesFailed.push('audio')

    const ok = phasesFailed.length === 0
    const error = phasesFailed.length > 0 ? `Failed phases: ${phasesFailed.join(', ')}` : undefined
    safeEmit(emit, { type: 'scene-done', sceneIndex, sceneNumber, ok, error })

    return {
      sceneIndex,
      sceneNumber,
      ok,
      error,
      phasesRun,
      phasesSkipped,
      phasesFailed,
    }
  }

  // Phase 1: Direction
  const dRes = await runDirectionPhase(ctx, options, emit, trafficCop)
  if (dRes.skipped) phasesSkipped.push('direction')
  else if (dRes.ok) phasesRun.push('direction')
  else phasesFailed.push('direction')

  if (sceneMode && !dRes.ok && !dRes.skipped) {
    for (const phase of ['audio', 'image'] as ExpressPhase[]) {
      safeEmit(emit, {
        type: 'phase-done',
        sceneIndex,
        sceneNumber,
        phase,
        ok: false,
        error: dRes.error || 'Direction failed',
        skipped: true,
      })
      phasesFailed.push(phase)
    }
    const error = dRes.error || 'Direction failed'
    safeEmit(emit, { type: 'scene-done', sceneIndex, sceneNumber, ok: false, error })
    return {
      sceneIndex,
      sceneNumber,
      ok: false,
      error,
      phasesRun,
      phasesSkipped,
      phasesFailed,
    }
  }

  const [aSettled, iSettled] = await Promise.allSettled([
    runAudioPhase(
      ctx,
      options,
      project,
      baseUrl,
      authCookie,
      emit,
      trafficCop,
      rateLimitedFailures
    ),
    runImagePhase(
      ctx,
      options,
      project,
      baseUrl,
      authCookie,
      emit,
      trafficCop,
      rateLimitedFailures
    ),
  ])
  const aRes =
    aSettled.status === 'fulfilled'
      ? aSettled.value
      : { ok: false, skipped: false, error: String(aSettled.reason) }
  const iRes =
    iSettled.status === 'fulfilled'
      ? iSettled.value
      : { ok: false, skipped: false, error: String(iSettled.reason) }

  if (aRes.skipped) phasesSkipped.push('audio')
  else if (aRes.ok) phasesRun.push('audio')
  else phasesFailed.push('audio')

  if (iRes.skipped) phasesSkipped.push('image')
  else if (iRes.ok) phasesRun.push('image')
  else phasesFailed.push('image')

  const ok = phasesFailed.length === 0
  const error = phasesFailed.length > 0 ? `Failed phases: ${phasesFailed.join(', ')}` : undefined
  safeEmit(emit, { type: 'scene-done', sceneIndex, sceneNumber, ok, error })

  return {
    sceneIndex,
    sceneNumber,
    ok,
    error,
    phasesRun,
    phasesSkipped,
    phasesFailed,
  }
}

/**
 * Run the Storyboard Express pipeline.
 *
 * Mutates `project.metadata.visionPhase.script.scenes` in-memory. The caller
 * is responsible for persisting the mutation (one atomic
 * `Project.update({ metadata })` call after this function returns).
 */
export async function runExpress(
  params: RunExpressParams
): Promise<ExpressResult> {
  const {
    project,
    options,
    baseUrl,
    authCookie,
    emit: rawEmit,
    onSceneComplete,
    onSceneCheckpoint,
    signal,
  } = params
  const runStartedAt = Date.now()
  const phaseStartTimes = new Map<string, number>()
  let directionMs = 0
  let audioMs = 0
  let imageMs = 0
  let throttleEvents = 0

  const { scenes } = getScenes(project)
  const frameNodes: Record<string, ExpressFrameNode> = {}
  const emit: ExpressEmit = (event) => {
    recordFrameNodeFromEvent(event, scenes, frameNodes)
    if (event.type === 'phase-start') {
      phaseStartTimes.set(`${event.sceneIndex}:${event.phase}`, Date.now())
    } else if (
      event.type === 'phase-done' &&
      event.beatIndex == null &&
      event.dialogueIndex == null
    ) {
      const started = phaseStartTimes.get(`${event.sceneIndex}:${event.phase}`)
      if (started !== undefined) {
        const elapsed = Math.max(0, Date.now() - started)
        if (event.phase === 'direction') directionMs += elapsed
        else if (event.phase === 'audio') audioMs += elapsed
        else if (event.phase === 'image') imageMs += elapsed
      }
    } else if (event.type === 'throttle') {
      throttleEvents += 1
    }
    rawEmit(event)
  }

  const sceneIndices =
    options.sceneIndices && options.sceneIndices.length > 0
      ? options.sceneIndices.filter((idx) => idx >= 0 && idx < scenes.length)
      : scenes.map((_: any, idx: number) => idx)

  safeEmit(emit, { type: 'start', sceneCount: sceneIndices.length })

  // An un-imaged reference row still gets named in the beat prompt, but has no
  // image to attach, so the model invents an appearance — a different one per
  // frame. Refuse the run rather than produce frames that will not match.
  //
  // Scoped to the scenes this run covers: a one-scene run has no business
  // waiting on a prop that belongs to a scene it will not touch.
  if (!options.dialogueOnly) {
    const readiness = resolveProjectSceneReferenceReadiness(project, sceneIndices)
    if (!readiness.ready) {
      const error = formatReferenceReadinessMessage(
        readiness,
        sceneIndices.length === scenes.length ? 'project' : 'scene'
      )
      const perScene: ExpressPerSceneSummary[] = sceneIndices.map((idx: number) => {
        safeEmit(emit, {
          type: 'preflight-failed',
          sceneIndex: idx,
          sceneNumber: idx + 1,
          errors: [error],
        })
        return {
          sceneIndex: idx,
          sceneNumber: idx + 1,
          ok: false,
          error,
          phasesRun: [],
          phasesSkipped: [],
          phasesFailed: ['direction', 'audio', 'image'],
        }
      })
      safeEmit(emit, {
        type: 'complete',
        successScenes: 0,
        failedScenes: perScene.length,
      })
      return { successScenes: 0, failedScenes: perScene.length, perScene }
    }
  }

  const masterLanguage = resolveProjectMasterLanguage(project?.metadata)
  if (
    options.dialogueOnly &&
    options.language &&
    !isMasterStreamLanguage(options.language, masterLanguage)
  ) {
    try {
      await ensureLanguageStreamTranslations(project, scenes, options.language, sceneIndices, {
        forceRetranslate: !!options.regenerate,
        sourceLanguage: masterLanguage,
      })
    } catch (transErr: any) {
      console.warn(
        `[Express] Pre-translation warning for ${options.language}, continuing with per-line fallback:`,
        transErr?.message || transErr
      )
    }
  }

  const rateLimitedFailures: ExpressRateLimitedFailure[] = []

  const lookbook = await resolveRunLookbook(project, options)
  const storySpine = summarizeScenesForLookbook(scenes)

  const postShotDelayMs = getSceneExpressPostShotDelayMs()
  const imageLaneConcurrency =
    resolveExpressConcurrencyOverride(options) ?? FRAME_AGENT_STILL_CONCURRENCY
  const trafficCop = new ExpressTrafficCop({
    laneMax: {
      image: imageLaneConcurrency,
    },
    ...(postShotDelayMs > 0
      ? {
          postReleaseDelayMs: {
            image: postShotDelayMs,
          },
        }
      : {}),
    onThrottle: (lane, max, cooldownMs) => {
      safeEmit(emit, { type: 'throttle', lane, max, cooldownMs })
    },
    onRegulator: (engaged, lanes, reason) => {
      safeEmit(emit, { type: 'regulator', engaged, lanes, reason })
    },
  })

  const tasks = sceneIndices.map((idx: number) => ({
    id: idx,
    execute: async (control: { reportRateLimit: (opts?: { count?: number }) => void }) => {
      if (signal?.aborted) {
        return {
          sceneIndex: idx,
          sceneNumber: idx + 1,
          ok: false,
          error: FRAME_AGENT_CANCELLED_MESSAGE,
          phasesRun: [],
          phasesSkipped: [],
          phasesFailed: ['direction', 'audio', 'image'] as ExpressPhase[],
        }
      }
      const rateLimitedBefore = rateLimitedFailures.length
      const result = await runScene(
        {
          sceneIndex: idx,
          sceneNumber: idx + 1,
          scene: scenes[idx],
          lookbook,
          storySpine,
          previousSceneLastBeat: getPreviousSceneContinuityAnchor(scenes, idx),
          ...(onSceneCheckpoint ? { onSceneCheckpoint } : {}),
          ...(signal ? { signal } : {}),
        },
        options,
        project,
        baseUrl,
        authCookie,
        emit,
        trafficCop,
        rateLimitedFailures
      )
      const newRateLimits = rateLimitedFailures.length - rateLimitedBefore
      if (newRateLimits > 0) {
        control.reportRateLimit({ count: newRateLimits })
      }
      if (onSceneComplete) {
        await onSceneComplete(idx, result)
      }
      return result
    },
  }))

  const results = await processWithConcurrency(
    tasks,
    getExpressSceneConcurrency(),
    undefined,
    /* retryFailures */ false,
    { label: 'express-scenes', cooldownMs: 0 }
  )

  const perScene: ExpressPerSceneSummary[] = results.map((r, taskIdx) => {
    const sceneIndex = sceneIndices[taskIdx] ?? taskIdx
    if (r.status === 'fulfilled' && r.value) return r.value
    return {
      sceneIndex,
      sceneNumber: sceneIndex + 1,
      ok: false,
      error: r.error?.message || 'Unknown error',
      phasesRun: [],
      phasesSkipped: [],
      phasesFailed: ['direction', 'audio', 'image'],
    }
  })

  const successScenes = perScene.filter((s) => s.ok).length
  const failedScenes = perScene.length - successScenes
  const frameEntries = Object.values(frameNodes)
  const telemetry: ExpressRunTelemetry = {
    durationMs: Math.max(0, Date.now() - runStartedAt),
    directionMs,
    audioMs,
    imageMs,
    throttleEvents,
    rateLimitedCount: rateLimitedFailures.length,
    framesSucceeded: frameEntries.filter((f) => f.status === 'ok').length,
    framesFailed: frameEntries.filter((f) => f.status === 'failed').length,
  }

  safeEmit(emit, {
    type: 'complete',
    successScenes,
    failedScenes,
    rateLimitedFailures: rateLimitedFailures.length > 0 ? rateLimitedFailures : undefined,
    ...(Object.keys(frameNodes).length > 0 ? { frames: frameNodes } : {}),
    telemetry,
  })

  return {
    successScenes,
    failedScenes,
    perScene,
    telemetry,
  }
}
