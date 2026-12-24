/**
 * Single source of truth for SceneFlow billing tiers and Whop plan mapping.
 */

import {
  ADDON_PACK_SHELF_LIFE_COPY,
  EXPLORER_CREDIT_FEATURE_COPY,
  EXPLORER_CREDIT_PACK_COPY,
  SUBSCRIPTION_CREDIT_EXPIRY_COPY,
} from '@/lib/credits/creditLots'

export type BillingTierName =
  | 'explorer'
  | 'hobbyist'
  | 'express'
  | 'starter'
  | 'pro'
  | 'studio'
  | 'enterprise'

/** Legacy alias — maps to explorer */
export type LegacyTierName = 'trial'

export type TierName = BillingTierName | LegacyTierName

export interface TierDefinition {
  name: BillingTierName
  displayName: string
  priceUsd: number
  credits: number
  isOneTime: boolean
  /** Compute multiplier applied over provider COGS for this tier (e.g. 2.0 retail, 1.35 wholesale). */
  computeMarkup: number
  /** Platform orchestration fee on BYOK generations (0.20 = 20%, 0.15 = 15% on Agency Scale). */
  byokFeePercent: number
  whopPlanEnvKey: string
  storageGb: number
  voiceCloneSlots: number
  maxProjects: number
  maxScenesPerProject: number
  collaborationSeats: number
  /** Max full-motion video generation resolution. */
  maxResolution: '1080p' | '4K' | '4K+'
  /** Max Express Cinema (stills + Cloud Run Ken Burns) master resolution. */
  maxExpressResolution: '1080p' | '4K'
  aiModelAccess: 'standard' | 'premium' | 'premium_beta'
  byokAccess: boolean
  processingPriority: 'standard' | 'priority' | 'high'
  features: string[]
  marketingDescription: string
  marketingFeatures: string[]
  marketingLimitations?: string[]
  whopProductSlug?: string
  popular?: boolean
}

