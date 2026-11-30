import { getOptionalDemoMediaUrl } from './demoMediaUrls'
import {
  COMPASS_DIRECTIONS,
  type CompassDirection,
  type PropertyPerspectiveVariant,
  type PropertyRoom,
  type PropertyRoomOverviewClip,
} from './types'

/**
 * Target overview duration window per space: 30s to 60s across 3 to 10 room-panning clips.
 * Live media (`agentVideoRef.duration` / `guideAudioRef.duration`) overrides the default
 * dynamically once metadata loads so multi-clip panning stays locked 1:1 with narration.
 */
export const OVERVIEW_MIN_DURATION_SEC = 30
export const OVERVIEW_MAX_DURATION_SEC = 60
export const OVERVIEW_DEFAULT_DURATION_SEC = 45
export const OVERVIEW_MIN_CLIPS_PER_SPACE = 3
export const OVERVIEW_MAX_CLIPS_PER_SPACE = 10
/** Never strobe through clips faster than 5s/clip (e.g., during shorter 16s Agent Sync videos). */
export const OVERVIEW_MIN_CLIP_DURATION_SEC = 5

/**
 * Cinema slow-motion playbackRate bounds for muted stage motion clips so each clip
 * stretches smoothly down to 70% speed (`0.7x`) to match audio timing without looking choppy.
 * If audio extends longer than the clip at 70% speed, the video holds cleanly on its final frame
 * and NEVER loops back to 0:00.
 */
export const STAGE_VIDEO_MIN_PLAYBACK_RATE = 0.7
export const STAGE_VIDEO_MAX_PLAYBACK_RATE = 1.25

export function computeStageVideoPlaybackRate(args: {
  videoDurationSec: number
  targetDurationSec: number
}): number {
  const { videoDurationSec, targetDurationSec } = args
  if (
    !Number.isFinite(videoDurationSec) ||
    videoDurationSec <= 0.5 ||
    !Number.isFinite(targetDurationSec) ||
    targetDurationSec <= 0.5
  ) {
    return 1
  }
  const rawRate = videoDurationSec / targetDurationSec
  const clamped = Math.min(
    STAGE_VIDEO_MAX_PLAYBACK_RATE,
    Math.max(STAGE_VIDEO_MIN_PLAYBACK_RATE, rawRate)
  )
  return Number(clamped.toFixed(3))
}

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

/**
 * Builds a 3-to-10 clip room-panning playlist for a space's 30s-60s guided overview.
 *
 * Uses `room.overviewClips` when explicitly authored; otherwise weaves the room's
 * N -> E -> S -> W perspectives with any pre-rendered 90° gimbal transition pans
 * (`transitionToNextVideoUrl`) and distinct architectural showcase clips so every
 * space pans fluidly across 4 to 10 clips over its 30s-60s detailed narration.
 */
