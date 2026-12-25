import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const getServerSessionMock = vi.fn()
const generateTextMock = vi.fn()
const ensureCreditsMock = vi.fn()
const chargeCreditsMock = vi.fn()
const getCreditBreakdownMock = vi.fn()

vi.mock('next-auth', () => ({
  getServerSession: (...args: unknown[]) => getServerSessionMock(...args),
}))

vi.mock('@/lib/auth', () => ({
  authOptions: {},
}))

vi.mock('@/lib/vertexai/gemini', () => ({
  generateText: (...args: unknown[]) => generateTextMock(...args),
}))

vi.mock('@/services/CreditService', () => ({
  CreditService: {
    ensureCredits: (...args: unknown[]) => ensureCreditsMock(...args),
    charge: (...args: unknown[]) => chargeCreditsMock(...args),
    getCreditBreakdown: (...args: unknown[]) => getCreditBreakdownMock(...args),
  },
}))

import { HELP_UI_COPY, getHelpUiCopy } from '@/config/help/helpUiCopy'
import { buildDeterministicCoachReply } from '@/lib/help/studioCoachEngine'
import { POST as askStudioCoach } from '@/app/api/help/studio-coach/route'
import { TIER_CATALOG } from '@/lib/billing/tierCatalog'
import { TEXT_CREDITS } from '@/lib/credits/creditCosts'

