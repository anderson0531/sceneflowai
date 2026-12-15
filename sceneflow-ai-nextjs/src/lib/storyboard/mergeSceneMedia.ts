/**
 * Preserve storyboard image fields when merging stale/partial scene snapshots.
 *
 * NOTE: This module must NOT import from '@/lib/audio/cleanupAudio' — that creates a
 * runtime circular dependency (cleanupAudio imports mergeScenePreservingMedia from here),
 * which Turbopack scope-hoists into a "Cannot access X before initialization" TDZ crash.
 * mergeExpressOrchestratedScenes (the only consumer that needed the audio merge) now lives
 * in cleanupAudio.ts instead.
 */

import { storedStillDirectionKeyMatches } from '@/lib/script/beatDirectionFingerprint'
import type { BeatDirection } from '@/lib/script/segmentTypes'
import {
  BEAT_ACTION_START_STILL_SLOT,
  BEAT_END_STILL_SLOT,
  BEAT_START_STILL_SLOT,
  CUSTOM_FRAME_STILL_SLOT,
  DIALOGUE_STILL_SLOT,
  SCENE_STILL_SLOT,
  isUsableMediaUrl,
  mediaBlobUrlTimestamp,
  mergeStillSlot,
  pickCurrentMediaUrl,
} from '@/lib/storyboard/mediaVersions'
import { pickNewerPolishAnalysis } from '@/lib/script/scenePolish/formatPolishBeats'
import { mergeVoiceAudioMapsByLineId } from '@/lib/storyboard/mergeVoiceAudioMaps'

export const isValidStoryboardMediaUrl = isUsableMediaUrl
export const storyboardBlobUrlTimestamp = mediaBlobUrlTimestamp

const DIALOGUE_STORYBOARD_PROMPT_KEYS = ['storyboardImagePrompt'] as const

/**
 * `storyboardImagePrompt` and `storyboardImagePromptDirectionKey` are resolved
 * as a pair by `pickStillPromptPair`, not here: picking them independently let
 * a stale prompt keep a current key, which then reads as up to date forever.
 */
const BEAT_STORYBOARD_PROMPT_KEYS = [
  'storyboardStartImagePrompt',
  'storyboardEndImagePrompt',
] as const

const STILL_PROMPT_KEY = 'storyboardImagePrompt'
const STILL_PROMPT_DIRECTION_KEY = 'storyboardImagePromptDirectionKey'
const STILL_IMAGE_DIRECTION_KEY = 'storyboardImageDirectionKey'
const STILL_IMAGE_CONTENT_KEY = 'storyboardImageContentKey'

const SCENE_IMAGE_PROMPT_KEYS = ['imagePrompt'] as const
const CUSTOM_FRAME_PROMPT_KEYS = ['imagePrompt'] as const

function pickMediaUrl(incoming: unknown, canonical: unknown): string | undefined {
  return pickCurrentMediaUrl(incoming, canonical)
}

/** Prefer incoming when valid; keep canonical when incoming is empty/deferred. */
export function resolvePreferredStoryboardUrl(
  urlA?: unknown,
  urlB?: unknown
): string | undefined {
  return pickCurrentMediaUrl(urlA, urlB)
}

function pickPromptText(incoming: unknown, canonical: unknown): string | undefined {
  const inc = typeof incoming === 'string' && incoming.trim() ? incoming.trim() : undefined
  const can = typeof canonical === 'string' && canonical.trim() ? canonical.trim() : undefined
  return inc ?? can
}

function mergeMediaFields(
  merged: Record<string, unknown>,
  incoming: Record<string, unknown>,
  canonical: Record<string, unknown>,
  urlKeys: readonly string[],
  promptKeys: readonly string[]
): void {
  for (const key of urlKeys) {
    const next = pickMediaUrl(incoming[key], canonical[key])
    if (next) merged[key] = next
    else delete merged[key]
  }
  for (const key of promptKeys) {
    const next = pickPromptText(incoming[key], canonical[key])
    if (next) merged[key] = next
    else delete merged[key]
  }
}

function mergeDialogueLineMedia(canonLine: any, incomingLine: any): any {
  if (!incomingLine) return canonLine
  if (!canonLine) return incomingLine

  const merged = { ...incomingLine }
  mergeStillSlot(merged, incomingLine, canonLine, DIALOGUE_STILL_SLOT)
  mergeMediaFields(
    merged,
    incomingLine,
    canonLine,
    ['storyboardImageGcsPath'],
    DIALOGUE_STORYBOARD_PROMPT_KEYS
  )
  return merged
}

/** Mirrors beatContentFingerprint in beatMigration.ts (inline to avoid circular imports). */
function beatContentChanged(canonBeat: any, incomingBeat: any): boolean {
  const norm = (b: any) =>
    b?.kind === 'action'
      ? `action|${(b?.actionDescription ?? '').trim()}`
      : `${b?.kind}|${(b?.character ?? '').trim().toUpperCase()}|${(b?.line ?? '').trim()}`
  return norm(canonBeat) !== norm(incomingBeat)
}

function promptText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

/**
 * Resolve a beat's still prompt together with the direction key it was composed
 * from, preferring whichever side still describes the beat's direction.
 *
 * `pickPromptText` is `incoming ?? canonical`, and it ran per key. So a client
 * holding a snapshot from before a prompt was recomposed would overwrite the
 * fresh prompt *and* stamp its own outdated key over the fresh one — leaving a
 * beat that reads as current while carrying wording from an older composer.
 * That is how a scene ended up with half its frame prompts refreshed.
 *
 * The pair moves as a unit so a prompt can never be stored under a key it was
 * not composed under.
 */
