import { describe, expect, it } from 'vitest'
import { appendFtvTransitionStabilityTokens } from '@/lib/vision/ftvTransitionStability'

describe('appendFtvTransitionStabilityTokens', () => {
  const basePrompt = 'Medium shot. Controlled camera move.'

  it('does not modify non-FTV prompts', () => {
    const out = appendFtvTransitionStabilityTokens(basePrompt, 'T2V', 3)
    expect(out).toBe(basePrompt)
  })

  it('does not modify FTV prompt for segment 1', () => {
    const out = appendFtvTransitionStabilityTokens(basePrompt, 'FTV', 0)
    expect(out).toBe(basePrompt)
  })

  it('appends stability tokens for FTV prompts after segment 1', () => {
    const out = appendFtvTransitionStabilityTokens(basePrompt, 'FTV', 2)
    expect(out).toContain('Maintain pixel-perfect consistency with the start frame.')
    expect(out).toContain('Ensure lighting and shadows remain static.')
    expect(out).toContain('Smooth facial muscle transitions; prioritize natural lip movement.')
  })

  it('appends 2-keyframe start-to-end interpolation tokens even on segment 0 when hasEndFrame is true', () => {
    const out = appendFtvTransitionStabilityTokens(basePrompt, 'FTV', 0, { hasEndFrame: true })
    expect(out).toContain(
      'Transition smoothly from the start frame composition and pose to the end frame state while maintaining character identity, wardrobe, and environment consistency.'
    )
  })

  it('omits lip-movement directive on silent FTV prompts and avoids duplicating an existing start-to-end bridge clause', () => {
    const silentCompiled =
      'Smooth continuous motion from start frame to end frame: Elena crosses the room and opens the ledger. Emotion & expression: guarded curiosity softening into recognition. Transition smoothly and continuously across the full shot duration from start frame to end frame with natural weight and expression, without holding the opening pose or jumping at the end. Mouths remain closed; no spoken dialogue.'
    const out = appendFtvTransitionStabilityTokens(silentCompiled, 'FTV', 0, {
      hasEndFrame: true,
      hasDialogue: false,
    })
    expect(out).not.toContain('prioritize natural lip movement')
    expect(out).not.toContain('Transition smoothly from the start frame composition and pose')
    expect(out).toBe(silentCompiled)
  })
})
