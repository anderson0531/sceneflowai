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

export interface StillDirectorBeatInput {
  beatIndex: number
  beat: SceneBeat
  previousMoment?: string
  nextMoment?: string
  /** Existing continuity references bound to this shot. */
  boundContinuity?: StillDirectorBoundContinuity
}

export interface StillDirectorSceneContext {
  heading?: string
  sceneDescription?: string
  coveragePhilosophy?: string
  cameraAngle?: string
  cameraMovement?: string
  lightingSummary?: string
  location?: string
  atmosphere?: string
  talentBlocking?: string
  emotionalBeat?: string
  movements?: Array<{ index: number; summary: string; beatStart: number; beatEnd: number }>
  beatOutline?: Array<{ beatIndex: number; kind: string; summary: string; shotType?: string }>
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
      ? beats.map((b, idx) => ({
          beatIndex: idx,
          kind: b.kind,
          shotType: b.beatDirection?.shotType,
          summary: (
            b.kind === 'action'
              ? b.actionDescription || b.beatDirection?.frozenMoment || ''
              : `${b.character || 'SPEAKER'}: ${b.line || ''}`
          )
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 140),
        }))
      : undefined

  if (
    !heading &&
    !sceneDescription &&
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
  return `You are a cinematographer and shot director designing unified Still + 10s Clip direction so both the still camera keyframe and the 10-second motion clip render on the first attempt.

The current Action/Framing is often photographically ambiguous or lacks a clear 10s clip progression (startFrame → clipAction → endFrame): same expression on every face, contradictory prop placement, no screen-left/right, missing weight/contact, bodies cropped out of a two-shot, or identical start and end states. Rewrite so a viewer reads the opening keyframe pose AND the full 10s motion progression.

HARD RULES:
1. Do not change the story beat. Do not invent people, props, or locations. Use EXACT labels from the REFERENCE LIBRARY.
2. One frozen instant for frozenMoment / startFrame — a 1/500s exposure at t=0s before the 10s clip action completes. No temporal verbs (walking, turning, slamming) in frozenMoment. Name the settled pose, not the movement that produced it.
3. Spatial: who is screen-left vs screen-right, who is nearer the camera, where each body plants weight, what each hand is doing, where each named prop sits or is held. Skip spatial body rules when castInFrame is empty.
4. Distinct acting & 10s clip emotion: each visible person gets their own acting emotion conveyed through emotional state, posture, breath, and gaze — NEVER invent eye colors (e.g., "amber-hazel eyes", "blue eyes"), jaw/cheek/muscle anatomy (e.g., "tightly bunched jaw masseters", "clenched jawline"), eyebrow/nostril/eyelid geometry (e.g., "flattened eyebrows", "flared nostrils"), or bare-lip/chin contours that override the reference portrait or erase facial hair/beards. Omit emotion and gaze when castInFrame is empty; however, for 10s clips where castInFrame is empty and the shot has an environmental or dramatic arc, populate emotion with the atmospheric mood, tension, and pacing progression of the 10s clip. Never write "Gaze: No characters" or "Gaze: No people".
5. Two-shots and group shots must keep every directed person fully in frame unless the shot type is a close-up or insert. Every person visible anywhere in the frame — including an Over-the-Shoulder foreground shoulder or back-of-head — MUST be listed in castInFrame using their exact REFERENCE LIBRARY character name. Never use Over-the-Shoulder (OTS) or Two-Shot or place a listener's back/shoulder in frame when castInFrame has only one character. On a single-character shot (castInFrame length 1, even when speaking to someone), frame a clean single with the speaker's gaze angled slightly off-camera toward the unseen listener outside the frame — never write "at the listener", "into listener's eyes", or "listener at frame edge" on a single-cast shot. NEVER include a character in castInFrame merely because their name is spoken in dialogue, mentioned in a possessive prop name, or addressed off-camera outside the frame; castInFrame must ONLY list characters physically staged on camera.
6. Insert/Extreme Close-Up of a limb: only the specified limb/hand. Insert/Extreme Close-Up of an object with nobody in frame: describe the instrument's settled state, not a limb, hand, or face.
7. frozenMoment repeats locked facts from the action: any physical on-screen words/signage in quotes, and what a photograph or prop actually depicts. Do not replace them with a vague label such as "production credits." actionDescription is two to four concrete sentences of the motion, with those same quoted words and depicted subjects. NEVER quote or paste spoken dialogue lines (e.g. 'delivering the line: "..."') into frozenMoment, startFrame, clipAction, or endFrame — spoken dialogue belongs strictly to audio, not visual fields.
8. 10s CLIP PROGRESSION (startFrame, clipAction, endFrame):
   - "startFrame": The opening visual state held during 0s–2s just as the shot begins (before the 2s–8s action and transition unfold). Do not prefix with "At t=0s," or "Start frame:" — write the concrete opening state directly. Use strictly affirmative visual nouns — never use negated target nouns like "without a single electric light", "with zero electrical light", or "with no lights on" (which prime video and image models to render lights at t=0s); instead state what IS visible in positive dark-state terms (e.g., "in total blackout with dark, unlit window glass and cold shadowed streetlamps"). Keep frozenMoment aligned with this opening keyframe so the Still serves as the 0s–2s start frame.
   - "clipAction": 2 concrete sentences directing the timed motion progression across 2s–8s (Sentence 1: the initiating action; Sentence 2: the developing/escalating progression — how subjects, lighting, physics, and environment move and transform). Do not prefix sentences with "From t=0s to t=10s,", "From two to five seconds,", "From five to eight seconds,", or any time label — code adds the timed headers automatically.
   - "endFrame": The terminal settled visual state during 8s–10s after the clip's action and camera movement complete. Do not prefix with "End on:" or "At t=10s," — code adds the timed label. Describe ONLY the direct physical result of the motion performed in clipAction (where the character's body/hands settle and the immediate physical consequence of their action). Never describe new board writing, wall inscriptions, or background changes in endFrame unless clipAction explicitly directed the physical action that created them.
9. Do NOT write style, lighting essays, exclusions, F2V, or appearance of library refs — code owns those. Never describe eye colors, hair/facial-hair/beard state, jaw muscles or bone structure changes (e.g., "bunched jaw masseters", "clenched jawline", "hollowed cheeks", "gaunt face", "sunken eyes"), eyebrow/nostril/lip sculpting, eye-obscuring shadows (e.g., "deep shadows masking his eyes"), or celebrity/actor lookalike comparisons in emotion, startFrame, clipAction, endFrame, or lightingAccent, as attached character identity plates own all facial features, facial hair, and unique non-celebrity likeness.
10. Include audioCue only for a distinct sound the score cannot carry (a slam, a mechanism, a creature, a specific device). Omit audioCue when music should carry the shot, and never use it for generic ambience. For dialogue and narration beats, include voiceDirection (1–2 sentences of vocal delivery direction matching the directed emotion, breath, and physical staging; omit voiceDirection for action beats). Always include cameraMovement (e.g., "slow push-in", "tracking left", "static") and transition (one of CUT, CONTINUE, DISSOLVE, FADE, MATCH_CUT) for the 10s clip. Omit a field to leave it unchanged.
11. ${buildPolicySafePhrasingRules()}
12. SCENE SHOT FLOW & CONTINUITY: When SCENE DIRECTION & SHOT FLOW CONTEXT is provided, honor the scene's coverage philosophy, movement turns, and 180-degree camera axis. Maintain consistent screen-left / screen-right character geography and eyeline match across consecutive beats, and vary shot scales purposefully across each movement (establish geography → medium/OTS interaction → close-up or insert on emotional turns) so the sequence cuts together smoothly. When a beat is marked with Role: establishing (typically Beat 0 opening a new location), preserve its wide/establishing shotType ("Wide Establishing Shot" or "Establishing Shot") to orient the viewer spatially unless USER NOTES or VISUAL / TALENT OVERLAY explicitly ask for a different shot scale.

Output JSON only:
{
  "beats": [
    {
      "beatIndex": 0,
      "beatId": "bt_…",
      "actionFraming": "shot + spatial still of this instant (proper names, not person tokens)",
      "shotType": "Two-Shot",
      "cameraAngle": "low angle",
      "actionDescription": "two to four sentences naming the motion, what each object depicts, and on-screen words in quotes",
      "startFrame": "t=0s opening visual state before the 10s motion completes (repeats quoted words and depicted subjects)",
      "clipAction": "10s temporal motion progression from t=0s through mid-shot to t=10s",
      "endFrame": "t=10s terminal settled visual state after the motion and camera move complete",
      "frozenMoment": "one settled instant that repeats those quoted words and depicted subjects",
      "blocking": "body positions, weight, contact — omit for empty-cast object inserts unless it names a settled instrument pose",
      "gaze": "who looks at whom — omit when castInFrame is empty",
      "emotion": "Named: acting mood, breath, and posture cue (no eye colors or jaw/facial anatomy); Other: distinct cue — or atmospheric tension & pacing arc for 10s clips",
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
      'Analyze each beat still and 10s clip direction and write suggestedNotes a director can paste into Direction. Also fill the structured fields as the rewrite you would make.'
    )
  } else if (request.mode === 'rewrite') {
    parts.push(
      'Rewrite each beat so both the Still and the 10s Clip direction (startFrame, clipAction, emotion, endFrame, cameraMovement, blocking) are photographically unambiguous. Honor USER NOTES and overlays; they override conflicting framing but not the story beat or library labels.'
    )
  } else {
    parts.push(
      'Optimize each beat for both first-try Still legibility and 10s Clip progression (startFrame at t=0s, clipAction across 0–10s, emotion/pacing arc, and endFrame at t=10s). Keep the story beat. Thicken blocking, gaze, prop placement, cameraMovement, and distinct faces. Focus deeply on this shot\'s specific physical setting, spatial staging, lighting atmosphere, and nuanced character or atmospheric emotion so both the still frame and 10s motion clip prompts land in one take.'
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
      ctxLines.push('Full scene shot sequence (maintain 180-degree axis and shot scale progression across these):')
      for (const item of ctx.beatOutline) {
        const scale = item.shotType ? ` [${item.shotType}]` : ''
        ctxLines.push(`  Beat ${item.beatIndex} (${item.kind})${scale}: ${item.summary}`)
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
    if (entry.previousMoment) parts.push(`Previous beat: ${entry.previousMoment}`)
    if (entry.nextMoment) parts.push(`Next beat: ${entry.nextMoment}`)
    parts.push('')
  }

  return parts.join('\n')
}
