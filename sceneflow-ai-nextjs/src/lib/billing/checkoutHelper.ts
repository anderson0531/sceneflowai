import {
  ADDON_PACK_CATALOG,
  CHARTER_OFFER_CATALOG,
  CHECKOUT_TIER_NAMES,
  getCheckoutReturnUrl,
  getWhopAddonPlanId,
  getWhopCharterPlanId,
  getWhopPlanId,
  isWhopPaymentEnabled,
  normalizeAddonPackId,
  normalizeCharterOfferId,
  normalizeTierName,
  type AddonPackId,
  type BillingTierName,
  type CharterOfferId,
} from './tierCatalog'
import { ensureWhopRuntimeConfig, getWhopClient, getWhopCompanyId } from './whopClient'
import { SubscriptionService } from '@/services/SubscriptionService'

export interface CheckoutSessionResult {
  sessionId: string
  planId: string
  tierName: BillingTierName | AddonPackId | CharterOfferId
  returnUrl: string
  purchaseUrl: string
  promoCode?: string
}

function buildCleanMetadata(
  raw: Record<string, string | undefined>
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string' && v.trim().length > 0) {
      out[k] = v.trim()
    }
  }
  return out
}

function resolveWhopApiRedirectUrl(returnUrl: string): string {
  if (returnUrl.startsWith('https://')) {
    return returnUrl.replace(/^https:\/\/sceneflowai\.studio\b/, 'https://www.sceneflowai.studio')
  }
  return 'https://www.sceneflowai.studio/dashboard/settings/billing?checkout=success'
}

export function buildWhopPurchaseUrl(
  rawPurchaseUrl: string | null | undefined,
  sessionId: string,
  userEmail?: string | null,
  promoCode?: string | null
): string {
  const base =
    rawPurchaseUrl && rawPurchaseUrl.startsWith('https://')
      ? rawPurchaseUrl
      : `https://whop.com/checkout/${sessionId}/`
  try {
    const url = new URL(base)
    if (userEmail && userEmail.trim()) {
      url.searchParams.set('email', userEmail.trim())
    }
    if (promoCode && promoCode.trim()) {
      url.searchParams.set('promoCode', promoCode.trim())
    }
    return url.toString()
  } catch {
    return base
  }
}

export function isValidCheckoutTier(tierName: string): tierName is BillingTierName {
  const normalized = normalizeTierName(tierName)
  return normalized !== null && CHECKOUT_TIER_NAMES.includes(normalized)
}

export function isValidAddonPack(packId: string): packId is AddonPackId {
  return normalizeAddonPackId(packId) !== null
}

export function isValidCharterOffer(offerId: string): offerId is CharterOfferId {
  return normalizeCharterOfferId(offerId) !== null
}

