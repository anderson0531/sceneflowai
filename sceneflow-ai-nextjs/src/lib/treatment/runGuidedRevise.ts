/**
 * Core guided-revise orchestration — shared by sync route, Inngest steps, and tests.
 */

import { safeParseJsonFromText } from '@/lib/safeJson'
import { generateText, type TextStreamProgress } from '@/lib/vertexai/gemini'
import { getGeminiTextModel } from '@/lib/config/modelConfig'
import type { BlueprintAudienceRecommendation } from '@/lib/types/audienceResonance'
import type { ContentIntent } from '@/lib/content/contentIntent'
import { resolveContentIntent } from '@/lib/content/contentIntent'
import type { BlueprintChangePlan, FieldDiff } from './blueprintRevisionTypes'
import type { BlueprintFixSection } from '@/lib/types/audienceResonance'
import {
  deriveRuntimeFieldsFromBeats,
  enforceTargetRuntimeOnBeats,
  resolveRuntimeLock,
} from './duration'
import {
  buildPlannerPrompt,
  buildRewriterPrompt,
  inferPlanFromFocus,
  inferPlanFromRecommendations,
  inferPlanFromUserIntent,
  trimVariantForPrompt,
  trimRecommendationsForPrompt,
} from './blueprintRevisionPrompts'
import {
  reattachPreservedAssets,
  stripHeavyFieldsFromVariant,
  type PreservedCharacterAssets,
} from './blueprintVariantSanitize'
import {
  buildFieldDiffs,
  capPatchSize,
  mergeRevisionIntoVariant,
} from './blueprintRevisionDiff'
import { sanitizeBlueprintCharactersAndBeats } from '@/lib/character/ageStageContinuity'
import { enforceEnsembleFamilyConsistency } from '@/lib/character/characterFamily'
import { inferLocaleDefaultEthnicityHint } from '@/lib/character/characterIntelligence'
import { attachContinuityManifestToTreatment } from '@/lib/blueprint/continuityManifest'

export const MAX_GEMINI_JSON_CHARS = 150_000

export type GuidedRevisePayload = {
  rawVariant: Record<string, unknown>
  preservedCharacterAssets: PreservedCharacterAssets
  variant: Record<string, unknown>
  intentText: string
  /**
   * English rendering of `intentText`, used only for the English keyword
   * matching in section inference and request validation. Absent when the
   * creator already writes in English.
   */
  intentTextForRouting?: string
  selectedRecs: BlueprintAudienceRecommendation[]
  focusScope?: BlueprintFixSection | 'all'
  contentIntent: ContentIntent
  /** Language the creator authors in; each rewrite pass must answer in it. */
  storyLocale?: string
  /** Approved Series Bible & tone lock when this project belongs to a Series. */
  seriesContextBlock?: string
}

export type GuidedReviseResult = {
  patch: Record<string, unknown>
  diff: FieldDiff[]
  changePlan: BlueprintChangePlan
  narrativeReasoning?: Record<string, unknown>
  incompleteBalance: boolean
}

export type HeapLogger = (label: string, extra?: Record<string, number>) => void

const noopHeap: HeapLogger = () => {}

function normalizePlan(raw: Record<string, unknown>): BlueprintChangePlan {
  const sections = (raw.sectionsToUpdate as string[]) || ['story']
  const valid: BlueprintFixSection[] = ['core', 'story', 'tone', 'beats', 'characters']
  return {
    primaryGoal: String(raw.primaryGoal || 'Improve blueprint coherence'),
    sectionsToUpdate: sections.filter((s): s is BlueprintFixSection =>
      valid.includes(s as BlueprintFixSection)
    ) as BlueprintFixSection[],
    crossSectionDependencies: Array.isArray(raw.crossSectionDependencies)
      ? raw.crossSectionDependencies.map(String)
      : [],
    preserveConstraints: Array.isArray(raw.preserveConstraints)
      ? raw.preserveConstraints.map(String)
      : [],
    coherenceActions: Array.isArray(raw.coherenceActions)
      ? raw.coherenceActions.map(String)
      : [],
  }
}

