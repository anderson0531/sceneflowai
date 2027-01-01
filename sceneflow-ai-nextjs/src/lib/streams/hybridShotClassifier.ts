/**
 * Smart Hybrid Shot Classifier & Multilanguage Plan Builder (15s-Native).
 *
 * Deterministically inspects every beat & segment across a project to produce
 * an editable, reviewable `MultilanguagePlan` before spending a single credit:
 *
 *  - `on_camera_dialogue`           -> default `'regenerate'` (15s Omni native lip-sync)
 *  - `off_screen_or_vo_dialogue`    -> default `'double'`     (V.O. / O.S. / Narrator / back-of-head / wide)
 *  - `signage_or_title`             -> `'regenerate'` when `includeSignageRegen` is true, else `'double'`
 *  - `pure_action_or_establishing`  -> default `'double'`     (zero regen, zero TTS, zero Demucs)
 *  - `live_studio_or_upload_or_archival` -> default `'double'` (locked master recording/upload)
 *
 * Supports all 14 platform UI languages as the Master Stream and defaults
 * regenerated localized clips to match the Master clip's resolution.
 */

import type {
  SceneProductionData,
  SceneSegment,
} from '@/components/vision/scene-production/types'
import { getSceneBeats, isBeatExcluded } from '@/lib/script/beatMigration'
import type { SceneBeat } from '@/lib/script/segmentTypes'
import {
  englishSpokenLine,
  extractPromptSignageTexts,
  promptHasSignageOrSignificantWriting,
} from '@/lib/scene/languageClipPrompt'
import {
  isMasterStreamLanguage,
  normalizeStreamLanguage,
  resolveLanguageClipPlayback,
  resolveProjectMasterLanguage,
} from '@/lib/scene/languageClipVersions'
import {
  normalizeActiveLanguageShotMethod,
  resolveHybridDubTiming,
  type ActiveLanguageShotMethod,
  type HybridDubTimingStrategy,
} from '@/lib/scene/languageShotLocalize'
import { estimateSpokenDurationSeconds } from '@/lib/scene/dialogueSegmentSplit'
import {
  OMNI_MODEL_ID,
  quoteGenerationCredits,
  type VideoResolution,
} from '@/lib/credits/quoteGenerationCredits'

export type HybridShotClassification =
  | 'on_camera_dialogue'
  | 'off_screen_or_vo_dialogue'
  | 'signage_or_title'
  | 'pure_action_or_establishing'
  | 'live_studio_or_upload_or_archival'

export type HybridStrategyPreset =
  | 'hybrid_cinema'
  | 'budget_dub_only'
  | 'full_native_regen'

export type RegenResolutionPolicy = 'match_master' | VideoResolution

export type TimingHeadroomBadge =
  | 'native_regen'
  | 'silent_master'
  | 'fits'
  | 'handle_expand'
  | 'gentle_slow'
  | 'audio_fit'
  | 'tight'

export interface MultilanguageShotPlan {
  sceneIndex: number
  sceneId: string
  sceneNumber: number
  segmentId: string
  beatId?: string
  shotNumber: number
  classification: HybridShotClassification
  recommendedMethod: ActiveLanguageShotMethod
  /** Active method after applying user overrides or existing saved mixer config. */
  method: ActiveLanguageShotMethod
  /** Why the classifier chose `recommendedMethod`. */
  reason: string
  speaker?: string
  spokenText?: string
  detectedSignage: string[]
  signageTextOverride?: string
  masterDurationSec: number
  trimmedDurationSec: number
  masterResolution: VideoResolution
  targetResolution: VideoResolution
  /** True when regenerating a localized clip is skipped because one already exists (when `missingOnly`). */
  hasExistingRegenByLanguage: Record<string, boolean>
  /** True when this dubbed shot requires Demucs stem separation (speech on master). */
  needsDemucsStem: boolean
  /** True when this shot requires localized TTS audio synthesis. */
  needsDubTts: boolean
  /** Associated dialogue lineId(s) so TTS can cleanly skip lines covered by regenerated clips. */
  dialogueLineIds: string[]
  /** Estimated headroom badge per target language when dubbed. */
  timingHeadroomByLanguage: Record<
    string,
    {
      badge: TimingHeadroomBadge
      strategy?: HybridDubTimingStrategy
      estimatedDubSec?: number
      videoPlaybackRate?: number
      audioPlaybackRate?: number
    }
  >
}

