/**
 * 15-second Omni 1.2 Flash beat consolidation helpers for Scene Director.
 *
 * Legacy SceneFlow projects generated under 8s/10s clip pacing typically carry
 * 14–28 beats per scene (360 beats/hr). This module analyzes scenes for 15s
 * consolidation eligibility, computes a dialogue-safe consolidated beat target,
 * and builds the prompt directives that relax Scene Director's beat-count floor
 * while guaranteeing 100% dialogue and plot fidelity.
 */

import { getSceneBeats, isBeatExcluded } from '@/lib/script/beatMigration'
import { isCreditsScene, isTitleOrCinematicScene } from '@/lib/script/sceneClassification'
import {
  AVG_BEAT_SECONDS,
  MAX_BEATS_PER_SCENE,
  TARGET_BEATS_PER_SCENE,
} from '@/lib/script/sceneDecomposition'
import { MIN_SCENE_BEAT_TARGET } from '@/lib/script/sceneBeatTarget'
import type { SceneBeat } from '@/lib/script/segmentTypes'

/** Legacy clip duration used as the baseline ratio for 10s → 15s beat consolidation. */
export const LEGACY_BEAT_SECONDS = 10

/**
 * Scenes strictly above this active-beat threshold (i.e. >= 13 beats) are flagged
 * as automatic batch candidates for 15s beat consolidation.
 */
export const CONSOLIDATION_15S_TRIGGER_BEATS = 12

/**
 * Minimum beats required for a manual single-scene 15s consolidation pass.
 * Below this, the scene is already minimal (titles, stingers, short transitions).
 */
export const CONSOLIDATION_15S_MIN_ELIGIBLE_BEATS = 6

/**
 * Maximum spoken words that should ever be merged into a single 15s dialogue/narration beat
 * (~13s spoken at 2.0 WPS, leaving a 2s visual settling cushion inside a 15s Omni clip).
 */
export const CONSOLIDATION_15S_MAX_WORDS_PER_SPOKEN_BEAT = 26

export interface Scene15sConsolidationAnalysis {
  sceneIndex: number
  sceneNumber: number
  heading: string
  currentBeatCount: number
  spokenBeatCount: number
  actionBeatCount: number
  minSpokenTurns: number
  targetBeats: number
  estimatedBeatsSaved: number
  isBookend: boolean
  /** True when the scene is a recommended candidate for batch 15s consolidation (> 12 beats). */
  isCandidate: boolean
  /** True when consolidation can meaningfully reduce beat count (>= 6 beats and saves >= 1 beat). */
  canConsolidate: boolean
  /** True when the scene currently exceeds MAX_BEATS_PER_SCENE (18) and would otherwise split. */
  exceedsMaxBeatsPerScene: boolean
}

export interface Script15sConsolidationSummary {
  candidateCount: number
  eligibleCount: number
  oversizedSceneCount: number
  totalBeatsBefore: number
  totalBeatsAfter: number
  estimatedBeatsSaved: number
  estimatedClipReductionPct: number
  scenes: Scene15sConsolidationAnalysis[]
}

function extractSceneHeading(scene: Record<string, unknown> | null | undefined, fallbackNum: number): string {
  if (!scene) return `Scene ${fallbackNum}`
  const heading = scene.heading
  if (typeof heading === 'string' && heading.trim()) return heading.trim()
  if (heading && typeof heading === 'object' && 'text' in heading) {
    const text = String((heading as { text?: unknown }).text || '').trim()
    if (text) return text
  }
  return `Scene ${fallbackNum}`
}

function countSpokenWords(line?: string): number {
  if (!line) return 0
  // Strip compact [emotion] performance tags before counting spoken words.
  const clean = line.replace(/\[[^\]]*\]/g, ' ').trim()
  if (!clean) return 0
  return clean.split(/\s+/).filter(Boolean).length
}

/**
 * Counts the minimum number of spoken beats required so distinct alternating speakers
 * are never merged together and consecutive same-speaker merges never exceed the
 * 15s spoken word ceiling (~26 words).
 */
export function countMinimumSpokenTurnsFor15s(beats: SceneBeat[]): number {
  let turns = 0
  let activeSpeaker: string | null = null
  let activeKind: 'dialogue' | 'narration' | null = null
  let accumulatedWords = 0

  for (const beat of beats) {
    if (beat.kind !== 'dialogue' && beat.kind !== 'narration') {
      continue
    }
    const speaker = (beat.character || (beat.kind === 'narration' ? 'NARRATOR' : 'SPEAKER'))
      .trim()
      .toUpperCase()
    const words = countSpokenWords(beat.line)

    const canMergeIntoPrevious =
      activeSpeaker !== null &&
      activeKind === beat.kind &&
      activeSpeaker === speaker &&
      accumulatedWords + words <= CONSOLIDATION_15S_MAX_WORDS_PER_SPOKEN_BEAT

    if (canMergeIntoPrevious) {
      accumulatedWords += words
    } else {
      turns += 1
      activeSpeaker = speaker
      activeKind = beat.kind
      accumulatedWords = words
    }
  }

  return turns
}

