import { User, SubscriptionTier } from '@/models'
import { isUuid } from '@/lib/auth/isUuid'
import { normalizeTierName, type BillingTierName } from '@/lib/billing/tierCatalog'

const CACHE_TTL_MS = 60_000
const MAX_CACHE_ENTRIES = 500

interface CachedTier {
  tier: BillingTierName | null
  expiresAt: number
}

const tierCache = new Map<string, CachedTier>()

/**
 * Resolves a user's active billing tier (`express`, `starter`, `pro`, `studio`,
 * `hobbyist`, `explorer`, `enterprise`) for server-side wholesale compute quoting.
 *
 * - Safe in unit tests (returns `null` without DB calls when `VITEST` is set or userId is non-UUID).
 * - Fails open to `null` (2.0× retail rate) if DB is unreachable so generations never break.
 */
export async function resolveActiveUserTier(
  userId?: string | null
): Promise<BillingTierName | null> {
  if (!userId || typeof userId !== 'string') return null
  if (process.env.VITEST || process.env.NODE_ENV === 'test') return null
  if (!isUuid(userId)) return null

  const now = Date.now()
  const cached = tierCache.get(userId)
  if (cached && cached.expiresAt > now) {
    return cached.tier
  }

  try {
    if (typeof User?.findByPk !== 'function') return null
    const user = await User.findByPk(userId, {
      attributes: ['id', 'subscription_tier_id', 'subscription_status', 'one_time_tiers_purchased'],
    })
    if (!user) {
      cacheTier(userId, null, now)
      return null
    }

    const status = String((user as any).subscription_status || '').toLowerCase()
    const isActiveSub = status === 'active' || status === 'trial'
    let resolved: BillingTierName | null = null

    if (isActiveSub && (user as any).subscription_tier_id && typeof SubscriptionTier?.findByPk === 'function') {
      const tierRow = await SubscriptionTier.findByPk((user as any).subscription_tier_id, {
        attributes: ['name'],
      })
      if (tierRow?.name) {
        resolved = normalizeTierName(String(tierRow.name))
      }
    }

    if (!resolved) {
      const oneTime = (user as any).one_time_tiers_purchased
      if (Array.isArray(oneTime)) {
        if (oneTime.includes('hobbyist')) resolved = 'hobbyist'
        else if (oneTime.includes('explorer') || oneTime.includes('trial')) resolved = 'explorer'
      }
    }

    cacheTier(userId, resolved, now)
    return resolved
  } catch (err) {
    console.warn('[resolveActiveUserTier] Falling back to retail tier:', err)
    return null
  }
}

function cacheTier(userId: string, tier: BillingTierName | null, now: number): void {
  if (tierCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = tierCache.keys().next().value
    if (oldestKey) tierCache.delete(oldestKey)
  }
  tierCache.set(userId, { tier, expiresAt: now + CACHE_TTL_MS })
}

export function clearUserTierCache(userId?: string): void {
  if (userId) tierCache.delete(userId)
  else tierCache.clear()
}
