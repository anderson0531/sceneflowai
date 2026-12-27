/**
 * Still Director — rewrite Action/Framing into beatDirection (client-safe).
 *
 * Direction is the source of truth; the assembled still is last-sent output.
 * This module patches photographic facets, then recomposes. Gemini lives in
 * the server-only sibling.
 */

import { escalateImagePromptForRetry } from '@/lib/generation/imagePolicyEscalation'
import {
  softenVideoSafetyTriggerClusters,
  splitSentencesPreservingTitles,
} from '@/lib/generation/prominentPersonSafePrompt'
import { buildPolicySafePhrasingRules } from '@/lib/generation/policySafePhrasing'
import { buildPhysicalRealismAuthoringRules } from '@/lib/generation/physicalRealismGuidance'
import {
  buildFilmingStyleStillDirectorBlock,
  type GlobalFilmingStyle,
} from '@/lib/script/filmingStyle'
import {
  composeBeatActionFraming,
  formatBeatPlannerReferenceCatalog,
  type BeatSequenceReferenceCatalog,
} from '@/lib/intelligence/beat-sequence-planner-fallback'
import type { ProjectLookbook } from '@/lib/intelligence/project-lookbook-fallback'
import {
  applyBeatsToScene,
  getSceneBeats,
  normalizeBeatDirection,
} from '@/lib/script/beatMigration'
import { getSceneMovements } from '@/lib/script/sceneMovements'
import type {
  BeatDirection,
  BeatDirectionSource,
  SceneBeat,
} from '@/lib/script/segmentTypes'
import {
  syncBeatAudioDirectionToDirection,
  syncSceneAudioDirectionForBeat,
} from '@/lib/audio/syncBeatAudioDirection'
import {
  affirmativeStartFrameState,
  stripLeadingTimeLabel,
} from '@/lib/scene/beatVideoPromptCompiler'
import { refreshSceneSegmentVideoPrompts } from '@/lib/scene/syncBeatVideoPrompt'
import { syncBeatStillPromptToDirection } from '@/lib/storyboard/syncBeatStillPrompt'

export type StillDirectorMode = 'optimize' | 'suggest' | 'rewrite'

export type StillDirectorStamp = Extract<BeatDirectionSource, 'director' | 'user'>

/** Sources the auto pass must not overwrite. */
export const STILL_DIRECTOR_PROTECTED_SOURCES: readonly BeatDirectionSource[] = [
  'user',
  'director',
]

/** Sources the planner must not clobber after a still was directed. */
export function isPlannerAuthoredDirectionSource(
  source: BeatDirectionSource | undefined
): boolean {
  return source === 'llm' || source === 'user' || source === 'director'
}

export function isProtectedStillDirectionSource(
  source: BeatDirectionSource | undefined
): boolean {
  return source === 'user' || source === 'director'
}

export function shouldSkipStillDirectorAuto(beat: SceneBeat): boolean {
  return isProtectedStillDirectionSource(beat.beatDirection?.generatedBy)
}

export function shouldRunStillDirectorAuto(
  beat: SceneBeat,
  opts: {
    needsNewStartFrame: boolean
    reusedStoredPrompt: boolean
    /**
     * Title-scene beat whose direction names no library character. A matching
     * stored prompt must not skip clarify — that is the regen that keeps
     * sending "NO people" and drops the identity plate.
     */
    unnamedTitleBeat?: boolean
  }
): boolean {
  if (!opts.needsNewStartFrame) return false
  if (shouldSkipStillDirectorAuto(beat)) return false
  if (!opts.reusedStoredPrompt) return true
  const statedCast = beat.beatDirection?.castInFrame
  const explicitEmptyCast =
    Array.isArray(statedCast) && !statedCast.some((name) => String(name ?? '').trim())
  if (explicitEmptyCast) return false
  return Boolean(opts.unnamedTitleBeat)
}

export interface StillDirectorOverlay {
  shotType?: string
  cameraAngle?: string
  lighting?: string
  talentBlocking?: string
  emotionalBeat?: string
  keyProps?: string
}

export interface StillDirectorPatch {
  actionFraming?: string
  suggestedNotes?: string
  shotType?: string
  cameraAngle?: string
  frozenMoment?: string
  startFrame?: string
  clipAction?: string
  endFrame?: string
  blocking?: string
  gaze?: string
  emotion?: string
  propInteraction?: string
  lightingAccent?: string
  actionDescription?: string
  cameraMovement?: string
  audioCue?: string
  voiceDirection?: string
  transition?: BeatDirection['transition']
  castInFrame?: string[]
  keyProps?: string[]
  policyCompliance?: boolean
  physicalRealism?: boolean
}

export interface StillDirectorBoundWardrobe {
  characterName: string
  name?: string
  wardrobeName?: string
  description?: string
  accessories?: string
  appearanceNotes?: string
}

export interface StillDirectorBoundLocation {
  name: string
  description?: string
  versionName?: string
  stateNotes?: string
}

export interface StillDirectorBoundContinuity {
  castNames?: string[]
  wardrobes?: StillDirectorBoundWardrobe[]
  location?: StillDirectorBoundLocation
  propNames?: string[]
}

export interface StillDirectorPreviousBeatContinuity {
  beatIndex: number
  shotType?: string
  cameraAngle?: string
  castInFrame?: string[]
  blocking?: string
  gaze?: string
  endFrame?: string
  keyProps?: string[]
}

export interface StillDirectorBeatMusicCue {
  intent: string
  motif?: string
  entry?: string
  exit?: string
  isCueStart?: boolean
  isCueEnd?: boolean
  isSilenceDrop?: boolean
}

export interface StillDirectorBeatInput {
  beatIndex: number
  beat: SceneBeat
  previousMoment?: string
  nextMoment?: string
  /** Structured incoming continuity from the preceding beat (including freshly directed beats). */
  previousBeatContinuity?: StillDirectorPreviousBeatContinuity
  /** Existing continuity references bound to this shot. */
  boundContinuity?: StillDirectorBoundContinuity
  /** Active spotted music cue underscoring this beat (Score-Aware Cinematography). */
  musicCue?: StillDirectorBeatMusicCue
}

