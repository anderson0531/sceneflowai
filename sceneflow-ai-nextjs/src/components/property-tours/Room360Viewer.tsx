'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Compass,
  DoorOpen,
  Info,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import {
  computeEffectiveVerticalFovDeg,
  DEFAULT_360_FOV_DEG,
  DEFAULT_360_PITCH_DEG,
  lerpAngleDeg,
  MAX_360_FOV_DEG,
  maxPitchRadForFov,
  MIN_360_FOV_DEG,
  project360WorldToScreen,
  shaderAnglesToWorldDeg,
  unproject360ScreenToWorld,
  worldDegToShaderAngles,
} from '@/lib/propertyTours/camera360Math'
import type { PropertyRoom360Hotspot } from '@/lib/propertyTours/types'

export interface Room360CameraTarget {
  yawDeg: number
  pitchDeg: number
  fov?: number
  /** Incrementing token to trigger a smooth camera slew */
  seq: number
}

export interface Room360ViewerProps {
  /** Seamless 2:1 equirectangular 360° room panorama URL (Nano Banana 3 2K/4K/8K) */
  panoramaUrl: string
  /** Optional As-Is Reality 360° URL rendered on the LEFT side during live 360° Before/After Compare */
  comparePanoramaUrl?: string | null
  /** Enable interactive live 360° Before/After split-curtain comparison */
  compareMode?: boolean
  /** Controlled or initial split curtain percentage (0..100, default 50) */
  splitPercent?: number
  onSplitPercentChange?: (pct: number) => void
  /** Left/Right labels shown on the live 360° compare wipe */
  compareLeftLabel?: string
  compareRightLabel?: string
  /** Optional localized loading & decor switching status messages */
  loadingLabel?: string
  switchingLabel?: string
  /** Optional room display title */
  roomName?: string
  /** Optional close handler */
  onExit?: () => void
  /** Allow scroll-wheel FOV zoom (disable on scrolling landing pages to avoid scroll-jacking) */
  enableWheelZoom?: boolean
  /** Optional custom footer hint text */
  hintText?: string
  /** Initial starting azimuth in degrees (e.g. doorway entry direction) */
  initialYawDeg?: number
  /** Initial starting elevation in degrees (default -3° for natural standing human eye level) */
  initialPitchDeg?: number
  /** Disable initial auto-orbit (default true unless guided/compare/placement active) */
  defaultAutoOrbit?: boolean
  /** Programmatic smooth camera target (e.g. Jump to 180° Seam QA or Guided Walkthrough keyframes) */
  targetCamera?: Room360CameraTarget | null
  /** Continuous guided camera state driven by narration/agent video timeline */
  guidedCamera?: { yawDeg: number; pitchDeg: number; fov: number } | null
  /** Called if user grabs/drags the canvas during guided playback */
  onUserTakeover?: () => void
  /** Called periodically with current world camera angles */
  onCameraChange?: (cam: { yawDeg: number; pitchDeg: number; fov: number }) => void
  /** 3D spatial doorway portals & architectural feature pins */
  hotspots?: PropertyRoom360Hotspot[]
  onSelectHotspot?: (hotspot: PropertyRoom360Hotspot) => void
  /** Studio click-to-place pin mode: clicking the sphere reports exact (yawDeg, pitchDeg) */
  placementMode?: boolean
  onCanvasClickYawPitch?: (coords: { yawDeg: number; pitchDeg: number }) => void
  /** Optional sibling decor URLs to warm browser cache for instant GPU crossfades */
  preloadUrls?: string[]
  /** Hide built-in top bar when mounted inside InteractivePropertyPlayer's unified stage HUD */
  hideTopHud?: boolean
  /** Hide built-in bottom drag hint when parent dock provides controls */
  hideBottomHint?: boolean
  /** Optional QA button to snap camera to the 180° wrap seam */
  showSeamInspectButton?: boolean
  /** Accent hex color for white-label branding */
  brandColor?: string
  className?: string
}

