/**
 * Music cues: which stretches of a scene play scored, and what for.
 *
 * A scene used to carry one music file looped from its first frame to its
 * last, which cannot follow a scene that swings from dread to violence to
 * revelation — and, because `musicEnabled` defaults to off on every beat,
 * usually played not at all. A cue names a contiguous run of beats, the
 * emotion it is placed to trigger, and the brief its track is generated from,
 * so a scene can hold a few distinct pieces of music with deliberate silence
 * between them.
 *
 * Cues are placed by the script LLM when available (`generatedBy: 'llm'`) and
 * derived from the scene's movements otherwise, so scripts written before cues
 * existed still get scored. A cue that has already been generated is never
 * recomputed: its audio is the scene's, and re-planning would orphan it.
 */

import { adaptPromptForLyria } from '@/lib/audio/lyriaPromptAdapter'
import {
  musicCueMixFields,
  resolveCueTransitionDefaults,
} from '@/lib/audio/loopingAudioSync'
import type { SpottedMusicPhase, SpottedPhaseRole } from '@/lib/audio/scoreBible'
import {
  screeningCueSeconds,
  screeningSceneSeconds,
} from '@/lib/script/screeningBeatHold'
import type {
  MusicCueEntry,
  MusicCueExit,
  SceneBeat,
  SceneMovement,
  SceneMusicCue,
  SceneMusicCueSource,
} from '@/lib/script/segmentTypes'

/**
 * A generated cue covers at most this many beats.
 *
 * A score stretched across a long run gives every beat the same emotion and
 * the same track. Three beats is the longest custom score, so a passage of
 * ten beats becomes several cues. Each cue is still asked for the Screening
 * Room length of the beats it covers.
 */
export const MAX_BEATS_PER_MUSIC_CUE = 3

/**
 * How many movements may carry music.
 *
 * File count is separate. A scored stretch is split into short cues, and a
 * scene that changes music on every movement stops reading as scored.
 */
export const MAX_SCORED_MOVEMENTS = 4

/**
 * Upper bound on cue files per scene.
 *
 * A three-beat split can produce one file per beat, and a scene never holds
 * more beats than MAX_BEATS_PER_SCENE (18).
 */
export const MAX_MUSIC_CUES = 18

/** Descriptions shorter than this are not a music brief. */
const MIN_DESCRIPTION_LENGTH = 8

/** Briefs longer than this are trimmed before reaching Lyria. */
const MAX_DESCRIPTION_LENGTH = 240

/** Intents longer than this are trimmed before reaching a video prompt. */
const MAX_INTENT_LENGTH = 120

const ENTRY_VALUES: MusicCueEntry[] = ['fade', 'hard', 'swell']
const EXIT_VALUES: MusicCueExit[] = ['fade', 'hard', 'tail']
const PHASE_ROLES: SpottedPhaseRole[] = [
  'establish',
  'tension_bed',
  'turn_swell',
  'climax_hit',
  'silence_drop',
  'release_tail',
]

function coercePhases(raw: unknown): SpottedMusicPhase[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined
  const out: SpottedMusicPhase[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const direction = cleanText(row.direction ?? row.description, 140)
    if (!direction) continue
    const roleRaw = typeof row.role === 'string' ? row.role.trim() : ''
    const role: SpottedPhaseRole = (PHASE_ROLES as string[]).includes(roleRaw)
      ? (roleRaw as SpottedPhaseRole)
      : 'tension_bed'
    const beatOffset =
      typeof row.beatOffset === 'number' && Number.isFinite(row.beatOffset)
        ? Math.max(0, Math.round(row.beatOffset))
        : out.length
    const durationShare =
      typeof row.durationShare === 'number' && Number.isFinite(row.durationShare) && row.durationShare > 0
        ? row.durationShare
        : undefined
    out.push({
      beatOffset,
      role,
      direction,
      ...(durationShare ? { durationShare } : {}),
    })
  }
  return out.length > 0 ? out.slice(0, 6) : undefined
}

function coerceEngine(value: unknown): 'lyria' | 'elevenlabs_plan' | undefined {
  return value === 'lyria' || value === 'elevenlabs_plan' ? value : undefined
}

function coercePositiveSec(value: unknown, maxSec = 10): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined
  return Math.min(maxSec, Math.round(value * 100) / 100)
}

/**
 * How a scored moment sounds, keyed by the emotion driving it.
 *
 * `charge` is how strongly the emotion asks to be scored at all: a scene turn
 * into grief or violence carries music, a procedural exchange does not.
 */
interface MusicProfile {
  family: string
  intent: string
  brief: string
  charge: number
  entry: MusicCueEntry
  exit: MusicCueExit
}

