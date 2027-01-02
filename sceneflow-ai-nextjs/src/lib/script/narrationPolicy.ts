/**
 * Narration policy: resolves Blueprint + format intent, builds prompt sections,
 * and enforces narration limits on generated scripts.
 */

import { toCanonicalName } from '@/lib/character/canonical'
import { buildPolicySafePhrasingRules } from '@/lib/generation/policySafePhrasing'
import { buildBeatDirectionKlingLaneFieldRules } from '@/lib/script/klingActionDirectives'
import {
  applyBeatsToScene,
  isNarratorBeat,
} from '@/lib/script/beatMigration'
import { isCinematicBookendScene } from '@/lib/script/cinematicBookends'
import {
  getNarrationGuidelines,
  getSettingsForFormat,
  type NarrationMode,
} from '@/lib/script/scriptGenerationRules'
import {
  NARRATOR_CHARACTER,
  NARRATOR_CHARACTER_ID,
  type SceneBeat,
} from '@/lib/script/segmentTypes'

import { isRealEstateGenreOrText } from '@/lib/content/contentIntent'

const NARRATOR_ROLE_PATTERN =
  /narrator|voiceover|voice-over|v\.?o\.?|listing\s*advisor|listing\s*agent|real\s*estate\s*agent|property\s*host|tour\s*host/i

export type NarrationPolicy = {
  mode: NarrationMode
  /** True when format or Blueprint explicitly calls for voiceover. */
  allowNarration: boolean
  /** True when narration beats may appear in main content scenes (not just bookends). */
  allowPerSceneNarration: boolean
  maxNarrationPerScene: number
  allowedPositions: ('opening' | 'closing' | 'act_transition' | 'anywhere')[]
  blueprintHasNarrator: boolean
}

export function treatmentHasNarratorCharacter(
  treatment?: { character_descriptions?: Array<{ name?: string; role?: string }> }
): boolean {
  const chars = treatment?.character_descriptions ?? []
  return chars.some((c) => {
    const role = c.role ?? ''
    const name = c.name ?? ''
    return NARRATOR_ROLE_PATTERN.test(role) || NARRATOR_ROLE_PATTERN.test(name)
  })
}

export function resolveNarrationPolicy(opts: {
  format: string
  treatment?: { character_descriptions?: Array<{ name?: string; role?: string }> }
  contentIntent?: string
}): NarrationPolicy {
  const isRealEstate =
    opts.contentIntent === 'real_estate' || isRealEstateGenreOrText(opts.format)
  const settings = getSettingsForFormat(isRealEstate ? 'real_estate_tour' : opts.format)
  const mode: NarrationMode = isRealEstate ? 'narrative-driven' : settings.narrationMode
  const guidelines = getNarrationGuidelines(mode)
  const blueprintHasNarrator = treatmentHasNarratorCharacter(opts.treatment) || isRealEstate

  const allowNarration = mode !== 'minimal' || blueprintHasNarrator
  const allowPerSceneNarration =
    mode === 'narrative-driven' ||
    mode === 'moderate' ||
    (mode === 'minimal' && blueprintHasNarrator)

  return {
    mode,
    allowNarration,
    allowPerSceneNarration,
    maxNarrationPerScene: guidelines.maxNarrationPerScene,
    allowedPositions: guidelines.allowedPositions,
    blueprintHasNarrator,
  }
}

function isTitleBookend(scene: Record<string, unknown>): boolean {
  if (scene.cinematicType === 'title') return true
  const heading = String(scene.heading ?? '').toLowerCase()
  return (
    heading.includes('title sequence') ||
    heading.includes('title card') ||
    heading.includes('opening title')
  )
}

/** Whether a scene may retain any narration / NARRATOR content under the policy. */
export function sceneAllowsNarration(
  scene: Record<string, unknown>,
  sceneIndex: number,
  totalScenes: number,
  policy: NarrationPolicy
): boolean {
  if (policy.allowPerSceneNarration) return true

  if (policy.allowedPositions.includes('anywhere')) return true

  if (isTitleBookend(scene)) {
    return policy.allowedPositions.includes('opening')
  }

  if (isCinematicBookendScene(scene) && scene.cinematicType === 'outro') {
    return policy.allowedPositions.includes('closing')
  }

  if (sceneIndex === 0 && policy.allowedPositions.includes('opening')) return true
  if (sceneIndex === totalScenes - 1 && policy.allowedPositions.includes('closing')) {
    return true
  }

  return false
}

