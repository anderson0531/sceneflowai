'use client'

import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { Film, Loader, Zap } from 'lucide-react'
import { StatusFilterBar } from '@/components/vision/StatusFilterBar'
import { StoryboardQualityToggle } from './StoryboardQualityToggle'
import {
  StoryboardGenerationModeToggle,
  VideoSourceMethodToggle,
} from './StoryboardGenerationModeToggle'
import {
  estimateVideoAgentCredits,
  type VideoGenerationMode,
  type VideoGenerationQuality,
  type VideoSourceMethod,
} from '@/lib/video/videoGenerationPolicy'
import type { StillGenerationMode } from '@/lib/generation/stillPolicy'
import {
  videoMatchesFilters,
  type VideoAttentionFilter,
  type VideoClipFacts,
} from '@/lib/vision/videoClipFilters'

const videoShowLabels: Record<VideoAttentionFilter, string> = {
  all: 'All',
  needs_action: 'Needs action',
  in_the_can: 'In the Can',
  prompt_changed: 'Prompt changed',
  error: 'Error',
  no_clip: 'No clip',
}

const videoShowTooltips: Record<VideoAttentionFilter, string> = {
  all: 'Every clip in this scene.',
  needs_action: 'Clips that are unfinished, or whose prompt changed.',
  in_the_can: 'Clips that finished rendering.',
  prompt_changed: 'Clips whose prompt changed after the render.',
  error: 'Clips that failed to render.',
  no_clip: 'Shots that are still waiting on a clip.',
}

function numberedShotLine(number: number, description: string): { visible: string; full: string } {
  const full = description.replace(/\s+/g, ' ').trim()
  const body = full.length > 48 ? `${full.slice(0, 48)}…` : full
  return { visible: body ? `${number}: ${body}` : String(number), full }
}

export type VideoAgentScope = 'missing' | 'selected'

export const CLIPS_AGENT_CONCURRENCY_OPTIONS = [1, 2, 3, 4] as const
export const DEFAULT_CLIPS_AGENT_CONCURRENCY = 1
const CLIPS_CONCURRENCY_STORAGE_KEY = 'sceneflow.clipsAgent.concurrency'

function readStoredClipsConcurrency(fallback: number): number {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = Number(window.localStorage.getItem(CLIPS_CONCURRENCY_STORAGE_KEY))
    if (
      Number.isInteger(raw) &&
      (CLIPS_AGENT_CONCURRENCY_OPTIONS as readonly number[]).includes(raw)
    ) {
      return raw
    }
  } catch {
    // Ignore storage access failures in private browsing
  }
  return fallback
}

export interface VideoAgentConfirmOptions {
  scope: VideoAgentScope
  selectedSegmentIds: string[]
  quality: VideoGenerationQuality
  generationMode: VideoGenerationMode
  sourceMethod?: VideoSourceMethod
  /** When true, intentionally include burned-in captions in generated clip prompts (default false). */
  includeCaptions?: boolean
  /** Max concurrent clip generations (1 = sequential, most reliable against 429s). */
  concurrency?: number
}

export interface VideoAgentBeatOption {
  segmentId: string
  sequenceIndex: number
  /** Full shot description. The row shows a numbered, truncated line. */
  description?: string
  hasVideo: boolean
  isRendering: boolean
  hasError: boolean
  eligible: boolean
  /** True when the shot has a start frame (required only for Creative / Kling AI or Frame-to-Video). */
  hasStartFrame?: boolean
  hasEndFrame?: boolean
  promptChanged?: boolean
  imageTier?: 'draft' | 'final'
  /** True when a non-English stream is active and this shot retains the English master clip by default. */
  retainsMasterInLanguage?: boolean
}

interface VideoAgentConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  beats: VideoAgentBeatOption[]
  isRunning?: boolean
  onConfirm: (options: VideoAgentConfirmOptions) => void
  defaultQuality?: VideoGenerationQuality
  defaultGenerationMode?: VideoGenerationMode
  defaultSourceMethod?: VideoSourceMethod
  defaultIncludeCaptions?: boolean
  streamLanguage?: string
  streamLanguageLabel?: string
}

