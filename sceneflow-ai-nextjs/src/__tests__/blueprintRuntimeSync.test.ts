import { describe, expect, it } from 'vitest'
import {
  deriveRuntimeFieldsFromBeats,
  enforceTargetRuntimeOnBeats,
  resolveRuntimeLock,
} from '@/lib/treatment/duration'
import { finalizeGuidedRevise, type GuidedRevisePayload } from '@/lib/treatment/runGuidedRevise'
import { buildRewriterPrompt } from '@/lib/treatment/blueprintRevisionPrompts'
import { formatBlueprintRuntime } from '@/lib/blueprint/formatBlueprintCore'
import type { BlueprintChangePlan } from '@/lib/treatment/blueprintRevisionTypes'

const plan: BlueprintChangePlan = {
  primaryGoal: 'Increase the duration to 40 minutes',
  sectionsToUpdate: ['beats'],
  crossSectionDependencies: [],
  preserveConstraints: [],
  coherenceActions: [],
}

/** A 10 minute blueprint, the state before the user asked for 40. */
function tenMinutePayload(): GuidedRevisePayload {
  const rawVariant: Record<string, unknown> = {
    title: 'The Unseen Archive',
    format_length: '600 seconds',
    total_duration_seconds: 600,
    estimatedDurationMinutes: 10,
    beats: [{ title: 'Old', intent: 'x', synopsis: 'y', minutes: 10 }],
  }
  return {
    rawVariant,
    preservedCharacterAssets: {},
    variant: rawVariant,
    intentText: 'Increase the duration to 40 minutes',
    selectedRecs: [],
    focusScope: 'beats',
    contentIntent: 'fiction',
  }
}

/** The sheet the user actually got back: 3+4+4+3+5+5+5+5+4+2 = 40 minutes. */
const fortyMinuteBeats = [3, 4, 4, 3, 5, 5, 5, 5, 4, 2].map((minutes, i) => ({
  title: `Beat ${i + 1}`,
  intent: 'Advance the story',
  synopsis: `Beat ${i + 1} plays out.`,
  minutes,
}))

describe('deriveRuntimeFieldsFromBeats', () => {
  it('derives all three runtime views from one beat sheet', () => {
    expect(deriveRuntimeFieldsFromBeats(fortyMinuteBeats)).toEqual({
      total_duration_seconds: 2400,
      estimatedDurationMinutes: 40,
      format_length: '2400 seconds',
    })
  })

  it('keeps the "N seconds" shape that downstream parsers expect', () => {
    const derived = deriveRuntimeFieldsFromBeats([{ minutes: 1.5 }])
    expect(derived?.format_length).toBe('90 seconds')
    // projects/from-variant parses seconds straight back out of this string.
    expect(derived?.format_length.match(/(\d+)/)?.[1]).toBe('90')
  })

  it('rounds fractional totals to whole seconds', () => {
    expect(deriveRuntimeFieldsFromBeats([{ minutes: 0.25 }])).toEqual({
      total_duration_seconds: 15,
      estimatedDurationMinutes: 1,
      format_length: '15 seconds',
    })
  })

  it('returns null when there is nothing to derive from', () => {
    expect(deriveRuntimeFieldsFromBeats([])).toBeNull()
    expect(deriveRuntimeFieldsFromBeats(undefined)).toBeNull()
    expect(deriveRuntimeFieldsFromBeats('not an array')).toBeNull()
    expect(deriveRuntimeFieldsFromBeats([{ minutes: 0 }])).toBeNull()
    expect(deriveRuntimeFieldsFromBeats([{ title: 'no minutes' }])).toBeNull()
  })
})

describe('Format chip after a beats revision', () => {
  it('REGRESSION: the Format chip follows the revised beat total', () => {
    const result = finalizeGuidedRevise(tenMinutePayload(), plan, { beats: fortyMinuteBeats })
    const merged = { ...tenMinutePayload().rawVariant, ...result.patch }

    // What the Format badge in TreatmentCard actually renders.
    expect(formatBlueprintRuntime(String(merged.format_length)).display).toBe('40 min')
  })

  it('restates every runtime field together', () => {
    const result = finalizeGuidedRevise(tenMinutePayload(), plan, { beats: fortyMinuteBeats })
    expect(result.patch.total_duration_seconds).toBe(2400)
    expect(result.patch.estimatedDurationMinutes).toBe(40)
    expect(result.patch.format_length).toBe('2400 seconds')
  })

  it('overrides runtime the model reported inconsistently', () => {
    const result = finalizeGuidedRevise(tenMinutePayload(), plan, {
      beats: fortyMinuteBeats,
      format_length: '600 seconds',
      total_duration_seconds: 600,
      estimatedDurationMinutes: 10,
    })
    expect(result.patch.format_length).toBe('2400 seconds')
    expect(result.patch.total_duration_seconds).toBe(2400)
  })

  it('leaves runtime untouched when the revision does not change beats', () => {
    const result = finalizeGuidedRevise(tenMinutePayload(), plan, {
      synopsis: 'A tighter synopsis.',
    })
    expect(result.patch.format_length).toBeUndefined()
    expect(result.patch.total_duration_seconds).toBeUndefined()
  })
})

