/**
 * Pure (no DB writes) helper that produces all audio assets for a single
 * scene: narration, dialogue, music, and SFX.
 *
 * Internal calls pass `skipDbUpdate: true` to the per-scene audio route so
 * this helper can be driven from any caller (the per-scene route or the
 * Storyboard Express orchestrator) without racing on `project.update`.
 */

import { optimizeTextForTTS } from '../../lib/tts/textOptimizer'
import { resolveDialogueTtsVoice, isNarratorDialogueSpeaker } from '../../lib/character/dialogueTtsVoice'
import { getEdgeVoiceConfigForResolution } from '../../lib/tts/edgeTtsVoices'
import { resolveVeoSfxDuration } from '../../lib/sfx/veoSfxDuration'
import { getBatchNarrationTtsText, sceneHasNarratorInDialogue } from '../../lib/script/narration'
import { processWithConcurrency } from '../utils/concurrent-processor'
import {
  extractRetryAfterMs,
  parseRetryAfterHeaderMs,
  type ConcurrencyStepDownControl,
} from '../utils/adaptive-concurrency'
import { isRetryableError } from '../utils/retry'
import { beatRequiresDistinctSfx } from '../audio/shotSfxTag'
import { getSceneBeats } from '../script/beatMigration'
import {
  estimateProductionMusicCueDuration,
  parsePersistedMusicCues,
} from '../script/sceneMusicCues'
import type { FilmScoreBible } from '../audio/scoreBible'
import { getExpressAudioConcurrency, type ExpressTrafficCop } from './expressTrafficCop'
import { resolveLineVoiceDirection } from '../../lib/tts/dialogueDirectorNotes'
import { audioSourceFingerprintForSpoken } from '../audio/beatAudioStale'
import { hasDialogueAudioForLine } from '@/components/vision/scene-production/audioTrackBuilder'
import type { SceneAudioAsset, SceneAudioCounts, SceneAudioFailure, SceneAudioResult } from './types'

function isRateLimitFailure(error: unknown, status?: number): boolean {
  if (status === 429) return true
  return isRetryableError(error, status)
}

export interface GenerateSceneAudioParams {
  projectId: string
  sceneIndex: number
  scene: any
  characters: any[]
  narrationVoice: any
  /** Locale of dialog/narration ('en' by default). */
  language?: string
  /** Optional Master/source language for translation (defaults to project Master / 'en'). */
  sourceLanguage?: string
  /**
   * Optional line IDs to skip during TTS synthesis (e.g. shots scheduled for
   * `'regenerate'` in a hybrid multilanguage run whose native video carries the speech).
   */
  skipLineIds?: Set<string> | string[]
  /** Optional dialogue indices to skip during TTS synthesis. */
  skipDialogueIndices?: Set<number> | number[]
  /** Pre-translated narration/dialogue map keyed by sceneIndex. */
  storedTranslations?: Record<
    number,
    { narration?: string; dialogue?: string[]; dialogueByLineId?: Record<string, string> }
  >
  includeMusic?: boolean
  includeSFX?: boolean
  /** Existing SFX URLs (by index) to preserve when regenerating. */
  existingSfxAudio?: string[]
  /** Base URL for internal fetches (e.g. `http://localhost:3000`). */
  baseUrl: string
  /** Forward the inbound auth cookie so internal SFX charges find the user. */
  authCookie?: string
  /** Scene Express: overlap narration + dialogue generation. */
  parallelMode?: boolean
  /** When set, each TTS request acquires an audio lane slot. */
  trafficCop?: ExpressTrafficCop
  /** When true, keep existing non-empty narration/dialogue audio URLs for the target language instead of regenerating them. */
  skipExisting?: boolean
  /** Optional project-level Film Score Bible anchoring sonic palette & leitmotifs. */
  scoreBible?: FilmScoreBible | null
  /** Abort remaining audio requests when the parent run is cancelled. */
  signal?: AbortSignal
}

