'use client'

import { Fragment, useState } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import {
  Activity,
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronRight,
  Globe2,
  Palette,
  Scissors,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Subtitles,
  Wand2,
  XCircle,
} from 'lucide-react'
import { CREATOR_AUTOMATION_SPOTLIGHT_COPY } from '@/config/landing/landingSectionsI18nCopy'
import { formatLandingCurrency, localizeUsdText } from '@/lib/i18n/landingCurrency'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { openPrelaunchAccessModal } from '@/components/landing/PrelaunchAccessModal'

export const CREATOR_AUTOMATION_SPOTLIGHT_ID = 'creator-automation-suite'

const PILLAR_ICONS = {
  packaging: Wand2,
  multicam: Camera,
  retention: Activity,
  roughCut: Scissors,
  captionsMastering: Subtitles,
  shortsEngine: Smartphone,
  globalAutopilot: Globe2,
  brandKit: Palette,
} as const

const PILLAR_ACCENTS = {
  packaging: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
  multicam: 'border-cyan-500/35 bg-cyan-500/15 text-cyan-300',
  retention: 'border-orange-500/35 bg-orange-500/15 text-orange-300',
  roughCut: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  captionsMastering: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
  shortsEngine: 'border-violet-500/35 bg-violet-500/15 text-violet-300',
  globalAutopilot: 'border-indigo-500/35 bg-indigo-500/15 text-indigo-300',
  brandKit: 'border-teal-500/35 bg-teal-500/15 text-teal-300',
} as const

type CategoryFilter = 'all' | 'capture' | 'edit' | 'growth'

export interface CreatorAutomationSuiteSpotlightProps {
  /** Hide secondary `/for/creators` link when already on `/for/creators`. */
  hideCreatorsLink?: boolean
}

