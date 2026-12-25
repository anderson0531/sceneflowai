'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  Briefcase,
  Calculator,
  Clock,
  Coins,
  Compass,
  DollarSign,
  Film,
  Key,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { TIER_CATALOG, type BillingTierName } from '@/lib/billing/tierCatalog'
import {
  SHOT_PACING_PRESETS,
  UNIFIED_PIPELINE_SPECS,
  estimateUnifiedProductionBudget,
  type ShotPacingPresetId,
  type UnifiedPipelineMode,
} from '@/lib/credits/unifiedBudgetEngine'
import { calculateClientQuoteMargin } from '@/lib/credits/projectCalculator'
import { useLiveRateCard } from '@/hooks/useLiveRateCard'
import { TourPricingCalculator } from '@/components/property-tours/TourPricingCalculator'
import {
  ACADEMY_UNIFIED_PRESETS,
  type PlaybookCalculatorPreset,
} from '@/config/help/helpAcademyConfig'
import type { TourPricingPresetId } from '@/lib/propertyTours/tourPricingCalculator'

const TIER_SELECTOR_OPTIONS: ReadonlyArray<{
  id: BillingTierName
  label: string
  rateLabel: string
  byokAllowed: boolean
}> = [
  { id: 'explorer', label: `Explorer ($${TIER_CATALOG.explorer.priceUsd})`, rateLabel: '2.0× retail', byokAllowed: false },
  { id: 'hobbyist', label: `Starter PAYG ($${TIER_CATALOG.hobbyist.priceUsd})`, rateLabel: '1.8× retail', byokAllowed: false },
  { id: 'express', label: `Creator Express ($${TIER_CATALOG.express.priceUsd}/mo)`, rateLabel: '1.40× wholesale', byokAllowed: false },
  { id: 'starter', label: `Creator Studio ($${TIER_CATALOG.starter.priceUsd}/mo)`, rateLabel: '1.35× wholesale', byokAllowed: false },
  { id: 'pro', label: `Operator Pro ($${TIER_CATALOG.pro.priceUsd}/mo)`, rateLabel: '1.35× · White-Label', byokAllowed: true },
  { id: 'studio', label: `Agency Scale ($${TIER_CATALOG.studio.priceUsd}/mo)`, rateLabel: '1.30× · 15% BYOK', byokAllowed: true },
]

const PIPELINE_ORDER: readonly UnifiedPipelineMode[] = [
  'smart_4k_express',
  'express_2k_uhd',
  'native_4k_sync',
  'doc_hybrid_15',
  'doc_hybrid_20',
  'full_motion_720p',
  'full_motion_1080p',
]

const PACING_ORDER: readonly ShotPacingPresetId[] = [
  'archival_memoir',
  'standard_doc',
  'fast_youtube',
  'cinematic_omni',
]

function formatUsd(val: number): string {
  return val >= 100 ? `$${Math.round(val).toLocaleString('en-US')}` : `$${val.toFixed(2)}`
}

export interface AcademyCreditCalculatorProps {
  presetRequest?: { id: number; preset: PlaybookCalculatorPreset } | null
}