export const TIER_CATALOG: Record<BillingTierName, TierDefinition> = {
  explorer: {
    name: 'explorer',
    displayName: 'Explorer — Start Your First Film',
    priceUsd: 9,
    credits: 750,
    isOneTime: true,
    computeMarkup: 2.0,
    byokFeePercent: 0.2,
    whopPlanEnvKey: 'WHOP_PLAN_EXPLORER',
    storageGb: 5,
    voiceCloneSlots: 0,
    maxProjects: 3,
    maxScenesPerProject: 20,
    collaborationSeats: 0,
    maxResolution: '1080p',
    maxExpressResolution: '4K',
    aiModelAccess: 'standard',
    byokAccess: false,
    processingPriority: 'standard',
    features: [
      '750 credits (one-time · 2.0× retail rate)',
      EXPLORER_CREDIT_FEATURE_COPY,
      '5 GB trial storage (30 days)',
      'Smart 4K Express preview & 1080p video',
      'Full platform access',
      'Production Script export (PDF, FDX, Fountain)',
    ],
    marketingDescription:
      'Turn your idea into a structured Blueprint, cast your characters, and preview your first voiced Smart 4K Express scene—then subscribe to unlock wholesale compute.',
    marketingFeatures: [
      'One-time purchase (30-day Studio Test Flight)',
      EXPLORER_CREDIT_PACK_COPY,
      '5 GB trial storage (30 days — subscribe to retain vault)',
      'Smart 4K Express preview + Production Script export (PDF, FDX, Fountain)',
      'MP4 export & AI voiceover (70+ languages)',
    ],
    marketingLimitations: ['Retail compute rate (2.0× COGS) · no Add-On pack access', '30-day asset retention unless subscribed'],
    whopProductSlug: 'sceneflow-explorer',
  },
  hobbyist: {
    name: 'hobbyist',
    displayName: 'Creator Starter (PAYG)',
    priceUsd: 29,
    credits: 2000,
    isOneTime: true,
    computeMarkup: 1.8,
    byokFeePercent: 0.2,
    whopPlanEnvKey: 'WHOP_PLAN_HOBBYIST',
    storageGb: 25,
    voiceCloneSlots: 1,
    maxProjects: 10,
    maxScenesPerProject: 30,
    collaborationSeats: 1,
    maxResolution: '1080p',
    maxExpressResolution: '4K',
    aiModelAccess: 'standard',
    byokAccess: false,
    processingPriority: 'standard',
    features: [
      '2,000 credits (Pay-As-You-Go · valid 12 months · 1.8× retail rate)',
      ADDON_PACK_SHELF_LIFE_COPY,
      'No monthly subscription — buy credits only when you produce',
      '25 GB Continuity Vault storage (+$15/mo per extra 100 GB)',
      'Smart 4K Express unlocked · 1080p full-motion · 1 custom voice clone',
      'Retains Continuity Vault & Screening Room links',
      'Production Script export (PDF, FDX, Fountain)',
      'Email support',
    ],
    marketingDescription:
      'Track 1 · Creators (Pay-As-You-Go) — produce solo Smart 4K Express films, trailers, and voiced pre-vis with 2,000 12-month credits and zero monthly commitment',
    marketingFeatures: [
      'Pay-As-You-Go pack — no recurring monthly bill',
      '2,000 usage credits included (1.8× retail compute rate)',
      ADDON_PACK_SHELF_LIFE_COPY,
      'Smart 4K Express Cinema unlocked (Same-Day 2–4 hr delivery)',
      '25 GB Active Continuity Vault (retains cast, wardrobes & sets)',
      '1 custom voice clone & 70+ language AI dubbing',
      'Upgrade to Creator Express ($29/mo) anytime to unlock 1.40× wholesale compute',
    ],
    marketingLimitations: ['1 creator seat · retail compute (1.8× COGS)', 'SceneFlow-branded Screening Room links'],
    whopProductSlug: 'sceneflow-hobbyist',
  },
  express: {
    name: 'express',
    displayName: 'Creator Express',
    priceUsd: 29,
    credits: 1000,
    isOneTime: false,
    computeMarkup: 1.4,
    byokFeePercent: 0.2,
    whopPlanEnvKey: 'WHOP_PLAN_EXPRESS',
    storageGb: 50,
    voiceCloneSlots: 2,
    maxProjects: 15,
    maxScenesPerProject: 40,
    collaborationSeats: 1,
    maxResolution: '1080p',
    maxExpressResolution: '4K',
    aiModelAccess: 'standard',
    byokAccess: false,
    processingPriority: 'standard',
    features: [
      '1,000 starter credits/month ($10 value)',
      'Wholesale Compute unlocked (1.40× COGS — ~$21 per 15-min Smart 4K episode)',
      SUBSCRIPTION_CREDIT_EXPIRY_COPY,
      '50 GB Continuity Vault storage (+$15/mo per extra 100 GB)',
      'Smart 4K Express + Native 4K Hero Stills + 1080p Hybrid Clips',
      '2 custom voice clones & 70+ language AI dubbing',
      'Unlocks $25 (2,500 cr) & $100 (10,000 cr) wholesale Add-On packs ($0.01/cr)',
      'Email support',
    ],
    marketingDescription:
      'Track 1 · 4K Express Creators — built for weekly YouTube storytellers & documentary channels with 1.40× wholesale compute (~$21/15-min ep, ~$68/50-min doc) and 50 GB Continuity Vault',
    marketingFeatures: [
      'Unbundled SaaS + Wholesale Compute (1.40× COGS on all generations)',
      '1,000 starter credits/month included + $0.01/cr 12-month top-ups',
      'Smart 4K Express + Native 4K Hero Stills (Same-Day 2–4 hr delivery)',
      '50 GB Active Continuity Vault for recurring host & character locks',
      '1080p Documentary Hybrid hero clips & live-action clip mixing',
      '2 custom voice clones & 70+ language stem-separated dubbing',
      'Unlocks $25 (2,500 cr) & $100 (10,000 cr) wholesale Add-On packs',
    ],
    marketingLimitations: ['1 creator seat', 'Upgrade to Operator Pro for White-Label Client Portals'],
    whopProductSlug: 'sceneflow-express',
  },
  starter: {
    name: 'starter',
    displayName: 'Creator Studio',
    priceUsd: 49,
    credits: 1500,
    isOneTime: false,
    computeMarkup: 1.35,
    byokFeePercent: 0.2,
    whopPlanEnvKey: 'WHOP_PLAN_STARTER',
    storageGb: 100,
    voiceCloneSlots: 5,
    maxProjects: 25,
    maxScenesPerProject: 60,
    collaborationSeats: 2,
    maxResolution: '4K',
    maxExpressResolution: '4K',
    aiModelAccess: 'premium',
    byokAccess: false,
    processingPriority: 'priority',
    features: [
      '1,500 starter credits/month ($15 value)',
      'Wholesale Compute unlocked (1.35× COGS — ~$65 per 50-min Smart 4K film)',
      SUBSCRIPTION_CREDIT_EXPIRY_COPY,
      '100 GB Continuity Vault storage (+$15/mo per extra 100 GB)',
      'All 4K Express & Full-Motion Models (Omni, Veo 3.1, Kling)',
      '5 custom voice clones · 2 creator seats',
      'Live-action video clip upload & Documentary Hybrid mixing',
      'Unlocks $25 (2,500 cr) & $100 (10,000 cr) wholesale Add-On packs ($0.01/cr)',
      'Priority queue & email support',
    ],
    marketingDescription:
      'Track 1 · Power Creators & Weekly Channels — lower 1.35× wholesale compute across all 4K Express & Full-Motion models, 100 GB Vault, 5 voice clones, and 2 seats',
    marketingFeatures: [
      'Everything in Creator Express, plus:',
      '1.35× Wholesale Compute (~$20.70/15-min ep · ~$65/50-min Smart 4K film)',
      '1,500 starter credits/month included + $0.01/cr 12-month top-ups',
      '100 GB Active Continuity Vault + 2 team seats',
      'All 4K Express & Full-Motion models (Omni, Veo 3.1, Kling) + Priority Queue',
      '5 custom voice clones & 70+ language stem-separated dubbing',
      'Priority email support',
    ],
    marketingLimitations: ['SceneFlow-branded Screening Room links', 'Upgrade to Operator Pro for White-Label Client Portals'],
    whopProductSlug: 'sceneflow-starter',
  },
  pro: {
    name: 'pro',
    displayName: 'Operator Pro — White-Label Business',
    priceUsd: 149,
    credits: 3500,
    isOneTime: false,
    computeMarkup: 1.35,
    byokFeePercent: 0.2,
    whopPlanEnvKey: 'WHOP_PLAN_PRO',
    storageGb: 150,
    voiceCloneSlots: 5,
    maxProjects: 50,
    maxScenesPerProject: 80,
    collaborationSeats: 3,
    maxResolution: '4K',
    maxExpressResolution: '4K',
    aiModelAccess: 'premium',
    byokAccess: true,
    processingPriority: 'priority',
    features: [
      '3,500 starter credits/month ($35 value)',
      'Wholesale Compute unlocked (1.35× COGS — ~$17 for 10–15 min Tribute, ~$32–$51 for 30–60 min Feature)',
      SUBSCRIPTION_CREDIT_EXPIRY_COPY,
      '150 GB Client & Continuity Vault storage (up to 25 active client portals)',
      '4K Express & 4K Full-Motion (Omni, Veo 3.1 Quality, Kling)',
      '100% White-Label Client Portals (Intake, Blueprint, Continuity & Screening Room)',
      'Mobile Companion PWA for zero-login client photo uploads & voice interviews',
      '5 custom voice clones · 3 team seats',
      'Unlocks $250 Bulk Add-On Pack (25,000 cr at $0.0100/cr) + BYOK (20% fee)',
      'Priority processing & support',
    ],
    marketingDescription:
      'Flagship White-Label Video Service Business — run a high-margin Memoir, Documentary, Real Estate, or Training studio under your own brand with 1.35× wholesale compute, 150 GB Vault & 25 client portals',
    marketingFeatures: [
      'Everything in Creator Studio, plus:',
      '3,500 starter credits/mo + 1.35× Wholesale Compute & $250 Bulk Pack ($0.01/cr)',
      SUBSCRIPTION_CREDIT_EXPIRY_COPY,
      '150 GB Active Client & Continuity Vault (25 branded client portals)',
      '100% White-Label Intake, $29 Blueprint Pass, Continuity & Screening Room',
      'Mobile Companion PWA + automatic EXIF GPS stripping & consent ledger',
      '4K Express & Full-Motion (Veo 3.1 4K), 5 voice clones & BYOK (20% fee)',
      '3 team seats (Kanban SLA, Client CRM, QA Reviewer) & Priority support',
    ],
    marketingLimitations: [],
    whopProductSlug: 'sceneflow-pro',
    popular: true,
  },
  studio: {
    name: 'studio',
    displayName: 'Agency Scale — Multi-PM Studio',
    priceUsd: 499,
    credits: 12000,
    isOneTime: false,
    computeMarkup: 1.3,
    byokFeePercent: 0.15,
    whopPlanEnvKey: 'WHOP_PLAN_STUDIO',
    storageGb: 750,
    voiceCloneSlots: 25,
    maxProjects: 200,
    maxScenesPerProject: 200,
    collaborationSeats: 10,
    maxResolution: '4K+',
    maxExpressResolution: '4K',
    aiModelAccess: 'premium_beta',
    byokAccess: true,
    processingPriority: 'high',
    features: [
      '12,000 starter credits/month ($120 value)',
      'Lowest Agency Wholesale Compute (1.30× COGS) + 15% BYOK fee',
      SUBSCRIPTION_CREDIT_EXPIRY_COPY,
      '750 GB Client & Continuity Vault storage (unlimited client portals)',
      '4K+ max resolution (Veo 3.1 4K Priority Queue)',
      'Custom Domain White-Label Portals + PM RBAC & Monthly Credit Caps',
      '25 custom voice clones · 10 team seats',
      'BYOK support (15% orchestration fee) & API access',
      'High priority processing & Dedicated account manager',
    ],
    marketingDescription:
      'Multi-PM White-Label Agencies, Corporate L&D Teams & High-Volume Slates — custom domain branding, 10 PM seats with credit caps, 750 GB Vault, and lowest 1.30× wholesale compute',
    marketingFeatures: [
      'Everything in Operator Pro, plus:',
      '12,000 starter credits/mo + lowest 1.30× Wholesale Compute & $0.01/cr bulk',
      SUBSCRIPTION_CREDIT_EXPIRY_COPY,
      '750 GB Active Client & Continuity Vault (unlimited client portals)',
      'Custom Domain portals + Multi-PM RBAC, Locale Auto-Routing & Client CRM Scorecard',
      'Veo 3.1 4K Priority Queue, 25 voice clones, Series Delegation & 15% BYOK fee',
      '10 team seats (Workspace Switcher & QA Reviewers) + Dedicated account manager',
      'Enterprise SLA available on request',
    ],
    marketingLimitations: [],
    whopProductSlug: 'sceneflow-ai-studio',
  },
  enterprise: {
    name: 'enterprise',
    displayName: 'Enterprise',
    priceUsd: 0,
    credits: 200000,
    isOneTime: false,
    computeMarkup: 1.25,
    byokFeePercent: 0.15,
    whopPlanEnvKey: 'WHOP_PLAN_ENTERPRISE',
    storageGb: 2000,
    voiceCloneSlots: 100,
    maxProjects: 999,
    maxScenesPerProject: 999,
    collaborationSeats: 999,
    maxResolution: '4K+',
    maxExpressResolution: '4K',
    aiModelAccess: 'premium_beta',
    byokAccess: true,
    processingPriority: 'high',
    features: [
      'Custom credit allocation & 1.25× enterprise compute rate',
      'Dedicated infrastructure',
      'Custom SLA',
      'Dedicated account manager',
    ],
    marketingDescription: 'Custom solutions for large organizations',
    marketingFeatures: ['Custom pricing', 'Dedicated support', 'Custom SLA'],
    marketingLimitations: [],
  },
}

