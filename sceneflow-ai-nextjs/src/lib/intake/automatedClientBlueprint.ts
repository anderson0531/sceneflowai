import crypto from 'crypto'
import CollabSession from '@/models/CollabSession'
import CollabBlueprintFeedback from '@/models/CollabBlueprintFeedback'
import Project from '@/models/Project'
import { generateText } from '@/lib/vertexai/gemini'
import { getGeminiProductModel } from '@/lib/config/modelConfig'
import { safeParseJsonFromText } from '@/lib/safeJson'
import { CreditService } from '@/services/CreditService'
import { BLUEPRINT_CREDITS, IMAGE_CREDITS } from '@/lib/credits/creditCosts'
import { buildOfficialEmail } from '@/lib/email/officialEmail'
import { getAppBaseUrl, sendEmail } from '@/lib/email/resendClient'
import { evaluateCustomerTextQuarantine } from '@/lib/producer/quarantineCheck'
import type { BrandProfileSnapshot } from '@/lib/producer/producerProfileService'
import {
  resolveClientPortalLocale,
  toBlueprintReviewLanguageCode,
  type ClientPortalLocale,
} from './clientPortalCopy'
import { getLocaleEnglishName } from '@/i18n/locale'
import { englishForModel } from '@/i18n/server/requestLocale'
import {
  calculateOverallFromDeductions,
  mapRecommendations,
} from '@/lib/treatment/blueprintAudienceScorer'
import {
  BLUEPRINT_AR_CATEGORY_WEIGHTS,
  READY_FOR_PRODUCTION_THRESHOLD_V3,
  createAudienceDefinition,
  createPersistedBlueprintAR,
  type BlueprintAudienceCategory,
  type BlueprintAudienceDeduction,
  type BlueprintAudienceResonanceAnalysis,
  type BlueprintFixSection,
} from '@/lib/types/audienceResonance'
import { sanitizeBlueprintARForShare, type SharedBlueprintARSnapshot } from '@/lib/blueprint/sanitizeShareAR'
import type {
  BlueprintClientClarificationDraft,
  BlueprintContinuityReferencePhoto,
  BlueprintFeedbackSections,
  BlueprintGuestFeedbackItem,
  BlueprintSessionPayload,
} from '@/lib/blueprint/shareTypes'
import { resolveBlueprintShareByToken } from '@/lib/blueprint/shareSession'
import { ensureCollabBlueprintFeedbackTable } from '@/lib/blueprint/ensureCollabBlueprintSchema'
import { isBlueprintRoundLimitReached } from '@/lib/blueprint/shareSettings'
import {
  buildGuidedRevisePayload,
  executeGuidedRevise,
} from '@/lib/treatment/runGuidedRevise'
import { mergeRevisionIntoVariant } from '@/lib/treatment/blueprintRevisionDiff'
import {
  DEFAULT_BLUEPRINT_GEMINI_VOICE,
  isGeminiTtsConfigured,
} from '@/lib/tts/geminiFlashTts'
import { pickBestHeroImageUrl, resolveBlueprintHeroImageUrl } from '@/lib/blueprint/resolveBlueprintHeroImage'
import {
  type ContentIntent,
  detectRealEstateTreatment,
  getIntentScoringRubric,
  resolveContentIntent,
} from '@/lib/content/contentIntent'

function sessionDbId(session: { id?: string }): string {
  return String(session?.id || '')
}

/** Realistic self-funding initial Blueprint Pass fee ($29 -> ~83% net margin vs ~$3.90 max compute). */
export const DEFAULT_CLIENT_BLUEPRINT_DEPOSIT_USD = 29
export const DEFAULT_MAX_AUTOMATED_BLUEPRINT_REVISIONS = 4
export const DEFAULT_MAX_AUTOMATED_AR_ITERATIONS = 3
export const DEFAULT_ITERATION_PACK_PRICE_USD = 19
export const DEFAULT_ITERATION_PACK_REVISIONS = 3
export const DEFAULT_ITERATION_PACK_AR_PASSES = 2
const MAX_INITIAL_STORYBOARD_BEATS = 6
const MAX_REVISED_STORYBOARD_BEATS = 6
const MAX_TOTAL_BLUEPRINT_REVISIONS_CAP = 20
const MAX_TOTAL_AR_ITERATIONS_CAP = 12

async function resolvePrimaryCustomerBlueprintSession(token: string): Promise<
  | { ok: true; session: CollabSession; payload: BlueprintSessionPayload }
  | { ok: false; status: number; error: string }
> {
  const resolved = await resolveBlueprintShareByToken(token)
  if (!resolved) {
    return { ok: false, status: 404, error: 'Blueprint share link not found or expired' }
  }
  if (resolved.accessRole === 'guest_reviewer') {
    return {
      ok: false,
      status: 403,
      error:
        'GUEST_READ_ONLY: Only the primary customer can revise, triage feedback, or approve this Blueprint.',
    }
  }
  return { ok: true, session: resolved.session, payload: resolved.payload }
}

function summarizeFeedbackSectionsForPrompt(
  sections?: BlueprintFeedbackSections | null
): string {
  if (!sections || typeof sections !== 'object') return ''
  const parts: string[] = []
  for (const [secKey, val] of Object.entries(sections)) {
    if (!val) continue
    const notes = [
      val.concerns ? `Concerns: ${val.concerns}` : '',
      val.suggestions ? `Suggestions: ${val.suggestions}` : '',
      val.strengths ? `Strengths: ${val.strengths}` : '',
    ]
      .filter(Boolean)
      .join(' | ')
    if (notes) parts.push(`[${secKey}] ${notes}`)
  }
  return parts.join('; ')
}

export async function sendAutomatedClientPortalEmail(input: {
  toEmail?: string | null
  customerName?: string | null
  brandName: string
  subject: string
  heading: string
  paragraphs: string[]
  ctaLabel: string
  ctaUrl: string
}): Promise<boolean> {
  const email = (input.toEmail || '').trim()
  if (!email || !email.includes('@')) return false

  try {
    const baseUrl = getAppBaseUrl()
    const content = buildOfficialEmail({
      preheader: `${input.brandName} — ${input.heading}`,
      heading: input.heading,
      paragraphs: input.paragraphs,
      ctaLabel: input.ctaLabel,
      ctaUrl: input.ctaUrl,
      whyReceived: `You received this automated project link from ${input.brandName} for your custom video order.`,
      unsubscribeUrl: `${baseUrl}/preferences`,
    })
    await sendEmail({
      to: email,
      subject: input.subject,
      html: content.html,
      text: content.text,
    })
    return true
  } catch (err) {
    console.warn('[automatedClientBlueprint] Non-fatal email delivery warning:', err)
    return false
  }
}

export interface BeatMatchedReferenceImage {
  referenceId: number
  imageUrl: string
  subjectDescription: string
  slotType: 'character' | 'location' | 'prop'
  slotName: string
}

/**
 * Matches customer-uploaded Continuity Reference Photos (cast, locations, props)
 * against a storyboard beat's characters, setting hint, title, and synopsis.
 * Returns up to 4 reference images ready to pass to `generateImageWithGemini`.
 */
export function matchContinuityReferencesForBeat(
  beat: Record<string, any>,
  continuityPhotos?: BlueprintContinuityReferencePhoto[] | null
): BeatMatchedReferenceImage[] {
  if (!Array.isArray(continuityPhotos) || continuityPhotos.length === 0) return []

  const beatCharNames = [
    ...(Array.isArray(beat?.characters) ? beat.characters : []),
    ...(Array.isArray(beat?.keyCharacters) ? beat.keyCharacters : []),
  ]
    .map((c: unknown) => String(c || '').trim().toLowerCase())
    .filter(Boolean)

  const haystack = [
    String(beat?.title || ''),
    String(beat?.synopsis || ''),
    String(beat?.intent || ''),
    String(beat?.settingHint || ''),
    ...beatCharNames,
  ]
    .join(' ')
    .toLowerCase()

  const matched: BeatMatchedReferenceImage[] = []
  const usedUrls = new Set<string>()

  const matchesName = (rawName: string): boolean => {
    const clean = rawName.trim().toLowerCase()
    if (!clean) return false
    // Strip age qualifiers like "Maria (Age 25)" -> "maria"
    const base = clean.replace(/\s*\([^)]*\)\s*/g, ' ').trim()
    if (haystack.includes(clean) || (base.length >= 3 && haystack.includes(base))) {
      return true
    }
    const tokens = base.split(/\s+/).filter((t) => t.length >= 3)
    if (tokens.length > 0 && beatCharNames.some((bn) => tokens.some((tok) => bn.includes(tok)))) {
      return true
    }
    return false
  }

  // Prioritize up to 2 matching characters, then 1 matching location, then 1 matching prop (max 4 total)
  const chars = continuityPhotos.filter((p) => p.slotType === 'character')
  const locs = continuityPhotos.filter((p) => p.slotType === 'location')
  const props = continuityPhotos.filter((p) => p.slotType === 'prop')

  for (const c of chars) {
    if (matched.length >= 2) break
    if (!c.imageUrl || usedUrls.has(c.imageUrl)) continue
    if (matchesName(c.slotName)) {
      usedUrls.add(c.imageUrl)
      matched.push({
        referenceId: matched.length + 1,
        imageUrl: c.imageUrl,
        subjectDescription: `Real subject photo reference for "${c.slotName}" — preserve exact facial identity, age, hair, and likeness`,
        slotType: 'character',
        slotName: c.slotName,
      })
    }
  }

  for (const l of locs) {
    if (matched.length >= 3) break
    if (!l.imageUrl || usedUrls.has(l.imageUrl)) continue
    if (matchesName(l.slotName)) {
      usedUrls.add(l.imageUrl)
      matched.push({
        referenceId: matched.length + 1,
        imageUrl: l.imageUrl,
        subjectDescription: `Real location photo reference for "${l.slotName}" — preserve architectural layout, decor, and environment`,
        slotType: 'location',
        slotName: l.slotName,
      })
    }
  }

  for (const p of props) {
    if (matched.length >= 4) break
    if (!p.imageUrl || usedUrls.has(p.imageUrl)) continue
    if (matchesName(p.slotName)) {
      usedUrls.add(p.imageUrl)
      matched.push({
        referenceId: matched.length + 1,
        imageUrl: p.imageUrl,
        subjectDescription: `Real object/prop reference for "${p.slotName}" — include this exact item accurately`,
        slotType: 'prop',
        slotName: p.slotName,
      })
    }
  }

  return matched
}