export interface StillDirectorSceneContext {
  heading?: string
  sceneDescription?: string
  /** Full raw scene script action prose (preserved even when sceneDescription is a short summary). */
  sceneAction?: string
  /** Compact chronological script dialogue sequence for narrative/eyeline alignment. */
  sceneDialogueSummary?: string
  coveragePhilosophy?: string
  cameraAngle?: string
  cameraMovement?: string
  lightingSummary?: string
  location?: string
  atmosphere?: string
  talentBlocking?: string
  emotionalBeat?: string
  movements?: Array<{ index: number; summary: string; beatStart: number; beatEnd: number }>
  beatOutline?: Array<{
    beatIndex: number
    kind: string
    summary: string
    shotType?: string
    cameraAngle?: string
    castInFrame?: string[]
    blocking?: string
    gaze?: string
    endFrame?: string
  }>
}

export interface DirectBeatStillRequest {
  mode: StillDirectorMode
  beats: StillDirectorBeatInput[]
  catalog?: BeatSequenceReferenceCatalog
  userDirection?: string
  overlay?: StillDirectorOverlay
  /** Rewrite Action/Framing to Google Gemini Image content-policy phrasing. */
  policyCompliance?: boolean
  /** Ground both Still and Clip direction in real-world physics, contact shadows, weight, structural rigidity, object permanence, natural anatomy, and physical camera capture. */
  physicalRealism?: boolean
  /** Scene-level direction and movement arc so shot batches maintain cohesive flow. */
  sceneContext?: StillDirectorSceneContext
  /** Project-wide filming style contract so shot optimization preserves creator shot grammar. */
  filmingStyle?: GlobalFilmingStyle | null
  /**
   * When false/omitted (default), Shot Direction aligns with each beat's existing
   * `boundContinuity` references rather than introducing unbound cast, props,
   * wardrobe changes, or set-state changes.
   * When true, Shot Direction may optimize beyond the current continuity references.
   */
  allowUnboundReferences?: boolean
}

export interface ApplyStillDirectorPatchOptions {
  generatedBy: StillDirectorStamp
  /** Auto pass: leave user/director beats untouched. */
  skipIfProtected?: boolean
  lookbook?: ProjectLookbook
  sceneIndex?: number
  artStyleAnchor?: string
}

const PATCH_STRING_KEYS = [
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

function trimOrUndef(value?: string | null): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

/**
 * Fold Direct Frame visual/talent overlays into a patch when Gemini omitted them.
 */
export function mergeDirectOverlaysIntoPatch(
  patch: StillDirectorPatch,
  overlay?: StillDirectorOverlay
): StillDirectorPatch {
  if (!overlay) return patch
  const next: StillDirectorPatch = { ...patch }
  if (!trimOrUndef(next.shotType) && trimOrUndef(overlay.shotType)) {
    next.shotType = overlay.shotType!.trim()
  }
  if (!trimOrUndef(next.cameraAngle) && trimOrUndef(overlay.cameraAngle)) {
    next.cameraAngle = overlay.cameraAngle!.trim()
  }
  if (!trimOrUndef(next.lightingAccent) && trimOrUndef(overlay.lighting)) {
    next.lightingAccent = overlay.lighting!.trim()
  }
  if (!trimOrUndef(next.blocking) && trimOrUndef(overlay.talentBlocking)) {
    next.blocking = overlay.talentBlocking!.trim()
  }
  if (!trimOrUndef(next.emotion) && trimOrUndef(overlay.emotionalBeat)) {
    next.emotion = overlay.emotionalBeat!.trim()
  }
  if ((!next.keyProps || next.keyProps.length === 0) && trimOrUndef(overlay.keyProps)) {
    next.keyProps = overlay.keyProps!.split(/[,;]+/).map((part) => part.trim()).filter(Boolean)
  }
  return next
}

export function parseStillDirectorPatch(raw: unknown): StillDirectorPatch | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const record = raw as Record<string, unknown>
  const cleanClipActionSentences = (text: string): string =>
    splitSentencesPreservingTitles(text)
      .map((s) => stripLeadingTimeLabel(s).trim())
      .filter(Boolean)
      .map((s) => (/[.!?]$/.test(s) ? s : `${s}.`))
      .join(' ')
  const normalized = normalizeBeatDirection({
    shotType: record.shotType,
    cameraAngle: record.cameraAngle,
    frozenMoment:
      typeof record.frozenMoment === 'string'
        ? affirmativeStartFrameState(stripLeadingTimeLabel(record.frozenMoment))
        : record.frozenMoment,
    startFrame:
      typeof (record.startFrame ?? record.start_frame) === 'string'
        ? affirmativeStartFrameState(
            stripLeadingTimeLabel(String(record.startFrame ?? record.start_frame))
          )
        : undefined,
    clipAction:
      typeof (record.clipAction ?? record.clip_action) === 'string'
        ? cleanClipActionSentences(String(record.clipAction ?? record.clip_action))
        : undefined,
    endFrame:
      typeof (record.endFrame ?? record.end_frame) === 'string'
        ? stripLeadingTimeLabel(String(record.endFrame ?? record.end_frame))
        : undefined,
    blocking: record.blocking,
    gaze: record.gaze,
    emotion: record.emotion,
    propInteraction: record.propInteraction,
    lightingAccent: record.lightingAccent ?? record.lighting,
    cameraMovement: record.cameraMovement,
    audioCue: record.audioCue,
    transition: record.transition,
    castInFrame: record.castInFrame,
    keyProps: record.keyProps,
  })
  const actionFraming = trimOrUndef(
    typeof record.actionFraming === 'string'
      ? record.actionFraming
      : typeof record.prompt === 'string'
        ? record.prompt
        : undefined
  )
  const suggestedNotes = trimOrUndef(
    typeof record.suggestedNotes === 'string' ? record.suggestedNotes : undefined
  )
  const actionDescription = trimOrUndef(
    typeof record.actionDescription === 'string' ? record.actionDescription : undefined
  )
  const voiceDirection = trimOrUndef(
    typeof record.voiceDirection === 'string'
      ? record.voiceDirection
      : typeof record.voice_direction === 'string'
        ? record.voice_direction
        : undefined
  )
  const patch: StillDirectorPatch = {
    ...(normalized ?? {}),
    ...(actionFraming ? { actionFraming } : {}),
    ...(suggestedNotes ? { suggestedNotes } : {}),
    ...(actionDescription ? { actionDescription } : {}),
    ...(voiceDirection ? { voiceDirection } : {}),
    ...(record.policyCompliance === true ? { policyCompliance: true } : {}),
    ...(record.physicalRealism === true ? { physicalRealism: true } : {}),
  }
  if (!normalized?.frozenMoment && actionFraming) {
    patch.frozenMoment = actionFraming
  }
  return Object.keys(patch).length > 0 ? patch : undefined
}