export function resolveInitialPlan(
  focusScope: BlueprintFixSection | 'all' | undefined,
  intentText: string,
  selectedRecs: BlueprintAudienceRecommendation[]
): BlueprintChangePlan {
  return (
    inferPlanFromFocus(focusScope, intentText) ??
    inferPlanFromRecommendations(selectedRecs, intentText) ??
    inferPlanFromUserIntent(intentText) ??
    normalizePlan({
      primaryGoal: intentText,
      sectionsToUpdate: ['story'],
    })
  )
}

export function shouldRunPlanner(
  focusScope: BlueprintFixSection | 'all' | undefined,
  selectedRecs: BlueprintAudienceRecommendation[],
  intentText: string
): boolean {
  if (inferPlanFromFocus(focusScope, '')) return false
  if (inferPlanFromRecommendations(selectedRecs, '')) return false
  if (intentText.trim() && inferPlanFromUserIntent(intentText)) return false
  return true
}

/**
 * Pick Gemini model for a rewrite step.
 *
 * The GA Flash workhorse is seven minor versions ahead of the `pro` preview
 * tier, so routing full-balance work to `pro` bought an older model — and the
 * step ran it at minimal thinking, discarding the only thing it had to offer.
 * Quality now comes from the thinking level below, not from the tier.
 */
export function modelForRewriteStep(
  _sectionCount: number,
  _focusScope?: BlueprintFixSection | 'all'
): string {
  return getGeminiTextModel('flash')
}

export const REWRITE_TOKENS_BASE = 3072
export const REWRITE_TOKENS_WITH_BEATS = 8192
export const REWRITE_TOKENS_REASONING = 1024

/**
 * Output budget for the consolidated pass that revises every planned section at
 * once. It emits the whole beat sheet plus every other allowed field, so it
 * needs far more room than one section — still well inside the 65536 ceiling.
 */
export const REWRITE_TOKENS_CONSOLIDATED = 24576

/**
 * Sections whose rewrite emits the beats array. Mirrors buildRewriterPrompt,
 * which adds `beats` to the allowed fields for story and characters too.
 */
const BEAT_EMITTING_SECTIONS: BlueprintFixSection[] = ['beats', 'story', 'characters']

/**
 * Output budget for one rewrite pass. A beats pass has to emit every beat with
 * its own synopsis, so the former flat 2048 was cut off mid-beat and the JSON
 * repair salvaged only the first title.
 */
export function tokensForRewriteStep(
  sections: BlueprintFixSection[],
  isLast: boolean
): number {
  const emitsBeats = sections.some((s) => BEAT_EMITTING_SECTIONS.includes(s))
  const base = emitsBeats ? REWRITE_TOKENS_WITH_BEATS : REWRITE_TOKENS_BASE
  return base + (isLast ? REWRITE_TOKENS_REASONING : 0)
}

/** Output budget for a single pass covering every planned section. */
export function tokensForConsolidatedRewrite(
  sections: BlueprintFixSection[]
): number {
  if (sections.length <= 1) return tokensForRewriteStep(sections, true)
  return REWRITE_TOKENS_CONSOLIDATED + REWRITE_TOKENS_REASONING
}

/** A model response was cut off, so the patch is missing fields the user asked for. */
export class GuidedReviseTruncatedError extends Error {
  readonly finishReason: string
  constructor(label: string, finishReason: string) {
    super(
      `The ${label} pass was cut off by the model (${finishReason}), so the revision is incomplete. Try a narrower focus, or a shorter runtime if you increased it.`
    )
    this.name = 'GuidedReviseTruncatedError'
    this.finishReason = finishReason
  }
}

export type GeminiJsonStepResult = {
  data: Record<string, unknown> | null
  /** Set when the model stopped for any reason other than STOP. */
  truncatedBy?: string
}

export type GuidedReviseThinkingLevel = 'minimal' | 'low' | 'medium' | 'high'

/** Numeric budgets for the pre-Gemini-3 models still reachable via quota fallback. */
const LEGACY_THINKING_BUDGETS: Record<GuidedReviseThinkingLevel, number> = {
  minimal: 0,
  low: 1024,
  medium: 4096,
  high: 8192,
}

