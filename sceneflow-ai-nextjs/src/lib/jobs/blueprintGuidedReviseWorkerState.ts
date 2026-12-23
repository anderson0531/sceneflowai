import type { BlueprintChangePlan } from '@/lib/treatment/blueprintRevisionTypes'
import type { GuidedReviseProgressTelemetry } from '@/lib/treatment/guidedReviseProgress'
import type { BlueprintFixSection } from '@/lib/types/audienceResonance'

/**
 * How long a claimed step may run before another invocation may take it over.
 * Must exceed the worker route maxDuration so a live step is never double-run.
 */
export const STEP_LEASE_MS = 6 * 60 * 1000

/**
 * When a worker writes periodic heartbeats while active, a missed heartbeat
 * older than this signals an abrupt SIGKILL/crash so the next tick recovers in
 * ~75s instead of waiting the full 6-minute lease window.
 */
export const STEP_HEARTBEAT_STALE_MS = 75 * 1000

/** Intermediate state persisted on generation_jobs.payload._worker between step invocations. */
export type BlueprintGuidedReviseWorkerState = {
  phase: 'rewrite-all' | 'rewrite' | 'finalize'
  plan: BlueprintChangePlan
  sections: BlueprintFixSection[]
  sectionIndex?: number
  mergedPatch?: Record<string, unknown>
  /** ISO timestamp of the invocation currently executing this phase. */
  inFlightAt?: string | null
  /** ISO timestamp refreshed while the current invocation is alive. */
  heartbeatAt?: string | null
  /** ISO timestamp when this revision job began executing. */
  startedAt?: string
  /** Live structured progress telemetry surfaced to the dialog & Agent Dock. */
  telemetry?: GuidedReviseProgressTelemetry
}

export function readWorkerState(
  payload: Record<string, unknown>
): BlueprintGuidedReviseWorkerState | null {
  const worker = payload._worker
  if (!worker || typeof worker !== 'object') return null
  return worker as BlueprintGuidedReviseWorkerState
}

export function writeWorkerState(
  payload: Record<string, unknown>,
  worker: BlueprintGuidedReviseWorkerState
): Record<string, unknown> {
  return { ...payload, _worker: worker }
}

/** True when another invocation holds an unexpired lease on this phase. */
export function isStepLeaseHeld(
  worker: BlueprintGuidedReviseWorkerState,
  now = Date.now()
): boolean {
  if (!worker.inFlightAt) return false
  const started = new Date(worker.inFlightAt).getTime()
  if (!Number.isFinite(started)) return false
  if (now - started >= STEP_LEASE_MS) return false

  if (worker.heartbeatAt) {
    const beat = new Date(worker.heartbeatAt).getTime()
    if (Number.isFinite(beat) && now - beat >= STEP_HEARTBEAT_STALE_MS) {
      return false
    }
  }
  return true
}
