'use client'

import React from 'react'
import { Camera, Film, Image as ImageIcon, Layers, Monitor, Video } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  PRODUCTION_STRATEGY_PRESETS,
  PRODUCTION_STRATEGY_PRESET_LIST,
  createProductionStrategyProfile,
  normalizeStrategyMix,
  type ProductionStrategyPresetId,
  type ProductionStrategyProfile,
} from '@/lib/production/productionStrategy'

export interface ProductionStrategySelectorProps {
  value: ProductionStrategyProfile
  onChange: (next: ProductionStrategyProfile) => void
  disabled?: boolean
  compact?: boolean
  /** Optional caption shown next to the label (e.g. "inherited by all episodes"). */
  hint?: string
}

const PRESET_ICONS: Record<ProductionStrategyPresetId, React.ReactNode> = {
  live_studio_hybrid: <Video className="w-3.5 h-3.5 text-emerald-400" />,
  smart_4k_express: <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />,
  ai_hybrid: <Layers className="w-3.5 h-3.5 text-amber-400" />,
  full_motion: <Film className="w-3.5 h-3.5 text-purple-400" />,
}

const PRESET_ACCENTS: Record<ProductionStrategyPresetId, string> = {
  live_studio_hybrid: 'border-emerald-500/60 bg-emerald-500/10 text-emerald-100',
  smart_4k_express: 'border-cyan-500/60 bg-cyan-500/10 text-cyan-100',
  ai_hybrid: 'border-amber-500/60 bg-amber-500/10 text-amber-100',
  full_motion: 'border-purple-500/60 bg-purple-500/10 text-purple-100',
}

export function ProductionStrategySelector({
  value,
  onChange,
  disabled = false,
  compact = false,
  hint,
}: ProductionStrategySelectorProps) {
  const handleSelectPreset = (presetId: ProductionStrategyPresetId) => {
    if (disabled) return
    onChange(
      createProductionStrategyProfile(presetId, {
        liveStudioNotes: value.liveStudioNotes,
      })
    )
  }

  const handleLivePctChange = (nextLivePct: number) => {
    const remaining = Math.max(0, 100 - nextLivePct)
    const existingAiTotal = value.expressPct + value.motionPct
    const motionRatio = existingAiTotal > 0 ? value.motionPct / existingAiTotal : 0.35
    const nextMotionPct = Math.round(remaining * motionRatio)
    const nextExpressPct = Math.max(0, remaining - nextMotionPct)
    const mix = normalizeStrategyMix(nextLivePct, nextExpressPct, nextMotionPct)
    onChange({
      ...value,
      ...mix,
    })
  }

  const isLiveHybrid = value.presetId === 'live_studio_hybrid' || value.livePct > 0

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="flex items-center gap-1.5 text-sm font-medium text-gray-300">
          <Camera className="w-4 h-4 text-emerald-400" />
          Production Strategy
          {hint ? <span className="text-xs font-normal text-gray-500">{hint}</span> : null}
        </label>
        <span className="text-[11px] font-medium text-gray-400">
          {PRODUCTION_STRATEGY_PRESETS[value.presetId]?.shortLabel ?? 'Custom'}
        </span>
      </div>

      {/* 4 Strategy Cards */}
      <div className={cn('grid gap-2', compact ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2')}>
        {PRODUCTION_STRATEGY_PRESET_LIST.map((preset) => {
          const active = value.presetId === preset.id
          return (
            <button
              key={preset.id}
              type="button"
              disabled={disabled}
              onClick={() => handleSelectPreset(preset.id)}
              className={cn(
                'text-left rounded-xl border p-2.5 transition-colors',
                active
                  ? PRESET_ACCENTS[preset.id]
                  : 'border-gray-700/80 bg-gray-800/40 text-gray-300 hover:border-gray-600',
                disabled && 'cursor-not-allowed opacity-60'
              )}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                  {PRESET_ICONS[preset.id]}
                  {preset.label}
                </span>
                {preset.id === 'live_studio_hybrid' && (
                  <span className="rounded-full bg-emerald-500/20 border border-emerald-500/30 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-emerald-200">
                    No 15s Cap
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-gray-400">{preset.description}</p>
            </button>
          )
        })}
      </div>

      {/* Visual Mix Spectrum Bar */}
      <div className="rounded-lg border border-gray-800 bg-gray-900/60 px-3 py-2 space-y-1.5">
        <div className="flex h-2 w-full overflow-hidden rounded-full bg-gray-800">
          {value.livePct > 0 && (
            <div
              className="bg-emerald-500 transition-all"
              style={{ width: `${value.livePct}%` }}
              title={`Live Studio A-Roll: ${value.livePct}%`}
            />
          )}
          {value.expressPct > 0 && (
            <div
              className="bg-cyan-500 transition-all"
              style={{ width: `${value.expressPct}%` }}
              title={`4K Stills / Ken Burns: ${value.expressPct}%`}
            />
          )}
          {value.motionPct > 0 && (
            <div
              className="bg-purple-500 transition-all"
              style={{ width: `${value.motionPct}%` }}
              title={`AI Motion Clips: ${value.motionPct}%`}
            />
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-gray-400">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Live {value.livePct}%
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-cyan-500" />
              4K Stills {value.expressPct}%
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-purple-500" />
              AI Motion {value.motionPct}%
            </span>
          </div>
          {isLiveHybrid && (
            <span className="text-emerald-300/90 font-medium">
              Script writes Live Shot Direction + uncapped durations
            </span>
          )}
        </div>
      </div>

      {/* Live Studio Hybrid Options */}
      {isLiveHybrid && (
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3 space-y-2.5">
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-medium text-emerald-200">
                Live Studio A-Roll Share (Camera / Desktop Studio)
              </span>
              <span className="font-semibold text-emerald-300 tabular-nums">
                {value.livePct}% Live · {100 - value.livePct}% AI Visuals
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={85}
              step={5}
              disabled={disabled}
              value={value.livePct}
              onChange={(e) => handleLivePctChange(Number(e.target.value))}
              className="w-full accent-emerald-400"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-gray-300 cursor-pointer select-none">
              <input
                type="checkbox"
                disabled={disabled}
                checked={value.enableDesktopCameraStudio !== false}
                onChange={(e) =>
                  onChange({
                    ...value,
                    enableDesktopCameraStudio: e.target.checked,
                  })
                }
                className="rounded border-gray-600 bg-gray-900 accent-emerald-500"
              />
              <Monitor className="w-3.5 h-3.5 text-emerald-400" />
              <span>Enable built-in Desktop Camera &amp; Teleprompter Studio</span>
            </label>
          </div>

          <input
            type="text"
            disabled={disabled}
            value={value.liveStudioNotes ?? ''}
            onChange={(e) =>
              onChange({
                ...value,
                liveStudioNotes: e.target.value,
              })
            }
            placeholder="Optional studio setup note (e.g., Desk 1080p webcam + key light, live demos + AI B-roll)"
            className="w-full rounded-lg border border-emerald-500/25 bg-gray-950/70 px-2.5 py-1.5 text-xs text-gray-200 placeholder:text-gray-500 focus:border-emerald-400 focus:outline-none"
          />
        </div>
      )}
    </div>
  )
}