/**
 * Analyzes a single scene for 15-second beat consolidation eligibility and computes
 * its dialogue-safe target beat count.
 */
export function analyzeSceneFor15sConsolidation(
  scene: Record<string, unknown> | null | undefined,
  sceneIndex = 0
): Scene15sConsolidationAnalysis {
  const sceneNumber =
    typeof scene?.sceneNumber === 'number' && Number.isFinite(scene.sceneNumber)
      ? scene.sceneNumber
      : sceneIndex + 1
  const heading = extractSceneHeading(scene, sceneNumber)
  const isBookend = Boolean(
    scene && (isTitleOrCinematicScene(scene) || isCreditsScene(scene))
  )

  const activeBeats = getSceneBeats(scene).filter((b) => !isBeatExcluded(b))
  const currentBeatCount = activeBeats.length
  const spokenBeatCount = activeBeats.filter(
    (b) => b.kind === 'dialogue' || b.kind === 'narration'
  ).length
  const actionBeatCount = currentBeatCount - spokenBeatCount
  const minSpokenTurns = countMinimumSpokenTurnsFor15s(activeBeats)
  const exceedsMaxBeatsPerScene = currentBeatCount > MAX_BEATS_PER_SCENE

  if (isBookend || currentBeatCount < CONSOLIDATION_15S_MIN_ELIGIBLE_BEATS) {
    return {
      sceneIndex,
      sceneNumber,
      heading,
      currentBeatCount,
      spokenBeatCount,
      actionBeatCount,
      minSpokenTurns,
      targetBeats: currentBeatCount,
      estimatedBeatsSaved: 0,
      isBookend,
      isCandidate: false,
      canConsolidate: false,
      exceedsMaxBeatsPerScene,
    }
  }

  // Scale legacy 10s cadence to 15s cadence (2/3 beat count), never below alternating speaker turns.
  const ratioTarget = Math.round(currentBeatCount * (LEGACY_BEAT_SECONDS / AVG_BEAT_SECONDS))
  const dialogueSafeFloor = Math.max(MIN_SCENE_BEAT_TARGET, minSpokenTurns)
  const unboundedTarget = Math.max(ratioTarget, dialogueSafeFloor)
  // Keep consolidated target <= MAX_BEATS_PER_SCENE unless spoken turns themselves exceed 18.
  const cappedTarget =
    minSpokenTurns > MAX_BEATS_PER_SCENE
      ? Math.min(currentBeatCount, minSpokenTurns)
      : Math.min(MAX_BEATS_PER_SCENE, unboundedTarget)
  const targetBeats = Math.min(currentBeatCount, cappedTarget)
  const estimatedBeatsSaved = Math.max(0, currentBeatCount - targetBeats)
  const canConsolidate = estimatedBeatsSaved >= 1
  const isCandidate =
    !isBookend &&
    canConsolidate &&
    (currentBeatCount > CONSOLIDATION_15S_TRIGGER_BEATS || exceedsMaxBeatsPerScene)

  return {
    sceneIndex,
    sceneNumber,
    heading,
    currentBeatCount,
    spokenBeatCount,
    actionBeatCount,
    minSpokenTurns,
    targetBeats,
    estimatedBeatsSaved,
    isBookend,
    isCandidate,
    canConsolidate,
    exceedsMaxBeatsPerScene,
  }
}

/**
 * Analyzes an entire script's scenes to compute candidate count and projected shot savings
 * for a batch 15s Beat Consolidation pass.
 */
export function analyzeScriptFor15sConsolidation(
  scenes: Array<Record<string, unknown> | null | undefined>
): Script15sConsolidationSummary {
  if (!Array.isArray(scenes) || scenes.length === 0) {
    return {
      candidateCount: 0,
      eligibleCount: 0,
      oversizedSceneCount: 0,
      totalBeatsBefore: 0,
      totalBeatsAfter: 0,
      estimatedBeatsSaved: 0,
      estimatedClipReductionPct: 0,
      scenes: [],
    }
  }

  const analyzed = scenes.map((scene, idx) => analyzeSceneFor15sConsolidation(scene, idx))
  const candidates = analyzed.filter((s) => s.isCandidate)
  const eligible = analyzed.filter((s) => s.canConsolidate)
  const oversized = analyzed.filter((s) => !s.isBookend && s.exceedsMaxBeatsPerScene)

  const totalBeatsBefore = analyzed.reduce((sum, s) => sum + s.currentBeatCount, 0)
  const totalBeatsAfter = analyzed.reduce(
    (sum, s) => sum + (s.isCandidate ? s.targetBeats : s.currentBeatCount),
    0
  )
  const estimatedBeatsSaved = Math.max(0, totalBeatsBefore - totalBeatsAfter)
  const estimatedClipReductionPct =
    totalBeatsBefore > 0 ? Math.round((estimatedBeatsSaved / totalBeatsBefore) * 100) : 0

  return {
    candidateCount: candidates.length,
    eligibleCount: eligible.length,
    oversizedSceneCount: oversized.length,
    totalBeatsBefore,
    totalBeatsAfter,
    estimatedBeatsSaved,
    estimatedClipReductionPct,
    scenes: analyzed,
  }
}

