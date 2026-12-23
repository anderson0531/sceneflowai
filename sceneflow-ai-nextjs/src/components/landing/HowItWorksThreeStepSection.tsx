'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clapperboard,
  Compass,
  Eye,
  Film,
  Layers,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  Zap,
} from 'lucide-react'
import type { ProductionStageId } from '@/config/landing/sceneProductionLine'

export const HOW_IT_WORKS_THREE_STEP_ID = 'how-it-works-steps'

interface HowItWorksThreeStepSectionProps {
  showDeepDive: boolean
  onToggleDeepDive: () => void
  onSelectPipelineStage?: (stageId: ProductionStageId) => void
}

const STEP_META = [
  {
    id: 'step1',
    number: '01',
    icon: Layers,
    accentBorder: 'border-cyan-500/30 hover:border-cyan-400/55',
    accentBg: 'from-cyan-950/35 via-slate-900/90 to-slate-950',
    iconClass: 'border-cyan-400/40 bg-cyan-500/15 text-cyan-300',
    badgeClass: 'text-cyan-300',
    fallbackTitle: 'Blueprint & Continuity Lock',
    fallbackTiming: '~30 min',
    fallbackSummary:
      'Turn a 1-sentence concept or script into a scored 16:9 storyboard with locked Art Style, cast faces, wardrobes, locations, and props before spending render credits.',
    fallbackAutopilot:
      'Auto-generates treatment, script, studio MP3 storyboard score, visual reference vault & shareable player.',
    fallbackControl:
      'Revise any scene, sync Art Style directly to Production, and translate only text-bearing frames at 0 waste.',
  },
  {
    id: 'step2',
    number: '02',
    icon: Clapperboard,
    accentBorder: 'border-violet-500/30 hover:border-violet-400/55',
    accentBg: 'from-violet-950/35 via-slate-900/90 to-slate-950',
    iconClass: 'border-violet-400/40 bg-violet-500/15 text-violet-300',
    badgeClass: 'text-violet-300',
    fallbackTitle: 'Automated Scene Production',
    fallbackTiming: 'Autopilot + Override',
    fallbackSummary:
      'Produce voice-acted dialogue, narration, music, SFX, start/end stills, and fast up-to-15s draft clips automatically—then polish takes in Clip Director and upscale approved hero clips to 4K.',
    fallbackAutopilot:
      'Run the Production Agent to batch-generate audio, keyframes, and fast 360p/720p draft clips (up to 15s) in continuity order.',
    fallbackControl:
      'Direct in-place revisions with Clip Director, chain end-frames seamlessly, and upscale only approved hero takes to 4K.',
  },
  {
    id: 'step3',
    number: '03',
    icon: Eye,
    accentBorder: 'border-emerald-500/30 hover:border-emerald-400/55',
    accentBg: 'from-emerald-950/35 via-slate-900/90 to-slate-950',
    iconClass: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300',
    badgeClass: 'text-emerald-300',
    fallbackTitle: 'Review, Dub & Deliver 4K Masters',
    fallbackTiming: '70+ Languages',
    fallbackSummary:
      'Audit visual continuity with FlowDirector, apply 0-credit Mixer auto-edits with 1-click Undo, mix multi-track sound, dub natively into 70+ languages, and publish or hand off to clients.',
    fallbackAutopilot:
      '1-click FlowDirector visual QA (Social, Creator, or Cinema bar), 0-credit Mixer fixes, native dubbing & 4K export.',
    fallbackControl:
      'Choose free non-destructive Mixer trims with Undo or targeted shot pickups, then share branded client portals.',
  },
] as const

