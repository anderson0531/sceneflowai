/**
 * Server-only: translate and persist Pre-Vis language stream text.
 */

import { translateWithVertexAI } from '@/lib/vertexai/translate'
import * as scriptAdaptation from '@/lib/translation/scriptAdaptation'
import { getSceneBeats } from '@/lib/script/beatMigration'
import {
  extractPromptSignageTexts,
  preserveSignageCaseAndFormulaStyle,
} from '@/lib/scene/languageClipPrompt'
import {
  isMasterStreamLanguage,
  MASTER_STREAM_LANGUAGE,
  normalizeStreamLanguage,
  resolveProjectMasterLanguage,
} from '@/lib/scene/languageClipVersions'
import {
  PREVIS_PLAYER_LABEL_KEYS,
  type PlayerLabelMap,
  type SceneTranslation,
} from '@/lib/storyboard/playerTranslations'

function readSceneHeading(scene: Record<string, unknown>): string {
  const heading = scene.heading
  if (typeof heading === 'string') return heading.trim()
  if (heading && typeof heading === 'object' && 'text' in heading) {
    const text = (heading as { text?: unknown }).text
    if (typeof text === 'string') return text.trim()
  }
  return ''
}

function readSceneDescription(scene: Record<string, unknown>): string {
  const direction = scene.sceneDirection
  const sceneDescription =
    direction &&
    typeof direction === 'object' &&
    typeof (direction as { sceneDescription?: unknown }).sceneDescription === 'string'
      ? String((direction as { sceneDescription: string }).sceneDescription).trim()
      : ''

  const candidates = [scene.visualDescription, scene.action, scene.summary, sceneDescription]
  for (const value of candidates) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

async function translateTextSafe(
  text: string,
  targetLanguage: string,
  sourceLanguage: string = MASTER_STREAM_LANGUAGE
): Promise<string> {
  const normTarget = normalizeStreamLanguage(targetLanguage)
  const normSource = normalizeStreamLanguage(sourceLanguage)
  if (!text.trim() || normTarget === normSource) return text
  try {
    const result = await translateWithVertexAI({
      text,
      targetLanguage: normTarget,
      sourceLanguage: normSource,
    })
    return result.translatedText?.trim() ? result.translatedText : text
  } catch (err) {
    console.warn(
      `[playerTranslations] Vertex translation failed for ${normSource}->${normTarget}, keeping source fallback:`,
      err instanceof Error ? err.message : err
    )
    return text
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return []
  const results = new Array<R>(items.length)
  let nextIndex = 0
  const poolSize = Math.max(1, Math.min(concurrency, items.length))
  await Promise.all(
    Array.from({ length: poolSize }, async () => {
      while (true) {
        const idx = nextIndex++
        if (idx >= items.length) break
        results[idx] = await worker(items[idx]!, idx)
      }
    })
  )
  return results
}

/** Translate fixed UI labels once per language stream. */
export async function ensurePlayerLabels(
  visionPhase: Record<string, unknown>,
  language: string
): Promise<PlayerLabelMap> {
  if (language === 'en') return {}

  const playerLabelsRoot =
    (visionPhase.playerLabels as Record<string, PlayerLabelMap> | undefined) ?? {}
  const existing = playerLabelsRoot[language]
  if (existing && Object.keys(existing).length > 0) {
    return existing
  }

  const labelMap: PlayerLabelMap = {}
  await Promise.all(
    PREVIS_PLAYER_LABEL_KEYS.map(async (key) => {
      labelMap[key] = await translateTextSafe(key, language)
    })
  )

  playerLabelsRoot[language] = labelMap
  visionPhase.playerLabels = playerLabelsRoot
  return labelMap
}

/** Translate scene script fields for overlay + TTS reuse. */
export async function translateSceneForLanguage(
  scene: Record<string, unknown>,
  language: string,
  existingTranslation?: SceneTranslation,
  sourceLanguage: string = MASTER_STREAM_LANGUAGE,
  options?: {
    methodByLineId?: Record<string, 'regenerate' | 'double'>
    useSceneBatch?: boolean
  }
): Promise<SceneTranslation> {
  const normTarget = normalizeStreamLanguage(language)
  const normSource = normalizeStreamLanguage(sourceLanguage)
  if (normTarget === normSource) {
    const dialogue = Array.isArray(scene.dialogue)
      ? scene.dialogue.map((line: any) => String(line?.line ?? line?.text ?? '').trim())
      : []
    return {
      heading: readSceneHeading(scene) || undefined,
      description: readSceneDescription(scene) || undefined,
      action: typeof scene.action === 'string' ? scene.action.trim() : undefined,
      narration: typeof scene.narration === 'string' ? scene.narration.trim() : undefined,
      dialogue,
    }
  }

  const heading = readSceneHeading(scene)
  const description = readSceneDescription(scene)
  const action = typeof scene.action === 'string' ? scene.action.trim() : ''
  const narration = typeof scene.narration === 'string' ? scene.narration.trim() : ''
  const dialogueLines = Array.isArray(scene.dialogue) ? scene.dialogue : []
  const sceneBeats = getSceneBeats(scene)

  const signageSources = new Set<string>()
  for (const beat of sceneBeats) {
    if (beat.overlayText?.trim()) {
      signageSources.add(beat.overlayText.trim())
    }
    const dir = beat.beatDirection
    const proseBlob = [
      beat.actionDescription,
      dir?.propInteraction,
      dir?.startFrame,
      dir?.clipAction,
      dir?.endFrame,
      dir?.blocking,
      dir?.videoPrompt,
    ]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join('. ')
    for (const candidate of extractPromptSignageTexts(proseBlob, beat.line)) {
      signageSources.add(candidate)
    }
  }

  // Fast path: 1 structured JSON LLM call per (scene, language) for scene-wide coherence + 10x lower latency
  const batchLineEntries = dialogueLines.map((line, index) => {
    const row = line as { line?: unknown; text?: unknown; lineId?: unknown; id?: unknown; character?: unknown } | undefined
    const text = String(row?.line ?? row?.text ?? '').trim()
    const lineId = String(row?.lineId ?? row?.id ?? '').trim()
    const key = lineId || `idx-${index}`
    const matchingBeat = sceneBeats.find(
      (b) => (lineId && b.lineId === lineId) || b.line?.trim() === text
    )
    const targetDurationSeconds = Math.min(
      14,
      Math.max(
        3,
        typeof matchingBeat?.durationSeconds === 'number' && matchingBeat.durationSeconds > 0
          ? matchingBeat.durationSeconds
          : 13.5
      )
    )
    return {
      key,
      lineId,
      character: typeof row?.character === 'string' ? row.character.trim() : matchingBeat?.character,
      text,
      targetDurationSeconds,
      method: (lineId ? options?.methodByLineId?.[lineId] : undefined) ?? 'double',
    }
  })

  let batchResult: Awaited<ReturnType<typeof scriptAdaptation.translateSceneLocalizationBatch>> = null
  if (options?.useSceneBatch !== false) {
    try {
      const batchFn = scriptAdaptation.translateSceneLocalizationBatch
      if (typeof batchFn === 'function') {
        batchResult = await batchFn({
          sourceLanguage: normSource,
          targetLanguage: normTarget,
          heading: heading || undefined,
          description: description || undefined,
          action: action || undefined,
          narration: narration || undefined,
          dialogueLines: batchLineEntries
            .filter((e) => e.text.length > 0)
            .map((e) => ({
              id: e.key,
              character: e.character,
              text: e.text,
              method: e.method,
              targetDurationSeconds: e.targetDurationSeconds,
            })),
          signageTexts: Array.from(signageSources),
        })
      }
    } catch (batchErr) {
      console.warn(
        `[playerTranslations] Scene-batched localization unavailable for ${normTarget}, falling back to per-line:`,
        batchErr instanceof Error ? batchErr.message : batchErr
      )
      batchResult = null
    }
  }

  const dialogueByLineId: Record<string, string> = {}
  const translatedDialogue = await mapWithConcurrency(batchLineEntries, 3, async (entry) => {
    if (!entry.text) return ''

    let translatedLine = batchResult?.dialogueById?.[entry.key]?.trim() || ''
    if (!translatedLine) {
      try {
        const adapted = await scriptAdaptation.translateAndAdaptTimedDialogue({
          sourceText: entry.text,
          targetLanguage: normTarget,
          sourceLanguage: normSource,
          targetDurationSeconds: entry.targetDurationSeconds,
        })
        translatedLine = adapted.translatedText?.trim() || ''
      } catch (adaptErr) {
        console.warn(
          `[playerTranslations] Timed dialogue adaptation threw for ${normTarget}, falling back to Vertex:`,
          adaptErr instanceof Error ? adaptErr.message : adaptErr
        )
      }
    }
    if (!translatedLine) {
      translatedLine = await translateTextSafe(entry.text, normTarget, normSource)
    }
    if (entry.lineId && translatedLine) {
      dialogueByLineId[entry.lineId] = translatedLine
    }
    return translatedLine
  })

  const signageByText: Record<string, string> = {}
  const missingSignageSources: string[] = []
  for (const src of signageSources) {
    const fromBatch = batchResult?.signageByText?.[src]?.trim()
    if (fromBatch) {
      signageByText[src] = preserveSignageCaseAndFormulaStyle(src, fromBatch)
    } else {
      missingSignageSources.push(src)
    }
  }

  const [translatedHeading, translatedDescription, translatedAction, translatedNarration] =
    await Promise.all([
      heading
        ? Promise.resolve(batchResult?.heading).then(
            (v) => v || translateTextSafe(heading, normTarget, normSource)
          )
        : Promise.resolve(undefined),
      description
        ? Promise.resolve(batchResult?.description).then(
            (v) => v || translateTextSafe(description, normTarget, normSource)
          )
        : Promise.resolve(undefined),
      action
        ? Promise.resolve(batchResult?.action).then(
            (v) => v || translateTextSafe(action, normTarget, normSource)
          )
        : Promise.resolve(undefined),
      narration
        ? Promise.resolve(batchResult?.narration).then(
            (v) => v || translateTextSafe(narration, normTarget, normSource)
          )
        : Promise.resolve(undefined),
      mapWithConcurrency(missingSignageSources, 4, async (src) => {
        const rawTrans = await translateTextSafe(src, normTarget, normSource)
        if (rawTrans?.trim()) {
          signageByText[src] = preserveSignageCaseAndFormulaStyle(src, rawTrans)
        }
      }),
    ])

  return {
    heading: translatedHeading,
    description: translatedDescription,
    action: translatedAction,
    narration: translatedNarration,
    dialogue: translatedDialogue,
    ...(Object.keys(dialogueByLineId).length > 0 ? { dialogueByLineId } : {}),
    ...(Object.keys(signageByText).length > 0 ? { signageByText } : {}),
    ...(existingTranslation?.beatsByBeatId
      ? { beatsByBeatId: existingTranslation.beatsByBeatId }
      : {}),
  }
}

function sceneTranslationAlreadyComplete(
  existing: SceneTranslation | undefined,
  scene: Record<string, unknown>
): boolean {
  if (!existing || typeof existing !== 'object') return false
  const dialogueLines = Array.isArray(scene.dialogue) ? scene.dialogue : []
  if (dialogueLines.length > 0) {
    if (!Array.isArray(existing.dialogue) || existing.dialogue.length < dialogueLines.length) {
      return false
    }
    for (let i = 0; i < dialogueLines.length; i++) {
      const srcLine = String(
        (dialogueLines[i] as { line?: unknown; text?: unknown } | undefined)?.line ??
          (dialogueLines[i] as { line?: unknown; text?: unknown } | undefined)?.text ??
          ''
      ).trim()
      if (srcLine && !existing.dialogue[i]?.trim()) {
        return false
      }
    }
  }
  const hasNarration = typeof scene.narration === 'string' && scene.narration.trim().length > 0
  if (hasNarration && !existing.narration?.trim()) return false
  return Boolean(
    dialogueLines.length > 0 ||
      hasNarration ||
      existing.heading?.trim() ||
      existing.description?.trim()
  )
}

/**
 * Populate visionPhase.translations[lang] and playerLabels[lang] for dialogue-only runs.
 * Mutates project.metadata.visionPhase in place.
 */
export async function ensureLanguageStreamTranslations(
  project: { metadata?: Record<string, unknown> },
  scenes: Record<string, unknown>[],
  language: string,
  sceneIndices: number[],
  options?: {
    forceRetranslate?: boolean
    sourceLanguage?: string
    methodByLineIdByScene?: Record<number, Record<string, 'regenerate' | 'double'>>
  }
): Promise<void> {
  const sourceLanguage = options?.sourceLanguage
    ? normalizeStreamLanguage(options.sourceLanguage)
    : resolveProjectMasterLanguage(project.metadata)
  const normLang = normalizeStreamLanguage(language)
  if (isMasterStreamLanguage(normLang, sourceLanguage)) return

  const metadata = project.metadata || {}
  const visionPhase = (metadata.visionPhase as Record<string, unknown>) || {}
  metadata.visionPhase = visionPhase

  await ensurePlayerLabels(visionPhase, normLang)

  const translationsRoot =
    (visionPhase.translations as Record<string, Record<number, SceneTranslation>> | undefined) ?? {}
  if (!translationsRoot[normLang]) translationsRoot[normLang] = {}
  visionPhase.translations = translationsRoot

  await mapWithConcurrency(sceneIndices, 3, async (sceneIndex) => {
    const scene = scenes[sceneIndex]
    if (!scene) return
    const existing = translationsRoot[normLang]?.[sceneIndex]
    if (!options?.forceRetranslate && sceneTranslationAlreadyComplete(existing, scene)) {
      return
    }
    try {
      translationsRoot[normLang]![sceneIndex] = await translateSceneForLanguage(
        scene,
        normLang,
        existing,
        sourceLanguage,
        { methodByLineId: options?.methodByLineIdByScene?.[sceneIndex] }
      )
    } catch (sceneErr) {
      console.warn(
        `[playerTranslations] Failed translating scene ${sceneIndex + 1} for ${normLang}:`,
        sceneErr instanceof Error ? sceneErr.message : sceneErr
      )
    }
  })
}
