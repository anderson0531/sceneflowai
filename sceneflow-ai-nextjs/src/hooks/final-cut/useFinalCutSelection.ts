'use client'

import { useCallback, useState } from 'react'
import type {
  FinalCutAssemblyPresetId,
  FinalCutSceneOverride,
  FinalCutSelection,
  ProductionLanguage,
} from '@/lib/types/finalCut'
import { applyAssemblyPreset } from '@/lib/final-cut/finalCutPresets'
import { getAvailableLanguagesForFormat } from '@/lib/final-cut/resolveSegmentMedia'
import {
  DEFAULT_FINAL_CUT_SELECTION,
  readFinalCutSelection,
} from '@/lib/final-cut/finalCutSelection'

export { readFinalCutSelection }

const DEFAULT_SELECTION = DEFAULT_FINAL_CUT_SELECTION

export function useFinalCutSelection(sceneState: Record<string, unknown>) {
  const [selection, setSelection] = useState<FinalCutSelection>(DEFAULT_SELECTION)

  const handleApplyPreset = useCallback(
    (presetId: FinalCutAssemblyPresetId, metadata: unknown, sceneIds: string[]) => {
      const baselineLanguage = selection.language
      const next = applyAssemblyPreset({
        presetId,
        sceneIds,
        metadata,
        baselineLanguage,
      })
      setSelection(next)
    },
    [selection.language]
  )

  const handleChangeSceneOverride = useCallback(
    (
      sceneId: string,
      patch: {
        streamType?: 'animatic' | 'video' | null
        language?: ProductionLanguage | null
        streamVersion?: number | null
      }
    ) => {
      setSelection((prev) => {
        const next: FinalCutSelection = {
          ...prev,
          presetId: 'custom',
          perSceneOverrides: { ...(prev.perSceneOverrides ?? {}) },
        }
        const current = { ...(next.perSceneOverrides![sceneId] ?? {}) }

        if (patch.streamType === null) delete current.streamType
        else if (patch.streamType) current.streamType = patch.streamType

        if (patch.language === null) delete current.language
        else if (patch.language) current.language = patch.language

        if (patch.streamVersion === null) delete current.streamVersion
        else if (patch.streamVersion != null) current.streamVersion = patch.streamVersion

        if (Object.keys(current).length === 0) {
          delete next.perSceneOverrides![sceneId]
        } else {
          next.perSceneOverrides![sceneId] = current
        }
        return next
      })
    },
    []
  )

  const normalizeLanguage = useCallback(
    (initial: FinalCutSelection) => {
      const langs = getAvailableLanguagesForFormat(sceneState, initial.format)
      if (langs.length > 0 && !langs.includes(initial.language)) {
        return { ...initial, language: (langs[0] || 'en') as ProductionLanguage }
      }
      return initial
    },
    [sceneState]
  )

  return {
    selection,
    setSelection,
    handleApplyPreset,
    handleChangeSceneOverride,
    normalizeLanguage,
    DEFAULT_SELECTION,
  }
}
