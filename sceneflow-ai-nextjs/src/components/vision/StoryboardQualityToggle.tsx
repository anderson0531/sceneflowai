'use client'

import { Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { StoryboardQuality } from '@/lib/storyboard/storyboardQuality'

export type QualityToggleValue = StoryboardQuality | 'preview'

export interface StoryboardQualityToggleProps<T extends QualityToggleValue = StoryboardQuality> {
  value: T
  onChange: (value: T) => void
  /** Optional ultra-fast preview tier label (e.g. "360p" on Omni 1.2 Flash video controls). */
  previewLabel?: string
  /** Disable the preview option (e.g. when Kling Creative mode does not support 360p). */
  previewDisabled?: boolean
  draftLabel: string
  finalLabel: string
  disabled?: boolean
  /** Toolbar height (`h-7 text-[10px]`) vs dialog (`text-xs py-1.5`). */
  size?: 'default' | 'compact'
  className?: string
  ariaLabel?: string
}

/**
 * Emerald Draft/Final (and optional 360p Preview for Omni video) segmented control
 * used on the Frames/Footage toolbars and confirm dialogs so controls stay aligned.
 */
export function StoryboardQualityToggle<T extends QualityToggleValue = StoryboardQuality>({
  value,
  onChange,
  previewLabel,
  previewDisabled = false,
  draftLabel,
  finalLabel,
  disabled = false,
  size = 'default',
  className,
  ariaLabel = 'Frame generation quality',
}: StoryboardQualityToggleProps<T>) {
  const compact = size === 'compact'
  const options: QualityToggleValue[] = previewLabel
    ? ['preview', 'draft', 'final']
    : ['draft', 'final']

  return (
    <div
      className={cn(
        'inline-flex rounded-md border border-emerald-600/40 overflow-hidden',
        compact && 'h-7',
        className
      )}
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((option) => {
        const selected = value === option
        const optionDisabled = disabled || (option === 'preview' && previewDisabled)
        const label =
          option === 'preview'
            ? previewLabel!
            : option === 'draft'
              ? draftLabel
              : finalLabel
        return (
          <button
            key={option}
            type="button"
            disabled={optionDisabled}
            title={
              option === 'preview' && previewDisabled
                ? '360p preview is only available in Standard (Google Omni) mode'
                : option === 'preview'
                  ? 'Ultra-fast 360p preview (~70 cr / 15s) — upscale approved takes to 720p/1080p'
                  : undefined
            }
            onClick={() => onChange(option as T)}
            className={cn(
              'flex items-center font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
              compact ? 'gap-1 px-2 text-[10px]' : 'gap-1.5 px-3 py-1.5 text-xs',
              selected
                ? 'bg-emerald-600 text-white'
                : 'bg-transparent text-emerald-200/80 hover:bg-emerald-900/30'
            )}
          >
            {option === 'final' && <Sparkles className="w-3 h-3" />}
            {label}
          </button>
        )
      })}
    </div>
  )
}