export const SUBSCRIPTION_TIER_NAMES: BillingTierName[] = [
  'hobbyist',
  'express',
  'starter',
  'pro',
  'studio',
  'enterprise',
]

export const CHECKOUT_TIER_NAMES: BillingTierName[] = [
  'explorer',
  'hobbyist',
  'express',
  'starter',
  'pro',
  'studio',
]

export interface CheckoutPlanDisplay {
  name: BillingTierName
  displayName: string
  price: number
  credits: number
  isOneTime: boolean
  storageGb: number
}

export function getCheckoutPlans(): CheckoutPlanDisplay[] {
  return CHECKOUT_TIER_NAMES.map((name) => {
    const tier = TIER_CATALOG[name]
    return {
      name: tier.name,
      displayName: tier.displayName,
      price: tier.priceUsd,
      credits: tier.credits,
      isOneTime: tier.isOneTime,
      storageGb: tier.storageGb,
    }
  })
}

export const ANNUAL_BILLING_MONTHS_CHARGED = 10 // 2 months free (~16.7% annual prepaid savings)
export const STORAGE_OVERAGE_USD_PER_100GB = 15 // Recurring high-margin Vault expansion
export const VAULT_HOSTING_PAUSE_USD_MONTHLY = 19 // Read-only Client Screening Room & Vault hosting during slow months

