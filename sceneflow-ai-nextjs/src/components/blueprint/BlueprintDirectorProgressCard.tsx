'use client'

import React, { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Clock,
  Layers,
  Loader2,
  Minimize2,
  Sparkles,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import type { BackgroundJobStatus } from '@/hooks/useBackgroundJob'
import type {
  AgentRunItem,
  AgentRunItemStatus,
  AgentRunPhase,
  AgentRunTone,
} from '@/components/vision/AgentRunDock'
import {
  CANONICAL_SECTION_ORDER,
  SECTION_DISPLAY_LABELS,
  computeGuidedReviseProgressPct,
  describeGuidedReviseActivity,
  formatGuidedReviseTiming,
  orderBlueprintSections,
  type GuidedReviseProgressTelemetry,
} from '@/lib/treatment/guidedReviseProgress'

export interface BlueprintDirectorViewModel {
  title: string
  subtitle: string
  tone: AgentRunTone
  phases: AgentRunPhase[]
  items: AgentRunItem[]
  progressPct: number
  elapsedLabel: string
  etaLabel: string
  throughputLabel: string | null
  notice: string | null
  sectionsDone: number
  sectionsTotal: number
}

/**
 * Pure presenter shared by the in-dialog progress overlay and the floating
 * AgentRunDock toast so both surfaces always report identical, honest metrics.
 */
export function buildBlueprintDirectorViewModel(input: {
  telemetry: GuidedReviseProgressTelemetry | null
  reportedProgress?: number
  status?: BackgroundJobStatus | 'starting' | 'ready' | null
  createdAt?: string | null
  changedFieldCount?: number
  nowMs?: number
}): BlueprintDirectorViewModel {
  const {
    telemetry,
    reportedProgress = 0,
    status = 'processing',
    createdAt = null,
    changedFieldCount,
    nowMs = Date.now(),
  } = input

  const stage =
    status === 'ready' || status === 'completed'
      ? 'completed'
      : status === 'failed' || status === 'cancelled'
        ? 'failed'
        : telemetry?.stage ?? (status === 'queued' || status === 'starting' ? 'queued' : 'reasoning')

  const planned = orderBlueprintSections(
    telemetry?.plannedSections?.length ? telemetry.plannedSections : CANONICAL_SECTION_ORDER
  )
  const completedSet = new Set(telemetry?.completedSections ?? [])

  const effectiveTelemetry: GuidedReviseProgressTelemetry | null = telemetry
    ? {
        ...telemetry,
        stage,
        plannedSections: planned,
        ...(typeof changedFieldCount === 'number' ? { changedFieldCount } : {}),
      }
    : null

  const progressPct =
    stage === 'completed'
      ? 100
      : effectiveTelemetry
        ? computeGuidedReviseProgressPct(effectiveTelemetry, reportedProgress, nowMs)
        : Math.max(3, Math.min(95, reportedProgress || 3))

  const timing = formatGuidedReviseTiming(effectiveTelemetry, createdAt, nowMs)

  const subtitle = effectiveTelemetry
    ? describeGuidedReviseActivity(effectiveTelemetry)
    : stage === 'completed'
      ? typeof changedFieldCount === 'number' && changedFieldCount > 0
        ? `Balanced revision ready — ${changedFieldCount} field${changedFieldCount === 1 ? '' : 's'} updated`
        : 'Balanced revision ready to review'
      : stage === 'queued'
        ? 'Queued — starting Blueprint Director…'
        : 'Analyzing blueprint & preparing cross-section revision…'

  const planStatus: AgentRunItemStatus =
    stage === 'queued'
      ? 'pending'
      : stage === 'planning'
        ? 'running'
        : 'done'

  const draftStatus: AgentRunItemStatus =
    stage === 'queued' || stage === 'planning'
      ? 'pending'
      : stage === 'reasoning' || stage === 'drafting' || stage === 'fallback_section'
        ? 'running'
        : stage === 'finalizing' || stage === 'completed'
          ? 'done'
          : 'error'

  const finalizeStatus: AgentRunItemStatus =
    stage === 'finalizing'
      ? 'running'
      : stage === 'completed'
        ? 'done'
        : 'pending'

  const phases: AgentRunPhase[] = [
    { key: 'plan', label: 'Plan', status: planStatus },
    {
      key: 'draft',
      label: stage === 'reasoning' ? 'Analyze' : 'Balance & Draft',
      status: draftStatus,
    },
    { key: 'finalize', label: 'Reconcile', status: finalizeStatus },
  ]

  let sectionsDone = 0
  const items: AgentRunItem[] = planned.map((sec) => {
    let itemStatus: AgentRunItemStatus = 'pending'
    if (stage === 'completed' || stage === 'finalizing' || completedSet.has(sec)) {
      itemStatus = 'done'
      sectionsDone += 1
    } else if (
      telemetry?.activeSection === sec &&
      (stage === 'drafting' || stage === 'fallback_section')
    ) {
      itemStatus = 'running'
    }

    let label = SECTION_DISPLAY_LABELS[sec] || sec
    if (sec === 'beats') {
      const drafted = telemetry?.beatsDrafted ?? 0
      const target = telemetry?.targetBeats ?? 0
      if (itemStatus === 'running' && drafted > 0) {
        label = target > 0 ? `${label} (${drafted}/${target})` : `${label} (${drafted})`
      } else if (itemStatus === 'done' && drafted > 0) {
        label = `${label} (${drafted})`
      }
    }

    return {
      key: sec,
      label,
      status: itemStatus,
    }
  })

  let notice: string | null = null
  if (telemetry?.failoverActive && stage !== 'completed') {
    notice = 'Failover lane active — continuing on faster model'
  } else if (telemetry?.fallbackMode && stage === 'fallback_section') {
    notice = 'Large blueprint — finishing section by section for completeness'
  }

  const tone: AgentRunTone =
    stage === 'completed'
      ? 'success'
      : stage === 'failed'
        ? 'error'
        : telemetry?.failoverActive
          ? 'warning'
          : 'running'

  const title =
    stage === 'completed'
      ? 'Blueprint Director — Ready to Review'
      : stage === 'failed'
        ? 'Blueprint Director — Stopped'
        : 'Blueprint Director'

  return {
    title,
    subtitle,
    tone,
    phases,
    items,
    progressPct,
    elapsedLabel: timing.elapsedLabel,
    etaLabel: timing.etaLabel,
    throughputLabel: timing.throughputLabel,
    notice,
    sectionsDone,
    sectionsTotal: planned.length,
  }
}

export interface BlueprintDirectorProgressCardProps {
  telemetry: GuidedReviseProgressTelemetry | null
  reportedProgress?: number
  status?: BackgroundJobStatus | 'starting' | null
  createdAt?: string | null
  onMinimize?: () => void
  onCancel?: () => void
  cancelling?: boolean
}

export function BlueprintDirectorProgressCard({
  telemetry,
  reportedProgress = 0,
  status = 'processing',
  createdAt = null,
  onMinimize,
  onCancel,
  cancelling = false,
}: BlueprintDirectorProgressCardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => window.clearInterval(id)
  }, [])

  const vm = useMemo(
    () =>
      buildBlueprintDirectorViewModel({
        telemetry,
        reportedProgress,
        status,
        createdAt,
        nowMs,
      }),
    [telemetry, reportedProgress, status, createdAt, nowMs]
  )

  return (
    <div
      data-testid="blueprint-director-progress-card"
      className="bg-slate-900 border border-slate-700/80 rounded-xl p-5 shadow-2xl w-full max-w-md space-y-4 text-left"
    >
      {/* Header */}
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center shrink-0 mt-0.5">
          <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="!text-sm !font-bold !mb-0 text-white tracking-tight">
              Balancing full blueprint
            </h3>
            <span className="text-xs font-semibold tabular-nums text-cyan-300">
              {vm.progressPct}%
            </span>
          </div>
          <p className="!mb-0 text-xs text-slate-300 leading-snug">{vm.subtitle}</p>
        </div>
      </div>

      {/* Honest timing & throughput bar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-3 h-3 text-slate-500" />
            <span>{vm.elapsedLabel}</span>
            {vm.throughputLabel ? (
              <>
                <span className="text-slate-600">·</span>
                <span className="text-cyan-300/90">{vm.throughputLabel}</span>
              </>
            ) : null}
          </span>
          <span className="text-slate-300 font-medium">{vm.etaLabel}</span>
        </div>

        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800"
          role="progressbar"
          aria-valuenow={vm.progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-500 via-sky-400 to-violet-500 transition-[width] duration-500"
            style={{ width: `${Math.min(100, Math.max(2, vm.progressPct))}%` }}
          />
        </div>
      </div>

      {/* 3-phase stepper */}
      <div className="flex flex-wrap items-center gap-1.5">
        {vm.phases.map((phase) => (
          <span
            key={phase.key}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium',
              phase.status === 'running' &&
                'border-cyan-500/40 bg-cyan-500/15 text-cyan-200',
              phase.status === 'done' &&
                'border-emerald-500/40 bg-emerald-500/15 text-emerald-200',
              phase.status === 'error' &&
                'border-rose-500/40 bg-rose-500/15 text-rose-200',
              phase.status === 'pending' &&
                'border-slate-700/80 bg-slate-800/50 text-slate-400'
            )}
          >
            {phase.status === 'running' && <Loader2 className="w-3 h-3 animate-spin" />}
            {phase.status === 'done' && <Check className="w-3 h-3" />}
            {phase.status === 'error' && <X className="w-3 h-3" />}
            {phase.label}
          </span>
        ))}
      </div>

      {/* Live section checklist */}
      <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
            <Layers className="w-3 h-3 text-slate-400" />
            Blueprint sections
          </span>
          <span className="tabular-nums text-slate-400">
            {vm.sectionsDone}/{vm.sectionsTotal} drafted
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {vm.items.map((item) => (
            <div
              key={item.key}
              className={cn(
                'flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors',
                item.status === 'running' &&
                  'border-amber-400/50 bg-amber-500/10 text-amber-100',
                item.status === 'done' &&
                  'border-emerald-500/40 bg-emerald-500/10 text-emerald-100',
                item.status === 'pending' &&
                  'border-slate-800 bg-slate-900/60 text-slate-400'
              )}
            >
              <span className="shrink-0">
                {item.status === 'running' ? (
                  <Loader2 className="w-3 h-3 animate-spin text-amber-300" />
                ) : item.status === 'done' ? (
                  <Check className="w-3 h-3 text-emerald-300" />
                ) : (
                  <span className="inline-block w-2.5 h-2.5 rounded-full border border-slate-600" />
                )}
              </span>
              <span className="truncate">{item.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Failover or fallback note when active */}
      {vm.notice ? (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{vm.notice}</span>
        </div>
      ) : null}

      {/* Actions */}
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
        {onMinimize ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onMinimize}
            className="text-xs border-slate-700 bg-slate-800/60 text-slate-200 hover:bg-slate-800"
          >
            <Minimize2 className="w-3.5 h-3.5 mr-1.5" />
            Keep working in background
          </Button>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
            <Sparkles className="w-3 h-3 text-cyan-400" />
            Live telemetry
          </span>
        )}
        {onCancel ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={cancelling}
            onClick={onCancel}
            className="text-xs text-slate-400 hover:text-rose-300 hover:bg-rose-950/30"
          >
            {cancelling ? 'Cancelling…' : 'Cancel'}
          </Button>
        ) : null}
      </div>
    </div>
  )
}

export default BlueprintDirectorProgressCard
