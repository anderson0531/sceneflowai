'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/Button'
import { Loader, Eye, Check, Undo, Redo, Layers, X, Minimize2 } from 'lucide-react'
import { ASSISTANT } from '@/lib/constants/assistant'
import { ASSISTANT_ICON as AssistantIcon } from '@/lib/constants/assistantIcon'
import { InstructionsPanel, type InstructionsPanelAudienceAnalysis } from './InstructionsPanel'
import type { ScenePolishAnalysis } from '@/lib/script/scenePolish/types'
import { PreviewPanel } from './PreviewPanel'
import { SceneComparisonPanel } from './SceneComparisonPanel'
import { toast } from 'sonner'
import { waitForUiPaint } from '@/lib/ui/waitForUiPaint'
import type { PreserveElement } from '@/lib/audio/cleanupAudio'
import {
  applyDeselectedSceneChanges,
  countSelectedChanges,
  diffSceneChanges,
} from '@/lib/script/sceneDiffChanges'
import { MAX_INSTRUCTIONS } from '@/lib/constants/scene-optimization'
import {
  hasStoredSceneBeatTarget,
  resolveSceneTargetBeatCount,
  SCENE_BEAT_TARGET_PRESETS,
} from '@/lib/script/sceneBeatTarget'
import {
  analyzeSceneFor15sConsolidation,
  buildDefault15sConsolidationInstruction,
} from '@/lib/script/sceneBeatConsolidation'
import { MAX_BEATS_PER_SCENE, TARGET_BEATS_PER_SCENE } from '@/lib/script/sceneDecomposition'
import { getSceneBeats } from '@/lib/script/beatMigration'
import {
  dismissAgentRun,
  finishAgentRun,
  patchAgentRun,
  startAgentRun,
} from '@/store/useAgentRunStore'
import {
  buildCompletedSceneDirectorToast,
  computeSceneDirectorProgress,
  formatElapsedClock,
  sceneDirectorDockRunId,
} from '@/lib/vision/sceneDirectorProgress'

type RevisionDepth = 'light' | 'moderate' | 'deep'

interface SceneEditorApplyOptions {
  preserveElements?: PreserveElement[]
  revisionDepth?: RevisionDepth
  appliedRecommendationIds?: string[]
  /** Scenes inserted immediately after the edited scene when a rewrite exceeds MAX_BEATS_PER_SCENE shots. */
  continuationScenes?: any[]
}

interface SceneEditorModalProps {
  isOpen: boolean
  onClose: () => void
  /** Optional: hide the modal while keeping Scene Director running in the progress toast. */
  onMinimize?: () => void
  /** Optional: reopen the modal from the floating progress toast. */
  onRestore?: () => void
  scene: any
  sceneIndex: number
  projectId: string
  characters: any[]
  previousScene?: any
  nextScene?: any
  onApplyChanges: (
    sceneIndex: number,
    revisedScene: any,
    options?: SceneEditorApplyOptions
  ) => void | Promise<void>
  initialInstructions?: string
  audienceAnalysis?: InstructionsPanelAudienceAnalysis | null
  polishAnalysis?: ScenePolishAnalysis | null
  /** When opening from Polish recs, default to light (keep structure). */
  initialRevisionDepth?: RevisionDepth
  /** Target audience profile, so revisions are written for a specific audience. */
  targetDemographic?: string
  /** Story-level context that keeps edits consistent with the whole script. */
  logline?: string
  scriptTitle?: string
}

const REVISION_DEPTHS: Array<{ value: RevisionDepth; label: string; hint: string }> = [
  { value: 'light', label: 'Polish', hint: 'Refine wording, keep structure' },
  { value: 'moderate', label: 'Rewrite', hint: 'Add, remove, or reorder shots as needed' },
  { value: 'deep', label: 'Restructure', hint: 'Rewrite from scratch' },
]

