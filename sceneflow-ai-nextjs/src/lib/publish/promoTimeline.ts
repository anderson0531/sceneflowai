/**
 * Hand edits to a promo cut. These stay in the order and length the user set.
 * The model normalizer is for Plan and Promo Director, which replace this cut.
 */

import { DEFAULT_WATERMARK_CONFIG } from '@/lib/scene/mixerSettings'
import { trailerRoleForBeatRole, type PromoShotCatalogEntry } from '@/lib/publish/promoShotCatalog'
import type { PromoTrailerBeatPlan, PromoTrailerRole } from '@/types/publishingAssets'

export const PROMO_TIMELINE_MIN_SEC = 1
export const PROMO_TIMELINE_MAX_SEC = 12

export function promoShotKey(shot: { sceneIndex: number; beatId: string }): string {
  return `${shot.sceneIndex}:${shot.beatId}`
}

/** True when a promo beat is an original promo-only shot rather than a reference to a story scene beat. */
export function isCustomPromoShot(
  shot: { isCustomPromoShot?: boolean; sceneIndex?: number } | null | undefined
): boolean {
  return shot?.isCustomPromoShot === true || (typeof shot?.sceneIndex === 'number' && shot.sceneIndex < 0)
}

export function createCustomPromoShot(input: {
  promoSceneId?: string
  label: string
  durationSec?: number
  trailerRole?: PromoTrailerRole
  beatRole?: string
  beatKind?: string
  overlayText?: string
  shotType?: string
  cameraMovement?: string
  visualIntent?: string
}): PromoTrailerBeatPlan {
  const durationSec = clampPromoTimelineDuration(input.durationSec ?? 5)
  const cleanLabel = input.label.trim() || 'Original promo visual'
  const slug = cleanLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20)
  const beatId = `promo_custom_${slug || 'shot'}_${Date.now().toString(36)}`
  const trailerRole: PromoTrailerRole = isTrailerRole(input.trailerRole) ? input.trailerRole : 'rise'
  const beatRole =
    input.beatRole?.trim() ||
    (trailerRole === 'hook'
      ? 'opening'
      : trailerRole === 'peak'
        ? 'climax'
        : trailerRole === 'button'
          ? 'title_reveal'
          : 'progression')
  return {
    sceneId: input.promoSceneId?.trim() || 'promo-custom',
    beatId,
    sceneIndex: -1,
    startSec: 0,
    endSec: durationSec,
    durationSec,
    score: 95,
    label: cleanLabel,
    beatRole,
    beatKind: input.beatKind?.trim() || 'action',
    trailerRole,
    isCustomPromoShot: true,
    ...(input.overlayText?.trim() ? { overlayText: input.overlayText.trim() } : {}),
    ...(input.shotType?.trim() ? { shotType: input.shotType.trim() } : {}),
    ...(input.cameraMovement?.trim() ? { cameraMovement: input.cameraMovement.trim() } : {}),
    ...(input.visualIntent?.trim() ? { visualIntent: input.visualIntent.trim() } : {}),
  }
}

/** A shot plays unless the timeline has turned it off. */
export function promoShotIncluded(beat: { included?: boolean } | null | undefined): boolean {
  return beat?.included !== false
}

export function clampPromoTimelineDuration(value: number): number {
  const rounded = Math.round(value)
  if (!Number.isFinite(rounded)) return 5
  return Math.min(PROMO_TIMELINE_MAX_SEC, Math.max(PROMO_TIMELINE_MIN_SEC, rounded))
}

export function withPromoShotDuration(
  beat: PromoTrailerBeatPlan,
  seconds: number
): PromoTrailerBeatPlan {
  const durationSec = clampPromoTimelineDuration(seconds)
  return { ...beat, startSec: 0, durationSec, endSec: durationSec }
}

export function withPromoShotIncluded(
  beat: PromoTrailerBeatPlan,
  included: boolean
): PromoTrailerBeatPlan {
  if (included) {
    const rest = { ...beat }
    delete rest.included
    return rest
  }
  return { ...beat, included: false }
}