function pickStillPromptPair(
  incomingBeat: Record<string, unknown>,
  canonBeat: Record<string, unknown>,
  direction: unknown
): { prompt?: string; directionKey?: unknown } {
  const incPrompt = promptText(incomingBeat[STILL_PROMPT_KEY])
  const canPrompt = promptText(canonBeat[STILL_PROMPT_KEY])

  const incoming = {
    prompt: incPrompt,
    directionKey: incomingBeat[STILL_PROMPT_DIRECTION_KEY],
  }
  const canonical = {
    prompt: canPrompt,
    directionKey: canonBeat[STILL_PROMPT_DIRECTION_KEY],
  }

  if (!incPrompt) return canonical
  if (!canPrompt) return incoming

  const beatDirection = (direction ?? undefined) as BeatDirection | undefined
  const incomingCurrent = storedStillDirectionKeyMatches(
    typeof incoming.directionKey === 'string' ? incoming.directionKey : undefined,
    beatDirection
  )
  const canonicalCurrent = storedStillDirectionKeyMatches(
    typeof canonical.directionKey === 'string' ? canonical.directionKey : undefined,
    beatDirection
  )

  if (canonicalCurrent && !incomingCurrent) return canonical
  return incoming
}

function pickBeatImageStamp(
  incomingBeat: Record<string, unknown>,
  canonBeat: Record<string, unknown>,
  winnerUrl: string | undefined,
  beatDirection?: unknown
): { directionKey?: unknown; contentKey?: unknown } {
  const incUrl = isValidStoryboardMediaUrl(incomingBeat.storyboardImageUrl)
    ? String(incomingBeat.storyboardImageUrl).trim()
    : undefined
  const canUrl = isValidStoryboardMediaUrl(canonBeat.storyboardImageUrl)
    ? String(canonBeat.storyboardImageUrl).trim()
    : undefined
  let source = incomingBeat
  if (winnerUrl && canUrl === winnerUrl && incUrl !== winnerUrl) {
    source = canonBeat
  } else if (winnerUrl && canUrl === winnerUrl && incUrl === winnerUrl) {
    const incMatches = storedStillDirectionKeyMatches(
      typeof incomingBeat[STILL_IMAGE_DIRECTION_KEY] === 'string'
        ? (incomingBeat[STILL_IMAGE_DIRECTION_KEY] as string)
        : undefined,
      beatDirection
    )
    const canMatches = storedStillDirectionKeyMatches(
      typeof canonBeat[STILL_IMAGE_DIRECTION_KEY] === 'string'
        ? (canonBeat[STILL_IMAGE_DIRECTION_KEY] as string)
        : undefined,
      beatDirection
    )
    if (canMatches && !incMatches) {
      source = canonBeat
    }
  }
  return {
    directionKey: source[STILL_IMAGE_DIRECTION_KEY],
    contentKey: source[STILL_IMAGE_CONTENT_KEY],
  }
}

function mergeBeatMedia(canonBeat: any, incomingBeat: any): any {
  if (!incomingBeat) return canonBeat
  if (!canonBeat) return incomingBeat

  const merged = { ...incomingBeat }
  for (const promoKey of ['sourceSceneId', 'sourceBeatId', 'sourceSceneIndex', 'promoVideoUrl'] as const) {
    if (merged[promoKey] === undefined && canonBeat[promoKey] !== undefined) {
      merged[promoKey] = canonBeat[promoKey]
    }
  }
  mergeStillSlot(merged, incomingBeat, canonBeat, BEAT_START_STILL_SLOT)
  mergeStillSlot(merged, incomingBeat, canonBeat, BEAT_ACTION_START_STILL_SLOT)
  mergeStillSlot(merged, incomingBeat, canonBeat, BEAT_END_STILL_SLOT)
  mergeMediaFields(
    merged,
    incomingBeat,
    canonBeat,
    [
      'storyboardImageGcsPath',
      'storyboardStartImageGcsPath',
      'storyboardEndImageGcsPath',
    ],
    BEAT_STORYBOARD_PROMPT_KEYS
  )

  if (beatContentChanged(canonBeat, incomingBeat)) {
    // Keep version history, but do not re-attach a still that belongs to old prose.
    if (!isUsableMediaUrl(incomingBeat.storyboardImageUrl)) {
      delete merged.storyboardImageUrl
      delete merged.storyboardImageVersionId
      delete merged.storyboardImageReferenceStatus
      delete merged.storyboardImageReferenceReason
      delete merged.storyboardImageTier
    }
    if (!isUsableMediaUrl(incomingBeat.storyboardStartImageUrl)) {
      delete merged.storyboardStartImageUrl
      delete merged.storyboardStartImageVersionId
      delete merged.storyboardStartImageTier
    }
    if (!isUsableMediaUrl(incomingBeat.storyboardEndImageUrl)) {
      delete merged.storyboardEndImageUrl
      delete merged.storyboardEndImageVersionId
      delete merged.storyboardEndImageTier
    }
    return merged
  }

  const still = pickStillPromptPair(incomingBeat, canonBeat, merged.beatDirection)
  if (still.prompt) merged[STILL_PROMPT_KEY] = still.prompt
  else delete merged[STILL_PROMPT_KEY]
  if (still.directionKey !== undefined) {
    merged[STILL_PROMPT_DIRECTION_KEY] = still.directionKey
  } else {
    delete merged[STILL_PROMPT_DIRECTION_KEY]
  }

  const winnerUrl = isValidStoryboardMediaUrl(merged.storyboardImageUrl)
    ? String(merged.storyboardImageUrl).trim()
    : undefined
  const imageStamp = pickBeatImageStamp(incomingBeat, canonBeat, winnerUrl, merged.beatDirection)
  if (imageStamp.directionKey !== undefined) {
    merged[STILL_IMAGE_DIRECTION_KEY] = imageStamp.directionKey
  } else {
    delete merged[STILL_IMAGE_DIRECTION_KEY]
  }
  if (imageStamp.contentKey !== undefined) {
    merged[STILL_IMAGE_CONTENT_KEY] = imageStamp.contentKey
  } else {
    delete merged[STILL_IMAGE_CONTENT_KEY]
  }

  applyReferenceStatusForWinner(merged, incomingBeat, canonBeat, winnerUrl)

  return merged
}

function isReferenceStatus(value: unknown): value is 'pass' | 'drift' | 'miss' {
  return value === 'pass' || value === 'drift' || value === 'miss'
}