export function isNarratorDialogueEntry(entry: Record<string, unknown>): boolean {
  if (entry.kind === 'narration') return true
  if (entry.characterId === NARRATOR_CHARACTER_ID) return true
  if (
    typeof entry.character === 'string' &&
    toCanonicalName(entry.character) === toCanonicalName(NARRATOR_CHARACTER)
  ) {
    return true
  }
  if (typeof entry.character === 'string' && NARRATOR_ROLE_PATTERN.test(entry.character)) {
    return true
  }
  return false
}

function stripNarrationFromScene(scene: Record<string, unknown>): Record<string, unknown> {
  const filteredDialogue = Array.isArray(scene.dialogue)
    ? (scene.dialogue as Array<Record<string, unknown>>).filter((d) => !isNarratorDialogueEntry(d))
    : []

  if (Array.isArray(scene.beats) && scene.beats.length > 0) {
    const filteredBeats = (scene.beats as SceneBeat[]).filter((b) => !isNarratorBeat(b))
    const base = { ...scene, dialogue: filteredDialogue, narration: '' }
    return applyBeatsToScene(base, filteredBeats)
  }

  return {
    ...scene,
    narration: '',
    dialogue: filteredDialogue,
  }
}

/** Post-generation safety net: remove narration from scenes the policy disallows. */
export function enforceNarrationPolicyOnScenes(
  scenes: Record<string, unknown>[],
  policy: NarrationPolicy
): Record<string, unknown>[] {
  const total = scenes.length
  return scenes.map((scene, index) => {
    if (sceneAllowsNarration(scene, index, total, policy)) {
      return scene
    }
    return stripNarrationFromScene(scene)
  })
}

export function buildNarrationPromptSection(policy: NarrationPolicy): string {
  if (policy.mode === 'narrative-driven') {
    return `
NARRATION REQUIREMENTS (NARRATIVE-DRIVEN):
• Narration is a core storytelling device for this format
• Include "narration" beats and/or scene.narration where they add context visuals cannot convey
• Use character "NARRATOR" for narration beats
• Balance narration with action beats — intervening action only when it adds NEW visual information, never to pad runtime`
  }

  if (policy.mode === 'moderate') {
    return `
NARRATION REQUIREMENTS (MODERATE):
• Use narration sparingly — max ONE narration block per scene
• Prefer at opening, act transitions, and closing
• Include "narration" field or narration beats only when they add information action cannot show
• Convert internal monologue into action/reaction shots when possible`
  }

  if (policy.blueprintHasNarrator) {
    return `
NARRATION REQUIREMENTS (BLUEPRINT NARRATOR):
• A Narrator character is defined in the Blueprint — use NARRATOR dialogue/narration beats only when that character would speak
• Do NOT add omniscient voiceover to every scene — reserve narration for moments the Blueprint implies
• Middle scenes should still prioritize visual storytelling and character dialogue`
  }

  return `
NARRATION REQUIREMENTS (VISUAL / MINIMAL — CRITICAL):
• Do NOT add voiceover or narration to main content scenes
• scene.narration MUST be "" (empty string) for all scenes except optional title-sequence hook
• Do NOT include kind: "narration" beats in main content scenes
• Do NOT use character "NARRATOR" in dialogue for middle scenes
• Show the story through action lines and character dialogue — the audience must SEE, not be TOLD
• Optional: ONE brief narration beat in the title sequence (scene 1) only — never in bookend credits`
}