export async function createWhopCharterCheckoutSession(
  userId: string,
  charterOfferId: string,
  userEmail?: string | null,
  extraMetadata?: Record<string, string | undefined>,
  promoCode?: string | null
): Promise<CheckoutSessionResult> {
  await ensureWhopRuntimeConfig()

  const normalizedOffer = normalizeCharterOfferId(charterOfferId)
  if (!normalizedOffer) {
    throw new Error(`Invalid charter offer: ${charterOfferId}`)
  }

  const offer = CHARTER_OFFER_CATALOG[normalizedOffer]
  const planId = getWhopCharterPlanId(normalizedOffer)
  if (!planId) {
    throw new Error(`Whop plan not configured for charter offer: ${normalizedOffer}`)
  }

  const client = getWhopClient()
  const baseReturn = getCheckoutReturnUrl('success')
  const producerReturn = baseReturn.replace(
    '/dashboard/settings/billing',
    '/dashboard/settings/producer?onboarding=1'
  )
  const returnUrl = producerReturn.replace('?onboarding=1?', '?onboarding=1&')
  const whopRedirectUrl = resolveWhopApiRedirectUrl(returnUrl)

  const checkoutConfig = await client.checkoutConfigurations.create({
    plan_id: planId,
    variant_id: planId,
    allow_promo_codes: true,
    metadata: buildCleanMetadata({
      user_id: userId,
      charter_offer: normalizedOffer,
      tier_name: offer.grantsTier,
      charter_credits: String(offer.credits),
      charter_duration_days: String(offer.durationDays),
      user_email: userEmail || undefined,
      ...extraMetadata,
    }),
    redirect_url: whopRedirectUrl,
    source_url: whopRedirectUrl,
  } as Parameters<typeof client.checkoutConfigurations.create>[0])

  const sessionPlanId =
    checkoutConfig.plan?.id ||
    (checkoutConfig as { variant?: { id?: string } }).variant?.id ||
    planId
  const cleanPromo = promoCode?.trim() || undefined
  const purchaseUrl = buildWhopPurchaseUrl(
    checkoutConfig.purchase_url,
    checkoutConfig.id,
    userEmail,
    cleanPromo
  )

  return {
    sessionId: checkoutConfig.id,
    planId: sessionPlanId,
    tierName: normalizedOffer,
    returnUrl,
    purchaseUrl,
    ...(cleanPromo ? { promoCode: cleanPromo } : {}),
  }
}

export async function createWhopCheckoutSession(
  userId: string,
  tierName: string,
  userEmail?: string | null,
  extraMetadata?: Record<string, string | undefined>,
  promoCode?: string | null
): Promise<CheckoutSessionResult> {
  await ensureWhopRuntimeConfig()

  const normalizedTier = normalizeTierName(tierName)
  if (!normalizedTier || !CHECKOUT_TIER_NAMES.includes(normalizedTier)) {
    throw new Error(`Invalid checkout tier: ${tierName}`)
  }

  if (normalizedTier === 'explorer') {
    const canPurchase = await SubscriptionService.canPurchaseOneTimeTier(
      userId,
      'explorer'
    )
    if (!canPurchase) {
      throw new Error('Explorer can only be purchased once per account')
    }
  }

  const planId = getWhopPlanId(normalizedTier)
  if (!planId) {
    throw new Error(`Whop plan not configured for tier: ${normalizedTier}`)
  }

  const client = getWhopClient()
  const returnUrl = getCheckoutReturnUrl('success')
  const whopRedirectUrl = resolveWhopApiRedirectUrl(returnUrl)

  const checkoutConfig = await client.checkoutConfigurations.create({
    plan_id: planId,
    variant_id: planId,
    allow_promo_codes: true,
    metadata: buildCleanMetadata({
      user_id: userId,
      tier_name: normalizedTier,
      user_email: userEmail || undefined,
      ...extraMetadata,
    }),
    redirect_url: whopRedirectUrl,
    source_url: whopRedirectUrl,
  } as Parameters<typeof client.checkoutConfigurations.create>[0])

  const sessionPlanId =
    checkoutConfig.plan?.id ||
    (checkoutConfig as { variant?: { id?: string } }).variant?.id ||
    planId
  const cleanPromo = promoCode?.trim() || undefined
  const purchaseUrl = buildWhopPurchaseUrl(
    checkoutConfig.purchase_url,
    checkoutConfig.id,
    userEmail,
    cleanPromo
  )

  return {
    sessionId: checkoutConfig.id,
    planId: sessionPlanId,
    tierName: normalizedTier,
    returnUrl,
    purchaseUrl,
    ...(cleanPromo ? { promoCode: cleanPromo } : {}),
  }
}

