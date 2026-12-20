/**
 * Pure 360° Equirectangular Camera Projection & Keyframe Choreography Math
 *
 * Strictly mirrors the WebGL fragment shader in `Room360Viewer.tsx` so 3D spatial
 * doorway portals, feature callouts, click-to-place Studio pins, and Guided Agent
 * Walkthrough camera keyframes stay mathematically locked to the sphere at all
 * yaw, pitch, FOV, and viewport aspect ratios.
 */

import type { PropertyRoom360Keyframe } from './types'

export const PITCH_CLAMP_DEG = 64
export const PITCH_CLAMP_RAD = (PITCH_CLAMP_DEG * Math.PI) / 180

/** Architectural eye-level 360° camera defaults (natural ~20–24mm full-frame equivalent, never fisheye). */
export const DEFAULT_360_FOV_DEG = 60
export const MIN_360_FOV_DEG = 38
export const MAX_360_FOV_DEG = 74
export const DEFAULT_360_PITCH_DEG = -3

/**
 * Aspect-adaptive vertical FOV keeping horizontal FOV in realistic architectural lens
 * territory (~72°–98° at default zoom) so ultra-wide desktop containers never stretch
 * rooms horizontally or squash ceiling/door proportions into a fisheye pancake.
 */
export function computeEffectiveVerticalFovDeg(fovDeg: number, aspect: number): number {
  const clampedFov = Math.max(30, Math.min(85, fovDeg))
  const safeAspect = Math.max(0.5, aspect)
  const maxHorizontalFovDeg = Math.min(104, clampedFov * 1.62)
  const tanHalfMaxH = Math.tan(degToRad(maxHorizontalFovDeg) * 0.5)
  const maxVFovForAspect = radToDeg(2 * Math.atan(tanHalfMaxH / safeAspect))
  return Math.max(32, Math.min(clampedFov, maxVFovForAspect))
}

/**
 * Dynamic vertical pitch clamp keeping the viewport cleanly inside the full-sphere
 * 2:1 equirectangular poles while still allowing comfortable floor-to-ceiling inspection.
 */
export function maxPitchRadForFov(fovDeg: number): number {
  const safeDeg = Math.max(40, Math.min(62, 86 - fovDeg * 0.45))
  return (safeDeg * Math.PI) / 180
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI
}

export function normalizeDeg180(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180
  if (d === -180) d = 180
  return d
}

/** Convert world azimuth/elevation degrees to Room360Viewer internal shader yaw/pitch radians. */
export function worldDegToShaderAngles(yawDeg: number, pitchDeg: number): {
  yawRad: number
  pitchRad: number
} {
  const clampedPitch = Math.max(-PITCH_CLAMP_DEG, Math.min(PITCH_CLAMP_DEG, pitchDeg))
  return {
    yawRad: -degToRad(yawDeg),
    pitchRad: degToRad(clampedPitch),
  }
}

/** Convert Room360Viewer shader yaw/pitch radians to world azimuth/elevation degrees. */
export function shaderAnglesToWorldDeg(yawRad: number, pitchRad: number): {
  yawDeg: number
  pitchDeg: number
} {
  return {
    yawDeg: normalizeDeg180(-radToDeg(yawRad)),
    pitchDeg: Math.max(-PITCH_CLAMP_DEG, Math.min(PITCH_CLAMP_DEG, radToDeg(pitchRad))),
  }
}

/**
 * Unproject normalized screen UV (`ndcX` in [-1, 1] left->right, `ndcY` in [-1, 1] bottom->top)
 * onto equirectangular world `(yawDeg, pitchDeg)` matching the WebGL fragment shader exactly.
 */
export function unproject360ScreenToWorld(args: {
  ndcX: number
  ndcY: number
  shaderYawRad: number
  shaderPitchRad: number
  fovDeg: number
  aspect: number
}): { yawDeg: number; pitchDeg: number } {
  const effectiveVFov = computeEffectiveVerticalFovDeg(args.fovDeg, args.aspect)
  const tanHalfFov = Math.tan(degToRad(effectiveVFov) * 0.5)
  let dx = args.ndcX * args.aspect * tanHalfFov
  let dy = args.ndcY * tanHalfFov
  let dz = -1
  const len = Math.hypot(dx, dy, dz) || 1
  dx /= len
  dy /= len
  dz /= len

  // Pitch around X (matches shader)
  const cp = Math.cos(args.shaderPitchRad)
  const sp = Math.sin(args.shaderPitchRad)
  const py = dy * cp - dz * sp
  const pz = dy * sp + dz * cp
  const px = dx

  // Yaw around Y (matches shader)
  const cy = Math.cos(args.shaderYawRad)
  const sy = Math.sin(args.shaderYawRad)
  const wx = px * cy + pz * sy
  const wy = py
  const wz = -px * sy + pz * cy

  const lon = Math.atan2(wx, -wz)
  const lat = Math.asin(Math.max(-1, Math.min(1, wy)))

  return {
    yawDeg: normalizeDeg180(radToDeg(lon)),
    pitchDeg: radToDeg(lat),
  }
}

