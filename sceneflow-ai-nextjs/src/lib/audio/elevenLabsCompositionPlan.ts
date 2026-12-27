/**
 * ElevenLabs Music API v1 — Millisecond-Locked Composition Plan Builder
 *
 * Translates a spotted `SceneMusicCue` + `FilmScoreBible` + beat/phase durations
 * into an ElevenLabs `composition_plan` JSON object where every musical phase
 * (`establish`, `tension_bed`, `turn_swell`, `climax_hit`, `silence_drop`,
 * `release_tail`) hits at exact millisecond boundaries matching the cut.
 *
 * Enforces instrumental-only output via `negative_global_styles`.
 */

import type { FilmScoreBible, SpottedMusicPhase, SpottedPhaseRole } from '@/lib/audio/scoreBible'
import type { MusicCueEntry, MusicCueExit } from '@/lib/script/segmentTypes'

export interface ElevenLabsCompositionSection {
  section_name: string
  positive_local_styles: string[]
  negative_local_styles: string[]
  /** Section length in milliseconds (ElevenLabs requires >= 3000ms). */
  duration_ms: number
  lines: string[]
}

export interface ElevenLabsCompositionPlan {
  positive_global_styles: string[]
  negative_global_styles: string[]
  sections: ElevenLabsCompositionSection[]
}

export interface BuildCompositionPlanOptions {
  description: string
  durationSec: number
  scoreBible?: FilmScoreBible | null
  intent?: string
  motif?: string
  entry?: MusicCueEntry
  exit?: MusicCueExit
  phases?: SpottedMusicPhase[]
  /** Optional actual beat durations (seconds) for the beats covered by this cue. */
  beatDurationsSec?: number[]
}

const MIN_SECTION_MS = 3_000
const MAX_TOTAL_MS = 600_000

const BASE_NEGATIVE_STYLES = [
  'vocals',
  'singing',
  'lyrics',
  'spoken word',
  'rap',
  'voiceover',
]

const PHASE_ROLE_STYLES: Record<SpottedPhaseRole, string[]> = {
  establish: ['atmospheric opening', 'spacious arrangement', 'cinematic introduction'],
  tension_bed: ['restrained pulse', 'minimalist suspense', 'low register ostinato'],
  turn_swell: ['rising crescendo', 'building harmonic tension', 'swelling dynamics'],
  climax_hit: ['dramatic impact', 'full dynamic peak', 'intense orchestral punch'],
  silence_drop: ['sudden sparse decay', 'abrupt stripped-back stillness', 'minimal resonance'],
  release_tail: ['gentle decrescendo', 'lingering warm reverb tail', 'soft resolution'],
}

const PHASE_ROLE_NAMES: Record<SpottedPhaseRole, string> = {
  establish: 'Establish',
  tension_bed: 'Tension Bed',
  turn_swell: 'Turn Swell',
  climax_hit: 'Climax Hit',
  silence_drop: 'Silence Drop',
  release_tail: 'Release Tail',
}

