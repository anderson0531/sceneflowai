/**
 * Pre-Vis player — translation types and client-safe label helpers.
 */

import type { BeatOverlayType } from '@/lib/script/segmentTypes'

export interface SceneTranslation {
  heading?: string
  description?: string
  action?: string
  narration?: string
  dialogue?: string[]
  dialogueByLineId?: Record<string, string>
  signageByText?: Record<string, string>
  beatsByBeatId?: Record<
    string,
    {
      overlayText?: string
      /** True when the user manually edited this language's caption override. */
      overlayEdited?: boolean
    }
  >
}

export type PlayerLabelMap = Record<string, string>

export const PREVIS_PLAYER_LABEL_KEYS = [
  'Action',
  'Narrator',
  'Dialogue',
  'Scene',
  'of',
  'SCENE',
  'Untitled Scene',
] as const

/** Map known English role/UI labels to the active language; character names pass through. */
export function translatePlayerLabel(
  label: string | undefined,
  labelMap?: PlayerLabelMap
): string | undefined {
  if (!label || !labelMap || Object.keys(labelMap).length === 0) return label

  if (labelMap[label]) return labelMap[label]

  const numberedDialogue = label.match(/^Dialogue (\d+)$/)
  if (numberedDialogue && labelMap.Dialogue) {
    return `${labelMap.Dialogue} ${numberedDialogue[1]}`
  }

  return label
}

export function defaultBeatOverlayType(beatRole?: string): BeatOverlayType {
  if (beatRole === 'title_reveal') return 'title'
  if (beatRole === 'credit') return 'lower_third'
  return 'signage'
}

export function resolveBeatCaptionText(
  sceneTranslation: SceneTranslation | undefined,
  beatId: string | undefined,
  englishOverlayText: string | undefined
): string | undefined {
  const english = englishOverlayText?.trim()
  if (!beatId) return english || undefined

  const entry = sceneTranslation?.beatsByBeatId?.[beatId]
  const translated = entry?.overlayText?.trim()

  if (!english) {
    if (entry?.overlayEdited && translated) return translated
    return undefined
  }

  return translated || english
}

export function isBeatCaptionManuallyEdited(
  sceneTranslation: SceneTranslation | undefined,
  beatId: string
): boolean {
  return sceneTranslation?.beatsByBeatId?.[beatId]?.overlayEdited === true
}

/** Merge two single-scene translation records without dropping beatsByBeatId or script fields. */
export function mergeSceneTranslationRecord<T extends Record<string, any>>(
  base: T | undefined,
  incoming: T | undefined
): T {
  const merged = { ...(base || {}), ...(incoming || {}) } as Record<string, any>
  if (base?.beatsByBeatId || incoming?.beatsByBeatId) {
    merged.beatsByBeatId = {
      ...(base?.beatsByBeatId || {}),
      ...(incoming?.beatsByBeatId || {}),
    }
  }
  return merged as T
}

/** Merge scene-indexed translation maps for one language (`Record<sceneIdx, SceneTranslation>`). */
export function mergeLanguageTranslationMaps<T extends Record<string, any>>(
  baseLangMap: Record<string, T> | undefined,
  incomingLangMap: Record<string, T> | undefined
): Record<string, T> {
  const next: Record<string, T> = { ...(baseLangMap || {}) }
  if (!incomingLangMap || typeof incomingLangMap !== 'object') return next
  for (const [sceneKey, incomingScene] of Object.entries(incomingLangMap)) {
    if (!incomingScene || typeof incomingScene !== 'object') continue
    next[sceneKey] = mergeSceneTranslationRecord(baseLangMap?.[sceneKey], incomingScene)
  }
  return next
}

/** Merge per-language translation maps (`Record<lang, Record<sceneIdx, SceneTranslation>>`). */
export function mergeTranslationsByLanguage(
  baseTranslations: Record<string, Record<string, any>> | undefined,
  incomingTranslations: Record<string, Record<string, any>> | undefined
): Record<string, Record<string, any>> {
  const next: Record<string, Record<string, any>> = { ...(baseTranslations || {}) }
  if (!incomingTranslations || typeof incomingTranslations !== 'object') return next
  for (const [lang, incomingLangMap] of Object.entries(incomingTranslations)) {
    if (!incomingLangMap || typeof incomingLangMap !== 'object') continue
    next[lang] = mergeLanguageTranslationMaps(baseTranslations?.[lang], incomingLangMap)
  }
  return next
}