/**
 * Default user-facing instruction string used when a creator triggers 15s Beat Consolidation
 * without writing an additional custom note.
 */
export function buildDefault15sConsolidationInstruction(
  analysis: Pick<Scene15sConsolidationAnalysis, 'currentBeatCount' | 'targetBeats'>
): string {
  return `Consolidate this scene's ${analysis.currentBeatCount} legacy ~10s beats into ~${analysis.targetBeats} cohesive ${AVG_BEAT_SECONDS}-second Omni 1.2 Flash shots while preserving 100% of spoken dialogue, speaker turns, and plot progression. Absorb standalone speaker micro-action beats into adjacent dialogue beats' blocking and merge fragmented micro-action cuts into continuous single-shot moments.`
}

/**
 * Prompt guidance injected into `/api/vision/revise-scene` when `consolidateFor15s: true`.
 * Replaces the standard beat-count floor with explicit 15s consolidation craft rules.
 */
export function build15sBeatConsolidationPromptBlock(params: {
  currentBeatCount: number
  targetBeats: number
  maxBeats?: number
}): string {
  const maxBeats = params.maxBeats ?? MAX_BEATS_PER_SCENE
  return `15-SECOND BEAT CONSOLIDATION MODE (OMNI 1.2 FLASH — MANDATORY):
• You are refactoring a legacy ~8–10s beat scene (${params.currentBeatCount} beats) into cohesive ${AVG_BEAT_SECONDS}-second cinematic shots (target ~${params.targetBeats} beats, planning standard ~${TARGET_BEATS_PER_SCENE} beats per ~2.5-min scene).
• BEAT REDUCTION IS EXPECTED AND REQUIRED: Do NOT preserve the legacy ${params.currentBeatCount}-beat count. Consolidate down toward ~${params.targetBeats} beats${params.currentBeatCount > maxBeats ? ` (and stay at or under ${maxBeats} beats whenever dialogue turns allow so this scene remains intact without splitting)` : ''}.
• 100% DIALOGUE & STORY FIDELITY (NON-NEGOTIABLE):
  - Preserve EVERY plot beat, dramatic turn, revelation, character motivation, and spoken meaning. Never gut the story or delete a character's point.
  - Give each spoken beat natural, unhurried room for a ${AVG_BEAT_SECONDS}s take (~14–22 words, max ~${CONSOLIDATION_15S_MAX_WORDS_PER_SPOKEN_BEAT} words / 1–2 natural sentences per beat) so dialogue breathes rather than rushing.
• HOW TO CONSOLIDATE CLEANLY:
  1. ABSORB SPEAKER MICRO-ACTIONS INTO DIALOGUE BEATS: Whenever a standalone "action" beat only describes the speaker's gesture, glance, pause, posture shift, or prop handling immediately before or after their own dialogue beat, FOLD that physical blocking into the dialogue beat's "beatDirection" (blocking, propInteraction, frozenMoment, transition) and REMOVE the redundant standalone action beat.
  2. MERGE CONSECUTIVE SAME-SPEAKER FRAGMENTS: When the SAME character speaks two consecutive short dialogue beats with no essential cutaway in between, combine them into one cohesive ${AVG_BEAT_SECONDS}s dialogue beat (staying <= ~${CONSOLIDATION_15S_MAX_WORDS_PER_SPOKEN_BEAT} words) with unified physical blocking.
  3. COMBINE ADJACENT MICRO-ACTION CUTS: Merge 2–3 consecutive short "action" beats in the same continuous camera setup into one flowing single-shot ${AVG_BEAT_SECONDS}s action beat with a clear opening state ("frozenMoment"), mid-shot movement ("blocking"), and settled end posture — never invent filler business.
  4. NEVER MERGE DIFFERENT SPEAKERS: Each dialogue beat has exactly one speaker ("character"). Keep alternating speaker exchanges as separate dialogue beats, and keep standalone "action" beats that genuinely show NEW geography, a non-speaker reaction, or a critical prop insert.
• BEAT IDs & CONTINUITY: Reuse the primary kept beat's "beatId" when keeping or merging into it; omit dropped/absorbed beats cleanly. Every returned beat MUST have a complete, single-shot "beatDirection" suitable for a ${AVG_BEAT_SECONDS}s take with a closed action budget (explicit starting state, bounded action, and settled closing posture).`
}
