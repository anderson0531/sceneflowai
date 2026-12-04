import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import {
  getDefaultCreditsForTier,
  getDefaultDurationDaysForTier,
  getPrelaunchTierPreset,
  isPrelaunchAccessModeEnabled,
} from '@/lib/billing/prelaunchAccess'
import { isAdminEmail } from '@/lib/adminUtils'
import {
  assessPrelaunchAccessRequest,
  normalizeReferenceUrl,
} from '@/lib/admin/accessScreening'

const mockGetServerSession = vi.fn()

vi.mock('next-auth', () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}))

vi.mock('@/lib/auth', () => ({
  authOptions: {},
}))

vi.mock('@/services/CreditService', () => ({
  CreditService: {
    grantCredits: vi.fn(),
  },
  writeLedgerIntents: vi.fn(),
}))

vi.mock('@/services/SubscriptionService', () => ({
  SubscriptionService: {
    canPurchaseOneTimeTier: vi.fn(async () => true),
  },
}))

vi.mock('@/lib/billing/checkoutHelper', () => ({
  createWhopAddonCheckoutSession: vi.fn(),
  createWhopCharterCheckoutSession: vi.fn(),
  createWhopCheckoutSession: vi.fn(),
  handleDemoCheckout: vi.fn(),
  isCheckoutConfigured: vi.fn(() => true),
  isValidAddonPack: vi.fn(() => false),
  isValidCharterOffer: vi.fn(() => false),
  isValidCheckoutTier: vi.fn(() => true),
  shouldUseDemoCheckout: vi.fn(() => false),
}))

vi.mock('@/lib/billing/whopClient', () => ({
  ensureWhopRuntimeConfig: vi.fn(async () => undefined),
}))

vi.mock('@/lib/env', () => ({
  isDemoMode: vi.fn(() => false),
  allowDemoFallback: vi.fn(() => false),
}))

const mockSubmitPrelaunchAccessRequest = vi.fn()
const mockGetUserAccessRequests = vi.fn()
const mockGetAdminAccessDashboardData = vi.fn()
const mockAdminGrantUserAccessAndCredits = vi.fn()
const mockAdminDeclineAccessRequest = vi.fn()
const mockAdminRevokeUserAccess = vi.fn()
const mockAdminSendJanuaryWaitlistNotice = vi.fn()

vi.mock('@/lib/admin/accessControlService', () => ({
  submitPrelaunchAccessRequest: (...args: unknown[]) =>
    mockSubmitPrelaunchAccessRequest(...args),
  getUserAccessRequests: (...args: unknown[]) => mockGetUserAccessRequests(...args),
  getAdminAccessDashboardData: (...args: unknown[]) =>
    mockGetAdminAccessDashboardData(...args),
  adminGrantUserAccessAndCredits: (...args: unknown[]) =>
    mockAdminGrantUserAccessAndCredits(...args),
  adminDeclineAccessRequest: (...args: unknown[]) =>
    mockAdminDeclineAccessRequest(...args),
  adminRevokeUserAccess: (...args: unknown[]) => mockAdminRevokeUserAccess(...args),
  adminSendJanuaryWaitlistNotice: (...args: unknown[]) =>
    mockAdminSendJanuaryWaitlistNotice(...args),
  fulfillPendingApprovedGrantForUser: vi.fn(async () => false),
}))

vi.mock('@/lib/userHelper', () => ({
  resolveUser: vi.fn(async (id: string) => ({
    id,
    email: 'creator@example.com',
    username: 'creator',
    first_name: 'Alex',
    last_name: 'Rivera',
  })),
}))

