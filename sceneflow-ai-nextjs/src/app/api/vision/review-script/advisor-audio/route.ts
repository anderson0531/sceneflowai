import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { isGeminiTtsConfigured } from '@/lib/tts/geminiFlashTts'
import { DEFAULT_GEMINI_TTS_MODEL } from '@/lib/tts/blueprintTtsConstants'
import { resolveGeminiTtsLanguageCode } from '@/lib/tts/googleTtsLocale'
import {
  buildAssistantSceneDirection,
  buildAssistantSystemInstruction,
  resolveAssistant,
  type AdvisorBriefingSection,
} from '@/lib/tts/productionAssistants'
import {
  buildAdvisorNarrationScript,
  type AdvisorNarrationReviewInput,
} from '@/lib/script/audienceResonance/advisorNarration'
import {
  ADVISOR_NARRATION_STYLE_VERSION,
  generateAdvisorSpokenScript,
  synthesizeAdvisorAudio,
} from '@/lib/script/audienceResonance/advisorAudioServer'
import {
  findCachedNarrationAudio,
  hashNarrationAudio,
  storeNarrationAudio,
} from '@/lib/blueprint/narrationAudioCache'
import { AUDIO_CREDITS } from '@/lib/credits/creditCosts'
import { executeMeteredProviderCall } from '@/lib/credits/meteredGateway'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const VALID_SECTIONS = new Set<Exclude<AdvisorBriefingSection, 'preview'>>([
  'overview',
  'briefing',
  'analysis',
  'strengths',
  'improvements',
  'recommendations',
])