/**
 * Project a 3D equirectangular hotspot `(yawDeg, pitchDeg)` onto viewport percentages
 * (`leftPct`, `topPct`) using the exact algebraic inverse of the WebGL fragment shader.
 */
export function project360WorldToScreen(args: {
  yawDeg: number
  pitchDeg: number
  shaderYawRad: number
  shaderPitchRad: number
  fovDeg: number
  aspect: number
}): { visible: boolean; leftPct: number; topPct: number } {
  const lon = degToRad(args.yawDeg)
  const lat = degToRad(args.pitchDeg)

  const wx = Math.cos(lat) * Math.sin(lon)
  const wy = Math.sin(lat)
  const wz = -Math.cos(lat) * Math.cos(lon)

  // Inverse Yaw (transpose of shader Y rotation)
  const cy = Math.cos(args.shaderYawRad)
  const sy = Math.sin(args.shaderYawRad)
  const x1 = wx * cy - wz * sy
  const y1 = wy
  const z1 = wx * sy + wz * cy

  // Inverse Pitch (transpose of shader X rotation)
  const cp = Math.cos(args.shaderPitchRad)
  const sp = Math.sin(args.shaderPitchRad)
  const cx = x1
  const cyCam = y1 * cp + z1 * sp
  const cz = -y1 * sp + z1 * cp

  if (cz >= -0.05) {
    return { visible: false, leftPct: -100, topPct: -100 }
  }

  const effectiveVFov = computeEffectiveVerticalFovDeg(args.fovDeg, args.aspect)
  const tanHalfFov = Math.tan(degToRad(effectiveVFov) * 0.5)
  const ndcX = cx / (-cz * Math.max(0.1, args.aspect) * tanHalfFov)
  const ndcY = cyCam / (-cz * tanHalfFov)

  const leftPct = (ndcX * 0.5 + 0.5) * 100
  const topPct = (0.5 - ndcY * 0.5) * 100
  const visible = leftPct >= -8 && leftPct <= 108 && topPct >= -8 && topPct <= 108

  return { visible, leftPct, topPct }
}

/** Shortest-path angular interpolation in degrees (handles -180/+180 wrap smoothly). */
export function lerpAngleDeg(fromDeg: number, toDeg: number, t: number): number {
  const delta = normalizeDeg180(toDeg - fromDeg)
  return normalizeDeg180(fromDeg + delta * t)
}

function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t))
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

/**
 * Evaluate smoothly interpolated camera orientation & optional decor layer at `elapsedSec`
 * across authored Guided Agent Walkthrough keyframes.
 */
export function evaluate360Keyframes(
  keyframes: readonly PropertyRoom360Keyframe[] | undefined,
  elapsedSec: number
): { yawDeg: number; pitchDeg: number; fov: number; decorLayerId?: string | null } | null {
  if (!keyframes || keyframes.length === 0) return null
  const sorted = [...keyframes].sort((a, b) => a.timeSec - b.timeSec)
  if (sorted.length === 1 || elapsedSec <= sorted[0].timeSec) {
    const k = sorted[0]
    return { yawDeg: k.yawDeg, pitchDeg: k.pitchDeg, fov: k.fov, decorLayerId: k.decorLayerId }
  }
  const last = sorted[sorted.length - 1]
  if (elapsedSec >= last.timeSec) {
    return { yawDeg: last.yawDeg, pitchDeg: last.pitchDeg, fov: last.fov, decorLayerId: last.decorLayerId }
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]
    const b = sorted[i + 1]
    if (elapsedSec >= a.timeSec && elapsedSec <= b.timeSec) {
      const span = Math.max(0.001, b.timeSec - a.timeSec)
      const eased = easeInOutCubic((elapsedSec - a.timeSec) / span)
      return {
        yawDeg: lerpAngleDeg(a.yawDeg, b.yawDeg, eased),
        pitchDeg: a.pitchDeg + (b.pitchDeg - a.pitchDeg) * eased,
        fov: a.fov + (b.fov - a.fov) * eased,
        decorLayerId: a.decorLayerId ?? null,
      }
    }
  }
  return null
}