export interface MultilanguageScenePlan {
  sceneIndex: number
  sceneId: string
  sceneNumber: number
  heading: string
  shots: MultilanguageShotPlan[]
  regenerateCount: number
  dubSpeechCount: number
  silentReuseCount: number
  signageShotCount: number
  narrationCueCount: number
}

export interface MultilanguagePlanCredits {
  videoRegenCredits: number
  ttsCredits: number
  demucsCredits: number
  renderCredits: number
  totalCredits: number
  /** What regenerating every shot across all target languages would cost. */
  fullRegenBaselineCredits: number
  savingsCredits: number
  savingsPercent: number
}

export interface MultilanguagePlan {
  masterLanguage: string
  masterResolution: VideoResolution
  targetLanguages: string[]
  preset: HybridStrategyPreset
  includeSignageRegen: boolean
  resolutionPolicy: RegenResolutionPolicy
  missingOnly: boolean
  concurrency: number
  scenes: MultilanguageScenePlan[]
  totals: {
    sceneCount: number
    totalShots: number
    regenerateShotsPerLanguage: number
    /** Actual new video generations needed across all target languages (accounting for `missingOnly`). */
    pendingVideoGenerations: number
    dubSpeechShotsPerLanguage: number
    silentMasterShotsPerLanguage: number
    uniqueDemucsStemsNeeded: number
    signageShotsDetected: number
  }
  credits: MultilanguagePlanCredits
  estimatedMinutes: number
}

export interface BuildMultilanguagePlanOptions {
  projectMetadata?: Record<string, unknown> | null
  scenes: Array<Record<string, unknown>>
  sceneProductions: Record<string, SceneProductionData | undefined>
  targetLanguages: string[]
  preset?: HybridStrategyPreset
  includeSignageRegen?: boolean
  resolutionPolicy?: RegenResolutionPolicy
  missingOnly?: boolean
  concurrency?: number
  /** Explicit per-shot overrides keyed by `segmentId` (e.g. from the Review UI). */
  shotMethodOverrides?: Record<string, ActiveLanguageShotMethod>
  /** Explicit per-shot signage text overrides keyed by `segmentId`. */
  signageOverrides?: Record<string, string>
  /** Optional billing tier name for accurate subscriber wholesale credit quoting. */
  tierName?: string | null
  /** Optional scene indices filter (defaults to all scenes). */
  sceneIndices?: number[]
}

