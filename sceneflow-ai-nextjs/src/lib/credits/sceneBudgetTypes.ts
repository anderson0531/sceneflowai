/**
 * Scene-Level Cost Transparency & Sub-Budget Data Contracts.
 *
 * Shared pure types + deterministic parsers used across server attribution
 * (`CreditService` / `projectBudget.ts`), the estimation & calibration engines
 * (`productionBudgetManager.ts` / `budgetCalibration.ts` / `budgetOptimizer.ts`),
 * and UI telemetry (`GlobalSidebarUnified.tsx` / `ProductionBudgetManager.tsx`).
 */

export type SpendAssetCategory =
  | 'stills'
  | 'clips'
  | 'audio'
  | 'render'
  | 'localization'
  | 'other'

export type SpendResolutionBucket = '360p' | '720p' | '1080p' | '4k'

export interface SceneSpendAttribution {
  sceneId?: string | null
  segmentId?: string | null
  beatId?: string | null
  category: SpendAssetCategory
  resolution?: SpendResolutionBucket | null
  isRetake?: boolean
}

export interface SceneSpendActualRecord {
  totalCredits: number
  baseCredits: number
  retakeCredits: number
  retakeCount: number
  byCategory: Record<SpendAssetCategory, number>
  byResolution: Partial<Record<SpendResolutionBucket, number>>
  updatedAt?: string
}

export type SceneDeliveryModeOverride = 'ai_motion' | 'still_ken_burns' | 'live_studio'

export interface SceneSubBudgetOverride {
  /** Optional explicit user or calibrated credit sub-budget for this scene. */
  subBudgetCredits?: number
  /** Optional per-scene video quality override ('none' | 'draft' | 'final'). */
  videoQualityOverride?: 'none' | 'draft' | 'final'
  /** Optional per-scene delivery format override. */
  deliveryModeOverride?: SceneDeliveryModeOverride
  /** Optional per-scene iteration target overrides. */
  frameIterationsOverride?: number
  videoIterationsOverride?: number
  /** Soft guardrail: warn before an action breaches this scene's sub-budget (default true). */
  softCapEnabled?: boolean
  /** Optional producer note (e.g., "Hero VFX climax - allocated extra buffer"). */
  note?: string
}

export type SceneBudgetStatus = 'under' | 'on_track' | 'near_limit' | 'over_budget'

export type SceneOverrunDriver =
  | 'none'
  | 'unplanned_retakes'
  | 'resolution_upgrade'
  | 'scope_growth'

export interface SidebarActiveSceneBudget {
  sceneId: string
  sceneNumber: number
  title: string
  actualCredits: number
  subBudgetCredits: number
  retakeCredits: number
  retakeCount: number
  status: SceneBudgetStatus
}

export interface SidebarProjectBudgetSummary {
  projectId: string
  creditsUsed: number
  creditsBudget: number
  forecastTotal: number
  varianceCredits: number
  status: 'on-track' | 'near-limit' | 'over-budget'
  calibrationAvailable: boolean
  completedScenes: number
  totalScenes: number
  activeScene?: SidebarActiveSceneBudget | null
}

const VALID_CATEGORIES = new Set<SpendAssetCategory>([
  'stills',
  'clips',
  'audio',
  'render',
  'localization',
  'other',
])

const VALID_RESOLUTIONS = new Set<SpendResolutionBucket>(['360p', '720p', '1080p', '4k'])

export function normalizeSpendCategory(raw?: unknown): SpendAssetCategory {
  if (typeof raw === 'string') {
    const val = raw.trim().toLowerCase()
    if (VALID_CATEGORIES.has(val as SpendAssetCategory)) {
      return val as SpendAssetCategory
    }
    if (val.includes('localiz') || val.includes('lang') || val.includes('dub')) {
      return 'localization'
    }
    if (val.includes('clip') || val.includes('video') || val.includes('veo') || val.includes('omni') || val.includes('kling')) {
      return 'clips'
    }
    if (val.includes('still') || val.includes('frame') || val.includes('image') || val.includes('imagen') || val.includes('banana')) {
      return 'stills'
    }
    if (val.includes('audio') || val.includes('tts') || val.includes('voice') || val.includes('sfx') || val.includes('music') || val.includes('stem')) {
      return 'audio'
    }
    if (val.includes('render') || val.includes('stitch') || val.includes('upscale') || val.includes('topaz')) {
      return 'render'
    }
  }
  return 'other'
}