export interface GeminiJsonStepOptions {
  thinkingLevel?: GuidedReviseThinkingLevel
  timeoutMs?: number
  totalTimeoutMs?: number
  onProgress?: (progress: TextStreamProgress) => void | Promise<void>
}

export async function runGeminiJsonStep(
  label: string,
  prompt: string,
  maxOutputTokens: number,
  model: string,
  logHeap: HeapLogger = noopHeap,
  thinkingLevelOrOptions: GuidedReviseThinkingLevel | GeminiJsonStepOptions = 'minimal'
): Promise<GeminiJsonStepResult> {
  const opts: GeminiJsonStepOptions =
    typeof thinkingLevelOrOptions === 'string'
      ? { thinkingLevel: thinkingLevelOrOptions }
      : thinkingLevelOrOptions
  const thinkingLevel = opts.thinkingLevel ?? 'minimal'
  const timeoutMs = opts.timeoutMs ?? 90_000
  const totalTimeoutMs = opts.totalTimeoutMs ?? 180_000

  logHeap(`before ${label}`, { promptChars: prompt.length })
  const isGemini3 = model.includes('gemini-3') || model.includes('gemini-4')
  const result = await generateText(prompt, {
    model,
    temperature: 0.3,
    maxOutputTokens,
    ...(isGemini3
      ? { thinkingLevel }
      : { thinkingBudget: LEGACY_THINKING_BUDGETS[thinkingLevel] }),
    responseMimeType: 'application/json',
    timeoutMs,
    totalTimeoutMs,
    maxRetries: 1,
    maxRetryAfterMs: 10_000,
    surface: 'blueprint',
    ...(opts.onProgress ? { onProgress: opts.onProgress } : {}),
  })
  let text = result?.text || '{}'
  logHeap(`after ${label}`, { responseChars: text.length })
  const truncatedBy =
    result?.finishReason && result.finishReason !== 'STOP' ? result.finishReason : undefined
  if (truncatedBy) {
    console.warn(
      `[Guided Revise] ${label} finished with ${truncatedBy} (${text.length} chars, budget ${maxOutputTokens}) — patch is incomplete`
    )
  }
  if (text.length > MAX_GEMINI_JSON_CHARS) {
    text = text.slice(0, MAX_GEMINI_JSON_CHARS)
  }
  const parsed = safeParseJsonFromText(text)
  return {
    data: parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null,
    truncatedBy,
  }
}

export async function runPlannerStep(
  payload: GuidedRevisePayload,
  logHeap: HeapLogger = noopHeap
): Promise<BlueprintChangePlan> {
  // Section inference matches English keywords, so it reads the English copy of
  // the direction while every prompt below keeps the creator's own words.
  const routingText = payload.intentTextForRouting ?? payload.intentText

  let plan = resolveInitialPlan(
    payload.focusScope,
    routingText,
    payload.selectedRecs
  )

  if (shouldRunPlanner(payload.focusScope, payload.selectedRecs, routingText)) {
    const plannerPrompt = buildPlannerPrompt(
      payload.variant,
      payload.intentText,
      payload.selectedRecs,
      payload.focusScope,
      payload.contentIntent,
      payload.seriesContextBlock
    )
    // The plan is small and has a usable fallback, so truncation here is tolerated.
    const { data: planRaw } = await runGeminiJsonStep(
      'planner',
      plannerPrompt,
      1024,
      getGeminiTextModel('flash'),
      logHeap,
      { thinkingLevel: 'minimal', timeoutMs: 30_000, totalTimeoutMs: 60_000 }
    )
    plan = normalizePlan(
      planRaw ?? { primaryGoal: payload.intentText, sectionsToUpdate: ['story'] }
    )
  }

  if (plan.sectionsToUpdate.length === 0) {
    plan.sectionsToUpdate = payload.selectedRecs[0]?.fixSection
      ? [payload.selectedRecs[0].fixSection]
      : ['story']
  }

  return plan
}

