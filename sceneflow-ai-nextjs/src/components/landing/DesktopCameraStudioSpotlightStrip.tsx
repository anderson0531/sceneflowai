'use client'

import { Fragment } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import {
  ArrowDown,
  ArrowRight,
  ChevronRight,
  Image as ImageIcon,
  Mic,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  Video,
} from 'lucide-react'
import { DESKTOP_STUDIO_SPOTLIGHT_COPY } from '@/config/landing/landingSectionsI18nCopy'
import { formatLandingCurrency, localizeUsdText } from '@/lib/i18n/landingCurrency'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { openPrelaunchAccessModal } from '@/components/landing/PrelaunchAccessModal'

export const DESKTOP_STUDIO_SPOTLIGHT_ID = 'desktop-camera-studio'

const CARD_ICONS = {
  capture: Video,
  backgrounds: ImageIcon,
  teleprompter: UserCheck,
  filters: SlidersHorizontal,
} as const

const CARD_ACCENTS = {
  capture: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  backgrounds: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300',
  teleprompter: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  filters: 'border-purple-500/30 bg-purple-500/10 text-purple-300',
} as const

export interface DesktopCameraStudioSpotlightStripProps {
  /** Hide the secondary "/for/creators" link when already rendered on `/for/creators`. */
  hideCreatorsLink?: boolean
}

export function DesktopCameraStudioSpotlightStrip({
  hideCreatorsLink = false,
}: DesktopCameraStudioSpotlightStripProps) {
  const locale = useLocale()
  const t = useTranslations('desktopStudioSpotlight')
  const fb = DESKTOP_STUDIO_SPOTLIGHT_COPY
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const formattedStarterPrice = formatLandingCurrency(9, locale)

  const tr = (key: string, fallback: string) =>
    localizeUsdText(t.has(key) ? t(key) : fallback, locale)

  const ctaStartLabel = t.has('ctaStart')
    ? t('ctaStart', { price: formattedStarterPrice })
    : fb.ctaStart.replace('{price}', formattedStarterPrice)

  const rawCards = t.has('cards') ? (t.raw('cards') as unknown) : null
  const cards =
    Array.isArray(rawCards) && rawCards.length === fb.cards.length
      ? (rawCards as Array<{ id: string; title: string; description: string }>)
      : fb.cards

  const rawSteps = t.has('workflowSteps') ? (t.raw('workflowSteps') as unknown) : null
  const workflowSteps =
    Array.isArray(rawSteps) && rawSteps.length > 0
      ? (rawSteps as string[])
      : [...fb.workflowSteps]

  return (
    <section
      id={DESKTOP_STUDIO_SPOTLIGHT_ID}
      data-testid="desktop-camera-studio-spotlight"
      aria-label={tr('ariaLabel', fb.ariaLabel)}
      className="scroll-mt-24 border-t border-slate-800/80 bg-gradient-to-b from-slate-950 via-[#08121d] to-slate-950 py-12 sm:py-16"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-slate-900/95 via-slate-900/85 to-emerald-950/25 p-5 shadow-xl sm:p-8 lg:p-10">
          {/* Header Row */}
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                  <Mic className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden />
                  <span>{tr('badge', fb.badge)}</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-200">
                  <Sparkles className="h-3 w-3 shrink-0 text-cyan-300" aria-hidden />
                  <span>{tr('noCapBadge', fb.noCapBadge)}</span>
                </span>
              </div>

              <h2 className="mt-3 text-balance text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
                {tr('headlineLead', fb.headlineLead)}{' '}
                <span className="bg-gradient-to-r from-emerald-300 via-cyan-300 to-teal-300 bg-clip-text text-transparent">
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
                    if (!openPrelaunchAccessModal({ tier: 'express', source: 'desktop-studio-spotlight' })) {
                      window.location.href = getSignupUrlForTier('express')
                    }
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition-all hover:brightness-110 cursor-pointer"
                >
                  <span>{tr('ctaPrelaunch', fb.ctaPrelaunch)}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden />
                </button>
              ) : (
                <Link
                  href={getSignupUrlForTier('explorer')}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition-all hover:brightness-110"
                >
                  <span>{ctaStartLabel}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden />
                </Link>
              )}

              <button
                type="button"
                onClick={() => {
                  document
                    .getElementById('creator-automation-suite')
                    ?.scrollIntoView({ behavior: 'smooth' })
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-2.5 text-xs sm:text-sm font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/20 hover:border-emerald-300/60 cursor-pointer"
              >
                <span>{tr('ctaAutomation', fb.ctaAutomation)}</span>
                <ArrowDown className="h-4 w-4 shrink-0" aria-hidden />
              </button>

              {!hideCreatorsLink && (
                <Link
                  href="/for/creators"
                  className="sr-only focus:not-sr-only"
                >
                  {tr('ctaCreators', fb.ctaCreators)}
                </Link>
              )}
            </div>
          </div>

          {/* 4 Recording & 2K Host Capabilities */}
          <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {cards.map((card, idx) => {
              const key = (card.id || fb.cards[idx]?.id || 'capture') as keyof typeof CARD_ICONS
              const Icon = CARD_ICONS[key] ?? Video
              const accentClass = CARD_ACCENTS[key] ?? CARD_ACCENTS.capture
              return (
                <div
                  key={card.id || idx}
                  className="rounded-xl border border-slate-800/90 bg-slate-950/70 p-4 flex flex-col gap-2.5 hover:border-emerald-500/35 transition-colors"
                >
                  <div
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${accentClass}`}
                  >
                    <Icon className="h-4 w-4" aria-hidden />
                  </div>
                  <h3 className="text-sm font-bold text-white leading-snug">
                    {localizeUsdText(card.title, locale)}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-300">
                    {localizeUsdText(card.description, locale)}
                  </p>
                </div>
              )
            })}
          </div>

          {/* RTL-Safe Hybrid Pipeline Stepper */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/10 bg-slate-950/80 px-4 py-3 text-xs font-medium text-slate-300">
            {workflowSteps.map((step, i) => (
              <Fragment key={i}>
                <span className="text-center">{localizeUsdText(step, locale)}</span>
                {i < workflowSteps.length - 1 && (
                  <ChevronRight
                    className="h-3.5 w-3.5 shrink-0 text-emerald-400/70 rtl:rotate-180"
                    aria-hidden
                  />
                )}
              </Fragment>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

export default DesktopCameraStudioSpotlightStrip