export async function illustrateTreatmentBeatsForClientShare(input: {
  ownerUserId: string
  projectId: string
  treatment: Record<string, any>
  storyLocale?: string
  beatIndices?: number[]
  maxBeats?: number
  continuityReferencePhotos?: BlueprintContinuityReferencePhoto[]
}): Promise<{ treatment: Record<string, any>; generatedCount: number; heroImageUrl?: string }> {
  const {
    ownerUserId,
    projectId,
    treatment,
    storyLocale = 'en',
    beatIndices,
    maxBeats = MAX_INITIAL_STORYBOARD_BEATS,
    continuityReferencePhotos,
  } = input

  const rawBeats = Array.isArray(treatment?.beats) ? treatment.beats : []
  if (rawBeats.length === 0) {
    return { treatment, generatedCount: 0 }
  }

  const nextBeats = rawBeats.map((b: Record<string, any>) => ({ ...b }))
  const candidateIndices =
    Array.isArray(beatIndices) && beatIndices.length > 0
      ? beatIndices.filter((idx) => idx >= 0 && idx < nextBeats.length)
      : nextBeats
          .map((b, idx) => ({
            idx,
            hasImage: Boolean(b?.imageUrl || b?.storyboardStillUrl || b?.stillUrl),
          }))
          .filter((x) => !x.hasImage)
          .map((x) => x.idx)

  const targetIndices = candidateIndices.slice(0, maxBeats)
  if (targetIndices.length === 0) {
    return {
      treatment: { ...treatment, beats: nextBeats },
      generatedCount: 0,
      heroImageUrl: resolveBlueprintHeroImageUrl(treatment) ?? undefined,
    }
  }

  const creditsPerBeat = IMAGE_CREDITS.FRAME_GENERATION
  const totalCreditsNeeded = targetIndices.length * creditsPerBeat
  const hasCredits = await CreditService.ensureCredits(ownerUserId, totalCreditsNeeded).catch(
    () => false
  )
  if (!hasCredits) {
    return {
      treatment: { ...treatment, beats: nextBeats },
      generatedCount: 0,
      heroImageUrl: resolveBlueprintHeroImageUrl(treatment) ?? undefined,
    }
  }

  let generatedCount = 0
  const tone = String(treatment.visual_style || treatment.tone_description || 'Cinematic naturalism').trim()

  let generateImageFn: typeof import('@/lib/gemini/imageClient').generateImageWithGemini | null = null
  let uploadBlobFn: typeof import('@/lib/storage/blob').uploadImageToBlob | null = null
  try {
    const imgMod = await import('@/lib/gemini/imageClient')
    const blobMod = await import('@/lib/storage/blob')
    generateImageFn = imgMod.generateImageWithGemini
    uploadBlobFn = blobMod.uploadImageToBlob
  } catch (loadErr) {
    console.warn('[automatedClientBlueprint] Image client unavailable in current env:', loadErr)
    return {
      treatment: { ...treatment, beats: nextBeats },
      generatedCount: 0,
      heroImageUrl: resolveBlueprintHeroImageUrl(treatment) ?? undefined,
    }
  }

  const illustrateSingleBeat = async (idx: number): Promise<boolean> => {
    const beat = nextBeats[idx]
    if (!beat) return false
    try {
      const rawTitle = String(beat.title || `Chapter ${idx + 1}`).trim()
      const rawSynopsis = String(beat.synopsis || beat.intent || '').trim()
      const rawSetting = String(beat.settingHint || '').trim()
      const era = String(beat.eraOrAge || '').trim()

      const [enSynopsis, enSetting] = await Promise.all([
        englishForModel(rawSynopsis.slice(0, 320), storyLocale),
        rawSetting ? englishForModel(rawSetting, storyLocale) : Promise.resolve(''),
      ])

      const matchedRefs = matchContinuityReferencesForBeat(beat, continuityReferencePhotos)
      const hasCharacterRef = matchedRefs.some((r) => r.slotType === 'character')
      const referenceDirective =
        matchedRefs.length > 0
          ? `Ground the visual likeness strictly in the attached real reference photo(s) (${matchedRefs.map((r) => `${r.slotType}: ${r.slotName}`).join(', ')}).`
          : ''

      const prompt = [
        `Cinematic 16:9 storyboard keyframe illustration for Chapter ${idx + 1}: "${rawTitle}".`,
        enSynopsis ? `Scene action: ${enSynopsis}` : '',
        era ? `Historical era / character age context: ${era}.` : '',
        enSetting ? `Setting: ${enSetting}.` : '',
        referenceDirective,
        `Visual style & tone: ${tone}.`,
        'Expressive cinematic framing, rich natural lighting, zero text overlays, zero watermarks.',
      ]
        .filter(Boolean)
        .join(' ')

      const dataUri = await generateImageFn!(prompt, {
        aspectRatio: '16:9',
        imageSize: '1K',
        quality: 'fast',
        skipFaceMesh: !hasCharacterRef,
        ...(matchedRefs.length > 0
          ? {
              referenceImages: matchedRefs.map((r) => ({
                referenceId: r.referenceId,
                imageUrl: r.imageUrl,
                subjectDescription: r.subjectDescription,
              })),
            }
          : {}),
      })

      const uploadedUrl = await uploadBlobFn!(
        dataUri,
        `projects/${projectId}/blueprint/beat-${idx + 1}-${Date.now()}.png`
      )

      if (uploadedUrl) {
        nextBeats[idx] = {
          ...beat,
          imageUrl: uploadedUrl,
          storyboardStillUrl: uploadedUrl,
        }
        generatedCount++
        return true
      }
      return false
    } catch (imgErr) {
      console.warn(`[automatedClientBlueprint] Beat ${idx + 1} illustration skipped:`, imgErr)
      return false
    }
  }

  // Probe the first target beat first so an unavailable image provider fails fast without
  // firing a burst of requests; run remaining beats with bounded concurrency.
  const firstOk = await illustrateSingleBeat(targetIndices[0]!)
  if (firstOk || generatedCount > 0) {
    const restIndices = targetIndices.slice(1)
    const CONCURRENCY = 3
    for (let i = 0; i < restIndices.length; i += CONCURRENCY) {
      await Promise.all(restIndices.slice(i, i + CONCURRENCY).map((idx) => illustrateSingleBeat(idx)))
    }
  }

  if (generatedCount > 0) {
    await CreditService.charge(
      ownerUserId,
      generatedCount * creditsPerBeat,
      'ai_usage',
      projectId,
      {
        operation: 'automated_client_blueprint_beat_storyboards',
        generatedCount,
      }
    ).catch((e: unknown) => console.warn('[automatedClientBlueprint] Storyboard credit charge warning:', e))
  }

  const firstBeatImg = nextBeats.find((b) => typeof b?.imageUrl === 'string' && b.imageUrl)?.imageUrl as
    | string
    | undefined
  const updatedTreatment = {
    ...treatment,
    beats: nextBeats,
    ...(firstBeatImg && !treatment.heroImageUrl ? { heroImageUrl: firstBeatImg } : {}),
  }

  return {
    treatment: updatedTreatment,
    generatedCount,
    heroImageUrl: pickBestHeroImageUrl(
      resolveBlueprintHeroImageUrl(updatedTreatment),
      firstBeatImg
    ),
  }
}

