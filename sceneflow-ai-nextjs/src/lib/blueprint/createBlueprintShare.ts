export type CreateBlueprintShareInput = {
  projectId: string
  variantId: string
  treatment: Record<string, unknown>
  heroImageUrl?: string
  audienceDefinition?: unknown
  expiresInDays?: number
  legacyOwnerId?: string
  /** When true, always create a new share URL (regenerates audio). Default false reuses active link. */
  forceNew?: boolean
  allowFeedback?: boolean
  neverExpires?: boolean
  clientMode?: boolean
  maxFeedbackRounds?: number
}

function legacyOwnerIdFromStorage(): string | undefined {
  if (typeof window === 'undefined') return undefined
  const id = localStorage.getItem('authUserId')
  return id && id.length > 0 ? id : undefined
}

export { legacyOwnerIdFromStorage }

export type CreateBlueprintShareResult =
  | {
      success: true
      token: string
      sessionId: string
      url: string
      reused?: boolean
    }
  | {
      success: false
      error: string
      status?: number
    }

export async function createBlueprintShare(
  input: CreateBlueprintShareInput
): Promise<CreateBlueprintShareResult> {
  try {
    const res = await fetch('/api/blueprint/share/create', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...input,
        legacyOwnerId: input.legacyOwnerId ?? legacyOwnerIdFromStorage(),
      }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data?.success || !data?.token) {
      return {
        success: false,
        error:
          data?.error ||
          (res.status === 403
            ? 'You do not have permission to share this project'
            : `Share failed (${res.status})`),
        status: res.status,
      }
    }
    const url =
      data.url ||
      (typeof window !== 'undefined'
        ? `${window.location.origin}/blueprint/share/${data.token}`
        : `/blueprint/share/${data.token}`)
    return {
      success: true,
      token: data.token,
      sessionId: data.sessionId,
      url,
      reused: data.reused === true,
    }
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : 'Network error',
    }
  }
}

export type ShareAudioGenProgress = {
  phase: 'sections' | 'beats'
  beatsReady?: number
  totalBeats?: number
}

const SHARE_AUDIO_FETCH_TIMEOUT_MS = 240_000

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = SHARE_AUDIO_FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Run section + Storyboard Player chapter MP3 generation in sequential phases
 * (avoids TTS 429 bursts & 300s cutoffs while ensuring all chapters finish
 * before reporting Published/Ready to the creator).
 */
export async function triggerBlueprintShareSectionAudio(
  token: string,
  options?: {
    language?: string
    voiceId?: string
    directorNotes?: string
    onProgress?: (progress: ShareAudioGenProgress) => void
  }
): Promise<{
  success: boolean
  skipped?: boolean
  inProgress?: boolean
  error?: string
  lastError?: string
  failedCount?: number
  language?: string
  beatsReady?: number
  totalBeats?: number
  hasRemaining?: boolean
}> {
  try {
    const endpoint = `/api/blueprint/share/${encodeURIComponent(token)}/audio/generate`
    const basePayload = {
      language: options?.language,
      voiceId: options?.voiceId,
      directorNotes: options?.directorNotes,
    }

    // Phase 1: core sections + Resonance sequentially
    options?.onProgress?.({ phase: 'sections' })
    const res = await fetchWithTimeout(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...basePayload, scope: 'sections' }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data?.success) {
      return { success: false, error: data?.error || 'Audio generation failed' }
    }

    let beatsReady = typeof data.beatsReady === 'number' ? data.beatsReady : 0
    let totalBeats = typeof data.totalBeats === 'number' ? data.totalBeats : 0
    let hasRemaining = Boolean(data.hasRemaining)
    let failedCount = typeof data.failedCount === 'number' ? data.failedCount : 0
    let lastError: string | undefined = typeof data.lastError === 'string' ? data.lastError : undefined
    const sectionsSkipped = data.skipped === true

    if (data.inProgress) {
      return {
        success: true,
        inProgress: true,
        skipped: false,
        language: data.language,
        beatsReady,
        totalBeats,
        hasRemaining: true,
      }
    }

    // Phase 2: await sequential chapter narrations + Lyria background score
    // (up to 4 passes so 15+ chapters complete reliably even under 429 pacing).
    let beatsRan = false
    const needsBeats = totalBeats === 0 || beatsReady < totalBeats
    if (needsBeats) {
      for (let pass = 0; pass < 4; pass++) {
        const prevBeatsReady = beatsReady
        options?.onProgress?.({ phase: 'beats', beatsReady, totalBeats })
        const beatRes = await fetchWithTimeout(endpoint, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...basePayload, scope: 'beats' }),
        })
        const beatData = await beatRes.json().catch(() => ({}))
        if (!beatRes.ok || !beatData?.success) {
          if (typeof beatData?.error === 'string') lastError = beatData.error
          if (pass === 0 && !sectionsSkipped) {
            // Sections succeeded even if beats pass failed; report partial status
            hasRemaining = true
          }
          break
        }
        beatsRan = true
        if (typeof beatData.beatsReady === 'number') beatsReady = beatData.beatsReady
        if (typeof beatData.totalBeats === 'number') totalBeats = beatData.totalBeats
        if (typeof beatData.failedCount === 'number') failedCount += beatData.failedCount
        if (typeof beatData.lastError === 'string') lastError = beatData.lastError
        hasRemaining = Boolean(beatData.hasRemaining)
        options?.onProgress?.({ phase: 'beats', beatsReady, totalBeats })

        if (!hasRemaining || (totalBeats > 0 && beatsReady >= totalBeats)) {
          break
        }
        // Avoid spinning through 4 passes if a pass made zero progress due to a hard error
        if (beatsReady <= prevBeatsReady && !beatData.rateLimited) {
          break
        }
        await new Promise((r) => setTimeout(r, 1500))
      }
    }

    const allSkipped = sectionsSkipped && !beatsRan && (totalBeats === 0 || beatsReady >= totalBeats)

    return {
      success: true,
      skipped: allSkipped,
      language: data.language,
      beatsReady,
      totalBeats,
      hasRemaining,
      failedCount,
      lastError,
    }
  } catch (e) {
    const isAbort = e instanceof Error && e.name === 'AbortError'
    return {
      success: false,
      error: isAbort
        ? 'Audio generation timed out waiting for server response — click Generate Audio to resume remaining chapters.'
        : e instanceof Error
          ? e.message
          : 'Audio generation failed',
    }
  }
}

export type ActiveBlueprintShare = {
  token: string
  sessionId: string
  url: string
  expiresAt?: string | null
}

export async function fetchActiveBlueprintShare(
  projectId: string
): Promise<ActiveBlueprintShare | null> {
  try {
    const res = await fetch(
      `/api/blueprint/share/active?projectId=${encodeURIComponent(projectId)}`,
      { credentials: 'include', cache: 'no-store' }
    )
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data?.success || !data?.token) return null
    return {
      token: data.token,
      sessionId: data.sessionId,
      url: data.url,
      expiresAt: data.expiresAt,
    }
  } catch {
    return null
  }
}
