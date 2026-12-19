/**
 * Pure, client-safe ProducerProfile types, defaults, and normalizers.
 *
 * Kept strictly free of server-only dependencies (Sequelize, pg, @vercel/blob,
 * Node built-ins) so both `'use client'` components and server routes can share
 * a single source of truth without pulling server modules into browser bundles.
 */

export type StoryboardMp4Policy =
  | 'disabled'
  | 'watermarked_preview'
  | 'paid_addon'
  | 'included'

export interface SampleShowcaseVideoEntry {
  title: string
  videoUrl: string
  thumbnailUrl?: string | null
  caption?: string | null
}

export interface BlueprintDeliveryConfig {
  /** Allow customers to upload real reference photos (cast/locations/props) as a Blueprint iteration. */
  allowPhotoLikenessIteration: boolean
  /** Controls Storyboard 1080p MP4 download access for white-label customers. */
  storyboardMp4Policy: StoryboardMp4Policy
  /** Standalone / add-on price in USD when storyboardMp4Policy === 'paid_addon' (e.g. $79–$149). */
  storyboardMp4AddonPriceUsd: number
  /** Optional external checkout URL (Stripe/Whop) to unlock clean Storyboard MP4 download. */
  storyboardMp4CheckoutUrl?: string | null
  /**
   * Default false (Stop at Quote Requested): when customer clicks Approve Blueprint,
   * stop at quote_requested so the provider reviews/quotes production before sending the
   * full Continuity Library Portal. Set true only if the provider sells fixed-price Express packages.
   */
  autoProvisionContinuityOnApprove: boolean
  /** Vertical-keyed example finished production videos (e.g. family_memoir, real_estate_tour, default). */
  sampleShowcaseVideos: Record<string, SampleShowcaseVideoEntry>
}

export interface ProductionWorkflowTemplate {
  id: string
  name: string
  description?: string
  deliveryFormat?: 'storyboard_mp4' | 'express_4k_cinema' | 'hybrid_memoir' | 'full_motion_cinema'
  stages: Array<'previs' | 'clips' | 'scenes' | 'master' | 'localize' | 'promo'>
  checkpointMode: 'unattended' | 'stage_checkpoint' | 'scene_checkpoint'
  concurrency: number
  budgetSoftPausePct?: number
  budgetHardStopPct?: number
  preVideoQaGate?: boolean
  respectArchivalDeliveryFormat?: boolean
  maxCreativeFallbackSharePct?: number
  targetLanguages?: string[]
  autoPublishScreeningRoom?: boolean
  isBuiltIn?: boolean
}

export interface BrandProfileSnapshot {
  brandName: string
  logoUrl?: string | null
  primaryColor?: string
  supportEmail?: string | null
  customTermsUrl?: string | null
  hideSceneFlowBranding?: boolean
  blueprintDeliveryConfig?: BlueprintDeliveryConfig
}

export const DEFAULT_BLUEPRINT_DELIVERY_CONFIG: BlueprintDeliveryConfig = {
  allowPhotoLikenessIteration: true,
  storyboardMp4Policy: 'watermarked_preview',
  storyboardMp4AddonPriceUsd: 99,
  storyboardMp4CheckoutUrl: null,
  autoProvisionContinuityOnApprove: false,
  sampleShowcaseVideos: {},
}