export function buildNarrationSchemaExample(
  policy: NarrationPolicy,
  opts?: { compact?: boolean }
): string {
  if (!policy.allowPerSceneNarration) {
    return `        /* NO narration beats in main content scenes — action and dialogue only */`
  }
  if (opts?.compact) {
    return `        {
          "kind": "narration",
          "character": "NARRATOR",
          "line": "[calm, measured] Voiceover when appropriate...",
          "voiceDirection": "Calm, measured documentary delivery. Even pace; let the image sit under the line.",
          "beatDirection": {"shotType": "Wide", "frozenMoment": "Landscape hold under narration; no speaker on-screen.", "transition": "CUT"}
        },`
  }
  return `        {
          "kind": "narration",
          "character": "NARRATOR",
          "line": "[calm, measured] Voiceover when appropriate...",
          "voiceDirection": "Calm, measured documentary delivery. Even pace; let the image sit under the line.",
          "beatDirection": {"shotType": "Wide", "cameraMovement": "slow drift", "blocking": "on-screen subject continues silent action; NARRATOR off-screen", "frozenMoment": "Landscape hold under narration; no speaker on-screen.", "transition": "CUT"}
        },`
}

export function buildBeatTimelineNarrationRules(
  policy: NarrationPolicy,
  opts?: { compact?: boolean }
): string {
  const antiClone =
    '• Action beats between spoken lines must add NEW visuals (insert, cutaway, geography, non-speaker reaction) — never clone the speaker\'s blocking already covered by adjacent dialogue\n• Action beats: "actionDescription" is two to four concrete sentences of what happens. Name what each visible object actually depicts, and put any on-screen words in quotes (for example \'A SceneFlow Studios Production\'). Do not leave a title, sign, or photograph as a vague label.'
  const directionLine = opts?.compact
    ? '• Every beat MUST also include a compact "beatDirection" object — shotType, frozenMoment, transition ONLY (see BEAT DIRECTION rules below)'
    : '• Every beat MUST also include a "beatDirection" object (see BEAT DIRECTION rules below)'

  if (policy.mode === 'narrative-driven') {
    return `• Each scene MUST include an ordered "beats" array mixing kind: "dialogue", "action", "narration"
• "narration" beats use character "NARRATOR" with spoken line
${
  opts?.compact
    ? directionLine
    : '• Every beat MUST also include a "beatDirection" object (see BEAT DIRECTION rules below) — narration beats supply shotType + blocking + emotion + gaze at minimum'
}
${antiClone}`
  }

  if (policy.allowPerSceneNarration) {
    return `• Each scene MUST include an ordered "beats" array mixing kind: "dialogue", "action", and optional "narration"
• Use "narration" beats sparingly (max one per scene)
${directionLine}
${antiClone}`
  }

  return `• Each scene MUST include an ordered "beats" array with kind: "dialogue" and "action" ONLY
• Do NOT include kind: "narration" beats in main content scenes
• Optional single narration beat in title sequence (cinematicType: "title") only
${directionLine}
${antiClone}`
}

/**
 * Rules the LLM must follow when populating `beatDirection` on every beat.
 *
 * The block is worded to give downstream prompt builders structured fields
 * they can consume verbatim, avoiding prose reinterpretation of
 * actionDescription/line. Fields are optional but the model is REQUIRED to
 * emit the object with as many fields as apply to the beat.
 */