function beatFromCatalog(shot: PromoShotCatalogEntry): PromoTrailerBeatPlan {
  const durationSec = clampPromoTimelineDuration(shot.durationSec)
  return {
    sceneId: shot.sceneId,
    beatId: shot.beatId,
    sceneIndex: shot.sceneIndex,
    startSec: 0,
    endSec: durationSec,
    durationSec,
    score: 1,
    label: shot.label,
    frameUrl: shot.frameUrl,
    videoUrl: shot.videoUrl,
    beatRole: shot.beatRole,
    beatKind: shot.beatKind,
    ...(shot.character ? { character: shot.character } : {}),
    ...(shot.characterId ? { characterId: shot.characterId } : {}),
    ...(shot.lineId ? { lineId: shot.lineId } : {}),
    ...(shot.voiceDirection ? { voiceDirection: shot.voiceDirection } : {}),
    trailerRole: trailerRoleForBeatRole(shot.beatRole),
    ...(shot.cinematicType ? { cinematicType: shot.cinematicType } : {}),
    ...(shot.overlayText ? { overlayText: shot.overlayText } : {}),
  }
}

/**
 * Insert a catalog shot or custom promo shot, or move it if it is already on the timeline.
 * Position is 1-based. A position past the end appends.
 */
export function placePromoShot(
  plan: PromoTrailerBeatPlan[],
  shot: PromoShotCatalogEntry | PromoTrailerBeatPlan,
  position: number
): PromoTrailerBeatPlan[] {
  const key = promoShotKey(shot)
  const existing = plan.find((beat) => promoShotKey(beat) === key)
  const without = plan.filter((beat) => promoShotKey(beat) !== key)
  const row: PromoTrailerBeatPlan = existing
    ? { ...existing }
    : 'beatIndex' in shot
      ? beatFromCatalog(shot)
      : {
          ...shot,
          startSec: 0,
          durationSec: clampPromoTimelineDuration(shot.durationSec ?? shot.endSec - shot.startSec),
          endSec: clampPromoTimelineDuration(shot.durationSec ?? shot.endSec - shot.startSec),
        }
  const slot = Math.round(position)
  const index = Math.min(Math.max(1, Number.isFinite(slot) ? slot : 1), without.length + 1) - 1
  const next = [...without]
  next.splice(index, 0, row)
  return next
}

/** Move a shot to another index. Out-of-range indexes leave the cut unchanged. */
export function movePromoShot(
  plan: PromoTrailerBeatPlan[],
  fromIndex: number,
  toIndex: number
): PromoTrailerBeatPlan[] {
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex)) return plan
  if (fromIndex < 0 || fromIndex >= plan.length) return plan
  if (toIndex < 0 || toIndex >= plan.length || toIndex === fromIndex) return plan
  const next = [...plan]
  const [shot] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, shot!)
  return next
}

/** Seconds of included picture before narration should begin. An unknown shot starts at 0. */
export function promoNarrationStartSec(
  plan: PromoTrailerBeatPlan[],
  key: string | undefined
): number {
  const startKey = key?.trim()
  if (!startKey) return 0
  let elapsed = 0
  for (const beat of plan) {
    if (!promoShotIncluded(beat)) continue
    if (promoShotKey(beat) === startKey) return elapsed
    elapsed += beat.durationSec ?? Math.max(0, beat.endSec - beat.startSec)
  }
  return 0
}

/**
 * Accept a hand-edited cut. Every row must be a real source shot, once.
 * Duration becomes a whole second from 1 to 12. Included stays only when false.
 */
