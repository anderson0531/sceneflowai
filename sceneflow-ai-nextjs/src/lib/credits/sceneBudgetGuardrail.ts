/**
 * Contextual Scene Sub-Budget Soft Guardrail.
 *
 * Keeps creative single-shot buttons uncluttered during normal workflow and
 * raises a non-blocking advisory warning ONLY when a specific action will push
 * the active scene over its sub-budget (or represents an expensive retake / 4K jump).
 */

import type { BudgetSceneLine } from '@/lib/credits/productionBudgetManager'

export type GuardrailLevel = 'ok' | 'near_cap' | 'exceeds_cap'

export interface SceneBudgetGuardrailResult {
  level: GuardrailLevel
  shouldWarn: boolean
  projectedSceneActual: number
  subBudgetCredits: number
  overrunCredits: number
  message: string | null
  draftAlternativeSavings: number
}

export function checkSceneBudgetImpact(args: {
  sceneLine: Pick<
    BudgetSceneLine,
    'title' | 'actualCredits' | 'subBudgetCredits' | 'retakeCount' | 'override'
  > | null | undefined
  actionCredits: number
  isRetake?: boolean
  actionLabel?: string
  draftAlternativeCredits?: number
}): SceneBudgetGuardrailResult {
  const { sceneLine, actionCredits } = args
  if (!sceneLine || sceneLine.subBudgetCredits <= 0 || actionCredits <= 0) {
    return {
      level: 'ok',
      shouldWarn: false,
      projectedSceneActual: (sceneLine?.actualCredits ?? 0) + Math.max(0, actionCredits),
      subBudgetCredits: sceneLine?.subBudgetCredits ?? 0,
      overrunCredits: 0,
      message: null,
      draftAlternativeSavings: 0,
    }
  }

  const softCapEnabled = sceneLine.override?.softCapEnabled !== false
  const projectedSceneActual = Math.round(sceneLine.actualCredits + actionCredits)
  const subBudgetCredits = Math.round(sceneLine.subBudgetCredits)
  const overrunCredits = Math.max(0, projectedSceneActual - subBudgetCredits)
  const draftAlternativeSavings =
    typeof args.draftAlternativeCredits === 'number' &&
    args.draftAlternativeCredits >= 0 &&
    args.draftAlternativeCredits < actionCredits
      ? Math.round(actionCredits - args.draftAlternativeCredits)
      : 0

  if (projectedSceneActual > subBudgetCredits) {
    const label = args.actionLabel || (args.isRetake ? 'This retake' : 'This generation')
    const draftHint =
      draftAlternativeSavings > 0
        ? ` Consider drafting at 720p/360p to save ${draftAlternativeSavings.toLocaleString()} cr.`
        : ''
    return {
      level: 'exceeds_cap',
      shouldWarn: softCapEnabled,
      projectedSceneActual,
      subBudgetCredits,
      overrunCredits,
      message: `${label} (${actionCredits.toLocaleString()} cr) will put ${sceneLine.title} over its sub-budget by ${overrunCredits.toLocaleString()} cr (${projectedSceneActual.toLocaleString()} / ${subBudgetCredits.toLocaleString()} cr).${draftHint}`,
      draftAlternativeSavings,
    }
  }

  if (projectedSceneActual >= subBudgetCredits * 0.9 && args.isRetake) {
    return {
      level: 'near_cap',
      shouldWarn: softCapEnabled,
      projectedSceneActual,
      subBudgetCredits,
      overrunCredits: 0,
      message: `${sceneLine.title} is at ${Math.round((projectedSceneActual / subBudgetCredits) * 100)}% of its sub-budget (${projectedSceneActual.toLocaleString()} / ${subBudgetCredits.toLocaleString()} cr).`,
      draftAlternativeSavings,
    }
  }

  return {
    level: 'ok',
    shouldWarn: false,
    projectedSceneActual,
    subBudgetCredits,
    overrunCredits: 0,
    message: null,
    draftAlternativeSavings,
  }
}
