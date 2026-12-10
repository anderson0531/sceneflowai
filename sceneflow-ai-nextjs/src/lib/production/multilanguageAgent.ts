/**
 * Multi-Language Agent ("Multilanguage Builder")
 *
 * Orchestrates post-baseline localization across one or more target languages
 * once a user has finished their baseline 4K / Pre-Vis stills or Full Motion film:
 *  - Pre-Vis / 4K Dialogue Audio (Phase 1 default): translates dialogue lines,
 *    narration, shot-aligned narration cues, beat captions, and mixer overlays,
 *    and synthesizes timed voice tracks in every selected language without
 *    overwriting already-completed lines (`missingOnly`).
 *  - Full Motion Dubbing & Language Clips: runs the same localized audio bed
 *    first, surfaces dialogue-shot localization scope, and routes cleanly into
 *    Production Streams Dubbing / Lip-Sync or Localized Clip regeneration.
 */

import type { SceneProductionData } from '@/components/vision/scene-production/types'
import { isPromoCinematicScene } from '@/lib/publish/buildPromoScene'
import { getLanguageDisplayName } from '@/lib/publish/buildLanguageAudioTrack'
import { normalizeStreamLanguage } from '@/lib/scene/languageClipVersions'
import { shouldScheduleStandaloneNarration } from '@/lib/script/narration'
import { getSceneNarrationCues } from '@/lib/script/sceneNarrationCues'
import type { ProjectStream } from '@/lib/streams/projectStreams'
import {
  finishAgentRun,
  patchAgentRun,
  setAgentRunItem,
  startAgentRun,
} from '@/store/useAgentRunStore'

export type MultilanguageAgentMode =
  | 'previs_dialogue_audio'
  | 'full_motion_dub'
  | 'full_motion_clips'

export type MultilanguagePackId =
  | 'screening_contrast'
  | 'global_essentials'
  | 'europe_latam'
  | 'apac_south_asia'

export interface MultilanguagePackPreset {
  id: MultilanguagePackId
  label: string
  description: string
  languages: string[]
}

export const MULTILANGUAGE_AGENT_PACKS: MultilanguagePackPreset[] = [
  {
    id: 'screening_contrast',
    label: 'High-Contrast Screening Pack',
    description: 'Spanish, Japanese & Arabic (LTR + CJK + RTL)',
    languages: ['es', 'ja', 'ar'],
  },
  {
    id: 'global_essentials',
    label: 'Global Core',
    description: 'Spanish, French & Japanese',
    languages: ['es', 'fr', 'ja'],
  },
  {
    id: 'europe_latam',
    label: 'Americas & Europe',
    description: 'Spanish, French, German, Portuguese & Italian',
    languages: ['es', 'fr', 'de', 'pt', 'it'],
  },
  {
    id: 'apac_south_asia',
    label: 'Asia-Pacific',
    description: 'Japanese, Korean, Mandarin & Hindi',
    languages: ['ja', 'ko', 'zh', 'hi'],
  },
]

export const QUICK_PICK_LANGUAGES: string[] = [
  'es',
  'fr',
  'ar',
  'ja',
  'de',
  'pt',
  'zh',
  'ko',
  'it',
  'hi',
]

export interface MultilanguageLanguageCoverage {
  language: string
  displayName: string
  totalScenesWithSpeech: number
  readyScenes: number
  missingScenes: number
  totalDialogueLines: number
  missingDialogueLines: number
  totalNarrationCues: number
  missingNarrationCues: number
  missingLegacyNarration: number
  hasStream: boolean
  status: 'ready' | 'partial' | 'missing'
}

export interface MultilanguageProjectReadiness {
  totalStoryScenes: number
  promoSceneCount: number
  totalDialogueLines: number
  totalNarrationCues: number
  dialogueShotsCount: number
  stillsReadyScenes: number
  clipsReadySegments: number
  totalSegments: number
  hasBaseline4KOrPreVis: boolean
  hasBaselineFullMotion: boolean
  recommendedMode: MultilanguageAgentMode
  configuredLanguages: string[]
}

export interface MultilanguageAgentOptions {
  languages: string[]
  mode: MultilanguageAgentMode
  missingOnly: boolean
  includeNarrationCues: boolean
  includeCaptionsAndLabels: boolean
  autoCreateStreams: boolean
  includePromoNarration?: boolean
  concurrencyProfile?: 'safe' | 'standard'
  sceneIndices?: number[]
}

