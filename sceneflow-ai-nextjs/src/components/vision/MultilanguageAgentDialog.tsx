'use client'

import React, { useEffect, useMemo, useState } from 'react'
import {
  Check,
  CheckCircle2,
  Film,
  Globe,
  Languages,
  Loader2,
  Mic,
  Plus,
  ShieldCheck,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react'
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
import { GroupedLanguageSelector } from '@/components/vision/GroupedLanguageSelector'
import type { SceneProductionData } from '@/components/vision/scene-production/types'
import { FLAG_EMOJIS } from '@/constants/languages'
import { getLanguageDisplayName } from '@/lib/publish/buildLanguageAudioTrack'
import { normalizeStreamLanguage } from '@/lib/scene/languageClipVersions'
import type { ProjectStream } from '@/lib/streams/projectStreams'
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
  scenes: unknown[]
  sceneProductionState?: Record<string, SceneProductionData>
  streams?: ProjectStream[]
  initialLanguages?: string[]
  initialMode?: MultilanguageAgentMode
  isRunning?: boolean
  onStart: (options: MultilanguageAgentOptions) => void | Promise<void>
}

interface ModeCardMeta {
  id: MultilanguageAgentMode
  title: string
  badge: string
  description: string
  detail: string
  icon: React.ComponentType<{ className?: string }>
}

