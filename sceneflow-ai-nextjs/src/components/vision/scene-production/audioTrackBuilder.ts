/**
 * Audio Track Builder V2
 * 
 * Single source of truth for deriving audio tracks from scene data.
 * Supports multi-language audio and provides proper null handling to avoid stale URLs.
 * 
 * @see /SCENEFLOW_AI_DESIGN_DOCUMENT.md for architecture decisions
 */

import {
  SegmentDynamicsMode,
  SegmentDynamicsResult,
  LMLVisualEffect,
  LMLConfig,
  SceneLMLAnalysis,
  AudioTrackClipV2,
  AudioTracksDataV2,
  MultiLanguageAudioTracks,
  TimelineAudioState,
  AudioClipSource,
} from './types'
import { DEFAULT_LML_CONFIG } from './defaults'
import { resolveStandaloneNarrationUrl } from '@/lib/script/narration'
import { generateAliases, toCanonicalName } from '@/lib/character/canonical'
import { NARRATOR_CHARACTER, NARRATOR_CHARACTER_ID } from '@/lib/script/segmentTypes'
import {
  buildProductionMusicCueClips,
  type MusicCueSegment,
} from '@/lib/scene/productionMusicCues'
import {
  getNarrationCueLanguages,
  parsePersistedNarrationCues,
  PROMO_LEGACY_NARRATION_LINE_ID,
} from '@/lib/script/sceneNarrationCues'
import { getSceneBeats } from '@/lib/script/beatMigration'

function dialogueAudioCharacterNamesMatch(a: string, b: string): boolean {
  const canonicalA = toCanonicalName(a)
  const canonicalB = toCanonicalName(b)
  if (canonicalA === canonicalB) return true
  const aliasesA = new Set(generateAliases(canonicalA).map(toCanonicalName))
  return aliasesA.has(canonicalB)
}

function isNarratorDialogueAudioEntry(entry: Record<string, unknown>): boolean {
  if (entry.kind === 'narration') return true
  if (entry.characterId === NARRATOR_CHARACTER_ID) return true
  if (
    typeof entry.character === 'string' &&
    toCanonicalName(entry.character) === toCanonicalName(NARRATOR_CHARACTER)
  ) {
    return true
  }
  return false
}

/**
 * Buffer constants for audio alignment (in seconds)
 */
export const AUDIO_ALIGNMENT_BUFFERS = {
  NARRATION_BUFFER: 2,    // Buffer after narration ends (2s gap before dialogue)
  INTER_CLIP_BUFFER: 2,   // Buffer between SFX/Dialogue clips (2s gap for natural pacing)
  MUSIC_END_BUFFER: 5,    // Buffer at end of music for fade-out (totalAudio + 5s)
}

/** Default SFX clip length when metadata is unavailable (seconds). */
export const DEFAULT_SFX_CLIP_DURATION_SECONDS = 2

/**
 * Resolve a playable SFX URL from scene.sfxAudio[] with fallbacks to cue.audioUrl.
 */
export function resolveSceneSfxUrl(scene: Record<string, unknown>, idx: number): string | undefined {
  const sfxAudioList = Array.isArray(scene.sfxAudio) ? scene.sfxAudio : []
  const entry = sfxAudioList[idx]

  if (typeof entry === 'string' && entry.trim()) return entry.trim()
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    const url = (entry as { url?: string }).url
    if (typeof url === 'string' && url.trim()) return url.trim()
  }

  const sfxList = Array.isArray(scene.sfx) ? scene.sfx : []
  const sfxDef = sfxList[idx]
  if (sfxDef && typeof sfxDef === 'object' && !Array.isArray(sfxDef)) {
    const audioUrl = (sfxDef as { audioUrl?: string }).audioUrl
    if (typeof audioUrl === 'string' && audioUrl.trim()) return audioUrl.trim()
  }

  return undefined
}

/**
 * Resolve SFX clip duration from metadata, cue definition, or default.
 */
export function resolveSceneSfxDuration(
  scene: Record<string, unknown>,
  idx: number,
  fallback: number = DEFAULT_SFX_CLIP_DURATION_SECONDS
): number {
  const metaList = Array.isArray(scene.sfxSourceMeta) ? scene.sfxSourceMeta : []
  const meta = metaList[idx] as { clipDurationSeconds?: number } | null | undefined
  if (typeof meta?.clipDurationSeconds === 'number' && meta.clipDurationSeconds > 0) {
    return meta.clipDurationSeconds
  }

  const sfxList = Array.isArray(scene.sfx) ? scene.sfx : []
  const sfxDef = sfxList[idx]
  if (sfxDef && typeof sfxDef === 'object' && !Array.isArray(sfxDef)) {
    const duration = (sfxDef as { duration?: number }).duration
    if (typeof duration === 'number' && duration > 0) return duration
  }

  const sfxAudioList = Array.isArray(scene.sfxAudio) ? scene.sfxAudio : []
  const entry = sfxAudioList[idx]
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    const duration = (entry as { duration?: number }).duration
    if (typeof duration === 'number' && duration > 0) return duration
  }

  return fallback
}

/**
 * Count SFX slots that resolve to a playable URL.
 */
export function countResolvableSceneSfx(scene: Record<string, unknown>): number {
  const sfxAudioLen = Array.isArray(scene.sfxAudio) ? scene.sfxAudio.length : 0
  const sfxLen = Array.isArray(scene.sfx) ? scene.sfx.length : 0
  const slotCount = Math.max(sfxAudioLen, sfxLen)
  let count = 0
  for (let idx = 0; idx < slotCount; idx++) {
    if (resolveSceneSfxUrl(scene, idx)) count++
  }
  return count
}

/** Default AI video segment length on the timeline (seconds). */
export const DEFAULT_SEGMENT_DURATION_SECONDS = 12

/** Narration audio is merged into the dialogue track as a NARRATOR clip (no separate voiceover row). */
export const DIALOGUE_NARRATION_CLIP_ID = 'dialogue-narration'

/**
 * Generate a hash of all audio URLs for change detection.
 * When the hash changes, React should re-render the timeline.
 */
export function hashAudioUrls(tracks: AudioTracksDataV2 | null): string {
  if (!tracks) return 'empty'
  
  const urls: string[] = []
  
  if (tracks.voiceover?.url) urls.push(tracks.voiceover.url)
  if (tracks.description?.url) urls.push(tracks.description.url)
  if (tracks.music?.url) urls.push(tracks.music.url)
  
  tracks.dialogue.forEach(d => {
    if (d.url) urls.push(d.url)
  })
  
  tracks.sfx.forEach(s => {
    if (s.url) urls.push(s.url)
  })
  
  // Simple hash function
  const urlString = urls.join('|')
  let hash = 0
  for (let i = 0; i < urlString.length; i++) {
    const char = urlString.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash // Convert to 32-bit integer
  }
  return Math.abs(hash).toString(36)
}

/**
 * Detect available languages in scene audio data
 */
export function detectAvailableLanguages(scene: any): string[] {
  const languages = new Set<string>()
  
  // Check narration audio languages
  if (scene?.narrationAudio && typeof scene.narrationAudio === 'object') {
    Object.keys(scene.narrationAudio).forEach(lang => {
      if (scene.narrationAudio[lang]?.url) {
        languages.add(lang)
      }
    })
  }
  
  // Check description audio languages
  if (scene?.descriptionAudio && typeof scene.descriptionAudio === 'object') {
    Object.keys(scene.descriptionAudio).forEach(lang => {
      if (scene.descriptionAudio[lang]?.url) {
        languages.add(lang)
      }
    })
  }
  
  // Check dialogue audio languages
  if (scene?.dialogueAudio && typeof scene.dialogueAudio === 'object') {
    Object.keys(scene.dialogueAudio).forEach(lang => {
      if (Array.isArray(scene.dialogueAudio[lang]) && scene.dialogueAudio[lang].length > 0) {
        languages.add(lang)
      }
    })
  }

  // Check shot-aligned narration cue languages
  for (const lang of getNarrationCueLanguages(scene, { requireAudio: true })) {
    languages.add(lang)
  }
  
  // Default to English if no languages detected
  if (languages.size === 0) {
    languages.add('en')
  }
  
  return Array.from(languages).sort()
}

/** Stable id for a dialogue script line index (matches segment dialogueLineIds). */
export function dialogueLineIdForIndex(dialogueIndex: number): string {
  return `dialogue-${dialogueIndex}`
}

/** Resolve script `lineId` (e.g. ln_1) to index in scene.dialogue[]. */
export function resolveDialogueIndexForLineId(
  scene: Record<string, unknown> | null | undefined,
  lineId: string
): number | undefined {
  if (!lineId?.trim()) return undefined
  const dialogue = Array.isArray(scene?.dialogue)
    ? (scene.dialogue as Array<{ lineId?: string }>)
    : []
  const idx = dialogue.findIndex((entry) => entry?.lineId === lineId)
  return idx >= 0 ? idx : undefined
}

