import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { CreditService } from '@/services/CreditService'
import { BLUEPRINT_CREDITS } from '@/lib/credits/creditCosts'
import { strictJsonPromptSuffix, safeParseJsonFromText } from '@/lib/safeJson'
import { generateText } from '@/lib/vertexai/gemini'
import { resolveExistingContentStoryLocale } from '@/i18n/server/storyLocale'
import { buildProperNounGlossary, localeDirective } from '@/lib/prompts/localeDirective'
import { getGeminiTextModel } from '@/lib/config/modelConfig'
import { validateRevisionRequest } from '@/lib/treatment/blueprintRequestValidation'
import { CREATOR_DIRECTION_IS_INTENT } from '@/lib/treatment/blueprintRevisionPrompts'
import { MAX_BEATS } from '@/lib/treatment/blueprintRevisionTypes'
import {
  buildRuntimeLockPromptDirective,
  deriveRuntimeFieldsFromBeats,
  enforceTargetRuntimeOnBeats,
  resolveRuntimeLock,
} from '@/lib/treatment/duration'
import {
  type ContentIntent,
  getIntentRevisionGuardrail,
  resolveContentIntent,
} from '@/lib/content/contentIntent'
import { loadProjectSeriesBlueprintContext } from '@/lib/series/loadProjectSeriesContext'

const BLUEPRINT_REFINE_CREDIT_COST = BLUEPRINT_CREDITS.BLUEPRINT_REFINE // 10 credits

/**
 * Section-aware Blueprint Refinement API
 * 
 * Takes an existing treatment variant and refines specific sections
 * based on user instructions while preserving the rest of the content.
 */

type SectionType = 'core' | 'story' | 'tone' | 'beats' | 'characters'

interface RefineRequest {
  variant: Record<string, unknown>
  section: SectionType
  instructions: string
  contentIntent?: ContentIntent
  projectId?: string
  /** Language to refine in; resolved server-side when omitted. */
  storyLocale?: string
}

// Section-specific field mappings for targeted refinement
const SECTION_FIELDS: Record<SectionType, string[]> = {
  core: ['title', 'logline', 'genre', 'format_length', 'target_audience'],
  story: ['synopsis', 'setting', 'protagonist', 'antagonist', 'act_breakdown'],
  tone: ['tone', 'tone_description', 'style', 'artStyle', 'aspectRatio', 'visual_style', 'themes', 'mood_references', 'scriptCraft', 'scriptCraftNotes'],
  beats: ['beats', 'total_duration_seconds', 'estimatedDurationMinutes'],
  characters: ['character_descriptions']
}

// Section-specific prompting context (fiction defaults)
const FICTION_SECTION_CONTEXT: Record<SectionType, string> = {
  core: `You are refining the CORE IDENTIFYING INFORMATION of a film treatment.
Focus on: title, logline, genre, format/length, and target audience.
Keep the logline punchy (1-2 sentences max). Ensure genre and format are industry-standard terms.`,

  story: `You are refining the STORY SETUP of a film treatment.
Focus on: synopsis, setting, protagonist, antagonist, and act breakdown.
Maintain narrative coherence. The synopsis should be compelling but concise.
Ensure protagonist/antagonist descriptions include clear motivations.`,

  tone: `You are refining the TONE & STYLE of a film treatment.
Focus on: tone, visual style, themes, and mood references.
Be specific about visual language. Reference comparable films/shows when helpful.
Themes should be thematically rich but not preachy.`,

  beats: `You are refining the STORY BEATS of a film treatment.
Focus on: beat titles, intents, durations, and synopses.
Ensure beats flow logically and total duration is realistic.
Each beat should have clear dramatic purpose.

CRITICAL CONSTRAINTS:
- Maximum ${MAX_BEATS} beats total
- Return the COMPLETE ordered beat array, never a subset
- Do NOT consolidate or drop beats to shorten the response; a long-form beat
  sheet must survive this edit at full length
- Preserve existing beat structure where possible`,

  characters: `You are refining the CHARACTER DESCRIPTIONS of a film treatment.
Focus on: character names, descriptions, appearance, and psychological depth.
Characters should feel three-dimensional with clear visual identity.
Include physical descriptions suitable for image generation.`
}

