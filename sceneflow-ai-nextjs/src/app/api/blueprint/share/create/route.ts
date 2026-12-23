import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { sequelize } from '@/config/database'
import CollabSession from '@/models/CollabSession'
import CollabParticipant from '@/models/CollabParticipant'
import { getAuthenticatedUserId, assertProjectAccess } from '@/lib/projectAccess'
import type { BlueprintSessionPayload, BlueprintShareCreateBody } from '@/lib/blueprint/shareTypes'
import { findActiveBlueprintSession, getPayload } from '@/lib/blueprint/shareSession'
import { sanitizeBlueprintARForShare } from '@/lib/blueprint/sanitizeShareAR'
import { loadBlueprintARFromMetadata } from '@/lib/types/audienceResonance'
import {
  DEFAULT_SHARE_AUDIO_LANGUAGE,
  getShareAudioLanguage,
} from '@/lib/blueprint/shareAudioPayload'
import {
  hydrateCachedShareBeatAudio,
  isShareAudioStaleForTreatment,
} from '@/lib/blueprint/generateShareSectionAudio'
import {
  DEFAULT_BLUEPRINT_GEMINI_VOICE,
  isGeminiTtsConfigured,
} from '@/lib/tts/geminiFlashTts'
import { pickBestHeroImageUrl, resolveBlueprintHeroImageUrl } from '@/lib/blueprint/resolveBlueprintHeroImage'
import {
  applyHeroUrlToPayload,
  resolveShareHeroImageUrl,
} from '@/lib/blueprint/shareHeroImage'
import { ensureCollabBlueprintFeedbackTable } from '@/lib/blueprint/ensureCollabBlueprintSchema'
import {
  getOrCreateProducerProfile,
  toBrandProfileSnapshot,
  type BrandProfileSnapshot,
} from '@/lib/producer/producerProfileService'
import {
  resolveClientPortalLocale,
  toBlueprintReviewLanguageCode,
} from '@/lib/intake/clientPortalCopy'
import ProducerProfile from '@/models/ProducerProfile'
import { isDemoProjectId } from '@/lib/demo/uiSandboxProject'
import { getDemoBlueprintShareToken } from '@/lib/blueprint/demoBlueprintShare'
import { resolveChapterMusicMood } from '@/lib/blueprint/chapterBackgroundMusic'

export const runtime = 'nodejs'
export const maxDuration = 300

function resolveShareExpiry(body: BlueprintShareCreateBody): Date | null {
  if (body.neverExpires === true || body.allowFeedback === false) return null
  const days = body.expiresInDays ?? 14
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000)
}

function buildSharePayload(
  body: BlueprintShareCreateBody,
  ownerName: string,
  expiresAt: Date | null,
  arSnapshot: BlueprintSessionPayload['blueprintAudienceResonance'],
  brandSnapshot?: BrandProfileSnapshot | null,
  defaultLanguage = DEFAULT_SHARE_AUDIO_LANGUAGE
): BlueprintSessionPayload {
  const neverExpires = expiresAt == null
  const clientMode = body.clientMode === true
  const hideAudienceResonance =
    typeof body.hideAudienceResonance === 'boolean'
      ? body.hideAudienceResonance
      : clientMode
  return {
    type: 'blueprint',
    projectId: body.projectId,
    variantId: body.variantId,
    treatment: body.treatment,
    heroImageUrl: body.heroImageUrl,
    audienceDefinition: body.audienceDefinition ?? null,
    shareSettings: {
      expiresAt: expiresAt?.toISOString(),
      allowTts: true,
      collectEmail: false,
      allowFeedback: body.allowFeedback !== false,
      neverExpires,
      ...(clientMode || hideAudienceResonance || typeof body.maxFeedbackRounds === 'number'
        ? {
            clientMode,
            hideAudienceResonance,
            maxFeedbackRounds:
              typeof body.maxFeedbackRounds === 'number'
                ? Math.max(0, Math.min(10, Math.round(body.maxFeedbackRounds)))
                : undefined,
            roundsUsed: 0,
            approvalStatus: 'pending_review',
            brandProfileSnapshot: brandSnapshot || null,
          }
        : {}),
    },
    ownerDisplayName: ownerName,
    sectionAudioStatus: isGeminiTtsConfigured() ? 'idle' : 'skipped',
    sectionAudioLanguage: defaultLanguage,
    sectionAudioVoiceId: DEFAULT_BLUEPRINT_GEMINI_VOICE,
    sectionAudioByLanguage: {},
    chapterMusicMood: resolveChapterMusicMood(body.treatment),
    blueprintAudienceResonance: hideAudienceResonance ? null : arSnapshot ?? null,
  }
}

