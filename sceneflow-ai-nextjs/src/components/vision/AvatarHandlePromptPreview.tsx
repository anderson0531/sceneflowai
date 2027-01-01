'use client'

import React, { useMemo } from 'react'
import { CheckCircle2, ShieldAlert, Shirt } from 'lucide-react'
import {
  resolveAvatarHandlesInPrompt,
  type AvatarHandleCandidate,
} from '@/lib/avatar/resolveAvatarHandles'

export interface AvatarHandlePromptPreviewProps {
  prompt: string
  candidates: AvatarHandleCandidate[]
  className?: string
}

/**
 * Lightweight live feedback strip rendered beneath prompt composers whenever the user
 * types `@me`, `@cohost`, or any Continuity Library `@handle` token.
 * Shows bound verified plate count and whether neutral wardrobe was auto-dropped for an outfit prompt.
 */
export function AvatarHandlePromptPreview({
  prompt,
  candidates,
  className = '',
}: AvatarHandlePromptPreviewProps) {
  const resolution = useMemo(() => {
    if (!prompt || !prompt.includes('@')) return null
    const res = resolveAvatarHandlesInPrompt({
      prompt,
      candidates,
      separateScoreActive: true,
    })
    if (res.detectedHandles.length === 0) return null
    return res
  }, [prompt, candidates])

  if (!resolution) return null

  return (
    <div className={`flex flex-wrap items-center gap-1.5 text-[11px] ${className}`}>
      {resolution.resolvedHandles.map((entry) => (
        <span
          key={entry.handle}
          className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-emerald-200"
          title={`Bound ${entry.attachedPlates.length} verified reference plate(s) for ${entry.displayName}${entry.voiceRef.referenceSliceWavUrl ? ' + voice reference' : ''}`}
        >
          <CheckCircle2 className="h-3 w-3 text-emerald-400 shrink-0" />
          <span className="font-mono font-semibold">{entry.handle}</span>
          <span className="text-emerald-200/80">
            · {entry.attachedPlates.length} plate{entry.attachedPlates.length === 1 ? '' : 's'}
          </span>
          {entry.wardrobeOverrideDropped && (
            <span className="inline-flex items-center gap-0.5 rounded bg-cyan-500/20 px-1 py-0.2 text-[10px] text-cyan-200">
              <Shirt className="h-2.5 w-2.5" />
              face-only (outfit override)
            </span>
          )}
        </span>
      ))}
      {resolution.rejectedUnverifiedHandles.map((rej) => (
        <span
          key={rej.handle}
          className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-amber-200"
          title={rej.reason}
        >
          <ShieldAlert className="h-3 w-3 text-amber-400 shrink-0" />
          <span className="font-mono">{rej.handle}</span>
          <span className="text-amber-200/80">unverified</span>
        </span>
      ))}
    </div>
  )
}
