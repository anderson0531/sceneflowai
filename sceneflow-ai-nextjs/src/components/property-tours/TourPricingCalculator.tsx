'use client'

import React, { useCallback, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Compass,
  Film,
  Globe2,
  Layers,
  Mic,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wand2,
} from 'lucide-react'
import {
  TOUR_CALCULATOR_LANGUAGE_OPTIONS,
  TOUR_PRICING_LIMITS,
  TOUR_PRICING_PRESETS,
  TOUR_PRICING_UNIT_CREDITS,
  calculatePropertyTourQuote,
  matchTourPricingPreset,
  normalizeTourPricingConfig,
  type TourAgentWalkthroughMode,
  type TourPricingConfig,
  type TourPricingPresetId,
  type TourPricingQuote,
} from '@/lib/propertyTours/tourPricingCalculator'

export interface TourPricingCalculatorProps {
  /** 'marketing' = full 2-column interactive estimator for public landing pages; 'compact' = streamlined scope selector inside Studio create modal */
  variant?: 'marketing' | 'compact'
  /** Optional controlled config value */
  value?: Partial<TourPricingConfig>
  /** Fires whenever any slider/preset/toggle updates */
  onChange?: (config: TourPricingConfig, quote: TourPricingQuote) => void
  /** Initial preset when uncontrolled (defaults to '$150K Condo' to lead with everyday accessibility) */
  defaultPresetId?: TourPricingPresetId
  /** Optional primary CTA destination in marketing mode */
  primaryCtaHref?: string
  primaryCtaLabel?: string
  /** Optional secondary CTA destination in marketing mode */
  secondaryCtaHref?: string
  secondaryCtaLabel?: string
  /** Optional callback when CTA is clicked (e.g., analytics tracking) */
  onPrimaryCtaClick?: (quote: TourPricingQuote) => void
  className?: string
}

const DECOR_LAYER_DESCRIPTIONS: Record<number, string> = {
  0: 'As-Is Reality Only',
  1: 'As-Is + Virtual Declutter',
  2: 'Declutter + 1 Designer Style',
  3: 'Declutter + 2 Designer Styles',
  4: 'Declutter + 3 Designer Styles',
}

const AGENT_MODE_OPTIONS: ReadonlyArray<{
  id: TourAgentWalkthroughMode
  label: string
  shortLabel: string
  costHint: string
}> = [
  {
    id: 'none',
    label: 'Studio Voiceover',
    shortLabel: 'Studio Voice',
    costHint: 'Included',
  },
  {
    id: 'voice_clone',
    label: 'Cloned Agent Voice',
    shortLabel: 'Agent Voice',
    costHint: `+${TOUR_PRICING_UNIT_CREDITS.agentVoiceCloneFlat} cr`,
  },
  {
    id: 'video_pip',
    label: 'Cloned Agent Video PiP',
    shortLabel: 'Agent Video PiP',
    costHint: `+${TOUR_PRICING_UNIT_CREDITS.agentVoiceCloneFlat} cr + ${TOUR_PRICING_UNIT_CREDITS.agentVideoPipPerFeaturedRoom} cr/key room`,
  },
]

function formatUsd(amount: number): string {
  return amount % 1 === 0 ? `$${amount.toLocaleString('en-US')}` : `$${amount.toFixed(2)}`
}