const OFF_SCREEN_MARKER_RE = /\((?:v\.?o\.?|o\.?s\.?|o\.?c\.?|voice\s*over|off[\s-]*screen|off[\s-]*camera)\)/i
const NARRATOR_SPEAKER_RE = /^(?:narrator|voice\s*over|vo|announcer)\b/i
const NON_LIPSYNC_FRAMING_RE =
  /\b(?:extreme\s+wide|establishing\s+shot|aerial|bird'?s[\s-]*eye|drone\s+shot|insert\s+shot|cutaway|macro\s+insert|back\s+of\s+(?:his|her|their|the)\s+head|from\s+behind|rear\s+view|over[\s-]*the[\s-]*shoulder\s+away|silhouette\s+from\s+behind|hands[\s-]*only|close[\s-]*up\s+on\s+(?:hands?|object|screen|phone|door|feet))\b/i

/** Parse any resolution label/metadata field onto a canonical `VideoResolution`. */
export function normalizeVideoResolution(raw?: unknown): VideoResolution | null {
  if (typeof raw !== 'string') return null
  const val = raw.trim().toLowerCase()
  if (!val) return null
  if (val.includes('4k') || val.includes('2160') || val === 'ultra-4k' || val === 'ultra') {
    return '4k'
  }
  if (val.includes('1080') || val === 'cinematic' || val === 'pro' || val === 'hd' || val === 'fullhd') {
    return '1080p'
  }
  if (val.includes('720') || val === 'standard' || val === 'std' || val === 'draft') {
    return '720p'
  }
  if (val.includes('360') || val === 'preview' || val === 'fast') {
    return '360p'
  }
  return null
}

/**
 * Determine the Master clip's resolution from the segment's active take, segment config,
 * or project metadata (falls back to `'720p'` when unspecified).
 */
export function resolveMasterClipResolution(
  segment?: SceneSegment | null,
  projectMetadata?: Record<string, unknown> | null
): VideoResolution {
  const segAny = segment as unknown as Record<string, unknown> | undefined
  if (segAny) {
    const takes = Array.isArray(segment?.takes) ? segment.takes : []
    const activeTake =
      takes.find((t) => t.id === segment?.currentTakeId) ?? takes[takes.length - 1]
    const takeAny = activeTake as unknown as Record<string, unknown> | undefined
    const candidates: unknown[] = [
      takeAny?.resolution,
      (takeAny?.config as Record<string, unknown> | undefined)?.resolution,
      (takeAny?.metadata as Record<string, unknown> | undefined)?.resolution,
      segAny.resolution,
      (segAny.generationConfig as Record<string, unknown> | undefined)?.resolution,
      (segAny.videoGenerationConfig as Record<string, unknown> | undefined)?.resolution,
      takeAny?.quality,
    ]
    for (const candidate of candidates) {
      const parsed = normalizeVideoResolution(candidate)
      if (parsed) return parsed
    }
  }

  const vision = (projectMetadata?.visionPhase as Record<string, unknown> | undefined) ?? undefined
  const projectCandidates: unknown[] = [
    vision?.videoResolution,
    vision?.videoQualityTier,
    vision?.videoQuality,
    (vision?.videoEngineSelection as Record<string, unknown> | undefined)?.qualityTierId,
    (projectMetadata?.finalCut as Record<string, unknown> | undefined)?.resolution,
  ]
  for (const candidate of projectCandidates) {
    const parsed = normalizeVideoResolution(candidate)
    if (parsed) return parsed
  }

  return '720p'
}

function isLockedMasterSegment(segment?: SceneSegment | null): boolean {
  if (!segment) return false
  const segAny = segment as unknown as Record<string, unknown>
  const genType = String(segAny.generationType ?? segAny.generationMethod ?? '').toUpperCase()
  if (genType === 'UPLOAD' || genType === 'LIVE_STUDIO' || genType === 'ARCHIVAL') {
    return true
  }
  const activeTake = segment.takes?.find((t) => t.id === segment.currentTakeId)
  const takeAny = activeTake as unknown as Record<string, unknown> | undefined
  const takeSource = String(takeAny?.source ?? takeAny?.provider ?? '').toLowerCase()
  if (takeSource === 'upload' || takeSource === 'live_studio' || takeSource === 'user_upload') {
    return true
  }
  return Boolean(segAny.isUserUpload || segAny.isLiveStudio)
}

function resolveSegmentMasterDurations(
  segment?: SceneSegment | null,
  beat?: SceneBeat | null
): { masterDurationSec: number; trimmedDurationSec: number } {
  const activeTake = segment?.takes?.find((t) => t.id === segment?.currentTakeId)
  const segSpan =
    segment && typeof segment.endTime === 'number' && typeof segment.startTime === 'number'
      ? Math.max(0, segment.endTime - segment.startTime)
      : 0
  const rawMaster =
    (typeof activeTake?.durationSec === 'number' && activeTake.durationSec > 0
      ? activeTake.durationSec
      : 0) ||
    (typeof segment?.actualVideoDuration === 'number' && segment.actualVideoDuration > 0
      ? segment.actualVideoDuration
      : 0) ||
    (typeof beat?.durationSeconds === 'number' && beat.durationSeconds > 0
      ? beat.durationSeconds
      : 0) ||
    segSpan ||
    15

  const trimIn =
    typeof segment?.videoTrimInSec === 'number' && segment.videoTrimInSec >= 0
      ? segment.videoTrimInSec
      : 0
  const trimOut =
    typeof segment?.videoTrimOutSec === 'number' && segment.videoTrimOutSec > trimIn
      ? Math.min(rawMaster, segment.videoTrimOutSec)
      : rawMaster
  const trimmed = Math.max(1, trimOut - trimIn)

  return {
    masterDurationSec: Math.round(rawMaster * 100) / 100,
    trimmedDurationSec: Math.round(trimmed * 100) / 100,
  }
}

export interface ClassifyShotInput {
  beat?: SceneBeat | null
  segment?: SceneSegment | null
  sourcePrompt?: string | null
  includeSignageRegen?: boolean
  preset?: HybridStrategyPreset
  customSignageText?: string | null
}

export interface ClassifyShotResult {
  classification: HybridShotClassification
  recommendedMethod: ActiveLanguageShotMethod
  reason: string
  speaker?: string
  spokenText?: string
  detectedSignage: string[]
  hasSpeech: boolean
}

/**
 * Classify a single shot into one of 5 deterministic categories and recommend
 * `'regenerate'` vs `'double'` under the selected preset and signage toggle.
 */
export function classifyShotForLocalization(input: ClassifyShotInput): ClassifyShotResult {
  const { beat, segment } = input
  const preset: HybridStrategyPreset = input.preset ?? 'hybrid_cinema'
  const includeSignageRegen = input.includeSignageRegen === true

  const speaker = (
    beat?.character ||
    segment?.dialogueLines?.[0]?.character ||
    ''
  ).trim()

  const spokenText = englishSpokenLine({
    excerpt: segment?.dialoguePortion?.excerpt,
    beatLine: beat?.line,
    dialogueLines: segment?.dialogueLines,
  }).trim()

  const promptBlob = [
    input.sourcePrompt,
    segment?.userEditedPrompt,
    segment?.generatedPrompt,
    beat?.beatDirection?.videoPrompt,
    beat?.beatDirection?.shotType,
    beat?.beatDirection?.cameraMovement,
    beat?.beatDirection?.blocking,
    beat?.beatDirection?.clipAction,
    beat?.actionDescription,
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join('. ')

  const detectedSignageSet = new Set<string>()
  if (beat?.overlayText?.trim()) detectedSignageSet.add(beat.overlayText.trim())
  if (input.customSignageText?.trim()) detectedSignageSet.add(input.customSignageText.trim())
  for (const text of extractPromptSignageTexts(promptBlob, spokenText)) {
    detectedSignageSet.add(text)
  }
  const detectedSignage = Array.from(detectedSignageSet)
  const isTitleBeat = String(beat?.kind ?? '').toLowerCase() === 'title'
  const hasSignageSurface =
    isTitleBeat ||
    detectedSignage.length > 0 ||
    promptHasSignageOrSignificantWriting(promptBlob, spokenText)

  const hasSpeech = Boolean(spokenText)

  // 1. Locked master upload / Live Studio / Archival
  if (isLockedMasterSegment(segment)) {
    return {
      classification: 'live_studio_or_upload_or_archival',
      recommendedMethod: 'double',
      reason: 'Locked user upload / Live Studio footage — keep Master video & dub audio.',
      speaker: speaker || undefined,
      spokenText: spokenText || undefined,
      detectedSignage,
      hasSpeech,
    }
  }

  // 2. Title cards / explicit signage shots without on-camera dialogue
  const isNarratorOrVo =
    beat?.kind === 'narration' ||
    NARRATOR_SPEAKER_RE.test(speaker) ||
    OFF_SCREEN_MARKER_RE.test(speaker) ||
    OFF_SCREEN_MARKER_RE.test(spokenText)

  const isNonLipsyncFraming = NON_LIPSYNC_FRAMING_RE.test(
    [
      beat?.beatDirection?.shotType,
      beat?.beatDirection?.blocking,
      beat?.beatDirection?.clipAction,
      beat?.actionDescription,
      segment?.shotType,
    ]
      .filter(Boolean)
      .join(' ')
  )

  const isEmptyCast =
    Array.isArray(beat?.beatDirection?.castInFrame) &&
    beat.beatDirection.castInFrame.filter((n) => n.trim().length > 0).length === 0

  const isOnCameraDialogue =
    hasSpeech &&
    beat?.kind !== 'action' &&
    !isTitleBeat &&
    !isNarratorOrVo &&
    !isNonLipsyncFraming &&
    !isEmptyCast

  if (isOnCameraDialogue) {
    const recommendedMethod: ActiveLanguageShotMethod =
      preset === 'budget_dub_only' ? 'double' : 'regenerate'
    return {
      classification: 'on_camera_dialogue',
      recommendedMethod,
      reason:
        recommendedMethod === 'regenerate'
          ? 'On-camera speaking character — regenerate 15s clip for native lip-sync & natural prosody.'
          : 'Budget Dub preset — keep Master clip and fit dubbed audio within 15s handle.',
      speaker: speaker || undefined,
      spokenText,
      detectedSignage,
      hasSpeech: true,
    }
  }

  // 3. Signage / title card (non-dialogue or VO over title/signage)
  if (hasSignageSurface) {
    const regenSignage =
      preset === 'full_native_regen' ||
      (preset !== 'budget_dub_only' && includeSignageRegen)
    return {
      classification: 'signage_or_title',
      recommendedMethod: regenSignage ? 'regenerate' : 'double',
      reason: regenSignage
        ? `Localized on-screen signage/title detected (${detectedSignage[0] || 'in-scene writing'}) — regenerate clip.`
        : `On-screen signage/title detected (${detectedSignage[0] || 'in-scene writing'}) — keeping Master (enable Signage Regen to translate visually).`,
      speaker: speaker || undefined,
      spokenText: spokenText || undefined,
      detectedSignage,
      hasSpeech,
    }
  }

  // 4. Off-screen / V.O. / Narrator / back-of-head / wide-shot dialogue
  if (hasSpeech) {
    const recommendedMethod: ActiveLanguageShotMethod =
      preset === 'full_native_regen' ? 'regenerate' : 'double'
    return {
      classification: 'off_screen_or_vo_dialogue',
      recommendedMethod,
      reason:
        recommendedMethod === 'double'
          ? 'Off-screen / V.O. / non-lip-sync framing — dub over 15s Master clip (0 video regen credits).'
          : 'Full Native preset — regenerate clip with localized audio.',
      speaker: speaker || undefined,
      spokenText,
      detectedSignage,
      hasSpeech: true,
    }
  }

  // 5. Pure action / establishing / silent B-roll
  return {
    classification: 'pure_action_or_establishing',
    recommendedMethod: 'double',
    reason: 'Silent action / establishing shot — reuse Master clip untouched (0 regen, 0 TTS, 0 Demucs).',
    speaker: speaker || undefined,
    spokenText: undefined,
    detectedSignage,
    hasSpeech: false,
  }
}

function mapTimingStrategyToBadge(
  strategy: HybridDubTimingStrategy,
  needsCondensation: boolean
): TimingHeadroomBadge {
  if (needsCondensation) return 'tight'
  switch (strategy) {
    case 'fits_trimmed':
      return 'fits'
    case 'expand_master_handle':
      return 'handle_expand'
    case 'gentle_slow_video':
      return 'gentle_slow'
    case 'audio_tempo_fit':
      return 'audio_fit'
    case 'push_hold_or_condense':
      return 'tight'
  }
}

const LOCALE_SPEECH_EXPANSION: Record<string, number> = {
  en: 1.0,
  es: 1.22,
  pt: 1.2,
  fr: 1.18,
  de: 1.25,
  it: 1.2,
  nl: 1.16,
  ru: 1.18,
  ar: 1.15,
  hi: 1.15,
  th: 1.05,
  ja: 1.08,
  ko: 1.04,
  zh: 0.92,
}

function estimateTargetDubDurationSec(
  sourceText: string,
  masterLanguage: string,
  targetLanguage: string
): number {
  if (!sourceText.trim()) return 0
  const baseSec = estimateSpokenDurationSeconds(sourceText, masterLanguage)
  const srcMult = LOCALE_SPEECH_EXPANSION[normalizeStreamLanguage(masterLanguage)] ?? 1.0
  const dstMult = LOCALE_SPEECH_EXPANSION[normalizeStreamLanguage(targetLanguage)] ?? 1.12
  const relativeScale = dstMult / Math.max(0.75, srcMult)
  return Math.round(Math.max(1.2, baseSec * relativeScale) * 10) / 10
}

function extractSceneHeading(scene: Record<string, unknown>, sceneNumber: number): string {
  const h = scene.heading
  if (typeof h === 'string' && h.trim()) return h.trim()
  if (h && typeof h === 'object' && typeof (h as { text?: unknown }).text === 'string') {
    const txt = (h as { text: string }).text.trim()
    if (txt) return txt
  }
  return `Scene ${sceneNumber}`
}

/**
 * Build a complete, deterministic, credit-quoted `MultilanguagePlan` across
 * all selected scenes and target languages.
 */
export function buildMultilanguagePlan(
  options: BuildMultilanguagePlanOptions
): MultilanguagePlan {
  const masterLanguage = resolveProjectMasterLanguage(options.projectMetadata)
  const preset: HybridStrategyPreset = options.preset ?? 'hybrid_cinema'
  const includeSignageRegen = options.includeSignageRegen === true
  const resolutionPolicy: RegenResolutionPolicy = options.resolutionPolicy ?? 'match_master'
  const missingOnly = options.missingOnly !== false
  const concurrency = Math.max(1, Math.min(8, Math.round(options.concurrency ?? 4)))

  const targetLanguages = Array.from(
    new Set(
      (options.targetLanguages ?? [])
        .map((lang) => normalizeStreamLanguage(lang))
        .filter((lang) => !isMasterStreamLanguage(lang, masterLanguage))
    )
  )

  const sceneIndices =
    options.sceneIndices && options.sceneIndices.length > 0
      ? options.sceneIndices.filter((idx) => idx >= 0 && idx < options.scenes.length)
      : options.scenes.map((_, idx) => idx)

  const scenePlans: MultilanguageScenePlan[] = []
  let projectMasterResolution: VideoResolution | null = null

  let totalShots = 0
  let regenerateShotsPerLanguage = 0
  let pendingVideoGenerations = 0
  let dubSpeechShotsPerLanguage = 0
  let silentMasterShotsPerLanguage = 0
  let uniqueDemucsStemsNeeded = 0
  let signageShotsDetected = 0

  let videoRegenCredits = 0
  let fullRegenBaselineCredits = 0
  let ttsLineCountTotal = 0

  for (const sceneIndex of sceneIndices) {
    const scene = options.scenes[sceneIndex]
    if (!scene) continue
    const sceneNumber =
      typeof scene.sceneNumber === 'number' && scene.sceneNumber > 0
        ? scene.sceneNumber
        : sceneIndex + 1
    const sceneId = String(scene.id || scene.sceneId || `scene-${sceneNumber}`)
    const heading = extractSceneHeading(scene, sceneNumber)
    const prod =
      options.sceneProductions[sceneId] ??
      options.sceneProductions[`scene-${sceneIndex}`] ??
      options.sceneProductions[String(sceneIndex)]
    const segments = Array.isArray(prod?.segments) ? prod.segments : []
    const beats = getSceneBeats(scene).filter((b) => !isBeatExcluded(b))
    const beatById = new Map(beats.map((b) => [b.beatId, b]))

    const narrationCues = Array.isArray(scene.narrationCues) ? scene.narrationCues : []
    const hasLegacyNarration =
      typeof scene.narration === 'string' && scene.narration.trim().length > 0
    const narrationCueCount = narrationCues.length > 0 ? narrationCues.length : hasLegacyNarration ? 1 : 0

    const shots: MultilanguageShotPlan[] = []
    let sceneRegen = 0
    let sceneDubSpeech = 0
    let sceneSilent = 0
    let sceneSignage = 0

    const orderedSegments = segments
      .filter((seg) => Boolean(seg?.segmentId))
      .sort((a, b) => (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0))

    for (let segIdx = 0; segIdx < orderedSegments.length; segIdx++) {
      const segment = orderedSegments[segIdx]!
      const beat = segment.beatId ? beatById.get(segment.beatId) : beats[segIdx]
      const shotNumber = (beat?.sequenceIndex ?? segment.sequenceIndex ?? segIdx) + 1

      const masterRes = resolveMasterClipResolution(segment, options.projectMetadata)
      if (!projectMasterResolution) projectMasterResolution = masterRes
      const targetRes: VideoResolution =
        resolutionPolicy === 'match_master' ? masterRes : resolutionPolicy

      const { masterDurationSec, trimmedDurationSec } = resolveSegmentMasterDurations(segment, beat)

      const firstLangConfig = targetLanguages[0]
        ? prod?.mixerSettingsByLanguage?.[targetLanguages[0]]?.languageShotConfigs?.[segment.segmentId]
        : undefined
      const signageOverride =
        options.signageOverrides?.[segment.segmentId] ?? firstLangConfig?.signageText

      const classified = classifyShotForLocalization({
        beat,
        segment,
        includeSignageRegen,
        preset,
        customSignageText: signageOverride,
      })

      const explicitOverride = options.shotMethodOverrides?.[segment.segmentId]
      const method: ActiveLanguageShotMethod = explicitOverride
        ? normalizeActiveLanguageShotMethod(explicitOverride)
        : classified.recommendedMethod

      const hasExistingRegenByLanguage: Record<string, boolean> = {}
      const timingHeadroomByLanguage: MultilanguageShotPlan['timingHeadroomByLanguage'] = {}

      const lineIds = new Set<string>()
      if (beat?.lineId) lineIds.add(beat.lineId)
      if (segment.dialoguePortion?.lineId) lineIds.add(segment.dialoguePortion.lineId)
      if (Array.isArray(segment.dialogueLineIds)) {
        for (const id of segment.dialogueLineIds) {
          if (id) lineIds.add(id)
        }
      }
      if (Array.isArray(segment.dialogueLines)) {
        for (const line of segment.dialogueLines) {
          if (line?.id) lineIds.add(line.id)
        }
      }

      const clipQuoteDuration = Math.min(15, Math.max(4, Math.round(masterDurationSec || 15)))
      const perClipCredits = quoteGenerationCredits({
        kind: 'clip',
        model: OMNI_MODEL_ID,
        resolution: targetRes,
        durationSeconds: clipQuoteDuration,
        tierName: options.tierName ?? undefined,
      }).credits

      for (const lang of targetLanguages) {
        const resolvedPlayback = resolveLanguageClipPlayback(segment, lang, masterLanguage)
        const hasExisting = !resolvedPlayback.usingMaster && Boolean(resolvedPlayback.url?.trim())
        hasExistingRegenByLanguage[lang] = hasExisting

        fullRegenBaselineCredits += perClipCredits

        if (method === 'regenerate') {
          timingHeadroomByLanguage[lang] = { badge: 'native_regen' }
          if (!missingOnly || !hasExisting) {
            pendingVideoGenerations += 1
            videoRegenCredits += perClipCredits
          }
        } else if (!classified.hasSpeech) {
          timingHeadroomByLanguage[lang] = { badge: 'silent_master' }
        } else {
          const estDub = estimateTargetDubDurationSec(
            classified.spokenText || '',
            masterLanguage,
            lang
          )
          const plan = resolveHybridDubTiming({
            trimmedPlayableSec: trimmedDurationSec,
            rawMasterDurationSec: masterDurationSec,
            dubAudioSec: estDub,
            trimInSec: segment.videoTrimInSec ?? 0,
          })
          timingHeadroomByLanguage[lang] = {
            badge: mapTimingStrategyToBadge(plan.strategy, plan.needsCondensation),
            strategy: plan.strategy,
            estimatedDubSec: estDub,
            videoPlaybackRate: plan.videoPlaybackRate,
            audioPlaybackRate: plan.audioPlaybackRate,
          }
        }
      }

      const needsDubTts = method === 'double' && classified.hasSpeech
      const hasExistingStem = Boolean(
        segment.stemSeparation?.status === 'complete' &&
          segment.stemSeparation?.backgroundStemUrl?.trim()
      )
      const needsDemucsStem = needsDubTts && !hasExistingStem

      totalShots += 1
      if (classified.detectedSignage.length > 0 || classified.classification === 'signage_or_title') {
        signageShotsDetected += 1
        sceneSignage += 1
      }
      if (method === 'regenerate') {
        regenerateShotsPerLanguage += 1
        sceneRegen += 1
      } else if (classified.hasSpeech) {
        dubSpeechShotsPerLanguage += 1
        sceneDubSpeech += 1
        ttsLineCountTotal += targetLanguages.length
        if (needsDemucsStem) {
          uniqueDemucsStemsNeeded += 1
        }
      } else {
        silentMasterShotsPerLanguage += 1
        sceneSilent += 1
      }

      shots.push({
        sceneIndex,
        sceneId,
        sceneNumber,
        segmentId: segment.segmentId,
        beatId: beat?.beatId ?? segment.beatId,
        shotNumber,
        classification: classified.classification,
        recommendedMethod: classified.recommendedMethod,
        method,
        reason: classified.reason,
        speaker: classified.speaker,
        spokenText: classified.spokenText,
        detectedSignage: classified.detectedSignage,
        ...(signageOverride ? { signageTextOverride: signageOverride } : {}),
        masterDurationSec,
        trimmedDurationSec,
        masterResolution: masterRes,
        targetResolution: targetRes,
        hasExistingRegenByLanguage,
        needsDemucsStem,
        needsDubTts,
        dialogueLineIds: Array.from(lineIds),
        timingHeadroomByLanguage,
      })
    }

    // Account for narration cues in TTS count across languages
    ttsLineCountTotal += narrationCueCount * targetLanguages.length

    scenePlans.push({
      sceneIndex,
      sceneId,
      sceneNumber,
      heading,
      shots,
      regenerateCount: sceneRegen,
      dubSpeechCount: sceneDubSpeech,
      silentReuseCount: sceneSilent,
      signageShotCount: sceneSignage,
      narrationCueCount,
    })
  }

  // TTS ~3 credits/line, Demucs ~5 credits/unique shot, Cloud Run scene render ~5 cr/scene + 10 cr/lang final cut
  const ttsCredits = ttsLineCountTotal * 3
  const demucsCredits = uniqueDemucsStemsNeeded * 5
  const renderCredits =
    targetLanguages.length * (scenePlans.length * 5 + (scenePlans.length > 0 ? 10 : 0))
  const totalCredits = videoRegenCredits + ttsCredits + demucsCredits + renderCredits
  const savingsCredits = Math.max(0, fullRegenBaselineCredits - videoRegenCredits)
  const savingsPercent =
    fullRegenBaselineCredits > 0
      ? Math.round((savingsCredits / fullRegenBaselineCredits) * 100)
      : 0

  // Parallel wall-clock estimate:
  // - Scene-batched translation: ~0.15 min per wave of 6
  // - Demucs (6 concurrent): ~0.35 min per wave
  // - Omni 15s regen (concurrency parallel, ~2.2 min/clip) overlapped with TTS
  // - Parallel Cloud Run renders (6 concurrent, ~0.7 min/scene) + final cut (~0.6 min)
  const translationMin = Math.ceil((scenePlans.length * Math.max(1, targetLanguages.length)) / 6) * 0.15
  const demucsMin = uniqueDemucsStemsNeeded > 0 ? Math.ceil(uniqueDemucsStemsNeeded / 6) * 0.35 : 0
  const regenMin =
    pendingVideoGenerations > 0
      ? Math.ceil(pendingVideoGenerations / concurrency) * 2.2
      : ttsLineCountTotal > 0
        ? Math.ceil(ttsLineCountTotal / 8) * 0.15
        : 0
  const renderMin =
    targetLanguages.length > 0 && scenePlans.length > 0
      ? Math.ceil((scenePlans.length * targetLanguages.length) / 6) * 0.7 + 0.6
      : 0
  const estimatedMinutes = Math.max(
    0.5,
    Math.round((translationMin + demucsMin + regenMin + renderMin) * 10) / 10
  )

  return {
    masterLanguage,
    masterResolution: projectMasterResolution ?? resolveMasterClipResolution(null, options.projectMetadata),
    targetLanguages,
    preset,
    includeSignageRegen,
    resolutionPolicy,
    missingOnly,
    concurrency,
    scenes: scenePlans,
    totals: {
      sceneCount: scenePlans.length,
      totalShots,
      regenerateShotsPerLanguage,
      pendingVideoGenerations,
      dubSpeechShotsPerLanguage,
      silentMasterShotsPerLanguage,
      uniqueDemucsStemsNeeded,
      signageShotsDetected,
    },
    credits: {
      videoRegenCredits,
      ttsCredits,
      demucsCredits,
      renderCredits,
      totalCredits,
      fullRegenBaselineCredits,
      savingsCredits,
      savingsPercent,
    },
    estimatedMinutes,
  }
}