/** Whether a dialogue clip is assigned to a segment dialogueLineId. */
export function clipMatchesDialogueLineId(
  clip: Pick<AudioTrackClipV2, 'dialogueIndex' | 'id' | 'lineId'>,
  lineId: string,
  narrationPrefix = 0,
  scene?: Record<string, unknown> | null
): boolean {
  if (!lineId) return false
  if (clip.id === lineId) return true
  if (clip.lineId && clip.lineId === lineId) return true

  const idx = clip.dialogueIndex
  if (typeof idx === 'number' && idx >= 0) {
    if (lineId === dialogueLineIdForIndex(idx)) return true
    if (lineId === `dialogue-${idx}`) return true
    if (narrationPrefix > 0 && lineId === `dialogue-${narrationPrefix + idx}`) return true
  }

  if (scene) {
    const resolvedIdx = resolveDialogueIndexForLineId(scene, lineId)
    if (resolvedIdx !== undefined && clip.dialogueIndex === resolvedIdx) return true
  }

  return false
}

/**
 * Look up the persisted dialogue-audio entry for a given line on a scene.
 *
 * Resolution order:
 *   1. Match by `lineId` (preferred — survives reorders).
 *   2. Match by `dialogueIndex` (legacy positional lookup).
 *   3. Match by character + dialogueIndex (last-resort).
 *
 * Works against both legacy array shape (`scene.dialogueAudio: any[]`) and
 * the multi-language object shape (`scene.dialogueAudio: { [lang]: any[] }`).
 */
export function findDialogueAudioForLine(
  scene: any,
  options: {
    language?: string
    lineId?: string
    dialogueIndex?: number
    character?: string
  }
): any | null {
  if (!scene?.dialogueAudio) return null
  const lang = options.language || 'en'
  const arr: any[] = Array.isArray(scene.dialogueAudio)
    ? lang === 'en'
      ? scene.dialogueAudio
      : []
    : Array.isArray(scene.dialogueAudio?.[lang])
      ? scene.dialogueAudio[lang]
      : []
  if (!arr.length) return null

  const pickLastWithUrl = (predicate: (entry: any) => boolean): any | null => {
    for (let i = arr.length - 1; i >= 0; i--) {
      const entry = arr[i]
      if (!entry || !predicate(entry)) continue
      const url = entry.audioUrl || entry.url
      if (typeof url === 'string' && url.trim()) return entry
    }
    return null
  }

  const lineId = options.lineId
  if (lineId) {
    const byLineId = pickLastWithUrl((d) => d?.lineId === lineId)
    if (byLineId) return byLineId
  }
  if (options.dialogueIndex !== undefined) {
    const byIndex = pickLastWithUrl((d) => d?.dialogueIndex === options.dialogueIndex)
    if (byIndex) return byIndex
  }
  if (options.character !== undefined && options.dialogueIndex !== undefined) {
    const byCharacter = pickLastWithUrl(
      (d) =>
        typeof d?.character === 'string' &&
        dialogueAudioCharacterNamesMatch(d.character, options.character!) &&
        d?.dialogueIndex === options.dialogueIndex
    )
    if (byCharacter) return byCharacter
  }
  if (
    options.character !== undefined &&
    toCanonicalName(options.character) === toCanonicalName(NARRATOR_CHARACTER)
  ) {
    const narratorEntry = pickLastWithUrl((d) => isNarratorDialogueAudioEntry(d))
    if (narratorEntry) return narratorEntry
  }
  return null
}

/**
 * True when a dialogue line has a usable audio URL under `language`, matching by
 * `lineId` / `dialogueIndex` / `character` first and falling back to positional
 * index only when that slot does not belong to a different line.
 */
export function hasDialogueAudioForLine(
  scene: any,
  options: {
    language?: string
    lineId?: string
    dialogueIndex?: number
    character?: string
  }
): boolean {
  const matched = findDialogueAudioForLine(scene, options)
  const matchedUrl = matched?.audioUrl ?? matched?.url
  if (typeof matchedUrl === 'string' && matchedUrl.trim().length > 0) {
    return true
  }

  const lang = options.language || 'en'
  const idx = options.dialogueIndex
  if (typeof idx !== 'number' || idx < 0) return false

  const arr: any[] = Array.isArray(scene?.dialogueAudio)
    ? lang === 'en'
      ? scene.dialogueAudio
      : []
    : Array.isArray(scene?.dialogueAudio?.[lang])
      ? scene.dialogueAudio[lang]
      : []
  const positional = arr[idx]
  if (!positional || typeof positional !== 'object') return false
  const posUrl = positional.audioUrl ?? positional.url
  if (typeof posUrl !== 'string' || !posUrl.trim()) return false

  const posLineId = typeof positional.lineId === 'string' ? positional.lineId.trim() : ''
  const targetLineId = typeof options.lineId === 'string' ? options.lineId.trim() : ''
  if (posLineId && targetLineId && posLineId !== targetLineId) return false
  if (typeof positional.dialogueIndex === 'number' && positional.dialogueIndex !== idx) {
    return false
  }
  return true
}

/** Match SceneTimelineV2 visual clip duration for one segment. */
export function getSegmentBaseDurationSeconds(seg: any): number {
  const s = typeof seg.startTime === 'number' && Number.isFinite(seg.startTime) ? seg.startTime : 0
  const e = typeof seg.endTime === 'number' && Number.isFinite(seg.endTime) ? seg.endTime : NaN
  if (Number.isFinite(e) && e > s) return e - s
  const d = typeof seg.duration === 'number' && Number.isFinite(seg.duration) && seg.duration > 0 ? seg.duration : 0
  return Math.max(0, d)
}

/** Cumulative scene length from segment row (matches timeline video track). */
function computeSceneTimelineSpanFromSegments(scene: any, segmentPlaybackOffsetSeconds: number): number {
  const segments = Array.isArray(scene?.segments) ? scene.segments : []
  if (segments.length === 0) return 0
  const sorted = [...segments].sort((a: any, b: any) => {
    const ai = a.sequenceIndex ?? 0
    const bi = b.sequenceIndex ?? 0
    if (ai !== bi) return ai - bi
    return (a.startTime ?? 0) - (b.startTime ?? 0)
  })
  const off = Math.max(0, segmentPlaybackOffsetSeconds)
  let sum = 0
  for (const seg of sorted) {
    sum += getSegmentBaseDurationSeconds(seg) + off
  }
  return sum
}


/**
 * Repack segment `startTime`/`endTime` in play order using a uniform segment duration (default 12s).
 * Keeps the video row aligned with product rules; dialogue is matched via assignments + pack-to-segment, not by shrinking segments to clip length.
 * Set `opts.sizeFromAssignedDialogue: true` to restore legacy width-from-dialogue-durations behavior.
 */
export function repackSegmentsFromAssignedDialogue(
  segments: any[],
  tracks: AudioTracksDataV2,
  opts?: {
    minSeconds?: number
    maxSeconds?: number
    interLineGap?: number
    segmentDurationSeconds?: number
    /** When true, segment width = sum of assigned dialogue durations (old behavior). */
    sizeFromAssignedDialogue?: boolean
  }
): any[] {
  const minS = opts?.minSeconds ?? 4
  const maxS = opts?.maxSeconds ?? 120
  const gap = opts?.interLineGap ?? 0.25
  const standardSeg = opts?.segmentDurationSeconds ?? DEFAULT_SEGMENT_DURATION_SECONDS
  const sizeFromDialogue = opts?.sizeFromAssignedDialogue === true

  const clipForLineIndex = (lineIndex: number) =>
    tracks.dialogue.find(
      d => d.dialogueIndex === lineIndex && d.id !== DIALOGUE_NARRATION_CLIP_ID
    )

  const durForLineId = (id: string): number => {
    const m = /^dialogue-(\d+)$/.exec(id)
    if (!m) return 0
    const c = clipForLineIndex(parseInt(m[1], 10))
    return c && typeof c.duration === 'number' && c.duration > 0 ? c.duration : 0
  }

  const sorted = [...segments].sort((a: any, b: any) => {
    const ai = a.sequenceIndex ?? 0
    const bi = b.sequenceIndex ?? 0
    if (ai !== bi) return ai - bi
    return (a.startTime ?? 0) - (b.startTime ?? 0)
  })

  let t = 0
  return sorted.map((seg: any) => {
    const ids: string[] = Array.isArray(seg.dialogueLineIds) ? seg.dialogueLineIds : []
    let dur: number
    if (sizeFromDialogue && ids.length > 0) {
      dur =
        ids.reduce((acc, id) => acc + durForLineId(id), 0) + gap * Math.max(0, ids.length - 1)
      dur = Math.min(maxS, Math.max(minS, dur))
    } else if (ids.length > 0) {
      dur = Math.min(maxS, Math.max(minS, standardSeg))
    } else {
      // Uniform grid: segments without script dialogue ids still use standard duration (e.g. VO-only shots)
      dur = Math.min(maxS, Math.max(minS, standardSeg))
    }
    const next = { ...seg, startTime: t, endTime: t + dur }
    t += dur
    return next
  })
}