export function getRoomOverviewClips(
  room: PropertyRoom | undefined
): PropertyRoomOverviewClip[] {
  if (!room) return []

  if (room.overviewClips && room.overviewClips.length >= OVERVIEW_MIN_CLIPS_PER_SPACE) {
    return room.overviewClips.slice(0, OVERVIEW_MAX_CLIPS_PER_SPACE)
  }

  // Automatically pick up pre-rendered multi-clip overview pans (`clip-{space}-overview-01-n.mp4` .. `10`)
  // registered in `DEMO_MEDIA_URLS` via `npm run tour:content` or `npm run tour:publish-local`.
  // Checks the canonical cyclic direction first, then any N/E/S/W direction for that slot
  // (e.g. `clip-schools-overview-06-w.mp4`).
  const inferredRoomSlug = room.id.replace(/^room-/, '').replace(/-demo$/, '')
  const cdnPanClips: PropertyRoomOverviewClip[] = []
  const dirsCycle: CompassDirection[] = ['N', 'E', 'S', 'W']
  for (let idx = 0; idx < OVERVIEW_MAX_CLIPS_PER_SPACE; idx++) {
    const slot = String(idx + 1).padStart(2, '0')
    const preferredDir = dirsCycle[idx % dirsCycle.length]
    const candidateDirs: CompassDirection[] = [
      preferredDir,
      ...dirsCycle.filter((d) => d !== preferredDir),
    ]
    let matchedDir: CompassDirection | null = null
    let cdnUrl: string | null = null
    for (const d of candidateDirs) {
      const filename = `clip-${inferredRoomSlug}-overview-${slot}-${d.toLowerCase()}.mp4`
      const url = getOptionalDemoMediaUrl(filename)
      if (url) {
        matchedDir = d
        cdnUrl = url
        break
      }
    }
    if (!cdnUrl || !matchedDir) continue
    const persp = room.perspectives?.[matchedDir]
    const poster = persp?.variants?.[0]?.imageUrl || persp?.originalImageUrl || ''
    cdnPanClips.push({
      id: `${room.id}-cdn-overview-${idx + 1}`,
      label: persp?.label || `${room.name} (${matchedDir})`,
      direction: matchedDir,
      imageUrl: poster,
      videoUrl: cdnUrl,
    })
  }
  if (cdnPanClips.length >= OVERVIEW_MIN_CLIPS_PER_SPACE) {
    return cdnPanClips
  }

  const dirs = getRoomOverviewDirections(room)
  const clips: PropertyRoomOverviewClip[] = []
  const seenVideoUrls = new Set<string>()
  const primaryMotionVideoUrls = new Set<string>()
  for (const d of dirs) {
    const mv = room.perspectives?.[d]?.variants?.[0]?.motionVideoUrl
    if (mv) primaryMotionVideoUrls.add(mv)
  }

  for (let i = 0; i < dirs.length; i++) {
    const dir = dirs[i]
    const persp = room.perspectives?.[dir]
    if (!persp) continue
    const primaryVariant = persp.variants?.[0]
    const imageUrl = primaryVariant?.imageUrl || persp.originalImageUrl
    if (!imageUrl) continue

    const primaryVideo = primaryVariant?.motionVideoUrl || null
    const hasOwnMotion = Boolean(primaryVideo && !seenVideoUrls.has(primaryVideo))
    const hasTransitionPan = Boolean(
      persp.transitionToNextVideoUrl &&
        !seenVideoUrls.has(persp.transitionToNextVideoUrl) &&
        !primaryMotionVideoUrls.has(persp.transitionToNextVideoUrl)
    )

    // Avoid flashing a static STILL right before a real 90° gimbal pan clip (e.g. Great Room E/S/W)
    if (hasOwnMotion || !hasTransitionPan) {
      if (primaryVideo) seenVideoUrls.add(primaryVideo)
      clips.push({
        id: `${room.id}-clip-${dir.toLowerCase()}`,
        label: persp.label || `${room.name} (${dir})`,
        direction: dir,
        imageUrl,
        videoUrl: hasOwnMotion ? primaryVideo : null,
      })
    }

    // Interleave pre-rendered 90° gimbal pan clip when distinct from wall hero videos
    if (hasTransitionPan && persp.transitionToNextVideoUrl && clips.length < OVERVIEW_MAX_CLIPS_PER_SPACE) {
      const nextDir = dirs[(i + 1) % dirs.length]
      seenVideoUrls.add(persp.transitionToNextVideoUrl)
      clips.push({
        id: `${room.id}-pan-${dir.toLowerCase()}-to-${nextDir.toLowerCase()}`,
        label: `Pan ${dir} → ${nextDir}`,
        direction: nextDir,
        imageUrl,
        videoUrl: persp.transitionToNextVideoUrl,
      })
    }
  }

  // If the room has 5 motion clips (e.g. Great Room N + 4 gimbal pans), include its matching
  // architectural addition spotlight (never off-script party events or alternate styles) to reach 6.
  const anchorPersp = room.perspectives?.[room.anchorDirection ?? 'N']
  const anchorStyle = anchorPersp?.variants?.[0]?.style
  for (const variant of anchorPersp?.variants?.slice(1) || []) {
    if (clips.length >= 6) break
    if (!variant.imageUrl || !variant.motionVideoUrl) continue
    if (seenVideoUrls.has(variant.motionVideoUrl)) continue
    if ((variant.event ?? 'none') !== 'none') continue
    if (anchorStyle && variant.style !== anchorStyle) continue
    if (variant.addition && variant.addition !== 'wine_cellar_bar') continue
    seenVideoUrls.add(variant.motionVideoUrl)

    clips.push({
      id: `${room.id}-feature-${variant.id}`,
      label: variant.promptSummary || `${room.name} Feature`,
      direction: room.anchorDirection ?? 'N',
      imageUrl: variant.imageUrl,
      videoUrl: variant.motionVideoUrl,
    })
  }

  return clips.slice(0, OVERVIEW_MAX_CLIPS_PER_SPACE)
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
 * a space's overview window (`durationSec`, defaulting to 45s).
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

export interface OverviewClipState {
  safeDurationSec: number
  segmentDurationSec: number
  progress: number
  clipIndex: number
  totalClips: number
  activeClip: PropertyRoomOverviewClip | null
  direction: CompassDirection
  shouldAdvanceSpace: boolean
}

/**
 * Computes which clip in a room's 3-to-10 clip panning sequence should be active
 * at `elapsedSec` across a 30s-60s overview track (or live audio/video duration).
 */
export function computeOverviewClipState(args: {
  elapsedSec: number
  durationSec?: number | null
  clips: PropertyRoomOverviewClip[]
  fallbackDirection?: CompassDirection
}): OverviewClipState {
  const safeDurationSec =
    typeof args.durationSec === 'number' && Number.isFinite(args.durationSec) && args.durationSec >= 4
      ? args.durationSec
      : OVERVIEW_DEFAULT_DURATION_SEC
  const safeElapsed = Math.max(0, Number.isFinite(args.elapsedSec) ? args.elapsedSec : 0)
  const rawTotal = Math.max(1, args.clips.length)
  // Cap active clip count so short tracks (e.g. 16s Agent Sync) never strobe faster than 5s/clip
  const maxForDuration = Math.max(1, Math.floor(safeDurationSec / OVERVIEW_MIN_CLIP_DURATION_SEC))
  const totalClips = Math.min(rawTotal, maxForDuration)
  const segmentDurationSec = safeDurationSec / totalClips
  const progress = Math.min(1, safeElapsed / safeDurationSec)
  const shouldAdvanceSpace = safeElapsed >= safeDurationSec
  const clipIndex = Math.min(totalClips - 1, Math.max(0, Math.floor(safeElapsed / segmentDurationSec)))
  const activeClip = args.clips[clipIndex] ?? null

  return {
    safeDurationSec,
    segmentDurationSec,
    progress,
    clipIndex,
    totalClips,
    activeClip,
    direction: activeClip?.direction ?? args.fallbackDirection ?? 'N',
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

/**
 * Finds the best `(room, direction)` that actually contains a visual/video variant matching
 * `predicate`, prioritizing:
 *   1. Current room + current direction (stay put if already here)
 *   2. Current room + anchor direction, then remaining 360° angles
 *   3. Any other room in tour order (checking its anchor direction first)
 *
 * Guarantees that selecting a Live Event, Addition, Redesign Style, or Lighting preset from the
 * Tour Menu ALWAYS displays a real matching visual/video instead of silently falling back to an
 * unrelated room clip.
 */
export function findBestVariantLocation(args: {
  rooms: PropertyRoom[]
  currentRoomId: string | undefined
  currentDirection: CompassDirection
  predicate: (variant: PropertyPerspectiveVariant) => boolean
}): { room: PropertyRoom; direction: CompassDirection } | null {
  const { rooms, currentRoomId, currentDirection, predicate } = args
  if (!rooms.length) return null

  const currentRoom = rooms.find((r) => r.id === currentRoomId)

  const orderedDirsFor = (room: PropertyRoom, preferDir?: CompassDirection): CompassDirection[] => {
    const anchor = room.anchorDirection ?? 'N'
    const base: CompassDirection[] = []
    if (preferDir) base.push(preferDir)
    if (!base.includes(anchor)) base.push(anchor)
    for (const d of COMPASS_DIRECTIONS) {
      if (!base.includes(d)) base.push(d)
    }
    return base
  }

  // 1 & 2: Prefer current room (current direction first, then anchor, then other angles)
  if (currentRoom) {
    for (const dir of orderedDirsFor(currentRoom, currentDirection)) {
      const variants = currentRoom.perspectives?.[dir]?.variants ?? []
      if (variants.some(predicate)) {
        return { room: currentRoom, direction: dir }
      }
    }
  }

  // 3: Search remaining rooms in tour order (anchor direction first)
  for (const room of rooms) {
    if (room.id === currentRoom?.id) continue
    for (const dir of orderedDirsFor(room)) {
      const variants = room.perspectives?.[dir]?.variants ?? []
      if (variants.some(predicate)) {
        return { room, direction: dir }
      }
    }
  }

  return null
}
