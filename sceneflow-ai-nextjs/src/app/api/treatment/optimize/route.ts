import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { CreditService } from '@/services/CreditService'
import { BLUEPRINT_CREDITS } from '@/lib/credits/creditCosts'
import { strictJsonPromptSuffix, safeParseJsonFromText } from '@/lib/safeJson'
import { generateText } from '@/lib/vertexai/gemini'
import { loadSeriesContinuityContext } from '@/lib/series/continuityContext'
import { resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import { buildProperNounGlossary, localeDirective } from '@/lib/prompts/localeDirective'
import type { AudienceResonanceAnalysis } from '@/lib/types/audienceResonance'
import {
  type ContentIntent,
  getIntentRevisionGuardrail,
  resolveContentIntent,
} from '@/lib/content/contentIntent'
import { MAX_BEATS } from '@/lib/treatment/blueprintRevisionTypes'
import {
  buildRuntimeLockPromptDirective,
  deriveRuntimeFieldsFromBeats,
  enforceTargetRuntimeOnBeats,
  resolveRuntimeLock,
} from '@/lib/treatment/duration'

const BLUEPRINT_OPTIMIZE_CREDIT_COST = BLUEPRINT_CREDITS.BLUEPRINT_OPTIMIZE // 15 credits

/**
 * Blueprint Optimization API
 * 
 * Rewrites (not appends) treatment sections for clarity, effectiveness, and consistency.
 * Uses AR analysis context to guide optimization priorities.
 */

interface OptimizeRequest {
  variant: Record<string, unknown>
  previousAnalysis?: AudienceResonanceAnalysis | null
  focusAreas?: ('clarity' | 'pacing' | 'character' | 'tone' | 'commercial')[]
  /** Series ID if this treatment belongs to a series episode */
  seriesId?: string
  /** Episode number within the series */
  episodeNumber?: number
  contentIntent?: ContentIntent
  projectId?: string
  storyLocale?: string
}

interface OptimizedSection {
  title?: string
  logline?: string
  synopsis?: string
  tone_description?: string
  protagonist?: string
  antagonist?: string
  setting?: string
  themes?: string[]
  visual_style?: string
  beats?: Array<{
    title: string
    intent?: string
    minutes?: number
    synopsis?: string
  }>
  total_duration_seconds?: number
  estimatedDurationMinutes?: number
  format_length?: string
}

export async function POST(request: NextRequest) {
  try {
    // Get session and user ID for credit charging
    const session = await getServerSession(authOptions as any).catch(() => null)
    const userId = (session?.user as any)?.id
    if (!userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 })
    }

    const body: OptimizeRequest = await request.json()
    const { variant, previousAnalysis, focusAreas = ['clarity', 'pacing', 'character'], seriesId, episodeNumber, contentIntent: bodyIntent } = body
    const contentIntent =
      bodyIntent ?? resolveContentIntent(String(variant.genre || ''))

    if (!variant) {
      return NextResponse.json(
        { success: false, message: 'variant is required' },
        { status: 400 }
      )
    }

    // Load series continuity context if this is a series episode
    let seriesContinuityBlock = ''
    if (seriesId && episodeNumber) {
      try {
        const continuityCtx = await loadSeriesContinuityContext(seriesId, episodeNumber)
        if (continuityCtx) {
          seriesContinuityBlock = continuityCtx.continuityPromptBlock
          console.log(`[Optimize Blueprint] Series continuity loaded: Ep ${episodeNumber}, ${continuityCtx.activeStoryThreads.length} threads`)
        }
      } catch (err) {
        console.warn('[Optimize Blueprint] Failed to load series continuity:', err)
      }
    }

    // Check credits before AI generation
    const hasCredits = await CreditService.ensureCredits(userId, BLUEPRINT_OPTIMIZE_CREDIT_COST)
    if (!hasCredits) {
      const breakdown = await CreditService.getCreditBreakdown(userId).catch(() => null)
      return NextResponse.json({
        success: false,
        message: 'Insufficient credits',
        creditsRequired: BLUEPRINT_OPTIMIZE_CREDIT_COST,
        creditsAvailable: breakdown?.total_credits ?? 0
      }, { status: 402 })
    }

    // Build context from previous analysis
    const analysisContext = previousAnalysis ? `
PREVIOUS AUDIENCE RESONANCE ANALYSIS:
- Overall Score: ${previousAnalysis.greenlightScore?.score || 'N/A'}/100
- Strengths: ${previousAnalysis.insights?.filter(i => i.status === 'strength').map(i => i.title).join(', ') || 'None identified'}
- Weaknesses: ${previousAnalysis.insights?.filter(i => i.status === 'weakness').map(i => i.title).join(', ') || 'None identified'}
- Axis Scores:
  * Originality: ${previousAnalysis.axes?.find(a => a.id === 'originality')?.score || 'N/A'}
  * Character Depth: ${previousAnalysis.axes?.find(a => a.id === 'character-depth')?.score || 'N/A'}
  * Pacing: ${previousAnalysis.axes?.find(a => a.id === 'pacing')?.score || 'N/A'}
  * Genre Fidelity: ${previousAnalysis.axes?.find(a => a.id === 'genre-fidelity')?.score || 'N/A'}
  * Commercial Viability: ${previousAnalysis.axes?.find(a => a.id === 'commercial-viability')?.score || 'N/A'}

Use this analysis to prioritize which areas need the most improvement while preserving strengths.
` : ''

    // Focus area instructions
    const focusInstructions = focusAreas.map(area => {
      switch (area) {
        case 'clarity':
          return '- CLARITY: Ensure every sentence is clear, concise, and purposeful. Remove redundancy and vague language.'
        case 'pacing':
          return contentIntent === 'fiction'
            ? '- PACING: Ensure beats flow naturally with proper escalation. Each beat should have clear dramatic purpose.'
            : '- PACING: Ensure segments flow logically with clear progression toward takeaways or CTA.'
        case 'character':
          return contentIntent === 'fiction'
            ? '- CHARACTER: Deepen protagonist/antagonist motivations. Make character descriptions more vivid and specific.'
            : contentIntent === 'commercial'
              ? '- PERSONAS: Strengthen presenter/customer persona and pain point clarity.'
              : '- PARTICIPANTS: Deepen host/subject/expert credibility and role clarity.'
        case 'tone':
          return '- TONE: Ensure consistent tone throughout. Make visual style descriptions more specific and evocative.'
        case 'commercial':
          return contentIntent === 'fiction'
            ? '- COMMERCIAL: Strengthen marketable hooks. Ensure logline is punchy and genre conventions are satisfied.'
            : '- AUDIENCE FIT: Strengthen relevance, proof points, and takeaway/CTA clarity.'
        default:
          return ''
      }
    }).join('\n')

    // Extract current treatment data
    const currentData = {
      title: variant.title || '',
      logline: variant.logline || '',
      synopsis: variant.synopsis || '',
      genre: variant.genre || '',
      format_length: variant.format_length || '',
      estimatedDurationMinutes: variant.estimatedDurationMinutes,
      total_duration_seconds: variant.total_duration_seconds,
      tone_description: variant.tone_description || variant.tone || '',
      protagonist: variant.protagonist || '',
      antagonist: variant.antagonist || '',
      setting: variant.setting || '',
      themes: variant.themes || [],
      visual_style: variant.visual_style || '',
      beats: Array.isArray(variant.beats) 
        ? (variant.beats as Array<Record<string, unknown>>).slice(0, MAX_BEATS).map((b, i) => ({
            title: b.title || `Beat ${i + 1}`,
            intent: b.intent || '',
            minutes: b.minutes || 0,
            synopsis: typeof b.synopsis === 'string' ? b.synopsis.substring(0, 500) : ''
          }))
        : []
    }

    const runtimeLock = resolveRuntimeLock(variant, null)
    const runtimeLockBlock = buildRuntimeLockPromptDirective(
      runtimeLock,
      Array.isArray(variant.beats) ? variant.beats.length : undefined
    )

    // An optimization pass rewrites every field, so without the directive it
    // would quietly translate the whole blueprint back into English.
    const { storyLocale, properNouns } = await resolveRequestStoryLocale(request, {
      explicit: body.storyLocale,
      projectId: body.projectId,
      seriesId,
      userIdOrEmail: userId,
    })
    const languageBlock = localeDirective(storyLocale, {
      properNouns: buildProperNounGlossary(
        { characters: (variant.character_descriptions as any[]) ?? [] },
        [...properNouns, String(variant.title ?? '')]
      ),
    })

    const editorRole =
      contentIntent === 'fiction'
        ? 'expert film treatment editor and story consultant'
        : contentIntent === 'commercial'
          ? 'expert commercial video strategist'
          : contentIntent === 'conversational'
            ? 'expert podcast/interview content producer'
            : 'expert informational content producer'

    const prompt = `You are an ${editorRole}. Your task is to REWRITE and OPTIMIZE the following blueprint for maximum clarity, effectiveness, and audience fit.

${getIntentRevisionGuardrail(contentIntent)}

CRITICAL INSTRUCTIONS:
- You are REWRITING, not appending. Return complete replacements for each field.
- Preserve the core creative vision, but elevate the execution.
- Keep the same overall length - don't expand sections unnecessarily.
- Make every word count - eliminate fluff and redundancy.

OPTIMIZATION FOCUS AREAS:
${focusInstructions}

${analysisContext}

${seriesContinuityBlock ? `SERIES CONTINUITY CONTEXT (preserve consistency with previous episodes):
${seriesContinuityBlock}
` : ''}CURRENT TREATMENT:
${JSON.stringify(currentData, null, 2)}

YOUR TASK:
Rewrite the treatment with these improvements:
1. Sharpen the logline/thesis to be punchy and memorable (1-2 sentences max)
2. Tighten the synopsis for clarity and impact
3. ${contentIntent === 'fiction' ? 'Enhance protagonist/antagonist descriptions with clear motivations and visual details' : 'Strengthen host/subject/presenter and core challenge/pain point fields'}
4. Improve beat synopses for better pacing and progression
5. Refine tone_description and visual_style for specificity

Return a JSON object with ALL fields rewritten and optimized. Include all fields even if minimal changes were needed.

CONSTRAINTS:
- Maximum ${MAX_BEATS} beats (preserve the full beat sheet length — do NOT drop beats)
- ${runtimeLockBlock || 'Preserve the blueprint runtime and beat durations.'}
- Each beat synopsis: 1-3 sentences
- Synopsis: 150-300 words
- Logline: 1-2 punchy sentences
- Maintain the original genre and core premise
${languageBlock}
${strictJsonPromptSuffix}`

    console.log('[Optimize Blueprint] Starting optimization with focus areas:', focusAreas)

    const result = await generateText(prompt, {
      model: 'gemini-2.5-flash',
      temperature: 0.4, // Slightly creative but controlled
      maxOutputTokens: 12288,
      thinkingBudget: 0 // Disable thinking mode
    })

    const generatedText = result?.text || '{}'
    const parsed = safeParseJsonFromText(generatedText)

    if (!parsed || typeof parsed !== 'object') {
      console.error('[Optimize Blueprint] Failed to parse response:', generatedText)
      return NextResponse.json(
        { success: false, message: 'Failed to parse optimization response' },
        { status: 500 }
      )
    }

    // Validate and clean the response
    const optimizedDraft: OptimizedSection = {}
    
    if (parsed.title) optimizedDraft.title = String(parsed.title)
    if (parsed.logline) optimizedDraft.logline = String(parsed.logline)
    if (parsed.synopsis) optimizedDraft.synopsis = String(parsed.synopsis)
    if (parsed.tone_description) optimizedDraft.tone_description = String(parsed.tone_description)
    if (parsed.protagonist) optimizedDraft.protagonist = String(parsed.protagonist)
    if (parsed.antagonist) optimizedDraft.antagonist = String(parsed.antagonist)
    if (parsed.setting) optimizedDraft.setting = String(parsed.setting)
    if (parsed.visual_style) optimizedDraft.visual_style = String(parsed.visual_style)
    if (Array.isArray(parsed.themes)) optimizedDraft.themes = parsed.themes.map(String)
    if (Array.isArray(parsed.beats)) {
      let normalizedBeats = parsed.beats.slice(0, MAX_BEATS).map((b: any) => ({
        title: String(b.title || ''),
        intent: String(b.intent || ''),
        minutes: Number(b.minutes) || 0,
        synopsis: String(b.synopsis || '').substring(0, 500)
      }))
      if (runtimeLock.mode !== 'unlocked') {
        normalizedBeats = enforceTargetRuntimeOnBeats(
          normalizedBeats,
          runtimeLock.targetMinutes
        )
      }
      optimizedDraft.beats = normalizedBeats
      const derivedRuntime = deriveRuntimeFieldsFromBeats(normalizedBeats)
      if (derivedRuntime) {
        optimizedDraft.total_duration_seconds = derivedRuntime.total_duration_seconds
        optimizedDraft.estimatedDurationMinutes = derivedRuntime.estimatedDurationMinutes
        optimizedDraft.format_length = derivedRuntime.format_length
      }
    }

    console.log('[Optimize Blueprint] Successfully optimized', Object.keys(optimizedDraft).length, 'fields')

    // Charge credits after successful optimization
    await CreditService.charge(userId, BLUEPRINT_OPTIMIZE_CREDIT_COST, 'ai_usage', null, {
      operation: 'blueprint_optimize',
    })
    console.log(`[Optimize Blueprint] Charged ${BLUEPRINT_OPTIMIZE_CREDIT_COST} credits to user ${userId}`)

    return NextResponse.json({
      success: true,
      optimizedDraft,
      fieldsUpdated: Object.keys(optimizedDraft),
      focusAreas,
      creditsUsed: BLUEPRINT_OPTIMIZE_CREDIT_COST
    })

  } catch (error) {
    console.error('[Optimize Blueprint] Error:', error)
    return NextResponse.json(
      { success: false, message: 'Failed to optimize treatment' },
      { status: 500 }
    )
  }
}