export function normalizeSpendResolution(raw?: unknown): SpendResolutionBucket | null {
  if (typeof raw !== 'string') return null
  const val = raw.trim().toLowerCase()
  if (!val) return null
  if (VALID_RESOLUTIONS.has(val as SpendResolutionBucket)) {
    return val as SpendResolutionBucket
  }
  if (val.includes('4k') || val.includes('2160')) return '4k'
  if (val.includes('1080') || val === 'pro' || val === 'cinematic') return '1080p'
  if (val.includes('720') || val === 'std' || val === 'standard') return '720p'
  if (val.includes('360') || val === 'preview') return '360p'
  return null
}

/**
 * Extract structured scene/category/retake attribution from a `CreditService` charge's
 * `ref` and `meta` payloads so `incrementProjectCreditsUsed` can update per-scene actuals
 * atomically in a single SQL statement.
 */
export function extractSceneSpendAttribution(
  ref?: string | null,
  meta?: Record<string, unknown> | null
): SceneSpendAttribution | undefined {
  const m = meta && typeof meta === 'object' ? meta : undefined
  const rawSceneId =
    (typeof m?.sceneId === 'string' && m.sceneId.trim()) ||
    (typeof m?.scene_id === 'string' && m.scene_id.trim()) ||
    (typeof m?.sceneIndex === 'number' && Number.isFinite(m.sceneIndex)
      ? `scene-${m.sceneIndex + 1}`
      : '') ||
    ''

  const sceneId = rawSceneId || null
  const segmentId =
    (typeof m?.segmentId === 'string' && m.segmentId.trim()) ||
    (typeof m?.segment_id === 'string' && m.segment_id.trim()) ||
    null
  const beatId =
    (typeof m?.beatId === 'string' && m.beatId.trim()) ||
    (typeof m?.beat_id === 'string' && m.beat_id.trim()) ||
    null

  const category = normalizeSpendCategory(
    m?.assetCategory ?? m?.category ?? m?.operation ?? m?.kind ?? m?.genType ?? ref ?? ''
  )
  const resolution = normalizeSpendResolution(m?.resolution ?? m?.qualityTier ?? null)

  const takeNumber =
    typeof m?.takeNumber === 'number' && Number.isFinite(m.takeNumber)
      ? m.takeNumber
      : typeof m?.attempt === 'number' && Number.isFinite(m.attempt)
        ? m.attempt
        : null
  const isRetake = Boolean(
    m?.isRetake === true ||
      m?.isRegenerate === true ||
      (takeNumber !== null && takeNumber > 1)
  )

  if (!sceneId && category === 'other' && !isRetake && !resolution) {
    return undefined
  }

  return {
    ...(sceneId ? { sceneId } : {}),
    ...(segmentId ? { segmentId } : {}),
    ...(beatId ? { beatId } : {}),
    category,
    ...(resolution ? { resolution } : {}),
    isRetake,
  }
}

export function emptySceneSpendRecord(): SceneSpendActualRecord {
  return {
    totalCredits: 0,
    baseCredits: 0,
    retakeCredits: 0,
    retakeCount: 0,
    byCategory: {
      stills: 0,
      clips: 0,
      audio: 0,
      render: 0,
      localization: 0,
      other: 0,
    },
    byResolution: {},
  }
}

function finiteNonNeg(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0
}