const MUSIC_PROFILES: Record<string, MusicProfile> = {
  dread: {
    family: 'dread',
    intent: 'rising dread',
    brief: 'Cinematic orchestral score, ominous mood, low strings and sub-bass drone, slow tempo',
    charge: 3,
    entry: 'fade',
    exit: 'tail',
  },
  violence: {
    family: 'violence',
    intent: 'the turn into violence',
    brief: 'Cinematic orchestral score, aggressive mood, low brass and distorted strings, driving tempo',
    charge: 3,
    entry: 'hard',
    exit: 'hard',
  },
  grief: {
    family: 'grief',
    intent: 'grief settling in',
    brief: 'Cinematic orchestral score, mournful mood, solo piano and sustained cello, slow tempo',
    charge: 3,
    entry: 'fade',
    exit: 'tail',
  },
  revelation: {
    family: 'revelation',
    intent: 'the weight of a revelation landing',
    brief: 'Cinematic orchestral score, awestruck mood, swelling strings and choral pads, building tempo',
    charge: 3,
    entry: 'swell',
    exit: 'tail',
  },
  urgency: {
    family: 'urgency',
    intent: 'urgency tightening',
    brief: 'Cinematic orchestral score, urgent mood, staccato strings and driving percussion, fast tempo',
    charge: 3,
    entry: 'hard',
    exit: 'hard',
  },
  unease: {
    family: 'unease',
    intent: 'unease the audience cannot place',
    brief: 'Ambient electronic score, uneasy mood, ethereal synth pads and muted bells, slow tempo',
    charge: 2,
    entry: 'fade',
    exit: 'fade',
  },
  hope: {
    family: 'hope',
    intent: 'hope breaking through',
    brief: 'Cinematic orchestral score, hopeful mood, warm piano and soft strings, moderate tempo',
    charge: 2,
    entry: 'swell',
    exit: 'fade',
  },
  triumph: {
    family: 'triumph',
    intent: 'triumph earned',
    brief: 'Cinematic orchestral score, triumphant mood, bright brass and rhythmic strings, upbeat tempo',
    charge: 2,
    entry: 'swell',
    exit: 'tail',
  },
  tenderness: {
    family: 'tenderness',
    intent: 'tenderness between the characters',
    brief: 'Cinematic acoustic score, tender mood, felt piano and soft guitar, slow tempo',
    charge: 2,
    entry: 'fade',
    exit: 'fade',
  },
}

/** Emotion words that map a beat or movement onto a music profile. */
const EMOTION_LEXICON: Array<{ pattern: RegExp; family: string }> = [
  { pattern: /\b(dread|terror|fear|afraid|foreboding|menace|menacing|ominous|threat|threatening|stalk)/i, family: 'dread' },
  { pattern: /\b(rage|fury|furious|anger|angry|violent|violence|attack|strike|fight|brutal|savage|slam)/i, family: 'violence' },
  { pattern: /\b(grief|grieving|mourn|sorrow|sorrowful|loss|devastat|heartbreak|weep|tears|despair)/i, family: 'grief' },
  { pattern: /\b(revelation|reveals?|realiz|recognit|awe|astonish|stunned|dawning|epiphan|truth)/i, family: 'revelation' },
  { pattern: /\b(urgen|frantic|panic|race|racing|chase|hurry|desperate|scramble|escape|flee)/i, family: 'urgency' },
  { pattern: /\b(unease|uneasy|suspense|suspicious|wary|tense|tension|anxious|anxiety|disquiet|eerie)/i, family: 'unease' },
  { pattern: /\b(hope|hopeful|relief|relieved|reassur|calm|resolve|resolute|determin)/i, family: 'hope' },
  { pattern: /\b(triumph|victor|elated|joy|joyful|exhilarat|jubilant|celebrat)/i, family: 'triumph' },
  { pattern: /\b(tender|affection|intimate|warmth|gentle|loving|compassion|comfort)/i, family: 'tenderness' },
]

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return ''
  const trimmed = value.replace(/\s+/g, ' ').trim()
  if (!trimmed) return ''
  return trimmed.length > maxLength
    ? `${trimmed.slice(0, maxLength - 1).trimEnd()}…`
    : trimmed
}

/**
 * Cue ids are a function of the range so a re-run of the same plan produces
 * the same ids — generated audio stays attached to its cue across migrations.
 */
export function buildMusicCueId(beatStart: number, beatEnd: number): string {
  return `cue-${beatStart}-${beatEnd}`
}

function coerceEntry(value: unknown): MusicCueEntry | undefined {
  return typeof value === 'string' && (ENTRY_VALUES as string[]).includes(value)
    ? (value as MusicCueEntry)
    : undefined
}

function coerceExit(value: unknown): MusicCueExit | undefined {
  return typeof value === 'string' && (EXIT_VALUES as string[]).includes(value)
    ? (value as MusicCueExit)
    : undefined
}

/**
 * Contiguous windows of at most three beats.
 *
 * Each cue is asked for the Screening Room length of the beats it covers;
 * splitting again by seconds would undo the three-beat score.
 */
function clipWindows(
  beatStart: number,
  beatEnd: number
): Array<{ start: number; end: number }> {
  const windows: Array<{ start: number; end: number }> = []
  let cursor = beatStart
  while (cursor <= beatEnd) {
    const end = Math.min(beatEnd, cursor + MAX_BEATS_PER_MUSIC_CUE - 1)
    windows.push({ start: cursor, end })
    cursor = end + 1
  }
  return windows
}

function scoreEmotion(text: string): { profile: MusicProfile | undefined; hits: number } {
  const hits = new Map<string, number>()
  for (const { pattern, family } of EMOTION_LEXICON) {
    const matches = text.match(new RegExp(pattern.source, 'gi'))
    if (matches) hits.set(family, (hits.get(family) ?? 0) + matches.length)
  }

  let family: string | undefined
  let best = 0
  // Ties resolve toward the lexicon's own order, which runs strongest first.
  for (const { family: candidate } of EMOTION_LEXICON) {
    const count = hits.get(candidate) ?? 0
    if (count > best) {
      best = count
      family = candidate
    }
  }

  return {
    profile: family ? MUSIC_PROFILES[family] : undefined,
    hits: best,
  }
}

