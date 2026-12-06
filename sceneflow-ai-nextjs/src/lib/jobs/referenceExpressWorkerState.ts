import type {
  ReferenceExpressItem,
  ReferenceExpressItemResult,
} from '@/lib/vision/referenceExpress/types'
import type { LocationCatalogSyncState } from '@/lib/vision/referenceExpress/catalogSync'
import {
  DEFAULT_REFERENCE_EXPRESS_CONCURRENCY,
  resolveReferenceExpressWindow,
} from '@/lib/vision/referenceExpress/window'

/**
 * How long a claimed step may run before another invocation may take it over.
 * Must exceed the worker route's maxDuration so a live step is never double-run.
 * Cast items generate, enhance and then vision-analyse a portrait, which the
 * character route already budgets 300s for — hence six minutes, not the three
 * that Audience Resonance chunks need.
 */
export const REFERENCE_EXPRESS_STEP_LEASE_MS = 6 * 60 * 1000

/** Attempts per item before it is recorded as failed and the batch moves on. */
export const DEFAULT_REFERENCE_EXPRESS_MAX_ATTEMPTS = 3

/** Backoff bounds between attempts on the same item. */
export const REFERENCE_EXPRESS_BACKOFF_MS = 4000
export const REFERENCE_EXPRESS_MAX_BACKOFF_MS = 60_000

export function getReferenceExpressMaxAttempts(): number {
  const raw = Number(
    process.env.REFERENCE_EXPRESS_MAX_ATTEMPTS ??
      DEFAULT_REFERENCE_EXPRESS_MAX_ATTEMPTS
  )
  return Number.isFinite(raw) && raw >= 1
    ? Math.floor(raw)
    : DEFAULT_REFERENCE_EXPRESS_MAX_ATTEMPTS
}

/**
 * Steps draw this many location or prop images at once. Raise on dedicated
 * quota; the pre-commit estimate still quotes the default, so a higher value
 * only makes a run finish sooner than promised.
 */
export function getReferenceExpressConcurrency(): number {
  const raw = Number(
    process.env.REFERENCE_EXPRESS_CONCURRENCY ?? DEFAULT_REFERENCE_EXPRESS_CONCURRENCY
  )
  return Number.isFinite(raw) && raw >= 1
    ? Math.floor(raw)
    : DEFAULT_REFERENCE_EXPRESS_CONCURRENCY
}

/** The run of items this step should take, starting at the cursor. */
export function resolveReferenceExpressStepWindow(
  items: ReferenceExpressItem[],
  cursor: number,
  concurrency = getReferenceExpressConcurrency()
): number {
  return resolveReferenceExpressWindow(items, cursor, concurrency)
}

/**
 * Intermediate state on `generation_jobs.payload._worker` between invocations.
 *
 * Retries live here rather than inside a single item's execution: one cast
 * image can already consume most of a function's budget, so a rate limit is
 * better handled by deferring the item to a fresh isolate than by sleeping
 * inside the current one and being killed mid-retry.
 */
export type ReferenceExpressWorkerState = {
  /** Index into `payload.items` of the first item still to be done. */
  cursor: number
  /** Attempts already spent on the window starting at `cursor`. */
  attempt: number
  /** ISO timestamp before which the next attempt should not start. */
  nextAttemptAt?: string | null
  /** Outcomes for items already resolved, in item order. */
  results: ReferenceExpressItemResult[]
  /** ISO timestamp of the invocation currently executing this window. */
  inFlightAt?: string | null
  /**
   * Outcomes for items in the current window that already landed, keyed by
   * their index in `payload.items`. A window only advances the cursor once all
   * of its items resolve, so this is what stops a retry from redrawing the
   * siblings of the one image that hit a rate limit.
   */
  windowResults?: Record<string, ReferenceExpressItemResult>
  /**
   * Location Agent catalog phase. Image windows wait until this is `done`
   * (or absent — Cast / Object / Library Agent).
   */
  catalogSync?: LocationCatalogSyncState
  /**
   * Adaptive per-step concurrency after 429 step-downs. Persisted across
   * durable steps so subsequent windows stay stepped down (e.g. 6 -> 3 -> 1)
   * instead of re-bursting into another 429 storm.
   */
  effectiveConcurrency?: number
  /** Cumulative 429 / rate-limit hits seen in this job. */
  rateLimitHits?: number
  /** Original span of a partially-landed window while retrying remaining items. */
  activeWindowSize?: number
}

export function readReferenceExpressWorkerState(
  payload: Record<string, unknown>
): ReferenceExpressWorkerState | null {
  const worker = payload._worker
  if (!worker || typeof worker !== 'object') return null
  const state = worker as Partial<ReferenceExpressWorkerState>
  if (typeof state.cursor !== 'number') return null
  return {
    cursor: state.cursor,
    attempt: typeof state.attempt === 'number' ? state.attempt : 0,
    nextAttemptAt: state.nextAttemptAt ?? null,
    results: Array.isArray(state.results) ? state.results : [],
    inFlightAt: state.inFlightAt ?? null,
    windowResults:
      state.windowResults && typeof state.windowResults === 'object'
        ? state.windowResults
        : {},
    catalogSync: readCatalogSyncState(state.catalogSync),
    ...(typeof state.effectiveConcurrency === 'number' &&
    Number.isFinite(state.effectiveConcurrency) &&
    state.effectiveConcurrency >= 1
      ? { effectiveConcurrency: Math.floor(state.effectiveConcurrency) }
      : {}),
    ...(typeof state.rateLimitHits === 'number' &&
    Number.isFinite(state.rateLimitHits) &&
    state.rateLimitHits >= 0
      ? { rateLimitHits: Math.floor(state.rateLimitHits) }
      : {}),
    ...(typeof state.activeWindowSize === 'number' &&
    Number.isFinite(state.activeWindowSize) &&
    state.activeWindowSize >= 1
      ? { activeWindowSize: Math.floor(state.activeWindowSize) }
      : {}),
  }
}

function readCatalogSyncState(raw: unknown): LocationCatalogSyncState | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const state = raw as Partial<LocationCatalogSyncState>
  if (state.status !== 'pending' && state.status !== 'syncing' && state.status !== 'done') {
    return undefined
  }
  return {
    status: state.status,
    cursor: typeof state.cursor === 'number' ? state.cursor : 0,
    locationIds: Array.isArray(state.locationIds)
      ? state.locationIds.filter((id): id is string => typeof id === 'string')
      : [],
  }
}

/** True when another invocation holds an unexpired lease on this window. */
export function isReferenceExpressLeaseHeld(
  worker: ReferenceExpressWorkerState,
  now = Date.now()
): boolean {
  if (!worker.inFlightAt) return false
  const started = new Date(worker.inFlightAt).getTime()
  if (!Number.isFinite(started)) return false
  return now - started < REFERENCE_EXPRESS_STEP_LEASE_MS
}

/** Milliseconds until the current window may be attempted again. */
export function millisUntilNextAttempt(
  worker: ReferenceExpressWorkerState,
  now = Date.now()
): number {
  if (!worker.nextAttemptAt) return 0
  const readyAt = new Date(worker.nextAttemptAt).getTime()
  if (!Number.isFinite(readyAt)) return 0
  return Math.max(0, readyAt - now)
}
