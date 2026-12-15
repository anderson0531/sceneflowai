'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Compass,
  Eye,
  Layers,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from 'lucide-react'

export const HOW_IT_WORKS_THREE_STEP_ID = 'how-it-works-steps'

interface HowItWorksThreeStepSectionProps {
  showDeepDive: boolean
  onToggleDeepDive: () => void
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
      'Turn a 1-sentence concept or script into a narrated 16:9 storyboard and lock cast faces, wardrobes, locations, and props once before spending render credits.',
    fallbackAutopilot:
      'Auto-generates treatment, script, visual reference vault & a shareable storyboard player.',
    fallbackControl:
      'Revise any scene, assign per-shot wardrobes or location states, and check story strength first.',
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
      'Produce voice-acted dialogue, narration, music, SFX, start/end stills, and video clips automatically across every scene—without prompt slot machines.',
    fallbackAutopilot:
      'Run the Production Agent to batch-generate audio, keyframes, and clips in continuity order.',
    fallbackControl:
      'Open Shot Director on any shot to adjust framing, refine pixels in place, or steer motion.',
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
      'Audit visual continuity with FlowDirector calibrated to your audience bar, mix multi-track sound, dub natively into 70+ languages, and publish or hand off to clients.',
    fallbackAutopilot:
      '1-click FlowDirector visual QA (Social, Creator, or Cinema bar), native dubbing & 4K export.',
    fallbackControl:
      'Dispatch targeted pickups per shot, fine-tune audio stems in Mixer, or share branded client portals.',
  },
] as const

export function HowItWorksThreeStepSection({
  showDeepDive,
  onToggleDeepDive,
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
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${step.iconClass}`}
                      >
                        <Icon className="h-5 w-5" aria-hidden />
                      </span>
                      <div>
                        <span
                          className={`block text-[10px] font-bold uppercase tracking-[0.16em] ${step.badgeClass}`}
                        >
                          {tr(`${step.id}.stepLabel`, `Step ${step.number}`)}
                        </span>
                        <h3 className="text-base font-bold text-white sm:text-lg">
                          {tr(`${step.id}.title`, step.fallbackTitle)}
                        </h3>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-white/10 bg-slate-950/70 px-2.5 py-0.5 text-[10px] font-semibold text-slate-300">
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

        {/* Sleek Under-the-Hood Gateway Bar: Routes deep inspection to /walkthrough OR expands inline on demand */}
        <div className="mt-6 flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-white/10 bg-slate-900/75 px-5 py-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-violet-400/35 bg-violet-500/15 text-violet-300">
              <Compass className="h-4.5 w-4.5" aria-hidden />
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
                  'Explore the full 7-screen Interactive Studio Atlas or expand the 4-room tour & 10-station breakdown right here.'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href="/walkthrough"
              data-testid="explore-studio-atlas-link"
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-500 to-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-md shadow-violet-500/15 transition-opacity hover:opacity-95"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              <span>{tr('openAtlasCta', 'Explore Full Studio Walkthrough')}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>

            <button
              type="button"
              onClick={onToggleDeepDive}
              aria-expanded={showDeepDive}
              data-testid="toggle-studio-deep-dive"
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-cyan-400/50 hover:text-white cursor-pointer"
            >
              {showDeepDive ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5 text-cyan-300" aria-hidden />
                  <span>{tr('hideBreakdownCta', 'Hide Full Breakdown')}</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5 text-cyan-300" aria-hidden />
                  <span>{tr('expandBreakdownCta', 'Inspect Studio Tour & Stations')}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
