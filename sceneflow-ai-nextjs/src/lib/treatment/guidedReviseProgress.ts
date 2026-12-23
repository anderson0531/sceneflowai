import type { BlueprintFixSection } from '@/lib/types/audienceResonance'
import { MAX_BEATS } from '@/lib/treatment/blueprintRevisionTypes'

export type GuidedReviseStageKey =
  | 'queued'
  | 'planning'
  | 'reasoning'
  | 'drafting'
  | 'fallback_section'
  | 'finalizing'
  | 'completed'
  | 'failed'

export type GuidedReviseProgressTelemetry = {
  stage: GuidedReviseStageKey
  /** Concise human-readable active status line */
  detail: string
  /** Sections planned for this revision, in canonical display order */
  plannedSections: BlueprintFixSection[]
  /** Sections whose output has been completed in the stream or prior fallback passes */
  completedSections: BlueprintFixSection[]
  /** Currently streaming or active section */
  activeSection?: BlueprintFixSection | null
  /** Count of beats detected so far in streamed output */
  beatsDrafted?: number
  /** Target or baseline beat count for reference */
  targetBeats?: number
  /** Characters streamed so far in the current rewrite pass */
  charsStreamed?: number
  /** Estimated output character target for throughput-based progress & ETA */
  estimatedTotalChars?: number
  /** True when consolidated rewrite truncated and fell back to section-by-section passes */
  fallbackMode?: boolean
  /** 1-based current pass index and total passes */
  passIndex?: number
  totalPasses?: number
  /** True when a timeout/quota failover to a faster model is active */
  failoverActive?: boolean
  /** ISO timestamp when job started processing */
  startedAt: string
  /** ISO timestamp when current stage started */
  stageStartedAt: string
  /** ISO timestamp of last telemetry update */
  updatedAt: string
  /** True while model reasoning/thoughts are actively progressing */
  thinkingActive?: boolean
  /** Number of revised fields reported upon completion */
  changedFieldCount?: number
}

export const CANONICAL_SECTION_ORDER: readonly BlueprintFixSection[] = [
  'core',
  'story',
  'characters',
  'beats',
  'tone',
] as const

export const SECTION_DISPLAY_LABELS: Record<BlueprintFixSection, string> = {
  core: 'Core',
  story: 'Story',
  characters: 'Continuity',
  beats: 'Beats',
  tone: 'Tone & Style',
}

/** Sort planned sections in canonical Blueprint tab order without duplicates. */
export function orderBlueprintSections(
  sections: readonly BlueprintFixSection[]
): BlueprintFixSection[] {
  const unique = new Set<BlueprintFixSection>(sections)
  const ordered: BlueprintFixSection[] = []
  for (const s of CANONICAL_SECTION_ORDER) {
    if (unique.has(s)) ordered.push(s)
  }
  for (const s of unique) {
    if (!ordered.includes(s)) ordered.push(s)
  }
  return ordered
}

/**
 * Estimate expected output characters from the baseline blueprint size so
 * streaming throughput can compute honest progress & ETA.
 */
export function estimateGuidedReviseOutputChars(
  variant: Record<string, unknown> | null | undefined,
  plannedSections: readonly BlueprintFixSection[]
): { estimatedTotalChars: number; targetBeats: number } {
  const baselineBeats = Array.isArray(variant?.beats) ? variant.beats.length : 0
  const targetBeats = baselineBeats > 0 ? Math.min(MAX_BEATS, baselineBeats) : 8

  let chars = 600 // JSON structure + narrative_reasoning overhead
  const set = new Set<BlueprintFixSection>(plannedSections)
  if (set.has('core')) chars += 750
  if (set.has('story')) chars += 1900
  if (set.has('tone')) chars += 850
  if (set.has('characters')) {
    const charCount = Array.isArray(variant?.character_descriptions)
      ? Math.max(2, Math.min(12, variant.character_descriptions.length))
      : 4
    const locCount = Array.isArray(variant?.scene_descriptions)
      ? Math.max(1, Math.min(8, variant.scene_descriptions.length))
      : 3
    const propCount = Array.isArray(variant?.prop_descriptions)
      ? Math.min(8, variant.prop_descriptions.length)
      : 2
    chars += charCount * 380 + locCount * 240 + propCount * 180
  }
  if (set.has('beats')) {
    chars += targetBeats * 460
  }

  return {
    estimatedTotalChars: Math.max(1800, Math.min(32_000, chars)),
    targetBeats,
  }
}