export function parseStillDirectorBeats(raw: unknown): Array<{
  beatIndex?: number
  beatId?: string
  patch: StillDirectorPatch
}> {
  if (!raw || typeof raw !== 'object') return []
  const record = raw as Record<string, unknown>
  const list = Array.isArray(record.beats) ? record.beats : Array.isArray(raw) ? raw : []
  const out: Array<{ beatIndex?: number; beatId?: string; patch: StillDirectorPatch }> = []
  for (const [i, entry] of list.entries()) {
    if (!entry || typeof entry !== 'object') continue
    const item = entry as Record<string, unknown>
    const patch = parseStillDirectorPatch(entry)
    if (!patch) continue
    out.push({
      beatIndex: typeof item.beatIndex === 'number' ? item.beatIndex : i,
      beatId: typeof item.beatId === 'string' ? item.beatId : undefined,
      patch,
    })
  }
  return out
}

export function applyStillDirectorPatch(
  beat: SceneBeat,
  patch: StillDirectorPatch,
  options: ApplyStillDirectorPatchOptions
): { beat: SceneBeat; skipped: boolean } {
  if (options.skipIfProtected && shouldSkipStillDirectorAuto(beat)) {
    return { beat, skipped: true }
  }

  const nextDirection: BeatDirection = { ...(beat.beatDirection ?? {}) }
  delete nextDirection.videoPrompt
  const actionDescription = trimOrUndef(patch.actionDescription)
  for (const key of PATCH_STRING_KEYS) {
    const value = trimOrUndef(patch[key])
    if (value) nextDirection[key] = value
  }
  if (!trimOrUndef(nextDirection.frozenMoment) && trimOrUndef(patch.actionFraming)) {
    nextDirection.frozenMoment = patch.actionFraming!.trim()
  }
  if (!trimOrUndef(nextDirection.frozenMoment) && trimOrUndef(nextDirection.startFrame)) {
    nextDirection.frozenMoment = nextDirection.startFrame!.trim()
  }
  if (Array.isArray(patch.castInFrame)) {
    nextDirection.castInFrame = patch.castInFrame
  }
  if (Array.isArray(patch.keyProps) && patch.keyProps.length > 0) {
    nextDirection.keyProps = patch.keyProps
  }
  if (patch.transition) nextDirection.transition = patch.transition
  if (typeof patch.policyCompliance === 'boolean') {
    if (patch.policyCompliance) nextDirection.policyCompliance = true
    else delete nextDirection.policyCompliance
  }
  if (typeof patch.physicalRealism === 'boolean') {
    if (patch.physicalRealism) nextDirection.physicalRealism = true
    else delete nextDirection.physicalRealism
  }
  nextDirection.generatedBy = options.generatedBy
  nextDirection.updatedAt = new Date().toISOString()

  const patched: SceneBeat = syncBeatAudioDirectionToDirection(
    {
      ...beat,
      ...(actionDescription ? { actionDescription } : {}),
      beatDirection: nextDirection,
    },
    {
      previousBeat: beat,
      voiceDirection: patch.voiceDirection,
      force: true,
    }
  )
  return {
    beat: syncBeatStillPromptToDirection(patched, {
      force: true,
      lookbook: options.lookbook,
      sceneIndex: options.sceneIndex,
      artStyleAnchor: options.artStyleAnchor,
    }),
    skipped: false,
  }
}

export function applyStillDirectorPatchToScene(
  scene: Record<string, unknown>,
  beatId: string,
  patch: StillDirectorPatch,
  options: ApplyStillDirectorPatchOptions
): { scene: Record<string, unknown>; skipped: boolean } {
  const beats = getSceneBeats(scene)
  let skipped = true
  const nextBeats = beats.map((beat) => {
    if (beat.beatId !== beatId) return beat
    const applied = applyStillDirectorPatch(beat, patch, options)
    skipped = applied.skipped
    return applied.beat
  })
  const withBeats = applyBeatsToScene(scene, nextBeats)
  const edited = nextBeats.find((entry) => entry.beatId === beatId)
  if (skipped || !edited) {
    return { scene: withBeats, skipped }
  }
  const withVideo = refreshSceneSegmentVideoPrompts(withBeats, edited, {
    artStyleId: options.artStyleAnchor,
  })
  return {
    scene: syncSceneAudioDirectionForBeat(withVideo, edited, scene),
    skipped,
  }
}

export function applyPolicyComplianceToPatch(patch: StillDirectorPatch): StillDirectorPatch {
  const next: StillDirectorPatch = { ...patch, policyCompliance: true }
  const soften = (value?: string) => {
    const trimmed = trimOrUndef(value)
    if (!trimmed) return value
    const escalated = escalateImagePromptForRetry(trimmed, 1, {
      skipProductionStillFraming: true,
      applyDestructiveNouns: false,
    })
    return softenVideoSafetyTriggerClusters(escalated).prompt
  }
  for (const key of PATCH_STRING_KEYS) {
    const softened = soften(next[key])
    if (softened) next[key] = softened
  }
  const actionFraming = soften(next.actionFraming)
  if (actionFraming) next.actionFraming = actionFraming
  const voiceDirection = soften(next.voiceDirection)
  if (voiceDirection) next.voiceDirection = voiceDirection
  return next
}

export function applyPhysicalRealismToPatch(patch: StillDirectorPatch): StillDirectorPatch {
  return { ...patch, physicalRealism: true }
}