describe('Pre-Launch Access Flag & Tier Presets', () => {
  const originalPrelaunch = process.env.PRELAUNCH_ACCESS_ONLY
  const originalPublicPrelaunch = process.env.NEXT_PUBLIC_PRELAUNCH_ACCESS_ONLY

  afterEach(() => {
    if (originalPrelaunch === undefined) delete process.env.PRELAUNCH_ACCESS_ONLY
    else process.env.PRELAUNCH_ACCESS_ONLY = originalPrelaunch

    if (originalPublicPrelaunch === undefined) delete process.env.NEXT_PUBLIC_PRELAUNCH_ACCESS_ONLY
    else process.env.NEXT_PUBLIC_PRELAUNCH_ACCESS_ONLY = originalPublicPrelaunch
  })

  it('defaults pre-launch access mode to true so Whop payments are blocked', () => {
    delete process.env.PRELAUNCH_ACCESS_ONLY
    delete process.env.NEXT_PUBLIC_PRELAUNCH_ACCESS_ONLY
    expect(isPrelaunchAccessModeEnabled()).toBe(true)
  })

  it('allows disabling pre-launch gate via env flag when ready for public billing', () => {
    process.env.PRELAUNCH_ACCESS_ONLY = 'false'
    expect(isPrelaunchAccessModeEnabled()).toBe(false)

    delete process.env.PRELAUNCH_ACCESS_ONLY
    process.env.NEXT_PUBLIC_PRELAUNCH_ACCESS_ONLY = '0'
    expect(isPrelaunchAccessModeEnabled()).toBe(false)
  })

  it('maps tier presets to accurate default credits and durations', () => {
    expect(getDefaultCreditsForTier('explorer')).toBe(750)
    expect(getDefaultCreditsForTier('starter')).toBe(4500)
    expect(getDefaultCreditsForTier('pro')).toBe(10000)
    expect(getDefaultCreditsForTier('founding_operator')).toBe(18000)
    expect(getDefaultDurationDaysForTier('founding_operator')).toBe(90)
    expect(getPrelaunchTierPreset('founding_operator').dbTierName).toBe('pro')
  })
})

describe('Whop Checkout Server-Side Blocking in Pre-Launch Mode', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.PRELAUNCH_ACCESS_ONLY
    delete process.env.NEXT_PUBLIC_PRELAUNCH_ACCESS_ONLY
    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-uuid-1', email: 'creator@example.com' },
    })
  })

  it('blocks POST /api/billing/checkout with 403 PRELAUNCH_ACCESS_ONLY', async () => {
    const { POST } = await import('@/app/api/billing/checkout/route')
    const req = new NextRequest('https://sceneflowai.studio/api/billing/checkout', {
      method: 'POST',
      body: JSON.stringify({ tierName: 'pro' }),
    })

    const res = await POST(req)
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body.error).toBe('PRELAUNCH_ACCESS_ONLY')
    expect(body.prelaunchOnly).toBe(true)
  })

  it('blocks POST /api/subscription/purchase-trial and purchase-coffee-break with 403', async () => {
    const { POST: postTrial } = await import('@/app/api/subscription/purchase-trial/route')
    const { POST: postCoffee } = await import(
      '@/app/api/subscription/purchase-coffee-break/route'
    )

    const res1 = await postTrial(
      new NextRequest('https://sceneflowai.studio/api/subscription/purchase-trial', {
        method: 'POST',
      })
    )
    expect(res1.status).toBe(403)

    const res2 = await postCoffee(
      new NextRequest('https://sceneflowai.studio/api/subscription/purchase-coffee-break', {
        method: 'POST',
      })
    )
    expect(res2.status).toBe(403)
  })
})

describe('User Access Request Endpoint (/api/access-requests)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('submits a pre-launch access request for an authenticated user', async () => {
    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-uuid-1', email: 'creator@example.com', name: 'Alex Rivera' },
    })
    mockSubmitPrelaunchAccessRequest.mockResolvedValueOnce({
      id: 'req-123',
      email: 'creator@example.com',
      requested_tier: 'pro',
      requested_credits: 15000,
      status: 'pending',
      request_type: 'initial_access',
    })

    const { POST } = await import('@/app/api/access-requests/route')
    const req = new NextRequest('https://sceneflowai.studio/api/access-requests', {
      method: 'POST',
      body: JSON.stringify({
        companyName: 'Rivera Pictures',
        useCase: 'memoir',
        requestedTier: 'pro',
        requestedCredits: 15000,
        projectDetails: 'Client family memoir pilot',
      }),
    })

    const res = await POST(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.success).toBe(true)
    expect(mockSubmitPrelaunchAccessRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'creator@example.com',
        companyName: 'Rivera Pictures',
        requestedTier: 'pro',
        requestedCredits: 15000,
        requestType: 'initial_access',
      })
    )
  })
})