export interface MultilanguageAgentRunResult {
  cancelled: boolean
  succeededLanguages: string[]
  skippedLanguages: string[]
  failedLanguages: Array<{ language: string; error: string }>
}

function asSceneRecord(scene: unknown): Record<string, any> | null {
  return scene && typeof scene === 'object' ? (scene as Record<string, any>) : null
}

function hasUsableAudioUrl(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0
}

function sceneHasAnyStillFrame(scene: Record<string, any>): boolean {
  if (hasUsableAudioUrl(scene.imageUrl)) return true
  const beats = Array.isArray(scene.beats) ? scene.beats : []
  if (beats.some((b: any) => hasUsableAudioUrl(b?.storyboardImageUrl))) return true
  const dialogue = Array.isArray(scene.dialogue) ? scene.dialogue : []
  return dialogue.some((d: any) => hasUsableAudioUrl(d?.storyboardImageUrl))
}

function countSceneDialogueShots(scene: Record<string, any>): number {
  const beats = Array.isArray(scene.beats) ? scene.beats : []
  if (beats.length > 0) {
    return beats.filter(
      (b: any) => b && (b.kind === 'dialogue' || (typeof b.line === 'string' && b.line.trim().length > 0 && b.kind !== 'action'))
    ).length
  }
  const dialogue = Array.isArray(scene.dialogue) ? scene.dialogue : []
  return dialogue.length
}

/**
 * Assess project-wide baseline state (4K/Pre-Vis vs Full Motion + dialogue/narration scope)
 * so the Multi-Language Agent adapts defaults and effort summaries accurately.
 */
export function assessMultilanguageProjectReadiness(input: {
  scenes: unknown[]
  sceneProductionState?: Record<string, SceneProductionData>
  streams?: ProjectStream[]
}): MultilanguageProjectReadiness {
  const scenes = Array.isArray(input.scenes) ? input.scenes : []
  let totalStoryScenes = 0
  let promoSceneCount = 0
  let totalDialogueLines = 0
  let totalNarrationCues = 0
  let dialogueShotsCount = 0
  let stillsReadyScenes = 0

  const discoveredLangs = new Set<string>(['en'])
  for (const s of input.streams || []) {
    if (s?.language) discoveredLangs.add(normalizeStreamLanguage(s.language))
  }

  for (const rawScene of scenes) {
    const scene = asSceneRecord(rawScene)
    if (!scene) continue
    if (isPromoCinematicScene(scene)) {
      promoSceneCount += 1
      continue
    }
    totalStoryScenes += 1
    if (sceneHasAnyStillFrame(scene)) stillsReadyScenes += 1

    const dialogue = Array.isArray(scene.dialogue) ? scene.dialogue : []
    totalDialogueLines += dialogue.length
    dialogueShotsCount += countSceneDialogueShots(scene)

    const cues = getSceneNarrationCues(scene)
    totalNarrationCues += cues.length

    if (scene.dialogueAudio && typeof scene.dialogueAudio === 'object' && !Array.isArray(scene.dialogueAudio)) {
      for (const code of Object.keys(scene.dialogueAudio)) {
        const arr = scene.dialogueAudio[code]
        if (Array.isArray(arr) && arr.some((item: any) => hasUsableAudioUrl(item?.audioUrl || item?.url))) {
          discoveredLangs.add(normalizeStreamLanguage(code))
        }
      }
    }
    if (scene.narrationAudio && typeof scene.narrationAudio === 'object') {
      for (const [code, entry] of Object.entries(scene.narrationAudio)) {
        if (hasUsableAudioUrl((entry as { url?: string } | undefined)?.url)) {
          discoveredLangs.add(normalizeStreamLanguage(code))
        }
      }
    }
  }

  let clipsReadySegments = 0
  let totalSegments = 0
  if (input.sceneProductionState && typeof input.sceneProductionState === 'object') {
    for (const prod of Object.values(input.sceneProductionState)) {
      const segments = Array.isArray(prod?.segments) ? prod.segments : []
      for (const seg of segments) {
        if (seg?.mixerBeatIncluded === false) continue
        totalSegments += 1
        if (
          seg?.status === 'COMPLETE' &&
          hasUsableAudioUrl(seg?.activeAssetUrl) &&
          (seg?.assetType === 'video' || !seg?.assetType)
        ) {
          clipsReadySegments += 1
        }
      }
    }
  }

  const hasBaseline4KOrPreVis = stillsReadyScenes > 0
  const hasBaselineFullMotion = clipsReadySegments > 0

  return {
    totalStoryScenes,
    promoSceneCount,
    totalDialogueLines,
    totalNarrationCues,
    dialogueShotsCount,
    stillsReadyScenes,
    clipsReadySegments,
    totalSegments,
    hasBaseline4KOrPreVis,
    hasBaselineFullMotion,
    recommendedMode: 'previs_dialogue_audio',
    configuredLanguages: Array.from(discoveredLangs),
  }
}