function emotionTextForBeats(beats: SceneBeat[], start: number, end: number): string {
  const parts: string[] = []
  for (let index = start; index <= end; index++) {
    const beat = beats[index]
    if (!beat) continue
    if (beat.beatDirection?.emotion) parts.push(beat.beatDirection.emotion)
    if (beat.voiceDirection) parts.push(beat.voiceDirection)
    if (beat.actionDescription) parts.push(beat.actionDescription)
  }
  return parts.filter(Boolean).join(' ')
}

/**
 * Break one planned cue into Clip-sized scores.
 *
 * Derived windows re-read the beats they cover. When that emotion differs
 * from the stretch they were cut from, the window takes that profile. The
 * other windows keep the parent brief, with the entrance on the first and
 * the exit on the last so the pieces hand off.
 */
function splitCueForClip(
  cue: SceneMusicCue,
  beats: SceneBeat[],
  parentFamily?: string
): SceneMusicCue[] {
  const windows = clipWindows(cue.beatStart, cue.beatEnd)
  return windows.map((window, index) => {
    const local =
      cue.generatedBy === 'derived'
        ? scoreEmotion(emotionTextForBeats(beats, window.start, window.end)).profile
        : undefined
    const diverges = local && parentFamily && local.family !== parentFamily ? local : undefined
    const isFirst = index === 0
    const isLast = index === windows.length - 1
    const entry = diverges ? diverges.entry : windows.length > 1 && !isFirst ? 'fade' : cue.entry
    const exit = diverges ? diverges.exit : windows.length > 1 && !isLast ? 'fade' : cue.exit
    return {
      cueId: buildMusicCueId(window.start, window.end),
      beatStart: window.start,
      beatEnd: window.end,
      description: diverges ? adaptPromptForLyria(diverges.brief) : cue.description,
      intent: diverges ? diverges.intent : cue.intent,
      ...(entry ? { entry } : {}),
      ...(exit ? { exit } : {}),
      ...(cue.motif ? { motif: cue.motif } : {}),
      ...(windows.length === 1 && cue.phases?.length ? { phases: cue.phases } : {}),
      ...(cue.engine ? { engine: cue.engine } : {}),
      ...(isFirst && cue.preLapSec ? { preLapSec: cue.preLapSec } : {}),
      ...(isLast && cue.tailOverhangSec ? { tailOverhangSec: cue.tailOverhangSec } : {}),
      ...(cue.generatedBy ? { generatedBy: cue.generatedBy } : {}),
    }
  })
}

function capCueCount(cues: SceneMusicCue[]): SceneMusicCue[] {
  return cues.slice(0, MAX_MUSIC_CUES)
}

/**
 * Drop cues that fall outside the beat list, overlap an earlier cue, or run
 * backwards. Overlapping cues would stack two tracks over the same beats.
 */
function sanitizeRanges(cues: SceneMusicCue[], beatCount: number): SceneMusicCue[] {
  const ordered = [...cues].sort((a, b) => a.beatStart - b.beatStart)
  const kept: SceneMusicCue[] = []
  let lastEnd = -1

  for (const cue of ordered) {
    const beatStart = Math.max(0, Math.min(beatCount - 1, Math.round(cue.beatStart)))
    const beatEnd = Math.max(beatStart, Math.min(beatCount - 1, Math.round(cue.beatEnd)))
    if (beatStart <= lastEnd) continue
    kept.push({ ...cue, beatStart, beatEnd, cueId: buildMusicCueId(beatStart, beatEnd) })
    lastEnd = beatEnd
  }

  return kept
}

/**
 * Normalize the script LLM's `musicCues` array against the scene's beats.
 *
 * Beat numbers arrive 0-based from the schema, but a model that slips into
 * 1-based numbering would otherwise shift every cue by one beat, so a plan
 * whose last cue runs exactly one past the final beat is read as 1-based.
 */
