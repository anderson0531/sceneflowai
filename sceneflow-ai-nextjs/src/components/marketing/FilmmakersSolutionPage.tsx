'use client'

import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useLocale, useTranslations } from 'next-intl'
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Clapperboard,
  Eye,
  Film,
  Layers,
  Sparkles,
  Wand2,
} from 'lucide-react'
import { Header } from '@/app/components/Header'
import { FinalCTA } from '@/app/components/FinalCTA'
import { Footer } from '@/app/components/Footer'
import { ForFilmmakersSection } from '@/components/landing/ForFilmmakersSection'
import ProductionExamplesSection from '@/components/landing/ProductionExamplesSection'
import PricingCredits from '@/components/landing/PricingCredits'
import { TrustSafeguardSection } from '@/components/landing/TrustSafeguardSection'
import { AttributionCapture } from '@/components/marketing/AttributionCapture'
import { openPrelaunchAccessModal } from '@/components/landing/PrelaunchAccessModal'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'
import { SOLUTION_PAGES_COPY } from '@/config/landing/landingSectionsI18nCopy'

const PrelaunchAccessModal = dynamic(
  () => import('@/components/landing/PrelaunchAccessModal'),
  { ssr: false }
)

const STEP_ICONS = [Camera, Wand2, Eye, Film] as const
const STEP_NUMBERS = ['01', '02', '03', '04'] as const