describe('Admin Access & Credits Console Security & Actions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('whitelists configured admin emails and rejects regular users', () => {
    expect(isAdminEmail('anderson0531@gmail.com')).toBe(true)
    expect(isAdminEmail('brian@sceneflowai.studio')).toBe(true)
    expect(isAdminEmail('random.visitor@gmail.com')).toBe(false)
  })

  it('rejects non-admin users from GET and POST /api/admin/access with 403', async () => {
    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-2', email: 'intruder@example.com' },
    })

    const { GET, POST } = await import('@/app/api/admin/access/route')
    const getRes = await GET(new NextRequest('https://sceneflowai.studio/api/admin/access'))
    expect(getRes.status).toBe(403)

    const postRes = await POST(
      new NextRequest('https://sceneflowai.studio/api/admin/access', {
        method: 'POST',
        body: JSON.stringify({
          action: 'grant',
          targetEmailOrUserId: 'intruder@example.com',
          credits: 99999,
        }),
      })
    )
    expect(postRes.status).toBe(403)
    expect(mockAdminGrantUserAccessAndCredits).not.toHaveBeenCalled()
  })

  it('rejects non-admin users from POST /api/admin/credits/grant with 403', async () => {
    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-2', email: 'intruder@example.com' },
    })
    const { POST } = await import('@/app/api/admin/credits/grant/route')
    const res = await POST(
      new NextRequest('https://sceneflowai.studio/api/admin/credits/grant', {
        method: 'POST',
        body: JSON.stringify({ userIdOrEmail: 'intruder@example.com', credits: 5000 }),
      })
    )
    expect(res.status).toBe(403)
  })

  it('allows an admin to approve requests, set exact credit balances, and revoke access', async () => {
    mockGetServerSession.mockResolvedValue({
      user: { id: 'admin-1', email: 'anderson0531@gmail.com' },
    })
    mockAdminGrantUserAccessAndCredits.mockResolvedValue({
      fulfilledImmediately: true,
      email: 'creator@example.com',
      userId: 'user-uuid-1',
      tierName: 'pro',
      newCredits: 4200,
      message: 'Activated creator@example.com (4,200 available credits).',
    })
    mockAdminRevokeUserAccess.mockResolvedValue({
      email: 'creator@example.com',
      userId: 'user-uuid-1',
      message: 'Revoked Studio access for creator@example.com.',
    })

    const { POST } = await import('@/app/api/admin/access/route')

    // 1. Approve request with custom exact credit amount (4,200)
    const approveRes = await POST(
      new NextRequest('https://sceneflowai.studio/api/admin/access', {
        method: 'POST',
        body: JSON.stringify({
          action: 'approve',
          requestId: 'req-123',
          tierName: 'pro',
          credits: 4200,
          creditMode: 'set',
          durationDays: 30,
        }),
      })
    )
    expect(approveRes.status).toBe(200)
    expect(mockAdminGrantUserAccessAndCredits).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: 'req-123',
        tierName: 'pro',
        credits: 4200,
        creditMode: 'set',
        durationDays: 30,
        adminEmail: 'anderson0531@gmail.com',
      })
    )

    // 2. Set exact credits (= 0) without changing tier
    const setZeroRes = await POST(
      new NextRequest('https://sceneflowai.studio/api/admin/access', {
        method: 'POST',
        body: JSON.stringify({
          action: 'set-credits',
          targetEmailOrUserId: 'user-uuid-1',
          credits: 0,
        }),
      })
    )
    expect(setZeroRes.status).toBe(200)
    expect(mockAdminGrantUserAccessAndCredits).toHaveBeenLastCalledWith(
      expect.objectContaining({
        targetEmailOrUserId: 'user-uuid-1',
        tierName: 'keep',
        credits: 0,
        creditMode: 'set',
      })
    )

    // 3. Revoke Studio access
    const revokeRes = await POST(
      new NextRequest('https://sceneflowai.studio/api/admin/access', {
        method: 'POST',
        body: JSON.stringify({
          action: 'revoke',
          targetEmailOrUserId: 'user-uuid-1',
          clearCredits: true,
        }),
      })
    )
    expect(revokeRes.status).toBe(200)
    expect(mockAdminRevokeUserAccess).toHaveBeenCalledWith(
      expect.objectContaining({
        targetEmailOrUserId: 'user-uuid-1',
        clearCredits: true,
        adminEmail: 'anderson0531@gmail.com',
      })
    )
  })
})