export function TourPricingCalculator({
  variant = 'marketing',
  value,
  onChange,
  defaultPresetId = 'condo_starter',
  primaryCtaHref = '/dashboard/property-tours',
  primaryCtaLabel = 'Build This 360° Tour',
  secondaryCtaHref = '/tour/flagship',
  secondaryCtaLabel = 'Try Live 360° Tour',
  onPrimaryCtaClick,
  className = '',
}: TourPricingCalculatorProps) {
  const initialPreset =
    TOUR_PRICING_PRESETS.find((p) => p.id === defaultPresetId) ?? TOUR_PRICING_PRESETS[0]

  const [internalConfig, setInternalConfig] = useState<TourPricingConfig>(() =>
    normalizeTourPricingConfig(value ?? initialPreset.config)
  )
  const [showVspMargin, setShowVspMargin] = useState(true)

  const config = useMemo(
    () => (value ? normalizeTourPricingConfig(value) : internalConfig),
    [value, internalConfig]
  )

  const quote = useMemo(() => calculatePropertyTourQuote(config), [config])
  const activePresetId = useMemo(() => matchTourPricingPreset(config), [config])

  const updateConfig = useCallback(
    (patch: Partial<TourPricingConfig>) => {
      const next = normalizeTourPricingConfig({ ...config, ...patch })
      if (!value) {
        setInternalConfig(next)
      }
      onChange?.(next, calculatePropertyTourQuote(next))
    },
    [config, value, onChange]
  )

  const applyPreset = useCallback(
    (presetId: TourPricingPresetId) => {
      const found = TOUR_PRICING_PRESETS.find((p) => p.id === presetId)
      if (!found) return
      const next = normalizeTourPricingConfig(found.config)
      if (!value) {
        setInternalConfig(next)
      }
      onChange?.(next, calculatePropertyTourQuote(next))
    },
    [value, onChange]
  )

  // Compact mode: streamlined interactive scope picker for the Create New Property Tour modal
  if (variant === 'compact') {
    return (
      <div
        data-testid="tour-pricing-calculator-compact"
        className={`rounded-xl border border-cyan-500/25 bg-slate-900/80 p-3.5 space-y-3 ${className}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-300">
            <Compass className="h-3.5 w-3.5" aria-hidden />
            <span>True-Space 360° Tour Scope &amp; Credit Estimator</span>
          </div>
          <span className="text-[11px] font-semibold text-emerald-300">
            {quote.turnaroundLabel}
          </span>
        </div>

        {/* 1-Click Spectrum Presets */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {TOUR_PRICING_PRESETS.map((preset) => {
            const active = activePresetId === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`calc-preset-${preset.id}`}
                onClick={() => applyPreset(preset.id)}
                className={`rounded-lg border px-2 py-1.5 text-left transition cursor-pointer ${
                  active
                    ? 'border-cyan-400 bg-cyan-500/15 text-white'
                    : 'border-white/10 bg-slate-950/70 text-slate-300 hover:border-white/25 hover:text-white'
                }`}
              >
                <div className="text-[11px] font-bold leading-tight">{preset.shortLabel}</div>
                <div className="text-[10px] text-slate-400">{preset.config.roomCount} rooms</div>
              </button>
            )
          })}
        </div>

        {/* Compact Steppers */}
        <div className="grid grid-cols-2 gap-2.5">
          <CompactStepper
            label="360° Rooms"
            hint={`${TOUR_PRICING_UNIT_CREDITS.asIs360PerRoom} cr/rm`}
            value={config.roomCount}
            min={TOUR_PRICING_LIMITS.minRooms}
            max={TOUR_PRICING_LIMITS.maxRooms}
            testId="calc-rooms"
            onChange={(roomCount) => updateConfig({ roomCount })}
          />
          <CompactStepper
            label="Decor / Room"
            hint={`${TOUR_PRICING_UNIT_CREDITS.decor360PerLayer} cr/style`}
            value={config.decorLayersPerRoom}
            min={TOUR_PRICING_LIMITS.minDecorLayersPerRoom}
            max={TOUR_PRICING_LIMITS.maxDecorLayersPerRoom}
            testId="calc-decor"
            onChange={(decorLayersPerRoom) => updateConfig({ decorLayersPerRoom })}
          />
          <CompactStepper
            label="Deep Dives"
            hint={`${TOUR_PRICING_UNIT_CREDITS.deepDiveHighlight} cr ea`}
            value={config.deepDiveCount}
            min={TOUR_PRICING_LIMITS.minDeepDives}
            max={TOUR_PRICING_LIMITS.maxDeepDives}
            testId="calc-deep-dives"
            onChange={(deepDiveCount) => updateConfig({ deepDiveCount })}
          />
          <CompactStepper
            label="Languages"
            hint={`${TOUR_PRICING_UNIT_CREDITS.narrationPerRoomPerLanguage} cr/rm`}
            value={config.languageCount}
            min={TOUR_PRICING_LIMITS.minLanguages}
            max={TOUR_PRICING_LIMITS.maxLanguages}
            testId="calc-languages"
            onChange={(languageCount) => updateConfig({ languageCount })}
          />
        </div>

        {/* Agent Walkthrough Mini-Selector */}
        <div className="space-y-1">
          <div className="text-[11px] font-medium text-slate-300">Agent Walkthrough</div>
          <div className="grid grid-cols-3 gap-1.5">
            {AGENT_MODE_OPTIONS.map((opt) => {
              const active = config.agentWalkthrough === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`calc-agent-${opt.id}`}
                  onClick={() => updateConfig({ agentWalkthrough: opt.id })}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                    active
                      ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200'
                      : 'border-white/10 bg-slate-950/60 text-slate-400 hover:text-white'
                  }`}
                >
                  {opt.shortLabel}
                </button>
              )
            })}
          </div>
        </div>

        {/* Live Total Bar */}
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/25 px-3 py-2 flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] text-emerald-300 font-semibold">
              Estimated Tour Build · {config.roomCount} rooms auto-scaffolded
            </div>
            <div className="text-[10px] text-slate-400">
              {formatUsd(quote.computeUsdPerRoomAvg)}/room avg · Save ~{quote.savingsVsTraditionalPct}% vs traditional 360° shoot
            </div>
          </div>
          <div className="text-right shrink-0" data-testid="calc-compact-total">
            <div className="text-base font-bold text-white tabular-nums">
              {formatUsd(quote.computeUsd)}
            </div>
            <div className="text-[10px] font-medium text-cyan-300 tabular-nums">
              {quote.totalCredits.toLocaleString('en-US')} credits
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Full Marketing Interactive Calculator Mode
  return (
    <div
      data-testid="tour-pricing-calculator"
      className={`rounded-2xl border border-white/15 bg-slate-950/85 shadow-2xl overflow-hidden ${className}`}
    >
      {/* Top Preset Bar: $150K Condo -> $10M Luxury Estate */}
      <div className="border-b border-white/10 bg-slate-900/75 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-cyan-300">
            <Building2 className="h-4 w-4" aria-hidden />
            <span>Select a Listing Profile or Customize Below ($150K → $10M+)</span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
            <Sparkles className="h-3 w-3" aria-hidden />
            Image-First 360° · {quote.ratioVsVideoMemoirLabel}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {TOUR_PRICING_PRESETS.map((preset) => {
            const active = activePresetId === preset.id
            const pQuote = calculatePropertyTourQuote(preset.config)
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`calc-preset-${preset.id}`}
                onClick={() => applyPreset(preset.id)}
                className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                  active
                    ? 'border-cyan-400 bg-cyan-500/15 shadow-lg shadow-cyan-500/10'
                    : 'border-white/10 bg-slate-950/70 hover:border-white/25 hover:bg-slate-900/80'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                    {preset.propertyPriceBand}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                      active
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-white/10 text-emerald-300'
                    }`}
                  >
                    {formatUsd(pQuote.computeUsd)}
                  </span>
                </div>
                <div className="mt-1 text-xs font-bold text-white">{preset.shortLabel}</div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  {preset.config.roomCount} rooms · {preset.config.deepDiveCount} deep dives ·{' '}
                  {preset.config.languageCount} lang{preset.config.languageCount === 1 ? '' : 's'}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Main 2-Column Body: Controls Left, Live Receipt Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Composable Scope Controls */}
        <div className="lg:col-span-7 p-4 sm:p-6 space-y-5 border-b lg:border-b-0 lg:border-r border-white/10">
          {/* 1. Number of 360° Rooms */}
          <SliderControl
            icon={<Compass className="h-4 w-4 text-cyan-400" aria-hidden />}
            label="True-Space 360° Rooms"
            sublabel="4 smartphone photos per room → zero-seam 4K eye-level 360° WebGL sphere"
            unitTag={`${TOUR_PRICING_UNIT_CREDITS.asIs360PerRoom} cr ($0.60) / room`}
            value={config.roomCount}
            min={TOUR_PRICING_LIMITS.minRooms}
            max={TOUR_PRICING_LIMITS.maxRooms}
            valueLabel={`${config.roomCount} ${config.roomCount === 1 ? 'Room' : 'Rooms'}`}
            testId="calc-rooms"
            onChange={(roomCount) => updateConfig({ roomCount })}
          />

          {/* 2. Decor Layers per Room */}
          <SliderControl
            icon={<Layers className="h-4 w-4 text-teal-400" aria-hidden />}
            label="360° Virtual Declutter & Staging Layers / Room"
            sublabel={DECOR_LAYER_DESCRIPTIONS[config.decorLayersPerRoom] ?? ''}
            unitTag={`${TOUR_PRICING_UNIT_CREDITS.decor360PerLayer} cr ($0.30) / layer`}
            value={config.decorLayersPerRoom}
            min={TOUR_PRICING_LIMITS.minDecorLayersPerRoom}
            max={TOUR_PRICING_LIMITS.maxDecorLayersPerRoom}
            valueLabel={`${config.decorLayersPerRoom} / room`}
            testId="calc-decor"
            onChange={(decorLayersPerRoom) => updateConfig({ decorLayersPerRoom })}
          />

          {/* 3. Feature Deep-Dives */}
          <SliderControl
            icon={<Wand2 className="h-4 w-4 text-amber-400" aria-hidden />}
            label="Feature Deep-Dives & Architectural Spotlights"
            sublabel="Highlight chef appliances, custom millwork, solar/HVAC upgrades, or walkable neighborhood"
            unitTag={`${TOUR_PRICING_UNIT_CREDITS.deepDiveHighlight} cr ($0.30) / deep-dive`}
            value={config.deepDiveCount}
            min={TOUR_PRICING_LIMITS.minDeepDives}
            max={TOUR_PRICING_LIMITS.maxDeepDives}
            valueLabel={`${config.deepDiveCount} Deep-Dive${config.deepDiveCount === 1 ? '' : 's'}`}
            testId="calc-deep-dives"
            onChange={(deepDiveCount) => updateConfig({ deepDiveCount })}
          />

          {/* 4. Languages */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe2 className="h-4 w-4 text-indigo-400 shrink-0" aria-hidden />
                <div>
                  <div className="text-xs sm:text-sm font-bold text-white">
                    Multilingual Studio Narration (Chirp 3 HD)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Click language count to localize tour voiceover for international buyers
                  </div>
                </div>
              </div>
              <span className="text-[11px] font-semibold text-cyan-300">
                {TOUR_PRICING_UNIT_CREDITS.narrationPerRoomPerLanguage} cr ($0.10) / room / lang
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {TOUR_CALCULATOR_LANGUAGE_OPTIONS.map((lang, idx) => {
                const count = idx + 1
                const included = count <= config.languageCount
                return (
                  <button
                    key={lang.code}
                    type="button"
                    data-testid={`calc-lang-${count}`}
                    onClick={() => updateConfig({ languageCount: count })}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                      included
                        ? 'border-indigo-400/60 bg-indigo-500/20 text-white'
                        : 'border-white/10 bg-slate-900/70 text-slate-400 hover:border-white/25 hover:text-slate-200'
                    }`}
                  >
                    {lang.code}{' '}
                    <span className="hidden sm:inline font-normal text-[10px] opacity-80">
                      {lang.label}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* 5. Cloned Agent Walkthrough */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden />
              <div>
                <div className="text-xs sm:text-sm font-bold text-white">
                  Listing Agent Continuity &amp; Cloned Walkthrough
                </div>
                <div className="text-[11px] text-slate-400">
                  Keep it lean with studio narration for condos, or add a cloned agent host for luxury estates
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {AGENT_MODE_OPTIONS.map((opt) => {
                const active = config.agentWalkthrough === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`calc-agent-${opt.id}`}
                    onClick={() => updateConfig({ agentWalkthrough: opt.id })}
                    className={`rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/15 text-white'
                        : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      {opt.id === 'voice_clone' && <Mic className="h-3.5 w-3.5 text-emerald-300" aria-hidden />}
                      {opt.id === 'video_pip' && <UserCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden />}
                      <span>{opt.label}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{opt.costHint}</div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* 6. Optional 4K Motion Clips */}
          <SliderControl
            icon={<Film className="h-4 w-4 text-rose-400" aria-hidden />}
            label="Optional 4K Motion Clips (Aerials & Doorway Walkthroughs)"
            sublabel="Leave at 0 for pure image-first 360° pricing, or add hero motion clips for $2M–$10M estates"
            unitTag={`${TOUR_PRICING_UNIT_CREDITS.motionClipEach} cr ($1.50) / clip`}
            value={config.motionClipCount}
            min={TOUR_PRICING_LIMITS.minMotionClips}
            max={TOUR_PRICING_LIMITS.maxMotionClips}
            valueLabel={config.motionClipCount === 0 ? '0 (Image-Only)' : `${config.motionClipCount} Clips`}
            testId="calc-motion-clips"
            onChange={(motionClipCount) => updateConfig({ motionClipCount })}
          />
        </div>

        {/* Right: Live Quote Ledger & Unit Economics */}
        <div className="lg:col-span-5 p-4 sm:p-6 bg-gradient-to-b from-slate-900/90 to-slate-950 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            {/* Hero Price Output */}
            <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/20 p-4">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                <span>Estimated SceneFlow Compute</span>
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <Clock className="h-3 w-3" aria-hidden />
                  {quote.turnaroundLabel}
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-3">
                <div
                  data-testid="calc-total-usd"
                  className="text-3xl sm:text-4xl font-extrabold text-white tabular-nums"
                >
                  {formatUsd(quote.computeUsd)}
                </div>
                <div className="text-right">
                  <div
                    data-testid="calc-total-credits"
                    className="text-sm font-bold text-cyan-300 tabular-nums"
                  >
                    {quote.totalCredits.toLocaleString('en-US')} SceneCredits
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    ~{formatUsd(quote.computeUsdPerRoomAvg)} / room · {quote.buyerPlaybackCostLabel}
                  </div>
                </div>
              </div>
            </div>

            {/* Itemized Breakdown */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Transparent Usage Breakdown
              </div>
              <ul className="divide-y divide-white/5 rounded-xl border border-white/10 bg-slate-950/70 px-3.5 py-1">
                {quote.lineItems.map((item) => (
                  <li
                    key={item.id}
                    className="py-2 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div
                        className={`font-semibold ${
                          item.credits > 0 ? 'text-slate-100' : 'text-slate-500'
                        }`}
                      >
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-400 leading-snug">{item.detail}</div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div
                        className={`font-bold ${
                          item.credits > 0 ? 'text-white' : 'text-slate-500'
                        }`}
                      >
                        {formatUsd(item.usd)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {item.credits.toLocaleString('en-US')} cr
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {/* Traditional 360° Comparison */}
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-200">
                  Traditional 360° / LiDAR + Staging Crew
                </span>
                <span className="font-bold text-slate-300 line-through tabular-nums">
                  ${quote.traditionalLowUsd.toLocaleString('en-US')}–$
                  {quote.traditionalHighUsd.toLocaleString('en-US')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1 font-bold text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                  Your SceneFlow Compute Savings
                </span>
                <span className="rounded-full bg-emerald-400/20 border border-emerald-400/40 px-2 py-0.5 text-[11px] font-bold text-emerald-200 tabular-nums">
                  Save ~{quote.savingsVsTraditionalPct}%
                </span>
              </div>
            </div>

            {/* Optional White-Label VSP Margin Card */}
            <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  White-Label VSP Retail Economics
                </span>
                <button
                  type="button"
                  onClick={() => setShowVspMargin((prev) => !prev)}
                  className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                >
                  {showVspMargin ? 'Hide' : 'Show'}
                </button>
              </div>
              {showVspMargin && (
                <div className="space-y-1.5 text-xs text-slate-300">
                  <div className="flex items-center justify-between">
                    <span>Suggested Client Package Price</span>
                    <strong className="text-white tabular-nums">
                      ${quote.suggestedClientRetailUsd.toLocaleString('en-US')}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Gross Margin (0% SceneFlow Rev Share)</span>
                    <strong className="text-emerald-300 tabular-nums">
                      {formatUsd(quote.estimatedGrossProfitUsd)} ({quote.grossMarginPct}%)
                    </strong>
                  </div>
                  <p className="text-[11px] text-slate-400 pt-1">
                    Includes active listing hosting slots on your plan (extra active listings{' '}
                    {formatUsd(quote.monthlyExtraHostingUsd)}/mo · {quote.buyerPlaybackCostLabel}).
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Action Footer */}
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="flex flex-col sm:flex-row gap-2">
              <Link
                href={primaryCtaHref}
                onClick={() => onPrimaryCtaClick?.(quote)}
                className="flex-1 inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-teal-400 to-emerald-400 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/20 hover:opacity-95 transition"
              >
                <span>{primaryCtaLabel}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </Link>
              <Link
                href={
                  activePresetId === 'condo_starter' ||
                  (config.roomCount <= 4 && config.motionClipCount === 0)
                    ? '/tour/condo'
                    : secondaryCtaHref
                }
                target="_blank"
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/10 transition"
              >
                <Compass className="h-3.5 w-3.5 text-cyan-300 shrink-0" aria-hidden />
                <span>
                  {activePresetId === 'condo_starter' ||
                  (config.roomCount <= 4 && config.motionClipCount === 0)
                    ? 'Explore $185K Condo 360°'
                    : secondaryCtaLabel}
                </span>
              </Link>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden />
              <span>
                California AB 723 &amp; MLS compliant · Every room opens on verified As-Is Reality.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function SliderControl({
  icon,
  label,
  sublabel,
  unitTag,
  value,
  min,
  max,
  valueLabel,
  testId,
  onChange,
}: {
  icon: React.ReactNode
  label: string
  sublabel: string
  unitTag: string
  value: number
  min: number
  max: number
  valueLabel: string
  testId: string
  onChange: (next: number) => void
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <div className="mt-0.5 shrink-0">{icon}</div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-white">{label}</div>
            <div className="text-[11px] text-slate-400">{sublabel}</div>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div
            data-testid={`${testId}-value`}
            className="text-xs sm:text-sm font-bold text-white tabular-nums"
          >
            {valueLabel}
          </div>
          <div className="text-[10px] font-medium text-cyan-300">{unitTag}</div>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          data-testid={`${testId}-dec`}
          aria-label={`Decrease ${label}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <input
          type="range"
          aria-label={label}
          data-testid={`${testId}-slider`}
          min={min}
          max={max}
          step={1}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-2 flex-1 accent-cyan-400 cursor-pointer bg-slate-800 rounded-lg"
        />
        <button
          type="button"
          data-testid={`${testId}-inc`}
          aria-label={`Increase ${label}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

function CompactStepper({
  label,
  hint,
  value,
  min,
  max,
  testId,
  onChange,
}: {
  label: string
  hint: string
  value: number
  min: number
  max: number
  testId: string
  onChange: (next: number) => void
}) {
  return (
    <div className="rounded-lg border border-white/10 bg-slate-950/70 px-2.5 py-2 flex items-center justify-between gap-2">
      <div className="min-w-0">
        <div className="text-[11px] font-semibold text-white truncate">{label}</div>
        <div className="text-[10px] text-slate-400">{hint}</div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          data-testid={`${testId}-dec`}
          aria-label={`Decrease ${label}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className="flex h-6 w-6 items-center justify-center rounded border border-white/15 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
        >
          <Minus className="h-3 w-3" />
        </button>
        <span
          data-testid={`${testId}-value`}
          className="w-5 text-center text-xs font-bold text-white tabular-nums"
        >
          {value}
        </span>
        <button
          type="button"
          data-testid={`${testId}-inc`}
          aria-label={`Increase ${label}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className="flex h-6 w-6 items-center justify-center rounded border border-white/15 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
        >
          <Plus className="h-3 w-3" />
        </button>
      </div>
    </div>
  )
}
