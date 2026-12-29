'use client'

import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useLocale, useTranslations } from 'next-intl'
import {
  ArrowRight,
  Briefcase,
  Cpu,
  DollarSign,
  ExternalLink,
  Layers,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react'
import { Header } from '@/app/components/Header'
import { FinalCTA } from '@/app/components/FinalCTA'
import { Footer } from '@/app/components/Footer'
import { VideoServicesSpotlightSection } from '@/components/landing/VideoServicesSpotlightSection'
import { HostAvatarContinuitySpotlight } from '@/components/landing/HostAvatarContinuitySpotlight'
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

const PILLAR_ICONS = [Zap, ShieldCheck, Cpu] as const

export function VspSolutionPage() {
  const locale = useLocale()
  const t = useTranslations('solutionPages.vsp')
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const fb = SOLUTION_PAGES_COPY.vsp
  const tr = (key: string, fallback: string) =>
    localizeUsdText(t.has(key) ? t(key) : fallback, locale)

  const rawStats = t.has('stats') ? (t.raw('stats') as unknown) : null
  const stats =
    Array.isArray(rawStats) && rawStats.length === fb.stats.length
      ? (rawStats as Array<{ val: string; label: string; sub: string }>)
      : fb.stats

  const rawPackages = t.has('packages') ? (t.raw('packages') as unknown) : null
  const packages =
    Array.isArray(rawPackages) && rawPackages.length === fb.packages.length
      ? (rawPackages as Array<{
          name: string
          mode: string
          clientFee: string
          compute: string
          pmTime: string
          netProfit: string
          margin: string
        }>)
      : fb.packages

  const rawPillars = t.has('pillars') ? (t.raw('pillars') as unknown) : null
  const pillars =
    Array.isArray(rawPillars) && rawPillars.length === fb.pillars.length
      ? (rawPillars as Array<{ title: string; body: string }>)
      : fb.pillars

  const handleStartVsp = () => {
    if (prelaunchOnly && openPrelaunchAccessModal({ tier: 'pro', source: 'vsp-solution-hero' })) {
      return
    }
    window.location.href = getSignupUrlForTier('pro')
  }

  return (
    <div className="landing-surface min-h-screen bg-gray-950 text-white overflow-x-clip">
      <AttributionCapture vertical="general" />
      <Header />
      {prelaunchOnly ? <PrelaunchAccessModal /> : null}

      {/* Focused VSP Hero */}
      <section className="relative pt-24 pb-14 md:pt-36 xl:pt-32 sm:pb-20 border-b border-white/10 bg-gradient-to-b from-emerald-950/30 via-slate-950 to-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-4xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-emerald-200">
              <Briefcase className="h-3.5 w-3.5 text-emerald-300 shrink-0" aria-hidden />
              <span>{tr('eyebrow', fb.eyebrow)}</span>
            </div>

            <h1 className="mt-5 text-balance text-3xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl leading-[1.1]">
              {tr('headlineLead', fb.headlineLead)}{' '}
              <span className="bg-gradient-to-r from-emerald-300 via-teal-200 to-cyan-300 bg-clip-text text-transparent">
                {tr('headlineAccent', fb.headlineAccent)}
              </span>
            </h1>

            <p className="mx-auto mt-4 max-w-3xl text-sm sm:text-lg text-slate-300 leading-relaxed">
              {tr('subtitle', fb.subtitle)}
            </p>

            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleStartVsp}
                className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 px-6 py-3 text-sm sm:text-base font-bold text-slate-950 shadow-lg shadow-emerald-500/25 hover:brightness-110 transition-all cursor-pointer"
              >
                <span>
                  {prelaunchOnly
                    ? tr('ctaPrelaunch', fb.ctaPrelaunch)
                    : tr('ctaLive', fb.ctaLive)}
                </span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </button>
              <Link
                href="/showcase"
                className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-amber-400/45 bg-amber-500/15 px-5 py-3 text-sm sm:text-base font-bold text-amber-200 hover:bg-amber-500/25 hover:text-white transition-colors"
              >
                <Sparkles className="h-4 w-4 shrink-0 text-amber-300" aria-hidden />
                <span>{tr('ctaStorefront', fb.ctaStorefront)}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
              </Link>
            </div>

            {/* 4-Card VSP Proof Strip */}
            <div className="mt-10 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {stats.map((stat, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-emerald-400/25 bg-slate-900/80 p-4 text-center"
                >
                  <div className="text-xl sm:text-2xl font-extrabold text-emerald-300 tabular-nums">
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

      {/* VSP Full-Motion + Express Client Rate Card & Margin Table */}
      <section className="py-14 sm:py-20 border-b border-white/10 bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">
                {tr('rateEyebrow', fb.rateEyebrow)}
              </p>
              <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold text-white">
                {tr('rateTitle', fb.rateTitle)}
              </h2>
            </div>
            <Link
              href="/founding-operators"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25 hover:text-white transition-colors"
            >
              <DollarSign className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{tr('charterLink', fb.charterLink)}</span>
            </Link>
          </div>

          {/* Mobile Stacked Rate Cards (< md) so Net Profit is visible immediately without horizontal scrolling */}
          <div className="grid grid-cols-1 gap-3 md:hidden" data-testid="vsp-rate-cards-mobile">
            {packages.map((pkg, idx) => {
              const highlight = idx === 2
              return (
                <div
                  key={idx}
                  className={`rounded-2xl border p-4 ${
                    highlight
                      ? 'border-emerald-400/50 bg-emerald-950/35 shadow-lg shadow-emerald-950/30'
                      : 'border-white/10 bg-slate-900/75'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-bold text-white">
                          {localizeUsdText(pkg.name, locale)}
                        </h3>
                        {highlight ? (
                          <span className="rounded bg-emerald-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                            {tr('signatureBadge', fb.signatureBadge)}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">{pkg.mode}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-base font-extrabold text-emerald-300 tabular-nums">
                        {localizeUsdText(pkg.netProfit, locale)}
                      </div>
                      <div className="text-[10px] font-medium text-emerald-200/80">{pkg.margin}</div>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-2.5 text-[11px]">
                    <div>
                      <span className="block text-slate-400">
                        {tr('mobileClientFee', fb.mobileClientFee)}
                      </span>
                      <span className="font-bold text-white tabular-nums">
                        {localizeUsdText(pkg.clientFee, locale)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-slate-400">
                        {tr('mobileCompute', fb.mobileCompute)}
                      </span>
                      <span className="font-mono text-cyan-300 tabular-nums">
                        {localizeUsdText(pkg.compute, locale)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-slate-400">
                        {tr('mobilePmLabor', fb.mobilePmLabor)}
                      </span>
                      <span className="text-slate-200 tabular-nums">
                        {localizeUsdText(pkg.pmTime, locale)}
                      </span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Desktop & Tablet Comparison Table (md+) */}
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-white/10 bg-slate-900/75">
            <table className="w-full min-w-[680px] text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-white/10 bg-slate-950/90 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-3.5 px-4">{tr('colPackage', fb.colPackage)}</th>
                  <th className="py-3.5 px-3">{tr('colPipeline', fb.colPipeline)}</th>
                  <th className="py-3.5 px-3 text-right">{tr('colClientFee', fb.colClientFee)}</th>
                  <th className="py-3.5 px-3 text-right">{tr('colCompute', fb.colCompute)}</th>
                  <th className="py-3.5 px-3 text-right">{tr('colPmLabor', fb.colPmLabor)}</th>
                  <th className="py-3.5 px-4 text-right">{tr('colNetProfit', fb.colNetProfit)}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {packages.map((pkg, idx) => {
                  const highlight = idx === 2
                  return (
                    <tr
                      key={idx}
                      className={highlight ? 'bg-emerald-950/35' : 'hover:bg-white/[0.02]'}
                    >
                      <td className="py-3.5 px-4 font-bold text-white">
                        {localizeUsdText(pkg.name, locale)}
                        {highlight ? (
                          <span className="ml-2 inline-block rounded bg-emerald-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                            {tr('signatureBadge', fb.signatureBadge)}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-3 text-slate-300">{pkg.mode}</td>
                      <td className="py-3.5 px-3 text-right font-bold text-white tabular-nums">
                        {localizeUsdText(pkg.clientFee, locale)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-cyan-300 tabular-nums">
                        {localizeUsdText(pkg.compute, locale)}
                      </td>
                      <td className="py-3.5 px-3 text-right text-slate-300 tabular-nums">
                        {localizeUsdText(pkg.pmTime, locale)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-extrabold text-emerald-300 tabular-nums">
                        {localizeUsdText(pkg.netProfit, locale)}{' '}
                        <span className="block text-[10px] font-medium text-emerald-200/80">
                          {pkg.margin}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* 3 VSP Automation Performance Pillars */}
          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
            {pillars.map((item, idx) => {
              const Icon = PILLAR_ICONS[idx] ?? Zap
              return (
                <div
                  key={idx}
                  className="rounded-2xl border border-white/10 bg-slate-900/70 p-5"
                >
                  <Icon className="h-5 w-5 text-emerald-400" aria-hidden />
                  <h3 className="mt-3 text-base font-bold text-white">
                    {localizeUsdText(item.title, locale)}
                  </h3>
                  <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-300">
                    {localizeUsdText(item.body, locale)}
                  </p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Digital Agent & Memoir Host Continuity — QR Scan Once + Coming Soon Next-Gen Vertex Avatar Preview */}
      <HostAvatarContinuitySpotlight context="vsp" />

      {/* Refocused Existing Full White-Label Vertical Playbooks & Proof */}
      <VideoServicesSpotlightSection />

      {/* Switch to Other Solutions Strip */}
      <section className="border-y border-white/10 bg-slate-900/50 py-8">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <Layers className="h-4 w-4 text-cyan-400 shrink-0" aria-hidden />
            <span>{tr('crossLinkPrompt', fb.crossLinkPrompt)}</span>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/for/creators"
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 hover:text-white"
            >
              <span>{tr('crossLinkCreators', fb.crossLinkCreators)}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
            <Link
              href="/for/filmmakers"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 hover:text-white"
            >
              <span>{tr('crossLinkFilmmakers', fb.crossLinkFilmmakers)}</span>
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
