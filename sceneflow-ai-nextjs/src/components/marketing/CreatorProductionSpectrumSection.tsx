'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import {
  ArrowRight,
  Clock,
  Film,
  Layers,
  Mic,
  PlayCircle,
  ShieldCheck,
  Sliders,
  Sparkles,
  TrendingUp,
  Video,
} from 'lucide-react'
import { SOLUTION_PAGES_COPY } from '@/config/landing/landingSectionsI18nCopy'
import {
  CREATOR_MIX_PRESETS,
  estimateCreatorHybridEpisode,
  normalizeMixPercentages,
  type CreatorMixPresetId,
} from '@/lib/marketing/creatorHybridCalculator'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'
import { openPrelaunchAccessModal } from '@/components/landing/PrelaunchAccessModal'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'

const RUNTIMES = [15, 30, 60] as const

const BLOCK_STYLES = {
  live: {
    bar: 'bg-emerald-500/25 border-emerald-400/50 text-emerald-100',
    dot: 'bg-emerald-400',
    badge: 'text-emerald-300',
    flexWeight: 2,
  },
  express: {
    bar: 'bg-cyan-500/25 border-cyan-400/50 text-cyan-100',
    dot: 'bg-cyan-400',
    badge: 'text-cyan-300',
    flexWeight: 1.5,
  },
  motion: {
    bar: 'bg-amber-500/25 border-amber-400/50 text-amber-100',
    dot: 'bg-amber-400',
    badge: 'text-amber-300',
    flexWeight: 1,
  },
} as const

