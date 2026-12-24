import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { CreditService } from '@/services/CreditService'
import { quoteAudienceResonanceCredits } from '@/lib/credits/quoteGenerationCredits'
import { resolveActiveUserTier } from '@/lib/credits/resolveUserTier'
import { runAudienceResonance } from '@/lib/script/audienceResonance/runner'
import type { PreviousScores } from '@/lib/script/audienceResonance/types'
import { resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import { buildProperNounGlossary, localeDirective } from '@/lib/prompts/localeDirective'

export const maxDuration = 180
export const runtime = 'nodejs'

/**
 * Synchronous audience resonance analysis.
 *
 * Long scripts should use POST /api/vision/review-script/start, which runs the
 * same analysis as a durable background job. This route stays for short scripts
 * and for callers that want the result inline, and it is bounded by the 180s
 * function limit.
 */
interface ScriptReviewRequest {
  projectId: string
  script: {
    title?: string
    logline?: string
    scenes: any[]
    characters?: any[]
  }
  targetDemographic?: string
  format?: string
  contentIntent?: string
  vertical?: string
  genre?: string
  treatment?: {
    genre?: string
    format?: string
    tone?: string
    tone_description?: string
    visual_style?: string
    intendedImpact?: string
    vertical?: string
    contentIntent?: string
    character_descriptions?: Array<{ name?: string; role?: string }>
  }
  previousScores?: PreviousScores
  baseScriptUpdatedAt?: string | null
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id

    const {
      projectId,
      script,
      previousScores,
      targetDemographic,
      format,
      contentIntent,
      vertical,
      genre,
      treatment,
      baseScriptUpdatedAt,
    }: ScriptReviewRequest = await req.json()

    if (!projectId || !script) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    console.log('[Script Review] Generating Audience Resonance review for project:', projectId)

    const sceneCount = Array.isArray(script.scenes) ? script.scenes.length : 1
    const userTier = userId ? await resolveActiveUserTier(userId) : null
    const arQuote = quoteAudienceResonanceCredits({ sceneCount, tierName: userTier })
    const arCreditCost = arQuote.credits

    if (userId) {
      const hasCredits = await CreditService.ensureCredits(userId, arCreditCost)
      if (!hasCredits) {
        return NextResponse.json(
          {
            error: 'Insufficient credits for Audience Resonance analysis',
            required: arCreditCost,
            operation: 'audience_resonance_analysis',
          },
          { status: 402 }
        )
      }
    }

    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, {
      projectId,
      userIdOrEmail: userId,
    })

    const audienceResonance = await runAudienceResonance({
      script,
      targetDemographic,
      format,
      contentIntent,
      vertical,
      genre,
      treatment,
      previousScores,
      baseScriptUpdatedAt,
      languageBlock: localeDirective(storyLocale, {
        properNouns: buildProperNounGlossary(
          { characters: script.characters ?? [] },
          properNouns
        ),
        note: 'The JSON keys and the "priority" values stay exactly as specified; "name" and "category" values are labels shown to the reader and should be localized.',
      }),
    })

    if (userId) {
      await CreditService.charge(userId, arCreditCost, 'ai_usage', null, {
        operation: 'audience_resonance_analysis',
        projectId,
        sceneCount: script.scenes?.length || 0,
        overallScore: audienceResonance.overallScore,
        modelId: audienceResonance.modelId,
        providerUsd: arQuote.providerUsd,
      })
      console.log(
        '[Script Review] Charged',
        arCreditCost,
        'credits to user:',
        userId
      )
    }

    console.log(
      `[Script Review] Complete — score ${audienceResonance.overallScore}, ` +
        `${audienceResonance.coverage?.analyzedScenes}/${audienceResonance.coverage?.totalScenes} scenes, ` +
        `model ${audienceResonance.modelId}${audienceResonance.requestedModelId !== audienceResonance.modelId ? ` (requested ${audienceResonance.requestedModelId})` : ''}`
    )

    return NextResponse.json({
      success: true,
      audienceResonance,
      // Backward compatibility with the pre-refactor response shape.
      audience: {
        overallScore: audienceResonance.overallScore,
        categories: audienceResonance.categories,
        analysis: audienceResonance.analysis,
        strengths: audienceResonance.strengths,
        improvements: audienceResonance.improvements,
        recommendations: audienceResonance.recommendations,
        generatedAt: audienceResonance.generatedAt,
      },
      director: null,
      generatedAt: new Date().toISOString(),
      creditsUsed: userId ? arCreditCost : 0,
    })
  } catch (error: any) {
    console.error('[Script Review] Error:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to generate reviews' },
      { status: 500 }
    )
  }
}
