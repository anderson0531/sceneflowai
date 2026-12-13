'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Globe2,
  Lightbulb,
  Link2,
  Loader2,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type {
  WalkthroughHotspot,
  WalkthroughScreen,
  WalkthroughSubScreen,
} from '@/config/walkthrough/catalog'
import {
  WALKTHROUGH_AUDIO_LOCALES,
  type WalkthroughAudioLocaleId,
} from '@/config/walkthrough/walkthroughAudioManifest'
import type { NarrationSpeed } from './useWalkthroughNarration'

export interface HotspotInspectorPanelProps {
  screen: WalkthroughScreen
  subScreen: WalkthroughSubScreen
  hotspot: WalkthroughHotspot
  flatIndex: number
  totalHotspots: number
  autoTourActive: boolean
  autoTourProgressPct: number
  onToggleAutoTour: () => void
  /** Studio Narration state & controls */
  audioLocale: WalkthroughAudioLocaleId
  localizedCaption?: string
  narrationEnabled: boolean
  isNarrationLoading: boolean
  isNarrating: boolean
  narrationSpeed: NarrationSpeed
  onChangeAudioLocale: (locale: WalkthroughAudioLocaleId) => void
  onToggleNarrationEnabled: () => void
  onPlaySingleNarration: () => void
  onReplayNarration: () => void
  onCycleNarrationSpeed: () => void
  onPrev: () => void
  onNext: () => void
  onCopyDeepLink: () => void
  /** Primary marketing CTA href (e.g. signup / request access) */
  primaryCtaHref: string
  primaryCtaLabel: string
  onPrimaryCtaClick?: () => void
  /** Optional authenticated mode callback (for Phase 3 Studio Academy integration) */
  inAppMode?: boolean
  onInAppAction?: (hotspot: WalkthroughHotspot) => void
}

