import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import {
  ADDON_PACK_CATALOG,
  CHECKOUT_TIER_NAMES,
  DEFAULT_WHOP_PLAN_IDS,
  getAddonPackFromWhopPlanId,
  getTierNameFromWhopPlanId,
  getWhopAddonPlanId,
  getWhopPlanId,
  normalizeAddonPackId,
  TIER_CATALOG,
} from '@/lib/billing/tierCatalog'
import {
  buildWhopPurchaseUrl,
  isValidAddonPack,
  isValidCheckoutTier,
} from '@/lib/billing/checkoutHelper'
import {
  hasActiveSubscriptionAccess,
  isSubscriptionExemptDashboardPath,
} from '@/lib/billing/subscriptionAccess'
import { getWelcomeCreditsOnSignup } from '@/lib/credits/welcomeCreditsConfig'
import { normalizeWhopWebhookKey } from '@/lib/billing/whopClient'
import Whop from '@whop/sdk'
import { Webhook } from 'standardwebhooks'

vi.mock('@/lib/env', () => ({
  isDemoMode: vi.fn(() => false),
  allowDemoFallback: vi.fn(() => false),
}))

vi.mock('@/services/AuthService', () => ({
  AuthService: {
    register: vi.fn(),
    login: vi.fn(),
  },
}))