export interface LandingPlanDisplay {
  id: BillingTierName
  name: string
  price: number
  annualPrice?: number
  includedCredits: number
  computeMarkup: number
  storage: string
  description: string
  isOneTime?: boolean
  track?: 'explorer' | 'creator' | 'vsp'
  popular?: boolean
  features: string[]
  limitations: string[]
}

export function getLandingPlans(): { explorer: LandingPlanDisplay; subscriptions: LandingPlanDisplay[] } {
  const explorer = TIER_CATALOG.explorer
  const subscriptions = CHECKOUT_TIER_NAMES.filter((n) => n !== 'explorer').map((name) => {
    const tier = TIER_CATALOG[name]
    const track: 'creator' | 'vsp' = name === 'pro' || name === 'studio' ? 'vsp' : 'creator'
    return {
      id: tier.name,
      name: tier.displayName,
      price: tier.priceUsd,
      annualPrice: tier.isOneTime ? undefined : tier.priceUsd * ANNUAL_BILLING_MONTHS_CHARGED,
      includedCredits: tier.credits,
      computeMarkup: tier.computeMarkup,
      storage: `${tier.storageGb} GB`,
      description: tier.marketingDescription,
      isOneTime: tier.isOneTime,
      track,
      popular: tier.popular,
      features: tier.marketingFeatures,
      limitations: tier.marketingLimitations || [],
    }
  })

  return {
    explorer: {
      id: explorer.name,
      name: explorer.displayName,
      price: explorer.priceUsd,
      includedCredits: explorer.credits,
      computeMarkup: explorer.computeMarkup,
      storage: `${explorer.storageGb} GB`,
      description: explorer.marketingDescription,
      isOneTime: true,
      track: 'explorer',
      features: explorer.marketingFeatures,
      limitations: explorer.marketingLimitations || [],
    },
    subscriptions,
  }
}