export function planSceneMusicCues(
  raw: unknown,
  beats: SceneBeat[],
  source: SceneMusicCueSource = 'llm'
): SceneMusicCue[] {
  if (!Array.isArray(raw) || beats.length === 0) return []

  const parsed: Array<{ beatStart: number; beatEnd: number; cue: SceneMusicCue }> = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const raw = cleanText(row.description ?? row.music ?? row.brief, MAX_DESCRIPTION_LENGTH)
    if (raw.length < MIN_DESCRIPTION_LENGTH) continue
    // Adapted here rather than at the call site so every entry point — script
    // generation, scene revision, manual edits — reaches Lyria with a brief it
    // will not reject as recitation.
    const description = adaptPromptForLyria(raw)

    const beatStart = Number(row.beatStart)
    const beatEnd = Number(row.beatEnd ?? row.beatStart)
    if (!Number.isFinite(beatStart) || !Number.isFinite(beatEnd)) continue
    if (beatEnd < beatStart) continue

    const motif = cleanText(row.motif, 80)
    const phases = coercePhases(row.phases)
    const engine = coerceEngine(row.engine)
    const preLapSec = coercePositiveSec(row.preLapSec, 5)
    const tailOverhangSec = coercePositiveSec(row.tailOverhangSec, 6)

    parsed.push({
      beatStart,
      beatEnd,
      cue: {
        cueId: buildMusicCueId(beatStart, beatEnd),
        beatStart,
        beatEnd,
        description,
        intent: cleanText(row.intent ?? row.emotion ?? row.purpose, MAX_INTENT_LENGTH),
        ...(coerceEntry(row.entry) ? { entry: coerceEntry(row.entry) } : {}),
        ...(coerceExit(row.exit) ? { exit: coerceExit(row.exit) } : {}),
        ...(motif ? { motif } : {}),
        ...(phases ? { phases } : {}),
        ...(engine ? { engine } : {}),
        ...(preLapSec ? { preLapSec } : {}),
        ...(tailOverhangSec ? { tailOverhangSec } : {}),
        generatedBy: source,
      },
    })
  }

  if (parsed.length === 0) return []

  const oneBased =
    parsed.every((entry) => entry.beatStart >= 1) &&
    parsed.some((entry) => entry.beatEnd === beats.length)
  const shift = oneBased ? 1 : 0

  return capCueCount(
    sanitizeRanges(
      parsed.map((entry) => ({
        ...entry.cue,
        beatStart: entry.beatStart - shift,
        beatEnd: entry.beatEnd - shift,
      })),
      beats.length
    ).flatMap((cue) => splitCueForClip(cue, beats))
  )
}

/** Prose a movement's emotional temperature can be read from. */
function movementEmotionText(
  movement: SceneMovement,
  beats: SceneBeat[]
): string {
  const parts: string[] = [movement.summary, movement.intent ?? '']
  for (let index = movement.beatStart; index <= movement.beatEnd; index++) {
    const beat = beats[index]
    if (!beat) continue
    if (beat.beatDirection?.emotion) parts.push(beat.beatDirection.emotion)
    if (beat.voiceDirection) parts.push(beat.voiceDirection)
    if (beat.actionDescription) parts.push(beat.actionDescription)
  }
  return parts.filter(Boolean).join(' ')
}

interface MovementCharge {
  movement: SceneMovement
  profile: MusicProfile | undefined
  charge: number
}

/** Read each movement's dominant emotion and how strongly it asks to be scored. */
function chargeMovements(
  movements: SceneMovement[],
  beats: SceneBeat[]
): MovementCharge[] {
  return movements.map((movement) => {
    const scored = scoreEmotion(movementEmotionText(movement, beats))
    return {
      movement,
      profile: scored.profile,
      charge: scored.profile ? scored.profile.charge + Math.min(2, scored.hits - 1) : 0,
    }
  })
}

/**
 * How many of a scene's movements should carry music.
 *
 * Scoring every movement is the same mistake as scoring none: with nothing
 * unscored to cut against, the music stops marking anything. Scenes of three
 * or more movements always keep at least one dry.
 */
export function musicCueBudget(movementCount: number): number {
  if (movementCount <= 0) return 0
  if (movementCount === 1) return 1
  if (movementCount === 2) return 1
  return Math.min(
    MAX_SCORED_MOVEMENTS,
    Math.min(movementCount - 1, Math.ceil(movementCount / 2))
  )
}

/**
 * Whether a movement plays with nobody speaking over it.
 *
 * An opening that turns straight from silence into action is a recognized place
 * to score — the music is the scene's entrance, and a run of opening action
 * beats is exactly what it can carry. Narration counts as spoken: a voiceover
 * is already holding the audience's ear.
 */
function isActionOnlyMovement(movement: SceneMovement, beats: SceneBeat[]): boolean {
  let sawBeat = false
  for (let index = movement.beatStart; index <= movement.beatEnd; index++) {
    const beat = beats[index]
    if (!beat) continue
    sawBeat = true
    if (beat.kind === 'dialogue' || beat.kind === 'narration') return false
  }
  return sawBeat
}

/**
 * Place cues on the movements whose emotion is strongest or whose arrival is
 * the sharpest turn from the movement before it — where a composer scores.
 *
 * `openingScoresAsTurn` is the opening-action pattern: an action-only opening
 * is credited with the full turn out of silence, so a hard entrance can
 * outrank a mid-scene swing of the same charge. It never guarantees the
 * opening a cue — a movement with no emotional charge is still filtered out,
 * and the budget still leaves at least one movement dry.
 */
function selectMovementsToScore(
  charges: MovementCharge[],
  budget: number,
  openingScoresAsTurn: boolean
): MovementCharge[] {
  const scored = charges
    .map((entry, index) => {
      // An opening built on dialogue is weighed on its own charge alone:
      // otherwise every such scene scores its first exchange and the climax it
      // was building toward plays dry.
      const previous =
        index > 0 ? charges[index - 1].charge : openingScoresAsTurn ? 0 : entry.charge
      const turn = Math.abs(entry.charge - previous)
      return { entry, index, weight: entry.charge * 2 + turn }
    })
    .filter((row) => row.entry.profile && row.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.index - b.index)
    .slice(0, budget)

  return scored.sort((a, b) => a.index - b.index).map((row) => row.entry)
}

