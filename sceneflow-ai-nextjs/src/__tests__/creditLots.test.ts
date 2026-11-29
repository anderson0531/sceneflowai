import { readFileSync } from 'fs'
import path from 'path'
import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ADDON_CREDIT_SHELF_LIFE_DAYS,
  EXPLORER_CREDIT_SHELF_LIFE_DAYS,
  applyCreditRestore,
  applyCreditSpend,
  applyPackGrant,
  applySubscriptionGrant,
  createLot,
  evaluatePackRefund,
  evaluateSubscriptionRefund,
  expireDueLots,
  materializeLegacyLots,
  shelfLifeExpiresAt,
} from '@/lib/credits/creditLots'
import { passModelSavingsToNewPurchases } from '@/lib/credits/creditSchedulePolicy'
import { VIDEO_CREDIT_SCHEDULE_POLICY } from '@/lib/credits/videoEnginePricing'
import { PRICING_LANDING_COPY } from '@/config/landing/pricingLandingCopy'
import { TIER_CATALOG } from '@/lib/billing/tierCatalog'
import { GET as subscriptionCreditsCronGet } from '@/app/api/cron/subscription-credits/route'

const NOW = new Date('2026-10-06T00:00:00.000Z')

function daysFrom(days: number): Date {
  return new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000)
}

