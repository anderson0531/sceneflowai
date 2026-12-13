'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import {
  ArrowLeft,
  Briefcase,
  ChevronUp,
  Clapperboard,
  Compass,
  Film,
  FolderOpen,
  LayoutDashboard,
  Library,
  Maximize2,
  Minimize2,
  Search,
  Sparkles,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { SceneFlowStudioBrand } from '@/components/layout/SceneFlowStudioBrand'
import { getLandingLocalePath } from '@/i18n/locale'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import {
  openPrelaunchAccessModal,
  PrelaunchAccessModal,
} from '@/components/landing/PrelaunchAccessModal'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import {
  buildFlatWalkthroughSequence,
  buildWalkthroughHref,
  getWalkthroughHotspot,
  getWalkthroughScreen,
  getWalkthroughStats,
  getWalkthroughSubScreen,
  stepWalkthroughCursor,
  WALKTHROUGH_SCREENS,
  type WalkthroughHotspot,
  type WalkthroughScreenId,
  type WalkthroughSearchHit,
} from '@/config/walkthrough/catalog'
import {
  normalizeWalkthroughAudioLocale,
  type WalkthroughAudioLocaleId,
} from '@/config/walkthrough/walkthroughAudioManifest'
import walkthroughNarrationScripts from '@/config/walkthrough/walkthroughNarrationScripts.json'
import { InteractiveScreenCanvas } from './InteractiveScreenCanvas'
import { HotspotInspectorPanel } from './HotspotInspectorPanel'
import { GlobalControlSearchModal } from './GlobalControlSearchModal'
import {
  useWalkthroughNarration,
  type NarrationSpeed,
  type WalkthroughPlaybackMode,
} from './useWalkthroughNarration'

const AUTO_TOUR_SILENT_INTERVAL_MS = 8500
const AUTO_TOUR_TICK_MS = 120
const NARRATION_SPEEDS: readonly NarrationSpeed[] = [1, 1.15, 1.3]

const SCREEN_ICONS: Record<WalkthroughScreenId, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  projects: FolderOpen,
  'series-room': Library,
  'producer-team': Briefcase,
  'blueprint-room': Compass,
  'production-stage': Clapperboard,
  'screening-room': Film,
}

const LOCALIZED_SCRIPTS = walkthroughNarrationScripts as Record<
  WalkthroughAudioLocaleId,
  Record<string, string>
>

export interface WalkthroughAtlasClientProps {
  initialScreenId: WalkthroughScreenId
  initialSubScreenId?: string
  initialPin?: string
  initialMode?: 'explore' | 'tour'
  initialSearchQuery?: string
  /**
   * When true, renders as a sleek inline explorer inside `#key-features` without
   * duplicating the site header, prelaunch modal, or mutating the landing page URL.
   */
  embedded?: boolean
  /** Optional callback to collapse the inline Atlas section back to its compact preview bar */
  onCollapse?: () => void
}

