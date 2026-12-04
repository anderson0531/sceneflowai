import crypto from 'crypto'
import {
  getWhopCharterPlanId,
  getWhopPlanId,
  normalizeCharterOfferId,
  normalizeTierName,
} from './tierCatalog'
import { ensureWhopRuntimeConfig, getWhopClient, getWhopCompanyId } from './whopClient'

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'

function randomCodeSuffix(length = 6): string {
  const bytes = crypto.randomBytes(length)
  let out = ''
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length]
  }
  return out
}

export interface CreateWhopInvitePromoInput {
  tierName: string
  recipientEmail: string
  discountPercent?: number
  durationMonths?: number
  expiresInDays?: number
}

export interface CreatedWhopInvitePromo {
  code: string | null
  promoCodeId: string | null
  planId: string | null
  tierName: string
  discountPercent: number
  durationMonths: number
  expiresAt: string | null
}

/**
 * Resolves the canonical checkout tier identifier and corresponding Whop plan ID.
 * Defaults vague or free-grant placeholders ('keep', 'none', '') to 'starter' so
 * invited applicants check out on a recurring plan (which requires a card on Whop).
 */
export function resolveInviteCheckoutTierAndPlan(rawTier?: string | null): {
  tierName: string
  planId: string | null
} {
  const clean = (rawTier || '').trim().toLowerCase()
  const targetTier = !clean || clean === 'keep' || clean === 'none' ? 'starter' : clean

  const charterOffer = normalizeCharterOfferId(targetTier)
  if (charterOffer) {
    const charterPlanId = getWhopCharterPlanId(charterOffer)
    if (charterPlanId) {
      return { tierName: charterOffer, planId: charterPlanId }
    }
    return { tierName: 'pro', planId: getWhopPlanId('pro') || null }
  }

  const normalized = normalizeTierName(targetTier) || 'starter'
  return {
    tierName: normalized,
    planId: getWhopPlanId(normalized) || null,
  }
}

/**
 * Generates a single-use, plan-scoped Whop promo code for an approved early-access applicant.
 */
export async function createSingleUseWhopInvitePromo(
  input: CreateWhopInvitePromoInput
): Promise<CreatedWhopInvitePromo> {
  const { tierName, planId } = resolveInviteCheckoutTierAndPlan(input.tierName)

  const rawDiscount = Number(input.discountPercent ?? 100)
  const discountPercent = Number.isFinite(rawDiscount)
    ? Math.max(0, Math.min(100, Math.round(rawDiscount)))
    : 100
  const rawDuration = Number(input.durationMonths ?? 1)
  const durationMonths = Number.isFinite(rawDuration)
    ? Math.max(1, Math.min(12, Math.round(rawDuration)))
    : 1
  const rawExpiryDays = Number(input.expiresInDays ?? 14)
  const expiresInDays = Number.isFinite(rawExpiryDays)
    ? Math.max(1, Math.min(90, Math.round(rawExpiryDays)))
    : 14

  const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString()

  if (discountPercent === 0) {
    return {
      code: null,
      promoCodeId: null,
      planId,
      tierName,
      discountPercent: 0,
      durationMonths: 0,
      expiresAt,
    }
  }

  if (!planId) {
    throw new Error(`No Whop plan configured for invited tier: ${tierName}`)
  }

  await ensureWhopRuntimeConfig()
  const client = getWhopClient()
  const companyId = getWhopCompanyId()

  const tierSlug = tierName.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'VIP'
  const code = `SF-${tierSlug}-${randomCodeSuffix(6)}`

  const promo = await client.promoCodes.create({
    company_id: companyId,
    code,
    amount_off: discountPercent,
    base_currency: 'usd',
    promo_type: 'percentage',
    promo_duration_months: durationMonths,
    new_users_only: false,
    one_per_customer: true,
    stock: 1,
    unlimited_stock: false,
    plan_ids: [planId],
    expires_at: expiresAt,
  })

  return {
    code: promo.code || code,
    promoCodeId: promo.id || null,
    planId,
    tierName,
    discountPercent,
    durationMonths,
    expiresAt: promo.expires_at || expiresAt,
  }
}