describe('credit lot shelf life', () => {
  it('expires Explorer in 90 days and each add-on pack in 12 months', () => {
    expect(EXPLORER_CREDIT_SHELF_LIFE_DAYS).toBe(90)
    expect(ADDON_CREDIT_SHELF_LIFE_DAYS).toBe(365)
    const explorer = shelfLifeExpiresAt('explorer', NOW)
    const addon = shelfLifeExpiresAt('addon', NOW)
    expect(explorer.toISOString()).toBe(daysFrom(90).toISOString())
    expect(addon.toISOString()).toBe(daysFrom(365).toISOString())
  })

  it('does not extend an older pack when a new pack is purchased', () => {
    const first = applyPackGrant({
      lots: [],
      source: 'addon',
      credits: 2000,
      now: NOW,
      ref: 'pack-a',
    })
    const later = new Date(NOW.getTime() + 30 * 24 * 60 * 60 * 1000)
    const second = applyPackGrant({
      lots: first.lots,
      source: 'addon',
      credits: 9000,
      now: later,
      ref: 'pack-b',
    })
    const older = second.lots.find((lot) => lot.ref === 'pack-a')
    const newer = second.lots.find((lot) => lot.ref === 'pack-b')
    expect(older?.expiresAt).toBe(first.expiresAt)
    expect(newer?.expiresAt).not.toBe(older?.expiresAt)
    expect(new Date(newer!.expiresAt).getTime()).toBeGreaterThan(new Date(older!.expiresAt).getTime())
  })

  it('spends the soonest expiry first, then the older pack', () => {
    const subscription = createLot({
      source: 'subscription',
      credits: 100,
      purchasedAt: NOW,
      expiresAt: daysFrom(10),
      id: 'sub',
    })
    const olderPack = createLot({
      source: 'addon',
      credits: 50,
      purchasedAt: daysFrom(-20),
      expiresAt: daysFrom(40),
      id: 'old-pack',
    })
    const newerPack = createLot({
      source: 'explorer',
      credits: 80,
      purchasedAt: NOW,
      expiresAt: daysFrom(40),
      id: 'new-pack',
    })
    const spent = applyCreditSpend({
      lots: [newerPack, olderPack, subscription],
      amount: 120,
      now: NOW,
      reason: 'ai_usage',
    })
    expect(spent.ok).toBe(true)
    expect(spent.usedSubscription).toBe(100)
    expect(spent.usedAddon).toBe(20)
    expect(spent.endingBalance).toBe(110)
    const oldRemaining = spent.lots.find((lot) => lot.id === 'old-pack')?.remaining
    const newRemaining = spent.lots.find((lot) => lot.id === 'new-pack')?.remaining
    expect(oldRemaining).toBe(30)
    expect(newRemaining).toBe(80)
  })

  it('drops unused subscription credits on renewal instead of rolling them over', () => {
    const current = createLot({
      source: 'subscription',
      credits: 4500,
      purchasedAt: daysFrom(-20),
      expiresAt: daysFrom(10),
      id: 'month-1',
    })
    current.remaining = 1200
    const pack = createLot({
      source: 'addon',
      credits: 2000,
      purchasedAt: daysFrom(-5),
      expiresAt: daysFrom(300),
      id: 'pack',
    })
    const renewal = applySubscriptionGrant({
      lots: [current, pack],
      credits: 4500,
      now: NOW,
      expiresAt: daysFrom(30),
      ref: 'renewal',
    })
    expect(renewal.duplicate).toBe(false)
    expect(renewal.droppedSubscription).toBe(1200)
    expect(renewal.granted).toBe(4500)
    expect(renewal.endingBalance).toBe(6500)
    expect(renewal.lots.filter((lot) => lot.source === 'subscription')).toHaveLength(1)
    expect(renewal.lots.find((lot) => lot.source === 'subscription')?.remaining).toBe(4500)
    expect(renewal.intents.some((intent) => intent.meta.kind === 'no_rollover')).toBe(true)
    expect(renewal.intents.some((intent) => intent.meta.rollover === false)).toBe(true)
  })

  it('ignores a duplicate subscription webhook inside the grant window', () => {
    const first = applySubscriptionGrant({
      lots: [],
      credits: 4500,
      now: NOW,
      expiresAt: daysFrom(30),
    })
    const second = applySubscriptionGrant({
      lots: first.lots,
      credits: 4500,
      now: new Date(NOW.getTime() + 60 * 1000),
      expiresAt: daysFrom(30),
    })
    expect(second.duplicate).toBe(true)
    expect(second.granted).toBe(0)
    expect(second.endingBalance).toBe(4500)
  })

  it('expires cancelled subscription credits and aged packs on their own dates', () => {
    const subscription = createLot({
      source: 'subscription',
      credits: 500,
      purchasedAt: daysFrom(-40),
      expiresAt: daysFrom(-1),
      id: 'ended',
    })
    const pack = createLot({
      source: 'addon',
      credits: 300,
      purchasedAt: daysFrom(-400),
      expiresAt: daysFrom(-1),
      id: 'old',
    })
    const kept = createLot({
      source: 'explorer',
      credits: 100,
      purchasedAt: daysFrom(-10),
      expiresAt: daysFrom(80),
      id: 'explorer',
    })
    const expired = expireDueLots([subscription, pack, kept], NOW)
    expect(expired.expiredSubscription).toBe(500)
    expect(expired.expiredPack).toBe(300)
    expect(expired.lots.map((lot) => lot.id)).toEqual(['explorer'])
  })

  it('starts a shelf-life clock for legacy balances that had no lot', () => {
    const lots = materializeLegacyLots({
      addonCredits: 750,
      subscriptionCredits: 4500,
      subscriptionExpiresAt: daysFrom(12),
      now: NOW,
    })
    expect(lots).toHaveLength(2)
    const addon = lots.find((lot) => lot.source === 'addon')
    expect(addon?.expiresAt).toBe(daysFrom(365).toISOString())
    expect(lots.find((lot) => lot.source === 'subscription')?.expiresAt).toBe(daysFrom(12).toISOString())
  })

  it('refunds a subscription only inside 7 days when the grant is untouched', () => {
    const fresh = createLot({
      source: 'subscription',
      credits: 4500,
      purchasedAt: NOW,
      expiresAt: daysFrom(30),
    })
    expect(evaluateSubscriptionRefund({ lots: [fresh], now: daysFrom(3) }).eligible).toBe(true)
    fresh.remaining = 4400
    expect(evaluateSubscriptionRefund({ lots: [fresh], now: daysFrom(3) }).reason).toBe('credits_used')
    fresh.remaining = 4500
    expect(evaluateSubscriptionRefund({ lots: [fresh], now: daysFrom(8) }).reason).toBe('window_closed')

    const pack = createLot({
      source: 'explorer',
      credits: 750,
      purchasedAt: NOW,
      expiresAt: daysFrom(90),
    })
    expect(evaluatePackRefund({ lot: pack, now: daysFrom(2) }).eligible).toBe(true)
    pack.remaining = 700
    expect(evaluatePackRefund({ lot: pack, now: daysFrom(2) }).reason).toBe('credits_used')
  })
})

