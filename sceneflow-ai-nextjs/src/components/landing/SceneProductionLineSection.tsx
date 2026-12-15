'use client'

import { useEffect, useState } from 'react'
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
  getStageForStation,
  SCENE_PIPELINE_STAGES,
  SCENE_PRODUCTION_STATIONS,
  type ProductionStageId,
  type ProductionStation,
  type ProductionStationId,
} from '@/config/landing/sceneProductionLine'
import {
  SceneProductionLineVisual,
  type ProductionVisualMode,
} from '@/components/landing/SceneProductionLineVisuals'
import { cn } from '@/lib/utils'

export const SCENE_PRODUCTION_LINE_SECTION_ID = 'scene-production-line'
export const FOCUS_PIPELINE_STAGE_EVENT = 'sceneflow:focus-pipeline-stage'

const STAGE_ICONS: Record<ProductionStageId, typeof Clapperboard> = {
  prep: Clapperboard,
  sound: Volume2,
  visuals: Film,
  review: Eye,
  deliver: Sliders,
}

const STATION_ICONS: Record<ProductionStationId, typeof Clapperboard> = {
  direction: Clapperboard,
  continuity: Layers,
  audio: Volume2,
  narration: Mic,
  music: Music,
  stills: Camera,
  clips: Film,
  flowdirector: Eye,
  mixer: Sliders,
  streams: Globe,
}

const STAGE_ACCENT_STYLES: Record<
  'cyan' | 'emerald' | 'violet' | 'teal' | 'amber',
  {
    activeBorder: string
    activeBg: string
    iconBg: string
    stepText: string
    pillActive: string
  }
> = {
  cyan: {
    activeBorder: 'border-cyan-400/75 shadow-cyan-500/15',
    activeBg: 'bg-cyan-500/15',
    iconBg: 'border-cyan-400/50 bg-cyan-500/15 text-cyan-300',
    stepText: 'text-cyan-300',
    pillActive: 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100',
  },
  emerald: {
    activeBorder: 'border-emerald-400/75 shadow-emerald-500/15',
    activeBg: 'bg-emerald-500/15',
    iconBg: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300',
    stepText: 'text-emerald-300',
    pillActive: 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100',
  },
  violet: {
    activeBorder: 'border-violet-400/75 shadow-violet-500/15',
    activeBg: 'bg-violet-500/15',
    iconBg: 'border-violet-400/50 bg-violet-500/15 text-violet-300',
    stepText: 'text-violet-300',
    pillActive: 'border-violet-400/60 bg-violet-500/20 text-violet-100',
  },
  teal: {
    activeBorder: 'border-teal-400/75 shadow-teal-500/15',
    activeBg: 'bg-teal-500/15',
    iconBg: 'border-teal-400/50 bg-teal-500/15 text-teal-300',
    stepText: 'text-teal-300',
    pillActive: 'border-teal-400/60 bg-teal-500/20 text-teal-100',
  },
  amber: {
    activeBorder: 'border-amber-400/75 shadow-amber-500/15',
    activeBg: 'bg-amber-500/15',
    iconBg: 'border-amber-400/50 bg-amber-500/15 text-amber-300',
    stepText: 'text-amber-300',
    pillActive: 'border-amber-400/60 bg-amber-500/20 text-amber-100',
  },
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
    activeBg: 'bg-cyan-500/15',
    iconBg: 'border-cyan-400/50 bg-cyan-500/15 text-cyan-300',
    badgeText: 'text-cyan-300',
  },
  emerald: {
    activeBorder: 'border-emerald-400/70 shadow-emerald-500/15',
    activeBg: 'bg-emerald-500/15',
    iconBg: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300',
    badgeText: 'text-emerald-300',
  },
  amber: {
    activeBorder: 'border-amber-400/70 shadow-amber-500/15',
    activeBg: 'bg-amber-500/15',
    iconBg: 'border-amber-400/50 bg-amber-500/15 text-amber-300',
    badgeText: 'text-amber-300',
  },
  violet: {
    activeBorder: 'border-violet-400/70 shadow-violet-500/15',
    activeBg: 'bg-violet-500/15',
    iconBg: 'border-violet-400/50 bg-violet-500/15 text-violet-300',
    badgeText: 'text-violet-300',
  },
  sky: {
    activeBorder: 'border-sky-400/70 shadow-sky-500/15',
    activeBg: 'bg-sky-500/15',
    iconBg: 'border-sky-400/50 bg-sky-500/15 text-sky-300',
    badgeText: 'text-sky-300',
  },
  fuchsia: {
    activeBorder: 'border-fuchsia-400/70 shadow-fuchsia-500/15',
    activeBg: 'bg-fuchsia-500/15',
    iconBg: 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-300',
    badgeText: 'text-fuchsia-300',
  },
  indigo: {
    activeBorder: 'border-indigo-400/70 shadow-indigo-500/15',
    activeBg: 'bg-indigo-500/15',
    iconBg: 'border-indigo-400/50 bg-indigo-500/15 text-indigo-300',
    badgeText: 'text-indigo-300',
  },
  teal: {
    activeBorder: 'border-teal-400/70 shadow-teal-500/15',
    activeBg: 'bg-teal-500/15',
    iconBg: 'border-teal-400/50 bg-teal-500/15 text-teal-300',
    badgeText: 'text-teal-300',
  },
  rose: {
    activeBorder: 'border-rose-400/70 shadow-rose-500/15',
    activeBg: 'bg-rose-500/15',
    iconBg: 'border-rose-400/50 bg-rose-500/15 text-rose-300',
    badgeText: 'text-rose-300',
  },
  blue: {
    activeBorder: 'border-blue-400/70 shadow-blue-500/15',
    activeBg: 'bg-blue-500/15',
    iconBg: 'border-blue-400/50 bg-blue-500/15 text-blue-300',
    badgeText: 'text-blue-300',
  },
}

