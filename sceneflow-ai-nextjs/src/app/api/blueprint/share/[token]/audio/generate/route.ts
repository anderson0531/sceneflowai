import { NextRequest, NextResponse } from 'next/server'
import { requireOwnerForSession } from '@/lib/blueprint/shareAuth'
import {
  recoverStaleSectionAudioIfNeeded,
  runShareSectionAudioGeneration,
  type ShareAudioGenerationScope,
} from '@/lib/blueprint/generateShareSectionAudio'
import { getPayload, resolveBlueprintShareByToken } from '@/lib/blueprint/shareSession'
import CollabSession from '@/models/CollabSession'
import { resolveDemoBlueprintToken } from '@/lib/blueprint/demoBlueprintShare'
import { countSectionsWithUrl } from '@/lib/blueprint/shareAudioPayload'
import { shouldHideBlueprintAudienceResonance } from '@/lib/blueprint/shareSettings'
import { sequelize } from '@/config/database'

export const runtime = 'nodejs'
export const maxDuration = 300

const MAX_JIT_LANGUAGES_PER_SHARE = 12
const IN_FLIGHT_PENDING_GUARD_MS = 5 * 60 * 1000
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

export async function POST(req: NextRequest, ctx: RouteCtx) {
  try {
    const { token } = await ctx.params
    if (resolveDemoBlueprintToken(token)) {
      return NextResponse.json({ success: true, skipped: true, demoSandbox: true })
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

    const ownerAuth = await requireOwnerForSession(token)
    let sessionId: string
    let isOwner = false
    let voiceId: string | undefined
    let directorNotes: string | undefined

    if (ownerAuth.ok && ownerAuth.session) {
      isOwner = true
      sessionId = (ownerAuth.session as { id: string }).id
      voiceId =
        typeof body?.voiceId === 'string' && body.voiceId.trim()
          ? body.voiceId.trim()
          : undefined
      directorNotes =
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
            },
            { status: 202 }
          )
        }
      }
    } else {
      // Allow Just-In-Time (JIT) audio generation for active share link reviewers
      // when TTS is enabled on the share session.
      await sequelize.authenticate()
      const resolved = await resolveBlueprintShareByToken(token)
      if (!resolved) {
        return NextResponse.json(
          { success: false, error: 'Not found or expired' },
          { status: 404 }
        )
      }

      sessionId = resolved.session.id
      let payload = await recoverStaleSectionAudioIfNeeded(sessionId, resolved.payload)

      if (payload.shareSettings?.allowTts === false) {
        return NextResponse.json(
          { success: false, error: 'Audio narration is disabled for this share link' },
          { status: 403 }
        )
      }

      const targetLang = language || payload.sectionAudioLanguage || 'en'
      const existingByLang = payload.sectionAudioByLanguage || {}
      const cachedCountForLang = countSectionsWithUrl(existingByLang[targetLang])

      // In-flight deduplication guard: if a generation job started recently, let the client poll.
      if (
        payload.sectionAudioStatus === 'pending' &&
        payload.sectionAudioStartedAt &&
        Date.now() - new Date(payload.sectionAudioStartedAt).getTime() <
          IN_FLIGHT_PENDING_GUARD_MS
      ) {
        return NextResponse.json(
          {
            success: true,
            inProgress: true,
            skipped: false,
            language: targetLang,
            sectionAudioStatus: 'pending',
            sectionAudioStartedAt: payload.sectionAudioStartedAt,
            sectionAudio: existingByLang[targetLang] || {},
            sectionAudioByLanguage: existingByLang,
            sectionTranslations: payload.sectionTranslations || {},
            beatAudioByLanguage: payload.beatAudioByLanguage || {},
            beatTranslations: payload.beatTranslations || {},
          },
          { status: 202 }
        )
      }

      // Guard against abuse: cap distinct JIT-generated languages per share link.
      if (cachedCountForLang === 0) {
        const distinctCachedLanguages = Object.entries(existingByLang).filter(
          ([, map]) => countSectionsWithUrl(map) > 0
        ).length
        if (distinctCachedLanguages >= MAX_JIT_LANGUAGES_PER_SHARE) {
          return NextResponse.json(
            {
              success: false,
              error: 'Language audio limit reached for this share link.',
            },
            { status: 429 }
          )
        }
      }
    }

    const result = await runShareSectionAudioGeneration(sessionId, {
      language,
      ...(scope ? { scope } : {}),
      ...(isOwner ? { voiceId, directorNotes } : {}),
    })

    const updated = await CollabSession.findByPk(sessionId)
    const payload = updated ? getPayload(updated) : null
    const lang = result.language || payload?.sectionAudioLanguage || language || 'en'
    const hideAr = shouldHideBlueprintAudienceResonance(payload?.shareSettings)

    return NextResponse.json({
      success: true,
      skipped: result.skipped,
      jit: !isOwner,
      language: lang,
      hasRemaining: Boolean(result.hasRemaining),
      rateLimited: Boolean(result.rateLimited),
      sectionAudioStatus: payload?.sectionAudioStatus ?? result.status,
      sectionAudio: result.sectionAudio ?? payload?.sectionAudioByLanguage?.[lang] ?? {},
      sectionAudioByLanguage: payload?.sectionAudioByLanguage || {},
      sectionTranslations: payload?.sectionTranslations || {},
      beatAudioByLanguage: payload?.beatAudioByLanguage || {},
      beatTranslations: payload?.beatTranslations || {},
      resonanceAudioByLanguage: hideAr ? {} : payload?.resonanceAudioByLanguage || {},
      resonanceTranslations: hideAr ? {} : payload?.resonanceTranslations || {},
      sectionAudioGeneratedAt: payload?.sectionAudioGeneratedAt,
    })
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Failed to generate audio'
    console.error('[blueprint/share/audio/generate]', e)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