function invalidateAudioIfTreatmentChanged(
  prev: BlueprintSessionPayload,
  nextTreatment: Record<string, unknown>
): BlueprintSessionPayload {
  const probe: BlueprintSessionPayload = { ...prev, treatment: nextTreatment }
  const langsToCheck = new Set<string>([
    getShareAudioLanguage(prev),
    ...Object.keys(prev.sectionAudioByLanguage || {}),
  ])

  const staleLangs: string[] = []
  for (const lang of langsToCheck) {
    if (isShareAudioStaleForTreatment(probe, lang)) {
      staleLangs.push(lang)
    }
  }
  if (staleLangs.length === 0) return prev

  const byLang = { ...(prev.sectionAudioByLanguage || {}) }
  const translations = { ...(prev.sectionTranslations || {}) }
  const beatByLang = { ...(prev.beatAudioByLanguage || {}) }
  const beatTranslations = { ...(prev.beatTranslations || {}) }
  const resonanceByLang = { ...(prev.resonanceAudioByLanguage || {}) }
  const resonanceTranslations = { ...(prev.resonanceTranslations || {}) }

  for (const lang of staleLangs) {
    delete byLang[lang]
    delete translations[lang]
    delete beatByLang[lang]
    delete beatTranslations[lang]
    delete resonanceByLang[lang]
    delete resonanceTranslations[lang]
  }

  return {
    ...prev,
    treatment: nextTreatment,
    sectionAudio: undefined,
    sectionAudioByLanguage: byLang,
    sectionTranslations: translations,
    beatAudioByLanguage: beatByLang,
    beatTranslations,
    resonanceAudioByLanguage: resonanceByLang,
    resonanceTranslations,
    sectionAudioStatus: 'idle',
    sectionAudioStartedAt: undefined,
    sectionAudioGeneratedAt: undefined,
  }
}

