'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import {
  ArrowRight,
  Clapperboard,
  Flame,
  Globe,
  Layers,
  Mic,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Tv,
  Users,
  Zap,
} from 'lucide-react'
import { MobileDisclosure } from '@/components/landing/MobileDisclosure'
import { openPrelaunchAccessModal } from '@/components/landing/PrelaunchAccessModal'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'

const MONETIZATION_LAYERS = [
  {
    icon: Tv,
    accent: 'text-indigo-300',
    tag: '$1.50–$10+ RPM',
    title: 'Smart TV Mid-Roll AdSense',
    detail:
      '30–60 min lean-back documentaries, science deep-dives, and indie movies unlock 4–6+ mid-roll slots and premium living-room TV CPMs—100x stronger than $0.03 Shorts RPM.',
  },
  {
    icon: Globe,
    accent: 'text-cyan-300',
    tag: '2x–4x Global Reach',
    title: '70+ Language Dubbing Multiplier',
    detail:
      'Attach native Spanish, Portuguese, Hindi, Arabic, Japanese, and Thai audio tracks inside the same YouTube video via Multi-Language Audio without re-editing visuals.',
  },
  {
    icon: TrendingUp,
    accent: 'text-emerald-300',
    tag: '$15–$35 CPM',
    title: 'Mid-Roll Brand Sponsorships',
    detail:
      'Tech, gaming, VPN, education, and AI sponsors buy on average view velocity—not raw subscriber count—turning breakout releases into $5K–$15K+ sponsored episodes.',
  },
  {
    icon: Users,
    accent: 'text-amber-300',
    tag: '$1K–$10K+/mo',
    title: 'Patreon, Memberships & Paid Hype',
    detail:
      'Convert superfans into recurring members with early access, Series Bibles, behind-the-scenes workflows, story voting, and YouTube Paid Hype during launch week.',
  },
  {
    icon: Sparkles,
    accent: 'text-fuchsia-300',
    tag: 'Retain 100% IP',
    title: 'Tubi & FAST Catalog Licensing',
    detail:
      'Package completed 45–90 minute features and multi-episode seasons for non-exclusive FAST streaming deals on Tubi, Freevee, and Filmhub while keeping full IP ownership.',
  },
] as const