describe('UI Pre-Launch Wiring Invariants', () => {
  const root = path.resolve(__dirname, '..')

  it('keeps PricingTierGrid free of Tailwind truncate while wiring pre-launch CTA', () => {
    const src = fs.readFileSync(
      path.join(root, 'components/landing/PricingTierGrid.tsx'),
      'utf8'
    )
    expect(src).not.toContain('truncate')
    expect(src).toContain('Request Pre-Launch Access')
  })

  it('renders PrelaunchAccessRequestCard on BillingPage and guards /admin with isAdminEmail', () => {
    const billingSrc = fs.readFileSync(
      path.join(root, 'app/dashboard/settings/billing/page.tsx'),
      'utf8'
    )
    expect(billingSrc).toContain('PrelaunchAccessRequestCard')
    expect(billingSrc).toContain('isPrelaunchAccessModeEnabled')

    const adminPageSrc = fs.readFileSync(path.join(root, 'app/admin/page.tsx'), 'utf8')
    const adminAccessPageSrc = fs.readFileSync(
      path.join(root, 'app/admin/access/page.tsx'),
      'utf8'
    )
    expect(adminPageSrc).toContain('isAdminEmail')
    expect(adminAccessPageSrc).toContain('isAdminEmail')
  })

  it('activates PrelaunchAccessModal on the landing page across all primary CTAs', () => {
    const landingSrc = fs.readFileSync(path.join(root, 'app/LandingPageClient.tsx'), 'utf8')
    expect(landingSrc).toContain('PrelaunchAccessModal')

    const wiredFiles = [
      'components/landing/ImaginePossibilitiesHero.tsx',
      'components/landing/PricingCredits.tsx',
      'components/landing/StudioAcademyGuaranteeStrip.tsx',
      'components/landing/TrustSafeguardSection.tsx',
      'components/landing/FloatingCTA.tsx',
      'components/landing/ExitIntentPopup.tsx',
      'app/components/FinalCTA.tsx',
      'app/components/Header.tsx',
    ]

    for (const rel of wiredFiles) {
      const src = fs.readFileSync(path.join(root, rel), 'utf8')
      expect(src).toContain('openPrelaunchAccessModal')
    }
  })

  it('accepts unauthenticated landing page submissions and silently ignores bot honeypot payloads', async () => {
    mockGetServerSession.mockResolvedValue(null)
    mockSubmitPrelaunchAccessRequest.mockClear()
    mockSubmitPrelaunchAccessRequest.mockResolvedValueOnce({
      id: 'req-landing-1',
      email: 'guest@studio.com',
      requested_tier: 'pro',
      requested_credits: 10000,
      request_type: 'initial_access',
      status: 'pending',
    })

    const { POST } = await import('@/app/api/access-requests/route')

    // 1. Legitimate unauthenticated landing visitor submission
    const res = await POST(
      new NextRequest('https://sceneflowai.studio/api/access-requests', {
        method: 'POST',
        body: JSON.stringify({
          email: 'guest@studio.com',
          fullName: 'Jordan Lee',
          companyName: 'Sunset Films',
          useCase: 'agency',
          requestedTier: 'pro',
          requestedCredits: 10000,
          projectDetails: 'Client ad campaign',
          source: 'pricing-grid',
          website: '',
        }),
      })
    )
    expect(res.status).toBe(200)
    expect(mockSubmitPrelaunchAccessRequest).toHaveBeenCalledTimes(1)
    expect(mockSubmitPrelaunchAccessRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'guest@studio.com',
        userId: null,
        fullName: 'Jordan Lee',
        companyName: 'Sunset Films',
        useCase: 'agency',
        requestedTier: 'pro',
        requestedCredits: 10000,
      })
    )

    // 2. Honeypot bot payload silently dropped
    mockSubmitPrelaunchAccessRequest.mockClear()
    const botRes = await POST(
      new NextRequest('https://sceneflowai.studio/api/access-requests', {
        method: 'POST',
        body: JSON.stringify({
          email: 'bot@spam.example',
          website: 'https://spam.example',
        }),
      })
    )
    expect(botRes.status).toBe(200)
    expect(mockSubmitPrelaunchAccessRequest).not.toHaveBeenCalled()
  })

  it('keeps DB_POOL_MAX=1 transaction safety by pre-resolving tiers and passing tx to SubscriptionTier.findOne', () => {
    const src = fs.readFileSync(
      path.join(root, 'lib/admin/accessControlService.ts'),
      'utf8'
    )
    expect(src).toContain('preResolvedTier')
    expect(src).toContain('...(tx ? { transaction: tx } : {})')
    expect(src).not.toMatch(/Promise\.all\(\[\s*sequelize\.query/)
  })
})