function cleanStyleToken(text: string): string {
  return text
    .replace(/['"`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90)
}

function splitStyles(text: string): string[] {
  return text
    .split(/[,;]+/)
    .map(cleanStyleToken)
    .filter((token) => token.length >= 3)
}

function resolveLeitmotifStyles(
  scoreBible: FilmScoreBible | null | undefined,
  motifName: string | undefined
): string[] {
  if (!scoreBible?.leitmotifs?.length || !motifName?.trim()) return []
  const needle = motifName.trim().toLowerCase()
  const match = scoreBible.leitmotifs.find(
    (m) =>
      m.name.toLowerCase() === needle ||
      m.name.toLowerCase().includes(needle) ||
      needle.includes(m.name.toLowerCase()) ||
      m.subject.toLowerCase().includes(needle)
  )
  if (!match) return []
  return [
    ...(match.musicalSignature ? splitStyles(match.musicalSignature) : []),
    ...(match.instruments ? splitStyles(match.instruments) : []),
    ...(match.harmonicMood ? splitStyles(match.harmonicMood) : []),
  ].slice(0, 4)
}

/**
 * Allocate `totalMs` across `sectionCount` sections such that every section is
 * at least `MIN_SECTION_MS` (3000ms) and the sum equals `totalMs` exactly.
 */
function allocateSectionDurationsMs(
  totalMs: number,
  weights: number[]
): number[] {
  const count = weights.length
  if (count === 0) return []
  if (count === 1) return [Math.max(MIN_SECTION_MS, totalMs)]

  const sumWeights = weights.reduce((acc, w) => acc + (w > 0 ? w : 1), 0)
  const raw = weights.map((w) => {
    const share = (w > 0 ? w : 1) / sumWeights
    return Math.max(MIN_SECTION_MS, Math.round(totalMs * share))
  })

  // Adjust the largest section so total matches target exactly while preserving >= MIN_SECTION_MS
  let diff = totalMs - raw.reduce((a, b) => a + b, 0)
  if (diff !== 0) {
    let bestIdx = 0
    for (let i = 1; i < raw.length; i++) {
      if (raw[i] > raw[bestIdx]) bestIdx = i
    }
    const candidate = raw[bestIdx] + diff
    if (candidate >= MIN_SECTION_MS) {
      raw[bestIdx] = candidate
    }
  }
  return raw
}

/**
 * Build an ElevenLabs Music v1 `composition_plan` from a cue's brief, Score Bible,
 * and optional internal spotting `phases[]`.
 */
export function buildElevenLabsCompositionPlan(
  options: BuildCompositionPlanOptions
): ElevenLabsCompositionPlan {
  const totalMs = Math.min(
    MAX_TOTAL_MS,
    Math.max(MIN_SECTION_MS, Math.round((Number.isFinite(options.durationSec) && options.durationSec > 0 ? options.durationSec : 30) * 1000))
  )

  const globalStylesSet = new Set<string>(['cinematic film score', 'instrumental underscore'])
  if (options.scoreBible?.sonicPalette) {
    for (const token of splitStyles(options.scoreBible.sonicPalette)) {
      globalStylesSet.add(token)
    }
  }
  if (options.scoreBible?.keyAndTempo) {
    const kt = cleanStyleToken(options.scoreBible.keyAndTempo)
    if (kt) globalStylesSet.add(kt)
  }
  for (const token of splitStyles(options.description)) {
    globalStylesSet.add(token)
  }
  for (const token of resolveLeitmotifStyles(options.scoreBible, options.motif)) {
    globalStylesSet.add(token)
  }
  const positive_global_styles = Array.from(globalStylesSet).slice(0, 12)

  // Determine how many sections can fit while guaranteeing >= 3000ms each
  const maxSections = Math.max(1, Math.floor(totalMs / MIN_SECTION_MS))
  const validPhases = Array.isArray(options.phases)
    ? options.phases.filter((p) => p && typeof p.direction === 'string' && p.direction.trim().length > 0)
    : []

  let activePhases: SpottedMusicPhase[] = validPhases.slice(0, maxSections)

  // If no explicit phases were provided but entry/exit or duration > 12s calls for musical shape,
  // synthesize a clean 2- or 3-phase musical arc (Entry -> Development -> Exit)
  if (activePhases.length === 0) {
    if (maxSections >= 3 && totalMs >= 18_000) {
      const openDir =
        options.entry === 'hard'
          ? 'immediate dramatic entrance with crisp rhythmic attack'
          : options.entry === 'swell'
            ? 'rising harmonic swell entering smoothly from silence'
            : 'subtle creeping entrance building quiet atmosphere'
      const closeDir =
        options.exit === 'hard'
          ? 'building tension ending on a sharp cut into sudden silence'
          : options.exit === 'tail'
            ? 'lingering sustained chord ringing out into warm reverb decay'
            : 'gradual decrescendo dissolving smoothly'
      activePhases = [
        { beatOffset: 0, role: 'establish', direction: openDir },
        {
          beatOffset: 1,
          role: 'turn_swell',
          direction: cleanStyleToken(options.intent || options.description) || 'deepening emotional momentum',
        },
        {
          beatOffset: 2,
          role: options.exit === 'hard' ? 'silence_drop' : 'release_tail',
          direction: closeDir,
        },
      ]
    } else {
      activePhases = [
        {
          beatOffset: 0,
          role: 'tension_bed',
          direction: cleanStyleToken(options.description) || 'continuous instrumental underscore',
        },
      ]
    }
  }

  // Derive weights from beatDurationsSec when available, or explicit durationShare / equal shares
  const weights = activePhases.map((phase, idx) => {
    if (typeof phase.durationShare === 'number' && phase.durationShare > 0) {
      return phase.durationShare
    }
    if (Array.isArray(options.beatDurationsSec) && options.beatDurationsSec.length > 0) {
      const startBeat = Math.max(0, Math.min(options.beatDurationsSec.length - 1, phase.beatOffset))
      const nextPhase = activePhases[idx + 1]
      const endBeat = nextPhase
        ? Math.max(startBeat + 1, Math.min(options.beatDurationsSec.length, nextPhase.beatOffset))
        : options.beatDurationsSec.length
      const sliceSum = options.beatDurationsSec
        .slice(startBeat, endBeat)
        .reduce((a, b) => a + (b > 0 ? b : 5), 0)
      if (sliceSum > 0) return sliceSum
    }
    return 1
  })

  const durationsMs = allocateSectionDurationsMs(totalMs, weights)

  const sections: ElevenLabsCompositionSection[] = activePhases.map((phase, idx) => {
    const localStyles = new Set<string>(PHASE_ROLE_STYLES[phase.role] ?? [])
    for (const token of splitStyles(phase.direction)) {
      localStyles.add(token)
    }
    if (idx === 0 && options.entry === 'hard') {
      localStyles.add('immediate sharp onset')
    } else if (idx === 0 && options.entry === 'swell') {
      localStyles.add('crescendo fade-in swell')
    }
    if (idx === activePhases.length - 1 && options.exit === 'hard') {
      localStyles.add('abrupt stop cut to silence')
    } else if (idx === activePhases.length - 1 && options.exit === 'tail') {
      localStyles.add('sustained resonant ring-out tail')
    }

    return {
      section_name: `${PHASE_ROLE_NAMES[phase.role] ?? 'Movement'} ${idx + 1}`,
      positive_local_styles: Array.from(localStyles).slice(0, 8),
      negative_local_styles: ['vocals', 'lyrics'],
      duration_ms: durationsMs[idx] ?? MIN_SECTION_MS,
      lines: [],
    }
  })

  return {
    positive_global_styles,
    negative_global_styles: [...BASE_NEGATIVE_STYLES],
    sections,
  }
}
