import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '../../../../lib/auth'
import { AuthService } from '../../../../services/AuthService'
import { CreditService } from '../../../../services/CreditService'
import { User, SubscriptionTier } from '@/models'
import { resolveUser } from '@/lib/userHelper'
import { reconcileWhopUserPayments } from '@/lib/billing/whopReconcile'
import { fulfillPendingApprovedGrantForUser } from '@/lib/admin/accessControlService'
import { hasActiveSubscriptionAccess } from '@/lib/billing/subscriptionAccess'
import { isAdminEmail } from '@/lib/adminUtils'

async function loadUserWithTier(userIdOrEmail: string): Promise<{
  user: User
  tier: SubscriptionTier | null
}> {
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      userIdOrEmail
    )
  if (isUuid) {
    try {
      const direct = (await User.findByPk(userIdOrEmail, {
        include: [
          {
            model: SubscriptionTier,
            as: 'subscriptionTier',
            required: false,
          },
        ],
      })) as (User & { subscriptionTier?: SubscriptionTier | null }) | null
      if (direct) {
        return { user: direct, tier: direct.subscriptionTier || null }
      }
    } catch {
      /* fall back to resolveUser */
    }
  }

  const resolved = await resolveUser(userIdOrEmail)
  let tier: SubscriptionTier | null = null
  if (resolved.subscription_tier_id) {
    try {
      tier = await SubscriptionTier.findByPk(resolved.subscription_tier_id)
    } catch {
      tier = null
    }
  }
  return { user: resolved, tier }
}

/**
 * GET /api/subscription/status
 * Get user's subscription details and credit breakdown
 */
export async function GET(req: NextRequest) {
  try {
    // Get user ID from session or token
    let userId: string | null = null

    try {
      const session: any = await getServerSession(authOptions as any)
      if (session && session.user) {
        userId = session.user.id || null
      }
    } catch {}

    if (!userId) {
      const auth = req.headers.get('authorization') || ''
      const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
      if (token) {
        const vr = await AuthService.verifyToken(token)
        if (vr.success && vr.user) {
          userId = vr.user.id
        }
      }
    }

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    let { user, tier } = await loadUserWithTier(userId)

    const shouldReconcile = req.nextUrl.searchParams.get('reconcile') === '1'
    const alreadyHasAccess = hasActiveSubscriptionAccess({
      subscriptionStatus: user.subscription_status ?? null,
      tierName: tier?.name ?? null,
      tierId: tier?.id ?? null,
      oneTimeTiersPurchased: Array.isArray(user.one_time_tiers_purchased)
        ? user.one_time_tiers_purchased
        : [],
      isAdmin: isAdminEmail(user.email),
    })

    // Only probe prelaunch approval grants when the user lacks active access
    // (or when reconciliation is explicitly requested) to keep hot dashboard loads fast.
    if (!alreadyHasAccess || shouldReconcile) {
      try {
        const fulfilled = await fulfillPendingApprovedGrantForUser({
          id: user.id,
          email: user.email,
        })
        if (fulfilled) {
          ;({ user, tier } = await loadUserWithTier(user.id))
        }
      } catch (fulfillErr) {
        console.warn('[Subscription Status API] Prelaunch auto-fulfill warning:', fulfillErr)
      }
    }

    if (shouldReconcile) {
      const reconciled = await reconcileWhopUserPayments({
        id: user.id,
        email: user.email,
        whop_user_id: user.whop_user_id,
      })
      if (reconciled.fulfilledPayments.length > 0) {
        ;({ user, tier } = await loadUserWithTier(user.id))
      }
    }

    const credits = await CreditService.getCreditBreakdownForUser(user)
    const accountActive = user.is_active !== false

    return NextResponse.json({
      success: true,
      subscription: {
        tier: accountActive && tier ? {
          id: tier.id,
          name: tier.name,
          display_name: tier.display_name,
          monthly_price_usd: Number(tier.monthly_price_usd),
          annual_price_usd: Number(tier.annual_price_usd),
          included_credits_monthly: Number(tier.included_credits_monthly),
          max_projects: tier.max_projects ?? null,
          storage_gb: tier.storage_gb,
          max_resolution: tier.max_resolution,
          ai_model_access: tier.ai_model_access,
          byok_access: tier.byok_access,
          processing_priority: tier.processing_priority,
          collaboration_seats: tier.collaboration_seats,
          features: tier.features,
        } : null,
        status: accountActive ? user.subscription_status : 'cancelled',
        startDate: user.subscription_start_date || null,
        endDate: user.subscription_end_date || null,
        monthlyCredits: Number(user.subscription_credits_monthly || 0),
        creditsExpiresAt: user.subscription_credits_expires_at || null,
      },
      credits: {
        subscription_credits: credits.subscription_credits,
        subscription_expires_at: credits.subscription_expires_at,
        addon_credits: credits.addon_credits,
        total_credits: credits.total_credits,
        pack_expires_at: credits.pack_expires_at,
      },
      one_time_tiers_purchased: accountActive ? (user.one_time_tiers_purchased || []) : [],
      isAdmin: isAdminEmail(user.email),
      profile: {
        first_name: user.first_name || null,
        last_name: user.last_name || null,
        username: user.username || null,
      },
    })
  } catch (error) {
    console.error('[Subscription Status API] Error fetching subscription status:', error)

    if (
      process.env.ALLOW_DEMO_CREDIT_FALLBACK === 'true' &&
      process.env.NODE_ENV !== 'production'
    ) {
      const fallbackEnd = new Date(Date.now() + 24 * 24 * 60 * 60 * 1000).toISOString()
      return NextResponse.json({
        success: true,
        subscription: {
          tier: {
            id: 'tier-studio-pro-sandbox',
            name: 'studio_pro',
            display_name: 'Studio Pro',
            monthly_price_usd: 99,
            annual_price_usd: 990,
            included_credits_monthly: 25000,
            storage_gb: 250,
            max_resolution: '4K',
            ai_model_access: 'all',
            byok_access: true,
            processing_priority: 'priority',
            collaboration_seats: 5,
            features: [
              'Series Continuity Library',
              '7-Language Localization & Lip-Sync',
              'Client Screening Room & Producer Hub',
              '4K Master Export',
            ],
          },
          status: 'active',
          startDate: '2026-11-01T00:00:00.000Z',
          endDate: fallbackEnd,
          monthlyCredits: 25000,
          creditsExpiresAt: fallbackEnd,
        },
        credits: {
          subscription_credits: 18450,
          subscription_expires_at: fallbackEnd,
          addon_credits: 5000,
          total_credits: 23450,
          pack_expires_at: null,
        },
        one_time_tiers_purchased: [],
        demoFallback: true,
      })
    }

    return NextResponse.json(
      {
        success: false,
        error: 'Credits service temporarily unavailable',
        code: 'SUBSCRIPTION_UNAVAILABLE',
      },
      { status: 503 }
    )
  }
}
