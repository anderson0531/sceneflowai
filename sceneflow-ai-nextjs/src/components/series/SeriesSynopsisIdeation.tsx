'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, Loader2, RotateCcw, Sparkles, Users } from 'lucide-react'
import { cn } from '@/lib/utils'
import { DictationTextarea } from '@/components/ui/DictationTextarea'
import { AudienceDescriptionField } from '@/components/audience/AudienceDescriptionField'
import { ArtStyleDirectorField } from '@/components/art-style/ArtStyleDirectorField'
import {
  getSeriesProductionProfile,
  seriesProductionFormatsByCategory,
} from '@/config/series/productionFormats'
import type { AudienceDefinition } from '@/lib/types/audienceResonance'
import type { ArtStyleSpec } from '@/lib/artStyle/globalArtStyle'
import type {
  ClarifySynopsisResult,
  ClarifySynopsisSurface,
  SeriesSynopsisLock,
  SynopsisMessage,
} from '@/lib/series/clarifySynopsis'
import type { SeriesStorylineMode } from '@/types/series'
import { DEFAULT_ART_STYLE } from '@/lib/treatment/blueprintFoundation'
import type { ProductionStrategyProfile } from '@/lib/production/productionStrategy'
import { ProductionStrategySelector } from '@/components/production/ProductionStrategySelector'

interface SeriesSynopsisIdeationProps {
  format: string
  onFormatChange: (format: string) => void
  storylineMode?: SeriesStorylineMode
  onStorylineModeChange?: (mode: SeriesStorylineMode) => void
  audience: AudienceDefinition
  onAudienceChange: (audience: AudienceDefinition) => void
  artStyle?: string
  artStyleSpec?: ArtStyleSpec | null
  onArtStyleChange: (artStyle: string, spec?: ArtStyleSpec) => void
  lockedBySeries?: {
    seriesId: string
    seriesTitle?: string
  } | null
  episodeCount: number
  /** Quiet “Starts as 5 episodes.” line under the format chips. */
  showEpisodeHint?: boolean
  /** Series bible vs a single blueprint. Defaults to series. */
  surface?: ClarifySynopsisSurface
  /** Project length hint sent with clarify. */
  scope?: string
  audienceHint?: string
  initialDraft?: string
  initialLock?: SeriesSynopsisLock | null
  onLockedChange: (locked: SeriesSynopsisLock | null) => void
  seriesId?: string
  /** Credit attribution for the audience refine call. */
  projectId?: string
  /** Optional Production Strategy (Full Motion, Smart 4K Express, AI Hybrid, Live Studio + AI Hybrid). */
  productionStrategy?: ProductionStrategyProfile
  onProductionStrategyChange?: (strategy: ProductionStrategyProfile) => void
}

const FALLBACK_PLACEHOLDER = 'e.g., Describe the series you want to make.'