describe('Intent & Risk Screening + January Waitlist Notice', () => {
  it('flags suspicious anonymous handles like quickcreep666@gmail.com as high_risk', () => {
    const res = assessPrelaunchAccessRequest({
      email: 'quickcreep666@gmail.com',
      fullName: 'quickcreep666',
      requestedTier: 'explorer',
    })
    expect(res.riskLevel).toBe('high_risk')
    expect(res.suggestedAction).toBe('hold_or_decline')
    expect(res.trustScore).toBeLessThan(40)
    expect(res.riskSignals.length).toBeGreaterThan(0)
  })

  it('classifies ambiguous consumer-domain requests like das.anupam@gmail.com (Game Robotics) as review', () => {
    const res = assessPrelaunchAccessRequest({
      email: 'das.anupam@gmail.com',
      fullName: 'Anupam Das',
      companyName: 'Game Robotics',
      useCase: 'commercial_ads',
      requestedTier: 'explorer',
      projectDetails: 'test',
    })
    expect(res.riskLevel).toBe('review')
    expect(res.suggestedAction).toBe('vet_via_jan_waitlist')
  })

  it('classifies custom-domain studio applicants with referenceUrl and production details as trusted', () => {
    const res = assessPrelaunchAccessRequest({
      email: 'elena.vance@northstarfilms.co',
      fullName: 'Elena Vance',
      companyName: 'Northstar Films',
      referenceUrl: 'https://northstarfilms.co',
      useCase: 'agency',
      requestedTier: 'pro',
      projectDetails:
        'We are producing a 6-episode documentary mini-series and client commercial storyboard pitch deck for Q1 release.',
      accountRegistered: true,
    })
    expect(res.riskLevel).toBe('trusted')
    expect(res.suggestedAction).toBe('approve_explorer')
    expect(res.trustScore).toBeGreaterThanOrEqual(72)
  })

  it('flags disposable domains and competitive/reverse-engineering intent as high_risk', () => {
    const disposable = assessPrelaunchAccessRequest({
      email: 'anon@mailinator.com',
      fullName: 'Test User',
      projectDetails: 'Building a short film',
    })
    expect(disposable.riskLevel).toBe('high_risk')

    const spy = assessPrelaunchAccessRequest({
      email: 'researcher@competitorlabs.ai',
      fullName: 'Sam Lee',
      companyName: 'Competitor Labs',
      projectDetails:
        'Evaluating and benchmarking your prompt architecture to reverse engineer the video pipeline for competitor analysis.',
    })
    expect(spy.riskLevel).toBe('high_risk')
    expect(spy.suggestedAction).toBe('hold_or_decline')
  })

  it('normalizes safe URLs and rejects unsafe schemes in normalizeReferenceUrl', () => {
    expect(normalizeReferenceUrl('northstarfilms.co')).toBe('https://northstarfilms.co')
    expect(normalizeReferenceUrl('https://youtube.com/@studio')).toBe('https://youtube.com/@studio')
    expect(normalizeReferenceUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeReferenceUrl('   ')).toBeNull()
  })

  it('captures referenceUrl, source, IP, and User-Agent on POST /api/access-requests and mentions January early access', async () => {
    mockGetServerSession.mockResolvedValue(null)
    mockSubmitPrelaunchAccessRequest.mockClear()
    mockSubmitPrelaunchAccessRequest.mockResolvedValueOnce({
      id: 'req-jan-1',
      email: 'director@indiehouse.tv',
      requested_tier: 'pro',
      requested_credits: 10000,
      request_type: 'initial_access',
      status: 'pending',
    })

    const { POST } = await import('@/app/api/access-requests/route')
    const res = await POST(
      new NextRequest('https://sceneflowai.studio/api/access-requests', {
        method: 'POST',
        headers: {
          'x-forwarded-for': '203.0.113.42, 10.0.0.1',
          'user-agent': 'Mozilla/5.0 StudioTest',
        },
        body: JSON.stringify({
          email: 'director@indiehouse.tv',
          fullName: 'Maya Chen',
          companyName: 'IndieHouse TV',
          referenceUrl: 'indiehouse.tv',
          useCase: 'filmmaker',
          requestedTier: 'pro',
          projectDetails: 'Episodic sci-fi pilot storyboard & animatic workflow.',
          source: 'hero-cta',
        }),
      })
    )

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.message).toContain('January')
    expect(mockSubmitPrelaunchAccessRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'director@indiehouse.tv',
        referenceUrl: 'https://indiehouse.tv',
        source: 'hero-cta',
        requestIp: '203.0.113.42',
        userAgent: 'Mozilla/5.0 StudioTest',
      })
    )
  })

  it('requires admin session for notify-waitlist action and delegates cleanly when authorized', async () => {
    const { POST } = await import('@/app/api/admin/access/route')

    mockGetServerSession.mockResolvedValueOnce({
      user: { email: 'das.anupam@gmail.com' },
    })
    const forbiddenRes = await POST(
      new NextRequest('https://sceneflowai.studio/api/admin/access', {
        method: 'POST',
        body: JSON.stringify({ action: 'notify-waitlist' }),
      })
    )
    expect(forbiddenRes.status).toBe(403)

    mockGetServerSession.mockResolvedValueOnce({
      user: { email: 'brian@sceneflowai.studio' },
    })
    mockAdminSendJanuaryWaitlistNotice.mockResolvedValueOnce({
      sentCount: 1,
      skippedCount: 1,
      failedCount: 0,
      sentEmails: ['das.anupam@gmail.com'],
      skippedEmails: ['quickcreep666@gmail.com'],
      errors: [],
    })

    const okRes = await POST(
      new NextRequest('https://sceneflowai.studio/api/admin/access', {
        method: 'POST',
        body: JSON.stringify({
          action: 'notify-waitlist',
          onlyTrustedAndReview: true,
        }),
      })
    )
    expect(okRes.status).toBe(200)
    const okJson = await okRes.json()
    expect(okJson.sentCount).toBe(1)
    expect(okJson.skippedEmails).toEqual(['quickcreep666@gmail.com'])
    expect(mockAdminSendJanuaryWaitlistNotice).toHaveBeenCalledWith({
      adminEmail: 'brian@sceneflowai.studio',
      requestId: null,
      onlyTrustedAndReview: true,
      includeAlreadyNotified: false,
    })
  })
})
