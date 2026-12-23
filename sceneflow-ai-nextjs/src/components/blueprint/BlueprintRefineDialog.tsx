'use client'

import { useTranslations } from 'next-intl'

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog'
import { Button } from '../ui/Button'
import { DictationTextarea } from '../ui/DictationTextarea'
import { toast } from 'sonner'
import {
  Loader2,
  Sparkles,
  AlertTriangle,
  CheckSquare,
  Square,
  ChevronDown,
  Wand2,
  Check,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
  Users,
  Eye,
  ExternalLink,
} from 'lucide-react'
import { AgentDockStack, AgentRunDock } from '@/components/vision/AgentRunDock'
import {
  BlueprintDirectorProgressCard,
  buildBlueprintDirectorViewModel,
} from './BlueprintDirectorProgressCard'
import {
  readGuidedReviseTelemetry,
  selectLatestGuidedReviseTelemetry,
  type GuidedReviseProgressTelemetry,
} from '@/lib/treatment/guidedReviseProgress'
import { AudienceDescriptionField } from '@/components/audience/AudienceDescriptionField'
import {
  createAudienceDefinition,
  type AudienceDefinition,
  type BlueprintAudienceRecommendation,
} from '@/lib/types/audienceResonance'
import {
  BLUEPRINT_SECTION_TEMPLATES,
  FIX_SECTION_LABELS,
  type BlueprintSection,
} from '@/lib/constants/blueprint-optimization'
import type { BlueprintChangePlan, FieldDiff } from '@/lib/treatment/blueprintRevisionTypes'
import {
  stripHeavyFieldsFromVariant,
} from '@/lib/treatment/blueprintVariantSanitize'
import {
  mergeRevisionIntoVariant,
} from '@/lib/treatment/blueprintRevisionDiff'
import { trimVariantForPrompt } from '@/lib/treatment/blueprintRevisionPrompts'
import {
  appendFixInstruction,
  fixInstructionForRecommendation,
  formatResonanceFixInstructions,
  removeFixInstruction,
} from '@/lib/treatment/resonanceFixInstructions'
import { readJsonSafe } from '@/lib/readJsonSafe'
import {
  hasBlockingIssue,
  MAX_INTENT_CHARS,
  validateRevisionRequest,
} from '@/lib/treatment/blueprintRequestValidation'
import { ASSISTANT, assistantTitle } from '@/lib/constants/assistant'
import { ASSISTANT_ICON as AssistantIcon } from '@/lib/constants/assistantIcon'
import { useBackgroundJob } from '@/hooks/useBackgroundJob'
import { cn } from '@/lib/utils'
import {
  defaultFormatForIntent,
  resolveContentIntent,
  type ContentIntent,
} from '@/lib/content/contentIntent'
import { resolveVariantArtStyle } from '@/lib/treatment/blueprintFoundation'
import type {
  ClarifySynopsisResult,
  SeriesSynopsisLock,
  SynopsisMessage,
} from '@/lib/series/clarifySynopsis'
import { useContentTranslation } from '@/i18n/content/useContentTranslation'
import {
  buildRefineDiffDisplayFields,
} from '@/i18n/content/buildBlueprintDisplayFields'
import { EMPTY_ENTITY_I18N, type EntityI18n } from '@/i18n/content/entityI18n'

type TreatmentVariant = Record<string, unknown>

type Props = {
  open: boolean
  variant: TreatmentVariant | null
  onClose: () => void
  /** Minimize to background without clearing in-flight studio apply hooks. */
  onMinimize?: () => void
  /** Re-open the dialog from the background Agent Dock or completion toast. */
  onRequestOpen?: () => void
  /** Return false to reject the patch, leaving the dialog open on its preview. */
  onApply: (patch: Record<string, unknown>) => void | boolean
  onRefineApplied?: (diff: FieldDiff[]) => void
  projectId?: string
  resonanceRecommendations?: BlueprintAudienceRecommendation[]
  /** Legacy prop retained for callers; Blueprint Director always balances the full blueprint. */
  initialActiveTab?: string
  onRequestReanalyze?: () => void
  contentIntent?: ContentIntent | null
  contentI18n?: EntityI18n
  /** Language the revision must be authored in. */
  storyLocale?: string
  initialIntent?: string
  rewriteToEnglish?: boolean
  audienceDefinition?: AudienceDefinition | null
  onAudienceDefinitionChange?: (def: AudienceDefinition) => void | Promise<void>
}

const ALL_TEMPLATE_SECTIONS: BlueprintSection[] = [
  'core',
  'story',
  'characters',
  'beats',
  'tone',
]