/**
 * Inspect per-language spoken audio coverage across story scenes.
 */
export function assessLanguageCoverage(input: {
  scenes: unknown[]
  language: string
  streams?: ProjectStream[]
  sceneIndices?: number[]
}): MultilanguageLanguageCoverage {
  const language = normalizeStreamLanguage(input.language)
  const scenes = Array.isArray(input.scenes) ? input.scenes : []
  const targetIndices =
    Array.isArray(input.sceneIndices) && input.sceneIndices.length > 0
      ? input.sceneIndices.filter((idx) => idx >= 0 && idx < scenes.length)
      : scenes.map((_, idx) => idx)

  let totalScenesWithSpeech = 0
  let readyScenes = 0
  let totalDialogueLines = 0
  let missingDialogueLines = 0
  let totalNarrationCues = 0
  let missingNarrationCues = 0
  let missingLegacyNarration = 0

  for (const idx of targetIndices) {
    const scene = asSceneRecord(scenes[idx])
    if (!scene || isPromoCinematicScene(scene)) continue

    const dialogue = Array.isArray(scene.dialogue) ? scene.dialogue : []
    const wantsLegacyNarration = shouldScheduleStandaloneNarration(scene)
    const cues = getSceneNarrationCues(scene)
    const activeCues = cues.filter((cue) => {
      const text =
        cue.byLanguage?.[language]?.text?.trim() ||
        cue.byLanguage?.en?.text?.trim() ||
        Object.values(cue.byLanguage || {}).find((entry) => entry?.text?.trim())?.text?.trim() ||
        ''
      return text.length > 0
    })

    if (dialogue.length === 0 && !wantsLegacyNarration && activeCues.length === 0) {
      continue
    }

    totalScenesWithSpeech += 1
    let sceneMissing = false

    const langDialogueAudio = Array.isArray(scene.dialogueAudio?.[language])
      ? scene.dialogueAudio[language]
      : language === 'en' && Array.isArray(scene.dialogueAudio)
        ? scene.dialogueAudio
        : []

    for (let dIdx = 0; dIdx < dialogue.length; dIdx++) {
      totalDialogueLines += 1
      const entry = langDialogueAudio[dIdx]
      const hasAudio =
        entry &&
        typeof entry === 'object' &&
        (hasUsableAudioUrl(entry.audioUrl) || hasUsableAudioUrl(entry.url))
      if (!hasAudio) {
        missingDialogueLines += 1
        sceneMissing = true
      }
    }

    if (wantsLegacyNarration) {
      const hasLegacyUrl =
        hasUsableAudioUrl(scene.narrationAudio?.[language]?.url) ||
        (language === 'en' && hasUsableAudioUrl(scene.narrationAudioUrl))
      if (!hasLegacyUrl) {
        missingLegacyNarration += 1
        sceneMissing = true
      }
    }

    for (const cue of activeCues) {
      totalNarrationCues += 1
      if (!hasUsableAudioUrl(cue.byLanguage?.[language]?.audioUrl)) {
        missingNarrationCues += 1
        sceneMissing = true
      }
    }

    if (!sceneMissing) {
      readyScenes += 1
    }
  }

  const hasStream = Boolean(
    input.streams?.some((s) => normalizeStreamLanguage(s.language) === language)
  )

  const totalUnits = totalDialogueLines + totalNarrationCues + (missingLegacyNarration > 0 ? 1 : 0)
  const missingUnits = missingDialogueLines + missingNarrationCues + missingLegacyNarration

  const status: MultilanguageLanguageCoverage['status'] =
    totalScenesWithSpeech === 0
      ? hasStream
        ? 'ready'
        : 'missing'
      : missingUnits === 0
        ? 'ready'
        : missingUnits < totalUnits || readyScenes > 0
          ? 'partial'
          : 'missing'

  return {
    language,
    displayName: getLanguageDisplayName(language),
    totalScenesWithSpeech,
    readyScenes,
    missingScenes: Math.max(0, totalScenesWithSpeech - readyScenes),
    totalDialogueLines,
    missingDialogueLines,
    totalNarrationCues,
    missingNarrationCues,
    missingLegacyNarration,
    hasStream,
    status,
  }
}