describe('REGRESSION: 40-minute Blueprint must not regress to 10 minutes during AR optimization', () => {
  function fortyMinuteArPayload(intentText = ''): GuidedRevisePayload {
    const rawVariant: Record<string, unknown> = {
      title: 'The White City Current',
      format_length: '2400 seconds',
      total_duration_seconds: 2400,
      estimatedDurationMinutes: 40,
      beats: fortyMinuteBeats,
    }
    return {
      rawVariant,
      preservedCharacterAssets: {},
      variant: rawVariant,
      intentText,
      selectedRecs: [
        {
          id: 'rec-pacing',
          title: 'Tighten Act 2 pacing',
          text: 'Sharpen dramatic escalation in the middle beats.',
          fixSection: 'beats',
          pointsDeducted: 5,
        } as any,
      ],
      focusScope: 'all',
      contentIntent: 'fiction',
    }
  }

  it('rescales beats back to 40 minutes when Gemini returns a 10-minute beat sheet during AR optimization', () => {
    // Simulates Gemini regressing a 40-min blueprint to 10 × 1-min beats
    const regressedTenMinBeats = Array.from({ length: 10 }, (_, i) => ({
      title: `Beat ${i + 1}`,
      intent: 'Tighter pacing',
      synopsis: `Sharper beat ${i + 1}.`,
      minutes: 1,
      characters: ['Nadia Koury'],
      eraOrAge: 'Storm Night',
    }))

    const arPlan: BlueprintChangePlan = {
      primaryGoal: 'Apply AR pacing recommendations',
      sectionsToUpdate: ['story', 'beats'],
      crossSectionDependencies: [],
      preserveConstraints: [],
      coherenceActions: [],
    }

    const result = finalizeGuidedRevise(
      fortyMinuteArPayload('Apply Audience Resonance recommendations to improve pacing and stakes'),
      arPlan,
      { beats: regressedTenMinBeats }
    )

    expect(result.patch.estimatedDurationMinutes).toBe(40)
    expect(result.patch.total_duration_seconds).toBe(2400)
    expect(result.patch.format_length).toBe('2400 seconds')
    const revisedBeats = result.patch.beats as Array<{ minutes: number; characters?: string[]; eraOrAge?: string }>
    const sum = revisedBeats.reduce((s, b) => s + b.minutes, 0)
    expect(sum).toBe(40)
    expect(revisedBeats[0]?.characters).toEqual(['Nadia Koury'])
    expect(revisedBeats[0]?.eraOrAge).toBe('Storm Night')
  })

  it('allows intentional runtime shortening when the creator explicitly requests a shorter duration', () => {
    const fifteenMinBeats = [3, 4, 4, 4].map((minutes, i) => ({
      title: `Beat ${i + 1}`,
      intent: 'Tight cut',
      synopsis: `Shortened beat ${i + 1}.`,
      minutes,
    }))
    const result = finalizeGuidedRevise(
      fortyMinuteArPayload('Trim the runtime to 15 minutes'),
      plan,
      { beats: fifteenMinBeats }
    )
    expect(result.patch.estimatedDurationMinutes).toBe(15)
    expect(result.patch.total_duration_seconds).toBe(900)
    expect(result.patch.format_length).toBe('900 seconds')
  })

  it('injects the mandatory 40-minute RUNTIME PRESERVATION LOCK into the rewriter prompt', () => {
    const payload = fortyMinuteArPayload('Strengthen character motivations and Act 2 tension')
    const prompt = buildRewriterPrompt(
      payload.variant,
      { ...plan, sectionsToUpdate: ['story', 'beats'] },
      payload.intentText,
      payload.selectedRecs,
      'fiction'
    )
    expect(prompt).toContain('RUNTIME PRESERVATION LOCK (MANDATORY)')
    expect(prompt).toContain('40 minutes (2400 seconds)')
  })

  it('resolves runtime lock modes accurately', () => {
    const variant = { estimatedDurationMinutes: 40, total_duration_seconds: 2400 }
    expect(resolveRuntimeLock(variant, 'Improve pacing and stakes')).toEqual({
      mode: 'preserve_baseline',
      targetMinutes: 40,
    })
    expect(resolveRuntimeLock(variant, 'Expand to 60 minutes')).toEqual({
      mode: 'explicit_target',
      targetMinutes: 60,
    })
    expect(resolveRuntimeLock(variant, 'Make the film shorter')).toEqual({
      mode: 'unlocked',
    })
    const scaled = enforceTargetRuntimeOnBeats(
      [{ title: 'A', minutes: 1 }, { title: 'B', minutes: 2 }, { title: 'C', minutes: 1 }],
      40
    )
    expect(scaled.reduce((s, b) => s + Number(b.minutes), 0)).toBe(40)
  })
})