export function buildBeatDirectionPromptBlock(opts?: {
  compact?: boolean
  includeProps?: boolean
}): string {
  if (opts?.compact) return buildCompactBeatDirectionPromptBlock(Boolean(opts.includeProps))
  return `BEAT DIRECTION (STRUCTURED, PER BEAT — MANDATORY OBJECT ON EVERY BEAT):
Every beat MUST include a "beatDirection" object. This is the authoritative, per-beat cinematographer/director block downstream prompt builders read. Do not encode it in prose — put each aspect in the correct field. Absent fields fall back to scene-level direction, so only populate fields you would actually direct.

Field definitions:
• "shotType": named shot for this beat (e.g., "Wide Establishing Shot", "Establishing Shot", "Wide Shot", "Medium Wide", "Medium Close-Up", "Close-Up", "Extreme Close-Up", "Insert Shot", "Over-the-Shoulder", "Two-Shot"). When a scene opens in a new location or shifts INT/EXT or time of day, Beat 0 MUST be an action beat with "beatRole": "establishing" and "shotType": "Wide Establishing Shot" (or "Establishing Shot") to orient the viewer spatially before cutting into tighter coverage.
• "cameraAngle": angle for this beat (e.g., "eye-level", "low angle", "high angle", "Dutch angle", "worm's eye"). Only include when it deviates from the scene default.
• "cameraMovement": motion for this beat (e.g., "static", "handheld push-in", "slow Steadicam creep", "whip pan", "rack focus"). Use "static" for a locked-off still.
• "castInFrame": array of the character names visible on camera in THIS beat, exactly as spelled in the scene's character list. REQUIRED on every beat, and it is the only thing that decides who appears — nothing else is read for it. Use [] for a frame with no people in it (an insert of a gauge, a prop, an empty room). Do not list a character who is only spoken about, only heard, or merely present in the scene. NARRATOR is off-screen and never goes here.
• "blocking": one clause for the settled pose of EVERY name in castInFrame — weight, contact surface, hands, shoulders (e.g., "Piper braces her forearm against Gideon's chest, journal raised, her feet planted; Gideon leans toward the core, weight on his front foot"). Do not leave a listed person without a body. Not empty stillness ("stands perfectly still") unless the beat is a true hold, and then name where the tension lives. One position per body. No paraphrasing of dialogue.
• "emotion": visible face and body tells for EACH person in castInFrame, not a two-word mood on a primary subject (e.g., "Piper: sudden tension, jaw set, eyes widened; Gideon: quiet dread, eyes held, mouth closed"). Match the scene's talent arc but be beat-specific. Never put emotion in exclusions or negative-prompt text.
• "gaze": who looks, and at what, labeled when two or more people are in frame (e.g., "Piper toward the glowing core", "Gideon into Piper's eyes"). REQUIRED whenever castInFrame is non-empty.
• "keyProps": array of prop labels — SUBSET of the scene's Key Props — that are visible and relevant in THIS beat. Omit props not in this beat. Use the exact prop labels from the scene's Key Props list. Do not list built-in architectural hardware (door/hatch/vault/lockdown/valve wheels, bolted valves) — those belong in the location establishing shot / scene.location.
• "propInteraction": how a character physically handles a listed prop this beat (e.g., "Piper grips the journal with both hands and holds it against Gideon's sternum"). Names must match keyProps entries.
• "lightingAccent": per-beat lighting deviation from the scene's overall lighting (e.g., "teal accent from the core underlighting Gideon's face"). Omit when scene lighting is unchanged.
• "frozenMoment": ONE settled instant — pose plus what is readable on the face/body of EACH person in castInFrame (e.g., "Piper stops Gideon mid-lean, journal pressed to his sternum, her jaw set, his eyes wide."). Repeat locked facts from the action: quoted on-screen words and what a photograph or prop actually shows (e.g., "A lit match lies on a sepia photograph of the 1893 Chicago World's Fair Ferris Wheel, under the title 'A SceneFlow Studios Production'."). Do not replace those facts with a vague label such as "production credits." Do not write "standing motionless" without the face and body that make the hold readable.
• "audioCue": per-beat diegetic sound (e.g., "glitching proximity timer chirps twice", "a metal door slams"). Include it only when the shot needs a sound effect the score cannot carry. Omit it for generic ambience and for shots that music should carry.
• "transition": how this beat cuts into the NEXT beat. One of: "CUT", "CONTINUE", "DISSOLVE", "FADE", "MATCH_CUT". Default is "CUT".
${buildBeatDirectionKlingLaneFieldRules()}

Beat-kind requirements:
• action beats: populate castInFrame, shotType, cameraAngle (if not default), cameraMovement, blocking, gaze, keyProps, propInteraction, lightingAccent (if applicable), frozenMoment, audioCue (if applicable), transition.
• dialogue beats: populate at least castInFrame, shotType, blocking, emotion, gaze, transition. keyProps + propInteraction when the speaker handles a prop. frozenMoment is the still of the speaker mid-line.
• narration beats: populate castInFrame, shotType, cameraMovement, blocking (of on-screen subject, if any), gaze, lightingAccent, frozenMoment, audioCue, transition. NARRATOR is off-screen — do not name NARRATOR in blocking or castInFrame.

Rules:
• Do NOT invent prop names. keyProps MUST be a subset of scene "Key Props" — never a character name and never a possessive. Do not list built-in architectural hardware (door/hatch/vault/lockdown/valve wheels); put those in the location description.
• castInFrame, blocking, gaze and frozenMoment must agree: do not describe a person in blocking, gaze or frozenMoment when castInFrame is []. When a shot is a Two-Shot or Over-the-Shoulder (OTS), BOTH characters must be listed in castInFrame. When castInFrame has only ONE character (a clean single), direct their gaze slightly off-camera rather than naming an unreferenced listener in frame.
• Do NOT restate the scene direction verbatim — refine it for THIS beat.
• Do NOT put dialogue content in beatDirection fields.
• frozenMoment is a photograph, not a video: no temporal verbs ("pulses", "walks toward"). Describe the instant.
• Keep camera labels short: shotType is 1–4 words; gaze, propInteraction, audioCue, lightingAccent are one clause each; blocking is one clause that still names weight/hands/shoulders for every visible person; emotion names visible tells per visible person. frozenMoment is one settled instant that includes pose, face/body for the whole cast, and any quoted on-screen words or depicted subjects from the action.

${buildPolicySafePhrasingRules()}
(Note: The settled-aftermath restriction applies to standard Google Omni beats. Beats explicitly tagged productionLane="kling_action" or "kling_creative" execute on Direct Kling 4.5 and may describe kinetic impact and combat directly.)`
}

