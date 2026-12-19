'use client'

import React, { useEffect, useMemo, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Bot,
  Camera,
  ChevronDown,
  ChevronUp,
  Cloud,
  Globe,
  Sparkles,
  Film,
  Layers,
  Clapperboard,
  Share2,
  Bell,
  ShieldCheck,
  Clock,
  Coins,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Play,
  Sliders,
  PauseCircle,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { FLAG_EMOJIS, getLanguageName } from '@/constants/languages'
import {
  DEFAULT_PRODUCTION_WORKFLOW_TEMPLATES,
  type ProductionWorkflowTemplate,
} from '@/lib/producer/producerProfileService'
import {
  estimateProductionAgentRun,
  groupScenesIntoChapters,
  normalizeProductionStages,
  sceneNeedsWorkForStages,
  summarizeProductionScenes,
  type ProductionBuilderOptions,
  type ProductionCheckpointMode,
  type ProductionNotificationFrequency,
  type ProductionSceneScopeMode,
  type ProductionStageId,
} from '@/lib/production/runProductionAgent'

export const PRODUCTION_AGENT_CONCURRENCY_OPTIONS = [1, 2, 4, 6, 8] as const
export const DEFAULT_PRODUCTION_AGENT_CONCURRENCY = 1
const PRODUCTION_CONCURRENCY_STORAGE_KEY = 'sceneflow.productionAgent.concurrency'

function readStoredProductionConcurrency(fallback: number): number {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = Number(window.localStorage.getItem(PRODUCTION_CONCURRENCY_STORAGE_KEY))
    if (
      Number.isInteger(raw) &&
      (PRODUCTION_AGENT_CONCURRENCY_OPTIONS as readonly number[]).includes(raw)
    ) {
      return raw
    }
  } catch {
    // Ignore storage access failures in private browsing
  }
  return fallback
}

type SceneListAttentionFilter = 'all' | 'needs_work' | 'complete'
import type { VideoGenerationQuality } from '@/lib/video/videoGenerationPolicy'
import { useLiveRateCard } from '@/hooks/useLiveRateCard'

export interface ProductionBuilderLaunchContext {
  scopeMode?: ProductionSceneScopeMode
  sceneIndices?: number[]
  stages?: ProductionStageId[]
  missingOnly?: boolean
  previsIncludeAudio?: boolean
  previsIncludeStills?: boolean
  contextLabel?: string
}

interface ProductionBuilderDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  scenes: any[]
  sceneProductionState?: Record<string, any>
  language?: string
  isRunning?: boolean
  launchContext?: ProductionBuilderLaunchContext | null
  projectBudgetInfo?: {
    clientPriceUsd?: number | null
    creditBudgetCap?: number | null
    creditsUsed?: number | null
  } | null
  onStartProduction: (options: ProductionBuilderOptions) => void
}

interface StageCardMeta {
  id: ProductionStageId
  step: number
  title: string
  subtitle: string
  badge: string
  icon: React.ComponentType<{ className?: string }>
  accentClass: string
}

const STAGE_CARDS: StageCardMeta[] = [
  {
    id: 'previs',
    step: 1,
    title: 'Pre-Vis',
    subtitle: 'Shot Direction, Continuity Plates, Scene Audio & Keyframe Stills',
    badge: 'Foundation',
    icon: Sparkles,
    accentClass: 'border-cyan-500/50 bg-cyan-500/10 text-cyan-200',
  },
  {
    id: 'clips',
    step: 2,
    title: 'Clips',
    subtitle: 'Motion Video Generation + Direction Optimization + Creative Fallback',
    badge: 'AI Motion',
    icon: Film,
    accentClass: 'border-purple-500/50 bg-purple-500/10 text-purple-200',
  },
  {
    id: 'scenes',
    step: 3,
    title: 'Scenes',
    subtitle: 'Per-Scene Multitrack MP4 Renders (Video + Dialogue + SFX + Score)',
    badge: 'Scene Mix',
    icon: Layers,
    accentClass: 'border-indigo-500/50 bg-indigo-500/10 text-indigo-200',
  },
  {
    id: 'master',
    step: 4,
    title: 'Master',
    subtitle: 'Final Cut Master Assembly + Private /s/ Screening Room Link',
    badge: 'Screening Link',
    icon: Share2,
    accentClass: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200',
  },
  {
    id: 'localize',
    step: 5,
    title: 'Localize',
    subtitle: 'Multi-Language Translated Narration & Dialogue Tracks (ES, FR, JA, etc.)',
    badge: 'Global Dubs',
    icon: Globe,
    accentClass: 'border-sky-500/50 bg-sky-500/10 text-sky-200',
  },
  {
    id: 'promo',
    step: 6,
    title: 'Promo',
    subtitle: 'Autonomous Theatrical Trailer Cut, Voiceover Narration & Score',
    badge: 'Premiere Kit',
    icon: Clapperboard,
    accentClass: 'border-amber-500/50 bg-amber-500/10 text-amber-200',
  },
]

const CHECKPOINT_OPTIONS: Array<{
  id: ProductionCheckpointMode
  label: string
  description: string
}> = [
  {
    id: 'autonomous',
    label: 'Full Walk-Away Autonomy',
    description:
      'Runs all selected stages end-to-end without pausing and sends your Screening Room link on completion.',
  },
  {
    id: 'previs_checkpoint',
    label: 'Pre-Vis Director Checkpoint (Recommended)',
    description:
      'Completes Pre-Vis (References, Audio & Stills), sends a Screening Room link, and waits for your 1-click approval before rendering video clips.',
  },
  {
    id: 'scene_checkpoint',
    label: 'Scene-by-Scene Checkpoint',
    description:
      'Pauses after each completed scene so you can inspect takes before the Agent advances to the next scene.',
  },
]

const NOTIFICATION_OPTIONS: Array<{
  id: ProductionNotificationFrequency
  label: string
  description: string
}> = [
  {
    id: 'checkpoints_and_completion',
    label: 'Checkpoints, Policy Escalations & Final Screening Link (Recommended)',
    description:
      'Alerts you when a checkpoint needs sign-off, when Creative Clips rescue a shot, and when your Screening Room link is ready.',
  },
  {
    id: 'phase_milestones',
    label: 'Stage Milestones (Pre-Vis → Clips → Scenes → Master → Promo)',
    description:
      'Sends a progress notification at the completion of each major production stage.',
  },
  {
    id: 'every_scene',
    label: 'Every Scene Completed',
    description:
      'Notifies you after each individual scene finishes building.',
  },
  {
    id: 'completion_only',
    label: 'Final Completion & Screening Link Only',
    description:
      'Silent background execution until the entire production run is ready to screen.',
  },
]

