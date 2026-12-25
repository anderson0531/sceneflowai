/**
 * Shot-Dependency DAG Wave Scheduler for the Autonomous Production Agent.
 *
 * Partitions a scene's pending shots into safe parallel execution waves:
 *  - Independent shots run concurrently up to `concurrency` (1..8) for 3–5× speedup
 *    when Vertex / Kling concurrent run quotas are raised.
 *  - Continuation shots (`isContinuation: true` or explicit `dependsOnSegmentId`)
 *    always wait for their predecessor wave to settle so frame-chaining / EXT handles
 *    remain deterministic.
 *  - Archival / Ken Burns beats (`deliveryFormatHint === 'archival_photo' | 'ken_burns'`)
 *    are preserved without burning AI motion video credits when
 *    `respectArchivalDeliveryFormat` is enabled.
 *  - Deduplicates via `processedSegmentIds` rather than mutating a cursor into a
 *    shrinking `missingOnly` array (eliminating the 50% clip-skip bug).
 */

import {
  isLiveStudioDeliveryFormat,
  type ShotCaptureMode,
} from '@/lib/production/productionStrategy'

export interface SchedulableShot {
  segmentId: string
  beatId?: string
  sequenceIndex: number
  label?: string
  hasClip?: boolean
  policyBlocked?: boolean
  isContinuation?: boolean
  dependsOnSegmentId?: string
  deliveryFormatHint?: string
  captureMode?: ShotCaptureMode
  isUserUpload?: boolean
}

export interface PlanShotWavesOptions {
  concurrency: number
  missingOnly?: boolean
  respectArchivalDeliveryFormat?: boolean
  processedSegmentIds?: ReadonlySet<string>
}

export interface ShotWavePlan<T extends SchedulableShot> {
  waves: T[][]
  preservedArchivalShots: T[]
  preservedLiveShots: T[]
  skippedExistingCount: number
  totalPendingClips: number
}

export function isArchivalDeliveryFormat(hint?: string | null): boolean {
  if (!hint) return false
  const normalized = hint.trim().toLowerCase()
  return (
    normalized === 'archival_photo' ||
    normalized === 'archival' ||
    normalized === 'ken_burns' ||
    normalized === 'still_only'
  )
}

export function isLiveStudioSchedulableShot(shot: SchedulableShot): boolean {
  return (
    shot.captureMode === 'live_studio' ||
    isLiveStudioDeliveryFormat(shot.deliveryFormatHint) ||
    shot.isUserUpload === true
  )
}

export function planShotWaves<T extends SchedulableShot>(
  shots: readonly T[],
  options: PlanShotWavesOptions
): ShotWavePlan<T> {
  const maxWaveSize = Math.max(1, Math.min(8, Math.floor(options.concurrency || 1)))
  const respectArchival = options.respectArchivalDeliveryFormat !== false
  const missingOnly = options.missingOnly !== false
  const processed = options.processedSegmentIds

  const preservedArchivalShots: T[] = []
  const preservedLiveShots: T[] = []
  const pending: T[] = []
  let skippedExistingCount = 0

  const ordered = [...shots].sort((a, b) => a.sequenceIndex - b.sequenceIndex)

  for (const shot of ordered) {
    if (!shot?.segmentId) continue
    if (processed?.has(shot.segmentId)) {
      continue
    }
    // Live Studio shots and user-uploaded footage are ALWAYS preserved and never
    // overwritten by AI video generation (even when missingOnly is false).
    if (isLiveStudioSchedulableShot(shot)) {
      preservedLiveShots.push(shot)
      continue
    }
    if (respectArchival && isArchivalDeliveryFormat(shot.deliveryFormatHint)) {
      preservedArchivalShots.push(shot)
      continue
    }
    if (missingOnly && shot.hasClip && !shot.policyBlocked) {
      skippedExistingCount += 1
      continue
    }
    pending.push(shot)
  }

  const waves: T[][] = []
  let currentWave: T[] = []
  const currentWaveIds = new Set<string>()

  for (let i = 0; i < pending.length; i++) {
    const shot = pending[i]!
    const prevShot = i > 0 ? pending[i - 1] : undefined
    const dependsOnCurrentWave =
      Boolean(shot.isContinuation && prevShot && currentWaveIds.has(prevShot.segmentId)) ||
      Boolean(shot.dependsOnSegmentId && currentWaveIds.has(shot.dependsOnSegmentId))

    if (currentWave.length >= maxWaveSize || dependsOnCurrentWave) {
      if (currentWave.length > 0) {
        waves.push(currentWave)
        currentWave = []
        currentWaveIds.clear()
      }
    }

    currentWave.push(shot)
    currentWaveIds.add(shot.segmentId)

    // If the shot itself is a continuation, flush so any chained continuation after it
    // waits in the next wave as well.
    if (maxWaveSize === 1) {
      waves.push(currentWave)
      currentWave = []
      currentWaveIds.clear()
    }
  }

  if (currentWave.length > 0) {
    waves.push(currentWave)
  }

  return {
    waves,
    preservedArchivalShots,
    preservedLiveShots,
    skippedExistingCount,
    totalPendingClips: pending.length,
  }
}
