/**
 * Music cue director — client-safe prompt, parse, and save.
 *
 * Rewrites the cue brief and the emotion it is there to trigger. It does not
 * call Lyria and it does not move the beats the cue covers.
 */

import {
  applySceneMusicCues,
  parsePersistedMusicCues,
} from '@/lib/script/sceneMusicCues'
import { getSceneBeats } from '@/lib/script/beatMigration'
import {
  formatScoreBiblePromptBlock,
  type FilmScoreBible,
  type SpottedMusicPhase,
  type SpottedPhaseRole,
} from '@/lib/audio/scoreBible'
import type {
  MusicCueEntry,
  MusicCueExit,
  SceneBeat,
  SceneMusicCue,
} from '@/lib/script/segmentTypes'
import { sceneIntentSummary } from '@/lib/intelligence/beat-performance-director-fallback'
import { beatMomentSummary } from '@/lib/intelligence/beat-performance-director-fallback'

const MAX_DESCRIPTION_LENGTH = 240
const MAX_INTENT_LENGTH = 120
const VALID_ENTRIES: MusicCueEntry[] = ['fade', 'hard', 'swell']
const VALID_EXITS: MusicCueExit[] = ['fade', 'hard', 'tail']
const VALID_PHASE_ROLES: SpottedPhaseRole[] = [
  'establish',
  'tension_bed',
  'turn_swell',
  'climax_hit',
  'silence_drop',
  'release_tail',
]

export type MusicCueDirectorMode = 'optimize' | 'rewrite'

export interface MusicCueDirectionPatch {
  description: string
  intent: string
  motif?: string
  entry?: MusicCueEntry
  exit?: MusicCueExit
  phases?: SpottedMusicPhase[]
}

export interface MusicCueDirectorRequest {
  mode: MusicCueDirectorMode
  cue: SceneMusicCue
  beats: SceneBeat[]
  scene: Record<string, unknown>
  userDirection?: string
  /** Seconds the score will be asked to cover. Informs the brief, not Lyria. */
  playSeconds?: number
  /** Film-wide Score Bible anchoring sonic palette, key/tempo, and leitmotifs. */
  scoreBible?: FilmScoreBible | null
  /** Adjacent cues in the same scene for smooth contrast and handoff. */
  adjacentCues?: {
    previous?: SceneMusicCue
    next?: SceneMusicCue
  }
}

