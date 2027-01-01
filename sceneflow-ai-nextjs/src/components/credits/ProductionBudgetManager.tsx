'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  Calculator,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Film,
  Image as ImageIcon,
  Key,
  Lightbulb,
  Pin,
  RotateCcw,
  Shield,
  ShieldOff,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
  Video,
  Zap,
} from 'lucide-react'
import { byokMediaCredits } from '@/lib/credits/creditCosts'
import { useLiveRateCard } from '@/hooks/useLiveRateCard'
import {
  actualPlanningTargets,
  applyMethodDefaults,
  buildProductionBudgetParams,
  buildSceneSchedule,
  DEFAULT_PRODUCTION_METHOD,
  DEFAULT_FRAME_ITERATIONS,
  DEFAULT_SCHEDULE_WEEKDAYS,
  DEFAULT_VIDEO_ITERATIONS,
  estimateProductionBudget,
  formatPlanDate,
  getFrameUnitCost,
  getVideoUnitCost,
  parseCreditsBudgetParamsV2,
  TOPAZ_CREDITS_PER_MINUTE,
  topazMinutes,
  PRODUCTION_METHODS,
  productionScheduleStatus,
  readProjectBudgetScope,
  rollupProductionBudget,
  type BudgetSceneLine,
  type FrameQuality,
  type ProductionMethodId,
  type SceneScheduleEntry,
  type VideoQuality,
} from '@/lib/credits/productionBudgetManager'
import {
  buildRecalibratedSceneSubBudgets,
  buildSurplusSweepPatch,
  computeBudgetCalibration,
  flattenRollupScenes,
} from '@/lib/credits/budgetCalibration'
import {
  generateSmartBudgetRecommendations,
  type SmartBudgetRecommendation,
} from '@/lib/credits/budgetOptimizer'
import type { SceneSubBudgetOverride } from '@/lib/credits/sceneBudgetTypes'
import { getProjectCreditsBudget } from '@/lib/credits/projectBudgetShared'

export interface ProductionBudgetManagerProps {
  projectId?: string
  projectTitle?: string
  script?: unknown
  metadata?: Record<string, unknown> | null
  /** Live Production Studio scene map (preferred for frames/videos actuals). */
  sceneProductionData?: Record<string, unknown> | null
  currentBalance?: number
  initialByokExcludeMedia?: boolean
  hasByokKeys?: boolean
  /** Optional initial budget sub-tab when opened from sidebar or active scene pill. */
  initialSection?: 'plan' | 'rollup' | 'breakdown' | 'savings'
  /** Optional active scene ID to highlight in Scene Sub-Budgets view. */
  activeSceneId?: string | null
  onSetBudget?: (
    credits: number,
    budgetParams?: Record<string, unknown>
  ) => void | Promise<void>
}

const WEEKDAY_LABELS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

