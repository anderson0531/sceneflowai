/**
 * Cross-Language & Cross-Scene Wave Scheduler for Hybrid Multilanguage Stream Builds.
 *
 * Extends `planShotWaves` semantics across `(language, sceneIndex, segmentId)` tuples:
 *  - Interleaves tasks round-robin across target languages so all languages make steady progress.
 *  - Packs independent shots across languages & scenes into parallel waves up to `concurrency`
 *    (default 4, clamped 1..8) for 4–8× wall-clock speedup over sequential clip loops.
 *  - Deduplicates stably via `taskKey = "${language}::${sceneId}::${segmentId}"` so resuming
 *    across serverless step boundaries never double-generates or skips shots.
 */

import type { VideoResolution } from '@/lib/credits/quoteGenerationCredits'

export interface MultilanguageRegenTask {
  taskKey: string
  language: string
  sceneIndex: number
  sceneId: string
  sceneNumber: number
  segmentId: string
  beatId?: string
  shotNumber: number
  targetResolution: VideoResolution
  durationSeconds: number
  signageTextOverride?: string
}

export function buildMultilanguageTaskKey(
  language: string,
  sceneId: string,
  segmentId: string
): string {
  return `${language}::${sceneId}::${segmentId}`
}

export interface PlanMultilanguageWavesOptions {
  concurrency: number
  processedTaskKeys?: ReadonlySet<string>
}

export interface MultilanguageWavePlan {
  waves: MultilanguageRegenTask[][]
  orderedTasks: MultilanguageRegenTask[]
  totalPending: number
  skippedProcessed: number
}

/**
 * Interleave tasks round-robin across languages (preserving scene & shot order within each language)
 * and partition them into bounded concurrent waves.
 */
export function planMultilanguageRegenWaves(
  tasks: readonly MultilanguageRegenTask[],
  options: PlanMultilanguageWavesOptions
): MultilanguageWavePlan {
  const maxWaveSize = Math.max(1, Math.min(8, Math.floor(options.concurrency || 4)))
  const processed = options.processedTaskKeys
  const seenKeys = new Set<string>()
  let skippedProcessed = 0

  const byLanguage = new Map<string, MultilanguageRegenTask[]>()
  for (const task of tasks) {
    if (!task?.taskKey || seenKeys.has(task.taskKey)) continue
    seenKeys.add(task.taskKey)
    if (processed?.has(task.taskKey)) {
      skippedProcessed += 1
      continue
    }
    const list = byLanguage.get(task.language) ?? []
    list.push(task)
    byLanguage.set(task.language, list)
  }

  for (const list of byLanguage.values()) {
    list.sort((a, b) =>
      a.sceneIndex !== b.sceneIndex ? a.sceneIndex - b.sceneIndex : a.shotNumber - b.shotNumber
    )
  }

  // Round-robin interleave across languages so waves stay balanced across locales
  const queues = Array.from(byLanguage.values())
  const orderedTasks: MultilanguageRegenTask[] = []
  let remaining = true
  let cursor = 0
  while (remaining) {
    remaining = false
    for (const q of queues) {
      if (cursor < q.length) {
        orderedTasks.push(q[cursor]!)
        remaining = true
      }
    }
    cursor += 1
  }

  const waves: MultilanguageRegenTask[][] = []
  for (let i = 0; i < orderedTasks.length; i += maxWaveSize) {
    waves.push(orderedTasks.slice(i, i + maxWaveSize))
  }

  return {
    waves,
    orderedTasks,
    totalPending: orderedTasks.length,
    skippedProcessed,
  }
}