/** The band belongs to the still that won, not to whichever beat was spread first. */
function applyReferenceStatusForWinner(
  merged: Record<string, unknown>,
  incomingBeat: { storyboardImageUrl?: unknown; storyboardImageReferenceStatus?: unknown; storyboardImageReferenceReason?: unknown },
  canonBeat: { storyboardImageUrl?: unknown; storyboardImageReferenceStatus?: unknown; storyboardImageReferenceReason?: unknown },
  winnerUrl: string | undefined
): void {
  const incomingUrl = isValidStoryboardMediaUrl(incomingBeat.storyboardImageUrl)
    ? String(incomingBeat.storyboardImageUrl).trim()
    : undefined
  const canonUrl = isValidStoryboardMediaUrl(canonBeat.storyboardImageUrl)
    ? String(canonBeat.storyboardImageUrl).trim()
    : undefined
  const owner =
    winnerUrl &&
    incomingUrl === winnerUrl &&
    isReferenceStatus(incomingBeat.storyboardImageReferenceStatus)
      ? incomingBeat
      : winnerUrl &&
          canonUrl === winnerUrl &&
          isReferenceStatus(canonBeat.storyboardImageReferenceStatus)
        ? canonBeat
        : null
  const status = owner?.storyboardImageReferenceStatus
  if (isReferenceStatus(status)) {
    merged.storyboardImageReferenceStatus = status
    const reason = owner?.storyboardImageReferenceReason
    if (typeof reason === 'string' && reason.trim()) {
      merged.storyboardImageReferenceReason = reason.trim()
    } else {
      delete merged.storyboardImageReferenceReason
    }
    const ownerAny = owner as Record<string, unknown>
    for (const extraKey of [
      'storyboardImageReferenceDefectCategory',
      'storyboardImageReferenceRepairAction',
      'storyboardImageReferenceEditInstruction',
      'storyboardImageReferenceAuditedAt',
    ] as const) {
      if (ownerAny[extraKey] !== undefined) {
        merged[extraKey] = ownerAny[extraKey]
      } else {
        delete merged[extraKey]
      }
    }
    return
  }
  delete merged.storyboardImageReferenceStatus
  delete merged.storyboardImageReferenceReason
  delete merged.storyboardImageReferenceDefectCategory
  delete merged.storyboardImageReferenceRepairAction
  delete merged.storyboardImageReferenceEditInstruction
  delete merged.storyboardImageReferenceAuditedAt
}

function mergeBeatsArray(
  canonBeats: any[] | undefined,
  incomingBeats: any[] | undefined
): any[] | undefined {
  if (!Array.isArray(incomingBeats) || incomingBeats.length === 0) {
    return Array.isArray(canonBeats) && canonBeats.length > 0 ? canonBeats : incomingBeats
  }
  if (!Array.isArray(canonBeats) || canonBeats.length === 0) return incomingBeats

  const canonById = new Map<string, any>()
  for (const beat of canonBeats) {
    if (beat?.beatId) canonById.set(beat.beatId, beat)
  }

  return incomingBeats.map((incomingBeat, idx) => {
    const canonBeat =
      (incomingBeat?.beatId && canonById.get(incomingBeat.beatId)) || canonBeats[idx]
    return mergeBeatMedia(canonBeat, incomingBeat)
  })
}

function mergeStoryboardFrames(canonFrames: any[] | undefined, incomingFrames: any[] | undefined): any[] | undefined {
  if (!Array.isArray(incomingFrames) || incomingFrames.length === 0) {
    return Array.isArray(canonFrames) && canonFrames.length > 0 ? canonFrames : incomingFrames
  }
  if (!Array.isArray(canonFrames) || canonFrames.length === 0) return incomingFrames

  const canonById = new Map<string, any>()
  for (const frame of canonFrames) {
    if (frame?.id) canonById.set(frame.id, frame)
  }

  return incomingFrames.map((incomingFrame, idx) => {
    const canonFrame =
      (incomingFrame?.id && canonById.get(incomingFrame.id)) || canonFrames[idx]
    if (!canonFrame) return incomingFrame

    const merged = { ...incomingFrame }
    mergeStillSlot(merged, incomingFrame, canonFrame, CUSTOM_FRAME_STILL_SLOT)
    mergeMediaFields(
      merged,
      incomingFrame,
      canonFrame,
      ['imageGcsPath'],
      CUSTOM_FRAME_PROMPT_KEYS
    )
    return merged
  })
}

function getDialogueAudioEntryUrl(entry: any): string | undefined {
  const url = entry?.audioUrl ?? entry?.url
  if (typeof url !== 'string' || !url.trim()) return undefined
  return url.trim()
}

function isManualUploadAudioUrl(url: string): boolean {
  return url.includes('/uploads/default/')
}

/** Prefer newer blob timestamp; manual uploads beat legacy dialogue paths on ties. */
export function pickDialogueAudioEntry(incoming: any, canonical: any): any {
  if (!incoming) return canonical
  if (!canonical) return incoming

  const incUrl = getDialogueAudioEntryUrl(incoming)
  const canUrl = getDialogueAudioEntryUrl(canonical)

  if (incUrl && canUrl) {
    const ti = storyboardBlobUrlTimestamp(incUrl)
    const tc = storyboardBlobUrlTimestamp(canUrl)
    if (ti && tc && ti !== tc) {
      return ti > tc ? { ...incoming, audioUrl: incUrl } : { ...canonical, audioUrl: canUrl }
    }
    const incManual = isManualUploadAudioUrl(incUrl)
    const canManual = isManualUploadAudioUrl(canUrl)
    if (incManual && !canManual) return { ...incoming, audioUrl: incUrl }
    if (canManual && !incManual) return { ...canonical, audioUrl: canUrl }
  }
  if (incUrl) return { ...incoming, audioUrl: incUrl }
  if (canUrl) return { ...canonical, audioUrl: canUrl }
  return { ...incoming }
}

