import type { ScriptARShareSection } from './shareTypes'
import type { SharedScriptARReview } from './sanitizeShareReview'
import { buildAdvisorNarrationScript } from './advisorNarration'
import type { ProductionAssistant } from '@/lib/tts/productionAssistants'

export const SCRIPT_AR_SECTION_ORDER: ScriptARShareSection[] = [
  'overview',
  'analysis',
  'recommendations',
]

export function buildScriptARNarrationText(
  review: SharedScriptARReview,
  section: ScriptARShareSection,
  options?: { assistant?: ProductionAssistant; directorName?: string; scriptTitle?: string }
): string {
  switch (section) {
    case 'overview':
      return buildAdvisorNarrationScript(
        {
          overallScore: review.overallScore,
          categories: review.categories,
          targetDemographic: review.targetDemographic,
          emotionalImpact: review.emotionalImpact,
        },
        'overview',
        options
      )
    case 'analysis':
      return buildAdvisorNarrationScript(
        {
          analysis: review.analysis,
          strengths: review.strengths,
          improvements: review.improvements,
        },
        'analysis',
        options
      )
    case 'recommendations':
      return buildAdvisorNarrationScript(
        {
          recommendations: review.recommendations,
          sceneAnalysis: review.sceneAnalysis.slice(0, 12),
        },
        'recommendations',
        options
      )
  }
}