const VERTEX_SHADER_SRC = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = a_pos;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`

const FRAGMENT_SHADER_SRC = `
  precision highp float;
  uniform sampler2D u_texA;
  uniform sampler2D u_texB;
  uniform float u_blend;
  uniform float u_compareMode;
  uniform float u_splitX;
  uniform float u_yaw;
  uniform float u_pitch;
  uniform float u_fov;
  uniform float u_aspect;
  varying vec2 v_uv;

  const float PI = 3.14159265359;

  void main() {
    float tanHalfFov = tan(radians(u_fov) * 0.5);
    vec3 dir = normalize(vec3(v_uv.x * u_aspect * tanHalfFov, v_uv.y * tanHalfFov, -1.0));

    // Pitch (around X axis)
    float cp = cos(u_pitch);
    float sp = sin(u_pitch);
    dir = vec3(dir.x, dir.y * cp - dir.z * sp, dir.y * sp + dir.z * cp);

    // Yaw (around Y axis)
    float cy = cos(u_yaw);
    float sy = sin(u_yaw);
    dir = vec3(dir.x * cy + dir.z * sy, dir.y, -dir.x * sy + dir.z * cy);

    float lon = atan(dir.x, -dir.z);
    float lat = asin(clamp(dir.y, -1.0, 1.0));

    // Wrap horizontally via fract() so TEXTURE_WRAP_S can use CLAMP_TO_EDGE
    // (guarantees universal WebGL 1/2 support for NPOT 2K/4K/8K Nano Banana 3 panoramas)
    vec2 eqUv = vec2(fract(lon / (2.0 * PI) + 0.5), clamp(0.5 - lat / PI, 0.001, 0.999));

    vec4 colA = texture2D(u_texA, eqUv);
    vec4 colB = texture2D(u_texB, eqUv);

    if (u_compareMode > 0.5) {
      float screenX = v_uv.x * 0.5 + 0.5;
      gl_FragColor = screenX < u_splitX ? colA : colB;
    } else {
      gl_FragColor = mix(colA, colB, clamp(u_blend, 0.0, 1.0));
    }
  }
