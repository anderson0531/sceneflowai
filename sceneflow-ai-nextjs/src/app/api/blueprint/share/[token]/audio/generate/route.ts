import { NextRequest, NextResponse } from 'next/server'
import { requireOwnerForSession } from '@/lib/blueprint/shareAuth'
import {
  recoverStaleSectionAudioIfNeeded,
  runShareSectionAudioGeneration,
  type ShareAudioGenerationScope,
} from '@/lib/blueprint/generateShareSectionAudio'
import { getPayload } from '@/lib/blueprint/shareSession'
import CollabSession from '@/models/CollabSession'
import { resolveDemoBlueprintToken } from '@/lib/blueprint/demoBlueprintShare'
import { shouldHideBlueprintAudienceResonance } from '@/lib/blueprint/shareSettings'

export const runtime = 'nodejs'
export const maxDuration = 300

/**
 * Guard against duplicate concurrent runs. Active runs refresh `sectionAudioStartedAt`
 * on every saved section, before Audience Resonance, and on beat checkpoints, so 3m
 * without a heartbeat indicates a dead serverless invocation rather than a healthy job.
 */
const IN_FLIGHT_PENDING_GUARD_MS = 3 * 60 * 1000
const VALID_LANGUAGE_RE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/

function normalizeRequestedLanguage(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const normalized = trimmed.toLowerCase().startsWith('zh') ? 'zh' : trimmed
  if (!VALID_LANGUAGE_RE.test(normalized)) return undefined
  return normalized
}

type RouteCtx = { params: Promise<{ token: string }> }

/**
 * Creator-only Blueprint Share audio generation.
 *
 * Audio & multi-language versions are generated intentionally by the Blueprint
 * creator from Studio (Collaborate → Reviewer Audio) so share-link viewers
 * cannot trigger generations or drain credits/tokens.
 */
export async function POST(req: NextRequest, ctx: RouteCtx) {
  try {
    const { token } = await ctx.params
    if (resolveDemoBlueprintToken(token)) {
      return NextResponse.json({ success: true, skipped: true, demoSandbox: true })
    }

    const ownerAuth = await requireOwnerForSession(token)
    if (!ownerAuth.ok || !ownerAuth.session) {
      const isNotFound = !ownerAuth.ok && ownerAuth.status === 404
      return NextResponse.json(
        {
          success: false,
          error: isNotFound
            ? 'Not found or expired'
            : 'Audio generation is restricted to the Blueprint creator in Studio.',
        },
        { status: isNotFound ? 404 : 403 }
      )
    }

    const body = await req.json().catch(() => ({}))
    const requestedLangRaw = body?.language
    const language = normalizeRequestedLanguage(requestedLangRaw)
    const rawScope = body?.scope
    const scope: ShareAudioGenerationScope | undefined =
      rawScope === 'sections' || rawScope === 'beats' || rawScope === 'all'
        ? rawScope
        : undefined

    if (requestedLangRaw !== undefined && !language) {
      return NextResponse.json(
        { success: false, error: 'Invalid language code' },
        { status: 400 }
      )
    }

    const sessionId = (ownerAuth.session as { id: string }).id
    const voiceId =
      typeof body?.voiceId === 'string' && body.voiceId.trim()
        ? body.voiceId.trim()
        : undefined
    const directorNotes =
      typeof body?.directorNotes === 'string' ? body.directorNotes : undefined

    // Deduplicate concurrent owner-triggered runs so two TTS loops never collide.
    const ownerPayload = getPayload(ownerAuth.session)
    if (ownerPayload) {
      const checkedPayload = await recoverStaleSectionAudioIfNeeded(sessionId, ownerPayload)
      if (
        checkedPayload.sectionAudioStatus === 'pending' &&
        checkedPayload.sectionAudioStartedAt &&
        Date.now() - new Date(checkedPayload.sectionAudioStartedAt).getTime() <
          IN_FLIGHT_PENDING_GUARD_MS
      ) {
        const targetLang = language || checkedPayload.sectionAudioLanguage || 'en'
        const existingByLang = checkedPayload.sectionAudioByLanguage || {}
        return NextResponse.json(
          {
            success: true,
            inProgress: true,
            skipped: false,
            language: targetLang,
            sectionAudioStatus: 'pending',
            sectionAudioStartedAt: checkedPayload.sectionAudioStartedAt,
            sectionAudio: existingByLang[targetLang] || {},
            sectionAudioByLanguage: existingByLang,
            sectionTranslations: checkedPayload.sectionTranslations || {},
            beatAudioByLanguage: checkedPayload.beatAudioByLanguage || {},
            beatTranslations: checkedPayload.beatTranslations || {},
            chapterMusicUrl: checkedPayload.chapterMusicUrl,
            chapterMusicMood: checkedPayload.chapterMusicMood,
          },
          { status: 202 }
        )
      }
    }

    const result = await runShareSectionAudioGeneration(sessionId, {
      language,
      ...(scope ? { scope } : {}),
      voiceId,
      directorNotes,
    })

    const updated = await CollabSession.findByPk(sessionId)
    const payload = updated ? getPayload(updated) : null
    const lang = result.language || payload?.sectionAudioLanguage || language || 'en'
    const hideAr = shouldHideBlueprintAudienceResonance(payload?.shareSettings)
    const rawBeats = Array.isArray(payload?.treatment?.beats)
      ? (payload.treatment.beats as Array<unknown>).slice(0, 24)
      : []
    const totalBeats = rawBeats.length
    const langBeatMap = payload?.beatAudioByLanguage?.[lang] || {}
    const beatsReady = Object.values(langBeatMap).filter((entry) => Boolean(entry?.url)).length

    return NextResponse.json({
      success: true,
      skipped: result.skipped,
      language: lang,
      hasRemaining: Boolean(result.hasRemaining),
      rateLimited: Boolean(result.rateLimited),
      failedCount: result.failedCount ?? 0,
      lastError: result.lastError,
      beatsReady,
      totalBeats,
      sectionAudioStatus: payload?.sectionAudioStatus ?? result.status,
      sectionAudio: result.sectionAudio ?? payload?.sectionAudioByLanguage?.[lang] ?? {},
      sectionAudioByLanguage: payload?.sectionAudioByLanguage || {},
      sectionTranslations: payload?.sectionTranslations || {},
      beatAudioByLanguage: payload?.beatAudioByLanguage || {},
      beatTranslations: payload?.beatTranslations || {},
      resonanceAudioByLanguage: hideAr ? {} : payload?.resonanceAudioByLanguage || {},
      resonanceTranslations: hideAr ? {} : payload?.resonanceTranslations || {},
      chapterMusicUrl: payload?.chapterMusicUrl,
      chapterMusicMood: payload?.chapterMusicMood,
      sectionAudioGeneratedAt: payload?.sectionAudioGeneratedAt,
    })
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Failed to generate audio'
    console.error('[blueprint/share/audio/generate]', e)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
