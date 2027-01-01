'use client'

import React, { useEffect, useMemo, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/badge'
import { DictationTextarea } from '@/components/ui/DictationTextarea'
import { toast } from 'sonner'
import {
  Link2,
  Loader2,
  ShieldCheck,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  OMNI_MODEL_ID,
  quoteGenerationCredits,
} from '@/lib/credits/quoteGenerationCredits'
import type { SceneSegment } from './types'
import { resolveLiveTake } from '@/lib/storyboard/mediaVersions'
import { AvatarHandlePromptPreview } from '../AvatarHandlePromptPreview'
import type { AvatarHandleCandidate } from '@/lib/avatar/resolveAvatarHandles'

export interface OmniVideoEditSubmitPayload {
  instruction: string
  resolution: '360p' | '720p' | '1080p'
}

interface OmniVideoEditDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  segment: SceneSegment
  /** Optional explicit video URL / take overrides (e.g. for non-English streams). */
  sourceVideoUrl?: string
  sourceResolution?: string
  hasFreshInteractionRef?: boolean
  durationSeconds?: number
  onSubmitEdit: (payload: OmniVideoEditSubmitPayload) => Promise<void>
}

interface EditPreset {
  id: string
  label: string
  instruction: string
}

const EDIT_PRESETS: EditPreset[] = [
  {
    id: 'fix-anomaly',
    label: 'Fix Anomaly',
    instruction:
      'Fix visual distortions, unnatural hand/finger artifacts, and background flicker while keeping character identity, blocking, dialogue timing, and camera movement identical.',
  },
  {
    id: 'relight',
    label: 'Relight / Time of Day',
    instruction:
      'Shift the scene lighting to warm golden-hour sunlight with soft natural shadows while keeping all subjects, wardrobe, props, and camera motion unchanged.',
  },
  {
    id: 'restyle-decor',
    label: 'Restyle Decor / Staging',
    instruction:
      'Replace the room furniture and interior decor with modern contemporary styling while keeping architectural walls, windows, lighting direction, and camera movement identical.',
  },
  {
    id: 'prop-wardrobe',
    label: 'Refine Prop / Wardrobe',
    instruction:
      'Refine the foreground prop and wardrobe details cleanly with realistic materials while preserving facial identity, expression, performance, and camera motion.',
  },
]

function defaultEditResolution(raw?: string | null): '360p' | '720p' | '1080p' {
  const norm = (raw || '').trim().toLowerCase()
  if (norm === '1080p' || norm === '4k') return '1080p'
  if (norm === '360p') return '360p'
  return '720p'
}