function findMergedNarrationClip(tracks: AudioTracksDataV2): AudioTrackClipV2 | undefined {
  return tracks.dialogue.find(c => c.id === DIALOGUE_NARRATION_CLIP_ID)
}

/**
 * Maps each dialogueLineId to the cumulative timeline start (seconds) of the first segment
 * (in play order) that assigns it — same horizontal origin as purple video blocks in SceneTimelineV2.
 */
export function buildDialogueLineIdToCumulativeTimelineStart(
  scene: any,
  segmentPlaybackOffsetSeconds: number = 0,
  dialogueClips?: any[]
): Map<string, number> {
  const segments = Array.isArray(scene?.segments) ? scene.segments : []
  if (segments.length === 0) return new Map()

  const sorted = [...segments].sort((a: any, b: any) => {
    const ai = a.sequenceIndex ?? 0
    const bi = b.sequenceIndex ?? 0
    if (ai !== bi) return ai - bi
    return (a.startTime ?? 0) - (b.startTime ?? 0)
  })

  let cumulative = 0
  const lineToStart = new Map<string, number>()
  const offset = Math.max(0, segmentPlaybackOffsetSeconds)
  const narrPrefix = inferNarrationTimelinePrefixCount(scene)

  for (const seg of sorted) {
    const base = getSegmentBaseDurationSeconds(seg)
    const ids: string[] = Array.isArray(seg.dialogueLineIds) ? seg.dialogueLineIds : []
    
    // Calculate audio duration for this segment
    let audioDur = 0
    if (dialogueClips && ids.length > 0) {
      const assignedClips = dialogueClips.filter((c) =>
        ids.some((id) => clipMatchesDialogueLineId(c, id, narrPrefix, scene))
      )
      if (assignedClips.length > 0) {
        audioDur = assignedClips.reduce((sum, c) => sum + (c.duration || 0), 0)
        if (assignedClips.length > 1) {
          audioDur += (assignedClips.length - 1) * 0.3 // 0.3s buffer between lines
        }
      }
    }

    const effectiveBase = Math.max(base, audioDur)
    const display = effectiveBase + offset
    
    for (const id of ids) {
      if (!id || typeof id !== 'string') continue
      if (!lineToStart.has(id)) {
        lineToStart.set(id, cumulative)
      }
    }
    cumulative += display
  }

  return lineToStart
}

/** Matches generate-segments `combinedAudioTimeline`: narration sentences are listed before dialogue. */
export function inferNarrationTimelinePrefixCount(scene: any): number {
  const nt = String(
    scene?.narration ?? scene?.narrationText ?? scene?.sceneNarration ?? ''
  ).trim()
  if (!nt) return 0
  return nt
    .split(/(?<=[.!?])\s+/)
    .map((s: string) => s.trim())
    .filter((s: string) => s.length > 0).length
}

/**
 * Resolve dialogue clip start time. Explicit `startTime: 0` on every line from the API
 * used to collapse all clips at t=0 because `0 ?? cursor` keeps 0. After the first clip,
 * values before the sequential cursor are treated as unset and the cursor is used.
 */
/** Seconds from API fields; matches ScriptPanel / SegmentBuilder ms heuristic. */
function normalizeAudioDurationSeconds(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return null
  let v = raw
  if (v > 600 && v < 3_600_000) v /= 1000
  if (v > 0 && v < 7200) return v
  return null
}

function dialogueClipDurationFromSource(audio: {
  duration?: unknown
  durationSeconds?: unknown
  audioDuration?: unknown
}): number {
  return (
    normalizeAudioDurationSeconds(audio.duration) ??
    normalizeAudioDurationSeconds(audio.durationSeconds) ??
    normalizeAudioDurationSeconds(audio.audioDuration) ??
    3
  )
}

function pickDialogueStartTime(
  explicit: unknown,
  clipIndex: number,
  sequentialCursor: number
): number {
  return sequentialCursor
}

export type BuildAudioTracksOptions = {
  /** Per-segment extra duration when computing cumulative layout (dub / LML offset); must match SceneTimelineV2. */
  segmentPlaybackOffsetSeconds?: number
  /**
   * When true, dialogue starts snap to cumulative segment boundaries (packed video row).
   * Baseline language (e.g. English) should keep this false so segment-generation timing stays authoritative.
   * Use true for dubs / non-baseline languages so dialogue aligns with the extended segment layout.
   */
  packDialogueToSegmentTimeline?: boolean
  /**
   * Production segments for this scene, which carry `beatId` and so can place
   * a music cue's beat range on the timeline. `scene.segments` are script
   * segments and hold no beat link, so cue music needs these passed in.
   */
  beatSegments?: MusicCueSegment[]
}

/**
 * Build audio tracks from scene data for a specific language.
 * Returns null for missing audio instead of stale URLs.
 */