export function IndieCreatorMonetizationSection() {
  const locale = useLocale()
  const t = useTranslations('indieMonetization')
  const tr = (key: string, fallback: string) =>
    localizeUsdText(t.has(key) ? t(key) : fallback, locale)
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const [mobileLane, setMobileLane] = useState<'scifi' | 'docs' | 'podcast'>('scifi')

  const scrollTo = (id: string, fallbackId?: string) => {
    const el =
      document.getElementById(id) ?? (fallbackId ? document.getElementById(fallbackId) : null)
    el?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <section
      id="indie-creator-monetization"
      className="relative scroll-mt-24 border-t border-white/10 bg-gradient-to-b from-slate-950 via-indigo-950/20 to-gray-950 py-14 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Header + Living-Room Smart TV Visual Anchor */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 text-center lg:text-start">
            <div className="inline-flex items-center gap-2 rounded-lg border border-indigo-400/35 bg-indigo-500/15 px-3.5 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-indigo-200">
              <Tv className="h-3.5 w-3.5 text-indigo-300" aria-hidden />
              {/* Path 1 · Social Media &amp; Smart TV Monetization · With Automation */}
              <span>{tr('eyebrow', 'Social Media & Smart TV Monetization · With Automation')}</span>
            </div>
            <h2 className="mt-4 text-2xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl">
              {tr('titleLead', 'Automate Cinematic, Documentary & Podcast Series.')}{' '}
              <span className="bg-gradient-to-r from-indigo-300 via-cyan-300 to-emerald-300 bg-clip-text text-transparent">
                {tr('titleAccent', 'Own Smart TV & Social Reach.')}
              </span>
            </h2>
            <p className="mt-3 sm:mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
              {tr(
                'subtitle',
                'Audiences increasingly watch more YouTube documentaries, indie cinema features, and video podcast series on living-room Smart TVs than legacy streaming apps. Lock one Series Bible, automate repeatable episode production and 70+ language dubbing, and stack five compounding social & streaming revenue layers.'
              )}
            </p>
          </div>

          <div className="lg:col-span-5">
            <div className="relative overflow-hidden rounded-2xl border border-indigo-400/25 bg-slate-900/80 shadow-2xl">
              <img
                src="/images/landing/indie-smart-tv-studio.jpg"
                alt={tr('smartTvCaption', '30–60 Min Living-Room Smart TV Format')}
                loading="lazy"
                className="aspect-video w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/90 via-transparent to-transparent" />
              <div className="absolute bottom-2.5 inset-x-3 flex items-center justify-between gap-2 text-[11px] font-semibold">
                <span className="text-indigo-200">
                  {tr('smartTvCaption', '30–60 Min Living-Room Smart TV Format')}
                </span>
                <span className="rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 text-emerald-200">
                  {tr('smartTvBadge', 'High-RPM Long-Form')}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile 3-Tab Series Lane Switcher (< lg) */}
        <div
          className="mt-6 grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-slate-900/85 p-1 lg:hidden"
          role="tablist"
          aria-label="Choose Social Media Series Lane"
        >
          <button
            type="button"
            role="tab"
            title={tr('lanes.scifi.badge', 'Lane 1 · Cinematic Series')}
            aria-selected={mobileLane === 'scifi'}
            onClick={() => setMobileLane('scifi')}
            className={`min-h-[40px] rounded-lg px-2 py-2 text-[11px] font-bold transition-colors cursor-pointer ${
              mobileLane === 'scifi'
                ? 'bg-indigo-500/25 text-indigo-100 border border-indigo-400/50'
                : 'text-slate-300 border border-transparent'
            }`}
          >
            {tr('mobileTabs.scifi', 'Cinematic')}
          </button>
          <button
            type="button"
            role="tab"
            title={tr('lanes.docs.badge', 'Lane 2 · Documentary Series')}
            aria-selected={mobileLane === 'docs'}
            onClick={() => setMobileLane('docs')}
            className={`min-h-[40px] rounded-lg px-2 py-2 text-[11px] font-bold transition-colors cursor-pointer ${
              mobileLane === 'docs'
                ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                : 'text-slate-300 border border-transparent'
            }`}
          >
            {tr('mobileTabs.docs', 'Documentary')}
          </button>
          <button
            type="button"
            role="tab"
            title={tr('lanes.podcast.badge', 'Lane 3 · Podcast Series')}
            aria-selected={mobileLane === 'podcast'}
            onClick={() => setMobileLane('podcast')}
            className={`min-h-[40px] rounded-lg px-2 py-2 text-[11px] font-bold transition-colors cursor-pointer ${
              mobileLane === 'podcast'
                ? 'bg-fuchsia-500/20 text-fuchsia-100 border border-fuchsia-400/50'
                : 'text-slate-300 border border-transparent'
            }`}
          >
            {tr('mobileTabs.podcast', 'Podcasts')}
          </button>
        </div>

        {/* Three Automated Social Media & Smart TV Series Lanes */}
        <div className="mt-4 lg:mt-10 grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div
            className={`rounded-2xl border border-indigo-500/30 bg-slate-900/80 p-5 sm:p-6 ${
              mobileLane === 'scifi' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-200">
                <Clapperboard className="h-3 w-3" aria-hidden />
                {tr('lanes.scifi.badge', 'Lane 1 · Cinematic Series')}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300">
                <Flame className="h-3.5 w-3.5" aria-hidden />
                {tr('lanes.scifi.metric', '7-Day Hype IP')}
              </span>
            </div>
            <h3 className="mt-3 text-lg font-bold text-white">
              {tr('lanes.scifi.title', 'Shared-Universe Sci-Fi / Drama Series & (Full Movie) Features')}
            </h3>
            <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-300">
              {tr(
                'lanes.scifi.body',
                'Lock cast, locations, and tone in Series Room, automate recurring episodes, then package 45–60 minute (Full Movie) cuts for TV movie night. Render continuity-locked dialogue and kinetic action on Google Cloud Vertex AI (Omni 1.2 Flash)—then trigger Hour-1 YouTube Hype alerts.'
              )}
            </p>
          </div>

          <div
            className={`rounded-2xl border border-cyan-500/25 bg-slate-900/80 p-5 sm:p-6 ${
              mobileLane === 'docs' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
                <Tv className="h-3 w-3" aria-hidden />
                {tr('lanes.docs.badge', 'Lane 2 · Documentary Series')}
              </span>
              <span className="text-[11px] font-semibold text-emerald-300">
                {tr('lanes.docs.metric', '$4–$10+ Tier-1 RPM')}
              </span>
            </div>
            <h3 className="mt-3 text-lg font-bold text-white">
              {tr('lanes.docs.title', 'Documentaries, Science Deep-Dives & Historical Docudramas')}
            </h3>
            <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-300">
              {tr(
                'lanes.docs.body',
                'Living-room viewers actively binge 30–60 minute deep dives on space, physics, ancient civilizations, engineering marvels, and business history. Combine Express 4K Cinema with automated historical reenactments for ultra-low compute cost, high retention, and advertiser-friendly RPMs.'
              )}
            </p>
          </div>

          <div
            className={`rounded-2xl border border-fuchsia-500/30 bg-slate-900/80 p-5 sm:p-6 ${
              mobileLane === 'podcast' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-fuchsia-400/35 bg-fuchsia-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-fuchsia-200">
                <Mic className="h-3 w-3" aria-hidden />
                {tr('lanes.podcast.badge', 'Lane 3 · Podcast Series')}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300">
                <Zap className="h-3.5 w-3.5" aria-hidden />
                {tr('lanes.podcast.metric', 'Automated Cadence')}
              </span>
            </div>
            {/* Automated Video Podcast &amp; Visual-Essay Series */}
            <h3 className="mt-3 text-lg font-bold text-white">
              {tr('lanes.podcast.title', 'Automated Video Podcast & Visual-Essay Series')}
            </h3>
            <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-300">
              {tr(
                'lanes.podcast.body',
                'Run weekly multi-host shows, investigative explainers, or commentary networks with consistent studio sets and cloned/licensed voices. Automatically generate full 16:9 YouTube & Spotify Video episodes, 70+ language audio dubs, and vertical Shorts/Reels highlight clips for omnichannel sponsorship revenue.'
              )}
            </p>
          </div>
        </div>

        {/* Always-Visible Mobile 5-Metric Revenue Proof Strip */}
        <div
          data-testid="indie-monetization-mobile-metrics"
          className="mt-4 flex flex-wrap items-center justify-center gap-1.5 md:hidden"
        >
          {MONETIZATION_LAYERS.map((layer, idx) => {
            const locTag = tr(`layers.${idx}.tag`, layer.tag)
            const locTitle = tr(`layers.${idx}.title`, layer.title)
            return (
              <span
                key={layer.title}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900/85 px-2.5 py-1 text-[11px] font-semibold text-slate-200"
              >
                <span className={layer.accent}>{locTag}</span>
                <span className="text-slate-400">·</span>
                <span>{locTitle.split(' ')[0]}</span>
              </span>
            )
          })}
        </div>

        {/* 5-Layer Monetization Stack */}
        <MobileDisclosure
          title={tr('stackTitle', 'The 5-Layer Indie AI Studio Revenue Stack')}
          subtitle={tr(
            'stackSubtitle',
            'AdSense ($1.50–$10+ RPM) · 70+ Dubs · $15–$35 CPM Sponsors · Patreon · Tubi/FAST (100% IP)'
          )}
          badge="5"
          icon={<TrendingUp className="h-4 w-4 text-emerald-300" aria-hidden />}
          locale={locale}
          accent="indigo"
          className="mt-4 sm:mt-8"
          testId="indie-monetization-stack-disclosure"
        >
          <div>
            <div className="mb-4 hidden md:flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-400">
                {tr('stackTitle', 'The 5-Layer Indie AI Studio Revenue Stack')}
              </h3>
              <span className="text-xs text-slate-400">
                {tr('stackNote', 'One continuity-locked IP catalog · Five compounding income streams')}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
              {MONETIZATION_LAYERS.map((layer, idx) => {
                const Icon = layer.icon
                return (
                  <div
                    key={layer.title}
                    className="flex flex-col rounded-2xl border border-white/10 bg-slate-900/70 p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Icon className={`h-5 w-5 ${layer.accent}`} aria-hidden />
                      <span className="rounded-md border border-white/10 bg-slate-950/80 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
                        {tr(`layers.${idx}.tag`, layer.tag)}
                      </span>
                    </div>
                    <h4 className="mt-3 text-sm font-bold text-white">
                      {tr(`layers.${idx}.title`, layer.title)}
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {tr(`layers.${idx}.detail`, layer.detail)}
                    </p>
                  </div>
                )
              })}
            </div>
          </div>
        </MobileDisclosure>

        {/* Always-Visible YPP Compliance Safeguard & Conversion CTAs */}
        <div className="mt-6 sm:mt-8 rounded-2xl border border-indigo-400/25 bg-gradient-to-r from-indigo-950/40 via-slate-900/90 to-cyan-950/30 p-5 sm:p-6">
          <div className="grid gap-5 lg:grid-cols-[1fr_auto] lg:items-center">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />
                {tr(
                  'safeguardBadge',
                  'Built to Pass YouTube’s Inauthentic Content Policy & Protect Ad RPM'
                )}
              </div>
              <p className="text-xs sm:text-sm leading-relaxed text-slate-200">
                {tr(
                  'safeguardBody',
                  'YouTube demonetizes generic prompt-spammed clips—but actively rewards original, human-directed narrative films. SceneFlow replaces 6 disconnected subscriptions with Audience Resonance™ story QA, Continuity Vault locks, Hybrid 4K Express + Omni 1.2 Flash motion, 70+ language audio dubbing, and Hour-1 Hype Launch Alerts.'
                )}
              </p>
              <div className="hidden sm:flex flex-wrap gap-3 pt-1 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-indigo-300" aria-hidden />
                  {tr('safeguardBullets.0', 'Real storyline retention (not random clips)')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Flame className="h-3.5 w-3.5 text-amber-300" aria-hidden />
                  {tr('safeguardBullets.1', 'Built-in 7-Day YouTube Hype email triggers')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clapperboard className="h-3.5 w-3.5 text-cyan-300" aria-hidden />
                  {tr('safeguardBullets.2', 'Synthetic Media disclosure & RPM guardrails')}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5">
              {prelaunchOnly ? (
                <button
                  type="button"
                  title={tr('ctaPrelaunch', 'Request Pre-Launch Access')}
                  onClick={() => {
                    if (
                      !openPrelaunchAccessModal({
                        tier: 'explorer',
                        source: 'indie-creator-monetization',
                      })
                    ) {
                      window.location.href = getSignupUrlForTier('explorer')
                    }
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-5 py-3 text-sm font-bold text-slate-950 transition-opacity hover:opacity-95 cursor-pointer"
                >
                  <span>{tr('ctaPrelaunch', 'Request Pre-Launch Access')}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                </button>
              ) : (
                <Link
                  href={getSignupUrlForTier('explorer')}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-5 py-3 text-sm font-bold text-slate-950 transition-opacity hover:opacity-95"
                >
                  <span>{tr('ctaLaunch', 'Launch Your Indie Studio ($9)')}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                </Link>
              )}
              <button
                type="button"
                onClick={() => scrollTo('credit-pricing', 'pricing')}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
              >
                <span>{tr('ctaCompare', 'Compare Creator & Studio Plans')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
