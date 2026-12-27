/**
 * Client helper for Vertex Lyria 3 music generation via /api/tts/google/music.
 */

import {
  LYRIA_RECITATION_ERROR_CODE,
  LYRIA_RECITATION_USER_MESSAGE,
} from '@/lib/audio/lyriaPromptAdapter'
import type { FilmScoreBible, SpottedMusicPhase } from '@/lib/audio/scoreBible'
import type { MusicCueEntry, MusicCueExit } from '@/lib/script/segmentTypes'

export interface GenerateMusicTrackParams {
  text: string
  duration?: number
  saveToBlob?: boolean
  projectId?: string
  sceneId?: string
  /** Cue this track scores; keeps a scene's cue tracks in separate blobs. */
  cueId?: string
  /** Preferred synthesis engine: 'lyria' (default) or 'elevenlabs_plan' (millisecond composition plan). */
  engine?: 'lyria' | 'elevenlabs_plan'
  /** Optional internal musical phase progression for spotted scoring. */
  phases?: SpottedMusicPhase[]
  /** Optional Film Score Bible anchoring palette, key, tempo, and leitmotifs. */
  scoreBible?: FilmScoreBible | null
  /** Viewer emotion intent driving the cue. */
  intent?: string
  /** Leitmotif name from the Score Bible. */
  motif?: string
  entry?: MusicCueEntry
  exit?: MusicCueExit
  /** Optional per-beat durations (seconds) covered by this cue for exact phase alignment. */
  beatDurationsSec?: number[]
}

export interface GenerateMusicTrackResult {
  url: string
  size?: number
  duration?: number
  requestedDuration?: number
}

export class LyriaRecitationError extends Error {
  readonly code = LYRIA_RECITATION_ERROR_CODE

  constructor(message = LYRIA_RECITATION_USER_MESSAGE) {
    super(message)
    this.name = 'LyriaRecitationError'
  }
}

function parseMusicApiError(payload: unknown): string {
  const body = payload as { code?: string; error?: string; details?: string }
  if (body.code === LYRIA_RECITATION_ERROR_CODE) {
    return body.error || LYRIA_RECITATION_USER_MESSAGE
  }
  return body.error || body.details || 'Music generation failed'
}

function buildMusicRequestPayload(params: GenerateMusicTrackParams) {
  return {
    text: params.text,
    duration: params.duration ?? 30,
    saveToBlob: params.saveToBlob ?? true,
    projectId: params.projectId,
    sceneId: params.sceneId,
    cueId: params.cueId,
    ...(params.phases?.length ? { phases: params.phases } : {}),
    ...(params.scoreBible ? { scoreBible: params.scoreBible } : {}),
    ...(params.intent ? { intent: params.intent } : {}),
    ...(params.motif ? { motif: params.motif } : {}),
    ...(params.entry ? { entry: params.entry } : {}),
    ...(params.exit ? { exit: params.exit } : {}),
    ...(params.beatDurationsSec?.length ? { beatDurationsSec: params.beatDurationsSec } : {}),
  }
}

function resolveMusicEndpoint(engine?: 'lyria' | 'elevenlabs_plan'): string {
  return engine === 'elevenlabs_plan' ? '/api/tts/elevenlabs/music' : '/api/tts/google/music'
}

export async function generateMusicTrack(
  params: GenerateMusicTrackParams
): Promise<GenerateMusicTrackResult> {
  const endpoint = resolveMusicEndpoint(params.engine)
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(buildMusicRequestPayload(params)),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    const message = parseMusicApiError(error)
    if ((error as { code?: string }).code === LYRIA_RECITATION_ERROR_CODE) {
      throw new LyriaRecitationError(message)
    }
    throw new Error(message)
  }

  const data = await response.json()
  if (!data?.url) {
    throw new Error('Music response missing audio URL')
  }

  return {
    url: data.url,
    size: data.size,
    duration: data.duration,
    requestedDuration: data.requestedDuration,
  }
}

/** Server-side variant (absolute baseUrl + auth cookie). */
export async function generateMusicTrackServer(
  baseUrl: string,
  params: GenerateMusicTrackParams,
  authCookie?: string
): Promise<GenerateMusicTrackResult | null> {
  try {
    const endpoint = resolveMusicEndpoint(params.engine)
    const response = await fetch(`${baseUrl}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authCookie ? { Cookie: authCookie } : {}),
      },
      body: JSON.stringify(buildMusicRequestPayload(params)),
    })

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Unknown error')
      let parsed: { code?: string; error?: string } = {}
      try {
        parsed = JSON.parse(errorText) as { code?: string; error?: string }
      } catch {
        // keep empty parsed
      }
      const message =
        parsed.code === LYRIA_RECITATION_ERROR_CODE
          ? parsed.error || LYRIA_RECITATION_USER_MESSAGE
          : errorText
      console.error('[generateMusicTrackServer] Failed:', message)
      return null
    }

    const result = await response.json()
    if (!result?.url) return null

    return {
      url: result.url,
      size: result.size,
      duration: result.duration,
      requestedDuration: result.requestedDuration,
    }
  } catch (error: unknown) {
    console.error(
      '[generateMusicTrackServer] Error:',
      error instanceof Error ? error.message : String(error)
    )
    return null
  }
}