/**
 * Reduced beatDirection contract for longform generation. Each beat here costs
 * output tokens that would otherwise buy scenes, and the omitted fields are
 * backfilled per scene by the direction pass and `migrateProjectBeatDirection`.
 *
 * `includeProps` adds catalog prop linkage, which only earns its tokens when the
 * project actually has a reference library to link against.
 */
function buildCompactBeatDirectionPromptBlock(includeProps: boolean): string {
  const propFields = includeProps
    ? `
• "keyProps": array of prop labels — SUBSET of the scene's Key Props — visible in THIS beat. Use the exact labels from the scene's Key Props list, never a character name. Omit when no listed prop appears. Do not list door/hatch/vault/lockdown/valve wheels or other built-in architectural hardware.
• "propAssetIds": catalog asset ids for the keyProps entries that match the reference catalog. Omit when there is no match.`
    : ''
  const excluded = includeProps
    ? 'cameraAngle, cameraMovement, blocking, emotion, gaze, propInteraction, lightingAccent, or audioCue'
    : 'cameraAngle, cameraMovement, blocking, emotion, gaze, keyProps, propInteraction, lightingAccent, or audioCue'

  return `BEAT DIRECTION (COMPACT — MANDATORY OBJECT ON EVERY BEAT):
Every beat MUST include a "beatDirection" object with the fields below and NO others. Richer direction is added by a later pass — extra fields here cost the scene budget.

• "castInFrame": array of the character names visible on camera in THIS beat, exactly as spelled in the scene's character list. It is the only thing that decides who appears. Use [] for a frame with no people in it. Never list NARRATOR. Every visible person (including an Over-the-Shoulder foreground shoulder/back-of-head) must be listed here; when castInFrame has only one character, frame a clean single with an off-camera eyeline (never name an unreferenced listener in frame).
• "shotType": named shot for this beat, 1–4 words (e.g., "Wide Establishing Shot", "Establishing Shot", "Wide Shot", "Medium Two-Shot", "Over-the-Shoulder", "Medium Close-Up", "Close-Up", "Extreme Close-Up", "Insert Shot"). Whenever a scene enters a new location, switches INT/EXT, or jumps in time, Beat 0 MUST be an action beat with "beatRole": "establishing" and "shotType": "Wide Establishing Shot" to anchor location geography before cutting to medium/OTS interaction or close-up/insert turns; avoid repeating the same shotType on consecutive beats unless holding for a deliberate dramatic beat.
• "frozenMoment": ONE settled instant (e.g., "Piper screen-left halts Gideon mid-lean, journal pressed to his sternum, her jaw set and eyes locked on his."). Noun-first, concrete, one composition — pack screen-left/right placement, body weight/posture, readable facial expression, and eyeline target into this sentence. Repeat quoted on-screen words and what a photograph or prop depicts; do not replace them with a vague label such as "production credits." It is a photograph, not a video: no temporal verbs ("pulses", "walks toward"). Do not write empty stillness ("standing motionless") without the face and body that make the hold readable.
• "transition": how this beat cuts into the NEXT beat. One of: "CUT", "CONTINUE", "DISSOLVE", "FADE", "MATCH_CUT". Default is "CUT".${propFields}
${buildBeatDirectionKlingLaneFieldRules()}

Rules:
• Do NOT put dialogue content in beatDirection fields.
• Do NOT emit ${excluded} on beats — the direction pass supplies them.
• frozenMoment must be visually distinct from the adjacent beats' frozenMoment and maintain 180-degree screen geography.
• ${buildPolicySafePhrasingRules({ compact: true })} (Applies to standard Omni beats; beats explicitly tagged productionLane="kling_action" or "kling_creative" route to Direct Kling 4.5 and may describe kinetic action/combat directly.)`
}