const SECTION_KEY_PATTERNS: ReadonlyArray<{
  section: BlueprintFixSection | 'reasoning'
  pattern: RegExp
}> = [
  {
    section: 'core',
    pattern: /"(?:title|logline|genre|format_length|target_audience)"\s*:/,
  },
  {
    section: 'story',
    pattern: /"(?:synopsis|setting|protagonist|antagonist|act_breakdown)"\s*:/,
  },
  {
    section: 'characters',
    pattern: /"(?:character_descriptions|scene_descriptions|prop_descriptions)"\s*:/,
  },
  {
    section: 'beats',
    pattern: /"(?:beats|total_duration_seconds|estimatedDurationMinutes)"\s*:/,
  },
  {
    section: 'tone',
    pattern: /"(?:tone_description|visual_style|themes|mood_references|scriptCraft)"\s*:/,
  },
  {
    section: 'reasoning',
    pattern: /"narrative_reasoning"\s*:/,
  },
]

export type StreamInspectionResult = {
  completedSections: BlueprintFixSection[]
  activeSection: BlueprintFixSection | null
  beatsDrafted: number
  hasReasoning: boolean
}

/**
 * Inspect partial JSON text from a live Gemini stream to infer which Blueprint
 * sections have already been emitted, which section is actively streaming, and
 * how many beats have been drafted so far.
 */
export function inspectGuidedReviseJsonStream(
  partialText: string,
  plannedSections: readonly BlueprintFixSection[]
): StreamInspectionResult {
  if (!partialText || partialText.length < 4) {
    return {
      completedSections: [],
      activeSection: null,
      beatsDrafted: 0,
      hasReasoning: false,
    }
  }

  const plannedSet = new Set<BlueprintFixSection>(plannedSections)
  const hits: Array<{ section: BlueprintFixSection | 'reasoning'; index: number }> = []

  for (const { section, pattern } of SECTION_KEY_PATTERNS) {
    if (section !== 'reasoning' && plannedSet.size > 0 && !plannedSet.has(section)) {
      continue
    }
    const match = pattern.exec(partialText)
    if (match) {
      hits.push({ section, index: match.index })
    }
  }

  hits.sort((a, b) => a.index - b.index)

  const hasReasoning = hits.some((h) => h.section === 'reasoning')
  const sectionHits = hits.filter(
    (h): h is { section: BlueprintFixSection; index: number } => h.section !== 'reasoning'
  )

  let completedSections: BlueprintFixSection[] = []
  let activeSection: BlueprintFixSection | null = null

  if (sectionHits.length > 0) {
    if (hasReasoning) {
      // Once narrative_reasoning starts, every section detected before it is done.
      completedSections = sectionHits.map((h) => h.section)
      activeSection = null
    } else {
      completedSections = sectionHits.slice(0, -1).map((h) => h.section)
      activeSection = sectionHits[sectionHits.length - 1].section
    }
  }

  // Count beats drafted inside `"beats": [ ... ]`
  let beatsDrafted = 0
  const beatsMatch = /"beats"\s*:\s*\[/.exec(partialText)
  if (beatsMatch) {
    const afterBeatsStart = partialText.slice(beatsMatch.index + beatsMatch[0].length)
    // Stop scanning if another top-level section key started after beats
    let beatsSlice = afterBeatsStart
    const nextTopKey = /\]\s*,\s*"(?:tone_description|visual_style|themes|mood_references|narrative_reasoning|character_descriptions|scene_descriptions|prop_descriptions|synopsis|title|logline)"\s*:/.exec(
      afterBeatsStart
    )
    if (nextTopKey) {
      beatsSlice = afterBeatsStart.slice(0, nextTopKey.index)
    }
    const titleMatches = beatsSlice.match(/"title"\s*:/g)
    if (titleMatches) {
      beatsDrafted = Math.min(MAX_BEATS, titleMatches.length)
    }
  }

  return {
    completedSections,
    activeSection,
    beatsDrafted,
    hasReasoning,
  }
}

/**
 * Compute an honest, monotonic progress percentage (0..100) from actual
 * phase & streaming telemetry — never jumping to 50% before work starts and
 * never jumping backwards on fallback.
 */