function todayIso(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

function shiftMonth(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split('-').map(Number)
  const date = new Date(Date.UTC(year, (month || 1) - 1 + delta, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function monthCells(monthKey: string): Array<string | null> {
  const [year, month] = monthKey.split('-').map(Number)
  const first = new Date(Date.UTC(year, (month || 1) - 1, 1))
  const days = new Date(Date.UTC(year, month || 1, 0)).getUTCDate()
  const cells: Array<string | null> = Array.from({ length: first.getUTCDay() }, () => null)
  for (let day = 1; day <= days; day += 1) {
    cells.push(
      `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    )
  }
  return cells
}

type PrimaryTab = 'budget' | 'schedule'
type BudgetSection = 'plan' | 'rollup' | 'breakdown' | 'savings'
type ScheduleSection = 'plan' | 'calendar' | 'status'

function ByokKeyField({
  endpoint,
  label,
  steps,
  linkHref,
  linkLabel,
  placeholder,
  saveLabel,
  savingLabel,
  storedHint,
  errorLabel,
  onSaved,
}: {
  endpoint: string
  label: string
  steps: string
  linkHref: string
  linkLabel: string
  placeholder: string
  saveLabel: string
  savingLabel: string
  storedHint: (hint: string) => string
  errorLabel: string
  onSaved: () => void
}) {
  const [value, setValue] = useState('')
  const [hint, setHint] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false
    void fetch(endpoint)
      .then(async (response) => {
        if (!response.ok) return null
        return response.json()
      })
      .then((body) => {
        if (cancelled || !body?.configured || typeof body.keyHint !== 'string') return
        setHint(body.keyHint)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [endpoint])

  const save = async () => {
    setSaving(true)
    setError(false)
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: value }),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(true)
        return
      }
      setValue('')
      if (typeof body.keyHint === 'string') setHint(body.keyHint)
      onSaved()
    } catch {
      setError(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-slate-700/50 bg-slate-800/50 p-4">
      <label className="text-sm font-medium text-white">{label}</label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="password"
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={placeholder}
          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
        />
        <button
          type="button"
          disabled={saving || !value.trim()}
          onClick={() => void save()}
          className="shrink-0 rounded-lg bg-cyan-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          {saving ? savingLabel : saveLabel}
        </button>
      </div>
      {hint ? <p className="text-xs text-gray-400">{storedHint(hint)}</p> : null}
      <p className="text-xs text-gray-400">
        {steps}{' '}
        <a
          href={linkHref}
          target="_blank"
          rel="noopener noreferrer"
          className="text-cyan-300 hover:underline"
        >
          {linkLabel}
        </a>
      </p>
      {error ? <p className="text-xs text-red-400">{errorLabel}</p> : null}
    </div>
  )
}

function TabRow({
  tabs,
  active,
  onSelect,
}: {
  tabs: Array<{ id: string; label: string; badge?: string | number; badgeTone?: 'cyan' | 'amber' | 'rose' }>
  active: string
  onSelect: (id: string) => void
}) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto">
      {tabs.map((tab) => {
        const selected = tab.id === active
        const badgeClasses =
          tab.badgeTone === 'rose'
            ? 'bg-rose-500/25 text-rose-200'
            : tab.badgeTone === 'amber'
              ? 'bg-amber-500/25 text-amber-200'
              : 'bg-cyan-500/25 text-cyan-200'
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onSelect(tab.id)}
            className={`shrink-0 flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium ${
              selected ? 'bg-cyan-500/20 text-white' : 'text-gray-400 hover:text-white'
            }`}
          >
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge !== null && tab.badge !== '' && (
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${badgeClasses}`}>
                {tab.badge}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

const METHOD_ORDER: ProductionMethodId[] = [
  'animatic_first',
  'draft_production',
  'final_delivery',
  'express_sprint',
]

function formatCredits(n: number): string {
  return Math.round(n).toLocaleString()
}

function formatApproxUsd(credits: number): string {
  const dollars = Math.abs(credits) * 0.01
  const sign = credits < 0 ? '-' : ''
  return `~${sign}$${dollars.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function sceneOverrideModeValue(override?: SceneSubBudgetOverride): string {
  if (!override) return 'global'
  if (override.deliveryModeOverride === 'still_ken_burns' || override.videoQualityOverride === 'none') {
    return 'still_ken_burns'
  }
  if (override.videoQualityOverride === 'draft') return 'draft'
  if (override.videoQualityOverride === 'final') return 'final'
  return 'global'
}

function driverBadgeLabel(driver: BudgetSceneLine['overrunDriver']): string | null {
  switch (driver) {
    case 'unplanned_retakes':
      return 'Retakes'
    case 'resolution_upgrade':
      return 'Resolution'
    case 'scope_growth':
      return 'Scope'
    default:
      return null
  }
}

function MethodIcon({ id }: { id: ProductionMethodId }) {
  switch (id) {
    case 'animatic_first':
      return <Clapperboard className="w-4 h-4" />
    case 'draft_production':
      return <Film className="w-4 h-4" />
    case 'final_delivery':
      return <Sparkles className="w-4 h-4" />
    case 'express_sprint':
      return <Zap className="w-4 h-4" />
    default:
      return <Calculator className="w-4 h-4" />
  }
}

export function ProductionBudgetManager({
  projectId,
  projectTitle,
  script,
  metadata,
  sceneProductionData,
  currentBalance = 0,
  initialByokExcludeMedia = false,
  hasByokKeys = false,
  initialSection,
  activeSceneId = null,
  onSetBudget,
}: ProductionBudgetManagerProps) {
  const t = useTranslations('production.budgetManager')
  const { rateCard, isLive } = useLiveRateCard()

  const scope = useMemo(
    () =>
      readProjectBudgetScope({
        script,
        metadata: metadata ?? null,
        productionScenes: sceneProductionData ?? null,
      }),
    [script, metadata, sceneProductionData]
  )

  const saved = useMemo(
    () => parseCreditsBudgetParamsV2(metadata?.creditsBudgetParams),
    [metadata?.creditsBudgetParams]
  )

  const creditsBudget = useMemo(
    () => getProjectCreditsBudget(metadata ?? null),
    [metadata]
  )

  const [method, setMethod] = useState<ProductionMethodId>(
    saved?.method ?? DEFAULT_PRODUCTION_METHOD
  )
  const [frameQuality, setFrameQuality] = useState<FrameQuality>(
    saved?.frameQuality ?? PRODUCTION_METHODS.animatic_first.frameQuality
  )
  const [videoQuality, setVideoQuality] = useState<VideoQuality>(
    saved?.videoQuality ?? PRODUCTION_METHODS.animatic_first.videoQuality
  )
  const [frameIterations, setFrameIterations] = useState(
    saved?.frameIterations ?? DEFAULT_FRAME_ITERATIONS
  )
  const [videoIterations, setVideoIterations] = useState(
    saved?.videoIterations ?? 0
  )
  const [topazEnabled, setTopazEnabled] = useState(
    saved?.topazEnabled ?? false
  )
  const [intelligenceEnabled, setIntelligenceEnabled] = useState(
    saved?.intelligenceEnabled ?? true
  )
  const [byokExcludeMedia, setByokExcludeMedia] = useState(
    Boolean(saved?.byokExcludeMedia ?? initialByokExcludeMedia)
  )
  const [isSaving, setIsSaving] = useState(false)
  const [startDate, setStartDate] = useState(saved?.schedule?.startDate ?? todayIso())
  const [weekdays, setWeekdays] = useState<boolean[]>(
    saved?.schedule?.weekdays ?? [...DEFAULT_SCHEDULE_WEEKDAYS]
  )
  const [scenesPerDay, setScenesPerDay] = useState(saved?.schedule?.scenesPerDay ?? 2)
  const [scheduleEntries, setScheduleEntries] = useState<SceneScheduleEntry[]>(
    saved?.schedule?.entries ?? []
  )
  const [calendarMonth, setCalendarMonth] = useState(
    (saved?.schedule?.startDate ?? todayIso()).slice(0, 7)
  )
  const [openScenes, setOpenScenes] = useState<Record<string, boolean>>(() =>
    activeSceneId ? { [activeSceneId]: true } : {}
  )
  const [sceneSubBudgets, setSceneSubBudgets] = useState<Record<string, SceneSubBudgetOverride>>(
    () => ({ ...(saved?.sceneSubBudgets ?? scope.sceneSubBudgets) })
  )
  const [contingencyCredits, setContingencyCredits] = useState<number>(
    () => saved?.contingencyCredits ?? 0
  )
  const [appliedRecIds, setAppliedRecIds] = useState<Record<string, boolean>>({})
  const [calibrationBannerNotice, setCalibrationBannerNotice] = useState<string | null>(null)
  const [primaryTab, setPrimaryTab] = useState<PrimaryTab>('budget')
  const [budgetSection, setBudgetSection] = useState<BudgetSection>(() => {
    if (initialSection) return initialSection
    if (scope.creditsUsed > 0 || scope.framesDone > 0 || scope.videosDone > 0) {
      return 'rollup'
    }
    return 'plan'
  })
  const [scheduleSection, setScheduleSection] = useState<ScheduleSection>('plan')

  useEffect(() => {
    if (initialSection) {
      setPrimaryTab('budget')
      setBudgetSection(initialSection)
    }
  }, [initialSection])

  useEffect(() => {
    setByokExcludeMedia(Boolean(saved?.byokExcludeMedia ?? initialByokExcludeMedia))
  }, [initialByokExcludeMedia, saved?.byokExcludeMedia])

  const applyMethod = useCallback((next: ProductionMethodId) => {
    const defaults = applyMethodDefaults(next)
    setMethod(next)
    setFrameQuality(defaults.frameQuality)
    setVideoQuality(defaults.videoQuality)
    setFrameIterations(defaults.frameIterations)
    setVideoIterations(defaults.videoIterations)
    setTopazEnabled(defaults.topazEnabled)
    setIntelligenceEnabled(defaults.intelligenceEnabled)
  }, [])

  const estimate = useMemo(
    () =>
      estimateProductionBudget({
        scenes: scope.scenes,
        beats: scope.beats,
        segmentDurationSec: scope.segmentDurationSec,
        method,
        frameQuality,
        videoQuality,
        frameIterations,
        videoIterations: videoQuality === 'none' ? 0 : videoIterations,
        topazEnabled,
        intelligenceEnabled,
        byokExcludeMedia,
        creditsUsed: scope.creditsUsed,
        framesDone: scope.framesDone,
        videosDone: scope.videosDone,
        observedVideoTakesAvg: scope.observedVideoTakesAvg ?? undefined,
        creditsBudget,
        hasByokKeys: hasByokKeys || byokExcludeMedia,
        rateCard,
      }),
    [
      scope,
      method,
      frameQuality,
      videoQuality,
      frameIterations,
      videoIterations,
      topazEnabled,
      intelligenceEnabled,
      byokExcludeMedia,
      creditsBudget,
      hasByokKeys,
      rateCard,
    ]
  )

  const frameUnit = getFrameUnitCost(frameQuality, rateCard)
  const videoUnit = getVideoUnitCost(videoQuality, scope.segmentDurationSec, { rateCard })
  const videoOn = videoQuality !== 'none'
  const draftClipCost = getVideoUnitCost('draft', scope.segmentDurationSec, { rateCard })
  const finalClipCost = getVideoUnitCost('final', scope.segmentDurationSec, { rateCard })
  const upscaleClipCost =
    draftClipCost + topazMinutes(1, scope.segmentDurationSec) * TOPAZ_CREDITS_PER_MINUTE
  const finalPremium = Math.max(0, finalClipCost - draftClipCost)
  const upscaleGap = finalClipCost - upscaleClipCost
  const billedFrameUnit = byokExcludeMedia ? byokMediaCredits(frameUnit) : frameUnit
  const billedVideoUnit = byokExcludeMedia ? byokMediaCredits(videoUnit) : videoUnit
  const shotCredits =
    frameIterations * billedFrameUnit + (videoOn ? videoIterations * billedVideoUnit : 0)
  const rollup = useMemo(
    () =>
      rollupProductionBudget({
        scenes: scope.sceneActuals,
        frameIterations,
        videoIterations: videoOn ? videoIterations : 0,
        frameUnit: billedFrameUnit,
        videoUnit: billedVideoUnit,
        topazCredits: estimate.topaz.credits,
        intelligenceCredits: estimate.intelligence.credits,
        videoOn,
        segmentDurationSec: scope.segmentDurationSec,
        byok: byokExcludeMedia,
        rateCard,
        sceneSpendBySceneId: scope.sceneSpendBySceneId,
        sceneSubBudgets,
      }),
    [
      scope.sceneActuals,
      scope.segmentDurationSec,
      scope.sceneSpendBySceneId,
      frameIterations,
      videoIterations,
      billedFrameUnit,
      billedVideoUnit,
      estimate.topaz.credits,
      estimate.intelligence.credits,
      videoOn,
      byokExcludeMedia,
      rateCard,
      sceneSubBudgets,
    ]
  )
  const calibration = useMemo(
    () =>
      computeBudgetCalibration({
        rollup,
        creditsBudget,
        projectCreditsUsed: scope.creditsUsed,
        videoOn,
      }),
    [rollup, creditsBudget, scope.creditsUsed, videoOn]
  )
  const smartRecommendations = useMemo(
    () =>
      generateSmartBudgetRecommendations({
        rollup,
        calibration,
        videoQuality,
        frameQuality,
        videoIterations: videoOn ? videoIterations : 0,
        frameIterations,
        topazEnabled,
        byokExcludeMedia,
        hasByokKeys: hasByokKeys || byokExcludeMedia,
        segmentDurationSec: scope.segmentDurationSec,
        rateCard,
        existingOverrides: sceneSubBudgets,
        existingContingencyCredits: contingencyCredits,
      }),
    [
      rollup,
      calibration,
      videoQuality,
      frameQuality,
      videoOn,
      videoIterations,
      frameIterations,
      topazEnabled,
      byokExcludeMedia,
      hasByokKeys,
      scope.segmentDurationSec,
      rateCard,
      sceneSubBudgets,
      contingencyCredits,
    ]
  )
  const allSceneLines = useMemo(() => flattenRollupScenes(rollup), [rollup])
  const hasCustomSubBudgets = Object.keys(sceneSubBudgets).length > 0
  const effectivePlannedTotal = useMemo(() => {
    const base = rollup.masterCredits > 0 ? rollup.masterCredits : estimate.plannedTotal
    return Math.round(base + Math.max(0, contingencyCredits))
  }, [rollup.masterCredits, estimate.plannedTotal, contingencyCredits])
  const effectiveForecastTotal = calibration.calibrationAvailable
    ? calibration.calibratedProjectEac
    : Math.max(calibration.actualSpentCredits, rollup.totalEacCredits)
  const effectiveVarianceCredits =
    effectiveForecastTotal - (creditsBudget > 0 ? creditsBudget : effectivePlannedTotal)
  const effectiveVariancePercent =
    (creditsBudget > 0 ? creditsBudget : effectivePlannedTotal) > 0
      ? Math.round(
          (effectiveVarianceCredits /
            (creditsBudget > 0 ? creditsBudget : effectivePlannedTotal)) *
            100
        )
      : 0

  const updateSceneOverride = useCallback(
    (sceneId: string, updater: (prev: SceneSubBudgetOverride) => SceneSubBudgetOverride | null) => {
      setSceneSubBudgets((prev) => {
        const current = prev[sceneId] ?? {}
        const updated = updater(current)
        const next = { ...prev }
        if (!updated || Object.keys(updated).length === 0) {
          delete next[sceneId]
        } else {
          next[sceneId] = updated
        }
        return next
      })
    },
    []
  )

  const handleCalibrateRemainingScenes = useCallback(() => {
    const patch = buildRecalibratedSceneSubBudgets({
      rollup,
      calibration,
      existingOverrides: sceneSubBudgets,
    })
    setSceneSubBudgets(patch.sceneSubBudgets)
    if (patch.frameIterations !== undefined) {
      setFrameIterations(patch.frameIterations)
    }
    if (videoOn && patch.videoIterations !== undefined) {
      setVideoIterations(patch.videoIterations)
    }
    setBudgetSection('rollup')
    setCalibrationBannerNotice(
      `Recalibrated remaining scenes from ${calibration.completedSceneCount} completed scene(s) (${calibration.empiricalBurnMultiplier.toFixed(2)}× observed pace). Click Save below to commit.`
    )
  }, [rollup, calibration, sceneSubBudgets, videoOn])

  const handleSweepSurplus = useCallback(() => {
    const patch = buildSurplusSweepPatch({
      rollup,
      existingOverrides: sceneSubBudgets,
      existingContingencyCredits: contingencyCredits,
    })
    setSceneSubBudgets(patch.sceneSubBudgets)
    setContingencyCredits(patch.contingencyCredits)
    setBudgetSection('rollup')
    setCalibrationBannerNotice(
      `Swept ${formatCredits(patch.sweptCredits)} cr from under-budget scenes (${formatCredits(patch.offsetOverrunCredits)} cr applied to overruns, ${formatCredits(patch.contingencyCredits)} cr in Contingency Pool).`
    )
  }, [rollup, sceneSubBudgets, contingencyCredits])

  const handleApplyRecommendation = useCallback((rec: SmartBudgetRecommendation) => {
    const patch = rec.applyPatch
    if (patch.videoQuality !== undefined) setVideoQuality(patch.videoQuality)
    if (patch.frameQuality !== undefined) setFrameQuality(patch.frameQuality)
    if (patch.frameIterations !== undefined) setFrameIterations(patch.frameIterations)
    if (patch.videoIterations !== undefined) setVideoIterations(patch.videoIterations)
    if (patch.topazEnabled !== undefined) setTopazEnabled(patch.topazEnabled)
    if (patch.byokExcludeMedia !== undefined) setByokExcludeMedia(patch.byokExcludeMedia)
    if (patch.sceneSubBudgets !== undefined) setSceneSubBudgets(patch.sceneSubBudgets)
    if (patch.contingencyCredits !== undefined) setContingencyCredits(patch.contingencyCredits)
    setAppliedRecIds((prev) => ({ ...prev, [rec.id]: true }))
  }, [])
  const actualTargets = actualPlanningTargets(scope.sceneActuals, videoOn)
  const scheduleById = useMemo(
    () => new Map(scheduleEntries.map((entry) => [entry.sceneId, entry])),
    [scheduleEntries]
  )
  const daysUsed = scheduleEntries.reduce((max, entry) => Math.max(max, entry.day), 0)
  const sceneCreditById = useMemo(() => {
    const credits = new Map<string, number>()
    for (const chapter of rollup.chapters) {
      for (const scene of chapter.scenes) credits.set(scene.sceneId, scene.credits)
    }
    return credits
  }, [rollup.chapters])
  const scheduleTotals = useMemo(() => {
    const dates = [
      ...new Set(
        scheduleEntries
          .map((entry) => entry.date)
          .filter((date): date is string => Boolean(date))
      ),
    ].sort()
    let running = 0
    return dates.map((date) => {
      const sceneIds = scheduleEntries
        .filter((entry) => entry.date === date)
        .map((entry) => entry.sceneId)
      const credits = sceneIds.reduce((sum, sceneId) => sum + (sceneCreditById.get(sceneId) ?? 0), 0)
      running += credits
      return { date, sceneIds, credits, cumulativeCredits: running }
    })
  }, [scheduleEntries, sceneCreditById])
  const chapterEnds = useMemo(
    () =>
      rollup.chapters.flatMap((chapter) => {
        const dates = chapter.scenes
          .map((scene) => scheduleById.get(scene.sceneId)?.date)
          .filter((date): date is string => Boolean(date))
          .sort()
        const date = dates[dates.length - 1]
        return date ? [{ key: chapter.key, title: chapter.title, date }] : []
      }),
    [rollup.chapters, scheduleById]
  )
  const scheduleStatus = productionScheduleStatus({
    entries: scheduleEntries,
    byDate: scheduleTotals,
    finishedSceneIds: rollup.chapters.flatMap((chapter) =>
      chapter.scenes.filter((scene) => scene.finished).map((scene) => scene.sceneId)
    ),
    creditsUsed: scope.creditsUsed,
    today: todayIso(),
  })
  const masterEndDate = scheduleTotals[scheduleTotals.length - 1]?.date

  const handleSetBudget = async () => {
    if (!onSetBudget) return
    setIsSaving(true)
    try {
      const originalBaseline =
        saved?.originalBaselineCredits ??
        (creditsBudget > 0 ? creditsBudget : estimate.plannedTotal)
      const params = buildProductionBudgetParams({
        method,
        frameQuality,
        videoQuality,
        frameIterations,
        videoIterations: videoQuality === 'none' ? 0 : videoIterations,
        topazEnabled,
        intelligenceEnabled,
        byokExcludeMedia,
        segmentDurationSec: scope.segmentDurationSec,
        sceneSubBudgets: Object.keys(sceneSubBudgets).length > 0 ? sceneSubBudgets : undefined,
        contingencyCredits: contingencyCredits > 0 ? contingencyCredits : undefined,
        originalBaselineCredits: originalBaseline > 0 ? originalBaseline : undefined,
        schedule: {
          workDays: Math.max(daysUsed, 1),
          scenesPerDay,
          startDate,
          weekdays,
          entries: scheduleEntries,
        },
      })
      await onSetBudget(effectivePlannedTotal, params as unknown as Record<string, unknown>)
    } finally {
      setIsSaving(false)
    }
  }

  const remainingToBudget = Math.max(0, effectivePlannedTotal - currentBalance)

  return (
    <div className="bg-slate-900 rounded-2xl border border-slate-700/50 overflow-hidden max-w-4xl mx-auto">
      <div className="p-6 border-b border-slate-700/50 flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-gradient-to-br from-cyan-500 to-blue-500 rounded-lg">
            <Calculator className="w-6 h-6 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-white">{t('title')}</h2>
              {isLive && (
                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Live rate card
                </span>
              )}
            </div>
            <p className="text-sm text-gray-400">
              {projectTitle ? t('subtitleWithTitle', { title: projectTitle }) : t('subtitle')}
            </p>
          </div>
        </div>
        {currentBalance > 0 && (
          <div className="text-right shrink-0">
            <div className="text-xs text-gray-400">{t('currentBalance')}</div>
            <div className="text-lg font-bold tabular-nums text-cyan-400">
              {t('creditsCount', { count: formatCredits(currentBalance) })}
            </div>
            <div className="text-[11px] text-gray-500 tabular-nums">
              {formatApproxUsd(currentBalance)} · 1 cr = $0.01
            </div>
          </div>
        )}
      </div>

      <div className="p-6 space-y-6">
        {/* Top 4-KPI Producer Telemetry Strip: Plan / Actual (Base+Retakes) / Forecast (EAC) / Variance */}
        <div
          className={`p-5 rounded-2xl border ${
            effectiveVarianceCredits > 0 && calibration.actualSpentCredits > 0
              ? 'bg-gradient-to-br from-slate-800/90 to-amber-950/30 border-amber-500/25'
              : 'bg-gradient-to-br from-slate-800/90 to-cyan-950/40 border-cyan-500/20'
          }`}
        >
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-center">
            <div className="rounded-xl bg-slate-900/50 border border-slate-700/40 p-3">
              <div className="text-[11px] uppercase tracking-wide text-gray-400 mb-1">
                Planned Budget
              </div>
              <div className="text-2xl font-semibold tabular-nums text-white">
                {formatCredits(creditsBudget > 0 ? creditsBudget : effectivePlannedTotal)}
              </div>
              <div className="text-[11px] text-gray-400 tabular-nums mt-0.5">
                {formatApproxUsd(creditsBudget > 0 ? creditsBudget : effectivePlannedTotal)}
                {saved?.originalBaselineCredits &&
                  saved.originalBaselineCredits !== (creditsBudget > 0 ? creditsBudget : effectivePlannedTotal) && (
                    <span className="text-gray-500"> · orig {formatCredits(saved.originalBaselineCredits)}</span>
                  )}
              </div>
            </div>

            <div className="rounded-xl bg-slate-900/50 border border-slate-700/40 p-3">
              <div className="text-[11px] uppercase tracking-wide text-cyan-400/80 mb-1">
                {t('charged')}
              </div>
              <div className="text-2xl font-semibold tabular-nums text-cyan-300">
                {formatCredits(calibration.actualSpentCredits)}
              </div>
              <div className="text-[11px] text-gray-400 tabular-nums mt-0.5">
                {formatApproxUsd(calibration.actualSpentCredits)}
                {calibration.totalRetakeCredits > 0 && (
                  <span className="text-amber-300">
                    {' '}
                    · {formatCredits(calibration.totalRetakeCredits)} retakes
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl bg-slate-900/50 border border-slate-700/40 p-3">
              <div className="text-[11px] uppercase tracking-wide text-white/75 mb-1 flex items-center justify-center gap-1.5">
                <span>{t('forecast')} (EAC)</span>
                {calibration.calibrationAvailable && (
                  <span className="rounded bg-cyan-500/20 px-1 py-0.5 text-[10px] font-semibold text-cyan-300 normal-case">
                    {calibration.empiricalBurnMultiplier.toFixed(2)}×
                  </span>
                )}
              </div>
              <div className="text-2xl font-bold tabular-nums text-white tracking-tight">
                {formatCredits(effectiveForecastTotal)}
              </div>
              <div className="text-[11px] text-gray-400 tabular-nums mt-0.5">
                {formatApproxUsd(effectiveForecastTotal)} · {formatCredits(calibration.calibratedRemainingCredits)} rem
              </div>
            </div>

            <div className="rounded-xl bg-slate-900/50 border border-slate-700/40 p-3">
              <div className="text-[11px] uppercase tracking-wide text-gray-400 mb-1">
                Projected Variance
              </div>
              <div
                className={`text-2xl font-semibold tabular-nums ${
                  effectiveVarianceCredits > 0
                    ? 'text-rose-300'
                    : effectiveVarianceCredits < 0
                      ? 'text-emerald-300'
                      : 'text-gray-200'
                }`}
              >
                {effectiveVarianceCredits > 0 ? '+' : ''}
                {formatCredits(effectiveVarianceCredits)}
              </div>
              <div className="text-[11px] text-gray-400 tabular-nums mt-0.5">
                {effectiveVariancePercent > 0 ? '+' : ''}
                {effectiveVariancePercent}% ({formatApproxUsd(effectiveVarianceCredits)})
              </div>
            </div>
          </div>

          <p className="mt-4 text-center text-sm text-gray-300">
            {masterEndDate
              ? t('scheduleSummary', {
                  date: formatPlanDate(masterEndDate),
                  credits: formatCredits(
                    scheduleTotals[scheduleTotals.length - 1]?.cumulativeCredits ?? 0
                  ),
                  pace: scheduleStatus
                    ? t(`pace.${scheduleStatus.schedulePace}`)
                    : t('pace.on_pace'),
                })
              : t('scheduleSummaryEmpty')}
          </p>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-gray-300">
            <span>
              {t('progressFrames', {
                done: scope.framesDone,
                total: scope.beats,
              })}
            </span>
            <span className="text-slate-600 hidden sm:inline" aria-hidden>
              ·
            </span>
            <span>
              {t('progressVideos', {
                done: scope.videosDone,
                total: scope.beats,
              })}
            </span>
            {calibration.totalSceneCount > 0 && (
              <>
                <span className="text-slate-600 hidden sm:inline" aria-hidden>
                  ·
                </span>
                <span>
                  {calibration.completedSceneCount}/{calibration.totalSceneCount} scenes complete
                </span>
              </>
            )}
          </div>

          {remainingToBudget > 0 && (
            <div className="mt-2 flex items-center justify-center gap-1.5 text-xs text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5" />
              {t('needCredits', { credits: formatCredits(remainingToBudget) })}
            </div>
          )}
        </div>

        {/* Proactive Post-Scene Empirical Calibration Banner */}
        {calibration.calibrationAvailable && (
          <div className="rounded-xl border border-cyan-500/30 bg-gradient-to-r from-cyan-950/40 via-slate-900/90 to-slate-900 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <SlidersHorizontal className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-white flex flex-wrap items-center gap-2">
                    <span>Budget Calibration Ready</span>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                      {calibration.completedSceneCount}/{calibration.totalSceneCount} scenes · {Math.round(calibration.shotCompletionRatio * 100)}% shots
                    </span>
                  </div>
                  <p className="text-xs text-gray-300 mt-1">
                    Observed burn is{' '}
                    <span className="font-semibold text-white">
                      {calibration.empiricalBurnMultiplier.toFixed(2)}×
                    </span>{' '}
                    of baseline
                    {calibration.totalRetakeCredits > 0 ? (
                      <>
                        {' '}
                        with{' '}
                        <span className="font-semibold text-amber-300">
                          {formatCredits(calibration.totalRetakeCredits)} cr
                        </span>{' '}
                        in retakes ({calibration.retakeShareOfOverrunPercent}% of overrun).
                      </>
                    ) : (
                      '. Re-baseline unfinished scenes to reflect your actual production pace.'
                    )}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCalibrateRemainingScenes}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 px-3 py-1.5 text-xs font-medium text-white transition-colors"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Calibrate Remaining Scenes
              </button>
              {calibration.surplusCreditsAvailable >= 50 && (
                <button
                  type="button"
                  onClick={handleSweepSurplus}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-200 transition-colors"
                >
                  <TrendingDown className="w-3.5 h-3.5" />
                  Sweep {formatCredits(calibration.surplusCreditsAvailable)} cr Surplus
                </button>
              )}
              {smartRecommendations.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPrimaryTab('budget')
                    setBudgetSection('savings')
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors"
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  View Savings (up to {formatCredits(smartRecommendations[0].savingsCredits)} cr)
                </button>
              )}
            </div>

            {calibrationBannerNotice && (
              <p className="text-xs text-cyan-200 bg-cyan-500/10 border border-cyan-500/20 rounded-lg px-3 py-2">
                {calibrationBannerNotice}
              </p>
            )}
          </div>
        )}

        <TabRow
          tabs={[
            { id: 'budget', label: t('tabs.budget') },
            { id: 'schedule', label: t('tabs.schedule') },
          ]}
          active={primaryTab}
          onSelect={(id) => {
            if (id === 'budget') {
              setPrimaryTab('budget')
              setBudgetSection('rollup')
            } else {
              setPrimaryTab('schedule')
              setScheduleSection('plan')
            }
          }}
        />
        <TabRow
          tabs={
            primaryTab === 'budget'
              ? [
                  { id: 'plan', label: t('tabs.plan') },
                  {
                    id: 'rollup',
                    label: t('tabs.rollup'),
                    badge:
                      calibration.overrunSceneIds.length > 0
                        ? `${calibration.overrunSceneIds.length} over`
                        : allSceneLines.length > 0
                          ? allSceneLines.length
                          : undefined,
                    badgeTone: calibration.overrunSceneIds.length > 0 ? 'rose' : 'cyan',
                  },
                  { id: 'breakdown', label: t('tabs.breakdown') },
                  {
                    id: 'savings',
                    label: t('tabs.savings'),
                    badge: smartRecommendations.length > 0 ? smartRecommendations.length : undefined,
                    badgeTone: 'amber',
                  },
                ]
              : [
                  { id: 'plan', label: t('tabs.plan') },
                  { id: 'calendar', label: t('tabs.calendar') },
                  { id: 'status', label: t('tabs.status') },
                ]
          }
          active={primaryTab === 'budget' ? budgetSection : scheduleSection}
          onSelect={(id) => {
            if (primaryTab === 'budget') setBudgetSection(id as BudgetSection)
            else setScheduleSection(id as ScheduleSection)
          }}
        />

        {primaryTab === 'budget' && budgetSection === 'plan' && (
        <>
        <label
          className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer ${
            byokExcludeMedia
              ? 'bg-amber-500/10 border-amber-500/40'
              : 'bg-slate-800/50 border-slate-700/50'
          }`}
        >
          <input
            type="checkbox"
            checked={byokExcludeMedia}
            onChange={(e) => setByokExcludeMedia(e.target.checked)}
            className="mt-1 rounded border-slate-600 bg-slate-800 text-cyan-500 focus:ring-cyan-500"
          />
          <div>
            <div className="flex items-center gap-2 text-sm font-medium text-white">
              <Key className="w-4 h-4 text-amber-400" />
              {t('byokTitle')}
            </div>
            <p className="text-xs text-gray-400 mt-1">{t('byokDescription')}</p>
          </div>
        </label>
        <ByokKeyField
          endpoint="/api/settings/byok/vertex"
          label={t('byokGoogleLabel')}
          steps={t('byokGoogleSteps')}
          linkHref="https://console.cloud.google.com/apis/credentials"
          linkLabel={t('byokGoogleLink')}
          placeholder={t('byokKeyPlaceholder')}
          saveLabel={t('byokSaveKey')}
          savingLabel={t('byokSavingKey')}
          storedHint={(hint) => t('byokStoredHint', { hint })}
          errorLabel={t('byokKeyError')}
          onSaved={() => setByokExcludeMedia(true)}
        />
        <ByokKeyField
          endpoint="/api/settings/byok/kling"
          label={t('byokKlingLabel')}
          steps={t('byokKlingSteps')}
          linkHref="https://app.klingai.com/global/dev"
          linkLabel={t('byokKlingLink')}
          placeholder={t('byokKeyPlaceholder')}
          saveLabel={t('byokSaveKey')}
          savingLabel={t('byokSavingKey')}
          storedHint={(hint) => t('byokStoredHint', { hint })}
          errorLabel={t('byokKeyError')}
          onSaved={() => setByokExcludeMedia(true)}
        />

        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-500">
          <span>
            {t('scenes')}: <span className="text-gray-300">{scope.scenes}</span>
          </span>
          <span>
            {t('beats')}: <span className="text-gray-300">{scope.beats}</span>
          </span>
          <span>
            {t('clipDuration')}:{' '}
            <span className="text-gray-300">
              {t('seconds', { count: scope.segmentDurationSec })}
            </span>
          </span>
        </div>
        <p className="text-xs text-gray-500 -mt-4">{t('scopeFixedHint')}</p>

        <div className="space-y-3">
          <h3 className="text-sm font-medium text-gray-300">{t('methodsTitle')}</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            {METHOD_ORDER.map((id) => {
              const selected = method === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyMethod(id)}
                  className={`p-4 rounded-xl border text-left transition-all ${
                    selected
                      ? 'bg-cyan-500/20 border-cyan-500 text-white'
                      : 'bg-slate-800 border-slate-700 text-gray-300 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1 font-medium">
                    <MethodIcon id={id} />
                    {t(`methods.${id}.name`)}
                    {id === 'animatic_first' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300">
                        {t('recommended')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-400">{t(`methods.${id}.hint`)}</p>
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="text-sm text-gray-300 flex items-center gap-2">
              <ImageIcon className="w-4 h-4" />
              {t('frameResolution')}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['draft', 'final'] as FrameQuality[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setFrameQuality(q)}
                  className={`p-3 rounded-lg border text-sm ${
                    frameQuality === q
                      ? 'bg-cyan-500/20 border-cyan-500 text-white'
                      : 'bg-slate-800 border-slate-700 text-gray-300'
                  }`}
                >
                  {t(`quality.${q}`)}
                  <div className="text-xs text-cyan-400/80 mt-1">
                    {t('creditsPerFrame', { credits: getFrameUnitCost(q, rateCard) })}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm text-gray-300 flex items-center gap-2">
              <Video className="w-4 h-4" />
              {t('videoResolution')}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['none', 'draft', 'final'] as VideoQuality[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setVideoQuality(q)
                    if (q === 'none') setVideoIterations(0)
                    else if (videoIterations <= 0) setVideoIterations(DEFAULT_VIDEO_ITERATIONS)
                  }}
                  className={`p-3 rounded-lg border text-sm ${
                    videoQuality === q
                      ? 'bg-cyan-500/20 border-cyan-500 text-white'
                      : 'bg-slate-800 border-slate-700 text-gray-300'
                  }`}
                >
                  {t(`quality.${q}`)}
                  <div className="text-xs text-cyan-400/80 mt-1">
                    {q === 'none'
                      ? t('creditsZero')
                      : t('creditsPerClip', {
                          credits: getVideoUnitCost(q, scope.segmentDurationSec, { rateCard }),
                          seconds: scope.segmentDurationSec,
                        })}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className="text-xs text-gray-500 -mt-2">{t('providerNote')}</p>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="text-sm text-gray-300" htmlFor="still-iterations">
              {t('frameIterations')}
            </label>
            <input
              id="still-iterations"
              type="number"
              min={1}
              max={5}
              step={0.1}
              value={frameIterations}
              onChange={(e) => setFrameIterations(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm tabular-nums text-white"
            />
          </div>
          <div>
            <label className="text-sm text-gray-300" htmlFor="clip-iterations">
              {t('videoIterations')}
            </label>
            <input
              id="clip-iterations"
              type="number"
              min={1}
              max={5}
              step={0.1}
              disabled={!videoOn}
              value={videoOn ? videoIterations : 0}
              onChange={(e) => setVideoIterations(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm tabular-nums text-white disabled:opacity-40"
            />
          </div>
        </div>
        <p className="text-sm text-gray-300 -mt-2">
          {t('shotPrice', {
            stills: frameIterations.toFixed(1),
            clips: videoOn ? videoIterations.toFixed(1) : '0',
            credits: formatCredits(shotCredits),
          })}
        </p>

        <div className="grid sm:grid-cols-2 gap-3">
          <label
            className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer ${
              topazEnabled
                ? 'bg-violet-500/10 border-violet-500/40'
                : 'bg-slate-800/50 border-slate-700/50'
            }`}
          >
            <input
              type="checkbox"
              checked={topazEnabled}
              onChange={(e) => setTopazEnabled(e.target.checked)}
              className="mt-1 rounded border-slate-600 bg-slate-800 text-cyan-500"
            />
            <div>
              <div className="text-sm font-medium text-white">{t('topazTitle')}</div>
              <p className="text-xs text-gray-400 mt-0.5">{t('topazDescription')}</p>
            </div>
          </label>
          <label
            className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer ${
              intelligenceEnabled
                ? 'bg-emerald-500/10 border-emerald-500/40'
                : 'bg-slate-800/50 border-slate-700/50'
            }`}
          >
            <input
              type="checkbox"
              checked={intelligenceEnabled}
              onChange={(e) => setIntelligenceEnabled(e.target.checked)}
              className="mt-1 rounded border-slate-600 bg-slate-800 text-cyan-500"
            />
            <div>
              <div className="flex items-center gap-2 text-sm font-medium text-white">
                <Brain className="w-4 h-4 text-emerald-400" />
                {t('intelligenceTitle')}
              </div>
              <p className="text-xs text-gray-400 mt-0.5">{t('intelligenceDescription')}</p>
            </div>
          </label>
        </div>
        </>
        )}

        {primaryTab === 'budget' && budgetSection === 'rollup' && (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">{t('rollupTitle')}</h3>
              <p className="text-xs tabular-nums text-gray-300 mt-0.5">
                {t('masterTotal', { credits: formatCredits(effectivePlannedTotal) })}{' '}
                <span className="text-gray-500">({formatApproxUsd(effectivePlannedTotal)})</span>
                {contingencyCredits > 0 && (
                  <span className="ml-2 text-emerald-300">
                    · Contingency Pool: {formatCredits(contingencyCredits)} cr
                  </span>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hasCustomSubBudgets && (
                <button
                  type="button"
                  onClick={() => {
                    setSceneSubBudgets({})
                    setContingencyCredits(0)
                    setCalibrationBannerNotice(null)
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-gray-300 hover:text-white hover:border-slate-500"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Overrides
                </button>
              )}
              <button
                type="button"
                disabled={!actualTargets}
                onClick={() => {
                  if (!actualTargets) return
                  setFrameIterations(actualTargets.frameIterations)
                  if (actualTargets.videoIterations != null) {
                    setVideoIterations(actualTargets.videoIterations)
                  }
                }}
                className="rounded-lg border border-cyan-500/40 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {t('useActuals')}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400">
            <span>
              {actualTargets
                ? t('useActualsConfirm', {
                    stills: actualTargets.frameIterations.toFixed(1),
                    clips:
                      actualTargets.videoIterations == null
                        ? '0'
                        : actualTargets.videoIterations.toFixed(1),
                  })
                : t('noFinishedScenes')}
            </span>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-cyan-400" /> Base spend
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-400" /> Retakes
              </span>
            </div>
          </div>

          {rollup.chapters.length === 0 ? (
            <p className="text-sm text-gray-400">{t('noBeatsYet')}</p>
          ) : (
            <div className="space-y-4">
              {rollup.chapters.map((chapter) => (
                <div key={chapter.key} className="rounded-xl border border-slate-700/60 overflow-hidden">
                  <div className="flex items-center justify-between bg-slate-800/60 px-3.5 py-2.5 text-sm">
                    <span className="font-medium text-white">{chapter.title}</span>
                    <div className="flex items-center gap-3 text-xs tabular-nums">
                      {chapter.actualCredits > 0 && (
                        <span className="text-cyan-300">
                          Actual {formatCredits(chapter.actualCredits)} cr
                        </span>
                      )}
                      {chapter.retakeCredits > 0 && (
                        <span className="text-amber-300">
                          Retakes {formatCredits(chapter.retakeCredits)} cr
                        </span>
                      )}
                      <span className="font-semibold text-white">
                        Sub-Budget {formatCredits(chapter.credits)} cr
                      </span>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-800">
                    {chapter.scenes.map((scene) => {
                      const open = Boolean(openScenes[scene.sceneId])
                      const isActiveScene = activeSceneId === scene.sceneId
                      const override = sceneSubBudgets[scene.sceneId]
                      const hasCustomCap = override?.subBudgetCredits !== undefined
                      const softCapOn = override?.softCapEnabled !== false
                      const modeVal = sceneOverrideModeValue(override)
                      const driverTag = driverBadgeLabel(scene.overrunDriver)
                      const barDenom = Math.max(scene.subBudgetCredits, scene.actualCredits, 1)
                      const basePct = Math.min(100, Math.round((scene.baseCredits / barDenom) * 100))
                      const retakePct = Math.min(
                        100 - basePct,
                        Math.round((scene.retakeCredits / barDenom) * 100)
                      )

                      return (
                        <div
                          key={scene.sceneId}
                          className={`px-3.5 py-3 space-y-2.5 ${
                            isActiveScene ? 'bg-cyan-500/5 border-l-2 border-l-cyan-400' : ''
                          }`}
                        >
                          <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                            <button
                              type="button"
                              className="flex items-start gap-1.5 text-left min-w-0 flex-1"
                              onClick={() =>
                                setOpenScenes((prev) => ({
                                  ...prev,
                                  [scene.sceneId]: !prev[scene.sceneId],
                                }))
                              }
                            >
                              <ChevronDown
                                className={`mt-0.5 h-4 w-4 shrink-0 text-gray-400 transition ${
                                  open ? 'rotate-180' : ''
                                }`}
                              />
                              <span className="min-w-0 space-y-1">
                                <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-white">
                                  <span className="truncate">{scene.title}</span>
                                  {isActiveScene && (
                                    <span className="rounded-full bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                                      Active
                                    </span>
                                  )}
                                  {scene.finished && (
                                    <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                                      Done
                                    </span>
                                  )}
                                  {scene.status === 'over_budget' && (
                                    <span className="rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                                      +{formatCredits(scene.varianceCredits)} cr over
                                    </span>
                                  )}
                                  {scene.status === 'near_limit' && (
                                    <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                                      Near Cap
                                    </span>
                                  )}
                                  {scene.status === 'under' && scene.finished && (
                                    <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                                      -{formatCredits(Math.abs(scene.varianceCredits))} cr saved
                                    </span>
                                  )}
                                  {driverTag && (
                                    <span className="rounded bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.5 text-[10px] text-amber-200">
                                      Driver: {driverTag}
                                    </span>
                                  )}
                                </span>

                                <span className="block text-xs text-gray-400">
                                  {scene.shotCount} shot{scene.shotCount === 1 ? '' : 's'} ·{' '}
                                  {t('sceneRates', {
                                    stills: scene.stillIterations.toFixed(1),
                                    clips: videoOn ? scene.clipIterations.toFixed(1) : '0',
                                  })}
                                  {scene.finished && scene.stillActual != null && (
                                    <>
                                      {' · '}
                                      <span
                                        className={
                                          scene.stillActual > scene.stillIterations ||
                                          (scene.clipActual != null &&
                                            scene.clipActual > scene.clipIterations)
                                            ? 'text-amber-300'
                                            : undefined
                                        }
                                      >
                                        {t('sceneActuals', {
                                          stills: scene.stillActual.toFixed(1),
                                          clips:
                                            scene.clipActual == null
                                              ? '0'
                                              : scene.clipActual.toFixed(1),
                                        })}
                                      </span>
                                    </>
                                  )}
                                </span>
                              </span>
                            </button>

                            {/* Inline Scene Sub-Budget Controls */}
                            <div
                              className="flex flex-wrap items-center gap-2 pl-5 lg:pl-0 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <select
                                aria-label={`Delivery mode for ${scene.title}`}
                                value={modeVal}
                                onChange={(e) => {
                                  const nextVal = e.target.value
                                  updateSceneOverride(scene.sceneId, (prev) => {
                                    const copy: SceneSubBudgetOverride = { ...prev }
                                    delete copy.videoQualityOverride
                                    delete copy.deliveryModeOverride
                                    if (nextVal === 'draft') {
                                      copy.videoQualityOverride = 'draft'
                                    } else if (nextVal === 'final') {
                                      copy.videoQualityOverride = 'final'
                                    } else if (nextVal === 'still_ken_burns') {
                                      copy.deliveryModeOverride = 'still_ken_burns'
                                      copy.videoQualityOverride = 'none'
                                    }
                                    return copy
                                  })
                                }}
                                className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-gray-200 focus:border-cyan-500 focus:outline-none"
                              >
                                <option value="global">Global Quality</option>
                                <option value="draft">720p Draft</option>
                                <option value="final">1080p Final</option>
                                <option value="still_ken_burns">Still + Ken Burns</option>
                              </select>

                              <div className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1">
                                <span className="text-[10px] text-gray-400">Cap</span>
                                <input
                                  type="number"
                                  min={0}
                                  step={10}
                                  aria-label={`Sub-budget credits for ${scene.title}`}
                                  value={scene.subBudgetCredits}
                                  onChange={(e) => {
                                    const raw = Number(e.target.value)
                                    if (!Number.isFinite(raw) || raw < 0) return
                                    const rounded = Math.round(raw)
                                    updateSceneOverride(scene.sceneId, (prev) => ({
                                      ...prev,
                                      subBudgetCredits: rounded,
                                    }))
                                  }}
                                  className="w-20 bg-transparent text-right text-xs font-semibold tabular-nums text-white focus:outline-none"
                                />
                                <span className="text-[10px] text-gray-400">cr</span>
                                {hasCustomCap && (
                                  <button
                                    type="button"
                                    title="Reset to calculated sub-budget"
                                    onClick={() =>
                                      updateSceneOverride(scene.sceneId, (prev) => {
                                        const copy = { ...prev }
                                        delete copy.subBudgetCredits
                                        return copy
                                      })
                                    }
                                    className="ml-0.5 text-gray-400 hover:text-cyan-300"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                  </button>
                                )}
                              </div>

                              <button
                                type="button"
                                title={
                                  softCapOn
                                    ? 'Soft Cap Guardrail ON: warns before breaching this scene sub-budget'
                                    : 'Soft Cap Guardrail OFF: no advisory warning for this scene'
                                }
                                onClick={() =>
                                  updateSceneOverride(scene.sceneId, (prev) => ({
                                    ...prev,
                                    softCapEnabled: !softCapOn,
                                  }))
                                }
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors ${
                                  softCapOn
                                    ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20'
                                    : 'border-slate-700 bg-slate-800/70 text-gray-500 hover:text-gray-300'
                                }`}
                              >
                                {softCapOn ? (
                                  <Shield className="w-3 h-3" />
                                ) : (
                                  <ShieldOff className="w-3 h-3" />
                                )}
                                <span className="hidden sm:inline">{softCapOn ? 'Cap' : 'Off'}</span>
                              </button>
                            </div>
                          </div>

                          {/* Base vs Retake Stacked Actual Progress Bar */}
                          <div className="pl-5 space-y-1">
                            <div className="flex items-center justify-between text-[11px] tabular-nums">
                              <span className="text-gray-300">
                                Actual{' '}
                                <span className="font-semibold text-white">
                                  {formatCredits(scene.actualCredits)} cr
                                </span>
                                {scene.retakeCredits > 0 && (
                                  <span className="text-amber-300">
                                    {' '}
                                    (Base {formatCredits(scene.baseCredits)} · Retakes{' '}
                                    {formatCredits(scene.retakeCredits)} [{scene.retakeCount}])
                                  </span>
                                )}
                                {scene.actualSource === 'estimated_from_takes' && scene.actualCredits > 0 && (
                                  <span className="text-gray-500"> · est. from takes</span>
                                )}
                              </span>
                              <span className="text-gray-400">
                                EAC {formatCredits(scene.eacCredits)} cr{' '}
                                <span className="text-gray-500">
                                  ({formatApproxUsd(scene.eacCredits)})
                                </span>
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden flex">
                              {basePct > 0 && (
                                <div
                                  className="h-full bg-cyan-400 transition-all"
                                  style={{ width: `${basePct}%` }}
                                />
                              )}
                              {retakePct > 0 && (
                                <div
                                  className="h-full bg-amber-400 transition-all"
                                  style={{ width: `${retakePct}%` }}
                                />
                              )}
                            </div>
                          </div>

                          {open && (
                            <ul className="mt-2 space-y-1.5 pl-5 border-t border-slate-800/80 pt-2">
                              {scene.shots.map((shot) => {
                                const shotRetakes =
                                  Math.max(0, shot.stillAttempts - 1) +
                                  Math.max(0, shot.clipAttempts - 1)
                                return (
                                  <li
                                    key={shot.id}
                                    className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400"
                                  >
                                    <span className="truncate">{shot.label}</span>
                                    <span className="tabular-nums flex items-center gap-2 shrink-0">
                                      <span>
                                        {t('shotAttempts', {
                                          stills: shot.stillAttempts,
                                          clips: shot.clipAttempts,
                                          credits: formatCredits(shot.credits),
                                        })}
                                      </span>
                                      {shotRetakes > 0 && (
                                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                                          {shotRetakes} retake{shotRetakes === 1 ? '' : 's'} (+
                                          {formatCredits(shot.estimatedRetakeCredits)} cr)
                                        </span>
                                      )}
                                    </span>
                                  </li>
                                )
                              })}
                            </ul>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
        )}

        {primaryTab === 'schedule' && scheduleSection === 'plan' && (
        <section className="space-y-3">
          <h3 className="text-sm font-medium text-white">{t('scheduleTitle')}</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-sm text-gray-300">
              {t('startDate')}
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  const next = e.target.value
                  if (!next) return
                  setStartDate(next)
                  setCalendarMonth(next.slice(0, 7))
                }}
                className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="text-sm text-gray-300">
              {t('scenesPerDay')}
              <input
                type="number"
                min={1}
                value={scenesPerDay}
                onChange={(e) =>
                  setScenesPerDay(Math.max(1, Math.floor(Number(e.target.value) || 1)))
                }
                className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm tabular-nums text-white"
              />
            </label>
          </div>
          <div>
            <p className="mb-2 text-sm text-gray-300">{t('weekdays')}</p>
            <div className="flex flex-wrap gap-1">
              {WEEKDAY_LABELS.map((label, index) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={weekdays[index]}
                  onClick={() =>
                    setWeekdays((current) =>
                      current.map((on, day) => (day === index ? !on : on))
                    )
                  }
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                    weekdays[index]
                      ? 'bg-cyan-500/20 text-cyan-100'
                      : 'bg-slate-800 text-gray-500'
                  }`}
                >
                  {t(`weekday.${label}`)}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            disabled={scope.sceneActuals.length === 0 || !weekdays.some(Boolean)}
            onClick={() => {
              const built = buildSceneSchedule({
                sceneIds: scope.sceneActuals.map((scene) => scene.sceneId),
                scenesPerDay,
                startDate,
                weekdays,
                pinned: scheduleEntries
                  .filter((entry) => entry.pinned)
                  .map((entry) => ({
                    sceneId: entry.sceneId,
                    day: entry.day,
                    date: entry.date,
                  })),
                sceneCredits: Object.fromEntries(sceneCreditById),
                chapters: rollup.chapters.map((chapter) => ({
                  key: chapter.key,
                  title: chapter.title,
                  sceneIds: chapter.scenes.map((scene) => scene.sceneId),
                })),
              })
              setScheduleEntries(built.entries)
              if (built.endDate) setCalendarMonth(built.endDate.slice(0, 7))
            }}
            className="rounded-lg border border-slate-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            {t('buildSchedule')}
          </button>
          {masterEndDate && (
            <p className="text-sm text-gray-300">
              {t('masterEnd', {
                date: masterEndDate,
                credits: formatCredits(scheduleTotals[scheduleTotals.length - 1]?.cumulativeCredits ?? 0),
              })}
            </p>
          )}
          {chapterEnds.length > 0 && (
            <ul className="space-y-1 text-xs text-gray-400">
              {chapterEnds.map((chapter) => (
                <li key={chapter.key}>
                  {t('chapterEnd', { title: chapter.title, date: chapter.date })}
                </li>
              ))}
            </ul>
          )}
          {scope.sceneActuals.length === 0 ? (
            <p className="text-sm text-gray-400">{t('noBeatsYet')}</p>
          ) : (
            <ul className="space-y-2">
              {scope.sceneActuals.map((scene) => {
                const entry = scheduleById.get(scene.sceneId)
                return (
                  <li
                    key={scene.sceneId}
                    className="flex flex-col gap-2 rounded-lg bg-slate-800/50 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="flex items-center gap-2 text-sm text-white">
                      {scene.title}
                      {entry?.pinned && <Pin className="h-3.5 w-3.5 text-cyan-300" aria-hidden />}
                    </span>
                    <label className="text-xs text-gray-400">
                      {t('sceneDate')}
                      <input
                        type="date"
                        value={entry?.date ?? ''}
                        onChange={(e) => {
                          const date = e.target.value
                          if (!date) return
                          setScheduleEntries((prev) => {
                            const next = prev.filter((row) => row.sceneId !== scene.sceneId)
                            next.push({ sceneId: scene.sceneId, day: entry?.day ?? 0, date, pinned: true })
                            return next
                          })
                        }}
                        className="ml-2 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-white"
                      />
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
        )}

        {primaryTab === 'schedule' && scheduleSection === 'calendar' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-medium text-white">{t('calendarTitle')}</h4>
              <div className="flex items-center gap-2 text-sm text-gray-300">
                <button
                  type="button"
                  onClick={() => setCalendarMonth((month) => shiftMonth(month, -1))}
                  className="rounded border border-slate-700 px-2 py-1"
                  aria-label={t('previousMonth')}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </button>
                <span className="tabular-nums">{calendarMonth}</span>
                <button
                  type="button"
                  onClick={() => setCalendarMonth((month) => shiftMonth(month, 1))}
                  className="rounded border border-slate-700 px-2 py-1"
                  aria-label={t('nextMonth')}
                >
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-gray-500">
              {WEEKDAY_LABELS.map((label) => (
                <div key={label}>{t(`weekday.${label}`)}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {monthCells(calendarMonth).map((date, index) => {
                if (!date) return <div key={`empty-${index}`} />
                const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
                const isWorkday = weekdays[weekday]
                const total = scheduleTotals.find((row) => row.date === date)
                return (
                  <div
                    key={date}
                    className={`min-h-[4rem] rounded-md border p-1 text-left ${
                      isWorkday ? 'border-slate-700 bg-slate-800/70' : 'border-transparent bg-slate-950/40 text-gray-600'
                    }`}
                  >
                    <div className="text-[11px] tabular-nums text-gray-400">{Number(date.slice(8))}</div>
                    {(total?.sceneIds ?? []).slice(0, 2).map((sceneId) => (
                      <div key={sceneId} className="truncate text-[10px] text-white">
                        {scope.sceneActuals.find((scene) => scene.sceneId === sceneId)?.title}
                      </div>
                    ))}
                    {total && (
                      <div className="text-[10px] tabular-nums text-cyan-200">
                        {formatCredits(total.cumulativeCredits)}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {primaryTab === 'schedule' && scheduleSection === 'status' && (
          <div className="rounded-xl border border-slate-700/60 p-3">
            <h4 className="text-sm font-medium text-white">{t('statusTitle')}</h4>
            {scheduleStatus ? (
              <div className="mt-2 space-y-1 text-sm text-gray-300">
                <p>
                  {t('statusScenes', {
                    finished: scheduleStatus.scenesFinished,
                    planned: scheduleStatus.scenesPlanned,
                  })}{' '}
                  <span className={scheduleStatus.schedulePace === 'behind' ? 'text-amber-300' : 'text-cyan-200'}>
                    {t(`pace.${scheduleStatus.schedulePace}`)}
                  </span>
                </p>
                <p>
                  {t('statusCredits', {
                    used: formatCredits(scheduleStatus.creditsUsed),
                    planned: formatCredits(scheduleStatus.plannedCredits),
                  })}{' '}
                  <span className={scheduleStatus.spendPace === 'over' ? 'text-amber-300' : 'text-cyan-200'}>
                    {t(`spend.${scheduleStatus.spendPace}`)}
                  </span>
                </p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-gray-400">{t('statusEmpty')}</p>
            )}
          </div>
        )}

        {primaryTab === 'budget' && budgetSection === 'breakdown' && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-gray-300">{t('breakdown')}</h3>
          <div className="space-y-2">
            {[
              {
                key: 'frames',
                icon: ImageIcon,
                label: t('lineFrames', {
                  quality: t(`quality.${frameQuality}`),
                  rate: frameUnit,
                }),
                line: estimate.frames,
              },
              {
                key: 'videos',
                icon: Video,
                label: t('lineVideos', {
                  quality: t(`quality.${videoQuality}`),
                  rate: videoUnit,
                  seconds: scope.segmentDurationSec,
                }),
                line: estimate.videos,
              },
              {
                key: 'topaz',
                icon: Sparkles,
                label: t('lineTopaz'),
                line: estimate.topaz,
              },
              {
                key: 'intelligence',
                icon: Brain,
                label: t('lineIntelligence'),
                line: estimate.intelligence,
              },
            ].map((row) => {
              const Icon = row.icon
              if (row.line.quantity <= 0 && row.line.credits <= 0 && row.key !== 'videos') {
                return null
              }
              return (
                <div
                  key={row.key}
                  className={`flex items-center justify-between p-3 rounded-lg ${
                    row.line.excluded
                      ? 'bg-amber-950/20 border border-amber-700/30'
                      : 'bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm text-white">
                    <Icon className="w-4 h-4 text-cyan-400" />
                    <span className={row.line.excluded ? 'line-through text-gray-400' : ''}>
                      {row.label}
                    </span>
                    {row.line.excluded && (
                      <span className="text-[10px] text-amber-300">{t('excludedByok')}</span>
                    )}
                  </div>
                  <div className="text-sm font-medium text-white">
                    {formatCredits(row.line.credits)}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        )}

        {primaryTab === 'budget' && budgetSection === 'savings' && (
          <div className="space-y-4">
            {smartRecommendations.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <TrendingDown className="w-4 h-4 text-emerald-400" />
                    <span>Quantified Budget Optimizations</span>
                  </div>
                  <span className="text-xs text-gray-400">
                    Ranked by credit savings on remaining scenes
                  </span>
                </div>

                {smartRecommendations.map((rec) => {
                  const isApplied = Boolean(appliedRecIds[rec.id])
                  const hasExecutablePatch = Object.keys(rec.applyPatch).length > 0
                  return (
                    <div
                      key={rec.id}
                      className="rounded-xl border border-slate-700/70 bg-slate-800/50 p-4 space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                rec.impact === 'high'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : rec.impact === 'medium'
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : 'bg-slate-700 text-gray-300'
                              }`}
                            >
                              {rec.impact} impact
                            </span>
                            <h4 className="text-sm font-semibold text-white">{rec.title}</h4>
                          </div>
                          <p className="text-xs text-gray-300 leading-relaxed">{rec.evidence}</p>
                        </div>

                        <div className="shrink-0 sm:text-right">
                          <div className="text-sm font-bold tabular-nums text-emerald-300">
                            Save {formatCredits(rec.savingsCredits)} cr
                          </div>
                          <div className="text-[11px] tabular-nums text-gray-400">
                            {formatApproxUsd(rec.savingsCredits)}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-700/50">
                        <div className="flex items-center gap-1.5 text-xs tabular-nums text-gray-400">
                          <span>Forecast: {formatCredits(effectiveForecastTotal)} cr</span>
                          <ArrowRight className="w-3 h-3 text-gray-500" />
                          <span className="font-semibold text-white">
                            {formatCredits(rec.newForecastTotal)} cr
                          </span>
                        </div>

                        {hasExecutablePatch && (
                          <button
                            type="button"
                            disabled={isApplied}
                            onClick={() => handleApplyRecommendation(rec)}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                              isApplied
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 cursor-default'
                                : 'bg-cyan-600 hover:bg-cyan-500 text-white'
                            }`}
                          >
                            {isApplied ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                Applied (Save below to persist)
                              </>
                            ) : (
                              rec.actionLabel
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            <div className="space-y-3 rounded-xl border border-slate-700/50 bg-slate-800/40 p-4">
              <div className="flex items-start gap-2 text-sm font-medium text-white">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <p>{t('savingsLead')}</p>
              </div>
              <ul className="space-y-2 text-sm text-gray-300">
                {videoOn && <li>{t('savingsPrevis')}</li>}
                {videoQuality === 'final' && (
                  <li>{t('savingsFinalWhenPublishing', { gap: formatCredits(finalPremium) })}</li>
                )}
                {videoOn && (videoQuality === 'final' || videoIterations > 1) && (
                  <li>{t('savingsTestDraft')}</li>
                )}
                {videoOn && upscaleGap > 0 && (
                  <li>
                    {t('savingsUpscale', {
                      upscale: formatCredits(upscaleClipCost),
                      final: formatCredits(finalClipCost),
                      gap: formatCredits(upscaleGap),
                    })}
                  </li>
                )}
                {videoOn && upscaleGap < 0 && (
                  <li>
                    {t('savingsUpscaleFinalCheaper', {
                      upscale: formatCredits(upscaleClipCost),
                      final: formatCredits(finalClipCost),
                      gap: formatCredits(Math.abs(upscaleGap)),
                    })}
                  </li>
                )}
                {videoOn && <li>{t('savingsDub')}</li>}
              </ul>
            </div>
          </div>
        )}

        {onSetBudget && (
          <button
            type="button"
            disabled={isSaving || !projectId || scope.beats === 0}
            onClick={handleSetBudget}
            className="w-full px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-cyan-600 hover:from-cyan-600 hover:to-cyan-700 rounded-lg text-white text-sm font-medium transition-all flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            {isSaving
              ? t('saving')
              : `${t('setAsProjectBudget', {
                  credits: formatCredits(effectivePlannedTotal),
                })} (${formatApproxUsd(effectivePlannedTotal)})`}
          </button>
        )}
        {scope.beats === 0 && (
          <p className="text-xs text-amber-300 text-center">{t('noBeatsYet')}</p>
        )}
      </div>
    </div>
  )
}

export default ProductionBudgetManager