const FIVE_STAGE_VISUAL_META: ReadonlyArray<{
  id: ProductionStageId
  stepNumber: number
  icon: typeof Clapperboard
  fallbackLabel: string
  fallbackTools: readonly string[]
  fallbackSummary: string
  borderClass: string
  iconClass: string
  stepTextClass: string
}> = [
  {
    id: 'prep',
    stepNumber: 1,
    icon: Clapperboard,
    fallbackLabel: 'Prep',
    fallbackTools: ['Direction', 'Continuity'],
    fallbackSummary: 'Plan camera framing & lock cast/set refs',
    borderClass: 'border-cyan-500/30 hover:border-cyan-400/60',
    iconClass: 'border-cyan-400/40 bg-cyan-500/15 text-cyan-300',
    stepTextClass: 'text-cyan-300',
  },
  {
    id: 'sound',
    stepNumber: 2,
    icon: Volume2,
    fallbackLabel: 'Sound',
    fallbackTools: ['Dialogue & SFX', 'Narration', 'Music'],
    fallbackSummary: 'Cast voices, voiceover & bespoke score',
    borderClass: 'border-emerald-500/30 hover:border-emerald-400/60',
    iconClass: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300',
    stepTextClass: 'text-emerald-300',
  },
  {
    id: 'visuals',
    stepNumber: 3,
    icon: Film,
    fallbackLabel: 'Visuals',
    fallbackTools: ['Stills', 'Clips', 'Clip Director', 'Draft → 4K'],
    fallbackSummary: '4K stills, 15s clips, Clip Director & Draft → 4K',
    borderClass: 'border-violet-500/30 hover:border-violet-400/60',
    iconClass: 'border-violet-400/40 bg-violet-500/15 text-violet-300',
    stepTextClass: 'text-violet-300',
  },
  {
    id: 'review',
    stepNumber: 4,
    icon: Eye,
    fallbackLabel: 'Review',
    fallbackTools: ['FlowDirector', '0-Credit Mixer Fixes'],
    fallbackSummary: 'AI visual QA, 0-credit Mixer fixes & 1-click pickups',
    borderClass: 'border-teal-500/30 hover:border-teal-400/60',
    iconClass: 'border-teal-400/40 bg-teal-500/15 text-teal-300',
    stepTextClass: 'text-teal-300',
  },
  {
    id: 'deliver',
    stepNumber: 5,
    icon: Sliders,
    fallbackLabel: 'Deliver',
    fallbackTools: ['Mixer', 'Streams'],
    fallbackSummary: 'Multi-track cut & 70+ language dubs',
    borderClass: 'border-amber-500/30 hover:border-amber-400/60',
    iconClass: 'border-amber-400/40 bg-amber-500/15 text-amber-300',
    stepTextClass: 'text-amber-300',
  },
] as const

