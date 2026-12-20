'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import {
  ArrowRight,
  Building2,
  Clapperboard,
  Compass,
  Film,
  Globe,
  Layers,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
} from 'lucide-react'
import type { MonetizeTrackFilter } from '@/components/landing/DualTrackGatewayStrip'

export const PERSPECTIVE_ANCHOR_SECTION_ID = 'perspective-anchor'

interface PerspectiveIdentityStripProps {
  activeTrack?: MonetizeTrackFilter
  onSelectPerspective?: (track: 'social' | 'whitelabel', targetId?: string) => void
}

const CONTINUITY_PILLAR_ICONS = [Users, Layers, Globe, SlidersHorizontal] as const

export function PerspectiveIdentityStrip({
  activeTrack,
  onSelectPerspective,
}: PerspectiveIdentityStripProps = {}) {
  const t = useTranslations('perspectiveAnchor')
  const tr = (key: string, fallback: string) => (t.has(key) ? t(key) : fallback)

  const handleChoose = (track: 'social' | 'whitelabel', targetId: string) => {
    if (onSelectPerspective) {
      onSelectPerspective(track, targetId)
      return
    }
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${targetId}`)
      window.dispatchEvent(new HashChangeEvent('hashchange'))
      requestAnimationFrame(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' })
      })
    }
  }

  const pillars = [
    {
      idx: 0,
      fallbackLabel: 'Locked Cast & Aging',
      fallbackDetail: 'Same faces & wardrobes from scene 1 to 100',
    },
    {
      idx: 1,
      fallbackLabel: 'Consistent Sets & Props',
      fallbackDetail: 'Reuse rooms, worlds & objects across episodes',
    },
    {
      idx: 2,
      fallbackLabel: '70+ Language Dubbing',
      fallbackDetail: 'Native voices, lip-sync & score from one master',
    },
    {
      idx: 3,
      fallbackLabel: 'Autopilot + Shot Control',
      fallbackDetail: 'Agents run production; override any frame anytime',
    },
  ] as const

  const creatorBullets = [
    tr(
      'creator.bullets.0',
      'Produce 1-hour+ films, episodic series, documentaries & automated video podcasts'
    ),
    tr(
      'creator.bullets.1',
      'Lock characters, voices & sets once in your Series Bible and Continuity Vault'
    ),
    tr(
      'creator.bullets.2',
      'Monetize across YouTube Smart TV, sponsorships, memberships & FAST licensing (100% IP)'
    ),
  ]

  const providerBullets = [
    tr(
      'provider.bullets.0',
      'Automated branded client intake, narrated storyboards, photo-likeness & optional 1080p MP4s'
    ),
    tr(
      'provider.bullets.1',
      'Quote-gated Production Stage with hard credit caps so you control pricing and margins'
    ),
    tr(
      'provider.bullets.2',
      'Deliver Real Estate 360° + Living Tours, 15-min multilingual property films, memoirs & brand studios with 0% rev share'
    ),
  ]

  return (
    <section
      id={PERSPECTIVE_ANCHOR_SECTION_ID}
      data-testid="perspective-identity-strip"
      aria-label={tr('ariaLabel', 'One AI Production Platform, Two Perspectives')}
      className="relative scroll-mt-24 md:scroll-mt-28 border-b border-white/10 bg-gradient-to-b from-slate-950 via-[#09111F] to-slate-950 py-10 sm:py-14"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Plain-English 1-Sentence Category Anchor */}
        <div className="mx-auto max-w-4xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-200">
            <Sparkles className="h-3.5 w-3.5 text-cyan-300 shrink-0" aria-hidden />
            <span>{tr('badge', 'One Platform · Two Perspectives')}</span>
          </div>

          <h2 className="mt-3 text-balance text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
            {tr('headlineLead', 'Built for')}{' '}
            <span className="bg-gradient-to-r from-indigo-300 via-cyan-300 to-emerald-300 bg-clip-text text-transparent">
              {tr('headlineAccent', 'Creators & White-Label Video Service Providers.')}
            </span>
          </h2>

          <p className="mx-auto mt-3 max-w-3xl text-sm leading-relaxed text-slate-300 sm:text-base">
            {tr(
              'definition',
              'SceneFlow is a cloud AI film and video production studio engineered for long-form continuity—used directly by Creators to publish original films and series, or white-labeled by Video Service Providers as their invisible client production engine.'
            )}
          </p>
        </div>

        {/* Side-by-Side 2-Perspective Self-Selection Cards */}
        <div className="mt-7 grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
          {/* Perspective 1: Creators */}
          <div
            data-testid="perspective-card-creator"
            className={`flex flex-col justify-between rounded-2xl border p-5 sm:p-6 transition-colors ${
              activeTrack === 'social'
                ? 'border-indigo-400/60 bg-gradient-to-br from-indigo-950/35 via-slate-900/95 to-slate-950 shadow-lg shadow-indigo-500/10'
                : 'border-indigo-500/25 bg-gradient-to-br from-indigo-950/25 via-slate-900/90 to-slate-950 hover:border-indigo-400/50'
            }`}
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-white/10">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-400/35 bg-indigo-500/15 text-indigo-300">
                    <Clapperboard className="h-5 w-5" aria-hidden />
                  </span>
                  <div>
                    <p className="!mb-0 text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-300">
                      {tr('creator.eyebrow', 'Perspective 1 · Direct Studio Use')}
                    </p>
                    <h3 className="text-lg font-bold text-white sm:text-xl">
                      {tr('creator.title', 'Independent Creators & Filmmakers')}
                    </h3>
                  </div>
                </div>
                <span className="rounded-md border border-indigo-400/30 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-200">
                  {tr('creator.badge', 'Own 100% IP')}
                </span>
              </div>

              <p className="mt-3.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                {tr(
                  'creator.summary',
                  'You are the director and publisher. Turn a concept or script into continuity-locked series, documentaries, movies, and video podcasts—without juggling fragmented prompt tools.'
                )}
              </p>

              <ul className="mt-3.5 space-y-2 text-xs text-slate-200 sm:text-sm">
                {creatorBullets.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Film className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-400" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2.5 pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={() => handleChoose('social', 'indie-creator-monetization')}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-400 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 transition-opacity hover:opacity-95 cursor-pointer"
              >
                <span>{tr('creator.ctaPrimary', 'Explore Creator Path')}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => handleChoose('social', 'production-examples')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-400/35 bg-indigo-500/10 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-indigo-100 transition-colors hover:bg-indigo-500/25 cursor-pointer"
              >
                <span>{tr('creator.ctaSecondary', 'Watch 6 Genre Examples')}</span>
              </button>
            </div>
          </div>

          {/* Perspective 2: White-Label Video Service Providers */}
          <div
            data-testid="perspective-card-whitelabel"
            className={`flex flex-col justify-between rounded-2xl border p-5 sm:p-6 transition-colors ${
              activeTrack === 'whitelabel'
                ? 'border-emerald-400/60 bg-gradient-to-br from-emerald-950/35 via-slate-900/95 to-slate-950 shadow-lg shadow-emerald-500/10'
                : 'border-emerald-500/25 bg-gradient-to-br from-emerald-950/25 via-slate-900/90 to-slate-950 hover:border-emerald-400/50'
            }`}
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-white/10">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
                    <Building2 className="h-5 w-5" aria-hidden />
                  </span>
                  <div>
                    <p className="!mb-0 text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-300">
                      {tr('provider.eyebrow', 'Perspective 2 · B2B Studio Backend')}
                    </p>
                    <h3 className="text-lg font-bold text-white sm:text-xl">
                      {tr('provider.title', 'White-Label Video Service Providers')}
                    </h3>
                  </div>
                </div>
                <span className="rounded-md border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">
                  {tr('provider.badge', '0% Rev Share')}
                </span>
              </div>

              <p className="mt-3.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                {tr(
                  'provider.summary',
                  'Your clients see your brand, domain, and pricing—never SceneFlow. Automate client intake and storyboard approvals, quote production on your terms, and scale delivery with built-in budget guardrails.'
                )}
              </p>

              <ul className="mt-3.5 space-y-2 text-xs text-slate-200 sm:text-sm">
                {providerBullets.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2.5 pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={() => handleChoose('whitelabel', 'white-label-studios')}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 transition-opacity hover:opacity-95 cursor-pointer"
              >
                <span>{tr('provider.ctaPrimary', 'Explore White-Label Studio Path')}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </button>
              <Link
                href="/for/real-estate"
                data-testid="perspective-real-estate-cta"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-500/15 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/25"
              >
                <Compass className="h-3.5 w-3.5 text-cyan-300 shrink-0" aria-hidden />
                <span>{tr('provider.ctaRealEstate', 'Real Estate 360° & Living Tours')}</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Compact Universal 4-Pillar Continuity Strip (Shared Engine Under Both Perspectives) */}
        <div
          data-testid="universal-continuity-strip"
          className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {pillars.map((pillar) => {
            const Icon = CONTINUITY_PILLAR_ICONS[pillar.idx]
            return (
              <div
                key={pillar.idx}
                className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-slate-900/75 px-3.5 py-3"
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-cyan-400/30 bg-cyan-500/10 text-cyan-300">
                  <Icon className="h-3.5 w-3.5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="!mb-0 text-xs font-bold text-white">
                    {tr(`pillars.${pillar.idx}.label`, pillar.fallbackLabel)}
                  </p>
                  <p className="!mb-0 mt-0.5 text-[11px] leading-snug text-slate-400">
                    {tr(`pillars.${pillar.idx}.detail`, pillar.fallbackDetail)}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
