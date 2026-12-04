export type Beat = { title: string; summary: string; minutes: number }

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n))
}

// Try to detect explicit duration in free text: "15 minute", "20min", "~25 minutes"
export function analyzeDuration(input: string | undefined | null, fallback: number = 20): number {
  if (!input) return fallback
  const re = /(\d{1,3})\s*(?:min|mins|minutes|minute|m)\b/i
  const m = input.match(re)
  if (m) {
    const v = parseInt(m[1], 10)
    if (Number.isFinite(v)) return clamp(v, 3, 180)
  }
  // Try ranges like 10-15 minutes -> choose middle
  const reRange = /(\d{1,3})\s*[-–]\s*(\d{1,3})\s*(?:min|minutes)?/i
  const r = input.match(reRange)
  if (r) {
    const a = parseInt(r[1], 10), b = parseInt(r[2], 10)
    if (Number.isFinite(a) && Number.isFinite(b)) return clamp(Math.round((a + b) / 2), 3, 180)
  }
  return fallback
}

/** Inclusive runtime range the blueprint pipeline supports, in minutes. */
export const MIN_SUPPORTED_RUNTIME_MINUTES = 3
export const MAX_SUPPORTED_RUNTIME_MINUTES = 180

/**
 * Runtime the user asked for, in minutes, or null when the text names none.
 *
 * Unlike {@link analyzeDuration} this never clamps and has no fallback, so a
 * caller can tell "no duration mentioned" apart from "duration out of range".
 */
export function parseRequestedRuntimeMinutes(text: string | undefined | null): number | null {
  if (!text) return null
  const value = String(text)

  // Ranges first ("30-40 minutes"), otherwise the leading number would win alone.
  const range = value.match(
    /(\d{1,3}(?:\.\d+)?)\s*[-–—]\s*(\d{1,3}(?:\.\d+)?)\s*(hours?|hrs?|hr|h|minutes?|mins?|min|m|seconds?|secs?|sec|s)\b/i
  )
  if (range) {
    const low = parseFloat(range[1])
    const high = parseFloat(range[2])
    if (Number.isFinite(low) && Number.isFinite(high)) {
      return toMinutes((low + high) / 2, range[3])
    }
  }

  const single = value.match(
    /(\d{1,4}(?:\.\d+)?)\s*(hours?|hrs?|hr|h|minutes?|mins?|min|m|seconds?|secs?|sec|s)\b/i
  )
  if (single) {
    const amount = parseFloat(single[1])
    if (Number.isFinite(amount)) return toMinutes(amount, single[2])
  }

  return null
}

function toMinutes(amount: number, unit: string): number {
  const u = unit.toLowerCase()
  if (u.startsWith('h')) return amount * 60
  if (u.startsWith('s')) return amount / 60
  return amount
}

export function sumBeatMinutes(beats: Beat[]): number {
  return beats.reduce((s, b) => s + (Number(b.minutes) || 0), 0)
}

export type DerivedRuntimeFields = {
  total_duration_seconds: number
  estimatedDurationMinutes: number
  format_length: string
}

/**
 * Every runtime field a variant exposes, derived from its beat sheet.
 *
 * These are three views of one number, so they must be written together:
 * updating only total_duration_seconds left the Format chip rendering the old
 * runtime, because that chip reads format_length.
 *
 * Returns null when there is nothing to derive from.
 */
export function deriveRuntimeFieldsFromBeats(
  beats: unknown
): DerivedRuntimeFields | null {
  if (!Array.isArray(beats) || beats.length === 0) return null

  const totalMinutes = beats.reduce((sum: number, beat) => {
    const minutes = Number((beat as { minutes?: unknown } | null)?.minutes)
    return sum + (Number.isFinite(minutes) ? minutes : 0)
  }, 0)
  if (totalMinutes <= 0) return null

  const totalSeconds = Math.round(totalMinutes * 60)
  return {
    total_duration_seconds: totalSeconds,
    estimatedDurationMinutes: Math.max(1, Math.round(totalMinutes)),
    // Keep the "N seconds" shape film-treatment writes: formatBlueprintRuntime
    // renders it and projects/from-variant parses seconds back out of it.
    format_length: `${totalSeconds} seconds`,
  }
}

