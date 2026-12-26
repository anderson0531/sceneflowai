'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import {
  Activity,
  ArrowRight,
  Camera,
  Globe2,
  Palette,
  Scissors,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Subtitles,
  Wand2,
} from 'lucide-react'
import { CREATOR_AUTOMATION_SPOTLIGHT_COPY } from '@/config/landing/landingSectionsI18nCopy'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'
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
  const [filter, setFilter] = useState<CategoryFilter>('all')

  const tr = (key: string, fallback: string) =>
    localizeUsdText(t.has(key) ? t(key) : fallback, locale)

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
      className="scroll-mt-24 border-t border-slate-800/80 bg-gradient-to-b from-slate-950 via-[#0d1020] to-slate-950 py-14 sm:py-16"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-amber-500/25 bg-gradient-to-br from-slate-900/95 via-slate-900/85 to-indigo-950/30 p-6 shadow-2xl sm:p-8 lg:p-10">
          {/* Header Row */}
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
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

            <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5 shrink-0">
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
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                </button>
              ) : (
                <Link
                  href={getSignupUrlForTier('explorer')}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-orange-400 to-cyan-400 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition-all hover:brightness-110"
                >
                  <span>{tr('ctaStart', fb.ctaStart)}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                </Link>
              )}

              {!hideCreatorsLink && (
                <Link
                  href="/for/creators"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-xs sm:text-sm font-semibold text-amber-100 transition-colors hover:bg-amber-500/20 hover:border-amber-300/60"
                >
                  <span>{tr('ctaCreators', fb.ctaCreators)}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                </Link>
              )}
            </div>
          </div>

          {/* Interactive Pillar Filter Strip */}
          <div className="mt-6 flex flex-wrap items-center gap-2">
            {filterButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id)}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  filter === btn.id
                    ? 'border-amber-400/70 bg-amber-500/20 text-amber-100 shadow-sm shadow-amber-500/20'
                    : 'border-slate-700/80 bg-slate-950/70 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          {/* 8 Creator Automation Pillars Bento Grid */}
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {visiblePillars.map((pillar, idx) => {
              const key = (pillar.id || fb.pillars[idx]?.id || 'packaging') as keyof typeof PILLAR_ICONS
              const Icon = PILLAR_ICONS[key] ?? Sparkles
              const accentClass = PILLAR_ACCENTS[key] ?? PILLAR_ACCENTS.packaging
              return (
                <div
                  key={pillar.id || idx}
                  className="rounded-xl border border-slate-800/90 bg-slate-950/75 p-4 flex flex-col gap-2.5 hover:border-amber-500/40 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${accentClass}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md border border-slate-700/80 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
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

          {/* End-to-End Automation Pipeline Ribbon */}
          <div className="mt-5 rounded-xl border border-white/10 bg-slate-950/80 px-4 py-3 text-center text-xs font-medium text-slate-300">
            {tr('workflowStrip', fb.workflowStrip)}
          </div>
        </div>
      </div>
    </section>
  )
}

export default CreatorAutomationSuiteSpotlight
