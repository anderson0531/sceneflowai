'use client'

import React, { useMemo, useRef, useState } from 'react'
import {
  Check,
  Copy,
  Download,
  Film,
  Globe,
  Loader2,
  Play,
  Smartphone,
  Sparkles,
  Subtitles,
} from 'lucide-react'
import { buildSocialReelStoryboard } from '@/lib/propertyTours/socialReelGenerator'
import { buildPropertyTourUrls } from '@/lib/propertyTours/hostingPolicy'
import {
  PROPERTY_LANGUAGE_PRESETS,
  type PropertyLanguageCode,
  type PropertySocialReelSpec,
  type PropertyTourDTO,
} from '@/lib/propertyTours/types'

export interface SocialReelFactoryPanelProps {
  tour: PropertyTourDTO
  origin?: string
}

export function SocialReelFactoryPanel({
  tour,
  origin = 'https://sceneflowai.studio',
}: SocialReelFactoryPanelProps) {
  const [language, setLanguage] = useState<PropertyLanguageCode>('en')
  const [includeLivingClips, setIncludeLivingClips] = useState(true)
  const [activeShotIdx, setActiveShotIdx] = useState(0)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [renderingVideo, setRenderingVideo] = useState(false)
  const [renderProgress, setRenderProgress] = useState(0)
  const [renderStatus, setRenderStatus] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const urls = useMemo(() => buildPropertyTourUrls(tour.slug, origin), [tour.slug, origin])
  const reel: PropertySocialReelSpec = useMemo(
    () =>
      buildSocialReelStoryboard(tour, {
        language,
        includeLivingClips,
        shareUrl: urls.shareUrl,
      }),
    [tour, language, includeLivingClips, urls.shareUrl]
  )

  const activeShot = reel.shots[activeShotIdx] ?? reel.shots[0] ?? null

  const copyText = (key: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {})
    }
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(null), 1800)
  }

  const downloadSrt = () => {
    const blob = new Blob([reel.srtSubtitles], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${tour.slug}-reel-9x16-${language}.srt`
    a.click()
    URL.revokeObjectURL(url)
  }

  const exportVerticalWebM = async () => {
    if (renderingVideo || reel.shots.length === 0) return
    if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
      setRenderStatus('In-browser video export requires Chrome, Edge, or Firefox desktop.')
      return
    }
    setRenderingVideo(true)
    setRenderProgress(0)
    setRenderStatus('Preparing 9:16 vertical reel frames (0 extra API credits)...')
    try {
      const width = 720
      const height = 1280
      const canvas = canvasRef.current ?? document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas 2D unavailable')

      const stream = canvas.captureStream(30)
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm'
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_200_000 })
      const chunks: BlobPart[] = []
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data)
      }

      const loadImg = (url: string): Promise<HTMLImageElement | null> =>
        new Promise((resolve) => {
          const img = new Image()
          img.crossOrigin = 'anonymous'
          img.onload = () => resolve(img)
          img.onerror = () => resolve(null)
          img.src = url
        })

      recorder.start(250)

      for (let i = 0; i < reel.shots.length; i++) {
        const shot = reel.shots[i]
        setRenderProgress(Math.round(((i + 0.2) / reel.shots.length) * 100))
        setRenderStatus(`Rendering shot ${i + 1}/${reel.shots.length}: ${shot.roomName}`)

        // Use poster/still frame for crisp CORS-safe Ken Burns 9:16 vertical crop
        const fallbackImg =
          tour.rooms.find((r) => r.id === shot.roomId)?.perspectives?.N?.originalImageUrl ||
          tour.rooms.find((r) => r.id === shot.roomId)?.room360?.asIsMasterUrl ||
          shot.mediaUrl
        const img = await loadImg(shot.mediaType === 'image' ? shot.mediaUrl : fallbackImg)

        const fps = 24
        const totalFrames = Math.max(24, Math.round(Math.min(3.0, shot.durationSec) * fps))
        for (let f = 0; f < totalFrames; f++) {
          const t = f / totalFrames
          ctx.fillStyle = '#020617'
          ctx.fillRect(0, 0, width, height)

          if (img && img.naturalWidth > 0) {
            const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight) * (1.06 + t * 0.06)
            const drawW = img.naturalWidth * scale
            const drawH = img.naturalHeight * scale
            const panOffset =
              shot.panDirection === 'left'
                ? (0.5 - t) * (drawW - width) * 0.35
                : shot.panDirection === 'right'
                  ? (t - 0.5) * (drawW - width) * 0.35
                  : 0
            ctx.drawImage(img, (width - drawW) / 2 + panOffset, (height - drawH) / 2, drawW, drawH)
          }

          // Top & bottom cinema scrims
          const topGrad = ctx.createLinearGradient(0, 0, 0, 260)
          topGrad.addColorStop(0, 'rgba(2,6,23,0.82)')
          topGrad.addColorStop(1, 'rgba(2,6,23,0)')
          ctx.fillStyle = topGrad
          ctx.fillRect(0, 0, width, 260)

          const botGrad = ctx.createLinearGradient(0, height - 380, 0, height)
          botGrad.addColorStop(0, 'rgba(2,6,23,0)')
          botGrad.addColorStop(1, 'rgba(2,6,23,0.92)')
          ctx.fillStyle = botGrad
          ctx.fillRect(0, height - 380, width, 380)

          // Top property headline
          ctx.fillStyle = '#67e8f9'
          ctx.font = '700 22px system-ui, sans-serif'
          ctx.fillText(shot.overlaySubtext.slice(0, 44).toUpperCase(), 40, 74)
          ctx.fillStyle = '#ffffff'
          ctx.font = '800 34px system-ui, sans-serif'
          ctx.fillText(shot.overlayHeadline.slice(0, 34), 40, 118)

          // Bottom burnt-in caption pill
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)'
          ctx.fillRect(32, height - 210, width - 64, 130)
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.5)'
          ctx.lineWidth = 2
          ctx.strokeRect(32, height - 210, width - 64, 130)

          ctx.fillStyle = '#f8fafc'
          ctx.font = '600 24px system-ui, sans-serif'
          const words = shot.captionLine.split(' ')
          let line1 = ''
          let line2 = ''
          for (const w of words) {
            if ((line1 + ' ' + w).length <= 36) line1 = (line1 + ' ' + w).trim()
            else if ((line2 + ' ' + w).length <= 38) line2 = (line2 + ' ' + w).trim()
          }
          ctx.fillText(line1, 52, height - 154)
          if (line2) ctx.fillText(line2, 52, height - 118)

          await new Promise((r) => setTimeout(r, 1000 / fps))
        }
      }

      const stopped = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve()
      })
      recorder.stop()
      await stopped

      const outBlob = new Blob(chunks, { type: mimeType })
      const dlUrl = URL.createObjectURL(outBlob)
      const a = document.createElement('a')
      a.href = dlUrl
      a.download = `${tour.slug}-vertical-reel-9x16-${language}.webm`
      a.click()
      URL.revokeObjectURL(dlUrl)
      setRenderProgress(100)
      setRenderStatus('9:16 Vertical Reel exported cleanly! Ready for TikTok, IG Reels, YT Shorts & WhatsApp.')
    } catch (err: any) {
      setRenderStatus(`Export note: ${err?.message || 'Could not capture frames in this browser.'}`)
    } finally {
      setRenderingVideo(false)
    }
  }

  return (
    <div
      data-testid="social-reel-factory-panel"
      className="rounded-2xl border border-white/10 bg-slate-900/70 p-4 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-200">
            <Smartphone className="h-3 w-3" />
            <span>9:16 Vertical Social Reel Factory · 0 Extra Video Credits</span>
          </div>
          <h3 className="mt-1.5 text-base sm:text-lg font-bold text-white">
            TikTok · Instagram Reels · YouTube Shorts · WhatsApp &amp; LINE Teasers
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Repurposes your verified 360° room views, Living Experience clips, and multilingual copy into vertical teasers driving traffic straight back to your 360° tour link.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950 px-2.5 py-1.5 text-xs">
            <Globe className="h-3.5 w-3.5 text-cyan-400" />
            <select
              aria-label="Social reel language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as PropertyLanguageCode)}
              className="bg-transparent text-xs font-semibold text-white focus:outline-none"
            >
              {PROPERTY_LANGUAGE_PRESETS.map((p) => (
                <option key={p.code} value={p.code} className="bg-slate-950 text-white">
                  {p.code.toUpperCase()} · {p.nativeLabel}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setIncludeLivingClips((v) => !v)}
            className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              includeLivingClips
                ? 'border-violet-400/50 bg-violet-500/15 text-violet-200'
                : 'border-white/15 bg-slate-950 text-slate-400'
            }`}
          >
            {includeLivingClips ? '✓ Living Motion Clips Included' : '+ Include Living Motion'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Live 9:16 Vertical Phone Preview */}
        <div className="lg:col-span-5 flex flex-col items-center">
          <div className="relative w-full max-w-[270px] aspect-[9/16] overflow-hidden rounded-[26px] border-2 border-white/20 bg-slate-950 shadow-2xl">
            {activeShot ? (
              activeShot.mediaType === 'video' ? (
                <video
                  key={activeShot.mediaUrl}
                  src={activeShot.mediaUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="h-full w-full object-cover"
                />
              ) : (
                <img
                  src={activeShot.mediaUrl}
                  alt={activeShot.roomName}
                  className="h-full w-full object-cover"
                />
              )
            ) : null}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/80 to-transparent p-3.5">
              <p className="text-[9px] font-bold uppercase tracking-wider text-cyan-300 truncate">
                {activeShot?.overlaySubtext}
              </p>
              <p className="mt-0.5 text-sm font-extrabold text-white leading-tight line-clamp-2">
                {activeShot?.overlayHeadline}
              </p>
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-3.5">
              <div className="rounded-xl border border-cyan-400/35 bg-slate-950/85 px-2.5 py-2 text-[11px] font-medium text-white leading-snug">
                {activeShot?.captionLine}
              </div>
              <div className="mt-2 flex items-center justify-between text-[10px] text-slate-300">
                <span>Shot {activeShotIdx + 1}/{reel.shots.length}</span>
                <span>{reel.totalDurationSec}s · 9:16</span>
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              data-testid="export-vertical-reel-btn"
              onClick={exportVerticalWebM}
              disabled={renderingVideo}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:opacity-95 disabled:opacity-60"
            >
              {renderingVideo ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Rendering {renderProgress}%...</span>
                </>
              ) : (
                <>
                  <Film className="h-3.5 w-3.5" />
                  <span>Export 9:16 Video (.webm)</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={downloadSrt}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white hover:bg-white/10"
            >
              <Subtitles className="h-3.5 w-3.5 text-cyan-300" />
              <span>Download .SRT</span>
            </button>
          </div>
          {renderStatus && (
            <p className="mt-2 text-center text-[11px] text-cyan-200">{renderStatus}</p>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </div>

        {/* Right: Timed Shot Timeline + Multilingual Captions & Hashtags */}
        <div className="lg:col-span-7 space-y-4">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
              Timed 9:16 Shot Sequence ({reel.shots.length} Clips · {reel.totalDurationSec}s Total)
            </h4>
            <div className="space-y-1.5">
              {reel.shots.map((shot, idx) => (
                <button
                  key={shot.id}
                  type="button"
                  onClick={() => setActiveShotIdx(idx)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                    idx === activeShotIdx
                      ? 'border-cyan-400/60 bg-cyan-500/15 text-white'
                      : 'border-white/10 bg-slate-950/80 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white/10 text-[11px] font-bold">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold">{shot.overlayHeadline}</p>
                      <p className="truncate text-[11px] text-slate-400">{shot.captionLine}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        shot.mediaType === 'video'
                          ? 'bg-violet-500/20 text-violet-200'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {shot.mediaType === 'video' ? 'Veo Motion' : '360° Pan'}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">{shot.durationSec}s</span>
                    <Play className="h-3 w-3 text-cyan-400" />
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-slate-950/90 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                <span>Ready-to-Post Social Caption &amp; Hashtags ({language.toUpperCase()})</span>
              </span>
              <button
                type="button"
                onClick={() => copyText('caption', reel.captionCopy)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-white/10"
              >
                {copiedKey === 'caption' ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy Post</span>
                  </>
                )}
              </button>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-300">
              {reel.captionCopy}
            </pre>
          </div>
        </div>
      </div>
    </div>
  )
}
