'use client'

import React, { useCallback, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import type { SceneSegmentTake } from './types'

export type DraftClipQaBadgeData = NonNullable<SceneSegmentTake['draftQa']>

export interface DraftClipQaBadgeProps {
  segmentId: string
  videoUrl: string
  resolution?: string
  targetDialogue?: string
  prompt?: string
  clipDurationSeconds?: number
  initialQa?: DraftClipQaBadgeData | null
  onQaComplete?: (qa: DraftClipQaBadgeData) => void
  onRetryDraftClip?: () => void
  disabled?: boolean
}

/**
 * Phase 2B — Automated 720p Draft ASR + VLM Continuity QA Badge:
 * Surfaces Draft QA status right beside the Upscale controls so creators catch repeated-word
 * stutters (T7), clipped endings (T6), or backdrop drift (T4) at 720p BEFORE spending 1080p/4K upscale credits.
 */
export function DraftClipQaBadge({
  segmentId,
  videoUrl,
  resolution = '720p',
  targetDialogue,
  prompt,
  clipDurationSeconds,
  initialQa = null,
  onQaComplete,
  onRetryDraftClip,
  disabled = false,
}: DraftClipQaBadgeProps) {
  const [qa, setQa] = useState<DraftClipQaBadgeData | null>(initialQa)
  const [checking, setChecking] = useState(false)

  const effectiveQa = qa ?? initialQa

  const runDraftQa = useCallback(async () => {
    if (!segmentId || !videoUrl || checking) return
    setChecking(true)
    try {
      const res = await fetch(`/api/segments/${encodeURIComponent(segmentId)}/draft-qa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoUrl,
          targetDialogue: targetDialogue || undefined,
          prompt: prompt || undefined,
          clipDurationSeconds,
          resolution,
        }),
      })
      const data = (await res.json()) as {
        success?: boolean
        qa?: DraftClipQaBadgeData
        error?: string
      }
      if (!res.ok || !data.qa) {
        throw new Error(data.error || `Draft QA failed (${res.status})`)
      }
      setQa(data.qa)
      onQaComplete?.(data.qa)
      if (data.qa.passed) {
        toast.success(data.qa.summary || '720p Draft QA passed — ready for 1080p/4K upscale')
      } else {
        toast.warning(data.qa.summary || '720p Draft QA flagged speech or backdrop drift')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to run 720p Draft QA')
    } finally {
      setChecking(false)
    }
  }, [segmentId, videoUrl, checking, targetDialogue, prompt, clipDurationSeconds, resolution, onQaComplete])

  const normalizedRes = (resolution || '720p').toLowerCase()
  const isDraftResolution = normalizedRes === '720p' || normalizedRes === '360p'

  if (!effectiveQa) {
    if (!isDraftResolution) return null
    return (
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={disabled || checking}
        onClick={() => void runDraftQa()}
        title="Run fast Gemini 3.8 Flash 720p ASR & Studio QA check before spending 1080p/4K upscale credits"
        className="h-7 shrink-0 border-cyan-500/40 bg-cyan-500/10 text-[10px] text-cyan-200 hover:bg-cyan-500/20"
      >
        {checking ? (
          <Loader2 className="mr-1 h-3 w-3 animate-spin" />
        ) : (
          <ShieldCheck className="mr-1 h-3 w-3" />
        )}
        {checking ? 'Checking QA…' : 'Check 720p QA'}
      </Button>
    )
  }

  const hasAdvisory = effectiveQa.passed && effectiveQa.flags.length > 0
  const werPct = Math.round((effectiveQa.wordErrorRate || 0) * 100)

  if (effectiveQa.passed && !hasAdvisory) {
    return (
      <span
        title={`${effectiveQa.summary} (WER ${werPct}%)`}
        className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 text-[10px] font-medium text-emerald-200 shrink-0"
      >
        <CheckCircle2 className="h-3 w-3 text-emerald-400" />
        QA Verified ({werPct}% WER)
      </span>
    )
  }

  if (hasAdvisory) {
    return (
      <span
        title={effectiveQa.summary}
        className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 text-[10px] font-medium text-amber-200 shrink-0"
      >
        <AlertTriangle className="h-3 w-3 text-amber-400" />
        QA Advisory
      </span>
    )
  }

  return (
    <div className="inline-flex items-center gap-1 shrink-0">
      <span
        title={effectiveQa.summary}
        className="inline-flex h-7 items-center gap-1 rounded-md border border-rose-500/50 bg-rose-500/15 px-2 text-[10px] font-medium text-rose-200"
      >
        <ShieldAlert className="h-3 w-3 text-rose-400" />
        QA Flagged
        {effectiveQa.repeatedPhrases && effectiveQa.repeatedPhrases.length > 0
          ? ' · Stutter'
          : effectiveQa.missingEndingWords && effectiveQa.missingEndingWords.length > 0
            ? ' · Clipped'
            : ''}
      </span>
      {onRetryDraftClip && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={onRetryDraftClip}
          title={effectiveQa.summary}
          className={cn(
            'h-7 shrink-0 border-rose-500/40 bg-rose-500/15 text-[10px] text-rose-100 hover:bg-rose-500/25'
          )}
        >
          <RefreshCw className="mr-1 h-3 w-3" />
          Retry 720p
        </Button>
      )}
    </div>
  )
}