function isValidInternalRequest(request: NextRequest): boolean {
  const apiSecret = process.env.INTERNAL_API_SECRET?.trim()
  const jobSecret = process.env.INTERNAL_JOB_SECRET?.trim()
  const apiKeyHeader = request.headers.get('x-internal-api-key')?.trim()
  const jobHeader = request.headers.get('x-internal-job')?.trim()
  if (apiSecret && apiKeyHeader && apiKeyHeader === apiSecret) return true
  if (jobSecret && jobHeader && jobHeader === jobSecret) return true
  return false
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    const sessionUserId = session?.user?.id || session?.user?.email || null
    const isInternal = isValidInternalRequest(request)

    if (!sessionUserId && !isInternal) {
      return NextResponse.json(
        { error: 'Unauthorized', code: 'AUTH_REQUIRED' },
        { status: 401 }
      )
    }

    if (!isGeminiTtsConfigured()) {
      return NextResponse.json({ error: 'TTS not configured' }, { status: 503 })
    }

    const body = await request.json().catch(() => ({}))
    const sectionRaw = typeof body?.section === 'string' ? body.section.trim() : 'analysis'
    const section: Exclude<AdvisorBriefingSection, 'preview'> = VALID_SECTIONS.has(
      sectionRaw as Exclude<AdvisorBriefingSection, 'preview'>
    )
      ? (sectionRaw as Exclude<AdvisorBriefingSection, 'preview'>)
      : 'analysis'

    const assistant = resolveAssistant(
      typeof body?.assistantId === 'string' && body.assistantId.trim()
        ? body.assistantId
        : typeof body?.voiceId === 'string'
          ? body.voiceId
          : undefined
    )
    const language =
      typeof body?.language === 'string' && body.language.trim() ? body.language.trim() : 'en'
    const languageCode = resolveGeminiTtsLanguageCode(language)
    const directorName =
      typeof body?.directorName === 'string' && body.directorName.trim()
        ? body.directorName.trim().slice(0, 48)
        : undefined
    const scriptTitle =
      typeof body?.scriptTitle === 'string' && body.scriptTitle.trim()
        ? body.scriptTitle.trim().slice(0, 120)
        : undefined
    const projectId = typeof body?.projectId === 'string' ? body.projectId : null
    const forceRegenerate = Boolean(body?.forceRegenerate)
    const rawText = typeof body?.rawText === 'string' ? body.rawText.trim() : undefined

    const reviewData: AdvisorNarrationReviewInput =
      body?.reviewData && typeof body.reviewData === 'object'
        ? (body.reviewData as AdvisorNarrationReviewInput)
        : {}

    const baseDraft = buildAdvisorNarrationScript(reviewData, section, {
      assistant,
      directorName,
      scriptTitle,
      language,
    })

    if (!baseDraft && !rawText) {
      return NextResponse.json(
        { error: 'No analysis content available to narrate' },
        { status: 400 }
      )
    }

    const model = process.env.GEMINI_TTS_MODEL?.trim() || DEFAULT_GEMINI_TTS_MODEL
    const systemInstruction = buildAssistantSystemInstruction(assistant, { directorName })
    const sceneDirection = buildAssistantSceneDirection(section, {
      directorName,
      scriptTitle,
      overallScore: reviewData.overallScore,
    })

    const cacheKey = hashNarrationAudio({
      styleVersion: `${ADVISOR_NARRATION_STYLE_VERSION}:${section}:${assistant.id}`,
      text: rawText || baseDraft,
      voiceId: assistant.voiceId,
      directorNotes: systemInstruction,
      sceneDirection,
      languageCode,
      model,
    })
    const pathname = `audio/ar-advisor-narration/${cacheKey}.mp3`

    if (!forceRegenerate) {
      const cachedUrl = await findCachedNarrationAudio(pathname)
      if (cachedUrl) {
        return NextResponse.json({
          url: cachedUrl,
          cached: true,
          assistantId: assistant.id,
          voiceId: assistant.voiceId,
        })
      }
    }

    const billingUserId =
      sessionUserId || (isInternal && typeof body?.userId === 'string' ? body.userId : null)

    const estimatedChars = (rawText || baseDraft).length
    const reserveCredits = Math.max(
      AUDIO_CREDITS.VOICE_PREVIEW,
      Math.ceil(estimatedChars / 500) * AUDIO_CREDITS.DIALOGUE_PER_LINE
    )

    const executePipeline = async () => {
      const { spokenText, polishedByLlm } = await generateAdvisorSpokenScript({
        section,
        assistant,
        review: reviewData,
        rawText,
        language,
        directorName,
        scriptTitle,
      })

      const synthesis = await synthesizeAdvisorAudio({
        spokenText,
        section,
        assistantIdOrVoiceId: assistant.id,
        language,
        directorName,
        scriptTitle,
        overallScore: reviewData.overallScore,
        signal: request.signal,
      })

      return {
        buffer: synthesis.buffer,
        spokenChars: spokenText.length,
        polishedByLlm,
        voiceId: synthesis.voiceId,
      }
    }

    let result: Awaited<ReturnType<typeof executePipeline>>
    if (billingUserId) {
      const metered = await executeMeteredProviderCall({
        userId: billingUserId,
        projectId,
        route: '/api/vision/review-script/advisor-audio',
        provider: 'vertex',
        model: 'gemini-tts',
        operation: 'ar_advisor_narration_tts',
        flatCredits: reserveCredits,
        estimatedCogsUsd: Math.max(0.002, (estimatedChars / 1000) * 0.022),
        meta: {
          section,
          assistantId: assistant.id,
          voiceId: assistant.voiceId,
          languageCode,
          charCount: estimatedChars,
        },
        execute: executePipeline,
        resolveSettlement: (res) => ({
          finalCredits: Math.max(
            AUDIO_CREDITS.VOICE_PREVIEW,
            Math.ceil(res.spokenChars / 500) * AUDIO_CREDITS.DIALOGUE_PER_LINE
          ),
          estimatedCogsUsd: Math.max(0.002, (res.spokenChars / 1000) * 0.022),
          meta: {
            section,
            assistantId: assistant.id,
            voiceId: res.voiceId,
            polishedByLlm: res.polishedByLlm,
          },
        }),
      })
      result = metered.result
    } else {
      result = await executePipeline()
    }

    if (!result.buffer.length) {
      return NextResponse.json({ error: 'TTS returned empty audio' }, { status: 500 })
    }

    const storedUrl = await storeNarrationAudio(pathname, result.buffer)
    if (storedUrl) {
      return NextResponse.json({
        url: storedUrl,
        cached: false,
        assistantId: assistant.id,
        voiceId: result.voiceId,
      })
    }

    return new Response(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-store',
      },
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    if (message === 'INSUFFICIENT_CREDITS') {
      return NextResponse.json(
        { error: 'Insufficient credits', code: 'INSUFFICIENT_CREDITS' },
        { status: 402 }
      )
    }
    console.error('[AR Advisor Audio] Error:', message)
    return NextResponse.json(
      { error: 'Advisor narration failed', details: message },
      { status: 500 }
    )
  }
}
