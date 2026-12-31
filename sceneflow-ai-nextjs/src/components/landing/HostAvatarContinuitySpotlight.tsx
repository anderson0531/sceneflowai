'use client'

import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Heart,
  Mic,
  QrCode,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { HOST_AVATAR_SPOTLIGHT_COPY } from '@/config/landing/landingSectionsI18nCopy'
import { formatLandingCurrency, localizeUsdText } from '@/lib/i18n/landingCurrency'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { openPrelaunchAccessModal } from '@/components/landing/PrelaunchAccessModal'
import { FounderAvatarPodcastTheater } from '@/components/landing/FounderAvatarPodcastTheater'

export const HOST_AVATAR_SPOTLIGHT_ID = 'host-avatar-continuity'

const PERSONA_ICONS = {
  creators: Mic,
  realEstate: Building2,
  memoirs: Heart,
} as const

const PERSONA_ACCENTS = {
  creators: 'border-cyan-500/35 bg-cyan-500/15 text-cyan-300',
  realEstate: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  memoirs: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
} as const

export interface HostAvatarContinuitySpotlightProps {
  /** Adjusts the secondary navigation CTA so it points to the complementary track. */
  context?: 'home' | 'creators' | 'vsp'
}

export function HostAvatarContinuitySpotlight({
  context = 'home',
}: HostAvatarContinuitySpotlightProps) {
  const locale = useLocale()
  const t = useTranslations('hostAvatarSpotlight')
  const fb = HOST_AVATAR_SPOTLIGHT_COPY
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const formattedStarterPrice = formatLandingCurrency(9, locale)

  const tr = (key: string, fallback: string) =>
    localizeUsdText(t.has(key) ? t(key) : fallback, locale)

  const ctaStartLabel = t.has('ctaStart')
    ? t('ctaStart', { price: formattedStarterPrice })
    : fb.ctaStart.replace('{price}', formattedStarterPrice)

  const rawLiveItems = t.has('liveTierItems') ? (t.raw('liveTierItems') as unknown) : null
  const liveTierItems =
    Array.isArray(rawLiveItems) && rawLiveItems.length > 0
      ? (rawLiveItems as string[])
      : [...fb.liveTierItems]

  const rawSoonItems = t.has('comingSoonTierItems')
    ? (t.raw('comingSoonTierItems') as unknown)
    : null
  const comingSoonTierItems =
    Array.isArray(rawSoonItems) && rawSoonItems.length > 0
      ? (rawSoonItems as string[])
      : [...fb.comingSoonTierItems]

  const rawPersonas = t.has('personas') ? (t.raw('personas') as unknown) : null
  const personas =
    Array.isArray(rawPersonas) && rawPersonas.length === fb.personas.length
      ? (rawPersonas as Array<{
          id: string
          tag: string
          title: string
          description: string
        }>)
      : fb.personas

  const secondaryHref = context === 'vsp' ? '/for/creators' : '/for/video-services'
  const secondaryLabel =
    context === 'vsp'
      ? tr('ctaCreators', fb.ctaCreators)
      : tr('ctaVsp', fb.ctaVsp)

  return (
    <section
      id={HOST_AVATAR_SPOTLIGHT_ID}
      data-testid="host-avatar-continuity-spotlight"
      aria-label={tr('ariaLabel', fb.ariaLabel)}
      className="scroll-mt-24 border-t border-slate-800/80 bg-gradient-to-b from-slate-950 via-[#0a1020] to-slate-950 py-12 sm:py-16"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-cyan-500/25 bg-gradient-to-br from-slate-900/95 via-slate-900/90 to-indigo-950/30 p-5 shadow-xl sm:p-8 lg:p-10">
          {/* Header Row */}
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                  <QrCode className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden />
                  <span>{tr('liveBadge', fb.liveBadge)}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/35 bg-violet-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-violet-200">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden />
                  <span>{tr('comingSoonBadge', fb.comingSoonBadge)}</span>
                </span>
              </div>

              <h2 className="mt-3 text-balance text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
                {tr('headlineLead', fb.headlineLead)}{' '}
                <span className="bg-gradient-to-r from-cyan-300 via-sky-300 to-violet-300 bg-clip-text text-transparent">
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
                  onClick={() =>
                    openPrelaunchAccessModal({
                      tier: 'explorer',
                      source: 'host-avatar-spotlight',
                    })
                  }
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-cyan-500/20 transition hover:brightness-110"
                >
                  <span>{tr('ctaPrelaunch', fb.ctaPrelaunch)}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden />
                </button>
              ) : (
                <Link
                  href={getSignupUrlForTier('explorer')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-cyan-500/20 transition hover:brightness-110"
                >
                  <span>{ctaStartLabel}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden />
                </Link>
              )}

              <Link
                href={secondaryHref}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-cyan-500/40 hover:text-white"
              >
                <span>{secondaryLabel}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden />
              </Link>
            </div>
          </div>

          {/* Live Founder Proof Theater: 15:00 Full Avatar Episode (16:9) + 50s Vertical Promo (9:16) */}
          <FounderAvatarPodcastTheater context={context} />

          {/* Transparent Two-Tier Split: Proven Live Today vs Next-Gen Vertex Avatar Roadmap */}
          <div className="mt-6 grid grid-cols-1 gap-3.5 md:grid-cols-2">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden />
                <span>{tr('liveTierTitle', fb.liveTierTitle)}</span>
              </div>
              <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-200 sm:text-[13px]">
                {liveTierItems.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                    <span>{localizeUsdText(item, locale)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-violet-500/30 bg-violet-950/20 p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-violet-200">
                <Sparkles className="h-4 w-4 shrink-0 text-violet-300" aria-hidden />
                <span>{tr('comingSoonTierTitle', fb.comingSoonTierTitle)}</span>
              </div>
              <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-200 sm:text-[13px]">
                {comingSoonTierItems.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" />
                    <span>{localizeUsdText(item, locale)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* 3 Persona Cards: Podcast Hosts, Real Estate Agents/VSPs, Video Memoirs */}
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
            {personas.map((persona) => {
              const Icon =
                PERSONA_ICONS[persona.id as keyof typeof PERSONA_ICONS] ?? Mic
              const accent =
                PERSONA_ACCENTS[persona.id as keyof typeof PERSONA_ACCENTS] ??
                PERSONA_ACCENTS.creators
              return (
                <div
                  key={persona.id}
                  className="flex flex-col rounded-xl border border-slate-800 bg-slate-950/75 p-4 transition hover:border-slate-700"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${accent}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="rounded-full border border-slate-700/80 bg-slate-900 px-2.5 py-0.5 text-[10px] font-semibold text-slate-300">
                      {localizeUsdText(persona.tag, locale)}
                    </span>
                  </div>
                  <h3 className="mt-3.5 text-sm font-bold text-white sm:text-base">
                    {localizeUsdText(persona.title, locale)}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-[13px]">
                    {localizeUsdText(persona.description, locale)}
                  </p>
                </div>
              )
            })}
          </div>

          {/* Consent-Verified Biometric Safeguard Footer Strip */}
          <div className="mt-6 flex flex-col gap-2 rounded-xl border border-cyan-500/20 bg-slate-950/80 px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
            <ShieldCheck className="h-5 w-5 shrink-0 text-cyan-400" aria-hidden />
            <p className="text-xs leading-relaxed text-slate-300">
              <strong className="font-semibold text-white">
                {tr('safeguardTitle', fb.safeguardTitle)}
              </strong>{' '}
              {tr('safeguardBody', fb.safeguardBody)}
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