export function buildBeatDirectionSchemaExample(opts?: {
  compact?: boolean
  includeProps?: boolean
}): string {
  if (opts?.compact) {
    const props = opts.includeProps
      ? ', "keyProps": ["Water-damaged leather journal"], "propAssetIds": ["catalog-prop-id-if-known"]'
      : ''
    return `"beatDirection": {"castInFrame": ["Piper Hayes", "Gideon Croft"], "shotType": "Medium Close-Up", "frozenMoment": "Piper halts Gideon mid-lean, journal pressed to his sternum, her jaw set.", "transition": "CUT"${props}}`
  }
  return `"beatDirection": {
          "castInFrame": ["Piper Hayes", "Gideon Croft"],
          "shotType": "Medium Close-Up",
          "cameraAngle": "eye-level",
          "cameraMovement": "static",
          "blocking": "Piper braces forearm across Gideon's chest, journal raised, her feet planted; Gideon leans in, weight on his front foot",
          "emotion": "Piper: desperate grounding, jaw set, eyes locked; Gideon: eyes wide, mouth parted",
          "gaze": "Piper into Gideon's eyes",
          "keyProps": ["Water-damaged leather journal"],
          "propInteraction": "Piper grips the journal one-handed at Gideon's sternum",
          "lightingAccent": "teal accent from the core underlighting Gideon's cheek",
          "frozenMoment": "Piper halts Gideon mid-lean, journal pressed to his sternum, her jaw set, his eyes wide.",
          "audioCue": "glitching proximity timer chirps twice",
          "transition": "CUT"
        }`
}

/** Count narration words once per scene, deduplicating mirrored beat/narration/dialogue text to prevent 3x triple-counting. */
export function countNarrationWordsInScene(scene: Record<string, unknown>): number {
  const normalizeForDedupe = (text: string): string =>
    text
      .toLowerCase()
      .replace(/\[[^\]]+\]/g, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()

  const countedNormalized: string[] = []
  let words = 0

  const addIfUnique = (raw: unknown) => {
    if (typeof raw !== 'string') return
    const trimmed = raw.trim()
    if (!trimmed) return
    const norm = normalizeForDedupe(trimmed)
    if (!norm) return
    // Skip if already counted verbatim or as a substring of an already-counted block
    // (e.g. `applyBeatsToScene` mirrors narration beats into both `scene.narration` and `scene.dialogue`).
    if (
      countedNormalized.some(
        (existing) => existing === norm || existing.includes(norm) || norm.includes(existing)
      )
    ) {
      return
    }
    countedNormalized.push(norm)
    words += trimmed.split(/\s+/).filter((w) => w.length > 0).length
  }

  // 1. Canonical beat-first source (`scene.beats`)
  if (Array.isArray(scene.beats) && scene.beats.length > 0) {
    const beatLines: string[] = []
    for (const beat of scene.beats as SceneBeat[]) {
      if (isNarratorBeat(beat) && typeof beat.line === 'string' && beat.line.trim()) {
        beatLines.push(beat.line.trim())
        addIfUnique(beat.line)
      }
    }
    // Also record the joined beats string so mirrored `scene.narration = beatLines.join(' ')` is recognized as identical
    if (beatLines.length > 1) {
      const joinedNorm = normalizeForDedupe(beatLines.join(' '))
      if (joinedNorm) countedNormalized.push(joinedNorm)
    }
  }

  // 2. Legacy `scene.narration` (only counted if distinct from beat lines)
  addIfUnique(scene.narration)

  // 3. Narrator entries in `scene.dialogue` (only counted if distinct from beat/narration text)
  if (Array.isArray(scene.dialogue)) {
    for (const d of scene.dialogue as Array<Record<string, unknown>>) {
      if (isNarratorDialogueEntry(d)) {
        addIfUnique(d.line ?? d.text)
      }
    }
  }

  return words
}

