/**
 * Server-only: translate and persist Pre-Vis language stream text.
 */

import { translateWithVertexAI } from '@/lib/vertexai/translate'
import { translateAndAdaptTimedDialogue } from '@/lib/translation/scriptAdaptation'
import { getSceneBeats } from '@/lib/script/beatMigration'
import {
  extractPromptSignageTexts,
  preserveSignageCaseAndFormulaStyle,
} from '@/lib/scene/languageClipPrompt'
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

async function translateTextSafe(text: string, targetLanguage: string): Promise<string> {
  if (!text.trim() || targetLanguage === 'en') return text
  try {
    const result = await translateWithVertexAI({
      text,
      targetLanguage,
      sourceLanguage: 'en',
    })
    return result.translatedText?.trim() ? result.translatedText : text
  } catch (err) {
    console.warn(
      `[playerTranslations] Vertex translation failed for ${targetLanguage}, keeping source fallback:`,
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
  existingTranslation?: SceneTranslation
): Promise<SceneTranslation> {
  if (language === 'en') {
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

  const dialogueByLineId: Record<string, string> = {}
  const translatedDialogue = await mapWithConcurrency(dialogueLines, 3, async (line) => {
    const row = line as { line?: unknown; text?: unknown; lineId?: unknown; id?: unknown } | undefined
    const text = String(row?.line ?? row?.text ?? '').trim()
    const lineId = String(row?.lineId ?? row?.id ?? '').trim()
    if (!text) return ''

    const matchingBeat = sceneBeats.find(
      (b) => (lineId && b.lineId === lineId) || b.line?.trim() === text
    )
    const targetDurationSeconds = Math.min(
      10,
      Math.max(
        3,
        typeof matchingBeat?.durationSeconds === 'number' && matchingBeat.durationSeconds > 0
          ? matchingBeat.durationSeconds
          : 10
      )
    )
    let translatedLine = ''
    try {
      const adapted = await translateAndAdaptTimedDialogue({
        sourceText: text,
        targetLanguage: language,
        sourceLanguage: 'en',
        targetDurationSeconds,
      })
      translatedLine = adapted.translatedText?.trim() || ''
    } catch (adaptErr) {
      console.warn(
        `[playerTranslations] Timed dialogue adaptation threw for ${language}, falling back to Vertex:`,
        adaptErr instanceof Error ? adaptErr.message : adaptErr
      )
    }
    if (!translatedLine) {
      translatedLine = await translateTextSafe(text, language)
    }
    if (lineId && translatedLine) {
      dialogueByLineId[lineId] = translatedLine
    }
    return translatedLine
  })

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

  const signageByText: Record<string, string> = {}
  const [translatedHeading, translatedDescription, translatedAction, translatedNarration] =
    await Promise.all([
      heading ? translateTextSafe(heading, language) : Promise.resolve(undefined),
      description ? translateTextSafe(description, language) : Promise.resolve(undefined),
      action ? translateTextSafe(action, language) : Promise.resolve(undefined),
      narration ? translateTextSafe(narration, language) : Promise.resolve(undefined),
      mapWithConcurrency(Array.from(signageSources), 4, async (src) => {
        const rawTrans = await translateTextSafe(src, language)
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
  options?: { forceRetranslate?: boolean }
): Promise<void> {
  if (language === 'en') return

  const metadata = project.metadata || {}
  const visionPhase = (metadata.visionPhase as Record<string, unknown>) || {}
  metadata.visionPhase = visionPhase

  await ensurePlayerLabels(visionPhase, language)

  const translationsRoot =
    (visionPhase.translations as Record<string, Record<number, SceneTranslation>> | undefined) ?? {}
  if (!translationsRoot[language]) translationsRoot[language] = {}
  visionPhase.translations = translationsRoot

  await mapWithConcurrency(sceneIndices, 3, async (sceneIndex) => {
    const scene = scenes[sceneIndex]
    if (!scene) return
    const existing = translationsRoot[language]?.[sceneIndex]
    if (!options?.forceRetranslate && sceneTranslationAlreadyComplete(existing, scene)) {
      return
    }
    try {
      translationsRoot[language]![sceneIndex] = await translateSceneForLanguage(
        scene,
        language,
        existing
      )
    } catch (sceneErr) {
      console.warn(
        `[playerTranslations] Failed translating scene ${sceneIndex + 1} for ${language}:`,
        sceneErr instanceof Error ? sceneErr.message : sceneErr
      )
    }
  })
}