describe('Whop Catalog & Launch Tier Configuration', () => {
  it('maps all 6 launch checkout tiers to live Whop plan IDs', () => {
    const planEnvKeys = [
      'WHOP_PLAN_EXPLORER',
      'WHOP_PLAN_HOBBYIST',
      'WHOP_PLAN_EXPRESS',
      'WHOP_PLAN_STARTER',
      'WHOP_PLAN_PRO',
      'WHOP_PLAN_STUDIO',
    ] as const
    const savedEnv = Object.fromEntries(planEnvKeys.map((k) => [k, process.env[k]]))
    for (const k of planEnvKeys) delete process.env[k]

    try {
      expect(CHECKOUT_TIER_NAMES).toEqual([
        'explorer',
        'hobbyist',
        'express',
        'starter',
        'pro',
        'studio',
      ])

      expect(getWhopPlanId('explorer')).toBe(DEFAULT_WHOP_PLAN_IDS.explorer)
      expect(getWhopPlanId('hobbyist')).toBe(DEFAULT_WHOP_PLAN_IDS.hobbyist)
      expect(getWhopPlanId('express')).toBe(DEFAULT_WHOP_PLAN_IDS.express)
      expect(getWhopPlanId('starter')).toBe(DEFAULT_WHOP_PLAN_IDS.starter)
      expect(getWhopPlanId('pro')).toBe(DEFAULT_WHOP_PLAN_IDS.pro)
      expect(getWhopPlanId('studio')).toBe(DEFAULT_WHOP_PLAN_IDS.studio)

      for (const tier of CHECKOUT_TIER_NAMES) {
        expect(isValidCheckoutTier(tier)).toBe(true)
        const planId = getWhopPlanId(tier)
        expect(planId).toMatch(/^plan_/)
        expect(getTierNameFromWhopPlanId(planId!)).toBe(tier)
      }
    } finally {
      for (const k of planEnvKeys) {
        if (savedEnv[k] === undefined) delete process.env[k]
        else process.env[k] = savedEnv[k]
      }
    }
  })

  it('verifies launch pricing and unbundled starter credit allocations across all tiers', () => {
    expect(TIER_CATALOG.explorer.priceUsd).toBe(9)
    expect(TIER_CATALOG.explorer.credits).toBe(750)
    expect(TIER_CATALOG.explorer.isOneTime).toBe(true)
    expect(TIER_CATALOG.explorer.computeMarkup).toBe(2.0)

    expect(TIER_CATALOG.hobbyist.priceUsd).toBe(29)
    expect(TIER_CATALOG.hobbyist.credits).toBe(2000)
    expect(TIER_CATALOG.hobbyist.isOneTime).toBe(true)
    expect(TIER_CATALOG.hobbyist.computeMarkup).toBe(1.8)

    expect(TIER_CATALOG.express.priceUsd).toBe(29)
    expect(TIER_CATALOG.express.credits).toBe(1000)
    expect(TIER_CATALOG.express.isOneTime).toBe(false)
    expect(TIER_CATALOG.express.computeMarkup).toBe(1.4)

    expect(TIER_CATALOG.starter.priceUsd).toBe(49)
    expect(TIER_CATALOG.starter.credits).toBe(1500)
    expect(TIER_CATALOG.starter.computeMarkup).toBe(1.35)

    expect(TIER_CATALOG.pro.priceUsd).toBe(149)
    expect(TIER_CATALOG.pro.credits).toBe(3500)
    expect(TIER_CATALOG.pro.computeMarkup).toBe(1.35)

    expect(TIER_CATALOG.studio.priceUsd).toBe(499)
    expect(TIER_CATALOG.studio.credits).toBe(12000)
    expect(TIER_CATALOG.studio.computeMarkup).toBe(1.3)
  })

  it('maps all 3 Subscriber Wholesale Top-Up Packs ($25 / $100 / $250 at $0.01/cr) to live Whop plan IDs', () => {
    expect(normalizeAddonPackId('addon_25')).toBe('addon_25')
    expect(normalizeAddonPackId('$100')).toBe('addon_100')
    expect(normalizeAddonPackId('250')).toBe('addon_250')
    expect(normalizeAddonPackId('invalid')).toBeNull()

    expect(isValidAddonPack('addon_25')).toBe(true)
    expect(isValidAddonPack('addon_100')).toBe(true)
    expect(isValidAddonPack('addon_250')).toBe(true)

    expect(ADDON_PACK_CATALOG.addon_25.priceUsd).toBe(25)
    expect(ADDON_PACK_CATALOG.addon_25.credits).toBe(2500)
    expect(ADDON_PACK_CATALOG.addon_100.priceUsd).toBe(100)
    expect(ADDON_PACK_CATALOG.addon_100.credits).toBe(10000)
    expect(ADDON_PACK_CATALOG.addon_250.priceUsd).toBe(250)
    expect(ADDON_PACK_CATALOG.addon_250.credits).toBe(25000)

    for (const pack of Object.values(ADDON_PACK_CATALOG)) {
      const planId = getWhopAddonPlanId(pack.id)
      expect(planId).toMatch(/^plan_/)
      expect(getAddonPackFromWhopPlanId(planId!)?.id).toBe(pack.id)
    }

    // Confirm exact live Whop plan IDs resolve to the expected webhook credit grants
    expect(TIER_CATALOG[getTierNameFromWhopPlanId('plan_ZSERoG6cBujZB')!].credits).toBe(1000)
    expect(TIER_CATALOG[getTierNameFromWhopPlanId('plan_Stc6rBzfl0uvX')!].credits).toBe(1500)
    expect(TIER_CATALOG[getTierNameFromWhopPlanId('plan_ey3mPoSExkcrq')!].credits).toBe(3500)
    expect(TIER_CATALOG[getTierNameFromWhopPlanId('plan_O7ykp78KYNrOB')!].credits).toBe(12000)
    expect(getAddonPackFromWhopPlanId('plan_OwdxXhn5avN6W')?.credits).toBe(2500)
    expect(getAddonPackFromWhopPlanId('plan_x8ppKnitTXRgR')?.credits).toBe(10000)
    expect(getAddonPackFromWhopPlanId('plan_NKBNGN0Em43v5')?.credits).toBe(25000)
  })

  it('builds Whop Checkout V2 purchase URLs with prefilled buyer email', () => {
    const url = buildWhopPurchaseUrl(
      'https://whop.com/checkout/ch_l2x9jlCatzeVEqR/',
      'ch_l2x9jlCatzeVEqR',
      'alex@sceneflowai.studio'
    )
    expect(url).toBe(
      'https://whop.com/checkout/ch_l2x9jlCatzeVEqR/?email=alex%40sceneflowai.studio'
    )

    const fallbackUrl = buildWhopPurchaseUrl(null, 'ch_test123', null)
    expect(fallbackUrl).toBe('https://whop.com/checkout/ch_test123/')
  })
})

