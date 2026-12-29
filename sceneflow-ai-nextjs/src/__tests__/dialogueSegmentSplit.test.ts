import { describe, it, expect } from 'vitest'
import {
  AVATAR_10S_MAX_SPOKEN_WORDS,
  composeFtvMotionFromDirection,
  countSpokenSyllables,
  estimateSpokenDurationSeconds,
  estimateSpokenMetrics,
  normalizeTextForSpokenTiming,
  phase1RawDirectionHasContent,
  planDialogueLineSplits,
  planHostAvatarDialogueSplits,
  prunePhase1RawDirections,
  splitSpokenTextAtBoundaries,
  VEO_DIALOGUE_CLIP_MAX_SEC,
} from '@/lib/scene/dialogueSegmentSplit'

describe('dialogueSegmentSplit', () => {
  it('estimates duration from word count', () => {
    const dur = estimateSpokenDurationSeconds('one two three four five six seven eight nine ten')
    expect(dur).toBeGreaterThanOrEqual(3)
    expect(dur).toBeLessThanOrEqual(5)
  })

  it('does not split short lines', () => {
    const parts = splitSpokenTextAtBoundaries('Hello there.', VEO_DIALOGUE_CLIP_MAX_SEC)
    expect(parts).toHaveLength(1)
    expect(parts[0]).toContain('Hello')
  })

  it('splits long dialogue into multiple parts under the cap', () => {
    const long =
      'I need to tell you something important about what happened last night at the warehouse. ' +
      'When the alarms went off we ran toward the loading dock but the doors were already sealed. ' +
      'Nobody could get out until morning and by then the evidence was gone.'
    const parts = splitSpokenTextAtBoundaries(long, VEO_DIALOGUE_CLIP_MAX_SEC)
    expect(parts.length).toBeGreaterThan(1)
    for (const p of parts) {
      expect(estimateSpokenDurationSeconds(p)).toBeLessThanOrEqual(VEO_DIALOGUE_CLIP_MAX_SEC + 2)
    }
  })

  it('rejects empty establishing rows without dialogue or action', () => {
    expect(
      phase1RawDirectionHasContent({
        dialogue_indices: [],
        trigger_reason: 'Establishing shot',
      })
    ).toBe(false)
    expect(
      phase1RawDirectionHasContent({
        dialogue_indices: [0],
      })
    ).toBe(true)
    expect(
      phase1RawDirectionHasContent({
        veoTimelineContinuation: true,
        dialogue_indices: [],
      })
    ).toBe(true)
  })

  it('prunePhase1RawDirections drops empty rows and resequences', () => {
    const out = prunePhase1RawDirections([
      { sequence: 1, dialogue_indices: [], trigger_reason: 'B-roll' },
      { sequence: 2, dialogue_indices: [0], talent_action: 'Sarah leans forward at the desk.' },
    ])
    expect(out).toHaveLength(1)
    expect(out[0].sequence).toBe(1)
    expect(out[0].dialogue_indices).toEqual([0])
  })

  it('composeFtvMotionFromDirection prefers segment summary over keyframes', () => {
    const motion = composeFtvMotionFromDirection({
      talentAction: 'Alex turns toward the window.',
      keyframeStartDescription: 'Wide shot of room',
      keyframeEndDescription: 'Close on Alex',
    })
    expect(motion).toContain('Alex turns')
  })

  it('plans veo durations per part', () => {
    const long =
      'This is the first sentence of a very long speech. ' +
      'Here is another sentence that continues the same thought for quite a while. ' +
      'And a third sentence to push us past the dialogue clip limit for Veo generation.'
    const plan = planDialogueLineSplits(long, VEO_DIALOGUE_CLIP_MAX_SEC)
    expect(plan.length).toBeGreaterThan(1)
    expect(plan[0].veoDuration).toBeGreaterThanOrEqual(4)
    expect(plan.every((p) => p.partCount === plan.length)).toBe(true)
  })

  it('expands decimals, acronyms, tags, and compounds for accurate T6 spoken pacing', () => {
    const normalized = normalizeTextForSpokenTiming(
      'Inside SceneFlow Studio, we benchmarked Omni 1.3 Flash in 4K via ten-second Vertex API splits.'
    )
    expect(normalized).toContain('one point three')
    expect(normalized).toContain('4 K')
    expect(normalized).toContain('ten second')
    expect(normalized).toContain('A P I')

    // T6 benchmark line: 20 written words but expands past the <=17-word / <=38-syllable 10s unhurried cap
    const t6Line =
      'Inside SceneFlow Studio, we benchmarked Omni 1.3 Flash in 4K, turning ten-second Vertex API dialogue splits into seamless podcast takes.'
    const metrics = estimateSpokenMetrics(t6Line, 'en')
    expect(metrics.writtenWords).toBe(20)
    expect(metrics.spokenWords).toBeGreaterThan(AVATAR_10S_MAX_SPOKEN_WORDS)
    expect(metrics.syllables).toBeGreaterThan(38)
    expect(metrics.exceedsAvatar10sBudget).toBe(true)
    expect(countSpokenSyllables(t6Line)).toBe(metrics.syllables)

    // Splits cleanly into multiple <=10s Avatar parts so speech never rushes
    const avatarPlan = planHostAvatarDialogueSplits(t6Line, { clipDurationSec: 10 })
    expect(avatarPlan.length).toBeGreaterThan(1)
    expect(avatarPlan.every((p) => p.veoDuration <= 10)).toBe(true)
  })

  it('keeps <=17-word natural lines in a single 10s Avatar clip and applies multilingual expansion budgets', () => {
    const crispLine = 'Welcome back to the show. Today we break down the workflow that doubled our output.'
    const enMetrics = estimateSpokenMetrics(crispLine, 'en')
    expect(enMetrics.spokenWords).toBeLessThanOrEqual(AVATAR_10S_MAX_SPOKEN_WORDS)
    expect(enMetrics.exceedsAvatar10sBudget).toBe(false)

    const enPlan = planHostAvatarDialogueSplits(crispLine, { clipDurationSec: 10, language: 'en' })
    expect(enPlan).toHaveLength(1)
    expect(enPlan[0].veoDuration).toBeLessThanOrEqual(10)

    // Spanish runs longer in syllables than English; locale multiplier reflects this
    const esLine =
      'Bienvenidos de nuevo al programa de hoy donde analizamos el cambio de flujo que duplicó nuestra producción semanal.'
    const esDur = estimateSpokenDurationSeconds(esLine, 'es')
    const enBaseDur = estimateSpokenDurationSeconds(esLine, 'en')
    expect(esDur).toBeGreaterThan(enBaseDur)

    // Non-space-delimited Japanese uses character rate rather than naive 1-word estimate
    const jaLine = '本日はポッドキャスト制作の自動化ワークフローについて詳しく解説していきます。'
    expect(estimateSpokenDurationSeconds(jaLine, 'ja')).toBeGreaterThanOrEqual(5)

    // Future 30s single-take mode fits multi-sentence speech without splitting
    const thirtySecPlan = planHostAvatarDialogueSplits(
      `${crispLine} When creators unlock thirty second takes, they stop editing around clips and start directing real shows.`,
      { clipDurationSec: 30 }
    )
    expect(thirtySecPlan).toHaveLength(1)
    expect(thirtySecPlan[0].veoDuration).toBe(30)
  })
})
