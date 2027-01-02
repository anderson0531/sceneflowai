'use client'

import { useCallback, useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useLocale, useTranslations } from 'next-intl'
import { motion } from 'framer-motion'
import {
  Sparkles,
  Clock,
  Users,
  Zap,
  Shield,
  Cloud,
  CheckCircle2,
  ChevronDown,
  Film,
  Layers,
  Tv,
  Clapperboard,
  HardDrive,
  KeyRound,
  PlusCircle,
} from 'lucide-react'
import { getBillingUrl } from '@/lib/billing/billingUrls'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { openPrelaunchAccessModal } from '@/components/landing/PrelaunchAccessModal'
import { PricingTierGrid } from '@/components/landing/PricingTierGrid'
import { MobileDisclosure } from '@/components/landing/MobileDisclosure'
import { PRICING_LANDING_COPY } from '@/config/landing/pricingLandingCopy'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'

const SECTION_ID = 'pricing'

const TRUST_ICONS = [Cloud, Shield, CheckCircle2, Clock] as const
const PERSPECTIVE_ICONS = [Film, Layers, Tv, Clapperboard] as const

export interface PricingCreditsProps {
  /** Collapse the comparison table, perspective cards, top-up packs & BYOK behind a 1-click expandable panel */
  collapseSecondaryDetails?: boolean
}

