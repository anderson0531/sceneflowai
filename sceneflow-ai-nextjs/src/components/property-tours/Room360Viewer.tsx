'use client'

import React, { useEffect, useRef, useState } from 'react'
import { Compass, Loader2, Pause, Play, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'

interface Room360ViewerProps {
  /** Seamless 2:1 equirectangular 360° room panorama URL (Nano Banana 3 2K/4K/8K) */
  panoramaUrl: string
  /** Optional room display title */
  roomName?: string
  /** Optional close handler */
  onExit?: () => void
  /** Allow scroll-wheel FOV zoom (disable on scrolling landing pages to avoid scroll-jacking) */
  enableWheelZoom?: boolean
  /** Optional custom footer hint text */
  hintText?: string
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
  uniform sampler2D u_tex;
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
    gl_FragColor = texture2D(u_tex, eqUv);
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

/**
 * Zero-dependency WebGL 360° Equirectangular Room Orbiter for Nano Banana 3
 * 4K / 8K real estate room panoramas.
 */
export function Room360Viewer({
  panoramaUrl,
  roomName,
  onExit,
  enableWheelZoom = true,
  hintText,
  className = '',
}: Room360ViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [autoOrbit, setAutoOrbit] = useState(true)
  const [fov, setFov] = useState(78)
  const [headingDeg, setHeadingDeg] = useState(0)

  const stateRef = useRef({
    yaw: 0,
    pitch: 0,
    fov: 78,
    autoOrbit: true,
    dragging: false,
    lastX: 0,
    lastY: 0,
  })

  useEffect(() => {
    stateRef.current.autoOrbit = autoOrbit
  }, [autoOrbit])

  useEffect(() => {
    stateRef.current.fov = fov
  }, [fov])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let disposed = false
    let rafId = 0
    setLoading(true)
    setError(null)

    const gl =
      (canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: false }) as WebGLRenderingContext | null) ||
      canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: false })
    if (!gl) {
      setError('WebGL is unavailable in this browser.')
      setLoading(false)
      return
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC)
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC)
    if (!vs || !fs) {
      setError('Failed to initialize 360° shader.')
      setLoading(false)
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

    const uYaw = gl.getUniformLocation(program, 'u_yaw')
    const uPitch = gl.getUniformLocation(program, 'u_pitch')
    const uFov = gl.getUniformLocation(program, 'u_fov')
    const uAspect = gl.getUniformLocation(program, 'u_aspect')

    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)

    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (disposed) return
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
      setLoading(false)

      let lastFrame = performance.now()
      let headingFrameCount = 0

      const render = (now: number) => {
        if (disposed) return
        const dt = Math.min(0.1, (now - lastFrame) / 1000)
        lastFrame = now

        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const targetW = Math.max(1, Math.round(canvas.clientWidth * dpr))
        const targetH = Math.max(1, Math.round(canvas.clientHeight * dpr))
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW
          canvas.height = targetH
          gl.viewport(0, 0, targetW, targetH)
        }

        if (stateRef.current.autoOrbit && !stateRef.current.dragging) {
          stateRef.current.yaw += dt * 0.14
        }

        gl.uniform1f(uYaw, stateRef.current.yaw)
        gl.uniform1f(uPitch, stateRef.current.pitch)
        gl.uniform1f(uFov, stateRef.current.fov)
        gl.uniform1f(uAspect, targetW / Math.max(1, targetH))
        gl.drawArrays(gl.TRIANGLES, 0, 6)

        headingFrameCount += 1
        if (headingFrameCount % 8 === 0) {
          const deg = Math.round((((stateRef.current.yaw * 180) / Math.PI) % 360 + 360) % 360)
          setHeadingDeg(deg)
        }

        rafId = requestAnimationFrame(render)
      }

      rafId = requestAnimationFrame(render)
    }

    img.onerror = () => {
      if (disposed) return
      setError('Could not load 360° panorama image.')
      setLoading(false)
    }
    img.src = panoramaUrl

    return () => {
      disposed = true
      if (rafId) cancelAnimationFrame(rafId)
      gl.deleteTexture(tex)
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
    }
  }, [panoramaUrl])

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    stateRef.current.dragging = true
    stateRef.current.lastX = e.clientX
    stateRef.current.lastY = e.clientY
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!stateRef.current.dragging) return
    const dx = e.clientX - stateRef.current.lastX
    const dy = e.clientY - stateRef.current.lastY
    stateRef.current.lastX = e.clientX
    stateRef.current.lastY = e.clientY

    const sensitivity = (stateRef.current.fov / 78) * 0.0045
    stateRef.current.yaw -= dx * sensitivity
    stateRef.current.pitch = Math.max(
      -Math.PI / 2.2,
      Math.min(Math.PI / 2.2, stateRef.current.pitch + dy * sensitivity)
    )
  }

  const handlePointerUp = () => {
    stateRef.current.dragging = false
  }

  useEffect(() => {
    if (!enableWheelZoom) return
    const canvas = canvasRef.current
    if (!canvas) return
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault()
      setFov((prev) => Math.max(45, Math.min(105, prev + (e.deltaY > 0 ? 4 : -4))))
    }
    canvas.addEventListener('wheel', onNativeWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onNativeWheel)
  }, [enableWheelZoom])

  const handleResetView = () => {
    stateRef.current.yaw = 0
    stateRef.current.pitch = 0
    setFov(78)
    setHeadingDeg(0)
  }

  return (
    <div
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      className={`relative w-full h-full bg-slate-950 overflow-hidden select-none ${className}`}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="w-full h-full block cursor-grab active:cursor-grabbing touch-none"
      />

      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 text-white gap-2">
          <Loader2 className="w-7 h-7 animate-spin text-cyan-400" />
          <span className="text-xs text-slate-300">Loading 360° Room Panorama...</span>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 text-rose-300 text-sm p-4">
          {error}
        </div>
      )}

      {/* Top HUD */}
      <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
        <div className="pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-xs text-white">
          <Compass className="w-3.5 h-3.5 text-cyan-400" />
          <span className="font-medium">{roomName ? `${roomName} · ` : ''}360° Room View</span>
          <span className="text-slate-400 tabular-nums">{headingDeg}°</span>
        </div>

        <div className="pointer-events-auto inline-flex items-center gap-1.5">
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
            onClick={() => setFov((f) => Math.max(45, f - 8))}
            className="p-2 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white hover:bg-black/80"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setFov((f) => Math.min(105, f + 8))}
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

      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/55 backdrop-blur-md border border-white/10 text-[11px] text-slate-300 pointer-events-none whitespace-nowrap">
        {hintText ?? (enableWheelZoom ? 'Drag to look around 360° · Scroll to zoom' : 'Drag to look around 360° · Use + / − to zoom')}
      </div>
    </div>
  )
}

export default Room360Viewer
