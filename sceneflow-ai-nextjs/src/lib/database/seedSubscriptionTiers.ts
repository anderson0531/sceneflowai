/**
 * Seed Subscription Tiers
 *
 * Seeds all subscription tiers from tierCatalog (single source of truth).
 */

import { SubscriptionTier, sequelize } from '@/models'
import { getSubscriptionTierSeedRows } from '@/lib/billing/tierCatalog'

const SUBSCRIPTION_TIERS = getSubscriptionTierSeedRows()

export async function seedSubscriptionTiers(): Promise<{
  created: string[]
  existing: string[]
  errors: string[]
}> {
  const created: string[] = []
  const existing: string[] = []
  const errors: string[] = []

  try {
    await sequelize.authenticate()
    console.log('[Seed Tiers] Database connection established')

    // Ensure PostgreSQL enum includes 'explorer', 'hobbyist', and 'express'
    for (const enumType of ['subscription_tiers_name_enum', 'enum_subscription_tiers_name']) {
      for (const val of ['explorer', 'hobbyist', 'express']) {
        try {
          await sequelize.query(`ALTER TYPE ${enumType} ADD VALUE IF NOT EXISTS '${val}';`)
        } catch {
          // Ignore if enum type name differs
        }
      }
    }

    for (const tierData of SUBSCRIPTION_TIERS) {
      try {
        const existingTier = await SubscriptionTier.findOne({
          where: { name: tierData.name },
        })

        if (existingTier) {
          await existingTier.update(tierData as any)
          console.log(`[Seed Tiers] Synced ${tierData.display_name} tier`)
          existing.push(tierData.name)
          continue
        }

        await SubscriptionTier.create(tierData as any)
        console.log(`[Seed Tiers] Created ${tierData.display_name} tier`)
        created.push(tierData.name)
      } catch (err) {
        console.error(`[Seed Tiers] Error creating ${tierData.name}:`, err)
        errors.push(tierData.name)
      }
    }

    return { created, existing, errors }
  } catch (error) {
    console.error('[Seed Tiers] Database error:', error)
    throw error
  }
}