export function computeGuidedReviseProgressPct(
  telemetry: GuidedReviseProgressTelemetry,
  previousProgress = 0,
  nowMs = Date.now()
): number {
  let raw = 0

  switch (telemetry.stage) {
    case 'queued':
      raw = 3
      break
    case 'planning':
      raw = 8
      break
    case 'reasoning': {
      const stageStart = new Date(telemetry.stageStartedAt).getTime()
      const elapsedSec = Number.isFinite(stageStart)
        ? Math.max(0, (nowMs - stageStart) / 1000)
        : 0
      // Smooth asymptotic ramp 10% -> 26% while Gemini thinks (typical 10-30s)
      raw = Math.round(10 + 16 * (1 - Math.exp(-elapsedSec / 20)))
      break
    }
    case 'drafting': {
      const estChars = Math.max(1200, telemetry.estimatedTotalChars ?? 8000)
      const chars = Math.max(0, telemetry.charsStreamed ?? 0)
      const charRatio = Math.min(0.97, chars / estChars)
      const totalSections = Math.max(1, telemetry.plannedSections.length)
      const sectionRatio = Math.min(
        1,
        (telemetry.completedSections.length + (telemetry.activeSection ? 0.35 : 0)) / totalSections
      )
      const blended = charRatio * 0.65 + sectionRatio * 0.35
      raw = Math.round(28 + blended * 61) // 28% -> 89%
      break
    }
    case 'fallback_section': {
      const total = Math.max(1, telemetry.totalPasses ?? telemetry.plannedSections.length ?? 1)
      const idx = Math.max(1, Math.min(total, telemetry.passIndex ?? 1))
      const passStart = 30 + ((idx - 1) / total) * 58
      const passSpan = 58 / total
      const estPassChars = Math.max(
        600,
        (telemetry.estimatedTotalChars ?? 6000) / total
      )
      const chars = Math.max(0, telemetry.charsStreamed ?? 0)
      const intra = chars > 0 ? Math.min(0.92, chars / estPassChars) : 0.15
      raw = Math.round(passStart + intra * passSpan)
      break
    }
    case 'finalizing':
      raw = 94
      break
    case 'completed':
      return 100
    case 'failed':
      return Math.min(99, Math.max(previousProgress, 10))
  }

  return Math.min(99, Math.max(previousProgress, raw))
}

/** Build a descriptive human-readable activity label from telemetry. */
export function describeGuidedReviseActivity(
  telemetry: GuidedReviseProgressTelemetry
): string {
  switch (telemetry.stage) {
    case 'queued':
      return 'Queued — starting Blueprint Director…'
    case 'planning':
      return 'Planning cross-section revision scope…'
    case 'reasoning': {
      const count = telemetry.plannedSections.length || 5
      return telemetry.failoverActive
        ? `Switching to faster lane — balancing ${count} sections…`
        : `Analyzing story impact across ${count} sections…`
    }
    case 'drafting': {
      if (telemetry.activeSection === 'beats') {
        const drafted = telemetry.beatsDrafted ?? 0
        const target = telemetry.targetBeats ?? 0
        if (drafted > 0 && target > 0) {
          return `Drafting Story Beats (${drafted}/${target})…`
        }
        if (drafted > 0) {
          return `Drafting Story Beats (${drafted} written)…`
        }
        return 'Drafting Story Beats…'
      }
      if (telemetry.activeSection) {
        return `Drafting ${SECTION_DISPLAY_LABELS[telemetry.activeSection]}…`
      }
      if (telemetry.completedSections.length >= telemetry.plannedSections.length && telemetry.plannedSections.length > 0) {
        return 'Writing Director reasoning notes…'
      }
      return 'Drafting revised blueprint…'
    }
    case 'fallback_section': {
      const label = telemetry.activeSection
        ? SECTION_DISPLAY_LABELS[telemetry.activeSection]
        : 'section'
      const passInfo =
        telemetry.passIndex && telemetry.totalPasses
          ? ` (${telemetry.passIndex}/${telemetry.totalPasses})`
          : ''
      return `Section pass${passInfo}: Revising ${label}…`
    }
    case 'finalizing':
      return 'Reconciling continuity, runtime lock & diff…'
    case 'completed': {
      const count = telemetry.changedFieldCount
      return typeof count === 'number' && count > 0
        ? `Balanced revision ready — ${count} field${count === 1 ? '' : 's'} updated`
        : 'Balanced revision ready to review'
    }
    case 'failed':
      return telemetry.detail || 'Blueprint revision failed'
  }
}