// Redistribute minutes to hit the target while preserving relative weights.
export function normalizeDuration(beats: Beat[], targetMinutes: number): Beat[] {
  if (!Array.isArray(beats) || beats.length === 0) return []
  const minPerBeat = 0.25
  const current = sumBeatMinutes(beats)
  if (!current || current <= 0) {
    const per = targetMinutes / beats.length
    return beats.map(b => ({ ...b, minutes: Math.max(minPerBeat, per) }))
  }
  const ratio = targetMinutes / current
  const scaled = beats.map(b => ({ ...b, minutes: Math.max(minPerBeat, (b.minutes || minPerBeat) * ratio) }))
  // Round to 0.25 minutes increments to look tidy
  const rounded = scaled.map(b => ({ ...b, minutes: Math.round(b.minutes * 4) / 4 }))
  // Small correction to match exactly (±0.25)
  const diff = targetMinutes - sumBeatMinutes(rounded)
  if (Math.abs(diff) >= 0.25) {
    const step = diff > 0 ? 0.25 : -0.25
    let i = 0
    let remaining = Math.abs(Math.round(diff * 4))
    while (remaining > 0 && i < rounded.length) {
      rounded[i].minutes = Math.max(minPerBeat, rounded[i].minutes + step)
      remaining--
      i = (i + 1) % rounded.length
    }
  }
  return rounded
}

const RELATIVE_RUNTIME_CHANGE_RE =
  /\b(?:(?:shorten|trim|cut|reduce|compress|condense|shrink|expand|extend|lengthen|stretch|double|halve)\s+(?:the\s+)?(?:total\s+|overall\s+|target\s+)?(?:runtime|duration|length|film|episode|story|blueprint)|(?:runtime|duration|length)\s+(?:shorter|longer|down|up|smaller|bigger|reduced|increased|expanded|extended|trimmed|cut)|make\s+(?:it|the\s+(?:film|episode|story|blueprint|runtime|duration))\s+(?:much\s+|significantly\s+)?(?:shorter|longer))\b/i

export type RuntimeLockDecision =
  | { mode: 'explicit_target'; targetMinutes: number }
  | { mode: 'preserve_baseline'; targetMinutes: number }
  | { mode: 'unlocked' }

/**
 * Resolves the current runtime (in minutes) of an existing Blueprint variant
 * from its beat sheet, estimatedDurationMinutes, total_duration_seconds, or
 * format_length. Returns null when no positive runtime is recorded.
 */
export function resolveBaselineRuntimeMinutes(
  variant: Record<string, unknown> | undefined | null
): number | null {
  if (!variant || typeof variant !== 'object') return null

  if (Array.isArray(variant.beats) && variant.beats.length > 0) {
    const beatSum = variant.beats.reduce((sum: number, beat) => {
      const m = Number((beat as { minutes?: unknown } | null)?.minutes)
      return sum + (Number.isFinite(m) && m > 0 ? m : 0)
    }, 0)
    if (beatSum > 0) return Math.round(beatSum * 4) / 4
  }

  const est = Number(variant.estimatedDurationMinutes)
  if (Number.isFinite(est) && est > 0) {
    return Math.round(est * 4) / 4
  }

  const sec = Number(variant.total_duration_seconds)
  if (Number.isFinite(sec) && sec > 0) {
    return Math.round((sec / 60) * 4) / 4
  }

  if (typeof variant.format_length === 'string' && variant.format_length.trim()) {
    const parsed = parseRequestedRuntimeMinutes(variant.format_length)
    if (parsed != null && parsed > 0) {
      return Math.round(parsed * 4) / 4
    }
  }

  return null
}

/**
 * Decides whether a Blueprint revision/AR optimization pass must lock beat
 * durations to an explicit requested runtime or preserve the existing baseline
 * runtime.
 *
 * Without this guardrail, AR recommendations like "tighten pacing" cause the
 * LLM to emit default ~10-minute beat sheets, which then overwrite a 40-minute
 * Blueprint's duration fields.
 */
export function resolveRuntimeLock(
  variant: Record<string, unknown> | undefined | null,
  intentText: string | undefined | null
): RuntimeLockDecision {
  const requested = parseRequestedRuntimeMinutes(intentText)
  if (
    requested != null &&
    requested >= MIN_SUPPORTED_RUNTIME_MINUTES &&
    requested <= MAX_SUPPORTED_RUNTIME_MINUTES
  ) {
    return { mode: 'explicit_target', targetMinutes: Math.round(requested * 4) / 4 }
  }

  if (typeof intentText === 'string' && RELATIVE_RUNTIME_CHANGE_RE.test(intentText)) {
    return { mode: 'unlocked' }
  }

  const baseline = resolveBaselineRuntimeMinutes(variant)
  if (baseline != null && baseline > 0) {
    return { mode: 'preserve_baseline', targetMinutes: baseline }
  }

  return { mode: 'unlocked' }
}