export async function createWhopAddonCheckoutSession(
  userId: string,
  addonPackId: string,
  userEmail?: string | null,
  extraMetadata?: Record<string, string | undefined>
): Promise<CheckoutSessionResult> {
  await ensureWhopRuntimeConfig()

  const normalizedPack = normalizeAddonPackId(addonPackId)
  if (!normalizedPack) {
    throw new Error(`Invalid add-on pack: ${addonPackId}`)
  }

  const canPurchase = await SubscriptionService.canPurchaseAddonPack(userId)
  if (!canPurchase) {
    throw new Error(
      'Subscriber Add-On Credit Packs require an active monthly subscription (Creator Express, Creator Studio, Operator Pro, or Agency Scale)'
    )
  }

  const pack = ADDON_PACK_CATALOG[normalizedPack]
  const planId = getWhopAddonPlanId(normalizedPack)
  if (!planId) {
    throw new Error(`Whop plan not configured for add-on pack: ${normalizedPack}`)
  }

  const client = getWhopClient()
  const returnUrl = getCheckoutReturnUrl('success')
  const whopRedirectUrl = resolveWhopApiRedirectUrl(returnUrl)

  const checkoutConfig = await client.checkoutConfigurations.create({
    plan_id: planId,
    variant_id: planId,
    allow_promo_codes: true,
    metadata: buildCleanMetadata({
      user_id: userId,
      addon_pack: normalizedPack,
      addon_credits: String(pack.credits),
      addon_price_usd: String(pack.priceUsd),
      user_email: userEmail || undefined,
      ...extraMetadata,
    }),
    redirect_url: whopRedirectUrl,
    source_url: whopRedirectUrl,
  } as Parameters<typeof client.checkoutConfigurations.create>[0])

  const sessionPlanId =
    checkoutConfig.plan?.id ||
    (checkoutConfig as { variant?: { id?: string } }).variant?.id ||
    planId
  const purchaseUrl = buildWhopPurchaseUrl(
    checkoutConfig.purchase_url,
    checkoutConfig.id,
    userEmail
  )

  return {
    sessionId: checkoutConfig.id,
    planId: sessionPlanId,
    tierName: normalizedPack,
    returnUrl,
    purchaseUrl,
  }
}

export async function handleDemoCheckout(
  userId: string,
  tierOrPackName: string
): Promise<{ success: true; redirectUrl: string }> {
  const normalizedCharter = normalizeCharterOfferId(tierOrPackName)
  if (normalizedCharter) {
    await SubscriptionService.activateCharterOffer(userId, normalizedCharter, {
      source: 'demo_checkout',
    })
    return {
      success: true,
      redirectUrl: '/dashboard/settings/producer?onboarding=1&checkout=success',
    }
  }

  const normalizedPack = normalizeAddonPackId(tierOrPackName)
  if (normalizedPack) {
    const pack = ADDON_PACK_CATALOG[normalizedPack]
    await SubscriptionService.purchaseAddonCredits(userId, pack.credits, pack.priceUsd)
    return {
      success: true,
      redirectUrl: '/dashboard/settings/billing?checkout=success',
    }
  }

  const normalizedTier = normalizeTierName(tierOrPackName)
  if (!normalizedTier) {
    throw new Error(`Invalid tier: ${tierOrPackName}`)
  }

  if (normalizedTier === 'explorer') {
    await SubscriptionService.grantExplorerPurchase(userId)
  } else {
    await SubscriptionService.activateSubscription(userId, normalizedTier, {
      source: 'demo_checkout',
    })
  }

  return {
    success: true,
    redirectUrl: '/dashboard/settings/billing?checkout=success',
  }
}

export function isCheckoutConfigured(): boolean {
  if (!isWhopPaymentEnabled()) return false
  const apiKey = (process.env.WHOP_API_KEY || '').replace(/\\n/g, '').trim()
  const companyId = getWhopCompanyId()
  return Boolean(apiKey && companyId)
}

/** Demo checkout only when Whop is not configured and demo/dev mode is explicitly enabled. */
export function shouldUseDemoCheckout(): boolean {
  if (isCheckoutConfigured()) return false
  return (
    process.env.DEMO_MODE === 'true' ||
    (process.env.NODE_ENV === 'development' && process.env.FORCE_WHOP_CHECKOUT !== 'true')
  )
}
