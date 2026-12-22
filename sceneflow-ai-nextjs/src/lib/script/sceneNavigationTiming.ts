/**
 * Scene-navigator timing. Each active beat is one 15-second Omni 1.2 Flash clip
 * (240 active beats = 60:00 exact clock, matching AVG_BEAT_SECONDS = 15).
 * Legacy 8s/10s scenes may specify `navigationSecondsPerBeat` on the scene record.
 */

import { getSceneBeats, isBeatExcluded } from '@/lib/script/beatMigration'

export const NAVIGATION_SECONDS_PER_BEAT = 15

export interface SceneNavigationMark {
  index: number
  beatCount: number
  durationSeconds: number
  startSeconds: number
  endSeconds: number
  isPromo?: boolean
}

function isPromoSceneRecord(scene: Record<string, unknown> | null | undefined): boolean {
  if (!scene || typeof scene !== 'object') return false
  if (
    scene.cinematicType === 'promo' ||
    scene.isPromoScene === true ||
    Array.isArray(scene.promoBeatPlan)
  ) {
    return true
  }
  const heading = String(scene.heading || '').toUpperCase()
  return (
    heading.includes('PROMO TRAILER') ||
    heading.startsWith('PROMO:') ||
    heading.startsWith('PROMO —')
  )
}

export function countActiveNavigationBeats(
  scene: Record<string, unknown> | null | undefined
): number {
  return getSceneBeats(scene).filter((beat) => !isBeatExcluded(beat)).length
}

export function sceneNavigationDurationSeconds(
  scene: Record<string, unknown> | null | undefined
): number {
  const activeBeats = getSceneBeats(scene).filter((beat) => !isBeatExcluded(beat))
  if (isPromoSceneRecord(scene)) {
    const plan = Array.isArray(scene?.promoBeatPlan)
      ? (scene.promoBeatPlan as Array<{ durationSec?: number; startSec?: number; endSec?: number; included?: boolean }>)
      : []
    const planSum = plan
      .filter((row) => row && row.included !== false)
      .reduce((sum, row) => {
        const d =
          typeof row.durationSec === 'number' && row.durationSec > 0
            ? row.durationSec
            : typeof row.endSec === 'number' && typeof row.startSec === 'number'
              ? row.endSec - row.startSec
              : 0
        return sum + (d > 0 ? d : 5)
      }, 0)
    if (planSum > 0) return Math.round(planSum)
    const beatSum = activeBeats.reduce((sum, b) => {
      const d = typeof b.durationSeconds === 'number' && b.durationSeconds > 0 ? b.durationSeconds : 5
      return sum + d
    }, 0)
    if (beatSum > 0) return Math.round(beatSum)
    const declared = typeof scene?.duration === 'number' && scene.duration > 0 ? scene.duration : 0
    return Math.round(declared)
  }
  const legacyPerBeat =
    typeof scene?.navigationSecondsPerBeat === 'number' &&
    Number.isFinite(scene.navigationSecondsPerBeat) &&
    scene.navigationSecondsPerBeat > 0
      ? scene.navigationSecondsPerBeat
      : NAVIGATION_SECONDS_PER_BEAT
  return activeBeats.length * legacyPerBeat
}

/** Clock label `m:ss` with floored seconds. */
export function formatNavigationClock(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function buildSceneNavigationTimeline(
  scenes: Array<Record<string, unknown> | null | undefined>
): { marks: SceneNavigationMark[]; totalSeconds: number } {
  let cursor = 0
  const marks = scenes.map((scene, index) => {
    const beatCount = countActiveNavigationBeats(scene)
    const isPromo = isPromoSceneRecord(scene)
    const durationSeconds = sceneNavigationDurationSeconds(scene)
    const startSeconds = cursor
    const endSeconds = cursor + durationSeconds
    cursor = endSeconds
    return {
      index,
      beatCount,
      durationSeconds,
      startSeconds,
      endSeconds,
      ...(isPromo ? { isPromo: true } : {}),
    }
  })
  return { marks, totalSeconds: cursor }
}