function clipFacts(beat: VideoAgentBeatOption): VideoClipFacts {
  return {
    key: beat.segmentId,
    status: beat.isRendering
      ? 'rendering'
      : beat.hasVideo
        ? 'complete'
        : beat.hasError
          ? 'error'
          : 'queued',
    promptChanged: !!beat.promptChanged,
    imageTier: beat.imageTier,
  }
}

function beatEligibleForScope(
  beat: VideoAgentBeatOption,
  scope: VideoAgentScope,
  requiresFrames = false
): boolean {
  if (!beat.eligible || beat.isRendering) return false
  if (requiresFrames && beat.hasStartFrame === false) return false
  if (scope === 'missing') {
    if (beat.retainsMasterInLanguage) return false
    return !beat.hasVideo
  }
  return true
}

export function VideoAgentConfirmDialog({
  open,
  onOpenChange,
  beats,
  isRunning = false,
  onConfirm,
  defaultQuality = 'draft',
  defaultGenerationMode = 'standard',
  defaultSourceMethod = 'auto',
  defaultIncludeCaptions = false,
  streamLanguage = 'en',
  streamLanguageLabel,
}: VideoAgentConfirmDialogProps) {
  const t = useTranslations('production.videoAgent')
  const tCommon = useTranslations('common')
  const [scope, setScope] = useState<VideoAgentScope>('missing')
  const [quality, setQuality] = useState<VideoGenerationQuality>(defaultQuality)
  const [generationMode, setGenerationMode] =
    useState<VideoGenerationMode>(defaultGenerationMode)
  const [sourceMethod, setSourceMethod] =
    useState<VideoSourceMethod>(
      defaultGenerationMode === 'creative' ? 'frame' : defaultSourceMethod
    )
  const [includeCaptions, setIncludeCaptions] = useState<boolean>(defaultIncludeCaptions)
  const [concurrency, setConcurrency] = useState<number>(DEFAULT_CLIPS_AGENT_CONCURRENCY)
  const [selectedSegmentIds, setSelectedSegmentIds] = useState<string[]>([])
  const [clipAttention, setClipAttention] = useState<VideoAttentionFilter>('all')

  useEffect(() => {
    if (!open) return
    setScope('missing')
    setQuality(defaultQuality)
    setGenerationMode(defaultGenerationMode)
    setSourceMethod(
      defaultGenerationMode === 'creative' ? 'frame' : defaultSourceMethod
    )
    setIncludeCaptions(defaultIncludeCaptions)
    setConcurrency(readStoredClipsConcurrency(DEFAULT_CLIPS_AGENT_CONCURRENCY))
    setClipAttention('all')
  }, [open, defaultQuality, defaultGenerationMode, defaultSourceMethod, defaultIncludeCaptions])

  const handleConcurrencyChange = (next: number) => {
    setConcurrency(next)
    try {
      window.localStorage.setItem(CLIPS_CONCURRENCY_STORAGE_KEY, String(next))
    } catch {
      // Ignore storage access failures
    }
  }

  const effectiveSourceMethod: VideoSourceMethod =
    generationMode === 'creative' ? 'frame' : sourceMethod
  const requiresFrames =
    generationMode === 'creative' || effectiveSourceMethod === 'frame'

  const checklistBeats = useMemo(
    () => beats.filter((beat) => beat.eligible),
    [beats]
  )

  const clipFilterActive = clipAttention !== 'all'

  useEffect(() => {
    if (!open) return
    const selected = checklistBeats
      .filter((beat) =>
        clipFilterActive
          ? videoMatchesFilters(clipFacts(beat), clipAttention, 'all') &&
            (!requiresFrames || beat.hasStartFrame !== false)
          : beatEligibleForScope(beat, scope, requiresFrames)
      )
      .map((beat) => beat.segmentId)
    setSelectedSegmentIds(selected)
  }, [open, scope, checklistBeats, clipAttention, clipFilterActive, requiresFrames])

  const selectedSet = useMemo(() => new Set(selectedSegmentIds), [selectedSegmentIds])

  const toggleBeat = (segmentId: string, checked: boolean) => {
    setSelectedSegmentIds((prev) => {
      if (checked) return prev.includes(segmentId) ? prev : [...prev, segmentId]
      return prev.filter((id) => id !== segmentId)
    })
  }

  const creditTotal = estimateVideoAgentCredits({
    count: selectedSegmentIds.length,
    quality,
    mode: generationMode,
  })
  const isLanguageStream = Boolean(
    streamLanguage && streamLanguage.trim().toLowerCase() !== 'en'
  )
  const nothingSelected = selectedSegmentIds.length === 0
  const scopeBeats = checklistBeats.filter(
    (beat) => beatEligibleForScope(beat, scope, requiresFrames) || scope === 'selected'
  )
  const visibleBeats = clipFilterActive
    ? checklistBeats.filter((beat) => videoMatchesFilters(clipFacts(beat), clipAttention, 'all'))
    : scopeBeats

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-hidden flex flex-col bg-gray-900 border-gray-700 text-gray-100">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2 text-amber-200">
            <Zap className="w-5 h-5" />
            {t('title')}
            {isLanguageStream && (
              <span className="ml-1 rounded bg-cyan-500/20 border border-cyan-400/40 px-2 py-0.5 text-xs font-medium text-cyan-200">
                {streamLanguageLabel || streamLanguage.toUpperCase()}
              </span>
            )}
          </DialogTitle>
          <DialogDescription className="text-gray-400">
            {isLanguageStream
              ? `Batch-generate localized dialogue & signage clips for ${streamLanguageLabel || streamLanguage.toUpperCase()} (1 clip at a time to minimize 429s). Action and voiceover shots retain the master clip.`
              : t('description')}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 min-w-0 overflow-y-auto space-y-4 py-2 pr-1">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">
              {t('quality')}
            </p>
            <StoryboardQualityToggle
              value={quality}
              onChange={setQuality}
              previewLabel="360p"
              previewDisabled={generationMode === 'creative'}
              draftLabel={t('qualityDraft')}
              finalLabel={t('qualityFinal')}
              disabled={isRunning}
              ariaLabel="Video generation quality"
            />
            <p className="text-[11px] text-emerald-200/70 mt-2">
              {quality === 'final'
                ? t('qualityFinalHint')
                : quality === 'preview'
                  ? 'Ultra-fast 360p blocking preview (~70 cr / 15s). Upscale approved takes to 720p or 1080p directly.'
                  : t('qualityDraftHint')}
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">
              {t('generationMode')}
            </p>
            <StoryboardGenerationModeToggle
              value={generationMode}
              onChange={(mode: StillGenerationMode) => {
                setGenerationMode(mode)
                if (mode === 'creative') {
                  setSourceMethod('frame')
                  if (quality === 'preview') {
                    setQuality('draft')
                  }
                }
              }}
              standardLabel={t('modeStandard')}
              creativeLabel={t('modeCreative')}
              disabled={isRunning}
              ariaLabel="Video generation mode"
            />
            <p className="text-[11px] text-teal-200/70 mt-2">
              {generationMode === 'creative' ? t('modeCreativeHint') : t('modeStandardHint')}
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">
              Clip Source Method
            </p>
            <VideoSourceMethodToggle
              value={effectiveSourceMethod}
              onChange={setSourceMethod}
              referenceLabel="Reference"
              frameLabel="Frame (F2V)"
              disabled={isRunning}
              referenceDisabled={generationMode === 'creative'}
              ariaLabel="Video clip source method"
            />
            <p className="text-[11px] text-indigo-200/70 mt-2">
              {effectiveSourceMethod === 'auto'
                ? 'Auto (Per-Shot Router): routes Action shots to Veo 3.1 Bookend F2V, Continuation & Dialogue Close-Ups to F2V, and fresh multi-subject staging to Omni Ingredients (REF).'
                : effectiveSourceMethod === 'frame'
                  ? 'Frame-to-Video (F2V): interpolates between each shot’s Start Frame and End Frame with the F2V transition prompt.'
                  : 'Reference-to-Video (Ingredients): sends Continuity Library reference plates with the optimized scene direction prompt.'}
            </p>
          </div>

          <div className="rounded-md border border-gray-700/80 bg-gray-800/40 px-3 py-2">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <Checkbox
                checked={includeCaptions}
                onCheckedChange={(checked) => setIncludeCaptions(checked === true)}
                disabled={isRunning}
                className="mt-0.5"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium text-gray-200">
                  Intentionally include burned-in captions in clip prompts
                </span>
                <span className="block text-[11px] text-gray-400">
                  Off by default — prompts instruct the video model not to render subtitles or captions unless enabled.
                </span>
              </span>
            </label>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">
                Concurrent Runs
              </p>
              <span className="text-[10px] font-medium text-cyan-300/90">
                {concurrency === 1 ? 'Single-shot · Most reliable' : `${concurrency} parallel`}
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label="Clips Agent concurrent runs"
              className="inline-flex rounded-md border border-cyan-600/40 overflow-hidden"
            >
              {CLIPS_AGENT_CONCURRENCY_OPTIONS.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={concurrency === value}
                  disabled={isRunning}
                  onClick={() => handleConcurrencyChange(value)}
                  className={`px-3 py-1.5 text-xs font-medium tabular-nums transition-colors disabled:opacity-50 ${
                    concurrency === value
                      ? 'bg-cyan-600 text-white'
                      : 'bg-transparent text-cyan-200/80 hover:bg-cyan-900/30'
                  }`}
                >
                  {value === 1 ? '1 (Safest)' : String(value)}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-cyan-200/70 mt-2">
              {concurrency === 1
                ? 'Generates 1 clip at a time — most reliable against 429 rate limits while quotas are tight.'
                : `Generates up to ${concurrency} clips in parallel — faster, with automatic step-down if 429 rate limits occur.`}
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">
              {t('scope')}
            </p>
            <div className="inline-flex rounded-md border border-amber-600/40 overflow-hidden">
              {(['missing', 'selected'] as VideoAgentScope[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  disabled={isRunning}
                  onClick={() => {
                    setClipAttention('all')
                    setScope(value)
                  }}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                    scope === value
                      ? 'bg-amber-600 text-white'
                      : 'bg-transparent text-amber-200/80 hover:bg-amber-900/30'
                  }`}
                >
                  {value === 'selected' ? t('scopeRegenerate') : t('scopeMissing')}
                </button>
              ))}
            </div>
            {scope === 'selected' && (
              <p className="text-[11px] text-amber-200/70 mt-2">
                {t('scopeRegenerateHint')}
              </p>
            )}
          </div>

          <div className="min-w-0">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">
                  {t('beats')}
                </p>
                {scope === 'selected' && (
                  <button
                    type="button"
                    disabled={isRunning || selectedSegmentIds.length === 0}
                    onClick={() => setSelectedSegmentIds([])}
                    className="text-[11px] font-medium text-amber-200/80 hover:text-amber-100 disabled:pointer-events-none disabled:opacity-40"
                  >
                    {t('clearSelections')}
                  </button>
                )}
              </div>
              <StatusFilterBar
                activeSummary={clipAttention === 'all' ? '' : videoShowLabels[clipAttention]}
                onClear={() => setClipAttention('all')}
                groups={[
                  {
                    label: 'Show',
                    onSelect: (id) => setClipAttention(id as VideoAttentionFilter),
                    chips: (
                      [
                        ['all', 'All'],
                        ['needs_action', 'Needs action'],
                        ['in_the_can', 'In the Can'],
                        ['prompt_changed', 'Prompt changed'],
                        ['error', 'Error'],
                        ['no_clip', 'No clip'],
                      ] as Array<[VideoAttentionFilter, string]>
                    ).map(([id, label]) => ({
                      id,
                      label,
                      tooltip: videoShowTooltips[id],
                      active: clipAttention === id,
                      count:
                        id === 'all'
                          ? checklistBeats.length
                          : checklistBeats.filter((beat) =>
                              videoMatchesFilters(clipFacts(beat), id, 'all')
                            ).length,
                    })),
                  },
                ]}
              />
            </div>
            {checklistBeats.length === 0 ? (
              <p className="text-sm text-gray-500 py-4 text-center">
                {t('noBeats')}
              </p>
            ) : visibleBeats.length === 0 ? (
              <p className="text-sm text-gray-500 py-4 text-center">
                {t('filterEmpty')}
              </p>
            ) : (
              <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                {visibleBeats.map((beat) => {
                  const line = numberedShotLine(
                    beat.sequenceIndex + 1,
                    beat.description?.trim() || t('beatLabel', { number: beat.sequenceIndex + 1 })
                  )
                  return (
                  <label
                    key={beat.segmentId}
                    className="flex w-full min-w-0 box-border items-start gap-2 rounded border border-gray-700/80 bg-gray-800/40 p-2 cursor-pointer hover:bg-gray-800/70"
                  >
                    <Checkbox
                      checked={selectedSet.has(beat.segmentId)}
                      onCheckedChange={(checked) =>
                        toggleBeat(beat.segmentId, checked === true)
                      }
                      disabled={
                        isRunning ||
                        beat.isRendering ||
                        (requiresFrames && beat.hasStartFrame === false) ||
                        (!clipFilterActive && !beatEligibleForScope(beat, scope, requiresFrames))
                      }
                      className="mt-0.5 shrink-0"
                    />
                    <span className="min-w-0 flex-1">
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="flex items-center gap-1.5 min-w-0 text-sm text-gray-100">
                              <Film className="w-3.5 h-3.5 shrink-0 text-amber-300/80" />
                              <span className="block truncate flex-1 min-w-0">{line.visible}</span>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-sm bg-gray-900 text-white border border-gray-700">
                            {line.full}
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                      <span
                        className={`text-[10px] ${
                          beat.isRendering
                            ? 'text-indigo-300'
                            : requiresFrames && beat.hasStartFrame === false
                              ? 'text-amber-300'
                              : beat.retainsMasterInLanguage
                                ? 'text-cyan-300/80'
                                : beat.hasVideo
                                  ? 'text-green-400'
                                  : beat.hasError
                                    ? 'text-rose-400'
                                    : 'text-amber-400'
                        }`}
                      >
                        {beat.isRendering
                          ? t('rendering')
                          : requiresFrames && beat.hasStartFrame === false
                            ? 'Frames required for Creative (Kling AI)'
                            : beat.retainsMasterInLanguage
                              ? 'Retains master clip (no on-camera dialogue)'
                              : beat.hasVideo
                                ? t('hasVideo')
                                : beat.hasError
                                  ? t('failed')
                                  : t('missing')}
                      </span>
                    </span>
                  </label>
                  )
                })}
              </div>
            )}
            {selectedSegmentIds.length > 0 && (
              <p className="text-[11px] text-amber-300/60 mt-2">
                {t('videoCredits', {
                  credits: creditTotal,
                  count: selectedSegmentIds.length,
                })}
              </p>
            )}
          </div>
        </div>

        <DialogFooter className="shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isRunning}
          >
            {tCommon('actions.cancel')}
          </Button>
          <Button
            type="button"
            onClick={() =>
              onConfirm({
                scope,
                selectedSegmentIds,
                quality,
                generationMode,
                sourceMethod: effectiveSourceMethod,
                includeCaptions,
                concurrency,
              })
            }
            disabled={isRunning || nothingSelected}
            className="bg-amber-600 hover:bg-amber-700 text-white"
          >
            {isRunning ? (
              <>
                <Loader className="w-4 h-4 mr-2 animate-spin" />
                {t('running')}
              </>
            ) : (
              <>
                <Zap className="w-4 h-4 mr-2" />
                {t('confirm')}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