export function WalkthroughAtlasClient({
  initialScreenId,
  initialSubScreenId,
  initialPin,
  initialMode = 'explore',
  initialSearchQuery,
  embedded = false,
  onCollapse,
}: WalkthroughAtlasClientProps) {
  const locale = useLocale()
  const homeHref = getLandingLocalePath(locale)
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const signupUrl = getSignupUrlForTier('explorer')

  const [audioLocale, setAudioLocale] = useState<WalkthroughAudioLocaleId>(() =>
    normalizeWalkthroughAudioLocale(locale)
  )
  const [screenId, setScreenId] = useState<WalkthroughScreenId>(initialScreenId)
  const [subScreenId, setSubScreenId] = useState<string>(() => {
    const initialScreen = getWalkthroughScreen(initialScreenId)
    return getWalkthroughSubScreen(initialScreen, initialSubScreenId).id
  })
  const [hotspotId, setHotspotId] = useState<string>(() => {
    const initialScreen = getWalkthroughScreen(initialScreenId)
    const initialSub = getWalkthroughSubScreen(initialScreen, initialSubScreenId)
    return getWalkthroughHotspot(initialSub, initialPin).id
  })
  const [autoTourActive, setAutoTourActive] = useState<boolean>(initialMode === 'tour')
  const [narrationEnabled, setNarrationEnabled] = useState<boolean>(true)
  const [singlePinSpeaking, setSinglePinSpeaking] = useState<boolean>(false)
  const [narrationSpeed, setNarrationSpeed] = useState<NarrationSpeed>(1)
  const [seekNonce, setSeekNonce] = useState<number>(0)
  const [silentTourElapsedMs, setSilentTourElapsedMs] = useState<number>(0)
  const [searchOpen, setSearchOpen] = useState<boolean>(Boolean(initialSearchQuery))
  const [inlineFullViewport, setInlineFullViewport] = useState<boolean>(false)

  // Allow Escape to exit in-page full-viewport view without leaving the landing page
  useEffect(() => {
    if (!inlineFullViewport) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !searchOpen) {
        setInlineFullViewport(false)
      }
    }
    window.addEventListener('keydown', onEsc)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onEsc)
    }
  }, [inlineFullViewport, searchOpen])

  const stats = useMemo(() => getWalkthroughStats(), [])
  const flatSequence = useMemo(() => buildFlatWalkthroughSequence(), [])

  // Flat list of sub-screens in order for instant next-chapter preloading & advancement
  const flatSubScreens = useMemo(() => {
    const list: { screenId: WalkthroughScreenId; subScreenId: string; firstPinId: string }[] = []
    for (const s of WALKTHROUGH_SCREENS) {
      for (const sub of s.subScreens) {
        list.push({
          screenId: s.id,
          subScreenId: sub.id,
          firstPinId: sub.hotspots[0].id,
        })
      }
    }
    return list
  }, [])

  const activeScreen = useMemo(() => getWalkthroughScreen(screenId), [screenId])
  const activeSubScreen = useMemo(
    () => getWalkthroughSubScreen(activeScreen, subScreenId),
    [activeScreen, subScreenId]
  )
  const activeHotspot = useMemo(
    () => getWalkthroughHotspot(activeSubScreen, hotspotId),
    [activeSubScreen, hotspotId]
  )

  const flatIndex = useMemo(() => {
    const idx = flatSequence.findIndex(
      (c) =>
        c.screen.id === activeScreen.id &&
        c.subScreen.id === activeSubScreen.id &&
        c.hotspot.id === activeHotspot.id
    )
    return idx >= 0 ? idx : 0
  }, [flatSequence, activeScreen.id, activeSubScreen.id, activeHotspot.id])

  const nextSubScreenEntry = useMemo(() => {
    const idx = flatSubScreens.findIndex(
      (item) => item.screenId === activeScreen.id && item.subScreenId === activeSubScreen.id
    )
    if (idx === -1) return flatSubScreens[0]
    return flatSubScreens[(idx + 1) % flatSubScreens.length]
  }, [flatSubScreens, activeScreen.id, activeSubScreen.id])

  const activeLocalizedCaption = useMemo(() => {
    return (
      LOCALIZED_SCRIPTS[audioLocale]?.[activeHotspot.id] ??
      LOCALIZED_SCRIPTS.en?.[activeHotspot.id] ??
      activeHotspot.howItWorks
    )
  }, [audioLocale, activeHotspot.id, activeHotspot.howItWorks])

  // Sync external initialScreenId/initialSubScreenId changes when embedded inside #key-features
  useEffect(() => {
    if (!embedded) return
    const nextScreen = getWalkthroughScreen(initialScreenId)
    const nextSub = getWalkthroughSubScreen(nextScreen, initialSubScreenId)
    const nextPin = getWalkthroughHotspot(nextSub, initialPin)
    setScreenId(nextScreen.id)
    setSubScreenId(nextSub.id)
    setHotspotId(nextPin.id)
    setSinglePinSpeaking(false)
    setSilentTourElapsedMs(0)
  }, [embedded, initialScreenId, initialSubScreenId, initialPin])

  // Keep browser URL cleanly synced on standalone /walkthrough route (never mutate landing URL when embedded)
  useEffect(() => {
    if (embedded || typeof window === 'undefined') return
    const nextHref = buildWalkthroughHref(activeScreen.id, activeSubScreen.id, {
      pin: activeHotspot.id,
      mode: autoTourActive ? 'tour' : 'explore',
    })
    const current = `${window.location.pathname}${window.location.search}`
    if (current !== nextHref) {
      window.history.replaceState(null, '', nextHref)
    }
  }, [embedded, activeScreen.id, activeSubScreen.id, activeHotspot.id, autoTourActive])

  const selectScreen = useCallback((nextScreenId: WalkthroughScreenId) => {
    const nextScreen = getWalkthroughScreen(nextScreenId)
    const firstSub = nextScreen.subScreens[0]
    setScreenId(nextScreen.id)
    setSubScreenId(firstSub.id)
    setHotspotId(firstSub.hotspots[0].id)
    setSinglePinSpeaking(false)
    setSilentTourElapsedMs(0)
    setSeekNonce((n) => n + 1)
  }, [])

  const selectSubScreen = useCallback(
    (nextSubId: string) => {
      const nextSub = getWalkthroughSubScreen(activeScreen, nextSubId)
      setSubScreenId(nextSub.id)
      setHotspotId(nextSub.hotspots[0].id)
      setSinglePinSpeaking(false)
      setSilentTourElapsedMs(0)
      setSeekNonce((n) => n + 1)
    },
    [activeScreen]
  )

  const selectHotspot = useCallback((nextHotspot: WalkthroughHotspot) => {
    setHotspotId(nextHotspot.id)
    setSinglePinSpeaking(false)
    setSilentTourElapsedMs(0)
    setSeekNonce((n) => n + 1)
  }, [])

  const stepControl = useCallback(
    (delta: 1 | -1) => {
      const cursor = stepWalkthroughCursor(
        activeScreen.id,
        activeSubScreen.id,
        activeHotspot.id,
        delta
      )
      setScreenId(cursor.screen.id)
      setSubScreenId(cursor.subScreen.id)
      setHotspotId(cursor.hotspot.id)
      setSinglePinSpeaking(false)
      setSilentTourElapsedMs(0)
      setSeekNonce((n) => n + 1)
    },
    [activeScreen.id, activeSubScreen.id, activeHotspot.id]
  )

  const playbackMode: WalkthroughPlaybackMode = useMemo(() => {
    if (!narrationEnabled) return 'off'
    if (autoTourActive) return 'tour'
    if (singlePinSpeaking) return 'single'
    return 'off'
  }, [narrationEnabled, autoTourActive, singlePinSpeaking])

  // Called by continuous Guided Tour audio as time crosses into the next pin
  const handleCueHotspotChange = useCallback((cuePinId: string) => {
    setHotspotId(cuePinId)
  }, [])

  // Called when a sub-screen chapter MP3 ends during Guided Tour -> advance to next sub-screen
  const handleChapterEnded = useCallback(() => {
    if (!nextSubScreenEntry) return
    setScreenId(nextSubScreenEntry.screenId)
    setSubScreenId(nextSubScreenEntry.subScreenId)
    setHotspotId(nextSubScreenEntry.firstPinId)
    setSeekNonce((n) => n + 1)
  }, [nextSubScreenEntry])

  const handleSingleEnded = useCallback(() => {
    setSinglePinSpeaking(false)
  }, [])

  const narration = useWalkthroughNarration({
    subScreenId: activeSubScreen.id,
    nextSubScreenId: nextSubScreenEntry?.subScreenId,
    hotspotId: activeHotspot.id,
    audioLocale,
    playbackMode,
    speed: narrationSpeed,
    seekNonce,
    onCueHotspotChange: handleCueHotspotChange,
    onChapterEnded: handleChapterEnded,
    onSingleEnded: handleSingleEnded,
  })

  // Silent reading-timer ticker ONLY when Auto-Tour is running with voice muted
  useEffect(() => {
    if (!autoTourActive || narrationEnabled) {
      setSilentTourElapsedMs(0)
      return
    }
    const timer = window.setInterval(() => {
      setSilentTourElapsedMs((prev) => {
        const next = prev + AUTO_TOUR_TICK_MS
        if (next >= AUTO_TOUR_SILENT_INTERVAL_MS) {
          stepControl(1)
          return 0
        }
        return next
      })
    }, AUTO_TOUR_TICK_MS)
    return () => window.clearInterval(timer)
  }, [autoTourActive, narrationEnabled, stepControl])

  // Global keyboard shortcuts (standalone /walkthrough only so we never hijack landing page typing/scrolling)
  useEffect(() => {
    if (embedded) return
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen((v) => !v)
        return
      }
      if (isInput || searchOpen) return

      if (event.key === '/') {
        event.preventDefault()
        setSearchOpen(true)
        return
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        stepControl(1)
        return
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        stepControl(-1)
        return
      }
      if (/^[1-9]$/.test(event.key)) {
        const pinNum = Number.parseInt(event.key, 10)
        const match = activeSubScreen.hotspots.find((h) => h.number === pinNum)
        if (match) {
          event.preventDefault()
          selectHotspot(match)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [embedded, searchOpen, stepControl, activeSubScreen.hotspots, selectHotspot])

  const handleSelectSearchHit = useCallback((hit: WalkthroughSearchHit) => {
    setScreenId(hit.screenId)
    setSubScreenId(hit.subScreenId)
    setHotspotId(hit.hotspot.id)
    setAutoTourActive(false)
    setSinglePinSpeaking(false)
    setSilentTourElapsedMs(0)
    setSeekNonce((n) => n + 1)
  }, [])

  const handleCopyDeepLink = useCallback(() => {
    if (typeof window === 'undefined') return
    const url = `${window.location.origin}${buildWalkthroughHref(
      activeScreen.id,
      activeSubScreen.id,
      { pin: activeHotspot.id }
    )}`
    navigator.clipboard?.writeText(url).catch(() => {})
  }, [activeScreen.id, activeSubScreen.id, activeHotspot.id])

  const handleToggleAutoTour = useCallback(() => {
    setAutoTourActive((prev) => {
      const next = !prev
      if (next) {
        setSinglePinSpeaking(false)
        setSeekNonce((n) => n + 1)
      } else {
        setSinglePinSpeaking(false)
      }
      return next
    })
  }, [])

  const handleToggleNarrationEnabled = useCallback(() => {
    setNarrationEnabled((prev) => {
      const next = !prev
      if (!next) {
        setSinglePinSpeaking(false)
        narration.stop()
      } else if (autoTourActive) {
        setSeekNonce((n) => n + 1)
      }
      return next
    })
  }, [narration, autoTourActive])

  const handlePlaySingleNarration = useCallback(() => {
    setNarrationEnabled(true)
    setSinglePinSpeaking(true)
    setSeekNonce((n) => n + 1)
  }, [])

  const handleReplayNarration = useCallback(() => {
    setNarrationEnabled(true)
    if (!autoTourActive) {
      setSinglePinSpeaking(true)
    }
    setSeekNonce((n) => n + 1)
  }, [autoTourActive])

  const handleChangeAudioLocale = useCallback((nextLoc: WalkthroughAudioLocaleId) => {
    setAudioLocale(nextLoc)
    setSeekNonce((n) => n + 1)
  }, [])

  const handleCycleNarrationSpeed = useCallback(() => {
    setNarrationSpeed((cur) => {
      const idx = NARRATION_SPEEDS.indexOf(cur)
      return NARRATION_SPEEDS[(idx + 1) % NARRATION_SPEEDS.length]
    })
  }, [])

  const effectiveProgressPct =
    playbackMode !== 'off'
      ? narration.progressPct
      : (silentTourElapsedMs / AUTO_TOUR_SILENT_INTERVAL_MS) * 100

  if (embedded) {
    return (
      <div
        className={cn(
          'space-y-4 text-left',
          inlineFullViewport &&
            'fixed inset-0 z-[105] overflow-y-auto bg-slate-950/98 px-4 py-5 backdrop-blur-md sm:px-6 lg:px-8'
        )}
      >
        <div className={cn(inlineFullViewport && 'mx-auto max-w-[1600px] space-y-4')}>
        {/* Clean Top 7-Screen Pill Bar + Search, In-Page Full View & Hide Atlas Controls */}
        <div className="rounded-2xl border border-slate-800/90 bg-slate-900/75 p-3.5 sm:p-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <nav
              aria-label="SceneFlow Studio Screens"
              className="flex flex-wrap items-center gap-1.5"
            >
              {WALKTHROUGH_SCREENS.map((screen) => {
                const Icon = SCREEN_ICONS[screen.id]
                const isSelected = screen.id === activeScreen.id
                return (
                  <button
                    key={screen.id}
                    type="button"
                    onClick={() => selectScreen(screen.id)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                      isSelected
                        ? 'border-cyan-400/60 bg-cyan-500/15 text-white shadow-sm shadow-cyan-500/15'
                        : 'border-slate-800 bg-slate-950/75 text-slate-300 hover:border-slate-700 hover:text-white'
                    )}
                  >
                    <Icon
                      className={cn(
                        'h-3.5 w-3.5 shrink-0',
                        isSelected ? 'text-cyan-300' : 'text-slate-400'
                      )}
                      aria-hidden
                    />
                    <span>{screen.shortTitle}</span>
                    <span className="rounded-md bg-slate-900/90 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-400">
                      {screen.subScreens.length}
                    </span>
                  </button>
                )
              })}
            </nav>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-950/80 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-cyan-400/50 hover:text-white cursor-pointer"
              >
                <Search className="h-3.5 w-3.5 text-cyan-400" aria-hidden />
                <span>Search {stats.hotspotCount} controls</span>
              </button>
              <button
                type="button"
                onClick={() => setInlineFullViewport((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-950/80 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition-colors hover:border-cyan-400/60 hover:bg-cyan-500/10 cursor-pointer"
                title={
                  inlineFullViewport
                    ? 'Exit full view back to landing section'
                    : 'Expand Atlas to full viewport without leaving this page'
                }
              >
                {inlineFullViewport ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" aria-hidden />
                    <span>Exit Full View</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden />
                    <span>Expand View</span>
                  </>
                )}
              </button>
              {onCollapse ? (
                <button
                  type="button"
                  onClick={() => {
                    setInlineFullViewport(false)
                    setAutoTourActive(false)
                    setSinglePinSpeaking(false)
                    narration.stop()
                    onCollapse()
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-950/80 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:border-slate-500 hover:text-white cursor-pointer"
                  title="Collapse Interactive Studio Atlas"
                >
                  <span>Hide Atlas</span>
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden />
                </button>
              ) : null}
            </div>
          </div>

          {/* Sub-Screen Tabs + Active Workspace Summary */}
          <div className="mt-3.5 border-t border-slate-800/80 pt-3.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-white sm:text-lg">
                  {activeScreen.title} —{' '}
                  <span className="text-cyan-300">{activeSubScreen.title}</span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-400 sm:text-sm">
                  {activeSubScreen.subtitle}
                </p>
              </div>
              <span
                className={cn(
                  'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                  activeScreen.accentBadgeClass
                )}
              >
                {activeScreen.badge}
              </span>
            </div>

            <div
              role="tablist"
              aria-label={`${activeScreen.title} sub-screens`}
              className="mt-3 flex flex-wrap gap-1.5"
            >
              {activeScreen.subScreens.map((sub, idx) => {
                const isActive = sub.id === activeSubScreen.id
                return (
                  <button
                    key={sub.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => selectSubScreen(sub.id)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer',
                      isActive
                        ? 'border-cyan-400/60 bg-cyan-500/15 text-white'
                        : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    )}
                  >
                    <span className="text-[10px] font-bold text-slate-500">{idx + 1}.</span>
                    <span>{sub.shortTitle}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Spacious 2-Column Stage (~70% Interactive Canvas + ~30% Guided Tour Inspector) */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_384px] lg:items-start">
          <div className="min-w-0">
            <InteractiveScreenCanvas
              subScreen={activeSubScreen}
              roomLabel={activeScreen.title}
              activeHotspot={activeHotspot}
              onSelectHotspot={selectHotspot}
              autoTourActive={autoTourActive}
              isNarrating={narration.isSpeaking}
              narrationCaption={activeLocalizedCaption}
              locale={audioLocale}
            />
          </div>

          <div className="min-w-0 lg:sticky lg:top-24">
            <HotspotInspectorPanel
              screen={activeScreen}
              subScreen={activeSubScreen}
              hotspot={activeHotspot}
              flatIndex={flatIndex}
              totalHotspots={flatSequence.length}
              autoTourActive={autoTourActive}
              autoTourProgressPct={effectiveProgressPct}
              onToggleAutoTour={handleToggleAutoTour}
              audioLocale={audioLocale}
              localizedCaption={activeLocalizedCaption}
              narrationEnabled={narrationEnabled}
              isNarrationLoading={narration.isLoading}
              isNarrating={narration.isSpeaking}
              narrationSpeed={narrationSpeed}
              onChangeAudioLocale={handleChangeAudioLocale}
              onToggleNarrationEnabled={handleToggleNarrationEnabled}
              onPlaySingleNarration={handlePlaySingleNarration}
              onReplayNarration={handleReplayNarration}
              onCycleNarrationSpeed={handleCycleNarrationSpeed}
              onPrev={() => stepControl(-1)}
              onNext={() => stepControl(1)}
              onCopyDeepLink={handleCopyDeepLink}
              primaryCtaHref={signupUrl}
              primaryCtaLabel={prelaunchOnly ? 'Request Early Access' : 'Try This in SceneFlow'}
              onPrimaryCtaClick={
                prelaunchOnly
                  ? () =>
                      openPrelaunchAccessModal({
                        source: `walkthrough_${activeScreen.id}`,
                      })
                  : undefined
              }
            />
          </div>
        </div>
        </div>

        <GlobalControlSearchModal
          open={searchOpen}
          initialQuery={initialSearchQuery}
          onClose={() => setSearchOpen(false)}
          onSelectHit={handleSelectSearchHit}
        />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white overflow-x-clip">
      {/* Slim Full-Width Studio Atlas Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex min-h-16 max-w-[1680px] flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <SceneFlowStudioBrand href={homeHref} />
            <span className="hidden h-5 w-px bg-slate-800 sm:block" aria-hidden />
            <div className="hidden min-w-0 sm:block">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-300">
                Interactive Studio Atlas
              </p>
              <p className="text-[11px] text-slate-400">
                {stats.screenCount} Core Screens · {stats.subScreenCount} Workspaces ·{' '}
                {stats.hotspotCount} Controls · 7 Languages
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700/90 bg-slate-900/90 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-cyan-400/50 hover:text-white cursor-pointer sm:px-3"
            >
              <Search className="h-3.5 w-3.5 text-cyan-400" aria-hidden />
              <span className="hidden sm:inline">Search controls…</span>
              <kbd className="hidden rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 md:inline">
                ⌘K
              </kbd>
            </button>

            <Link
              href={`${homeHref}#key-features`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:border-slate-700 hover:text-white sm:px-3"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              <span className="hidden md:inline">Back to Overview</span>
            </Link>

            {prelaunchOnly ? (
              <button
                type="button"
                onClick={() => openPrelaunchAccessModal({ source: 'walkthrough_header' })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-lg transition-opacity hover:opacity-90 cursor-pointer sm:px-3.5"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                <span>Request Access</span>
              </button>
            ) : (
              <Link
                href={signupUrl}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-lg transition-opacity hover:opacity-90 sm:px-3.5"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                <span>Start Free</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Atlas Body: Responsive 1-col (<lg), 2-col (lg), 3-col (xl+) */}
      <div className="mx-auto max-w-[1680px] px-4 py-5 sm:px-6 lg:py-6">
        {/* Mobile & Tablet Horizontal 7-Screen Selector (< lg) */}
        <nav
          aria-label="SceneFlow Studio Screens"
          className="mb-4 flex gap-2 overflow-x-auto pb-2 lg:hidden"
        >
          {WALKTHROUGH_SCREENS.map((screen) => {
            const Icon = SCREEN_ICONS[screen.id]
            const isSelected = screen.id === activeScreen.id
            return (
              <button
                key={screen.id}
                type="button"
                onClick={() => selectScreen(screen.id)}
                className={cn(
                  'flex shrink-0 flex-col items-start gap-1 rounded-xl border px-3 py-2 text-left transition-all cursor-pointer min-w-[148px]',
                  isSelected
                    ? 'border-cyan-400/60 bg-slate-800/95 text-white shadow'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                    <Icon className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden />
                    <span>{screen.shortTitle}</span>
                  </span>
                  <span className="rounded-full bg-slate-950/90 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
                    {screen.subScreens.length}
                  </span>
                </div>
                <span className="text-[11px] leading-tight text-slate-400">
                  {screen.badge}
                </span>
              </button>
            )
          })}
        </nav>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[268px_minmax(0,1fr)] xl:grid-cols-[276px_minmax(0,1fr)_364px] 2xl:grid-cols-[292px_minmax(0,1fr)_384px] lg:items-start">
          {/* Desktop Left Rail: Generous Fixed Width — Zero Cropped Titles or Descriptions */}
          <aside className="hidden lg:block lg:sticky lg:top-20">
            <p className="mb-2.5 px-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">
              7 Studio Screens
            </p>
            <nav aria-label="SceneFlow Studio Screens" className="space-y-1.5">
              {WALKTHROUGH_SCREENS.map((screen) => {
                const Icon = SCREEN_ICONS[screen.id]
                const isSelected = screen.id === activeScreen.id
                return (
                  <button
                    key={screen.id}
                    type="button"
                    onClick={() => selectScreen(screen.id)}
                    className={cn(
                      'group flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer',
                      isSelected
                        ? 'border-cyan-400/50 bg-slate-900 text-white shadow-lg shadow-cyan-500/10'
                        : 'border-transparent bg-transparent text-slate-300 hover:border-slate-800 hover:bg-slate-900/60 hover:text-white'
                    )}
                  >
                    <div
                      className={cn(
                        'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs',
                        isSelected
                          ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-300'
                          : 'border-slate-800 bg-slate-900 text-slate-400 group-hover:text-slate-200'
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="whitespace-normal text-sm font-semibold leading-snug text-white">
                          {screen.shortTitle}
                        </p>
                        <span
                          className={cn(
                            'mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums',
                            isSelected
                              ? 'bg-cyan-500/20 text-cyan-200'
                              : 'bg-slate-900 text-slate-400'
                          )}
                        >
                          {screen.subScreens.length}
                        </span>
                      </div>
                      <p className="mt-0.5 whitespace-normal text-xs leading-snug text-slate-400">
                        {screen.badge}
                      </p>
                    </div>
                  </button>
                )
              })}
            </nav>

            <div className="mt-5 rounded-xl border border-slate-800/80 bg-slate-900/40 p-3.5 text-[11px] text-slate-400">
              <p className="font-semibold text-slate-300">Keyboard Shortcuts</p>
              <ul className="mt-2 space-y-1.5">
                <li className="flex items-center justify-between gap-2">
                  <span>Step Controls</span>
                  <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">← / →</kbd>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span>Jump to Pin</span>
                  <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">1 – 9</kbd>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span>Search All</span>
                  <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">⌘K</kbd>
                </li>
              </ul>
            </div>
          </aside>

          {/* Center Column: Screen Header + Sub-Screen Tabs + Interactive Canvas */}
          <main className="min-w-0 space-y-4">
            {/* Active Screen Intro Strip */}
            <div className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                    activeScreen.accentBadgeClass
                  )}
                >
                  Screen {activeScreen.order} of {WALKTHROUGH_SCREENS.length} · {activeScreen.badge}
                </span>
                <code className="rounded-md border border-slate-800 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-400 break-all">
                  {activeScreen.routeHint}
                </code>
              </div>
              <h1 className="mt-2.5 text-lg font-bold tracking-tight text-white sm:text-2xl">
                {activeScreen.title} —{' '}
                <span className="text-cyan-300">{activeSubScreen.title}</span>
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-400 sm:text-sm">
                {activeSubScreen.subtitle}
              </p>

              {/* Sub-Screen Tab Strip */}
              <div
                role="tablist"
                aria-label={`${activeScreen.title} sub-screens`}
                className="mt-4 flex flex-wrap gap-1.5"
              >
                {activeScreen.subScreens.map((sub, idx) => {
                  const isActive = sub.id === activeSubScreen.id
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => selectSubScreen(sub.id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                        isActive
                          ? 'border-cyan-400/60 bg-cyan-500/15 text-white shadow-sm'
                          : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      )}
                    >
                      <span className="text-[10px] font-bold text-slate-500">{idx + 1}.</span>
                      <span>{sub.shortTitle}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Interactive Annotated Canvas */}
            <InteractiveScreenCanvas
              subScreen={activeSubScreen}
              roomLabel={activeScreen.title}
              activeHotspot={activeHotspot}
              onSelectHotspot={selectHotspot}
              autoTourActive={autoTourActive}
              isNarrating={narration.isSpeaking}
              narrationCaption={activeLocalizedCaption}
              locale={audioLocale}
            />
          </main>

          {/* Right Column: Docked Control Inspector (below canvas on lg, right rail on xl+) */}
          <div className="min-w-0 lg:col-start-2 xl:col-start-auto xl:sticky xl:top-20">
            <HotspotInspectorPanel
              screen={activeScreen}
              subScreen={activeSubScreen}
              hotspot={activeHotspot}
              flatIndex={flatIndex}
              totalHotspots={flatSequence.length}
              autoTourActive={autoTourActive}
              autoTourProgressPct={effectiveProgressPct}
              onToggleAutoTour={handleToggleAutoTour}
              audioLocale={audioLocale}
              localizedCaption={activeLocalizedCaption}
              narrationEnabled={narrationEnabled}
              isNarrationLoading={narration.isLoading}
              isNarrating={narration.isSpeaking}
              narrationSpeed={narrationSpeed}
              onChangeAudioLocale={handleChangeAudioLocale}
              onToggleNarrationEnabled={handleToggleNarrationEnabled}
              onPlaySingleNarration={handlePlaySingleNarration}
              onReplayNarration={handleReplayNarration}
              onCycleNarrationSpeed={handleCycleNarrationSpeed}
              onPrev={() => stepControl(-1)}
              onNext={() => stepControl(1)}
              onCopyDeepLink={handleCopyDeepLink}
              primaryCtaHref={signupUrl}
              primaryCtaLabel={prelaunchOnly ? 'Request Early Access' : 'Try This in SceneFlow'}
              onPrimaryCtaClick={
                prelaunchOnly
                  ? () =>
                      openPrelaunchAccessModal({
                        source: `walkthrough_${activeScreen.id}`,
                      })
                  : undefined
              }
            />
          </div>
        </div>
      </div>

      {/* Prelaunch Access Modal when prelaunch gate is active */}
      {prelaunchOnly ? <PrelaunchAccessModal /> : null}

      {/* Cmd+K Global Control Search Modal */}
      <GlobalControlSearchModal
        open={searchOpen}
        initialQuery={initialSearchQuery}
        onClose={() => setSearchOpen(false)}
        onSelectHit={handleSelectSearchHit}
      />
    </div>
  )
}
