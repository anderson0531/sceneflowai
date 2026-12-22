/**
 * Omni 1.2 Flash continuous beat planning: initial clip (up to 15s REF/I2V, 10s FTV) + chained EXT extensions (+10s each).
 *
 * Gemini Omni 1.2 Flash: initial T2V/REF/I2V supports 3–15s; EXT extension uses 10s clips (hard API cap).
 */

import {
  estimateSpokenDurationSeconds,
  planDialogueLineSplits,
  splitSpokenTextAtBoundaries,
  VEO_DIALOGUE_EXTENSION_SPLIT_SEC,
} from '@/lib/scene/dialogueSegmentSplit'
import { snapToVeoDuration } from '@/lib/scene/veoDuration'
import {
  clampOmniDurationForMethod,
  MAX_OMNI_FTV_EXT_SECONDS,
  MAX_OMNI_VIDEO_CLIP_SECONDS,
  type OmniClipDuration,
} from '@/lib/config/modelConfig'

/** Seconds added to timeline per Omni extension API call (10s API ceiling). */
export const VEO_EXTENSION_DELTA_SEC = MAX_OMNI_FTV_EXT_SECONDS

/** Max initial generation length for extension-first dialogue chains (15s on Omni REF/I2V). */
export const VEO_INITIAL_CLIP_MAX_SEC = MAX_OMNI_VIDEO_CLIP_SECONDS

/**
 * Spoken dialogue budget per initial clip before chaining EXT steps.
 * Split/planning uses 12s spoken budget inside a 15s Omni clip (eliminates 90%+ of split EXT chains).
 */
export const VEO_SPOKEN_CHUNK_SEC = VEO_DIALOGUE_EXTENSION_SPLIT_SEC

/** Max chained extensions per beat (Gemini API limit ~20). */
export const VEO_MAX_EXTENSIONS_PER_BEAT = 20

export type VeoChainPartMethod = 'I2V' | 'FTV' | 'EXT' | 'REF'

export interface VeoChainPartPlan {
  partIndex: number
  partCount: number
  excerpt: string
  method: VeoChainPartMethod
  /** Requested duration for API (up to 15s for initial REF/I2V, 10s cap for FTV/EXT). */
  requestedDurationSeconds: OmniClipDuration
  /** Timeline contribution for segment startTime/endTime. */
  timelineSeconds: number
  chainMethod: 'initial' | 'extension'
  extensionStep?: number
  estimatedSpokenSeconds: number
}

export interface VeoExtensionChainPlan {
  parts: VeoChainPartPlan[]
  totalVideoSeconds: number
  totalSpokenSeconds: number
  extensionCount: number
  usesExtensionChain: boolean
}

export function extensionCountForSpokenSeconds(spokenSeconds: number): number {
  const spoken = Math.max(0, spokenSeconds)
  if (spoken <= VEO_SPOKEN_CHUNK_SEC) return 0
  return Math.min(
    VEO_MAX_EXTENSIONS_PER_BEAT,
    Math.ceil((spoken - VEO_SPOKEN_CHUNK_SEC) / VEO_EXTENSION_DELTA_SEC)
  )
}

export function totalVideoSecondsForChain(
  initialSeconds: number,
  extensionCount: number
): number {
  const initial = snapToVeoDuration(Math.min(initialSeconds, VEO_SPOKEN_CHUNK_SEC))
  return initial + extensionCount * VEO_EXTENSION_DELTA_SEC
}

/**
 * Map spoken excerpts to extension chain parts (initial + N extensions).
 */