function findParentSegmentDurationSeconds(
  scene: any,
  sfxIdx: number,
  sfxId?: string
): number | undefined {
  const segments = Array.isArray(scene?.segments) ? scene.segments : null
  if (!segments) return undefined
  for (const seg of segments) {
    if (!seg || !Array.isArray(seg.sfx)) continue
    const match = seg.sfx.find((s: any) => {
      if (sfxId && s?.sfxId === sfxId) return true
      if (typeof s?.legacyIndex === 'number' && s.legacyIndex === sfxIdx) return true
      return false
    })
    if (match) {
      const start = typeof seg.startTime === 'number' ? seg.startTime : 0
      const end = typeof seg.endTime === 'number' ? seg.endTime : 0
      const dur = end - start
      return dur > 0 ? dur : undefined
    }
  }
  return undefined
}

/**
 * Generate the scene's music track and report how long it actually is.
 *
 * The measured file length has to travel back with the URL: playback wraps
 * scene time into the file length and loops when the file is shorter, so a
 * scene-length Lyria 3 Pro track whose length was never recorded still
 * restarts at the 30s default.
 */
async function generateMusicForScene(
  scene: any,
  projectId: string,
  sceneIdx: number,
  baseUrl: string,
  authCookie?: string
): Promise<{ url: string; fileDuration?: number; requestedDuration: number } | null> {
  try {
    const description =
      typeof scene.music === 'string' ? scene.music : scene.music?.description
    if (!description) return null

    const { generateMusicTrackServer } = await import('@/lib/audio/musicClient')
    const { resolveMusicRequestDuration } = await import('@/lib/audio/lyriaClient')
    const sceneDuration = resolveMusicRequestDuration(scene)

    const result = await generateMusicTrackServer(
      baseUrl,
      {
        text: description,
        duration: sceneDuration,
        saveToBlob: true,
        projectId,
        sceneId: `scene-${sceneIdx}`,
      },
      authCookie
    )
    if (!result?.url) return null

    return {
      url: result.url,
      ...(typeof result.duration === 'number' && result.duration > 0
        ? { fileDuration: result.duration }
        : {}),
      requestedDuration: result.requestedDuration ?? sceneDuration,
    }
  } catch (error: any) {
    console.error(
      `[generateSceneAudio] Music generation failed for scene ${sceneIdx + 1}:`,
      error?.message || String(error)
    )
    return null
  }
}