function trimTo(value: string, max: number): string {
  const trimmed = value.replace(/\s+/g, ' ').trim()
  if (trimmed.length <= max) return trimmed
  return trimmed.slice(0, max).replace(/\s+\S*$/, '').trim()
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

export function parseMusicCueDirectionPatch(raw: unknown): MusicCueDirectionPatch | undefined {
  const record = asRecord(raw)
  if (!record) return undefined
  const description = typeof record.description === 'string' ? record.description.trim() : ''
  const intent = typeof record.intent === 'string' ? record.intent.trim() : ''
  if (!description || !intent) return undefined

  const motif = typeof record.motif === 'string' ? trimTo(record.motif, 80) : ''
  const entry =
    typeof record.entry === 'string' && (VALID_ENTRIES as string[]).includes(record.entry)
      ? (record.entry as MusicCueEntry)
      : undefined
  const exit =
    typeof record.exit === 'string' && (VALID_EXITS as string[]).includes(record.exit)
      ? (record.exit as MusicCueExit)
      : undefined

  let phases: SpottedMusicPhase[] | undefined
  if (Array.isArray(record.phases) && record.phases.length > 0) {
    const parsedPhases: SpottedMusicPhase[] = []
    for (const item of record.phases) {
      const p = asRecord(item)
      if (!p) continue
      const dir = typeof p.direction === 'string' ? trimTo(p.direction, 140) : ''
      if (!dir) continue
      const role: SpottedPhaseRole =
        typeof p.role === 'string' && (VALID_PHASE_ROLES as string[]).includes(p.role)
          ? (p.role as SpottedPhaseRole)
          : 'tension_bed'
      const beatOffset =
        typeof p.beatOffset === 'number' && Number.isFinite(p.beatOffset)
          ? Math.max(0, Math.round(p.beatOffset))
          : parsedPhases.length
      parsedPhases.push({ beatOffset, role, direction: dir })
    }
    if (parsedPhases.length > 0) phases = parsedPhases.slice(0, 6)
  }

  return {
    description: trimTo(description, MAX_DESCRIPTION_LENGTH),
    intent: trimTo(intent, MAX_INTENT_LENGTH),
    ...(motif ? { motif } : {}),
    ...(entry ? { entry } : {}),
    ...(exit ? { exit } : {}),
    ...(phases ? { phases } : {}),
  }
}

export function applyMusicCueDirection(
  scene: Record<string, unknown>,
  cueId: string,
  patch: MusicCueDirectionPatch
): { scene: Record<string, unknown>; cue?: SceneMusicCue } {
  const beats = getSceneBeats(scene)
  const cues = parsePersistedMusicCues(scene.sceneMusicCues, beats)
  let updated: SceneMusicCue | undefined
  const nextCues = cues.map((cue) => {
    if (cue.cueId !== cueId) return cue
    updated = {
      ...cue,
      description: patch.description,
      intent: patch.intent,
      ...(patch.motif !== undefined ? { motif: patch.motif } : {}),
      ...(patch.entry !== undefined ? { entry: patch.entry } : {}),
      ...(patch.exit !== undefined ? { exit: patch.exit } : {}),
      ...(patch.phases !== undefined ? { phases: patch.phases } : {}),
      generatedBy: 'user',
      updatedAt: new Date().toISOString(),
    }
    return updated
  })
  if (!updated) return { scene }
  const applied = applySceneMusicCues(scene, nextCues, beats)
  return {
    scene: { ...applied.scene, beats: applied.beats },
    cue: updated,
  }
}

function coveredMoments(cue: SceneMusicCue, beats: SceneBeat[]): string[] {
  const lines: string[] = []
  for (let index = cue.beatStart; index <= cue.beatEnd; index++) {
    const beat = beats[index]
    const moment = beatMomentSummary(beat)
    if (!moment) continue
    const dir = beat?.beatDirection
    const shotMeta = [
      dir?.shotType ? `shot=${dir.shotType}` : '',
      dir?.cameraMovement ? `camera=${dir.cameraMovement}` : '',
      dir?.emotion ? `emotion=${dir.emotion}` : '',
      dir?.transition ? `cut=${dir.transition}` : '',
      dir?.audioCue ? `SFX="${dir.audioCue}" (leave frequency room)` : '',
      typeof beat?.durationSeconds === 'number' && beat.durationSeconds > 0
        ? `~${beat.durationSeconds}s`
        : '',
    ]
      .filter(Boolean)
      .join(' | ')
    lines.push(`Beat ${index + 1}${shotMeta ? ` [${shotMeta}]` : ''}: ${moment}`)
  }
  return lines
}

export function buildMusicCueDirectorSystemPrompt(): string {
  return `You direct one film underscore cue as a film composer spotting against directed shots. You rewrite the music brief, viewer emotional intent, entry/exit articulation, optional leitmotif, and internal phase progression. You do not write the audio.

USER NOTES are authoritative for mood, instrumentation, tempo, and the feeling of the cue. Balance them with the Film Score Bible (when provided), directed shot cinematography, SFX collision avoidance, and the beats the cue covers.

HARD RULES:
1. Do not change which beats the cue covers, and do not retell the plot.
2. description is a short instrumental brief: genre, mood, instruments (staying faithful to the Score Bible palette when present), tempo. No lyrics. No vocals. No artist names.
3. intent is the viewer emotion this cue triggers, one short phrase.
4. When the cue covers 2+ beats with evolving visual/emotional action, include "phases" describing pure musical progression (no plot/narrative words) using roles: "establish" | "tension_bed" | "turn_swell" | "climax_hit" | "silence_drop" | "release_tail".
5. Leave frequency space where beats carry prominent diegetic SFX (e.g., avoid dense percussion over sharp mechanical SFX).
6. Output JSON only:
{
  "description": "Cinematic instrumental score, ...",
  "intent": "rising dread",
  "motif": "Optional leitmotif name from Score Bible",
  "entry": "fade|hard|swell",
  "exit": "fade|hard|tail",
  "phases": [{"beatOffset": 0, "role": "tension_bed", "direction": "sparse low cello drone"}]
}`
}

export function buildMusicCueDirectorUserPrompt(request: MusicCueDirectorRequest): string {
  const { cue } = request
  const parts: string[] = []
  if (request.mode === 'rewrite') {
    parts.push(
      'Rewrite this cue. USER NOTES override the current mood and instrumentation. They do not override the scene intent or the beats covered.'
    )
  } else {
    parts.push('Polish this cue so the brief, transitions, phases, and intent match the directed shots and Film Score Bible.')
  }
  parts.push('')

  const bibleBlock = formatScoreBiblePromptBlock(request.scoreBible)
  if (bibleBlock) {
    parts.push(bibleBlock)
    parts.push('')
  }

  const intent = sceneIntentSummary(request.scene)
  if (intent) {
    parts.push('SCENE INTENT (do not replace this):')
    parts.push(intent)
    parts.push('')
  }

  const notes = request.userDirection?.trim()
  if (notes) {
    parts.push('USER NOTES (authoritative for mood, instrumentation, and emotion):')
    parts.push(notes)
    parts.push('')
  }

  if (request.adjacentCues?.previous || request.adjacentCues?.next) {
    const adjLines: string[] = ['ADJACENT CUES IN THIS SCENE (score for contrast or smooth handoff):']
    if (request.adjacentCues.previous) {
      const p = request.adjacentCues.previous
      adjLines.push(
        `  Previous cue (beats ${p.beatStart + 1}-${p.beatEnd + 1}): intent="${p.intent}", exit=${p.exit || 'fade'}${p.motif ? `, motif="${p.motif}"` : ''}`
      )
    }
    if (request.adjacentCues.next) {
      const n = request.adjacentCues.next
      adjLines.push(
        `  Next cue (beats ${n.beatStart + 1}-${n.beatEnd + 1}): intent="${n.intent}", entry=${n.entry || 'fade'}${n.motif ? `, motif="${n.motif}"` : ''}`
      )
    }
    parts.push(adjLines.join('\n'))
    parts.push('')
  }

  parts.push(
    `CUE beats ${cue.beatStart + 1}-${cue.beatEnd + 1}` +
      (request.playSeconds ? ` playing ${request.playSeconds} seconds` : '')
  )
  parts.push(`Current brief: ${cue.description}`)
  parts.push(`Current intent: ${cue.intent}`)
  if (cue.motif) parts.push(`Current motif: ${cue.motif}`)
  if (cue.entry || cue.exit) {
    parts.push(`Current transitions: entry=${cue.entry || 'fade'}, exit=${cue.exit || 'fade'}`)
  }
  const moments = coveredMoments(cue, request.beats)
  if (moments.length > 0) {
    parts.push('DIRECTED SHOTS COVERED:')
    parts.push(moments.join('\n'))
  }
  return parts.join('\n')
}