export async function runSectionRewriteStep(
  payload: GuidedRevisePayload,
  plan: BlueprintChangePlan,
  section: BlueprintFixSection,
  partialPatch: Record<string, unknown>,
  isLast: boolean,
  logHeap: HeapLogger = noopHeap,
  onProgress?: (progress: TextStreamProgress) => void | Promise<void>
): Promise<Record<string, unknown>> {
  const sectionPlan: BlueprintChangePlan = {
    ...plan,
    sectionsToUpdate: [section],
  }
  const model = modelForRewriteStep(plan.sectionsToUpdate.length, payload.focusScope)
  const prompt = buildRewriterPrompt(
    payload.variant,
    sectionPlan,
    payload.intentText,
    payload.selectedRecs,
    payload.contentIntent,
    {
      partialPatch,
      includeNarrativeReasoning: isLast,
      storyLocale: payload.storyLocale,
      seriesContextBlock: payload.seriesContextBlock,
    }
  )
  const { data: sectionPatch, truncatedBy } = await runGeminiJsonStep(
    `rewriter:${section}`,
    prompt,
    tokensForRewriteStep([section], isLast),
    model,
    logHeap,
    {
      thinkingLevel: 'medium',
      timeoutMs: 75_000,
      totalTimeoutMs: 160_000,
      onProgress,
    }
  )
  if (truncatedBy) {
    throw new GuidedReviseTruncatedError(section, truncatedBy)
  }
  return sectionPatch ?? {}
}

/**
 * Revise every planned section in one pass.
 *
 * Uses `medium` thinking on Flash (2–4x faster than `high` with full cross-section
 * coherence) and a bounded totalTimeoutMs safely inside the 300s Vercel ceiling
 * so a timeout failover hop never gets SIGKILL'd with a stranded lease.
 */
export async function runConsolidatedRewrite(
  payload: GuidedRevisePayload,
  plan: BlueprintChangePlan,
  logHeap: HeapLogger = noopHeap,
  onProgress?: (progress: TextStreamProgress) => void | Promise<void>
): Promise<Record<string, unknown>> {
  const sections = [...new Set(plan.sectionsToUpdate)] as BlueprintFixSection[]
  const model = modelForRewriteStep(sections.length, payload.focusScope)
  const prompt = buildRewriterPrompt(
    payload.variant,
    { ...plan, sectionsToUpdate: sections },
    payload.intentText,
    payload.selectedRecs,
    payload.contentIntent,
    {
      storyLocale: payload.storyLocale,
      seriesContextBlock: payload.seriesContextBlock,
    }
  )
  const { data: patch, truncatedBy } = await runGeminiJsonStep(
    'rewriter:all',
    prompt,
    tokensForConsolidatedRewrite(sections),
    model,
    logHeap,
    {
      thinkingLevel: 'medium',
      timeoutMs: 105_000,
      totalTimeoutMs: 220_000,
      onProgress,
    }
  )
  if (truncatedBy) {
    throw new GuidedReviseTruncatedError(
      sections.length > 1 ? 'balanced revision' : sections[0] ?? 'revision',
      truncatedBy
    )
  }
  return patch ?? {}
}

/**
 * Sequential per-section rewrite.
 *
 * The fallback when the consolidated pass is cut off: each narrower prompt fits
 * a smaller response. Callers invoke this at their own phase boundary so every
 * pass gets a fresh function budget rather than sharing one invocation.
 */
export async function runSequentialSectionRewrites(
  payload: GuidedRevisePayload,
  plan: BlueprintChangePlan,
  logHeap: HeapLogger = noopHeap
): Promise<Record<string, unknown>> {
  const sections = [...new Set(plan.sectionsToUpdate)]
  let mergedPatch: Record<string, unknown> = {}
  let narrativeReasoning: Record<string, unknown> | undefined

  for (let i = 0; i < sections.length; i++) {
    const section = sections[i] as BlueprintFixSection
    const isLast = i === sections.length - 1
    const sectionPatch = await runSectionRewriteStep(
      payload,
      plan,
      section,
      mergedPatch,
      isLast,
      logHeap
    )
    const { narrative_reasoning: nr, ...fieldPatch } = sectionPatch
    mergedPatch = { ...mergedPatch, ...fieldPatch }
    if (nr && typeof nr === 'object') {
      narrativeReasoning = nr as Record<string, unknown>
    }
  }

  if (narrativeReasoning) {
    mergedPatch.narrative_reasoning = narrativeReasoning
  }

  return mergedPatch
}