/** Seed data shape for subscription_tiers table */
export function getSubscriptionTierSeedRows() {
  const tierNames: BillingTierName[] = [
    'explorer',
    'hobbyist',
    'express',
    'starter',
    'pro',
    'studio',
    'enterprise',
  ]

  return tierNames.map((name) => {
    const tier = TIER_CATALOG[name]
    return {
      name: tier.name,
      display_name: tier.displayName,
      monthly_price_usd: tier.priceUsd,
      annual_price_usd: tier.isOneTime ? tier.priceUsd : tier.priceUsd * ANNUAL_BILLING_MONTHS_CHARGED,
      included_credits_monthly: tier.credits,
      storage_gb: tier.storageGb,
      max_resolution: tier.maxResolution,
      ai_model_access: tier.aiModelAccess,
      byok_access: tier.byokAccess,
      processing_priority: tier.processingPriority,
      collaboration_seats: tier.collaborationSeats,
      is_active: true,
      is_one_time: tier.isOneTime,
      max_projects: tier.maxProjects,
      max_scenes_per_project: tier.maxScenesPerProject,
      features: tier.features,
    }
  })
}

/** Normalize legacy tier names to current catalog names */
export function normalizeTierName(tierName: string): BillingTierName | null {
  const normalized = tierName.toLowerCase()
  if (normalized === 'trial') return 'explorer'
  if (normalized === 'creator_express') return 'express'
  if (normalized === 'creator_studio') return 'starter'
  if (normalized in TIER_CATALOG) return normalized as BillingTierName
  return null
}