interface SceneProductionLineSectionProps {
  initialStageId?: ProductionStageId
}

export function SceneProductionLineSection({
  initialStageId,
}: SceneProductionLineSectionProps = {}) {
  const t = useTranslations('sceneProductionLine')
  const tr = (key: string, fallback: string) => (t.has(key) ? t(key) : fallback)

  const initialIdx = (() => {
    if (!initialStageId) return 0
    const stage = SCENE_PIPELINE_STAGES.find((s) => s.id === initialStageId)
    if (!stage) return 0
    const idx = SCENE_PRODUCTION_STATIONS.findIndex((st) => st.id === stage.stationIds[0])
    return idx >= 0 ? idx : 0
  })()

  const [activeIndex, setActiveIndex] = useState(initialIdx)
  const [mode, setMode] = useState<ProductionVisualMode>('directed')

  useEffect(() => {
    if (!initialStageId) return
    const stage = SCENE_PIPELINE_STAGES.find((s) => s.id === initialStageId)
    if (!stage) return
    const idx = SCENE_PRODUCTION_STATIONS.findIndex((st) => st.id === stage.stationIds[0])
    if (idx >= 0) setActiveIndex(idx)
  }, [initialStageId])

  useEffect(() => {
    const onFocusStage = (event: Event) => {
      const stageId = (event as CustomEvent<{ stageId?: ProductionStageId }>).detail?.stageId
      if (!stageId) return
      const stage = SCENE_PIPELINE_STAGES.find((s) => s.id === stageId)
      if (!stage) return
      const idx = SCENE_PRODUCTION_STATIONS.findIndex((st) => st.id === stage.stationIds[0])
      if (idx >= 0) setActiveIndex(idx)
    }
    window.addEventListener(FOCUS_PIPELINE_STAGE_EVENT, onFocusStage)
    return () => window.removeEventListener(FOCUS_PIPELINE_STAGE_EVENT, onFocusStage)
  }, [])

  const rawStation = SCENE_PRODUCTION_STATIONS[activeIndex] ?? SCENE_PRODUCTION_STATIONS[0]
  const activeStage = getStageForStation(rawStation.id)
  const activeStageStations = activeStage.stationIds
    .map((id) => SCENE_PRODUCTION_STATIONS.find((s) => s.id === id))
    .filter((s): s is ProductionStation => Boolean(s))
  const activeStageStyle = STAGE_ACCENT_STYLES[activeStage.accent]

  const stKey = `stations.${rawStation.id}`
  const localizedBadges = t.has(`${stKey}.badges`)
    ? (t.raw(`${stKey}.badges`) as string[])
    : rawStation.badges
  const activeStageLabel = tr(`phases.${activeStage.id}`, activeStage.label)
  const activeStation = {
    ...rawStation,
    label: tr(`${stKey}.label`, rawStation.label),
    phaseLabel: `${activeStage.stepNumber}. ${activeStageLabel}`,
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

  const selectStage = (stageId: ProductionStageId) => {
    const stage = SCENE_PIPELINE_STAGES.find((s) => s.id === stageId)
    if (!stage) return
    const idx = SCENE_PRODUCTION_STATIONS.findIndex((st) => st.id === stage.stationIds[0])
    if (idx >= 0) setActiveIndex(idx)
  }

  const selectStation = (stationId: ProductionStationId) => {
    const idx = SCENE_PRODUCTION_STATIONS.findIndex((st) => st.id === stationId)
    if (idx >= 0) setActiveIndex(idx)
  }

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
      aria-label="The 5-Stage Scene Production Pipeline"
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
            <Clapperboard className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>{tr('badge', 'Inside the Production Stage · 5-Stage Scene Pipeline')}</span>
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
              'Never wrestle with a blank prompt box—and never settle for black-box AI output you can’t refine. SceneFlow builds a cinema-grade baseline across all 5 production stages (Prep, Sound, Visuals, Review, Deliver), then gives you the director’s mic to speak or type natural instructions over every shot, track, and frame.'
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
              <Sparkles className="h-3.5 w-3.5 text-cyan-300 shrink-0" aria-hidden />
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
              <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{tr('modeDirected', '2. Speak or Type to Direct')}</span>
            </button>
          </div>
        </div>

        {/* 5-Stage Macro Pipeline Rail (matches in-app Prep -> Sound -> Visuals -> Review -> Deliver) */}
        <div
          role="tablist"
          aria-label="5-Stage Scene Production Pipeline"
          data-testid="five-stage-pipeline-rail"
          className="mt-8 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5"
        >
          {SCENE_PIPELINE_STAGES.map((stage, stageIdx) => {
            const Icon = STAGE_ICONS[stage.id]
            const isSelected = stage.id === activeStage.id
            const style = STAGE_ACCENT_STYLES[stage.accent]
            const stageLabel = tr(`phases.${stage.id}`, stage.label)
            const subLabels = stage.stationIds
              .map((stId) => {
                const st = SCENE_PRODUCTION_STATIONS.find((s) => s.id === stId)
                return st ? tr(`stations.${st.id}.label`, st.label) : ''
              })
              .filter(Boolean)

            return (
              <button
                key={stage.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`station-panel-${activeStation.id}`}
                data-stage-id={stage.id}
                onClick={() => selectStage(stage.id)}
                className={cn(
                  'group relative flex flex-col justify-between gap-2 rounded-2xl border p-3.5 text-left transition-all cursor-pointer',
                  stageIdx === 4 && 'col-span-2 sm:col-span-1',
                  isSelected
                    ? cn('shadow-lg', style.activeBorder, style.activeBg)
                    : 'border-white/10 bg-slate-900/70 hover:border-white/25 hover:bg-slate-900'
                )}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={cn(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors',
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
                        'font-mono text-[10px] font-bold uppercase tracking-wider',
                        isSelected ? style.stepText : 'text-slate-400'
                      )}
                    >
                      {tr('stagePrefix', 'Stage')} {stage.stepNumber}
                    </div>
                    <div className="text-sm font-bold text-white leading-tight">
                      {stage.stepNumber}. {stageLabel}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1 pt-0.5">
                  {subLabels.map((lbl) => (
                    <span
                      key={lbl}
                      className={cn(
                        'rounded-md border px-1.5 py-0.5 text-[10px] font-medium leading-tight',
                        isSelected
                          ? 'border-white/20 bg-slate-950/75 text-slate-100'
                          : 'border-white/10 bg-slate-950/60 text-slate-400'
                      )}
                    >
                      {lbl}
                    </span>
                  ))}
                </div>
              </button>
            )
          })}
        </div>

        {/* Active Stage Director's Console */}
        <div
          id={`station-panel-${activeStation.id}`}
          role="tabpanel"
          aria-label={`${activeStation.phaseLabel} · ${activeStation.label}`}
          className="mt-5 rounded-3xl border border-white/10 bg-slate-900/75 p-4 shadow-2xl backdrop-blur-sm sm:p-7 lg:p-8"
        >
          {/* Contextual Sub-Tool Switcher inside the Active Stage (mirrors in-app Production Stage sub-bar) */}
          {activeStageStations.length > 1 && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {activeStation.phaseLabel} · {tr('stageToolsLabel', 'Tools')}:
                </span>
                {activeStageStations.map((st) => {
                  const ToolIcon = STATION_ICONS[st.id]
                  const isToolActive = st.id === activeStation.id
                  const toolLabel = tr(`stations.${st.id}.label`, st.label)
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => selectStation(st.id)}
                      aria-pressed={isToolActive}
                      data-station-id={st.id}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                        isToolActive
                          ? activeStageStyle.pillActive
                          : 'border-white/10 bg-slate-950/70 text-slate-300 hover:border-white/25 hover:text-white'
                      )}
                    >
                      <ToolIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      <span>{toolLabel}</span>
                    </button>
                  )
                })}
              </div>
              <span className="text-xs text-slate-400">
                {tr(`stageSummaries.${activeStage.id}`, activeStage.summary)}
              </span>
            </div>
          )}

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
                    <ActiveIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>
                      {activeStation.phaseLabel} · {activeStation.label}
                    </span>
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
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      <span>{tr('overrideActive', 'Director Override Active · View Baseline')}</span>
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden />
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
                    {tr('stationOutput', 'Stage Output:')}{' '}
                  </span>
                  <span className="font-semibold text-white">{activeStation.deliverable}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label="Previous step"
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
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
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
                    <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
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
                    <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <Keyboard className="h-3.5 w-3.5 shrink-0" aria-hidden />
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
              'Direct a single shot manually by voice or text—or let SceneFlow’s Production Agents execute across all 5 stages while you keep final cut.'
            )}
          </p>
          <div className="flex shrink-0 flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => scrollToSection('production-examples')}
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-4 py-2.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/20 transition cursor-pointer sm:text-sm"
            >
              <span>{tr('ctaExamples', 'See Playable Examples')}</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('pricing')}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-violet-400 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-950/40 hover:opacity-95 transition cursor-pointer sm:text-sm"
            >
              <span>{tr('ctaStartDirecting', 'Start Directing in Studio')}</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
