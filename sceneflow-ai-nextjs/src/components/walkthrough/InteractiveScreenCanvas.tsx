'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Eye,
  EyeOff,
  Film,
  MapPin,
  Maximize2,
  Minimize2,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { InsetRoomTourPlayer } from '@/components/landing/InsetRoomTourPlayer'
import {
  resolveWalkthroughScreenshot,
  type WalkthroughHotspot,
  type WalkthroughSubScreen,
} from '@/config/walkthrough/catalog'

export interface InteractiveScreenCanvasProps {
  subScreen: WalkthroughSubScreen
  roomLabel: string
  activeHotspot: WalkthroughHotspot
  onSelectHotspot: (hotspot: WalkthroughHotspot) => void
  /** When true, automatically zooms & pans smoothly to the active hotspot */
  autoTourActive: boolean
  /** True while the studio narrator is actively speaking the current hotspot */
  isNarrating?: boolean
  /** Optional localized spoken subtitle line shown in the floating caption pill */
  narrationCaption?: string
  locale?: string
}

export function InteractiveScreenCanvas({
  subScreen,
  roomLabel,
  activeHotspot,
  onSelectHotspot,
  autoTourActive,
  isNarrating = false,
  narrationCaption,
  locale = 'en',
}: InteractiveScreenCanvasProps) {
  const [viewMode, setViewMode] = useState<'map' | 'video'>('map')
  const [spotlightEnabled, setSpotlightEnabled] = useState<boolean>(true)
  const [focusZoom, setFocusZoom] = useState<boolean>(false)
  const [hoveredPinId, setHoveredPinId] = useState<string | null>(null)
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const scrollHostRef = useRef<HTMLDivElement | null>(null)

  const media = useMemo(
    () => resolveWalkthroughScreenshot(subScreen, locale),
    [subScreen, locale]
  )

  // Reset to map mode whenever sub-screen changes if no video room exists
  useEffect(() => {
    if (!subScreen.videoRoomId && viewMode === 'video') {
      setViewMode('map')
    }
  }, [subScreen.videoRoomId, viewMode])

  // Track fullscreen changes cleanly
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  // For tall scrollable captures, smoothly bring active hotspot vertically into view
  useEffect(() => {
    if (subScreen.aspectMode !== 'tall-scroll' || viewMode !== 'map') return
    const host = scrollHostRef.current
    if (!host) return
    const targetTop = Math.max(
      0,
      (activeHotspot.yPct / 100) * host.scrollHeight - host.clientHeight * 0.45
    )
    host.scrollTo({ top: targetTop, behavior: 'smooth' })
  }, [activeHotspot.id, activeHotspot.yPct, subScreen.aspectMode, subScreen.id, viewMode])

  const toggleFullscreen = async () => {
    const el = containerRef.current
    if (!el) return
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else if (el.requestFullscreen) {
        await el.requestFullscreen()
      }
    } catch {
      // Ignore fullscreen denial on unsupported browsers
    }
  }

  // Camera zoom/pan calculation for standard 16:9 captures
  const shouldZoom =
    viewMode === 'map' &&
    subScreen.aspectMode === '16/9' &&
    (focusZoom || autoTourActive)

  const zoomScale = shouldZoom ? (activeHotspot.tourZoom ?? 1.38) : 1
  const transformOrigin = `${activeHotspot.xPct}% ${activeHotspot.yPct}%`

  const rect = activeHotspot.spotlight
  const rightPct = Math.max(0, 100 - rect.leftPct - rect.widthPct)
  const bottomPct = Math.max(0, 100 - rect.topPct - rect.heightPct)

  return (
    <div
      ref={containerRef}
      className={cn(
        'flex flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-950 shadow-2xl',
        isFullscreen && 'h-screen w-screen rounded-none border-none'
      )}
    >
      {/* Top Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-900/90 px-3.5 py-2.5 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
            <MapPin className="h-3 w-3" aria-hidden />
            {subScreen.hotspots.length} Controls
          </span>
          {subScreen.isLiveCapture ? (
            <span className="hidden items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 sm:inline-flex">
              <Sparkles className="h-3 w-3" aria-hidden />
              {media.isLocalized ? '5K Localized Capture' : 'High-DPI Studio Capture'}
            </span>
          ) : (
            <span className="hidden items-center gap-1 rounded-full border border-slate-700 bg-slate-800/70 px-2.5 py-0.5 text-[11px] font-medium text-slate-300 sm:inline-flex">
              Interactive Control Map
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Optional Interactive Map <-> 7-Lang Video Overview Switch */}
          {subScreen.videoRoomId ? (
            <div className="flex items-center rounded-lg border border-slate-700/80 bg-slate-950/70 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('map')}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer',
                  viewMode === 'map'
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-white'
                )}
              >
                <MapPin className="h-3 w-3" aria-hidden />
                Map
              </button>
              <button
                type="button"
                onClick={() => setViewMode('video')}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer',
                  viewMode === 'video'
                    ? 'bg-violet-500/25 text-violet-200'
                    : 'text-slate-400 hover:text-white'
                )}
              >
                <Film className="h-3 w-3" aria-hidden />
                7-Lang Video
              </button>
            </div>
          ) : null}

          {viewMode === 'map' ? (
            <>
              <button
                type="button"
                onClick={() => setSpotlightEnabled((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                  spotlightEnabled
                    ? 'border-violet-500/45 bg-violet-500/20 text-violet-200'
                    : 'border-slate-700 bg-slate-800/70 text-slate-400 hover:text-white'
                )}
                title="Toggle Spotlight X-Ray highlight around active control"
              >
                {spotlightEnabled ? (
                  <Eye className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden />
                )}
                <span className="hidden sm:inline">
                  Spotlight {spotlightEnabled ? 'On' : 'Off'}
                </span>
              </button>

              {subScreen.aspectMode === '16/9' ? (
                <button
                  type="button"
                  onClick={() => setFocusZoom((v) => !v)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                    shouldZoom
                      ? 'border-cyan-500/45 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:text-white'
                  )}
                  title={shouldZoom ? 'Reset zoom to fit' : 'Zoom into active control'}
                >
                  {shouldZoom ? (
                    <ZoomOut className="h-3.5 w-3.5" aria-hidden />
                  ) : (
                    <ZoomIn className="h-3.5 w-3.5" aria-hidden />
                  )}
                  <span className="hidden sm:inline">{shouldZoom ? 'Fit' : 'Zoom'}</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={toggleFullscreen}
                className="inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800/70 p-1.5 text-slate-300 transition-colors hover:text-white cursor-pointer"
                title={isFullscreen ? 'Exit fullscreen' : 'Inspect fullscreen'}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Inspect fullscreen'}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden />
                )}
              </button>
            </>
          ) : null}
        </div>
      </div>

      {/* Main Viewport: Either 7-Lang Video Overview or Interactive Annotated Canvas */}
      {viewMode === 'video' && subScreen.videoRoomId ? (
        <div className="p-3 sm:p-4 bg-slate-950">
          <InsetRoomTourPlayer
            roomId={subScreen.videoRoomId}
            roomLabel={roomLabel}
            initialLocale={locale}
          />
        </div>
      ) : (
        <div
          ref={scrollHostRef}
          className={cn(
            'relative w-full bg-slate-950 select-none',
            subScreen.aspectMode === 'tall-scroll'
              ? 'max-h-[68vh] overflow-y-auto overflow-x-hidden'
              : 'aspect-[16/9] overflow-hidden',
            isFullscreen && 'flex-1 max-h-none'
          )}
        >
          <div
            className="relative w-full transition-transform duration-700 ease-out will-change-transform"
            style={
              subScreen.aspectMode === '16/9'
                ? {
                    height: '100%',
                    transform: `scale(${zoomScale})`,
                    transformOrigin,
                  }
                : undefined
            }
          >
            {media.isVideoStill ? (
              <video
                src={media.src}
                muted
                playsInline
                autoPlay
                loop
                className={cn(
                  'w-full block',
                  subScreen.aspectMode === '16/9' ? 'h-full object-cover' : 'h-auto'
                )}
              />
            ) : (
              <img
                src={media.src}
                alt={`${roomLabel} — ${subScreen.title}`}
                className={cn(
                  'w-full block',
                  subScreen.aspectMode === '16/9' ? 'h-full object-cover object-top' : 'h-auto'
                )}
                draggable={false}
              />
            )}

            {/* 4-Panel Spotlight X-Ray Dim Mask (leaves active region 100% crisp & bright) */}
            {spotlightEnabled ? (
              <div className="pointer-events-none absolute inset-0 z-10 transition-all duration-300">
                {/* Top mask */}
                <div
                  className="absolute left-0 right-0 top-0 bg-slate-950/60 transition-all duration-300"
                  style={{ height: `${rect.topPct}%` }}
                />
                {/* Bottom mask */}
                <div
                  className="absolute bottom-0 left-0 right-0 bg-slate-950/60 transition-all duration-300"
                  style={{ height: `${bottomPct}%` }}
                />
                {/* Left mask */}
                <div
                  className="absolute left-0 bg-slate-950/60 transition-all duration-300"
                  style={{
                    top: `${rect.topPct}%`,
                    height: `${rect.heightPct}%`,
                    width: `${rect.leftPct}%`,
                  }}
                />
                {/* Right mask */}
                <div
                  className="absolute right-0 bg-slate-950/60 transition-all duration-300"
                  style={{
                    top: `${rect.topPct}%`,
                    height: `${rect.heightPct}%`,
                    width: `${rightPct}%`,
                  }}
                />
                {/* Glowing Spotlight Frame */}
                <div
                  className="absolute rounded-xl border-2 border-cyan-400/90 shadow-[0_0_0_1px_rgba(34,211,238,0.45),0_0_28px_rgba(34,211,238,0.35)] transition-all duration-300"
                  style={{
                    left: `${rect.leftPct}%`,
                    top: `${rect.topPct}%`,
                    width: `${rect.widthPct}%`,
                    height: `${rect.heightPct}%`,
                  }}
                />
              </div>
            ) : null}

            {/* Interactive Vector Numbered Hotspot Pins */}
            {subScreen.hotspots.map((hotspot) => {
              const isActive = hotspot.id === activeHotspot.id
              const isHovered = hotspot.id === hoveredPinId
              const showTooltipRight = hotspot.xPct < 65
              return (
                <div
                  key={hotspot.id}
                  className={cn(
                    'absolute -translate-x-1/2 -translate-y-1/2',
                    isActive ? 'z-30' : isHovered ? 'z-30' : 'z-20'
                  )}
                  style={{
                    left: `${hotspot.xPct}%`,
                    top: `${hotspot.yPct}%`,
                  }}
                >
                  {isActive ? (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute -inset-2 rounded-full bg-cyan-400/35 animate-ping"
                    />
                  ) : null}

                  <button
                    type="button"
                    onClick={() => onSelectHotspot(hotspot)}
                    onMouseEnter={() => setHoveredPinId(hotspot.id)}
                    onMouseLeave={() => setHoveredPinId((cur) => (cur === hotspot.id ? null : cur))}
                    aria-label={`Control ${hotspot.number}: ${hotspot.title}`}
                    aria-pressed={isActive}
                    className={cn(
                      'relative flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full border-2 text-xs font-bold shadow-lg transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300',
                      isActive
                        ? 'scale-110 border-white bg-gradient-to-br from-cyan-400 to-indigo-600 text-white shadow-cyan-500/40'
                        : 'border-white/80 bg-slate-900/90 text-slate-100 hover:scale-110 hover:border-cyan-300 hover:bg-cyan-600'
                    )}
                  >
                    {hotspot.number}
                  </button>

                  {/* Hover / Active Floating Micro-Tooltip */}
                  {isHovered && !isActive ? (
                    <div
                      className={cn(
                        'pointer-events-none absolute top-1/2 -translate-y-1/2 w-52 rounded-xl border border-slate-700/90 bg-slate-950/95 px-3 py-2 text-left shadow-2xl backdrop-blur-md',
                        showTooltipRight ? 'left-10' : 'right-10'
                      )}
                    >
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                        {hotspot.locationTag}
                      </p>
                      <p className="mt-0.5 text-xs font-semibold leading-snug text-white">
                        {hotspot.title}
                      </p>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>

          {/* Live Narration Caption Pill overlaid cleanly at bottom of viewport while speaking */}
          {isNarrating ? (
            <div className="pointer-events-none sticky bottom-3 left-0 right-0 z-40 mx-auto mt-auto flex justify-center px-4 pb-1">
              <div
                dir={locale === 'ar' ? 'rtl' : 'ltr'}
                className="inline-flex max-w-[94%] items-center gap-2.5 rounded-2xl border border-cyan-400/45 bg-slate-950/92 px-4 py-2 text-xs font-medium text-slate-100 shadow-2xl backdrop-blur-md"
              >
                <span className="inline-flex items-end gap-0.5 h-3 shrink-0" aria-hidden>
                  <span className="w-0.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="w-0.5 h-3 rounded-full bg-cyan-400 animate-pulse [animation-delay:120ms]" />
                  <span className="w-0.5 h-2 rounded-full bg-emerald-400 animate-pulse [animation-delay:240ms]" />
                </span>
                <span className="line-clamp-2 leading-snug">
                  {narrationCaption ? (
                    narrationCaption
                  ) : (
                    <>
                      <strong className="text-cyan-300">
                        {activeHotspot.number}. {activeHotspot.title}
                      </strong>
                      <span className="text-slate-300"> — {activeHotspot.locationTag}</span>
                    </>
                  )}
                </span>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Compact Control Quick-Jump Strip Below Canvas */}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 bg-slate-900/60 px-3.5 py-2.5">
        {subScreen.hotspots.map((hotspot) => {
          const isActive = hotspot.id === activeHotspot.id
          return (
            <button
              key={hotspot.id}
              type="button"
              onClick={() => {
                setViewMode('map')
                onSelectHotspot(hotspot)
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-left text-xs font-medium transition-all cursor-pointer',
                isActive
                  ? 'border-cyan-400/60 bg-cyan-500/15 text-white shadow-sm'
                  : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700 hover:text-white'
              )}
            >
              <span
                className={cn(
                  'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                  isActive ? 'bg-cyan-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                )}
              >
                {hotspot.number}
              </span>
              <span className="whitespace-normal leading-snug">{hotspot.title}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