export function finalizeGuidedRevise(
  payload: GuidedRevisePayload,
  plan: BlueprintChangePlan,
  patch: Record<string, unknown>,
  options: { incompleteBalance?: boolean } = {}
): GuidedReviseResult {
  const capped = capPatchSize(patch)
  const narrativeReasoning = capped.narrative_reasoning as
    | Record<string, unknown>
    | undefined
  const { narrative_reasoning: _nr, ...fieldPatch } = capped

  // Guard against unintended runtime regression (e.g. a 40-minute Blueprint
  // regressing to 10 minutes during AR optimization when the creator never
  // asked to shorten the production).
  const runtimeLock = resolveRuntimeLock(
    payload.rawVariant,
    payload.intentTextForRouting ?? payload.intentText
  )
  if (Array.isArray(fieldPatch.beats) && runtimeLock.mode !== 'unlocked') {
    fieldPatch.beats = enforceTargetRuntimeOnBeats(
      fieldPatch.beats as Array<Record<string, unknown>>,
      runtimeLock.targetMinutes
    )
  }

  // Runtime is derived, not authored: when beats change, restate every runtime
  // field so the Format chip and the beat sheet cannot disagree.
  const derivedRuntime = deriveRuntimeFieldsFromBeats(fieldPatch.beats)
  if (derivedRuntime) {
    Object.assign(fieldPatch, derivedRuntime)
  }

  const mergedWithAssets = reattachPreservedAssets(
    mergeRevisionIntoVariant(payload.rawVariant, fieldPatch),
    payload.preservedCharacterAssets
  )

  if (
    Array.isArray(fieldPatch.character_descriptions) ||
    Array.isArray(fieldPatch.beats)
  ) {
    const sanitized = sanitizeBlueprintCharactersAndBeats({
      characters: Array.isArray(mergedWithAssets.character_descriptions)
        ? (mergedWithAssets.character_descriptions as Array<Record<string, any>>)
        : [],
      beats: Array.isArray(mergedWithAssets.beats)
        ? (mergedWithAssets.beats as Array<Record<string, any>>)
        : [],
    })
    const defaultEth = inferLocaleDefaultEthnicityHint({
      setting: String(mergedWithAssets.setting || ''),
      locations: Array.isArray(mergedWithAssets.scene_descriptions)
        ? (mergedWithAssets.scene_descriptions as Array<Record<string, any>>)
        : undefined,
    })
    const reconciledChars =
      sanitized.characters.length > 0
        ? enforceEnsembleFamilyConsistency(sanitized.characters, {
            defaultLocaleEthnicity: defaultEth,
          })
        : sanitized.characters
    if (Array.isArray(mergedWithAssets.character_descriptions)) {
      mergedWithAssets.character_descriptions = reconciledChars
    }
    if (Array.isArray(mergedWithAssets.beats)) {
      mergedWithAssets.beats = sanitized.beats
    }
  }

  const manifestSourceChanged =
    Array.isArray(fieldPatch.character_descriptions) ||
    Array.isArray(fieldPatch.scene_descriptions) ||
    Array.isArray(fieldPatch.prop_descriptions)

  if (manifestSourceChanged) {
    const { treatment: withManifest, manifest } = attachContinuityManifestToTreatment(
      mergedWithAssets as Record<string, any>
    )
    Object.assign(mergedWithAssets, withManifest)
    fieldPatch.continuityManifest = manifest
  }

  for (const key of ['character_descriptions', 'scene_descriptions', 'prop_descriptions'] as const) {
    if (Array.isArray(fieldPatch[key]) && Array.isArray(mergedWithAssets[key])) {
      fieldPatch[key] = mergedWithAssets[key]
    }
  }
  if (Array.isArray(fieldPatch.beats) && Array.isArray(mergedWithAssets.beats)) {
    fieldPatch.beats = mergedWithAssets.beats
  }
  const diff = buildFieldDiffs(
    payload.variant,
    trimVariantForPrompt(mergedWithAssets)
  )

  const changePlan: BlueprintChangePlan = {
    ...plan,
    coherenceActions: [
      ...plan.coherenceActions,
      ...(options.incompleteBalance
        ? ['Ran additional pass to align dependent sections']
        : []),
    ],
  }

  return {
    patch: fieldPatch,
    diff,
    changePlan,
    narrativeReasoning: narrativeReasoning || undefined,
    incompleteBalance: options.incompleteBalance ?? false,
  }
}

