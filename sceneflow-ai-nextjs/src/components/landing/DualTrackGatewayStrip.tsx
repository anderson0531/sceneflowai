'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import {
  ArrowRight,
  Building2,
  Clapperboard,
  Compass,
  Layers,
  Mic,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Tv,
  Zap,
} from 'lucide-react'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'
import { NvidiaInceptionBadge } from './NvidiaInceptionBadge'

export type MonetizeTrackFilter = 'all' | 'social' | 'whitelabel'

type MobileCardTab = 'social' | 'whitelabel'

interface DualTrackGatewayStripProps {
  /** Optional controlled filter controlling which deep-dive monetization sections render below */
  activeTrack?: MonetizeTrackFilter
  onSelectTrack?: (track: MonetizeTrackFilter) => void
}

const SOCIAL_SERIES_FORMATS = [
  'Cinematic Series & Movies',
  'Documentary Series',
  'Automated Podcast Series',
  '70+ Language Dubbing',
] as const

const WHITE_LABEL_VERTICALS = [
  'Video Memoirs',
  'Brand & Promo Films',
  'Training & SOPs',
  'Property & Event Tours',
] as const

export function DualTrackGatewayStrip({
  activeTrack,
  onSelectTrack,
}: DualTrackGatewayStripProps = {}) {
  const locale = useLocale()
  const t = useTranslations('monetizeHub')
  const tr = (key: string, fallback: string) =>
    localizeUsdText(t.has(key) ? t(key) : fallback, locale)
  const [internalTrack, setInternalTrack] = useState<MonetizeTrackFilter>('social')
  const [mobileCard, setMobileCard] = useState<MobileCardTab>('social')

  const currentTrack = activeTrack ?? internalTrack
  const setTrack = (track: MonetizeTrackFilter) => {
    setInternalTrack(track)
    onSelectTrack?.(track)
  }

  // Keep mobile preview card synchronized when track changes externally (e.g. Hero/Header deep links)
  useEffect(() => {
    if (activeTrack === 'social' || activeTrack === 'whitelabel') {
      setMobileCard(activeTrack)
    }
  }, [activeTrack])

  const selectMobileCard = (nextCard: MobileCardTab) => {
    setMobileCard(nextCard)
    if (currentTrack !== 'all' && currentTrack !== nextCard) {
      setTrack(nextCard)
    }
  }

  const scrollToTrackTarget = (
    targetId: string,
    requiredTrack: 'social' | 'whitelabel',
    fallbackId?: string
  ) => {
    if (currentTrack !== requiredTrack) {
      setTrack(requiredTrack)
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el =
          document.getElementById(targetId) ??
          (fallbackId ? document.getElementById(fallbackId) : null)
        el?.scrollIntoView({ behavior: 'smooth' })
      })
    })
  }

  const scrollTo = (id: string, fallbackId?: string) => {
    const el =
      document.getElementById(id) ?? (fallbackId ? document.getElementById(fallbackId) : null)
    el?.scrollIntoView({ behavior: 'smooth' })
  }

  const socialFormats = t.has('social.formats')
    ? (t.raw('social.formats') as string[])
    : SOCIAL_SERIES_FORMATS
  const whiteLabelFormats = t.has('whitelabel.formats')
    ? (t.raw('whitelabel.formats') as string[])
    : WHITE_LABEL_VERTICALS

  return (
    <section
      id="monetize"
      data-testid="how-to-monetize-section"
      aria-label="How to Monetize SceneFlow"
      className="relative scroll-mt-24 md:scroll-mt-28 border-t border-emerald-500/25 bg-gradient-to-b from-slate-950 via-[#09111F] to-slate-950 py-12 sm:py-20"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -top-20 left-1/2 h-64 w-[760px] -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-500/15 via-cyan-500/10 to-emerald-500/15 blur-[120px]"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Act 03 Chapter Header: How to Monetize SceneFlow */}
        <div className="mx-auto mb-6 flex max-w-4xl flex-col items-center gap-3 text-center sm:mb-10">
          <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-400" aria-hidden />
            <span>
              {tr(
                'eyebrow',
                'Act 03 · How to Monetize SceneFlow · One Credit Engine · Two Ways to Build'
              )}
            </span>
          </div>

          <h2 className="text-balance text-2xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl">
            {tr('titleLead', 'Turn One Production Engine Into')}{' '}
            <span className="bg-gradient-to-r from-indigo-300 via-cyan-300 to-emerald-300 bg-clip-text text-transparent">
              {tr('titleAccent', 'Two Automated Revenue Models.')}
            </span>
          </h2>

          <p className="max-w-3xl text-xs leading-relaxed text-slate-300 sm:text-base">
            {tr(
              'subtitle',
              'Produce recurring Cinematic, Documentary & Podcast series as an independent Creator — or operate a 100% White-Label Video Service Provider studio delivering client films, memoirs, training, brand stories, and specialty vertical packages with zero SceneFlow revenue share.'
            )}
          </p>

          <NvidiaInceptionBadge variant="pill" />
        </div>

        {/* Mobile 2-Track Selector (< lg) */}
        <div
          className="mb-4 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-slate-900/80 p-1 lg:hidden"
          role="tablist"
          aria-label="Choose monetization path"
        >
          <button
            type="button"
            role="tab"
            title={tr('mobileTabSocial', 'Creators')}
            aria-selected={mobileCard === 'social'}
            onClick={() => selectMobileCard('social')}
            className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
              mobileCard === 'social'
                ? 'bg-indigo-500/25 text-indigo-100 border border-indigo-400/50'
                : 'text-slate-300 hover:text-white border border-transparent'
            }`}
          >
            <Tv className="h-3.5 w-3.5 shrink-0 text-indigo-300" aria-hidden />
            <span>{tr('mobileTabSocial', 'Creators')}</span>
          </button>
          <button
            type="button"
            role="tab"
            title={tr('mobileTabWhiteLabel', 'White-Label Studios')}
            aria-selected={mobileCard === 'whitelabel'}
            onClick={() => selectMobileCard('whitelabel')}
            className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
              mobileCard === 'whitelabel'
                ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/50'
                : 'text-slate-300 hover:text-white border border-transparent'
            }`}
          >
            <Building2 className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden />
            <span>{tr('mobileTabWhiteLabel', 'White-Label Studios')}</span>
          </button>
        </div>

        {/* Clean Typographic 2-Path Architecture (zero decorative placeholder images) */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
          {/* Path 1: Creators & Indie Studios (Social Media & Smart TV Monetization With Automation) */}
          <div
            data-testid="monetize-path-social"
            className={`flex-col justify-between rounded-2xl border p-5 sm:p-7 transition-colors ${
              currentTrack === 'social'
                ? 'border-indigo-400/65 bg-gradient-to-br from-indigo-950/40 via-slate-900/95 to-slate-950 shadow-xl shadow-indigo-500/10'
                : 'border-indigo-500/25 bg-gradient-to-br from-indigo-950/25 via-slate-900/90 to-slate-950'
            } ${mobileCard === 'social' ? 'flex' : 'hidden lg:flex'}`}
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-400/35 bg-indigo-500/15 text-indigo-300">
                    <Clapperboard className="h-5 w-5" aria-hidden />
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                      {tr('social.eyebrow', 'Path 1 · Creators · Social Media & Smart TV Monetization')}
                    </span>
                    <h3 className="text-lg font-bold text-white sm:text-xl">
                      {tr('social.title', 'Cinematic, Documentary & Podcast Series')}
                    </h3>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-indigo-200">
                  <Zap className="h-3 w-3 text-cyan-300" aria-hidden />
                  <span>{tr('social.badge', 'With Automation')}</span>
                </span>
              </div>

              {/* Explicit Format Chips */}
              <div className="mt-4 flex flex-wrap gap-1.5">
                {socialFormats.map((fmt) => (
                  <span
                    key={fmt}
                    className="inline-flex items-center rounded-md border border-indigo-400/25 bg-indigo-500/10 px-2.5 py-1 text-[11px] font-semibold text-indigo-100"
                  >
                    {fmt}
                  </span>
                ))}
              </div>

              <p className="mt-4 text-xs leading-relaxed text-slate-300 sm:text-sm">
                {tr(
                  'social.description',
                  'Lock one universe in your Continuity Vault and automate recurring episodes across Cinematic Series, Documentaries, and Video Podcasts. Stack YouTube Smart TV mid-roll AdSense ($4–$10+ RPM), automated Shorts/Reels clip packs, 70+ language dubbing reach, brand sponsorships, Patreon & Tubi/FAST licensing.'
                )}
              </p>

              <ul className="mt-4 space-y-2 text-xs text-slate-300">
                <li className="flex items-start gap-2">
                  <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-400" aria-hidden />
                  <span>
                    <strong className="text-white">
                      {tr('social.bullets.0.lead', 'Under 30 min:')}
                    </strong>{' '}
                    {tr(
                      'social.bullets.0.body',
                      'Share an illustrated 15-chapter Narrated Storyboard Player with score before full 4K production'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Mic className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden />
                  <span>
                    <strong className="text-white">
                      {tr('social.bullets.1.lead', 'Automated Series Pipeline:')}
                    </strong>{' '}
                    {tr(
                      'social.bullets.1.body',
                      'Batch episode direction, 70+ language dubbed audio tracks & Hour-1 YouTube Hype launch alerts'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-400" aria-hidden />
                  <span>
                    {tr(
                      'social.bullets.2.body',
                      'Audience Resonance™ story QA built to protect YPP monetization & Ad RPM'
                    )}
                  </span>
                </li>
              </ul>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2.5 pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={() =>
                  scrollToTrackTarget('indie-creator-monetization', 'social', 'credit-pricing')
                }
                className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-400 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 transition-opacity hover:opacity-95 cursor-pointer"
              >
                <span>{tr('social.ctaPrimary', 'Explore Social & Smart TV Path')}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => scrollTo('credit-pricing', 'pricing')}
                className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-indigo-100 transition-colors hover:bg-indigo-500/30 cursor-pointer"
              >
                <span>{tr('social.ctaSecondary', 'View Credit Pricing')}</span>
              </button>
            </div>
          </div>

          {/* Path 2: White-Label Video Service Providers (Client Production Backend) */}
          <div
            data-testid="monetize-path-whitelabel"
            className={`flex-col justify-between rounded-2xl border p-5 sm:p-7 transition-colors ${
              currentTrack === 'whitelabel'
                ? 'border-emerald-400/65 bg-gradient-to-br from-emerald-950/40 via-slate-900/95 to-slate-950 shadow-xl shadow-emerald-500/10'
                : 'border-emerald-500/30 bg-gradient-to-br from-emerald-950/25 via-slate-900/90 to-slate-950'
            } ${mobileCard === 'whitelabel' ? 'flex' : 'hidden lg:flex'}`}
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
                    <Building2 className="h-5 w-5" aria-hidden />
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                      {tr('whitelabel.eyebrow', 'Path 2 · White-Label Video Service Providers')}
                    </span>
                    <h3 className="text-lg font-bold text-white sm:text-xl">
                      {tr('whitelabel.title', 'Branded Client Production Studio')}
                    </h3>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                  <Sparkles className="h-3 w-3 text-emerald-300" aria-hidden />
                  <span>{tr('whitelabel.badge', '0% Rev Share')}</span>
                </span>
              </div>

              {/* Explicit Vertical Chips */}
              <div className="mt-4 flex flex-wrap gap-1.5">
                {whiteLabelFormats.map((vert) => (
                  <span
                    key={vert}
                    className="inline-flex items-center rounded-md border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-100"
                  >
                    {vert}
                  </span>
                ))}
              </div>

              <p className="mt-4 text-xs leading-relaxed text-slate-300 sm:text-sm">
                {tr(
                  'whitelabel.description',
                  'Use SceneFlow as your invisible backend with bulk credit tiers, 80%–88% net margins, and 100% branded client portals across Video Memoirs, Brand Films, Training/SOPs, and specialty verticals.'
                )}
              </p>

              <ul className="mt-4 space-y-2 text-xs text-slate-300">
                <li className="flex items-start gap-2">
                  <Compass className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden />
                  <span>
                    <strong className="text-white">
                      {tr('whitelabel.bullets.0.lead', 'Automated Client Blueprints & Photo Likeness:')}
                    </strong>{' '}
                    {tr(
                      'whitelabel.bullets.0.body',
                      'Clients generate a narrated 15-chapter storyboard, optionally upload real photos or buy a 1080p Storyboard MP4, and stop cleanly at Quote Requested'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden />
                  <span>
                    <strong className="text-white">
                      {tr('whitelabel.bullets.1.lead', 'Quote-Gated, Budget-Capped Production:')}
                    </strong>{' '}
                    {tr(
                      'whitelabel.bullets.1.body',
                      'Review scope, set your client price and credit caps, then run parallel Production Agents across Memoirs, Brand, Training, or optional Real Estate 8K 360° playbooks'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden />
                  <span>
                    {tr(
                      'whitelabel.bullets.2.body',
                      '100% white-label intake, custom domains, multi-PM RBAC & BYOK Enterprise scaling'
                    )}
                  </span>
                </li>
              </ul>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2.5 pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={() =>
                  scrollToTrackTarget('white-label-studios', 'whitelabel', 'video-services')
                }
                className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 transition-opacity hover:opacity-95 cursor-pointer"
              >
                <span>{tr('whitelabel.ctaPrimary', 'Explore White-Label Studios')}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </button>
              <Link
                href={locale && locale !== 'en' ? `/showcase?lang=${encodeURIComponent(locale)}` : '/showcase'}
                className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/25"
              >
                <Sparkles className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden />
                <span>{tr('whitelabel.ctaSecondary', 'Preview Branded Storefront')}</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Optional Deep-Dive Focus Bar: lets visitors filter the monetization breakdown below with 1 click */}
        {onSelectTrack ? (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 me-1">
              {tr('filterLabel', 'Show Below:')}
            </span>
            <div
              role="group"
              aria-label="Filter monetization deep-dive sections"
              className="inline-flex flex-wrap items-center justify-center gap-1 rounded-xl border border-white/10 bg-slate-900/85 p-1"
            >
              {(
                [
                  { id: 'social', label: tr('filterSocial', 'Path 1: Creators') },
                  {
                    id: 'whitelabel',
                    label: tr('filterWhiteLabel', 'Path 2: White-Label Studios'),
                  },
                  { id: 'all', label: tr('filterAll', 'Both Paths') },
                ] as const
              ).map((opt) => {
                const selected = currentTrack === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setTrack(opt.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      selected
                        ? opt.id === 'whitelabel'
                          ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/50'
                          : opt.id === 'social'
                            ? 'bg-indigo-500/25 text-indigo-100 border border-indigo-400/50'
                            : 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/45'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}
