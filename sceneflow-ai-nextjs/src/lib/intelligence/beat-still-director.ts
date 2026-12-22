/**
 * Still Director — Gemini rewrite of beat still Action/Framing.
 */

import 'server-only'

import { generateText, type TextGenerationOptions } from '@/lib/vertexai/gemini'
import {
  GEMINI_PRODUCT_MODELS,
  normalizeGeminiTextModel,
  type GeminiThinkingLevel,
} from '@/lib/config/modelConfig'
import { safeParseJsonFromText } from '@/lib/safeJson'
import {
  buildStillDirectorSystemPrompt,
  buildStillDirectorUserPrompt,
  mergeDirectOverlaysIntoPatch,
  parseStillDirectorBeats,
  type DirectBeatStillRequest,
  type StillDirectorPatch,
} from '@/lib/intelligence/beat-still-director-fallback'

export type {
  DirectBeatStillRequest,
  StillDirectorPatch,
  StillDirectorPreviousBeatContinuity,
} from '@/lib/intelligence/beat-still-director-fallback'

export {
  applyStillDirectorPatch,
  applyStillDirectorPatchToScene,
  applyPolicyComplianceToPatch,
  applyPhysicalRealismToPatch,
  buildPreviousBeatContinuity,
  isPlannerAuthoredDirectionSource,
  isProtectedStillDirectionSource,
  mergeDirectOverlaysIntoPatch,
  previewActionFramingFromPatch,
  shouldRunStillDirectorAuto,
  shouldSkipStillDirectorAuto,
} from '@/lib/intelligence/beat-still-director-fallback'

export interface DirectBeatStillResult {
  usedAI: boolean
  patches: Array<{
    beatIndex: number
    beatId?: string
    patch: StillDirectorPatch
  }>
  fallbackReason?: string
}

export interface DirectBeatStillsOptions {
  model?: string
  thinkingLevel?: GeminiThinkingLevel
  timeoutMs?: number
  totalTimeoutMs?: number
  signal?: AbortSignal
}

export async function directBeatStills(
  request: DirectBeatStillRequest,
  callOptions?: DirectBeatStillsOptions
): Promise<DirectBeatStillResult> {
  if (request.beats.length === 0) {
    return { usedAI: false, patches: [], fallbackReason: 'no beats to direct' }
  }

  const isMultiBeatBatch = request.beats.length > 1
  const envRollbackModel = process.env.GEMINI_MODEL?.trim()
  // Live Vertex benchmarks show `gemini-4-hydrogen` completes 2-beat Still Director
  // JSON chunks in ~8s at `low` thinking (vs `gemini-3.8-flash` at `high` hitting 429
  // or blowing past 300s across sequential scene chunks).
  const resolvedModel =
    callOptions?.model ||
    (envRollbackModel ? normalizeGeminiTextModel(envRollbackModel) : GEMINI_PRODUCT_MODELS.gen4Fast)
  const resolvedThinkingLevel: GeminiThinkingLevel =
    callOptions?.thinkingLevel ?? (isMultiBeatBatch ? 'low' : 'medium')
  const defaultTotalTimeoutMs = isMultiBeatBatch ? 75_000 : 95_000
  const totalTimeoutMs =
    typeof callOptions?.totalTimeoutMs === 'number' && callOptions.totalTimeoutMs > 0
      ? callOptions.totalTimeoutMs
      : defaultTotalTimeoutMs
  const defaultTimeoutMs = isMultiBeatBatch ? 45_000 : 60_000
  const timeoutMs = Math.min(
    typeof callOptions?.timeoutMs === 'number' && callOptions.timeoutMs > 0
      ? callOptions.timeoutMs
      : defaultTimeoutMs,
    totalTimeoutMs
  )

  const options: TextGenerationOptions = {
    model: resolvedModel,
    systemInstruction: buildStillDirectorSystemPrompt(),
    temperature: 0.4,
    // Give multi-beat chunks extra output headroom so thinking tokens never compress
    // startFrame/clipAction/endFrame down to terse 1-sentence stubs.
    maxOutputTokens: isMultiBeatBatch ? 12288 : 8192,
    responseMimeType: 'application/json',
    thinkingLevel: resolvedThinkingLevel,
    timeoutMs,
    totalTimeoutMs,
    maxRetries: 1,
    maxRetryAfterMs: 8_000,
    ...(callOptions?.signal ? { signal: callOptions.signal } : {}),
  }

  const result = await generateText(buildStillDirectorUserPrompt(request), options)
  let cleanText = result.text.trim()
  if (cleanText.startsWith('```')) {
    cleanText = cleanText.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '')
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(cleanText)
  } catch {
    parsedJson = safeParseJsonFromText(cleanText)
  }

  const parsed = parseStillDirectorBeats(parsedJson)
  if (parsed.length === 0) {
    return { usedAI: true, patches: [], fallbackReason: 'director response carried no beats' }
  }

  const byIndex = new Map<number, StillDirectorPatch>()
  const byId = new Map<string, StillDirectorPatch>()
  for (const entry of parsed) {
    const patch = mergeDirectOverlaysIntoPatch(entry.patch, request.overlay)
    if (typeof entry.beatIndex === 'number') byIndex.set(entry.beatIndex, patch)
    if (entry.beatId) byId.set(entry.beatId, patch)
  }

  const patches = request.beats.map((entry, i) => {
    const patch =
      (entry.beat.beatId ? byId.get(entry.beat.beatId) : undefined) ??
      byIndex.get(entry.beatIndex) ??
      byIndex.get(i) ??
      mergeDirectOverlaysIntoPatch({}, request.overlay)
    return {
      beatIndex: entry.beatIndex,
      beatId: entry.beat.beatId,
      patch,
    }
  })

  return { usedAI: true, patches }
}
