'use client'

import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useLocale } from 'next-intl'
import {
  ArrowRight,
  Clock,
  Globe,
  Layers,
  ShieldCheck,
  Sparkles,
  Tv,
} from 'lucide-react'
import { Header } from '@/app/components/Header'
import { FinalCTA } from '@/app/components/FinalCTA'
import { Footer } from '@/app/components/Footer'
import { IndieCreatorMonetizationSection } from '@/components/landing/IndieCreatorMonetizationSection'
import { SeriesToPromoWalkthroughSection } from '@/components/landing/SeriesToPromoWalkthroughSection'
import { BlueprintStoryboardSpotlight } from '@/components/landing/BlueprintStoryboardSpotlight'
import PricingCredits from '@/components/landing/PricingCredits'
import { TrustSafeguardSection } from '@/components/landing/TrustSafeguardSection'
import { AttributionCapture } from '@/components/marketing/AttributionCapture'
import { openPrelaunchAccessModal } from '@/components/landing/PrelaunchAccessModal'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'

const PrelaunchAccessModal = dynamic(
  () => import('@/components/landing/PrelaunchAccessModal'),
  { ssr: false }
)

export function SocialCreatorsSolutionPage() {
  const locale = useLocale()
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const money = (text: string) => localizeUsdText(text, locale)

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
              <span>Social Media &amp; YouTube Creators · Sustainable Automated Delivery</span>
            </div>

            <h1 className="mt-5 text-balance text-3xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl leading-[1.1]">
              Automate a{' '}
              <span className="bg-gradient-to-r from-indigo-300 via-cyan-300 to-emerald-300 bg-clip-text text-transparent">
                Sustainable Social Content Engine
              </span>{' '}
              — Without Burnout.
            </h1>

            <p className="mx-auto mt-4 max-w-3xl text-sm sm:text-lg text-slate-300 leading-relaxed">
              {money(
                'Whether you publish YouTube documentaries, mystery storytelling, video podcasts, or cross-platform Shorts & Reels, SceneFlow compresses 40-hour manual episodes down to 2–4 hours—locking your host likeness and visual universe across every episode at ~$21 per 15-min episode (~$66 per 50-min Smart 4K doc).'
              )}
            </p>

            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleStartCreator}
                className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-400 via-cyan-400 to-teal-400 px-6 py-3 text-sm sm:text-base font-bold text-slate-950 shadow-lg shadow-indigo-500/25 hover:brightness-110 transition-all cursor-pointer"
              >
                <span>
                  {prelaunchOnly
                    ? 'Request Creator Express Access ($29/mo)'
                    : money('Start Creator Express ($29/mo)')}
                </span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </button>
              <a
                href="#credit-pricing"
                className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm sm:text-base font-semibold text-white hover:bg-white/10 transition-colors"
              >
                <span>{money('Compare $29 PAYG · $29 Express · $49 Studio')}</span>
              </a>
            </div>

            {/* 4-Card Creator Sustainability Strip */}
            <div className="mt-10 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                { val: '$20.86', label: '15-Min Smart 4K Ep', sub: '~10K views break-even @ median RPM' },
                { val: '$66.46', label: '50-Min Smart 4K Doc', sub: '2–4 hr sync · -87% vs. $500 FM' },
                { val: '40h → 4h', label: '90% Faster Delivery', sub: '10× episode throughput/month' },
                { val: '70+ MLA', label: 'Global Audio Dubs', sub: '1-click multi-language reach' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-indigo-400/25 bg-slate-900/80 p-4 text-center"
                >
                  <div className="text-xl sm:text-2xl font-extrabold text-cyan-300 tabular-nums">
                    {money(stat.val)}
                  </div>
                  <div className="mt-1 text-xs font-bold text-white">{money(stat.label)}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{money(stat.sub)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Sustainable Multi-Platform Workflow Pillars */}
      <section className="py-12 border-b border-white/10 bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            {
              icon: Clock,
              title: 'Weekly Cadence for ~$102/mo All-In',
              body: 'Creator Express ($29/mo, 1,000 cr included + 1.40× wholesale) lets a weekly channel ship four 15-minute Smart 4K episodes per month for ~$102 all-in ($25.61/ep)—90% below hiring editors and voice talent.',
            },
            {
              icon: ShieldCheck,
              title: 'Audience Resonance™ YPP Protection',
              body: 'Optimize hook strength, pacing, narrative originality, and factual coherence before rendering a single frame—built specifically to pass YouTube Partner Program originality standards and maximize AVD.',
            },
            {
              icon: Globe,
              title: 'Omnichannel Reach From 1 Production Run',
              body: 'Publish 16:9 living-room Smart TV episodes, extract vertical Shorts/Reels/TikTok clips, and attach 70+ dubbed audio tracks to unlock high-RPM Tier-1 audiences globally without re-editing.',
            },
          ].map((item) => (
            <div key={item.title} className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
              <item.icon className="h-5 w-5 text-cyan-400" aria-hidden />
              <h2 className="mt-3 text-base font-bold text-white">{money(item.title)}</h2>
              <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-300">
                {money(item.body)}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Refocused Existing Creator Monetization, Walkthrough & Blueprint Sections */}
      <IndieCreatorMonetizationSection />
      <SeriesToPromoWalkthroughSection locale={locale} />
      <BlueprintStoryboardSpotlight />

      {/* Cross-Link Strip */}
      <section className="border-y border-white/10 bg-slate-900/50 py-8">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <Layers className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden />
            <span>Ready to monetize client productions or blend AI with live-action film?</span>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/for/vsp"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 hover:text-white"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              <span>White-Label VSP Solution</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
            <Link
              href="/for/filmmakers"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 hover:text-white"
            >
              <span>Independent Filmmakers Solution</span>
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