describe('model savings stay on new purchases', () => {
  it('raises credits per new dollar and leaves operation cost and outstanding balances alone', () => {
    const result = passModelSavingsToNewPurchases({
      previousCreditsPerDollar: 80,
      nextCreditsPerDollar: 120,
      operationCredits: 100,
      outstandingCredits: 10000,
      newPurchaseDollars: 25,
    })
    expect(result.operationCredits).toBe(100)
    expect(result.outstandingCredits).toBe(10000)
    expect(result.newPurchaseCredits).toBe(3000)
    expect(result.savingsDeliveredAs).toBe('more_credits_per_new_dollar')
    expect(VIDEO_CREDIT_SCHEDULE_POLICY).toBe('more_credits_per_new_dollar')
  })

  it('rejects a lower credits-per-dollar rate', () => {
    expect(() =>
      passModelSavingsToNewPurchases({
        previousCreditsPerDollar: 80,
        nextCreditsPerDollar: 40,
        operationCredits: 100,
        outstandingCredits: 1000,
        newPurchaseDollars: 9,
      })
    ).toThrow(/new dollar/)
  })
})

describe('published pricing copy', () => {
  it('drops the 14-day guarantee and the never-expire promise', () => {
    const copy = JSON.stringify(PRICING_LANDING_COPY)
    expect(copy).not.toContain('14-day')
    expect(copy).not.toContain('never expire')
    expect(copy).toContain('$9 Explorer to try the studio')
    expect(copy).toContain('Each pack lasts 12 months')
    expect(copy).toContain('Explorer credits last 90 days')
    expect(TIER_CATALOG.explorer.marketingFeatures.join('\n')).toContain('90 days')
    expect(TIER_CATALOG.starter.marketingFeatures.join('\n')).toContain('expire at period end')
    expect(TIER_CATALOG.pro.features.join('\n')).toContain('expire at period end')

    const refunds = readFileSync(path.join(process.cwd(), 'src/app/(legal)/refunds/page.tsx'), 'utf8')
    const terms = readFileSync(path.join(process.cwd(), 'src/app/(legal)/terms/page.tsx'), 'utf8')
    expect(refunds).not.toContain('14-day')
    expect(refunds).toContain('are not prorated')
    expect(refunds).toContain('7 days')
    expect(refunds).toContain('no subscription credits from that grant have been used')
    expect(terms).toContain('do not roll over')
    expect(terms).toContain('90 days after purchase')
    expect(terms).toContain('12 months after that purchase')
    expect(terms).toContain('more credits on purchases and renewals')
    expect(terms).not.toContain('never expire')
  })

  it('includes the $29 Creator Starter PAYG tier, $49/mo Creator Studio, Operator Pro white-label flagship, and 3-pillar vault hosting model', () => {
    expect(TIER_CATALOG.hobbyist.priceUsd).toBe(29)
    expect(TIER_CATALOG.hobbyist.credits).toBe(2000)
    expect(TIER_CATALOG.hobbyist.storageGb).toBe(25)
    expect(TIER_CATALOG.hobbyist.isOneTime).toBe(true)
    expect(TIER_CATALOG.hobbyist.marketingFeatures.join('\n')).toContain('12 months')
    expect(TIER_CATALOG.starter.priceUsd).toBe(49)
    expect(TIER_CATALOG.starter.credits).toBe(4500)
    expect(TIER_CATALOG.starter.isOneTime).toBe(false)
    expect(TIER_CATALOG.pro.priceUsd).toBe(149)
    expect(TIER_CATALOG.pro.credits).toBe(10000)
    expect(TIER_CATALOG.pro.storageGb).toBe(150)
    expect(TIER_CATALOG.studio.priceUsd).toBe(599)
    expect(TIER_CATALOG.studio.credits).toBe(45000)
    expect(TIER_CATALOG.studio.storageGb).toBe(750)
    expect(PRICING_LANDING_COPY.filmmakerPerspectives.cards).toHaveLength(4)
    expect(PRICING_LANDING_COPY.filmmakerPerspectives.cards.map((c) => c.title)).toEqual([
      'White-Label Video Service Providers',
      'Multi-PM Agencies & Corporate L&D Teams',
      'Creator Studio — Chapters, Channels & Pre-Vis',
      'Creator Starter (PAYG) — Zero Monthly Bill',
    ])
    expect(JSON.stringify(PRICING_LANDING_COPY)).not.toContain('Sticky')
    expect(PRICING_LANDING_COPY.membershipModel.pillars).toHaveLength(3)
    expect(PRICING_LANDING_COPY.creditTopUps.subscriberNote).toContain('active monthly membership')
  })
})