/**
 * Merge cues that sit back to back on the same emotion into one.
 *
 * Two adjacent movements reaching for the same music is one cue that runs
 * through the boundary, not a restart — and it is one generation instead of two.
 */
function mergeAdjacentSameFamily(
  selected: Array<{ charge: MovementCharge; profile: MusicProfile }>
): Array<{ start: number; end: number; profile: MusicProfile }> {
  const merged: Array<{ start: number; end: number; profile: MusicProfile }> = []
  for (const { charge, profile } of selected) {
    const last = merged[merged.length - 1]
    if (
      last &&
      last.profile.family === profile.family &&
      last.end + 1 === charge.movement.beatStart
    ) {
      last.end = charge.movement.beatEnd
      continue
    }
    merged.push({
      start: charge.movement.beatStart,
      end: charge.movement.beatEnd,
      profile,
    })
  }
  return merged
}

/** The scene's own music brief, when the script wrote one. */
function sceneMusicDescription(scene: Record<string, unknown>): string {
  const music = scene.music
  if (typeof music === 'string') return cleanText(music, MAX_DESCRIPTION_LENGTH)
  if (music && typeof music === 'object') {
    return cleanText(
      (music as Record<string, unknown>).description,
      MAX_DESCRIPTION_LENGTH
    )
  }
  return ''
}

/**
 * Cut cues from the scene's movements for scripts written before cues existed.
 *
 * The scene's own `music.description` scores the first cue when it has one —
 * it was written for this scene — and the remaining cues take the brief their
 * emotion calls for, so a scene's cues do not all sound the same.
 */
export function deriveSceneMusicCues(
  scene: Record<string, unknown>,
  beats: SceneBeat[],
  movements: SceneMovement[]
): SceneMusicCue[] {
  if (beats.length === 0 || movements.length === 0) return []

  const charges = chargeMovements(movements, beats)
  const budget = musicCueBudget(movements.length)
  const selected = selectMovementsToScore(
    charges,
    budget,
    isActionOnlyMovement(movements[0], beats)
  )
  if (selected.length === 0) return []

  const ranges = mergeAdjacentSameFamily(
    selected.map((charge) => ({ charge, profile: charge.profile as MusicProfile }))
  )

  const sceneBrief = sceneMusicDescription(scene)

  const built = ranges.map((range, index) => {
    const brief = index === 0 && sceneBrief ? sceneBrief : range.profile.brief
    return {
      cue: {
        cueId: buildMusicCueId(range.start, range.end),
        beatStart: range.start,
        beatEnd: range.end,
        description: adaptPromptForLyria(brief),
        intent: range.profile.intent,
        entry: range.profile.entry,
        exit: range.profile.exit,
        generatedBy: 'derived' as const,
      },
      family: range.profile.family,
    }
  })
  const familyById = new Map(built.map((entry) => [entry.cue.cueId, entry.family]))

  return capCueCount(
    sanitizeRanges(
      built.map((entry) => entry.cue),
      beats.length
    ).flatMap((cue) => splitCueForClip(cue, beats, familyById.get(cue.cueId)))
  )
}

/** Read a persisted cue list, keeping generated audio and repairing drift. */
export function parsePersistedMusicCues(
  raw: unknown,
  beats: SceneBeat[]
): SceneMusicCue[] {
  if (!Array.isArray(raw) || raw.length === 0 || beats.length === 0) return []

  const parsed: SceneMusicCue[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const description = cleanText(row.description, MAX_DESCRIPTION_LENGTH)
    if (!description) continue
    const beatStart = Number(row.beatStart)
    const beatEnd = Number(row.beatEnd)
    if (!Number.isInteger(beatStart) || !Number.isInteger(beatEnd)) continue
    if (beatEnd < beatStart) continue

    const generatedBy = row.generatedBy
    const url = typeof row.url === 'string' && row.url.trim() ? row.url.trim() : undefined
    const duration = Number(row.duration)
    const fileDuration = Number(row.fileDuration)

    const motif = cleanText(row.motif, 80)
    const phases = coercePhases(row.phases)
    const engine = coerceEngine(row.engine)
    const preLapSec = coercePositiveSec(row.preLapSec, 5)
    const tailOverhangSec = coercePositiveSec(row.tailOverhangSec, 6)

    parsed.push({
      cueId:
        typeof row.cueId === 'string' && row.cueId.trim()
          ? row.cueId.trim()
          : buildMusicCueId(beatStart, beatEnd),
      beatStart,
      beatEnd,
      description,
      intent: cleanText(row.intent, MAX_INTENT_LENGTH),
      ...(coerceEntry(row.entry) ? { entry: coerceEntry(row.entry) } : {}),
      ...(coerceExit(row.exit) ? { exit: coerceExit(row.exit) } : {}),
      ...(motif ? { motif } : {}),
      ...(phases ? { phases } : {}),
      ...(engine ? { engine } : {}),
      ...(preLapSec ? { preLapSec } : {}),
      ...(tailOverhangSec ? { tailOverhangSec } : {}),
      ...(url ? { url } : {}),
      ...(duration > 0 ? { duration } : {}),
      ...(fileDuration > 0 ? { fileDuration } : {}),
      generatedBy:
        generatedBy === 'llm' || generatedBy === 'user' || generatedBy === 'derived'
          ? generatedBy
          : 'derived',
      ...(typeof row.updatedAt === 'string' ? { updatedAt: row.updatedAt } : {}),
      ...musicCueMixFields({
        volume: typeof row.volume === 'number' ? row.volume : undefined,
        fadeInSec: typeof row.fadeInSec === 'number' ? row.fadeInSec : undefined,
        fadeOutSec: typeof row.fadeOutSec === 'number' ? row.fadeOutSec : undefined,
      }),
    })
  }

  if (parsed.length === 0) return []

  // Clamp into the current beat list without re-planning: a cue that drifted
  // because beats moved keeps its brief and any track already generated for it.
  const clamped = parsed.map((cue) => ({
    ...cue,
    beatStart: Math.max(0, Math.min(beats.length - 1, cue.beatStart)),
    beatEnd: Math.max(0, Math.min(beats.length - 1, cue.beatEnd)),
  }))

  const ordered = [...clamped].sort((a, b) => a.beatStart - b.beatStart)
  const kept: SceneMusicCue[] = []
  let lastEnd = -1
  for (const cue of ordered) {
    if (cue.beatStart <= lastEnd) continue
    kept.push({ ...cue, beatEnd: Math.max(cue.beatStart, cue.beatEnd) })
    lastEnd = kept[kept.length - 1].beatEnd
  }
  return kept.slice(0, MAX_MUSIC_CUES)
}