function DiffPanel({
  diffs,
  contentI18n,
}: {
  diffs: FieldDiff[]
  contentI18n?: EntityI18n
}) {
  const t = useTranslations('blueprint.assistant')
  const fields = useMemo(() => buildRefineDiffDisplayFields(diffs), [diffs])
  const { resolve } = useContentTranslation({
    fields,
    i18n: contentI18n ?? EMPTY_ENTITY_I18N,
    enabled: diffs.length > 0,
  })

  if (diffs.length === 0) {
    return (
      <p className="!mb-0 text-xs text-slate-400 text-center py-6">
        {t('noFieldChanges')}
      </p>
    )
  }
  return (
    <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
      {diffs.map((d, index) => (
        <div
          key={d.field}
          className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-200">{d.label}</span>
            <span className="rounded-md border border-slate-700/70 bg-slate-800/70 px-2 py-0.5 text-[10px] font-medium text-slate-400">
              {FIX_SECTION_LABELS[d.section] || d.section}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-md border border-slate-800/80 bg-slate-950/50 p-2.5 space-y-1">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-rose-400/80">
                {t('before')}
              </span>
              <p className="!mb-0 text-xs text-slate-400 line-clamp-5 whitespace-pre-wrap leading-relaxed">
                {resolve(`refineDiff[${index}].before`).text || d.before || '—'}
              </p>
            </div>
            <div className="rounded-md border border-emerald-500/20 bg-emerald-500/5 p-2.5 space-y-1">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-emerald-400/90">
                {t('after')}
              </span>
              <p className="!mb-0 text-xs text-slate-100 line-clamp-6 whitespace-pre-wrap leading-relaxed">
                {resolve(`refineDiff[${index}].after`).text || d.after || '—'}
              </p>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

export function BlueprintRefineDialog({
  open,
  variant,
  onClose,
  onMinimize,
  onRequestOpen,
  onApply,
  onRefineApplied,
  projectId,
  resonanceRecommendations,
  onRequestReanalyze,
  contentIntent: contentIntentProp,
  contentI18n,
  storyLocale,
  initialIntent,
  rewriteToEnglish = false,
  audienceDefinition,
  onAudienceDefinitionChange,
}: Props) {
  const t = useTranslations('blueprint.assistant')
  const tc = useTranslations('common')
  const [phase, setPhase] = useState<'intent' | 'preview'>('intent')
  const [userIntent, setUserIntent] = useState('')
  const [selectedRecIds, setSelectedRecIds] = useState<Set<string>>(new Set())
  const [selectedTemplateKeys, setSelectedTemplateKeys] = useState<Set<string>>(new Set())
  const [showResonanceRecs, setShowResonanceRecs] = useState(true)
  const [showGuidedRefinements, setShowGuidedRefinements] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [previewVariant, setPreviewVariant] = useState<Record<string, unknown> | null>(null)
  const [changePlan, setChangePlan] = useState<BlueprintChangePlan | null>(null)
  const [diff, setDiff] = useState<FieldDiff[]>([])
  const [liveStepTelemetry, setLiveStepTelemetry] =
    useState<GuidedReviseProgressTelemetry | null>(null)
  const [liveStepProgress, setLiveStepProgress] = useState<number>(0)
  const [startedAtLocal, setStartedAtLocal] = useState<string | null>(null)
  const [dockDismissed, setDockDismissed] = useState(false)
  const [dockNowMs, setDockNowMs] = useState(() => Date.now())

  const openRef = useRef(open)
  openRef.current = open
  const wasOpenRef = useRef(false)
  const maxProgressByJobRef = useRef<{ jobId: string | null; progress: number }>({
    jobId: null,
    progress: 0,
  })

  // Target Audience clarification & confirmation state
  const [audienceDef, setAudienceDef] = useState<AudienceDefinition>(() =>
    createAudienceDefinition({ description: '', source: 'blueprint' })
  )
  const [audienceConfirmed, setAudienceConfirmed] = useState(false)

  // Direction clarification & confirmation state (consistent with SeriesSynopsisIdeation)
  const [directionTurns, setDirectionTurns] = useState<SynopsisMessage[]>([])
  const [proposedDirection, setProposedDirection] = useState<string | null>(null)
  const [lockedDirection, setLockedDirection] = useState<SeriesSynopsisLock | null>(null)
  const [directionReadyToLock, setDirectionReadyToLock] = useState(false)
  const [isClarifyingDirection, setIsClarifyingDirection] = useState(false)
  const [directionError, setDirectionError] = useState<string | null>(null)

  const applyRevisionResult = useCallback(
    (
      patch: Record<string, unknown>,
      resultDiff: FieldDiff[],
      plan: BlueprintChangePlan | null
    ) => {
      if (!variant) return
      const audienceText = (audienceDef.description || '').trim()
      const enrichedPatch: Record<string, unknown> = {
        ...patch,
        ...(audienceText
          ? {
              target_audience: audienceText,
              audienceDefinition: audienceDef,
            }
          : {}),
      }
      const merged = mergeRevisionIntoVariant(variant, enrichedPatch)
      setPreviewVariant(merged)
      setChangePlan(plan)
      setDiff(resultDiff)
      setPhase('preview')
      setDockDismissed(false)
      if (!openRef.current && onRequestOpen) {
        toast.success('Balanced revision ready — review before applying', {
          action: {
            label: 'Review Changes',
            onClick: () => onRequestOpen(),
          },
        })
      } else {
        toast.success('Balanced revision ready — review before applying')
      }
    },
    [variant, audienceDef, onRequestOpen]
  )

  const {
    job: backgroundJob,
    isActive: jobActive,
    track: trackJob,
    cancel: cancelBackgroundJob,
    dismiss: dismissBackgroundJob,
    refresh: refreshBackgroundJob,
  } = useBackgroundJob({
    projectId: projectId ?? '',
    jobType: 'blueprint_guided_revise',
    // Keep polling active even when the dialog is minimized so the floating
    // Agent Dock stays live and background completions surface immediately.
    enabled: !!projectId,
    pollIntervalMs: 2000,
    onCompleted: (job) => {
      setIsGenerating(false)
      setIsCancelling(false)
      setLiveStepProgress(100)
      const result = job.result as {
        patch?: Record<string, unknown>
        diff?: FieldDiff[]
        changePlan?: BlueprintChangePlan
      } | null
      if (result?.patch) {
        applyRevisionResult(
          result.patch,
          result.diff ?? [],
          result.changePlan ?? null
        )
      } else {
        toast.error('Revision completed but returned no changes')
      }
    },
    onFailed: (job) => {
      setIsGenerating(false)
      setIsCancelling(false)
      setLiveStepTelemetry(null)
      setLiveStepProgress(0)
      setStartedAtLocal(null)
      if (job.status === 'cancelled') {
        toast.message('Blueprint revision cancelled')
      } else {
        toast.error(job.error || 'Blueprint revision failed')
      }
    },
  })

  const fullBalanceJobBlocksGenerate = jobActive
  const isRunning = isGenerating || jobActive
  const hasPendingPreview = phase === 'preview' && Boolean(previewVariant)

  const serverTelemetry = useMemo(
    () => readGuidedReviseTelemetry(backgroundJob?.payload),
    [backgroundJob?.payload]
  )

  const effectiveTelemetry = useMemo(
    () => selectLatestGuidedReviseTelemetry(serverTelemetry, liveStepTelemetry),
    [serverTelemetry, liveStepTelemetry]
  )

  const jobId = backgroundJob?.id
  const effectiveReportedProgress = useMemo(() => {
    const key = jobId ?? (isGenerating ? '__starting__' : null)
    if (maxProgressByJobRef.current.jobId !== key) {
      maxProgressByJobRef.current = { jobId: key, progress: 0 }
    }
    const candidate = Math.max(backgroundJob?.progress ?? 0, liveStepProgress)
    if (candidate > maxProgressByJobRef.current.progress) {
      maxProgressByJobRef.current.progress = candidate
    }
    return maxProgressByJobRef.current.progress
  }, [jobId, isGenerating, backgroundJob?.progress, liveStepProgress])

  const effectiveStartedAt =
    effectiveTelemetry?.startedAt ?? backgroundJob?.created_at ?? startedAtLocal

  // Drive the revision forward from the client even while minimized. When a
  // synchronous phase (like `plan` or `finalize`) completes cleanly with
  // `inFlight: false`, immediately chain the next phase in 150ms instead of
  // idling for a 5-second interval.
  useEffect(() => {
    if (!jobActive || !jobId) return

    let cancelled = false
    let inFlight = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const schedule = (ms: number) => {
      if (cancelled) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        void advance()
      }, ms)
    }

    const advance = async () => {
      if (cancelled || inFlight) return
      inFlight = true
      try {
        const res = await fetch('/api/treatment/guided-revise/step', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ jobId }),
        })
        const data = (await res.json().catch(() => null)) as {
          done?: boolean
          inFlight?: boolean
          progress?: number
          telemetry?: GuidedReviseProgressTelemetry
        } | null
        if (cancelled) return

        if (data?.telemetry && typeof data.telemetry === 'object' && 'stage' in data.telemetry) {
          setLiveStepTelemetry(data.telemetry)
        }
        if (typeof data?.progress === 'number') {
          setLiveStepProgress((prev) => Math.max(prev, data.progress!))
        }

        if (data?.done) {
          void refreshBackgroundJob()
          return
        }
        if (res.ok && data && data.inFlight === false) {
          void refreshBackgroundJob()
          schedule(150)
          return
        }
        schedule(4000)
      } catch {
        // The next tick retries; polling still reflects real job state.
        schedule(4000)
      } finally {
        inFlight = false
      }
    }

    void advance()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [jobActive, jobId, refreshBackgroundJob])

  // Keep live elapsed time and ETA ticking on the floating background dock.
  const showBackgroundDock = !open && !dockDismissed && (isRunning || hasPendingPreview)
  useEffect(() => {
    if (!showBackgroundDock || !isRunning) return
    setDockNowMs(Date.now())
    const id = window.setInterval(() => {
      setDockNowMs(Date.now())
    }, 1000)
    return () => window.clearInterval(id)
  }, [showBackgroundDock, isRunning])

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current
    wasOpenRef.current = open
    if (!justOpened) return

    // Re-opening while a background revision is in flight or has a ready
    // preview must preserve progress / diff rather than wiping the run.
    if (isRunning || hasPendingPreview) {
      return
    }

    setPhase('intent')
    setUserIntent(initialIntent ?? '')
    setPreviewVariant(null)
    setChangePlan(null)
    setDiff([])
    setLiveStepTelemetry(null)
    setLiveStepProgress(0)
    setStartedAtLocal(null)
    setSelectedTemplateKeys(new Set())
    setShowGuidedRefinements(false)
    setDirectionTurns([])
    setProposedDirection(null)
    setLockedDirection(null)
    setDirectionReadyToLock(false)
    setDirectionError(null)

    const existingAud =
      audienceDefinition ??
      (variant?.audienceDefinition as AudienceDefinition | undefined) ??
      null
    const initialAudText =
      existingAud?.description ||
      (typeof variant?.target_audience === 'string' ? variant.target_audience : '') ||
      ''
    const resolvedAud = createAudienceDefinition({
      ...(existingAud || {}),
      description: initialAudText,
      source: 'blueprint',
    })
    setAudienceDef(resolvedAud)
    setAudienceConfirmed(Boolean(resolvedAud.aiEnhanced || initialAudText.trim()))

    if (resonanceRecommendations?.length) {
      setSelectedRecIds(new Set(resonanceRecommendations.map((r) => r.id)))
      setShowResonanceRecs(true)
      if (!(initialIntent ?? '').trim() && !rewriteToEnglish) {
        setUserIntent(formatResonanceFixInstructions(resonanceRecommendations))
      }
    } else {
      setSelectedRecIds(new Set())
    }
  }, [
    open,
    isRunning,
    hasPendingPreview,
    initialIntent,
    rewriteToEnglish,
    resonanceRecommendations,
    audienceDefinition,
    variant,
  ])

  const templateSections = useMemo(
    () =>
      ALL_TEMPLATE_SECTIONS.map((s) => ({
        section: s,
        templates: BLUEPRINT_SECTION_TEMPLATES[s] || [],
      })),
    []
  )

  const selectedTemplateLabels = useMemo(() => {
    const labels: string[] = []
    for (const { section, templates } of templateSections) {
      for (const tpl of templates) {
        const key = `${section}:${tpl.id}`
        if (selectedTemplateKeys.has(key) || userIntent.includes(tpl.instruction)) {
          labels.push(tpl.label)
        }
      }
    }
    return labels
  }, [templateSections, selectedTemplateKeys, userIntent])

  const combinedIntent = useMemo(() => {
    const parts: string[] = []
    const baseDirection = lockedDirection?.synopsis?.trim() || userIntent.trim()
    if (baseDirection) parts.push(baseDirection)
    const selectedRecs =
      resonanceRecommendations?.filter((r) => selectedRecIds.has(r.id)) ?? []
    for (const rec of selectedRecs) {
      const fix = fixInstructionForRecommendation(rec)
      if (fix && !baseDirection.includes(fix)) parts.push(fix)
    }
    for (const { section, templates } of templateSections) {
      for (const tpl of templates) {
        const key = `${section}:${tpl.id}`
        if (selectedTemplateKeys.has(key) && !baseDirection.includes(tpl.instruction)) {
          parts.push(tpl.instruction)
        }
      }
    }
    const confirmedAud = (audienceDef.description || '').trim()
    const baselineAud =
      typeof variant?.target_audience === 'string' ? variant.target_audience.trim() : ''
    if (confirmedAud && confirmedAud !== baselineAud) {
      parts.push(`Align the blueprint for target audience: ${confirmedAud}`)
    }
    return parts.join('\n')
  }, [
    lockedDirection,
    userIntent,
    templateSections,
    selectedTemplateKeys,
    resonanceRecommendations,
    selectedRecIds,
    audienceDef.description,
    variant?.target_audience,
  ])

  // All validation below is pure and synchronous, so it can run per keystroke.
  const selectedRecCount = useMemo(
    () => resonanceRecommendations?.filter((r) => selectedRecIds.has(r.id)).length ?? 0,
    [resonanceRecommendations, selectedRecIds]
  )

  const requestIssues = useMemo(
    () =>
      validateRevisionRequest({
        intentText: combinedIntent,
        focusScope: 'all',
        variant,
        hasSelectedRecommendations: selectedRecCount > 0,
      }),
    [combinedIntent, variant, selectedRecCount]
  )

  const blockers = requestIssues.filter((i) => i.severity === 'blocker')
  const warnings = requestIssues.filter((i) => i.severity === 'warning')
  const submitBlocked = hasBlockingIssue(requestIssues)

  const handleAudienceChange = useCallback(
    (next: AudienceDefinition) => {
      setAudienceDef(next)
      if (next.aiEnhanced) {
        setAudienceConfirmed(true)
        void onAudienceDefinitionChange?.(next)
      } else {
        setAudienceConfirmed(false)
      }
    },
    [onAudienceDefinitionChange]
  )

  const handleConfirmAudience = useCallback(() => {
    if (!audienceDef.description?.trim()) return
    setAudienceConfirmed(true)
    void onAudienceDefinitionChange?.(audienceDef)
  }, [audienceDef, onAudienceDefinitionChange])

  const handleClarifyDirection = useCallback(async () => {
    if (!variant) return
    const text = userIntent.trim() || combinedIntent.trim()
    if (!text || isClarifyingDirection) return

    const previousTurns = directionTurns
    const nextMessages: SynopsisMessage[] = [
      ...directionTurns,
      { role: 'user', content: text },
    ]
    setDirectionTurns(nextMessages)
    setDirectionError(null)
    setIsClarifyingDirection(true)

    try {
      const resolvedIntent =
        contentIntentProp ?? resolveContentIntent(String(variant?.genre || ''))
      const format = defaultFormatForIntent(resolvedIntent) || 'narrative'
      const audienceText = (audienceDef.description || '').trim()

      const response = await fetch('/api/series/clarify-synopsis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          productionFormat: format,
          episodeCount: 1,
          targetAudience: audienceText || undefined,
          artStyle: resolveVariantArtStyle(variant),
          surface: 'project',
          messages: nextMessages,
          currentSynopsis: proposedDirection || undefined,
          baselineBlueprint: trimVariantForPrompt(variant),
        }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.success) {
        const message =
          response.status === 402
            ? 'Not enough credits to clarify this direction.'
            : data?.error || 'Could not clarify the direction.'
        throw new Error(message)
      }
      const result = data.result as ClarifySynopsisResult
      setDirectionTurns([
        ...nextMessages,
        { role: 'assistant', content: result.assistantMessage },
      ])
      setProposedDirection(result.synopsis)
      setDirectionReadyToLock(result.readyToLock)
      setLockedDirection(null)
    } catch (err) {
      setDirectionTurns(previousTurns)
      setDirectionError(
        err instanceof Error ? err.message : 'Could not clarify the direction.'
      )
    } finally {
      setIsClarifyingDirection(false)
    }
  }, [
    variant,
    userIntent,
    combinedIntent,
    isClarifyingDirection,
    directionTurns,
    contentIntentProp,
    audienceDef.description,
    proposedDirection,
  ])

  const handleConfirmDirection = useCallback(() => {
    const synopsis = proposedDirection?.trim() || userIntent.trim()
    if (!synopsis) return
    const next: SeriesSynopsisLock = { synopsis }
    setLockedDirection(next)
    setUserIntent(synopsis)
  }, [proposedDirection, userIntent])

  const handleReviseDirection = useCallback(() => {
    if (!lockedDirection) return
    setProposedDirection(lockedDirection.synopsis)
    setUserIntent(lockedDirection.synopsis)
    setDirectionReadyToLock(true)
    setLockedDirection(null)
  }, [lockedDirection])

  const handleStartOverDirection = useCallback(() => {
    setUserIntent('')
    setDirectionTurns([])
    setProposedDirection(null)
    setLockedDirection(null)
    setDirectionReadyToLock(false)
    setDirectionError(null)
  }, [])

  const addRecToIntent = (rec: BlueprintAudienceRecommendation) => {
    const text = fixInstructionForRecommendation(rec)
    setUserIntent((prev) => appendFixInstruction(prev, text))
    setSelectedRecIds((prev) => new Set(prev).add(rec.id))
  }

  const removeRecFromIntent = (rec: BlueprintAudienceRecommendation) => {
    const text = fixInstructionForRecommendation(rec)
    setUserIntent((prev) => removeFixInstruction(prev, text))
    setSelectedRecIds((prev) => {
      const next = new Set(prev)
      next.delete(rec.id)
      return next
    })
  }

  const toggleRec = (rec: BlueprintAudienceRecommendation) => {
    if (selectedRecIds.has(rec.id)) removeRecFromIntent(rec)
    else addRecToIntent(rec)
  }

  const toggleTemplate = (
    section: string,
    tpl: { id: string; label: string; description: string; instruction: string }
  ) => {
    const key = `${section}:${tpl.id}`
    const isSelected =
      selectedTemplateKeys.has(key) || userIntent.includes(tpl.instruction)
    if (isSelected) {
      setUserIntent((prev) => removeFixInstruction(prev, tpl.instruction))
      setSelectedTemplateKeys((prev) => {
        const next = new Set(prev)
        next.delete(key)
        return next
      })
    } else {
      setUserIntent((prev) => appendFixInstruction(prev, tpl.instruction))
      setSelectedTemplateKeys((prev) => new Set(prev).add(key))
      if (lockedDirection) {
        setLockedDirection(null)
      }
    }
  }

  const handleGenerate = async () => {
    if (!variant) return
    const recs = resonanceRecommendations?.filter((r) => selectedRecIds.has(r.id)) ?? []
    if (!combinedIntent.trim() && recs.length === 0) {
      toast.error('Describe what should change or select recommendations')
      return
    }
    // The button is disabled in this state; this guards programmatic paths.
    if (submitBlocked) {
      toast.error(blockers[0]?.message || 'Adjust your request before generating')
      return
    }

    if (!projectId) {
      toast.error('Open this project from the studio to run a full-balance revision')
      return
    }

    setIsGenerating(true)
    setIsCancelling(false)
    setLiveStepTelemetry(null)
    setLiveStepProgress(3)
    setStartedAtLocal(new Date().toISOString())
    setDockDismissed(false)

    try {
      const audienceText = (audienceDef.description || '').trim()
      const baselineWithAudience: Record<string, unknown> = {
        ...variant,
        ...(audienceText
          ? {
              target_audience: audienceText,
              audienceDefinition: audienceDef,
            }
          : {}),
      }
      if (audienceText) {
        void onAudienceDefinitionChange?.(audienceDef)
      }

      const { variant: payloadVariant } = stripHeavyFieldsFromVariant(baselineWithAudience)
      const contentIntent =
        contentIntentProp ?? resolveContentIntent(String(variant?.genre || ''))

      const response = await fetch('/api/treatment/guided-revise/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          variant: payloadVariant,
          userIntent: combinedIntent,
          selectedRecommendationIds: [...selectedRecIds],
          resonanceRecommendations: recs,
          focusScope: 'all',
          projectId,
          contentIntent,
          storyLocale,
        }),
      })
      const data = await readJsonSafe(response)
      if (!response.ok && response.status !== 202) {
        const fallback =
          response.status === 503 || response.status === 504 || response.status === 502
            ? 'Revision timed out — please try again.'
            : 'Revision failed'
        throw new Error(String(data.message || fallback))
      }
      if (data.jobId) {
        trackJob(String(data.jobId), {
          status: (data.status as 'queued') ?? 'queued',
          progress: typeof data.progress === 'number' ? data.progress : 3,
          created_at: new Date().toISOString(),
        })
      } else {
        throw new Error(String(data.message || 'Failed to queue revision'))
      }
    } catch (err) {
      setIsGenerating(false)
      setLiveStepTelemetry(null)
      setLiveStepProgress(0)
      setStartedAtLocal(null)
      toast.error(err instanceof Error ? err.message : 'Failed to generate revision')
    }
  }

  const handleCancelRevision = useCallback(async () => {
    setIsCancelling(true)
    try {
      await cancelBackgroundJob()
    } finally {
      setIsGenerating(false)
      setIsCancelling(false)
      setLiveStepTelemetry(null)
      setLiveStepProgress(0)
      setStartedAtLocal(null)
    }
  }, [cancelBackgroundJob])

  const handleMinimizeToBackground = useCallback(() => {
    setDockDismissed(false)
    ;(onMinimize ?? onClose)()
  }, [onMinimize, onClose])

  const rewriteStartedRef = useRef(false)
  useEffect(() => {
    if (!open) {
      rewriteStartedRef.current = false
      return
    }
    if (!rewriteToEnglish || rewriteStartedRef.current) return
    if (isRunning || hasPendingPreview) return
    if (!userIntent.trim()) return
    rewriteStartedRef.current = true
    void handleGenerate()
    // handleGenerate closes over the just-reset intent; starting once per open.
  }, [open, rewriteToEnglish, userIntent, isRunning, hasPendingPreview])

  const handleApplyPreview = useCallback(() => {
    if (!previewVariant) return
    // A rejected patch (e.g. beats lost to truncation) must not report success or
    // close the dialog — the user still has the preview and can regenerate.
    if (onApply(previewVariant) === false) return
    if (diff.length > 0 && onRefineApplied) {
      onRefineApplied(diff)
    }
    setPreviewVariant(null)
    setChangePlan(null)
    setDiff([])
    setPhase('intent')
    setLiveStepTelemetry(null)
    setLiveStepProgress(0)
    setStartedAtLocal(null)
    dismissBackgroundJob()
    toast.success('Blueprint updated with balanced revision')
    if (onRequestReanalyze) {
      toast.message('Re-analyze audience resonance to refresh your score', {
        action: {
          label: 'Re-analyze',
          onClick: onRequestReanalyze,
        },
      })
    }
    onClose()
  }, [
    previewVariant,
    onApply,
    onClose,
    onRequestReanalyze,
    diff,
    onRefineApplied,
    dismissBackgroundJob,
  ])

  const handleDiscardPreview = useCallback(() => {
    setPreviewVariant(null)
    setChangePlan(null)
    setDiff([])
    setPhase('intent')
    setLiveStepTelemetry(null)
    setLiveStepProgress(0)
    setStartedAtLocal(null)
    dismissBackgroundJob()
  }, [dismissBackgroundJob])

  const handleDismissReadyDock = useCallback(() => {
    setDockDismissed(true)
    handleDiscardPreview()
    onClose()
  }, [handleDiscardPreview, onClose])

  const dockViewModel = useMemo(
    () =>
      showBackgroundDock
        ? buildBlueprintDirectorViewModel({
            telemetry: effectiveTelemetry,
            reportedProgress: effectiveReportedProgress,
            status: hasPendingPreview
              ? 'ready'
              : backgroundJob?.status ?? (isGenerating ? 'starting' : 'processing'),
            createdAt: effectiveStartedAt,
            changedFieldCount: diff.length,
            nowMs: dockNowMs,
          })
        : null,
    [
      showBackgroundDock,
      effectiveTelemetry,
      effectiveReportedProgress,
      hasPendingPreview,
      backgroundJob?.status,
      isGenerating,
      effectiveStartedAt,
      diff.length,
      dockNowMs,
    ]
  )

  if (!variant) return null

  const resolvedContentIntent =
    contentIntentProp ?? resolveContentIntent(String(variant?.genre || ''))

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (!o) {
            if (isRunning || hasPendingPreview) {
              handleMinimizeToBackground()
            } else {
              onClose()
            }
          }
        }}
      >
        <DialogContent className="max-w-2xl max-h-[88vh] flex flex-col overflow-hidden bg-slate-950 border-slate-800 p-0 shadow-2xl sm:rounded-xl">
          {isRunning && (
            <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 rounded-xl">
              <BlueprintDirectorProgressCard
                telemetry={effectiveTelemetry}
                reportedProgress={effectiveReportedProgress}
                status={backgroundJob?.status ?? 'starting'}
                createdAt={effectiveStartedAt}
                onMinimize={handleMinimizeToBackground}
                onCancel={() => void handleCancelRevision()}
                cancelling={isCancelling}
              />
            </div>
          )}

        <DialogHeader className="flex-shrink-0 px-6 py-4 border-b border-slate-800/80 bg-slate-900/50 space-y-1 text-left">
          <div className="flex items-center gap-2.5 pr-6">
            <div className="w-7 h-7 rounded-md bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center shrink-0">
              <AssistantIcon className="w-3.5 h-3.5 text-cyan-400" />
            </div>
            <DialogTitle className="!text-sm !font-bold !leading-snug !mb-0 text-white tracking-tight">
              {assistantTitle('Blueprint')}
            </DialogTitle>
          </div>
          <p className="!mb-0 text-xs text-slate-400 leading-relaxed">
            {t('assistantIntro', { assistant: ASSISTANT.full })}
          </p>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto min-h-0 px-6 py-5 space-y-4">
          {phase === 'intent' && (
            <>
              {resonanceRecommendations && resonanceRecommendations.length > 0 && (
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setShowResonanceRecs(!showResonanceRecs)}
                    className="flex items-center justify-between w-full text-xs font-semibold text-amber-200"
                  >
                    <span className="flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                      {t('resonanceRecommendations', { count: resonanceRecommendations.length })}
                    </span>
                    <ChevronDown
                      className={cn('w-3.5 h-3.5 transition-transform', showResonanceRecs && 'rotate-180')}
                    />
                  </button>
                  {showResonanceRecs && (
                    <div className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1">
                      {resonanceRecommendations.map((rec) => {
                        const selected = selectedRecIds.has(rec.id)
                        const heading = rec.intentLabel || rec.title || rec.category
                        const fixText = fixInstructionForRecommendation(rec)
                        const gapText = rec.reason?.trim()
                        return (
                          <div
                            key={rec.id}
                            className={cn(
                              'flex items-start gap-2.5 p-2.5 rounded-lg border text-left text-xs transition-colors',
                              selected
                                ? 'border-cyan-500/35 bg-cyan-500/10'
                                : 'border-slate-800 bg-slate-900/60'
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => toggleRec(rec)}
                              className="shrink-0 mt-0.5"
                              aria-pressed={selected}
                            >
                              {selected ? (
                                <CheckSquare className="w-3.5 h-3.5 text-cyan-400" />
                              ) : (
                                <Square className="w-3.5 h-3.5 text-slate-500" />
                              )}
                            </button>
                            <div className="flex-1 min-w-0 space-y-0.5">
                              {heading && (
                                <div className="font-medium text-slate-200">
                                  {heading}
                                  <span className="text-rose-400/80 ml-1.5 font-mono text-[11px] font-normal">
                                    {t('minusPoints', { points: rec.pointsDeducted })}
                                  </span>
                                </div>
                              )}
                              {fixText && (
                                <p className="!mb-0 text-xs text-slate-300 leading-relaxed">{fixText}</p>
                              )}
                              {gapText && gapText !== fixText && (
                                <p className="!mb-0 text-[11px] text-slate-500 leading-relaxed">
                                  {t('resonanceGap')}: {gapText}
                                </p>
                              )}
                            </div>
                            {selected ? (
                              <button
                                type="button"
                                onClick={() => removeRecFromIntent(rec)}
                                className="flex items-center gap-1 text-cyan-300 text-[11px] font-medium flex-shrink-0 mt-0.5"
                              >
                                <Check className="w-3 h-3" />
                                {t('addedToInstructions')}
                              </button>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 px-2 text-[11px] text-cyan-400 hover:text-cyan-300 hover:bg-cyan-950/50 flex-shrink-0"
                                disabled={
                                  !fixText ||
                                  appendFixInstruction(userIntent, fixText) === userIntent
                                }
                                onClick={() => addRecToIntent(rec)}
                              >
                                {t('addToInstructions')}
                              </Button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Step 1: Direction Clarification & Confirmation */}
              <div className="rounded-xl border border-slate-800/90 bg-slate-900/40 p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-sm font-medium text-gray-300">
                    {t('whatShouldChange')}
                  </label>
                  {userIntent.length > 0 && (
                    <span
                      className={cn(
                        'text-[11px] tabular-nums',
                        userIntent.trim().length > MAX_INTENT_CHARS
                          ? 'text-amber-300'
                          : 'text-slate-500'
                      )}
                    >
                      {userIntent.trim().length} / {MAX_INTENT_CHARS}
                    </span>
                  )}
                </div>

                {directionTurns.length > 0 && (
                  <div className="max-h-40 space-y-2 overflow-y-auto pr-1">
                    {directionTurns.map((turn, index) => (
                      <div
                        key={`${turn.role}-${index}`}
                        className={cn(
                          'rounded-lg px-3 py-2 text-xs leading-relaxed',
                          turn.role === 'user'
                            ? 'bg-slate-800/90 text-slate-200'
                            : 'border border-cyan-500/20 bg-cyan-500/5 text-slate-200'
                        )}
                      >
                        <p className="!mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          {turn.role === 'user' ? 'You' : 'Clarify'}
                        </p>
                        <p className="!mb-0 text-xs text-slate-200 leading-relaxed">{turn.content}</p>
                      </div>
                    ))}
                  </div>
                )}

                {proposedDirection && !lockedDirection && (
                  <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
                    <p className="!mb-0 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                      {t('proposedDirection')}
                    </p>
                    <p className="!mb-0 text-xs leading-relaxed text-slate-100">
                      {proposedDirection}
                    </p>
                    {directionReadyToLock && (
                      <p className="!mb-0 text-[11px] text-emerald-300/90">
                        {t('directionReadyToConfirm')}
                      </p>
                    )}
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={handleConfirmDirection}
                        disabled={isClarifyingDirection}
                        className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-100 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t('confirmDirection')}
                      </button>
                    </div>
                  </div>
                )}

                {lockedDirection && (
                  <div className="space-y-2.5 rounded-lg border border-cyan-500/30 bg-cyan-500/5 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-100">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        {t('directionConfirmed')}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleReviseDirection}
                          className="rounded-md border border-slate-700 bg-slate-900/60 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800"
                        >
                          {t('reviseDirection')}
                        </button>
                        <button
                          type="button"
                          onClick={handleStartOverDirection}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/60 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {t('startOver')}
                        </button>
                      </div>
                    </div>
                    <p className="!mb-0 text-xs leading-relaxed text-slate-100">
                      {lockedDirection.synopsis}
                    </p>
                  </div>
                )}

                <DictationTextarea
                  value={userIntent}
                  onChange={setUserIntent}
                  placeholder={t('whatShouldChangePlaceholder')}
                  rows={6}
                  disabled={isGenerating}
                  className={cn(
                    'min-h-[150px] bg-gray-800 border-gray-700 text-white text-sm leading-relaxed focus:border-cyan-500/50 focus:ring-cyan-500/20',
                    lockedDirection && 'hidden'
                  )}
                />

                {!lockedDirection && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleClarifyDirection()}
                      disabled={isClarifyingDirection || isGenerating || !userIntent.trim()}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/40',
                        isClarifyingDirection || isGenerating || !userIntent.trim()
                          ? 'cursor-not-allowed border-slate-800 bg-slate-900/50 text-slate-500'
                          : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25'
                      )}
                    >
                      {isClarifyingDirection ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {isClarifyingDirection ? t('clarifying') : t('clarifyAndConfirm')}
                    </button>
                    {userIntent.trim() && !proposedDirection && (
                      <button
                        type="button"
                        onClick={handleConfirmDirection}
                        disabled={isClarifyingDirection || isGenerating}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/60 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        {t('confirmDirection')}
                      </button>
                    )}
                    {(proposedDirection || directionTurns.length > 0) && (
                      <button
                        type="button"
                        onClick={handleStartOverDirection}
                        disabled={isClarifyingDirection || isGenerating}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:bg-slate-800/60 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <RotateCcw className="h-3 w-3" />
                        {t('startOver')}
                      </button>
                    )}
                  </div>
                )}

                {directionError && (
                  <p className="!mb-0 text-xs text-rose-300">{directionError}</p>
                )}

                {/* Recommendations & Quick Edits (matching Series option design with Hide/Show & apply to entry) */}
                <div className="pt-3 border-t border-slate-800/70">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <label className="text-sm font-medium text-gray-300">
                      {t('guidedRefinements')}
                      {selectedTemplateLabels.length > 0 ? (
                        <>
                          : <span className="text-white">{selectedTemplateLabels.join(', ')}</span>
                        </>
                      ) : null}
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowGuidedRefinements((open) => !open)}
                      aria-expanded={showGuidedRefinements}
                      className="shrink-0 rounded-md border border-gray-700 px-2.5 py-1 text-xs font-medium text-gray-300 hover:bg-gray-800"
                    >
                      {showGuidedRefinements ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  {showGuidedRefinements ? (
                    <div className="space-y-3 pt-1">
                      {templateSections.map(({ section, templates }) => (
                        <div key={section}>
                          <p className="!mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                            {FIX_SECTION_LABELS[section] || section}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {templates.map((tpl) => {
                              const key = `${section}:${tpl.id}`
                              const on =
                                selectedTemplateKeys.has(key) ||
                                userIntent.includes(tpl.instruction)
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  onClick={() => toggleTemplate(section, tpl)}
                                  disabled={isGenerating || isClarifyingDirection}
                                  className={cn(
                                    'text-left rounded-lg border px-3 py-2 transition-colors',
                                    on
                                      ? 'border-cyan-500/50 bg-cyan-500/10'
                                      : 'border-gray-700 bg-gray-800/50 hover:border-gray-600',
                                    (isGenerating || isClarifyingDirection) &&
                                      'cursor-not-allowed opacity-60'
                                  )}
                                >
                                  <p className="!mb-0 text-sm font-medium text-white">
                                    {tpl.label}
                                  </p>
                                  <p className="!mb-0 text-xs text-gray-500 mt-0.5 max-w-[14rem]">
                                    {tpl.description}
                                  </p>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Step 2: Target Audience Clarification & Confirmation */}
              <div className="rounded-xl border border-slate-800/90 bg-slate-900/40 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <Users className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{t('targetAudience')}</span>
                    <span className="text-slate-500 text-[11px] font-normal">
                      {t('targetAudienceHint')}
                    </span>
                  </label>
                  {audienceConfirmed && audienceDef.description?.trim() ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      {t('targetAudienceConfirmed')}
                    </span>
                  ) : audienceDef.description?.trim() ? (
                    <button
                      type="button"
                      onClick={handleConfirmAudience}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/60 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800"
                    >
                      <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                      {t('confirmTargetAudience')}
                    </button>
                  ) : null}
                </div>
                <AudienceDescriptionField
                  value={audienceDef}
                  onChange={handleAudienceChange}
                  context={{
                    title: String(variant.title || ''),
                    logline: String(variant.logline || ''),
                    genre: String(variant.genre || ''),
                    format: defaultFormatForIntent(resolvedContentIntent) || undefined,
                    contentIntent: resolvedContentIntent,
                  }}
                  projectId={projectId}
                  variant="compact"
                  rows={2}
                />
              </div>
            </>
          )}

          {phase === 'preview' && changePlan && (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 space-y-2">
                <h3 className="!text-xs !font-bold !mb-0 text-emerald-200 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  {t('revisionPlan')}
                </h3>
                <p className="!mb-0 text-xs text-slate-200 leading-relaxed">{changePlan.primaryGoal}</p>
                {changePlan.coherenceActions.length > 0 && (
                  <ul className="!mb-0 text-xs text-slate-400 space-y-1 list-disc list-inside">
                    {changePlan.coherenceActions.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                )}
              </div>
              <DiffPanel diffs={diff} contentI18n={contentI18n} />
            </div>
          )}
        </div>

        {phase === 'intent' && (blockers.length > 0 || warnings.length > 0) && (
          <div className="flex-shrink-0 space-y-2 px-6 pb-3">
            {blockers.map((issue) => (
              <div
                key={issue.code}
                className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 flex items-start gap-2"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400 flex-shrink-0 mt-0.5" />
                <p className="!mb-0 text-xs text-rose-200/90 leading-relaxed">{issue.message}</p>
              </div>
            ))}
            {warnings.map((issue) => (
              <div
                key={issue.code}
                className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 flex items-start gap-2"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
                <p className="!mb-0 text-xs text-amber-200/90 leading-relaxed">{issue.message}</p>
              </div>
            ))}
          </div>
        )}

        <div className="flex-shrink-0 flex items-center justify-between gap-3 px-6 py-3.5 border-t border-slate-800/80 bg-slate-900/50">
          {fullBalanceJobBlocksGenerate && (
            <p className="!mb-0 text-xs text-amber-300/90 flex-1 min-w-0">
              {effectiveTelemetry?.detail || 'A full-balance revision is already running.'}{' '}
              <button
                type="button"
                onClick={() => void handleCancelRevision()}
                className="underline hover:text-amber-200"
              >
                {t('cancelIt')}
              </button>
            </p>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (isRunning || hasPendingPreview) {
                handleMinimizeToBackground()
              } else {
                onClose()
              }
            }}
            className="text-xs text-slate-300 hover:text-white"
          >
            {tc('actions.cancel')}
          </Button>
          {phase === 'intent' ? (
            <Button
              size="sm"
              disabled={isGenerating || fullBalanceJobBlocksGenerate || submitBlocked}
              onClick={handleGenerate}
              className="bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold px-4"
            >
              {isGenerating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
              ) : (
                <Wand2 className="w-3.5 h-3.5 mr-1.5" />
              )}
              {t('generateBalanced')}
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleDiscardPreview} className="text-xs border-slate-700">
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                {t('reviseIntent')}
              </Button>
              <Button
                size="sm"
                onClick={handleApplyPreview}
                className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-4"
              >
                <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                {t('applyRevision')}
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>

    {showBackgroundDock && dockViewModel ? (
      <AgentDockStack>
        <AgentRunDock
          title={dockViewModel.title}
          subtitle={dockViewModel.subtitle}
          tone={dockViewModel.tone}
          phases={dockViewModel.phases}
          items={dockViewModel.items}
          progressPct={dockViewModel.progressPct}
          meta={
            <div className="flex items-center justify-between gap-2 tabular-nums">
              <span className="truncate">
                {dockViewModel.elapsedLabel}
                {dockViewModel.throughputLabel ? ` · ${dockViewModel.throughputLabel}` : ''}
              </span>
              <span className="shrink-0 font-medium text-slate-300">
                {dockViewModel.etaLabel} · {dockViewModel.progressPct}%
              </span>
            </div>
          }
          footer={
            hasPendingPreview ? (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleDismissReadyDock}
                  className="h-7 px-2.5 text-[11px] text-slate-400 hover:text-white"
                >
                  Dismiss
                </Button>
                {onRequestOpen ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={onRequestOpen}
                    className="h-7 px-3 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
                  >
                    <Eye className="w-3 h-3 mr-1" />
                    Review Changes
                  </Button>
                ) : null}
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isCancelling}
                  onClick={() => void handleCancelRevision()}
                  className="h-7 px-2.5 text-[11px] text-slate-400 hover:text-rose-300"
                >
                  {isCancelling ? 'Cancelling…' : 'Cancel'}
                </Button>
                {onRequestOpen ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onRequestOpen}
                    className="h-7 px-2.5 text-[11px] border-slate-700 bg-slate-800/70 text-slate-100 hover:bg-slate-800"
                  >
                    <ExternalLink className="w-3 h-3 mr-1" />
                    Open Progress
                  </Button>
                ) : null}
              </>
            )
          }
        >
          {dockViewModel.notice ? (
            <div className="flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200">
              <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
              <span>{dockViewModel.notice}</span>
            </div>
          ) : null}
        </AgentRunDock>
      </AgentDockStack>
    ) : null}
    </>
  )
}

export default BlueprintRefineDialog
