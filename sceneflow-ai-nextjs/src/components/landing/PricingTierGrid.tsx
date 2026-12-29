'use client'

import { useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, Check, ChevronDown, Gift, HardDrive, ShieldCheck, Zap } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import { getLandingPlans } from '@/lib/billing/tierCatalog'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { formatLandingCurrency, localizeUsdText } from '@/lib/i18n/landingCurrency'

const { explorer: explorerPlan, subscriptions: basePlans } = getLandingPlans()

function splitPlanHeading(rawName: string): { title: string; subtitle: string | null } {
  const match = rawName.match(/^(.+?)\s*(?:—|–|\s-\s)\s*(.+)$/)
  if (!match) return { title: rawName.trim(), subtitle: null }
  return { title: match[1].trim(), subtitle: match[2].trim() }
}

/**
 * Keeps CTA button labels optically centered on both 1-line and wrapped 2-line layouts
 * (e.g. narrow 5-column desktop cards & longer localized "Request Pre-Launch Access" strings)
 * while binding the trailing arrow to the final word so the icon never orphans on a new line.
 */
function renderButtonLabelWithArrow(label: string) {
  const trimmed = label.trim()
  const lastSpaceIdx = trimmed.lastIndexOf(' ')
  if (lastSpaceIdx <= 0) {
    return (
      <span className="inline-flex items-center justify-center gap-1.5">
        <span>{trimmed}</span>
        <ArrowRight className="w-4 h-4 shrink-0 rtl:rotate-180" aria-hidden />
      </span>
    )
  }

  const lead = trimmed.slice(0, lastSpaceIdx)
  const tail = trimmed.slice(lastSpaceIdx + 1)
  return (
    <>
      {lead}{' '}
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span>{tail}</span>
        <ArrowRight className="w-4 h-4 shrink-0 rtl:rotate-180" aria-hidden />
      </span>
    </>
  )
}

export interface PricingTierGridProps {
  onSelectTier: (tierId: string) => void
  disabled?: boolean
  loadingTier?: string | null
}