export async function POST(req: NextRequest) {
  let parsedBody: (BlueprintShareCreateBody & { legacyOwnerId?: string }) | null = null
  const origin = req.headers.get('x-forwarded-host')
    ? `${req.headers.get('x-forwarded-proto') || 'https'}://${req.headers.get('x-forwarded-host')}`
    : new URL(req.url).origin

  try {
    const authSession = (await getServerSession(authOptions as any).catch(() => null)) as {
      user?: { name?: string; email?: string }
    } | null
    const ownerUserId = await getAuthenticatedUserId(req)
    const ownerName = authSession?.user?.name || 'Owner'
    const ownerEmail = authSession?.user?.email || null

    const body = (await req.json()) as BlueprintShareCreateBody & { legacyOwnerId?: string }
    parsedBody = body
    const {
      projectId,
      variantId,
      treatment,
      heroImageUrl,
      audienceDefinition,
      expiresInDays = 14,
      legacyOwnerId,
      forceNew = false,
      allowFeedback,
      neverExpires,
      clientMode: reqClientMode,
      hideAudienceResonance,
      maxFeedbackRounds: reqMaxFeedbackRounds,
    } = body

    if (!projectId || !variantId || !treatment) {
      return NextResponse.json({ success: false, error: 'Missing projectId, variantId, or treatment' }, { status: 400 })
    }

    if (!ownerUserId) {
      if (isDemoProjectId(projectId)) {
        const demoToken = getDemoBlueprintShareToken(projectId, {
          clientMode: reqClientMode === true,
        })
        return NextResponse.json({
          success: true,
          token: demoToken,
          sessionId: `demo-session-${projectId}`,
          url: `${origin}/blueprint/share/${demoToken}`,
          reused: false,
          demoSandbox: true,
        })
      }
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const resolvedHeroImageUrl = pickBestHeroImageUrl(
      resolveBlueprintHeroImageUrl(treatment as Record<string, unknown>),
      typeof heroImageUrl === 'string' ? heroImageUrl : undefined
    )

    const access = await assertProjectAccess(projectId, ownerUserId, legacyOwnerId)
    if (!access.ok) {
      return NextResponse.json({ success: false, error: access.error }, { status: access.status })
    }
    const effectiveOwnerId = access.billingOwnerUserId || ownerUserId
    const projectMeta = (access.project.metadata || {}) as {
      storyLocale?: string
      clientOrder?: {
        isClientProject?: boolean
        maxFeedbackRounds?: number
        locale?: string
      }
    }
    const projectClientOrder = projectMeta.clientOrder
    const defaultShareLang = projectClientOrder?.locale
      ? toBlueprintReviewLanguageCode(
          resolveClientPortalLocale(projectClientOrder.locale)
        )
      : projectMeta.storyLocale
        ? toBlueprintReviewLanguageCode(
            resolveClientPortalLocale(projectMeta.storyLocale)
          )
        : DEFAULT_SHARE_AUDIO_LANGUAGE
    const clientMode = Boolean(reqClientMode ?? projectClientOrder?.isClientProject)
    let brandSnapshot: BrandProfileSnapshot | null = null
    let effectiveMaxRounds = reqMaxFeedbackRounds ?? projectClientOrder?.maxFeedbackRounds
    if (clientMode) {
      const profile = await getOrCreateProducerProfile(effectiveOwnerId).catch(() => null)
      brandSnapshot = toBrandProfileSnapshot(profile, ownerName)
      if (effectiveMaxRounds === undefined && profile) {
        effectiveMaxRounds = profile.default_max_rounds
      }
    } else {
      const existingProfile = await ProducerProfile.findOne({
        where: { user_id: effectiveOwnerId },
      }).catch(() => null)
      if (
        existingProfile &&
        (Boolean(existingProfile.brand_name?.trim()) ||
          Boolean(existingProfile.brand_logo_url?.trim()))
      ) {
        brandSnapshot = toBrandProfileSnapshot(existingProfile, ownerName)
      }
    }

    const { persisted: persistedAR } = loadBlueprintARFromMetadata(
      (access.project.metadata || {}) as Record<string, unknown>
    )
    const arSnapshot = sanitizeBlueprintARForShare(persistedAR)

    await sequelize.authenticate()

    const heroDraft: BlueprintSessionPayload = {
      type: 'blueprint',
      projectId,
      variantId,
      treatment,
      heroImageUrl: resolvedHeroImageUrl,
    }
    const resolvedShareHero = await resolveShareHeroImageUrl(heroDraft)
    const heroSyncedDraft = applyHeroUrlToPayload(heroDraft, resolvedShareHero)
    const syncedTreatment = heroSyncedDraft.treatment
    const syncedHeroImageUrl = heroSyncedDraft.heroImageUrl

    const settingsChanged =
      typeof allowFeedback === 'boolean' || typeof neverExpires === 'boolean'
    const expiresAt = resolveShareExpiry({
      ...body,
      allowFeedback,
      neverExpires,
      expiresInDays,
    })

    await CollabSession.sync({ alter: false })
    await CollabParticipant.sync({ alter: false })
    await ensureCollabBlueprintFeedbackTable()

    if (!forceNew) {
      const existing = await findActiveBlueprintSession(projectId, ownerUserId)
      if (existing) {
        const prev = getPayload(existing)!
        let nextPayload: BlueprintSessionPayload = {
          ...prev,
          variantId,
          treatment: syncedTreatment,
          heroImageUrl: syncedHeroImageUrl,
          audienceDefinition: audienceDefinition ?? null,
          ownerDisplayName: ownerName,
          blueprintAudienceResonance: arSnapshot ?? prev.blueprintAudienceResonance ?? null,
          shareSettings: {
            ...prev.shareSettings,
            allowTts: true,
            ...(settingsChanged
              ? {
                  expiresAt: expiresAt?.toISOString(),
                  allowFeedback: allowFeedback !== false,
                  neverExpires: expiresAt == null,
                }
              : {}),
          },
        }
        nextPayload = invalidateAudioIfTreatmentChanged(prev, syncedTreatment)
        const syncedMusicMood = resolveChapterMusicMood(syncedTreatment as Record<string, unknown>)
        const musicMoodChanged =
          Boolean(prev.chapterMusicMood) && prev.chapterMusicMood !== syncedMusicMood
        nextPayload = {
          ...nextPayload,
          variantId,
          treatment: syncedTreatment,
          heroImageUrl: syncedHeroImageUrl,
          audienceDefinition: audienceDefinition ?? null,
          ownerDisplayName: ownerName,
          chapterMusicMood: syncedMusicMood,
          ...(musicMoodChanged ? { chapterMusicUrl: undefined } : {}),
          blueprintAudienceResonance: arSnapshot ?? nextPayload.blueprintAudienceResonance ?? null,
          shareSettings: {
            ...nextPayload.shareSettings,
            allowTts: true,
            ...(clientMode ? { clientMode: true } : {}),
            ...(typeof hideAudienceResonance === 'boolean'
              ? { hideAudienceResonance }
              : clientMode
                ? { hideAudienceResonance: true }
                : {}),
            ...(effectiveMaxRounds !== undefined
              ? { maxFeedbackRounds: effectiveMaxRounds }
              : {}),
            ...(brandSnapshot
              ? { brandProfileSnapshot: brandSnapshot }
              : {}),
            ...(settingsChanged
              ? {
                  expiresAt: expiresAt?.toISOString(),
                  allowFeedback: allowFeedback !== false,
                  neverExpires: expiresAt == null,
                }
              : {}),
          },
        }
        const hydrated = await Promise.race([
          hydrateCachedShareBeatAudio({
            treatment: syncedTreatment as Record<string, unknown>,
            language: getShareAudioLanguage(nextPayload),
            voiceId: nextPayload.sectionAudioVoiceId,
            directorNotes: nextPayload.sectionAudioDirectorNotes,
            existingBeatAudioByLanguage: nextPayload.beatAudioByLanguage,
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
        ]).catch(() => null)
        if (hydrated && hydrated.hydratedCount > 0) {
          nextPayload = {
            ...nextPayload,
            beatAudioByLanguage: hydrated.beatAudioByLanguage,
          }
        }
        await existing.update({
          ...(settingsChanged ? { expires_at: expiresAt } : {}),
          payload: nextPayload,
        })

        const tokenStr = (existing as { token?: string }).token
        if (!tokenStr) {
          return NextResponse.json({ success: false, error: 'Invalid session token' }, { status: 500 })
        }

        const langSuffix =
          defaultShareLang && defaultShareLang !== 'en'
            ? `?lang=${encodeURIComponent(defaultShareLang)}`
            : ''

        return NextResponse.json({
          success: true,
          token: tokenStr,
          sessionId: existing.id,
          url: `${origin}/blueprint/share/${tokenStr}${langSuffix}`,
          reused: true,
        })
      }
    }

    const tokenStr = crypto.randomBytes(24).toString('base64url')
    const payload = buildSharePayload(
      {
        projectId,
        variantId,
        treatment: syncedTreatment,
        heroImageUrl: syncedHeroImageUrl,
        audienceDefinition,
        expiresInDays,
        allowFeedback,
        neverExpires,
        clientMode,
        hideAudienceResonance,
        maxFeedbackRounds: effectiveMaxRounds,
      },
      ownerName,
      expiresAt,
      arSnapshot,
      brandSnapshot,
      defaultShareLang
    )

    const hydratedNew = await Promise.race([
      hydrateCachedShareBeatAudio({
        treatment: syncedTreatment as Record<string, unknown>,
        language: defaultShareLang,
        voiceId: payload.sectionAudioVoiceId,
        directorNotes: payload.sectionAudioDirectorNotes,
        existingBeatAudioByLanguage: payload.beatAudioByLanguage,
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]).catch(() => null)
    if (hydratedNew && hydratedNew.hydratedCount > 0) {
      payload.beatAudioByLanguage = hydratedNew.beatAudioByLanguage
    }

    const t = await sequelize.transaction()
    try {
      const collabSession = await CollabSession.create(
        {
          project_id: projectId,
          owner_user_id: effectiveOwnerId,
          token: tokenStr,
          status: 'active',
          expires_at: expiresAt,
          payload,
        },
        { transaction: t }
      )

      await CollabParticipant.create(
        {
          session_id: collabSession.id,
          name: ownerName,
          email: ownerEmail || '',
          role: 'owner',
        },
        { transaction: t }
      )

      await t.commit()

      const langSuffix =
        defaultShareLang && defaultShareLang !== 'en'
          ? `?lang=${encodeURIComponent(defaultShareLang)}`
          : ''

      return NextResponse.json({
        success: true,
        token: tokenStr,
        sessionId: collabSession.id,
        url: `${origin}/blueprint/share/${tokenStr}${langSuffix}`,
        reused: false,
      })
    } catch (e) {
      await t.rollback()
      throw e
    }
  } catch (e: unknown) {
    if (parsedBody?.projectId && isDemoProjectId(parsedBody.projectId)) {
      const demoToken = getDemoBlueprintShareToken(parsedBody.projectId, {
        clientMode: parsedBody.clientMode === true,
      })
      console.warn('[blueprint/share/create] Returning demo sandbox share fallback:', e)
      return NextResponse.json({
        success: true,
        token: demoToken,
        sessionId: `demo-session-${parsedBody.projectId}`,
        url: `${origin}/blueprint/share/${demoToken}`,
        reused: false,
        demoSandbox: true,
      })
    }
    const message = e instanceof Error ? e.message : 'Failed to create share'
    console.error('[blueprint/share/create]', e)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