export function calculateShowVsTellMetrics(
  scenes: Array<Record<string, unknown>>
): { ratio: number; narrationWords: number; actionWords: number; dialogueWords: number } {
  let narrationWords = 0
  let actionWords = 0
  let dialogueWords = 0

  for (const scene of scenes) {
    narrationWords += countNarrationWordsInScene(scene)

    if (scene.action) {
      actionWords += String(scene.action)
        .split(/\s+/)
        .filter((w: string) => w.length > 0).length
    }

    if (Array.isArray(scene.dialogue)) {
      for (const d of scene.dialogue as Array<Record<string, unknown>>) {
        if (isNarratorDialogueEntry(d)) continue
        const line = d.line ?? d.text
        if (typeof line === 'string') {
          dialogueWords += line.split(/\s+/).filter((w: string) => w.length > 0).length
        }
      }
    }
  }

  const totalWords = narrationWords + actionWords + dialogueWords
  const ratio = totalWords > 0 ? (narrationWords / totalWords) * 100 : 0

  return { ratio, narrationWords, actionWords, dialogueWords }
}

export function buildScriptARShowVsTellGuidance(policy: NarrationPolicy): {
  autoScoreCap: number
  autoCapReason: string
  formatContext: string
} {
  if (policy.mode === 'narrative-driven') {
    return {
      autoScoreCap: 100,
      autoCapReason: '',
      formatContext:
        'This is a narrative-driven format (documentary, training/education, video memoir, news, or guided real estate property tour). Voiceover and host narration are expected storytelling tools. Do NOT penalize appropriate narration or recommend removing voiceover unless it is clearly redundant.',
    }
  }

  if (!policy.allowNarration && !policy.blueprintHasNarrator) {
    return {
      autoScoreCap: 100,
      autoCapReason: '',
      formatContext:
        'This is a visual-first fiction/drama script. Narration was NOT requested in the Blueprint. Do NOT recommend adding voiceover. Only recommend removing narration if it is clearly excessive omniscient telling in middle scenes.',
    }
  }

  return {
    autoScoreCap: 100,
    autoCapReason: '',
    formatContext:
      'Narration may be used sparingly per format guidelines. Evaluate show-vs-tell fairly for this content type.',
  }
}

export function applyShowVsTellAutoCap(
  ratio: number,
  policy: NarrationPolicy,
  options?: { exemptFromCap?: boolean }
): { autoScoreCap: number; autoCapReason: string } {
  if (options?.exemptFromCap || policy.mode === 'narrative-driven' || policy.blueprintHasNarrator) {
    return { autoScoreCap: 100, autoCapReason: '' }
  }

  if (ratio > 40) {
    return {
      autoScoreCap: 82,
      autoCapReason: `Narration comprises ${ratio.toFixed(1)}% of content (>40%). Consider reducing narration.`,
    }
  }
  if (ratio > 30) {
    return {
      autoScoreCap: 92,
      autoCapReason: `Narration comprises ${ratio.toFixed(1)}% of content (>30%). Some narration reduction recommended.`,
    }
  }
  if (ratio > 20) {
    return {
      autoScoreCap: 95,
      autoCapReason: `Narration comprises ${ratio.toFixed(1)}% of content (>20%). Minor narration adjustment may help.`,
    }
  }
  return { autoScoreCap: 100, autoCapReason: '' }
}