export function buildAudioTracksForLanguage(
  scene: any,
  language: string = 'en',
  options?: BuildAudioTracksOptions
): AudioTracksDataV2 {
  const emptyTracks: AudioTracksDataV2 = {
    voiceover: null,
    description: null,
    dialogue: [],
    music: null,
    musicCues: [],
    sfx: [],
  }
  
  if (!scene) return emptyTracks
  
  const tracks: AudioTracksDataV2 = { ...emptyTracks }
  
  // Narration removed entirely
  const narrationAsDialogue: AudioTrackClipV2 | null = null
  tracks.voiceover = null

  // Description track removed - description is scene context for user, not production audio

  // Build dialogue tracks - check multiple sources
  const { INTER_CLIP_BUFFER } = AUDIO_ALIGNMENT_BUFFERS
  const dialogueClips: AudioTrackClipV2[] = []
  let currentTime = 0
  
  // Get current dialogue lines for validation
  const currentDialogue: any[] = Array.isArray(scene.dialogue) ? scene.dialogue : []
  
  // Helper to check if audio entry matches a valid dialogue line
  // Returns null if valid, or a stale reason string if mismatched
  const getStaleReason = (audio: any, fallbackIdx: number): string | null => {
    // If no current dialogue, audio is stale
    if (currentDialogue.length === 0) return 'No dialogue lines in script'
    
    // Check if dialogueIndex is valid
    const targetIdx = audio.dialogueIndex ?? fallbackIdx
    if (targetIdx >= 0 && targetIdx < currentDialogue.length) {
      // Index is valid - check if character matches (loose validation)
      const dialogueLine = currentDialogue[targetIdx]
      const audioChar = (audio.character || audio.speaker || audio.characterName || '').toLowerCase().trim()
      const dialogueChar = (dialogueLine?.character || '').toLowerCase().trim()
      
      // If characters match or audio doesn't have character info, it's valid
      if (!audioChar || !dialogueChar || audioChar === dialogueChar) {
        return null
      }
    }
    
    // Fallback: check if any dialogue line has matching character
    // This helps when indices are out of sync but content matches
    const audioChar = (audio.character || audio.speaker || audio.characterName || '').toLowerCase().trim()
    if (audioChar) {
      const hasMatch = currentDialogue.some(d => 
        (d?.character || '').toLowerCase().trim() === audioChar
      )
      if (hasMatch) return null
      return `Character "${audioChar}" not found in current dialogue`
    }
    
    // No way to validate
    return 'Dialogue line may have been modified'
  }
  
  // Source 1: dialogueAudio[language] array (never fall back to English for non-English streams)
  const dialogueAudioArray =
    language === 'en'
      ? Array.isArray(scene.dialogueAudio)
        ? scene.dialogueAudio
        : scene.dialogueAudio?.en
      : Array.isArray(scene.dialogueAudio)
        ? undefined
        : scene.dialogueAudio?.[language]
  if (Array.isArray(dialogueAudioArray)) {
    dialogueAudioArray.forEach((audio: any, idx: number) => {
      const url = audio?.audioUrl || audio?.url
      if (url && typeof url === 'string' && url.trim()) {
        // Check if dialogue audio matches current script - mark as stale if not
        const staleReason = getStaleReason(audio, idx)
        if (staleReason) {
          console.warn(`[audioTrackBuilder] Stale dialogue audio at index ${idx}: ${staleReason}`)
        }
        
        const duration = dialogueClipDurationFromSource(audio)
        const dialogueIndex = audio.dialogueIndex ?? idx
        const persistedLineId =
          typeof audio.lineId === 'string' && audio.lineId.trim()
            ? audio.lineId.trim()
            : null
        const lineId = persistedLineId ?? dialogueLineIdForIndex(dialogueIndex)
        dialogueClips.push({
          id: lineId,
          lineId,
          url,
          startTime: pickDialogueStartTime(audio.startTime, idx, currentTime),
          duration,
          label: audio.character || audio.speaker || audio.characterName || `Line ${idx + 1}`,
          volume: 1,
          language,
          source: 'scene' as AudioClipSource,
          scenePropertyPath: `dialogueAudio.${language}[${idx}].url`,
          characterName: audio.character || audio.speaker || audio.characterName,
          dialogueIndex,
          isStale: !!staleReason,
          staleReason: staleReason || undefined,
        })
        currentTime += duration + INTER_CLIP_BUFFER
      }
    })
  }
  
  // Source 2: scene.dialogue[].audioUrl (fallback for legacy English data only)
  if (language === 'en' && dialogueClips.length === 0 && Array.isArray(scene.dialogue)) {
    scene.dialogue.forEach((d: any, idx: number) => {
      const url = d.audioUrl || d.url
      if (url && typeof url === 'string' && url.trim()) {
        const duration = dialogueClipDurationFromSource(d)
        const persistedLineId =
          typeof d.lineId === 'string' && d.lineId.trim() ? d.lineId.trim() : null
        const lineId = persistedLineId ?? dialogueLineIdForIndex(idx)
        dialogueClips.push({
          id: lineId,
          lineId,
          url,
          startTime: pickDialogueStartTime(d.startTime, idx, currentTime),
          duration,
          label: d.character || `Line ${idx + 1}`,
          volume: 1,
          language,
          source: 'scene' as AudioClipSource,
          scenePropertyPath: `dialogue[${idx}].audioUrl`,
          characterName: d.character,
          dialogueIndex: idx,
        })
        currentTime += duration + INTER_CLIP_BUFFER
      }
    })
  }

  if (dialogueClips.length > 0) {
    if (options?.packDialogueToSegmentTimeline) {
      const cumulativeStarts = buildDialogueLineIdToCumulativeTimelineStart(
        scene,
        options?.segmentPlaybackOffsetSeconds ?? 0,
        dialogueClips
      )
      if (cumulativeStarts.size > 0) {
        const narrPrefix = inferNarrationTimelinePrefixCount(scene)
        const segmentTimeCursors = new Map<number, number>()
        
        for (const clip of dialogueClips) {
          const idx = clip.dialogueIndex
          const persistentId = clip.lineId ?? clip.id
          let t0 =
            persistentId && typeof persistentId === 'string'
              ? cumulativeStarts.get(persistentId)
              : undefined
          if (t0 === undefined && typeof idx === 'number' && !Number.isNaN(idx) && idx >= 0) {
            const key = dialogueLineIdForIndex(idx)
            t0 = cumulativeStarts.get(key)
            // Legacy segments: dialogueLineIds used combined-timeline indices (dialogue-2 = first script line when 2 VO lines)
            if (t0 === undefined && narrPrefix > 0) {
              t0 = cumulativeStarts.get(`dialogue-${narrPrefix + idx}`)
            }
          }
          if (t0 !== undefined) {
            const cursor = segmentTimeCursors.get(t0) ?? t0
            clip.startTime = cursor
            segmentTimeCursors.set(t0, cursor + (clip.duration || 3) + 0.3)
          }
        }
      }
    }
    if (narrationAsDialogue) {
      dialogueClips.unshift(narrationAsDialogue)
    }
    dialogueClips.sort((a, b) => {
      const dt = a.startTime - b.startTime
      if (Math.abs(dt) > 1e-3) return dt
      return (a.dialogueIndex ?? 0) - (b.dialogueIndex ?? 0)
    })
  } else if (narrationAsDialogue) {
    dialogueClips.push(narrationAsDialogue)
  }

  const persistedNarrCues = Array.isArray(scene.sceneNarrationCues)
    ? parsePersistedNarrationCues(scene.sceneNarrationCues, getSceneBeats(scene))
    : []
  const narrationOwnedIds = new Set<string>([PROMO_LEGACY_NARRATION_LINE_ID])
  for (const nc of persistedNarrCues) {
    if (nc.originLineId) narrationOwnedIds.add(nc.originLineId)
  }

  tracks.dialogue = dialogueClips.filter(
    (clip) => !(clip.lineId && narrationOwnedIds.has(clip.lineId)) && !narrationOwnedIds.has(clip.id)
  )

  if (persistedNarrCues.length > 0) {
    const langKey = language.trim().toLowerCase() || 'en'
    tracks.narrationCues = persistedNarrCues.flatMap((cue) => {
      const entry = cue.byLanguage?.[langKey]
      const url = entry?.audioUrl?.trim()
      if (!url) return []
      return [
        {
          id: `narration-${cue.cueId}`,
          url,
          startTime: Math.max(0, cue.startOffsetSec ?? 0),
          duration: entry?.durationSec ?? 3,
          label:
            cue.speakerType === 'character' && cue.characterName
              ? `${cue.characterName} (V.O.)`
              : 'Narration',
          volume: cue.volume ?? 1,
          language: langKey,
          source: 'scene' as AudioClipSource,
          scenePropertyPath: 'sceneNarrationCues',
          characterName: cue.characterName || 'NARRATOR',
        },
      ]
    })
  }

  const segmentOffset = options?.segmentPlaybackOffsetSeconds ?? 0
  const timelineSpan = computeSceneTimelineSpanFromSegments(scene, segmentOffset)

  // A scored cue owns its stretch of the scene, so when cues exist they replace
  // the scene-wide loop rather than playing underneath it.
  const cueClips = buildProductionMusicCueClips(scene, options?.beatSegments)
  tracks.musicCues = cueClips.map((clip) => ({
    id: clip.id,
    url: clip.url,
    startTime: clip.startTime,
    duration: clip.duration,
    label: clip.label,
    volume: 0.6 * (clip.volume ?? 1),
    language: 'all',
    source: 'scene' as AudioClipSource,
    scenePropertyPath: 'sceneMusicCues',
    loop: clip.loop,
    actualDuration: clip.actualDuration,
    fadeInSec: clip.fadeInSec,
    fadeOutSec: clip.fadeOutSec,
    ...(clip.trimStart && clip.trimStart > 0 ? { trimStart: clip.trimStart } : {}),
  }))

  const musicUrl = scene.musicAudio || scene.music?.url || scene.musicUrl
  if (cueClips.length === 0 && musicUrl && typeof musicUrl === 'string' && musicUrl.trim()) {
    const fileDur =
      normalizeAudioDurationSeconds(scene.musicFileDuration) ??
      30
    const barDur = timelineSpan > 0 ? Math.max(timelineSpan, fileDur) : fileDur
    tracks.music = {
      id: 'music-scene',
      url: musicUrl,
      startTime: scene.musicStartTime || 0,
      duration: barDur,
      label: scene.music?.name || 'Background Music',
      volume: 0.6,
      language: 'all',
      source: 'scene' as AudioClipSource,
      scenePropertyPath: 'musicAudio',
      loop: barDur > fileDur,
      actualDuration: fileDur,
    }
  }

  const sfxAnchorTime = 0
  let sfxCursor = sfxAnchorTime
  const sfxAudioLen = Array.isArray(scene.sfxAudio) ? scene.sfxAudio.length : 0
  const sfxDefLen = Array.isArray(scene.sfx) ? scene.sfx.length : 0
  const sfxSlotCount = Math.max(sfxAudioLen, sfxDefLen)

  for (let idx = 0; idx < sfxSlotCount; idx++) {
    const sfxUrl = resolveSceneSfxUrl(scene, idx)
    if (!sfxUrl) continue

    const sfxDef = scene.sfx?.[idx]
    const explicitStartTime = sfxDef?.time ?? sfxDef?.startTime
    const clipDur = resolveSceneSfxDuration(scene, idx)
    const startTime = typeof explicitStartTime === 'number' ? explicitStartTime : sfxCursor
    tracks.sfx.push({
      id: `sfx-${idx}`,
      url: sfxUrl,
      startTime,
      duration: clipDur,
      label: sfxDef?.name || sfxDef?.description || `SFX ${idx + 1}`,
      volume: 0.8,
      language: 'all',
      source: 'scene' as AudioClipSource,
      scenePropertyPath: `sfxAudio[${idx}]`,
    })
    sfxCursor = startTime + clipDur + INTER_CLIP_BUFFER
  }

  return tracks
}

/**
 * Determine the baseline language for audio timing.
 * 
 * Priority:
 * 1. English ('en') if it has audio
 * 2. First available language with audio
 * 3. Fallback to 'en'
 */