export function planVeoExtensionChain(
  spokenSeconds: number,
  excerptParts?: string[],
  options?: { preferFtv?: boolean; preferRef?: boolean }
): VeoExtensionChainPlan {
  const totalSpoken = Math.max(0, spokenSeconds)
  const extCount = extensionCountForSpokenSeconds(totalSpoken)
  const usesExtensionChain = extCount > 0

  const initialMethod: VeoChainPartMethod = options?.preferFtv
    ? 'FTV'
    : options?.preferRef !== false
      ? 'REF'
      : 'I2V'
  const initialTimeline = clampOmniDurationForMethod(
    snapToVeoDuration(Math.min(totalSpoken, VEO_SPOKEN_CHUNK_SEC)),
    initialMethod
  )

  if (!usesExtensionChain) {
    const excerpt = excerptParts?.[0]?.trim() ?? ''
    const singleRequested = clampOmniDurationForMethod(
      Math.max(initialTimeline, initialMethod === 'FTV' ? MAX_OMNI_FTV_EXT_SECONDS : MAX_OMNI_VIDEO_CLIP_SECONDS),
      initialMethod
    )
    return {
      parts: [
        {
          partIndex: 0,
          partCount: 1,
          excerpt,
          method: initialMethod,
          requestedDurationSeconds: singleRequested,
          timelineSeconds: initialTimeline,
          chainMethod: 'initial',
          estimatedSpokenSeconds: totalSpoken,
        },
      ],
      totalVideoSeconds: initialTimeline,
      totalSpokenSeconds: totalSpoken,
      extensionCount: 0,
      usesExtensionChain: false,
    }
  }

  const excerpts =
    excerptParts && excerptParts.length > 0
      ? excerptParts
      : ['']

  const partCount = 1 + extCount
  const parts: VeoChainPartPlan[] = []
  const initialRequested = clampOmniDurationForMethod(VEO_INITIAL_CLIP_MAX_SEC, initialMethod)

  parts.push({
    partIndex: 0,
    partCount,
    excerpt: excerpts[0] ?? '',
    method: initialMethod,
    requestedDurationSeconds: initialRequested,
    timelineSeconds: initialTimeline,
    chainMethod: 'initial',
    estimatedSpokenSeconds: estimateSpokenDurationSeconds(excerpts[0] ?? ''),
  })

  for (let i = 0; i < extCount; i++) {
    const excerptIndex = Math.min(i + 1, excerpts.length - 1)
    const excerpt = excerpts[excerptIndex] ?? excerpts[excerpts.length - 1] ?? ''
    parts.push({
      partIndex: i + 1,
      partCount,
      excerpt,
      method: 'EXT',
      requestedDurationSeconds: VEO_EXTENSION_DELTA_SEC,
      timelineSeconds: VEO_EXTENSION_DELTA_SEC,
      chainMethod: 'extension',
      extensionStep: i + 1,
      estimatedSpokenSeconds: estimateSpokenDurationSeconds(excerpt),
    })
  }

  return {
    parts,
    totalVideoSeconds: totalVideoSecondsForChain(initialTimeline, extCount),
    totalSpokenSeconds: totalSpoken,
    extensionCount: extCount,
    usesExtensionChain: true,
  }
}

/**
 * Plan dialogue line with text splits + extension chain (preferred for long lines).
 */
export function planContinuousDialogueBeat(
  fullText: string,
  options?: {
    preferFtv?: boolean
    maxSecondsPerExcerpt?: number
    spokenSeconds?: number
  }
): VeoExtensionChainPlan {
  const maxSec = options?.maxSecondsPerExcerpt ?? VEO_SPOKEN_CHUNK_SEC
  const spoken =
    typeof options?.spokenSeconds === 'number' && options.spokenSeconds > 0
      ? options.spokenSeconds
      : estimateSpokenDurationSeconds(fullText)
  const splitParts = planDialogueLineSplits(fullText, maxSec)

  if (spoken <= VEO_SPOKEN_CHUNK_SEC && splitParts.length <= 1) {
    return planVeoExtensionChain(spoken, [splitParts[0]?.excerpt ?? fullText], options)
  }

  const extCount = extensionCountForSpokenSeconds(spoken)
  if (extCount === 0) {
    return planVeoExtensionChain(spoken, [splitParts[0]?.excerpt ?? fullText], options)
  }

  const targetParts = 1 + extCount
  let excerpts = splitParts.map((p) => p.excerpt)
  if (excerpts.length < targetParts) {
    const extra = splitSpokenTextAtBoundaries(fullText, maxSec)
    excerpts = extra.length >= targetParts ? extra : excerpts
  }
  while (excerpts.length < targetParts && excerpts.length > 0) {
    excerpts.push(excerpts[excerpts.length - 1])
  }
  if (excerpts.length > targetParts) {
    const head = excerpts.slice(0, targetParts - 1)
    const tail = excerpts.slice(targetParts - 1).join(' ')
    excerpts = [...head, tail]
  }

  return planVeoExtensionChain(spoken, excerpts, options)
}

/** Whether spoken beat should use extension chain (auto-split). */
export function shouldAutoSplitForExtensionChain(
  line: string,
  durationSeconds?: number
): boolean {
  const spoken =
    typeof durationSeconds === 'number' && durationSeconds > 0
      ? durationSeconds
      : estimateSpokenDurationSeconds(line)
  return spoken > VEO_DIALOGUE_EXTENSION_SPLIT_SEC
}