describe('Studio Academy Help — 14-Language UI Parity & Credit-Metered Intelligent AI Coach', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
    ensureCreditsMock.mockResolvedValue(true)
    chargeCreditsMock.mockResolvedValue({ prev: 100, next: 98 })
    getCreditBreakdownMock.mockResolvedValue({
      total_credits: 98,
      subscription_credits: 98,
      addon_credits: 0,
    })
  })

  it('ships complete 14-language UI copy without JIT jargon in drawer titles/pills and includes property-tours prompts', () => {
    const locales = ['en', 'es', 'pt', 'hi', 'zh', 'ar', 'th', 'ja', 'ko', 'de', 'fr', 'it', 'nl', 'ru'] as const
    for (const loc of locales) {
      const copy = HELP_UI_COPY[loc]
      expect(copy).toBeDefined()
      expect(copy.isRtl).toBe(loc === 'ar')
      expect(copy.drawer.headerTitle.length).toBeGreaterThan(3)
      expect(copy.drawer.headerTitle).not.toContain('JIT')
      expect(copy.drawer.pillPrefix).not.toContain('JIT')
      expect(copy.drawer.tabAskCoach.length).toBeGreaterThan(2)
      expect(copy.drawer.coachPromptsByContext['property-tours']).toHaveLength(3)
      expect(copy.supportDialog.sendBtn.length).toBeGreaterThan(2)
      expect(copy.errorCard.troubleshootingGuideBtn.length).toBeGreaterThan(3)
      expect(copy.productionTour.steps).toHaveLength(7)
      for (const step of copy.productionTour.steps) {
        expect(step.title.length).toBeGreaterThan(3)
        expect(step.description.length).toBeGreaterThan(10)
        expect(step.tip.length).toBeGreaterThan(10)
      }
    }

    // Normalizes regional tags cleanly
    expect(getHelpUiCopy('zh-CN')).toBe(HELP_UI_COPY.zh)
    expect(getHelpUiCopy('ar-SA').isRtl).toBe(true)
    expect(getHelpUiCopy('pt-BR')).toBe(HELP_UI_COPY.pt)
    expect(getHelpUiCopy('ja-JP')).toBe(HELP_UI_COPY.ja)
    expect(getHelpUiCopy('ko-KR')).toBe(HELP_UI_COPY.ko)
    expect(getHelpUiCopy('de-DE')).toBe(HELP_UI_COPY.de)
    expect(getHelpUiCopy('fr-FR')).toBe(HELP_UI_COPY.fr)
    expect(getHelpUiCopy('it-IT')).toBe(HELP_UI_COPY.it)
    expect(getHelpUiCopy('nl-NL')).toBe(HELP_UI_COPY.nl)
    expect(getHelpUiCopy('ru-RU')).toBe(HELP_UI_COPY.ru)
  })

  it('grounds Studio Coach answers in live TIER_CATALOG, Smart 4K Express, VSP Service-in-a-Box, BYOK, Agency Ops, and 360° Property Tours', () => {
    const pricingEn = buildDeterministicCoachReply('Compare plans and credit expiry', 'billing')
    expect(pricingEn.answer).toContain(`$${TIER_CATALOG.hobbyist.priceUsd} PAYG`)
    expect(pricingEn.answer).toContain(`$${TIER_CATALOG.express.priceUsd}/mo`)
    expect(pricingEn.answer).toContain(`$${TIER_CATALOG.starter.priceUsd}/mo`)
    expect(pricingEn.answer).toContain(`$${TIER_CATALOG.pro.priceUsd}/mo`)
    expect(pricingEn.answer).toContain(`$${TIER_CATALOG.studio.priceUsd}/mo`)
    expect(pricingEn.answer).toContain('12 months')
    expect(pricingEn.actions.some((a) => a.href === '/dashboard/settings/billing')).toBe(true)

    // Multilingual synonym retrieval works for Spanish / Chinese pricing queries
    const pricingEs = buildDeterministicCoachReply('Comparar precio y créditos del plan', 'dashboard')
    expect(pricingEs.answer).toContain(`$${TIER_CATALOG.pro.priceUsd}/mo`)
    const pricingZh = buildDeterministicCoachReply('对比套餐价格和点数', 'dashboard')
    expect(pricingZh.answer).toContain(`$${TIER_CATALOG.studio.priceUsd}/mo`)

    const byokReply = buildDeterministicCoachReply('How do I connect Google Vertex AI BYOK key?', 'billing')
    expect(byokReply.answer).toContain('BYOK Settings')
    expect(byokReply.actions.some((a) => a.href === '/dashboard/settings/byok')).toBe(true)

    const agencyReply = buildDeterministicCoachReply('How does 1-Click Draft Purge and QA Reviewer work?', 'agency-ops')
    expect(agencyReply.answer.toLowerCase()).toContain('purge')
    expect(agencyReply.actions.some((a) => a.href === '/dashboard/clients' || a.href === '/dashboard/settings/billing')).toBe(true)

    const toursReply = buildDeterministicCoachReply('How do 360° Property Tours virtual staging and iframe embeds work?', 'property-tours')
    expect(toursReply.answer.toLowerCase()).toContain('360')
    expect(toursReply.actions.some((a) => a.href === '/dashboard/property-tours')).toBe(true)

    const pwaReply = buildDeterministicCoachReply('How do I install Mobile Companion PWA on iPhone?', 'dashboard')
    expect(pwaReply.answer.toLowerCase()).toContain('mobile companion')
  })

  it('enforces auth, serves free instant lookup (0 cr), enforces 402 on low credits, charges appropriate credits for AI answers, and refunds/skips charge on AI error', async () => {
    // 1. Unauthenticated → 401
    getServerSessionMock.mockResolvedValueOnce(null)
    const unauthRes = await askStudioCoach(
      new NextRequest('https://sceneflowai.studio/api/help/studio-coach', {
        method: 'POST',
        body: JSON.stringify({ question: 'How much is Pro?' }),
      })
    )
    expect(unauthRes.status).toBe(401)

    // 2. Empty question → 400
    getServerSessionMock.mockResolvedValueOnce({
      user: { id: 'coach-user-1', email: 'creator@studio.test' },
    })
    const emptyRes = await askStudioCoach(
      new NextRequest('https://sceneflowai.studio/api/help/studio-coach', {
        method: 'POST',
        body: JSON.stringify({ question: '   ' }),
      })
    )
    expect(emptyRes.status).toBe(400)

    // 3. Explicit free instant lookup → 0 credits charged, no LLM call
    getServerSessionMock.mockResolvedValueOnce({
      user: { id: 'coach-user-1', email: 'creator@studio.test' },
    })
    const instantRes = await askStudioCoach(
      new NextRequest('https://sceneflowai.studio/api/help/studio-coach', {
        method: 'POST',
        body: JSON.stringify({
          question: 'How do I connect Vertex AI BYOK?',
          contextId: 'billing',
          locale: 'es',
          mode: 'instant',
        }),
      })
    )
    expect(instantRes.status).toBe(200)
    const instantJson = await instantRes.json()
    expect(instantJson.success).toBe(true)
    expect(instantJson.reply.mode).toBe('grounded-instant')
    expect(instantJson.creditsCharged).toBe(0)
    expect(generateTextMock).not.toHaveBeenCalled()
    expect(chargeCreditsMock).not.toHaveBeenCalled()

    // 4. Insufficient credits for AI chat → 402 with free fallbackReply
    getServerSessionMock.mockResolvedValueOnce({
      user: { id: 'coach-user-2', email: 'lowbal@studio.test' },
    })
    ensureCreditsMock.mockResolvedValueOnce(false)
    getCreditBreakdownMock.mockResolvedValueOnce({ total_credits: 1, subscription_credits: 1, addon_credits: 0 })
    const lowBalRes = await askStudioCoach(
      new NextRequest('https://sceneflowai.studio/api/help/studio-coach', {
        method: 'POST',
        body: JSON.stringify({
          question: 'How should I price a 30-min client memoir?',
          contextId: 'producer',
          mode: 'ai',
        }),
      })
    )
    expect(lowBalRes.status).toBe(402)
    const lowBalJson = await lowBalRes.json()
    expect(lowBalJson.code).toBe('INSUFFICIENT_CREDITS')
    expect(lowBalJson.required).toBe(TEXT_CREDITS.STUDIO_COACH_CHAT)
    expect(lowBalJson.fallbackReply).toBeDefined()
    expect(chargeCreditsMock).not.toHaveBeenCalled()

    // 5. Intelligent AI chat with sufficient credits → calls Gemini & charges STUDIO_COACH_CHAT credits
    getServerSessionMock.mockResolvedValueOnce({
      user: { id: 'coach-user-3', email: 'pro@studio.test' },
    })
    generateTextMock.mockResolvedValueOnce({
      text: 'On Operator Pro ($149/mo · 1.35× wholesale), a 30-minute Smart 4K Express memoir costs ~$32–$51 in compute and retails around $299–$399.',
      finishReason: 'STOP',
    })
    const aiRes = await askStudioCoach(
      new NextRequest('https://sceneflowai.studio/api/help/studio-coach', {
        method: 'POST',
        body: JSON.stringify({
          question: 'How should I price a 30-minute family memoir?',
          contextId: 'producer',
          locale: 'en',
          mode: 'ai',
          history: [
            { role: 'user', content: 'Tell me about VSP memoirs.' },
            { role: 'assistant', content: 'Producer Launchpad includes a Video Memoir rate card.' },
          ],
        }),
      })
    )
    expect(aiRes.status).toBe(200)
    const aiJson = await aiRes.json()
    expect(aiJson.success).toBe(true)
    expect(aiJson.reply.mode).toBe('grounded-ai')
    expect(aiJson.creditsCharged).toBe(TEXT_CREDITS.STUDIO_COACH_CHAT)
    expect(aiJson.creditsBalance).toBe(98)
    expect(generateTextMock).toHaveBeenCalledTimes(1)
    expect(chargeCreditsMock).toHaveBeenCalledWith(
      'coach-user-3',
      TEXT_CREDITS.STUDIO_COACH_CHAT,
      'ai_usage',
      null,
      expect.objectContaining({ operation: 'studio_coach_chat', contextId: 'producer' })
    )

    // 6. AI provider failure → graceful fallback at 0 credits charged
    vi.clearAllMocks()
    ensureCreditsMock.mockResolvedValue(true)
    getServerSessionMock.mockResolvedValueOnce({
      user: { id: 'coach-user-4', email: 'fallback@studio.test' },
    })
    generateTextMock.mockRejectedValueOnce(new Error('Vertex AI timeout'))
    const fallbackRes = await askStudioCoach(
      new NextRequest('https://sceneflowai.studio/api/help/studio-coach', {
        method: 'POST',
        body: JSON.stringify({
          question: 'How do 360° Property Tours work?',
          contextId: 'property-tours',
          mode: 'ai',
        }),
      })
    )
    expect(fallbackRes.status).toBe(200)
    const fallbackJson = await fallbackRes.json()
    expect(fallbackJson.success).toBe(true)
    expect(fallbackJson.creditsCharged).toBe(0)
    expect(fallbackJson.reply.mode).toBe('grounded-instant')
    expect(fallbackJson.reply.fallbackNotice).toBeTruthy()
    expect(chargeCreditsMock).not.toHaveBeenCalled()
  })
})