export function SeriesSynopsisIdeation({
  format,
  onFormatChange,
  storylineMode = 'episodic',
  onStorylineModeChange,
  audience,
  onAudienceChange,
  artStyle = DEFAULT_ART_STYLE,
  artStyleSpec,
  onArtStyleChange,
  lockedBySeries,
  episodeCount,
  showEpisodeHint = false,
  surface = 'series',
  scope,
  audienceHint = '(optional, shared across the series)',
  initialDraft = '',
  initialLock = null,
  onLockedChange,
  seriesId,
  projectId,
  productionStrategy,
  onProductionStrategyChange,
}: SeriesSynopsisIdeationProps) {
  const [draft, setDraft] = useState(initialLock ? '' : initialDraft)
  const [turns, setTurns] = useState<SynopsisMessage[]>([])
  const [proposed, setProposed] = useState<string | null>(initialLock?.synopsis ?? null)
  const [locked, setLocked] = useState<SeriesSynopsisLock | null>(initialLock)
  const [inferred, setInferred] = useState<{ genre?: string; tone?: string }>({
    genre: initialLock?.genre,
    tone: initialLock?.tone,
  })
  const [readyToLock, setReadyToLock] = useState(Boolean(initialLock))
  const [isClarifying, setIsClarifying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [contextStale, setContextStale] = useState(false)
  const [typesOpen, setTypesOpen] = useState(false)

  const audienceText = (audience.description || '').trim()
  const contextSignature = `${format}::${storylineMode}::${audienceText}`
  const signedRef = useRef<string | null>(initialLock ? contextSignature : null)
  const contextSignatureRef = useRef(contextSignature)
  contextSignatureRef.current = contextSignature
  const onLockedChangeRef = useRef(onLockedChange)
  onLockedChangeRef.current = onLockedChange

  useEffect(() => {
    if (!signedRef.current || signedRef.current === contextSignature) return
    signedRef.current = contextSignature
    if (turns.length === 0) return
    setLocked(null)
    setContextStale(true)
    onLockedChangeRef.current(null)
  }, [contextSignature, turns.length])

  const clearLock = useCallback(() => {
    setLocked(null)
    onLockedChangeRef.current(null)
  }, [])

  const handleClarify = useCallback(async () => {
    const text = draft.trim()
    if (!text || isClarifying) return

    const previousTurns = turns
    const nextMessages: SynopsisMessage[] = [...turns, { role: 'user', content: text }]
    const requestSignature = contextSignatureRef.current
    setTurns(nextMessages)
    setDraft('')
    setError(null)
    setIsClarifying(true)

    try {
      const response = await fetch('/api/series/clarify-synopsis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productionFormat: format,
          episodeCount,
          storylineMode: surface === 'series' ? storylineMode : undefined,
          targetAudience: audienceText || undefined,
          artStyle,
          surface,
          scope: surface === 'project' ? scope : undefined,
          messages: nextMessages,
          currentSynopsis: proposed || undefined,
          seriesId,
        }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.success) {
        const message =
          response.status === 402
            ? 'Not enough credits to clarify this synopsis.'
            : data?.error || 'Could not clarify the synopsis.'
        throw new Error(message)
      }
      const result = data.result as ClarifySynopsisResult
      setTurns([
        ...nextMessages,
        { role: 'assistant', content: result.assistantMessage },
      ])
      setProposed(result.synopsis)
      setInferred({ genre: result.genre, tone: result.tone })
      setReadyToLock(result.readyToLock)
      signedRef.current = requestSignature
      setContextStale(contextSignatureRef.current !== requestSignature)
      clearLock()
    } catch (err) {
      setTurns(previousTurns)
      setDraft(text)
      setError(err instanceof Error ? err.message : 'Could not clarify the synopsis.')
    } finally {
      setIsClarifying(false)
    }
  }, [
    artStyle,
    audienceText,
    clearLock,
    draft,
    episodeCount,
    format,
    isClarifying,
    proposed,
    scope,
    seriesId,
    storylineMode,
    surface,
    turns,
  ])

  const handleConfirm = useCallback(() => {
    const synopsis = proposed?.trim()
    if (!synopsis) return
    const next: SeriesSynopsisLock = {
      synopsis,
      genre: inferred.genre,
      tone: inferred.tone,
    }
    setLocked(next)
    setContextStale(false)
    onLockedChangeRef.current(next)
  }, [inferred.genre, inferred.tone, proposed])

  const handleRevise = useCallback(() => {
    if (!locked) return
    setProposed(locked.synopsis)
    setReadyToLock(true)
    clearLock()
  }, [clearLock, locked])

  const handleStartOver = useCallback(() => {
    setDraft('')
    setTurns([])
    setProposed(null)
    setInferred({})
    setReadyToLock(false)
    setError(null)
    setContextStale(false)
    signedRef.current = null
    clearLock()
  }, [clearLock])

  const showThread = turns.length > 0
  const selectedType = getSeriesProductionProfile(format)
  const selectedLabel = selectedType?.label ?? 'Narrative'
  const composerPlaceholder = proposed
    ? 'Add a clarification…'
    : selectedType?.placeholder || FALLBACK_PLACEHOLDER
  const typeGroups = seriesProductionFormatsByCategory()

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <label className="text-sm font-medium text-gray-300">
            Production Type: <span className="text-white">{selectedLabel}</span>
          </label>
          <button
            type="button"
            onClick={() => setTypesOpen((open) => !open)}
            aria-expanded={typesOpen}
            className="shrink-0 rounded-md border border-gray-700 px-2.5 py-1 text-xs font-medium text-gray-300 hover:bg-gray-800"
          >
            {typesOpen ? 'Hide' : 'Show'}
          </button>
        </div>
        {typesOpen ? (
          <div className="space-y-3">
            {typeGroups.map((group) => (
              <div key={group.id}>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  {group.label}
                </p>
                <div className="flex flex-wrap gap-2">
                  {group.formats.map((item) => {
                    const selected = format === item.value
                    return (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => onFormatChange(item.value)}
                        disabled={isClarifying}
                        className={cn(
                          'text-left rounded-lg border px-3 py-2 transition-colors',
                          selected
                            ? 'border-cyan-500/50 bg-cyan-500/10'
                            : 'border-gray-700 bg-gray-800/50 hover:border-gray-600',
                          isClarifying && 'cursor-not-allowed opacity-60'
                        )}
                      >
                        <p className="text-sm font-medium text-white">{item.label}</p>
                        <p className="text-xs text-gray-500 mt-0.5 max-w-[14rem]">{item.hint}</p>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : null}
        {showEpisodeHint ? (
          <p className="text-xs text-gray-500 mt-2">
            Season 1 starts with {episodeCount} {episodeCount === 1 ? 'episode' : 'episodes'} (
            {storylineMode === 'serialized' ? 'continuous season-long storyline' : 'episodic'}).
          </p>
        ) : null}
      </div>

      {surface === 'series' && onStorylineModeChange ? (
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">
            Season Storyline Structure
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isClarifying}
              onClick={() => onStorylineModeChange('serialized')}
              className={cn(
                'text-left rounded-xl border p-3 transition-colors',
                storylineMode === 'serialized'
                  ? 'border-purple-500/60 bg-purple-500/10'
                  : 'border-gray-700 bg-gray-800/40 hover:border-gray-600',
                isClarifying && 'cursor-not-allowed opacity-60'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white">Season-Long Storyline</span>
                <span className="rounded-full bg-purple-500/20 px-2 py-0.5 text-[10px] font-medium text-purple-200 border border-purple-500/30">
                  Serialized
                </span>
              </div>
              <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                One continuous story unfolding in depth across all {episodeCount} episodes of Season 1, with direct cliffhanger pickups and a season finale climax.
              </p>
            </button>

            <button
              type="button"
              disabled={isClarifying}
              onClick={() => onStorylineModeChange('episodic')}
              className={cn(
                'text-left rounded-xl border p-3 transition-colors',
                storylineMode === 'episodic'
                  ? 'border-cyan-500/60 bg-cyan-500/10'
                  : 'border-gray-700 bg-gray-800/40 hover:border-gray-600',
                isClarifying && 'cursor-not-allowed opacity-60'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white">Episodic</span>
                <span className="rounded-full bg-cyan-500/20 px-2 py-0.5 text-[10px] font-medium text-cyan-200 border border-cyan-500/30">
                  Standalone
                </span>
              </div>
              <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                Each episode tells and resolves its own focused story while sharing the same world, cast, and recurring threads.
              </p>
            </button>
          </div>
        </div>
      ) : null}

      {productionStrategy && onProductionStrategyChange ? (
        <ProductionStrategySelector
          value={productionStrategy}
          onChange={onProductionStrategyChange}
          disabled={isClarifying}
          compact
          hint={surface === 'series' ? '(inherited by all episodes)' : '(guides script & budget)'}
        />
      ) : null}

      <div>
        <label className="flex items-center gap-2 text-sm font-medium text-gray-300 mb-2">
          <Users className="w-4 h-4 text-cyan-400" />
          Target Audience{' '}
          <span className="text-gray-500 text-xs font-normal">{audienceHint}</span>
        </label>
        <AudienceDescriptionField
          value={audience}
          onChange={onAudienceChange}
          context={{
            title: proposed || draft || undefined,
            format,
          }}
          projectId={projectId}
          rows={3}
        />
      </div>

      <div className="space-y-3">
        <label className="block text-sm font-medium text-gray-300">
          Synopsis <span className="text-cyan-400">*</span>
        </label>

        {showThread ? (
          <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
            {turns.map((turn, index) => (
              <div
                key={`${turn.role}-${index}`}
                className={cn(
                  'rounded-lg px-3 py-2 text-sm leading-relaxed',
                  turn.role === 'user'
                    ? 'bg-gray-800 text-gray-200'
                    : 'border border-cyan-500/20 bg-cyan-500/5 text-gray-200'
                )}
              >
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                  {turn.role === 'user' ? 'You' : 'Clarify'}
                </p>
                {turn.content}
              </div>
            ))}
          </div>
        ) : null}

        {proposed && !locked ? (
          <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-3">
            <p className="text-xs font-medium text-emerald-200">Proposed synopsis</p>
            <p className="text-sm leading-relaxed text-gray-200 whitespace-pre-line max-h-60 overflow-y-auto pr-1">
              {proposed}
            </p>
            {readyToLock && !contextStale ? (
              <p className="text-[11px] text-emerald-300/90">
                This synopsis is specific enough to confirm.
              </p>
            ) : null}
            {contextStale ? (
              <p className="text-[11px] text-amber-200">
                Production type, audience, or art style changed. Clarify again so the synopsis
                matches, or confirm this version.
              </p>
            ) : null}
            <button
              type="button"
              onClick={handleConfirm}
              disabled={isClarifying}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-100 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Confirm synopsis
            </button>
          </div>
        ) : null}

        {locked ? (
          <div className="space-y-3 rounded-lg border border-cyan-500/30 bg-cyan-500/5 px-3 py-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-cyan-100">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
              Synopsis confirmed
            </div>
            <p className="text-sm leading-relaxed text-gray-100 whitespace-pre-line max-h-60 overflow-y-auto pr-1">
              {locked.synopsis}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleRevise}
                className="rounded-md border border-gray-600 px-2.5 py-1 text-xs font-medium text-gray-200 hover:bg-gray-800"
              >
                Revise
              </button>
              <button
                type="button"
                onClick={handleStartOver}
                className="inline-flex items-center gap-1.5 rounded-md border border-gray-600 px-2.5 py-1 text-xs font-medium text-gray-200 hover:bg-gray-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Start over
              </button>
            </div>
          </div>
        ) : (
          <>
            <DictationTextarea
              value={draft}
              onChange={setDraft}
              placeholder={composerPlaceholder}
              rows={proposed ? 3 : 4}
              disabled={isClarifying}
              className="bg-gray-800 border-gray-700 text-white min-h-24 focus:border-cyan-500/50 focus:ring-cyan-500/20"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleClarify}
                disabled={isClarifying || !draft.trim()}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/50',
                  isClarifying || !draft.trim()
                    ? 'cursor-not-allowed border-gray-700 bg-gray-800/40 text-gray-500'
                    : 'border-cyan-500/50 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25'
                )}
              >
                {isClarifying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {isClarifying ? 'Clarifying synopsis…' : 'Clarify Synopsis'}
              </button>
              {proposed ? (
                <button
                  type="button"
                  onClick={handleStartOver}
                  disabled={isClarifying}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 px-3 py-1.5 text-xs font-medium text-gray-300 hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Start over
                </button>
              ) : null}
            </div>
          </>
        )}

        {error ? <p className="text-[11px] text-red-300">{error}</p> : null}
      </div>

      <ArtStyleDirectorField
        artStyle={artStyle || DEFAULT_ART_STYLE}
        artStyleSpec={artStyleSpec}
        onArtStyleChange={onArtStyleChange}
        lockedBySeries={lockedBySeries}
        scopeLabel={surface === 'series' ? 'series' : 'blueprint'}
        surface="gray"
        storyContext={{
          storyline: locked?.synopsis || proposed || draft || undefined,
          genre: locked?.genre || inferred.genre,
          tone: locked?.tone || inferred.tone,
          targetAudience: audienceText || undefined,
          format,
          isSeries: surface === 'series',
          episodeCount,
        }}
      />
    </div>
  )
}