`

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

function configureNpotTexture(gl: WebGLRenderingContext, tex: WebGLTexture) {
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
}

/**
 * Zero-dependency WebGL 360° Spatial Cinema Room Orbiter (v2) for Nano Banana 3
 * True-Space 360° panoramas:
 * - Persistent WebGL context across decor style swaps (zero flicker, preserves yaw/pitch/FOV)
 * - Smooth GPU crossfade between decor styles (u_texA -> u_texB via u_blend)
 * - Live 360° Before/After split-curtain comparison (u_splitX) while orbiting in lockstep
 * - Projected 3D doorway portals & architectural feature pins + click-to-place Studio mode
 * - Inertial flick damping, pinch-to-zoom, ±68° pitch clamping, and guided camera keyframes
 */
export function Room360Viewer({
  panoramaUrl,
  comparePanoramaUrl = null,
  compareMode = false,
  splitPercent: controlledSplitPercent,
  onSplitPercentChange,
  compareLeftLabel = 'Real Room (As-Is)',
  compareRightLabel = 'Virtually Staged',
  loadingLabel = 'Loading 360° Room Panorama...',
  switchingLabel = 'Switching 360° Decor...',
  roomName,
  onExit,
  enableWheelZoom = true,
  hintText,
  initialYawDeg = 0,
  initialPitchDeg = DEFAULT_360_PITCH_DEG,
  defaultAutoOrbit = true,
  targetCamera = null,
  guidedCamera = null,
  onUserTakeover,
  onCameraChange,
  hotspots = [],
  onSelectHotspot,
  placementMode = false,
  onCanvasClickYawPitch,
  preloadUrls = [],
  hideTopHud = false,
  hideBottomHint = false,
  showSeamInspectButton = false,
  brandColor = '#06b6d4',
  className = '',
}: Room360ViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hotspotElRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  const [initialLoading, setInitialLoading] = useState(true)
  const [swappingTexture, setSwappingTexture] = useState(false)
  const [glReady, setGlReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [autoOrbit, setAutoOrbit] = useState(defaultAutoOrbit && !placementMode)
  const [fov, setFov] = useState(DEFAULT_360_FOV_DEG)
  const [headingDeg, setHeadingDeg] = useState(() => Math.round(((initialYawDeg % 360) + 360) % 360))
  const [internalSplitPct, setInternalSplitPct] = useState(50)
  const [draggingSplit, setDraggingSplit] = useState(false)

  const splitPct = controlledSplitPercent ?? internalSplitPct
  const setSplitPct = useCallback(
    (next: number) => {
      const clamped = Math.max(6, Math.min(94, next))
      if (onSplitPercentChange) {
        onSplitPercentChange(clamped)
      } else {
        setInternalSplitPct(clamped)
      }
    },
    [onSplitPercentChange]
  )

  const initialShaderAngles = worldDegToShaderAngles(initialYawDeg, initialPitchDeg)

  const stateRef = useRef({
    yaw: initialShaderAngles.yawRad,
    pitch: initialShaderAngles.pitchRad,
    fov: DEFAULT_360_FOV_DEG,
    velYaw: 0,
    velPitch: 0,
    autoOrbit: defaultAutoOrbit && !placementMode,
    dragging: false,
    dragDistance: 0,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
    // Dual-texture blend & compare state
    blend: 1,
    blendTarget: 1,
    blendSpeed: 1 / 0.38,
    compareActive: false,
    splitX: 0.5,
    // Smooth slew target
    slew: null as {
      fromYawDeg: number
      fromPitchDeg: number
      fromFov: number
      toYawDeg: number
      toPitchDeg: number
      toFov: number
      startedAt: number
      durationMs: number
      onDone?: () => void
    } | null,
    // Touch pinch tracking
    pointers: new Map<number, { x: number; y: number }>(),
    pinchStartDist: 0,
    pinchStartFov: DEFAULT_360_FOV_DEG,
    aspect: 16 / 9,
  })

  const glResourcesRef = useRef<{
    gl: WebGLRenderingContext
    texA: WebGLTexture
    texB: WebGLTexture
    loadedMainImg: HTMLImageElement | null
    loadedMainUrl: string | null
    loadedCompareUrl: string | null
    compareImg: HTMLImageElement | null
    ready: boolean
  } | null>(null)

  const hotspotsRef = useRef(hotspots)
  hotspotsRef.current = hotspots

  const onCameraChangeRef = useRef(onCameraChange)
  onCameraChangeRef.current = onCameraChange

  const onUserTakeoverRef = useRef(onUserTakeover)
  onUserTakeoverRef.current = onUserTakeover

  useEffect(() => {
    stateRef.current.autoOrbit = autoOrbit
  }, [autoOrbit])

  useEffect(() => {
    stateRef.current.fov = fov
  }, [fov])

  useEffect(() => {
    stateRef.current.splitX = splitPct / 100
  }, [splitPct])

  // Sync compare mode textures smoothly without destroying WebGL
  const canCompare360 = Boolean(
    compareMode && comparePanoramaUrl && comparePanoramaUrl !== panoramaUrl
  )

  useEffect(() => {
    stateRef.current.compareActive = canCompare360
    const res = glResourcesRef.current
    if (!res || !res.ready) return

    if (canCompare360 && comparePanoramaUrl) {
      if (res.loadedCompareUrl === comparePanoramaUrl && res.compareImg) {
        res.gl.activeTexture(res.gl.TEXTURE0)
        res.gl.bindTexture(res.gl.TEXTURE_2D, res.texA)
        res.gl.texImage2D(res.gl.TEXTURE_2D, 0, res.gl.RGBA, res.gl.RGBA, res.gl.UNSIGNED_BYTE, res.compareImg)
        return
      }
      let cancelled = false
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        if (cancelled) return
        const cur = glResourcesRef.current
        if (!cur || !cur.ready) return
        cur.loadedCompareUrl = comparePanoramaUrl
        cur.compareImg = img
        if (stateRef.current.compareActive) {
          cur.gl.activeTexture(cur.gl.TEXTURE0)
          cur.gl.bindTexture(cur.gl.TEXTURE_2D, cur.texA)
          cur.gl.texImage2D(cur.gl.TEXTURE_2D, 0, cur.gl.RGBA, cur.gl.RGBA, cur.gl.UNSIGNED_BYTE, img)
        }
      }
      img.src = comparePanoramaUrl
      return () => {
        cancelled = true
      }
    }
  }, [canCompare360, comparePanoramaUrl, glReady])

  // Background prefetch sibling decor WebPs so style swaps crossfade instantly
  useEffect(() => {
    if (!preloadUrls.length) return
    const loaders = preloadUrls
      .filter((u) => Boolean(u) && u !== panoramaUrl)
      .slice(0, 6)
      .map((url) => {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.src = url
        return img
      })
    return () => {
      loaders.forEach((img) => {
        img.src = ''
      })
    }
  }, [preloadUrls, panoramaUrl])

  // Programmatic smooth camera slew (Jump to 180° Seam, reset, or external camera cue)
  useEffect(() => {
    if (!targetCamera) return
    const cur = shaderAnglesToWorldDeg(stateRef.current.yaw, stateRef.current.pitch)
    stateRef.current.velYaw = 0
    stateRef.current.velPitch = 0
    stateRef.current.slew = {
      fromYawDeg: cur.yawDeg,
      fromPitchDeg: cur.pitchDeg,
      fromFov: stateRef.current.fov,
      toYawDeg: targetCamera.yawDeg,
      toPitchDeg: targetCamera.pitchDeg,
      toFov: targetCamera.fov ?? stateRef.current.fov,
      startedAt: performance.now(),
      durationMs: 650,
    }
  }, [targetCamera])

  // Continuous Guided Walkthrough camera choreography (yields immediately on user drag)
  useEffect(() => {
    if (!guidedCamera || stateRef.current.dragging) return
    const target = worldDegToShaderAngles(guidedCamera.yawDeg, guidedCamera.pitchDeg)
    stateRef.current.yaw = target.yawRad
    stateRef.current.pitch = target.pitchRad
    stateRef.current.fov = Math.max(MIN_360_FOV_DEG, Math.min(MAX_360_FOV_DEG, guidedCamera.fov))
    stateRef.current.autoOrbit = false
  }, [guidedCamera])

  // 1. Initialize persistent WebGL context ONCE on mount
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let disposed = false
    let rafId = 0

    const gl =
      (canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: false }) as WebGLRenderingContext | null) ||
      canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: false })
    if (!gl) {
      setError('WebGL is unavailable in this browser.')
      setInitialLoading(false)
      return
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC)
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC)
    if (!vs || !fs) {
      setError('Failed to initialize 360° shader.')
      setInitialLoading(false)
      return
    }

    const program = gl.createProgram()
    if (!program) return
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    gl.useProgram(program)

    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    )
    const posLoc = gl.getAttribLocation(program, 'a_pos')
    gl.enableVertexAttribArray(posLoc)
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)

    const uTexA = gl.getUniformLocation(program, 'u_texA')
    const uTexB = gl.getUniformLocation(program, 'u_texB')
    const uBlend = gl.getUniformLocation(program, 'u_blend')
    const uCompareMode = gl.getUniformLocation(program, 'u_compareMode')
    const uSplitX = gl.getUniformLocation(program, 'u_splitX')
    const uYaw = gl.getUniformLocation(program, 'u_yaw')
    const uPitch = gl.getUniformLocation(program, 'u_pitch')
    const uFov = gl.getUniformLocation(program, 'u_fov')
    const uAspect = gl.getUniformLocation(program, 'u_aspect')

    const texA = gl.createTexture()
    const texB = gl.createTexture()
    if (!texA || !texB) return

    const seedPixel = new Uint8Array([15, 23, 42, 255])
    gl.activeTexture(gl.TEXTURE0)
    configureNpotTexture(gl, texA)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, seedPixel)

    gl.activeTexture(gl.TEXTURE1)
    configureNpotTexture(gl, texB)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, seedPixel)

    gl.uniform1i(uTexA, 0)
    gl.uniform1i(uTexB, 1)

    glResourcesRef.current = {
      gl,
      texA,
      texB,
      loadedMainImg: null,
      loadedMainUrl: null,
      loadedCompareUrl: null,
      compareImg: null,
      ready: true,
    }
    setGlReady(true)

    let lastFrame = performance.now()
    let frameCount = 0

    const render = (now: number) => {
      if (disposed) return
      const dt = Math.min(0.1, Math.max(0.001, (now - lastFrame) / 1000))
      lastFrame = now

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const targetW = Math.max(1, Math.round(canvas.clientWidth * dpr))
      const targetH = Math.max(1, Math.round(canvas.clientHeight * dpr))
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW
        canvas.height = targetH
        gl.viewport(0, 0, targetW, targetH)
      }
      const aspect = targetW / Math.max(1, targetH)
      stateRef.current.aspect = aspect

      // Active smooth slew (doorway dolly or seam jump)
      const slew = stateRef.current.slew
      if (slew) {
        const rawT = Math.min(1, (now - slew.startedAt) / Math.max(1, slew.durationMs))
        const eased = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2
        const curYawDeg = lerpAngleDeg(slew.fromYawDeg, slew.toYawDeg, eased)
        const curPitchDeg = slew.fromPitchDeg + (slew.toPitchDeg - slew.fromPitchDeg) * eased
        const curFov = slew.fromFov + (slew.toFov - slew.fromFov) * eased
        const angles = worldDegToShaderAngles(curYawDeg, curPitchDeg)
        stateRef.current.yaw = angles.yawRad
        stateRef.current.pitch = angles.pitchRad
        stateRef.current.fov = curFov
        if (rawT >= 1) {
          const cb = slew.onDone
          stateRef.current.slew = null
          if (cb) cb()
        }
      } else if (!stateRef.current.dragging) {
        // Inertial drag damping
        if (Math.abs(stateRef.current.velYaw) > 0.0005 || Math.abs(stateRef.current.velPitch) > 0.0005) {
          const pitchCap = maxPitchRadForFov(stateRef.current.fov)
          stateRef.current.yaw += stateRef.current.velYaw * dt
          stateRef.current.pitch = Math.max(
            -pitchCap,
            Math.min(pitchCap, stateRef.current.pitch + stateRef.current.velPitch * dt)
          )
          const decay = Math.exp(-dt * 6.5)
          stateRef.current.velYaw *= decay
          stateRef.current.velPitch *= decay
        } else if (stateRef.current.autoOrbit && !stateRef.current.compareActive) {
          stateRef.current.yaw += dt * 0.11
        }
      }

      // Advance decor texture crossfade smoothly
      if (stateRef.current.blend < stateRef.current.blendTarget) {
        stateRef.current.blend = Math.min(
          stateRef.current.blendTarget,
          stateRef.current.blend + dt * stateRef.current.blendSpeed
        )
      }

      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, texA)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, texB)

      gl.uniform1f(uBlend, stateRef.current.blend)
      gl.uniform1f(uCompareMode, stateRef.current.compareActive ? 1.0 : 0.0)
      gl.uniform1f(uSplitX, stateRef.current.splitX)
      gl.uniform1f(uYaw, stateRef.current.yaw)
      gl.uniform1f(uPitch, stateRef.current.pitch)
      const effectiveVFov = computeEffectiveVerticalFovDeg(stateRef.current.fov, aspect)
      gl.uniform1f(uFov, effectiveVFov)
      gl.uniform1f(uAspect, aspect)
      gl.drawArrays(gl.TRIANGLES, 0, 6)

      // Project 3D spatial hotspots directly onto DOM without triggering React re-renders
      const activeHotspots = hotspotsRef.current
      if (activeHotspots.length > 0) {
        for (const hs of activeHotspots) {
          const el = hotspotElRefs.current[hs.id]
          if (!el) continue
          const proj = project360WorldToScreen({
            yawDeg: hs.yawDeg,
            pitchDeg: hs.pitchDeg,
            shaderYawRad: stateRef.current.yaw,
            shaderPitchRad: stateRef.current.pitch,
            fovDeg: stateRef.current.fov,
            aspect,
          })
          if (proj.visible) {
            el.style.opacity = '1'
            el.style.pointerEvents = 'auto'
            const vw = canvas.clientWidth
            const pillW = el.offsetWidth || 0
            if (vw > 0 && pillW > 0) {
              const pad = 10
              const minLeft = Math.min(vw / 2, pillW / 2 + pad)
              const maxLeft = Math.max(vw / 2, vw - pillW / 2 - pad)
              const rawLeftPx = (proj.leftPct / 100) * vw
              const clampedPx = Math.max(minLeft, Math.min(maxLeft, rawLeftPx))
              el.style.left = `${((clampedPx / vw) * 100).toFixed(2)}%`
            } else {
              el.style.left = `${Math.max(12, Math.min(88, proj.leftPct)).toFixed(2)}%`
            }
            const clampedTop = Math.max(16, Math.min(82, proj.topPct))
            el.style.top = `${clampedTop.toFixed(2)}%`
          } else {
            el.style.opacity = '0'
            el.style.pointerEvents = 'none'
          }
        }
      }

      frameCount += 1
      if (frameCount % 8 === 0) {
        const world = shaderAnglesToWorldDeg(stateRef.current.yaw, stateRef.current.pitch)
        const deg = Math.round(((world.yawDeg % 360) + 360) % 360)
        setHeadingDeg(deg)
        onCameraChangeRef.current?.({
          yawDeg: Math.round(world.yawDeg),
          pitchDeg: Math.round(world.pitchDeg),
          fov: Math.round(stateRef.current.fov),
        })
      }

      rafId = requestAnimationFrame(render)
    }

    rafId = requestAnimationFrame(render)

    return () => {
      disposed = true
      if (rafId) cancelAnimationFrame(rafId)
      if (glResourcesRef.current) {
        glResourcesRef.current.ready = false
        glResourcesRef.current = null
      }
      gl.deleteTexture(texA)
      gl.deleteTexture(texB)
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
    }
  }, [])

  // 2. Load & smoothly GPU-crossfade panorama textures whenever `panoramaUrl` changes
  useEffect(() => {
    if (!panoramaUrl) {
      setError('No 360° panorama URL provided.')
      setInitialLoading(false)
      return
    }
    const res = glResourcesRef.current
    if (!res || !res.ready) return
    if (res.loadedMainUrl === panoramaUrl) {
      setInitialLoading(false)
      setSwappingTexture(false)
      return
    }

    let cancelled = false
    setError(null)
    if (res.loadedMainImg) {
      setSwappingTexture(true)
    } else {
      setInitialLoading(true)
    }

    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (cancelled) return
      const cur = glResourcesRef.current
      if (!cur || !cur.ready) return
      const { gl, texA, texB, loadedMainImg } = cur

      if (loadedMainImg && !stateRef.current.compareActive) {
        // Upload prior decor texture into texA and new texture into texB, then crossfade 0 -> 1
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, texA)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, loadedMainImg)

        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, texB)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)

        stateRef.current.blend = 0
        stateRef.current.blendTarget = 1
      } else {
        // First texture load (or Compare mode active where texA holds As-Is Master)
        if (!stateRef.current.compareActive) {
          gl.activeTexture(gl.TEXTURE0)
          gl.bindTexture(gl.TEXTURE_2D, texA)
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
        }
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, texB)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)

        stateRef.current.blend = 1
        stateRef.current.blendTarget = 1
      }

      cur.loadedMainImg = img
      cur.loadedMainUrl = panoramaUrl
      setInitialLoading(false)
      setSwappingTexture(false)
    }

    img.onerror = () => {
      if (cancelled) return
      setError('Could not load 360° panorama image.')
      setInitialLoading(false)
      setSwappingTexture(false)
    }

    img.src = panoramaUrl

    return () => {
      cancelled = true
    }
  }, [panoramaUrl, glReady])

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    stateRef.current.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })

    if (stateRef.current.pointers.size === 2) {
      const pts = Array.from(stateRef.current.pointers.values())
      stateRef.current.pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      stateRef.current.pinchStartFov = stateRef.current.fov
      stateRef.current.dragging = false
      return
    }

    stateRef.current.dragging = true
    stateRef.current.slew = null
    stateRef.current.velYaw = 0
    stateRef.current.velPitch = 0
    stateRef.current.downX = e.clientX
    stateRef.current.downY = e.clientY
    stateRef.current.lastX = e.clientX
    stateRef.current.lastY = e.clientY
    stateRef.current.dragDistance = 0
    onUserTakeoverRef.current?.()
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (stateRef.current.pointers.has(e.pointerId)) {
      stateRef.current.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }

    // Two-finger touch pinch FOV zoom
    if (stateRef.current.pointers.size === 2 && stateRef.current.pinchStartDist > 10) {
      const pts = Array.from(stateRef.current.pointers.values())
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      const scale = stateRef.current.pinchStartDist / Math.max(10, dist)
      const nextFov = Math.max(
        MIN_360_FOV_DEG,
        Math.min(MAX_360_FOV_DEG, stateRef.current.pinchStartFov * scale)
      )
      stateRef.current.fov = nextFov
      setFov(Math.round(nextFov))
      return
    }

    if (!stateRef.current.dragging) return
    const dx = e.clientX - stateRef.current.lastX
    const dy = e.clientY - stateRef.current.lastY
    stateRef.current.lastX = e.clientX
    stateRef.current.lastY = e.clientY
    stateRef.current.dragDistance += Math.hypot(dx, dy)

    const sensitivity = (stateRef.current.fov / DEFAULT_360_FOV_DEG) * 0.0042
    const dYaw = -dx * sensitivity
    const dPitch = dy * sensitivity

    const pitchCap = maxPitchRadForFov(stateRef.current.fov)
    stateRef.current.yaw += dYaw
    stateRef.current.pitch = Math.max(
      -pitchCap,
      Math.min(pitchCap, stateRef.current.pitch + dPitch)
    )
    // Smooth instantaneous angular velocity for gentle inertial glide on release
    stateRef.current.velYaw = stateRef.current.velYaw * 0.45 + dYaw * 36 * 0.55
    stateRef.current.velPitch = stateRef.current.velPitch * 0.45 + dPitch * 36 * 0.55
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    stateRef.current.pointers.delete(e.pointerId)
    const wasClick = stateRef.current.dragging && stateRef.current.dragDistance < 6
    stateRef.current.dragging = false

    if (wasClick && placementMode && onCanvasClickYawPitch && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1
        const ndcY = 1 - ((e.clientY - rect.top) / rect.height) * 2
        const coords = unproject360ScreenToWorld({
          ndcX,
          ndcY,
          shaderYawRad: stateRef.current.yaw,
          shaderPitchRad: stateRef.current.pitch,
          fovDeg: stateRef.current.fov,
          aspect: stateRef.current.aspect,
        })
        onCanvasClickYawPitch({
          yawDeg: Math.round(coords.yawDeg),
          pitchDeg: Math.round(coords.pitchDeg),
        })
      }
    }
  }

  useEffect(() => {
    if (!enableWheelZoom) return
    const canvas = canvasRef.current
    if (!canvas) return
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault()
      setFov((prev) =>
        Math.max(MIN_360_FOV_DEG, Math.min(MAX_360_FOV_DEG, prev + (e.deltaY > 0 ? 4 : -4)))
      )
    }
    canvas.addEventListener('wheel', onNativeWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onNativeWheel)
  }, [enableWheelZoom])

  const updateSplitFromClientX = useCallback(
    (clientX: number) => {
      const el = containerRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0) return
      setSplitPct(((clientX - rect.left) / rect.width) * 100)
    },
    [setSplitPct]
  )

  const handleResetView = () => {
    const cur = shaderAnglesToWorldDeg(stateRef.current.yaw, stateRef.current.pitch)
    stateRef.current.velYaw = 0
    stateRef.current.velPitch = 0
    stateRef.current.slew = {
      fromYawDeg: cur.yawDeg,
      fromPitchDeg: cur.pitchDeg,
      fromFov: stateRef.current.fov,
      toYawDeg: initialYawDeg,
      toPitchDeg: initialPitchDeg,
      toFov: DEFAULT_360_FOV_DEG,
      startedAt: performance.now(),
      durationMs: 500,
    }
    setFov(DEFAULT_360_FOV_DEG)
  }

  const handleJumpToSeam = () => {
    const cur = shaderAnglesToWorldDeg(stateRef.current.yaw, stateRef.current.pitch)
    setAutoOrbit(false)
    stateRef.current.slew = {
      fromYawDeg: cur.yawDeg,
      fromPitchDeg: cur.pitchDeg,
      fromFov: stateRef.current.fov,
      toYawDeg: 180,
      toPitchDeg: initialPitchDeg,
      toFov: DEFAULT_360_FOV_DEG,
      startedAt: performance.now(),
      durationMs: 600,
    }
  }

  const handleHotspotActivate = (hs: PropertyRoom360Hotspot) => {
    if (hs.type === 'portal' && onSelectHotspot) {
      const cur = shaderAnglesToWorldDeg(stateRef.current.yaw, stateRef.current.pitch)
      setAutoOrbit(false)
      stateRef.current.slew = {
        fromYawDeg: cur.yawDeg,
        fromPitchDeg: cur.pitchDeg,
        fromFov: stateRef.current.fov,
        toYawDeg: hs.yawDeg,
        toPitchDeg: hs.pitchDeg,
        toFov: 52,
        startedAt: performance.now(),
        durationMs: 360,
        onDone: () => onSelectHotspot(hs),
      }
      return
    }
    onSelectHotspot?.(hs)
  }

  return (
    <div
      ref={containerRef}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onPointerMove={(e) => {
        if (draggingSplit) {
          e.stopPropagation()
          updateSplitFromClientX(e.clientX)
        }
      }}
      onPointerUp={() => {
        if (draggingSplit) setDraggingSplit(false)
      }}
      onPointerCancel={() => {
        if (draggingSplit) setDraggingSplit(false)
      }}
      className={`relative w-full h-full bg-slate-950 overflow-hidden select-none ${className}`}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`w-full h-full block touch-none ${
          placementMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Projected 3D Spatial Hotspots (Doorway Portals & Architectural Feature Callouts) */}
      {hotspots.length > 0 && !canCompare360 && (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          {hotspots.map((hs) => (
            <button
              key={hs.id}
              ref={(el) => {
                hotspotElRefs.current[hs.id] = el
              }}
              type="button"
              data-testid={`hotspot-360-${hs.id}`}
              onClick={(e) => {
                e.stopPropagation()
                handleHotspotActivate(hs)
              }}
              style={{
                opacity: 0,
                transform: 'translate(-50%, -50%)',
                borderColor: hs.type === 'portal' ? `${brandColor}cc` : 'rgba(255,255,255,0.45)',
              }}
              className={`absolute inline-flex max-w-[78%] items-center gap-1.5 rounded-full border px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-white shadow-2xl backdrop-blur-md transition-transform hover:scale-105 ${
                hs.type === 'portal'
                  ? 'bg-slate-950/85 hover:bg-slate-900'
                  : 'bg-black/70 hover:bg-black/90'
              }`}
            >
              {hs.type === 'portal' ? (
                <DoorOpen className="h-3.5 w-3.5 shrink-0" style={{ color: brandColor }} />
              ) : (
                <Info className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
              )}
              <span className="truncate">{hs.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Live 360° Before / After Split Curtain Divider (drag handle while still orbiting 360°!) */}
      {canCompare360 && (
        <>
          <div
            data-testid="room360-compare-divider"
            onPointerDown={(e) => {
              e.stopPropagation()
              e.currentTarget.setPointerCapture(e.pointerId)
              setDraggingSplit(true)
              updateSplitFromClientX(e.clientX)
            }}
            style={{ left: `${splitPct}%` }}
            className="absolute inset-y-0 z-20 -ml-4 w-8 cursor-ew-resize flex items-center justify-center touch-none"
          >
            <div className="h-full w-0.5 bg-white shadow-[0_0_16px_rgba(0,0,0,0.9)]" />
            <div
              className="absolute top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full border-2 bg-slate-950/90 text-white shadow-xl"
              style={{ borderColor: brandColor }}
            >
              <SlidersHorizontal className="h-4 w-4" style={{ color: brandColor }} />
            </div>
          </div>

          <div className="pointer-events-none absolute inset-x-3 top-14 sm:top-16 z-20 flex items-center justify-between gap-2">
            <span className="max-w-[46%] truncate rounded-full border border-emerald-400/40 bg-black/80 px-3 py-1 text-[11px] font-semibold text-emerald-200 backdrop-blur-md shadow-lg">
              {compareLeftLabel}
            </span>
            <span
              className="max-w-[46%] truncate rounded-full border bg-black/80 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md shadow-lg"
              style={{ borderColor: `${brandColor}99` }}
            >
              {compareRightLabel}
            </span>
          </div>
        </>
      )}

      {initialLoading && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/80 text-white gap-2">
          <Loader2 className="w-7 h-7 animate-spin text-cyan-400" />
          <span className="text-xs text-slate-300">{loadingLabel}</span>
        </div>
      )}

      {swappingTexture && !initialLoading && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-black/75 px-3 py-1 text-[11px] font-medium text-cyan-200 backdrop-blur-md">
          <Loader2 className="h-3 w-3 animate-spin" />
          <span>{switchingLabel}</span>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/90 text-rose-300 text-sm p-4">
          {error}
        </div>
      )}

      {/* Top HUD (Standalone / Studio mode) */}
      {!hideTopHud && (
        <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between pointer-events-none">
          <div className="pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-xs text-white">
            <Compass className="w-3.5 h-3.5 text-cyan-400" />
            <span className="font-medium">{roomName ? `${roomName} · ` : ''}360° Room View</span>
            <span className="text-slate-400 tabular-nums">{headingDeg}°</span>
          </div>

          <div className="pointer-events-auto inline-flex items-center gap-1.5">
            {showSeamInspectButton && (
              <button
                type="button"
                onClick={handleJumpToSeam}
                className="px-2.5 py-1.5 rounded-full bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-[11px] font-semibold text-amber-200"
                title="Rotate camera directly to 180° wrap seam for QA inspection"
              >
                Inspect 180° Seam
              </button>
            )}
            <button
              type="button"
              onClick={() => setAutoOrbit((v) => !v)}
              className="p-2 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white hover:bg-black/80"
              title={autoOrbit ? 'Pause 360° orbit' : 'Auto-orbit 360°'}
            >
              {autoOrbit ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setFov((f) => Math.max(MIN_360_FOV_DEG, f - 6))}
              className="p-2 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white hover:bg-black/80"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setFov((f) => Math.min(MAX_360_FOV_DEG, f + 6))}
              className="p-2 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white hover:bg-black/80"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              className="p-2 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white hover:bg-black/80"
              title="Reset camera"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="px-3 py-1.5 rounded-full bg-cyan-600/90 hover:bg-cyan-500 text-xs font-medium text-white"
              >
                Exit 360°
              </button>
            )}
          </div>
        </div>
      )}

      {/* Compact Camera Control Cluster when embedded inside InteractivePropertyPlayer */}
      {hideTopHud && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute left-3 bottom-14 sm:bottom-16 z-20 inline-flex items-center gap-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15 px-1.5 py-1 text-white"
        >
          <span className="inline-flex items-center gap-1 px-1.5 text-[10px] font-semibold text-cyan-300 tabular-nums">
            <Compass className="w-3 h-3" />
            {headingDeg}°
          </span>
          <button
            type="button"
            onClick={() => setAutoOrbit((v) => !v)}
            className="p-1.5 rounded-full hover:bg-white/15"
            aria-label={autoOrbit ? 'Pause 360° orbit' : 'Auto-orbit 360°'}
            title={autoOrbit ? 'Pause 360° orbit' : 'Auto-orbit 360°'}
          >
            {autoOrbit ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={() => setFov((f) => Math.max(MIN_360_FOV_DEG, f - 6))}
            className="p-1.5 rounded-full hover:bg-white/15"
            aria-label="Zoom in 360°"
            title="Zoom in"
          >
            <ZoomIn className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => setFov((f) => Math.min(MAX_360_FOV_DEG, f + 6))}
            className="p-1.5 rounded-full hover:bg-white/15"
            aria-label="Zoom out 360°"
            title="Zoom out"
          >
            <ZoomOut className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={handleResetView}
            className="p-1.5 rounded-full hover:bg-white/15"
            aria-label="Reset 360° camera"
            title="Reset camera"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      )}

      {!hideBottomHint && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-black/55 backdrop-blur-md border border-white/10 text-[11px] text-slate-300 pointer-events-none whitespace-nowrap">
          {placementMode
            ? 'Click any doorway or feature in the 360° room to drop a spatial pin'
            : hintText ??
              (enableWheelZoom
                ? 'Drag to look around 360° · Scroll or pinch to zoom'
                : 'Drag to look around 360° · Use + / − to zoom')}
        </div>
      )}
    </div>
  )
}

export default Room360Viewer