export function determineBaselineLanguage(scene: any): string {
  const available = detectAvailableLanguages(scene)
  
  // Prefer English if available
  if (available.includes('en')) {
    return 'en'
  }
  
  // Otherwise use first available language
  return available[0] || 'en'
}

/**
 * Build audio tracks using baseline language timing with target language URLs.
 * 
 * SMART SEGMENT-ALIGNED TIMING:
 * - Uses target language's actual audio durations
 * - When narration is longer than baseline, shifts dialogue start times
 * - Stores delta information for segment extension (freeze-frame on longer audio)
 * 
 * Example: English narration is 19.6s spanning 3 segments. Thai narration is 24s.
 * The third segment will be extended (freeze-frame) until Thai narration completes.
 * 
 * @param scene - The scene object containing audio data
 * @param targetLanguage - The language to get audio URLs from
 * @param baselineLanguage - The language to use for timing reference (default: 'en' or first available)
 * @returns AudioTracksDataV2 with smart timing and target language URLs
 */
export function buildAudioTracksWithBaselineTiming(
  scene: any,
  targetLanguage: string = 'en',
  baselineLanguage?: string,
  options?: BuildAudioTracksOptions
): AudioTracksDataV2 {
  const emptyTracks: AudioTracksDataV2 = {
    voiceover: null,
    description: null,
    dialogue: [],
    music: null,
    musicCues: [],
    sfx: [],
  }
  
  if (!scene) return emptyTracks
  
  // Determine baseline language if not specified
  const effectiveBaseline = baselineLanguage || determineBaselineLanguage(scene)
  
  // Pack dialogue to cumulative segment grid by default (timeline/video alignment). Pass packDialogueToSegmentTimeline: false to opt out.
  const packDialogueToSegmentTimeline = options?.packDialogueToSegmentTimeline !== false

  if (targetLanguage === effectiveBaseline) {
    return buildAudioTracksForLanguage(scene, targetLanguage, {
      ...options,
      packDialogueToSegmentTimeline,
    })
  }

  // Build baseline tracks first (for timing reference)
  const baselineTracks = buildAudioTracksForLanguage(scene, effectiveBaseline, {
    ...options,
    packDialogueToSegmentTimeline,
  })

  // Build target tracks (for URLs and actual durations)
  const targetTracks = buildAudioTracksForLanguage(scene, targetLanguage, {
    ...options,
    packDialogueToSegmentTimeline,
  })
  
  const baselineNarrClip = findMergedNarrationClip(baselineTracks)
  const targetNarrClip = findMergedNarrationClip(targetTracks)
  const baselineNarrationDuration = baselineNarrClip?.duration || 0
  const targetNarrationDuration = targetNarrClip?.duration || 0
  const narrationDurationDelta = targetNarrationDuration - baselineNarrationDuration
  const dialogueShift = Math.max(0, narrationDurationDelta)

  const result: AudioTracksDataV2 = {
    voiceover: null,
    description: null,
    dialogue: [],
    music: baselineTracks.music,
    musicCues: baselineTracks.musicCues,
    sfx: [],
  }

  // Description: Same pattern as voiceover
  if (targetTracks.description?.url) {
    const baselineDescDuration = baselineTracks.description?.duration || 0
    const targetDescDuration = targetTracks.description.duration
    result.description = {
      ...targetTracks.description,
      language: targetLanguage,
      baselineDuration: baselineDescDuration,
      durationDelta: targetDescDuration - baselineDescDuration,
      actualDuration: targetDescDuration,
    }
  }
  
  // Dialogue: preserve baseline timeline layout (segment-aligned + sequential), shift by
  // narration anchor delta so dub lines hit the same scene times as the baseline language.
  const { NARRATION_BUFFER, INTER_CLIP_BUFFER } = AUDIO_ALIGNMENT_BUFFERS
  const targetDialogueMap = new Map<number, typeof targetTracks.dialogue[0]>()
  targetTracks.dialogue.forEach(clip => {
    if (clip.dialogueIndex !== undefined) {
      targetDialogueMap.set(clip.dialogueIndex, clip)
    }
  })

  const anchorEndBaseline = baselineNarrClip ? baselineNarrationDuration + NARRATION_BUFFER : 0
  const anchorEndTarget = targetNarrClip ? targetNarrationDuration + NARRATION_BUFFER : 0
  const dialogueTimelineShift = anchorEndTarget - anchorEndBaseline

  baselineTracks.dialogue.forEach((baselineClip, idx) => {
    const di = baselineClip.dialogueIndex ?? idx
    const targetClip = targetDialogueMap.get(di)

    if (targetClip?.url) {
      const baselineDuration = baselineClip.duration
      const targetDuration = targetClip.duration
      const durationDelta = targetDuration - baselineDuration

      result.dialogue.push({
        ...baselineClip,
        url: targetClip.url,
        startTime: baselineClip.startTime + dialogueTimelineShift,
        duration: targetDuration,
        language: targetLanguage,
        baselineDuration,
        durationDelta,
        actualDuration: targetDuration,
      })
    }
  })

  let appendCursor = anchorEndTarget
  if (result.dialogue.length > 0) {
    appendCursor =
      Math.max(...result.dialogue.map(d => d.startTime + d.duration)) + INTER_CLIP_BUFFER
  }

  targetTracks.dialogue.forEach(targetClip => {
    const existsInResult = result.dialogue.some(d => d.dialogueIndex === targetClip.dialogueIndex)
    if (!existsInResult && targetClip.url) {
      result.dialogue.push({
        ...targetClip,
        startTime: appendCursor,
        language: targetLanguage,
        baselineDuration: 0,
        durationDelta: targetClip.duration,
      })
      appendCursor += targetClip.duration + INTER_CLIP_BUFFER
    }
  })

  result.dialogue.sort((a, b) => {
    const dt = a.startTime - b.startTime
    if (Math.abs(dt) > 1e-3) return dt
    return (a.dialogueIndex ?? 0) - (b.dialogueIndex ?? 0)
  })
  
  // SFX: Shift by narration delta (SFX anchors to post-narration)
  baselineTracks.sfx.forEach((sfxClip) => {
    result.sfx.push({
      ...sfxClip,
      startTime: sfxClip.startTime + dialogueShift,  // Shift by narration delta
    })
  })
  
  return result
}

/**
 * Dialogue clips with segment-aligned cumulative timeline and baseline dub timing.
 * Use this (or full `buildAudioTracksWithBaselineTiming`) from timeline and mixer so layout matches.
 */
export function getResolvedDialogueClipsForScene(
  scene: any,
  language: string,
  options?: BuildAudioTracksOptions
): AudioTrackClipV2[] {
  const baseline = determineBaselineLanguage(scene)
  return buildAudioTracksWithBaselineTiming(scene, language, baseline, options).dialogue
}

/**
 * Segment timing result with extension info for freeze-frame
 */
export interface SegmentTimingResult {
  segmentIndex: number
  startTime: number
  endTime: number
  baseDuration: number      // Original segment duration
  displayDuration: number   // Actual display duration (may be extended)
  isExtended: boolean       // True if segment was extended for longer audio
  extensionReason?: 'narration' | 'dialogue'
  // LML Elastic Segment Fields
  lmlMode?: SegmentDynamicsMode
  lmlExtension?: number           // Extension seconds for this segment
  cumulativeOffset?: number       // Cumulative offset from all prior extensions
  visualEffect?: LMLVisualEffect  // Visual effect during extension
  audioOverrun?: number           // How much audio exceeds base video duration
}

/**
 * Calculate segment display timing for a specific language.
 * 
 * This function determines when each segment should display, extending
 * the last segment of an audio section when the audio is longer than baseline.
 * 
 * Example: English narration covers segments 0-2 (19.6s). Thai narration is 24s.
 * Segment 2's displayDuration will be extended by 4.4s (freeze-frame effect).
 * 
 * @param segments - Array of scene segments with baselineDuration
 * @param audioTracks - Audio tracks from buildAudioTracksWithBaselineTiming
 * @returns Array of segment timings with extension info
 */