/** True once a cue holds a generated track. */
export function isMusicCueScored(cue: SceneMusicCue | undefined): boolean {
  return !!cue?.url?.trim()
}

/**
 * The scene's cues, in order of authority: an already-persisted plan, then the
 * raw `musicCues` the script LLM emitted, then a plan cut from the movements.
 *
 * A persisted plan is never recomputed, even a derived one. Cues spend credits
 * and hold the tracks those credits bought, and the scene fields a derived plan
 * reads from are rewritten by the beat migration itself — re-deriving on every
 * pass would reshuffle a scene's score, and leave paid-for tracks sitting under
 * beats they were not written for. Re-planning is an explicit action.
 */
export function getSceneMusicCues(
  scene: Record<string, unknown> | null | undefined,
  beats: SceneBeat[],
  movements: SceneMovement[]
): SceneMusicCue[] {
  if (!scene || beats.length === 0) return []

  const persisted = parsePersistedMusicCues(scene.sceneMusicCues, beats)
  if (persisted.length > 0) return persisted

  const fromLlm = planSceneMusicCues(scene.musicCues, beats, 'llm')
  if (fromLlm.length > 0) return fromLlm

  return deriveSceneMusicCues(scene, beats, movements)
}

/** Stable fingerprint of a cue plan's coverage, used to detect a re-plan. */
function coverageSignature(cues: SceneMusicCue[]): string {
  return cues.map((cue) => `${cue.beatStart}-${cue.beatEnd}`).join(',')
}

/**
 * Rebuild a cue with a fixed field order.
 *
 * Cues are persisted, read back, and compared as JSON by the project
 * migration. Without one canonical shape a cue written by the planner and the
 * same cue read back differ only in key order, which reads as a change and
 * makes the migration rewrite every scene on every run.
 */
function normalizeCueShape(cue: SceneMusicCue): SceneMusicCue {
  return {
    cueId: cue.cueId,
    beatStart: cue.beatStart,
    beatEnd: cue.beatEnd,
    description: cue.description,
    intent: cue.intent,
    ...(cue.entry ? { entry: cue.entry } : {}),
    ...(cue.exit ? { exit: cue.exit } : {}),
    ...(cue.motif ? { motif: cue.motif } : {}),
    ...(cue.phases?.length ? { phases: cue.phases } : {}),
    ...(cue.engine ? { engine: cue.engine } : {}),
    ...(cue.preLapSec && cue.preLapSec > 0 ? { preLapSec: cue.preLapSec } : {}),
    ...(cue.tailOverhangSec && cue.tailOverhangSec > 0 ? { tailOverhangSec: cue.tailOverhangSec } : {}),
    ...(cue.url ? { url: cue.url } : {}),
    ...(cue.duration && cue.duration > 0 ? { duration: cue.duration } : {}),
    ...(cue.fileDuration && cue.fileDuration > 0 ? { fileDuration: cue.fileDuration } : {}),
    ...(cue.generatedBy ? { generatedBy: cue.generatedBy } : {}),
    ...(cue.updatedAt ? { updatedAt: cue.updatedAt } : {}),
    ...musicCueMixFields(cue),
  }
}

/**
 * Persist the cues and switch `musicEnabled` on the beats they cover.
 *
 * Beat flags are only rewritten when the coverage itself changed. Once a plan
 * is applied the flags belong to the user, whose per-beat overrides in the
 * script panel would otherwise be undone by the next migration pass.
 */
export function applySceneMusicCues(
  scene: Record<string, unknown>,
  cues: SceneMusicCue[],
  beats: SceneBeat[]
): { scene: Record<string, unknown>; beats: SceneBeat[] } {
  if (cues.length === 0) return { scene, beats }

  const signature = coverageSignature(cues)
  const alreadyApplied = scene.musicCueCoverage === signature

  const nextBeats = alreadyApplied
    ? beats
    : beats.map((beat, index) => {
        const covered = cues.some(
          (cue) => index >= cue.beatStart && index <= cue.beatEnd
        )
        return beat.musicEnabled === covered ? beat : { ...beat, musicEnabled: covered }
      })

  const nextScene: Record<string, unknown> = {
    ...scene,
    sceneMusicCues: cues.map(normalizeCueShape),
    musicCueCoverage: signature,
  }
  // `musicCues` is the raw LLM field; `sceneMusicCues` is the normalized record.
  delete nextScene.musicCues

  return { scene: nextScene, beats: nextBeats }
}