export function CreatorProductionSpectrumSection() {
  const locale = useLocale()
  const t = useTranslations('solutionPages.creators.productionStudio')
  const fb = SOLUTION_PAGES_COPY.creators.productionStudio
  const prelaunchOnly = isPrelaunchAccessModeEnabled()

  const tr = (key: string, fallback: string) =>
    localizeUsdText(t.has(key) ? t(key) : fallback, locale)

  const [activePreset, setActivePreset] = useState<CreatorMixPresetId | 'custom'>('showrunner_cut')
  const [durationMin, setDurationMin] = useState<number>(60)
  const [livePct, setLivePct] = useState<number>(50)
  const [motionPct, setMotionPct] = useState<number>(15)

  const normalized = normalizeMixPercentages(livePct, 100 - livePct - motionPct, motionPct)
  const estimate = estimateCreatorHybridEpisode({
    durationMinutes: durationMin,
    livePct: normalized.livePct,
    expressPct: normalized.expressPct,
    motionPct: normalized.motionPct,
  })

  const selectPreset = (presetId: CreatorMixPresetId) => {
    const found = CREATOR_MIX_PRESETS.find((p) => p.id === presetId)
    if (!found) return
    setActivePreset(presetId)
    setLivePct(found.livePct)
    setMotionPct(found.motionPct)
    setDurationMin(found.defaultDurationMin)
  }

  const handleLiveSlider = (nextLive: number) => {
    setActivePreset('custom')
    const clampedLive = Math.max(0, Math.min(80, nextLive))
    setLivePct(clampedLive)
    if (clampedLive + motionPct > 100) {
      setMotionPct(Math.max(0, 100 - clampedLive))
    }
  }

  const handleMotionSlider = (nextMotion: number) => {
    setActivePreset('custom')
    const maxMotion = Math.max(0, 100 - livePct)
    setMotionPct(Math.max(0, Math.min(maxMotion, nextMotion)))
  }

  const handleStartRecommended = () => {
    // Calculator uses 'studio' for Creator Studio ($49/mo), whose billing tier ID is 'starter'
    // (billing tier 'studio' is Agency Scale $499/mo).
    const billingTier = estimate.recommendedTier === 'studio' ? 'starter' : 'express'
    if (
      prelaunchOnly &&
      openPrelaunchAccessModal({ tier: billingTier, source: 'creators-mix-dial' })
    ) {
      return
    }
    window.location.href = getSignupUrlForTier(billingTier)
  }

  const rawBlocks = t.has('timeline.blocks') ? (t.raw('timeline.blocks') as unknown) : null
  const timelineBlocks =
    Array.isArray(rawBlocks) && rawBlocks.length === fb.timeline.blocks.length
      ? (rawBlocks as Array<{
          time: string
          type: 'live' | 'express' | 'motion'
          label: string
          role: string
        }>)
      : fb.timeline.blocks

  const rawRoles = t.has('timeline.roles') ? (t.raw('timeline.roles') as unknown) : null
  const timelineRoles =
    Array.isArray(rawRoles) && rawRoles.length === fb.timeline.roles.length
      ? (rawRoles as Array<{ share: string; title: string; source: string; body: string }>)
      : fb.timeline.roles

  const rawTrustCards = t.has('trust.cards') ? (t.raw('trust.cards') as unknown) : null
  const trustCards =
    Array.isArray(rawTrustCards) && rawTrustCards.length === fb.trust.cards.length
      ? (rawTrustCards as Array<{ badge: string; title: string; body: string }>)
      : fb.trust.cards

  const rawRows = t.has('comparison.rows') ? (t.raw('comparison.rows') as unknown) : null
  const comparisonRows =
    Array.isArray(rawRows) && rawRows.length === fb.comparison.rows.length
      ? (rawRows as Array<{
          stage: string
          traditional: string
          sceneflow: string
          advantage: string
        }>)
      : fb.comparison.rows

  const activePresetSummary =
    activePreset !== 'custom'
      ? tr(`presets.${activePreset}.summary`, fb.presets[activePreset].summary)
      : null

  return (
    <div className="bg-slate-950">
      {/* 1 · INTERACTIVE VIEW-TIER & PRODUCTION MIX DIAL */}
      <section
        id="creator-mix-dial"
        data-testid="creator-mix-dial-section"
        className="scroll-mt-24 border-b border-white/10 bg-gradient-to-b from-slate-950 via-[#091224] to-slate-950 py-14 sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-4xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-200">
              <Sliders className="h-3.5 w-3.5 text-cyan-300 shrink-0" aria-hidden />
              <span>{tr('eyebrow', fb.eyebrow)}</span>
            </div>
            <h2 className="mt-4 text-balance text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
              {tr('titleLead', fb.titleLead)}{' '}
              <span className="bg-gradient-to-r from-emerald-300 via-cyan-300 to-amber-300 bg-clip-text text-transparent">
                {tr('titleAccent', fb.titleAccent)}
              </span>
            </h2>
            <p className="mx-auto mt-3 max-w-3xl text-sm sm:text-base text-slate-300 leading-relaxed">
              {tr('subtitle', fb.subtitle)}
            </p>
          </div>

          <div className="mt-9 rounded-2xl border border-indigo-400/30 bg-slate-900/80 p-4 sm:p-6 lg:p-8 shadow-2xl">
            {/* Top Bar: Presets + Runtime Switcher */}
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                {tr('presetLabel', fb.presetLabel)}
              </p>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-400">
                  {tr('runtimeLabel', fb.runtimeLabel)}
                </span>
                <div className="inline-flex rounded-xl border border-white/10 bg-slate-950/90 p-1">
                  {RUNTIMES.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setDurationMin(mins)}
                      className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-bold tabular-nums transition-all cursor-pointer ${
                        durationMin === mins
                          ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/50'
                          : 'text-slate-400 hover:text-white border border-transparent'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 5 Preset Cards */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {CREATOR_MIX_PRESETS.map((preset) => {
                const isActive = activePreset === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`creator-preset-${preset.id}`}
                    onClick={() => selectPreset(preset.id)}
                    className={`flex flex-col items-start rounded-xl border p-3.5 text-start transition-all cursor-pointer ${
                      isActive
                        ? 'border-cyan-400/70 bg-cyan-500/15 shadow-lg shadow-cyan-950/40'
                        : 'border-white/10 bg-slate-950/75 hover:border-white/25 hover:bg-slate-900'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">
                        {tr(`presets.${preset.id}.title`, fb.presets[preset.id].title)}
                      </span>
                      <span className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-200 tabular-nums">
                        {tr(`presets.${preset.id}.split`, fb.presets[preset.id].split)}
                      </span>
                    </div>
                    <span className="mt-1 text-[11px] font-medium text-slate-400">
                      {tr(`presets.${preset.id}.views`, fb.presets[preset.id].views)}
                    </span>
                  </button>
                )
              })}
            </div>

            {activePresetSummary ? (
              <p className="mt-4 rounded-xl border border-white/10 bg-slate-950/60 px-4 py-2.5 text-xs sm:text-sm text-slate-200 leading-relaxed">
                {activePresetSummary}
              </p>
            ) : null}

            {/* Proportional 3-Segment Visual Spectrum Bar */}
            <div className="mt-6">
              <div className="flex h-10 w-full overflow-hidden rounded-xl border border-white/15 bg-slate-950">
                {normalized.livePct > 0 && (
                  <div
                    style={{ width: `${normalized.livePct}%` }}
                    className="flex items-center justify-center bg-gradient-to-r from-emerald-500/40 to-emerald-500/30 border-r border-slate-950/80 px-2 text-[11px] font-bold text-emerald-100 whitespace-nowrap overflow-hidden transition-all duration-200"
                  >
                    {normalized.livePct >= 15
                      ? `${normalized.livePct}% · ${estimate.liveMinutes}m`
                      : `${normalized.livePct}%`}
                  </div>
                )}
                {normalized.expressPct > 0 && (
                  <div
                    style={{ width: `${normalized.expressPct}%` }}
                    className="flex items-center justify-center bg-gradient-to-r from-cyan-500/40 to-indigo-500/35 border-r border-slate-950/80 px-2 text-[11px] font-bold text-cyan-100 whitespace-nowrap overflow-hidden transition-all duration-200"
                  >
                    {normalized.expressPct >= 15
                      ? `${normalized.expressPct}% · ${estimate.expressMinutes}m`
                      : `${normalized.expressPct}%`}
                  </div>
                )}
                {normalized.motionPct > 0 && (
                  <div
                    style={{ width: `${normalized.motionPct}%` }}
                    className="flex items-center justify-center bg-gradient-to-r from-amber-500/45 to-orange-500/35 px-2 text-[11px] font-bold text-amber-100 whitespace-nowrap overflow-hidden transition-all duration-200"
                  >
                    {normalized.motionPct >= 12
                      ? `${normalized.motionPct}% · ${estimate.motionMinutes}m`
                      : `${normalized.motionPct}%`}
                  </div>
                )}
              </div>

              {/* Custom Sliders Row */}
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                {/* Live Studio Slider */}
                <div className="rounded-xl border border-emerald-400/25 bg-slate-950/70 p-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-emerald-200">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" aria-hidden />
                      {tr('sliders.liveLabel', fb.sliders.liveLabel)}
                    </span>
                    <span className="font-mono font-bold text-white tabular-nums">
                      {normalized.livePct}% ({estimate.liveMinutes}m)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    step={5}
                    value={normalized.livePct}
                    onChange={(e) => handleLiveSlider(Number(e.target.value))}
                    aria-label={tr('sliders.liveLabel', fb.sliders.liveLabel)}
                    className="mt-2.5 w-full accent-emerald-400 cursor-pointer"
                  />
                  <p className="mt-1 text-[11px] text-emerald-300/90">
                    {tr('sliders.liveRate', fb.sliders.liveRate)}
                  </p>
                </div>

                {/* Express 4K Auto-Balanced Display */}
                <div className="rounded-xl border border-cyan-400/25 bg-slate-950/70 p-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-cyan-200">
                      <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" aria-hidden />
                      {tr('sliders.expressLabel', fb.sliders.expressLabel)}
                    </span>
                    <span className="font-mono font-bold text-white tabular-nums">
                      {normalized.expressPct}% ({estimate.expressMinutes}m)
                    </span>
                  </div>
                  <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      style={{ width: `${normalized.expressPct}%` }}
                      className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-indigo-400 transition-all duration-200"
                    />
                  </div>
                  <p className="mt-2 text-[11px] text-cyan-300/90">
                    {tr('sliders.expressRate', fb.sliders.expressRate)}
                  </p>
                </div>

                {/* Full Motion Slider */}
                <div className="rounded-xl border border-amber-400/25 bg-slate-950/70 p-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-amber-200">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400" aria-hidden />
                      {tr('sliders.motionLabel', fb.sliders.motionLabel)}
                    </span>
                    <span className="font-mono font-bold text-white tabular-nums">
                      {normalized.motionPct}% ({estimate.motionMinutes}m)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, 100 - normalized.livePct)}
                    step={5}
                    value={normalized.motionPct}
                    onChange={(e) => handleMotionSlider(Number(e.target.value))}
                    aria-label={tr('sliders.motionLabel', fb.sliders.motionLabel)}
                    className="mt-2.5 w-full accent-amber-400 cursor-pointer"
                  />
                  <p className="mt-1 text-[11px] text-amber-300/90">
                    {tr('sliders.motionRate', fb.sliders.motionRate)}
                  </p>
                </div>
              </div>
            </div>

            {/* Live Economics Readout Cards */}
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div
                data-testid="creator-dial-episode-cost"
                className="rounded-xl border border-cyan-400/35 bg-gradient-to-b from-cyan-950/40 to-slate-950/90 p-4"
              >
                <div className="text-[11px] font-semibold text-cyan-200">
                  {tr('kpis.episodeCostLabel', fb.kpis.episodeCostLabel)}
                </div>
                <div className="mt-1 text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
                  {localizeUsdText(`~$${estimate.sceneFlowCostUsd}`, locale)}
                </div>
                <div className="mt-1 text-[11px] font-mono text-cyan-300 tabular-nums">
                  {localizeUsdText(
                    `$${estimate.costPerFinishedMinUsd.toFixed(2)} ${tr('kpis.costPerMinSuffix', fb.kpis.costPerMinSuffix)}`,
                    locale
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-slate-950/80 p-4">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                  <Clock className="h-3.5 w-3.5 text-indigo-300 shrink-0" aria-hidden />
                  <span>{tr('kpis.turnaroundLabel', fb.kpis.turnaroundLabel)}</span>
                </div>
                <div className="mt-1 text-2xl sm:text-3xl font-extrabold text-indigo-200 tabular-nums">
                  {estimate.postProdHoursLabel}
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  {tr('kpis.turnaroundSub', fb.kpis.turnaroundSub)}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-slate-950/80 p-4">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                  <TrendingUp className="h-3.5 w-3.5 text-emerald-300 shrink-0" aria-hidden />
                  <span>{tr('kpis.breakEvenLabel', fb.kpis.breakEvenLabel)}</span>
                </div>
                <div className="mt-1 text-2xl sm:text-3xl font-extrabold text-emerald-300 tabular-nums">
                  ~{estimate.breakEvenViews.toLocaleString('en-US')}
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  {tr('kpis.breakEvenSub', fb.kpis.breakEvenSub)}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-slate-950/80 p-4">
                <div className="text-[11px] font-semibold text-slate-300">
                  {tr('kpis.traditionalLabel', fb.kpis.traditionalLabel)}
                </div>
                <div className="mt-1 text-xl sm:text-2xl font-extrabold text-slate-200 tabular-nums">
                  {localizeUsdText(
                    `$${estimate.traditionalLowUsd.toLocaleString('en-US')}–$${estimate.traditionalHighUsd.toLocaleString('en-US')}`,
                    locale
                  )}
                </div>
                <div className="mt-1 text-[11px] font-semibold text-emerald-300">
                  ~{estimate.savingsPct}% lower · {tr('kpis.traditionalSub', fb.kpis.traditionalSub)}
                </div>
              </div>
            </div>

            {/* Footer Action Strip */}
            <div className="mt-6 flex flex-col gap-3 border-t border-white/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={handleStartRecommended}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-400 via-cyan-400 to-teal-400 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/20 hover:brightness-110 transition-all cursor-pointer"
              >
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
                <span>
                  {tr('ctaPrefix', fb.ctaPrefix)}{' '}
                  {estimate.recommendedTier === 'studio'
                    ? tr('ctaStudioName', fb.ctaStudioName)
                    : tr('ctaExpressName', fb.ctaExpressName)}
                </span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </button>

              <a
                href="#creator-hero-showcase"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-4 py-2 text-xs sm:text-sm font-semibold text-cyan-200 hover:bg-cyan-500/20 hover:text-white transition-colors"
              >
                <PlayCircle className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden />
                <span>{tr('podcastProofLink', fb.podcastProofLink)}</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 2 · ANATOMY OF THE 60-MINUTE SHOWRUNNER TIMELINE */}
      <section
        id="showrunner-timeline"
        data-testid="showrunner-timeline-section"
        className="border-b border-white/10 bg-slate-950 py-14 sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-4xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/35 bg-indigo-500/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-200">
              <Layers className="h-3.5 w-3.5 text-indigo-300 shrink-0" aria-hidden />
              <span>{tr('timeline.eyebrow', fb.timeline.eyebrow)}</span>
            </div>
            <h2 className="mt-4 text-balance text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
              {tr('timeline.title', fb.timeline.title)}
            </h2>
            <p className="mx-auto mt-3 max-w-3xl text-sm sm:text-base text-slate-300 leading-relaxed">
              {tr('timeline.subtitle', fb.timeline.subtitle)}
            </p>
          </div>

          {/* Visual NLE Track Strip (horizontal grid on lg+, clean stacked blocks on mobile) */}
          <div className="mt-9 rounded-2xl border border-white/10 bg-slate-900/75 p-4 sm:p-6">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-7">
              {timelineBlocks.map((block, idx) => {
                const st = BLOCK_STYLES[block.type] ?? BLOCK_STYLES.express
                return (
                  <div
                    key={idx}
                    className={`flex flex-col justify-between rounded-xl border p-3 ${st.bar}`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-mono text-[10px] font-bold opacity-90 tabular-nums">
                        {block.time}
                      </span>
                      <span className={`h-2 w-2 rounded-full shrink-0 ${st.dot}`} aria-hidden />
                    </div>
                    <div className="mt-2 text-xs font-bold leading-snug text-white">
                      {localizeUsdText(block.label, locale)}
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-slate-200/85">
                      {localizeUsdText(block.role, locale)}
                    </p>
                  </div>
                )
              })}
            </div>

            {/* 3 Strategic Role Cards */}
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              {timelineRoles.map((role, idx) => {
                const accent =
                  idx === 0
                    ? { border: 'border-emerald-400/30', pill: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35', Icon: Mic }
                    : idx === 1
                      ? { border: 'border-cyan-400/30', pill: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35', Icon: Film }
                      : { border: 'border-amber-400/30', pill: 'bg-amber-500/15 text-amber-200 border-amber-400/35', Icon: Video }
                const RoleIcon = accent.Icon
                return (
                  <div
                    key={idx}
                    className={`rounded-xl border ${accent.border} bg-slate-950/80 p-4 sm:p-5`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${accent.pill}`}
                      >
                        <RoleIcon className="h-3 w-3 shrink-0" aria-hidden />
                        {role.share}
                      </span>
                    </div>
                    <h3 className="mt-3 text-base font-bold text-white">
                      {localizeUsdText(role.title, locale)}
                    </h3>
                    <p className="mt-1 text-[11px] font-mono text-slate-400">
                      {localizeUsdText(role.source, locale)}
                    </p>
                    <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-300">
                      {localizeUsdText(role.body, locale)}
                    </p>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 3 · EDITORIAL ILLUSTRATION VS. FAKE FOOTAGE + AFTERNOON POST-PRODUCTION TABLE */}
      <section
        id="editorial-illustration-trust"
        data-testid="editorial-illustration-trust-section"
        className="border-b border-white/10 bg-gradient-to-b from-slate-950 via-indigo-950/15 to-slate-950 py-14 sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-12">
          {/* Editorial Illustration Trust Shield */}
          <div>
            <div className="mx-auto max-w-3xl text-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-200">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300 shrink-0" aria-hidden />
                <span>{tr('trust.eyebrow', fb.trust.eyebrow)}</span>
              </div>
              <h2 className="mt-3 text-balance text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {tr('trust.title', fb.trust.title)}
              </h2>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-2">
              {trustCards.map((card, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-white/10 bg-slate-900/80 p-5 sm:p-6"
                >
                  <span className="inline-flex rounded-full border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-200">
                    {localizeUsdText(card.badge, locale)}
                  </span>
                  <h3 className="mt-3 text-lg font-bold text-white">
                    {localizeUsdText(card.title, locale)}
                  </h3>
                  <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-300">
                    {localizeUsdText(card.body, locale)}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Afternoon Visual Post-Production Comparison Table */}
          <div className="rounded-2xl border border-indigo-400/25 bg-slate-900/80 p-4 sm:p-6 lg:p-8">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-3xl">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-300">
                  {tr('comparison.eyebrow', fb.comparison.eyebrow)}
                </p>
                <h3 className="mt-1.5 text-xl sm:text-2xl font-extrabold text-white">
                  {tr('comparison.title', fb.comparison.title)}
                </h3>
                <p className="mt-1.5 text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {tr('comparison.subtitle', fb.comparison.subtitle)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <span className="rounded-lg border border-white/10 bg-slate-950/90 px-3 py-1.5 text-xs font-semibold text-slate-400 line-through">
                  {tr('comparison.totalTraditional', fb.comparison.totalTraditional)}
                </span>
                <span className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200">
                  {tr('comparison.totalSceneflow', fb.comparison.totalSceneflow)}
                </span>
              </div>
            </div>

            {/* Desktop Table */}
            <div className="mt-6 hidden md:block overflow-x-auto">
              <table className="w-full text-start text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-3 pr-4 font-semibold">
                      {tr('comparison.colStage', fb.comparison.colStage)}
                    </th>
                    <th className="py-3 px-4 font-semibold">
                      {tr('comparison.colTraditional', fb.comparison.colTraditional)}
                    </th>
                    <th className="py-3 px-4 font-semibold text-cyan-300">
                      {tr('comparison.colSceneflow', fb.comparison.colSceneflow)}
                    </th>
                    <th className="py-3 pl-4 font-semibold text-emerald-300">
                      {tr('comparison.colAdvantage', fb.comparison.colAdvantage)}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {comparisonRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 pr-4 font-semibold text-white">
                        {localizeUsdText(row.stage, locale)}
                      </td>
                      <td className="py-3.5 px-4 text-slate-400">
                        {localizeUsdText(row.traditional, locale)}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-cyan-200">
                        {localizeUsdText(row.sceneflow, locale)}
                      </td>
                      <td className="py-3.5 pl-4 font-bold text-emerald-300 whitespace-nowrap">
                        {localizeUsdText(row.advantage, locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards */}
            <div className="mt-5 grid grid-cols-1 gap-3 md:hidden">
              {comparisonRows.map((row, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-white/10 bg-slate-950/80 p-3.5 space-y-2"
                >
                  <div className="text-xs font-bold text-white">
                    {localizeUsdText(row.stage, locale)}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    <span className="font-semibold text-slate-500">
                      {tr('comparison.colTraditional', fb.comparison.colTraditional)}:{' '}
                    </span>
                    {localizeUsdText(row.traditional, locale)}
                  </div>
                  <div className="text-[11px] font-semibold text-cyan-200">
                    <span className="text-cyan-400">
                      {tr('comparison.colSceneflow', fb.comparison.colSceneflow)}:{' '}
                    </span>
                    {localizeUsdText(row.sceneflow, locale)}
                  </div>
                  <div className="inline-flex rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-200">
                    {localizeUsdText(row.advantage, locale)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
