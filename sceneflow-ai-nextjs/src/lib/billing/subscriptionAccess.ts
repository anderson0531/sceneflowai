import {
  hasPurchasedExplorer,
  normalizeTierName,
  type BillingTierName,
} from '@/lib/billing/tierCatalog'

export interface SubscriptionAccessState {
  subscriptionStatus?: string | null
  tierName?: string | null
  tierId?: string | null
  oneTimeTiersPurchased?: string[] | null
  isAdmin?: boolean
}

export interface ProducerTeamAccessState {
  subscriptionStatus?: string | null
  tierName?: string | null
  collaborationSeats?: number | null
  isAdmin?: boolean
}

/** Plans that include the Producer & Team operational workspace (White-Label + Multi-PM Seats). */
export const PRODUCER_TEAM_TIERS: readonly BillingTierName[] = [
  'pro',
  'studio',
  'enterprise',
] as const

/**
 * Returns true only when the user has purchased an active plan that includes
 * Producer & Team features (Operator Pro, Agency Scale, or Enterprise), or is a verified admin.
 */
export function hasProducerTeamAccess(state: ProducerTeamAccessState): boolean {
  if (state.isAdmin) {
    return true
  }

  const status = (state.subscriptionStatus || '').trim().toLowerCase()
  const isActive = status === 'active' || status === 'trial'
  if (!isActive) {
    return false
  }

  const rawTier = (state.tierName || '').trim().toLowerCase()
  if (rawTier === 'studio_pro') {
    return true
  }

  const normalized = rawTier ? normalizeTierName(rawTier) : null
  if (normalized && PRODUCER_TEAM_TIERS.includes(normalized)) {
    return true
  }

  if (typeof state.collaborationSeats === 'number' && state.collaborationSeats > 1) {
    return true
  }

  return false
}

/**
 * Returns true if the user is a verified platform admin, has an active recurring
 * subscription, or has purchased the one-time Explorer pass.
 */
export function hasActiveSubscriptionAccess(state: SubscriptionAccessState): boolean {
  if (state.isAdmin) {
    return true
  }

  const status = (state.subscriptionStatus || '').trim().toLowerCase()
  const hasActiveRecurring =
    (status === 'active' || status === 'trial') &&
    Boolean(state.tierName || state.tierId)

  const hasExplorer = hasPurchasedExplorer(state.oneTimeTiersPurchased ?? undefined)

  return hasActiveRecurring || hasExplorer
}

/**
 * Routes inside /dashboard that remain accessible when a user does not yet
 * have an active subscription so they can complete checkout, manage their profile, or view help.
 */
export function isSubscriptionExemptDashboardPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  return (
    pathname.startsWith('/dashboard/settings/billing') ||
    pathname.startsWith('/dashboard/settings/profile') ||
    pathname.startsWith('/dashboard/help')
  )
}
