'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useLocale, useTranslations } from 'next-intl'
import {
  ArrowRight,
  Clock,
  Globe,
  Layers,
  Mic,
  ShieldCheck,
  Sparkles,
  Tv,
} from 'lucide-react'
import { Header } from '@/app/components/Header'
import { FinalCTA } from '@/app/components/FinalCTA'
import { Footer } from '@/app/components/Footer'
import { IndieCreatorMonetizationSection } from '@/components/landing/IndieCreatorMonetizationSection'
import { DesktopCameraStudioSpotlightStrip } from '@/components/landing/DesktopCameraStudioSpotlightStrip'
import { HostAvatarContinuitySpotlight } from '@/components/landing/HostAvatarContinuitySpotlight'
import { CreatorAutomationSuiteSpotlight } from '@/components/landing/CreatorAutomationSuiteSpotlight'
import { CreatorProductionSpectrumSection } from '@/components/marketing/CreatorProductionSpectrumSection'
import { SeriesToPromoWalkthroughSection } from '@/components/landing/SeriesToPromoWalkthroughSection'
import { BlueprintStoryboardSpotlight } from '@/components/landing/BlueprintStoryboardSpotlight'
import PricingCredits from '@/components/landing/PricingCredits'
import { TrustSafeguardSection } from '@/components/landing/TrustSafeguardSection'
import { TrailerPlayer } from '@/components/landing/TrailerPlayer'
import { AttributionCapture } from '@/components/marketing/AttributionCapture'
import { openPrelaunchAccessModal } from '@/components/landing/PrelaunchAccessModal'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'
import { SOLUTION_PAGES_COPY } from '@/config/landing/landingSectionsI18nCopy'
import {
  PRODUCTION_TRAILER_POSTERS,
  getCreatorPodcastTrailerSources,
  resolveTrailerDubLocale,
  type TrailerDubLocaleId,
} from '@/config/landing/productionPipelineDemo'

const PrelaunchAccessModal = dynamic(
  () => import('@/components/landing/PrelaunchAccessModal'),
  { ssr: false }
)

const PILLAR_ICONS = [Clock, ShieldCheck, Globe] as const

