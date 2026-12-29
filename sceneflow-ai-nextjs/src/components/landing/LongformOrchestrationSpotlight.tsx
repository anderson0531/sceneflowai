'use client'

import { useLocale, useTranslations } from 'next-intl'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clapperboard,
  Cpu,
  Eye,
  Film,
  Layers,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { LONGFORM_ORCHESTRATION_COPY } from '@/config/landing/landingSectionsI18nCopy'
import { formatLandingCurrency, localizeUsdText } from '@/lib/i18n/landingCurrency'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { openPrelaunchAccessModal } from '@/components/landing/PrelaunchAccessModal'

export const LONGFORM_ORCHESTRATION_ID = 'longform-orchestration'

const PILLAR_ICONS = {
  series: BookOpen,
  blueprint: Layers,
  resonance: Activity,
  agent: Cpu,
  flowDirector: ShieldCheck,
  screeningRoom: Film,
} as const

const PILLAR_ACCENTS = {
  series: 'border-indigo-400/35 bg-indigo-500/15 text-indigo-300',
  blueprint: 'border-cyan-400/35 bg-cyan-500/15 text-cyan-300',
  resonance: 'border-amber-400/35 bg-amber-500/15 text-amber-300',
  agent: 'border-violet-400/35 bg-violet-500/15 text-violet-300',
  flowDirector: 'border-sky-400/35 bg-sky-500/15 text-sky-300',
  screeningRoom: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300',
} as const

export function LongformOrchestrationSpotlight() {
  const locale = useLocale()
  const t = useTranslations('longformOrchestration')
  const fb = LONGFORM_ORCHESTRATION_COPY
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const formattedStarterPrice = formatLandingCurrency(9, locale)

  const tr = (key: string, fallback: string) =>
    localizeUsdText(t.has(key) ? t(key) : fallback, locale)

  const ctaStartLabel = t.has('ctaStart')
    ? t('ctaStart', { price: formattedStarterPrice })
    : fb.ctaStart.replace('{price}', formattedStarterPrice)

  const rawManualPoints = t.has('manualPoints') ? (t.raw('manualPoints') as unknown) : null
  const manualPoints =
    Array.isArray(rawManualPoints) && rawManualPoints.length > 0
      ? (rawManualPoints as string[])
      : [...fb.manualPoints]

  const rawPlatformPoints = t.has('platformPoints') ? (t.raw('platformPoints') as unknown) : null
  const platformPoints =
    Array.isArray(rawPlatformPoints) && rawPlatformPoints.length > 0
      ? (rawPlatformPoints as string[])
      : [...fb.platformPoints]

  const rawPillars = t.has('pillars') ? (t.raw('pillars') as unknown) : null
  const pillars =
    Array.isArray(rawPillars) && rawPillars.length === fb.pillars.length
      ? (rawPillars as Array<{
          id: string
          step: string
          title: string
          description: string
        }>)
      : fb.pillars

  return (
    <section
      id={LONGFORM_ORCHESTRATION_ID}
      data-testid="longform-orchestration-spotlight"
      aria-label={tr('ariaLabel', fb.ariaLabel)}
      className="scroll-mt-24 bg-gradient-to-b from-slate-950 via-[#091020] to-slate-950 py-10 sm:py-14"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-violet-500/25 bg-gradient-to-br from-slate-900/95 via-slate-900/90 to-violet-950/25 p-5 shadow-xl sm:p-8 lg:p-10">
          {/* Header */}
          <div className="max-w-4xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/35 bg-violet-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-violet-200">
              <Clapperboard className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden />
              <span>{tr('eyebrow', fb.eyebrow)}</span>
            </span>

            <h2 className="mt-3 text-balance text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
              {tr('headlineLead', fb.headlineLead)}{' '}
              <span className="bg-gradient-to-r from-cyan-300 via-violet-300 to-emerald-300 bg-clip-text text-transparent">
                {tr('headlineAccent', fb.headlineAccent)}
              </span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
              {tr('subtitle', fb.subtitle)}
            </p>
          </div>

          {/* 1-Shot Prompting vs 200-300 Shot Orchestration Contrast */}
          <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Standalone Clip Generators */}
            <div className="rounded-xl border border-rose-500/25 bg-rose-950/15 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-rose-200">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden />
                  <span>{tr('manualTitle', fb.manualTitle)}</span>
                </div>
                <span className="rounded-md border border-rose-400/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-200">
                  {tr('manualBadge', fb.manualBadge)}
                </span>
              </div>
              <ul className="mt-3 space-y-2.5">
                {manualPoints.map((point, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-300 sm:text-sm"
                  >
                    <span
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400/80"
                      aria-hidden
                    />
                    <span>{localizeUsdText(point, locale)}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* SceneFlow Longform Production Platform */}
            <div className="rounded-xl border border-emerald-500/35 bg-gradient-to-br from-emerald-950/25 via-slate-900/90 to-cyan-950/20 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-200">
                  <Sparkles className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden />
                  <span>{tr('platformTitle', fb.platformTitle)}</span>
                </div>
                <span className="rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                  {tr('platformBadge', fb.platformBadge)}
                </span>
              </div>
              <ul className="mt-3 space-y-2.5">
                {platformPoints.map((point, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-200 sm:text-sm"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                      aria-hidden
                    />
                    <span>{localizeUsdText(point, locale)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* 6-Pillar Orchestration Chain */}
          <div className="mt-6">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
              {tr('chainTitle', fb.chainTitle)}
            </p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {pillars.map((pillar) => {
                const key = pillar.id as keyof typeof PILLAR_ICONS
                const Icon = PILLAR_ICONS[key] ?? Layers
                const accent = PILLAR_ACCENTS[key] ?? PILLAR_ACCENTS.blueprint

                return (
                  <div
                    key={pillar.id}
                    className="flex flex-col rounded-xl border border-slate-800/90 bg-slate-950/75 p-4"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${accent}`}
                      >
                        <Icon className="h-4 w-4" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {pillar.step}
                        </span>
                        <h3 className="text-sm font-bold leading-snug text-white">
                          {localizeUsdText(pillar.title, locale)}
                        </h3>
                      </div>
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                      {localizeUsdText(pillar.description, locale)}
                    </p>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Bottom Thesis Strip + Actions */}
          <div className="mt-6 flex flex-col gap-4 rounded-xl border border-slate-800 bg-slate-950/85 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              <strong className="text-white">{tr('thesisLead', fb.thesisLead)}</strong>{' '}
              {tr('thesisBody', fb.thesisBody)}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {prelaunchOnly ? (
                <button
                  type="button"
                  onClick={() =>
                    openPrelaunchAccessModal({
                      tier: 'explorer',
                      source: 'longform-orchestration-spotlight',
                    })
                  }
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-violet-400 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110 cursor-pointer"
                >
                  <span>{tr('ctaPrelaunch', fb.ctaPrelaunch)}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden />
                </button>
              ) : (
                <a
                  href={getSignupUrlForTier('explorer')}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-violet-400 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110"
                >
                  <span>{ctaStartLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden />
                </a>
              )}
              <a
                href="#full-walkthrough-proof"
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2 text-xs font-semibold text-slate-100 transition hover:border-cyan-400/50 hover:text-white"
              >
                <Eye className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden />
                <span>{tr('ctaWalkthrough', fb.ctaWalkthrough)}</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