const MODE_CARDS: ModeCardMeta[] = [
  {
    id: 'previs_dialogue_audio',
    title: 'Pre-Vis / 4K Dialogue Audio',
    badge: 'Phase 1 · Active',
    description:
      'Translates all dialogue lines, narration, narration cues & captions, and synthesizes multi-voice tracks.',
    detail: 'Ready immediately in Screening Room, Pre-Vis MP4 stitch & Streams.',
    icon: Volume2,
  },
  {
    id: 'full_motion_dub',
    title: 'Full Motion · Dub Dialogue Shots',
    badge: 'Dubbing Bed + Stream',
    description:
      'Generates translated dialogue & narration audio across every scene, then opens Streams to dub MP4.',
    detail: 'Preserves background score & SFX via stem separation when rendering.',
    icon: Languages,
  },
  {
    id: 'full_motion_clips',
    title: 'Full Motion · Language Clips',
    badge: 'Speech + Lip-Sync Ready',
    description:
      'Builds translated dialogue audio first and stages spoken shots for localized lip-sync / clip generation.',
    detail: 'Best when dialogue faces are on camera in selected markets.',
    icon: Film,
  },
]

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
  scenes,
  sceneProductionState,
  streams = [],
  initialLanguages,
  initialMode,
  isRunning = false,
  onStart,
}: MultilanguageAgentDialogProps) {
  const readiness = useMemo(
    () =>
      assessMultilanguageProjectReadiness({
        scenes,
        sceneProductionState,
        streams,
      }),
    [scenes, sceneProductionState, streams]
  )

  const [mode, setMode] = useState<MultilanguageAgentMode>(
    initialMode || readiness.recommendedMode
  )
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(() => {
    const seed = initialLanguages?.length ? initialLanguages : ['es', 'ja', 'ar']
    return normalizeMultilanguageBatchList(seed).filter((l) => l !== 'en')
  })
  const [missingOnly, setMissingOnly] = useState(true)
  const [includeNarrationCues, setIncludeNarrationCues] = useState(true)
  const [includeCaptionsAndLabels, setIncludeCaptionsAndLabels] = useState(true)
  const [autoCreateStreams, setAutoCreateStreams] = useState(true)
  const [includePromoNarration, setIncludePromoNarration] = useState(true)
  const [concurrencyProfile, setConcurrencyProfile] = useState<'safe' | 'standard'>('safe')

  useEffect(() => {
    if (!open) return
    if (initialMode) {
      setMode(initialMode)
    }
    if (initialLanguages && initialLanguages.length > 0) {
      setSelectedLanguages(
        normalizeMultilanguageBatchList(initialLanguages).filter((l) => l !== 'en')
      )
    }
  }, [open, initialLanguages, initialMode])

  const displayedLanguageOptions = useMemo(() => {
    const combined = new Set<string>([...QUICK_PICK_LANGUAGES, ...selectedLanguages])
    for (const l of readiness.configuredLanguages) {
      if (l !== 'en') combined.add(l)
    }
    return Array.from(combined)
  }, [selectedLanguages, readiness.configuredLanguages])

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

  const batchSummary = useMemo(() => {
    let missingDialogueLines = 0
    let missingNarrationCues = 0
    let missingLegacyNarration = 0
    let readyCount = 0
    for (const lang of selectedLanguages) {
      const cov =
        coverageByLang.get(lang) ||
        assessLanguageCoverage({
          scenes,
          language: lang,
          streams,
        })
      missingDialogueLines += cov.missingDialogueLines
      missingNarrationCues += cov.missingNarrationCues
      missingLegacyNarration += cov.missingLegacyNarration
      if (cov.status === 'ready') readyCount += 1
    }
    return {
      missingDialogueLines,
      missingNarrationCues,
      missingLegacyNarration,
      readyCount,
    }
  }, [selectedLanguages, coverageByLang, scenes, streams])

  const toggleLanguage = (rawCode: string) => {
    if (!rawCode?.trim()) return
    const code = normalizeStreamLanguage(rawCode)
    if (!code || code === 'en') return
    setSelectedLanguages((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    )
  }

  const applyPack = (packLanguages: string[]) => {
    setSelectedLanguages((prev) => {
      const allAlreadySelected = packLanguages.every((l) => prev.includes(l))
      if (allAlreadySelected) {
        return prev.filter((l) => !packLanguages.includes(l))
      }
      return normalizeMultilanguageBatchList([...prev, ...packLanguages]).filter(
        (l) => l !== 'en'
      )
    })
  }

  const handleLaunch = () => {
    if (selectedLanguages.length === 0 || isRunning) return
    onOpenChange(false)
    void onStart({
      languages: selectedLanguages,
      mode,
      missingOnly,
      includeNarrationCues,
      includeCaptionsAndLabels,
      autoCreateStreams,
      includePromoNarration: readiness.promoSceneCount > 0 ? includePromoNarration : false,
      concurrencyProfile,
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden bg-slate-950 border-slate-800 text-slate-100">
        <DialogHeader className="px-6 pt-5 pb-4 shrink-0 border-b border-slate-800 bg-gradient-to-r from-cyan-950/35 via-slate-950 to-violet-950/35">
          <div className="flex items-start justify-between gap-3">
            <div>
              <DialogTitle className="text-lg font-semibold text-white flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500 to-violet-600 text-white">
                  <Languages className="w-4 h-4" />
                </span>
                Multi-Language Agent
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-400 mt-1">
                Add one or multiple target languages after completing your baseline 4K / Pre-Vis or Full Motion film — translating script dialogue, narration cues, captions &amp; voices in one walk-away pass.
              </DialogDescription>
            </div>
          </div>

          {/* Detected Project Baseline Strip */}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900/90 px-2.5 py-0.5 text-slate-200">
              <Sparkles className="w-3 h-3 text-cyan-300" />
              {readiness.totalStoryScenes} Story Scenes
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900/90 px-2.5 py-0.5 text-slate-200">
              <Mic className="w-3 h-3 text-indigo-300" />
              {readiness.totalDialogueLines} Dialogue Lines
              {readiness.totalNarrationCues > 0 ? ` · ${readiness.totalNarrationCues} Narration Cues` : ''}
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium',
                readiness.hasBaseline4KOrPreVis
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              )}
            >
              <CheckCircle2 className="w-3 h-3" />
              Pre-Vis / 4K Stills: {readiness.stillsReadyScenes}/{readiness.totalStoryScenes}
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
                Full Motion Clips: {readiness.clipsReadySegments}/{readiness.totalSegments}
              </span>
            )}
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-5">
          {/* 1. Target Workflow Mode */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                1. Localization Strategy
              </h3>
              <span className="text-[11px] text-cyan-300">
                Starts with Dialogue &amp; Narration Audio across selected languages
              </span>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {MODE_CARDS.map((card) => {
                const Icon = card.icon
                const active = mode === card.id
                return (
                  <button
                    key={card.id}
                    type="button"
                    data-testid={`multilang-mode-${card.id}`}
                    onClick={() => setMode(card.id)}
                    className={cn(
                      'flex flex-col items-start rounded-xl border p-3 text-left transition-all',
                      active
                        ? 'border-cyan-400/70 bg-cyan-500/10 ring-1 ring-cyan-400/30'
                        : 'border-slate-800 bg-slate-900/50 hover:border-slate-700 hover:bg-slate-900'
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-1.5 mb-1.5">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 text-xs font-semibold',
                          active ? 'text-white' : 'text-slate-200'
                        )}
                      >
                        <Icon className={cn('w-3.5 h-3.5', active ? 'text-cyan-300' : 'text-slate-400')} />
                        {card.title}
                      </span>
                    </div>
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
                2. Target Languages ({selectedLanguages.length} selected)
              </h3>
              <div className="flex items-center gap-2">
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
            </div>

            {/* Preset Language Packs */}
            <div className="flex flex-wrap gap-1.5">
              {MULTILANGUAGE_AGENT_PACKS.map((pack) => {
                const isSelected = pack.languages.every((l) => selectedLanguages.includes(l))
                return (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => applyPack(pack.languages)}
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

            {/* Quick Language Grid with Per-Language Readiness */}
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
                        <p className="text-xs font-medium truncate">
                          {getLanguageDisplayName(code)}
                        </p>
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

            {/* Selected Languages Queue Bar */}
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

          {/* 3. Execution Options */}
          <section className="rounded-xl border border-slate-800 bg-slate-900/45 p-3.5 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              3. Scope &amp; Safety Controls
            </h3>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
                <Checkbox
                  checked={missingOnly}
                  onCheckedChange={(checked) => setMissingOnly(Boolean(checked))}
                  className="mt-0.5"
                />
                <span>
                  <strong className="block font-medium text-white">
                    Skip completed audio (Missing Only)
                  </strong>
                  <span className="text-[11px] text-slate-400">
                    Preserves existing dialogue &amp; narration recordings so re-runs only fill gaps.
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
                  <strong className="block font-medium text-white">
                    Synthesize Narration Overlays
                  </strong>
                  <span className="text-[11px] text-slate-400">
                    Translates &amp; generates audio for shot-aligned Narration cues ({readiness.totalNarrationCues}).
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
                  <strong className="block font-medium text-white">
                    Translate Captions &amp; Mixer Overlays
                  </strong>
                  <span className="text-[11px] text-slate-400">
                    Populates Screening Room subtitles, beat captions, and mixer overlay text.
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
                  <strong className="block font-medium text-white">
                    Create Language Stream Drafts
                  </strong>
                  <span className="text-[11px] text-slate-400">
                    Registers streams in Production Streams &amp; Screening Room automatically.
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
                      Also Sync Promo Voiceover ({readiness.promoSceneCount} promo scene{readiness.promoSceneCount === 1 ? '' : 's'})
                    </strong>
                    <span className="text-[11px] text-slate-400">
                      Translates and synthesizes Promo voiceover cues in all selected languages.
                    </span>
                  </span>
                </label>
              )}
            </div>

            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-400">Rate-Limit Pacing:</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConcurrencyProfile('safe')}
                  className={cn(
                    'rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors',
                    concurrencyProfile === 'safe'
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                      : 'border-slate-700 text-slate-400 hover:text-white'
                  )}
                >
                  Safe Walk-Away (1 scene / pacing)
                </button>
                <button
                  type="button"
                  onClick={() => setConcurrencyProfile('standard')}
                  className={cn(
                    'rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors',
                    concurrencyProfile === 'standard'
                      ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-700 text-slate-400 hover:text-white'
                  )}
                >
                  Standard Parallel
                </button>
              </div>
            </div>
          </section>
        </div>

        <DialogFooter className="px-6 py-3.5 shrink-0 border-t border-slate-800 bg-slate-950/90 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-400">
            {selectedLanguages.length === 0 ? (
              'Select at least one target language.'
            ) : missingOnly &&
              batchSummary.missingDialogueLines === 0 &&
              batchSummary.missingNarrationCues === 0 &&
              batchSummary.missingLegacyNarration === 0 &&
              readiness.totalDialogueLines + readiness.totalNarrationCues > 0 ? (
              <span className="text-emerald-300">
                All selected languages already have complete audio (still syncs captions &amp; streams).
              </span>
            ) : (
              <span>
                Queued:{' '}
                <strong className="text-white">{selectedLanguages.length}</strong> language
                {selectedLanguages.length === 1 ? '' : 's'}
                {missingOnly
                  ? ` · ${batchSummary.missingDialogueLines} dialogue lines & ${batchSummary.missingNarrationCues + batchSummary.missingLegacyNarration} narration tracks to generate`
                  : ` · full refresh across ${readiness.totalStoryScenes} scenes`}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="border-slate-700 text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </Button>
            <Button
              type="button"
              data-testid="launch-multilang-agent-btn"
              disabled={selectedLanguages.length === 0 || isRunning}
              onClick={handleLaunch}
              className="bg-gradient-to-r from-cyan-600 to-violet-600 hover:from-cyan-500 hover:to-violet-500 text-white font-semibold"
            >
              {isRunning ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Agent Running…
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
