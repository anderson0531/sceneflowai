'use client'

/**
 * Client-side in-flight deduplication and short-lived cache for
 * `GET /api/subscription/status`.
 *
 * Prevents `SubscriptionAccessGate`, `useDashboardData`, and `ProjectLimitBanner`
 * from firing duplicate `/api/subscription/status` requests on the same mount or
 * re-blocking every client-side navigation between Dashboard routes.
 */

export interface SubscriptionStatusResponse {
  success: boolean
  subscription?: {
    tier: {
      id: string
      name: string
      display_name: string
      monthly_price_usd?: number
      annual_price_usd?: number
      included_credits_monthly: number
      max_projects?: number | null
      storage_gb?: number
      max_resolution?: string
      ai_model_access?: string
      byok_access?: boolean
      processing_priority?: string
      collaboration_seats?: number
      features?: string[]
    } | null
    status: string | null
    startDate?: string | null
    endDate?: string | null
    monthlyCredits: number
    creditsExpiresAt?: string | null
  }
  credits?: {
    subscription_credits: number
    subscription_expires_at: string | null
    addon_credits: number
    total_credits: number
    pack_expires_at?: string | null
  }
  one_time_tiers_purchased?: string[]
  isAdmin?: boolean
  demoFallback?: boolean
  profile?: {
    first_name: string | null
    last_name: string | null
    username: string | null
  }
}

const MEMORY_TTL_MS = 45_000
const VERIFIED_ACCESS_TTL_MS = 5 * 60_000
const VERIFIED_STORAGE_KEY = 'sf_verified_studio_access_v1'

let cachedUserKey: string | null = null
let cachedPayload: SubscriptionStatusResponse | null = null
let cachedAt = 0
let verifiedAccessUserKey: string | null = null
let verifiedAccessAt = 0
let inFlightPromise: Promise<SubscriptionStatusResponse | null> | null = null

export function readVerifiedAccessCache(userKey?: string | null): boolean {
  if (!userKey) return false
  if (
    verifiedAccessUserKey === userKey &&
    Date.now() - verifiedAccessAt < VERIFIED_ACCESS_TTL_MS
  ) {
    return true
  }
  if (typeof window === 'undefined') return false
  try {
    const raw = window.sessionStorage.getItem(VERIFIED_STORAGE_KEY)
    if (!raw) return false
    const parsed = JSON.parse(raw) as { userKey?: string; verifiedAt?: number }
    if (
      parsed.userKey === userKey &&
      typeof parsed.verifiedAt === 'number' &&
      Date.now() - parsed.verifiedAt < VERIFIED_ACCESS_TTL_MS
    ) {
      verifiedAccessUserKey = userKey
      verifiedAccessAt = parsed.verifiedAt
      return true
    }
  } catch {
    /* ignore storage errors */
  }
  return false
}

export function writeVerifiedAccessCache(userKey?: string | null): void {
  if (!userKey) return
  const now = Date.now()
  verifiedAccessUserKey = userKey
  verifiedAccessAt = now
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(
      VERIFIED_STORAGE_KEY,
      JSON.stringify({ userKey, verifiedAt: now })
    )
  } catch {
    /* ignore */
  }
}

export function clearSubscriptionStatusCache(): void {
  cachedUserKey = null
  cachedPayload = null
  cachedAt = 0
  verifiedAccessUserKey = null
  verifiedAccessAt = 0
  inFlightPromise = null
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(VERIFIED_STORAGE_KEY)
    } catch {
      /* ignore */
    }
  }
}

export async function fetchSubscriptionStatusCached(options?: {
  userKey?: string | null
  force?: boolean
}): Promise<SubscriptionStatusResponse | null> {
  const userKey = options?.userKey || '__current__'
  const now = Date.now()

  if (
    !options?.force &&
    cachedPayload &&
    cachedUserKey === userKey &&
    now - cachedAt < MEMORY_TTL_MS
  ) {
    return cachedPayload
  }

  if (inFlightPromise && !options?.force && cachedUserKey === userKey) {
    return inFlightPromise
  }

  cachedUserKey = userKey
  const requestPromise = (async () => {
    try {
      const res = await fetch('/api/subscription/status', { cache: 'no-store' })
      if (!res.ok) return null
      const data = (await res.json()) as SubscriptionStatusResponse
      if (data?.success) {
        cachedPayload = data
        cachedAt = Date.now()
      }
      return data
    } catch {
      return null
    } finally {
      if (inFlightPromise === requestPromise) {
        inFlightPromise = null
      }
    }
  })()

  inFlightPromise = requestPromise
  return requestPromise
}
