'use client'

import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslations } from 'next-intl'
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clapperboard,
  Eye,
  Film,
  Globe,
  Keyboard,
  Layers,
  Mic,
  Music,
  Sliders,
  Sparkles,
  Volume2,
} from 'lucide-react'
import {
  SCENE_PRODUCTION_LINE_PHASES,
  SCENE_PRODUCTION_STATIONS,
  type ProductionStation,
  type ProductionStationId,
} from '@/config/landing/sceneProductionLine'
import {
  SceneProductionLineVisual,
  type ProductionVisualMode,
} from '@/components/landing/SceneProductionLineVisuals'
import { cn } from '@/lib/utils'

export const SCENE_PRODUCTION_LINE_SECTION_ID = 'scene-production-line'

const STATION_ICONS: Record<ProductionStationId, typeof Clapperboard> = {
  direction: Clapperboard,
  audio: Volume2,
  narration: Mic,
  music: Music,
  continuity: Layers,
  stills: Camera,
  clips: Film,
  flowdirector: Eye,
  mixer: Sliders,
  streams: Globe,
}

const ACCENT_STYLES: Record<
  ProductionStation['accent'],
  {
    activeBorder: string
    activeBg: string
    iconBg: string
    badgeText: string
  }
> = {
  cyan: {
    activeBorder: 'border-cyan-400/70 shadow-cyan-500/15',
    activeBg: 'bg-cyan-500/12',
    iconBg: 'border-cyan-400/50 bg-cyan-500/15 text-cyan-300',
    badgeText: 'text-cyan-300',
  },
  emerald: {
    activeBorder: 'border-emerald-400/70 shadow-emerald-500/15',
    activeBg: 'bg-emerald-500/12',
    iconBg: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300',
    badgeText: 'text-emerald-300',
  },
  amber: {
    activeBorder: 'border-amber-400/70 shadow-amber-500/15',
    activeBg: 'bg-amber-500/12',
    iconBg: 'border-amber-400/50 bg-amber-500/15 text-amber-300',
    badgeText: 'text-amber-300',
  },
  violet: {
    activeBorder: 'border-violet-400/70 shadow-violet-500/15',
    activeBg: 'bg-violet-500/12',
    iconBg: 'border-violet-400/50 bg-violet-500/15 text-violet-300',
    badgeText: 'text-violet-300',
  },
  sky: {
    activeBorder: 'border-sky-400/70 shadow-sky-500/15',
    activeBg: 'bg-sky-500/12',
    iconBg: 'border-sky-400/50 bg-sky-500/15 text-sky-300',
    badgeText: 'text-sky-300',
  },
  fuchsia: {
    activeBorder: 'border-fuchsia-400/70 shadow-fuchsia-500/15',
    activeBg: 'bg-fuchsia-500/12',
    iconBg: 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-300',
    badgeText: 'text-fuchsia-300',
  },
  indigo: {
    activeBorder: 'border-indigo-400/70 shadow-indigo-500/15',
    activeBg: 'bg-indigo-500/12',
    iconBg: 'border-indigo-400/50 bg-indigo-500/15 text-indigo-300',
    badgeText: 'text-indigo-300',
  },
  teal: {
    activeBorder: 'border-teal-400/70 shadow-teal-500/15',
    activeBg: 'bg-teal-500/12',
    iconBg: 'border-teal-400/50 bg-teal-500/15 text-teal-300',
    badgeText: 'text-teal-300',
  },
  rose: {
    activeBorder: 'border-rose-400/70 shadow-rose-500/15',
    activeBg: 'bg-rose-500/12',
    iconBg: 'border-rose-400/50 bg-rose-500/15 text-rose-300',
    badgeText: 'text-rose-300',
  },
  blue: {
    activeBorder: 'border-blue-400/70 shadow-blue-500/15',
    activeBg: 'bg-blue-500/12',
    iconBg: 'border-blue-400/50 bg-blue-500/15 text-blue-300',
    badgeText: 'text-blue-300',
  },
}

