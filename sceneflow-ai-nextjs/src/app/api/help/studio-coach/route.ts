import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { generateText } from '@/lib/vertexai/gemini'
import { getGeminiTextModel } from '@/lib/config/modelConfig'
import { CreditService } from '@/services/CreditService'
import { TEXT_CREDITS } from '@/lib/credits/creditCosts'
import {
  JIT_CONTEXT_GUIDES,
  type JitContextId,
} from '@/config/help/helpAcademyConfig'
import {
  buildDeterministicCoachReply,
  buildGroundedCoachPromptContext,
  buildPlatformSystemOverview,
  retrieveStudioCoachContext,
} from '@/lib/help/studioCoachEngine'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 45

const STUDIO_COACH_CREDIT_COST = TEXT_CREDITS.STUDIO_COACH_CHAT
const COACH_RATE_WINDOW_MS = 5 * 60_000
const COACH_RATE_MAX = 25
const coachRateBuckets = new Map<string, number[]>()

function checkCoachRateLimit(userKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now()
  const recent = (coachRateBuckets.get(userKey) || []).filter(
    (ts) => ts > now - COACH_RATE_WINDOW_MS
  )
  if (recent.length >= COACH_RATE_MAX) {
    const oldest = recent[0] ?? now
    const retryAfterSec = Math.max(1, Math.ceil((oldest + COACH_RATE_WINDOW_MS - now) / 1000))
    coachRateBuckets.set(userKey, recent)
    return { allowed: false, retryAfterSec }
  }
  recent.push(now)
  coachRateBuckets.set(userKey, recent)
  return { allowed: true, retryAfterSec: 0 }
}

interface CoachHistoryMessage {
  role: 'user' | 'assistant'
  content: string
}

interface StudioCoachRequestBody {
  question?: string
  contextId?: JitContextId
  locale?: string
  /** 'ai' = credit-metered intelligent AI synthesis (default); 'instant' = free deterministic docs match */
  mode?: 'ai' | 'instant'
  history?: CoachHistoryMessage[]
}

