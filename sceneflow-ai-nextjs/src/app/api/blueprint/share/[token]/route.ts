import { NextRequest, NextResponse } from 'next/server'
import { sequelize } from '@/config/database'
import CollabSession from '@/models/CollabSession'
import { recoverStaleSectionAudioIfNeeded } from '@/lib/blueprint/generateShareSectionAudio'
import { getPayload, resolveBlueprintShareByToken } from '@/lib/blueprint/shareSession'
import { shouldHideBlueprintAudienceResonance } from '@/lib/blueprint/shareSettings'
import {
  getSectionAudioForLanguage,
  getSectionTranslationsForLanguage,
  getShareAudioLanguage,
  normalizeShareAudioPayload,
} from '@/lib/blueprint/shareAudioPayload'
import { requireOwnerForSession } from '@/lib/blueprint/shareAuth'
import {
  applyHeroUrlToPayload,
  resolveShareHeroImageUrl,
  shouldPersistShareHeroUpdate,
} from '@/lib/blueprint/shareHeroImage'
import {
  buildDemoBlueprintSharePayload,
  resolveDemoBlueprintToken,
} from '@/lib/blueprint/demoBlueprintShare'

export const runtime = 'nodejs'
export const maxDuration = 60

type RouteCtx = { params: Promise<{ token: string }> }