export function SceneProductionLineSection() {
  const t = useTranslations('sceneProductionLine')
  const tr = (key: string, fallback: string) => (t.has(key) ? t(key) : fallback)
  const [activeIndex, setActiveIndex] = useState(0)
  const [mode, setMode] = useState<ProductionVisualMode>('directed')

  const rawStation = SCENE_PRODUCTION_STATIONS[activeIndex] ?? SCENE_PRODUCTION_STATIONS[0]
  const stKey = `stations.${rawStation.id}`
  const localizedBadges = t.has(`${stKey}.badges`)
    ? (t.raw(`${stKey}.badges`) as string[])
    : rawStation.badges
  const activeStation = {
    ...rawStation,
    label: tr(`${stKey}.label`, rawStation.label),
    phaseLabel: tr(`${stKey}.phaseLabel`, rawStation.phaseLabel),
    tagline: tr(`${stKey}.tagline`, rawStation.tagline),
    headline: tr(`${stKey}.headline`, rawStation.headline),
    baselineTitle: tr(`${stKey}.baselineTitle`, rawStation.baselineTitle),
    baselineSummary: tr(`${stKey}.baselineSummary`, rawStation.baselineSummary),
    directorCommand: tr(`${stKey}.directorCommand`, rawStation.directorCommand),
    directedOutcome: tr(`${stKey}.directedOutcome`, rawStation.directedOutcome),
    deliverable: tr(`${stKey}.deliverable`, rawStation.deliverable),
    nextStationLabel: tr(`${stKey}.nextStationLabel`, rawStation.nextStationLabel),
    badges: Array.isArray(localizedBadges) ? localizedBadges : rawStation.badges,
  }
  const accentStyle = ACCENT_STYLES[activeStation.accent]
  const ActiveIcon = STATION_ICONS[activeStation.id]

  const goPrev = () => {
    setActiveIndex((prev) => (prev === 0 ? SCENE_PRODUCTION_STATIONS.length - 1 : prev - 1))
  }

  const goNext = () => {
    setActiveIndex((prev) => (prev === SCENE_PRODUCTION_STATIONS.length - 1 ? 0 : prev + 1))
  }

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <section
      id={SCENE_PRODUCTION_LINE_SECTION_ID}
      aria-label="The 10-Station Scene Production Line"
      className="relative scroll-mt-24 overflow-hidden border-y border-white/10 bg-gradient-to-b from-slate-950 via-[#080F1E] to-slate-950 py-16 sm:py-24"
    >
      {/* Subtle theatrical glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-28 left-1/2 h-80 w-[840px] -translate-x-1/2 rounded-full bg-cyan-500/10 blur-[130px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-24 right-1/4 h-72 w-[520px] rounded-full bg-violet-500/10 blur-[120px]"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="mx-auto max-w-4xl text-center">
          <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-200">
            <Clapperboard className="h-3.5 w-3.5" aria-hidden />
            <span>{tr('badge', 'Inside the Production Stage · 10-Station Scene Production Line')}</span>
          </div>

          <h2 className="mt-4 text-balance text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl">
            {tr('titleLead', 'Start With an Expert Baseline.')}{' '}
            <span className="bg-gradient-to-r from-cyan-300 via-violet-300 to-amber-300 bg-clip-text text-transparent">
              {tr('titleAccent', 'Direct Every Detail in Plain Language.')}
            </span>
          </h2>

          <p className="mx-auto mt-4 max-w-3xl text-sm leading-relaxed text-slate-300 sm:text-base lg:text-lg">
            {tr(
              'subtitle',
              'Never wrestle with a blank prompt box—and never settle for black-box AI output you can’t refine. SceneFlow builds a cinema-grade baseline across all 10 stations, then gives you the director’s mic to speak or type natural instructions over every shot, track, and frame.'
            )}
          </p>

          {/* Interactive 2-Step Cadence Toggle */}
          <div className="mt-6 inline-flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/10 bg-slate-900/90 p-1.5 shadow-lg">
            <button
              type="button"
              onClick={() => setMode('baseline')}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer sm:text-sm',
                mode === 'baseline'
                  ? 'bg-slate-800 text-white shadow ring-1 ring-white/20'
                  : 'text-slate-300 hover:text-white'
              )}
            >
              <Sparkles className="h-3.5 w-3.5 text-cyan-300" aria-hidden />
              <span>{tr('modeBaseline', '1. Expert Baseline')}</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('directed')}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer sm:text-sm',
                mode === 'directed'
                  ? 'bg-gradient-to-r from-cyan-500 to-violet-500 text-slate-950 font-bold shadow-lg shadow-cyan-500/20'
                  : 'text-slate-300 hover:text-white'
              )}
            >
              <Mic className="h-3.5 w-3.5" aria-hidden />
              <span>{tr('modeDirected', '2. Speak or Type to Direct')}</span>
            </button>
          </div>
        </div>

        {/* Phase Legend Strip */}
        <div className="mt-8 hidden items-center justify-center gap-6 text-[11px] font-semibold uppercase tracking-wider text-slate-400 md:flex">
          {SCENE_PRODUCTION_LINE_PHASES.map((phase) => {
            const isPhaseActive = activeStation.phase === phase.id
            return (
              <div
                key={phase.id}
                className={cn(
                  'inline-flex items-center gap-2 rounded-full border px-3 py-1 transition-colors',
                  isPhaseActive
                    ? 'border-cyan-400/40 bg-cyan-500/10 text-cyan-200'
                    : 'border-white/10 bg-slate-900/50 text-slate-400'
                )}
              >
                <span className="font-mono text-[10px] opacity-80">{phase.range}</span>
                <span>{tr(`phases.${phase.id}`, phase.label)}</span>
              </div>
            )
          })}
        </div>

        {/* 10-Station Production Line Rail */}
        <div
          role="tablist"
          aria-label="10-Station Scene Production Line"
          className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5 lg:gap-2.5"
        >
          {SCENE_PRODUCTION_STATIONS.map((station, idx) => {
            const Icon = STATION_ICONS[station.id]
            const isSelected = idx === activeIndex
            const style = ACCENT_STYLES[station.accent]
            const stationLabel = tr(`stations.${station.id}.label`, station.label)
            return (
              <button
                key={station.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`station-panel-${station.id}`}
                onClick={() => setActiveIndex(idx)}
                className={cn(
                  'group relative flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer',
                  isSelected
                    ? cn('shadow-lg', style.activeBorder, style.activeBg)
                    : 'border-white/10 bg-slate-900/65 hover:border-white/25 hover:bg-slate-900'
                )}
              >
                <div
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors',
                    isSelected
                      ? style.iconBg
                      : 'border-slate-700/80 bg-slate-950/80 text-slate-400 group-hover:text-slate-200'
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                </div>
                <div className="min-w-0">
                  <div
                    className={cn(
                      'font-mono text-[10px] font-bold tracking-wider',
                      isSelected ? style.badgeText : 'text-slate-500'
                    )}
                  >
                    {station.step}
                  </div>
                  <div className="truncate text-xs font-bold text-white sm:text-sm">
                    {stationLabel}
                  </div>
                </div>
              </button>
            )
          })}
        </div>

        {/* Active Station Director's Console */}
        <div
          id={`station-panel-${activeStation.id}`}
          role="tabpanel"
          aria-label={`${activeStation.step} ${activeStation.label}`}
          className="mt-6 rounded-3xl border border-white/10 bg-slate-900/75 p-4 shadow-2xl backdrop-blur-sm sm:p-7 lg:p-8"
        >
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
            {/* Left 7 Cols: Interactive Animated Visual Stage */}
            <div className="flex flex-col gap-3 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase',
                      accentStyle.iconBg
                    )}
                  >
                    <ActiveIcon className="h-3.5 w-3.5" aria-hidden />
                    <span>
                      {tr('stationPrefix', 'Station')} {activeStation.step} · {activeStation.label}
                    </span>
                  </span>
                  <span className="hidden text-xs text-slate-400 sm:inline">
                    {activeStation.phaseLabel}
                  </span>
                </div>

                {/* Live State Indicator & Quick Flip */}
                <button
                  type="button"
                  onClick={() => setMode((m) => (m === 'directed' ? 'baseline' : 'directed'))}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition cursor-pointer',
                    mode === 'directed'
                      ? 'border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                      : 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                  )}
                >
                  {mode === 'directed' ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                      <span>{tr('overrideActive', 'Director Override Active · View Baseline')}</span>
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5" aria-hidden />
                      <span>{tr('viewingBaseline', 'Viewing Baseline · Preview Directed')}</span>
                    </>
                  )}
                </button>
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={activeStation.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.25 }}
                  className="flex-1 min-h-[280px] sm:min-h-[330px]"
                >
                  <SceneProductionLineVisual stationId={activeStation.id} mode={mode} />
                </motion.div>
              </AnimatePresence>

              {/* Deliverable Handoff Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/80 px-4 py-2.5 text-xs">
                <div className="min-w-0">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {tr('stationOutput', 'Station Output:')}{' '}
                  </span>
                  <span className="font-semibold text-white">{activeStation.deliverable}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label="Previous station"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-slate-900 text-slate-300 hover:border-white/25 hover:text-white transition cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/25 transition cursor-pointer"
                  >
                    <span>
                      {tr('nextPrefix', 'Next:')} {activeStation.nextStationLabel}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
              </div>
            </div>

            {/* Right 5 Cols: Baseline vs. Speak/Type Direction Narrative */}
            <div className="flex flex-col justify-between gap-4 lg:col-span-5">
              <div>
                <h3 className="text-xl font-bold leading-snug text-white sm:text-2xl">
                  {activeStation.headline}
                </h3>
                <p className="mt-1.5 text-sm text-slate-300">{activeStation.tagline}</p>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {activeStation.badges.map((badge) => (
                    <span
                      key={badge}
                      className="rounded-md border border-white/10 bg-slate-950/80 px-2.5 py-1 text-[11px] font-medium text-slate-200"
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              </div>

              {/* Card 1: Expert Baseline */}
              <button
                type="button"
                onClick={() => setMode('baseline')}
                className={cn(
                  'w-full rounded-2xl border p-4 text-left transition-all cursor-pointer',
                  mode === 'baseline'
                    ? 'border-cyan-400/60 bg-cyan-950/25 shadow-lg shadow-cyan-500/10'
                    : 'border-white/10 bg-slate-950/65 hover:border-white/20'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden />
                    {tr('step1Label', 'Step 1 · Expert Baseline')}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {tr('autoBuilt', 'AUTO-BUILT')}
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-semibold text-white sm:text-sm">
                  {activeStation.baselineTitle}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  {activeStation.baselineSummary}
                </p>
              </button>

              {/* Card 2: Speak or Type Natural-Language Direction */}
              <button
                type="button"
                onClick={() => setMode('directed')}
                className={cn(
                  'w-full rounded-2xl border p-4 text-left transition-all cursor-pointer',
                  mode === 'directed'
                    ? 'border-amber-400/60 bg-gradient-to-br from-amber-950/30 via-slate-950/85 to-violet-950/25 shadow-lg shadow-amber-500/10'
                    : 'border-white/10 bg-slate-950/65 hover:border-white/20'
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    <Mic className="h-3.5 w-3.5" aria-hidden />
                    <Keyboard className="h-3.5 w-3.5" aria-hidden />
                    {tr('step2Label', 'Step 2 · Speak or Type Direction')}
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase',
                      mode === 'directed'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-white/10 text-slate-300'
                    )}
                  >
                    {mode === 'directed'
                      ? tr('appliedLabel', 'Applied ✓')
                      : tr('clickToPreview', 'Click to Preview')}
                  </span>
                </div>

                <blockquote className="mt-2 rounded-xl border border-white/10 bg-slate-950/90 px-3 py-2.5 text-xs italic leading-relaxed text-amber-100 sm:text-sm">
                  “{activeStation.directorCommand}”
                </blockquote>

                <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                  <strong className="text-white">{tr('resultLabel', 'Result:')}</strong>{' '}
                  {activeStation.directedOutcome}
                </p>
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Proof & CTA Strip */}
        <div className="mt-8 flex flex-col items-center justify-between gap-4 rounded-2xl border border-white/10 bg-slate-900/50 px-5 py-4 sm:flex-row">
          <p className="text-center text-xs leading-relaxed text-slate-300 sm:text-left sm:text-sm">
            {tr(
              'bottomNote',
              'Direct a single beat manually by voice or text—or let SceneFlow’s Production Agents execute across the entire scene while you keep final cut.'
            )}
          </p>
          <div className="flex shrink-0 flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => scrollToSection('production-examples')}
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-4 py-2.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/20 transition cursor-pointer sm:text-sm"
            >
              <span>{tr('ctaExamples', 'See Playable Examples')}</span>
              <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('pricing')}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-violet-400 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-950/40 hover:opacity-95 transition cursor-pointer sm:text-sm"
            >
              <span>{tr('ctaStartDirecting', 'Start Directing in Studio')}</span>
              <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