function getSectionContext(section: SectionType, intent: ContentIntent): string {
  if (intent === 'informational') {
    const map: Record<SectionType, string> = {
      core: `You are refining CORE IDENTIFYING INFORMATION for informational content.
Focus on: title, logline/thesis, genre, format/length, and target audience.
Do NOT invent fictional characters or plot.`,
      story: `You are refining the CONTENT SETUP for informational/non-fiction content.
Focus on: synopsis, setting, host/subject (protagonist field), core challenge (antagonist field).
Maintain factual coherence. Do NOT add fictional drama or invented characters.`,
      tone: FICTION_SECTION_CONTEXT.tone,
      beats: `You are refining CONTENT SEGMENTS/BEATS for informational content.
Focus on: segment titles, learning objectives, durations, and synopses.
Ensure logical information flow. Maximum ${MAX_BEATS} segments.
Return the COMPLETE ordered array — do NOT drop segments to shorten the response.`,
      characters: `You are refining SUBJECT/HOST/EXPERT PROFILES.
Focus on: names, roles, expertise, and visual identity for real participants.
Do NOT invent fictional characters.`,
    }
    return map[section]
  }

  if (intent === 'commercial') {
    const map: Record<SectionType, string> = {
      core: `You are refining CORE IDENTIFYING INFORMATION for commercial content.
Focus on: title, value proposition hook, genre, format, target audience.`,
      story: `You are refining the PERSUASION SETUP for commercial content.
Focus on: synopsis, setting, presenter (protagonist field), pain point (antagonist field).
Structure for problem → solution → proof → CTA. Do NOT convert into fictional narrative.`,
      tone: FICTION_SECTION_CONTEXT.tone,
      beats: `You are refining COMMERCIAL BEATS.
Focus on: problem, solution, proof, CTA segments. Maximum ${MAX_BEATS} beats.
Return the COMPLETE ordered array — do NOT drop beats to shorten the response.`,
      characters: `You are refining PRESENTER/CUSTOMER PROFILES for commercial content.`,
    }
    return map[section]
  }

  if (intent === 'conversational') {
    const map: Record<SectionType, string> = {
      core: FICTION_SECTION_CONTEXT.core,
      story: `You are refining CONVERSATIONAL CONTENT SETUP.
Focus on: synopsis, host (protagonist field), tension topic (antagonist field), segment flow.
Do NOT invent fictional plot.`,
      tone: FICTION_SECTION_CONTEXT.tone,
      beats: `You are refining CONVERSATION SEGMENTS. Maximum ${MAX_BEATS} segments with clear takeaways.
Return the COMPLETE ordered array — do NOT drop segments to shorten the response.`,
      characters: `You are refining HOST/GUEST PROFILES for conversational content.`,
    }
    return map[section]
  }

  return FICTION_SECTION_CONTEXT[section]
}

