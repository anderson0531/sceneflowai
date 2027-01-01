'use client'

import React, { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Coins,
  Film,
  Globe,
  Languages,
  Loader2,
  Mic,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tag,
  Volume2,
  X,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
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
import { Input } from '@/components/ui/Input'
import { GroupedLanguageSelector } from '@/components/vision/GroupedLanguageSelector'
import type { SceneProductionData } from '@/components/vision/scene-production/types'
import { FLAG_EMOJIS } from '@/constants/languages'
import { getLanguageDisplayName } from '@/lib/publish/buildLanguageAudioTrack'
import {
  isMasterStreamLanguage,
  normalizeStreamLanguage,
  resolveProjectMasterLanguage,
} from '@/lib/scene/languageClipVersions'
import type { ActiveLanguageShotMethod } from '@/lib/scene/languageShotLocalize'
import type { ProjectStream } from '@/lib/streams/projectStreams'
import {
  buildMultilanguagePlan,
  type HybridShotClassification,
  type HybridStrategyPreset,
  type MultilanguagePlan,
  type RegenResolutionPolicy,
  type TimingHeadroomBadge,
} from '@/lib/streams/hybridShotClassifier'
import {
  MULTILANGUAGE_AGENT_PACKS,
  QUICK_PICK_LANGUAGES,
  assessLanguageCoverage,
  assessMultilanguageProjectReadiness,
  normalizeMultilanguageBatchList,
  type MultilanguageAgentMode,
  type MultilanguageAgentOptions,
  type MultilanguageLanguageCoverage,
} from '@/lib/production/multilanguageAgent'
import { cn } from '@/lib/utils'

export interface MultilanguageAgentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId?: string
  projectMetadata?: Record<string, unknown> | null
  scenes: unknown[]
  sceneProductionState?: Record<string, SceneProductionData>
  streams?: ProjectStream[]
  initialLanguages?: string[]
  initialMode?: MultilanguageAgentMode
  isRunning?: boolean
  onStart: (options: MultilanguageAgentOptions) => void | Promise<void>
  onHybridJobStarted?: (jobId: string, plan: MultilanguagePlan) => void
}

type PlannerWorkflowId = 'hybrid_cinema' | 'budget_dub_only' | 'full_native_regen' | 'previs_dialogue_audio'

interface WorkflowCardMeta {
  id: PlannerWorkflowId
  title: string
  badge: string
  description: string
  detail: string
  icon: React.ComponentType<{ className?: string }>
  isHybridVideo: boolean
}

const WORKFLOW_CARDS: WorkflowCardMeta[] = [
  {
    id: 'hybrid_cinema',
    title: 'Hybrid Cinema (15s)',
    badge: 'Recommended · Best Quality/Cost',
    description:
      'Regenerates on-camera dialogue clips in 15s Omni for native lip-sync; dubs V.O., off-screen & action shots.',
    detail: 'Zero dual-voice echo · 1.15× max dub audio cap · saves 50–70% vs full regen.',
    icon: Sparkles,
    isHybridVideo: true,
  },
  {
    id: 'budget_dub_only',
    title: 'Budget Dub Only',
    badge: '0 Video Regen Credits',
    description:
      'Retains all 15s Master clips, separates background stems, and aligns dubbed voices cleanly within 15s handles.',
    detail: '15s handle expansion → ≥0.85× gentle video → ≤1.15× audio tempo cap.',
    icon: Languages,
    isHybridVideo: true,
  },
  {
    id: 'full_native_regen',
    title: 'Full Native Regen',
    badge: 'Max Localization',
    description:
      'Regenerates every spoken & signage shot natively in 15s Omni while preserving silent establishing shots.',
    detail: 'Best for hero trailers and flagship multilingual releases.',
    icon: Film,
    isHybridVideo: true,
  },
  {
    id: 'previs_dialogue_audio',
    title: 'Pre-Vis / 4K Audio Only',
    badge: 'No Video Clips Needed',
    description:
      'Translates script dialogue, narration cues & captions and synthesizes multi-voice tracks for Pre-Vis.',
    detail: 'Ready immediately in Screening Room & Pre-Vis player.',
    icon: Volume2,
    isHybridVideo: false,
  },
]

const RESOLUTION_OPTIONS: Array<{ value: RegenResolutionPolicy; label: string; hint: string }> = [
  { value: 'match_master', label: 'Match Master (Recommended)', hint: 'Same resolution as Master clips' },
  { value: '720p', label: '720p Draft', hint: '~210 cr / 15s clip' },
  { value: '1080p', label: '1080p Final', hint: '~312 cr / 15s clip' },
  { value: '4k', label: '4K Native', hint: '~627 cr / 15s clip' },
  { value: '360p', label: '360p Fast', hint: '~70 cr / 15s clip' },
]

