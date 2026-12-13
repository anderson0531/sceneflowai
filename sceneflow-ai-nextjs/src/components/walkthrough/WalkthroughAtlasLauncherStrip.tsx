'use client'

import React from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  Briefcase,
  Clapperboard,
  Compass,
  Film,
  FolderOpen,
  LayoutDashboard,
  Library,
  MapPin,
} from 'lucide-react'
import {
  buildWalkthroughHref,
  getWalkthroughStats,
  WALKTHROUGH_SCREENS,
  type WalkthroughScreenId,
} from '@/config/walkthrough/catalog'

const SCREEN_ICONS: Record<WalkthroughScreenId, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  projects: FolderOpen,
  'series-room': Library,
  'producer-team': Briefcase,
  'blueprint-room': Compass,
  'production-stage': Clapperboard,
  'screening-room': Film,
}

/**
 * Compact 7-screen Interactive Studio Atlas launcher strip embedded inside `#key-features`.
 * Keeps the landing page light while giving evaluators 1-click deep-dive access to every
 * screen, sub-screen, and control.
 */
export function WalkthroughAtlasLauncherStrip() {
  const stats = getWalkthroughStats()

  return (
    <div className="mt-6 rounded-2xl border border-cyan-500/25 bg-gradient-to-r from-slate-900/95 via-slate-900/90 to-indigo-950/60 p-4 sm:p-5 text-left shadow-xl">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300">
            <MapPin className="h-3 w-3" aria-hidden />
            <span>
              Interactive Studio Atlas · {stats.screenCount} Screens · {stats.subScreenCount} Views ·{' '}
              {stats.hotspotCount} Controls
            </span>
          </div>
          <h3 className="mt-2 text-base font-bold text-white sm:text-lg">
            Want to inspect every screen, tab, and control under the hood?
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-400 sm:text-sm">
            Jump straight into any workspace with interactive spotlight hotspots, guided auto-tour,
            and instant control search.
          </p>
        </div>

        <Link
          href="/walkthrough"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-cyan-500/15 transition-opacity hover:opacity-90 sm:text-sm"
        >
          <span>Open Full Walkthrough</span>
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>

      {/* 7 Direct Screen Deep-Link Pills */}
      <div className="mt-4 flex flex-wrap gap-2">
        {WALKTHROUGH_SCREENS.map((screen) => {
          const Icon = SCREEN_ICONS[screen.id]
          return (
            <Link
              key={screen.id}
              href={buildWalkthroughHref(screen.id)}
              className="group inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-all hover:border-cyan-400/50 hover:bg-slate-900 hover:text-cyan-200"
            >
              <Icon
                className="h-3.5 w-3.5 text-slate-400 transition-colors group-hover:text-cyan-300"
                aria-hidden
              />
              <span>{screen.shortTitle}</span>
              <span className="rounded-md bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                {screen.subScreens.length}
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
