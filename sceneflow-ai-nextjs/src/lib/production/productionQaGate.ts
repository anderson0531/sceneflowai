/**
 * Pre-Video Quality Gate for the Autonomous Production Agent.
 *
 * Inspects beat continuity status (`storyboardImageReferenceStatus`) and, when
 * enabled with vision access, invokes `evaluatePreVideoKeyframeGate` (~$0.0005/beat)
 * BEFORE burning 224–960 credits on 6–10s Veo/Kling video generation.
 *
 * Defective keyframes are either routed to 1 auto-retry still regeneration OR
 * quarantined into the Production Agent's QA Exception Tray so human operators
 * review only the 2–5% of flagged shots instead of scrubbing entire films.
 */

import type {
  KeyframeDefectCategory,
  PreVideoKeyframeGateInput,
  PreVideoKeyframeGateResult,
  PreVideoRecommendedAction,
} from '@/lib/intelligence/autonomousCriticAgent'

export interface ProductionQaFlaggedShot {
  sceneIndex: number
  sceneNumber: number
  segmentId: string
  beatId?: string
  label: string
  reason: string
  score?: number
  defectCategory?: KeyframeDefectCategory | 'reference_drift' | 'missing_frame'
  recommendedAction: PreVideoRecommendedAction | 'manual_review'
  imageUrl?: string
  quarantined: boolean
  autoRetried?: boolean
}

export interface EvaluateShotPreVideoQaInput {
  sceneIndex: number
  segmentId: string
  beatId?: string
  label: string
  stillPrompt?: string
  startFrameUrl?: string
  storyboardImageReferenceStatus?: string | null
  storyboardImageReferenceNote?: string | null
  requiresStartFrame?: boolean
  /** Optional base64 image loader for vision-backed critic checks on the server. */
  loadImageBase64?: (url: string) => Promise<{ base64: string; mimeType: string } | null>
  /**
   * Optional server-injected vision keyframe critic (`evaluatePreVideoKeyframeGate`).
   * Injected by server callers so `productionQaGate` stays 100% client-bundle safe
   * (zero static Vertex AI / google-auth-library imports).
   */
  evaluateKeyframeVision?: (
    input: PreVideoKeyframeGateInput
  ) => Promise<PreVideoKeyframeGateResult>
  /** Run Gemini Flash Vision critic when `loadImageBase64` + `evaluateKeyframeVision` are provided. */
  useVisionCritic?: boolean
  passThreshold?: number
  expectedDirection?: {
    shotType?: string
    cameraAngle?: string
    blocking?: string
    castInFrame?: string[]
    keyProps?: string[]
  }
}

export interface EvaluateShotPreVideoQaResult {
  passed: boolean
  shouldRetryStill: boolean
  quarantined: boolean
  flaggedShot?: ProductionQaFlaggedShot
}

const FAILING_REF_STATUSES = new Set(['failed', 'drift', 'mismatch', 'rejected', 'needs_fix'])

export async function evaluateShotPreVideoQa(
  input: EvaluateShotPreVideoQaInput
): Promise<EvaluateShotPreVideoQaResult> {
  const sceneNumber = input.sceneIndex + 1
  const statusNorm = String(input.storyboardImageReferenceStatus || '')
    .trim()
    .toLowerCase()

  // 1. Deterministic fast check: existing async continuity audit already flagged drift/failure
  if (statusNorm && FAILING_REF_STATUSES.has(statusNorm)) {
    return {
      passed: false,
      shouldRetryStill: true,
      quarantined: true,
      flaggedShot: {
        sceneIndex: input.sceneIndex,
        sceneNumber,
        segmentId: input.segmentId,
        beatId: input.beatId,
        label: input.label,
        reason:
          input.storyboardImageReferenceNote?.trim() ||
          `Pre-Video QA flagged still continuity status "${statusNorm}" before video burn.`,
        defectCategory: 'reference_drift',
        recommendedAction: 'regenerate_frame',
        imageUrl: input.startFrameUrl,
        quarantined: true,
      },
    }
  }

  // 2. Deterministic missing frame check when frame-to-video requires a start keyframe
  if (input.requiresStartFrame && !input.startFrameUrl) {
    return {
      passed: false,
      shouldRetryStill: true,
      quarantined: true,
      flaggedShot: {
        sceneIndex: input.sceneIndex,
        sceneNumber,
        segmentId: input.segmentId,
        beatId: input.beatId,
        label: input.label,
        reason: 'Start keyframe still is missing before frame-conditioned video generation.',
        defectCategory: 'missing_frame',
        recommendedAction: 'regenerate_frame',
        quarantined: true,
      },
    }
  }

  // 3. Optional Gemini Flash Vision keyframe critic (~$0.0005/beat) — server-injected
  if (
    input.useVisionCritic &&
    input.startFrameUrl &&
    input.loadImageBase64 &&
    input.evaluateKeyframeVision
  ) {
    try {
      const loaded = await input.loadImageBase64(input.startFrameUrl)
      if (loaded?.base64) {
        const verdict = await input.evaluateKeyframeVision({
          beatId: input.beatId || input.segmentId,
          stillPrompt: input.stillPrompt || input.label,
          generatedFrame: loaded,
          expectedDirection: input.expectedDirection,
          passThreshold: input.passThreshold ?? 76,
        })
        if (!verdict.passed) {
          return {
            passed: false,
            shouldRetryStill: verdict.recommendedAction !== 'pass',
            quarantined: true,
            flaggedShot: {
              sceneIndex: input.sceneIndex,
              sceneNumber,
              segmentId: input.segmentId,
              beatId: input.beatId,
              label: input.label,
              reason:
                verdict.issues[0] ||
                `Keyframe critic score ${verdict.score}/100 (${verdict.defectCategory})`,
              score: verdict.score,
              defectCategory: verdict.defectCategory,
              recommendedAction: verdict.recommendedAction,
              imageUrl: input.startFrameUrl,
              quarantined: true,
            },
          }
        }
      }
    } catch (err) {
      // Fail open on transient vision errors so healthy production runs are never deadlocked
      console.warn('[productionQaGate] Vision critic check skipped:', err)
    }
  }

  return {
    passed: true,
    shouldRetryStill: false,
    quarantined: false,
  }
}