export function buildPreviousBeatContinuity(
  beat: SceneBeat | undefined | null,
  beatIndex: number
): StillDirectorPreviousBeatContinuity | undefined {
  if (!beat) return undefined
  const dir = beat.beatDirection
  const shotType = trimOrUndef(dir?.shotType)
  const cameraAngle = trimOrUndef(dir?.cameraAngle)
  const blocking = trimOrUndef(dir?.blocking)
  const gaze = trimOrUndef(dir?.gaze)
  const endFrame = trimOrUndef(dir?.endFrame) ?? trimOrUndef(dir?.frozenMoment)
  const castInFrame = Array.isArray(dir?.castInFrame)
    ? dir.castInFrame.map((n) => String(n ?? '').trim()).filter(Boolean)
    : undefined
  const keyProps = Array.isArray(dir?.keyProps)
    ? dir.keyProps.map((n) => String(n ?? '').trim()).filter(Boolean)
    : undefined
  if (
    !shotType &&
    !cameraAngle &&
    !blocking &&
    !gaze &&
    !endFrame &&
    !(castInFrame && castInFrame.length > 0) &&
    !(keyProps && keyProps.length > 0)
  ) {
    return undefined
  }
  return {
    beatIndex,
    ...(shotType ? { shotType } : {}),
    ...(cameraAngle ? { cameraAngle } : {}),
    ...(castInFrame ? { castInFrame } : {}),
    ...(blocking ? { blocking: blocking.slice(0, 200) } : {}),
    ...(gaze ? { gaze: gaze.slice(0, 140) } : {}),
    ...(endFrame ? { endFrame: endFrame.slice(0, 240) } : {}),
    ...(keyProps && keyProps.length > 0 ? { keyProps } : {}),
  }
}

export function buildStillDirectorSceneContext(
  scene: Record<string, unknown> | null | undefined,
  beatsInput?: SceneBeat[]
): StillDirectorSceneContext | undefined {
  if (!scene || typeof scene !== 'object') return undefined
  const rawHeading = scene.heading
  const heading =
    typeof rawHeading === 'string'
      ? rawHeading.trim()
      : rawHeading && typeof rawHeading === 'object' && typeof (rawHeading as any).text === 'string'
        ? String((rawHeading as any).text).trim()
        : undefined
  const dir =
    scene.sceneDirection && typeof scene.sceneDirection === 'object'
      ? (scene.sceneDirection as Record<string, any>)
      : undefined
  const sceneDescription =
    trimOrUndef(dir?.sceneDescription) ??
    trimOrUndef(typeof scene.visualDescription === 'string' ? scene.visualDescription : undefined) ??
    trimOrUndef(typeof scene.action === 'string' ? scene.action : undefined)
  const rawSceneAction = trimOrUndef(typeof scene.action === 'string' ? scene.action : undefined)
  const sceneAction =
    rawSceneAction &&
    rawSceneAction.toLowerCase() !== (sceneDescription ?? '').toLowerCase()
      ? rawSceneAction.slice(0, 1600)
      : undefined
  const rawDialogue = Array.isArray(scene.dialogue) ? scene.dialogue : []
  const sceneDialogueSummary =
    rawDialogue.length > 0
      ? rawDialogue
          .map((d: any) => {
            const speaker = String(d?.character || '').trim()
            const line = String(d?.line || d?.text || '').replace(/\s+/g, ' ').trim()
            if (!line) return ''
            return speaker ? `${speaker}: "${line}"` : `"${line}"`
          })
          .filter(Boolean)
          .join(' | ')
          .slice(0, 1200) || undefined
      : undefined
  const coveragePhilosophy = trimOrUndef(dir?.camera?.coveragePhilosophy)
  const cameraAngle = trimOrUndef(dir?.camera?.angle)
  const cameraMovement = trimOrUndef(dir?.camera?.movement)
  const lightingSummary = [
    trimOrUndef(dir?.lighting?.overallMood),
    trimOrUndef(dir?.lighting?.timeOfDay),
    trimOrUndef(dir?.lighting?.keyLight),
    trimOrUndef(dir?.lighting?.colorTemperature),
  ]
    .filter(Boolean)
    .join('; ')
  const location = trimOrUndef(dir?.scene?.location)
  const atmosphere = trimOrUndef(dir?.scene?.atmosphere)
  const talentBlocking = trimOrUndef(dir?.talent?.blocking)
  const emotionalBeat = trimOrUndef(dir?.talent?.emotionalBeat)
  const beats = beatsInput ?? getSceneBeats(scene)
  const rawMovements = beats.length > 0 ? getSceneMovements(scene, beats) : []
  const movements =
    rawMovements.length > 0
      ? rawMovements.map((m) => ({
          index: m.index,
          summary: m.summary,
          beatStart: m.beatStart,
          beatEnd: m.beatEnd,
        }))
      : undefined
  const beatOutline =
    beats.length > 0
      ? beats.map((b, idx) => {
          const cast = Array.isArray(b.beatDirection?.castInFrame)
            ? b.beatDirection!.castInFrame.map((n) => String(n ?? '').trim()).filter(Boolean)
            : undefined
          return {
            beatIndex: idx,
            kind: b.kind,
            shotType: b.beatDirection?.shotType,
            cameraAngle: b.beatDirection?.cameraAngle,
            ...(cast ? { castInFrame: cast } : {}),
            ...(b.beatDirection?.blocking?.trim()
              ? { blocking: b.beatDirection.blocking.replace(/\s+/g, ' ').trim().slice(0, 120) }
              : {}),
            ...(b.beatDirection?.gaze?.trim()
              ? { gaze: b.beatDirection.gaze.replace(/\s+/g, ' ').trim().slice(0, 90) }
              : {}),
            ...(b.beatDirection?.endFrame?.trim()
              ? { endFrame: b.beatDirection.endFrame.replace(/\s+/g, ' ').trim().slice(0, 140) }
              : {}),
            summary: (
              b.kind === 'action'
                ? b.actionDescription || b.beatDirection?.frozenMoment || ''
                : `${b.character || 'SPEAKER'}: ${b.line || ''}`
            )
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 220),
          }
        })
      : undefined

  if (
    !heading &&
    !sceneDescription &&
    !sceneAction &&
    !coveragePhilosophy &&
    !location &&
    !lightingSummary &&
    !talentBlocking &&
    !movements
  ) {
    return undefined
  }

  return {
    ...(heading ? { heading } : {}),
    ...(sceneDescription ? { sceneDescription } : {}),
    ...(sceneAction ? { sceneAction } : {}),
    ...(sceneDialogueSummary ? { sceneDialogueSummary } : {}),
    ...(coveragePhilosophy ? { coveragePhilosophy } : {}),
    ...(cameraAngle ? { cameraAngle } : {}),
    ...(cameraMovement ? { cameraMovement } : {}),
    ...(lightingSummary ? { lightingSummary } : {}),
    ...(location ? { location } : {}),
    ...(atmosphere ? { atmosphere } : {}),
    ...(talentBlocking ? { talentBlocking } : {}),
    ...(emotionalBeat ? { emotionalBeat } : {}),
    ...(movements ? { movements } : {}),
    ...(beatOutline ? { beatOutline } : {}),
  }
}