/**
 * Hand a scene's pre-cue music track to the cue that was written from the same
 * brief, so upgrading a project does not strand a track the user already paid
 * to generate — or silently regenerate it.
 */
export function adoptLegacySceneTrack(
  scene: Record<string, unknown>,
  cues: SceneMusicCue[]
): SceneMusicCue[] {
  if (cues.length === 0 || cues.some(isMusicCueScored)) return cues

  const url = typeof scene.musicAudio === 'string' ? scene.musicAudio.trim() : ''
  if (!url) return cues

  const brief = sceneMusicDescription(scene)
  if (!brief) return cues
  // Only the cue written from the scene's own brief can claim the scene's own
  // track; a cue with its own brief would be playing the wrong music.
  if (cues[0].description !== adaptPromptForLyria(brief)) return cues

  const fileDuration = Number(scene.musicFileDuration)
  const duration = Number(scene.musicDuration)

  return cues.map((cue, index) =>
    index === 0
      ? {
          ...cue,
          url,
          ...(fileDuration > 0 ? { fileDuration } : {}),
          ...(duration > 0 ? { duration } : {}),
        }
      : cue
  )
}

/** Resolve the scene's cues and persist them together with the beat flags. */
export function ensureSceneMusicCues(
  scene: Record<string, unknown>,
  beats: SceneBeat[],
  movements: SceneMovement[]
): { scene: Record<string, unknown>; beats: SceneBeat[] } {
  const cues = adoptLegacySceneTrack(scene, getSceneMusicCues(scene, beats, movements))
  return applySceneMusicCues(scene, cues, beats)
}

/**
 * Beats the scene Score switch controls.
 *
 * Cues are the score. With none, the switch covers every beat that can play
 * the scene's own track.
 */
export function scoreToggleBeatIds(beats: SceneBeat[], cues: SceneMusicCue[]): string[] {
  if (cues.length === 0) return beats.map((beat) => beat.beatId)
  const ids: string[] = []
  beats.forEach((beat, index) => {
    if (cues.some((cue) => index >= cue.beatStart && index <= cue.beatEnd)) {
      ids.push(beat.beatId)
    }
  })
  return ids
}

/**
 * True when every beat the Score switch controls is on.
 *
 * A cued beat with an unset flag plays the score. An uncued beat stays off
 * until `musicEnabled` is explicitly true.
 */
export function isSceneScoreEnabled(beats: SceneBeat[], cues: SceneMusicCue[]): boolean {
  const ids = new Set(scoreToggleBeatIds(beats, cues))
  const targets = beats.filter((beat) => ids.has(beat.beatId))
  if (targets.length === 0) return false
  const cued = cues.length > 0
  return targets.every((beat) => (cued ? beat.musicEnabled !== false : beat.musicEnabled === true))
}

/** Write `musicEnabled` on the named beats. Other beats are left as they are. */
export function setBeatsMusicEnabled(
  beats: SceneBeat[],
  beatIds: Iterable<string>,
  enabled: boolean
): SceneBeat[] {
  const ids = new Set(beatIds)
  return beats.map((beat) =>
    ids.has(beat.beatId) && beat.musicEnabled !== enabled
      ? { ...beat, musicEnabled: enabled }
      : beat
  )
}

/** The cue scoring a beat, if any. */
export function resolveBeatMusicCue(
  cues: SceneMusicCue[],
  beatIndex: number
): SceneMusicCue | undefined {
  return cues.find((cue) => beatIndex >= cue.beatStart && beatIndex <= cue.beatEnd)
}

/**
 * The cue that plays on a beat when music is enabled for that shot, even if the
 * beat sits outside every cue's initial `[beatStart, beatEnd]` range.
 *
 * Prefers the cue covering `beatIndex`, then the most recent cue that ended
 * before `beatIndex` (so turning on music after a cue extends that score), and
 * finally the earliest cue in the scene.
 */
export function resolveFallbackMusicCue(
  cues: SceneMusicCue[],
  beatIndex: number
): SceneMusicCue | undefined {
  if (cues.length === 0 || beatIndex < 0) return undefined
  const direct = resolveBeatMusicCue(cues, beatIndex)
  if (direct) return direct

  let preceding: SceneMusicCue | undefined
  for (const cue of cues) {
    if (cue.beatEnd < beatIndex) {
      if (!preceding || cue.beatEnd >= preceding.beatEnd) {
        preceding = cue
      }
    }
  }
  return preceding ?? cues[0]
}

/**
 * Resolve which scored cue (if any) should play on `beat` at `beatIndex`.
 *
 * - Beats inside a planned cue (`allCues`) default to on (`musicEnabled !== false`)
 *   and play that cue once it has a generated track.
 * - Beats outside every planned cue default to off and play the nearest scored
 *   cue (`resolveFallbackMusicCue`) when the user turns music on for that shot
 *   (`musicEnabled === true`).
 */