export function OmniVideoEditDialog({
  open,
  onOpenChange,
  segment,
  sourceVideoUrl,
  sourceResolution,
  hasFreshInteractionRef = false,
  durationSeconds,
  onSubmitEdit,
}: OmniVideoEditDialogProps) {
  const liveTake = useMemo(
    () => resolveLiveTake(segment.takes, segment.currentTakeId, segment.activeAssetUrl),
    [segment.takes, segment.currentTakeId, segment.activeAssetUrl]
  )
  const effectiveVideoUrl = sourceVideoUrl || liveTake?.url || segment.activeAssetUrl || ''
  const effectiveDuration = Math.max(
    1,
    Math.min(
      15,
      Math.round(
        durationSeconds ??
          liveTake?.durationSec ??
          segment.actualVideoDuration ??
          (segment.endTime > segment.startTime ? segment.endTime - segment.startTime : 15)
      )
    )
  )

  const [instruction, setInstruction] = useState('')
  const [resolution, setResolution] = useState<'360p' | '720p' | '1080p'>(() =>
    defaultEditResolution(sourceResolution || liveTake?.resolution || segment.resolution)
  )
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [avatarCandidates, setAvatarCandidates] = useState<AvatarHandleCandidate[]>([])

  useEffect(() => {
    if (!open) {
      setInstruction('')
      setIsSubmitting(false)
      return
    }
    setResolution(
      defaultEditResolution(sourceResolution || liveTake?.resolution || segment.resolution)
    )
    let cancelled = false
    void fetch('/api/continuity/avatar-handles')
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.success || !Array.isArray(data.handles)) return
        setAvatarCandidates(
          data.handles.map((h: any) => ({
            id: h.characterId,
            libraryAssetId: h.assetId,
            name: h.name,
            avatarHandle: h.avatarHandle,
            hostIdentityBundle: {
              characterId: h.characterId,
              displayName: h.name,
              avatarHandle: h.avatarHandle,
              biometricStatus: h.verified ? 'verified' : h.biometricStatus,
              plates: {
                front0DegUrl: h.front0DegUrl,
                left45DegUrl: h.left45DegUrl,
                right45DegUrl: h.right45DegUrl,
                fullBodyWardrobeUrl: h.fullBodyWardrobeUrl,
              },
              voice: {
                locale: 'en-US',
                referenceSliceWavUrl: h.hasVoiceClone ? 'verified' : null,
              },
              consent: {
                voiceConsentId: h.voiceConsentId,
                verifiedAt: h.consentVerifiedAt,
              },
            },
          }))
        )
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [open, sourceResolution, liveTake?.resolution, segment.resolution])

  const creditEstimate = useMemo(
    () =>
      quoteGenerationCredits({
        kind: 'clip',
        provider: 'google_vertex',
        model: OMNI_MODEL_ID,
        resolution,
        durationSeconds: effectiveDuration,
        audio: true,
      }).credits,
    [resolution, effectiveDuration]
  )

  const handleSubmit = async () => {
    const trimmed = instruction.trim()
    if (!trimmed) {
      toast.error('Describe the revision you want to direct on this clip.')
      return
    }
    setIsSubmitting(true)
    try {
      await onSubmitEdit({ instruction: trimmed, resolution })
      onOpenChange(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to apply clip direction')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto border-slate-700 bg-slate-950 text-slate-100">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cyan-500/20 ring-1 ring-cyan-500/40">
              <Wand2 className="h-5 w-5 text-cyan-300" />
            </div>
            <div className="space-y-1 text-left">
              <DialogTitle className="flex flex-wrap items-center gap-2 text-lg text-white">
                <span>Clip Director</span>
                <Badge
                  variant="outline"
                  className={cn(
                    'text-[10px] font-medium',
                    hasFreshInteractionRef
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                      : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                  )}
                >
                  {hasFreshInteractionRef ? (
                    <>
                      <Link2 className="mr-1 h-3 w-3" />
                      Linked Take
                    </>
                  ) : (
                    <>
                      <Upload className="mr-1 h-3 w-3" />
                      Source Clip
                    </>
                  )}
                </Badge>
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-400">
                Direct targeted revisions on this rendered clip — fix anomalies, shift lighting,
                restyle decor, or refine props while preserving camera motion and blocking.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {effectiveVideoUrl && (
          <div className="rounded-lg border border-slate-700/80 bg-black overflow-hidden">
            <video
              src={effectiveVideoUrl}
              className="w-full max-h-44 object-contain bg-black"
              controls
              muted
              playsInline
              preload="metadata"
            />
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
              Quick Presets
            </span>
            <span className="text-[10px] text-slate-500">Click to seed instruction</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {EDIT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={isSubmitting}
                onClick={() => setInstruction(preset.instruction)}
                className="rounded-full border border-slate-700 bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-cyan-500/60 hover:bg-cyan-500/10 hover:text-cyan-100 disabled:opacity-50"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-slate-300">
            Clip direction note
          </label>
          <DictationTextarea
            value={instruction}
            onChange={setInstruction}
            placeholder="e.g., Remove the extra coffee cup on the desk and warm the overhead lighting — or mention @me / @cohost to bind verified multi-angle references."
            rows={4}
            className="bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-500"
          />
          <AvatarHandlePromptPreview
            prompt={instruction}
            candidates={avatarCandidates}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2.5">
          <div className="space-y-1">
            <span className="block text-[11px] font-medium text-slate-300">
              Output Resolution
            </span>
            <div className="inline-flex rounded-md border border-emerald-600/40 overflow-hidden">
              {(['360p', '720p', '1080p'] as const).map((res) => (
                <button
                  key={res}
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setResolution(res)}
                  className={cn(
                    'px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50',
                    resolution === res
                      ? 'bg-emerald-600 text-white'
                      : 'bg-transparent text-emerald-200/80 hover:bg-emerald-900/30'
                  )}
                >
                  {res === '360p' ? '360p Preview' : res === '720p' ? '720p Draft' : '1080p Final'}
                </button>
              ))}
            </div>
          </div>

          <div className="text-right">
            <span className="block text-xs font-semibold text-amber-300 tabular-nums">
              ~{creditEstimate} credits
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
              <ShieldCheck className="h-3 w-3 text-emerald-400" />
              {effectiveDuration}s · SynthID watermarked
            </span>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
            className="border-slate-700 text-slate-200 hover:bg-slate-800"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting || !instruction.trim()}
            className="bg-cyan-600 hover:bg-cyan-500 text-white"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Directing clip…
              </>
            ) : (
              <>
                <Sparkles className="mr-2 h-4 w-4" />
                Apply Direction (~{creditEstimate} cr)
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