export function getTierCredits(tierName: string): number {
  const tier = normalizeTierName(tierName)
  if (!tier) return 0
  return TIER_CATALOG[tier].credits
}

/**
 * Returns the compute markup multiplier over provider COGS for a given tier.
 * - Explorer / unknown / trial: 2.0× (Retail)
 * - Creator PAYG (hobbyist): 1.8× (PAYG Retail)
 * - Creator Express ($29/mo): 1.40× (Wholesale)
 * - Creator Studio ($49/mo) & Operator Pro ($149/mo): 1.35× (Wholesale)
 * - Agency Scale ($499/mo): 1.30× (Agency Wholesale)
 * - Enterprise: 1.25×
 */
export function getTierComputeMarkup(tierName?: string | null): number {
  if (!tierName) return TIER_CATALOG.explorer.computeMarkup
  const tier = normalizeTierName(tierName)
  if (!tier) return TIER_CATALOG.explorer.computeMarkup
  return TIER_CATALOG[tier].computeMarkup
}

/**
 * Returns the BYOK platform orchestration fee fraction for a given tier
 * (0.15 on Agency Scale & Enterprise; 0.20 on all other plans).
 */
export function getTierByokFeePercent(tierName?: string | null): number {
  if (!tierName) return 0.2
  const tier = normalizeTierName(tierName)
  if (!tier) return 0.2
  return TIER_CATALOG[tier].byokFeePercent
}

/**
 * Default live Whop company and plan IDs for SceneFlow Studio / SceneFlow LLC (biz_1etvaX6N4hnMyb).
 * Environment variables take precedence when set.
 */
export const DEFAULT_WHOP_COMPANY_ID = 'biz_1etvaX6N4hnMyb'

export const DEFAULT_WHOP_PLAN_IDS: Partial<Record<BillingTierName, string>> = {
  explorer: 'plan_Em2x9Qq7gIe0I',
  hobbyist: 'plan_THU6FKWj8DPtx',
  /** Override via WHOP_PLAN_EXPRESS once the $29/mo Creator Express plan is created in Whop. */
  express: 'plan_ExpressCreator29',
  starter: 'plan_Stc6rBzfl0uvX',
  pro: 'plan_ey3mPoSExkcrq',
  studio: 'plan_O7ykp78KYNrOB',
}

export type AddonPackId = 'addon_25' | 'addon_100' | 'addon_250'

export interface AddonPackDefinition {
  id: AddonPackId
  displayName: string
  priceUsd: number
  credits: number
  bonusLabel?: string
  whopPlanEnvKey: string
  defaultWhopPlanId: string
  description: string
  /** Optional tier restriction; omitted means available to all active monthly subscribers. */
  eligibleTiers?: readonly BillingTierName[]
}