export function normalizeMultilanguageBatchList(languages: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of languages) {
    if (typeof raw !== 'string' || !raw.trim()) continue
    const norm = normalizeStreamLanguage(raw)
    if (!norm || seen.has(norm)) continue
    seen.add(norm)
    result.push(norm)
  }
  return result
}

export const MULTILANG_AGENT_RUN_ID_PREFIX = 'multilang-agent'

export interface RunMultilanguageAgentCallbacks {
  getLatestScenes: () => unknown[]
  getLatestStreams: () => ProjectStream[]
  ensureDraftStreams?: (languages: string[]) => Promise<void>
  executeLanguageAudioPass: (params: {
    language: string
    regenerate: boolean
    sceneIndices?: number[]
    concurrencyProfile: 'safe' | 'standard'
    signal: AbortSignal
    onSceneProgress?: (completed: number, total: number) => void
  }) => Promise<void>
  postProcessLanguage?: (params: {
    language: string
    includeCaptionsAndLabels: boolean
    includePromoNarration: boolean
  }) => Promise<void>
  onOpenStreams?: () => void
  onOpenScreeningRoom?: () => void
}

/**
 * Execute a non-blocking, walk-away Multi-Language Agent batch across multiple
 * selected languages with live AgentRunStore dock tracking and missing-only skipping.
 */