export async function runAutomatedClientAudienceResonance(input: {
  ownerUserId: string
  projectId: string
  treatment: Record<string, any>
  locale: ClientPortalLocale
  targetAudienceText?: string
  iterationNumber: number
}): Promise<{
  snapshot: SharedBlueprintARSnapshot
  persisted: ReturnType<typeof createPersistedBlueprintAR>
}> {
  const { ownerUserId, projectId, treatment, locale, targetAudienceText, iterationNumber } = input
  const languageName = getLocaleEnglishName(locale)
  const isRealEstate = detectRealEstateTreatment(treatment)
  const resolvedIntent: ContentIntent = isRealEstate
    ? 'real_estate'
    : (treatment.contentIntent as ContentIntent) || resolveContentIntent(String(treatment.genre || ''))
  const rubric = getIntentScoringRubric(resolvedIntent)
  const audienceDef = createAudienceDefinition({
    description:
      targetAudienceText ||
      String(
        treatment.target_audience ||
          (isRealEstate
            ? 'Prospective homebuyers & luxury real estate clients evaluating the property'
            : 'Commissioning client & intended viewers')
      ),
    source: 'blueprint',
  })

  let strengths: string[] = isRealEstate
    ? [
        'Spatially coherent room-by-room walkthrough aligned to prospective buyer expectations',
        'Clear spotlighting of key property selling features and visualization filters',
      ]
    : [
        'Clear emotional throughline aligned to the confirmed client vision',
        'Structured chapter pacing ready for storyboard review',
      ]
  let summary = isRealEstate
    ? 'Strong real estate walkthrough blueprint highlighting key rooms, selling features, and buyer lifestyle appeal.'
    : 'Strong alignment with the confirmed vision and intended audience.'
  let rawRecommendations: unknown[] = []

  const arCost = BLUEPRINT_CREDITS.AUDIENCE_RESONANCE_ANALYSIS
  const canRunAi = await CreditService.ensureCredits(ownerUserId, arCost).catch(() => false)

  if (canRunAi) {
    try {
      const realEstateContext = isRealEstate
        ? `\nCONTENT TYPE: REAL ESTATE PROPERTY WALKTHROUGH TOUR (NOT a fictional screenplay).
${rubric.guardrail}
Evaluate room-by-room spatial flow, completeness of key rooms & exterior/neighborhood coverage, persuasive selling descriptions & visualization filters (As-Is, Virtual Redesign, Lighting, Events, Additions), host credibility, and showing CTA. Never request fictional drama, villains, or screenplay conflict.\n`
        : ''

      const prompt = `You are SceneFlow's Audience Resonance ${isRealEstate ? 'Real Estate Tour Advisor' : 'Story Coach'} (${rubric.persona}) evaluating a client video Blueprint (Iteration ${iterationNumber} of ${DEFAULT_MAX_AUTOMATED_AR_ITERATIONS}).
Output Language: ${languageName} (${locale}) — write "summary", "strengths", and recommendation "title"/"text"/"reason" in ${languageName}.
${realEstateContext}
Target Audience: ${audienceDef.description}
Title: ${String(treatment.title || '')}
Logline: ${String(treatment.logline || '')}
Genre & Tone: ${String(treatment.genre || '')} — ${String(treatment.tone_description || '')}
Synopsis: ${String(treatment.synopsis || '').slice(0, 2400)}
Beats: ${JSON.stringify((treatment.beats || []).slice(0, 12))}

Evaluation Categories:
${rubric.categories.map((c) => `- ${c.name} (weight ${c.weight}): ${c.description}`).join('\n')}

Return valid JSON ONLY:
{
  "summary": "2-sentence constructive executive summary for the client",
  "strengths": ["2-3 specific strengths"],
  "recommendations": [
    {
      "id": "ar-${iterationNumber}-1",
      "title": "Short constructive suggestion title",
      "reason": "What opportunity this unlocks for the audience",
      "text": "Concrete improvement that can be applied to the Blueprint",
      "category": "${rubric.categories[0]?.name || 'Audience Appeal'}",
      "priority": "medium",
      "fixSection": "beats",
      "impactSections": ["beats", "story"],
      "pointsDeducted": 5
    }
  ]
}`

      const res = await generateText(prompt, {
        model: getGeminiProductModel('blueprint'),
        temperature: 0.3,
        maxOutputTokens: 2048,
        thinkingLevel: 'low',
        thinkingBudget: 256,
        responseMimeType: 'application/json',
        timeoutMs: 30_000,
        maxRetries: 1,
      })

      const parsed = safeParseJsonFromText(res.text || '{}') as {
        summary?: string
        strengths?: unknown[]
        recommendations?: unknown[]
      }
      if (typeof parsed.summary === 'string' && parsed.summary.trim()) {
        summary = parsed.summary.trim()
      }
      if (Array.isArray(parsed.strengths) && parsed.strengths.length > 0) {
        strengths = parsed.strengths.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 4)
      }
      if (Array.isArray(parsed.recommendations)) {
        rawRecommendations = parsed.recommendations.slice(0, 4)
      }

      await CreditService.charge(ownerUserId, arCost, 'ai_usage', projectId, {
        operation: 'automated_client_audience_resonance',
        iterationNumber,
      }).catch((e: unknown) => console.warn('[automatedClientBlueprint] AR credit charge warning:', e))
    } catch (err) {
      console.warn('[automatedClientBlueprint] AR analysis fallback used:', err)
    }
  }

  const defaultCategoryName = rubric.categories[0]?.name || 'Audience Appeal'
  const recommendations = mapRecommendations(rawRecommendations, 0)
  const deductions: BlueprintAudienceDeduction[] = recommendations.map((r) => ({
    reason: r.reason || r.title || r.text,
    points: r.pointsDeducted,
    category: r.category || defaultCategoryName,
    priority: r.priority,
    recommendationId: r.id,
  }))
  const overallScore =
    deductions.length > 0 ? calculateOverallFromDeductions(deductions) : 92

  const categories: BlueprintAudienceCategory[] = rubric.categories.map((cat, idx) => ({
    name: cat.name,
    weight: BLUEPRINT_AR_CATEGORY_WEIGHTS[cat.name] || cat.weight || 20,
    score: Math.min(98, Math.max(72, overallScore + (idx === 0 ? 2 : 0))),
  }))

  const analysis: BlueprintAudienceResonanceAnalysis = {
    version: 3,
    treatmentId: String(treatment.id || 'intake-blueprint'),
    overallScore,
    baseScore: 100,
    deductions,
    recommendations,
    categories,
    strengths,
    improvements: recommendations.map((r) => r.text),
    summary,
    audienceDefinition: audienceDef,
    isReadyForProduction: overallScore >= READY_FOR_PRODUCTION_THRESHOLD_V3,
    generatedAt: new Date().toISOString(),
    creditsUsed: canRunAi ? arCost : 0,
  }

  const persisted = createPersistedBlueprintAR(analysis, audienceDef, [], iterationNumber)
  const snapshot = sanitizeBlueprintARForShare(persisted)!

  return { snapshot, persisted }
}