export const ADDON_PACK_CATALOG: Record<AddonPackId, AddonPackDefinition> = {
  addon_25: {
    id: 'addon_25',
    displayName: '$25 Wholesale Top-Up (2,500 Credits)',
    priceUsd: 25,
    credits: 2500,
    whopPlanEnvKey: 'WHOP_PLAN_ADDON_25',
    defaultWhopPlanId: 'plan_OwdxXhn5avN6W',
    description: '2,500 credits ($0.0100/cr) — covers a 15-min Smart 4K episode (~$21) or short client tribute (~$17).',
  },
  addon_100: {
    id: 'addon_100',
    displayName: '$100 Wholesale Top-Up (10,000 Credits)',
    priceUsd: 100,
    credits: 10000,
    bonusLabel: 'Face Value · $0.01/cr',
    whopPlanEnvKey: 'WHOP_PLAN_ADDON_100',
    defaultWhopPlanId: 'plan_x8ppKnitTXRgR',
    description: '10,000 credits ($0.0100/cr) — powers 4–5 weekly 15-min episodes or a 50-min Smart 4K documentary + Hybrid hero scenes.',
  },
  addon_250: {
    id: 'addon_250',
    displayName: '$250 Operator Bulk Top-Up (25,000 Credits)',
    priceUsd: 250,
    credits: 25000,
    bonusLabel: 'Pro & Agency · $0.01/cr',
    whopPlanEnvKey: 'WHOP_PLAN_ADDON_250',
    defaultWhopPlanId: 'plan_NKBNGN0Em43v5',
    description: '25,000 credits ($0.0100/cr) — high-volume client slate top-up for Operator Pro & Agency Scale studios.',
    eligibleTiers: ['pro', 'studio', 'enterprise'],
  },
}

export function normalizeAddonPackId(packId: string): AddonPackId | null {
  const normalized = packId.trim().toLowerCase()
  if (normalized in ADDON_PACK_CATALOG) return normalized as AddonPackId
  if (normalized === '25' || normalized === '$25') return 'addon_25'
  if (normalized === '100' || normalized === '$100') return 'addon_100'
  if (normalized === '250' || normalized === '$250') return 'addon_250'
  return null
}

export function getWhopAddonPlanId(packId: string): string | undefined {
  const normalized = normalizeAddonPackId(packId)
  if (!normalized) return undefined
  const pack = ADDON_PACK_CATALOG[normalized]
  const envVal = (process.env[pack.whopPlanEnvKey] || '').replace(/\\n/g, '').trim()
  return envVal || pack.defaultWhopPlanId
}

export function getAddonPackFromWhopPlanId(planId: string): AddonPackDefinition | null {
  for (const pack of Object.values(ADDON_PACK_CATALOG)) {
    const envPlanId = (process.env[pack.whopPlanEnvKey] || '').replace(/\\n/g, '').trim()
    if ((envPlanId && envPlanId === planId) || pack.defaultWhopPlanId === planId) {
      return pack
    }
  }
  return null
}

export function getWhopPlanId(tierName: string): string | undefined {
  const tier = normalizeTierName(tierName)
  if (!tier) return undefined
  const envKey = TIER_CATALOG[tier].whopPlanEnvKey
  const envVal = (process.env[envKey] || '').replace(/\\n/g, '').trim()
  return envVal || DEFAULT_WHOP_PLAN_IDS[tier] || undefined
}

export function getTierNameFromWhopPlanId(planId: string): BillingTierName | null {
  for (const tier of Object.values(TIER_CATALOG)) {
    const envPlanId = (process.env[tier.whopPlanEnvKey] || '').replace(/\\n/g, '').trim()
    if ((envPlanId && envPlanId === planId) || DEFAULT_WHOP_PLAN_IDS[tier.name] === planId) {
      return tier.name
    }
  }
  return null
}

export function isOneTimeTier(tierName: string): boolean {
  const tier = normalizeTierName(tierName)
  if (!tier) return false
  return TIER_CATALOG[tier].isOneTime
}