export function PricingCredits({ collapseSecondaryDetails = true }: PricingCreditsProps = {}) {
  const locale = useLocale()
  const t = useTranslations('pricing')
  const tExtras = useTranslations('pricingExtras')
  const trX = (key: string, fallback: string) =>
    localizeUsdText(tExtras.has(key) ? tExtras(key) : fallback, locale)
  const { data: session } = useSession()
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const [showSecondaryDetails, setShowSecondaryDetails] = useState(!collapseSecondaryDetails)

  const handlePlanClick = useCallback(
    (tierName: string) => {
      if (prelaunchOnly && openPrelaunchAccessModal({ tier: tierName, source: 'pricing-grid' })) {
        return
      }
      if (session?.user) {
        window.location.href = getBillingUrl({ tier: tierName, isAuthenticated: true })
        return
      }
      window.location.href = getSignupUrlForTier(tierName)
    },
    [session, prelaunchOnly]
  )

  const trustBadges = (t.raw('trustBadges') as string[]) || PRICING_LANDING_COPY.trustBadges

  const rawPerspectives = t.has('filmmakerPerspectives')
    ? (t.raw('filmmakerPerspectives') as typeof PRICING_LANDING_COPY.filmmakerPerspectives)
    : PRICING_LANDING_COPY.filmmakerPerspectives
  const perspectives =
    rawPerspectives?.cards?.length ? rawPerspectives : PRICING_LANDING_COPY.filmmakerPerspectives

  const rawMembership = t.has('membershipModel')
    ? (t.raw('membershipModel') as typeof PRICING_LANDING_COPY.membershipModel)
    : PRICING_LANDING_COPY.membershipModel
  const membershipModel =
    rawMembership?.pillars?.length ? rawMembership : PRICING_LANDING_COPY.membershipModel

  const rawTopUps = t.has('creditTopUps')
    ? (t.raw('creditTopUps') as typeof PRICING_LANDING_COPY.creditTopUps)
    : PRICING_LANDING_COPY.creditTopUps
  const creditTopUps = rawTopUps?.packs?.length ? rawTopUps : PRICING_LANDING_COPY.creditTopUps

  const rawValueAnchor = t.has('valueAnchor')
    ? (t.raw('valueAnchor') as typeof PRICING_LANDING_COPY.valueAnchor)
    : PRICING_LANDING_COPY.valueAnchor
  const valueAnchor = rawValueAnchor?.traditionalCost
    ? rawValueAnchor
    : PRICING_LANDING_COPY.valueAnchor

  const rawByok = t.has('byok')
    ? (t.raw('byok') as typeof PRICING_LANDING_COPY.byok)
    : PRICING_LANDING_COPY.byok

  return (
    <section
      id={SECTION_ID}
      className="relative overflow-hidden scroll-mt-24 md:scroll-mt-28 pt-16 pb-16 sm:pt-24 md:py-28"
    >
      <span
        id="credit-pricing"
        className="pointer-events-none absolute top-0 left-0 h-0 w-0 scroll-mt-24 md:scroll-mt-28"
        aria-hidden
      />
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.08),transparent_50%)]" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="text-center mb-10 md:mb-12"
        >
          <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300 mb-3">
            <Sparkles className="me-1.5 inline w-3.5 h-3.5 align-[-2px] text-indigo-400" />
            <span>{t('badge')}</span>
          </p>

          <h2 className="text-3xl md:text-4xl lg:text-5xl font-bold text-white mb-4">
            {localizeUsdText(t('title'), locale)}
          </h2>

          <p className="text-base sm:text-lg text-gray-400 max-w-3xl mx-auto mb-3">
            {localizeUsdText(t('subtitle'), locale)}
          </p>
          <p className="text-sm text-indigo-300/80 max-w-2xl mx-auto mb-4">
            {localizeUsdText(t('explorerHighlight'), locale)}
          </p>

          {prelaunchOnly ? (
            <div
              data-testid="pricing-prelaunch-banner"
              className="mx-auto mb-6 inline-flex max-w-2xl items-center justify-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-4 py-2 text-xs sm:text-sm font-medium text-cyan-100"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden />
              <span>
                {trX(
                  'prelaunchInviteBanner',
                  'Pre-launch invites open — request early access on any tier below to lock in launch pricing starting at $9 Explorer (no charge today).'
                )}
              </span>
            </div>
          ) : (
            <div className="mb-6" />
          )}

          {/* Value Anchor Strip */}
          <div className="mx-auto flex max-w-xl flex-col items-center justify-center gap-1.5 rounded-xl border border-indigo-500/20 bg-slate-900/80 px-4 py-3 text-xs sm:inline-flex sm:max-w-none sm:flex-row sm:flex-wrap sm:gap-4 sm:rounded-2xl sm:px-5 sm:text-sm">
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-gray-400">
              <span className="line-through text-gray-500 font-semibold">
                {localizeUsdText(valueAnchor.traditionalCost, locale)}
              </span>
              <span>{valueAnchor.traditionalLabel}</span>
            </div>
            <span className="text-gray-600 font-medium hidden sm:inline">{valueAnchor.vs}</span>
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-white">
              <span className="font-bold text-emerald-400">
                {localizeUsdText(valueAnchor.sceneFlowCost, locale)}
              </span>
              <span className="text-gray-300">{valueAnchor.sceneFlowLabel}</span>
              <span className="rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                {valueAnchor.saveBadge}
              </span>
            </div>
          </div>
        </motion.div>

        {/* Tier Grid directly beneath the Value Anchor Strip so pricing is immediately visible */}
        <div className="mb-8">
          <PricingTierGrid onSelectTier={handlePlanClick} />
        </div>

        {/* Plain-English Credit Guide */}
        <div className="mb-6 sm:mb-8 rounded-2xl border border-indigo-500/20 bg-slate-900/75 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.16em] text-cyan-300">
              {trX('creditGuideEyebrow', 'Plain-English Credit Guide · Know Exact Cost Before You Render')}
            </p>
            <span className="text-[11px] text-slate-400">
              {trX(
                'creditGuideNote',
                'Subscriber Top-Ups: $0.0100/cr ($25 / $100 / $250 Bulk) · Wholesale: 1.30×–1.40× COGS · BYOK: 20% Pro / 15% Scale'
              )}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:grid-cols-4 text-xs">
            {[
              {
                idx: 0,
                label: 'Blueprint & Story Bible',
                cost: '~25–60 cr',
                note: 'Iterate scripts, Audience Resonance scores & beats before rendering frames.',
              },
              {
                idx: 1,
                label: 'Express 4K Editorial Art',
                cost: '~$1.00 / min (~5–23 cr/frame)',
                note: 'Smart 4K Express stills (~$61/hr in 50/45/5 Hybrid · ~$76/hr all-digital doc) at 1.30×–1.40× wholesale.',
              },
              {
                idx: 2,
                label: 'Selective & Full-Motion Clips',
                cost: '~$7.88 / min (360p → 1080p)',
                note: 'Draft fast at 360p & upscale winners only (~$102/hr 50/35/15 Showrunner Cut · ~$122 / 15-min Full Motion).',
              },
              {
                idx: 3,
                label: 'Global Audio & Tour Playback',
                cost: 'Low-compute · 0 cr playback',
                note: 'Swap 70+ voiceover tracks without re-rendering video · 0 cr viewer views.',
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-white/10 bg-slate-950/75 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white">
                    {trX(`creditGuideItems.${item.idx}.label`, item.label)}
                  </span>
                </div>
                <div className="mt-1 font-mono text-xs font-semibold text-emerald-300">
                  {trX(`creditGuideItems.${item.idx}.cost`, item.cost)}
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-400">
                  {trX(`creditGuideItems.${item.idx}.note`, item.note)}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Optional single collapsible drawer for secondary comparison table, perspectives, top-ups & BYOK */}
        {collapseSecondaryDetails ? (
          <div className="mb-8">
            <button
              type="button"
              data-testid="pricing-secondary-details-toggle"
              aria-expanded={showSecondaryDetails}
              onClick={() => setShowSecondaryDetails((prev) => !prev)}
              className="flex w-full items-center justify-between gap-4 rounded-2xl border border-indigo-400/35 bg-slate-900/90 px-4 py-3.5 sm:px-6 sm:py-4 text-left transition-all hover:border-indigo-400/60 hover:bg-slate-900 cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-400/35 bg-indigo-500/15 text-indigo-300">
                  <Layers className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-sm sm:text-base font-bold text-white leading-snug">
                    {trX('expandAllDetailsTitle', 'Compare all tiers, wholesale top-ups & BYOK')}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400 leading-snug">
                    {trX(
                      'expandAllDetailsSubtitle',
                      'Side-by-side plan matrix · 4 production perspectives · 12-month top-ups · Google Cloud Vertex AI BYOK'
                    )}
                  </p>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-indigo-400/35 bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-200">
                <span>
                  {showSecondaryDetails
                    ? trX('hideAllDetailsCta', 'Hide')
                    : trX('showAllDetailsCta', 'Compare')}
                </span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-200 ${showSecondaryDetails ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </span>
            </button>
          </div>
        ) : null}

        {showSecondaryDetails ? (
          <div data-testid="pricing-secondary-details-panel">
        {/* Concrete Two-Track Credit Tier Comparison Table */}
        <MobileDisclosure
          title={trX('compareDisclosureTitle', 'Compare All 6 Unbundled Plans Side-by-Side')}
          subtitle={trX('compareDisclosureSubtitle', 'Starter credits, wholesale compute multipliers, Vault storage & VSP margin math')}
          badge={trX('compareDisclosureBadge', 'Table')}
          icon={<Layers className="w-4 h-4 text-indigo-300" />}
          locale={locale}
          accent="indigo"
          className="mb-6 sm:mb-8"
          testId="pricing-comparison-table-disclosure"
        >
          <div
            data-testid="two-track-credit-table"
            className="rounded-2xl border border-indigo-500/25 bg-slate-900/80 p-4 sm:p-6"
          >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.16em] text-indigo-300">
                {trX('tableEyebrow', 'Two-Track Credit Tier Comparison · Creators & White-Label Video Studios')}
              </p>
              <h3 className="mt-1 text-base sm:text-lg font-bold text-white">
                {trX('tableTitle', 'Compare Usage Credits, Continuity Vault Storage & White-Label Rights')}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/for/vsp"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 hover:text-white"
              >
                <span>{trX('seeVspMargins', 'See Example Client Fees & Margins →')}</span>
              </Link>
              <a
                href={locale && locale !== 'en' ? `/showcase?lang=${encodeURIComponent(locale)}` : '/showcase'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 hover:text-white"
              >
                <span>{trX('previewStorefront', 'Preview a Sample White-Label Client Storefront →')}</span>
              </a>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-4 font-semibold">{trX('tableCols.tier', 'Tier')}</th>
                  <th className="py-2.5 px-3 font-semibold">{trX('tableCols.track', 'Track')}</th>
                  <th className="py-2.5 px-3 font-semibold">{trX('tableCols.price', 'Price & Billing')}</th>
                  <th className="py-2.5 px-3 font-semibold">{trX('tableCols.credits', 'Included Credits & Rate')}</th>
                  <th className="py-2.5 px-3 font-semibold">{trX('tableCols.vault', 'Continuity Vault')}</th>
                  <th className="py-2.5 pl-3 font-semibold">{trX('tableCols.capabilities', 'Capabilities & VSP Credit-Cost vs. Client-Fee Math')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-slate-200">
                {[
                  {
                    idx: 0,
                    tier: '$9 Explorer',
                    track: 'Test Flight',
                    trackClass: 'bg-amber-500/15 text-amber-200 border-amber-400/30',
                    price: '$9 one-time',
                    credits: '750 cr (2.0× retail · 90d)',
                    vault: '5 GB (30-day trial)',
                    bestFor: 'Full 4-Room studio test drive, Blueprint AR & Smart 4K Express preview',
                  },
                  {
                    idx: 1,
                    tier: '$29 Creator Starter PAYG',
                    track: 'Track 1 · Creators',
                    trackClass: 'bg-indigo-500/15 text-indigo-200 border-indigo-400/30',
                    price: '$29 Pay-As-You-Go',
                    credits: '2,000 cr (1.8× retail · 12 mo)',
                    vault: '25 GB · 1 voice clone',
                    bestFor: 'Smart 4K Express unlocked with zero monthly commitment',
                  },
                  {
                    idx: 2,
                    tier: '$29/mo Creator Express',
                    track: 'Track 1 · Creators',
                    trackClass: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35',
                    price: '$29/mo ($290/yr)',
                    credits: '1,000 cr/mo · 1.40× wholesale',
                    vault: '50 GB · 2 voice clones',
                    bestFor:
                      'Weekly YouTube storytellers & hybrids (~$61/hr 50/45/5 Growing Hybrid · ~$76/hr All-Digital 4K Doc · ~$21 / 15-min ep)',
                  },
                  {
                    idx: 3,
                    tier: '$49/mo Creator Studio',
                    track: 'Track 1 · Creators',
                    trackClass: 'bg-indigo-500/15 text-indigo-200 border-indigo-400/30',
                    price: '$49/mo ($490/yr)',
                    credits: '1,500 cr/mo · 1.35× wholesale',
                    vault: '100 GB · 5 clones · 2 seats',
                    bestFor:
                      'All 4K Express, Hybrid & Full-Motion models, Priority Queue (~$102/hr 50/35/15 Showrunner Cut · ~$122 / 15-min Full Motion)',
                  },
                  {
                    idx: 4,
                    tier: '$149/mo Operator Pro',
                    track: 'Track 2 · White-Label VSP',
                    trackClass: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35',
                    price: '$149/mo ($1,490/yr)',
                    credits: '3,500 cr/mo · 1.35× wholesale',
                    vault: '150 GB · 25 client portals',
                    bestFor:
                      'White-label portals, Mobile PWA, 3 seats, BYOK (20%), 0% rev share · Example: ~$17 compute (10–15 min Tribute @ $149) · $32–$51 compute (30–60 min Feature @ $299–$399)',
                    highlight: true,
                  },
                  {
                    idx: 5,
                    tier: '$499/mo Agency Scale',
                    track: 'Track 2 · White-Label VSP',
                    trackClass: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35',
                    price: '$499/mo ($4,990/yr)',
                    credits: '12,000 cr/mo · 1.30× wholesale',
                    vault: '750 GB · Unlimited portals',
                    bestFor:
                      'Custom Domain, 10 PM/QA seats with credit caps, 4K+ priority queue, 15% BYOK fee · Lowest agency compute + $250 Bulk Pack ($0.0100/cr)',
                  },
                ].map((row) => (
                  <tr
                    key={row.tier}
                    className={row.highlight ? 'bg-emerald-950/25' : 'hover:bg-white/[0.02]'}
                  >
                    <td className="py-3 pr-4 font-bold text-white whitespace-nowrap">
                      {trX(`tableRows.${row.idx}.tier`, row.tier)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${row.trackClass}`}
                      >
                        {trX(`tableRows.${row.idx}.track`, row.track)}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-semibold text-white whitespace-nowrap tabular-nums">
                      {trX(`tableRows.${row.idx}.price`, row.price)}
                    </td>
                    <td className="py-3 px-3 font-mono text-emerald-300 whitespace-nowrap">
                      {trX(`tableRows.${row.idx}.credits`, row.credits)}
                    </td>
                    <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                      {trX(`tableRows.${row.idx}.vault`, row.vault)}
                    </td>
                    <td className="py-3 pl-3 text-slate-300 leading-snug">
                      {trX(`tableRows.${row.idx}.bestFor`, row.bestFor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </MobileDisclosure>

        {/* 4 Filmmaker Perspectives & Production Strategies (Collapsible on mobile) */}
        <MobileDisclosure
          title={perspectives.heading}
          subtitle={perspectives.subheading}
          badge={`${perspectives.cards.length}`}
          icon={<Film className="w-4 h-4 text-indigo-400" />}
          locale={locale}
          accent="indigo"
          className="mb-5 md:mb-14"
          testId="pricing-perspectives-disclosure"
        >
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
          >
            <div className="hidden md:block text-center mb-8">
              <h3 className="text-xl md:text-2xl font-bold text-white mb-2">
                {perspectives.heading}
              </h3>
              <p className="text-sm md:text-base text-gray-400 max-w-3xl mx-auto">
                {perspectives.subheading}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 md:gap-4">
              {perspectives.cards.map((card, idx) => {
                const Icon = PERSPECTIVE_ICONS[idx] ?? Film
                return (
                  <div
                    key={card.id || idx}
                    className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4 sm:p-5 flex flex-col justify-between hover:border-indigo-500/30 transition-colors"
                  >
                    <div>
                      <div className="flex items-center gap-2 mb-2.5 sm:mb-3">
                        <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4 text-indigo-400" />
                        </div>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                          {localizeUsdText(card.badge, locale)}
                        </span>
                      </div>
                      <h4 className="text-base font-bold text-white mb-2 leading-snug">
                        {localizeUsdText(card.title, locale)}
                      </h4>
                      <p className="text-xs text-gray-400 leading-relaxed mb-4">
                        {localizeUsdText(card.description, locale)}
                      </p>
                    </div>
                    <div className="pt-3 border-t border-slate-800/80 flex flex-col gap-1">
                      <span className="text-[11px] uppercase tracking-wider text-gray-500">
                        {perspectives.recommendedPathLabel ?? 'Recommended path:'}
                      </span>
                      <span className="text-sm font-semibold text-emerald-400">
                        {localizeUsdText(card.recommendedPlan, locale)}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </motion.div>
        </MobileDisclosure>

        {/* Studio Membership + Continuity Vault, Add-On Packs ($25–$250) & BYOK (Collapsible on mobile) */}
        <MobileDisclosure
          title={`${membershipModel.title} · ${trX('byokDisclosureTitleSuffix', 'Add-On Packs ($25–$250) & BYOK')}`}
          subtitle={trX('byokDisclosureSubtitle', 'Continuity Vault hosting, 12-month top-up packs & 20% BYOK orchestration')}
          badge="BYOK"
          icon={<HardDrive className="w-4 h-4 text-cyan-400" />}
          locale={locale}
          accent="cyan"
          className="mb-8 md:mb-14"
          testId="pricing-membership-topups-disclosure"
        >
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:p-6 lg:p-8"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
              {/* Left: Membership & Continuity Vault Explanation */}
              <div className="lg:col-span-5 space-y-3.5">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.15em] text-cyan-300">
                  <HardDrive className="w-3.5 h-3.5 shrink-0 text-cyan-400" />
                  <span>{membershipModel.badge}</span>
                </p>
                <h3 className="text-xl font-bold text-white leading-snug">
                  {membershipModel.title}
                </h3>
                <p className="text-sm text-gray-400 leading-relaxed">
                  {localizeUsdText(membershipModel.description, locale)}
                </p>
                <div className="space-y-3 pt-1">
                  {membershipModel.pillars.map((pillar, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                    >
                      <div className="text-sm font-semibold text-white mb-1">
                        {localizeUsdText(pillar.title, locale)}
                      </div>
                      <p className="text-xs text-gray-400 leading-relaxed">
                        {localizeUsdText(pillar.description, locale)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right: Subscriber Add-On Packs & BYOK */}
              <div className="lg:col-span-7 space-y-5">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <PlusCircle className="w-4 h-4 text-emerald-400" />
                    <h4 className="text-lg font-bold text-white">
                      {localizeUsdText(creditTopUps.title, locale)}
                    </h4>
                  </div>
                  <p className="text-xs sm:text-sm text-gray-400">
                    {localizeUsdText(creditTopUps.subtitle, locale)}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {creditTopUps.packs.map((pack, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-emerald-500/25 bg-gradient-to-br from-emerald-950/20 via-slate-950 to-slate-950 p-4 flex flex-col justify-between"
                    >
                      <div>
                        <div className="text-base font-bold text-white mb-1">
                          {localizeUsdText(pack.label, locale)}
                        </div>
                        {'credits' in pack && pack.credits && (
                          <div className="text-xs font-semibold text-emerald-400 mb-2">
                            {pack.credits}
                          </div>
                        )}
                        <p className="text-xs text-gray-400 leading-relaxed">
                          {localizeUsdText(pack.description, locale)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                {'subscriberNote' in creditTopUps && creditTopUps.subscriberNote && (
                  <p className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3.5 py-2.5">
                    {localizeUsdText(creditTopUps.subscriberNote, locale)}
                  </p>
                )}

                {/* BYOK Summary Card */}
                {rawByok?.title && (
                  <div className="rounded-xl border border-indigo-500/25 bg-indigo-950/15 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <KeyRound className="w-4 h-4 shrink-0 text-indigo-400" />
                        <span className="text-sm font-bold text-white">{localizeUsdText(rawByok.title, locale)}</span>
                        <span className="rounded-md bg-indigo-500/20 border border-indigo-500/30 px-2 py-0.5 text-[11px] font-semibold text-indigo-300">
                          {localizeUsdText(rawByok.badge, locale)}
                        </span>
                      </div>
                      <p className="text-xs text-gray-400 leading-relaxed">{localizeUsdText(rawByok.description, locale)}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </MobileDisclosure>
          </div>
        ) : null}

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
        >
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 max-w-4xl mx-auto">
            {trustBadges.map((badge, index) => {
              const Icon = TRUST_ICONS[index] ?? Shield
              const resolvedBadge =
                prelaunchOnly && index === 0
                  ? trX('prelaunchTrustBadge', 'No credit card required for invite')
                  : badge
              return (
                <div
                  key={badge}
                  className="flex items-center gap-2 sm:gap-3 rounded-xl border border-slate-800 bg-slate-900/50 px-3 py-2.5 sm:px-4 sm:py-3"
                >
                  <Icon className="w-4 h-4 text-indigo-400 shrink-0" />
                  <span className="text-xs sm:text-sm text-gray-300 leading-snug">
                    {localizeUsdText(resolvedBadge, locale)}
                  </span>
                </div>
              )
            })}
          </div>
        </motion.div>
      </div>
    </section>
  )
}

export default PricingCredits