export async function provisionAutomatedBlueprintShareFromIntake(input: {
  ownerUserId: string
  ownerDisplayName?: string
  projectId: string
  variantId: string
  treatment: Record<string, any>
  locale: ClientPortalLocale
  customerName: string
  customerEmail?: string | null
  targetAudience?: string
  brandProfileSnapshot: BrandProfileSnapshot
  vertical?: string
  maxBlueprintRevisions?: number
  maxArIterations?: number
  blueprintDepositUsd?: number
  deliveryTier?: 'express_cinema_4k' | 'full_motion_cinema'
  expressTotalPriceUsd?: number
  expressBalanceUsd?: number
  occasionId?: string
  showcaseOrderId?: string
  origin?: string
  /**
   * When true (async Inngest path), creates the Blueprint share shell immediately
   * with `provisioningStatus: 'building'` and defers beat illustrations, AR, TTS,
   * and customer email to `processClientBlueprintProvision`.
   */
  deferHeavyWork?: boolean
}): Promise<{
  shareSessionId?: string
  shareToken: string
  shareUrl: string
  guestShareToken: string
  guestShareUrl: string
  treatment: Record<string, any>
  arSnapshot: SharedBlueprintARSnapshot | null
  deferred?: boolean
}> {
  const maxRevisions = Math.min(
    8,
    Math.max(1, Math.round(input.maxBlueprintRevisions ?? DEFAULT_MAX_AUTOMATED_BLUEPRINT_REVISIONS))
  )
  const maxAr = Math.min(
    5,
    Math.max(1, Math.round(input.maxArIterations ?? DEFAULT_MAX_AUTOMATED_AR_ITERATIONS))
  )
  const depositUsd = input.blueprintDepositUsd ?? DEFAULT_CLIENT_BLUEPRINT_DEPOSIT_USD

  const deliveryCfg = input.brandProfileSnapshot?.blueprintDeliveryConfig
  const allowPhotoLikenessIteration =
    typeof deliveryCfg?.allowPhotoLikenessIteration === 'boolean'
      ? deliveryCfg.allowPhotoLikenessIteration
      : true
  const storyboardMp4Policy = deliveryCfg?.storyboardMp4Policy ?? 'watermarked_preview'
  const storyboardMp4AddonPriceUsd =
    typeof deliveryCfg?.storyboardMp4AddonPriceUsd === 'number'
      ? deliveryCfg.storyboardMp4AddonPriceUsd
      : 99
  const storyboardMp4CheckoutUrl = deliveryCfg?.storyboardMp4CheckoutUrl ?? null
  const autoProvisionContinuityOnApprove = Boolean(
    deliveryCfg?.autoProvisionContinuityOnApprove ?? false
  )
  const showcaseMap = deliveryCfg?.sampleShowcaseVideos || {}
  const sampleShowcaseVideo =
    (input.vertical && showcaseMap[input.vertical]) || showcaseMap.default || null

  // 1 & 2. Run beat illustrations + initial AR immediately unless deferred to Inngest
  let illustrated: { treatment: Record<string, any>; generatedCount: number; heroImageUrl?: string } = {
    treatment: input.treatment,
    generatedCount: 0,
    heroImageUrl: resolveBlueprintHeroImageUrl(input.treatment) ?? undefined,
  }
  let arSnapshot: SharedBlueprintARSnapshot | null = null

  if (!input.deferHeavyWork) {
    const [illRes, arRes] = await Promise.all([
      illustrateTreatmentBeatsForClientShare({
        ownerUserId: input.ownerUserId,
        projectId: input.projectId,
        treatment: input.treatment,
        storyLocale: input.locale === 'zh-CN' ? 'zh' : input.locale,
        maxBeats: MAX_INITIAL_STORYBOARD_BEATS,
      }),
      runAutomatedClientAudienceResonance({
        ownerUserId: input.ownerUserId,
        projectId: input.projectId,
        treatment: input.treatment,
        locale: input.locale,
        targetAudienceText: input.targetAudience,
        iterationNumber: 1,
      })
        .then((res) => res.snapshot)
        .catch((arErr): SharedBlueprintARSnapshot | null => {
          console.warn('[automatedClientBlueprint] Initial AR pass warning:', arErr)
          return null
        }),
    ])
    illustrated = illRes
    arSnapshot = arRes
  }

  // 3. Create white-label Client Blueprint Share session with separate primary vs guest comment-only tokens
  const shareToken = crypto.randomBytes(24).toString('base64url')
  const guestShareToken = crypto.randomBytes(20).toString('base64url')
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
  const reviewLang = toBlueprintReviewLanguageCode(input.locale)

  const sharePayload: BlueprintSessionPayload = {
    type: 'blueprint',
    projectId: input.projectId,
    variantId: input.variantId,
    treatment: illustrated.treatment,
    heroImageUrl: illustrated.heroImageUrl,
    audienceDefinition: arSnapshot?.analysis?.audienceDefinition ?? null,
    shareSettings: {
      expiresAt: expiresAt.toISOString(),
      allowTts: true,
      collectEmail: false,
      allowFeedback: true,
      neverExpires: false,
      clientMode: true,
      clientAutoReviseMode: true,
      hideAudienceResonance: false,
      guestShareToken,
      maxFeedbackRounds: maxRevisions,
      roundsUsed: 0,
      maxArIterations: maxAr,
      arIterationsUsed: arSnapshot ? 1 : 0,
      extraIterationPacksPurchased: 0,
      extraIterationRevenueUsd: 0,
      iterationPackPriceUsd: DEFAULT_ITERATION_PACK_PRICE_USD,
      iterationPackRevisions: DEFAULT_ITERATION_PACK_REVISIONS,
      iterationPackArPasses: DEFAULT_ITERATION_PACK_AR_PASSES,
      customerEmail: input.customerEmail?.trim() || undefined,
      customerName: input.customerName,
      blueprintDepositUsd: depositUsd,
      ...(input.deliveryTier ? { deliveryTier: input.deliveryTier } : {}),
      ...(typeof input.expressTotalPriceUsd === 'number'
        ? { expressTotalPriceUsd: input.expressTotalPriceUsd }
        : {}),
      ...(typeof input.expressBalanceUsd === 'number'
        ? { expressBalanceUsd: input.expressBalanceUsd }
        : {}),
      ...(input.occasionId ? { occasionId: input.occasionId } : {}),
      ...(input.showcaseOrderId ? { showcaseOrderId: input.showcaseOrderId } : {}),
      ...(input.vertical ? { vertical: input.vertical } : {}),
      allowPhotoLikenessIteration,
      storyboardMp4Policy,
      storyboardMp4AddonPriceUsd,
      storyboardMp4CheckoutUrl,
      autoProvisionContinuityOnApprove,
      ...(sampleShowcaseVideo ? { sampleShowcaseVideo } : {}),
      provisioningStatus: input.deferHeavyWork ? 'building' : 'ready',
      approvalStatus: 'pending_review',
      brandProfileSnapshot: input.brandProfileSnapshot,
    },
    ownerDisplayName: input.brandProfileSnapshot.brandName || input.ownerDisplayName || 'Studio Producer',
    sectionAudioStatus: isGeminiTtsConfigured()
      ? input.deferHeavyWork
        ? 'pending'
        : 'idle'
      : 'skipped',
    sectionAudioLanguage: reviewLang,
    sectionAudioVoiceId: DEFAULT_BLUEPRINT_GEMINI_VOICE,
    sectionAudioByLanguage: {},
    blueprintAudienceResonance: arSnapshot,
    appliedFeedbackIds: [],
    dismissedFeedbackIds: [],
  }

  const createdShare = await CollabSession.create({
    project_id: input.projectId,
    owner_user_id: input.ownerUserId,
    token: shareToken,
    status: 'active',
    expires_at: expiresAt,
    payload: sharePayload as unknown as Record<string, unknown>,
  })

  const baseOrigin = (input.origin || getAppBaseUrl()).replace(/\/$/, '')
  const shareUrl = `${baseOrigin}/blueprint/share/${shareToken}?lang=${encodeURIComponent(input.locale)}`
  const guestShareUrl = `${baseOrigin}/blueprint/share/${guestShareToken}?lang=${encodeURIComponent(input.locale)}`

  if (input.deferHeavyWork) {
    return {
      shareSessionId: createdShare?.id ? String(createdShare.id) : undefined,
      shareToken,
      shareUrl,
      guestShareToken,
      guestShareUrl,
      treatment: illustrated.treatment,
      arSnapshot: null,
      deferred: true,
    }
  }

  // 4. Trigger narrated section audio generation (best-effort, non-blocking on failure)
  if (isGeminiTtsConfigured() && createdShare?.id) {
    try {
      const { runShareSectionAudioGeneration } = await import(
        '@/lib/blueprint/generateShareSectionAudio'
      )
      await runShareSectionAudioGeneration(String(createdShare.id), {
        language: reviewLang,
      })
    } catch (ttsErr) {
      console.warn('[automatedClientBlueprint] Auto TTS generation skipped:', ttsErr)
    }
  }

  // 5. Email automated Illustrated & Narrated Blueprint Review link to the customer
  await sendAutomatedClientPortalEmail({
    toEmail: input.customerEmail,
    customerName: input.customerName,
    brandName: input.brandProfileSnapshot.brandName,
    subject: `${input.brandProfileSnapshot.brandName} — Your Illustrated Storyboard Blueprint Is Ready: "${String(illustrated.treatment.title || 'Your Film')}"`,
    heading: 'Your Illustrated & Narrated Storyboard Blueprint Is Ready',
    paragraphs: [
      `Hi ${input.customerName},`,
      `Your living Draft 1 Blueprint for "${String(illustrated.treatment.title || 'your film')}" is ready with chapter storyboards, voiceover audio, and an Audience Resonance score${arSnapshot?.analysis?.overallScore ? ` (${arSnapshot.analysis.overallScore}/100)` : ''}.`,
      `Open your private Director Portal below to listen, share a comment-only link with family or teammates (you filter their notes before applying any changes), refine up to ${maxRevisions} AI-guided iterations, and click Approve when you are ready for your production quote.`,
    ],
    ctaLabel: 'Open My Director Blueprint Portal',
    ctaUrl: shareUrl,
  })

  return {
    shareSessionId: createdShare?.id ? String(createdShare.id) : undefined,
    shareToken,
    shareUrl,
    guestShareToken,
    guestShareUrl,
    treatment: illustrated.treatment,
    arSnapshot,
    deferred: false,
  }
}

/**
 * Durable step helpers invoked by Inngest `processClientBlueprintProvision` so
 * beat illustrations, AR scoring, TTS narration, and customer email run in
 * separate resilient serverless steps with zero HTTP timeout risk.
 */
export async function persistProvisionedBlueprintArtifacts(input: {
  shareSessionId: string
  projectId: string
  treatment: Record<string, any>
  heroImageUrl?: string
  arSnapshot?: SharedBlueprintARSnapshot | null
  provisioningStatus?: 'building' | 'ready' | 'failed'
  provisioningError?: string | null
}): Promise<void> {
  const session = await CollabSession.findByPk(input.shareSessionId)
  if (session) {
    const prev = (session.payload || {}) as unknown as BlueprintSessionPayload
    const nextPayload: BlueprintSessionPayload = {
      ...prev,
      treatment: input.treatment,
      ...(input.heroImageUrl ? { heroImageUrl: input.heroImageUrl } : {}),
      ...(input.arSnapshot !== undefined
        ? {
            blueprintAudienceResonance: input.arSnapshot,
            audienceDefinition: input.arSnapshot?.analysis?.audienceDefinition ?? prev.audienceDefinition ?? null,
          }
        : {}),
      shareSettings: {
        ...(prev.shareSettings || {}),
        ...(input.arSnapshot
          ? { arIterationsUsed: Math.max(1, Number(prev.shareSettings?.arIterationsUsed || 0)) }
          : {}),
        ...(input.provisioningStatus ? { provisioningStatus: input.provisioningStatus } : {}),
        ...(input.provisioningError !== undefined
          ? { provisioningError: input.provisioningError }
          : {}),
      },
    }
    await CollabSession.update(
      { payload: nextPayload as unknown as Record<string, unknown> },
      { where: { id: input.shareSessionId } }
    )
  }

  const project = await Project.findByPk(input.projectId).catch(() => null)
  if (project) {
    const md = (project.metadata || {}) as Record<string, unknown>
    await project.update({
      metadata: {
        ...md,
        filmTreatmentVariant: input.treatment,
        variants: [input.treatment],
        ...(input.arSnapshot ? { blueprintAudienceResonance: input.arSnapshot } : {}),
      },
    })
  }
}

export async function clarifyCustomerBlueprintFeedback(input: {
  token: string
  rawFeedback: string
  selectedFeedbackIds?: string[]
  selectedRecommendationIds?: string[]
  reviewerName?: string
  locale?: string
}): Promise<
  | {
      ok: true
      clarification: BlueprintClientClarificationDraft
      roundsUsed: number
      maxFeedbackRounds: number
    }
  | { ok: false; status: number; error: string }