export function PricingTierGrid({
  onSelectTier,
  disabled = false,
  loadingTier = null,
}: PricingTierGridProps) {
  const locale = useLocale()
  const t = useTranslations('pricing.tierGrid')
  const tPlans = useTranslations('pricing.plans')
  const tTopUps = useTranslations('pricing.creditTopUps')
  const tExtras = useTranslations('pricingExtras')
  const trX = (key: string, fallback: string) =>
    localizeUsdText(tExtras.has(key) ? tExtras(key) : fallback, locale)
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const [expandedPlans, setExpandedPlans] = useState<Record<string, boolean>>({})
  const [mobileTrackFilter, setMobileTrackFilter] = useState<'all' | 'creator' | 'vsp'>('all')
  const requestAccessLabel = t.has('requestPreLaunchAccess')
    ? t('requestPreLaunchAccess')
    : 'Request Pre-Launch Access'

  const rawSubscriptions = (tPlans.raw('subscriptions') as Array<{
    id?: string
    name?: string
    description?: string
    features?: string[]
  }>) || []

  const explorerNameLocalized = localizeUsdText(tPlans('explorer.name'), locale)
  const explorerHeading = splitPlanHeading(explorerNameLocalized)

  return (
    <div className="space-y-8 sm:space-y-10">
      {prelaunchOnly && (
        <div className="max-w-3xl mx-auto rounded-2xl border border-emerald-500/35 bg-emerald-950/25 px-4 py-3 sm:px-5 sm:py-3.5 text-center">
          <p className="inline-flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm font-medium text-emerald-200">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              <strong className="text-white">
                {trX('prelaunchBannerLead', 'Pre-Launch Invite Access:')}
              </strong>{' '}
              {trX(
                'prelaunchBannerBody',
                'Self-serve checkout is paused. Select any tier below to request early Studio access and admin-allocated credits — no payment collected today.'
              )}
            </span>
          </p>
        </div>
      )}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full"
      >
        <div
          data-testid="explorer-tier-card"
          className="relative rounded-2xl border border-amber-500/35 bg-gradient-to-br from-amber-950/25 via-slate-900/95 to-slate-950 p-5 pt-7 sm:p-6 sm:pt-7 lg:px-8 lg:py-7 shadow-xl shadow-amber-950/20"
        >
          <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
            <div className="px-3.5 py-1 rounded-full bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 text-[11px] sm:text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shadow-md shadow-amber-500/20">
              <Gift className="w-3.5 h-3.5 shrink-0" aria-hidden />
              <span>{t('productionTestFlight')}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-center">
            <div className="lg:col-span-7 space-y-2 text-left">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                  {explorerHeading.title}
                </h3>
                {explorerHeading.subtitle ? (
                  <span className="inline-flex items-center rounded-md border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-200">
                    {explorerHeading.subtitle}
                  </span>
                ) : null}
              </div>
              <p className="text-sm leading-relaxed text-slate-300 max-w-2xl">
                {localizeUsdText(tPlans('explorer.description'), locale)}
              </p>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-xl border border-amber-500/20 bg-slate-950/75 p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
                <div className="text-left shrink-0">
                  <div className="flex items-baseline gap-2">
                    <span className="text-3xl sm:text-4xl font-bold text-white tabular-nums leading-none">
                      {formatLandingCurrency(explorerPlan.price, locale)}
                    </span>
                    <span className="text-sm font-semibold text-amber-300">
                      {explorerPlan.includedCredits}{' '}
                      {tTopUps.has('creditsUnit')
                        ? tTopUps('creditsUnit')
                        : t('creditsPerMonth').replace('/mo', '')}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[11px] font-mono text-slate-400">
                    {trX('explorerRateLine', 'one-time · $0.0120/cr · 90 days')}
                  </div>
                </div>
                <Button
                  onClick={() => onSelectTier('explorer')}
                  disabled={disabled || loadingTier === 'explorer'}
                  className="w-full sm:w-auto h-auto min-h-[44px] justify-center whitespace-normal text-center text-sm leading-snug border-transparent bg-gradient-to-r from-amber-400 to-orange-400 hover:bg-transparent hover:text-slate-950 hover:brightness-110 text-slate-950 font-bold px-4 py-2.5 shadow-lg shadow-amber-500/20"
                >
                  <span className="block w-full text-center text-balance">
                    {renderButtonLabelWithArrow(
                      loadingTier === 'explorer'
                        ? t('loading')
                        : prelaunchOnly
                          ? requestAccessLabel
                          : localizeUsdText(t('startTestFlight'), locale)
                    )}
                  </span>
                </Button>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-white/10">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
              {(tPlans.raw('explorer.features') as string[]).slice(0, 4).map((feature, idx) => (
                <div key={idx} className="flex items-start gap-2 text-xs leading-snug text-slate-300">
                  <Check className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden />
                  <span>{localizeUsdText(feature, locale)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </motion.div>

      {/* Mobile Track Filter Pill (< md) so creators or VSPs can filter directly to their track without scrolling all 4 cards */}
      <div
        className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-slate-900/85 p-1 md:hidden"
        role="group"
        aria-label="Filter pricing plans by track"
      >
        {[
          { id: 'all', label: trX('mobileFilterAll', 'All Plans (5)') },
          { id: 'creator', label: trX('mobileFilterCreators', 'Creators ($29–$49)') },
          { id: 'vsp', label: trX('mobileFilterVsps', 'VSPs ($149–$499)') },
        ].map((tab) => {
          const isActive = mobileTrackFilter === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              title={tab.label}
              aria-pressed={isActive}
              onClick={() => setMobileTrackFilter(tab.id as 'all' | 'creator' | 'vsp')}
              className={cn(
                'min-h-[38px] rounded-lg px-2 py-1.5 text-[11px] font-bold leading-tight transition-colors cursor-pointer',
                isActive
                  ? 'border border-cyan-400/50 bg-cyan-500/20 text-white'
                  : 'border border-transparent text-slate-300 hover:text-white'
              )}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* Two-Track Desktop Header + 5-Column Unbundled Pricing Tier Grid */}
      <div className="space-y-6">
        <div className="hidden xl:grid xl:grid-cols-5 gap-4 2xl:gap-5">
          <div className="col-span-3 flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-950/25 px-4 py-2.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-300">
              {trX('track1Header', 'Track 1 · 4K Express Creators & Indie Filmmakers')}
            </span>
            <span className="text-[11px] text-slate-400">
              {trX('track1Sub', '$29 PAYG · $29/mo Express (1.40×) · $49/mo Studio (1.35×)')}
            </span>
          </div>
          <div className="col-span-2 flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-950/25 px-4 py-2.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-300">
              {trX('track2Header', 'Track 2 · White-Label Video Studios (VSPs)')}
            </span>
            <span className="text-[11px] text-slate-400">
              {trX('track2Sub', '0% Agency Rev Share · $149–$499/mo')}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 2xl:gap-5">
        {basePlans.map((plan, index) => {
          const localizedPlan = rawSubscriptions.find((item) => item?.id === plan.id)
          const planName = localizedPlan?.name || plan.name
          const planDescription = localizedPlan?.description || plan.description
          const planFeatures =
            Array.isArray(localizedPlan?.features) && localizedPlan.features.length > 0
              ? localizedPlan.features
              : plan.features
          const isVspTrack = plan.track === 'vsp'
          const isPayg = Boolean(plan.isOneTime)
          const hiddenOnMobile =
            (mobileTrackFilter === 'creator' && isVspTrack) ||
            (mobileTrackFilter === 'vsp' && !isVspTrack)

          return (
            <motion.div
              key={plan.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: index * 0.08 }}
              className={cn(
                'relative rounded-2xl border p-5 pt-6 sm:p-6 sm:pt-7 xl:p-4 xl:pt-6 2xl:p-6 2xl:pt-7 flex-col',
                hiddenOnMobile ? 'hidden md:flex' : 'flex',
                plan.popular
                  ? 'border-emerald-500/50 bg-gradient-to-br from-emerald-950/30 via-gray-900 to-gray-900 shadow-2xl shadow-emerald-500/10'
                  : isVspTrack
                    ? 'border-emerald-500/25 bg-gray-900/70'
                    : 'border-indigo-500/25 bg-gray-900/60'
              )}
            >
              {plan.popular && (
                <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
                  <div className="px-3.5 py-1 rounded-full bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950 text-[11px] sm:text-xs font-bold whitespace-nowrap shadow-md shadow-emerald-500/20">
                    {t('mostPopular')}
                  </div>
                </div>
              )}

              <div className="mb-4 sm:mb-5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                      isVspTrack
                        ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                        : 'border-indigo-400/35 bg-indigo-500/15 text-indigo-300'
                    )}
                  >
                    {isVspTrack
                      ? trX('track2Pill', 'Track 2 · White-Label VSP')
                      : trX('track1Pill', 'Track 1 · Creators')}
                  </span>
                  {isPayg && (
                    <span className="inline-flex items-center rounded-md border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                      PAYG
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-bold text-white mb-1.5">
                  {localizeUsdText(planName, locale)}
                </h3>
                <p className="text-xs text-gray-400 leading-relaxed md:min-h-[3.25rem]">
                  {localizeUsdText(planDescription, locale)}
                </p>
              </div>

              <div className="mb-4 sm:mb-5">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl sm:text-4xl font-bold text-white tabular-nums">
                    {formatLandingCurrency(plan.price, locale)}
                  </span>
                  <span className="text-sm text-gray-400">
                    {isPayg ? trX('oneTimePayg', 'one-time · PAYG') : t('perMonth')}
                  </span>
                </div>
                {isPayg ? (
                  <p className="mt-1 text-[11px] font-medium text-amber-300/90">
                    {trX('noMonthlyBill', 'No monthly bill · 12-month credit shelf life')}
                  </p>
                ) : (
                  typeof plan.annualPrice === 'number' &&
                  plan.annualPrice > 0 && (
                    <p className="mt-1 text-[11px] font-medium text-emerald-300/90 tabular-nums">
                      {formatLandingCurrency(plan.annualPrice, locale)}
                      {trX('annualSaveSuffix', '/yr · 2 months free')}
                    </p>
                  )
                )}
              </div>

              <div className="grid grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2 gap-2 2xl:gap-2.5 mb-4 sm:mb-5">
                <div
                  title={`${isPayg ? trX('creditsPayg', 'Credits (PAYG)') : t('creditsPerMonth')}: ${plan.includedCredits.toLocaleString()}`}
                  className="p-2.5 rounded-lg bg-gray-800/50 border border-gray-700/50 flex flex-col xl:flex-row xl:items-center xl:justify-between 2xl:flex-col 2xl:items-start gap-1"
                >
                  <div className="flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="text-[11px] leading-tight text-gray-400 whitespace-normal break-words">
                      {isPayg ? trX('creditsPayg', 'Credits (PAYG)') : t('creditsPerMonth')}
                    </span>
                  </div>
                  <div className="text-base font-bold text-white tabular-nums">
                    {plan.includedCredits.toLocaleString()}
                  </div>
                </div>
                <div
                  title={`${t('storage')}: ${plan.storage}`}
                  className="p-2.5 rounded-lg bg-gray-800/50 border border-gray-700/50 flex flex-col xl:flex-row xl:items-center xl:justify-between 2xl:flex-col 2xl:items-start gap-1"
                >
                  <div className="flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span className="text-[11px] leading-tight text-gray-400 whitespace-normal break-words">
                      {t('storage')}
                    </span>
                  </div>
                  <div className="text-base font-bold text-white tabular-nums">{plan.storage}</div>
                </div>
              </div>

              {isVspTrack && (
                <div className="mb-4 rounded-xl border border-emerald-400/25 bg-emerald-950/30 px-3 py-2.5 text-[11px] leading-snug text-emerald-100/95">
                  <div className="font-bold uppercase tracking-wider text-[10px] text-emerald-300 mb-1">
                    {trX('vspExampleLabel', 'Platform Credits vs. Example Client Fees You Set')}
                  </div>
                  {plan.id === 'pro' ? (
                    <p className="m-0 text-slate-200">
                      {trX(
                        'vspExamplePro',
                        '1.35× Wholesale Compute: ~$17 compute (10–15 min Tribute @ $149) · $32–$51 compute (30–60 min Feature @ $299–$399) · 85%–89% pre-labor margin.'
                      )}
                    </p>
                  ) : (
                    <p className="m-0 text-slate-200">
                      {trX(
                        'vspExampleScale',
                        '12,000 starter cr/mo + lowest 1.30× Wholesale Compute & 15% BYOK fee — scale 10+ client films/mo on custom domains with 0% rev share.'
                      )}
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-2 sm:space-y-2.5 mb-5 sm:mb-6 flex-grow">
                {planFeatures.map((feature, fIndex) => {
                  const isOverflowOnMobile = fIndex >= 3 && !expandedPlans[plan.id]
                  return (
                    <div
                      key={fIndex}
                      className={cn(
                        'items-start gap-2.5',
                        isOverflowOnMobile ? 'hidden md:flex' : 'flex'
                      )}
                    >
                      <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span className="text-xs text-gray-300 leading-snug">
                        {localizeUsdText(feature, locale)}
                      </span>
                    </div>
                  )
                })}
                {planFeatures.length > 3 && (
                  <button
                    type="button"
                    title={`${planName} features`}
                    aria-expanded={Boolean(expandedPlans[plan.id])}
                    onClick={() =>
                      setExpandedPlans((prev) => ({ ...prev, [plan.id]: !prev[plan.id] }))
                    }
                    className="md:hidden inline-flex items-center gap-1 pt-1 text-xs font-semibold text-emerald-300 hover:text-emerald-200 cursor-pointer"
                  >
                    <span>
                      {expandedPlans[plan.id]
                        ? trX('showFewer', 'Show fewer')
                        : tExtras.has('moreIncluded')
                          ? tExtras('moreIncluded', { count: planFeatures.length - 3 })
                          : `+${planFeatures.length - 3} more included`}
                    </span>
                    <ChevronDown
                      className={cn(
                        'h-3.5 w-3.5 transition-transform',
                        expandedPlans[plan.id] && 'rotate-180'
                      )}
                      aria-hidden
                    />
                  </button>
                )}
              </div>

              <Button
                onClick={() => onSelectTier(plan.id)}
                disabled={disabled || loadingTier === plan.id}
                data-testid={`pricing-tier-cta-${plan.id}`}
                className={cn(
                  'w-full h-auto min-h-[44px] px-3 py-2.5 whitespace-normal text-center text-sm xl:text-[13px] leading-snug font-semibold',
                  plan.popular
                    ? 'border-transparent bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950 font-bold hover:bg-transparent hover:text-slate-950 hover:brightness-110'
                    : 'bg-gray-800 border border-gray-700 text-white hover:bg-gray-700'
                )}
              >
                <span className="block w-full text-center text-balance">
                  {renderButtonLabelWithArrow(
                    loadingTier === plan.id
                      ? t('loading')
                      : prelaunchOnly
                        ? requestAccessLabel
                        : t('getStarted')
                  )}
                </span>
              </Button>
            </motion.div>
          )
        })}
        </div>
      </div>
    </div>
  )
}