export function calculateSegmentTimingForLanguage(
  segments: Array<{ duration: number; segmentIndex?: number }>,
  audioTracks: AudioTracksDataV2
): SegmentTimingResult[] {
  const results: SegmentTimingResult[] = []
  
  if (!segments || segments.length === 0) {
    return results
  }
  
  const narrClip = findMergedNarrationClip(audioTracks)
  const narrationDelta = narrClip?.durationDelta || 0
  const narrationDuration = narrClip?.duration || 0
  const baselineNarrationDuration = narrClip?.baselineDuration || narrationDuration
  
  // Calculate cumulative segment times from baseline
  let cumulativeTime = 0
  const segmentTimes: Array<{ start: number; end: number; baseDuration: number }> = []
  
  segments.forEach((seg) => {
    const baseDuration = seg.duration || 0
    segmentTimes.push({
      start: cumulativeTime,
      end: cumulativeTime + baseDuration,
      baseDuration,
    })
    cumulativeTime += baseDuration
  })
  
  // Find which segment the baseline narration ends in
  let narrationEndSegmentIndex = -1
  if (baselineNarrationDuration > 0) {
    for (let i = 0; i < segmentTimes.length; i++) {
      const seg = segmentTimes[i]
      if (baselineNarrationDuration <= seg.end) {
        narrationEndSegmentIndex = i
        break
      }
    }
    // If narration extends beyond all segments, last segment is the anchor
    if (narrationEndSegmentIndex === -1 && segmentTimes.length > 0) {
      narrationEndSegmentIndex = segmentTimes.length - 1
    }
  }
  
  // Calculate display timing for each segment
  let displayCursor = 0
  
  segments.forEach((seg, idx) => {
    const baseDuration = seg.duration || 0
    let displayDuration = baseDuration
    let isExtended = false
    let extensionReason: 'narration' | 'dialogue' | undefined
    
    // If this segment is where baseline narration ends, AND target narration is longer,
    // extend this segment by the delta (freeze-frame until narration completes)
    if (idx === narrationEndSegmentIndex && narrationDelta > 0) {
      displayDuration = baseDuration + narrationDelta
      isExtended = true
      extensionReason = 'narration'
    }
    
    results.push({
      segmentIndex: seg.segmentIndex ?? idx,
      startTime: displayCursor,
      endTime: displayCursor + displayDuration,
      baseDuration,
      displayDuration,
      isExtended,
      extensionReason,
    })
    
    displayCursor += displayDuration
  })
  
  // Handle dialogue extensions (for segments that contain dialogue)
  // Each dialogue clip is associated with a segment (dialogueIndex + narration segments offset)
  // If dialogue is longer than baseline, extend that segment
  audioTracks.dialogue.forEach((dialogueClip) => {
    const durationDelta = dialogueClip.durationDelta || 0
    const di = dialogueClip.dialogueIndex
    if (durationDelta > 0 && di !== undefined && di >= 0) {
      // Dialogue segments typically start after narration segments
      // The mapping is: segment (narrationEndSegmentIndex + 1 + dialogueIndex)
      // But this depends on scene structure. For now, we extend based on timing.
      
      const dialogueStart = dialogueClip.startTime
      
      // Find which segment this dialogue starts in
      for (let i = 0; i < results.length; i++) {
        const segResult = results[i]
        // Check if dialogue starts within this segment's display window
        if (dialogueStart >= segResult.startTime && dialogueStart < segResult.endTime) {
          // Extend this segment by the dialogue delta (if not already extended more)
          if (!segResult.isExtended) {
            segResult.displayDuration += durationDelta
            segResult.endTime += durationDelta
            segResult.isExtended = true
            segResult.extensionReason = 'dialogue'
            
            // Shift all subsequent segments
            for (let j = i + 1; j < results.length; j++) {
              results[j].startTime += durationDelta
              results[j].endTime += durationDelta
            }
          }
          break
        }
      }
    }
  })
  
  return results
}

/**
 * Check if user has overridden timing for a specific language.
 * Returns true if the scene has language-specific timing overrides stored.
 */
export function hasLanguageTimingOverride(scene: any, language: string): boolean {
  // Check for user timing overrides stored in scene metadata
  return scene?.audioTimingOverrides?.[language] != null
}

/**
 * Reset timing overrides for a language back to baseline.
 * This function returns the data needed to update the scene - it does NOT mutate the scene.
 * 
 * @param scene - The scene object
 * @param language - The language to reset
 * @returns Object with audioTimingOverrides update, or null if no override exists
 */
export function getResetTimingOverrideData(
  scene: any, 
  language: string
): { audioTimingOverrides: Record<string, null> } | null {
  if (!hasLanguageTimingOverride(scene, language)) {
    return null
  }
  
  return {
    audioTimingOverrides: {
      [language]: null,  // Clear the override for this language
    }
  }
}

// ============================================================================
// LANGUAGE PLAYBACK OFFSET SYSTEM
// ============================================================================

/**
 * Get the playback offset for a specific language.
 * 
 * Playback offset extends each segment's display duration for translated audio.
 * Example: Thai audio is 2x longer than English, so user sets +2s offset.
 * Each segment displays 2 seconds longer when viewing Thai.
 * 
 * English (baseline) always has 0 offset.
 * 
 * @param scene - Scene object with optional languagePlaybackOffsets
 * @param language - ISO language code (e.g., 'th', 'es')
 * @returns Offset in seconds (default: 0)
 */
export function getLanguagePlaybackOffset(scene: any, language: string): number {
  // English is always baseline (no offset)
  if (language === 'en') return 0
  
  return scene?.languagePlaybackOffsets?.[language] ?? 0
}

/**
 * Calculate suggested playback offset based on audio duration delta.
 * 
 * Compares total audio duration between target and baseline language,
 * then divides by segment count to suggest per-segment offset.
 * 
 * @param scene - Scene with audio data
 * @param targetLanguage - Language to calculate offset for
 * @param baselineLanguage - Reference language (default: 'en')
 * @returns Suggested offset in seconds
 */
export function calculateSuggestedOffset(
  scene: any,
  targetLanguage: string,
  baselineLanguage: string = 'en'
): number {
  if (targetLanguage === baselineLanguage) return 0
  
  // Get narration durations
  const baselineNarration = scene?.narrationAudio?.[baselineLanguage]?.duration || 0
  const targetNarration = scene?.narrationAudio?.[targetLanguage]?.duration || 0
  
  // Get dialogue durations
  const baselineDialogue = (scene?.dialogueAudio?.[baselineLanguage] || [])
    .reduce((sum: number, d: any) => sum + (d?.duration || 0), 0)
  const targetDialogue = (scene?.dialogueAudio?.[targetLanguage] || [])
    .reduce((sum: number, d: any) => sum + (d?.duration || 0), 0)
  
  // Total duration delta
  const baselineTotal = baselineNarration + baselineDialogue
  const targetTotal = targetNarration + targetDialogue
  const totalDelta = targetTotal - baselineTotal
  
  // If target is shorter or same, no offset needed
  if (totalDelta <= 0) return 0
  
  // Get segment count
  const segmentCount = scene?.segments?.length || 1
  
  // Suggested offset = delta / segments (distribute evenly)
  const suggestedOffset = totalDelta / segmentCount
  
  // Round to nearest 0.5s for cleaner UX
  return Math.round(suggestedOffset * 2) / 2
}

/**
 * Apply playback offset to segment durations.
 * 
 * Used during animatic playback to extend segment display times
 * for languages with longer audio.
 * 
 * @param segments - Array of segments with duration
 * @param offset - Per-segment offset in seconds
 * @returns Segments with adjusted durations
 */
export function applyPlaybackOffsetToSegments<T extends { duration: number }>(
  segments: T[],
  offset: number
): T[] {
  if (offset === 0) return segments
  
  return segments.map(seg => ({
    ...seg,
    duration: seg.duration + offset,
  }))
}

/**
 * Calculate total scene duration with playback offset applied.
 * 
 * @param baseDuration - Original scene duration
 * @param segmentCount - Number of segments
 * @param offset - Per-segment offset
 * @returns Adjusted total duration
 */
export function calculateOffsetSceneDuration(
  baseDuration: number,
  segmentCount: number,
  offset: number
): number {
  return baseDuration + (segmentCount * offset)
}

/**
 * Build complete timeline audio state from scene data.
 * Derives all languages and their audio tracks.
 */
export function buildTimelineAudioState(
  scene: any,
  selectedLanguage: string = 'en'
): TimelineAudioState {
  const availableLanguages = detectAvailableLanguages(scene)
  
  // Ensure selected language is available, fallback to first available
  const effectiveLanguage = availableLanguages.includes(selectedLanguage)
    ? selectedLanguage
    : availableLanguages[0] || 'en'
  
  // Build tracks for all available languages
  const tracks: MultiLanguageAudioTracks = {}
  availableLanguages.forEach(lang => {
    tracks[lang] = buildAudioTracksForLanguage(scene, lang, {
      packDialogueToSegmentTimeline: true,
    })
  })
  
  // Calculate hash from the selected language's tracks
  const audioHash = hashAudioUrls(tracks[effectiveLanguage] || null)
  
  return {
    selectedLanguage: effectiveLanguage,
    availableLanguages,
    tracks,
    audioHash,
  }
}

/**
 * Get the current language's audio tracks from timeline state.
 * Returns empty tracks if language not available.
 */
export function getCurrentLanguageTracks(state: TimelineAudioState): AudioTracksDataV2 {
  return state.tracks[state.selectedLanguage] || {
    voiceover: null,
    description: null,
    dialogue: [],
    music: null,
    musicCues: [],
    sfx: [],
  }
}