function sanitizeHistory(raw: unknown): CoachHistoryMessage[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(
      (item): item is CoachHistoryMessage =>
        Boolean(item) &&
        typeof item === 'object' &&
        ((item as CoachHistoryMessage).role === 'user' ||
          (item as CoachHistoryMessage).role === 'assistant') &&
        typeof (item as CoachHistoryMessage).content === 'string' &&
        (item as CoachHistoryMessage).content.trim().length > 0
    )
    .slice(-6)
    .map((item) => ({
      role: item.role,
      content: item.content.trim().slice(0, 600),
    }))
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions as any).catch(() => null)
    const userId =
      (session as { user?: { id?: string; email?: string } } | null)?.user?.id ||
      (session as { user?: { id?: string; email?: string } } | null)?.user?.email ||
      null

    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Please sign in to ask Studio Help AI.' },
        { status: 401 }
      )
    }

    const rate = checkCoachRateLimit(String(userId))
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many help questions in a short window. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
      )
    }

    const body = (await request.json().catch(() => ({}))) as StudioCoachRequestBody
    const question = (body.question || '').trim().slice(0, 1000)
    if (!question) {
      return NextResponse.json(
        { success: false, error: 'Please enter a question.' },
        { status: 400 }
      )
    }

    const contextId: JitContextId =
      body.contextId && body.contextId in JIT_CONTEXT_GUIDES
        ? body.contextId
        : 'dashboard'
    const locale = (body.locale || 'en').trim().slice(0, 16)
    const requestedMode: 'ai' | 'instant' = body.mode === 'instant' ? 'instant' : 'ai'
    const history = sanitizeHistory(body.history)

    const deterministic = buildDeterministicCoachReply(question, contextId)

    // Free deterministic docs lookup (0 credits)
    if (requestedMode === 'instant') {
      return NextResponse.json({
        success: true,
        reply: {
          ...deterministic,
          creditsCharged: 0,
        },
        creditsCharged: 0,
      })
    }

    // Credit-metered Intelligent AI Help Chat
    const hasCredits = await CreditService.ensureCredits(String(userId), STUDIO_COACH_CREDIT_COST)
    if (!hasCredits) {
      let currentBalance = 0
      try {
        const breakdown = await CreditService.getCreditBreakdown(String(userId))
        currentBalance = breakdown.total_credits
      } catch {
        // ignore balance lookup error
      }
      return NextResponse.json(
        {
          success: false,
          code: 'INSUFFICIENT_CREDITS',
          error: `Studio Help AI requires ${STUDIO_COACH_CREDIT_COST} credits per question. Top up credits or use free Instant Docs Lookup.`,
          required: STUDIO_COACH_CREDIT_COST,
          balance: currentBalance,
          fallbackReply: {
            ...deterministic,
            creditsCharged: 0,
          },
        },
        { status: 402 }
      )
    }

    const retrievalQuery =
      history.length > 0
        ? `${history[history.length - 1]?.content || ''} ${question}`
        : question
    const docs = retrieveStudioCoachContext(retrievalQuery, contextId, 6)
    const groundedContext = buildGroundedCoachPromptContext(docs)
    const model = getGeminiTextModel('flash')

    const systemInstruction = [
      'You are the SceneFlow Studio AI Help Assistant inside the SceneFlow AI Studio application.',
      `Always respond in the user's language/locale ("${locale}") unless they explicitly write in another language—if they write in a specific language, reply in that language.`,
      'Be clear, direct, practical, and well-structured (use short paragraphs and concise bullet points; target 90–220 words unless a detailed breakdown is requested).',
      'Answer STRICTLY from the verified SceneFlow Studio Platform Overview and Retrieved Documentation below. Never invent prices, routes, plan features, or unsupported capabilities. Never mention internal admin tools or internal provider costs/margins.',
      'When giving workflow steps, reference exact SceneFlow room names and routes (e.g., Blueprint Room, Production Stage, Producer & Team /dashboard/producer, Clients & Agency Ops /dashboard/clients, Projects Kanban /dashboard/projects, 360° Property Tours /dashboard/property-tours, Studio Academy Credit Calculator /dashboard/help?tab=calculator).',
      'If the user asks something outside SceneFlow documentation or account-specific billing diagnostics you cannot inspect, clearly state what is documented and advise contacting Support (support@sceneflowai.studio) or submitting an in-app ticket.',
      '',
      buildPlatformSystemOverview(),
    ].join('\n')

    const conversationSection =
      history.length > 0
        ? [
            '=== RECENT CONVERSATION ===',
            ...history.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`),
            '',
          ].join('\n')
        : ''

    const prompt = [
      `User's current Studio room: ${JIT_CONTEXT_GUIDES[contextId].shortTitle} (${JIT_CONTEXT_GUIDES[contextId].title}).`,
      '',
      '=== RETRIEVED VERIFIED SCENEFLOW DOCUMENTATION ===',
      groundedContext,
      '',
      conversationSection,
      '=== CURRENT USER QUESTION ===',
      question,
    ]
      .filter(Boolean)
      .join('\n')

    try {
      const result = await generateText(prompt, {
        model,
        systemInstruction,
        temperature: 0.25,
        maxOutputTokens: 900,
        thinkingLevel: 'low',
        timeoutMs: 30000,
        maxRetries: 1,
      })

      const aiText = result?.text?.trim()
      if (aiText && result.finishReason !== 'SAFETY') {
        let creditsBalance: number | undefined
        try {
          await CreditService.charge(
            String(userId),
            STUDIO_COACH_CREDIT_COST,
            'ai_usage',
            null,
            {
              operation: 'studio_coach_chat',
              model,
              contextId,
              locale,
            }
          )
          const breakdown = await CreditService.getCreditBreakdown(String(userId))
          creditsBalance = breakdown.total_credits
        } catch (chargeError) {
          console.error('[StudioCoach] Failed to charge credits after AI response:', chargeError)
        }

        return NextResponse.json({
          success: true,
          reply: {
            ...deterministic,
            answer: aiText,
            mode: 'grounded-ai' as const,
            creditsCharged: STUDIO_COACH_CREDIT_COST,
          },
          creditsCharged: STUDIO_COACH_CREDIT_COST,
          creditsBalance,
        })
      }
    } catch (err) {
      console.warn('[StudioCoach] AI synthesis unavailable, serving free grounded docs match:', err)
    }

    // Graceful zero-credit fallback if AI provider is temporarily unavailable
    return NextResponse.json({
      success: true,
      reply: {
        ...deterministic,
        creditsCharged: 0,
        fallbackNotice:
          'AI synthesis is temporarily busy — showing a free instant guide match (0 credits charged).',
      },
      creditsCharged: 0,
    })
  } catch (error) {
    console.error('[StudioCoach] Error:', error)
    return NextResponse.json(
      { success: false, error: 'Could not answer your question right now.' },
      { status: 500 }
    )
  }
}