export async function runMultilanguageAgent(input: {
  projectId: string
  options: MultilanguageAgentOptions
  callbacks: RunMultilanguageAgentCallbacks
}): Promise<MultilanguageAgentRunResult> {
  const { projectId, options, callbacks } = input
  const languages = normalizeMultilanguageBatchList(options.languages)
  if (languages.length === 0) {
    return {
      cancelled: false,
      succeededLanguages: [],
      skippedLanguages: [],
      failedLanguages: [],
    }
  }

  const runId = `${MULTILANG_AGENT_RUN_ID_PREFIX}-${projectId}`
  const abortController = new AbortController()
  let cancelled = false

  const modeLabel =
    options.mode === 'full_motion_dub'
      ? 'Dialogue Audio + Dub Prep'
      : options.mode === 'full_motion_clips'
        ? 'Dialogue Audio + Clip Prep'
        : '4K / Pre-Vis Dialogue Audio'

  startAgentRun({
    id: runId,
    title: 'Multi-Language Agent',
    subtitle: `${modeLabel} · ${languages.length} language${languages.length === 1 ? '' : 's'} queued`,
    meta: `${languages.map((l) => l.toUpperCase()).join(' · ')}`,
    keepTabOpen: true,
    items: languages.map((lang) => ({
      key: lang,
      label: `${getLanguageDisplayName(lang)} (${lang.toUpperCase()})`,
      status: 'pending' as const,
    })),
    onCancel: () => {
      cancelled = true
      abortController.abort()
      patchAgentRun(runId, {
        subtitle: 'Stopping after active request…',
      })
    },
    cancelLabel: 'Stop',
  })

  const succeededLanguages: string[] = []
  const skippedLanguages: string[] = []
  const failedLanguages: Array<{ language: string; error: string }> = []

  try {
    if (options.autoCreateStreams && callbacks.ensureDraftStreams) {
      await callbacks.ensureDraftStreams(languages)
    }

    for (let i = 0; i < languages.length; i++) {
      if (abortController.signal.aborted || cancelled) break
      const lang = languages[i]!
      const displayName = getLanguageDisplayName(lang)

      patchAgentRun(runId, {
        subtitle: `${displayName} (${i + 1}/${languages.length}) — Translating & building speech tracks…`,
      })
      setAgentRunItem(runId, lang, {
        label: `${displayName} (${lang.toUpperCase()}) · Running`,
        status: 'running',
      })

      const latestScenes = callbacks.getLatestScenes()
      const coverage = assessLanguageCoverage({
        scenes: latestScenes,
        language: lang,
        streams: callbacks.getLatestStreams(),
        sceneIndices: options.sceneIndices,
      })

      const nothingMissing =
        options.missingOnly &&
        coverage.missingDialogueLines === 0 &&
        coverage.missingLegacyNarration === 0 &&
        (!options.includeNarrationCues || coverage.missingNarrationCues === 0) &&
        coverage.totalScenesWithSpeech > 0

      try {
        if (nothingMissing) {
          skippedLanguages.push(lang)
          if (callbacks.postProcessLanguage && (options.includeCaptionsAndLabels || options.includePromoNarration)) {
            await callbacks.postProcessLanguage({
              language: lang,
              includeCaptionsAndLabels: options.includeCaptionsAndLabels,
              includePromoNarration: Boolean(options.includePromoNarration),
            })
          }
          setAgentRunItem(runId, lang, {
            label: `${displayName} (${lang.toUpperCase()}) · Already complete`,
            status: 'done',
          })
          continue
        }

        await callbacks.executeLanguageAudioPass({
          language: lang,
          regenerate: !options.missingOnly,
          sceneIndices: options.sceneIndices,
          concurrencyProfile: options.concurrencyProfile || 'safe',
          signal: abortController.signal,
          onSceneProgress: (completed, total) => {
            if (abortController.signal.aborted) return
            const pctWithinLang = total > 0 ? Math.round((completed / total) * 100) : 0
            const overallPct = Math.round(((i + completed / Math.max(1, total)) / languages.length) * 100)
            setAgentRunItem(runId, lang, {
              label: `${displayName} (${lang.toUpperCase()}) · Scene ${completed}/${total}`,
              status: 'running',
            })
            patchAgentRun(runId, {
              progressPct: Math.max(5, Math.min(99, overallPct)),
              subtitle: `${displayName} (${i + 1}/${languages.length}) · ${pctWithinLang}% scenes done`,
            })
          },
        })

        if (abortController.signal.aborted || cancelled) {
          setAgentRunItem(runId, lang, {
            label: `${displayName} (${lang.toUpperCase()}) · Stopped`,
            status: 'error',
            error: 'Stopped by user',
          })
          break
        }

        if (callbacks.postProcessLanguage) {
          setAgentRunItem(runId, lang, {
            label: `${displayName} (${lang.toUpperCase()}) · Syncing captions & streams`,
            status: 'running',
          })
          await callbacks.postProcessLanguage({
            language: lang,
            includeCaptionsAndLabels: options.includeCaptionsAndLabels,
            includePromoNarration: Boolean(options.includePromoNarration),
          })
        }

        succeededLanguages.push(lang)
        setAgentRunItem(runId, lang, {
          label: `${displayName} (${lang.toUpperCase()}) · Audio & translations ready`,
          status: 'done',
        })
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Language audio failed'
        if (abortController.signal.aborted || cancelled) {
          setAgentRunItem(runId, lang, {
            label: `${displayName} (${lang.toUpperCase()}) · Stopped`,
            status: 'error',
            error: 'Stopped by user',
          })
          break
        }
        failedLanguages.push({ language: lang, error: message })
        setAgentRunItem(runId, lang, {
          label: `${displayName} (${lang.toUpperCase()}) · Failed`,
          status: 'error',
          error: message,
        })
      }
    }
  } finally {
    const doneCount = succeededLanguages.length + skippedLanguages.length
    const hasErrors = failedLanguages.length > 0 || cancelled
    const nextAction =
      options.mode === 'previs_dialogue_audio'
        ? callbacks.onOpenStreams || callbacks.onOpenScreeningRoom
        : callbacks.onOpenStreams
    const nextActionLabel =
      options.mode === 'full_motion_dub'
        ? 'Open Streams to Dub MP4'
        : options.mode === 'full_motion_clips'
          ? 'Open Streams & Clips'
          : 'Open Production Streams'

    finishAgentRun(runId, {
      tone: hasErrors ? (doneCount > 0 ? 'warning' : 'error') : 'success',
      subtitle: cancelled
        ? `Stopped — ${doneCount}/${languages.length} languages completed`
        : failedLanguages.length > 0
          ? `${doneCount}/${languages.length} ready · ${failedLanguages.length} failed`
          : `${doneCount}/${languages.length} language stream${doneCount === 1 ? '' : 's'} ready`,
      onAction: doneCount > 0 ? nextAction : undefined,
      actionLabel: doneCount > 0 && nextAction ? nextActionLabel : undefined,
    })
  }

  return {
    cancelled,
    succeededLanguages,
    skippedLanguages,
    failedLanguages,
  }
}