function classificationMeta(cls: HybridShotClassification): { label: string; className: string } {
  switch (cls) {
    case 'on_camera_dialogue':
      return {
        label: 'On-Camera Dialogue',
        className: 'border-violet-500/40 bg-violet-500/15 text-violet-200',
      }
    case 'off_screen_or_vo_dialogue':
      return {
        label: 'Off-Screen / V.O.',
        className: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200',
      }
    case 'signage_or_title':
      return {
        label: 'Signage / Title',
        className: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
      }
    case 'live_studio_or_upload_or_archival':
      return {
        label: 'Locked Upload',
        className: 'border-slate-600 bg-slate-800/80 text-slate-300',
      }
    default:
      return {
        label: 'Silent Action',
        className: 'border-zinc-700 bg-zinc-800/70 text-zinc-400',
      }
  }
}

function headroomMeta(badge: TimingHeadroomBadge): { label: string; className: string } {
  switch (badge) {
    case 'native_regen':
      return { label: 'Native 15s', className: 'text-violet-300 bg-violet-500/15 border-violet-500/30' }
    case 'silent_master':
      return { label: 'Silent Master', className: 'text-zinc-400 bg-zinc-800/70 border-zinc-700' }
    case 'fits':
      return { label: 'Fits 1.00×', className: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30' }
    case 'handle_expand':
      return { label: '15s Handle 1.00×', className: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30' }
    case 'gentle_slow':
      return { label: 'Video 0.85×+', className: 'text-cyan-300 bg-cyan-500/15 border-cyan-500/30' }
    case 'audio_fit':
      return { label: 'Audio ≤1.15×', className: 'text-blue-300 bg-blue-500/15 border-blue-500/30' }
    case 'tight':
      return { label: 'Tight (Push/Trim)', className: 'text-amber-300 bg-amber-500/15 border-amber-500/30' }
  }
}

function statusBadgeMeta(coverage: MultilanguageLanguageCoverage) {
  if (coverage.status === 'ready') {
    return {
      label: `${coverage.readyScenes}/${coverage.totalScenesWithSpeech} Ready`,
      cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200',
    }
  }
  if (coverage.status === 'partial') {
    const missingTotal =
      coverage.missingDialogueLines + coverage.missingNarrationCues + coverage.missingLegacyNarration
    return {
      label: `${coverage.readyScenes}/${coverage.totalScenesWithSpeech} · ${missingTotal} left`,
      cls: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
    }
  }
  return {
    label: coverage.totalScenesWithSpeech > 0 ? 'Not generated' : 'No speech',
    cls: 'border-zinc-700 bg-zinc-800/70 text-zinc-400',
  }
}

export function MultilanguageAgentDialog({
  open,
  onOpenChange,
  projectId,
  projectMetadata,
  scenes,
  sceneProductionState = {},
  streams = [],
  initialLanguages,
  initialMode,
  isRunning = false,
  onStart,
  onHybridJobStarted,
}: MultilanguageAgentDialogProps) {
  const masterLanguage = useMemo(
    () => resolveProjectMasterLanguage(projectMetadata),
    [projectMetadata]
  )

  const readiness = useMemo(
    () =>
      assessMultilanguageProjectReadiness({
        scenes,
        sceneProductionState,
        streams,
      }),
    [scenes, sceneProductionState, streams]
  )

  const canRunHybridVideo = Boolean(projectId && readiness.totalSegments > 0)

  const defaultWorkflow: PlannerWorkflowId = useMemo(() => {
    if (initialMode === 'previs_dialogue_audio') return 'previs_dialogue_audio'
    if (initialMode === 'full_motion_dub') return 'budget_dub_only'
    if (initialMode === 'full_motion_clips') return 'hybrid_cinema'
    return canRunHybridVideo ? 'hybrid_cinema' : 'previs_dialogue_audio'
  }, [initialMode, canRunHybridVideo])

  const [step, setStep] = useState<1 | 2>(1)
  const [workflow, setWorkflow] = useState<PlannerWorkflowId>(defaultWorkflow)
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(() => {
    const seed = initialLanguages?.length
      ? initialLanguages
      : masterLanguage === 'en'
        ? ['es', 'ja', 'ar']
        : ['en', 'es', 'ja']
    return normalizeMultilanguageBatchList(seed).filter(
      (l) => !isMasterStreamLanguage(l, masterLanguage)
    )
  })
  const [includeSignageRegen, setIncludeSignageRegen] = useState(false)
  const [resolutionPolicy, setResolutionPolicy] = useState<RegenResolutionPolicy>('match_master')
  const [missingOnly, setMissingOnly] = useState(true)
  const [concurrency, setConcurrency] = useState<number>(4)
  const [includeNarrationCues, setIncludeNarrationCues] = useState(true)
  const [includeCaptionsAndLabels, setIncludeCaptionsAndLabels] = useState(true)
  const [autoCreateStreams, setAutoCreateStreams] = useState(true)
  const [includePromoNarration, setIncludePromoNarration] = useState(true)
  const [shotMethodOverrides, setShotMethodOverrides] = useState<
    Record<string, ActiveLanguageShotMethod>
  >({})
  const [signageOverrides, setSignageOverrides] = useState<Record<string, string>>({})
  const [expandedScenes, setExpandedScenes] = useState<Record<string, boolean>>({})
  const [submittingHybrid, setSubmittingHybrid] = useState(false)

  useEffect(() => {
    if (!open) return
    setStep(1)
    setWorkflow(defaultWorkflow)
    if (initialLanguages && initialLanguages.length > 0) {
      setSelectedLanguages(
        normalizeMultilanguageBatchList(initialLanguages).filter(
          (l) => !isMasterStreamLanguage(l, masterLanguage)
        )
      )
    }
  }, [open, initialLanguages, defaultWorkflow, masterLanguage])

  const displayedLanguageOptions = useMemo(() => {
    const baseList =
      masterLanguage === 'en'
        ? QUICK_PICK_LANGUAGES
        : ['en', ...QUICK_PICK_LANGUAGES]
    const combined = new Set<string>([...baseList, ...selectedLanguages])
    for (const l of readiness.configuredLanguages) {
      combined.add(normalizeStreamLanguage(l))
    }
    return Array.from(combined).filter((l) => !isMasterStreamLanguage(l, masterLanguage))
  }, [selectedLanguages, readiness.configuredLanguages, masterLanguage])

  const coverageByLang = useMemo(() => {
    const map = new Map<string, MultilanguageLanguageCoverage>()
    for (const code of displayedLanguageOptions) {
      map.set(
        code,
        assessLanguageCoverage({
          scenes,
          language: code,
          streams,
        })
      )
    }
    return map
  }, [displayedLanguageOptions, scenes, streams])

  const activePreset: HybridStrategyPreset =
    workflow === 'budget_dub_only'
      ? 'budget_dub_only'
      : workflow === 'full_native_regen'
        ? 'full_native_regen'
        : 'hybrid_cinema'

  const hybridPlan = useMemo<MultilanguagePlan>(() => {
    return buildMultilanguagePlan({
      projectMetadata,
      scenes: (scenes || []) as Array<Record<string, unknown>>,
      sceneProductions: sceneProductionState,
      targetLanguages: selectedLanguages,
      preset: activePreset,
      includeSignageRegen,
      resolutionPolicy,
      missingOnly,
      concurrency,
      shotMethodOverrides,
      signageOverrides,
    })
  }, [
    projectMetadata,
    scenes,
    sceneProductionState,
    selectedLanguages,
    activePreset,
    includeSignageRegen,
    resolutionPolicy,
    missingOnly,
    concurrency,
    shotMethodOverrides,
    signageOverrides,
  ])

  const toggleLanguage = (rawCode: string) => {
    if (!rawCode?.trim()) return
    const code = normalizeStreamLanguage(rawCode)
    if (!code || isMasterStreamLanguage(code, masterLanguage)) return
    setSelectedLanguages((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    )
  }

  const applyPack = (packLanguages: string[]) => {
    const filtered = packLanguages
      .map((l) => normalizeStreamLanguage(l))
      .filter((l) => !isMasterStreamLanguage(l, masterLanguage))
    setSelectedLanguages((prev) => {
      const allAlreadySelected = filtered.every((l) => prev.includes(l))
      if (allAlreadySelected) {
        return prev.filter((l) => !filtered.includes(l))
      }
      return normalizeMultilanguageBatchList([...prev, ...filtered]).filter(
        (l) => !isMasterStreamLanguage(l, masterLanguage)
      )
    })
  }

  const setShotMethod = (segmentId: string, method: ActiveLanguageShotMethod) => {
    setShotMethodOverrides((prev) => ({ ...prev, [segmentId]: method }))
  }

  const setSceneAllMethod = (sceneId: string, method: ActiveLanguageShotMethod | 'reset') => {
    const scenePlan = hybridPlan.scenes.find((s) => s.sceneId === sceneId)
    if (!scenePlan) return
    setShotMethodOverrides((prev) => {
      const next = { ...prev }
      for (const sh of scenePlan.shots) {
        if (method === 'reset') {
          delete next[sh.segmentId]
        } else {
          next[sh.segmentId] = method
        }
      }
      return next
    })
  }

  const isHybridVideoMode = workflow !== 'previs_dialogue_audio' && canRunHybridVideo

  const handlePrimaryAction = async () => {
    if (selectedLanguages.length === 0 || isRunning || submittingHybrid) return

    if (isHybridVideoMode && step === 1) {
      // Open first scene expanded by default for immediate visual review
      if (hybridPlan.scenes.length > 0 && Object.keys(expandedScenes).length === 0) {
        setExpandedScenes({ [hybridPlan.scenes[0]!.sceneId]: true })
      }
      setStep(2)
      return
    }

    if (isHybridVideoMode && step === 2 && projectId) {
      setSubmittingHybrid(true)
      try {
        const res = await fetch('/api/streams/localize/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId,
            targetLanguages: selectedLanguages,
            preset: activePreset,
            includeSignageRegen,
            resolutionPolicy,
            missingOnly,
            concurrency,
            shotMethodOverrides,
            signageOverrides,
          }),
        })
        const data = (await res.json().catch(() => ({}))) as {
          jobId?: string
          plan?: MultilanguagePlan
          error?: string
        }
        if (!res.ok || !data.jobId) {
          throw new Error(data.error || `Failed to start multilanguage build (HTTP ${res.status})`)
        }
        toast.success(
          `Building ${selectedLanguages.length} localized stream${selectedLanguages.length === 1 ? '' : 's'} autonomously in the cloud — you can safely close this dialog or tab.`
        )
        onHybridJobStarted?.(data.jobId, data.plan ?? hybridPlan)
        onOpenChange(false)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to start multilanguage build')
      } finally {
        setSubmittingHybrid(false)
      }
      return
    }

    // Legacy Pre-Vis / Audio-Only direct execution path
    const legacyMode: MultilanguageAgentMode =
      workflow === 'budget_dub_only'
        ? 'full_motion_dub'
        : workflow === 'full_native_regen' || workflow === 'hybrid_cinema'
          ? 'full_motion_clips'
          : 'previs_dialogue_audio'
    onOpenChange(false)
    void onStart({
      languages: selectedLanguages,
      mode: legacyMode,
      missingOnly,
      includeNarrationCues,
      includeCaptionsAndLabels,
      autoCreateStreams,
      includePromoNarration: readiness.promoSceneCount > 0 ? includePromoNarration : false,
      concurrencyProfile: concurrency >= 3 ? 'standard' : 'safe',
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden bg-slate-950 border-slate-800 text-slate-100">
        <DialogHeader className="px-6 pt-5 pb-4 shrink-0 border-b border-slate-800 bg-gradient-to-r from-cyan-950/35 via-slate-950 to-violet-950/35">
          <div className="flex items-start justify-between gap-3">
            <div>
              <DialogTitle className="text-lg font-semibold text-white flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500 to-violet-600 text-white">
                  <Languages className="w-4 h-4" />
                </span>
                Multilanguage Stream Planner
                {isHybridVideoMode && (
                  <span className="ml-1 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-medium text-cyan-200">
                    Step {step} of 2 · {step === 1 ? 'Strategy & Languages' : 'Review Shot Plan'}
                  </span>
                )}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-400 mt-1">
                {step === 1
                  ? 'Plan 15s Hybrid Multilanguage Streams — regenerate on-camera dialogue & optional signage while dubbing off-screen and action shots over your 15s Master handles.'
                  : 'Review per-shot Regenerate vs Dub assignments, adjust signage text, and approve for fully autonomous concurrent server execution.'}
              </DialogDescription>
            </div>
          </div>

          {/* Detected Master Stream & Baseline Strip */}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-0.5 text-cyan-200 font-medium">
              <span>{FLAG_EMOJIS[masterLanguage] ?? '🌐'}</span>
              Master: {getLanguageDisplayName(masterLanguage)} · {hybridPlan.masterResolution.toUpperCase()}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900/90 px-2.5 py-0.5 text-slate-200">
              <Sparkles className="w-3 h-3 text-cyan-300" />
              {readiness.totalStoryScenes} Scenes
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900/90 px-2.5 py-0.5 text-slate-200">
              <Mic className="w-3 h-3 text-indigo-300" />
              {readiness.totalDialogueLines} Dialogue
              {readiness.totalNarrationCues > 0 ? ` · ${readiness.totalNarrationCues} Narration` : ''}
            </span>
            {readiness.totalSegments > 0 && (
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium',
                  readiness.hasBaselineFullMotion
                    ? 'border-violet-500/40 bg-violet-500/15 text-violet-200'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                )}
              >
                <Film className="w-3 h-3" />
                Master Clips: {readiness.clipsReadySegments}/{readiness.totalSegments}
              </span>
            )}
            {hybridPlan.totals.signageShotsDetected > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-amber-200">
                <Tag className="w-3 h-3" />
                {hybridPlan.totals.signageShotsDetected} Signage Shot{hybridPlan.totals.signageShotsDetected === 1 ? '' : 's'}
              </span>
            )}
          </div>
        </DialogHeader>

        {step === 1 ? (
          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-5">
            {/* 1. Hybrid Localization Strategy */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  1. Hybrid Localization Strategy
                </h3>
                <span className="text-[11px] text-cyan-300">
                  Clean 2-way model: Regenerate Clip vs Dub Master (≤1.15× audio cap)
                </span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {WORKFLOW_CARDS.map((card) => {
                  const Icon = card.icon
                  const disabledCard = card.isHybridVideo && !canRunHybridVideo
                  const active = workflow === card.id
                  return (
                    <button
                      key={card.id}
                      type="button"
                      disabled={disabledCard}
                      data-testid={`multilang-mode-${card.id}`}
                      onClick={() => {
                        setWorkflow(card.id)
                        setShotMethodOverrides({})
                      }}
                      className={cn(
                        'flex flex-col items-start rounded-xl border p-3 text-left transition-all',
                        disabledCard && 'opacity-45 cursor-not-allowed',
                        active
                          ? 'border-cyan-400/70 bg-cyan-500/10 ring-1 ring-cyan-400/30'
                          : 'border-slate-800 bg-slate-900/50 hover:border-slate-700 hover:bg-slate-900'
                      )}
                    >
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 text-xs font-semibold mb-1.5',
                          active ? 'text-white' : 'text-slate-200'
                        )}
                      >
                        <Icon className={cn('w-3.5 h-3.5', active ? 'text-cyan-300' : 'text-slate-400')} />
                        {card.title}
                      </span>
                      <span
                        className={cn(
                          'mb-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium border',
                          active
                            ? 'border-cyan-500/40 bg-cyan-500/20 text-cyan-200'
                            : 'border-slate-700 bg-slate-800/80 text-slate-400'
                        )}
                      >
                        {card.badge}
                      </span>
                      <p className="text-[11px] leading-snug text-slate-300">{card.description}</p>
                      <p className="mt-1.5 text-[10px] leading-snug text-slate-500">{card.detail}</p>
                    </button>
                  )
                })}
              </div>
            </section>

            {/* 2. Target Languages */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  2. Target Languages ({selectedLanguages.length} selected · excluding Master {masterLanguage.toUpperCase()})
                </h3>
                <GroupedLanguageSelector
                  value=""
                  onValueChange={(code) => toggleLanguage(code)}
                  filterCodes={undefined}
                  intent="generate"
                  size="sm"
                  showFlags
                  placeholder="+ Add any of 70+ languages"
                  className="border-indigo-500/40 bg-indigo-950/30 text-indigo-100"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {MULTILANGUAGE_AGENT_PACKS.map((pack) => {
                  const packLangs = pack.languages.filter(
                    (l) => !isMasterStreamLanguage(l, masterLanguage)
                  )
                  const isSelected =
                    packLangs.length > 0 && packLangs.every((l) => selectedLanguages.includes(l))
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() => applyPack(packLangs)}
                      title={pack.description}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors',
                        isSelected
                          ? 'border-violet-400/70 bg-violet-500/20 text-violet-100'
                          : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white'
                      )}
                    >
                      {isSelected ? <Check className="w-3 h-3 text-violet-300" /> : <Plus className="w-3 h-3 text-slate-400" />}
                      <span>{pack.label}</span>
                    </button>
                  )
                })}
              </div>

              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {displayedLanguageOptions.map((code) => {
                  const selected = selectedLanguages.includes(code)
                  const coverage = coverageByLang.get(code)
                  const badge = coverage ? statusBadgeMeta(coverage) : null
                  const flag = FLAG_EMOJIS[code] ?? '🌐'
                  return (
                    <button
                      key={code}
                      type="button"
                      data-testid={`multilang-lang-${code}`}
                      onClick={() => toggleLanguage(code)}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-all',
                        selected
                          ? 'border-cyan-500/60 bg-cyan-500/10 text-white'
                          : 'border-slate-800/90 bg-slate-900/40 text-slate-300 hover:border-slate-700'
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={cn(
                            'flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px]',
                            selected
                              ? 'border-cyan-400 bg-cyan-500 text-slate-950 font-bold'
                              : 'border-slate-700 bg-slate-950'
                          )}
                        >
                          {selected ? <Check className="w-3 h-3" /> : null}
                        </span>
                        <span className="text-sm leading-none">{flag}</span>
                        <div className="min-w-0">
                          <p className="text-xs font-medium truncate">{getLanguageDisplayName(code)}</p>
                          <p className="text-[10px] font-mono uppercase text-slate-500">{code}</p>
                        </div>
                      </div>
                      {badge && (
                        <span
                          className={cn(
                            'shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-medium',
                            badge.cls
                          )}
                        >
                          {badge.label}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>

              {selectedLanguages.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                    Queued:
                  </span>
                  {selectedLanguages.map((code) => (
                    <span
                      key={code}
                      className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[11px] font-medium text-cyan-100"
                    >
                      <span>{FLAG_EMOJIS[code] ?? '🌐'}</span>
                      <span>{getLanguageDisplayName(code)}</span>
                      <button
                        type="button"
                        onClick={() => toggleLanguage(code)}
                        aria-label={`Remove ${getLanguageDisplayName(code)}`}
                        className="ml-0.5 rounded-full hover:bg-cyan-400/20 p-0.5 text-cyan-200"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </section>

            {/* 3. Resolution, Signage & Parallelism */}
            <section className="rounded-xl border border-slate-800 bg-slate-900/45 p-3.5 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                3. Quality, Signage &amp; Concurrency Controls
              </h3>

              {isHybridVideoMode ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
                      <Checkbox
                        checked={includeSignageRegen}
                        onCheckedChange={(checked) => {
                          setIncludeSignageRegen(Boolean(checked))
                          setShotMethodOverrides({})
                        }}
                        className="mt-0.5"
                      />
                      <span>
                        <strong className="block font-medium text-white">
                          Localize On-Screen Signage &amp; Titles ({hybridPlan.totals.signageShotsDetected} detected)
                        </strong>
                        <span className="text-[11px] text-slate-400">
                          Optional: regenerate shots with visible signs, screens, or titles in the target language.
                        </span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
                      <Checkbox
                        checked={missingOnly}
                        onCheckedChange={(checked) => setMissingOnly(Boolean(checked))}
                        className="mt-0.5"
                      />
                      <span>
                        <strong className="block font-medium text-white">
                          Skip Already Localized Assets (Missing Only)
                        </strong>
                        <span className="text-[11px] text-slate-400">
                          Reuses existing localized clips, Demucs stems, and dubbed audio tracks.
                        </span>
                      </span>
                    </label>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 pt-2 border-t border-slate-800/80">
                    <div>
                      <span className="block text-[11px] font-medium text-slate-300 mb-1.5">
                        Regenerated Clip Resolution
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {RESOLUTION_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setResolutionPolicy(opt.value)}
                            title={opt.hint}
                            className={cn(
                              'rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors',
                              resolutionPolicy === opt.value
                                ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-100'
                                : 'border-slate-700 text-slate-400 hover:text-white'
                            )}
                          >
                            {opt.value === 'match_master'
                              ? `Match Master (${hybridPlan.masterResolution.toUpperCase()})`
                              : opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="block text-[11px] font-medium text-slate-300 mb-1.5">
                        Server Parallelism (Clips + Cloud Run)
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {([
                          [4, 'Fast Parallel (4×)'],
                          [2, 'Balanced (2×)'],
                          [1, 'Safe Sequential (1×)'],
                        ] as const).map(([val, lbl]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setConcurrency(val)}
                            className={cn(
                              'rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors',
                              concurrency === val
                                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                                : 'border-slate-700 text-slate-400 hover:text-white'
                            )}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
                    <Checkbox
                      checked={missingOnly}
                      onCheckedChange={(checked) => setMissingOnly(Boolean(checked))}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="block font-medium text-white">Skip completed audio (Missing Only)</strong>
                      <span className="text-[11px] text-slate-400">
                        Preserves existing recordings so re-runs only fill gaps.
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
                    <Checkbox
                      checked={includeNarrationCues}
                      onCheckedChange={(checked) => setIncludeNarrationCues(Boolean(checked))}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="block font-medium text-white">Synthesize Narration Overlays</strong>
                      <span className="text-[11px] text-slate-400">
                        Translates &amp; generates audio for Narration cues ({readiness.totalNarrationCues}).
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
                    <Checkbox
                      checked={includeCaptionsAndLabels}
                      onCheckedChange={(checked) => setIncludeCaptionsAndLabels(Boolean(checked))}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="block font-medium text-white">Translate Captions &amp; Overlays</strong>
                      <span className="text-[11px] text-slate-400">
                        Populates Screening Room subtitles and beat captions.
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
                    <Checkbox
                      checked={autoCreateStreams}
                      onCheckedChange={(checked) => setAutoCreateStreams(Boolean(checked))}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="block font-medium text-white">Create Language Stream Drafts</strong>
                      <span className="text-[11px] text-slate-400">
                        Registers streams in Production Streams &amp; Screening Room.
                      </span>
                    </span>
                  </label>
                  {readiness.promoSceneCount > 0 && (
                    <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer sm:col-span-2">
                      <Checkbox
                        checked={includePromoNarration}
                        onCheckedChange={(checked) => setIncludePromoNarration(Boolean(checked))}
                        className="mt-0.5"
                      />
                      <span>
                        <strong className="block font-medium text-white">
                          Also Sync Promo Voiceover ({readiness.promoSceneCount})
                        </strong>
                        <span className="text-[11px] text-slate-400">
                          Translates and synthesizes Promo voiceover cues in all selected languages.
                        </span>
                      </span>
                    </label>
                  )}
                </div>
              )}
            </section>
          </div>
        ) : (
          /* STEP 2: INTERACTIVE SHOT PLAN REVIEW */
          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-4">
            {/* Live Plan Summary & Savings Card */}
            <div className="grid gap-3 sm:grid-cols-4 rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-400">Shot Split (per lang)</p>
                <p className="mt-1 text-sm font-semibold text-white">
                  <span className="text-violet-300">{hybridPlan.totals.regenerateShotsPerLanguage} Regen</span>
                  {' · '}
                  <span className="text-cyan-300">{hybridPlan.totals.dubSpeechShotsPerLanguage} Dub</span>
                  {' · '}
                  <span className="text-slate-400">{hybridPlan.totals.silentMasterShotsPerLanguage} Silent</span>
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  {hybridPlan.totals.pendingVideoGenerations} new 15s clip{hybridPlan.totals.pendingVideoGenerations === 1 ? '' : 's'} across {selectedLanguages.length} lang{selectedLanguages.length === 1 ? '' : 's'}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Coins className="w-3 h-3 text-amber-300" /> Estimated Credits
                </p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {hybridPlan.credits.totalCredits.toLocaleString()} cr
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Clips {hybridPlan.credits.videoRegenCredits} · TTS {hybridPlan.credits.ttsCredits} · Stems/Render {hybridPlan.credits.demucsCredits + hybridPlan.credits.renderCredits}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Zap className="w-3 h-3 text-emerald-300" /> Hybrid Savings
                </p>
                <p className="mt-1 text-sm font-semibold text-emerald-300">
                  {hybridPlan.credits.savingsPercent}% saved
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  -{hybridPlan.credits.savingsCredits.toLocaleString()} cr vs full regen
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-cyan-300" /> Parallel Runtime
                </p>
                <p className="mt-1 text-sm font-semibold text-white">
                  ~{hybridPlan.estimatedMinutes} min
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Autonomous cloud job · safe to close tab
                </p>
              </div>
            </div>

            {/* Scene-by-Scene Collapsible Shot Plan */}
            <div className="space-y-2.5">
              {hybridPlan.scenes.map((scenePlan) => {
                const isOpen = Boolean(expandedScenes[scenePlan.sceneId])
                return (
                  <div
                    key={scenePlan.sceneId}
                    className="rounded-xl border border-slate-800 bg-slate-900/45 overflow-hidden"
                  >
                    <div
                      onClick={() =>
                        setExpandedScenes((prev) => ({
                          ...prev,
                          [scenePlan.sceneId]: !prev[scenePlan.sceneId],
                        }))
                      }
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 cursor-pointer hover:bg-white/[0.02]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="text-xs font-semibold text-white truncate">
                          Scene {scenePlan.sceneNumber}: {scenePlan.heading}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {scenePlan.regenerateCount} Regen · {scenePlan.dubSpeechCount} Dub · {scenePlan.silentReuseCount} Silent
                        </span>
                      </div>
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setSceneAllMethod(scenePlan.sceneId, 'reset')}
                          className="px-2 py-0.5 rounded text-[10px] border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                        >
                          Auto
                        </button>
                        <button
                          type="button"
                          onClick={() => setSceneAllMethod(scenePlan.sceneId, 'double')}
                          className="px-2 py-0.5 rounded text-[10px] border border-cyan-500/30 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20"
                        >
                          All Dub
                        </button>
                        <button
                          type="button"
                          onClick={() => setSceneAllMethod(scenePlan.sceneId, 'regenerate')}
                          className="px-2 py-0.5 rounded text-[10px] border border-violet-500/30 bg-violet-500/10 text-violet-200 hover:bg-violet-500/20"
                        >
                          All Regen
                        </button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="divide-y divide-slate-800/70 border-t border-slate-800/80">
                        {scenePlan.shots.map((shot) => {
                          const clsMeta = classificationMeta(shot.classification)
                          const sampleLang = selectedLanguages[0]
                          const headroom = sampleLang
                            ? shot.timingHeadroomByLanguage[sampleLang]
                            : undefined
                          const hrMeta = headroom ? headroomMeta(headroom.badge) : null
                          return (
                            <div
                              key={shot.segmentId}
                              className="px-3.5 py-2.5 flex flex-col gap-2 bg-slate-950/40"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                  <span className="text-[11px] font-mono font-semibold text-slate-300">
                                    Shot {shot.shotNumber}
                                  </span>
                                  <span
                                    className={cn(
                                      'rounded-full border px-2 py-0.5 text-[10px] font-medium',
                                      clsMeta.className
                                    )}
                                  >
                                    {clsMeta.label}
                                  </span>
                                  {shot.speaker && (
                                    <span className="text-[11px] font-medium text-slate-200">
                                      {shot.speaker}
                                    </span>
                                  )}
                                  <span className="text-[10px] font-mono text-slate-500">
                                    {shot.masterDurationSec}s · {shot.targetResolution.toUpperCase()}
                                  </span>
                                  {hrMeta && (
                                    <span
                                      className={cn(
                                        'rounded border px-1.5 py-0.5 text-[9px] font-mono',
                                        hrMeta.className
                                      )}
                                    >
                                      {hrMeta.label}
                                    </span>
                                  )}
                                </div>

                                {/* Clean 2-Way Toggle: Regenerate | Dub */}
                                <div className="inline-flex items-center rounded-lg border border-slate-800 bg-slate-900 p-0.5">
                                  <button
                                    type="button"
                                    onClick={() => setShotMethod(shot.segmentId, 'regenerate')}
                                    className={cn(
                                      'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-semibold transition-colors',
                                      shot.method === 'regenerate'
                                        ? 'bg-violet-600 text-white'
                                        : 'text-slate-400 hover:text-white'
                                    )}
                                  >
                                    <RefreshCw className="w-2.5 h-2.5" />
                                    Regenerate
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setShotMethod(shot.segmentId, 'double')}
                                    className={cn(
                                      'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-semibold transition-colors',
                                      shot.method === 'double'
                                        ? 'bg-cyan-600 text-white'
                                        : 'text-slate-400 hover:text-white'
                                    )}
                                  >
                                    <Volume2 className="w-2.5 h-2.5" />
                                    Dub Master
                                  </button>
                                </div>
                              </div>

                              {(shot.spokenText || shot.detectedSignage.length > 0) && (
                                <div className="flex flex-wrap items-center justify-between gap-2 pl-1">
                                  {shot.spokenText ? (
                                    <p className="text-[11px] text-slate-400 line-clamp-1">
                                      &ldquo;{shot.spokenText}&rdquo;
                                    </p>
                                  ) : (
                                    <p className="text-[11px] text-amber-300/90">
                                      Signage detected: &ldquo;{shot.detectedSignage.join('", "')}&rdquo;
                                    </p>
                                  )}
                                </div>
                              )}

                              {shot.method === 'regenerate' && shot.detectedSignage.length > 0 && (
                                <div className="flex items-center gap-2 pl-1">
                                  <span className="text-[10px] text-amber-300 shrink-0">
                                    Signage Override:
                                  </span>
                                  <Input
                                    value={signageOverrides[shot.segmentId] ?? ''}
                                    onChange={(e) =>
                                      setSignageOverrides((prev) => ({
                                        ...prev,
                                        [shot.segmentId]: e.target.value,
                                      }))
                                    }
                                    placeholder={`Auto-translate "${shot.detectedSignage[0]}" (optional custom text)`}
                                    className="h-6 text-[11px] bg-slate-900 border-slate-700 text-slate-200"
                                  />
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <DialogFooter className="px-6 py-3.5 shrink-0 border-t border-slate-800 bg-slate-950/90 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-400">
            {selectedLanguages.length === 0 ? (
              'Select at least one target language.'
            ) : isHybridVideoMode ? (
              <span>
                <strong className="text-white">{selectedLanguages.length}</strong> lang
                {selectedLanguages.length === 1 ? '' : 's'} ·{' '}
                <strong className="text-violet-300">
                  {hybridPlan.totals.pendingVideoGenerations} clip regen
                </strong>{' '}
                +{' '}
                <strong className="text-cyan-300">
                  {hybridPlan.totals.dubSpeechShotsPerLanguage * selectedLanguages.length} dubs
                </strong>{' '}
                · <strong className="text-white">{hybridPlan.credits.totalCredits.toLocaleString()} cr</strong>
                {hybridPlan.credits.savingsPercent > 0 && (
                  <span className="ml-1 text-emerald-300">
                    (Save {hybridPlan.credits.savingsPercent}%)
                  </span>
                )}
              </span>
            ) : (
              <span>
                Audio-only localization for{' '}
                <strong className="text-white">{selectedLanguages.length}</strong> language
                {selectedLanguages.length === 1 ? '' : 's'} across {readiness.totalStoryScenes} scenes.
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {step === 2 ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(1)}
                className="border-slate-700 text-slate-300 hover:bg-slate-800"
              >
                <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
                Back
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="border-slate-700 text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </Button>
            )}
            <Button
              type="button"
              data-testid="launch-multilang-agent-btn"
              disabled={selectedLanguages.length === 0 || isRunning || submittingHybrid}
              onClick={() => void handlePrimaryAction()}
              className="bg-gradient-to-r from-cyan-600 to-violet-600 hover:from-cyan-500 hover:to-violet-500 text-white font-semibold"
            >
              {isRunning || submittingHybrid ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  {submittingHybrid ? 'Launching Cloud Build…' : 'Agent Running…'}
                </>
              ) : isHybridVideoMode && step === 1 ? (
                <>
                  Review Shot Plan
                  <ArrowRight className="w-4 h-4 ml-1.5" />
                </>
              ) : isHybridVideoMode && step === 2 ? (
                <>
                  <Globe className="w-4 h-4 mr-1.5" />
                  Approve Plan &amp; Build Streams ({selectedLanguages.length})
                </>
              ) : (
                <>
                  <Globe className="w-4 h-4 mr-1.5" />
                  Run Multi-Language Agent ({selectedLanguages.length})
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default MultilanguageAgentDialog