export function sanitizePromoTimeline(
  raw: unknown,
  catalog: PromoShotCatalogEntry[]
): PromoTrailerBeatPlan[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const byKey = new Map(catalog.map((shot) => [promoShotKey(shot), shot]))
  const seen = new Set<string>()
  const plan: PromoTrailerBeatPlan[] = []

  for (const row of raw) {
    if (!row || typeof row !== 'object') return null
    const record = row as Partial<PromoTrailerBeatPlan>
    const sceneIndex = typeof record.sceneIndex === 'number' ? record.sceneIndex : Number.NaN
    const beatId = typeof record.beatId === 'string' ? record.beatId.trim() : ''
    if (!beatId || !Number.isInteger(sceneIndex)) return null
    const key = promoShotKey({ sceneIndex, beatId })
    const isCustom = isCustomPromoShot(record)
    const shot = isCustom ? undefined : byKey.get(key)
    if ((!isCustom && !shot) || seen.has(key)) return null
    seen.add(key)

    const requested =
      typeof record.durationSec === 'number'
        ? record.durationSec
        : typeof record.endSec === 'number' && typeof record.startSec === 'number'
          ? record.endSec - record.startSec
          : shot?.durationSec ?? 5
    const durationSec = clampPromoTimelineDuration(requested)
    const trailerRole = isTrailerRole(record.trailerRole)
      ? record.trailerRole
      : trailerRoleForBeatRole(shot?.beatRole || record.beatRole)

    if (isCustom) {
      const label = typeof record.label === 'string' && record.label.trim() ? record.label.trim() : ''
      if (!label) return null
      plan.push({
        sceneId: typeof record.sceneId === 'string' && record.sceneId.trim() ? record.sceneId.trim() : 'promo-custom',
        beatId,
        sceneIndex: -1,
        startSec: 0,
        endSec: durationSec,
        durationSec,
        score: typeof record.score === 'number' && Number.isFinite(record.score) ? record.score : 95,
        label,
        ...(record.frameUrl ? { frameUrl: record.frameUrl } : {}),
        ...(record.imageUrl ? { imageUrl: record.imageUrl } : {}),
        ...(record.videoUrl ? { videoUrl: record.videoUrl } : {}),
        beatRole: typeof record.beatRole === 'string' && record.beatRole.trim() ? record.beatRole : 'progression',
        beatKind: typeof record.beatKind === 'string' && record.beatKind.trim() ? record.beatKind : 'action',
        ...(record.character?.trim() ? { character: record.character.trim() } : {}),
        ...(record.characterId?.trim() ? { characterId: record.characterId.trim() } : {}),
        ...(record.lineId?.trim() ? { lineId: record.lineId.trim() } : {}),
        ...(record.voiceDirection?.trim() ? { voiceDirection: record.voiceDirection.trim() } : {}),
        trailerRole,
        isCustomPromoShot: true,
        ...(record.overlayText?.trim() ? { overlayText: record.overlayText.trim() } : {}),
        ...(record.shotType?.trim() ? { shotType: record.shotType.trim() } : {}),
        ...(record.cameraMovement?.trim() ? { cameraMovement: record.cameraMovement.trim() } : {}),
        ...(record.visualIntent?.trim() ? { visualIntent: record.visualIntent.trim() } : {}),
        ...(record.included === false ? { included: false } : {}),
      })
      continue
    }

    const catalogShot = shot!
    plan.push({
      sceneId: catalogShot.sceneId,
      beatId: catalogShot.beatId,
      sceneIndex: catalogShot.sceneIndex,
      startSec: 0,
      endSec: durationSec,
      durationSec,
      score: typeof record.score === 'number' && Number.isFinite(record.score) ? record.score : 1,
      label: typeof record.label === 'string' && record.label.trim() ? record.label : catalogShot.label,
      frameUrl: record.frameUrl || catalogShot.frameUrl,
      videoUrl: record.videoUrl || catalogShot.videoUrl,
      beatRole: catalogShot.beatRole,
      beatKind: catalogShot.beatKind,
      ...(record.character?.trim() || catalogShot.character
        ? { character: record.character?.trim() || catalogShot.character }
        : {}),
      ...(record.characterId?.trim() || catalogShot.characterId
        ? { characterId: record.characterId?.trim() || catalogShot.characterId }
        : {}),
      ...(record.lineId?.trim() || catalogShot.lineId
        ? { lineId: record.lineId?.trim() || catalogShot.lineId }
        : {}),
      ...(record.voiceDirection?.trim() || catalogShot.voiceDirection
        ? { voiceDirection: record.voiceDirection?.trim() || catalogShot.voiceDirection }
        : {}),
      trailerRole,
      ...(catalogShot.cinematicType ? { cinematicType: catalogShot.cinematicType } : {}),
      ...(catalogShot.overlayText ? { overlayText: catalogShot.overlayText } : {}),
      ...(record.included === false ? { included: false } : {}),
    })
  }

  return plan
}