export function FilmmakersSolutionPage() {
  const locale = useLocale()
  const t = useTranslations('solutionPages.filmmakers')
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const fb = SOLUTION_PAGES_COPY.filmmakers
  const tr = (key: string, fallback: string) =>
    localizeUsdText(t.has(key) ? t(key) : fallback, locale)

  const rawStats = t.has('stats') ? (t.raw('stats') as unknown) : null
  const stats =
    Array.isArray(rawStats) && rawStats.length === fb.stats.length
      ? (rawStats as Array<{ val: string; label: string; sub: string }>)
      : fb.stats

  const rawSteps = t.has('steps') ? (t.raw('steps') as unknown) : null
  const steps =
    Array.isArray(rawSteps) && rawSteps.length === fb.steps.length
      ? (rawSteps as Array<{ title: string; body: string }>)
      : fb.steps

  const rawCostRows = t.has('costRows') ? (t.raw('costRows') as unknown) : null
  const costRows =
    Array.isArray(rawCostRows) && rawCostRows.length === fb.costRows.length
      ? (rawCostRows as Array<{
          lineItem: string
          traditional: string
          sceneflow: string
          savings: string
        }>)
      : fb.costRows

  const handleStartFilmmaker = () => {
    if (prelaunchOnly && openPrelaunchAccessModal({ tier: 'starter', source: 'filmmakers-solution-hero' })) {
      return
    }
    window.location.href = getSignupUrlForTier('starter')
  }

  return (
    <div className="landing-surface min-h-screen bg-gray-950 text-white overflow-x-clip">
      <AttributionCapture vertical="indie-studios" />
      <Header />
      {prelaunchOnly ? <PrelaunchAccessModal /> : null}

      {/* Focused Filmmaker Hero */}
      <section className="relative pt-24 pb-14 md:pt-36 xl:pt-32 sm:pb-20 border-b border-white/10 bg-gradient-to-b from-amber-950/30 via-slate-950 to-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-4xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/15 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-amber-200">
              <Clapperboard className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-hidden />
              <span>{tr('eyebrow', fb.eyebrow)}</span>
            </div>

            <h1 className="mt-5 text-balance text-3xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl leading-[1.1]">
              {tr('headlineLead', fb.headlineLead)}{' '}
              <span className="bg-gradient-to-r from-amber-300 via-orange-200 to-cyan-300 bg-clip-text text-transparent">
                {tr('headlineAccent', fb.headlineAccent)}
              </span>
            </h1>

            <p className="mx-auto mt-4 max-w-3xl text-sm sm:text-lg text-slate-300 leading-relaxed">
              {tr('subtitle', fb.subtitle)}
            </p>

            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleStartFilmmaker}
                className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 px-6 py-3 text-sm sm:text-base font-bold text-slate-950 shadow-lg shadow-amber-500/25 hover:brightness-110 transition-all cursor-pointer"
              >
                <span>
                  {prelaunchOnly
                    ? tr('ctaPrelaunch', fb.ctaPrelaunch)
                    : tr('ctaLive', fb.ctaLive)}
                </span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </button>
              <a
                href="#for-filmmakers"
                className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-5 py-3 text-sm sm:text-base font-semibold text-amber-100 hover:bg-amber-500/20 transition-colors"
              >
                <Sparkles className="h-4 w-4 shrink-0 text-amber-300" aria-hidden />
                <span>{tr('ctaSeed', fb.ctaSeed)}</span>
              </a>
            </div>

            {/* 4-Card Filmmaker Proof Strip */}
            <div className="mt-10 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {stats.map((stat, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-amber-400/25 bg-slate-900/80 p-4 text-center"
                >
                  <div className="text-xl sm:text-2xl font-extrabold text-amber-300 tabular-nums">
                    {localizeUsdText(stat.val, locale)}
                  </div>
                  <div className="mt-1 text-xs font-bold text-white">
                    {localizeUsdText(stat.label, locale)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {localizeUsdText(stat.sub, locale)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4-Step Hybrid Live-Action + AI Workflow */}
      <section className="py-14 sm:py-20 border-b border-white/10 bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center mb-10">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-300">
              {tr('workflowEyebrow', fb.workflowEyebrow)}
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-white">
              {tr('workflowTitle', fb.workflowTitle)}
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
            {steps.map((item, idx) => {
              const Icon = STEP_ICONS[idx] ?? Camera
              const stepNum = STEP_NUMBERS[idx] ?? `0${idx + 1}`
              return (
                <div
                  key={stepNum}
                  className="rounded-2xl border border-white/10 bg-slate-900/75 p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="rounded-md border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-bold text-amber-200">
                        {tr('stepPrefix', fb.stepPrefix)} {stepNum}
                      </span>
                      <Icon className="h-5 w-5 text-amber-300" aria-hidden />
                    </div>
                    <h3 className="mt-4 text-base font-bold text-white">
                      {localizeUsdText(item.title, locale)}
                    </h3>
                    <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-300">
                      {localizeUsdText(item.body, locale)}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Indie Hybrid Cost Comparison Table */}
          <div className="mt-12 rounded-2xl border border-amber-400/25 bg-slate-900/75 overflow-hidden">
            <div className="border-b border-white/10 bg-slate-950/80 px-5 py-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-white">
                  {tr('tableTitle', fb.tableTitle)}
                </h3>
                <p className="text-xs text-slate-400">
                  {tr('tableSubtitle', fb.tableSubtitle)}
                </p>
              </div>
              <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-3 py-1 text-xs font-bold text-emerald-200">
                {tr('tableTotalBadge', fb.tableTotalBadge)}
              </span>
            </div>

            {/* Mobile Stacked Comparison Cards (< md) so 75% savings are readable without blind horizontal scroll */}
            <div className="divide-y divide-white/10 md:hidden" data-testid="filmmaker-cost-cards-mobile">
              {costRows.map((row, idx) => (
                <div key={idx} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-bold text-white leading-snug">
                      {localizeUsdText(row.lineItem, locale)}
                    </h4>
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                      <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden />
                      {row.savings}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-lg border border-white/10 bg-slate-950/70 p-2.5">
                      <span className="block text-slate-400">
                        {tr('mobileTraditional', fb.mobileTraditional)}
                      </span>
                      <span className="mt-0.5 block font-semibold text-slate-300 tabular-nums">
                        {localizeUsdText(row.traditional, locale)}
                      </span>
                    </div>
                    <div className="rounded-lg border border-cyan-400/20 bg-cyan-950/20 p-2.5">
                      <span className="block text-cyan-300/90">
                        {tr('mobileHybrid', fb.mobileHybrid)}
                      </span>
                      <span className="mt-0.5 block font-semibold text-cyan-100 tabular-nums">
                        {localizeUsdText(row.sceneflow, locale)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop & Tablet Comparison Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-white/10 bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-5">{tr('colLineItem', fb.colLineItem)}</th>
                    <th className="py-3 px-4 text-right">{tr('colTraditional', fb.colTraditional)}</th>
                    <th className="py-3 px-4 text-right">{tr('colHybrid', fb.colHybrid)}</th>
                    <th className="py-3 px-5 text-right">{tr('colImpact', fb.colImpact)}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {costRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-5 font-semibold text-white">
                        {localizeUsdText(row.lineItem, locale)}
                      </td>
                      <td className="py-3.5 px-4 text-right text-slate-400 tabular-nums">
                        {localizeUsdText(row.traditional, locale)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-cyan-200 tabular-nums">
                        {localizeUsdText(row.sceneflow, locale)}
                      </td>
                      <td className="py-3.5 px-5 text-right font-bold text-emerald-300">
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                          {row.savings}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Refocused Existing Originals Seed + Playable Genre Proof */}
      <ForFilmmakersSection />
      <ProductionExamplesSection />

      {/* Cross-Link Strip */}
      <section className="border-y border-white/10 bg-slate-900/50 py-8">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <Layers className="h-4 w-4 text-amber-400 shrink-0" aria-hidden />
            <span>{tr('crossLinkPrompt', fb.crossLinkPrompt)}</span>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/for/vsp"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 hover:text-white"
            >
              <span>{tr('crossLinkVsp', fb.crossLinkVsp)}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
            <Link
              href="/for/creators"
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 hover:text-white"
            >
              <span>{tr('crossLinkCreators', fb.crossLinkCreators)}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
        </div>
      </section>

      <PricingCredits />
      <TrustSafeguardSection />
      <FinalCTA />
      <Footer />
    </div>
  )
}
