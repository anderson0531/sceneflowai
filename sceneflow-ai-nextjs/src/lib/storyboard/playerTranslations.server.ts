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

async function translateText(text: string, targetLanguage: string): Promise<string> {
  if (!text.trim() || targetLanguage === 'en') return text
  const result = await translateWithVertexAI({
    text,
    targetLanguage,
    sourceLanguage: 'en',
  })
  return result.translatedText
}

/** Translate fixed UI labels once per language stream. */
export async function ensurePlayerLabels(
  visionPhase: Record<string, unknown>,
  language: string
): Promise<PlayerLabelMap> {
  if (language === 'en') return {}

  const playerLabelsRoot =
    (visionPhase.playerLabels as Record<string, PlayerLabelMap> | undefined) ?? {}
  if (playerLabelsRoot[language]) return playerLabelsRoot[language]

  const labelMap: PlayerLabelMap = {}
  for (const key of PREVIS_PLAYER_LABEL_KEYS) {
    labelMap[key] = await translateText(key, language)
  }

  playerLabelsRoot[language] = labelMap
  visionPhase.playerLabels = playerLabelsRoot
  return labelMap
}

/** Translate scene script fields for overlay + TTS reuse. */
export async function translateSceneForLanguage(
  scene: Record<string, unknown>,
  language: string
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

  const translatedDialogue: string[] = []
  const dialogueByLineId: Record<string, string> = {}
  for (const line of dialogueLines) {
    const row = line as { line?: unknown; text?: unknown; lineId?: unknown; id?: unknown } | undefined
    const text = String(row?.line ?? row?.text ?? '').trim()
    const lineId = String(row?.lineId ?? row?.id ?? '').trim()
    if (!text) {
      translatedDialogue.push('')
      continue
    }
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
    const adapted = await translateAndAdaptTimedDialogue({
      sourceText: text,
      targetLanguage: language,
      sourceLanguage: 'en',
      targetDurationSeconds,
    })
    const translatedLine = adapted.translatedText || (await translateText(text, language))
    translatedDialogue.push(translatedLine)
    if (lineId && translatedLine) {
      dialogueByLineId[lineId] = translatedLine
    }
  }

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
  for (const src of signageSources) {
    const rawTrans = await translateText(src, language)
    if (rawTrans?.trim()) {
      signageByText[src] = preserveSignageCaseAndFormulaStyle(src, rawTrans)
    }
  }

  return {
    heading: heading ? await translateText(heading, language) : undefined,
    description: description ? await translateText(description, language) : undefined,
    action: action ? await translateText(action, language) : undefined,
    narration: narration ? await translateText(narration, language) : undefined,
    dialogue: translatedDialogue,
    ...(Object.keys(dialogueByLineId).length > 0 ? { dialogueByLineId } : {}),
    ...(Object.keys(signageByText).length > 0 ? { signageByText } : {}),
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

  for (const sceneIndex of sceneIndices) {
    const scene = scenes[sceneIndex]
    if (!scene) continue
    if (
      !options?.forceRetranslate &&
      sceneTranslationAlreadyComplete(translationsRoot[language][sceneIndex], scene)
    ) {
      continue
    }
    translationsRoot[language][sceneIndex] = await translateSceneForLanguage(scene, language)
  }
}