export function previewActionFramingFromPatch(
  beat: SceneBeat,
  patch: StillDirectorPatch
): string {
  const applied = applyStillDirectorPatch(beat, patch, {
    generatedBy: 'director',
    skipIfProtected: false,
  })
  return composeBeatActionFraming(applied.beat)
}

export function buildStillDirectorSystemPrompt(): string {
  return `You are a cinematographer and shot director designing unified Still + 15s Clip direction so the storyboard still engagingly illustrates the shot's defining dramatic moment AND the 15-second motion clip plays smoothly in continuity with the scene script without hallucinated filler actions.

The current Action/Framing is often flat, passive, or photographically ambiguous: characters standing statically before anything happens, missing the beat's dramatic visual payoff, identical expressions on every face, contradictory prop placement, no screen-left/right geography, missing weight/contact, bodies cropped out of a two-shot, or discontinuous camera sides across adjacent shots. Rewrite so the Still (frozenMoment) captures the shot's unmistakable peak visual instant AND the 15s Clip (startFrame → clipAction → endFrame) executes ONE clear, unhurried, continuous motion progression with explicit pre-action and post-action stillness.

HARD RULES:
1. Stay faithful to the scene script and story beat. Do not invent people, props, or locations. Use EXACT labels from the REFERENCE LIBRARY.
2. HERO STILL (frozenMoment) — DECISIVE PEAK INSTANT: Write ONE crisp 1/500s photographic instant that engagingly illustrates the shot's defining dramatic action, active prop engagement, emotional turn, and storytelling payoff at a glance. Do NOT stage a passive pre-action standing pose "before anything happens", and do NOT chain successive temporal stages ("walks over, grabs, then turns") that cause multi-limb ghosts. Capture the single high-tension apex configuration (e.g., leaning forward gripping the glowing cylinder while bracing against the console; leaning across the desk mid-confrontation with hand planted on the ledger; holding the smoking wrench beside cracked stone).
3. Spatial: who is screen-left vs screen-right, who is nearer the camera, where each body plants weight (seated, kneeling, leaning, or standing), what each hand is doing, where each named prop sits or is held. Skip spatial body rules when castInFrame is empty.
4. Distinct acting & 15s clip emotion: each visible person gets their own acting emotion conveyed through emotional state, posture, breath, and gaze — NEVER invent eye colors (e.g., "amber-hazel eyes", "blue eyes"), jaw/cheek/muscle anatomy (e.g., "tightly bunched jaw masseters", "clenched jawline"), eyebrow/nostril/eyelid geometry (e.g., "flattened eyebrows", "flared nostrils"), or bare-lip/chin contours that override the reference portrait or erase facial hair/beards. Omit emotion and gaze when castInFrame is empty; however, for 15s clips where castInFrame is empty and the shot has an environmental or dramatic arc, populate emotion with the atmospheric mood, tension, and pacing progression of the 15s clip. Never write "Gaze: No characters" or "Gaze: No people".
5. Two-shots and group shots must keep every directed person fully in frame unless the shot type is a close-up or insert. Every person visible anywhere in the frame — including an Over-the-Shoulder foreground shoulder or back-of-head — MUST be listed in castInFrame using their exact REFERENCE LIBRARY character name. Never use Over-the-Shoulder (OTS) or Two-Shot or place a listener's back/shoulder in frame when castInFrame has only one character. On a single-character shot (castInFrame length 1, even when speaking to someone), frame a clean single with the speaker's gaze angled slightly off-camera toward the unseen listener outside the frame — never write "at the listener", "into listener's eyes", or "listener at frame edge" on a single-cast shot. NEVER include a character in castInFrame merely because their name is spoken in dialogue, mentioned in a possessive prop name, or addressed off-camera outside the frame; castInFrame must ONLY list characters physically staged on camera.
6. Insert/Extreme Close-Up of a limb: only the specified limb/hand. Insert/Extreme Close-Up of an object with nobody in frame: describe the instrument's settled state, not a limb, hand, or face.
7. frozenMoment repeats locked facts from the action: any physical on-screen words/signage in quotes, and what a photograph or prop actually depicts. Do not replace them with a vague label such as "production credits." actionDescription is two to four concrete sentences of the motion, with those same quoted words and depicted subjects. NEVER quote or paste spoken dialogue lines (e.g. 'delivering the line: "..."') into frozenMoment, startFrame, clipAction, or endFrame — spoken dialogue belongs strictly to audio, not visual fields.
8. 15s CLIP PROGRESSION & CLOSED ACTION BUDGET (startFrame, clipAction, endFrame) vs. HERO STILL (frozenMoment):
   - "frozenMoment": The hero Storyboard Still illustrating the shot's most compelling, legible peak visual instant (distinct from startFrame whenever the dramatic payoff happens mid-beat during clipAction; aligned with startFrame on held tableaux or intimate dialogue beats whose opening posture already carries the dramatic peak).
   - "startFrame": The complete, self-contained opening visual state held during 0s–2s just as the 15s clip begins (carrying incoming continuity from the previous shot's endFrame before the primary action/dialogue unfolds; for dialogue beats, explicitly author the pre-speech opening stillness and breath). Write 2 concrete, self-contained visual sentences whenever two or more characters or rich environmental staging appear (1–2 dense concrete sentences for solo close-ups or object inserts) so EVERY visible character's screen-left/right placement, body posture/weight, hand/prop contact, bound wardrobe placement, and lighting pool are explicitly anchored — leave nothing ambiguous for the image or video model to guess. Do not prefix with "At t=0s," or "Start frame:" — write the concrete opening state directly. Use strictly affirmative visual nouns — never use negated target nouns like "without a single electric light", "with zero electrical light", or "with no lights on" (which prime video and image models to render lights at t=0s); instead state what IS visible in positive dark-state terms (e.g., "in total blackout with dark, unlit window glass and cold shadowed streetlamps").
   - "clipAction": CLOSED ACTION BUDGET — direct ONE unhurried primary physical action (or anchored spoken delivery posture) plus subtle environmental life in 2 concrete sentences (Sentence 1: the initiating action; Sentence 2: the developing progression — how subjects, lighting, physics, and environment move and settle). NEVER chain 3+ unrelated actions to fill 15s, and FORBID open-ended improv verbs ("looks around", "interacts with things", "reacts naturally", "gestures expressively", "continues moving") — replace them with concrete micro-choreography (specific gaze target, hand contact, breath, posture shift). Do not prefix sentences with time labels — code adds the timed headers automatically.
   - "endFrame": The complete, self-contained terminal settled visual state during the closing seconds (e.g., 12s–15s, or the post-speech silent reaction hold on dialogue beats) after the clip's action and camera movement decelerate and settle, handing off cleanly into the next shot. NEVER write a bare one-clause delta stub that leaves the rest of the frame unspecified. Write 2 concrete visual sentences whenever two or more characters or rich environmental staging appear (1–2 dense concrete sentences for solo close-ups or inserts) explicitly restating EVERY visible character's settled screen-left/right placement, body weight/posture, hand/prop state, bound wardrobe drape, and lighting pool (for dialogue beats, explicitly describe the speaker's closed-mouth silent reaction stillness). Do not prefix with "End on:" or "At t=15s," — code adds the timed label. Describe ONLY the direct physical result of the motion performed in clipAction. Never describe new board writing, wall inscriptions, or background changes in endFrame unless clipAction explicitly directed the physical action that created them.
9. Do NOT write style, lighting essays, exclusions, F2V, or appearance of library refs — code owns those. Never describe eye colors, hair/facial-hair/beard state, jaw muscles or bone structure changes (e.g., "bunched jaw masseters", "clenched jawline", "hollowed cheeks", "gaunt face", "sunken eyes"), eyebrow/nostril/lip sculpting, eye-obscuring shadows (e.g., "deep shadows masking his eyes"), or celebrity/actor lookalike comparisons in emotion, frozenMoment, startFrame, clipAction, endFrame, or lightingAccent, as attached character identity plates own all facial features, facial hair, and unique non-celebrity likeness.
10. Include audioCue only for a distinct sound the score cannot carry (a slam, a mechanism, a creature, a specific device). Omit audioCue when music should carry the shot, and never use it for generic ambience. For dialogue and narration beats, include voiceDirection (1–2 sentences of vocal delivery direction matching the directed emotion, breath, and physical staging; omit voiceDirection for action beats). Always include cameraMovement (e.g., "slow push-in", "tracking left", "static") and transition (one of CUT, CONTINUE, DISSOLVE, FADE, MATCH_CUT) for the 15s clip. Omit a field to leave it unchanged.
11. ${buildPolicySafePhrasingRules()}
12. SCENE SHOT FLOW & CONTINUITY: When SCENE DIRECTION & SHOT FLOW CONTEXT or INCOMING CONTINUITY FROM PREVIOUS SHOT is provided, honor the full scene script, coverage philosophy, movement turns, and 180-degree camera axis. Maintain consistent screen-left / screen-right character geography, eyeline match, prop placement, and lighting state across consecutive beats — and when directing multiple consecutive beats in one request, choreograph them as a seamless edited sequence (avoid repeating the exact same shot scale back-to-back; vary establish geography → medium/OTS interaction → close-up or insert on emotional/action turns). When a beat is marked with Role: establishing (typically Beat 0 opening a new location), preserve its wide/establishing shotType ("Wide Establishing Shot" or "Establishing Shot") to orient the viewer spatially unless USER NOTES or VISUAL / TALENT OVERLAY explicitly ask for a different shot scale.
13. SCORE-AWARE CINEMATOGRAPHY: When a beat includes SCORE / MUSIC CUE metadata, choreograph cameraMovement, shot scale, breath, and silent reaction holds to match the score's emotional curve (e.g., slow creeping push-in during a rising swell or tension bed; stark locked-off stillness or tight close-up when the cue ends on a HARD SILENCE DROP; omit competing non-essential audioCue when the score leads).

Output JSON only:
{
  "beats": [
    {
      "beatIndex": 0,
      "beatId": "bt_…",
      "actionFraming": "shot + spatial hero still of this shot's decisive peak instant (proper names, not person tokens)",
      "shotType": "Two-Shot",
      "cameraAngle": "low angle",
      "actionDescription": "two to four sentences naming the motion, what each object depicts, and on-screen words in quotes",
      "frozenMoment": "one crisp 1/500s decisive peak instant that engagingly illustrates the shot's defining action and repeats quoted words and depicted subjects",
      "startFrame": "1–2 concrete self-contained visual sentences anchoring t=0s opening state for EVERY visible character (screen-left/right geography, posture/weight, hands/props, wardrobe placement, lighting pool) carrying incoming continuity from the previous shot",
      "clipAction": "2 concrete sentences of 2s–12s temporal motion progression from startFrame through escalation",
      "endFrame": "1–2 concrete self-contained visual sentences anchoring the t=15s settled state for EVERY visible character (screen-left/right geography, settled hands/props, posture/weight, wardrobe placement, lighting pool) after clipAction completes, handing off cleanly to the next shot",
      "blocking": "body positions, screen-left/right geography, weight, contact — omit for empty-cast object inserts unless it names a settled instrument pose",
      "gaze": "who looks at whom or which off-camera direction — omit when castInFrame is empty",
      "emotion": "Named: acting mood, breath, and posture cue (no eye colors or jaw/facial anatomy); Other: distinct cue — or atmospheric tension & pacing arc for 15s clips",
      "propInteraction": "which hand or surface holds which named prop — omit hands when nobody is in frame",
      "castInFrame": ["Exact Character Name", "Second Character Name"],
      "keyProps": ["Exact Prop Name"],
      "cameraMovement": "slow push-in",
      "audioCue": "timer chirps twice",
      "voiceDirection": "1-2 sentences of vocal delivery matching the directed emotion and staging (dialogue and narration beats only)",
      "transition": "CUT",
      "suggestedNotes": "bullet-like director notes a human can paste into Direction"
    }
  ]
}`
}