export function AcademyCreditCalculator({ presetRequest }: AcademyCreditCalculatorProps) {
  const { rateCard } = useLiveRateCard()
  const [calcMode, setCalcMode] = useState<'production' | 'property-tour'>('production')
  const [tourPresetId, setTourPresetId] = useState<TourPricingPresetId>('family_home')
  const [tourKey, setTourKey] = useState(0)

  const [activePresetId, setActivePresetId] = useState<string | null>('youtube-ep-15m')
  const [tierName, setTierName] = useState<BillingTierName>('express')
  const [pipeline, setPipeline] = useState<UnifiedPipelineMode>('smart_4k_express')
  const [pacingPreset, setPacingPreset] = useState<ShotPacingPresetId>('standard_doc')
  const [durationMinutes, setDurationMinutes] = useState<number>(15)
  const [languages, setLanguages] = useState<number>(1)
  const [ttsProvider, setTtsProvider] = useState<'gemini' | 'elevenlabs'>('gemini')
  const [retakeMultiplier, setRetakeMultiplier] = useState<number>(1.2)
  const [liveStudioShare, setLiveStudioShare] = useState<number>(0)
  const [byokEnabled, setByokEnabled] = useState<boolean>(false)

  // VSP Client Margin Mode
  const [vspModeOpen, setVspModeOpen] = useState<boolean>(false)
  const [clientRetailUsd, setClientRetailUsd] = useState<number>(349)
  const [includedRevisions, setIncludedRevisions] = useState<number>(2)

  const lastRequestIdRef = useRef<number | null>(null)

  useEffect(() => {
    if (!presetRequest || presetRequest.id === lastRequestIdRef.current) return
    lastRequestIdRef.current = presetRequest.id
    const p = presetRequest.preset
    if (p.mode === 'property-tour') {
      setCalcMode('property-tour')
      if (p.tourPresetId) {
        setTourPresetId(p.tourPresetId)
        setTourKey((k) => k + 1)
      }
      return
    }
    setCalcMode('production')
    setActivePresetId(null)
    if (p.durationMinutes) setDurationMinutes(p.durationMinutes)
    if (p.pipeline) setPipeline(p.pipeline)
    if (p.pacingPreset) setPacingPreset(p.pacingPreset)
    if (p.languages) setLanguages(p.languages)
    if (p.tierName) setTierName(p.tierName)
    setByokEnabled(Boolean(p.byok))
    if (p.clientRetailUsd && p.clientRetailUsd > 0) {
      setVspModeOpen(true)
      setClientRetailUsd(p.clientRetailUsd)
      setIncludedRevisions(p.includedRevisions ?? 2)
    } else {
      setVspModeOpen(false)
    }
  }, [presetRequest])

  const selectedTierInfo = TIER_CATALOG[tierName]
  const canUseByok = selectedTierInfo.byokAccess
  const effectiveByok = canUseByok && byokEnabled

  const applyAcademyPreset = (presetId: string) => {
    const preset = ACADEMY_UNIFIED_PRESETS.find((p) => p.id === presetId)
    if (!preset) return
    setCalcMode('production')
    setActivePresetId(preset.id)
    setDurationMinutes(preset.durationMinutes)
    setPipeline(preset.pipeline)
    setPacingPreset(preset.pacingPreset)
    setLanguages(preset.languages)
    setTierName(preset.tierName)
    setByokEnabled(false)
    if (preset.clientRetailUsd) {
      setVspModeOpen(true)
      setClientRetailUsd(preset.clientRetailUsd)
      setIncludedRevisions(preset.includedRevisions ?? 2)
    } else {
      setVspModeOpen(false)
    }
  }

  const estimate = useMemo(
    () =>
      estimateUnifiedProductionBudget({
        durationMinutes,
        pipeline,
        pacingPreset,
        retakeMultiplier,
        ttsProvider,
        languages,
        tierName,
        rateCard,
        userKeyUsed: effectiveByok,
        liveStudioShare,
      }),
    [durationMinutes, pipeline, pacingPreset, retakeMultiplier, ttsProvider, languages, tierName, rateCard, effectiveByok, liveStudioShare]
  )

  const vspMargin = useMemo(
    () =>
      calculateClientQuoteMargin({
        baseProjectCredits: estimate.totalCredits,
        clientPriceUsd: clientRetailUsd,
        includedRevisionRounds: includedRevisions,
      }),
    [estimate.totalCredits, clientRetailUsd, includedRevisions]
  )

  const recommendedPlan = useMemo(() => {
    if (vspModeOpen) {
      if (estimate.totalCredits > 12000 || tierName === 'studio') {
        return {
          name: `Agency Scale ($${TIER_CATALOG.studio.priceUsd}/mo · 1.30×)`,
          href: '/dashboard/settings/billing?checkoutTier=studio',
        }
      }
      return {
        name: `Operator Pro ($${TIER_CATALOG.pro.priceUsd}/mo · 1.35×)`,
        href: '/dashboard/settings/billing?checkoutTier=pro',
      }
    }
    if (estimate.totalCredits <= TIER_CATALOG.explorer.credits) {
      return {
        name: `Explorer ($${TIER_CATALOG.explorer.priceUsd} Trial · ${TIER_CATALOG.explorer.credits} cr)`,
        href: '/dashboard/settings/billing?checkoutTier=explorer',
      }
    }
    if (pipeline === 'smart_4k_express' || pipeline === 'express_2k_uhd') {
      return {
        name: `Creator Express ($${TIER_CATALOG.express.priceUsd}/mo · 1.40×)`,
        href: '/dashboard/settings/billing?checkoutTier=express',
      }
    }
    return {
      name: `Creator Studio ($${TIER_CATALOG.starter.priceUsd}/mo · 1.35×)`,
      href: '/dashboard/settings/billing?checkoutTier=starter',
    }
  }, [estimate.totalCredits, pipeline, tierName, vspModeOpen])

  const breakdownRows = [
    { label: 'Script & Audience Resonance™', credits: estimate.categories.scriptAndAr.credits },
    { label: 'Continuity Vault References', credits: estimate.categories.continuityRefs.credits },
    ...(estimate.liveStudioMinutes > 0
      ? [
          {
            label: `Live Studio A-Roll (${estimate.liveStudioMinutes} min · Camera / Screen — 0 AI visual cr)`,
            credits: 0,
          },
        ]
      : []),
    {
      label: `Visual Stills (${estimate.keptStillFrames} kept + ${estimate.rejectedDraftFrames} 1K drafts)`,
      credits: estimate.categories.stills.credits,
    },
    ...(estimate.categories.videoClips.credits > 0
      ? [
          {
            label: `Gemini Omni Motion Clips (${estimate.videoClips} clips)`,
            credits: estimate.categories.videoClips.credits,
          },
        ]
      : []),
    {
      label: `Voice (${ttsProvider === 'gemini' ? 'Gemini TTS' : 'ElevenLabs'}), Music & ${languages} Lang${languages > 1 ? 's' : ''}`,
      credits: estimate.categories.audio.credits,
    },
    {
      label: `Cloud Run ${estimate.pipeline.masterResolution} Master Render`,
      credits: estimate.categories.render.credits,
    },
  ]

  return (
    <div className="space-y-6">
      {/* Mode Switcher: Film/Series/VSP vs 360° Property Tours */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Calculator className="w-5 h-5 text-cyan-400" />
            <span>Unified Credit &amp; Margin Calculator</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Powered by the same live wholesale engine used in Blueprint Cost Estimator and Production Budget Manager.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Calculator type"
          className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-1 self-start sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={calcMode === 'production'}
            onClick={() => setCalcMode('production')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors',
              calcMode === 'production'
                ? 'bg-cyan-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            )}
          >
            <Film className="w-3.5 h-3.5" />
            <span>Films, Series &amp; VSP</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={calcMode === 'property-tour'}
            onClick={() => setCalcMode('property-tour')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors',
              calcMode === 'property-tour'
                ? 'bg-cyan-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            )}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>360° Property Tours</span>
          </button>
        </div>
      </div>

      {calcMode === 'property-tour' ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-6">
          <TourPricingCalculator
            key={tourKey}
            variant="marketing"
            defaultPresetId={tourPresetId}
            primaryCtaHref="/dashboard/property-tours"
            primaryCtaLabel="Open 360° Property Tours Hub"
          />
        </div>
      ) : (
        <>
          {/* Quick Scenario Presets */}
          <div className="flex flex-wrap items-center gap-2">
            {ACADEMY_UNIFIED_PRESETS.map((preset) => {
              const selected = activePresetId === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyAcademyPreset(preset.id)}
                  className={cn(
                    'rounded-xl border px-3 py-2 text-left transition-all',
                    selected
                      ? 'bg-cyan-500/15 border-cyan-400/70 text-white'
                      : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold">{preset.label}</span>
                    {preset.track === 'vsp' && (
                      <span className="rounded bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                        VSP
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{preset.runtimeLabel}</div>
                </button>
              )
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 7 Columns: Clean Production Controls */}
            <div className="lg:col-span-7 space-y-5 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 sm:p-6">
              {/* Billing Tier (Wholesale Compute Multiplier) */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  1. Plan &amp; Wholesale Compute Multiplier
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {TIER_SELECTOR_OPTIONS.map((opt) => {
                    const active = tierName === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setTierName(opt.id)
                          setActivePresetId(null)
                          if (!opt.byokAllowed) setByokEnabled(false)
                        }}
                        className={cn(
                          'rounded-xl border p-2.5 text-left transition-colors',
                          active
                            ? 'bg-cyan-500/15 border-cyan-400 text-white'
                            : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                        )}
                      >
                        <div className="text-xs font-bold leading-snug">{opt.label}</div>
                        <div className="text-[11px] text-emerald-300/90 mt-0.5">{opt.rateLabel}</div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Pipeline Mode */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  2. Production Pipeline
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PIPELINE_ORDER.map((id) => {
                    const spec = UNIFIED_PIPELINE_SPECS[id]
                    const active = pipeline === id
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setPipeline(id)
                          setActivePresetId(null)
                          if (spec.fullMotionShare === 1) setPacingPreset('cinematic_omni')
                        }}
                        className={cn(
                          'rounded-xl border p-3 text-left transition-colors',
                          active
                            ? 'bg-cyan-500/15 border-cyan-400 text-white'
                            : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                        )}
                      >
                        <div className="text-xs font-bold leading-snug">{spec.label}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                          <Clock className="w-3 h-3 text-cyan-400 shrink-0" />
                          <span>{spec.slaLabel}</span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Runtime, Languages & Pacing */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-slate-800/80">
                <div>
                  <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                    <span className="text-slate-300">Target Runtime</span>
                    <span className="text-cyan-300 tabular-nums">{durationMinutes} min</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={90}
                    value={durationMinutes}
                    onChange={(e) => {
                      setDurationMinutes(Number(e.target.value))
                      setActivePresetId(null)
                    }}
                    className="w-full accent-cyan-400"
                  />
                  <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                    <span>1m Teaser</span>
                    <span>15m Ep</span>
                    <span>50m Doc</span>
                    <span>90m Feature</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                    <span className="text-slate-300">Audio Languages (Original + Dubs)</span>
                    <span className="text-emerald-300 tabular-nums">
                      {languages} {languages === 1 ? 'language' : 'languages'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    value={languages}
                    onChange={(e) => {
                      setLanguages(Number(e.target.value))
                      setActivePresetId(null)
                    }}
                    className="w-full accent-emerald-400"
                  />
                  <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                    <span>1 lang</span>
                    <span>5 langs</span>
                    <span>10 langs</span>
                  </div>
                </div>
              </div>

              {/* Live Studio A-Roll Hybrid Share */}
              <div className="pt-2 border-t border-slate-800/80">
                <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                  <span className="text-slate-300">Live Studio A-Roll Share (Camera / Desktop Studio)</span>
                  <span className="text-emerald-300 tabular-nums">
                    {Math.round(liveStudioShare * 100)}% live ({estimate.liveStudioMinutes} min · 0 cr visual AI)
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={80}
                  step={5}
                  value={Math.round(liveStudioShare * 100)}
                  onChange={(e) => {
                    setLiveStudioShare(Number(e.target.value) / 100)
                    setActivePresetId(null)
                  }}
                  className="w-full accent-emerald-400"
                />
                <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                  <span>0% (All AI)</span>
                  <span>30% Host Intros</span>
                  <span>60% Hybrid Creator</span>
                  <span>80% Talking-Head + B-Roll</span>
                </div>
              </div>

              {/* Pacing + Voice Engine + Retake Buffer */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1.5">
                    Shot Pacing
                  </label>
                  <select
                    value={pacingPreset}
                    onChange={(e) => {
                      setPacingPreset(e.target.value as ShotPacingPresetId)
                      setActivePresetId(null)
                    }}
                    className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                  >
                    {PACING_ORDER.map((id) => (
                      <option key={id} value={id}>
                        {SHOT_PACING_PRESETS[id].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1.5">
                    Voiceover Engine
                  </label>
                  <select
                    value={ttsProvider}
                    onChange={(e) => setTtsProvider(e.target.value as 'gemini' | 'elevenlabs')}
                    className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                  >
                    <option value="gemini">Gemini TTS (~10 cr/min)</option>
                    <option value="elevenlabs">ElevenLabs / Clone (~80 cr/min)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1.5">
                    Retake Buffer ({Math.round((retakeMultiplier - 1) * 100)}%)
                  </label>
                  <select
                    value={retakeMultiplier}
                    onChange={(e) => setRetakeMultiplier(Number(e.target.value))}
                    className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                  >
                    <option value={1.0}>1.0× (Zero retakes)</option>
                    <option value={1.2}>1.2× (Standard 20%)</option>
                    <option value={1.35}>1.35× (Heavy iteration)</option>
                  </select>
                </div>
              </div>

              {/* BYOK & VSP Mode Toggles */}
              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800/80">
                <label
                  className={cn(
                    'inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer transition-colors',
                    !canUseByok
                      ? 'border-slate-800 bg-slate-950/40 text-slate-500 cursor-not-allowed'
                      : effectiveByok
                        ? 'border-amber-400/50 bg-amber-500/10 text-amber-200'
                        : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                  )}
                >
                  <input
                    type="checkbox"
                    disabled={!canUseByok}
                    checked={effectiveByok}
                    onChange={(e) => setByokEnabled(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 accent-amber-400"
                  />
                  <Key className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    Vertex AI BYOK ({Math.round(selectedTierInfo.byokFeePercent * 100)}% fee
                    {!canUseByok ? ' · Pro/Studio only' : ''})
                  </span>
                </label>

                <button
                  type="button"
                  onClick={() => setVspModeOpen((v) => !v)}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors',
                    vspModeOpen
                      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                      : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                  )}
                >
                  <Briefcase className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{vspModeOpen ? 'VSP Client Margin Active' : 'Enable VSP Client Margin'}</span>
                </button>
              </div>
            </div>

            {/* Right 5 Columns: Live Estimate & Optional VSP Profit Card */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-slate-900 via-slate-950 to-cyan-950/30 p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                      Estimated Production Compute
                    </span>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="text-3xl font-extrabold text-white tabular-nums">
                        {estimate.totalCredits.toLocaleString()}
                      </span>
                      <span className="text-xs text-slate-400 font-semibold">credits</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-xl font-extrabold text-emerald-300 tabular-nums">
                      {formatUsd(estimate.totalUsd)}
                    </span>
                    <span className="block text-[11px] text-slate-400">
                      {formatUsd(estimate.totalUsd / Math.max(1, durationMinutes))}/min · {estimate.computeMarkup.toFixed(2)}×
                    </span>
                  </div>
                </div>

                {/* Itemized Breakdown */}
                <div className="space-y-1.5 pt-3 border-t border-slate-800 text-xs">
                  {breakdownRows.map((row) => (
                    <div key={row.label} className="flex items-center justify-between gap-2 text-slate-300">
                      <span className="truncate">{row.label}</span>
                      <span className="font-semibold text-white tabular-nums shrink-0">
                        {row.credits.toLocaleString()} cr
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                      Recommended Plan
                    </span>
                    <span className="text-xs font-bold text-emerald-300 truncate block">
                      {recommendedPlan.name}
                    </span>
                  </div>
                  <Link
                    href={recommendedPlan.href}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors shrink-0"
                  >
                    <Coins className="w-3.5 h-3.5" />
                    <span>View Plans</span>
                  </Link>
                </div>
              </div>

              {/* VSP Client Quote & Profit Margin Panel */}
              {vspModeOpen && (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/15 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-emerald-300 text-xs font-bold uppercase tracking-wider">
                      <TrendingUp className="w-4 h-4" />
                      <span>VSP Client Quote &amp; Margin</span>
                    </div>
                    <Link
                      href="/dashboard/producer"
                      className="text-[11px] font-semibold text-cyan-300 hover:underline"
                    >
                      Open Producer Hub →
                    </Link>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Client Retail Fee (USD)
                      </label>
                      <div className="relative">
                        <DollarSign className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                        <input
                          type="number"
                          min={0}
                          step={25}
                          value={clientRetailUsd}
                          onChange={(e) => setClientRetailUsd(Math.max(0, Number(e.target.value) || 0))}
                          className="w-full rounded-lg bg-slate-950 border border-slate-700 pl-7 pr-2.5 py-1.5 text-xs font-semibold text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Included Revision Rounds
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={8}
                        value={includedRevisions}
                        onChange={(e) =>
                          setIncludedRevisions(Math.min(8, Math.max(0, Number(e.target.value) || 0)))
                        }
                        className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs font-semibold text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-950/80 border border-slate-800 p-3">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                        Hard Credit Ceiling
                      </span>
                      <span className="text-base font-extrabold text-white tabular-nums">
                        {vspMargin.recommendedCreditCeiling.toLocaleString()} cr
                      </span>
                      <span className="block text-[11px] text-slate-400">
                        COGS: {formatUsd(vspMargin.sceneFlowCogsUsd)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                        Est. Gross Profit
                      </span>
                      <span
                        className={cn(
                          'text-base font-extrabold tabular-nums',
                          vspMargin.healthyMargin ? 'text-emerald-300' : 'text-amber-300'
                        )}
                      >
                        {formatUsd(vspMargin.providerGrossProfitUsd)} ({vspMargin.providerGrossMarginPercent}%)
                      </span>
                      {!vspMargin.healthyMargin && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-amber-300 mt-0.5">
                          <ShieldAlert className="w-3 h-3" />
                          Suggested floor: ${vspMargin.suggestedRetailFloorUsd}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Compact Pro Tip */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 flex items-start gap-2.5 text-xs text-slate-400">
                <Sparkles className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <span>
                  Monthly plans include starter credits plus <strong className="text-slate-200">$0.01/cr</strong> 12-month wholesale top-ups and automatic FEFO credit usage.
                </span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
