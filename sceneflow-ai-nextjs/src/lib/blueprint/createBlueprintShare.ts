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

/** Run section + beat MP3 generation in sequential background phases (avoids TTS 429 bursts & 300s cutoffs). */
export async function triggerBlueprintShareSectionAudio(
  token: string,
  options?: { language?: string; voiceId?: string; directorNotes?: string }
): Promise<{ success: boolean; skipped?: boolean; error?: string; language?: string }> {
  try {
    const endpoint = `/api/blueprint/share/${encodeURIComponent(token)}/audio/generate`
    const basePayload = {
      language: options?.language,
      voiceId: options?.voiceId,
      directorNotes: options?.directorNotes,
    }

    // Phase 1: core sections + Resonance sequentially
    const res = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...basePayload, scope: 'sections' }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data?.success) {
      return { success: false, error: data?.error || 'Audio generation failed' }
    }

    // Phase 2: sequential background chapter narrations (non-blocking, auto-resumes once if time-budgeted)
    if (!data.inProgress) {
      void (async () => {
        for (let pass = 0; pass < 2; pass++) {
          try {
            const beatRes = await fetch(endpoint, {
              method: 'POST',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...basePayload, scope: 'beats' }),
            })
            const beatData = await beatRes.json().catch(() => ({}))
            if (!beatRes.ok || !beatData?.success || !beatData.hasRemaining) break
            await new Promise((r) => setTimeout(r, 1500))
          } catch {
            break
          }
        }
      })()
    }

    return { success: true, skipped: data.skipped === true, language: data.language }
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : 'Audio generation failed',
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