export async function POST(request: NextRequest) {
  try {
    // Get session and user ID for credit charging
    const session = await getServerSession(authOptions as any).catch(() => null)
    const userId = (session?.user as any)?.id
    if (!userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 })
    }

    const body: RefineRequest = await request.json()
    const { variant, section, instructions, contentIntent: bodyIntent } = body
    const contentIntent =
      bodyIntent ?? resolveContentIntent(String(variant.genre || ''))

    if (!variant) {
      return NextResponse.json(
        { success: false, message: 'variant is required' },
        { status: 400 }
      )
    }

    if (!section || !SECTION_FIELDS[section]) {
      return NextResponse.json(
        { success: false, message: 'Valid section is required (core, story, tone, beats, characters)' },
        { status: 400 }
      )
    }

    if (!instructions?.trim()) {
      return NextResponse.json(
        { success: false, message: 'instructions are required' },
        { status: 400 }
      )
    }

    // The dialog blocks these client-side, but that is bypassable and this route
    // charges credits, so reject blockers before touching the credit balance.
    // Scope mismatch is only a warning, so a focused edit is still allowed here.
    const blockers = validateRevisionRequest({
      intentText: instructions,
      focusScope: section,
      variant,
    }).filter((issue) => issue.severity === 'blocker')

    if (blockers.length > 0) {
      return NextResponse.json(
        { success: false, message: blockers[0].message, code: blockers[0].code },
        { status: 400 }
      )
    }

    // Extract only the relevant fields for this section
    const sectionFields = SECTION_FIELDS[section]
    const sectionData: Record<string, unknown> = {}
    for (const field of sectionFields) {
      if (variant[field] !== undefined) {
        sectionData[field] = variant[field]
      }
    }

    // Bound the beats payload without shortening the sheet: a 10-beat window cut
    // a long-form blueprint down before the model ever saw it, so the "complete
    // array" it returned was already missing the tail.
    if (section === 'beats' && Array.isArray(sectionData.beats)) {
      const beats = sectionData.beats as Array<Record<string, unknown>>
      sectionData.beats = beats.slice(0, MAX_BEATS).map((b, i) => ({
        title: b.title || `Beat ${i + 1}`,
        intent: b.intent || '',
        minutes: b.minutes || 0,
        synopsis: typeof b.synopsis === 'string' ? b.synopsis.substring(0, 600) : '',
        ...(b.eraOrAge ? { eraOrAge: b.eraOrAge } : {}),
        ...(Array.isArray(b.characters) && b.characters.length > 0 ? { characters: b.characters } : {}),
      }))
    }

    // Section-specific output budgets. Beats must emit a whole array, so the
    // former 2048 cap truncated the tail and dropped beats; the OOM these caps
    // were guarding against was an unbounded loop in safeParseJsonFromText.
    const maxTokens = section === 'beats' ? 16384 :
                      section === 'characters' ? 6144 : 6144

    // Revisions follow the language the stored blueprint was stamped in, not
    // the interface language. Reading the studio in Spanish used to rewrite
    // English treatments into Spanish one apply at a time.
    const { storyLocale, properNouns } = await resolveExistingContentStoryLocale({
      explicit: body.storyLocale,
      projectId: body.projectId,
      userIdOrEmail: userId,
    })
    const languageBlock = localeDirective(storyLocale, {
      properNouns: buildProperNounGlossary(
        { characters: (variant.character_descriptions as any[]) ?? [] },
        properNouns.concat(String(variant.title ?? ''))
      ),
    })

    const runtimeLock = resolveRuntimeLock(variant, instructions)
    const runtimeLockBlock =
      section === 'beats'
        ? buildRuntimeLockPromptDirective(
            runtimeLock,
            Array.isArray(variant.beats) ? variant.beats.length : undefined
          )
        : ''

    const seriesContext = await loadProjectSeriesBlueprintContext(body.projectId)
    const seriesLockBlock = seriesContext?.promptBlock ? `\n${seriesContext.promptBlock}\n` : ''

    const prompt = `${getSectionContext(section, contentIntent)}

${getIntentRevisionGuardrail(contentIntent)}
${CREATOR_DIRECTION_IS_INTENT}${seriesLockBlock}
${runtimeLockBlock ? `${runtimeLockBlock}\n` : ''}${languageBlock}

You are an expert content blueprint editor. REWRITE the specified fields to achieve what the creator is after.

CRITICAL: You are REPLACING content, NOT appending to it.
- Return a COMPLETE replacement for each field you modify
- Do NOT concatenate new text with existing content
- Do NOT preserve the original text unless explicitly asked to keep specific parts
- The output is a refined VERSION of the field, not the old text with more bolted on

CURRENT SECTION DATA:
${JSON.stringify(sectionData, null, 2)}

CREATOR DIRECTION (INTENT):
${instructions}

FULL TREATMENT CONTEXT (read-only, for reference):
Title: ${variant.title || 'Untitled'}
Logline: ${variant.logline || 'No logline'}
Genre: ${variant.genre || 'Unspecified'}

IMPORTANT:
- Only modify fields within this section: ${sectionFields.join(', ')}
- Return ONLY the modified fields as a JSON object
- Maintain consistency with the overall treatment
- If a field doesn't need changes, you may omit it from the response
- REPLACE field content entirely - do not append or concatenate

${strictJsonPromptSuffix}`

    // Check credits before AI generation
    const hasCredits = await CreditService.ensureCredits(userId, BLUEPRINT_REFINE_CREDIT_COST)
    if (!hasCredits) {
      const breakdown = await CreditService.getCreditBreakdown(userId).catch(() => null)
      return NextResponse.json({
        success: false,
        message: 'Insufficient credits',
        creditsRequired: BLUEPRINT_REFINE_CREDIT_COST,
        creditsAvailable: breakdown?.total_credits ?? 0
      }, { status: 402 })
    }

    console.log(`[Refine Treatment] Refining section "${section}" with instructions: ${instructions.substring(0, 100)}...`)
    console.log(`[Refine Treatment] Using maxTokens: ${maxTokens} for section: ${section}`)
    
    const result = await generateText(prompt, {
      model: getGeminiTextModel('flash'),
      temperature: 0.3,
      maxOutputTokens: maxTokens,
      thinkingLevel: 'medium',
      responseMimeType: 'application/json',
      timeoutMs: 100_000,
    })

    const generatedText = result?.text || '{}'
    const parsed = safeParseJsonFromText(generatedText)

    if (!parsed || typeof parsed !== 'object') {
      console.error('[Refine Treatment] Failed to parse response:', generatedText)
      return NextResponse.json(
        { success: false, message: 'Failed to parse refinement response' },
        { status: 500 }
      )
    }

    // Filter to only return fields that belong to this section
    const filteredDraft: Record<string, unknown> = {}
    for (const field of sectionFields) {
      if (parsed[field] !== undefined) {
        filteredDraft[field] = parsed[field]
      }
    }

    if (Array.isArray(filteredDraft.beats) && runtimeLock.mode !== 'unlocked') {
      filteredDraft.beats = enforceTargetRuntimeOnBeats(
        filteredDraft.beats as Array<Record<string, unknown>>,
        runtimeLock.targetMinutes
      )
    }

    // Runtime is derived from the beats, not authored by the model. format_length
    // is a core field so it survives neither the model's scope nor the filter
    // above, which left the Format chip showing the pre-edit runtime.
    const derivedRuntime = deriveRuntimeFieldsFromBeats(filteredDraft.beats)
    if (derivedRuntime) {
      Object.assign(filteredDraft, derivedRuntime)
    }

    console.log(`[Refine Treatment] Successfully refined ${Object.keys(filteredDraft).length} fields in section "${section}"`)

    // Charge credits after successful refinement
    await CreditService.charge(userId, BLUEPRINT_REFINE_CREDIT_COST, 'ai_usage', null, {
      operation: 'blueprint_refine',
      section,
    })
    console.log(`[Refine Treatment] Charged ${BLUEPRINT_REFINE_CREDIT_COST} credits to user ${userId}`)

    return NextResponse.json({
      success: true,
      draft: filteredDraft,
      section,
      fieldsUpdated: Object.keys(filteredDraft),
      creditsUsed: BLUEPRINT_REFINE_CREDIT_COST
    })

  } catch (error) {
    console.error('[Refine Treatment] Error:', error)
    return NextResponse.json(
      { success: false, message: 'Failed to refine treatment section' },
      { status: 500 }
    )
  }
}