export function SceneEditorModal({
  isOpen,
  onClose,
  onMinimize,
  onRestore,
  scene,
  sceneIndex,
  projectId,
  characters,
  previousScene,
  nextScene,
  onApplyChanges,
  initialInstructions = '',
  audienceAnalysis: audienceAnalysisProp,
  polishAnalysis: polishAnalysisProp,
  initialRevisionDepth,
  targetDemographic,
  logline,
  scriptTitle,
}: SceneEditorModalProps) {
  const [customInstruction, setCustomInstruction] = useState(initialInstructions)
  const [previewScene, setPreviewScene] = useState<any | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [generatingElapsedMs, setGeneratingElapsedMs] = useState(0)
  const [generatingStageSubtitle, setGeneratingStageSubtitle] = useState('')
  const [isApplying, setIsApplying] = useState(false)
  const [revisionHistory, setRevisionHistory] = useState<any[]>([])
  const [continuationHistory, setContinuationHistory] = useState<any[][]>([])
  const [currentHistoryIndex, setCurrentHistoryIndex] = useState(-1)
  const [showPreview, setShowPreview] = useState(false)

  const abortControllerRef = useRef<AbortController | null>(null)
  const progressTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const isOpenRef = useRef(isOpen)
  isOpenRef.current = isOpen
  const isGeneratingRef = useRef(false)
  const minimizedSessionRef = useRef(false)
  const activeRunIdRef = useRef<string | null>(null)
  const lastSceneIdentityRef = useRef<string | null>(null)
  const handleGeneratePreviewRef = useRef<
    ((overrides?: { preserveBeatDirection?: boolean }) => Promise<void>) | null
  >(null)

  const [preserveDialogueBeats, setPreserveDialogueBeats] = useState(false)
  const [preserveActionBeats, setPreserveActionBeats] = useState(false)
  const [preserveMusic, setPreserveMusic] = useState(false)
  const [preserveSceneDirection, setPreserveSceneDirection] = useState(false)
  const [preserveBeatDirection, setPreserveBeatDirection] = useState(false)
  const [preserveBeatFrames, setPreserveBeatFrames] = useState(false)

  const [deselectedChanges, setDeselectedChanges] = useState<Set<string>>(() => new Set())

  const [optimizedScene, setOptimizedScene] = useState<any | null>(null)
  const [changesSummary, setChangesSummary] = useState<any[]>([])
  const [showComparison, setShowComparison] = useState(false)

  const [appliedRecommendationIds, setAppliedRecommendationIds] = useState<string[]>([])
  const [selectedRecTexts, setSelectedRecTexts] = useState<string[]>([])
  const [revisionDepth, setRevisionDepth] = useState<RevisionDepth>('moderate')
  const [consolidateFor15s, setConsolidateFor15s] = useState(false)
  const [targetBeatCount, setTargetBeatCount] = useState<number | null>(() =>
    hasStoredSceneBeatTarget(scene) ? resolveSceneTargetBeatCount(scene) : null
  )

  // Whether the low target is the resolver's guess rather than an author's
  // choice, which is worth saying so nobody wonders why this scene reads short.
  // Derived from the scene, not from the live selection: picking a short preset
  // on an ordinary scene is a decision, not an automatic one.
  const isAutoShortenedScene =
    !hasStoredSceneBeatTarget(scene) && resolveSceneTargetBeatCount(scene) < TARGET_BEATS_PER_SCENE

  const countInstructions = (text: string): number => {
    if (text.trim() === '') return 0
    const numberedLines = text.match(/^\d+\.\s/gm)
    return numberedLines ? numberedLines.length : (text.trim() ? 1 : 0)
  }

  const instructionCount = countInstructions(customInstruction)
  const canAddMoreInstructions = instructionCount < MAX_INSTRUCTIONS

  const buildPreserveElements = useCallback((): PreserveElement[] => {
    const preserveElements: PreserveElement[] = []
    if (preserveDialogueBeats) preserveElements.push('dialogueShots')
    if (preserveActionBeats) preserveElements.push('actionShots')
    if (preserveMusic) preserveElements.push('music')
    if (preserveSceneDirection) preserveElements.push('sceneDirection')
    if (preserveBeatDirection) preserveElements.push('beatDirection')
    if (preserveBeatFrames) preserveElements.push('shotFrames')
    return preserveElements
  }, [
    preserveDialogueBeats,
    preserveActionBeats,
    preserveMusic,
    preserveSceneDirection,
    preserveBeatDirection,
    preserveBeatFrames,
  ])

  const appendInstruction = (newText: string, recommendationId?: string) => {
    if (!canAddMoreInstructions) return

    if (recommendationId || newText) {
      const idToTrack = recommendationId || `rec-${Date.now()}-${newText.substring(0, 20).replace(/\s+/g, '-')}`
      setAppliedRecommendationIds(prev => [...new Set([...prev, idToTrack])])
      if (newText.trim()) {
        setSelectedRecTexts(prev => (prev.includes(newText.trim()) ? prev : [...prev, newText.trim()]))
      }
    }

    if (customInstruction.trim() === '') {
      setCustomInstruction(`1. ${newText}`)
    } else {
      const nextNum = instructionCount + 1
      setCustomInstruction(`${customInstruction}\n\n${nextNum}. ${newText}`)
    }
  }

  const sceneIdentity = `${sceneIndex}:${scene?.id ?? scene?.sceneId ?? ''}`

  useEffect(() => {
    if (isOpen && scene) {
      // If restoring the same scene from a minimized background run / ready preview,
      // keep the live progress, preview, and revision history intact.
      if (minimizedSessionRef.current && lastSceneIdentityRef.current === sceneIdentity) {
        minimizedSessionRef.current = false
        return
      }
      minimizedSessionRef.current = false
      lastSceneIdentityRef.current = sceneIdentity
      setRevisionHistory([scene])
      setContinuationHistory([[]])
      setCurrentHistoryIndex(0)
      setShowPreview(false)
      setPreviewScene(null)
      setCustomInstruction(initialInstructions || '')
      setAppliedRecommendationIds([])
      setSelectedRecTexts([])
      setPreserveDialogueBeats(false)
      setPreserveActionBeats(false)
      setPreserveMusic(false)
      setPreserveSceneDirection(false)
      setPreserveBeatDirection(false)
      setPreserveBeatFrames(false)
      setDeselectedChanges(new Set())
      setRevisionDepth(initialRevisionDepth || 'moderate')
      setConsolidateFor15s(false)
      // Not reset to a constant like the others: the scene's own target is the
      // point of storing it, so reopening shows the choice that is in force.
      setTargetBeatCount(
        hasStoredSceneBeatTarget(scene) ? resolveSceneTargetBeatCount(scene) : null
      )
    }
  }, [isOpen, scene, sceneIdentity, initialInstructions, initialRevisionDepth])

  // Clean up timers and abort any orphan request only on true unmount
  useEffect(() => {
    return () => {
      if (progressTimerRef.current) {
        clearInterval(progressTimerRef.current)
        progressTimerRef.current = null
      }
      abortControllerRef.current?.abort()
      abortControllerRef.current = null
    }
  }, [])

  const activeBaseScene = revisionHistory[currentHistoryIndex] ?? scene
  const consolidationAnalysis = analyzeSceneFor15sConsolidation(activeBaseScene, sceneIndex)

  const handleToggleConsolidateFor15s = () => {
    setConsolidateFor15s((prev) => {
      const next = !prev
      if (next && revisionDepth === 'light') {
        setRevisionDepth('moderate')
      }
      return next
    })
  }

  const clearProgressTimer = useCallback(() => {
    if (progressTimerRef.current) {
      clearInterval(progressTimerRef.current)
      progressTimerRef.current = null
    }
  }, [])

  const handleRestoreFromToast = useCallback(() => {
    minimizedSessionRef.current = false
    onRestore?.()
    if (activeRunIdRef.current && !isGeneratingRef.current) {
      dismissAgentRun(activeRunIdRef.current)
    } else if (activeRunIdRef.current && isGeneratingRef.current && onMinimize) {
      patchAgentRun(activeRunIdRef.current, {
        actionLabel: 'Keep Editing',
        onAction: () => {
          minimizedSessionRef.current = true
          onMinimize()
          if (activeRunIdRef.current) {
            patchAgentRun(activeRunIdRef.current, {
              actionLabel: 'Open Scene Director',
              onAction: handleRestoreFromToast,
            })
          }
        },
      })
    }
  }, [onMinimize, onRestore])

  const handleMinimizeToToast = useCallback(() => {
    if (!onMinimize) return
    minimizedSessionRef.current = true
    onMinimize()
    if (activeRunIdRef.current) {
      patchAgentRun(activeRunIdRef.current, {
        actionLabel: 'Open Scene Director',
        onAction: handleRestoreFromToast,
      })
    }
  }, [handleRestoreFromToast, onMinimize])

  const handleCancelGeneration = useCallback(() => {
    abortControllerRef.current?.abort()
  }, [])

  const handleDialogOpenChange = useCallback(
    (open: boolean) => {
      if (open) return
      // Closing the modal while Scene Director is running hands off cleanly to the
      // bottom-right progress toast instead of unmounting and losing the in-flight request.
      if (isGenerating && onMinimize) {
        handleMinimizeToToast()
        return
      }
      if (activeRunIdRef.current) {
        dismissAgentRun(activeRunIdRef.current)
      }
      minimizedSessionRef.current = false
      onClose()
    },
    [handleMinimizeToToast, isGenerating, onClose, onMinimize]
  )

  const handleGeneratePreview = async (overrides?: { preserveBeatDirection?: boolean }) => {
    if (!customInstruction.trim() && !consolidateFor15s) {
      return
    }
    if (isGeneratingRef.current || abortControllerRef.current) return

    const effectivePreserveBeatDirection =
      overrides?.preserveBeatDirection ?? preserveBeatDirection
    if (overrides?.preserveBeatDirection && !preserveBeatDirection) {
      setPreserveBeatDirection(true)
    }

    const basePreserveElements = buildPreserveElements()
    const preserveElements: PreserveElement[] =
      effectivePreserveBeatDirection && !basePreserveElements.includes('beatDirection')
        ? [...basePreserveElements, 'beatDirection']
        : basePreserveElements

    // Revise from where the user actually is in the revision history. Always
    // sending the original `scene` meant a second Generate Preview discarded
    // the first revision and re-edited from scratch, which read as the AI
    // making only small changes no matter how many times you asked.
    const baseScene = revisionHistory[currentHistoryIndex] ?? scene
    const effectiveInstruction =
      customInstruction.trim() ||
      buildDefault15sConsolidationInstruction(consolidationAnalysis)
    const effectiveDepth: RevisionDepth =
      consolidateFor15s && revisionDepth === 'light' ? 'moderate' : revisionDepth
    const currentBeatCount = getSceneBeats(baseScene).length
    const progressInputBase = {
      sceneNumber: sceneIndex + 1,
      currentBeatCount,
      targetBeatCount: consolidateFor15s
        ? (targetBeatCount ?? consolidationAnalysis.targetBeats)
        : targetBeatCount,
      revisionDepth: effectiveDepth,
      consolidateFor15s,
      preserveBeatDirection: effectivePreserveBeatDirection,
    }

    const runId = sceneDirectorDockRunId(sceneIndex)
    activeRunIdRef.current = runId
    const startedAt = Date.now()
    const controller = new AbortController()
    abortControllerRef.current = controller

    isGeneratingRef.current = true
    setIsGenerating(true)
    setGeneratingElapsedMs(0)

    const initialSnapshot = computeSceneDirectorProgress({
      ...progressInputBase,
      elapsedMs: 0,
    })
    setGeneratingStageSubtitle(initialSnapshot.subtitle)

    startAgentRun({
      id: runId,
      title: `Scene Director · Scene ${sceneIndex + 1}`,
      subtitle: initialSnapshot.subtitle,
      meta: initialSnapshot.meta,
      phases: initialSnapshot.phases,
      items: initialSnapshot.items,
      progressPct: initialSnapshot.progressPct,
      keepTabOpen: true,
      onCancel: () => controller.abort(),
      cancelLabel: 'Cancel',
      ...(onMinimize && isOpenRef.current
        ? {
            actionLabel: 'Keep Editing',
            onAction: handleMinimizeToToast,
          }
        : onRestore && !isOpenRef.current
          ? {
              actionLabel: 'Open Scene Director',
              onAction: handleRestoreFromToast,
            }
          : {}),
    })

    clearProgressTimer()
    progressTimerRef.current = setInterval(() => {
      const elapsedMs = Date.now() - startedAt
      const snap = computeSceneDirectorProgress({
        ...progressInputBase,
        elapsedMs,
      })
      setGeneratingElapsedMs(elapsedMs)
      setGeneratingStageSubtitle(snap.subtitle)
      patchAgentRun(runId, {
        subtitle: snap.subtitle,
        meta: snap.meta,
        phases: snap.phases,
        items: snap.items,
        progressPct: snap.progressPct,
      })
    }, 1000)

    try {
      const activeSelectedRecs = selectedRecTexts.filter((rec) =>
        effectiveInstruction.includes(rec)
      )
      const remainingManualText = activeSelectedRecs
        .reduce((acc, rec) => acc.replace(rec, ''), effectiveInstruction)
        .replace(/^\s*\d+\.\s*/gm, '')
        .trim()
      const resolvedRevisionMode: 'recommendations' | 'hybrid' | 'instruction' =
        activeSelectedRecs.length > 0
          ? remainingManualText.length > 0
            ? 'hybrid'
            : 'recommendations'
          : 'instruction'

      const response = await fetch('/api/vision/revise-scene', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          projectId,
          sceneIndex,
          currentScene: baseScene,
          revisionMode: resolvedRevisionMode,
          selectedRecommendations: activeSelectedRecs,
          customInstruction:
            resolvedRevisionMode === 'recommendations' ? '' : effectiveInstruction,
          targetDemographic,
          preserveElements,
          revisionDepth: effectiveDepth,
          ...(consolidateFor15s ? { consolidateFor15s: true } : {}),
          ...(typeof targetBeatCount === 'number' ? { targetBeatCount } : {}),
          context: {
            characters,
            previousScene,
            nextScene,
            logline,
            scriptTitle,
          }
        })
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        const apiError =
          typeof errorData.error === 'string'
            ? errorData.error
            : typeof errorData.message === 'string'
              ? errorData.message
              : response.status === 504
                ? 'Scene revision timed out (504). Try again, or enable "Preserve Beat Direction" for faster edits.'
                : `Failed to revise scene (HTTP ${response.status})`
        throw new Error(apiError)
      }

      const data = await response.json()
      const continuations = Array.isArray(data.continuationScenes) ? data.continuationScenes : []
      const elapsedMs = Date.now() - startedAt
      setPreviewScene(data.revisedScene)
      setDeselectedChanges(new Set())

      const newHistory = [...revisionHistory.slice(0, currentHistoryIndex + 1), data.revisedScene]
      setRevisionHistory(newHistory)
      setContinuationHistory((prev) => [...prev.slice(0, currentHistoryIndex + 1), continuations])
      setCurrentHistoryIndex(newHistory.length - 1)

      setShowPreview(true)

      const outputBeatCount = getSceneBeats(data.revisedScene).length
      const changeCount = diffSceneChanges(scene, data.revisedScene).length
      const completed = buildCompletedSceneDirectorToast({
        input: progressInputBase,
        elapsedMs,
        outputBeatCount,
        changeCount,
        continuationSceneCount: continuations.length,
      })
      finishAgentRun(runId, {
        tone: 'success',
        subtitle: completed.subtitle,
        meta: completed.meta,
        phases: completed.phases,
        items: completed.items,
        actionLabel: onRestore && !isOpenRef.current ? 'Review Preview' : 'Dismiss',
        onAction: () => {
          if (onRestore && !isOpenRef.current) {
            minimizedSessionRef.current = false
            onRestore()
          }
          dismissAgentRun(runId)
        },
        onSecondaryAction: undefined,
        secondaryActionLabel: undefined,
      })

      await waitForUiPaint(50)
    } catch (error) {
      const elapsedMs = Date.now() - startedAt
      const isAbort =
        controller.signal.aborted ||
        (error instanceof Error && error.name === 'AbortError')

      if (isAbort) {
        const snap = computeSceneDirectorProgress({ ...progressInputBase, elapsedMs })
        finishAgentRun(runId, {
          tone: 'warning',
          subtitle: `Cancelled after ${formatElapsedClock(elapsedMs)}`,
          meta: `Stopped at ${snap.progressPct}%`,
          phases: snap.phases.map((p) =>
            p.status === 'running' ? { ...p, status: 'error' as const } : p
          ),
          items: snap.items.map((item) =>
            item.status === 'running'
              ? { ...item, status: 'error' as const, error: 'Cancelled' }
              : item
          ),
          actionLabel: 'Retry',
          onAction: () => {
            if (onRestore && !isOpenRef.current) {
              minimizedSessionRef.current = false
              onRestore()
            }
            void handleGeneratePreviewRef.current?.()
          },
          onSecondaryAction: undefined,
          secondaryActionLabel: undefined,
        })
        return
      }

      console.error('[Scene Editor] Failed to generate preview:', error)
      const message = error instanceof Error ? error.message : 'Failed to revise scene'
      const isTimeout =
        message === 'Failed to fetch' ||
        message.includes('504') ||
        message.toLowerCase().includes('timeout') ||
        message.toLowerCase().includes('timed out')
      const displayError = isTimeout
        ? 'Scene revision timed out — try again or enable Preserve Beat Direction.'
        : message

      const snap = computeSceneDirectorProgress({ ...progressInputBase, elapsedMs })
      finishAgentRun(runId, {
        tone: 'error',
        subtitle: displayError,
        meta: `Failed after ${formatElapsedClock(elapsedMs)}`,
        phases: snap.phases.map((p) =>
          p.status === 'running' ? { ...p, status: 'error' as const } : p
        ),
        items: snap.items.map((item) =>
          item.status === 'running' || item.status === 'pending'
            ? { ...item, status: 'error' as const, error: displayError }
            : item
        ),
        actionLabel: 'Retry',
        onAction: () => {
          if (onRestore && !isOpenRef.current) {
            minimizedSessionRef.current = false
            onRestore()
          }
          void handleGeneratePreviewRef.current?.()
        },
        ...(isTimeout && !effectivePreserveBeatDirection
          ? {
              secondaryActionLabel: 'Preserve Direction & Retry',
              onSecondaryAction: () => {
                if (onRestore && !isOpenRef.current) {
                  minimizedSessionRef.current = false
                  onRestore()
                }
                void handleGeneratePreviewRef.current?.({ preserveBeatDirection: true })
              },
            }
          : {
              secondaryActionLabel: undefined,
              onSecondaryAction: undefined,
            }),
      })
      toast.error(displayError)
    } finally {
      clearProgressTimer()
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null
      }
      isGeneratingRef.current = false
      setIsGenerating(false)
    }
  }
  handleGeneratePreviewRef.current = handleGeneratePreview

  const handleToggleChange = (key: string) => {
    setDeselectedChanges((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const handleApplyChanges = async () => {
    if (!previewScene || isApplying) return

    const revisedSceneWithMetadata = applyDeselectedSceneChanges(
      scene,
      previewScene,
      deselectedChanges
    )

    const newHistory = [...revisionHistory.slice(0, currentHistoryIndex + 1), revisedSceneWithMetadata]
    setRevisionHistory(newHistory)
    setCurrentHistoryIndex(newHistory.length - 1)

    setIsApplying(true)
    try {
      await onApplyChanges(sceneIndex, revisedSceneWithMetadata, {
        preserveElements: buildPreserveElements(),
        revisionDepth,
        appliedRecommendationIds,
        continuationScenes: continuationHistory[currentHistoryIndex] ?? [],
      })
      if (activeRunIdRef.current) {
        dismissAgentRun(activeRunIdRef.current)
      }
      minimizedSessionRef.current = false
    } finally {
      setIsApplying(false)
    }
  }

  const handleUndo = () => {
    if (currentHistoryIndex > 0) {
      const newIndex = currentHistoryIndex - 1
      setCurrentHistoryIndex(newIndex)
      setPreviewScene(revisionHistory[newIndex])
    }
  }

  const handleRedo = () => {
    if (currentHistoryIndex < revisionHistory.length - 1) {
      const newIndex = currentHistoryIndex + 1
      setCurrentHistoryIndex(newIndex)
      setPreviewScene(revisionHistory[newIndex])
    }
  }

  const hasDirection = customInstruction.trim().length > 0 || consolidateFor15s
  const pendingContinuations = continuationHistory[currentHistoryIndex] ?? []
  const previewChangeKeys = previewScene ? diffSceneChanges(scene, previewScene) : []
  const { selected: selectedPreviewChanges } = countSelectedChanges(
    previewChangeKeys,
    deselectedChanges
  )
  const canApplyPreview = Boolean(previewScene) && selectedPreviewChanges > 0
  const changeStatusMessage = isGenerating
    ? `${formatElapsedClock(generatingElapsedMs)} · ${generatingStageSubtitle || 'Scene Director processing…'}`
    : showPreview
      ? `${selectedPreviewChanges} change${selectedPreviewChanges !== 1 ? 's' : ''} selected`
      : consolidateFor15s && customInstruction.trim().length === 0
        ? `15s Beat Consolidation ready (${consolidationAnalysis.currentBeatCount} → ~${targetBeatCount ?? consolidationAnalysis.targetBeats} shots) — generate preview to review`
        : hasDirection
          ? 'Direction ready — generate preview to review changes'
          : 'Enter direction or enable 15s Beat Consolidation to revise this scene'

  const resolvedAudienceAnalysis =
    audienceAnalysisProp ?? scene?.audienceAnalysis ?? null
  const resolvedPolishAnalysis =
    polishAnalysisProp ?? scene?.polishAnalysis ?? null

  const ignoreToastOutsideInteraction = (event: { target: EventTarget | null; preventDefault: () => void }) => {
    const target = event.target as HTMLElement | null
    if (target?.closest?.('[data-agent-dock="true"], [data-sonner-toast]')) {
      event.preventDefault()
    }
  }

  if (!scene) return null

  return (
    <Dialog open={isOpen} onOpenChange={handleDialogOpenChange}>
      <DialogContent
        className="max-w-7xl max-h-[90vh]"
        onPointerDownOutside={ignoreToastOutsideInteraction}
        onInteractOutside={ignoreToastOutsideInteraction}
      >
        <DialogHeader>
          <div className="flex items-center justify-between">
            <div>
              <DialogTitle className="flex items-center gap-2">
                <AssistantIcon className="w-5 h-5 text-cyan-400" />
                {`Scene Director · Scene ${sceneIndex + 1}`}
              </DialogTitle>
              <DialogDescription>
                {typeof scene.heading === 'string' ? scene.heading : (scene.heading?.text || 'Untitled Scene')}
                {' · '}
                {ASSISTANT.full}
              </DialogDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                onClick={handleUndo}
                disabled={currentHistoryIndex <= 0}
              >
                <Undo className="w-4 h-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={handleRedo}
                disabled={currentHistoryIndex >= revisionHistory.length - 1}
              >
                <Redo className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        {!showPreview ? (
          <div className="h-[calc(90vh-200px)] overflow-y-auto">
            <div className="space-y-4 max-w-3xl mx-auto">
              <InstructionsPanel
                instruction={customInstruction}
                onInstructionChange={setCustomInstruction}
                audienceAnalysis={resolvedAudienceAnalysis}
                polishAnalysis={resolvedPolishAnalysis}
                appliedRecommendationIds={appliedRecommendationIds}
                onApplyRecommendation={(recText, recId) => {
                  appendInstruction(recText, recId)
                }}
                canAddMoreInstructions={canAddMoreInstructions}
                preserveElements={{
                  dialogueBeats: preserveDialogueBeats,
                  actionBeats: preserveActionBeats,
                  music: preserveMusic,
                  sceneDirection: preserveSceneDirection,
                  beatDirection: preserveBeatDirection,
                  beatFrames: preserveBeatFrames,
                  onDialogueBeatsChange: setPreserveDialogueBeats,
                  onActionBeatsChange: setPreserveActionBeats,
                  onMusicChange: setPreserveMusic,
                  onSceneDirectionChange: setPreserveSceneDirection,
                  onBeatDirectionChange: setPreserveBeatDirection,
                  onBeatFramesChange: setPreserveBeatFrames,
                }}
              />

              <div className="border-t pt-4">
                <h4 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  How far should the AI go?
                </h4>
                <p className="mb-3 text-xs text-gray-500 dark:text-gray-400">
                  Pick Restructure when a scene needs reimagining rather than tightening.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {REVISION_DEPTHS.map((depth) => (
                    <button
                      key={depth.value}
                      type="button"
                      onClick={() => setRevisionDepth(depth.value)}
                      aria-pressed={revisionDepth === depth.value}
                      className={`rounded-lg border p-2 text-left transition-colors ${
                        revisionDepth === depth.value
                          ? 'border-purple-500/60 bg-purple-500/10'
                          : 'border-gray-200 hover:border-gray-300 dark:border-gray-700 dark:hover:border-gray-600'
                      }`}
                    >
                      <span className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                        {depth.label}
                      </span>
                      <span className="block text-[11px] text-gray-500 dark:text-gray-400">
                        {depth.hint}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t pt-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-cyan-500" />
                      15s Beat Consolidation
                    </h4>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Refactor legacy ~10s beats into cohesive 15-second shots by absorbing standalone speaker micro-actions into dialogue beats and merging adjacent micro-cuts — keeping 100% of spoken dialogue and plot turns.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleToggleConsolidateFor15s}
                  disabled={!consolidationAnalysis.canConsolidate}
                  aria-pressed={consolidateFor15s}
                  className={`mt-2.5 w-full rounded-lg border p-3 text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                    consolidateFor15s
                      ? 'border-cyan-500/70 bg-cyan-500/10'
                      : 'border-gray-200 hover:border-gray-300 dark:border-gray-700 dark:hover:border-gray-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-sm font-medium text-gray-800 dark:text-gray-200">
                      {consolidateFor15s
                        ? '15s Beat Consolidation enabled'
                        : 'Consolidate legacy beats for 15s pacing'}
                    </span>
                    {consolidationAnalysis.canConsolidate ? (
                      <span className="rounded-full bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 text-[11px] font-medium text-cyan-700 dark:text-cyan-300 tabular-nums">
                        {consolidationAnalysis.currentBeatCount} beats → ~{targetBeatCount ?? consolidationAnalysis.targetBeats} beats (−{Math.max(0, consolidationAnalysis.currentBeatCount - (targetBeatCount ?? consolidationAnalysis.targetBeats))} shots)
                      </span>
                    ) : (
                      <span className="rounded-full bg-gray-100 dark:bg-gray-800 px-2 py-0.5 text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
                        Already compact ({consolidationAnalysis.currentBeatCount} beats)
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                    {consolidationAnalysis.exceedsMaxBeatsPerScene
                      ? `This scene has ${consolidationAnalysis.currentBeatCount} beats (over the ${MAX_BEATS_PER_SCENE}-beat 15s scene cap). Consolidating reduces it cleanly instead of splitting into Part A/B.`
                      : consolidationAnalysis.canConsolidate
                        ? 'Relaxes the beat-count floor for this revision. Can be run standalone or combined with your custom direction above.'
                        : 'This scene is already sized for 15-second pacing (or is a bookend scene).'}
                  </p>
                </button>
              </div>

              <div className="border-t pt-4">
                <h4 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Coverage density
                </h4>
                <p className="mb-3 text-xs text-gray-500 dark:text-gray-400">
                  Optional. Story is the default: the scene is as long as it needs to be.
                  Pick a density only when you want a shorter or fuller pass.
                  {isAutoShortenedScene &&
                    ' This scene reads as a title or credits scene; a density is still optional.'}
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  <button
                    type="button"
                    onClick={() => setTargetBeatCount(null)}
                    aria-pressed={targetBeatCount === null}
                    className={`rounded-lg border p-2 text-left transition-colors ${
                      targetBeatCount === null
                        ? 'border-purple-500/60 bg-purple-500/10'
                        : 'border-gray-200 hover:border-gray-300 dark:border-gray-700 dark:hover:border-gray-600'
                    }`}
                  >
                    <span className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                      Story
                    </span>
                    <span className="block text-[11px] text-gray-500 dark:text-gray-400">
                      Length follows the scene
                    </span>
                  </button>
                  {SCENE_BEAT_TARGET_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => setTargetBeatCount(preset.value)}
                      aria-pressed={targetBeatCount === preset.value}
                      className={`rounded-lg border p-2 text-left transition-colors ${
                        targetBeatCount === preset.value
                          ? 'border-purple-500/60 bg-purple-500/10'
                          : 'border-gray-200 hover:border-gray-300 dark:border-gray-700 dark:hover:border-gray-600'
                      }`}
                    >
                      <span className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                        {preset.label}
                        <span className="ml-1 font-normal text-gray-500 dark:text-gray-400">
                          {preset.value}
                        </span>
                      </span>
                      <span className="block text-[11px] text-gray-500 dark:text-gray-400">
                        {preset.hint}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

            </div>
          </div>
        ) : (
          <div className="h-[calc(90vh-200px)] overflow-y-auto overflow-x-hidden max-w-full">
            <div className="mb-4">
              <Button
                variant="outline"
                onClick={() => setShowPreview(false)}
              >
                ← Back to Edit
              </Button>
            </div>

            {pendingContinuations.length > 0 && (
              <p className="mb-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-950 dark:text-amber-100">
                This rewrite runs past {MAX_BEATS_PER_SCENE} shots. Applying inserts {pendingContinuations.length}{' '}
                new scene{pendingContinuations.length === 1 ? '' : 's'} immediately after this one,
                with the same cast, location, and time of day.
              </p>
            )}

            {showComparison && optimizedScene ? (
              <SceneComparisonPanel
                originalScene={scene}
                optimizedScene={optimizedScene}
                changesSummary={changesSummary}
              />
            ) : (
              <PreviewPanel
                originalScene={scene}
                previewScene={previewScene}
                isGenerating={isGenerating}
                changes={[]}
                deselectedChanges={deselectedChanges}
                onToggleChange={handleToggleChange}
                preserveSceneDirection={preserveSceneDirection}
                preserveBeatFrames={preserveBeatFrames}
              />
            )}
          </div>
        )}

        <DialogFooter>
          <div className="flex items-center justify-between gap-3 w-full flex-wrap">
            <span className="text-sm text-gray-600 dark:text-gray-400 truncate max-w-xl">
              {changeStatusMessage}
            </span>

            <div className="flex items-center gap-2">
              {!showPreview ? (
                <>
                  {isGenerating && onMinimize && (
                    <Button
                      variant="outline"
                      onClick={handleMinimizeToToast}
                    >
                      <Minimize2 className="w-4 h-4 mr-1.5" />
                      Keep Editing
                    </Button>
                  )}
                  {isGenerating && (
                    <Button
                      variant="outline"
                      onClick={handleCancelGeneration}
                    >
                      <X className="w-4 h-4 mr-1.5" />
                      Cancel
                    </Button>
                  )}
                  <Button
                    onClick={() => void handleGeneratePreview()}
                    disabled={!hasDirection || isGenerating}
                  >
                    {isGenerating ? (
                      <>
                        <Loader className="w-4 h-4 animate-spin mr-2" />
                        Directing ({formatElapsedClock(generatingElapsedMs)})…
                      </>
                    ) : (
                      <>
                        <Eye className="w-4 h-4 mr-2" />
                        Generate Preview
                      </>
                    )}
                  </Button>
                </>
              ) : (
                <Button
                  onClick={handleApplyChanges}
                  disabled={!canApplyPreview || isGenerating || isApplying}
                  className="bg-sf-primary"
                >
                  {isApplying ? (
                    <>
                      <Loader className="w-4 h-4 animate-spin mr-2" />
                      Applying...
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 mr-2" />
                      Apply Changes
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
