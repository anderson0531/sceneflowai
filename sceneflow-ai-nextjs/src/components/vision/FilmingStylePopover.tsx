'use client'

import React, { useMemo, useState } from 'react'
import { Camera, Check, Clapperboard, Film, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  analyzeScriptShotGeography,
  CAMERA_MOVEMENT_META,
  COVERAGE_PATTERN_META,
  createFilmingStyleFromPreset,
  ESTABLISHING_POLICY_META,
  FILMING_STYLE_PRESETS,
  LENS_GRAMMAR_META,
  summarizeFilmingStyleBadge,
  VISUAL_PUNCTUATION_META,
  type CameraMovementStyle,
  type CoveragePattern,
  type EstablishingShotPolicy,
  type FilmingStylePresetId,
  type GlobalFilmingStyle,
  type LensGrammar,
  type VisualPunctuationRule,
} from '@/lib/script/filmingStyle'

interface FilmingStylePopoverProps {
  value: GlobalFilmingStyle
  onChange: (next: GlobalFilmingStyle) => void
  onPersist?: (next: GlobalFilmingStyle) => Promise<void> | void
  scriptScenes?: any[]
  onApplyToScenes?: (scope: 'flagged' | 'all', style: GlobalFilmingStyle) => void
  disabled?: boolean
}