> {
  const resolved = await resolvePrimaryCustomerBlueprintSession(input.token)
  if (!resolved.ok) return resolved
  const { session, payload } = resolved

  if (payload.shareSettings?.approvalStatus === 'approved') {
    return { ok: false, status: 409, error: 'BLUEPRINT_LOCKED: This Blueprint has already been approved.' }
  }
  if (isBlueprintRoundLimitReached(payload.shareSettings)) {
    return {
      ok: false,
      status: 409,
      error: 'ROUND_LIMIT_REACHED: All included automated Blueprint iterations have been used.',
    }
  }

  const trimmed = (input.rawFeedback || '').trim()
  const selectedFeedbackIds = Array.isArray(input.selectedFeedbackIds)
    ? input.selectedFeedbackIds.map((id) => String(id || '').trim()).filter(Boolean)
    : []
  const selectedRecommendationIds = Array.isArray(input.selectedRecommendationIds)
    ? input.selectedRecommendationIds.map((id) => String(id || '').trim()).filter(Boolean)
    : []

  if (!trimmed && selectedFeedbackIds.length === 0 && selectedRecommendationIds.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Please enter changes, select a collaborator note, or pick an Audience Resonance suggestion.',
    }
  }

  // Pull primary-customer-selected guest feedback notes so they can be filtered & merged into 1 iteration
  const guestNoteLines: string[] = []
  if (selectedFeedbackIds.length > 0) {
    try {
      await ensureCollabBlueprintFeedbackTable().catch(() => undefined)
      const rows = await CollabBlueprintFeedback.findAll({
        where: { sessionId: sessionDbId(session) },
        order: [['createdAt', 'ASC']],
        limit: 100,
      })
      const idSet = new Set(selectedFeedbackIds)
      for (const row of rows) {
        if (!idSet.has(String(row.id))) continue
        const sectionSummary = summarizeFeedbackSectionsForPrompt(row.sections)
        const noteText = [row.freeformNotes || '', sectionSummary].filter(Boolean).join(' — ')
        if (noteText.trim()) {
          guestNoteLines.push(`${row.reviewerName}: ${noteText.trim()}`)
        }
      }
    } catch (err) {
      console.warn('[automatedClientBlueprint] Could not load selected guest feedback rows:', err)
    }
  }

  const arRecs = payload.blueprintAudienceResonance?.analysis?.recommendations || []
  const selectedArLines = arRecs
    .filter((r) => selectedRecommendationIds.includes(r.id))
    .map((r) => `${r.title || 'AR Suggestion'}: ${r.text}`)

  const combinedInput = [
    trimmed ? `Primary Customer Notes:\n${trimmed}` : '',
    guestNoteLines.length > 0
      ? `Approved Family / Team Feedback:\n${guestNoteLines.map((l) => `- ${l}`).join('\n')}`
      : '',
    selectedArLines.length > 0
      ? `Selected Audience Resonance Suggestions:\n${selectedArLines.map((l) => `- ${l}`).join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n')
    .trim()

  if (!combinedInput) {
    return { ok: false, status: 400, error: 'Please enter the changes you would like to make' }
  }

  const quarantine = evaluateCustomerTextQuarantine(combinedInput)
  if (quarantine.status === 'flagged') {
    return {
      ok: false,
      status: 422,
      error: quarantine.reason || 'Feedback flagged by safety filter. Please rephrase your note.',
    }
  }

  const activeLocale = resolveClientPortalLocale(
    input.locale || payload.sectionAudioLanguage || 'en'
  )
  const languageName = getLocaleEnglishName(activeLocale)
  const treatment = payload.treatment || {}

  let clarifiedSummary = combinedInput.slice(0, 400)
  let proposedChanges: string[] = [
    ...(trimmed ? [trimmed.slice(0, 240)] : []),
    ...guestNoteLines.slice(0, 3).map((l) => l.slice(0, 220)),
    ...selectedArLines.slice(0, 2).map((l) => l.slice(0, 220)),
  ].slice(0, 5)
  let targetSections: BlueprintFixSection[] = ['beats', 'story']

  try {
    const isRealEstateBlueprint = detectRealEstateTreatment(treatment)
    const prompt = `You are a helpful executive ${isRealEstateBlueprint ? 'real estate tour' : 'story'} producer filtering and clarifying a client's feedback (and any approved family/team comments or Audience Resonance suggestions they selected) before routing it to SceneFlow's automated Blueprint Director.
Output Language: ${languageName} (${activeLocale}) — write "clarifiedSummary" and "proposedChanges" in ${languageName}.
${
  isRealEstateBlueprint
    ? 'REAL ESTATE WALKTHROUGH CONTEXT: Preserve accurate room-by-room walkthrough coverage, optimize selling descriptions and visualization filters (As-Is, Virtual Redesign, Lighting, Events, Additions), and keep continuity aligned to agents/homeowners, rooms/exterior/neighborhood locations, and key selling features. Never invent property specs.\n'
    : ''
}
Current Blueprint Title: ${String(treatment.title || '')}
Logline: ${String(treatment.logline || '')}
Beats: ${JSON.stringify((Array.isArray(treatment.beats) ? treatment.beats : []).slice(0, 12))}

Curated Revision Input:
"${combinedInput.slice(0, 3500)}"

RULES:
1. Distill only actionable story, beat, tone, character, location, or prop adjustments (ignore off-topic chatter).
2. Keep every character as a single named individual (never create plural group characters).
3. Summarize clearly so the primary customer can confirm: "Yes, apply these updates to my Blueprint."

Return valid JSON ONLY:
{
  "clarifiedSummary": "Clear 1-2 sentence confirmation of what will be updated",
  "proposedChanges": ["Bullet 1", "Bullet 2"],
  "targetSections": ["beats", "story"]
}`

    const res = await generateText(prompt, {
      model: getGeminiProductModel('blueprint'),
      temperature: 0.25,
      maxOutputTokens: 1536,
      thinkingLevel: 'minimal',
      thinkingBudget: 0,
      responseMimeType: 'application/json',
      timeoutMs: 25_000,
      maxRetries: 1,
    })

    const parsed = safeParseJsonFromText(res.text || '{}') as {
      clarifiedSummary?: string
      proposedChanges?: unknown[]
      targetSections?: unknown[]
    }
    if (typeof parsed.clarifiedSummary === 'string' && parsed.clarifiedSummary.trim()) {
      clarifiedSummary = parsed.clarifiedSummary.trim().slice(0, 600)
    }
    if (Array.isArray(parsed.proposedChanges) && parsed.proposedChanges.length > 0) {
      proposedChanges = parsed.proposedChanges
        .map((c) => String(c || '').trim())
        .filter(Boolean)
        .slice(0, 6)
    }
    const validSections: BlueprintFixSection[] = ['core', 'story', 'tone', 'beats', 'characters']
    if (Array.isArray(parsed.targetSections)) {
      const filtered = parsed.targetSections.filter((s): s is BlueprintFixSection =>
        validSections.includes(s as BlueprintFixSection)
      )
      if (filtered.length > 0) targetSections = filtered
    }
  } catch (err) {
    console.warn('[automatedClientBlueprint] Feedback clarifier fallback used:', err)
  }

  const clarification: BlueprintClientClarificationDraft = {
    id: `clarify-${crypto.randomUUID().slice(0, 8)}`,
    rawFeedback: combinedInput.slice(0, 3500),
    clarifiedSummary,
    proposedChanges,
    targetSections,
    ...(selectedFeedbackIds.length > 0 ? { selectedFeedbackIds } : {}),
    ...(selectedRecommendationIds.length > 0 ? { selectedRecommendationIds } : {}),
    createdAt: new Date().toISOString(),
  }

  const nextPayload: BlueprintSessionPayload = {
    ...payload,
    pendingClientClarification: clarification,
  }

  await CollabSession.update(
    { payload: nextPayload as unknown as Record<string, unknown> },
    { where: { id: sessionDbId(session) } }
  )

  return {
    ok: true,
    clarification,
    roundsUsed: Number(payload.shareSettings?.roundsUsed ?? 0),
    maxFeedbackRounds: Number(
      payload.shareSettings?.maxFeedbackRounds ?? DEFAULT_MAX_AUTOMATED_BLUEPRINT_REVISIONS
    ),
  }
}

export async function applyConfirmedCustomerBlueprintRevision(input: {
  token: string
  confirmedIntent?: string
  selectedRecommendationIds?: string[]
  selectedFeedbackIds?: string[]
  locale?: string
  origin?: string
}): Promise<
  | {
      ok: true
      treatment: Record<string, any>
      roundsUsed: number
      maxFeedbackRounds: number
      arIterationsUsed: number
      maxArIterations: number
      blueprintAudienceResonance: SharedBlueprintARSnapshot | null
    }
  | { ok: false; status: number; error: string }
> {
  const resolved = await resolvePrimaryCustomerBlueprintSession(input.token)
  if (!resolved.ok) return resolved
  const { session, payload } = resolved

  if (payload.shareSettings?.approvalStatus === 'approved') {
    return { ok: false, status: 409, error: 'BLUEPRINT_LOCKED: This Blueprint has already been approved.' }
  }
  if (isBlueprintRoundLimitReached(payload.shareSettings)) {
    return {
      ok: false,
      status: 409,
      error: 'ROUND_LIMIT_REACHED: All included automated Blueprint iterations have been used.',
    }
  }

  const ownerUserId = String((session as { owner_user_id?: string }).owner_user_id || '')
  const projectId = String((session as { project_id?: string }).project_id || payload.projectId || '')
  if (!ownerUserId || !projectId) {
    return { ok: false, status: 400, error: 'Session is missing owner or project reference' }
  }

  const pending = payload.pendingClientClarification
  const intentText = (
    input.confirmedIntent ||
    (pending
      ? `${pending.clarifiedSummary}\n${pending.proposedChanges.map((p) => `- ${p}`).join('\n')}`
      : '')
  ).trim()

  const arRecs = payload.blueprintAudienceResonance?.analysis?.recommendations || []
  const selectedIds = Array.isArray(input.selectedRecommendationIds) && input.selectedRecommendationIds.length > 0
    ? input.selectedRecommendationIds
    : Array.isArray(pending?.selectedRecommendationIds)
      ? pending.selectedRecommendationIds
      : []
  const appliedFeedbackBatch = Array.isArray(input.selectedFeedbackIds) && input.selectedFeedbackIds.length > 0
    ? input.selectedFeedbackIds
    : Array.isArray(pending?.selectedFeedbackIds)
      ? pending.selectedFeedbackIds
      : []

  if (!intentText && selectedIds.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Please clarify your feedback or select an Audience Resonance suggestion first',
    }
  }

  if (intentText) {
    const quarantine = evaluateCustomerTextQuarantine(intentText)
    if (quarantine.status === 'flagged') {
      return {
        ok: false,
        status: 422,
        error: quarantine.reason || 'Feedback flagged by safety filter',
      }
    }
  }

  const reviseCreditCost = BLUEPRINT_CREDITS.BLUEPRINT_GUIDED_REVISE
  const hasCredits = await CreditService.ensureCredits(ownerUserId, reviseCreditCost).catch(
    () => false
  )
  if (!hasCredits) {
    return {
      ok: false,
      status: 402,
      error: 'Studio credit balance temporarily reached. Please notify your producer.',
    }
  }

  const activeLocale = resolveClientPortalLocale(
    input.locale || payload.sectionAudioLanguage || 'en'
  )
  const storyLocale = activeLocale === 'zh-CN' ? 'zh' : activeLocale
  const intentForRouting =
    storyLocale === 'en' ? intentText : await englishForModel(intentText, storyLocale)

  const prevTreatment = (payload.treatment || {}) as Record<string, any>
  const prevBeats = Array.isArray(prevTreatment.beats) ? prevTreatment.beats : []

  // Route through SceneFlow's Blueprint Director (`executeGuidedRevise`)
  const guidedPayload = buildGuidedRevisePayload({
    incomingVariant: prevTreatment,
    userIntent: intentText,
    intentTextForRouting: intentForRouting,
    resonanceRecommendations: arRecs,
    selectedRecommendationIds: selectedIds,
    focusScope: 'all',
    storyLocale,
  })

  const guidedResult = await executeGuidedRevise(guidedPayload)
  let nextTreatment = mergeRevisionIntoVariant(prevTreatment, guidedResult.patch) as Record<
    string,
    any
  >

  // Preserve unchanged beat storyboard stills and detect modified/newly added beats for re-illustration
  const changedBeatIndices: number[] = []
  if (Array.isArray(nextTreatment.beats)) {
    nextTreatment.beats = nextTreatment.beats.map((nb: Record<string, any>, idx: number) => {
      const oldBeat = prevBeats[idx] as Record<string, any> | undefined
      const synopsisChanged =
        !oldBeat ||
        String(oldBeat.synopsis || '').trim() !== String(nb.synopsis || '').trim() ||
        String(oldBeat.title || '').trim() !== String(nb.title || '').trim()
      if (synopsisChanged) {
        changedBeatIndices.push(idx)
        return nb
      }
      const preservedImg =
        nb.imageUrl || oldBeat?.imageUrl || oldBeat?.storyboardStillUrl || undefined
      return preservedImg
        ? { ...nb, imageUrl: preservedImg, storyboardStillUrl: preservedImg }
        : nb
    })
  }

  if (changedBeatIndices.length > 0) {
    const reillustrated = await illustrateTreatmentBeatsForClientShare({
      ownerUserId,
      projectId,
      treatment: nextTreatment,
      storyLocale,
      beatIndices: changedBeatIndices,
      maxBeats: MAX_REVISED_STORYBOARD_BEATS,
      continuityReferencePhotos: payload.continuityReferencePhotos,
    })
    nextTreatment = reillustrated.treatment
  }

  await CreditService.charge(ownerUserId, reviseCreditCost, 'ai_usage', projectId, {
    operation: 'automated_client_blueprint_guided_revise',
  }).catch((e: unknown) => console.warn('[automatedClientBlueprint] Guided revise credit warning:', e))

  const nextRoundsUsed = Number(payload.shareSettings?.roundsUsed ?? 0) + 1
  const maxFeedbackRounds = Number(
    payload.shareSettings?.maxFeedbackRounds ?? DEFAULT_MAX_AUTOMATED_BLUEPRINT_REVISIONS
  )
  let arIterationsUsed = Number(payload.shareSettings?.arIterationsUsed ?? 0)
  const maxArIterations = Number(
    payload.shareSettings?.maxArIterations ?? DEFAULT_MAX_AUTOMATED_AR_ITERATIONS
  )
  let nextArSnapshot = payload.blueprintAudienceResonance ?? null

  // Auto-run Audience Resonance pass if under the cap
  if (arIterationsUsed < maxArIterations) {
    try {
      const arRes = await runAutomatedClientAudienceResonance({
        ownerUserId,
        projectId,
        treatment: nextTreatment,
        locale: activeLocale,
        targetAudienceText: payload.audienceDefinition?.description,
        iterationNumber: arIterationsUsed + 1,
      })
      nextArSnapshot = arRes.snapshot
      arIterationsUsed += 1
    } catch (arErr) {
      console.warn('[automatedClientBlueprint] Post-revise AR warning:', arErr)
    }
  }

  const prevAppliedIds = Array.isArray(payload.appliedFeedbackIds) ? payload.appliedFeedbackIds : []
  const mergedAppliedIds = Array.from(new Set([...prevAppliedIds, ...appliedFeedbackBatch]))
  const reviewLang = toBlueprintReviewLanguageCode(activeLocale)
  const nowIso = new Date().toISOString()

  const nextPayload: BlueprintSessionPayload = {
    ...payload,
    treatment: nextTreatment,
    heroImageUrl:
      resolveBlueprintHeroImageUrl(nextTreatment) ?? payload.heroImageUrl,
    pendingClientClarification: null,
    appliedFeedbackIds: mergedAppliedIds,
    blueprintAudienceResonance: nextArSnapshot,
    sectionAudioStatus: isGeminiTtsConfigured() ? 'pending' : payload.sectionAudioStatus,
    sectionAudioStartedAt: isGeminiTtsConfigured() ? nowIso : payload.sectionAudioStartedAt,
    sectionAudioLanguage: reviewLang,
    sectionAudioByLanguage: {},
    shareSettings: {
      ...payload.shareSettings,
      roundsUsed: nextRoundsUsed,
      maxFeedbackRounds,
      arIterationsUsed,
      maxArIterations,
      approvalStatus: 'pending_review',
    },
  }

  await CollabSession.update(
    { payload: nextPayload as unknown as Record<string, unknown> },
    { where: { id: sessionDbId(session) } }
  )

  // Re-generate narrated section audio automatically so audio stays live after every client revision
  if (isGeminiTtsConfigured() && sessionDbId(session)) {
    try {
      const { runShareSectionAudioGeneration } = await import(
        '@/lib/blueprint/generateShareSectionAudio'
      )
      await runShareSectionAudioGeneration(sessionDbId(session), {
        language: reviewLang,
      })
    } catch (ttsErr) {
      console.warn('[automatedClientBlueprint] Post-revise TTS regeneration warning:', ttsErr)
    }
  }

  // Sync updated Blueprint variant back onto Project metadata
  const project = await Project.findByPk(projectId).catch(() => null)
  if (project) {
    const md = ((project.metadata || {}) as Record<string, unknown>)
    const co = ((md.clientOrder || {}) as Record<string, unknown>)
    await project.update({
      title: String(nextTreatment.title || project.title),
      description: String(nextTreatment.logline || project.description),
      metadata: {
        ...md,
        filmTreatmentVariant: nextTreatment,
        variants: [nextTreatment],
        clientOrder: {
          ...co,
          blueprintRoundsUsed: nextRoundsUsed,
          roundsUsed: nextRoundsUsed,
          arIterationsUsed,
          lastClientActivityAt: nowIso,
          lastClientBlueprintRevisionAt: nowIso,
        },
      },
    })
  }

  const brandName =
    payload.shareSettings?.brandProfileSnapshot?.brandName ||
    payload.ownerDisplayName ||
    'Video Studio'
  const baseOrigin = (input.origin || getAppBaseUrl()).replace(/\/$/, '')
  const shareUrl = `${baseOrigin}/blueprint/share/${input.token}?lang=${encodeURIComponent(activeLocale)}`

  await sendAutomatedClientPortalEmail({
    toEmail: payload.shareSettings?.customerEmail,
    customerName: payload.shareSettings?.customerName,
    brandName,
    subject: `${brandName} — Updated Blueprint (Revision ${nextRoundsUsed}/${maxFeedbackRounds}) & Audience Resonance Score`,
    heading: `Your Blueprint Has Been Updated (Iteration ${nextRoundsUsed} of ${maxFeedbackRounds})`,
    paragraphs: [
      `Hi ${payload.shareSettings?.customerName || 'there'},`,
      `Your confirmed feedback has been applied by Blueprint Director${nextArSnapshot?.analysis?.overallScore ? ` and re-scored by Audience Resonance (${nextArSnapshot.analysis.overallScore}/100, Pass ${arIterationsUsed}/${maxArIterations})` : ''}.`,
      `Open your Director Portal below to review the updated storyboards and narrated audio, share with family, or click Approve when ready for your production quote.`,
    ],
    ctaLabel: 'Open Updated Blueprint & AR Score',
    ctaUrl: shareUrl,
  })

  return {
    ok: true,
    treatment: nextTreatment,
    roundsUsed: nextRoundsUsed,
    maxFeedbackRounds,
    arIterationsUsed,
    maxArIterations,
    blueprintAudienceResonance: nextArSnapshot,
  }
}

export async function runStandaloneCustomerArIteration(input: {
  token: string
  locale?: string
  origin?: string
}): Promise<
  | {
      ok: true
      arIterationsUsed: number
      maxArIterations: number
      blueprintAudienceResonance: SharedBlueprintARSnapshot
    }
  | { ok: false; status: number; error: string }
> {
  const resolved = await resolvePrimaryCustomerBlueprintSession(input.token)
  if (!resolved.ok) return resolved
  const { session, payload } = resolved

  const used = Number(payload.shareSettings?.arIterationsUsed ?? 0)
  const maxAr = Number(
    payload.shareSettings?.maxArIterations ?? DEFAULT_MAX_AUTOMATED_AR_ITERATIONS
  )
  if (used >= maxAr) {
    return {
      ok: false,
      status: 409,
      error: `AR_LIMIT_REACHED: All ${maxAr} automated Audience Resonance iterations have been used.`,
    }
  }

  const ownerUserId = String((session as { owner_user_id?: string }).owner_user_id || '')
  const projectId = String((session as { project_id?: string }).project_id || payload.projectId || '')
  const activeLocale = resolveClientPortalLocale(
    input.locale || payload.sectionAudioLanguage || 'en'
  )

  const arRes = await runAutomatedClientAudienceResonance({
    ownerUserId,
    projectId,
    treatment: (payload.treatment || {}) as Record<string, any>,
    locale: activeLocale,
    targetAudienceText: payload.audienceDefinition?.description,
    iterationNumber: used + 1,
  })

  const nextUsed = used + 1
  const nextPayload: BlueprintSessionPayload = {
    ...payload,
    blueprintAudienceResonance: arRes.snapshot,
    shareSettings: {
      ...payload.shareSettings,
      arIterationsUsed: nextUsed,
      maxArIterations: maxAr,
    },
  }

  await CollabSession.update(
    { payload: nextPayload as unknown as Record<string, unknown> },
    { where: { id: sessionDbId(session) } }
  )

  const brandName =
    payload.shareSettings?.brandProfileSnapshot?.brandName ||
    payload.ownerDisplayName ||
    'Video Studio'
  const baseOrigin = (input.origin || getAppBaseUrl()).replace(/\/$/, '')
  const shareUrl = `${baseOrigin}/blueprint/share/${input.token}?lang=${encodeURIComponent(activeLocale)}`

  await sendAutomatedClientPortalEmail({
    toEmail: payload.shareSettings?.customerEmail,
    customerName: payload.shareSettings?.customerName,
    brandName,
    subject: `${brandName} — Audience Resonance Report (${arRes.snapshot.analysis?.overallScore ?? 90}/100 · Pass ${nextUsed}/${maxAr})`,
    heading: `Audience Resonance Iteration ${nextUsed} of ${maxAr} Ready`,
    paragraphs: [
      `Your latest Audience Resonance analysis scored ${arRes.snapshot.analysis?.overallScore ?? 90}/100.`,
      `Open your shared Blueprint link below to inspect story recommendations or approve your Blueprint.`,
    ],
    ctaLabel: 'View Audience Resonance & Blueprint',
    ctaUrl: shareUrl,
  })

  return {
    ok: true,
    arIterationsUsed: nextUsed,
    maxArIterations: maxAr,
    blueprintAudienceResonance: arRes.snapshot,
  }
}

/**
 * Ensures a comment-only guest share link exists for family/team collaboration
 * (only callable by the primary customer token).
 */
export async function ensureGuestBlueprintShareLink(input: {
  token: string
  origin?: string
  locale?: string
}): Promise<
  | { ok: true; guestShareToken: string; guestShareUrl: string }
  | { ok: false; status: number; error: string }
> {
  const resolved = await resolvePrimaryCustomerBlueprintSession(input.token)
  if (!resolved.ok) return resolved
  const { session, payload } = resolved

  let guestShareToken = payload.shareSettings?.guestShareToken?.trim()
  if (!guestShareToken) {
    guestShareToken = crypto.randomBytes(20).toString('base64url')
    const nextPayload: BlueprintSessionPayload = {
      ...payload,
      shareSettings: {
        ...payload.shareSettings,
        guestShareToken,
      },
    }
    await CollabSession.update(
      { payload: nextPayload as unknown as Record<string, unknown> },
      { where: { id: sessionDbId(session) } }
    )
  }

  const activeLocale = resolveClientPortalLocale(
    input.locale || payload.sectionAudioLanguage || 'en'
  )
  const baseOrigin = (input.origin || getAppBaseUrl()).replace(/\/$/, '')
  const guestShareUrl = `${baseOrigin}/blueprint/share/${guestShareToken}?lang=${encodeURIComponent(activeLocale)}`

  return { ok: true, guestShareToken, guestShareUrl }
}

/**
 * Lists family/stakeholder feedback for Primary Customer triage so the customer can
 * filter & approve comments before spending an AI Blueprint iteration.
 */
export async function listGuestBlueprintFeedbackForPrimaryCustomer(input: {
  token: string
}): Promise<
  | { ok: true; items: BlueprintGuestFeedbackItem[] }
  | { ok: false; status: number; error: string }
> {
  const resolved = await resolvePrimaryCustomerBlueprintSession(input.token)
  if (!resolved.ok) return resolved
  const { session, payload } = resolved

  await ensureCollabBlueprintFeedbackTable().catch(() => undefined)
  const rows = await CollabBlueprintFeedback.findAll({
    where: { sessionId: sessionDbId(session) },
    order: [['createdAt', 'DESC']],
    limit: 100,
  })

  const appliedSet = new Set(Array.isArray(payload.appliedFeedbackIds) ? payload.appliedFeedbackIds : [])
  const dismissedSet = new Set(
    Array.isArray(payload.dismissedFeedbackIds) ? payload.dismissedFeedbackIds : []
  )

  const items: BlueprintGuestFeedbackItem[] = rows.map((row) => {
    const id = String(row.id)
    const status = appliedSet.has(id)
      ? 'applied'
      : dismissedSet.has(id)
        ? 'dismissed'
        : 'pending'
    return {
      id,
      reviewerName: row.reviewerName,
      overallScore: row.overallScore ?? null,
      sections: (row.sections as BlueprintFeedbackSections | null) ?? null,
      freeformNotes: row.freeformNotes ?? null,
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : String(row.createdAt || new Date().toISOString()),
      status,
    }
  })

  return { ok: true, items }
}

/**
 * Allows the primary customer to dismiss a family/team comment they choose not to incorporate.
 */
export async function dismissGuestBlueprintFeedback(input: {
  token: string
  feedbackId: string
}): Promise<{ ok: true; dismissedFeedbackIds: string[] } | { ok: false; status: number; error: string }> {
  const resolved = await resolvePrimaryCustomerBlueprintSession(input.token)
  if (!resolved.ok) return resolved
  const { session, payload } = resolved

  const cleanId = String(input.feedbackId || '').trim()
  if (!cleanId) {
    return { ok: false, status: 400, error: 'feedbackId is required' }
  }

  const prev = Array.isArray(payload.dismissedFeedbackIds) ? payload.dismissedFeedbackIds : []
  const dismissedFeedbackIds = Array.from(new Set([...prev, cleanId]))

  const nextPayload: BlueprintSessionPayload = {
    ...payload,
    dismissedFeedbackIds,
  }
  await CollabSession.update(
    { payload: nextPayload as unknown as Record<string, unknown> },
    { where: { id: sessionDbId(session) } }
  )

  return { ok: true, dismissedFeedbackIds }
}

/**
 * Adds a self-serve (or producer-granted) Iteration Top-Up Pack (+3 Blueprint Revisions & +2 AR Passes by default)
 * and records the automated add-on revenue onto both the share session and Project.metadata.clientOrder.
 */
export async function grantBlueprintIterationPack(input: {
  token: string
  packsCount?: number
  priceUsd?: number
  revisionsPerPack?: number
  arPassesPerPack?: number
  origin?: string
  locale?: string
  source?: 'client_self_serve' | 'producer_grant' | 'billing_webhook'
}): Promise<
  | {
      ok: true
      maxFeedbackRounds: number
      roundsUsed: number
      maxArIterations: number
      arIterationsUsed: number
      extraIterationPacksPurchased: number
      extraIterationRevenueUsd: number
    }
  | { ok: false; status: number; error: string }
> {
  const resolved = await resolvePrimaryCustomerBlueprintSession(input.token)
  if (!resolved.ok) return resolved
  const { session, payload } = resolved

  if (payload.shareSettings?.approvalStatus === 'approved') {
    return { ok: false, status: 409, error: 'BLUEPRINT_LOCKED: This Blueprint has already been approved.' }
  }

  const packsCount = Math.min(5, Math.max(1, Math.round(input.packsCount ?? 1)))
  const revisionsPerPack = Math.min(
    8,
    Math.max(1, Math.round(input.revisionsPerPack ?? payload.shareSettings?.iterationPackRevisions ?? DEFAULT_ITERATION_PACK_REVISIONS))
  )
  const arPassesPerPack = Math.min(
    5,
    Math.max(0, Math.round(input.arPassesPerPack ?? payload.shareSettings?.iterationPackArPasses ?? DEFAULT_ITERATION_PACK_AR_PASSES))
  )
  const packPriceUsd = Math.max(
    0,
    Number(input.priceUsd ?? payload.shareSettings?.iterationPackPriceUsd ?? DEFAULT_ITERATION_PACK_PRICE_USD)
  )

  const prevMaxRevisions = Number(
    payload.shareSettings?.maxFeedbackRounds ?? DEFAULT_MAX_AUTOMATED_BLUEPRINT_REVISIONS
  )
  const prevMaxAr = Number(
    payload.shareSettings?.maxArIterations ?? DEFAULT_MAX_AUTOMATED_AR_ITERATIONS
  )
  const nextMaxRevisions = Math.min(
    MAX_TOTAL_BLUEPRINT_REVISIONS_CAP,
    prevMaxRevisions + revisionsPerPack * packsCount
  )
  const nextMaxAr = Math.min(
    MAX_TOTAL_AR_ITERATIONS_CAP,
    prevMaxAr + arPassesPerPack * packsCount
  )
  const nextPacksPurchased =
    Number(payload.shareSettings?.extraIterationPacksPurchased ?? 0) + packsCount
  const addedRevenueUsd = input.source === 'producer_grant' && input.priceUsd === undefined
    ? 0
    : packPriceUsd * packsCount
  const nextExtraRevenueUsd =
    Number(payload.shareSettings?.extraIterationRevenueUsd ?? 0) + addedRevenueUsd
  const nowIso = new Date().toISOString()

  const nextPayload: BlueprintSessionPayload = {
    ...payload,
    shareSettings: {
      ...payload.shareSettings,
      maxFeedbackRounds: nextMaxRevisions,
      maxArIterations: nextMaxAr,
      extraIterationPacksPurchased: nextPacksPurchased,
      extraIterationRevenueUsd: nextExtraRevenueUsd,
    },
  }

  await CollabSession.update(
    { payload: nextPayload as unknown as Record<string, unknown> },
    { where: { id: sessionDbId(session) } }
  )

  const projectId = String((session as { project_id?: string }).project_id || payload.projectId || '')
  if (projectId) {
    const project = await Project.findByPk(projectId).catch(() => null)
    if (project) {
      const md = (project.metadata || {}) as Record<string, unknown>
      const co = (md.clientOrder || {}) as Record<string, unknown>
      await project.update({
        metadata: {
          ...md,
          clientOrder: {
            ...co,
            maxBlueprintRevisions: nextMaxRevisions,
            maxFeedbackRounds: nextMaxRevisions,
            maxArIterations: nextMaxAr,
            extraIterationPacksPurchased: nextPacksPurchased,
            extraIterationRevenueUsd: nextExtraRevenueUsd,
            lastClientActivityAt: nowIso,
          },
        },
      })
    }
  }

  const brandName =
    payload.shareSettings?.brandProfileSnapshot?.brandName ||
    payload.ownerDisplayName ||
    'Video Studio'
  const activeLocale = resolveClientPortalLocale(
    input.locale || payload.sectionAudioLanguage || 'en'
  )
  const baseOrigin = (input.origin || getAppBaseUrl()).replace(/\/$/, '')
  const shareUrl = `${baseOrigin}/blueprint/share/${input.token}?lang=${encodeURIComponent(activeLocale)}`

  await sendAutomatedClientPortalEmail({
    toEmail: payload.shareSettings?.customerEmail,
    customerName: payload.shareSettings?.customerName,
    brandName,
    subject: `${brandName} — +${revisionsPerPack * packsCount} Blueprint Iterations Unlocked`,
    heading: 'Extra Blueprint Iterations Are Ready',
    paragraphs: [
      `Hi ${payload.shareSettings?.customerName || 'there'},`,
      `Your Blueprint now has up to ${nextMaxRevisions} total AI-guided iterations and ${nextMaxAr} Audience Resonance passes.`,
      `Return to your Director Portal below to continue refining your storyboard and narration.`,
    ],
    ctaLabel: 'Continue Refining My Blueprint',
    ctaUrl: shareUrl,
  })

  return {
    ok: true,
    maxFeedbackRounds: nextMaxRevisions,
    roundsUsed: Number(payload.shareSettings?.roundsUsed ?? 0),
    maxArIterations: nextMaxAr,
    arIterationsUsed: Number(payload.shareSettings?.arIterationsUsed ?? 0),
    extraIterationPacksPurchased: nextPacksPurchased,
    extraIterationRevenueUsd: nextExtraRevenueUsd,
  }
}

/**
 * Best-effort notification to the Primary Customer when a family member or stakeholder
 * submits comment-only notes via the Guest Share link.
 */
export async function notifyPrimaryCustomerOfGuestFeedback(input: {
  payload: BlueprintSessionPayload
  primaryShareToken: string
  reviewerName: string
  excerpt: string
  origin?: string
}): Promise<boolean> {
  const email = input.payload.shareSettings?.customerEmail
  if (!email) return false
  const brandName =
    input.payload.shareSettings?.brandProfileSnapshot?.brandName ||
    input.payload.ownerDisplayName ||
    'Video Studio'
  const baseOrigin = (input.origin || getAppBaseUrl()).replace(/\/$/, '')
  const lang = input.payload.sectionAudioLanguage || 'en'
  const shareUrl = `${baseOrigin}/blueprint/share/${input.primaryShareToken}?lang=${encodeURIComponent(lang)}`

  return sendAutomatedClientPortalEmail({
    toEmail: email,
    customerName: input.payload.shareSettings?.customerName,
    brandName,
    subject: `${brandName} — ${input.reviewerName} left feedback on your Blueprint`,
    heading: `New Comment from ${input.reviewerName}`,
    paragraphs: [
      `Hi ${input.payload.shareSettings?.customerName || 'there'},`,
      `${input.reviewerName} reviewed your Blueprint and left feedback for you to filter: "${input.excerpt.slice(0, 260)}"`,
      `No changes have been applied automatically. Open your Director Portal below to review their notes and decide which ones to include in your next AI Blueprint iteration.`,
    ],
    ctaLabel: 'Review & Filter Comment',
    ctaUrl: shareUrl,
  })
}

/**
 * Re-illustrates matched storyboard chapters using the customer's uploaded real
 * Continuity reference photos (characters, locations, props), consuming 1 Blueprint
 * iteration so family/team stakeholders see true subject likeness before committing
 * to full Production or downloading a standalone 1080p Storyboard MP4.
 */
export async function applyCustomerContinuityPhotosIteration(input: {
  token: string
  locale?: string
  origin?: string
}): Promise<
  | {
      ok: true
      treatment: Record<string, any>
      generatedCount: number
      roundsUsed: number
      maxFeedbackRounds: number
      continuityReferencePhotos: BlueprintContinuityReferencePhoto[]
    }
  | { ok: false; status: number; error: string }
> {
  const resolved = await resolvePrimaryCustomerBlueprintSession(input.token)
  if (!resolved.ok) return resolved
  const { session, payload } = resolved

  const allowPhotoIteration =
    payload.shareSettings?.allowPhotoLikenessIteration !== false &&
    payload.shareSettings?.brandProfileSnapshot?.blueprintDeliveryConfig
      ?.allowPhotoLikenessIteration !== false
  if (!allowPhotoIteration) {
    return {
      ok: false,
      status: 403,
      error: 'Photo-likeness Blueprint iterations are not enabled for this link.',
    }
  }

  if (payload.shareSettings?.approvalStatus === 'approved') {
    return {
      ok: false,
      status: 409,
      error: 'BLUEPRINT_LOCKED: This Blueprint has already been approved.',
    }
  }
  if (isBlueprintRoundLimitReached(payload.shareSettings)) {
    return {
      ok: false,
      status: 409,
      error: 'ROUND_LIMIT_REACHED: All included automated Blueprint iterations have been used.',
    }
  }

  const photos = Array.isArray(payload.continuityReferencePhotos)
    ? payload.continuityReferencePhotos.filter((p) => Boolean(p?.imageUrl))
    : []
  if (photos.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Please upload at least one character, location, or object photo first.',
    }
  }

  const ownerUserId = String((session as { owner_user_id?: string }).owner_user_id || '')
  const projectId = String((session as { project_id?: string }).project_id || payload.projectId || '')
  if (!ownerUserId || !projectId) {
    return { ok: false, status: 400, error: 'Session is missing owner or project reference' }
  }

  const treatment = (payload.treatment || {}) as Record<string, any>
  const rawBeats: Record<string, any>[] = Array.isArray(treatment.beats) ? treatment.beats : []
  if (rawBeats.length === 0) {
    return { ok: false, status: 400, error: 'Blueprint has no storyboard chapters to illustrate' }
  }

  // Match beats that reference uploaded characters/locations/props; fall back to first N chapters
  // if names differ slightly so the customer always receives personalized illustrations.
  const matchedIndices: number[] = []
  rawBeats.forEach((beat, idx) => {
    if (matchContinuityReferencesForBeat(beat, photos).length > 0) {
      matchedIndices.push(idx)
    }
  })
  const targetIndices =
    matchedIndices.length > 0
      ? matchedIndices.slice(0, MAX_REVISED_STORYBOARD_BEATS)
      : rawBeats.map((_, idx) => idx).slice(0, MAX_REVISED_STORYBOARD_BEATS)

  const activeLocale = resolveClientPortalLocale(
    input.locale || payload.sectionAudioLanguage || 'en'
  )
  const storyLocale = activeLocale === 'zh-CN' ? 'zh' : activeLocale

  const illustrated = await illustrateTreatmentBeatsForClientShare({
    ownerUserId,
    projectId,
    treatment,
    storyLocale,
    beatIndices: targetIndices,
    maxBeats: MAX_REVISED_STORYBOARD_BEATS,
    continuityReferencePhotos: photos,
  })

  const nextRoundsUsed = Number(payload.shareSettings?.roundsUsed ?? 0) + 1
  const maxFeedbackRounds = Number(
    payload.shareSettings?.maxFeedbackRounds ?? DEFAULT_MAX_AUTOMATED_BLUEPRINT_REVISIONS
  )
  const updatedPhotos = photos.map((p) => ({
    ...p,
    appliedInIteration: nextRoundsUsed,
  }))

  const nextPayload: BlueprintSessionPayload = {
    ...payload,
    treatment: illustrated.treatment,
    heroImageUrl: illustrated.heroImageUrl ?? payload.heroImageUrl,
    continuityReferencePhotos: updatedPhotos,
    shareSettings: {
      ...(payload.shareSettings || {}),
      roundsUsed: nextRoundsUsed,
    },
  }

  await CollabSession.update(
    { payload: nextPayload as unknown as Record<string, unknown> },
    { where: { id: sessionDbId(session) } }
  )

  const project = await Project.findByPk(projectId).catch(() => null)
  if (project) {
    const md = (project.metadata || {}) as Record<string, unknown>
    const co = (md.clientOrder || {}) as Record<string, unknown>
    await project.update({
      metadata: {
        ...md,
        filmTreatmentVariant: illustrated.treatment,
        variants: [illustrated.treatment],
        clientOrder: {
          ...co,
          revisionCount: nextRoundsUsed,
          lastClientActivityAt: new Date().toISOString(),
        },
      },
    })
  }

  const brandName =
    payload.shareSettings?.brandProfileSnapshot?.brandName ||
    payload.ownerDisplayName ||
    'Video Studio'
  const baseOrigin = (input.origin || getAppBaseUrl()).replace(/\/$/, '')
  const shareUrl = `${baseOrigin}/blueprint/share/${input.token}?lang=${encodeURIComponent(activeLocale)}`

  await sendAutomatedClientPortalEmail({
    toEmail: payload.shareSettings?.customerEmail,
    customerName: payload.shareSettings?.customerName,
    brandName,
    subject: `${brandName} — Your Storyboard Has Been Updated With Your Real Photos (Iteration ${nextRoundsUsed}/${maxFeedbackRounds})`,
    heading: 'Your Personalized Photo-Likeness Storyboard Is Ready',
    paragraphs: [
      `Hi ${payload.shareSettings?.customerName || 'there'},`,
      `We re-illustrated ${illustrated.generatedCount || targetIndices.length} chapter storyboard frame(s) grounded in your uploaded reference photos (${photos.map((p) => p.slotName).join(', ')}).`,
      'Open your Blueprint Portal below to preview the updated storyboard, share it with family or teammates, or approve it to request your production quote.',
    ],
    ctaLabel: 'View Updated Storyboard',
    ctaUrl: shareUrl,
  })

  return {
    ok: true,
    treatment: illustrated.treatment,
    generatedCount: illustrated.generatedCount,
    roundsUsed: nextRoundsUsed,
    maxFeedbackRounds,
    continuityReferencePhotos: updatedPhotos,
  }
}