export function formatDurationCompact(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export type GuidedReviseTimingView = {
  elapsedSec: number
  elapsedLabel: string
  etaLabel: string
  throughputLabel: string | null
}

/**
 * Compute honest live elapsed time, realistic ETA (measured from real streaming
 * rate when available), and throughput summary for the progress UI.
 */
export function formatGuidedReviseTiming(
  telemetry: GuidedReviseProgressTelemetry | null,
  fallbackCreatedAt?: string | null,
  nowMs = Date.now()
): GuidedReviseTimingView {
  const startIso = telemetry?.startedAt || fallbackCreatedAt || null
  const startMs = startIso ? new Date(startIso).getTime() : NaN
  const elapsedSec = Number.isFinite(startMs) ? Math.max(0, (nowMs - startMs) / 1000) : 0
  const elapsedLabel = `${formatDurationCompact(elapsedSec)} elapsed`

  if (!telemetry) {
    return {
      elapsedSec,
      elapsedLabel,
      etaLabel: elapsedSec < 5 ? 'Starting…' : 'Typically 25–55s',
      throughputLabel: null,
    }
  }

  const stageStartMs = new Date(telemetry.stageStartedAt).getTime()
  const stageElapsedSec = Number.isFinite(stageStartMs)
    ? Math.max(0, (nowMs - stageStartMs) / 1000)
    : elapsedSec

  const chars = telemetry.charsStreamed ?? 0
  const estChars = telemetry.estimatedTotalChars ?? 0
  const throughputLabel =
    chars >= 200
      ? `${(chars / 1000).toFixed(1)}k chars drafted`
      : null

  switch (telemetry.stage) {
    case 'queued':
      return { elapsedSec, elapsedLabel, etaLabel: 'Starting worker…', throughputLabel: null }
    case 'planning':
      return { elapsedSec, elapsedLabel, etaLabel: 'Preparing rewrite…', throughputLabel: null }
    case 'reasoning': {
      if (telemetry.failoverActive) {
        return {
          elapsedSec,
          elapsedLabel,
          etaLabel: 'Failover active — retrying faster model',
          throughputLabel: null,
        }
      }
      if (stageElapsedSec < 25) {
        return {
          elapsedSec,
          elapsedLabel,
          etaLabel: 'Est. ~20–45s total',
          throughputLabel: null,
        }
      }
      if (stageElapsedSec < 60) {
        return {
          elapsedSec,
          elapsedLabel,
          etaLabel: 'Deep reasoning in progress…',
          throughputLabel: null,
        }
      }
      return {
        elapsedSec,
        elapsedLabel,
        etaLabel: 'Large blueprint — failover guard active',
        throughputLabel: null,
      }
    }
    case 'drafting': {
      if (chars >= 400 && estChars > 0 && stageElapsedSec >= 2) {
        if (chars >= estChars * 0.92) {
          return {
            elapsedSec,
            elapsedLabel,
            etaLabel: 'Finishing final fields…',
            throughputLabel,
          }
        }
        const rate = chars / stageElapsedSec
        const remainingChars = Math.max(0, estChars - chars)
        const remainingSec = Math.max(3, Math.min(120, Math.round(remainingChars / rate) + 3))
        return {
          elapsedSec,
          elapsedLabel,
          etaLabel: `~${remainingSec}s remaining`,
          throughputLabel,
        }
      }
      return {
        elapsedSec,
        elapsedLabel,
        etaLabel: 'Streaming revised sections…',
        throughputLabel,
      }
    }
    case 'fallback_section': {
      const idx = telemetry.passIndex ?? 1
      const total = telemetry.totalPasses ?? Math.max(1, telemetry.plannedSections.length)
      const remainingPasses = Math.max(0, total - idx)
      const secPerPass = idx > 1 ? Math.max(8, Math.round(elapsedSec / idx)) : 14
      const etaSec = Math.max(5, Math.round(remainingPasses * secPerPass + secPerPass * 0.5))
      return {
        elapsedSec,
        elapsedLabel,
        etaLabel: `~${etaSec}s remaining (pass ${idx}/${total})`,
        throughputLabel,
      }
    }
    case 'finalizing':
      return {
        elapsedSec,
        elapsedLabel,
        etaLabel: 'Almost done (~2s)',
        throughputLabel,
      }
    case 'completed':
      return {
        elapsedSec,
        elapsedLabel: `Completed in ${formatDurationCompact(elapsedSec)}`,
        etaLabel: 'Ready to review',
        throughputLabel,
      }
    case 'failed':
      return {
        elapsedSec,
        elapsedLabel,
        etaLabel: 'Stopped',
        throughputLabel,
      }
  }
}

/** Extract telemetry from a BackgroundJob payload (from either worker or Inngest). */
export function readGuidedReviseTelemetry(
  payload: Record<string, unknown> | null | undefined
): GuidedReviseProgressTelemetry | null {
  if (!payload || typeof payload !== 'object') return null
  const worker = payload._worker as Record<string, unknown> | undefined
  const fromWorker = worker?.telemetry
  if (fromWorker && typeof fromWorker === 'object' && 'stage' in fromWorker) {
    return fromWorker as GuidedReviseProgressTelemetry
  }
  const topLevel = payload._telemetry
  if (topLevel && typeof topLevel === 'object' && 'stage' in topLevel) {
    return topLevel as GuidedReviseProgressTelemetry
  }
  return null
}

/** Pick the fresher of two telemetry snapshots (e.g. step response vs DB poll). */
export function selectLatestGuidedReviseTelemetry(
  a: GuidedReviseProgressTelemetry | null | undefined,
  b: GuidedReviseProgressTelemetry | null | undefined
): GuidedReviseProgressTelemetry | null {
  if (!a) return b ?? null
  if (!b) return a
  const ta = new Date(a.updatedAt).getTime()
  const tb = new Date(b.updatedAt).getTime()
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
    return tb > ta ? b : a
  }
  const ca = a.charsStreamed ?? 0
  const cb = b.charsStreamed ?? 0
  return cb >= ca ? b : a
}