async function generateSfxForCue(
  scene: any,
  projectId: string,
  sceneIdx: number,
  sfxIdx: number,
  baseUrl: string,
  authCookie?: string,
  signal?: AbortSignal
): Promise<string | null> {
  try {
    if (signal?.aborted) return null
    const cue = Array.isArray(scene?.sfx) ? scene.sfx[sfxIdx] : null
    const description: string =
      typeof cue === 'string'
        ? cue
        : (cue?.description || cue?.label || cue?.tag || '').toString()
    if (!description.trim()) return null

    const sfxId: string | undefined =
      typeof cue === 'object' && cue && typeof cue.sfxId === 'string'
        ? cue.sfxId
        : undefined
    const segmentDurationSeconds = findParentSegmentDurationSeconds(
      scene,
      sfxIdx,
      sfxId
    )
    const durationSeconds = resolveVeoSfxDuration({
      segmentDurationSeconds,
      override: 'auto',
    })

    const response = await fetch(`${baseUrl}/api/tts/elevenlabs/sound-effects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authCookie ? { Cookie: authCookie } : {}),
      },
      body: JSON.stringify({
        projectId,
        sfxId,
        sfxIndex: sfxIdx,
        text: description,
        durationSeconds,
        promptMode: 'actionBeat',
      }),
      ...(signal ? { signal } : {}),
    })

    if (!response.ok) return null
    const data = await response.json()
    return data?.url ?? null
  } catch (error: any) {
    console.error(
      `[generateSceneAudio] SFX generation error for scene ${sceneIdx + 1} cue ${sfxIdx + 1}:`,
      error?.message || String(error)
    )
    return null
  }
}

/**
 * Generate every audio asset attached to a single scene.
 *
 * Returns a flat list of `SceneAudioAsset` objects + counts; the caller is
 * responsible for merging them back into the scene shape (see
 * `applyAudioAssetsToScene`).
 */
export async function generateSceneAudio(
  params: GenerateSceneAudioParams
): Promise<SceneAudioResult> {
  const {
    projectId,
    sceneIndex,
    scene,
    characters,
    narrationVoice,
    language = 'en',
    storedTranslations = {},
    includeMusic = false,
    includeSFX = false,
    baseUrl,
    authCookie,
    parallelMode = false,
    trafficCop,
    skipExisting = false,
    signal,
  } = params

  const assets: SceneAudioAsset[] = []
  const failures: SceneAudioFailure[] = []
  const counts: SceneAudioCounts = {
    narration: 0,
    dialogue: 0,
    music: 0,
    sfx: 0,
  }

  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(authCookie ? { Cookie: authCookie } : {}),
  }

  // 1. Narration (legacy `scene.narration` path)
  // In the integrated narrator-as-character model the narrator's lines live
  // inside `scene.dialogue` with `kind: 'narration'` and the dialogue path
  // below handles them. To avoid generating two parallel narration audio
  // streams (one keyed under `scene.narrationAudio[lang]` and one under
  // `scene.dialogueAudio[lang][i]`) we skip this legacy path whenever the
  // dialogue array already contains narrator lines.
  const hasNarratorInDialogue = sceneHasNarratorInDialogue(scene)

  const runLegacyNarration = async () => {
  if (signal?.aborted) return
  const existingNarrationUrl =
    typeof scene?.narrationAudio?.[language]?.url === 'string'
      ? scene.narrationAudio[language].url.trim()
      : language === 'en' && typeof scene?.narrationAudioUrl === 'string'
        ? scene.narrationAudioUrl.trim()
        : ''
  if (skipExisting && existingNarrationUrl) return
  if (narrationVoice && !hasNarratorInDialogue) {
    const sceneTranslation = storedTranslations?.[sceneIndex]
    const storedNarration = sceneTranslation?.narration
    const narrationText = getBatchNarrationTtsText(scene, storedNarration)
    if (narrationText) {
      const optimized = optimizeTextForTTS(narrationText)

      try {
        const fetchNarration = () =>
          fetch(`${baseUrl}/api/vision/generate-scene-audio`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              projectId,
              sceneIndex,
              audioType: 'narration',
              text: optimized.text,
              voiceConfig: narrationVoice,
              language,
              skipTranslation: !!storedNarration?.trim(),
              skipDbUpdate: true,
            }),
            ...(signal ? { signal } : {}),
          })

        const res = trafficCop
          ? await trafficCop.runInLane('audio', fetchNarration, signal)
          : await fetchNarration()
        const data = await res.json().catch(() => null as any)
        if (data?.success && data.audioUrl) {
          assets.push({
            audioType: 'narration',
            audioUrl: data.audioUrl,
            durationSeconds: data.duration ?? null,
            voiceId: narrationVoice?.voiceId ?? null,
            voiceProvider: narrationVoice?.provider ?? null,
          })
          counts.narration += 1
        } else if (!res.ok) {
          const error = data?.error || `HTTP ${res.status}`
          const rateLimited = isRateLimitFailure(error, res.status)
          if (rateLimited) {
            trafficCop?.reportRateLimit('audio')
          }
          failures.push({
            audioType: 'narration',
            error,
            rateLimited,
          })
        }
      } catch (error: any) {
        const errorMsg = error?.message || String(error)
        failures.push({
          audioType: 'narration',
          error: errorMsg,
          rateLimited: isRateLimitFailure(error),
        })
        console.error(
          `[generateSceneAudio] Narration failed for scene ${sceneIndex + 1}:`,
          errorMsg
        )
      }
    }
  }
  }

  const runDialogueAudio = async () => {
  if (signal?.aborted) return
  // 2. Dialogue (per-line). Narrator lines (kind === 'narration' or
  //    characterId === 'narrator' or character === 'NARRATOR') live in the
  //    same `scene.dialogue` array under the integrated narrator-as-character
  //    model. They will not match any entry in `visionPhase.characters`
  //    (which only holds story characters), so we fall back to
  //    `narrationVoice` for those lines instead of skipping them — otherwise
  //    narrator audio in non-English languages never gets generated and the
  //    player falls back to English narration.
  if (Array.isArray(scene?.dialogue) && scene.dialogue.length > 0) {
    const dialogueLines: any[] = scene.dialogue
    const skipLineIdSet = params.skipLineIds
      ? params.skipLineIds instanceof Set
        ? params.skipLineIds
        : new Set(params.skipLineIds)
      : null
    const skipDialogueIndexSet = params.skipDialogueIndices
      ? params.skipDialogueIndices instanceof Set
        ? params.skipDialogueIndices
        : new Set(params.skipDialogueIndices)
      : null
    const dialogueTasks = dialogueLines.map((dialogueLine, dialogueIndex) => ({
      id: dialogueIndex,
      execute: async (control: ConcurrencyStepDownControl) => {
        if (signal?.aborted) return null
        if (
          (skipLineIdSet && dialogueLine?.lineId && skipLineIdSet.has(String(dialogueLine.lineId))) ||
          (skipDialogueIndexSet && skipDialogueIndexSet.has(dialogueIndex))
        ) {
          return null
        }
        if (
          skipExisting &&
          hasDialogueAudioForLine(scene, {
            language,
            lineId: dialogueLine?.lineId,
            dialogueIndex,
            character: dialogueLine?.character,
          })
        ) {
          return null
        }
        const lineKind: 'narration' | 'dialogue' =
          dialogueLine?.kind === 'narration' ? 'narration' : 'dialogue'
        const resolved = resolveDialogueTtsVoice({
          characters,
          characterId: dialogueLine?.characterId,
          characterName: dialogueLine?.character,
          kind: lineKind,
          narrationVoice,
          logContext: `generateSceneAudio scene ${sceneIndex + 1} line ${dialogueIndex}`,
        })

        const character = resolved.character
        const resolvedVoice = resolved.voiceConfig
        const resolvedName = resolved.resolvedName
        const resolvedCharacterId = resolved.resolvedCharacterId

        if (!resolvedVoice) {
          if (
            isNarratorDialogueSpeaker({
              kind: lineKind,
              characterId: dialogueLine?.characterId,
              characterName: dialogueLine?.character,
            })
          ) {
            console.warn(
              `[generateSceneAudio] Narrator line skipped for scene ${
                sceneIndex + 1
              } line ${dialogueIndex}: no narrationVoice configured`
            )
          }
          return null
        }

        const sceneTranslation = storedTranslations?.[sceneIndex]
        const storedDialogueLine =
          (dialogueLine?.lineId && sceneTranslation?.dialogueByLineId?.[dialogueLine.lineId]) ||
          sceneTranslation?.dialogue?.[dialogueIndex]
        const dialogueText = storedDialogueLine || dialogueLine.line
        const voiceDirection = resolveLineVoiceDirection(dialogueLine, scene)

        const edgeVoiceConfig = character
          ? getEdgeVoiceConfigForResolution(character, language || 'en')
          : undefined
        const characterGender =
          character?.gender ??
          (character as { attributes?: { gender?: string } } | undefined)?.attributes?.gender

        try {
          const fetchDialogue = () =>
            fetch(`${baseUrl}/api/vision/generate-scene-audio`, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                projectId,
                sceneIndex,
                audioType: 'dialogue',
                text: dialogueText,
                voiceConfig: resolvedVoice,
                characterName: resolvedName,
                characterId: resolvedCharacterId,
                dialogueIndex,
                lineId: dialogueLine.lineId,
                lineKind,
                language,
                ...(params.sourceLanguage ? { sourceLanguage: params.sourceLanguage } : {}),
                edgeVoiceConfig,
                characterGender,
                skipTranslation: !!storedDialogueLine,
                skipDbUpdate: true,
                voiceDirection,
              }),
              ...(signal ? { signal } : {}),
            })

          const res = trafficCop
            ? await trafficCop.runInLane('audio', fetchDialogue, signal)
            : await fetchDialogue()
          const data = await res.json().catch(() => null as any)
          if (data?.success && data.audioUrl) {
            return {
              dialogueIndex,
              lineId: dialogueLine.lineId,
              character: resolvedName,
              kind: lineKind,
              characterId: resolvedCharacterId,
              audioUrl: data.audioUrl,
              durationSeconds: data.duration ?? null,
              voiceId: resolvedVoice.voiceId ?? null,
              voiceProvider: resolvedVoice.provider ?? null,
            }
          }

          const error = data?.error || `HTTP ${res.status}`
          const rateLimited = isRateLimitFailure(error, res.status)
          if (rateLimited) {
            trafficCop?.reportRateLimit('audio')
            control.reportRateLimit({
              retryAfterMs: parseRetryAfterHeaderMs(res.headers?.get?.('retry-after')),
            })
          }
          failures.push({
            audioType: 'dialogue',
            dialogueIndex,
            error,
            rateLimited,
          })
        } catch (error: any) {
          const errorMsg = error?.message || String(error)
          const rateLimited = isRateLimitFailure(error)
          if (rateLimited) {
            control.reportRateLimit({ retryAfterMs: extractRetryAfterMs(error) })
          }
          failures.push({
            audioType: 'dialogue',
            dialogueIndex,
            error: errorMsg,
            rateLimited,
          })
          console.error(
            `[generateSceneAudio] Dialogue failed for scene ${sceneIndex + 1} line ${dialogueIndex}:`,
            errorMsg
          )
        }
        return null
      },
    }))

    const dialogueResults = await processWithConcurrency(
      dialogueTasks,
      getExpressAudioConcurrency(),
      undefined,
      false
    )
    for (const r of dialogueResults) {
      if (r.status !== 'fulfilled' || !r.value) continue
      const dialogueResult = r.value
      assets.push({
        audioType: 'dialogue',
        dialogueIndex: dialogueResult.dialogueIndex,
        lineId: dialogueResult.lineId,
        kind: dialogueResult.kind,
        characterId: dialogueResult.characterId,
        character: dialogueResult.character,
        audioUrl: dialogueResult.audioUrl,
        durationSeconds: dialogueResult.durationSeconds,
        voiceId: dialogueResult.voiceId,
        voiceProvider: dialogueResult.voiceProvider,
      })
      // Count narrator-as-dialogue lines as narration so the SSE counts
      // accurately reflect how many narration lines were generated, while
      // still storing them in the dialogueAudio array.
      if (dialogueResult.kind === 'narration') counts.narration += 1
      else counts.dialogue += 1
    }
  }
  }

  // 3. Music (prefers spotted sceneMusicCues when present; falls back to legacy single scene.music)
  const runMusic = async () => {
    if (signal?.aborted || !includeMusic) return

    const beats = getSceneBeats(scene)
    const persistedCues = parsePersistedMusicCues(scene?.sceneMusicCues, beats)
    const unscoredCues = persistedCues.filter((cue) => !cue.url?.trim())

    if (persistedCues.length > 0) {
      if (unscoredCues.length === 0) return
      const { generateMusicTrackServer } = await import('@/lib/audio/musicClient')
      const segments = Array.isArray(scene?.segments) ? scene.segments : undefined
      for (const cue of unscoredCues) {
        if (signal?.aborted) return
        const { totalSeconds, beatDurationsSec } = estimateProductionMusicCueDuration(
          cue,
          beats,
          segments,
          scene
        )
        const result = await generateMusicTrackServer(
          baseUrl,
          {
            text: cue.description,
            duration: totalSeconds,
            saveToBlob: true,
            projectId,
            sceneId: `scene-${sceneIndex}`,
            cueId: cue.cueId,
            engine: cue.engine,
            phases: cue.phases,
            scoreBible: params.scoreBible ?? null,
            intent: cue.intent,
            motif: cue.motif,
            entry: cue.entry,
            exit: cue.exit,
            beatDurationsSec,
          },
          authCookie
        )
        if (result?.url) {
          assets.push({
            audioType: 'music',
            cueId: cue.cueId,
            audioUrl: result.url,
            durationSeconds: result.duration ?? null,
            requestedDurationSeconds: result.requestedDuration ?? totalSeconds,
          })
          counts.music += 1
        }
      }
      return
    }

    if (scene?.music && !scene.musicAudio) {
      const music = await generateMusicForScene(scene, projectId, sceneIndex, baseUrl, authCookie)
      if (music) {
        assets.push({
          audioType: 'music',
          audioUrl: music.url,
          durationSeconds: music.fileDuration ?? null,
          requestedDurationSeconds: music.requestedDuration,
        })
        counts.music += 1
      }
    }
  }

  // 4. SFX (per-cue)
  const runSfx = async () => {
    if (signal?.aborted) return
    if (includeSFX && Array.isArray(scene?.sfx) && scene.sfx.length > 0) {
      const existing = Array.isArray(params.existingSfxAudio)
        ? params.existingSfxAudio
        : Array.isArray(scene.sfxAudio)
        ? (scene.sfxAudio as string[])
        : []
      const beats = getSceneBeats(scene)
      const sfxTasks: Array<{ id: number; execute: () => Promise<void> }> = []
      for (let sfxIdx = 0; sfxIdx < scene.sfx.length; sfxIdx++) {
        if (existing[sfxIdx]) continue
        const cue = scene.sfx[sfxIdx] as { sourceBeatId?: string } | undefined
        const sourceBeatId = typeof cue === 'object' && cue ? cue.sourceBeatId : undefined
        const sourceBeat = sourceBeatId
          ? beats.find((beat) => beat.beatId === sourceBeatId)
          : undefined
        if (!sourceBeat || !beatRequiresDistinctSfx(sourceBeat)) continue
        const targetIdx = sfxIdx
        sfxTasks.push({
          id: targetIdx,
          execute: async () => {
            if (signal?.aborted) return
            const sfxUrl = await generateSfxForCue(
              scene,
              projectId,
              sceneIndex,
              targetIdx,
              baseUrl,
              authCookie,
              signal
            )
            if (sfxUrl) {
              assets.push({
                audioType: 'sfx',
                sfxIndex: targetIdx,
                audioUrl: sfxUrl,
              })
              counts.sfx += 1
            }
          },
        })
      }
      if (sfxTasks.length > 0) {
        await processWithConcurrency(sfxTasks, 4, undefined, false)
      }
    }
  }

  if (parallelMode) {
    await Promise.all([runLegacyNarration(), runDialogueAudio(), runMusic(), runSfx()])
  } else {
    await runLegacyNarration()
    await runDialogueAudio()
    await runMusic()
    await runSfx()
  }

  return { assets, counts, failures: failures.length > 0 ? failures : undefined }
}

/**
 * Mutates a scene object in-place, applying the audio assets returned by
 * `generateSceneAudio` so the resulting scene has populated
 * narrationAudio / dialogueAudio / musicAudio / sfxAudio fields ready to be
 * persisted to the project metadata.
 */
export function applyAudioAssetsToScene(
  scene: any,
  language: string,
  result: SceneAudioResult
): void {
  if (!scene || !result?.assets) return

  for (const asset of result.assets) {
    if (asset.audioType === 'narration') {
      scene.narrationAudio = scene.narrationAudio || {}
      scene.narrationAudio[language] = {
        url: asset.audioUrl,
        duration: asset.durationSeconds || 0,
        generatedAt: new Date().toISOString(),
        voiceId: asset.voiceId,
        sourceFingerprint: audioSourceFingerprintForSpoken({
          kind: 'narration',
          line: getBatchNarrationTtsText(scene, undefined) || scene.narration,
          voiceDirection: resolveLineVoiceDirection(
            Array.isArray(scene.dialogue)
              ? scene.dialogue.find((d: { kind?: string }) => d?.kind === 'narration')
              : undefined,
            scene
          ),
        }),
        audioStale: false,
      }
    } else if (asset.audioType === 'dialogue') {
      scene.dialogueAudio = scene.dialogueAudio || {}
      scene.dialogueAudio[language] = scene.dialogueAudio[language] || []
      const arr: any[] = scene.dialogueAudio[language]
      const idx = asset.dialogueIndex ?? 0
      while (arr.length <= idx) arr.push(null)
      arr[idx] = {
        audioUrl: asset.audioUrl,
        duration: asset.durationSeconds || 0,
        character: asset.character || null,
        generatedAt: new Date().toISOString(),
        voiceId: asset.voiceId,
        lineId: asset.lineId,
        // Persist `kind` and `characterId` so players can render narrator
        // lines distinctly without having to re-derive them from the script.
        ...(asset.kind ? { kind: asset.kind } : {}),
        ...(asset.characterId ? { characterId: asset.characterId } : {}),
        dialogueIndex: idx,
        sourceFingerprint: audioSourceFingerprintForSpoken({
          kind: asset.kind === 'narration' ? 'narration' : 'dialogue',
          character: asset.character,
          line: Array.isArray(scene.dialogue) ? scene.dialogue[idx]?.line : undefined,
          voiceDirection: Array.isArray(scene.dialogue)
            ? resolveLineVoiceDirection(scene.dialogue[idx], scene)
            : undefined,
        }),
        audioStale: false,
      }
    } else if (asset.audioType === 'music') {
      if (asset.cueId && Array.isArray(scene.sceneMusicCues)) {
        scene.sceneMusicCues = scene.sceneMusicCues.map((cue: any) => {
          if (!cue || cue.cueId !== asset.cueId) return cue
          return {
            ...cue,
            url: asset.audioUrl,
            ...(typeof asset.durationSeconds === 'number' && asset.durationSeconds > 0
              ? { fileDuration: asset.durationSeconds }
              : {}),
            ...(typeof asset.requestedDurationSeconds === 'number' &&
            asset.requestedDurationSeconds > 0
              ? { duration: asset.requestedDurationSeconds }
              : {}),
            updatedAt: new Date().toISOString(),
          }
        })
      } else {
        scene.musicAudio = asset.audioUrl
        // Without the measured length, `resolveSceneMusicFileDuration` assumes
        // 30s and the mixer loops a scene-length track at 30 seconds. Matches
        // what `persistSceneAudioAtomic` writes on the single-scene path.
        if (typeof asset.durationSeconds === 'number' && asset.durationSeconds > 0) {
          scene.musicFileDuration = asset.durationSeconds
        }
        if (
          typeof asset.requestedDurationSeconds === 'number' &&
          asset.requestedDurationSeconds > 0
        ) {
          scene.musicDuration = asset.requestedDurationSeconds
        }
      }
    } else if (asset.audioType === 'sfx') {
      const existing = Array.isArray(scene.sfxAudio) ? [...scene.sfxAudio] : []
      const idx = asset.sfxIndex ?? 0
      while (existing.length <= idx) existing.push(null as any)
      existing[idx] = asset.audioUrl
      scene.sfxAudio = existing
      if (
        Array.isArray(scene.sfx) &&
        typeof scene.sfx[idx] === 'object' &&
        scene.sfx[idx]
      ) {
        scene.sfx[idx].audioUrl = asset.audioUrl
      }
    }
  }
}