export function FilmingStylePopover({
  value,
  onChange,
  onPersist,
  scriptScenes = [],
  onApplyToScenes,
  disabled = false,
}: FilmingStylePopoverProps) {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  const geoSummary = useMemo(() => {
    if (!Array.isArray(scriptScenes) || scriptScenes.length === 0) {
      return null
    }
    const geo = analyzeScriptShotGeography(scriptScenes, value)
    const required = geo.filter((g) => g.requiresEstablishingShot).length
    const missing = geo.filter((g) => g.missingEstablishingShot)
    const unwanted = geo.filter((g) => g.hasUnwantedEstablishingShot)
    const flaggedCount = missing.length + unwanted.length
    return {
      totalScenes: geo.length,
      required,
      missingCount: missing.length,
      unwantedCount: unwanted.length,
      flaggedCount,
      flaggedSceneNumbers: [...missing, ...unwanted].map((g) => g.sceneNumber).slice(0, 6),
    }
  }, [scriptScenes, value])

  const badgeLabel = summarizeFilmingStyleBadge(value)

  const updateStyle = (patch: Partial<GlobalFilmingStyle>, keepPreset = false) => {
    const next: GlobalFilmingStyle = {
      ...value,
      ...patch,
      presetId: keepPreset ? (patch.presetId ?? value.presetId) : 'custom',
      updatedAt: new Date().toISOString(),
    }
    onChange(next)
  }

  const selectPreset = (presetId: Exclude<FilmingStylePresetId, 'custom'>) => {
    const next = {
      ...createFilmingStyleFromPreset(presetId, value.customNotes),
      updatedAt: new Date().toISOString(),
    }
    onChange(next)
  }

  const togglePunctuation = (rule: VisualPunctuationRule) => {
    const has = value.visualPunctuation.includes(rule)
    const nextRules = has
      ? value.visualPunctuation.filter((r) => r !== rule)
      : [...value.visualPunctuation, rule]
    updateStyle({ visualPunctuation: nextRules })
  }

  const handleSaveAndClose = async () => {
    if (!onPersist) {
      setOpen(false)
      return
    }
    setSaving(true)
    try {
      await onPersist(value)
      setOpen(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && open && onPersist) {
          void onPersist(value)
        }
        setOpen(nextOpen)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled}
          className="h-8 text-xs gap-1.5 max-w-[230px] border-indigo-500/40 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-500/10"
          title="Configure project-wide filming style, establishing shots, camera movement, and shot grammar"
        >
          <Camera className="w-3.5 h-3.5 shrink-0 text-indigo-400" />
          <span className="truncate hidden sm:inline">{badgeLabel}</span>
          <span className="sm:hidden">Filming</span>
          {geoSummary && geoSummary.flaggedCount > 0 && (
            <span className="rounded-full bg-amber-500/20 border border-amber-400/40 px-1.5 py-0 text-[10px] font-semibold text-amber-300 tabular-nums shrink-0">
              {geoSummary.flaggedCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[min(calc(100vw-2rem),32rem)] p-0 border-gray-700 bg-gray-950 shadow-2xl"
        align="end"
        sideOffset={8}
      >
        <div className="p-4 max-h-[min(78vh,620px)] overflow-y-auto custom-scrollbar space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-white flex items-center gap-1.5">
                <Film className="w-4 h-4 text-indigo-400" />
                Global Filming Style &amp; Shot Grammar
              </p>
              <span className="text-[10px] uppercase tracking-wider font-semibold text-indigo-300 bg-indigo-500/15 border border-indigo-500/30 rounded-full px-2 py-0.5">
                Project-wide
              </span>
            </div>
            <p className="text-xs text-gray-400 mt-1 leading-relaxed">
              Applied across Audience Resonance audits, Scene Director rewrites, Scene Direction, and Still Director prompts.
            </p>
          </div>

          {/* Live deterministic shot-geography summary */}
          {geoSummary && (
            <div
              className={cn(
                'rounded-lg border px-3 py-2 text-xs leading-relaxed',
                geoSummary.flaggedCount > 0
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-100'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100'
              )}
            >
              {value.establishingShots === 'minimal_in_media_res' ? (
                geoSummary.unwantedCount > 0 ? (
                  <span>
                    <strong className="text-amber-300">
                      {geoSummary.unwantedCount} of {geoSummary.totalScenes} scene
                      {geoSummary.totalScenes === 1 ? '' : 's'}
                    </strong>{' '}
                    currently open with a conventional establishing shot (Scenes{' '}
                    {geoSummary.flaggedSceneNumbers.join(', ')}
                    {geoSummary.flaggedCount > geoSummary.flaggedSceneNumbers.length ? '…' : ''}).
                  </span>
                ) : (
                  <span>
                    All {geoSummary.totalScenes} scenes align with <strong>In Media Res</strong>{' '}
                    entry framing.
                  </span>
                )
              ) : geoSummary.missingCount > 0 ? (
                <span>
                  <strong className="text-amber-300">
                    {geoSummary.missingCount} of {geoSummary.required} location/time shift
                    {geoSummary.required === 1 ? '' : 's'}
                  </strong>{' '}
                  currently lack an opening Establishing Wide Shot (Scenes{' '}
                  {geoSummary.flaggedSceneNumbers.join(', ')}
                  {geoSummary.flaggedCount > geoSummary.flaggedSceneNumbers.length ? '…' : ''}).
                </span>
              ) : (
                <span>
                  All {geoSummary.required} location/time-shift scene
                  {geoSummary.required === 1 ? '' : 's'} already have establishing coverage.
                </span>
              )}
            </div>
          )}

          {/* Presets */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Style Presets
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                Object.keys(FILMING_STYLE_PRESETS) as Array<
                  Exclude<FilmingStylePresetId, 'custom'>
                >
              ).map((presetKey) => {
                const preset = FILMING_STYLE_PRESETS[presetKey]
                const active = value.presetId === presetKey
                return (
                  <button
                    key={presetKey}
                    type="button"
                    onClick={() => selectPreset(presetKey)}
                    className={cn(
                      'text-left rounded-lg border px-2.5 py-2 transition-colors',
                      active
                        ? 'border-indigo-400 bg-indigo-500/20 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white'
                    )}
                    title={preset.summary}
                  >
                    <div className="text-xs font-semibold flex items-center justify-between gap-1">
                      <span className="truncate">{preset.shortLabel}</span>
                      {active && <Check className="w-3 h-3 text-indigo-300 shrink-0" />}
                    </div>
                    <p className="text-[10px] text-slate-400 line-clamp-2 mt-0.5 leading-snug">
                      {preset.summary}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Establishing Shots Policy */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Establishing Shots
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(Object.keys(ESTABLISHING_POLICY_META) as EstablishingShotPolicy[]).map((key) => {
                const meta = ESTABLISHING_POLICY_META[key]
                const active = value.establishingShots === key
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => updateStyle({ establishingShots: key })}
                    title={meta.directive}
                    className={cn(
                      'rounded-md border px-2 py-1.5 text-[11px] font-medium text-center transition-colors',
                      active
                        ? 'border-cyan-400 bg-cyan-500/20 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                    )}
                  >
                    {meta.shortLabel}
                  </button>
                )
              })}
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              {ESTABLISHING_POLICY_META[value.establishingShots].directive}
            </p>
          </div>

          {/* Camera Movement & Coverage Pattern */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Camera Movement
              </label>
              <select
                value={value.cameraMovement}
                onChange={(e) =>
                  updateStyle({ cameraMovement: e.target.value as CameraMovementStyle })
                }
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-400"
              >
                {(Object.keys(CAMERA_MOVEMENT_META) as CameraMovementStyle[]).map((key) => (
                  <option key={key} value={key}>
                    {CAMERA_MOVEMENT_META[key].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Coverage Pattern
              </label>
              <select
                value={value.coveragePattern}
                onChange={(e) =>
                  updateStyle({ coveragePattern: e.target.value as CoveragePattern })
                }
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-400"
              >
                {(Object.keys(COVERAGE_PATTERN_META) as CoveragePattern[]).map((key) => (
                  <option key={key} value={key}>
                    {COVERAGE_PATTERN_META[key].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Lens Grammar */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Lens &amp; Framing Feel
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(LENS_GRAMMAR_META) as LensGrammar[]).map((key) => {
                const active = value.lensGrammar === key
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => updateStyle({ lensGrammar: key })}
                    className={cn(
                      'rounded-md border px-2.5 py-1.5 text-[11px] font-medium text-left transition-colors',
                      active
                        ? 'border-indigo-400 bg-indigo-500/20 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                    )}
                  >
                    {LENS_GRAMMAR_META[key].label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Visual Punctuation Chips */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Visual Punctuation &amp; Inserts
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(VISUAL_PUNCTUATION_META) as VisualPunctuationRule[]).map((rule) => {
                const active = value.visualPunctuation.includes(rule)
                return (
                  <button
                    key={rule}
                    type="button"
                    onClick={() => togglePunctuation(rule)}
                    title={VISUAL_PUNCTUATION_META[rule].directive}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors',
                      active
                        ? 'border-purple-400/70 bg-purple-500/20 text-purple-100'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    )}
                  >
                    {active && <Sparkles className="w-3 h-3 text-purple-300" />}
                    {VISUAL_PUNCTUATION_META[rule].label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Custom Cinematography Note */}
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Cinematography Note (optional)
            </label>
            <Textarea
              value={value.customNotes || ''}
              onChange={(e) =>
                updateStyle({ customNotes: e.target.value || undefined }, true)
              }
              placeholder="e.g. Never show the antagonist's face clearly until Scene 8; keep exteriors overcast and wide…"
              className="min-h-[60px] text-xs bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-500"
            />
          </div>

          {/* Actions */}
          <div className="flex flex-col gap-2 pt-1 border-t border-slate-800">
            {onApplyToScenes && geoSummary && geoSummary.totalScenes > 0 && (
              <div className="flex items-center gap-2">
                {geoSummary.flaggedCount > 0 && (
                  <Button
                    size="sm"
                    onClick={async () => {
                      await onPersist?.(value)
                      setOpen(false)
                      onApplyToScenes('flagged', value)
                    }}
                    className="flex-1 h-8 text-xs bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-semibold"
                  >
                    <Clapperboard className="w-3.5 h-3.5 mr-1.5" />
                    Fix {geoSummary.flaggedCount} Flagged Scene
                    {geoSummary.flaggedCount === 1 ? '' : 's'}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    await onPersist?.(value)
                    setOpen(false)
                    onApplyToScenes('all', value)
                  }}
                  className="flex-1 h-8 text-xs border-indigo-500/40 text-indigo-200 hover:bg-indigo-500/15"
                >
                  Apply to All {geoSummary.totalScenes} Scenes
                </Button>
              </div>
            )}
            <Button
              size="sm"
              variant="secondary"
              disabled={saving}
              className="w-full h-8 text-xs"
              onClick={() => void handleSaveAndClose()}
            >
              {saving ? 'Saving…' : 'Save Style'}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