describe('subscription credit cron does not mint a free month', () => {
  it('expires due lots and does not allocate a calendar-month grant', () => {
    const cron = readFileSync(
      path.join(process.cwd(), 'src/app/api/cron/subscription-credits/route.ts'),
      'utf8'
    )
    expect(cron).toContain('expireDueCredits')
    expect(cron).not.toContain('allocateMonthlyCredits')

    const service = readFileSync(
      path.join(process.cwd(), 'src/services/SubscriptionService.ts'),
      'utf8'
    )
    const start = service.indexOf('static async allocateMonthlyCredits')
    const body = service.slice(start, service.indexOf('static async expireSubscriptionCredits'))
    expect(body).toContain('expireDueCredits')
    expect(body).not.toContain('included_credits_monthly')
    expect(service).toContain('applySubscriptionGrant')
  })
})

describe('canonical payment dedup, mid-cycle upgrades, lot-source restore & cron auth', () => {
  const originalCronSecret = process.env.CRON_SECRET

  afterEach(() => {
    if (originalCronSecret === undefined) {
      delete process.env.CRON_SECRET
    } else {
      process.env.CRON_SECRET = originalCronSecret
    }
  })

  it('blocks duplicate subscription grants by canonical whop_payment ref even >10 minutes later', () => {
    const first = applySubscriptionGrant({
      lots: [],
      credits: 4500,
      now: NOW,
      expiresAt: daysFrom(30),
      ref: 'whop_payment:pay_abc123',
    })
    expect(first.duplicate).toBe(false)
    expect(first.granted).toBe(4500)

    const threeHoursLater = new Date(NOW.getTime() + 3 * 60 * 60 * 1000)
    const duplicateByRef = applySubscriptionGrant({
      lots: first.lots,
      credits: 4500,
      now: threeHoursLater,
      expiresAt: daysFrom(30),
      ref: 'whop_payment:pay_abc123',
    })
    expect(duplicateByRef.duplicate).toBe(true)
    expect(duplicateByRef.granted).toBe(0)
    expect(duplicateByRef.droppedSubscription).toBe(0)
    expect(duplicateByRef.endingBalance).toBe(4500)

    const duplicateByPaymentId = applySubscriptionGrant({
      lots: first.lots,
      credits: 4500,
      now: threeHoursLater,
      expiresAt: daysFrom(30),
      paymentId: 'pay_abc123',
    })
    expect(duplicateByPaymentId.duplicate).toBe(true)
    expect(duplicateByPaymentId.granted).toBe(0)
    expect(duplicateByPaymentId.endingBalance).toBe(4500)
  })

  it('preserves unused lower-tier subscription credits on mid-cycle upgrade and spends them first (FEFO)', () => {
    const oldExpiresAt = daysFrom(14)
    const starterLot = createLot({
      source: 'subscription',
      credits: 4500,
      purchasedAt: daysFrom(-16),
      expiresAt: oldExpiresAt,
      id: 'starter-cycle',
      ref: 'whop_payment:pay_starter_1',
    })
    starterLot.remaining = 1200

    const upgrade = applySubscriptionGrant({
      lots: [starterLot],
      credits: 10000,
      now: NOW,
      expiresAt: daysFrom(30),
      paymentId: 'pay_pro_upgrade_1',
      preserveUnusedOnUpgrade: true,
    })

    expect(upgrade.duplicate).toBe(false)
    expect(upgrade.droppedSubscription).toBe(0)
    expect(upgrade.carriedOverSubscription).toBe(1200)
    expect(upgrade.granted).toBe(10000)
    expect(upgrade.endingBalance).toBe(11200)
    expect(upgrade.lots.filter((lot) => lot.source === 'subscription')).toHaveLength(2)
    expect(upgrade.lots.find((lot) => lot.id === 'starter-cycle')?.expiresAt).toBe(
      oldExpiresAt.toISOString()
    )
    expect(upgrade.intents.some((intent) => intent.meta.kind === 'upgrade_carryover')).toBe(true)
    expect(upgrade.intents.some((intent) => intent.meta.kind === 'no_rollover')).toBe(false)

    // FEFO spends the carried-over starter lot (expiring in 14d) before the new Pro lot (30d).
    const spent = applyCreditSpend({
      lots: upgrade.lots,
      amount: 1500,
      now: NOW,
      reason: 'ai_usage',
    })
    expect(spent.ok).toBe(true)
    expect(spent.usedSubscription).toBe(1500)
    expect(spent.endingBalance).toBe(9700)
    expect(spent.lots.find((lot) => lot.id === 'starter-cycle')).toBeUndefined()
    expect(spent.lots).toHaveLength(1)
    expect(spent.lots[0].remaining).toBe(9700)

    // On a same-tier renewal, even if preserveUnusedOnUpgrade is true, unused credits still drop (no_rollover).
    const sameTierRenewal = applySubscriptionGrant({
      lots: [starterLot],
      credits: 4500,
      now: NOW,
      expiresAt: daysFrom(30),
      paymentId: 'pay_starter_2',
      preserveUnusedOnUpgrade: true,
    })
    expect(sameTierRenewal.droppedSubscription).toBe(1200)
    expect(sameTierRenewal.carriedOverSubscription).toBe(0)
    expect(sameTierRenewal.endingBalance).toBe(4500)
    expect(sameTierRenewal.intents.some((intent) => intent.meta.kind === 'no_rollover')).toBe(true)
  })

  it('restores exhausted 30-day subscription credits with original subscription source & expiry instead of 365-day addon', () => {
    const subExpires = daysFrom(15)
    const subLot = createLot({
      source: 'subscription',
      credits: 500,
      purchasedAt: daysFrom(-15),
      expiresAt: subExpires,
      id: 'sub-lot-1',
      ref: 'whop_payment:pay_sub_1',
    })

    // Exhaust the entire 30-day subscription lot (removing it from active lots).
    const spent = applyCreditSpend({
      lots: [subLot],
      amount: 500,
      now: NOW,
      reason: 'ai_usage',
    })
    expect(spent.ok).toBe(true)
    expect(spent.lots).toHaveLength(0)

    // Restore with original lot provenance — must recreate a subscription lot expiring at subExpires, NOT a 365d addon!
    const restored = applyCreditRestore({
      lots: spent.lots,
      amount: 500,
      now: NOW,
      restoreEntries: [
        {
          lotId: 'sub-lot-1',
          source: 'subscription',
          amount: 500,
          expiresAt: subExpires,
          purchasedAt: daysFrom(-15),
          ref: 'whop_payment:pay_sub_1',
        },
      ],
    })
    expect(restored.endingBalance).toBe(500)
    expect(restored.lots).toHaveLength(1)
    expect(restored.lots[0].source).toBe('subscription')
    expect(restored.lots[0].expiresAt).toBe(subExpires.toISOString())
    expect(restored.lots[0].id).toBe('sub-lot-1')
    expect(restored.intents[0].creditType).toBe('subscription')

    // Direct source + expiresAt shorthand also preserves subscription source & expiry.
    const restoredShorthand = applyCreditRestore({
      lots: [],
      amount: 200,
      now: NOW,
      source: 'subscription',
      expiresAt: subExpires,
    })
    expect(restoredShorthand.lots).toHaveLength(1)
    expect(restoredShorthand.lots[0].source).toBe('subscription')
    expect(restoredShorthand.lots[0].expiresAt).toBe(subExpires.toISOString())

    // Already-expired provenance entries are not resurrected into 365-day add-on lots.
    const expiredRestore = applyCreditRestore({
      lots: [],
      amount: 200,
      now: NOW,
      restoreEntries: [
        {
          source: 'subscription',
          amount: 200,
          expiresAt: daysFrom(-1),
        },
      ],
    })
    expect(expiredRestore.lots).toHaveLength(0)
    expect(expiredRestore.endingBalance).toBe(0)
  })

  it('fails closed on subscription-credits cron when CRON_SECRET is missing or auth header is invalid', async () => {
    delete process.env.CRON_SECRET
    const missingSecretRes = await subscriptionCreditsCronGet(
      new NextRequest('https://sceneflowai.studio/api/cron/subscription-credits')
    )
    expect(missingSecretRes.status).toBe(500)

    process.env.CRON_SECRET = 'super-secret-cron-token'
    const missingAuthRes = await subscriptionCreditsCronGet(
      new NextRequest('https://sceneflowai.studio/api/cron/subscription-credits')
    )
    expect(missingAuthRes.status).toBe(401)

    const wrongAuthRes = await subscriptionCreditsCronGet(
      new NextRequest('https://sceneflowai.studio/api/cron/subscription-credits', {
        headers: { authorization: 'Bearer wrong-token' },
      })
    )
    expect(wrongAuthRes.status).toBe(401)
  })

  it('aligns pricing copy with 12-month add-on pack validity independent of membership pause/cancel', () => {
    const copy = JSON.stringify(PRICING_LANDING_COPY)
    expect(copy).not.toContain('while your membership stays active')
    expect(copy).toContain('Add-On packs last 12 months from purchase')
  })
})
