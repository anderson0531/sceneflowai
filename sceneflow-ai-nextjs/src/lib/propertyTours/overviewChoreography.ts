import {
  COMPASS_DIRECTIONS,
  type CompassDirection,
  type PropertyRoom,
} from './types'

/**
 * Default duration (in seconds) of each space's guided overview video/narration.
 * Live media (`agentVideoRef.duration` / `guideAudioRef.duration`) overrides this
 * dynamically once metadata loads so panning stays locked 1:1 with playback.
 */
export const OVERVIEW_DEFAULT_DURATION_SEC = 20

/**
 * Returns the clockwise cardinal sequence for a space starting at its anchor
 * direction (e.g. N -> E -> S -> W), preferring walls that have visual assets.
 */
export function getRoomOverviewDirections(room: PropertyRoom | undefined): CompassDirection[] {
  const anchor: CompassDirection = room?.anchorDirection ?? 'N'
  const startIdx = COMPASS_DIRECTIONS.indexOf(anchor)
  const ordered: CompassDirection[] = Array.from({ length: COMPASS_DIRECTIONS.length }, (_, i) =>
    COMPASS_DIRECTIONS[(startIdx + i) % COMPASS_DIRECTIONS.length]
  )
  if (!room) return ordered

  const populated = ordered.filter((dir) => {
    const persp = room.perspectives?.[dir]
    return Boolean(persp?.originalImageUrl || persp?.variants?.length)
  })
  return populated.length > 0 ? populated : ordered
}

export interface OverviewPanState {
  safeDurationSec: number
  segmentDurationSec: number
  progress: number
  stepIndex: number
  direction: CompassDirection
  shouldAdvanceSpace: boolean
}

/**
 * Computes which cardinal perspective should be active at `elapsedSec` within
 * a space's overview window (`durationSec`, defaulting to 20s).
 *
 * For a 20s overview across 4 walls (N, E, S, W):
 * - 0.0s .. 4.99s -> N (step 0)
 * - 5.0s .. 9.99s -> E (step 1)
 * - 10.0s .. 14.99s -> S (step 2)
 * - 15.0s .. 19.99s -> W (step 3)
 * - >= 20.0s -> shouldAdvanceSpace = true (advance to next space)
 */
export function computeOverviewPanState(args: {
  elapsedSec: number
  durationSec?: number | null
  directions: CompassDirection[]
}): OverviewPanState {
  const dirs: CompassDirection[] =
    args.directions.length > 0 ? args.directions : [...COMPASS_DIRECTIONS]
  const safeDurationSec =
    typeof args.durationSec === 'number' && Number.isFinite(args.durationSec) && args.durationSec >= 4
      ? args.durationSec
      : OVERVIEW_DEFAULT_DURATION_SEC
  const safeElapsed = Math.max(0, Number.isFinite(args.elapsedSec) ? args.elapsedSec : 0)
  const segmentDurationSec = safeDurationSec / dirs.length
  const progress = Math.min(1, safeElapsed / safeDurationSec)
  const shouldAdvanceSpace = safeElapsed >= safeDurationSec
  const rawStep = Math.floor(safeElapsed / segmentDurationSec)
  const stepIndex = Math.min(dirs.length - 1, Math.max(0, rawStep))

  return {
    safeDurationSec,
    segmentDurationSec,
    progress,
    stepIndex,
    direction: dirs[stepIndex],
    shouldAdvanceSpace,
  }
}

/**
 * Returns the next space in sorted tour order, wrapping seamlessly to the first space.
 */
export function getNextOverviewSpace(
  rooms: PropertyRoom[],
  currentRoomId: string | undefined
): PropertyRoom | null {
  if (!rooms.length) return null
  if (rooms.length === 1) return rooms[0]
  const curIdx = rooms.findIndex((r) => r.id === currentRoomId)
  const nextIdx = curIdx >= 0 ? (curIdx + 1) % rooms.length : 0
  return rooms[nextIdx] ?? rooms[0]
}