export function resolveActiveBeatScoreCue(
  beat: Pick<SceneBeat, 'musicEnabled'> | undefined,
  beatIndex: number | undefined,
  allCues: SceneMusicCue[],
  scoredCues: SceneMusicCue[] = allCues.filter(isMusicCueScored)
): SceneMusicCue | undefined {
  if (beatIndex === undefined || beatIndex < 0 || scoredCues.length === 0) {
    return undefined
  }
  const directCue = resolveBeatMusicCue(allCues, beatIndex)
  if (directCue) {
    if (beat?.musicEnabled === false) return undefined
    return isMusicCueScored(directCue) ? directCue : undefined
  }
  if (beat?.musicEnabled !== true) return undefined
  return resolveFallbackMusicCue(scoredCues, beatIndex)
}

/**
 * The cue as direction for the video model — how the moment should feel and
 * move, never what it should sound like.
 *
 * The score is generated separately and mixed under the clip, so the video
 * prompt must not ask for audio: it only tells the model what emotional
 * temperature the picture is cut to, so the pacing and performance match the
 * music that will sit beneath them.
 */
export function formatMusicCueSteer(cue: SceneMusicCue | undefined): string {
  const intent = cue?.intent?.trim()
  if (!intent) return ''
  return `Scored moment: ${intent} — carry that in the pacing and performance`
}

/**
 * How long the cue plays in the Screening Room, summed from the beats it covers.
 *
 * This is the play span we ask Lyria 3 to match (the route caps generation at
 * 184s). A beat with no measured length uses the animatic hold, and a spoken
 * beat with a voice clip uses that clip when it is longer. A cue is at most
 * three beats, so this span is that short run, not the whole scene.
 */
export function estimateMusicCueDuration(
  cue: SceneMusicCue,
  beats: SceneBeat[],
  scene?: Record<string, unknown>,
  dynamicDurations?: Record<string, number>
): number {
  return screeningCueSeconds(cue, beats, scene, dynamicDurations)
}

/**
 * Resolve true timeline duration (seconds) for a spotted music cue.
 * Prefers real Production segment durations when segments are available so
 * generated cues match the actual video timeline instead of the 5s animatic hold,
 * plus any J-cut pre-lap / L-cut tail overhang from `entry` / `exit`.
 */
export function estimateProductionMusicCueDuration(
  cue: SceneMusicCue,
  beats: SceneBeat[],
  segments?: Array<{ beatId?: string; startTime?: number; endTime?: number; duration?: number }> | null,
  scene?: Record<string, unknown>,
  dynamicDurations?: Record<string, number>
): { totalSeconds: number; beatDurationsSec: number[] } {
  const defaults = resolveCueTransitionDefaults(cue.entry, cue.exit)
  const extraPre = cue.preLapSec ?? defaults.preLapSec
  const extraTail = cue.tailOverhangSec ?? defaults.tailOverhangSec

  const coveredBeats = beats.slice(cue.beatStart, cue.beatEnd + 1)
  if (Array.isArray(segments) && segments.length > 0 && coveredBeats.length > 0) {
    const durByBeatId = new Map<string, number>()
    for (const seg of segments) {
      if (!seg?.beatId) continue
      const segDur =
        typeof seg.endTime === 'number' && typeof seg.startTime === 'number' && seg.endTime > seg.startTime
          ? seg.endTime - seg.startTime
          : typeof seg.duration === 'number' && seg.duration > 0
            ? seg.duration
            : 0
      if (segDur > 0) {
        durByBeatId.set(seg.beatId, (durByBeatId.get(seg.beatId) ?? 0) + segDur)
      }
    }
    const perBeat = coveredBeats.map((b) => durByBeatId.get(b.beatId) ?? 0)
    const segSum = perBeat.reduce((a, b) => a + b, 0)
    if (segSum > 0) {
      const normalizedPerBeat = perBeat.map((d) => (d > 0 ? d : 6))
      return {
        totalSeconds: Math.round((segSum + extraPre + extraTail) * 10) / 10,
        beatDurationsSec: normalizedPerBeat,
      }
    }
  }

  const screeningSec = estimateMusicCueDuration(cue, beats, scene, dynamicDurations)
  const count = Math.max(1, coveredBeats.length)
  const avg = screeningSec / count
  return {
    totalSeconds: Math.round((screeningSec + extraPre + extraTail) * 10) / 10,
    beatDurationsSec: coveredBeats.map(() => Math.round(avg * 10) / 10),
  }
}

/**
 * The scene's running time as the Screening Room lays the beats out, or 0 with none.
 *
 * `scene.duration` is the script LLM's guess written before beats existed and
 * is routinely wrong by a factor of two. The beat timeline is what the animatic
 * plays, so it is what a track has to cover.
 */
export function estimateSceneBeatDuration(
  beats: SceneBeat[],
  scene?: Record<string, unknown>,
  dynamicDurations?: Record<string, number>
): number {
  return screeningSceneSeconds(beats, scene, dynamicDurations)
}

/** Human label for a cue's shot span, 1-based for the UI. */
export function formatMusicCueRange(cue: SceneMusicCue): string {
  return cue.beatStart === cue.beatEnd
    ? `Shot ${cue.beatStart + 1}`
    : `Shots ${cue.beatStart + 1}-${cue.beatEnd + 1}`
}