function dialogueAudioEntryKeys(entry: any, arrayIndex: number): string[] {
  const keys: string[] = []
  if (typeof entry?.lineId === 'string' && entry.lineId.trim()) {
    keys.push(`line:${entry.lineId.trim()}`)
  }
  if (typeof entry?.dialogueIndex === 'number' && Number.isFinite(entry.dialogueIndex)) {
    keys.push(`idx:${entry.dialogueIndex}`)
  }
  if (keys.length === 0) keys.push(`pos:${arrayIndex}`)
  return keys
}

function mergeDialogueAudioArrays(canonArr: any[], incomingArr: any[]): any[] {
  const entryByKey = new Map<string, any>()
  const keyOrder: string[] = []

  const upsert = (entry: any, arrayIndex: number) => {
    const keys = dialogueAudioEntryKeys(entry, arrayIndex)
    let merged = entry
    for (const key of keys) {
      if (entryByKey.has(key)) {
        merged = pickDialogueAudioEntry(entry, entryByKey.get(key))
      }
    }
    for (const key of keys) {
      if (!entryByKey.has(key)) keyOrder.push(key)
      entryByKey.set(key, merged)
    }
  }

  canonArr.forEach((entry, i) => {
    if (entry) upsert(entry, i)
  })
  incomingArr.forEach((entry, i) => {
    if (entry) upsert(entry, i)
  })

  const seen = new Set<any>()
  const result: any[] = []
  for (const key of keyOrder) {
    const entry = entryByKey.get(key)
    if (!entry || seen.has(entry)) continue
    seen.add(entry)
    result.push(entry)
  }
  return result
}

export function mergeDialogueAudioField(canon: any, incoming: any): any {
  const c = canon?.dialogueAudio
  const inc = incoming?.dialogueAudio
  if (!c) return inc
  if (!inc) return c

  if (Array.isArray(c) || Array.isArray(inc)) {
    const canonArr = Array.isArray(c) ? c : []
    const incomingArr = Array.isArray(inc) ? inc : []
    return mergeDialogueAudioArrays(canonArr, incomingArr)
  }

  if (typeof c === 'object' && typeof inc === 'object') {
    const langs = new Set([...Object.keys(c), ...Object.keys(inc)])
    const merged: Record<string, any[]> = {}
    for (const lang of langs) {
      const canonArr = Array.isArray(c[lang]) ? c[lang] : []
      const incomingArr = Array.isArray(inc[lang]) ? inc[lang] : []
      if (canonArr.length === 0 && incomingArr.length === 0) continue
      merged[lang] = mergeDialogueAudioArrays(canonArr, incomingArr)
    }
    return merged
  }

  return inc ?? c
}