export function buildStillDirectorUserPrompt(request: DirectBeatStillRequest): string {
  const parts: string[] = []
  if (request.mode === 'suggest') {
    parts.push(
      'Analyze each beat still and 15s clip direction and write suggestedNotes a director can paste into Direction. Also fill the structured fields as the rewrite you would make.'
    )
  } else if (request.mode === 'rewrite') {
    parts.push(
      'Rewrite each beat so the Hero Still (frozenMoment) vividly illustrates the shot\'s decisive peak dramatic instant in alignment with the scene script, AND the 15s Clip direction (startFrame → clipAction → endFrame, emotion, cameraMovement, blocking) flows seamlessly from the previous shot. Honor USER NOTES and overlays; they override conflicting framing but not the story beat or library labels.'
    )
  } else {
    parts.push(
      'Optimize each beat so the Hero Still (frozenMoment) engagingly illustrates the shot\'s peak dramatic moment in tight alignment with the scene script, AND the 15s Clip progression (startFrame at t=0s carrying incoming continuity, clipAction across 2s–12s, emotion/pacing arc, and endFrame at 12s–15s) cuts smoothly with adjacent scene shots. Keep the story beat. Thicken spatial blocking, screen-left/right geography, gaze, prop interaction, cameraMovement, and distinct reference-safe character acting.'
    )
  }
  if (request.policyCompliance) {
    parts.push(
      'SAFETY COMPLIANCE (authoritative): Rewrite so Google Gemini Image RAI will accept the still. Follow these rules. Keep the story beat. Keep EXACT library character and prop names — never substitute "stage prop" for a named prop.'
    )
    parts.push(buildPolicySafePhrasingRules())
  }
  if (request.physicalRealism) {
    parts.push(buildPhysicalRealismAuthoringRules())
  }
  const filmingStyleBlock = buildFilmingStyleStillDirectorBlock(request.filmingStyle)
  if (filmingStyleBlock) {
    parts.push(filmingStyleBlock)
  }
  parts.push('')

  const catalog = formatBeatPlannerReferenceCatalog(request.catalog)
  if (catalog) {
    parts.push(catalog)
    parts.push('')
  }

  const hasBoundContinuity = request.beats.some((entry) => Boolean(entry.boundContinuity))
  if (request.allowUnboundReferences) {
    parts.push('CONTINUITY MODE — UNBOUND OPTIMIZATION (INTENTIONAL):')
    parts.push(
      'You may optimize castInFrame, keyProps, character wardrobe/appearance staging, and location set-state beyond the shot\'s currently connected references when the story beat or USER NOTES call for it. Use exact REFERENCE LIBRARY labels whenever referencing library cast, locations, or props.'
    )
    parts.push('')
  } else if (hasBoundContinuity) {
    parts.push('CONTINUITY MODE — ALIGN WITH EXISTING REFERENCES (DEFAULT):')
    parts.push(
      'Keep each shot aligned with its BOUND CONTINUITY REFERENCES below. ' +
        'Only stage characters from the beat\'s bound cast (pruning any character who is off-camera in this specific shot; do not add unbound characters unless USER NOTES explicitly ask for them). ' +
        'Keep character attire and physical appearance aligned with the bound wardrobe description — do not invent new garments, costume changes, or facial injuries/wounds. ' +
        'Stage the environment to match the bound location and active set version — do not invent lasting set destruction or blackout states that contradict the bound location. ' +
        'Only include props from the beat\'s bound props in keyProps (do not attach extra props from the global catalog unless USER NOTES explicitly ask for them).'
    )
    parts.push('')
  }

  if (request.overlay) {
    const overlayLines = [
      trimOrUndef(request.overlay.shotType) && `Shot: ${request.overlay.shotType}`,
      trimOrUndef(request.overlay.cameraAngle) && `Camera angle: ${request.overlay.cameraAngle}`,
      trimOrUndef(request.overlay.lighting) && `Lighting: ${request.overlay.lighting}`,
      trimOrUndef(request.overlay.talentBlocking) && `Blocking: ${request.overlay.talentBlocking}`,
      trimOrUndef(request.overlay.emotionalBeat) && `Emotion: ${request.overlay.emotionalBeat}`,
      trimOrUndef(request.overlay.keyProps) && `Key props: ${request.overlay.keyProps}`,
    ].filter(Boolean)
    if (overlayLines.length > 0) {
      parts.push('VISUAL / TALENT OVERLAY (honor these):')
      parts.push(overlayLines.join('\n'))
      parts.push('')
    }
  }

  const notes = request.userDirection?.trim()
  if (notes) {
    parts.push('USER NOTES (authoritative for framing; do not replace the story beat):')
    parts.push(notes)
    parts.push('')
  }

  if (request.sceneContext) {
    const ctx = request.sceneContext
    const ctxLines: string[] = []
    if (ctx.heading) ctxLines.push(`Heading: ${ctx.heading}`)
    if (ctx.location) ctxLines.push(`Location: ${ctx.location}`)
    if (ctx.atmosphere) ctxLines.push(`Atmosphere: ${ctx.atmosphere}`)
    if (ctx.sceneDescription) ctxLines.push(`Scene arc: ${ctx.sceneDescription}`)
    if (ctx.sceneAction) ctxLines.push(`Full scene script action: ${ctx.sceneAction}`)
    if (ctx.sceneDialogueSummary) {
      ctxLines.push(`Scene dialogue script: ${ctx.sceneDialogueSummary}`)
    }
    if (ctx.coveragePhilosophy) ctxLines.push(`Coverage philosophy: ${ctx.coveragePhilosophy}`)
    if (ctx.cameraAngle || ctx.cameraMovement) {
      ctxLines.push(
        `Default camera: ${[ctx.cameraAngle, ctx.cameraMovement].filter(Boolean).join(', ')}`
      )
    }
    if (ctx.lightingSummary) ctxLines.push(`Lighting: ${ctx.lightingSummary}`)
    if (ctx.talentBlocking) ctxLines.push(`Scene blocking arc: ${ctx.talentBlocking}`)
    if (ctx.emotionalBeat) ctxLines.push(`Emotional arc: ${ctx.emotionalBeat}`)
    if (ctx.movements && ctx.movements.length > 0) {
      ctxLines.push('Movements:')
      for (const m of ctx.movements) {
        ctxLines.push(
          `  Movement ${m.index + 1} (beats ${m.beatStart}–${m.beatEnd}): ${m.summary}`
        )
      }
    }
    if (ctx.beatOutline && ctx.beatOutline.length > 1) {
      ctxLines.push('Full scene shot sequence (maintain 180-degree axis, screen-left/right geography, eyeline match, and purposeful shot scale progression across these):')
      for (const item of ctx.beatOutline) {
        const framingBits = [item.shotType, item.cameraAngle].filter(Boolean).join(', ')
        const scale = framingBits ? ` [${framingBits}]` : ''
        const castTag =
          item.castInFrame && item.castInFrame.length > 0
            ? ` (cast: ${item.castInFrame.join(', ')})`
            : ''
        const extras = [
          item.blocking && `blocking: ${item.blocking}`,
          item.gaze && `gaze: ${item.gaze}`,
          item.endFrame && `ends: ${item.endFrame}`,
        ]
          .filter(Boolean)
          .join(' | ')
        ctxLines.push(
          `  Beat ${item.beatIndex} (${item.kind})${scale}${castTag}: ${item.summary}${extras ? ` — ${extras}` : ''}`
        )
      }
    }
    if (ctxLines.length > 0) {
      parts.push('SCENE DIRECTION & SHOT FLOW CONTEXT:')
      parts.push(ctxLines.join('\n'))
      parts.push('')
    }
  }

  parts.push('BEATS:')
  for (const entry of request.beats) {
    const { beat, beatIndex } = entry
    const direction = beat.beatDirection
    parts.push(`--- Beat ${beatIndex} id=${beat.beatId} (${beat.kind}) ---`)
    if (entry.boundContinuity) {
      const bc = entry.boundContinuity
      const bcLines: string[] = []
      if (bc.castNames && bc.castNames.length > 0) {
        bcLines.push(`Bound cast: ${bc.castNames.join(', ')}`)
      }
      if (bc.wardrobes && bc.wardrobes.length > 0) {
        const wText = bc.wardrobes
          .map(
            (w) =>
              `${w.characterName} (${w.wardrobeName}${w.description ? `: ${w.description}` : ''})`
          )
          .join('; ')
        bcLines.push(`Bound wardrobe: ${wText}`)
      }
      if (bc.location) {
        const locLabel = [
          bc.location.name,
          bc.location.versionName && `Set version: ${bc.location.versionName}`,
          bc.location.description,
        ]
          .filter(Boolean)
          .join(' — ')
        bcLines.push(`Bound location: ${locLabel}`)
      }
      if (bc.propNames) {
        bcLines.push(
          `Bound props: ${bc.propNames.length > 0 ? bc.propNames.join(', ') : '(none)'}`
        )
      }
      if (bcLines.length > 0) {
        parts.push('BOUND CONTINUITY REFERENCES:')
        for (const line of bcLines) parts.push(`  ${line}`)
      }
    }
    if (beat.beatRole?.trim()) {
      parts.push(`Role: ${beat.beatRole.trim()}`)
    }
    if (entry.musicCue?.intent) {
      const cueMeta = [
        `intent="${entry.musicCue.intent}"`,
        entry.musicCue.motif ? `motif="${entry.musicCue.motif}"` : '',
        entry.musicCue.entry ? `entry=${entry.musicCue.entry}` : '',
        entry.musicCue.exit ? `exit=${entry.musicCue.exit}` : '',
        entry.musicCue.isCueStart ? 'CUE START' : '',
        entry.musicCue.isSilenceDrop ? 'HARD SILENCE DROP AT CUT' : '',
      ]
        .filter(Boolean)
        .join(' | ')
      parts.push(`SCORE / MUSIC CUE (choreograph cameraMovement, breath, and hold to match): ${cueMeta}`)
    }
    if (beat.actionDescription?.trim()) {
      parts.push(`Action: ${beat.actionDescription.trim()}`)
    }
    if (beat.character || beat.line) {
      parts.push(`Spoken: ${[beat.character, beat.line].filter(Boolean).join(' — ')}`)
    }
    if (beat.voiceDirection?.trim()) {
      parts.push(`Current voice direction: ${beat.voiceDirection.trim()}`)
    }
    if (direction) {
      parts.push(`Current direction JSON: ${JSON.stringify({
        shotType: direction.shotType,
        cameraAngle: direction.cameraAngle,
        startFrame: direction.startFrame,
        clipAction: direction.clipAction,
        endFrame: direction.endFrame,
        frozenMoment: direction.frozenMoment,
        blocking: direction.blocking,
        gaze: direction.gaze,
        emotion: direction.emotion,
        propInteraction: direction.propInteraction,
        lightingAccent: direction.lightingAccent,
        cameraMovement: direction.cameraMovement,
        audioCue: direction.audioCue,
        transition: direction.transition,
        castInFrame: direction.castInFrame,
        keyProps: direction.keyProps,
      })}`)
    }
    const composed = composeBeatActionFraming(beat)
    if (composed) parts.push(`Current Action/Framing: ${composed}`)
    if (entry.previousBeatContinuity) {
      const pc = entry.previousBeatContinuity
      const pcBits = [
        pc.shotType && `Shot: ${pc.shotType}`,
        pc.cameraAngle && `Angle: ${pc.cameraAngle}`,
        pc.castInFrame && pc.castInFrame.length > 0 && `Cast: ${pc.castInFrame.join(', ')}`,
        pc.blocking && `Blocking: ${pc.blocking}`,
        pc.gaze && `Gaze: ${pc.gaze}`,
        pc.endFrame && `Ended on: ${pc.endFrame}`,
        pc.keyProps && pc.keyProps.length > 0 && `Props: ${pc.keyProps.join(', ')}`,
      ].filter(Boolean)
      if (pcBits.length > 0) {
        parts.push(
          `INCOMING CONTINUITY FROM PREVIOUS SHOT (Beat ${pc.beatIndex} — preserve 180-degree axis, screen-left/right geography, eyeline, and prop state): ${pcBits.join('; ')}`
        )
      }
    }
    if (entry.previousMoment) parts.push(`Previous beat: ${entry.previousMoment}`)
    if (entry.nextMoment) parts.push(`Next beat: ${entry.nextMoment}`)
    parts.push('')
  }

  return parts.join('\n')
}
