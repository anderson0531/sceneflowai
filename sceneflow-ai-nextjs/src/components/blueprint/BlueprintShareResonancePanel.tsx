'use client'

import { Radar } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { SharedBlueprintARSnapshot } from '@/lib/blueprint/sanitizeShareAR'
import type { BlueprintSectionAudioEntry } from '@/lib/blueprint/shareTypes'
import { getBlueprintShareFieldCopy } from '@/lib/blueprint/blueprintShareFieldCopy'
import { BlueprintSectionAudioPlayer } from './BlueprintSectionAudioPlayer'
import { BlueprintProseText } from './BlueprintProseText'

function scoreColor(score: number) {
  if (score >= 80) return 'text-emerald-400'
  if (score >= 70) return 'text-blue-400'
  if (score >= 60) return 'text-amber-400'
  return 'text-red-400'
}

type Props = {
  snapshot: SharedBlueprintARSnapshot
  audio?: BlueprintSectionAudioEntry
  translationNarration?: string
  allowTts: boolean
  locale?: string
}

export function BlueprintShareResonancePanel({
  snapshot,
  audio,
  translationNarration,
  allowTts,
  locale = 'en',
}: Props) {
  const labels = getBlueprintShareFieldCopy(locale)
  const analysis = snapshot.analysis
  if (!analysis) {
    return (
      <section
        id="section-resonance"
        className="rounded-xl border border-cyan-500/20 bg-slate-900/50 p-5"
      >
        <h3 className="flex items-center gap-2 text-lg font-semibold text-white">
          <Radar className="h-5 w-5 text-cyan-300" />
          {labels.audienceResonance}
        </h3>
        <p className="mt-2 text-sm text-gray-400">{labels.noResonanceSaved}</p>
      </section>
    )
  }

  return (
    <section
      id="section-resonance"
      className="space-y-4 rounded-xl border border-cyan-500/20 bg-slate-900/50 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-base sm:text-lg font-semibold text-white">
            <Radar className="h-5 w-5 text-cyan-300 shrink-0" />
            <span className="truncate">{labels.audienceResonance}</span>
          </h3>
          <p className="mt-1 text-xs sm:text-sm text-gray-400 leading-relaxed">
            {analysis.isReadyForProduction ? labels.productionReady : labels.needsImprovement} ·{' '}
            {labels.snapshotFromShareTime}
          </p>
        </div>
        <p className={cn('text-2xl sm:text-3xl font-bold shrink-0 tabular-nums', scoreColor(analysis.overallScore))}>
          {analysis.overallScore}
          <span className="ml-1 text-xs sm:text-sm font-medium text-gray-500">/ 100</span>
        </p>
      </div>

      {allowTts && audio?.url ? (
        <BlueprintSectionAudioPlayer
          sectionId="resonance"
          audio={audio}
          label={labels.listenToAudienceResonance}
          locale={locale}
          status="ready"
        />
      ) : null}

      {translationNarration ? (
        <BlueprintProseText text={translationNarration} size="compact" className="text-slate-200" />
      ) : analysis.summary ? (
        <BlueprintProseText text={analysis.summary} size="compact" className="text-slate-200" />
      ) : null}

      {analysis.categories.length > 0 ? (
        <ul className="space-y-2.5">
          {analysis.categories.map((cat) => (
            <li key={cat.name}>
              <div className="mb-1 flex justify-between gap-2 text-xs sm:text-sm">
                <span className="text-gray-300">{cat.name}</span>
                <span className={cn('font-medium tabular-nums shrink-0', scoreColor(cat.score))}>
                  {cat.score}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-gray-800">
                <div
                  className="h-full rounded-full bg-cyan-500/80"
                  style={{ width: `${Math.min(100, Math.max(0, cat.score))}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {analysis.strengths.length > 0 ? (
        <div className="space-y-1.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-emerald-400/85">
            {labels.strengths}
          </h4>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-200 marker:text-emerald-500/70">
            {analysis.strengths.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {analysis.improvements.length > 0 ? (
        <div className="space-y-1.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-amber-400/85">
            {labels.gaps}
          </h4>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-200 marker:text-amber-500/70">
            {analysis.improvements.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
