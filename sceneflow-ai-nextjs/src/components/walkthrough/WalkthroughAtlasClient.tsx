'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import {
  ArrowLeft,
  Briefcase,
  Clapperboard,
  Compass,
  Film,
  FolderOpen,
  LayoutDashboard,
  Library,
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
import { InteractiveScreenCanvas } from './InteractiveScreenCanvas'
import { HotspotInspectorPanel } from './HotspotInspectorPanel'
import { GlobalControlSearchModal } from './GlobalControlSearchModal'

const AUTO_TOUR_INTERVAL_MS = 8500
const AUTO_TOUR_TICK_MS = 120

const SCREEN_ICONS: Record<WalkthroughScreenId, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  projects: FolderOpen,
  'series-room': Library,
  'producer-team': Briefcase,
  'blueprint-room': Compass,
  'production-stage': Clapperboard,
  'screening-room': Film,
}

export interface WalkthroughAtlasClientProps {
  initialScreenId: WalkthroughScreenId
  initialSubScreenId?: string
  initialPin?: string
  initialMode?: 'explore' | 'tour'
  initialSearchQuery?: string
}

export function WalkthroughAtlasClient({
  initialScreenId,
  initialSubScreenId,
  initialPin,
  initialMode = 'explore',
  initialSearchQuery,
}: WalkthroughAtlasClientProps) {
  const locale = useLocale()
  const homeHref = getLandingLocalePath(locale)
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const signupUrl = getSignupUrlForTier('explorer')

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
  const [autoTourElapsedMs, setAutoTourElapsedMs] = useState<number>(0)
  const [searchOpen, setSearchOpen] = useState<boolean>(Boolean(initialSearchQuery))

  const stats = useMemo(() => getWalkthroughStats(), [])
  const flatSequence = useMemo(() => buildFlatWalkthroughSequence(), [])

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

  // Keep browser URL cleanly synced for instant deep-link sharing without scroll jumps
  useEffect(() => {
    if (typeof window === 'undefined') return
    const nextHref = buildWalkthroughHref(activeScreen.id, activeSubScreen.id, {
      pin: activeHotspot.id,
      mode: autoTourActive ? 'tour' : 'explore',
    })
    const current = `${window.location.pathname}${window.location.search}`
    if (current !== nextHref) {
      window.history.replaceState(null, '', nextHref)
    }
  }, [activeScreen.id, activeSubScreen.id, activeHotspot.id, autoTourActive])

  const selectScreen = useCallback((nextScreenId: WalkthroughScreenId) => {
    const nextScreen = getWalkthroughScreen(nextScreenId)
    const firstSub = nextScreen.subScreens[0]
    setScreenId(nextScreen.id)
    setSubScreenId(firstSub.id)
    setHotspotId(firstSub.hotspots[0].id)
    setAutoTourElapsedMs(0)
  }, [])

  const selectSubScreen = useCallback(
    (nextSubId: string) => {
      const nextSub = getWalkthroughSubScreen(activeScreen, nextSubId)
      setSubScreenId(nextSub.id)
      setHotspotId(nextSub.hotspots[0].id)
      setAutoTourElapsedMs(0)
    },
    [activeScreen]
  )

  const selectHotspot = useCallback((nextHotspot: WalkthroughHotspot) => {
    setHotspotId(nextHotspot.id)
    setAutoTourElapsedMs(0)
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
      setAutoTourElapsedMs(0)
    },
    [activeScreen.id, activeSubScreen.id, activeHotspot.id]
  )

  // Guided Auto-Tour ticker
  useEffect(() => {
    if (!autoTourActive) {
      setAutoTourElapsedMs(0)
      return
    }
    const timer = window.setInterval(() => {
      setAutoTourElapsedMs((prev) => {
        const next = prev + AUTO_TOUR_TICK_MS
        if (next >= AUTO_TOUR_INTERVAL_MS) {
          stepControl(1)
          return 0
        }
        return next
      })
    }, AUTO_TOUR_TICK_MS)
    return () => window.clearInterval(timer)
  }, [autoTourActive, stepControl])

  // Global keyboard shortcuts (Cmd/Ctrl+K search, Left/Right step, 1-9 direct pin)
  useEffect(() => {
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
  }, [searchOpen, stepControl, activeSubScreen.hotspots, selectHotspot])

  const handleSelectSearchHit = useCallback((hit: WalkthroughSearchHit) => {
    setScreenId(hit.screenId)
    setSubScreenId(hit.subScreenId)
    setHotspotId(hit.hotspot.id)
    setAutoTourActive(false)
    setAutoTourElapsedMs(0)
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

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Slim Full-Width Studio Atlas Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <SceneFlowStudioBrand href={homeHref} />
            <span className="hidden h-5 w-px bg-slate-800 sm:block" aria-hidden />
            <div className="hidden min-w-0 sm:block">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-300">
                Interactive Studio Atlas
              </p>
              <p className="truncate text-[11px] text-slate-400">
                {stats.screenCount} Core Screens · {stats.subScreenCount} Workspaces ·{' '}
                {stats.hotspotCount} Controls
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700/90 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-cyan-400/50 hover:text-white cursor-pointer"
            >
              <Search className="h-3.5 w-3.5 text-cyan-400" aria-hidden />
              <span className="hidden sm:inline">Search controls…</span>
              <kbd className="hidden rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 md:inline">
                ⌘K
              </kbd>
            </button>

            <Link
              href={`${homeHref}#key-features`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              <span className="hidden md:inline">Back to Overview</span>
            </Link>

            {prelaunchOnly ? (
              <button
                type="button"
                onClick={() => openPrelaunchAccessModal({ source: 'walkthrough_header' })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg transition-opacity hover:opacity-90 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                <span>Request Access</span>
              </button>
            ) : (
              <Link
                href={signupUrl}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg transition-opacity hover:opacity-90"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                <span>Start Free</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Atlas Body: Left 7-Screen Rail + Center Stage + Right Control Inspector */}
      <div className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6 lg:py-6">
        {/* Mobile Horizontal 7-Screen Selector */}
        <nav
          aria-label="SceneFlow Studio Screens"
          className="mb-4 flex gap-2 overflow-x-auto pb-1.5 lg:hidden"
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
                  'inline-flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer',
                  isSelected
                    ? 'border-cyan-400/60 bg-slate-800/95 text-white shadow'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>{screen.shortTitle}</span>
                <span className="rounded-full bg-slate-950/80 px-1.5 py-0.5 text-[10px] text-slate-400">
                  {screen.subScreens.length}
                </span>
              </button>
            )
          })}
        </nav>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* Desktop Left Rail: 7 Core Screens */}
          <aside className="hidden lg:col-span-2 lg:block sticky top-20">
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
                      'group flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer',
                      isSelected
                        ? 'border-cyan-400/50 bg-slate-900 text-white shadow-lg shadow-cyan-500/10'
                        : 'border-transparent bg-transparent text-slate-400 hover:border-slate-800 hover:bg-slate-900/60 hover:text-slate-100'
                    )}
                  >
                    <div
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs',
                        isSelected
                          ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-300'
                          : 'border-slate-800 bg-slate-900 text-slate-400 group-hover:text-slate-200'
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold leading-tight">
                        {screen.shortTitle}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        {screen.subScreens.length} views · {screen.badge}
                      </p>
                    </div>
                  </button>
                )
              })}
            </nav>

            <div className="mt-5 rounded-xl border border-slate-800/80 bg-slate-900/40 p-3 text-[11px] text-slate-400">
              <p className="font-semibold text-slate-300">Keyboard Shortcuts</p>
              <ul className="mt-1.5 space-y-1">
                <li className="flex justify-between">
                  <span>Step Controls</span>
                  <kbd className="rounded bg-slate-800 px-1.5 text-slate-300">← / →</kbd>
                </li>
                <li className="flex justify-between">
                  <span>Jump to Pin</span>
                  <kbd className="rounded bg-slate-800 px-1.5 text-slate-300">1 – 9</kbd>
                </li>
                <li className="flex justify-between">
                  <span>Search All</span>
                  <kbd className="rounded bg-slate-800 px-1.5 text-slate-300">⌘K</kbd>
                </li>
              </ul>
            </div>
          </aside>

          {/* Center Column: Screen Header + Sub-Screen Tabs + Interactive Canvas */}
          <main className="space-y-4 lg:col-span-7">
            {/* Active Screen Intro Strip */}
            <div className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                      activeScreen.accentBadgeClass
                    )}
                  >
                    Screen {activeScreen.order} of {WALKTHROUGH_SCREENS.length} · {activeScreen.badge}
                  </span>
                  <code className="rounded-md border border-slate-800 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-400">
                    {activeScreen.routeHint}
                  </code>
                </div>
              </div>
              <h1 className="mt-2.5 text-xl font-bold tracking-tight text-white sm:text-2xl">
                {activeScreen.title} —{' '}
                <span className="text-cyan-300">{activeSubScreen.title}</span>
              </h1>
              <p className="mt-1 text-sm text-slate-400">{activeSubScreen.subtitle}</p>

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
              locale={locale}
            />
          </main>

          {/* Right Column: Docked Control Inspector */}
          <div className="lg:col-span-3 lg:sticky lg:top-20">
            <HotspotInspectorPanel
              screen={activeScreen}
              subScreen={activeSubScreen}
              hotspot={activeHotspot}
              flatIndex={flatIndex}
              totalHotspots={flatSequence.length}
              autoTourActive={autoTourActive}
              autoTourProgressPct={(autoTourElapsedMs / AUTO_TOUR_INTERVAL_MS) * 100}
              onToggleAutoTour={() => setAutoTourActive((v) => !v)}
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
