import { describe, expect, it } from 'vitest'
import { checkSceneBudgetImpact } from '@/lib/credits/sceneBudgetGuardrail'

describe('Contextual Scene Sub-Budget Soft Guardrail', () => {
  it('stays silent when action stays comfortably within sub-budget', () => {
    const res = checkSceneBudgetImpact({
      sceneLine: {
        title: 'Scene 3',
        actualCredits: 300,
        subBudgetCredits: 1000,
        retakeCount: 0,
      },
      actionCredits: 250,
    })

    expect(res.level).toBe('ok')
    expect(res.shouldWarn).toBe(false)
    expect(res.overrunCredits).toBe(0)
    expect(res.message).toBeNull()
  })

  it('surfaces a soft advisory warning when an action breaches the scene sub-budget', () => {
    const res = checkSceneBudgetImpact({
      sceneLine: {
        title: 'Scene 4: Rooftop',
        actualCredits: 700,
        subBudgetCredits: 850,
        retakeCount: 2,
      },
      actionCredits: 300,
      isRetake: true,
      actionLabel: '1080p clip retake',
      draftAlternativeCredits: 120,
    })

    expect(res.level).toBe('exceeds_cap')
    expect(res.shouldWarn).toBe(true)
    expect(res.projectedSceneActual).toBe(1000)
    expect(res.overrunCredits).toBe(150)
    expect(res.draftAlternativeSavings).toBe(180)
    expect(res.message).toContain('Scene 4: Rooftop')
    expect(res.message).toContain('150 cr')
    expect(res.message).toContain('save 180 cr')
  })

  it('surfaces a near_cap advisory warning on retakes reaching >= 90% of sub-budget', () => {
    const res = checkSceneBudgetImpact({
      sceneLine: {
        title: 'Scene 2',
        actualCredits: 700,
        subBudgetCredits: 1000,
        retakeCount: 1,
      },
      actionCredits: 220,
      isRetake: true,
    })

    expect(res.level).toBe('near_cap')
    expect(res.shouldWarn).toBe(true)
    expect(res.overrunCredits).toBe(0)
    expect(res.message).toContain('92%')
  })

  it('respects per-scene softCapEnabled=false override', () => {
    const res = checkSceneBudgetImpact({
      sceneLine: {
        title: 'Scene 5: Hero VFX',
        actualCredits: 900,
        subBudgetCredits: 850,
        retakeCount: 4,
        override: { softCapEnabled: false },
      },
      actionCredits: 300,
    })

    expect(res.level).toBe('exceeds_cap')
    expect(res.shouldWarn).toBe(false)
    expect(res.overrunCredits).toBe(350)
  })

  it('returns ok cleanly when scene sub-budget is missing or zero', () => {
    const res = checkSceneBudgetImpact({
      sceneLine: null,
      actionCredits: 250,
    })
    expect(res.level).toBe('ok')
    expect(res.shouldWarn).toBe(false)
  })
})
