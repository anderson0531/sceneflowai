import type { AgentRunItem, AgentRunPhase } from '@/components/vision/AgentRunDock'

export type SceneDirectorProgressDepth = 'light' | 'moderate' | 'deep'

export interface SceneDirectorProgressInput {
  sceneNumber: number
  currentBeatCount: number
  targetBeatCount?: number | null
  revisionDepth: SceneDirectorProgressDepth
  consolidateFor15s: boolean
  preserveBeatDirection: boolean
  elapsedMs: number
}

export interface SceneDirectorProgressSnapshot {
  progressPct: number
  subtitle: string
  meta: string
  phases: AgentRunPhase[]
  items: AgentRunItem[]
}

/** Stable AgentRunStore ID per scene so repeat runs replace cleanly without stacking duplicates. */
export function sceneDirectorDockRunId(sceneIndex: number): string {
  return `scene-director-scene-${sceneIndex}`
}

/** Formats elapsed milliseconds as `m:ss` (e.g. `0:08`, `1:42`). */
export function formatElapsedClock(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

/**
 * Estimates expected completion time (ms) from beat count and revision complexity so the
 * progress bar moves smoothly without racing to 95% in the first 10 seconds.
 */
export function estimateSceneDirectorDurationMs(params: {
  currentBeatCount: number
  revisionDepth: SceneDirectorProgressDepth
  consolidateFor15s: boolean
  preserveBeatDirection: boolean
}): number {
  const beats = Math.max(1, params.currentBeatCount || 8)
  const baseMs =
    params.revisionDepth === 'light'
      ? 18_000
      : params.revisionDepth === 'deep'
        ? 45_000
        : 32_000
  const perBeatMs = params.preserveBeatDirection ? 900 : 2_200
  const consolidationBonus = params.consolidateFor15s ? 8_000 : 0
  return Math.min(125_000, Math.max(20_000, baseMs + beats * perBeatMs + consolidationBonus))
}

function describeModeShort(params: {
  revisionDepth: SceneDirectorProgressDepth
  consolidateFor15s: boolean
}): string {
  if (params.consolidateFor15s) return '15s Consolidation'
  if (params.revisionDepth === 'light') return 'Polish'
  if (params.revisionDepth === 'deep') return 'Restructure'
  return 'Rewrite'
}

/**
 * Computes live phases, milestone items, smooth asymptotic progress percentage,
 * subtitle, and meta text for a running Scene Director preview job.
 */
export function computeSceneDirectorProgress(
  input: SceneDirectorProgressInput
): SceneDirectorProgressSnapshot {
  const {
    currentBeatCount,
    targetBeatCount,
    revisionDepth,
    consolidateFor15s,
    preserveBeatDirection,
    elapsedMs,
  } = input

  const estimatedMs = estimateSceneDirectorDurationMs({
    currentBeatCount,
    revisionDepth,
    consolidateFor15s,
    preserveBeatDirection,
  })

  // Smooth asymptotic progression: starts at 8%, climbs steadily through ~88% around
  // estimatedMs, and creeps slowly toward 95% if Vertex takes extra time or fails over.
  const ratio = Math.max(0, elapsedMs) / estimatedMs
  const progressPct = Math.min(95, Math.max(8, Math.round(8 + 87 * (1 - Math.exp(-1.85 * ratio)))))

  // Determine active milestone stage (0..3)
  let stageIdx = 0
  if (elapsedMs >= Math.min(4_000, estimatedMs * 0.1)) stageIdx = 1
  if (elapsedMs >= estimatedMs * 0.42) stageIdx = 2
  if (elapsedMs >= estimatedMs * 0.8) stageIdx = 3

  const statusFor = (idx: number): AgentRunItem['status'] => {
    if (stageIdx > idx) return 'done'
    if (stageIdx === idx) return 'running'
    return 'pending'
  }

  const targetNote =
    consolidateFor15s && typeof targetBeatCount === 'number' && targetBeatCount > 0
      ? ` (${currentBeatCount} → ~${targetBeatCount} shots)`
      : ''

  const directingLabel = consolidateFor15s
    ? `Consolidate beats for 15s Omni pacing${targetNote}`
    : revisionDepth === 'deep'
      ? 'Restructure beats, pacing & dialogue'
      : revisionDepth === 'light'
        ? 'Polish dialogue & action wording'
        : 'Rewrite scene beats & story flow'

  const directionLabel = preserveBeatDirection
    ? 'Preserve existing shot beatDirection'
    : 'Author shot framing, blocking & continuity'

  const phases: AgentRunPhase[] = [
    { key: 'context', label: 'Context', status: statusFor(0) },
    { key: 'directing', label: consolidateFor15s ? 'Consolidate' : 'Directing', status: statusFor(1) },
    { key: 'direction', label: 'Direction', status: statusFor(2) },
    { key: 'preview', label: 'Preview', status: statusFor(3) },
  ]

  const items: AgentRunItem[] = [
    {
      key: 'context',
      label: 'Load scene context, cast & continuity',
      status: statusFor(0),
    },
    {
      key: 'directing',
      label: directingLabel,
      status: statusFor(1),
    },
    {
      key: 'direction',
      label: directionLabel,
      status: statusFor(2),
    },
    {
      key: 'preview',
      label: 'Validate beat timeline & build diff preview',
      status: statusFor(3),
    },
  ]

  let subtitle: string
  if (elapsedMs >= 95_000) {
    subtitle = 'Taking longer than usual — failing over to a faster model if needed…'
  } else if (stageIdx === 0) {
    subtitle = 'Loading cast, continuity & filming style…'
  } else if (stageIdx === 1) {
    subtitle = consolidateFor15s
      ? `Consolidating ${currentBeatCount} beats into cohesive 15s shots…`
      : revisionDepth === 'deep'
        ? 'Restructuring scene beats & dramatic turns…'
        : 'Directing dialogue, action & pacing changes…'
  } else if (stageIdx === 2) {
    subtitle = preserveBeatDirection
      ? 'Preserving existing shot direction & syncing beats…'
      : 'Authoring shot-by-shot camera, blocking & frozen moments…'
  } else {
    subtitle = 'Finalizing structured beats & diff preview…'
  }

  const modeShort = describeModeShort({ revisionDepth, consolidateFor15s })
  const beatCountText = currentBeatCount > 0 ? `${currentBeatCount} beats` : 'Scene'
  const meta = `${formatElapsedClock(elapsedMs)} · ${progressPct}% · ${beatCountText} · ${modeShort}`

  return {
    progressPct,
    subtitle,
    meta,
    phases,
    items,
  }
}

/** Builds settled "all done" phases + items when Scene Director preview succeeds. */
export function buildCompletedSceneDirectorToast(params: {
  input: Omit<SceneDirectorProgressInput, 'elapsedMs'>
  elapsedMs: number
  outputBeatCount: number
  changeCount: number
  continuationSceneCount: number
}): {
  subtitle: string
  meta: string
  phases: AgentRunPhase[]
  items: AgentRunItem[]
} {
  const base = computeSceneDirectorProgress({ ...params.input, elapsedMs: 999_999 })
  const phases: AgentRunPhase[] = base.phases.map((p) => ({ ...p, status: 'done' }))
  const items: AgentRunItem[] = base.items.map((item) => ({ ...item, status: 'done' }))
  const beatDelta =
    params.input.currentBeatCount > 0 && params.outputBeatCount !== params.input.currentBeatCount
      ? `${params.input.currentBeatCount} → ${params.outputBeatCount} shots`
      : `${params.outputBeatCount} shot${params.outputBeatCount === 1 ? '' : 's'}`
  const splitNote =
    params.continuationSceneCount > 0
      ? ` · +${params.continuationSceneCount} continuation scene${params.continuationSceneCount === 1 ? '' : 's'}`
      : ''
  const changeText =
    params.changeCount > 0
      ? `${params.changeCount} change${params.changeCount === 1 ? '' : 's'} ready to review`
      : 'Preview ready to review'
  return {
    subtitle: `${beatDelta} · ${changeText}${splitNote}`,
    meta: `Completed in ${formatElapsedClock(params.elapsedMs)} · 100%`,
    phases,
    items,
  }
}