export const DEFAULT_PRODUCTION_WORKFLOW_TEMPLATES: readonly ProductionWorkflowTemplate[] = [
  {
    id: 'event_storyboard_express',
    name: 'Event Storyboard Film (Animatic)',
    description:
      'Pre-Vis stills + narration + music assembled into a clean 1080p Storyboard MP4 with zero video-clip burn.',
    deliveryFormat: 'storyboard_mp4',
    stages: ['previs', 'master'],
    checkpointMode: 'unattended',
    concurrency: 4,
    budgetSoftPausePct: 85,
    budgetHardStopPct: 100,
    preVideoQaGate: false,
    respectArchivalDeliveryFormat: true,
    autoPublishScreeningRoom: true,
    isBuiltIn: true,
  },
  {
    id: 'hybrid_memoir_supervised',
    name: 'Hybrid Memoir (Archival + AI Hero Motion)',
    description:
      'Preserves archival photo beats as Ken Burns, generates AI motion only for hero beats, pauses after Pre-Vis & at 80% budget.',
    deliveryFormat: 'hybrid_memoir',
    stages: ['previs', 'clips', 'scenes', 'master'],
    checkpointMode: 'stage_checkpoint',
    concurrency: 4,
    budgetSoftPausePct: 80,
    budgetHardStopPct: 100,
    preVideoQaGate: true,
    respectArchivalDeliveryFormat: true,
    maxCreativeFallbackSharePct: 30,
    autoPublishScreeningRoom: true,
    isBuiltIn: true,
  },
  {
    id: 'bespoke_full_motion',
    name: 'Bespoke Full-Motion Cinema',
    description:
      'Full AI motion clips across all scenes with Pre-Video QA Gate, parallel shot waves, Screening Room publish, and Promo trailer.',
    deliveryFormat: 'full_motion_cinema',
    stages: ['previs', 'clips', 'scenes', 'master', 'promo'],
    checkpointMode: 'stage_checkpoint',
    concurrency: 4,
    budgetSoftPausePct: 80,
    budgetHardStopPct: 100,
    preVideoQaGate: true,
    respectArchivalDeliveryFormat: false,
    maxCreativeFallbackSharePct: 35,
    autoPublishScreeningRoom: true,
    isBuiltIn: true,
  },
] as const

const VALID_MP4_POLICIES = new Set<StoryboardMp4Policy>([
  'disabled',
  'watermarked_preview',
  'paid_addon',
  'included',
])

const VALID_WORKFLOW_STAGES = new Set<ProductionWorkflowTemplate['stages'][number]>([
  'previs',
  'clips',
  'scenes',
  'master',
  'localize',
  'promo',
])

export function normalizeBlueprintDeliveryConfig(raw: unknown): BlueprintDeliveryConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const policyRaw = String(obj.storyboardMp4Policy || '').trim() as StoryboardMp4Policy
  const storyboardMp4Policy: StoryboardMp4Policy = VALID_MP4_POLICIES.has(policyRaw)
    ? policyRaw
    : DEFAULT_BLUEPRINT_DELIVERY_CONFIG.storyboardMp4Policy

  const rawPrice = Number(obj.storyboardMp4AddonPriceUsd)
  const storyboardMp4AddonPriceUsd =
    Number.isFinite(rawPrice) && rawPrice >= 0
      ? Math.min(9999, Math.round(rawPrice))
      : DEFAULT_BLUEPRINT_DELIVERY_CONFIG.storyboardMp4AddonPriceUsd

  const rawCheckoutUrl =
    typeof obj.storyboardMp4CheckoutUrl === 'string' && obj.storyboardMp4CheckoutUrl.trim()
      ? obj.storyboardMp4CheckoutUrl.trim().slice(0, 1000)
      : null

  const sampleShowcaseVideos: Record<string, SampleShowcaseVideoEntry> = {}
  if (obj.sampleShowcaseVideos && typeof obj.sampleShowcaseVideos === 'object') {
    for (const [verticalKey, entry] of Object.entries(
      obj.sampleShowcaseVideos as Record<string, unknown>
    )) {
      const cleanKey = String(verticalKey || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '')
        .slice(0, 64)
      if (!cleanKey || !entry || typeof entry !== 'object') continue
      const e = entry as Record<string, unknown>
      const videoUrl = typeof e.videoUrl === 'string' ? e.videoUrl.trim().slice(0, 1200) : ''
      if (!videoUrl || !/^https?:\/\//i.test(videoUrl)) continue
      sampleShowcaseVideos[cleanKey] = {
        title: String(e.title || 'Example Finished Production').trim().slice(0, 140),
        videoUrl,
        thumbnailUrl:
          typeof e.thumbnailUrl === 'string' && /^https?:\/\//i.test(e.thumbnailUrl.trim())
            ? e.thumbnailUrl.trim().slice(0, 1200)
            : null,
        caption:
          typeof e.caption === 'string' && e.caption.trim()
            ? e.caption.trim().slice(0, 280)
            : null,
      }
    }
  }

  return {
    allowPhotoLikenessIteration:
      typeof obj.allowPhotoLikenessIteration === 'boolean'
        ? obj.allowPhotoLikenessIteration
        : DEFAULT_BLUEPRINT_DELIVERY_CONFIG.allowPhotoLikenessIteration,
    storyboardMp4Policy,
    storyboardMp4AddonPriceUsd,
    storyboardMp4CheckoutUrl: rawCheckoutUrl,
    autoProvisionContinuityOnApprove:
      typeof obj.autoProvisionContinuityOnApprove === 'boolean'
        ? obj.autoProvisionContinuityOnApprove
        : DEFAULT_BLUEPRINT_DELIVERY_CONFIG.autoProvisionContinuityOnApprove,
    sampleShowcaseVideos,
  }
}