export function SocialCreatorsSolutionPage() {
  const locale = useLocale()
  const t = useTranslations('solutionPages.creators')
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const fb = SOLUTION_PAGES_COPY.creators
  const tr = (key: string, fallback: string) =>
    localizeUsdText(t.has(key) ? t(key) : fallback, locale)
  const [videoLocale, setVideoLocale] = useState<TrailerDubLocaleId>(() =>
    resolveTrailerDubLocale(locale)
  )
  useEffect(() => {
    setVideoLocale(resolveTrailerDubLocale(locale))
  }, [locale])
  const podcastSources = getCreatorPodcastTrailerSources(videoLocale)

  const rawStats = t.has('stats') ? (t.raw('stats') as unknown) : null
  const stats =
    Array.isArray(rawStats) && rawStats.length === fb.stats.length
      ? (rawStats as Array<{ val: string; label: string; sub: string }>)
      : fb.stats

  const rawPillars = t.has('pillars') ? (t.raw('pillars') as unknown) : null
  const pillars =
    Array.isArray(rawPillars) && rawPillars.length === fb.pillars.length
      ? (rawPillars as Array<{ title: string; body: string }>)
      : fb.pillars

  const handleStartCreator = () => {
    if (prelaunchOnly && openPrelaunchAccessModal({ tier: 'express', source: 'creators-solution-hero' })) {
      return
    }
    window.location.href = getSignupUrlForTier('express')
  }

  return (
    <div className="landing-surface min-h-screen bg-gray-950 text-white overflow-x-clip">
      <AttributionCapture vertical="indie-studios" />
      <Header />
      {prelaunchOnly ? <PrelaunchAccessModal /> : null}

      {/* Focused Social Media Creator Hero */}
      <section className="relative pt-24 pb-14 md:pt-36 xl:pt-32 sm:pb-20 border-b border-white/10 bg-gradient-to-b from-indigo-950/35 via-slate-950 to-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-4xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/40 bg-indigo-500/15 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-indigo-200">
              <Tv className="h-3.5 w-3.5 text-indigo-300 shrink-0" aria-hidden />
              <span>{tr('eyebrow', fb.eyebrow)}</span>
            </div>

            <h1 className="mt-5 text-balance text-3xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl leading-[1.1]">
              {tr('headlineLead', fb.headlineLead)}{' '}
              <span className="bg-gradient-to-r from-indigo-300 via-cyan-300 to-emerald-300 bg-clip-text text-transparent">
                {tr('headlineAccent', fb.headlineAccent)}
              </span>
              {tr('headlineEnd', fb.headlineEnd) ? (
                <> {tr('headlineEnd', fb.headlineEnd)}</>
              ) : null}
            </h1>

            <p className="mx-auto mt-4 max-w-3xl text-sm sm:text-lg text-slate-300 leading-relaxed">
              {tr('subtitle', fb.subtitle)}
            </p>

            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleStartCreator}
                className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-400 via-cyan-400 to-teal-400 px-6 py-3 text-sm sm:text-base font-bold text-slate-950 shadow-lg shadow-indigo-500/25 hover:brightness-110 transition-all cursor-pointer"
              >
                <span>
                  {prelaunchOnly
                    ? tr('ctaPrelaunch', fb.ctaPrelaunch)
                    : tr('ctaLive', fb.ctaLive)}
                </span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </button>
              <a
                href="#credit-pricing"
                className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm sm:text-base font-semibold text-white hover:bg-white/10 transition-colors"
              >
                <span>{tr('ctaCompare', fb.ctaCompare)}</span>
              </a>
            </div>

            {/* Playable Creator & Podcast Hero Showcase ("The Midnight Frequency" · 7 Languages) */}
            <div
              id="creator-hero-showcase"
              data-testid="creator-hero-podcast-video"
              className="mx-auto mt-10 max-w-5xl scroll-mt-24 overflow-hidden rounded-2xl border border-cyan-400/35 bg-slate-900/90 text-start shadow-2xl shadow-indigo-950/60"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/80 px-4 py-2.5 sm:px-5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-cyan-200">
                  <Mic className="h-3.5 w-3.5 text-cyan-300 shrink-0" aria-hidden />
                  <span>{tr('heroShowcase.badge', fb.heroShowcase.badge)}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                  <Sparkles className="h-3 w-3 shrink-0" aria-hidden />
                  <span>{tr('heroShowcase.recipePill', fb.heroShowcase.recipePill)}</span>
                </span>
              </div>

              <div className="relative aspect-video w-full overflow-hidden bg-slate-950">
                <TrailerPlayer
                  mode="background"
                  webmSrc={podcastSources.webmSrc}
                  mp4Src={podcastSources.mp4Src}
                  posterSrc={PRODUCTION_TRAILER_POSTERS.podcast}
                  label={tr('heroShowcase.playerLabel', fb.heroShowcase.playerLabel)}
                  activeLocale={videoLocale}
                  onSelectLocale={setVideoLocale}
                />
              </div>

              <div className="border-t border-white/10 bg-slate-950/85 px-4 py-3.5 sm:px-5">
                <p className="text-sm font-bold text-white sm:text-base">
                  {tr('heroShowcase.title', fb.heroShowcase.title)}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-300 sm:text-sm">
                  {tr('heroShowcase.caption', fb.heroShowcase.caption)}
                </p>
              </div>
            </div>

            {/* 4-Card Creator Sustainability Strip */}
            <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {stats.map((stat, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-indigo-400/25 bg-slate-900/80 p-4 text-center"
                >
                  <div className="text-xl sm:text-2xl font-extrabold text-cyan-300 tabular-nums">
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

      {/* Sustainable Multi-Platform Workflow Pillars */}
      <section className="py-12 border-b border-white/10 bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid grid-cols-1 gap-4 md:grid-cols-3">
          {pillars.map((item, idx) => {
            const Icon = PILLAR_ICONS[idx] ?? Clock
            return (
              <div key={idx} className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
                <Icon className="h-5 w-5 text-cyan-400" aria-hidden />
                <h2 className="mt-3 text-base font-bold text-white">
                  {localizeUsdText(item.title, locale)}
                </h2>
                <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-300">
                  {localizeUsdText(item.body, locale)}
                </p>
              </div>
            )
          })}
        </div>
      </section>

      {/* Built-In Desktop Camera, Teleprompter, Continuity Sets & Broadcast Voice Studio */}
      <DesktopCameraStudioSpotlightStrip hideCreatorsLink />
      <HostAvatarContinuitySpotlight context="creators" />
      <CreatorAutomationSuiteSpotlight hideCreatorsLink />

      {/* Interactive Mix Dial, 60-Min Showrunner Timeline & Editorial Illustration Trust */}
      <CreatorProductionSpectrumSection />

      {/* Refocused Existing Creator Monetization, Walkthrough & Blueprint Sections */}
      <IndieCreatorMonetizationSection />
      <SeriesToPromoWalkthroughSection locale={locale} />
      <BlueprintStoryboardSpotlight />

      {/* Cross-Link Strip */}
      <section className="border-y border-white/10 bg-slate-900/50 py-8">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <Layers className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden />
            <span>{tr('crossLinkPrompt', fb.crossLinkPrompt)}</span>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/for/vsp"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 hover:text-white"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              <span>{tr('crossLinkVsp', fb.crossLinkVsp)}</span>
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