/** Parse persisted `metadata.sceneSpendBySceneId` safely. */
export function readSceneSpendMap(
  metadata: Record<string, unknown> | null | undefined
): Record<string, SceneSpendActualRecord> {
  const raw = metadata?.sceneSpendBySceneId
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<string, SceneSpendActualRecord> = {}
  for (const [sceneId, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!sceneId.trim() || !entry || typeof entry !== 'object') continue
    const rec = entry as Record<string, unknown>
    const byCatRaw =
      rec.byCategory && typeof rec.byCategory === 'object'
        ? (rec.byCategory as Record<string, unknown>)
        : {}
    const byResRaw =
      rec.byResolution && typeof rec.byResolution === 'object'
        ? (rec.byResolution as Record<string, unknown>)
        : {}
    const byResolution: Partial<Record<SpendResolutionBucket, number>> = {}
    for (const key of ['360p', '720p', '1080p', '4k'] as const) {
      const val = finiteNonNeg(byResRaw[key])
      if (val > 0) byResolution[key] = val
    }
    out[sceneId] = {
      totalCredits: finiteNonNeg(rec.totalCredits),
      baseCredits: finiteNonNeg(rec.baseCredits),
      retakeCredits: finiteNonNeg(rec.retakeCredits),
      retakeCount: finiteNonNeg(rec.retakeCount),
      byCategory: {
        stills: finiteNonNeg(byCatRaw.stills),
        clips: finiteNonNeg(byCatRaw.clips),
        audio: finiteNonNeg(byCatRaw.audio),
        render: finiteNonNeg(byCatRaw.render),
        localization: finiteNonNeg(byCatRaw.localization),
        other: finiteNonNeg(byCatRaw.other),
      },
      byResolution,
      ...(typeof rec.updatedAt === 'string' ? { updatedAt: rec.updatedAt } : {}),
    }
  }
  return out
}

/** Parse persisted `metadata.creditsBudgetParams.sceneSubBudgets` safely. */
export function readSceneSubBudgets(
  metadata: Record<string, unknown> | null | undefined
): Record<string, SceneSubBudgetOverride> {
  const params = metadata?.creditsBudgetParams
  if (!params || typeof params !== 'object') return {}
  const raw = (params as Record<string, unknown>).sceneSubBudgets
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<string, SceneSubBudgetOverride> = {}
  for (const [sceneId, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!sceneId.trim() || !entry || typeof entry !== 'object') continue
    const rec = entry as Record<string, unknown>
    const item: SceneSubBudgetOverride = {}
    if (typeof rec.subBudgetCredits === 'number' && Number.isFinite(rec.subBudgetCredits) && rec.subBudgetCredits >= 0) {
      item.subBudgetCredits = Math.round(rec.subBudgetCredits)
    }
    if (rec.videoQualityOverride === 'none' || rec.videoQualityOverride === 'draft' || rec.videoQualityOverride === 'final') {
      item.videoQualityOverride = rec.videoQualityOverride
    }
    if (
      rec.deliveryModeOverride === 'ai_motion' ||
      rec.deliveryModeOverride === 'still_ken_burns' ||
      rec.deliveryModeOverride === 'live_studio'
    ) {
      item.deliveryModeOverride = rec.deliveryModeOverride
    }
    if (typeof rec.frameIterationsOverride === 'number' && Number.isFinite(rec.frameIterationsOverride) && rec.frameIterationsOverride >= 1) {
      item.frameIterationsOverride = Math.min(5, rec.frameIterationsOverride)
    }
    if (typeof rec.videoIterationsOverride === 'number' && Number.isFinite(rec.videoIterationsOverride) && rec.videoIterationsOverride >= 0) {
      item.videoIterationsOverride = Math.min(5, rec.videoIterationsOverride)
    }
    if (typeof rec.softCapEnabled === 'boolean') {
      item.softCapEnabled = rec.softCapEnabled
    }
    if (typeof rec.note === 'string' && rec.note.trim()) {
      item.note = rec.note.trim().slice(0, 240)
    }
    if (Object.keys(item).length > 0) {
      out[sceneId] = item
    }
  }
  return out
}