export function HotspotInspectorPanel({
  screen,
  subScreen,
  hotspot,
  flatIndex,
  totalHotspots,
  autoTourActive,
  autoTourProgressPct,
  onToggleAutoTour,
  audioLocale,
  localizedCaption,
  narrationEnabled,
  isNarrationLoading,
  isNarrating,
  narrationSpeed,
  onChangeAudioLocale,
  onToggleNarrationEnabled,
  onPlaySingleNarration,
  onReplayNarration,
  onCycleNarrationSpeed,
  onPrev,
  onNext,
  onCopyDeepLink,
  primaryCtaHref,
  primaryCtaLabel,
  onPrimaryCtaClick,
  inAppMode = false,
  onInAppAction,
}: HotspotInspectorPanelProps) {
  const [copied, setCopied] = useState(false)

  const handleCopy = () => {
    onCopyDeepLink()
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <aside
      aria-label="Control Inspector"
      className="flex flex-col rounded-2xl border border-slate-800/90 bg-slate-900/80 shadow-2xl backdrop-blur-sm overflow-hidden"
    >
      {/* Top Guided Tour + Studio Narration Bar */}
      <div className="space-y-2.5 border-b border-slate-800/90 bg-slate-950/75 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onToggleAutoTour}
            className={cn(
              'inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
              autoTourActive
                ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200 shadow-sm shadow-cyan-500/20'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400/50 hover:text-white'
            )}
          >
            {autoTourActive ? (
              <Pause className="h-3.5 w-3.5 shrink-0" aria-hidden />
            ) : (
              <Play className="h-3.5 w-3.5 shrink-0" aria-hidden />
            )}
            <span>{autoTourActive ? 'Pause Guided Tour' : 'Play Guided Tour'}</span>
          </button>

          <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-0.5">
            <button
              type="button"
              onClick={onPrev}
              className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white cursor-pointer"
              aria-label="Previous control"
              title="Previous control (←)"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <span className="px-2 text-[11px] font-semibold tabular-nums text-slate-300">
              {flatIndex + 1} / {totalHotspots}
            </span>
            <button
              type="button"
              onClick={onNext}
              className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white cursor-pointer"
              aria-label="Next control"
              title="Next control (→)"
            >
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>

        {/* Studio Voiceover Controls Row + 7-Language Audio Picker */}
        <div className="space-y-2 rounded-xl border border-slate-800/90 bg-slate-900/75 px-2.5 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={onToggleNarrationEnabled}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer',
                  narrationEnabled
                    ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-700 bg-slate-950/70 text-slate-400 hover:text-white'
                )}
                title={narrationEnabled ? 'Mute studio narrator' : 'Enable studio narrator'}
              >
                {narrationEnabled ? (
                  <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 shrink-0" aria-hidden />
                )}
                <span>{narrationEnabled ? 'Studio Voice' : 'Muted'}</span>
              </button>

              {isNarrationLoading ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-cyan-300">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                  <span>Buffering…</span>
                </span>
              ) : isNarrating ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                  <span className="inline-flex items-end gap-0.5 h-3" aria-hidden>
                    <span className="w-0.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="w-0.5 h-3 rounded-full bg-cyan-400 animate-pulse [animation-delay:120ms]" />
                    <span className="w-0.5 h-2 rounded-full bg-emerald-400 animate-pulse [animation-delay:240ms]" />
                  </span>
                  <span>Narrating</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onPlaySingleNarration}
                  className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 transition-colors cursor-pointer"
                >
                  Listen to control
                </button>
              )}
            </div>

            <div className="flex items-center gap-1">
              {isNarrating || autoTourActive ? (
                <button
                  type="button"
                  onClick={onReplayNarration}
                  className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white cursor-pointer"
                  title="Replay control narration"
                  aria-label="Replay control narration"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                </button>
              ) : null}
              <button
                type="button"
                onClick={onCycleNarrationSpeed}
                className="rounded-md border border-slate-700/80 bg-slate-950/70 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-slate-300 transition-colors hover:border-cyan-400/50 hover:text-white cursor-pointer"
                title="Change narration playback speed"
              >
                {narrationSpeed}×
              </button>
            </div>
          </div>

          {/* 7-Language Studio Tour Audio Selector */}
          <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-slate-800/80">
            <Globe2 className="mr-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden />
            {WALKTHROUGH_AUDIO_LOCALES.map((loc) => {
              const isSelected = loc.id === audioLocale
              return (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => onChangeAudioLocale(loc.id)}
                  title={`Tour narration in ${loc.nativeLabel}`}
                  className={cn(
                    'rounded-md px-1.5 py-0.5 text-[10px] font-bold transition-colors cursor-pointer',
                    isSelected
                      ? 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/50'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  )}
                >
                  {loc.code}
                </button>
              )
            })}
          </div>
        </div>

        {/* Auto-Tour / Narration Smooth Progress Rail */}
        <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className={cn(
              'h-full rounded-full bg-gradient-to-r transition-all duration-150',
              screen.accentGradient
            )}
            style={{
              width:
                autoTourActive || isNarrating
                  ? `${Math.min(100, Math.max(0, autoTourProgressPct))}%`
                  : `${Math.round((hotspot.number / subScreen.hotspots.length) * 100)}%`,
            }}
          />
        </div>
      </div>

      {/* Main Control Documentation Body */}
      <div className="flex-1 space-y-4 p-4 sm:p-5">
        {/* Breadcrumb & Control Number */}
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br text-xs font-bold text-white shadow',
              screen.accentGradient
            )}
          >
            {hotspot.number}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-700/80 bg-slate-950/80 px-2.5 py-0.5 text-[11px] font-medium text-cyan-300">
            <MapPin className="h-3 w-3 shrink-0" aria-hidden />
            <span className="whitespace-normal leading-tight">{hotspot.locationTag}</span>
          </span>
        </div>

        <div>
          <h2 className="text-lg font-bold leading-snug text-white sm:text-xl">
            {hotspot.title}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            {hotspot.howItWorks}
          </p>
        </div>

        {/* Localized Voiceover Transcript Card when listening in a non-English language */}
        {audioLocale !== 'en' && localizedCaption ? (
          <div
            dir={audioLocale === 'ar' ? 'rtl' : 'ltr'}
            className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3.5"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
              <Globe2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                {WALKTHROUGH_AUDIO_LOCALES.find((l) => l.id === audioLocale)?.nativeLabel} Narration
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-cyan-50/95">
              {localizedCaption}
            </p>
          </div>
        ) : null}

        {/* Pro Tip Callout */}
        {hotspot.proTip ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              <Lightbulb className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>Director Workflow Tip</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-amber-100/90">
              {hotspot.proTip}
            </p>
          </div>
        ) : null}

        {/* Credit Efficiency Note */}
        {hotspot.creditNote ? (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
              <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>Credit Efficiency</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-emerald-100/90">
              {hotspot.creditNote}
            </p>
          </div>
        ) : null}

        {/* Workspace Context Card */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span className="font-semibold text-slate-300">{subScreen.title}</span>
            <code className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-cyan-300 break-all">
              {screen.routeHint}
            </code>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            {subScreen.summary}
          </p>
        </div>

        {/* Searchable Keyword Pills */}
        {hotspot.tags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {hotspot.tags.slice(0, 6).map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-slate-800 bg-slate-950/80 px-2 py-0.5 text-[11px] text-slate-400"
              >
                #{tag}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {/* Footer Actions: Deep Link + Contextual Studio CTA */}
      <div className="space-y-2.5 border-t border-slate-800/90 bg-slate-950/75 p-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden />
                <span className="text-emerald-300">Deep Link Copied</span>
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" aria-hidden />
                <span>Copy Control Link</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/25 cursor-pointer"
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>

        {inAppMode && hotspot.inAppAction ? (
          hotspot.inAppAction.href ? (
            <Link
              href={hotspot.inAppAction.href}
              className={cn(
                'inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r px-4 py-2.5 text-sm font-semibold text-white shadow-lg transition-opacity hover:opacity-90',
                screen.accentGradient
              )}
            >
              <Sparkles className="h-4 w-4" aria-hidden />
              <span>{hotspot.inAppAction.label}</span>
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => onInAppAction?.(hotspot)}
              className={cn(
                'inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r px-4 py-2.5 text-sm font-semibold text-white shadow-lg transition-opacity hover:opacity-90 cursor-pointer',
                screen.accentGradient
              )}
            >
              <Sparkles className="h-4 w-4" aria-hidden />
              <span>{hotspot.inAppAction.label}</span>
              <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          )
        ) : onPrimaryCtaClick ? (
          <button
            type="button"
            onClick={onPrimaryCtaClick}
            className={cn(
              'inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r px-4 py-2.5 text-sm font-semibold text-white shadow-lg transition-opacity hover:opacity-90 cursor-pointer',
              screen.accentGradient
            )}
          >
            <Sparkles className="h-4 w-4" aria-hidden />
            <span>{primaryCtaLabel}</span>
            <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        ) : (
          <Link
            href={primaryCtaHref}
            className={cn(
              'inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r px-4 py-2.5 text-sm font-semibold text-white shadow-lg transition-opacity hover:opacity-90',
              screen.accentGradient
            )}
          >
            <Sparkles className="h-4 w-4" aria-hidden />
            <span>{primaryCtaLabel}</span>
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        )}
      </div>
    </aside>
  )
}