/**
 * Convert V2 tracks to flat clip array for timeline rendering.
 * Only includes clips with valid URLs.
 */
export function flattenAudioTracks(tracks: AudioTracksDataV2): AudioTrackClipV2[] {
  const clips: AudioTrackClipV2[] = []
  
  if (tracks.voiceover?.url) clips.push(tracks.voiceover)
  if (tracks.description?.url) clips.push(tracks.description)
  
  tracks.dialogue.forEach(clip => {
    if (clip.url) clips.push(clip)
  })
  
  if (tracks.music?.url) clips.push(tracks.music)

  tracks.musicCues?.forEach(clip => {
    if (clip.url) clips.push(clip)
  })
  
  tracks.sfx.forEach(clip => {
    if (clip.url) clips.push(clip)
  })
  
  return clips
}

/**
 * Check if any audio clips exist for a given language
 */
export function hasAudioForLanguage(tracks: AudioTracksDataV2): boolean {
  if (tracks.voiceover?.url) return true
  if (tracks.description?.url) return true
  if (tracks.dialogue.some(d => d.url)) return true
  if (tracks.music?.url) return true
  if (tracks.sfx.some(s => s.url)) return true
  return false
}

// ============================================================================
// SEQUENTIAL ALIGNMENT SYSTEM
// ============================================================================


/**
 * Represents an audio clip for sequential alignment
 */
export interface AlignmentClip {
  id: string
  type: 'narration' | 'sfx' | 'dialogue' | 'music'
  url: string
  duration: number        // Actual duration from audio file
  originalStartTime?: number  // Original position (for reference)
  label?: string
  isMuted?: boolean       // Whether this clip is muted
  sfxIndex?: number       // Original index in SFX array
  dialogueIndex?: number  // Original index in dialogue array
}

/**
 * Result of sequential alignment calculation
 */
export interface AlignmentResult {
  clips: Array<AlignmentClip & { startTime: number }>
  totalDuration: number   // Total scene duration including buffers
  musicDuration: number   // Calculated music duration (totalDuration + buffer)
}

/**
 * Calculate sequential alignment for audio clips.
 * 
 * Sequence: Narration → interleaved SFX/Dialogue → remaining items → Music spans all
 * 
 * @param narration - Narration clip (optional)
 * @param sfxClips - Array of SFX clips
 * @param dialogueClips - Array of dialogue clips
 * @param mutedClipIds - Set of clip IDs that are muted (will be skipped in alignment)
 * @returns AlignmentResult with calculated start times
 */
export function calculateSequentialAlignment(
  narration: AlignmentClip | null,
  sfxClips: AlignmentClip[],
  dialogueClips: AlignmentClip[],
  mutedClipIds: Set<string> = new Set()
): AlignmentResult {
  const { NARRATION_BUFFER, INTER_CLIP_BUFFER, MUSIC_END_BUFFER } = AUDIO_ALIGNMENT_BUFFERS
  
  const result: Array<AlignmentClip & { startTime: number }> = []
  let cursor = 0
  
  // 1. Narration starts at 0s (if not muted)
  if (narration && narration.url && !mutedClipIds.has(narration.id)) {
    const narrationWithTime = {
      ...narration,
      startTime: 0,
      isMuted: false,
    }
    result.push(narrationWithTime)
    cursor = narration.duration + NARRATION_BUFFER
  } else if (narration && mutedClipIds.has(narration.id)) {
    // Muted narration: keep at position 0 but don't advance cursor
    result.push({
      ...narration,
      startTime: 0,
      isMuted: true,
    })
  }
  
  // 2. Interleave SFX and Dialogue
  // Pattern: SFX1 → Dialogue1 → SFX2 → Dialogue2 → ...
  const maxPairs = Math.max(sfxClips.length, dialogueClips.length)
  
  for (let i = 0; i < maxPairs; i++) {
    // Process SFX at index i
    if (i < sfxClips.length) {
      const sfx = sfxClips[i]
      if (sfx.url) {
        const isMuted = mutedClipIds.has(sfx.id)
        if (!isMuted) {
          result.push({
            ...sfx,
            startTime: cursor,
            isMuted: false,
          })
          cursor += sfx.duration + INTER_CLIP_BUFFER
        } else {
          // Muted SFX: show at current cursor position but don't advance
          result.push({
            ...sfx,
            startTime: cursor,
            isMuted: true,
          })
        }
      }
    }
    
    // Process Dialogue at index i
    if (i < dialogueClips.length) {
      const dialogue = dialogueClips[i]
      if (dialogue.url) {
        const isMuted = mutedClipIds.has(dialogue.id)
        if (!isMuted) {
          result.push({
            ...dialogue,
            startTime: cursor,
            isMuted: false,
          })
          cursor += dialogue.duration + INTER_CLIP_BUFFER
        } else {
          // Muted dialogue: show at current cursor position but don't advance
          result.push({
            ...dialogue,
            startTime: cursor,
            isMuted: true,
          })
        }
      }
    }
  }
  
  // 3. Calculate total duration and music duration
  const totalDuration = cursor > 0 ? cursor : 10  // Minimum 10s scene
  const musicDuration = totalDuration + MUSIC_END_BUFFER
  
  return {
    clips: result,
    totalDuration,
    musicDuration,
  }
}

/**
 * Apply sequential alignment to scene audio data.
 * Returns updated audio arrays with new startTime values.
 * 
 * @param scene - The scene object containing audio data
 * @param language - The language to apply alignment for
 * @param mutedClipIds - Set of clip IDs that are muted
 * @returns Object with updated narration, dialogue, sfx, and music timing
 */
export function applySequentialAlignmentToScene(
  scene: any,
  language: string = 'en',
  mutedClipIds: Set<string> = new Set()
): {
  narrationStartTime: number
  narrationDuration: number
  dialogueTimings: Array<{ index: number; startTime: number; duration: number }>
  sfxTimings: Array<{ index: number; startTime: number; duration: number }>
  musicStartTime: number
  musicDuration: number
  totalDuration: number
} {
  // Extract narration (skip ghost / duplicate-description standalone tracks)
  const narrationUrl = resolveStandaloneNarrationUrl(scene, language)
  const narrationAudio = scene.narrationAudio?.[language] || scene.narrationAudio?.en
  const narrationDuration = narrationAudio?.duration || scene.narrationDuration || 0
  
  const narration: AlignmentClip | null = narrationUrl ? {
    id: 'narration',
    type: 'narration',
    url: narrationUrl,
    duration: narrationDuration,
    label: 'Narration',
  } : null
  
  // Extract SFX clips
  const sfxClips: AlignmentClip[] = []
  const sfxAudioArray = scene.sfxAudio || []
  const sfxDefArray = scene.sfx || []
  
  for (let i = 0; i < Math.max(sfxAudioArray.length, sfxDefArray.length); i++) {
    const url = sfxAudioArray[i]
    const sfxDef = sfxDefArray[i] || {}
    if (url) {
      sfxClips.push({
        id: `sfx-${i}`,
        type: 'sfx',
        url,
        duration: sfxDef.duration || 2,
        label: typeof sfxDef === 'string' ? sfxDef.slice(0, 20) : (sfxDef.description?.slice(0, 20) || `SFX ${i + 1}`),
        sfxIndex: i,
      })
    }
  }
  
  // Extract dialogue clips
  const dialogueClips: AlignmentClip[] = []
  const dialogueAudioArray = scene.dialogueAudio?.[language] || scene.dialogueAudio?.en || []
  
  if (Array.isArray(dialogueAudioArray)) {
    dialogueAudioArray.forEach((audio: any, i: number) => {
      if (audio?.audioUrl) {
        dialogueClips.push({
          id: `dialogue-${i}`,
          type: 'dialogue',
          url: audio.audioUrl,
          duration: audio.duration || 3,
          label: audio.character || `Line ${i + 1}`,
          dialogueIndex: audio.dialogueIndex ?? i,
        })
      }
    })
  }
  
  // Calculate alignment
  const alignment = calculateSequentialAlignment(narration, sfxClips, dialogueClips, mutedClipIds)
  
  // Build result
  const dialogueTimings: Array<{ index: number; startTime: number; duration: number }> = []
  const sfxTimings: Array<{ index: number; startTime: number; duration: number }> = []
  let narrationStartTime = 0
  
  for (const clip of alignment.clips) {
    if (clip.type === 'narration' && !clip.isMuted) {
      narrationStartTime = clip.startTime
    } else if (clip.type === 'dialogue' && clip.dialogueIndex !== undefined) {
      dialogueTimings.push({
        index: clip.dialogueIndex,
        startTime: clip.startTime,
        duration: clip.duration,
      })
    } else if (clip.type === 'sfx' && clip.sfxIndex !== undefined) {
      sfxTimings.push({
        index: clip.sfxIndex,
        startTime: clip.startTime,
        duration: clip.duration,
      })
    }
  }
  
  return {
    narrationStartTime,
    narrationDuration,
    dialogueTimings,
    sfxTimings,
    musicStartTime: 0,
    musicDuration: alignment.musicDuration,
    totalDuration: alignment.totalDuration,
  }
}

