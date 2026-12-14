/**
 * Async Non-Blocking VLM Still Continuity Auto-Flagger (Phase 1B)
 *
 * Runs AFTER `/api/scene/generate-image` returns the uploaded still to the client
 * (via Next.js `after()` / Vercel `waitUntil`), scoring the uploaded frame against
 * all sent continuity plates (multi-cast identities up to 3, wardrobes, location,
 * held/picture props, optional preceding shot) with Gemini Flash Vision.
 *
 * Design invariants:
 * - Zero synchronous latency added to still generation.
 * - Zero automatic image resampling (no double-charge, no 429 image-lane hold).
 * - Never overwrites a newer regeneration: verifies `beat.storyboardImageUrl === imageUrl`
 *   under a row-level DB lock before persisting `storyboardImageReferenceStatus` & reason.
 */

import { after } from 'next/server'
import '@/models'
import { Project } from '@/models/Project'
import { sequelize } from '@/config/database'
import {
  scoreReferenceAdherence,
  type ReferenceAdherencePlate,
  type ReferenceAdherenceResult,
} from '@/lib/imagen/referenceAdherence'

export interface AsyncStillAuditInput {
  projectId: string
  sceneIndex: number
  beatId?: string | null
  beatIndex?: number | null
  imageUrl: string
  shotType?: string | null
  plates: ReferenceAdherencePlate[]
  /** When true, wait briefly and retry DB persistence once if the client PATCH hasn't landed yet. */
  retryIfUrlNotYetSaved?: boolean
}

export interface AsyncStillAuditOutcome {
  audited: boolean
  persisted: boolean
  result: ReferenceAdherenceResult | null
  skippedReason?: string
}

function locateTargetBeat(
  scenes: any[],
  sceneIndex: number,
  beatId?: string | null,
  beatIndex?: number | null
): Record<string, any> | null {
  const scene = scenes[sceneIndex]
  if (!scene || !Array.isArray(scene.beats)) return null
  if (beatId) {
    const byId = scene.beats.find((b: any) => b?.beatId === beatId)
    if (byId) return byId
  }
  if (typeof beatIndex === 'number' && beatIndex >= 0 && beatIndex < scene.beats.length) {
    return scene.beats[beatIndex]
  }
  return null
}

async function persistAuditResultToProjectBeat(
  input: AsyncStillAuditInput,
  result: ReferenceAdherenceResult
): Promise<'persisted' | 'not_saved_yet' | 'url_changed' | 'not_found'> {
  return sequelize.transaction(async (transaction) => {
    const project = await Project.findByPk(input.projectId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!project) return 'not_found'

    const metadata: Record<string, any> = { ...(project.metadata || {}) }
    const visionPhase: Record<string, any> = { ...(metadata.visionPhase || {}) }
    const storedScript: Record<string, any> = { ...(visionPhase.script || {}) }
    const nestedScript = storedScript.script && typeof storedScript.script === 'object'
      ? { ...storedScript.script }
      : null

    const scenes: any[] | null = Array.isArray(nestedScript?.scenes)
      ? [...nestedScript.scenes]
      : Array.isArray(storedScript.scenes)
        ? [...storedScript.scenes]
        : null

    if (!scenes || input.sceneIndex < 0 || input.sceneIndex >= scenes.length) {
      return 'not_found'
    }

    const sceneClone = { ...scenes[input.sceneIndex] }
    if (!Array.isArray(sceneClone.beats)) return 'not_found'
    sceneClone.beats = sceneClone.beats.map((b: any) => (b && typeof b === 'object' ? { ...b } : b))
    scenes[input.sceneIndex] = sceneClone

    const beat = locateTargetBeat(scenes, input.sceneIndex, input.beatId, input.beatIndex)
    if (!beat) return 'not_found'

    const currentUrl =
      typeof beat.storyboardImageUrl === 'string' ? beat.storyboardImageUrl.trim() : ''
    const targetUrl = input.imageUrl.trim()

    if (!currentUrl) return 'not_saved_yet'
    if (currentUrl !== targetUrl) return 'url_changed'

    beat.storyboardImageReferenceStatus = result.band
    beat.storyboardImageReferenceReason = result.reason
    if (result.defectCategory) {
      beat.storyboardImageReferenceDefectCategory = result.defectCategory
    } else {
      delete beat.storyboardImageReferenceDefectCategory
    }
    if (result.recommendedRepair) {
      beat.storyboardImageReferenceRepairAction = result.recommendedRepair
    } else {
      delete beat.storyboardImageReferenceRepairAction
    }
    if (result.frameEditInstruction) {
      beat.storyboardImageReferenceEditInstruction = result.frameEditInstruction
    } else {
      delete beat.storyboardImageReferenceEditInstruction
    }
    beat.storyboardImageReferenceAuditedAt = new Date().toISOString()

    if (nestedScript && Array.isArray(nestedScript.scenes)) {
      nestedScript.scenes = scenes
      storedScript.script = nestedScript
    } else {
      storedScript.scenes = scenes
    }
    visionPhase.script = storedScript
    metadata.visionPhase = visionPhase

    project.metadata = metadata
    project.changed('metadata', true)
    await project.save({ transaction })
    return 'persisted'
  })
}