export function getCheckoutReturnUrl(status: 'success' | 'cancel' = 'success'): string {
  const isProd =
    process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production'
  const defaultAppUrl = isProd ? 'https://www.sceneflowai.studio' : 'http://localhost:3000'
  const rawReturnUrl = (process.env.WHOP_CHECKOUT_RETURN_URL || '').replace(/\\n/g, '').trim()
  const rawAppUrl = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\\n/g, '').trim()

  const validReturnUrl =
    rawReturnUrl && !(isProd && rawReturnUrl.startsWith('http://localhost'))
      ? rawReturnUrl.replace(/^https:\/\/sceneflowai\.studio\b/, 'https://www.sceneflowai.studio')
      : ''
  const validAppUrl =
    rawAppUrl && !(isProd && rawAppUrl.startsWith('http://localhost'))
      ? rawAppUrl.replace(/^https:\/\/sceneflowai\.studio\b/, 'https://www.sceneflowai.studio')
      : defaultAppUrl

  const base = validReturnUrl || `${validAppUrl}/dashboard/settings/billing`
  const separator = base.includes('?') ? '&' : '?'
  const checkoutParam = status === 'cancel' ? 'error' : status
  return `${base}${separator}checkout=${checkoutParam}`
}

export function isWhopPaymentEnabled(): boolean {
  const provider = (process.env.PAYMENT_PROVIDER || 'whop').replace(/\\n/g, '').trim() || 'whop'
  return provider === 'whop'
}

export function hasPurchasedExplorer(purchased: string[] | undefined | null): boolean {
  if (!purchased?.length) return false
  return purchased.includes('explorer') || purchased.includes('trial')
}

export type CharterOfferId = 'founding_operator'

export interface CharterOfferDefinition {
  id: CharterOfferId
  displayName: string
  priceUsd: number
  credits: number
  durationDays: number
  grantsTier: BillingTierName
  renewalMonthlyUsd: number
  seatCap: number
  whopPlanEnvKey: string
  description: string
}

export const CHARTER_OFFER_CATALOG: Record<CharterOfferId, CharterOfferDefinition> = {
  founding_operator: {
    id: 'founding_operator',
    displayName: 'Founding Operator 90-Day Launchpad',
    priceUsd: 299,
    credits: 18000,
    durationDays: 90,
    grantsTier: 'pro',
    renewalMonthlyUsd: 119,
    seatCap: 25,
    whopPlanEnvKey: 'WHOP_PLAN_FOUNDING_OPERATOR',
    description:
      '90 days of Pro White-Label Studio access + 18,000 12-month production credits + all 4 Service-in-a-Box Playbooks (locks $119/mo post-charter Pro rate).',
  },
}

export function normalizeCharterOfferId(raw?: string | null): CharterOfferId | null {
  if (!raw) return null
  const clean = raw.trim().toLowerCase().replace(/-/g, '_')
  if (clean in CHARTER_OFFER_CATALOG) return clean as CharterOfferId
  if (clean === 'founding_operators' || clean === 'charter') return 'founding_operator'
  return null
}

export function getWhopCharterPlanId(offerId: string): string | undefined {
  const normalized = normalizeCharterOfferId(offerId)
  if (!normalized) return undefined
  const offer = CHARTER_OFFER_CATALOG[normalized]
  const envVal = (process.env[offer.whopPlanEnvKey] || '').replace(/\\n/g, '').trim()
  return envVal || undefined
}

export function isCharterWhopPlanConfigured(offerId: CharterOfferId = 'founding_operator'): boolean {
  return Boolean(getWhopCharterPlanId(offerId))
}

export function getCharterOfferFromWhopPlanId(planId: string): CharterOfferDefinition | null {
  if (!planId) return null
  for (const offer of Object.values(CHARTER_OFFER_CATALOG)) {
    const envPlanId = (process.env[offer.whopPlanEnvKey] || '').replace(/\\n/g, '').trim()
    if (envPlanId && envPlanId === planId) {
      return offer
    }
  }
  return null
}