export function normalizeWorkflowTemplates(raw: unknown): ProductionWorkflowTemplate[] {
  if (!Array.isArray(raw)) return []
  const out: ProductionWorkflowTemplate[] = []
  const seen = new Set<string>()
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue
    const obj = item as Record<string, unknown>
    const rawId = String(obj.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
    const name = String(obj.name || '').trim().slice(0, 100)
    if (!rawId || !name || seen.has(rawId)) continue
    seen.add(rawId)

    const stages = Array.isArray(obj.stages)
      ? Array.from(
          new Set(
            obj.stages
              .map((s) => String(s || '').trim() as ProductionWorkflowTemplate['stages'][number])
              .filter((s) => VALID_WORKFLOW_STAGES.has(s))
          )
        )
      : (['previs', 'clips', 'scenes', 'master'] as ProductionWorkflowTemplate['stages'])
    if (stages.length === 0) continue

    const checkpointMode =
      obj.checkpointMode === 'unattended' ||
      obj.checkpointMode === 'stage_checkpoint' ||
      obj.checkpointMode === 'scene_checkpoint'
        ? obj.checkpointMode
        : 'stage_checkpoint'

    const concurrencyRaw = Number(obj.concurrency ?? 4)
    const concurrency = Number.isFinite(concurrencyRaw)
      ? Math.min(8, Math.max(1, Math.round(concurrencyRaw)))
      : 4

    const deliveryFormat =
      obj.deliveryFormat === 'storyboard_mp4' ||
      obj.deliveryFormat === 'express_4k_cinema' ||
      obj.deliveryFormat === 'hybrid_memoir' ||
      obj.deliveryFormat === 'full_motion_cinema'
        ? obj.deliveryFormat
        : undefined

    const softRaw = Number(obj.budgetSoftPausePct)
    const hardRaw = Number(obj.budgetHardStopPct)
    const fallbackRaw = Number(obj.maxCreativeFallbackSharePct)

    out.push({
      id: rawId,
      name,
      ...(typeof obj.description === 'string' && obj.description.trim()
        ? { description: obj.description.trim().slice(0, 260) }
        : {}),
      ...(deliveryFormat ? { deliveryFormat } : {}),
      stages,
      checkpointMode,
      concurrency,
      budgetSoftPausePct:
        Number.isFinite(softRaw) && softRaw >= 10 && softRaw <= 100 ? Math.round(softRaw) : 80,
      budgetHardStopPct:
        Number.isFinite(hardRaw) && hardRaw >= 10 && hardRaw <= 150 ? Math.round(hardRaw) : 100,
      preVideoQaGate: obj.preVideoQaGate !== false,
      respectArchivalDeliveryFormat: obj.respectArchivalDeliveryFormat !== false,
      maxCreativeFallbackSharePct:
        Number.isFinite(fallbackRaw) && fallbackRaw >= 0 && fallbackRaw <= 100
          ? Math.round(fallbackRaw)
          : 35,
      ...(Array.isArray(obj.targetLanguages)
        ? {
            targetLanguages: obj.targetLanguages
              .map((l) => String(l || '').trim().toLowerCase())
              .filter(Boolean)
              .slice(0, 10),
          }
        : {}),
      autoPublishScreeningRoom: obj.autoPublishScreeningRoom !== false,
    })
  }
  return out
}