function isNonEmptySfxUrl(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

type SfxCueRecord = Record<string, unknown>

function coerceSfxCueRecord(raw: unknown, legacyIndex: number): SfxCueRecord | null {
  if (raw == null) return null
  if (typeof raw === 'string') {
    const description = raw.trim()
    if (!description) return null
    return { description, legacyIndex }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const o = raw as SfxCueRecord
    return {
      ...o,
      legacyIndex: typeof o.legacyIndex === 'number' ? o.legacyIndex : legacyIndex,
    }
  }
  return null
}

function sfxCueIdentityKeys(cue: SfxCueRecord, arrayIndex: number): string[] {
  const keys: string[] = []
  if (typeof cue.sfxId === 'string' && cue.sfxId.trim()) {
    keys.push(`sfxId:${cue.sfxId.trim()}`)
  }
  if (typeof cue.sourceBeatId === 'string' && cue.sourceBeatId.trim()) {
    keys.push(`beatId:${cue.sourceBeatId.trim()}`)
  }
  if (typeof cue.legacyIndex === 'number' && Number.isFinite(cue.legacyIndex)) {
    keys.push(`idx:${cue.legacyIndex}`)
  }
  keys.push(`pos:${arrayIndex}`)
  return keys
}

export function sceneSfxHasIdentityKeys(canon: any, incoming: any): boolean {
  const hasIdentity = (arr: unknown[]) =>
    arr.some((raw, i) => {
      const cue = coerceSfxCueRecord(raw, i)
      if (!cue) return false
      return sfxCueIdentityKeys(cue, i).some(
        (k) => k.startsWith('sfxId:') || k.startsWith('beatId:')
      )
    })
  const canonArr = Array.isArray(canon?.sfx) ? canon.sfx : []
  const incomingArr = Array.isArray(incoming?.sfx) ? incoming.sfx : []
  return hasIdentity(canonArr) || hasIdentity(incomingArr)
}

interface SfxAudioBundle {
  url: string | null
  meta: unknown
}

function upsertSfxUrlLookup(
  lookup: Map<string, SfxAudioBundle>,
  cues: unknown[],
  urls: unknown[],
  metas: unknown[],
  incomingWins: boolean
): void {
  cues.forEach((raw, idx) => {
    const cue = coerceSfxCueRecord(raw, idx)
    if (!cue) return
    const url = isNonEmptySfxUrl(urls[idx]) ? (urls[idx] as string) : null
    const meta = metas[idx] ?? null
    const bundle: SfxAudioBundle = { url, meta }
    for (const key of sfxCueIdentityKeys(cue, idx)) {
      const existing = lookup.get(key)
      if (!existing) {
        lookup.set(key, bundle)
      } else if (incomingWins && bundle.url) {
        lookup.set(key, bundle)
      } else if (!existing.url && bundle.url) {
        lookup.set(key, bundle)
      } else if (!incomingWins && existing.url && !bundle.url) {
        // keep canonical
      } else if (incomingWins && !bundle.url && existing.url) {
        // keep existing when incoming slot empty
      }
    }
  })
}

function buildMergedSfxUrlLookup(canon: any, incoming: any): Map<string, SfxAudioBundle> {
  const lookup = new Map<string, SfxAudioBundle>()
  const canonCues = Array.isArray(canon?.sfx) ? canon.sfx : []
  const incomingCues = Array.isArray(incoming?.sfx) ? incoming.sfx : []
  const canonUrls = Array.isArray(canon?.sfxAudio) ? canon.sfxAudio : []
  const incomingUrls = Array.isArray(incoming?.sfxAudio) ? incoming.sfxAudio : []
  const canonMetas = Array.isArray(canon?.sfxSourceMeta) ? canon.sfxSourceMeta : []
  const incomingMetas = Array.isArray(incoming?.sfxSourceMeta) ? incoming.sfxSourceMeta : []

  upsertSfxUrlLookup(lookup, canonCues, canonUrls, canonMetas, false)
  upsertSfxUrlLookup(lookup, incomingCues, incomingUrls, incomingMetas, true)
  return lookup
}

function resolveSfxBundleForCue(
  cue: SfxCueRecord,
  newIndex: number,
  lookup: Map<string, SfxAudioBundle>
): SfxAudioBundle {
  for (const key of sfxCueIdentityKeys(cue, newIndex)) {
    const bundle = lookup.get(key)
    if (bundle?.url) return bundle
  }
  return { url: null, meta: null }
}

export function mergeSfxCuesByIdentity(canonArr: unknown[], incomingArr: unknown[]): unknown[] {
  const canonByKey = new Map<string, SfxCueRecord>()
  canonArr.forEach((raw, idx) => {
    const cue = coerceSfxCueRecord(raw, idx)
    if (!cue) return
    for (const key of sfxCueIdentityKeys(cue, idx)) {
      if (!canonByKey.has(key)) canonByKey.set(key, cue)
    }
  })

  const merged: unknown[] = []
  const seen = new Set<string>()

  const primaryKey = (cue: SfxCueRecord, idx: number): string =>
    sfxCueIdentityKeys(cue, idx).find((k) => k.startsWith('sfxId:') || k.startsWith('beatId:')) ??
    `pos:${idx}`

  incomingArr.forEach((raw, idx) => {
    const cue = coerceSfxCueRecord(raw, idx)
    if (!cue) return
    const idKey = primaryKey(cue, idx)
    if (seen.has(idKey)) return
    seen.add(idKey)

    let base: SfxCueRecord = { ...cue }
    for (const key of sfxCueIdentityKeys(cue, idx)) {
      const canonCue = canonByKey.get(key)
      if (canonCue) {
        base = { ...canonCue, ...cue }
        break
      }
    }
    merged.push(base)
  })

  canonArr.forEach((raw, idx) => {
    const cue = coerceSfxCueRecord(raw, idx)
    if (!cue) return
    const idKey = primaryKey(cue, idx)
    if (seen.has(idKey)) return
    seen.add(idKey)
    merged.push(cue)
  })

  return merged
}

export function mergeSfxParallelArraysByCueIdentity(
  canon: any,
  incoming: any,
  mergedCues: unknown[]
): { sfxAudio: (string | null)[]; sfxSourceMeta: unknown[] } {
  const lookup = buildMergedSfxUrlLookup(canon, incoming)
  const sfxAudio: (string | null)[] = []
  const sfxSourceMeta: unknown[] = []

  mergedCues.forEach((raw, idx) => {
    const cue = coerceSfxCueRecord(raw, idx)
    if (!cue) {
      sfxAudio.push(null)
      sfxSourceMeta.push(null)
      return
    }
    const bundle = resolveSfxBundleForCue(cue, idx, lookup)
    sfxAudio.push(bundle.url)
    sfxSourceMeta.push(bundle.meta)
  })

  return { sfxAudio, sfxSourceMeta }
}

/** Positional merge: incoming URL wins when non-empty; otherwise keep canonical slot. */
export function mergeSfxAudioArrays(canonArr: unknown[], incomingArr: unknown[]): (string | null)[] {
  const maxLen = Math.max(canonArr.length, incomingArr.length)
  const result: (string | null)[] = []
  for (let i = 0; i < maxLen; i++) {
    const inc = incomingArr[i]
    const can = canonArr[i]
    if (isNonEmptySfxUrl(inc)) result.push(inc)
    else if (isNonEmptySfxUrl(can)) result.push(can)
    else result.push(null)
  }
  return result
}

function mergeSfxAudioField(canon: any, incoming: any): (string | null)[] | undefined {
  const c = canon?.sfxAudio
  const inc = incoming?.sfxAudio
  if (c === undefined && inc === undefined) return undefined
  const canonArr = Array.isArray(c) ? c : []
  const incomingArr = Array.isArray(inc) ? inc : []
  if (canonArr.length === 0 && incomingArr.length === 0) {
    return Array.isArray(inc) ? inc : Array.isArray(c) ? c : undefined
  }
  return mergeSfxAudioArrays(canonArr, incomingArr)
}

export function mergeSfxSourceMetaField(canon: any, incoming: any): unknown[] | undefined {
  const c = canon?.sfxSourceMeta
  const inc = incoming?.sfxSourceMeta
  if (c === undefined && inc === undefined) return undefined
  const canonArr = Array.isArray(c) ? c : []
  const incomingArr = Array.isArray(inc) ? inc : []
  if (canonArr.length === 0 && incomingArr.length === 0) {
    return Array.isArray(inc) ? inc : Array.isArray(c) ? c : undefined
  }
  const maxLen = Math.max(canonArr.length, incomingArr.length)
  const result: unknown[] = []
  for (let i = 0; i < maxLen; i++) {
    const inc = incomingArr[i]
    const can = canonArr[i]
    if (inc != null && inc !== '') result.push(inc)
    else if (can != null && can !== '') result.push(can)
    else result.push(null)
  }
  return result
}

function sfxCueRichness(entry: unknown): number {
  if (entry == null) return 0
  if (typeof entry === 'string' && entry.trim()) return 1
  if (typeof entry === 'object') {
    const cue = entry as Record<string, unknown>
    let score = 2
    if (isNonEmptySfxUrl(cue.audioUrl)) score += 2
    if (typeof cue.sourceBeatId === 'string' && cue.sourceBeatId.trim()) score += 1
    if (typeof cue.description === 'string' && cue.description.trim()) score += 1
    return score
  }
  return 0
}

function mergeSfxCueAtIndex(canon: unknown, incoming: unknown): unknown {
  const ri = sfxCueRichness(incoming)
  const rc = sfxCueRichness(canon)
  if (ri >= rc) {
    if (incoming && typeof incoming === 'object' && canon && typeof canon === 'object') {
      return { ...(canon as object), ...(incoming as object) }
    }
    return incoming ?? canon ?? null
  }
  if (canon && typeof canon === 'object' && incoming && typeof incoming === 'object') {
    return { ...(canon as object), ...(incoming as object) }
  }
  return canon ?? incoming ?? null
}

function mergeSfxCuesArrays(canonArr: unknown[], incomingArr: unknown[]): unknown[] {
  const maxLen = Math.max(canonArr.length, incomingArr.length)
  const result: unknown[] = []
  for (let i = 0; i < maxLen; i++) {
    result.push(mergeSfxCueAtIndex(canonArr[i], incomingArr[i]))
  }
  return result
}

function mergeSfxCuesField(canon: any, incoming: any): unknown[] | undefined {
  const c = canon?.sfx
  const inc = incoming?.sfx
  if (c === undefined && inc === undefined) return undefined
  const canonArr = Array.isArray(c) ? c : []
  const incomingArr = Array.isArray(inc) ? inc : []
  if (canonArr.length === 0 && incomingArr.length === 0) {
    return Array.isArray(inc) ? inc : Array.isArray(c) ? c : undefined
  }
  return mergeSfxCuesArrays(canonArr, incomingArr)
}

function mergeSegmentDialogueMedia(canonSegments: any[] | undefined, incomingSegments: any[] | undefined): any[] | undefined {
  if (!Array.isArray(incomingSegments) || incomingSegments.length === 0) {
    return Array.isArray(canonSegments) && canonSegments.length > 0 ? canonSegments : incomingSegments
  }
  if (!Array.isArray(canonSegments) || canonSegments.length === 0) return incomingSegments

  const canonLineById = new Map<string, any>()
  for (const seg of canonSegments) {
    for (const line of seg?.dialogue || []) {
      if (line?.lineId) canonLineById.set(line.lineId, line)
    }
  }

  return incomingSegments.map((incomingSeg, segIdx) => {
    const canonSeg = canonSegments[segIdx]
    const incomingDialogue = Array.isArray(incomingSeg?.dialogue) ? incomingSeg.dialogue : []
    const mergedDialogue = incomingDialogue.map((line: any, lineIdx: number) => {
      const canonLine =
        (line?.lineId && canonLineById.get(line.lineId)) ||
        (Array.isArray(canonSeg?.dialogue) ? canonSeg.dialogue[lineIdx] : undefined)
      return mergeDialogueLineMedia(canonLine, line)
    })
    return { ...incomingSeg, dialogue: mergedDialogue }
  })
}

/**
 * Overlay incoming scene edits while keeping storyboard media from the canonical scene
 * when incoming values are missing or invalid.
 */
export function mergeScenePreservingMedia(canonical: any, incoming: any): any {
  if (!canonical) return incoming
  if (!incoming) return canonical

  const merged: any = { ...incoming }

  mergeStillSlot(merged, incoming, canonical, SCENE_STILL_SLOT)
  mergeMediaFields(
    merged,
    incoming,
    canonical,
    ['imageGcsPath', 'imageGeneratedAt', 'imageSource', 'sceneReferenceImageUrl'],
    SCENE_IMAGE_PROMPT_KEYS
  )

  if (Array.isArray(incoming.dialogue)) {
    const canonDialogue = Array.isArray(canonical.dialogue) ? canonical.dialogue : []
    const canonByLineId = new Map<string, any>()
    for (const line of canonDialogue) {
      if (line?.lineId) canonByLineId.set(line.lineId, line)
    }

    merged.dialogue = incoming.dialogue.map((line: any, i: number) => {
      const canonLine =
        (line?.lineId && canonByLineId.get(line.lineId)) || canonDialogue[i]
      return mergeDialogueLineMedia(canonLine, line)
    })
  }

  merged.storyboardFrames = mergeStoryboardFrames(canonical.storyboardFrames, incoming.storyboardFrames)
  merged.beats = mergeBeatsArray(canonical.beats, incoming.beats)
  merged.segments = mergeSegmentDialogueMedia(canonical.segments, incoming.segments)
  merged.dialogueAudio = mergeDialogueAudioField(canonical, incoming)

  const keptPolish = pickNewerPolishAnalysis(incoming.polishAnalysis, canonical.polishAnalysis)
  if (keptPolish) merged.polishAnalysis = keptPolish
  else delete merged.polishAnalysis

  if (canonical.videoReviewsByLanguage || incoming.videoReviewsByLanguage) {
    const canonMap =
      canonical.videoReviewsByLanguage &&
      typeof canonical.videoReviewsByLanguage === 'object' &&
      !Array.isArray(canonical.videoReviewsByLanguage)
        ? canonical.videoReviewsByLanguage
        : {}
    const incMap =
      incoming.videoReviewsByLanguage &&
      typeof incoming.videoReviewsByLanguage === 'object' &&
      !Array.isArray(incoming.videoReviewsByLanguage)
        ? incoming.videoReviewsByLanguage
        : {}
    const mergedReviews: Record<string, any> = { ...canonMap }
    for (const [lang, incRev] of Object.entries(incMap)) {
      if (!incRev || typeof incRev !== 'object') continue
      const canonRev = mergedReviews[lang]
      if (!canonRev || typeof canonRev !== 'object') {
        mergedReviews[lang] = incRev
        continue
      }
      const incMs = Date.parse(String((incRev as any).generatedAt || '')) || 0
      const canonMs = Date.parse(String((canonRev as any).generatedAt || '')) || 0
      mergedReviews[lang] = incMs >= canonMs ? incRev : canonRev
    }
    if (Object.keys(mergedReviews).length > 0) {
      merged.videoReviewsByLanguage = mergedReviews
    }
  }
  if (canonical.videoReviewsByStage || incoming.videoReviewsByStage) {
    const canonStageRoot =
      canonical.videoReviewsByStage &&
      typeof canonical.videoReviewsByStage === 'object' &&
      !Array.isArray(canonical.videoReviewsByStage)
        ? canonical.videoReviewsByStage
        : {}
    const incStageRoot =
      incoming.videoReviewsByStage &&
      typeof incoming.videoReviewsByStage === 'object' &&
      !Array.isArray(incoming.videoReviewsByStage)
        ? incoming.videoReviewsByStage
        : {}
    const mergedStageRoot: Record<string, Record<string, any>> = {}
    const allLangs = new Set([
      ...Object.keys(canonStageRoot),
      ...Object.keys(incStageRoot),
    ])
    for (const lang of allLangs) {
      const canonStages =
        canonStageRoot[lang] && typeof canonStageRoot[lang] === 'object'
          ? canonStageRoot[lang]
          : {}
      const incStages =
        incStageRoot[lang] && typeof incStageRoot[lang] === 'object'
          ? incStageRoot[lang]
          : {}
      const combinedStages: Record<string, any> = { ...canonStages }
      for (const [stageKey, incStageRev] of Object.entries(incStages)) {
        if (!incStageRev || typeof incStageRev !== 'object') continue
        const canonStageRev = combinedStages[stageKey]
        if (!canonStageRev || typeof canonStageRev !== 'object') {
          combinedStages[stageKey] = incStageRev
          continue
        }
        const incMs = Date.parse(String((incStageRev as any).generatedAt || '')) || 0
        const canonMs = Date.parse(String((canonStageRev as any).generatedAt || '')) || 0
        combinedStages[stageKey] = incMs >= canonMs ? incStageRev : canonStageRev
      }
      if (Object.keys(combinedStages).length > 0) {
        mergedStageRoot[lang] = combinedStages
      }
    }
    if (Object.keys(mergedStageRoot).length > 0) {
      merged.videoReviewsByStage = mergedStageRoot
    }
  }
  if (!merged.videoReview && canonical.videoReview) {
    merged.videoReview = canonical.videoReview
  }

  if (sceneSfxHasIdentityKeys(canonical, incoming)) {
    const canonSfxArr = Array.isArray(canonical.sfx) ? canonical.sfx : []
    const incomingSfxArr = Array.isArray(incoming.sfx) ? incoming.sfx : []
    const mergedSfx =
      canonSfxArr.length === 0 && incomingSfxArr.length === 0
        ? undefined
        : mergeSfxCuesByIdentity(canonSfxArr, incomingSfxArr)
    if (mergedSfx !== undefined) {
      merged.sfx = mergedSfx
      const { sfxAudio, sfxSourceMeta } = mergeSfxParallelArraysByCueIdentity(
        canonical,
        incoming,
        mergedSfx
      )
      if (sfxAudio.length > 0 || Array.isArray(canonical.sfxAudio) || Array.isArray(incoming.sfxAudio)) {
        merged.sfxAudio = sfxAudio
      }
      if (
        sfxSourceMeta.length > 0 ||
        Array.isArray(canonical.sfxSourceMeta) ||
        Array.isArray(incoming.sfxSourceMeta)
      ) {
        merged.sfxSourceMeta = sfxSourceMeta
      }
    }
  } else {
    const mergedSfxAudio = mergeSfxAudioField(canonical, incoming)
    if (mergedSfxAudio !== undefined) merged.sfxAudio = mergedSfxAudio

    const mergedSfxSourceMeta = mergeSfxSourceMetaField(canonical, incoming)
    if (mergedSfxSourceMeta !== undefined) merged.sfxSourceMeta = mergedSfxSourceMeta

    const mergedSfx = mergeSfxCuesField(canonical, incoming)
    if (mergedSfx !== undefined) merged.sfx = mergedSfx
  }

  return mergeVoiceAudioMapsByLineId(merged, canonical).scene
}

export interface MergeSceneArraysOptions {
  deletedSceneIds?: string[]
  /**
   * True when the incoming scenes array is an intentional subset of the full
   * script (e.g. `splitScriptPutIntoFittingBatches` or `scopeScriptPutToSceneIds`).
   * Synthesizes deterministic fallback IDs (`scene-${sceneNumber}`) for any
   * existing or incoming scene lacking an explicit `id`/`sceneId` so un-sent
   * scenes are never dropped by `preservedScenes`.
   */
  partialSceneBatch?: boolean
  /**
   * Optional explicit scene ID order from the client when a partial/delta save
   * also reordered or inserted scenes without resending every unchanged scene.
   */
  sceneOrderIds?: string[]
}

function resolveFallbackSceneId(scene: any, fallbackIndex?: number): string | undefined {
  const explicit = scene?.id || scene?.sceneId
  if (typeof explicit === 'string' && explicit.trim()) return explicit.trim()
  if (typeof scene?.sceneNumber === 'number' && Number.isFinite(scene.sceneNumber)) {
    return `scene-${scene.sceneNumber}`
  }
  if (typeof fallbackIndex === 'number') {
    return `scene-${fallbackIndex + 1}`
  }
  return undefined
}

/**
 * Deep-merge incoming scene snapshots onto existing DB scenes.
 * Preserves storyboard media, sceneDirection, and scenes missing from stale payloads.
 */
export function mergeSceneArraysForPersistence(
  existingScenes: any[],
  incomingScenes: any[],
  options?: MergeSceneArraysOptions
): any[] {
  if (!Array.isArray(incomingScenes) || incomingScenes.length === 0) {
    return Array.isArray(existingScenes) ? existingScenes : []
  }
  if (!Array.isArray(existingScenes) || existingScenes.length === 0) {
    return incomingScenes
  }

  const isPartialBatch = options?.partialSceneBatch === true
  const normalizedExistingScenes = isPartialBatch
    ? existingScenes.map((s: any, idx: number) => {
        if (!s || typeof s !== 'object') return s
        if (s.id || s.sceneId) return s
        const fallbackId = resolveFallbackSceneId(s, idx)
        return fallbackId ? { ...s, id: fallbackId, sceneId: fallbackId } : s
      })
    : existingScenes

  const normalizedIncomingScenes = isPartialBatch
    ? incomingScenes.map((s: any) => {
        if (!s || typeof s !== 'object') return s
        if (s.id || s.sceneId) return s
        const fallbackId = resolveFallbackSceneId(s)
        return fallbackId ? { ...s, id: fallbackId, sceneId: fallbackId } : s
      })
    : incomingScenes

  const existingScenesById = new Map(
    normalizedExistingScenes
      .filter((s: any) => s.id || s.sceneId)
      .map((s: any) => [s.id || s.sceneId, s])
  )

  const merged = normalizedIncomingScenes.map((incomingScene: any, idx: number) => {
    const incomingId = incomingScene.id || incomingScene.sceneId

    if (incomingId && !existingScenesById.has(incomingId)) {
      if (incomingId.startsWith('cinematic-')) {
        return incomingScene
      }
    }

    let existingScene = incomingId ? existingScenesById.get(incomingId) : null

    if (!existingScene && typeof incomingScene.sceneNumber === 'number') {
      existingScene = normalizedExistingScenes.find(
        (s: any) => !s.id && !s.sceneId && s.sceneNumber === incomingScene.sceneNumber
      )
    }

    if (!existingScene && !isPartialBatch && idx < normalizedExistingScenes.length) {
      const existingAtIdx = normalizedExistingScenes[idx]
      if (
        !existingAtIdx.id &&
        !existingAtIdx.sceneId &&
        (!incomingScene.sceneNumber ||
          !existingAtIdx.sceneNumber ||
          existingAtIdx.sceneNumber === incomingScene.sceneNumber)
      ) {
        existingScene = existingAtIdx
      }
    }

    if (!existingScene) return incomingScene

    const spread = {
      ...existingScene,
      ...incomingScene,
      sceneDirection: incomingScene.sceneDirection || existingScene.sceneDirection,
    }
    return mergeScenePreservingMedia(existingScene, spread)
  })

  const deletedSceneIds = new Set<string>(options?.deletedSceneIds || [])
  const incomingScenesById = new Map(
    normalizedIncomingScenes
      .filter((s: any) => s.id || s.sceneId)
      .map((s: any) => [s.id || s.sceneId, s])
  )

  const preservedScenes = normalizedExistingScenes.filter((existingScene: any) => {
    const existingId = existingScene.id || existingScene.sceneId
    if (!existingId) return false
    if (deletedSceneIds.has(existingId)) return false
    return !incomingScenesById.has(existingId)
  })

  if (preservedScenes.length === 0 && !options?.sceneOrderIds?.length) return merged

  const combined = [...merged, ...preservedScenes]

  if (Array.isArray(options?.sceneOrderIds) && options.sceneOrderIds.length > 0) {
    const byId = new Map<string, any>()
    const withoutId: any[] = []
    for (const s of combined) {
      const id = s?.id || s?.sceneId
      if (id) byId.set(id, s)
      else withoutId.push(s)
    }
    const ordered: any[] = []
    const placed = new Set<string>()
    for (const id of options.sceneOrderIds) {
      const match = byId.get(id)
      if (match && !placed.has(id)) {
        ordered.push(match)
        placed.add(id)
      }
    }
    for (const [id, scene] of byId.entries()) {
      if (!placed.has(id)) ordered.push(scene)
    }
    return [...ordered, ...withoutId]
  }

  if (isPartialBatch) {
    // Replace matched scenes in place inside normalizedExistingScenes so Promo/Title
    // scenes without `sceneNumber` never jump to index 0 on a partial scene save.
    const mergedById = new Map<string, any>()
    const appendedNew: any[] = []
    for (const s of merged) {
      const id = s?.id || s?.sceneId
      if (id && existingScenesById.has(id)) {
        mergedById.set(id, s)
      } else {
        appendedNew.push(s)
      }
    }
    const inPlace = normalizedExistingScenes
      .filter((existingScene: any) => {
        const existingId = existingScene?.id || existingScene?.sceneId
        return !existingId || !deletedSceneIds.has(existingId)
      })
      .map((existingScene: any) => {
        const existingId = existingScene?.id || existingScene?.sceneId
        return existingId && mergedById.has(existingId)
          ? mergedById.get(existingId)
          : existingScene
      })
    return [...inPlace, ...appendedNew]
  }

  return combined.sort(
    (a: any, b: any) => (a.sceneNumber || 0) - (b.sceneNumber || 0)
  )
}

export function findMatchingSceneInArray(
  scenes: any[],
  target: any,
  index: number
): any | null {
  const targetId = target?.id || target?.sceneId
  if (targetId) {
    const byId = scenes.find((s) => (s?.id || s?.sceneId) === targetId)
    if (byId) return byId
  }
  if (index < scenes.length) {
    const atIdx = scenes[index]
    if (!targetId && (!atIdx?.id && !atIdx?.sceneId)) return atIdx
    if (targetId && (atIdx?.id || atIdx?.sceneId) === targetId) return atIdx
  }
  return null
}

/** Audit helper — counts media fields per scene for debugging fragmented storage. */
export function auditStoryboardSceneMedia(scenes: any[]): Array<{
  index: number
  sceneId?: string
  hasImageUrl: boolean
  beatFrames: number
  dialogueFrames: number
  segmentDialogueFrames: number
}> {
  return scenes.map((scene, index) => {
    const beats = Array.isArray(scene?.beats) ? scene.beats : []
    const beatFrames = beats.filter((b: any) =>
      isValidStoryboardMediaUrl(b?.storyboardImageUrl)
    ).length

    const dialogue = Array.isArray(scene?.dialogue) ? scene.dialogue : []
    const dialogueFrames = dialogue.filter((d: any) =>
      isValidStoryboardMediaUrl(d?.storyboardImageUrl)
    ).length

    let segmentDialogueFrames = 0
    for (const seg of scene?.segments || []) {
      for (const line of seg?.dialogue || []) {
        if (isValidStoryboardMediaUrl(line?.storyboardImageUrl)) segmentDialogueFrames++
      }
    }

    return {
      index,
      sceneId: scene?.id || scene?.sceneId,
      hasImageUrl: isValidStoryboardMediaUrl(scene?.imageUrl),
      beatFrames,
      dialogueFrames,
      segmentDialogueFrames,
    }
  })
}