/**
 * Execute the complete Blueprint Director guided-revise pipeline in-process
 * (planner -> consolidated rewrite with sequential per-section fallback -> finalize).
 */
export async function executeGuidedRevise(
  payload: GuidedRevisePayload,
  logHeap: HeapLogger = noopHeap
): Promise<GuidedReviseResult> {
  const plan = await runPlannerStep(payload, logHeap)
  let patch: Record<string, unknown>
  try {
    patch = await runConsolidatedRewrite(payload, plan, logHeap)
  } catch (err) {
    if (err instanceof GuidedReviseTruncatedError) {
      patch = await runSequentialSectionRewrites(payload, plan, logHeap)
    } else {
      throw err
    }
  }
  return finalizeGuidedRevise(payload, plan, patch)
}

/** Build payload from request body fields (after strip). */
export function buildGuidedRevisePayload(input: {
  incomingVariant: Record<string, unknown>
  userIntent?: string
  selectedRecommendationIds?: string[]
  resonanceRecommendations?: BlueprintAudienceRecommendation[]
  focusScope?: BlueprintFixSection | 'all'
  contentIntent?: ContentIntent
  storyLocale?: string
  intentTextForRouting?: string
  seriesContextBlock?: string
}): GuidedRevisePayload {
  const { variant: rawVariant, preservedCharacterAssets } =
    stripHeavyFieldsFromVariant(input.incomingVariant)

  const contentIntent =
    input.contentIntent ?? resolveContentIntent(String(rawVariant.genre || ''))

  const selectedRecs = trimRecommendationsForPrompt(
    (input.resonanceRecommendations ?? []).filter((r) =>
      (input.selectedRecommendationIds ?? []).length > 0
        ? (input.selectedRecommendationIds ?? []).includes(r.id)
        : true
    )
  )

  const intentText =
    (input.userIntent ?? '').trim() ||
    selectedRecs.map((r) => r.text).join('\n') ||
    ''

  return {
    rawVariant,
    preservedCharacterAssets,
    variant: trimVariantForPrompt(rawVariant),
    intentText,
    intentTextForRouting: input.intentTextForRouting,
    selectedRecs,
    focusScope: input.focusScope,
    contentIntent,
    storyLocale: input.storyLocale,
    seriesContextBlock: input.seriesContextBlock,
  }
}

/** Rehydrate payload from generation_jobs.payload (Inngest steps). */
export function payloadFromJobRecord(
  stored: Record<string, unknown>
): GuidedRevisePayload {
  const rawVariant = stored.rawVariant as Record<string, unknown>
  const contentIntent = stored.contentIntent as ContentIntent
  const selectedRecs = (stored.resonanceRecommendations ??
    []) as BlueprintAudienceRecommendation[]
  const intentText =
    String(stored.userIntent ?? '').trim() ||
    selectedRecs.map((r) => r.text).join('\n') ||
    ''

  return {
    rawVariant,
    preservedCharacterAssets: (stored.preservedCharacterAssets ??
      {}) as PreservedCharacterAssets,
    variant: trimVariantForPrompt(rawVariant),
    intentText,
    intentTextForRouting: (stored.intentTextForRouting as string | undefined) || undefined,
    selectedRecs,
    focusScope: stored.focusScope as BlueprintFixSection | 'all' | undefined,
    contentIntent,
    storyLocale: stored.storyLocale as string | undefined,
    seriesContextBlock: (stored.seriesContextBlock as string | undefined) || undefined,
  }
}

export { stripHeavyFieldsFromVariant, reattachPreservedAssets } from './blueprintVariantSanitize'