/**
 * Ensures a revised beat array honors `targetMinutes` without stripping any
 * beat metadata (characters, eraOrAge, imageUrl, impact, etc.).
 *
 * When the model's beat sum is already within a tight tolerance (±5% and
 * ≤1 min), the model's exact per-beat durations are preserved. Otherwise the
 * durations are proportionally rescaled to sum cleanly to `targetMinutes`.
 */
export function enforceTargetRuntimeOnBeats<T extends Record<string, unknown>>(
  beats: T[],
  targetMinutes: number
): T[] {
  if (!Array.isArray(beats) || beats.length === 0) return beats
  if (!Number.isFinite(targetMinutes) || targetMinutes <= 0) return beats

  const currentSum = beats.reduce((sum, b) => {
    const m = Number(b?.minutes)
    return sum + (Number.isFinite(m) && m > 0 ? m : 0)
  }, 0)

  const tolerance = Math.min(1, targetMinutes * 0.05)
  if (currentSum > 0 && Math.abs(currentSum - targetMinutes) <= tolerance) {
    return beats
  }

  const step = targetMinutes >= 15 ? 0.5 : 0.25
  const minPerBeat = step
  const scaled = beats.map((b) => {
    const rawMin = Number(b?.minutes)
    const base =
      currentSum > 0
        ? (Number.isFinite(rawMin) && rawMin > 0 ? rawMin : currentSum / beats.length) *
          (targetMinutes / currentSum)
        : targetMinutes / beats.length
    const rounded = Math.max(minPerBeat, Math.round(base / step) * step)
    return { ...b, minutes: rounded }
  })

  const roundedSum = scaled.reduce((s, b) => s + Number(b.minutes || 0), 0)
  let remainingSteps = Math.round((targetMinutes - roundedSum) / step)
  const delta = remainingSteps > 0 ? step : -step
  remainingSteps = Math.abs(remainingSteps)

  // Adjust starting from the longest beats when trimming, or evenly when adding
  const order = scaled
    .map((_, idx) => idx)
    .sort((a, b) => Number(scaled[b]!.minutes) - Number(scaled[a]!.minutes))

  let guard = 0
  while (remainingSteps > 0 && guard < scaled.length * 20) {
    const idx = order[guard % order.length]!
    const nextVal = Math.round((Number(scaled[idx]!.minutes) + delta) / step) * step
    if (nextVal >= minPerBeat) {
      scaled[idx] = { ...scaled[idx]!, minutes: nextVal }
      remainingSteps--
    }
    guard++
  }

  return scaled
}

/**
 * Formats a mandatory runtime lock directive for Blueprint revision prompts.
 */
export function buildRuntimeLockPromptDirective(
  lock: RuntimeLockDecision,
  currentBeatCount?: number
): string {
  if (lock.mode === 'unlocked') return ''
  const secs = Math.round(lock.targetMinutes * 60)
  const beatHint =
    currentBeatCount && currentBeatCount > 0
      ? ` (around ~${(lock.targetMinutes / currentBeatCount).toFixed(1)} min per beat across ${currentBeatCount} beats, or adjust beat count while keeping the total at ${lock.targetMinutes} minutes)`
      : ''
  if (lock.mode === 'explicit_target') {
    return `TARGET RUNTIME LOCK (MANDATORY): The creator requested a ${lock.targetMinutes}-minute (${secs} seconds) production. Your beat "minutes" values MUST sum to ${lock.targetMinutes} minutes${beatHint}.`
  }
  return `RUNTIME PRESERVATION LOCK (MANDATORY): This blueprint is locked at ${lock.targetMinutes} minutes (${secs} seconds). The creator did NOT ask to shorten or change the runtime. Your beat "minutes" values MUST sum to ${lock.targetMinutes} minutes${beatHint}. NEVER compress or regress a ${lock.targetMinutes}-minute blueprint down to a 10-minute short.`
}