// ============================================================================
// LEAN MULTI-LANGUAGE (LML) ELASTIC SEGMENT SYSTEM
// ============================================================================

/**
 * Calculate segment dynamics for a single segment.
 * 
 * Core LML decision function that classifies a segment as:
 * - EXACT: Audio fits within video duration (no extension needed)
 * - SMART_PAD: Audio overruns by ≤ threshold (minor visual hold, no effects)
 * - FREEZE_EXTEND: Audio overruns by > threshold (freeze last frame + Ken Burns)
 * 
 * @param videoDuration - Base video segment duration in seconds
 * @param audioDuration - Actual audio duration for this segment in seconds
 * @param config - LML configuration (thresholds, scales, limits)
 * @returns SegmentDynamicsResult with mode, extension, and visual effect
 */
export function calculateSegmentDynamics(
  videoDuration: number,
  audioDuration: number,
  segmentIndex: number = 0,
  cumulativeOffset: number = 0,
  config: LMLConfig = DEFAULT_LML_CONFIG
): SegmentDynamicsResult {
  const audioOverrun = audioDuration - videoDuration
  
  // EXACT: Audio fits within video (or is shorter)
  if (audioOverrun <= 0) {
    return {
      segmentIndex,
      mode: 'EXACT',
      extension: 0,
      cumulativeOffset,
      visualEffect: { type: 'none', scale: [1.0, 1.0], duration: 0 },
      baseDuration: videoDuration,
      displayDuration: videoDuration,
      audioOverrun,
      applyGainRampDown: false,
    }
  }
  
  // Cap extension at max allowed
  const cappedExtension = Math.min(audioOverrun, config.maxExtensionPerSegment)
  
  // SMART_PAD: Minor overrun ≤ threshold — just hold, no visual effect
  if (audioOverrun <= config.smartPadThreshold) {
    return {
      segmentIndex,
      mode: 'SMART_PAD',
      extension: cappedExtension,
      cumulativeOffset,
      visualEffect: { type: 'none', scale: [1.0, 1.0], duration: cappedExtension },
      baseDuration: videoDuration,
      displayDuration: videoDuration + cappedExtension,
      audioOverrun,
      applyGainRampDown: true,
    }
  }
  
  // FREEZE_EXTEND: Significant overrun — freeze last frame + Ken Burns micro-zoom
  return {
    segmentIndex,
    mode: 'FREEZE_EXTEND',
    extension: cappedExtension,
    cumulativeOffset,
    visualEffect: {
      type: 'kenburns',
      scale: [1.0, config.kenBurnsEndScale],
      duration: cappedExtension,
    },
    baseDuration: videoDuration,
    displayDuration: videoDuration + cappedExtension,
    audioOverrun,
    applyGainRampDown: true,
  }
}

/**
 * Analyze an entire scene's LML dynamics for a specific language.
 * 
 * Builds audio tracks with baseline timing, then calculates per-segment
 * dynamics with cumulative offsets for the anchor point matrix.
 * 
 * Anchor Point Formula: T = (SegmentIndex × BaseDuration) + Σ(PreviousExtensions)
 * 
 * @param scene - Scene object with audio data
 * @param segments - Array of scene segments with timing
 * @param targetLanguage - Language to analyze
 * @param baselineLanguage - Reference language (default: auto-detect)
 * @param config - LML configuration
 * @returns Complete scene LML analysis
 */
export function analyzeSceneLML(
  scene: any,
  segments: Array<{ segmentId?: string; startTime: number; endTime: number; sequenceIndex?: number }>,
  targetLanguage: string,
  baselineLanguage?: string,
  config: LMLConfig = DEFAULT_LML_CONFIG
): SceneLMLAnalysis {
  const effectiveBaseline = baselineLanguage || determineBaselineLanguage(scene)
  
  // Build audio tracks with baseline timing to get duration deltas
  const audioTracks = buildAudioTracksWithBaselineTiming(
    scene, targetLanguage, effectiveBaseline
  )
  
  // Calculate segment timing (existing function) to get extension info
  const segmentInputs = segments.map((seg, idx) => ({
    duration: seg.endTime - seg.startTime,
    segmentIndex: seg.sequenceIndex ?? idx,
  }))
  
  const timingResults = calculateSegmentTimingForLanguage(segmentInputs, audioTracks)
  
  // Now calculate LML dynamics per segment with cumulative offsets
  const segmentDynamics: SegmentDynamicsResult[] = []
  let cumulativeOffset = 0
  let totalExtension = 0
  const modeCounts: Record<SegmentDynamicsMode, number> = {
    'EXACT': 0,
    'SMART_PAD': 0,
    'FREEZE_EXTEND': 0,
  }
  
  segments.forEach((seg, idx) => {
    const baseDuration = seg.endTime - seg.startTime
    const timingResult = timingResults[idx]
    
    // The audio overrun for this segment comes from the timing result
    const audioOverrun = timingResult
      ? timingResult.displayDuration - timingResult.baseDuration
      : 0
    
    // The effective audio duration is baseDuration + audioOverrun
    const effectiveAudioDuration = baseDuration + audioOverrun
    
    const dynamics = calculateSegmentDynamics(
      baseDuration,
      effectiveAudioDuration,
      seg.sequenceIndex ?? idx,
      cumulativeOffset,
      config
    )
    
    // Update cumulative offset for next segment's anchor point
    cumulativeOffset += dynamics.extension
    totalExtension += dynamics.extension
    modeCounts[dynamics.mode]++
    
    segmentDynamics.push(dynamics)
  })
  
  // Calculate total scene duration with all extensions
  const baseTotalDuration = segments.reduce(
    (sum, seg) => sum + (seg.endTime - seg.startTime), 0
  )
  
  return {
    language: targetLanguage,
    segmentDynamics,
    totalDuration: baseTotalDuration + totalExtension,
    totalExtension,
    modeCounts,
    hasFreeze: modeCounts['FREEZE_EXTEND'] > 0,
  }
}

/**
 * Enhance SegmentTimingResults with LML dynamics data.
 * 
 * Takes existing timing results from calculateSegmentTimingForLanguage
 * and augments them with LML mode, visual effects, and cumulative offsets.
 * 
 * @param timingResults - Results from calculateSegmentTimingForLanguage
 * @param config - LML configuration
 * @returns Enhanced timing results with LML fields populated
 */
export function enhanceTimingWithLML(
  timingResults: SegmentTimingResult[],
  config: LMLConfig = DEFAULT_LML_CONFIG
): SegmentTimingResult[] {
  let cumulativeOffset = 0
  
  return timingResults.map(result => {
    const audioOverrun = result.displayDuration - result.baseDuration
    
    let lmlMode: SegmentDynamicsMode = 'EXACT'
    let visualEffect: LMLVisualEffect = { type: 'none', scale: [1.0, 1.0], duration: 0 }
    
    if (audioOverrun > config.smartPadThreshold) {
      lmlMode = 'FREEZE_EXTEND'
      visualEffect = {
        type: 'kenburns',
        scale: [1.0, config.kenBurnsEndScale],
        duration: audioOverrun,
      }
    } else if (audioOverrun > 0) {
      lmlMode = 'SMART_PAD'
      visualEffect = { type: 'none', scale: [1.0, 1.0], duration: audioOverrun }
    }
    
    const enhanced: SegmentTimingResult = {
      ...result,
      lmlMode,
      lmlExtension: audioOverrun > 0 ? audioOverrun : 0,
      cumulativeOffset,
      visualEffect,
      audioOverrun,
    }
    
    cumulativeOffset += (audioOverrun > 0 ? audioOverrun : 0)
    
    return enhanced
  })
}

/**
 * Get the anchor point (absolute start time) for a segment in a specific language.
 * 
 * Formula: T = (SegmentIndex × BaseDuration) + Σ(PreviousExtensions)
 * 
 * This is the hard anchor that ensures each segment starts at exactly
 * the right time regardless of previous segment extensions.
 * 
 * @param segmentIndex - Index of the segment
 * @param segmentDynamics - Array of all segment dynamics for this language
 * @returns Absolute start time in seconds
 */
export function getSegmentAnchorPoint(
  segmentIndex: number,
  segmentDynamics: SegmentDynamicsResult[]
): number {
  let anchorTime = 0
  
  for (let i = 0; i < segmentIndex && i < segmentDynamics.length; i++) {
    anchorTime += segmentDynamics[i].displayDuration
  }
  
  return anchorTime
}