export function ProductionBuilderDialog({
  open,
  onOpenChange,
  scenes,
  sceneProductionState = {},
  language = 'en',
  isRunning = false,
  launchContext = null,
  projectBudgetInfo = null,
  onStartProduction,
}: ProductionBuilderDialogProps) {
  const [scopeMode, setScopeMode] = useState<ProductionSceneScopeMode>('custom')
  const [selectedChapterId, setSelectedChapterId] = useState<string>('chapter-1')
  const [selectedSceneIndices, setSelectedSceneIndices] = useState<number[]>([])
  const [sceneFilter, setSceneFilter] = useState<SceneListAttentionFilter>('all')
  const [autoTrackIncompleteScenes, setAutoTrackIncompleteScenes] = useState<boolean>(true)
  const [stages, setStages] = useState<ProductionStageId[]>([
    'previs',
    'clips',
    'scenes',
    'master',
  ])
  const [quality, setQuality] = useState<VideoGenerationQuality>('draft')
  const [concurrency, setConcurrency] = useState<number>(DEFAULT_PRODUCTION_AGENT_CONCURRENCY)
  const [missingOnly, setMissingOnly] = useState<boolean>(true)
  const [optimizeShotDirection, setOptimizeShotDirection] = useState<boolean>(true)
  const [autoRerunFailedShots, setAutoRerunFailedShots] = useState<boolean>(true)
  const [creativeClipPolicyFallback, setCreativeClipPolicyFallback] =
    useState<boolean>(true)
  const [checkpointMode, setCheckpointMode] =
    useState<ProductionCheckpointMode>('autonomous')
  const [notificationFrequency, setNotificationFrequency] =
    useState<ProductionNotificationFrequency>('checkpoints_and_completion')
  const [mintScreeningLink, setMintScreeningLink] = useState<boolean>(true)
  const [previsIncludeAudio, setPrevisIncludeAudio] = useState<boolean>(true)
  const [previsIncludeStills, setPrevisIncludeStills] = useState<boolean>(true)
  const [showAutonomyOptions, setShowAutonomyOptions] = useState<boolean>(false)
  const [preVideoQaGate, setPreVideoQaGate] = useState<boolean>(true)
  const [respectArchivalDeliveryFormat, setRespectArchivalDeliveryFormat] = useState<boolean>(true)
  const [budgetSoftPausePct, setBudgetSoftPausePct] = useState<number>(80)
  const [maxCreativeFallbackSharePct, setMaxCreativeFallbackSharePct] = useState<number>(35)
  const [targetLanguages, setTargetLanguages] = useState<string[]>([])
  const [runOnServer, setRunOnServer] = useState<boolean>(true)
  const [workflowTemplateId, setWorkflowTemplateId] = useState<string | undefined>(undefined)
  const [workflowTemplates, setWorkflowTemplates] = useState<ProductionWorkflowTemplate[]>([
    ...DEFAULT_PRODUCTION_WORKFLOW_TEMPLATES,
  ])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    fetch('/api/producer/profile', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.success || !data.profile) return
        const custom = Array.isArray(data.profile.workflowTemplates)
          ? (data.profile.workflowTemplates as ProductionWorkflowTemplate[])
          : []
        const defaults = Array.isArray(data.profile.defaultWorkflowTemplates)
          ? (data.profile.defaultWorkflowTemplates as ProductionWorkflowTemplate[])
          : [...DEFAULT_PRODUCTION_WORKFLOW_TEMPLATES]
        setWorkflowTemplates([...custom, ...defaults])
      })
      .catch(() => {
        /* fallback to built-in templates */
      })
    return () => {
      cancelled = true
    }
  }, [open])

  const applyWorkflowTemplate = (tpl: ProductionWorkflowTemplate) => {
    setWorkflowTemplateId(tpl.id)
    setStages(normalizeProductionStages(tpl.stages as ProductionStageId[]))
    setConcurrency(Math.max(1, Math.min(8, tpl.concurrency || 2)))
    setCheckpointMode(
      tpl.checkpointMode === 'unattended'
        ? 'autonomous'
        : tpl.checkpointMode === 'scene_checkpoint'
          ? 'scene_checkpoint'
          : 'previs_checkpoint'
    )
    if (typeof tpl.budgetSoftPausePct === 'number') setBudgetSoftPausePct(tpl.budgetSoftPausePct)
    if (typeof tpl.maxCreativeFallbackSharePct === 'number') {
      setMaxCreativeFallbackSharePct(tpl.maxCreativeFallbackSharePct)
    }
    setPreVideoQaGate(tpl.preVideoQaGate !== false)
    setRespectArchivalDeliveryFormat(tpl.respectArchivalDeliveryFormat !== false)
    if (Array.isArray(tpl.targetLanguages)) setTargetLanguages(tpl.targetLanguages)
    if (typeof tpl.autoPublishScreeningRoom === 'boolean') {
      setMintScreeningLink(tpl.autoPublishScreeningRoom)
    }
  }

  const { rateCard } = useLiveRateCard()

  const chapters = useMemo(() => groupScenesIntoChapters(scenes), [scenes])

  const sceneSummaries = useMemo(
    () =>
      summarizeProductionScenes(scenes, sceneProductionState, language).map((summary) => {
        const rawScene = scenes[summary.sceneIndex]
        const hasRefs = Boolean(
          (Array.isArray(rawScene?.characters) && rawScene.characters.length > 0) ||
            (Array.isArray(rawScene?.dialogue) && rawScene.dialogue.length > 0) ||
            rawScene?.location ||
            rawScene?.locationRefId ||
            rawScene?.imageUrl ||
            (Array.isArray(rawScene?.beats) &&
              rawScene.beats.some(
                (b: any) =>
                  (Array.isArray(b?.characterIds) && b.characterIds.length > 0) ||
                  Boolean(b?.locationRefId)
              ))
        )
        return { ...summary, hasReferences: hasRefs }
      }),
    [scenes, sceneProductionState, language]
  )

  const getIncompleteIndicesFor = (
    targetStages: ProductionStageId[],
    includeAudio: boolean,
    includeStills: boolean
  ): number[] =>
    sceneSummaries
      .filter((s) =>
        sceneNeedsWorkForStages(s, {
          stages: targetStages,
          previsIncludeAudio: includeAudio,
          previsIncludeStills: includeStills,
        })
      )
      .map((s) => s.sceneIndex)

  const incompleteSceneIndexSet = useMemo(
    () =>
      new Set(
        getIncompleteIndicesFor(stages, previsIncludeAudio, previsIncludeStills)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sceneSummaries, stages, previsIncludeAudio, previsIncludeStills]
  )

  // Initialize scope, scenes, and stages atomically when dialog opens so
  // contextual launches never get overwritten by a secondary scopeMode effect.
  useEffect(() => {
    if (!open) return
    const allIndices = scenes.map((_, i) => i)
    setConcurrency(readStoredProductionConcurrency(DEFAULT_PRODUCTION_AGENT_CONCURRENCY))
    setSceneFilter('all')

    if (!launchContext) {
      const defaultStages: ProductionStageId[] = ['previs', 'clips', 'scenes', 'master']
      const incomplete = getIncompleteIndicesFor(defaultStages, true, true)
      setStages(defaultStages)
      setPrevisIncludeAudio(true)
      setPrevisIncludeStills(true)
      setMissingOnly(true)
      setScopeMode('custom')
      setAutoTrackIncompleteScenes(true)
      setSelectedSceneIndices(incomplete)
      setShowAutonomyOptions(false)
      return
    }

    const nextStages =
      Array.isArray(launchContext.stages) && launchContext.stages.length > 0
        ? normalizeProductionStages(launchContext.stages)
        : (['previs', 'clips', 'scenes', 'master'] as ProductionStageId[])
    const nextIncludeAudio = launchContext.previsIncludeAudio !== false
    const nextIncludeStills = launchContext.previsIncludeStills !== false
    const nextMissingOnly =
      typeof launchContext.missingOnly === 'boolean' ? launchContext.missingOnly : true

    setStages(nextStages)
    setPrevisIncludeAudio(nextIncludeAudio)
    setPrevisIncludeStills(nextIncludeStills)
    setMissingOnly(nextMissingOnly)

    const validContextScenes = Array.isArray(launchContext.sceneIndices)
      ? launchContext.sceneIndices.filter((idx) => idx >= 0 && idx < scenes.length)
      : []

    if (validContextScenes.length > 0) {
      setScopeMode('custom')
      setAutoTrackIncompleteScenes(false)
      setSelectedSceneIndices(validContextScenes)
    } else if (launchContext.scopeMode === 'chapter' && chapters.length > 0) {
      const targetChapter =
        chapters.find((c) => c.id === selectedChapterId) || chapters[0]
      setScopeMode('chapter')
      setAutoTrackIncompleteScenes(false)
      setSelectedChapterId(targetChapter.id)
      setSelectedSceneIndices(targetChapter.sceneIndices)
    } else if (!nextMissingOnly) {
      setScopeMode('all')
      setAutoTrackIncompleteScenes(false)
      setSelectedSceneIndices(allIndices)
    } else {
      const incomplete = getIncompleteIndicesFor(nextStages, nextIncludeAudio, nextIncludeStills)
      setScopeMode('custom')
      setAutoTrackIncompleteScenes(true)
      setSelectedSceneIndices(incomplete)
    }

    setShowAutonomyOptions(false)
    // Intentionally initialize only on open / launchContext change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, launchContext])

  const handleConcurrencyChange = (next: number) => {
    setConcurrency(next)
    try {
      window.localStorage.setItem(PRODUCTION_CONCURRENCY_STORAGE_KEY, String(next))
    } catch {
      // Ignore storage access failures
    }
  }

  const handleScopeModeChange = (nextMode: ProductionSceneScopeMode) => {
    setScopeMode(nextMode)
    if (nextMode === 'all') {
      setAutoTrackIncompleteScenes(false)
      setMissingOnly(false)
      setSelectedSceneIndices(scenes.map((_, i) => i))
    } else if (nextMode === 'chapter') {
      setAutoTrackIncompleteScenes(false)
      const targetChapter =
        chapters.find((c) => c.id === selectedChapterId) || chapters[0]
      if (targetChapter) {
        setSelectedChapterId(targetChapter.id)
        setSelectedSceneIndices(targetChapter.sceneIndices)
      }
    } else {
      setAutoTrackIncompleteScenes(true)
      setMissingOnly(true)
      setSelectedSceneIndices(
        getIncompleteIndicesFor(stages, previsIncludeAudio, previsIncludeStills)
      )
    }
  }

  const syncIncompleteIfTracking = (
    nextStages: ProductionStageId[],
    nextAudio: boolean,
    nextStills: boolean
  ) => {
    if (!autoTrackIncompleteScenes) return
    setSelectedSceneIndices(getIncompleteIndicesFor(nextStages, nextAudio, nextStills))
  }

  const toggleStage = (stageId: ProductionStageId) => {
    setStages((prev) => {
      const exists = prev.includes(stageId)
      const next = exists
        ? prev.filter((s) => s !== stageId)
        : normalizeProductionStages([...prev, stageId])
      const resolved = next.length > 0 ? normalizeProductionStages(next) : prev
      syncIncompleteIfTracking(resolved, previsIncludeAudio, previsIncludeStills)
      return resolved
    })
  }

  const applyPreset = (
    preset: 'stills_only' | 'previs_walkaway' | 'full_master' | 'complete_premiere'
  ) => {
    if (preset === 'stills_only') {
      const nextStages: ProductionStageId[] = ['previs']
      setStages(nextStages)
      setPrevisIncludeAudio(false)
      setPrevisIncludeStills(true)
      setCheckpointMode('autonomous')
      setMintScreeningLink(false)
      syncIncompleteIfTracking(nextStages, false, true)
      return
    }
    setPrevisIncludeAudio(true)
    setPrevisIncludeStills(true)
    if (preset === 'previs_walkaway') {
      const nextStages: ProductionStageId[] = ['previs', 'master']
      setStages(nextStages)
      setCheckpointMode('autonomous')
      setMintScreeningLink(true)
      syncIncompleteIfTracking(nextStages, true, true)
    } else if (preset === 'full_master') {
      const nextStages: ProductionStageId[] = ['previs', 'clips', 'scenes', 'master']
      setStages(nextStages)
      setCheckpointMode('previs_checkpoint')
      setMintScreeningLink(true)
      syncIncompleteIfTracking(nextStages, true, true)
    } else {
      const nextStages: ProductionStageId[] = ['previs', 'clips', 'scenes', 'master', 'promo']
      setStages(nextStages)
      setCheckpointMode('autonomous')
      setMintScreeningLink(true)
      syncIncompleteIfTracking(nextStages, true, true)
    }
  }

  const toggleCustomScene = (sceneIdx: number, checked: boolean) => {
    setScopeMode('custom')
    setAutoTrackIncompleteScenes(false)
    setSelectedSceneIndices((prev) => {
      if (checked) return prev.includes(sceneIdx) ? prev : [...prev, sceneIdx]
      return prev.filter((i) => i !== sceneIdx)
    })
  }

  const selectNeedsActionScenes = () => {
    setScopeMode('custom')
    setAutoTrackIncompleteScenes(true)
    setMissingOnly(true)
    setSelectedSceneIndices(
      getIncompleteIndicesFor(stages, previsIncludeAudio, previsIncludeStills)
    )
  }

  const builderOptions: ProductionBuilderOptions = useMemo(
    () => ({
      scopeMode,
      chapterId: scopeMode === 'chapter' ? selectedChapterId : undefined,
      selectedSceneIndices,
      stages: normalizeProductionStages(stages),
      previsIncludeAudio,
      previsIncludeStills,
      quality,
      language,
      missingOnly,
      concurrency,
      executionProfile: concurrency === 1 ? 'sequential' : 'adaptive',
      optimizeShotDirection,
      autoRerunFailedShots,
      creativeClipPolicyFallback,
      checkpointMode,
      notificationFrequency,
      mintScreeningLink,
      preVideoQaGate,
      respectArchivalDeliveryFormat,
      budgetSoftPausePct: budgetSoftPausePct > 0 ? budgetSoftPausePct : undefined,
      budgetHardStopPct: 100,
      maxCreativeFallbackSharePct:
        maxCreativeFallbackSharePct < 100 ? maxCreativeFallbackSharePct : undefined,
      targetLanguages: stages.includes('localize') ? targetLanguages : undefined,
      workflowTemplateId,
      runOnServer,
    }),
    [
      scopeMode,
      selectedChapterId,
      selectedSceneIndices,
      stages,
      previsIncludeAudio,
      previsIncludeStills,
      quality,
      language,
      missingOnly,
      concurrency,
      optimizeShotDirection,
      autoRerunFailedShots,
      creativeClipPolicyFallback,
      checkpointMode,
      notificationFrequency,
      mintScreeningLink,
      preVideoQaGate,
      respectArchivalDeliveryFormat,
      budgetSoftPausePct,
      maxCreativeFallbackSharePct,
      targetLanguages,
      workflowTemplateId,
      runOnServer,
    ]
  )

  const estimate = useMemo(
    () => estimateProductionAgentRun(sceneSummaries, builderOptions, rateCard),
    [sceneSummaries, builderOptions, rateCard]
  )

  const selectedSceneSet = useMemo(
    () => new Set(selectedSceneIndices),
    [selectedSceneIndices]
  )

  const totalPolicyBlockedInSelection = useMemo(
    () =>
      sceneSummaries
        .filter((s) => selectedSceneSet.has(s.sceneIndex))
        .reduce((sum, s) => sum + s.policyBlockedClipsCount, 0),
    [sceneSummaries, selectedSceneSet]
  )

  const isStillsOnlyRun =
    stages.length === 1 && stages[0] === 'previs' && previsIncludeStills && !previsIncludeAudio
  const isAudioOnlyRun =
    stages.length === 1 && stages[0] === 'previs' && previsIncludeAudio && !previsIncludeStills
  const isClipsOnlyRun = stages.length === 1 && stages[0] === 'clips'
  const includesClips = stages.includes('clips')
  const selectedCheckpointMeta =
    CHECKPOINT_OPTIONS.find((o) => o.id === checkpointMode) ?? CHECKPOINT_OPTIONS[0]
  const selectedNotificationMeta =
    NOTIFICATION_OPTIONS.find((o) => o.id === notificationFrequency) ?? NOTIFICATION_OPTIONS[0]

  const primaryActionLabel = useMemo(() => {
    const count = selectedSceneIndices.length
    const sceneSuffix = count > 0 ? ` (${count} ${count === 1 ? 'Scene' : 'Scenes'})` : ''
    if (isStillsOnlyRun) return `Generate Stills${sceneSuffix}`
    if (isAudioOnlyRun) return `Generate Audio${sceneSuffix}`
    if (isClipsOnlyRun) return `Generate Clips${sceneSuffix}`
    return `Launch Production Agent${sceneSuffix}`
  }, [selectedSceneIndices.length, isStillsOnlyRun, isAudioOnlyRun, isClipsOnlyRun])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-hidden flex flex-col bg-slate-950 border-slate-800 text-slate-100 shadow-2xl">
        <DialogHeader className="shrink-0 border-b border-slate-800/80 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <DialogTitle className="flex items-center gap-2.5 text-lg sm:text-xl font-bold text-white">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500 to-purple-600 text-slate-950 shadow-md">
                <Bot className="w-5 h-5 text-white" />
              </span>
              <span>Production Agent</span>
              <span className="text-xs font-medium text-slate-400">· Multi-Scene Builder</span>
              {launchContext?.contextLabel && (
                <span className="ml-1 inline-flex items-center rounded-full bg-cyan-500/15 border border-cyan-500/35 px-2 py-0.5 text-[11px] font-semibold text-cyan-200">
                  {launchContext.contextLabel}
                </span>
              )}
            </DialogTitle>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              <Clock className="w-3 h-3" />
              Est. ~{estimate.estimatedAutonomousMinutes} min
            </span>
          </div>
          <DialogDescription className="text-slate-400 text-xs sm:text-sm mt-1">
            Automate stills, audio, motion clips, and final renders across selected scenes or the full project. For single-scene shot-by-shot runs, you can also use the Stills, Audio, and Clips Agents inside each scene tab.
          </DialogDescription>
        </DialogHeader>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto space-y-4 py-4 pr-1">
          {/* 1. What to Build (Presets + Stages) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                1. What to Build
              </span>
              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                <span>{FLAG_EMOJIS[language] ?? '🌐'}</span>
                <span>{getLanguageName(language)} Stream</span>
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
              <button
                type="button"
                disabled={isRunning}
                onClick={() => applyPreset('stills_only')}
                title="Generate Continuity References & Keyframe Stills only (no audio or video clips)"
                className={cn(
                  'rounded-xl border p-2.5 text-left transition-all',
                  isStillsOnlyRun
                    ? 'border-amber-400 bg-amber-500/15 shadow-sm'
                    : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-amber-300 flex items-center gap-1">
                    <Camera className="w-3.5 h-3.5" />
                    Stills Only
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 mt-1 leading-snug">
                  References &amp; shot stills only
                </p>
              </button>

              <button
                type="button"
                disabled={isRunning}
                onClick={() => applyPreset('previs_walkaway')}
                title="Build Direction, Continuity References, Audio, Stills, and a Pre-Vis Screening Link"
                className={cn(
                  'rounded-xl border p-2.5 text-left transition-all',
                  stages.length === 2 &&
                    stages.includes('previs') &&
                    stages.includes('master') &&
                    previsIncludeAudio &&
                    previsIncludeStills
                    ? 'border-cyan-400 bg-cyan-500/15 shadow-sm'
                    : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-cyan-300">
                    ⚡ Pre-Vis Cut
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 mt-1 leading-snug">
                  Audio + Stills + Screening link
                </p>
              </button>

              <button
                type="button"
                disabled={isRunning}
                onClick={() => applyPreset('full_master')}
                title="Build Pre-Vis, pause for optional checkpoint, then render Clips, Scene MP4s, and Master Cut"
                className={cn(
                  'rounded-xl border p-2.5 text-left transition-all',
                  stages.length === 4 &&
                    stages.includes('previs') &&
                    stages.includes('clips') &&
                    stages.includes('scenes') &&
                    stages.includes('master')
                    ? 'border-purple-400 bg-purple-500/15 shadow-sm'
                    : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-purple-300">
                    🎬 Full Film
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 mt-1 leading-snug">
                  Pre-Vis + Clips + Master cut
                </p>
              </button>

              <button
                type="button"
                disabled={isRunning}
                onClick={() => applyPreset('complete_premiere')}
                title="Build everything including the Autonomous Promotional Trailer and /s/ Screening Link"
                className={cn(
                  'rounded-xl border p-2.5 text-left transition-all',
                  stages.length === 5
                    ? 'border-emerald-400 bg-emerald-500/15 shadow-sm'
                    : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-emerald-300">
                    🚀 Premiere Kit
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 mt-1 leading-snug">
                  All 5 stages + Promo trailer
                </p>
              </button>
            </div>

            {/* 5 Selectable Stage Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {STAGE_CARDS.map((card) => {
                const Icon = card.icon
                const active = stages.includes(card.id)
                return (
                  <button
                    key={card.id}
                    type="button"
                    disabled={isRunning}
                    onClick={() => toggleStage(card.id)}
                    title={`${card.title}: ${card.subtitle}`}
                    className={cn(
                      'flex flex-col justify-between rounded-xl border p-2.5 text-left transition-all',
                      active
                        ? card.accentClass
                        : 'border-slate-800 bg-slate-900/40 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="inline-flex items-center gap-1 text-xs font-bold">
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          {card.step}. {card.title}
                        </span>
                        <Checkbox
                          checked={active}
                          disabled={isRunning}
                          className="pointer-events-none h-3.5 w-3.5"
                        />
                      </div>
                      <p className="text-[10px] leading-snug opacity-85 line-clamp-2">
                        {card.subtitle}
                      </p>
                    </div>
                    <span className="mt-1.5 inline-block text-[9px] font-bold uppercase tracking-wider opacity-75">
                      {card.badge}
                    </span>
                  </button>
                )
              })}
            </div>

            {stages.includes('previs') && (
              <div className="mt-2.5 flex flex-wrap items-center gap-3 rounded-lg border border-cyan-500/20 bg-cyan-500/5 px-3 py-2 text-xs">
                <span className="font-semibold text-cyan-200">Pre-Vis Tasks:</span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-200">
                  <Checkbox
                    checked={previsIncludeStills}
                    disabled={isRunning}
                    onCheckedChange={(checked) => {
                      const next = Boolean(checked)
                      if (!next && !previsIncludeAudio) return
                      setPrevisIncludeStills(next)
                      syncIncompleteIfTracking(stages, previsIncludeAudio, next)
                    }}
                    className="h-3.5 w-3.5"
                  />
                  <span>Continuity References &amp; Keyframe Stills</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-200">
                  <Checkbox
                    checked={previsIncludeAudio}
                    disabled={isRunning}
                    onCheckedChange={(checked) => {
                      const next = Boolean(checked)
                      if (!next && !previsIncludeStills) return
                      setPrevisIncludeAudio(next)
                      syncIncompleteIfTracking(stages, next, previsIncludeStills)
                    }}
                    className="h-3.5 w-3.5"
                  />
                  <span>Audio (Dialogue, Narration, SFX)</span>
                </label>
              </div>
            )}
          </div>

          {/* 2. Scene Selection Control (mirroring Stills Agent's shot picker) */}
          {(() => {
            const incompleteCount = incompleteSceneIndexSet.size
            const completeCount = Math.max(0, sceneSummaries.length - incompleteCount)
            const visibleSummaries = sceneSummaries.filter((s) => {
              const needsWork = incompleteSceneIndexSet.has(s.sceneIndex)
              if (sceneFilter === 'needs_work') return needsWork
              if (sceneFilter === 'complete') return !needsWork
              return true
            })

            return (
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      2. Select Scenes ({selectedSceneIndices.length} of {scenes.length} Selected)
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Completed scenes are unchecked by default so they won&apos;t be re-run unless you select them.
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 overflow-hidden">
                    {(
                      [
                        ['custom', `Incomplete (${incompleteCount})`],
                        ['all', `All Scenes (${scenes.length})`],
                        ['chapter', `By Chapter (${chapters.length})`],
                      ] as Array<[ProductionSceneScopeMode, string]>
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        disabled={isRunning}
                        onClick={() => handleScopeModeChange(mode)}
                        className={cn(
                          'px-2.5 py-1 text-xs font-semibold transition-colors',
                          scopeMode === mode
                            ? 'bg-cyan-500 text-slate-950'
                            : 'text-slate-300 hover:bg-slate-800'
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {scopeMode === 'chapter' && chapters.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {chapters.map((chapter) => {
                      const isSelected = chapter.id === selectedChapterId
                      return (
                        <button
                          key={chapter.id}
                          type="button"
                          disabled={isRunning}
                          onClick={() => {
                            setSelectedChapterId(chapter.id)
                            setAutoTrackIncompleteScenes(false)
                            setSelectedSceneIndices(chapter.sceneIndices)
                          }}
                          className={cn(
                            'rounded-lg border p-2.5 text-left transition-all',
                            isSelected
                              ? 'border-cyan-400 bg-cyan-500/15 text-white'
                              : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                          )}
                        >
                          <div className="text-xs font-bold">{chapter.label}</div>
                          <div className="text-[11px] text-cyan-300/90 mt-0.5">
                            {chapter.subtitle}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950/80 p-0.5">
                      {(
                        [
                          ['all', `All (${sceneSummaries.length})`],
                          ['needs_work', `Needs Work (${incompleteCount})`],
                          ['complete', `Complete (${completeCount})`],
                        ] as Array<[SceneListAttentionFilter, string]>
                      ).map(([filterKey, label]) => (
                        <button
                          key={filterKey}
                          type="button"
                          disabled={isRunning}
                          onClick={() => setSceneFilter(filterKey)}
                          className={cn(
                            'rounded px-2 py-0.5 text-[10px] font-medium transition-colors',
                            sceneFilter === filterKey
                              ? 'bg-slate-700 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={selectNeedsActionScenes}
                        className="text-amber-300 hover:underline font-medium disabled:opacity-50"
                      >
                        Select Incomplete
                      </button>
                      <span className="text-slate-600">·</span>
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => {
                          setScopeMode('all')
                          setAutoTrackIncompleteScenes(false)
                          setSelectedSceneIndices(scenes.map((_, i) => i))
                        }}
                        className="text-cyan-300 hover:underline font-medium disabled:opacity-50"
                      >
                        Select All
                      </button>
                      <span className="text-slate-600">·</span>
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => {
                          setScopeMode('custom')
                          setAutoTrackIncompleteScenes(false)
                          setSelectedSceneIndices([])
                        }}
                        className="text-slate-400 hover:underline disabled:opacity-50"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  {incompleteCount === 0 && selectedSceneIndices.length === 0 && (
                    <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>
                        All scenes are already complete for the selected stages. Check specific scenes below (and uncheck &ldquo;Only Build Missing Assets&rdquo;) if you want to regenerate them.
                      </span>
                    </div>
                  )}

                  <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                    {visibleSummaries.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-4">
                        No scenes match this filter.
                      </p>
                    ) : (
                      visibleSummaries.map((s) => {
                        const checked = selectedSceneSet.has(s.sceneIndex)
                        const isCompleteForStages = !incompleteSceneIndexSet.has(s.sceneIndex)
                        return (
                          <label
                            key={s.sceneId}
                            className={cn(
                              'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 cursor-pointer transition-colors',
                              checked
                                ? 'border-cyan-500/40 bg-slate-900/90 hover:bg-slate-900'
                                : isCompleteForStages
                                  ? 'border-slate-800/70 bg-slate-950/40 opacity-75 hover:opacity-100 hover:bg-slate-900/60'
                                  : 'border-slate-800 bg-slate-950/70 hover:bg-slate-900'
                            )}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Checkbox
                                checked={checked}
                                onCheckedChange={(v) =>
                                  toggleCustomScene(s.sceneIndex, v === true)
                                }
                                disabled={isRunning}
                              />
                              <span className="text-xs font-semibold text-slate-200 truncate">
                                Scene {s.sceneNumber}: {s.heading}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0 text-[10px]">
                              {isCompleteForStages && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/35 text-emerald-300 font-semibold">
                                  Complete ✓
                                </span>
                              )}
                              <span
                                className={cn(
                                  'px-1.5 py-0.5 rounded',
                                  s.hasAudio
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : 'bg-slate-800 text-slate-400'
                                )}
                              >
                                Audio {s.hasAudio ? '✓' : '…'}
                              </span>
                              <span
                                className={cn(
                                  'px-1.5 py-0.5 rounded',
                                  s.missingStillsCount === 0
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : 'bg-amber-500/15 text-amber-300'
                                )}
                              >
                                Stills {s.totalStillsCount - s.missingStillsCount}/{s.totalStillsCount}
                              </span>
                              <span
                                className={cn(
                                  'px-1.5 py-0.5 rounded',
                                  s.completedClipsCount >= s.totalClipsCount
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : 'bg-purple-500/15 text-purple-300'
                                )}
                              >
                                Clips {s.completedClipsCount}/{s.totalClipsCount}
                              </span>
                            </div>
                          </label>
                        )
                      })
                    )}
                  </div>
                </div>
              </div>
            )
          })()}

          {/* 3. Quality, Concurrent Runs & Run Options */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-cyan-400" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  3. Quality, Concurrency &amp; Run Options
                </span>
              </div>
              <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 overflow-hidden">
                {(['draft', 'final'] as VideoGenerationQuality[]).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    disabled={isRunning}
                    onClick={() => setQuality(tier)}
                    className={cn(
                      'px-2.5 py-1 text-xs font-semibold transition-colors',
                      quality === tier
                        ? 'bg-purple-500 text-white'
                        : 'text-slate-300 hover:bg-slate-800'
                    )}
                  >
                    {tier === 'draft' ? 'Draft (Fast)' : 'Final (Master)'}
                  </button>
                ))}
              </div>
            </div>

            {/* Concurrent Runs selector — matches Stills Agent & Clips Agent */}
            <div className="rounded-lg border border-cyan-500/25 bg-slate-950/70 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-white">Concurrent Runs</span>
                  <span className="ml-2 text-[11px] font-medium text-cyan-300">
                    {concurrency === 1
                      ? 'Single-shot · Safest for unattended walk-away runs'
                      : `Up to ${concurrency} parallel (auto-steps down on 429)`}
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label="Production Agent concurrent runs"
                  className="inline-flex rounded-md border border-cyan-600/40 overflow-hidden"
                >
                  {PRODUCTION_AGENT_CONCURRENCY_OPTIONS.map((value) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={concurrency === value}
                      disabled={isRunning}
                      onClick={() => handleConcurrencyChange(value)}
                      className={cn(
                        'px-2.5 py-1 text-xs font-medium tabular-nums transition-colors disabled:opacity-50',
                        concurrency === value
                          ? 'bg-cyan-600 text-white'
                          : 'bg-transparent text-cyan-200/80 hover:bg-cyan-900/30'
                      )}
                    >
                      {value === 1 ? '1 (Safest)' : String(value)}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                {concurrency === 1
                  ? 'Runs 1 generation at a time sequentially across your selected scenes — avoids 429 rate limits so you can step away and review progress later.'
                  : `Runs up to ${concurrency} generations concurrently per scene — faster when API quotas are high, automatically stepping down to 1 if 429 rate limits occur.`}
              </p>
            </div>

            {includesClips && totalPolicyBlockedInSelection > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {totalPolicyBlockedInSelection} shot{totalPolicyBlockedInSelection === 1 ? '' : 's'} in your selection previously hit a content policy block. The Production Agent will automatically optimize their shot direction and escalate to Creative Clips if needed.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex items-start gap-2.5 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 cursor-pointer hover:border-slate-700">
                <Checkbox
                  checked={missingOnly}
                  onCheckedChange={(v) => setMissingOnly(v === true)}
                  disabled={isRunning}
                  className="mt-0.5"
                />
                <div className="text-xs">
                  <div className="font-semibold text-white">
                    Only Build Missing Assets
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                    Preserves approved takes, audio tracks, and stills already generated.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2.5 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 cursor-pointer hover:border-slate-700">
                <Checkbox
                  checked={mintScreeningLink}
                  onCheckedChange={(v) => setMintScreeningLink(v === true)}
                  disabled={isRunning}
                  className="mt-0.5"
                />
                <div className="text-xs">
                  <div className="font-semibold text-white">
                    Create Screening Room Review Link
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                    Generates a direct Screening Room link when the run completes.
                  </p>
                </div>
              </label>

              {includesClips && (
                <>
                  <label className="flex items-start gap-2.5 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 cursor-pointer hover:border-slate-700">
                    <Checkbox
                      checked={optimizeShotDirection}
                      onCheckedChange={(v) => setOptimizeShotDirection(v === true)}
                      disabled={isRunning}
                      className="mt-0.5"
                    />
                    <div className="text-xs">
                      <div className="font-semibold text-white">
                        Optimize Shot Direction
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        Rewrites thin or policy-flagged shot direction for framing and safety compliance.
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 cursor-pointer hover:border-slate-700">
                    <Checkbox
                      checked={autoRerunFailedShots}
                      onCheckedChange={(v) => setAutoRerunFailedShots(v === true)}
                      disabled={isRunning}
                      className="mt-0.5"
                    />
                    <div className="text-xs">
                      <div className="font-semibold text-white">
                        Auto-Rerun Failed Shots
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        Automatically retries failed clip renders with backoff and updated direction.
                      </p>
                    </div>
                  </label>

                  <label className="sm:col-span-2 flex items-start gap-2.5 rounded-lg border border-cyan-500/30 bg-cyan-950/20 p-2.5 cursor-pointer hover:border-cyan-500/50">
                    <Checkbox
                      checked={creativeClipPolicyFallback}
                      onCheckedChange={(v) => setCreativeClipPolicyFallback(v === true)}
                      disabled={isRunning}
                      className="mt-0.5"
                    />
                    <div className="text-xs">
                      <div className="font-semibold text-cyan-200 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
                        Use Creative Clips on Persistent Policy Blocks
                      </div>
                      <p className="text-[11px] text-cyan-100/75 mt-0.5 leading-snug">
                        If a dramatic shot still triggers content policies after direction optimization, automatically render it with Creative Clips (Frame-to-Video).
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-950/15 p-2.5 cursor-pointer hover:border-emerald-500/50">
                    <Checkbox
                      checked={preVideoQaGate}
                      onCheckedChange={(v) => setPreVideoQaGate(v === true)}
                      disabled={isRunning}
                      className="mt-0.5"
                    />
                    <div className="text-xs">
                      <div className="font-semibold text-emerald-200">
                        Pre-Video Keyframe QA Gate
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        Quarantines continuity/frame defects before burning expensive video credits.
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 rounded-lg border border-purple-500/30 bg-purple-950/15 p-2.5 cursor-pointer hover:border-purple-500/50">
                    <Checkbox
                      checked={respectArchivalDeliveryFormat}
                      onCheckedChange={(v) => setRespectArchivalDeliveryFormat(v === true)}
                      disabled={isRunning}
                      className="mt-0.5"
                    />
                    <div className="text-xs">
                      <div className="font-semibold text-purple-200">
                        Preserve Archival / Ken Burns Beats
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        Keeps archival photo beats as crisp Ken Burns instead of burning AI video credits.
                      </p>
                    </div>
                  </label>
                </>
              )}

              {/* Provider Workflow Templates & Margin Guardrails */}
              <div className="sm:col-span-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-purple-300">
                    Provider Workflow Presets
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-cyan-200 cursor-pointer">
                    <Checkbox
                      checked={runOnServer}
                      onCheckedChange={(v) => setRunOnServer(v === true)}
                      disabled={isRunning}
                    />
                    <Cloud className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Server-Durable (Safe to close tab)</span>
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {workflowTemplates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      disabled={isRunning}
                      onClick={() => applyWorkflowTemplate(tpl)}
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors',
                        workflowTemplateId === tpl.id
                          ? 'border-purple-400 bg-purple-500/25 text-white'
                          : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                      )}
                    >
                      {tpl.name}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2 rounded bg-slate-900/70 px-2.5 py-1.5 border border-slate-800">
                    <span className="text-slate-300">Budget Soft Pause</span>
                    <select
                      value={budgetSoftPausePct}
                      disabled={isRunning}
                      onChange={(e) => setBudgetSoftPausePct(Number(e.target.value))}
                      className="bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-white text-[11px]"
                    >
                      <option value={0}>Off</option>
                      <option value={75}>At 75% of cap</option>
                      <option value={80}>At 80% of cap</option>
                      <option value={90}>At 90% of cap</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded bg-slate-900/70 px-2.5 py-1.5 border border-slate-800">
                    <span className="text-slate-300">Creative Fallback Cap</span>
                    <select
                      value={maxCreativeFallbackSharePct}
                      disabled={isRunning}
                      onChange={(e) => setMaxCreativeFallbackSharePct(Number(e.target.value))}
                      className="bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-white text-[11px]"
                    >
                      <option value={100}>Unlimited</option>
                      <option value={25}>Max 25% of shots</option>
                      <option value={35}>Max 35% of shots</option>
                      <option value={50}>Max 50% of shots</option>
                    </select>
                  </div>
                </div>
              </div>

              {stages.includes('localize') && (
                <div className="sm:col-span-2 rounded-lg border border-sky-500/35 bg-sky-950/20 p-2.5 space-y-2">
                  <div className="text-[11px] font-bold text-sky-200 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5" />
                    Target Localization Languages
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {['es', 'fr', 'pt', 'de', 'ja', 'ko', 'zh', 'ar', 'hi'].map((code) => {
                      const active = targetLanguages.includes(code)
                      return (
                        <button
                          key={code}
                          type="button"
                          disabled={isRunning}
                          onClick={() =>
                            setTargetLanguages((prev) =>
                              prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
                            )
                          }
                          className={cn(
                            'rounded-full border px-2.5 py-0.5 text-[11px] font-medium uppercase',
                            active
                              ? 'border-sky-400 bg-sky-500/25 text-white'
                              : 'border-slate-700 bg-slate-900 text-slate-300'
                          )}
                        >
                          {FLAG_EMOJIS[code] || ''} {getLanguageName(code) || code}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 4. Collapsible Checkpoints & Notifications */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAutonomyOptions((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-slate-900/80 transition-colors"
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <PauseCircle className="w-4 h-4 text-purple-400 shrink-0" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Checkpoints &amp; Notifications
                </span>
                <span className="text-[11px] text-slate-400 truncate">
                  {selectedCheckpointMeta.label.replace(' (Recommended)', '')} ·{' '}
                  {selectedNotificationMeta.label.replace(' (Recommended)', '')}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-300 shrink-0">
                {showAutonomyOptions ? 'Hide' : 'Customize'}
                {showAutonomyOptions ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </span>
            </button>

            {showAutonomyOptions && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 border-t border-slate-800/80">
                {/* Director Checkpoints */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <PauseCircle className="w-3.5 h-3.5 text-purple-400" />
                    <span className="text-xs font-bold text-slate-200">
                      Director Checkpoints
                    </span>
                  </div>
                  <div className="space-y-2">
                    {CHECKPOINT_OPTIONS.map((opt) => (
                      <label
                        key={opt.id}
                        onClick={() => !isRunning && setCheckpointMode(opt.id)}
                        className={cn(
                          'block rounded-lg border p-2.5 cursor-pointer transition-all',
                          checkpointMode === opt.id
                            ? 'border-purple-400 bg-purple-500/15'
                            : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-white">
                            {opt.label}
                          </span>
                          <span
                            className={cn(
                              'w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0',
                              checkpointMode === opt.id
                                ? 'border-purple-400 bg-purple-400 text-slate-950'
                                : 'border-slate-600'
                            )}
                          >
                            {checkpointMode === opt.id && (
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-950" />
                            )}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                          {opt.description}
                        </p>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Notification Frequency */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Bell className="w-3.5 h-3.5 text-amber-400" />
                    <span className="text-xs font-bold text-slate-200">
                      Notification Frequency
                    </span>
                  </div>
                  <div className="space-y-2">
                    {NOTIFICATION_OPTIONS.map((opt) => (
                      <label
                        key={opt.id}
                        onClick={() => !isRunning && setNotificationFrequency(opt.id)}
                        className={cn(
                          'block rounded-lg border p-2.5 cursor-pointer transition-all',
                          notificationFrequency === opt.id
                            ? 'border-amber-400 bg-amber-500/15'
                            : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-white">
                            {opt.label}
                          </span>
                          <span
                            className={cn(
                              'w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0',
                              notificationFrequency === opt.id
                                ? 'border-amber-400 bg-amber-400 text-slate-950'
                                : 'border-slate-600'
                            )}
                          >
                            {notificationFrequency === opt.id && (
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-950" />
                            )}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                          {opt.description}
                        </p>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Summary Bar: Credits + Estimated Time */}
          <div className="rounded-xl border border-cyan-500/30 bg-gradient-to-r from-slate-900 via-cyan-950/30 to-purple-950/30 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold text-cyan-300">
                  <Coins className="w-4 h-4" />
                  <span>
                    Estimated Budget: ~{estimate.credits.total.toLocaleString()} Credits
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300">
                  {stages.includes('previs') && (
                    <span>
                      Pre-Vis ({estimate.stillsToGenerate} stills
                      {estimate.audioScenesToGenerate > 0
                        ? ` · ${estimate.audioScenesToGenerate} audio`
                        : ''}
                      ): ~{estimate.credits.previs.toLocaleString()} cr
                    </span>
                  )}
                  {stages.includes('clips') && (
                    <span>Clips ({estimate.clipsToGenerate}): ~{estimate.credits.clips.toLocaleString()} cr</span>
                  )}
                  {stages.includes('scenes') && (
                    <span>Scenes: ~{estimate.credits.scenes.toLocaleString()} cr</span>
                  )}
                  {stages.includes('master') && (
                    <span>Master: ~{estimate.credits.master.toLocaleString()} cr</span>
                  )}
                  {stages.includes('localize') && (estimate.credits.localize ?? 0) > 0 && (
                    <span>Localize: ~{(estimate.credits.localize ?? 0).toLocaleString()} cr</span>
                  )}
                  {stages.includes('promo') && (
                    <span>Promo: ~{estimate.credits.promo.toLocaleString()} cr</span>
                  )}
                </div>
                {projectBudgetInfo &&
                  (Number(projectBudgetInfo.creditBudgetCap || 0) > 0 ||
                    Number(projectBudgetInfo.clientPriceUsd || 0) > 0) && (() => {
                    const spent = Number(projectBudgetInfo.creditsUsed || 0)
                    const cap = Number(projectBudgetInfo.creditBudgetCap || 0)
                    const projectedTotalCr = spent + estimate.credits.total
                    const clientPrice = Number(projectBudgetInfo.clientPriceUsd || 0)
                    const projectedCostUsd = projectedTotalCr * 0.01
                    const projectedMarginUsd = clientPrice - projectedCostUsd
                    const projectedMarginPct =
                      clientPrice > 0 ? Math.round((projectedMarginUsd / clientPrice) * 100) : null
                    const exceedsCap = cap > 0 && projectedTotalCr > cap
                    return (
                      <div
                        className={cn(
                          'mt-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] flex flex-wrap items-center gap-x-3 gap-y-1',
                          exceedsCap
                            ? 'border-rose-500/45 bg-rose-950/35 text-rose-200'
                            : 'border-emerald-500/35 bg-emerald-950/25 text-emerald-200'
                        )}
                      >
                        {cap > 0 && (
                          <span>
                            Cap: <strong>{projectedTotalCr.toLocaleString()}</strong> /{' '}
                            {cap.toLocaleString()} cr {exceedsCap ? '(Exceeds Cap!)' : ''}
                          </span>
                        )}
                        {clientPrice > 0 && projectedMarginPct !== null && (
                          <span>
                            Projected Net Margin:{' '}
                            <strong>
                              ${projectedMarginUsd.toFixed(0)} ({projectedMarginPct}%)
                            </strong>{' '}
                            on ${clientPrice.toLocaleString()} order
                          </span>
                        )}
                      </div>
                    )
                  })()}
              </div>

              <div className="text-right">
                <div className="text-xs font-bold text-emerald-300">
                  Est. Runtime: ~{estimate.estimatedAutonomousMinutes} min
                </div>
                <div className="text-[11px] text-slate-400">
                  Runs in background — track progress in the live dock
                </div>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="shrink-0 border-t border-slate-800/80 pt-3 flex flex-col sm:flex-row sm:justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {selectedSceneIndices.length} scene{selectedSceneIndices.length === 1 ? '' : 's'} ·{' '}
              {stages.length} stage{stages.length === 1 ? '' : 's'} selected
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isRunning}
              className="border-slate-700 hover:bg-slate-800"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isRunning || selectedSceneIndices.length === 0 || stages.length === 0}
              onClick={() => onStartProduction(builderOptions)}
              className="bg-gradient-to-r from-cyan-500 to-purple-600 hover:from-cyan-400 hover:to-purple-500 text-white font-bold shadow-lg"
            >
              {isRunning ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Production Agent Running…
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 mr-2" />
                  {primaryActionLabel} →
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
export default ProductionBuilderDialog