export function HowItWorksThreeStepSection({
  showDeepDive,
  onToggleDeepDive,
  onSelectPipelineStage,
}: HowItWorksThreeStepSectionProps) {
  const t = useTranslations('howItWorksSimple')
  const tr = (key: string, fallback: string) => (t.has(key) ? t(key) : fallback)

  const autopilotLabel = tr('autopilotLabel', 'Autopilot')
  const controlLabel = tr('controlLabel', 'Director Control')

  return (
    <section
      id={HOW_IT_WORKS_THREE_STEP_ID}
      data-testid="how-it-works-three-step"
      aria-label="How SceneFlow Works in 3 Steps"
      className="relative scroll-mt-24 md:scroll-mt-28 bg-slate-950 py-10 sm:py-16"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* 3 Clear Visual Steps */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-6">
          {STEP_META.map((step) => {
            const Icon = step.icon
            return (
              <div
                key={step.id}
                className={`flex flex-col justify-between rounded-2xl border bg-gradient-to-br p-5 sm:p-6 transition-colors ${step.accentBorder} ${step.accentBg}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${step.iconClass}`}
                      >
                        <Icon className="h-5 w-5" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <span
                          className={`block text-[10px] font-bold uppercase tracking-[0.16em] ${step.badgeClass}`}
                        >
                          {tr(`${step.id}.stepLabel`, `Step ${step.number}`)}
                        </span>
                        <h3 className="text-base font-bold text-white leading-snug sm:text-lg">
                          {tr(`${step.id}.title`, step.fallbackTitle)}
                        </h3>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-white/10 bg-slate-950/70 px-2.5 py-0.5 text-[10px] font-semibold text-slate-300 whitespace-nowrap">
                      {tr(`${step.id}.timing`, step.fallbackTiming)}
                    </span>
                  </div>

                  <p className="mt-3.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                    {tr(`${step.id}.summary`, step.fallbackSummary)}
                  </p>
                </div>

                <div className="mt-4 space-y-2 border-t border-white/10 pt-3.5 text-xs">
                  <div className="flex items-start gap-2">
                    <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden />
                    <p className="text-slate-300 leading-snug">
                      <strong className="text-white">{autopilotLabel}:</strong>{' '}
                      {tr(`${step.id}.autopilot`, step.fallbackAutopilot)}
                    </p>
                  </div>
                  <div className="flex items-start gap-2">
                    <SlidersHorizontal
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-300"
                      aria-hidden
                    />
                    <p className="text-slate-300 leading-snug">
                      <strong className="text-white">{controlLabel}:</strong>{' '}
                      {tr(`${step.id}.control`, step.fallbackControl)}
                    </p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Always-Visible Illustrated 5-Stage Scene Production Pipeline (1. Prep -> 2. Sound -> 3. Visuals -> 4. Review -> 5. Deliver) */}
        <div
          data-testid="five-stage-pipeline-overview"
          className="mt-6 rounded-2xl border border-violet-500/25 bg-gradient-to-br from-slate-900/90 via-[#0B1120] to-slate-950 p-5 sm:p-6 shadow-xl"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between mb-5">
            <div>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-300">
                <Clapperboard className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>{tr('pipeline5.eyebrow', 'Inside Every Scene · 5-Stage Production Pipeline')}</span>
              </p>
              <h3 className="mt-1 text-lg sm:text-xl font-bold text-white">
                {tr('pipeline5.title', '1. Prep → 2. Sound → 3. Visuals → 4. Review → 5. Deliver')}
              </h3>
            </div>
            <p className="text-xs text-slate-400">
              {tr(
                'pipeline5.subtitle',
                'Autopilot runs all 5 stages end-to-end — click any stage to inspect live controls.'
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {FIVE_STAGE_VISUAL_META.map((stage, idx) => {
              const Icon = stage.icon
              const stageLabel = tr(`pipeline5.stages.${stage.id}.label`, stage.fallbackLabel)
              const stageSummary = tr(`pipeline5.stages.${stage.id}.summary`, stage.fallbackSummary)
              const rawTools = t.has(`pipeline5.stages.${stage.id}.tools`)
                ? (t.raw(`pipeline5.stages.${stage.id}.tools`) as string[])
                : stage.fallbackTools
              const baseTools = Array.isArray(rawTools) ? rawTools : stage.fallbackTools
              const extraStageTools =
                stage.id === 'visuals'
                  ? ['Clip Director', 'Draft → 4K']
                  : stage.id === 'review'
                    ? ['0-Credit Mixer Fixes']
                    : []
              const tools = [
                ...baseTools,
                ...extraStageTools.filter((tool) => !baseTools.includes(tool)),
              ]

              return (
                <div key={stage.id} className="relative flex items-stretch">
                  <button
                    type="button"
                    data-pipeline-stage={stage.id}
                    onClick={() => {
                      if (onSelectPipelineStage) {
                        onSelectPipelineStage(stage.id)
                      } else if (!showDeepDive) {
                        onToggleDeepDive()
                      }
                    }}
                    className={`group flex w-full flex-col justify-between rounded-xl border bg-slate-950/75 p-4 text-left transition-all hover:bg-slate-900/90 cursor-pointer ${stage.borderClass}`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${stage.iconClass}`}
                        >
                          <Icon className="h-4 w-4" aria-hidden />
                        </span>
                        <span
                          className={`font-mono text-[11px] font-bold uppercase tracking-wider ${stage.stepTextClass}`}
                        >
                          0{stage.stepNumber}
                        </span>
                      </div>

                      <h4 className="mt-3 text-sm sm:text-base font-bold text-white">
                        {stage.stepNumber}. {stageLabel}
                      </h4>
                      <p className="mt-1 text-xs leading-snug text-slate-400">{stageSummary}</p>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1 border-t border-white/10 pt-2.5">
                      {tools.map((tool) => (
                        <span
                          key={tool}
                          className="rounded-md border border-white/10 bg-slate-900/90 px-2 py-0.5 text-[10px] font-semibold text-slate-200"
                        >
                          {tool}
                        </span>
                      ))}
                    </div>
                  </button>

                  {idx < FIVE_STAGE_VISUAL_META.length - 1 ? (
                    <span
                      aria-hidden
                      className="pointer-events-none hidden lg:flex absolute -right-2.5 top-1/2 -translate-y-1/2 z-10 h-5 w-5 items-center justify-center rounded-full border border-white/15 bg-slate-950 text-slate-400"
                    >
                      <ChevronRight className="h-3 w-3" />
                    </span>
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>

        {/* Sleek Under-the-Hood Gateway Bar: Routes deep inspection to /walkthrough OR expands inline on demand */}
        <div className="mt-6 flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-white/10 bg-slate-900/75 px-5 py-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-violet-400/35 bg-violet-500/15 text-violet-300">
              <Compass className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold text-white">
                {tr(
                  'deepDiveTitle',
                  'Want to inspect every room, agent, and control under the hood?'
                )}
              </p>
              <p className="text-xs text-slate-400">
                {tr(
                  'deepDiveSubtitle',
                  'Explore the full 7-screen Interactive Studio Atlas or expand the 4-room tour & 5-stage pipeline breakdown right here.'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href="/walkthrough"
              data-testid="explore-studio-atlas-link"
              className="inline-flex min-h-[40px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-400 to-cyan-400 px-4 py-2 text-xs font-bold text-slate-950 shadow-md shadow-violet-500/15 transition-opacity hover:opacity-95"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{tr('openAtlasCta', 'Explore Full Studio Walkthrough')}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            </Link>

            <button
              type="button"
              onClick={onToggleDeepDive}
              aria-expanded={showDeepDive}
              data-testid="toggle-studio-deep-dive"
              className="inline-flex min-h-[40px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-cyan-400/50 hover:text-white cursor-pointer"
            >
              {showDeepDive ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5 text-cyan-300 shrink-0" aria-hidden />
                  <span>{tr('hideBreakdownCta', 'Hide Full Breakdown')}</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5 text-cyan-300 shrink-0" aria-hidden />
                  <span>{tr('expandBreakdownCta', 'Inspect 4-Room Tour & 5-Stage Pipeline')}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