export function CreatorAutomationSuiteSpotlight({
  hideCreatorsLink = false,
}: CreatorAutomationSuiteSpotlightProps) {
  const locale = useLocale()
  const t = useTranslations('creatorAutomationSpotlight')
  const fb = CREATOR_AUTOMATION_SPOTLIGHT_COPY
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const formattedStarterPrice = formatLandingCurrency(9, locale)
  const [filter, setFilter] = useState<CategoryFilter>('all')
  const [mobileExpanded, setMobileExpanded] = useState(false)

  const tr = (key: string, fallback: string) =>
    localizeUsdText(t.has(key) ? t(key) : fallback, locale)

  const ctaStartLabel = t.has('ctaStart')
    ? t('ctaStart', { price: formattedStarterPrice })
    : fb.ctaStart.replace('{price}', formattedStarterPrice)

  const rawPillars = t.has('pillars') ? (t.raw('pillars') as unknown) : null
  const pillars =
    Array.isArray(rawPillars) && rawPillars.length === fb.pillars.length
      ? (rawPillars as Array<{
          id: string
          number: string
          category: string
          title: string
          tag: string
          description: string
        }>)
      : fb.pillars

  const rawSteps = t.has('workflowSteps') ? (t.raw('workflowSteps') as unknown) : null
  const workflowSteps =
    Array.isArray(rawSteps) && rawSteps.length > 0
      ? (rawSteps as string[])
      : [...fb.workflowSteps]

  const visiblePillars =
    filter === 'all' ? pillars : pillars.filter((p) => p.category === filter)

  const filterButtons: Array<{ id: CategoryFilter; label: string }> = [
    { id: 'all', label: tr('filters.all', fb.filters.all) },
    { id: 'capture', label: tr('filters.capture', fb.filters.capture) },
    { id: 'edit', label: tr('filters.edit', fb.filters.edit) },
    { id: 'growth', label: tr('filters.growth', fb.filters.growth) },
  ]

  return (
    <section
      id={CREATOR_AUTOMATION_SPOTLIGHT_ID}
      data-testid="creator-automation-suite-spotlight"
      aria-label={tr('ariaLabel', fb.ariaLabel)}
      className="scroll-mt-24 border-t border-slate-800/80 bg-gradient-to-b from-slate-950 via-[#0d1020] to-slate-950 py-12 sm:py-16"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="space-y-7">
          {/* Header Row (Distinct visual rhythm from the card-boxed Recording Strip above) */}
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-200">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden />
                  <span>{tr('badge', fb.badge)}</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-200">
                  <ShieldCheck className="h-3 w-3 shrink-0 text-indigo-300" aria-hidden />
                  <span>{tr('antiSlopBadge', fb.antiSlopBadge)}</span>
                </span>
              </div>

              <h2 className="mt-3 text-balance text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
                {tr('headlineLead', fb.headlineLead)}{' '}
                <span className="bg-gradient-to-r from-amber-300 via-orange-300 to-cyan-300 bg-clip-text text-transparent">
                  {tr('headlineAccent', fb.headlineAccent)}
                </span>
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
                {tr('subtitle', fb.subtitle)}
              </p>
            </div>

            {/* Interactive Category Filter Pills */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {filterButtons.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => {
                    setFilter(btn.id)
                    if (btn.id !== 'all') setMobileExpanded(true)
                  }}
                  className={`min-h-[38px] rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    filter === btn.id
                      ? 'border-amber-400/70 bg-amber-500/20 text-amber-100 shadow-sm shadow-amber-500/20'
                      : 'border-slate-700/80 bg-slate-900/70 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>

          {/* Visual Proof Strip: Real Editorial Thumbnail + 3-Cam Virtual Studio + 9:16 Smart Reframe */}
          <div
            data-testid="creator-automation-visual-proof"
            className="grid grid-cols-1 gap-4 lg:grid-cols-12"
          >
            {/* Left Visual Proof: Typical AI Thumbnail vs SceneFlow 2K Editorial Lab */}
            <div className="lg:col-span-7 rounded-2xl border border-amber-500/25 bg-gradient-to-br from-slate-900/95 via-slate-900/80 to-amber-950/20 p-4 sm:p-5 space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                {tr('visualProof.eyebrow', fb.visualProof.eyebrow)}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Typical AI Thumbnail */}
                <div className="rounded-xl border border-rose-500/30 bg-slate-950/80 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-300">
                    <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>{tr('visualProof.badLabel', fb.visualProof.badLabel)}</span>
                  </div>
                  <div className="relative aspect-video rounded-lg overflow-hidden border border-rose-500/30 bg-gradient-to-tr from-fuchsia-700/40 via-yellow-500/30 to-cyan-500/40 flex items-center justify-center p-3">
                    <div className="text-center space-y-1">
                      <span className="inline-block rotate-[-4deg] rounded border-2 border-yellow-300 bg-rose-600 px-2 py-0.5 text-xs font-black tracking-tight text-yellow-200 shadow">
                        SH0CKING AI!! 😱
                      </span>
                      <div className="text-[10px] font-semibold text-white/80">
                        {tr('visualProof.badMockMeta', fb.visualProof.badMockMeta)}
                      </div>
                    </div>
                  </div>
                  <p className="text-[11px] leading-snug text-slate-400">
                    {tr('visualProof.badCaption', fb.visualProof.badCaption)}
                  </p>
                </div>

                {/* SceneFlow 2K Editorial Lab (Real YouTube Feed Mockup) */}
                <div className="rounded-xl border border-emerald-500/40 bg-slate-950/90 p-3 space-y-2 shadow-lg shadow-emerald-950/30">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>{tr('visualProof.goodLabel', fb.visualProof.goodLabel)}</span>
                  </div>
                  <div className="relative aspect-video rounded-lg overflow-hidden border border-slate-700 bg-gradient-to-r from-[#070a12] via-[#0e1526] to-[#1a2234] flex items-center px-3.5">
                    <div className="relative z-10 max-w-[65%] space-y-0.5">
                      <div className="text-[8px] font-bold uppercase tracking-[0.18em] text-amber-400">
                        {tr('visualProof.goodPhotoBadge', fb.visualProof.goodPhotoBadge)}
                      </div>
                      <div className="text-base sm:text-lg font-black leading-[1.05] tracking-tight text-white">
                        {tr('visualProof.goodThumbHeadline', fb.visualProof.goodThumbHeadline)}
                      </div>
                    </div>
                    <div className="pointer-events-none absolute end-3 top-3 bottom-3 w-[34%] rounded-md border border-white/10 bg-gradient-to-b from-slate-700/60 to-slate-900/90 flex items-center justify-center">
                      <Camera className="h-5 w-5 text-cyan-300/70" aria-hidden />
                    </div>
                    <span className="absolute bottom-1.5 end-1.5 rounded bg-black/90 px-1.5 py-0.5 text-[9px] font-bold text-white tabular-nums">
                      12:42
                    </span>
                  </div>
                  <div className="text-[11px] font-semibold text-white truncate">
                    {tr('visualProof.goodVideoTitle', fb.visualProof.goodVideoTitle)}
                  </div>
                  <p className="text-[11px] leading-snug text-slate-400">
                    {tr('visualProof.goodCaption', fb.visualProof.goodCaption)}
                  </p>
                </div>
              </div>
            </div>

            {/* Right Visual Proof: 3-Camera Podcast Studio + 9:16 Smart Reframe */}
            <div className="lg:col-span-5 rounded-2xl border border-cyan-500/25 bg-gradient-to-br from-slate-900/95 via-slate-900/80 to-indigo-950/30 p-4 sm:p-5 flex flex-col justify-between gap-3">
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                  <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span>{tr('visualProof.multicamLabel', fb.visualProof.multicamLabel)}</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: tr('visualProof.camA', fb.visualProof.camA), badge: '35mm', active: false },
                    { label: tr('visualProof.camB', fb.visualProof.camB), badge: '85mm', active: true },
                    { label: tr('visualProof.camC', fb.visualProof.camC), badge: '45°', active: false },
                  ].map((cam, idx) => (
                    <div
                      key={idx}
                      className={`rounded-lg border p-2 text-center ${
                        cam.active
                          ? 'border-cyan-400/60 bg-cyan-500/15'
                          : 'border-slate-800 bg-slate-950/80'
                      }`}
                    >
                      <div className="aspect-video rounded bg-gradient-to-b from-slate-800 to-slate-950 flex items-center justify-center mb-1.5 border border-white/5">
                        <span className="font-mono text-[10px] font-bold text-cyan-200">
                          {cam.badge}
                        </span>
                      </div>
                      <div className="text-[10px] font-medium text-slate-200 leading-tight">
                        {cam.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-indigo-500/30 bg-slate-950/80 p-3 flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-200">
                    <Smartphone className="h-3.5 w-3.5 shrink-0 text-indigo-400" aria-hidden />
                    <span>{tr('visualProof.shortsLabel', fb.visualProof.shortsLabel)}</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {tr('visualProof.shortsSub', fb.visualProof.shortsSub)}
                  </p>
                </div>
                <div className="h-14 w-9 shrink-0 rounded-md border border-indigo-400/50 bg-slate-900 flex flex-col overflow-hidden">
                  <div className="flex-1 bg-indigo-500/20 border-b border-indigo-400/30" />
                  <div className="flex-1 bg-cyan-500/20 flex items-end justify-center pb-1">
                    <span className="h-1 w-5 rounded bg-amber-400" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 8 Creator Automation Pillars Bento Grid (Top 4 on mobile by default to avoid scroll fatigue) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {visiblePillars.map((pillar, idx) => {
              const key = (pillar.id || fb.pillars[idx]?.id || 'packaging') as keyof typeof PILLAR_ICONS
              const Icon = PILLAR_ICONS[key] ?? Sparkles
              const accentClass = PILLAR_ACCENTS[key] ?? PILLAR_ACCENTS.packaging
              const hideOnCompactMobile = filter === 'all' && !mobileExpanded && idx >= 4
              return (
                <div
                  key={pillar.id || idx}
                  className={`rounded-xl border border-slate-800/90 bg-slate-900/75 p-4 flex-col gap-2.5 hover:border-amber-500/40 transition-colors ${
                    hideOnCompactMobile ? 'hidden sm:flex' : 'flex'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${accentClass}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md border border-slate-700/80 bg-slate-950 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                        {localizeUsdText(pillar.tag, locale)}
                      </span>
                      <span className="font-mono text-[11px] font-bold text-slate-500">
                        {pillar.number}
                      </span>
                    </div>
                  </div>
                  <h3 className="text-sm font-bold text-white leading-snug">
                    {localizeUsdText(pillar.title, locale)}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-300">
                    {localizeUsdText(pillar.description, locale)}
                  </p>
                </div>
              )
            })}
          </div>

          {/* Mobile Expand Toggle (only shown on phones <640px when viewing All 8) */}
          {filter === 'all' && visiblePillars.length > 4 && (
            <div className="flex justify-center sm:hidden">
              <button
                type="button"
                onClick={() => setMobileExpanded((v) => !v)}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/10 px-5 py-2 text-xs font-semibold text-amber-200 cursor-pointer"
              >
                <span>
                  {mobileExpanded
                    ? tr('showFewerPillars', fb.showFewerPillars)
                    : tr('showMorePillars', fb.showMorePillars)}
                </span>
              </button>
            </div>
          )}

          {/* Unified Conversion Footer Bar + RTL-Safe Stepper */}
          <div className="rounded-2xl border border-amber-500/25 bg-slate-900/90 p-4 sm:p-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-300">
              {workflowSteps.map((step, i) => (
                <Fragment key={i}>
                  <span>{localizeUsdText(step, locale)}</span>
                  {i < workflowSteps.length - 1 && (
                    <ChevronRight
                      className="h-3.5 w-3.5 shrink-0 text-amber-400/75 rtl:rotate-180"
                      aria-hidden
                    />
                  )}
                </Fragment>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {prelaunchOnly ? (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      !openPrelaunchAccessModal({
                        tier: 'express',
                        source: 'creator-automation-spotlight',
                      })
                    ) {
                      window.location.href = getSignupUrlForTier('express')
                    }
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-orange-400 to-cyan-400 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition-all hover:brightness-110 cursor-pointer"
                >
                  <span>{tr('ctaPrelaunch', fb.ctaPrelaunch)}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden />
                </button>
              ) : (
                <Link
                  href={getSignupUrlForTier('explorer')}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-orange-400 to-cyan-400 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition-all hover:brightness-110"
                >
                  <span>{ctaStartLabel}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden />
                </Link>
              )}

              {!hideCreatorsLink && (
                <Link
                  href="/for/creators"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-xs sm:text-sm font-semibold text-amber-100 transition-colors hover:bg-amber-500/20 hover:border-amber-300/60"
                >
                  <span>{tr('ctaCreators', fb.ctaCreators)}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden />
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export default CreatorAutomationSuiteSpotlight