/**
 * Execute the VLM continuity audit for an uploaded beat still and persist its
 * band/reason/defect metadata onto the project's beat row. Never throws.
 */
export async function auditAndPersistBeatStillContinuity(
  input: AsyncStillAuditInput
): Promise<AsyncStillAuditOutcome> {
  try {
    if (!input.projectId || !input.imageUrl || !Array.isArray(input.plates) || input.plates.length === 0) {
      return { audited: false, persisted: false, result: null, skippedReason: 'missing_inputs_or_plates' }
    }

    const result = await scoreReferenceAdherence({
      generatedImageUrl: input.imageUrl,
      plates: input.plates,
      shotType: input.shotType,
      // Decoupled async background audit (`after()`): allow up to 2 backoff retries
      // so transient Vertex 429 bursts right after still generation do not drop the badge.
      visionOptions: {
        maxRetries: 2,
        timeoutMs: 25_000,
      },
    })

    if (!result) {
      return { audited: false, persisted: false, result: null, skippedReason: 'vlm_parse_or_empty' }
    }

    let status = await persistAuditResultToProjectBeat(input, result)
    if (
      (status === 'not_saved_yet' || status === 'url_changed') &&
      input.retryIfUrlNotYetSaved !== false
    ) {
      // The client persists `storyboardImageUrl` shortly after receiving the HTTP response.
      // One brief non-blocking wait lets the client PATCH commit before we stamp the audit.
      await new Promise((resolve) => setTimeout(resolve, 2500))
      status = await persistAuditResultToProjectBeat(input, result)
    }

    console.log('[Still Audit] Async continuity check completed', {
      projectId: input.projectId,
      sceneIndex: input.sceneIndex,
      beatId: input.beatId ?? null,
      band: result.band,
      defectCategory: result.defectCategory ?? 'none',
      recommendedRepair: result.recommendedRepair ?? 'none',
      persistStatus: status,
    })

    return {
      audited: true,
      persisted: status === 'persisted',
      result,
      ...(status !== 'persisted' ? { skippedReason: status } : {}),
    }
  } catch (error) {
    console.warn(
      '[Still Audit] Async continuity check failed (non-blocking):',
      error instanceof Error ? error.message : error
    )
    return { audited: false, persisted: false, result: null, skippedReason: 'error' }
  }
}

/**
 * Schedule the non-blocking post-response still continuity audit via Next.js `after()`.
 * Safe to call inside App Router handlers right before returning `NextResponse.json(...)`.
 */
export function scheduleAsyncStillContinuityAudit(input: AsyncStillAuditInput): void {
  if (!input.projectId || !input.imageUrl || !Array.isArray(input.plates) || input.plates.length === 0) {
    return
  }
  try {
    after(async () => {
      await auditAndPersistBeatStillContinuity({
        ...input,
        retryIfUrlNotYetSaved: true,
      })
    })
  } catch (error) {
    // Outside a Next.js request context (e.g., unit tests), degrade gracefully without failing.
    console.warn(
      '[Still Audit] Could not schedule via after():',
      error instanceof Error ? error.message : error
    )
  }
}