export async function GET(req: NextRequest, ctx: RouteCtx) {
  try {
    const { token } = await ctx.params

    const demoMatch = resolveDemoBlueprintToken(token)
    if (demoMatch) {
      const demoPayload = buildDemoBlueprintSharePayload(demoMatch.projectId, {
        clientMode: demoMatch.clientMode,
      })
      const lang = getShareAudioLanguage(demoPayload)
      return NextResponse.json({
        success: true,
        sessionId: `demo-session-${demoMatch.projectId}`,
        token,
        accessRole: 'standard',
        guestShareUrl: null,
        status: 'active',
        expiresAt: null,
        demoSandbox: true,
        payload: {
          treatment: demoPayload.treatment,
          heroImageUrl: demoPayload.heroImageUrl,
          variantId: demoPayload.variantId,
          projectId: demoPayload.projectId,
          shareSettings: demoPayload.shareSettings,
          pendingClientClarification: null,
          ownerDisplayName: demoPayload.ownerDisplayName,
          sectionAudio: {},
          sectionAudioByLanguage: {},
          sectionTranslations: {},
          beatAudioByLanguage: {},
          beatTranslations: {},
          sectionAudioLanguage: lang,
          sectionAudioStatus: 'skipped',
          sectionAudioVoiceId: demoPayload.sectionAudioVoiceId,
          blueprintAudienceResonance: shouldHideBlueprintAudienceResonance(demoPayload.shareSettings)
            ? null
            : demoPayload.blueprintAudienceResonance ?? null,
          resonanceAudioByLanguage: {},
          resonanceTranslations: {},
        },
      })
    }

    await sequelize.authenticate()

    const resolved = await resolveBlueprintShareByToken(token)
    if (!resolved) {
      return NextResponse.json({ success: false, error: 'Not found or expired' }, { status: 404 })
    }

    const { session, accessRole } = resolved
    let payload = resolved.payload

    payload = await recoverStaleSectionAudioIfNeeded(session.id, payload)
    payload = normalizeShareAudioPayload(payload)
    const lang = getShareAudioLanguage(payload)

    const heroImageUrl = await resolveShareHeroImageUrl(payload)
    if (shouldPersistShareHeroUpdate(payload, heroImageUrl)) {
      payload = applyHeroUrlToPayload(payload, heroImageUrl)
      await CollabSession.update({ payload }, { where: { id: session.id } })
    }

    const origin = new URL(req.url).origin
    const isGuest = accessRole === 'guest_reviewer'
    const guestToken = payload.shareSettings?.guestShareToken
    const guestShareUrl =
      !isGuest && guestToken
        ? `${origin}/blueprint/share/${guestToken}?lang=${encodeURIComponent(lang)}`
        : null

    const safeShareSettings = payload.shareSettings
      ? isGuest
        ? {
            ...payload.shareSettings,
            clientAutoReviseMode: false,
            guestShareToken: undefined,
            customerEmail: undefined,
          }
        : payload.shareSettings
      : undefined

    return NextResponse.json({
      success: true,
      sessionId: session.id,
      token,
      accessRole,
      guestShareUrl,
      status: (session as { status?: string }).status,
      expiresAt: (session as { expires_at?: Date | null }).expires_at,
      payload: {
        treatment: payload.treatment,
        heroImageUrl,
        variantId: payload.variantId,
        projectId: payload.projectId,
        shareSettings: safeShareSettings,
        pendingClientClarification: isGuest ? null : payload.pendingClientClarification ?? null,
        ownerDisplayName: payload.ownerDisplayName,
        sectionAudio: getSectionAudioForLanguage(payload, lang),
        sectionAudioByLanguage: payload.sectionAudioByLanguage,
        sectionTranslations: payload.sectionTranslations,
        beatAudioByLanguage: payload.beatAudioByLanguage || {},
        beatTranslations: payload.beatTranslations || {},
        sectionAudioLanguage: lang,
        sectionAudioStatus: payload.sectionAudioStatus,
        sectionAudioVoiceId: payload.sectionAudioVoiceId,
        sectionAudioDirectorNotes: payload.sectionAudioDirectorNotes,
        sectionAudioStartedAt: payload.sectionAudioStartedAt,
        sectionAudioGeneratedAt: payload.sectionAudioGeneratedAt,
        blueprintAudienceResonance: shouldHideBlueprintAudienceResonance(payload.shareSettings)
          ? null
          : payload.blueprintAudienceResonance ?? null,
        resonanceAudioByLanguage: shouldHideBlueprintAudienceResonance(payload.shareSettings)
          ? {}
          : payload.resonanceAudioByLanguage || {},
        resonanceTranslations: shouldHideBlueprintAudienceResonance(payload.shareSettings)
          ? {}
          : payload.resonanceTranslations || {},
        chapterMusicUrl: payload.chapterMusicUrl,
        chapterMusicMood: payload.chapterMusicMood,
        storyboardMp4ByLanguage: payload.storyboardMp4ByLanguage || {},
        continuityReferencePhotos: payload.continuityReferencePhotos || [],
      },
    })
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Failed'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest, ctx: RouteCtx) {
  try {
    const { token } = await ctx.params
    const auth = await requireOwnerForSession(token)
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status })
    }

    const body = await req.json().catch(() => ({}))
    const session = auth.session!
    const updates: Record<string, unknown> = {}

    if (body.revoke === true) {
      updates.status = 'closed'
    }
    if (typeof body.expiresInDays === 'number') {
      const days = Math.min(60, Math.max(1, body.expiresInDays))
      updates.expires_at = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
      const payload = getPayload(session)
      if (payload) {
        payload.shareSettings = {
          ...payload.shareSettings,
          expiresAt: (updates.expires_at as Date).toISOString(),
          neverExpires: false,
        }
        updates.payload = payload
      }
    }

    if (typeof body.allowFeedback === 'boolean' || typeof body.neverExpires === 'boolean') {
      const payload = (updates.payload as ReturnType<typeof getPayload>) || getPayload(session)
      if (payload) {
        const allowFeedback =
          typeof body.allowFeedback === 'boolean'
            ? body.allowFeedback
            : payload.shareSettings?.allowFeedback !== false
        const neverExpires =
          typeof body.neverExpires === 'boolean'
            ? body.neverExpires
            : allowFeedback === false || payload.shareSettings?.neverExpires === true
        payload.shareSettings = {
          ...payload.shareSettings,
          allowFeedback,
          neverExpires,
          expiresAt: neverExpires ? undefined : payload.shareSettings?.expiresAt,
        }
        updates.payload = payload
        if (neverExpires) {
          updates.expires_at = null
        }
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ success: false, error: 'No updates' }, { status: 400 })
    }

    await CollabSession.update(updates, { where: { id: session!.id } })

    return NextResponse.json({ success: true })
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Failed'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
