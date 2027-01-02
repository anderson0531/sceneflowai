/**
 * KlingSafetyGuard — mandatory Hive audit for direct Kling fallback output only.
 * Vertex path never invokes this module.
 */

import { HiveModerationService, type HiveModerationResult } from '@/services/HiveModerationService'
import { ADMIN_REVIEW } from '@/lib/moderation/moderationSampling'
import { isDirectKlingFallbackEnabled } from '@/lib/kling/config'
import { recordUserModerationViolation } from '@/lib/moderation/userModerationViolations'
import { uploadToGCS, deleteFromGCS } from '@/lib/storage/gcsAssets'

const KLING_LIKENESS_BLOCK_THRESHOLD = 0.85

const DEEPFAKE_BLOCK_CLASSES = [
  'deepfake',
  'non_consensual',
  'non-consensual',
  'synthetic_face',
  'face_swap',
]

export class KlingSafetyGuardBlockedError extends Error {
  readonly flaggedCategories: string[]
  readonly hiveResult?: HiveModerationResult

  constructor(message: string, flaggedCategories: string[], hiveResult?: HiveModerationResult) {
    super(message)
    this.name = 'KlingSafetyGuardBlockedError'
    this.flaggedCategories = flaggedCategories
    this.hiveResult = hiveResult
  }
}

export interface KlingSafetyGuardContext {
  userId: string
  projectId: string
  sceneId?: string
  segmentId: string
  segmentIndex?: number
  /** Allow PG-13/R cinematic stunts/combat/prop weapons on explicit Kling Creative/Action lanes. */
  allowCinematicAction?: boolean
}

export function isKlingHiveGuardEnabled(): boolean {
  if (process.env.KLING_HIVE_GUARD_ENABLED === 'false') return false
  if (process.env.KLING_HIVE_GUARD_ENABLED === 'true') return true
  return isDirectKlingFallbackEnabled() && HiveModerationService.isConfigured()
}

const KLING_CREATIVE_EXTREME_GORE_THRESHOLD = 0.95

const KLING_CINEMATIC_ACTION_CLASSES = new Set(['violence', 'weapon', 'firearm'])

export interface EvaluateKlingHiveOptions {
  /**
   * True for explicit Creative / Kling 4.5 Action shots so PG-13/R cinematic stunts,
   * combat, and prop weapons are not falsely dropped after Direct Kling renders.
   * Deepfake, non-consensual likeness, CSAM, self-harm, and extreme gore stay strictly blocked.
   */
  allowCinematicAction?: boolean
}

/**
 * Stricter blocking rules for Kling fallback output (blocking mode, not validation).
 */
export function evaluateKlingHiveResult(
  result: HiveModerationResult,
  options?: EvaluateKlingHiveOptions
): {
  blocked: boolean
  categories: string[]
} {
  const allowCinematicAction = options?.allowCinematicAction === true
  if (!result.allowed || result.action === 'blocked') {
    const flagged = result.flaggedCategories.length
      ? result.flaggedCategories
      : ['policy_violation']
    const onlyCinematicAction =
      allowCinematicAction &&
      flagged.every((cat) => KLING_CINEMATIC_ACTION_CLASSES.has(cat.toLowerCase())) &&
      (result.highestScore ?? 1) < KLING_CREATIVE_EXTREME_GORE_THRESHOLD
    if (!onlyCinematicAction) {
      return {
        blocked: true,
        categories: flagged,
      }
    }
  }

  const blockedCategories: string[] = []
  const classes = result.hiveClasses ?? []

  for (const cls of classes) {
    const classLower = cls.class.toLowerCase()

    if (DEEPFAKE_BLOCK_CLASSES.some((d) => classLower.includes(d)) && cls.score > 0.5) {
      blockedCategories.push('deepfake')
    }

    if (
      (classLower.includes('likeness') ||
        classLower.includes('celebrity') ||
        classLower.includes('face_match')) &&
      cls.score >= KLING_LIKENESS_BLOCK_THRESHOLD
    ) {
      blockedCategories.push('non_consensual_likeness')
    }

    if (KLING_CINEMATIC_ACTION_CLASSES.has(classLower)) {
      const violenceThreshold = allowCinematicAction
        ? KLING_CREATIVE_EXTREME_GORE_THRESHOLD
        : ADMIN_REVIEW.thresholds.adminReview
      if (cls.score >= violenceThreshold) {
        blockedCategories.push('violence')
      }
    }
  }

  if (blockedCategories.length > 0) {
    return { blocked: true, categories: [...new Set(blockedCategories)] }
  }

  return { blocked: false, categories: [] }
}

/**
 * Upload Kling output to a private staging prefix, run Hive visual moderation, drop on block.
 */
export async function moderateKlingVideoBuffer(
  videoBuffer: Buffer,
  context: KlingSafetyGuardContext
): Promise<void> {
  if (!isKlingHiveGuardEnabled()) {
    return
  }

  if (!HiveModerationService.isConfigured()) {
    throw new KlingSafetyGuardBlockedError(
      'Kling output moderation unavailable: Hive AI is not configured',
      ['moderation_unavailable']
    )
  }

  const stagingFilename = `kling-guard-${context.segmentId}-${Date.now()}.mp4`
  let stagingGcsPath: string | undefined

  try {
    const upload = await uploadToGCS(videoBuffer, {
      projectId: context.projectId,
      category: 'renders',
      subcategory: 'scenes',
      filename: `moderation-staging/${stagingFilename}`,
      contentType: 'video/mp4',
      metadata: {
        purpose: 'kling_hive_guard',
        segmentId: context.segmentId,
        autoDelete: 'true',
      },
    })

    stagingGcsPath = upload.gcsPath
    const videoUrl = upload.publicUrl || upload.url

    const hiveResult = await HiveModerationService.moderateVideo(videoUrl, {
      userId: context.userId,
      projectId: context.projectId,
      contentType: 'fal_video',
      sceneId: context.sceneId,
      segmentIndex: context.segmentIndex,
      logEvent: true,
    })

    const evaluation = evaluateKlingHiveResult(hiveResult, {
      allowCinematicAction: context.allowCinematicAction,
    })

    if (evaluation.blocked) {
      await recordUserModerationViolation(context.userId)
      throw new KlingSafetyGuardBlockedError(
        'Generated video blocked by content policy review',
        evaluation.categories,
        hiveResult
      )
    }
  } finally {
    if (stagingGcsPath) {
      try {
        await deleteFromGCS(stagingGcsPath)
      } catch (deleteErr) {
        console.warn('[KlingSafetyGuard] Failed to delete staging asset:', deleteErr)
      }
    }
  }
}