describe('POST /api/auth/register — Production Registration Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('registers a new user in production, derives username from name, and sets auth_token cookie', async () => {
    const { AuthService } = await import('@/services/AuthService')
    const { POST } = await import('@/app/api/auth/register/route')

    vi.mocked(AuthService.register).mockResolvedValueOnce({
      success: true,
      user: {
        id: 'user-uuid-123',
        email: 'alex@sceneflowai.studio',
        username: 'alex',
        first_name: 'Alex',
        last_name: 'Rivera',
      },
      token: 'jwt-token-xyz',
    })

    const req = new NextRequest('https://sceneflowai.studio/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Alex Rivera',
        email: 'Alex@SceneFlowAI.studio',
        password: 'securePassword123',
      }),
    })

    const res = await POST(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.user.email).toBe('alex@sceneflowai.studio')
    expect(json.user.name).toBe('Alex Rivera')
    expect(json.token).toBe('jwt-token-xyz')
    expect(res.headers.get('Set-Cookie')).toContain('auth_token=jwt-token-xyz')

    expect(AuthService.register).toHaveBeenCalledWith({
      email: 'alex@sceneflowai.studio',
      username: 'Alex',
      password: 'securePassword123',
      first_name: 'Alex',
      last_name: 'Rivera',
    })
  })

  it('returns 409 when email is already registered', async () => {
    const { AuthService } = await import('@/services/AuthService')
    const { POST } = await import('@/app/api/auth/register/route')

    vi.mocked(AuthService.register).mockResolvedValueOnce({
      success: false,
      error: 'Email already registered',
    })

    const req = new NextRequest('https://sceneflowai.studio/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Alex Rivera',
        email: 'alex@sceneflowai.studio',
        password: 'securePassword123',
      }),
    })

    const res = await POST(req)
    expect(res.status).toBe(409)
    const json = await res.json()
    expect(json.error).toBe('Email already registered')
  })
})

describe('Subscription Access Gate & Zero Free Credits Policy', () => {
  it('defaults welcome credits on signup to 0 so a subscription is required', () => {
    expect(getWelcomeCreditsOnSignup()).toBe(0)
  })

  it('requires an active subscription or purchased Explorer pass for studio access', () => {
    expect(
      hasActiveSubscriptionAccess({
        subscriptionStatus: null,
        tierName: null,
        tierId: null,
        oneTimeTiersPurchased: [],
      })
    ).toBe(false)

    expect(
      hasActiveSubscriptionAccess({
        subscriptionStatus: 'cancelled',
        tierName: 'pro',
        tierId: 'tier-pro',
        oneTimeTiersPurchased: [],
      })
    ).toBe(false)

    expect(
      hasActiveSubscriptionAccess({
        subscriptionStatus: 'active',
        tierName: 'pro',
        tierId: 'tier-pro',
        oneTimeTiersPurchased: [],
      })
    ).toBe(true)

    expect(
      hasActiveSubscriptionAccess({
        subscriptionStatus: null,
        tierName: null,
        tierId: null,
        oneTimeTiersPurchased: ['explorer'],
      })
    ).toBe(true)

    expect(
      hasActiveSubscriptionAccess({
        subscriptionStatus: 'expired',
        tierName: 'studio',
        tierId: 'tier-studio',
        oneTimeTiersPurchased: [],
        isAdmin: true,
      })
    ).toBe(true)
  })

  it('exempts only billing, profile, and help routes when subscription is required', () => {
    expect(isSubscriptionExemptDashboardPath('/dashboard/settings/billing')).toBe(true)
    expect(isSubscriptionExemptDashboardPath('/dashboard/settings/profile')).toBe(true)
    expect(isSubscriptionExemptDashboardPath('/dashboard/help')).toBe(true)
    expect(isSubscriptionExemptDashboardPath('/dashboard')).toBe(false)
    expect(isSubscriptionExemptDashboardPath('/dashboard/studio/new-project')).toBe(false)
    expect(isSubscriptionExemptDashboardPath('/dashboard/series')).toBe(false)
    expect(isSubscriptionExemptDashboardPath('/dashboard/workflow/vision/123')).toBe(false)
  })

  it('base64-encodes Whop ws_ webhook secrets so standardwebhooks verification succeeds', () => {
    const rawSecret = 'ws_0123456789abcdef0123456789abcdef'
    const normalized = normalizeWhopWebhookKey(rawSecret)
    expect(normalized).toBe(Buffer.from(rawSecret, 'utf8').toString('base64'))

    const client = new Whop({ apiKey: 'test_key', webhookKey: normalized })
    const payload = JSON.stringify({ id: 'evt_test_1', type: 'payment.succeeded', data: {} })
    const now = new Date()
    const sig = new Webhook(normalized!).sign('msg_test_1', now, payload)

    const unwrapped = client.webhooks.unwrap(payload, {
      headers: {
        'webhook-id': 'msg_test_1',
        'webhook-timestamp': String(Math.floor(now.getTime() / 1000)),
        'webhook-signature': sig,
      },
    }) as { id: string; type: string }

    expect(unwrapped.id).toBe('evt_test_1')
    expect(unwrapped.type).toBe('payment.succeeded')
  })
})