function isTrailerRole(value: unknown): value is PromoTrailerRole {
  return value === 'hook' || value === 'rise' || value === 'peak' || value === 'button'
}

/** Unset means the promo watermark is on. */
export function promoWatermarkEnabled(value: boolean | undefined): boolean {
  return value !== false
}

/** Same SceneFlow Studio mark the scene mixer burns in. */
export function promoStudioWatermarkPayload() {
  const watermark = DEFAULT_WATERMARK_CONFIG
  return {
    type: 'text' as const,
    text: watermark.text || 'SceneFlow Studio',
    anchor: watermark.anchor,
    padding: watermark.padding,
    textStyle: {
      fontFamily: watermark.textStyle.fontFamily,
      fontSize: watermark.textStyle.fontSize,
      fontWeight: watermark.textStyle.fontWeight,
      color: watermark.textStyle.color,
      opacity: watermark.textStyle.opacity,
      textShadow: watermark.textStyle.textShadow,
    },
    imageStyle: {
      width: watermark.imageStyle.width,
      opacity: watermark.imageStyle.opacity,
    },
  }
}

export interface PromoNarrationCueSource {
  cueId?: string
  beatStart?: number
  volume?: number
  byLanguage?: Record<
    string,
    {
      audioUrl?: string
      durationSec?: number
    }
  >
}

export interface RenderedPromoNarrationCueTrack {
  id: string
  url: string
  startTime: number
  duration?: number
  volume: number
}

/**
 * Convert shot-aligned SceneNarrationCue entries into exact render timestamps
 * matching the currently included promo cut order & durations.
 */
export function buildRenderedNarrationCueTracks(
  cues: PromoNarrationCueSource[] | undefined,
  includedPlan: PromoTrailerBeatPlan[],
  language: string
): RenderedPromoNarrationCueTrack[] {
  if (!Array.isArray(cues) || cues.length === 0 || includedPlan.length === 0) return []
  const lang = (language || 'en').trim().toLowerCase()
  const shotStarts: number[] = []
  let elapsed = 0
  for (const beat of includedPlan) {
    shotStarts.push(elapsed)
    const dur = Math.max(1, beat.durationSec ?? Math.max(0, beat.endSec - beat.startSec))
    elapsed += dur
  }

  const tracks: RenderedPromoNarrationCueTrack[] = []
  cues.forEach((cue, idx) => {
    const entry = cue?.byLanguage?.[lang] || cue?.byLanguage?.en
    const url = typeof entry?.audioUrl === 'string' ? entry.audioUrl.trim() : ''
    if (!url) return
    const rawStartIdx =
      typeof cue.beatStart === 'number' && Number.isFinite(cue.beatStart)
        ? Math.floor(cue.beatStart)
        : 0
    const clampedIdx = Math.max(0, Math.min(shotStarts.length - 1, rawStartIdx))
    tracks.push({
      id: cue.cueId?.trim() || `promo-narration-cue-${idx}`,
      url,
      startTime: shotStarts[clampedIdx] ?? 0,
      ...(typeof entry?.durationSec === 'number' && entry.durationSec > 0
        ? { duration: entry.durationSec }
        : {}),
      volume:
        typeof cue.volume === 'number' && Number.isFinite(cue.volume) ? cue.volume : 1,
    })
  })
  return tracks
}
