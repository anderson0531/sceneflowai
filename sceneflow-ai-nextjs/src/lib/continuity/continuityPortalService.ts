import crypto from 'crypto'
import { sequelize } from '@/config/database'
import CollabSession from '@/models/CollabSession'
import ClientAssetSubmission, {
  type ClientAssetSubmissionMetadata,
  type ContinuitySlotType,
} from '@/models/ClientAssetSubmission'
import Project from '@/models/Project'
import { ensureProducerPlatformSchema } from '@/lib/database/migrateProducerPlatform'
import {
  getLatestCustomerConsent,
  getOrCreateProducerProfile,
  toBrandProfileSnapshot,
  type BrandProfileSnapshot,
} from '@/lib/producer/producerProfileService'
import { evaluateCustomerTextQuarantine } from '@/lib/producer/quarantineCheck'
import { resolveClientPortalLocale, type ClientPortalLocale } from '@/lib/intake/clientPortalCopy'
import { createReferenceAsset } from '@/lib/referenceLibrary/assetRepository'
import { notifyUser } from '@/lib/jobs/jobService'
import { propagateEraVoiceDnaToSiblingCharacters } from '@/lib/continuity/eraVoicePropagation'
import {
  buildHostEnrollmentPortalSlots,
  buildHostEnrollmentQrUrl,
  mergeHostEnrollmentSubmissionIntoCharacter,
  parseHostAngleSlotId,
  type HostEnrollmentAngle,
  type HostIdentityBundle,
} from '@/lib/continuity/hostEnrollmentService'
import type { ClientProductionStyleId } from '@/lib/continuity/clientPrepGuideCopy'
import { isRealEstateGenreOrText } from '@/lib/content/contentIntent'

export type RealEstatePropertyCategory =
  | 'agent_homeowner'
  | 'room'
  | 'exterior'
  | 'neighborhood'
  | 'home_feature'

export type CompassDirection = 'N' | 'E' | 'S' | 'W'

export type PropertyTourDeliveryModePreference = 'stills_audio' | 'full_motion_video'

export interface ContinuityPortalSlot {
  slotId: string
  slotType: ContinuitySlotType
  name: string
  parentId?: string
  parentName?: string
  role?: string
  description: string
  referenceImageUrl?: string | null
  needsClientPhoto: boolean
  hasVoiceProfile?: boolean
  voiceSummary?: string | null
  voiceProvider?: string | null
  /** Real Estate categorization for grouped upload UX */
  propertyCategory?: RealEstatePropertyCategory
  /** Cardinal directions requested for interior room continuity uploads */
  compassDirections?: CompassDirection[]
  /** Phase 1E QR host enrollment angle tag (`front_0`, `left_45`, `right_45`) */
  hostEnrollmentAngle?: HostEnrollmentAngle
  clientDecision?: 'pending' | 'approved' | 'revision_requested'
  clientNote?: string
}

export interface ContinuityScenePromptCard {
  sceneId: string
  sceneNumber: number
  title: string
  promptCue: string
  eraOrSetting?: string
  suggestedDurationSec: number
  deliveryFormatHint?: 'archival_photo' | 'ai_reenactment' | 'live_subject_intro'
}

export interface ContinuitySessionPayload {
  type: 'continuity'
  projectId: string
  projectTitle?: string
  clientMode?: boolean
  allowUploads?: boolean
  /** Enables per-character Voice Capture & Consent (ON by default, collapsed per character card) */
  allowVoiceCapture?: boolean
  /** Enables Live Video & Story Audio Clip uploads (auto-ON for memoirs/documentaries, toggleable) */
  allowVideoClips?: boolean
  locale: ClientPortalLocale
  maxRounds: number
  roundsUsed: number
  approvalStatus: 'pending_review' | 'changes_requested' | 'approved'
  lastReviewerName?: string
  lastReviewedAt?: string
  generalNotes?: string
  /** Optional 10-second phonetic pronunciation guide for surnames, towns, or brand terms */
  pronunciationNotes?: string
  clientGroupSlug?: string
  brandProfileSnapshot: BrandProfileSnapshot
  slots: ContinuityPortalSlot[]
  /** Guided Teleprompter / Memory Prompt Cards for recording live intros & story narration */
  scenePromptCards?: ContinuityScenePromptCard[]
  /** Customer's preferred production style chosen inside the Continuity Prep Guide */
  preferredProductionStyle?: ClientProductionStyleId
  /** True when the project is a Real Estate walkthrough / property tour */
  isRealEstate?: boolean
  /** SceneFlow Immersive Tour delivery mode preference (Stills+Audio vs Full Motion Video) */
  tourDeliveryMode?: PropertyTourDeliveryModePreference
  /** Phase 1E: `'host_enrollment'` enables QR "Groom Once" 3-angle + voice capture mode */
  portalMode?: 'standard' | 'host_enrollment'
  /** Target characterId when `portalMode === 'host_enrollment'` */
  hostEnrollmentCharacterId?: string
  /** Requires acknowledging the mandatory Grooming/Lighting/Quiet-Room prep checklist before scan */
  hostGroomingPrepRequired?: boolean
}

export function isRealEstateProject(
  project: Pick<Project, 'metadata'> & { genre?: string | null; title?: string | null }
): boolean {
  const md = ((project.metadata || {}) as Record<string, any>)
  if (
    md.contentIntent === 'real_estate' ||
    md.clientOrder?.vertical === 'real_estate_tour' ||
    md.clientOrder?.narrativeMode === 'property_showcase' ||
    md.clientOrder?.isRealEstateTour === true ||
    md.filmTreatmentVariant?.isRealEstateTour === true ||
    md.filmTreatmentVariant?.contentIntent === 'real_estate'
  ) {
    return true
  }
  const candidates = [
    project.genre,
    project.title,
    md.genre,
    md.filmTreatmentVariant?.genre,
    md.filmTreatmentVariant?.title,
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
  return isRealEstateGenreOrText(candidates)
}

export function classifyRealEstateLocationCategory(
  name: string,
  description: string,
  explicitCategory?: string
): 'room' | 'exterior' | 'neighborhood' {
  if (
    explicitCategory === 'room' ||
    explicitCategory === 'exterior' ||
    explicitCategory === 'neighborhood'
  ) {
    return explicitCategory
  }
  const combined = `${name} ${description}`.toLowerCase()
  if (
    /\b(neighborhood|community|downtown|waterfront|beach|park|trails?|cafe|dining|restaurants?|schools?|transit|marina|village|walkable|shopping|district|golf|clubhouse)\b/i.test(
      combined
    )
  ) {
    return 'neighborhood'
  }
  if (
    /\b(exterior|curb|facade|front\s*yard|backyard|patio|pool|deck|terrace|garden|aerial|driveway|courtyard|rooftop|balcony|outdoor|lawn|porch|lanai|veranda)\b/i.test(
      combined
    )
  ) {
    return 'exterior'
  }
  return 'room'
}

/**
 * Auto-enables live video & audio clip uploads by default for memoir, legacy,
 * documentary, biographical, and testimonial projects while keeping casual commercial
 * photo-approval links streamlined unless the producer opts in.
 */
export function inferDefaultAllowVideoClips(project: Pick<Project, 'metadata'> & { genre?: string | null }): boolean {
  const md = ((project.metadata || {}) as Record<string, any>)
  const candidates = [
    project.genre,
    md.genre,
    md.intakeVerticalId,
    md.clientOrder?.verticalId,
    md.clientOrder?.narrativeMode,
    md.filmTreatmentVariant?.genre,
    md.visionPhase?.genre,
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
    .toLowerCase()

  return /(?:^|[\s_/-])(memoir|biograph|documentary|legacy|testimonial|interview|family history)/i.test(
    candidates
  )
}

export function isContinuityPayload(
  payload: Record<string, unknown> | null | undefined
): payload is Record<string, unknown> & ContinuitySessionPayload {
  return payload?.type === 'continuity'
}

export async function resolveActiveContinuitySession(token: string) {
  const session = await CollabSession.findOne({
    where: { token, status: 'active' },
  })
  if (!session) return null
  const expiresAt = (session as { expires_at?: Date | null }).expires_at
  if (expiresAt && new Date(expiresAt) < new Date()) return null
  const payload = session.payload as Record<string, unknown> | null
  if (!isContinuityPayload(payload)) return null
  return { session, payload }
}

/**
 * Extracts Character, Wardrobe, Location (including `locationReferences` + `sceneReferences`),
 * Location Version, and Prop slots from a Project's Blueprint and Production metadata.
 */
export function extractContinuitySlotsFromProject(
  project: Pick<Project, 'metadata'> & { genre?: string | null; title?: string | null }
): ContinuityPortalSlot[] {
  const md = ((project.metadata || {}) as Record<string, unknown>)
  const visionPhase = ((md.visionPhase || {}) as Record<string, any>)
  const variant = ((md.filmTreatmentVariant || {}) as Record<string, any>)
  const realEstate = isRealEstateProject(project)
  const slots: ContinuityPortalSlot[] = []

  const vpChars = Array.isArray(visionPhase.characters) ? visionPhase.characters : []
  const bpChars = Array.isArray(variant.character_descriptions)
    ? variant.character_descriptions
    : []
  const charSource = vpChars.length > 0 ? vpChars : bpChars

  charSource.forEach((c: any, idx: number) => {
    const charSlotId = String(c.id || `char-${idx + 1}`)
    const charName = String(c.name || `Character ${idx + 1}`)
    const hasVoiceProfile = Boolean(
      c.googleVoiceCloningKey ||
        c.voiceReferenceAudioUrl ||
        c.voiceAcousticDna ||
        c.voiceDesignPrompt
    )
    const voiceSummary =
      c.voiceAcousticDna?.summary ||
      c.veoVoiceCue ||
      c.voiceDescription ||
      null
    slots.push({
      slotId: charSlotId,
      slotType: 'character',
      name: charName,
      role: c.role ? String(c.role) : undefined,
      description: String(c.description || c.appearanceDescription || c.appearance || ''),
      referenceImageUrl: c.referenceImage || c.imageUrl || null,
      needsClientPhoto: !(c.referenceImage || c.imageUrl),
      hasVoiceProfile,
      voiceSummary: voiceSummary ? String(voiceSummary).slice(0, 160) : null,
      voiceProvider: c.googleVoiceCloningKey
        ? 'google-clone'
        : c.voiceAcousticDna
          ? 'google-dna'
          : c.voiceProvider || null,
      ...(realEstate ? { propertyCategory: 'agent_homeowner' as const } : {}),
      clientDecision: 'pending',
    })

    const wardrobes = Array.isArray(c.wardrobes) ? c.wardrobes : []
    wardrobes.forEach((w: any, wIdx: number) => {
      const wId = String(w.id || `w-${wIdx + 1}`)
      slots.push({
        slotId: `wardrobe:${charSlotId}:${wId}`,
        slotType: 'wardrobe',
        parentId: charSlotId,
        parentName: charName,
        name: `${charName} — ${String(w.name || `Wardrobe ${wIdx + 1}`)}`,
        description: String(w.description || w.outfitDescription || ''),
        referenceImageUrl: w.fullBodyUrl || w.previewImageUrl || w.imageUrl || null,
        needsClientPhoto: !(w.fullBodyUrl || w.previewImageUrl || w.imageUrl),
        clientDecision: 'pending',
      })
    })
  })

  const refs = (visionPhase.references || {}) as Record<string, any>
  // Canonical Production Stage location store is `locationReferences`; also merge legacy `sceneReferences`
  const locRefs = Array.isArray(refs.locationReferences) ? refs.locationReferences : []
  const sceneRefs = Array.isArray(refs.sceneReferences) ? refs.sceneReferences : []
  const seenLocKeys = new Set<string>()
  const mergedLocations: any[] = []

  for (const loc of [...locRefs, ...sceneRefs]) {
    if (!loc) continue
    const dedupeKey = `${String(loc.id || '').toLowerCase()}::${String(loc.name || '').trim().toLowerCase()}`
    if (seenLocKeys.has(dedupeKey)) continue
    seenLocKeys.add(dedupeKey)
    mergedLocations.push(loc)
  }

  mergedLocations.forEach((loc: any, idx: number) => {
    const locSlotId = String(loc.id || `loc-${idx + 1}`)
    const locName = String(loc.name || `Location ${idx + 1}`)
    const locDesc = String(loc.description || '')
    const reCategory = realEstate
      ? classifyRealEstateLocationCategory(locName, locDesc, loc.roomCategory)
      : undefined
    const needsCompass =
      realEstate &&
      (loc.requiresCardinalAngles === true ||
        (loc.requiresCardinalAngles !== false && reCategory === 'room'))
    slots.push({
      slotId: locSlotId,
      slotType: 'location',
      name: locName,
      description: locDesc,
      referenceImageUrl: loc.imageUrl || loc.referenceImage || null,
      needsClientPhoto: !(loc.imageUrl || loc.referenceImage),
      ...(reCategory ? { propertyCategory: reCategory } : {}),
      ...(needsCompass ? { compassDirections: ['N', 'E', 'S', 'W'] as CompassDirection[] } : {}),
      clientDecision: 'pending',
    })

    const versions = Array.isArray(loc.versions) ? loc.versions : []
    versions.forEach((ver: any, vIdx: number) => {
      const verId = String(ver.id || `ver-${vIdx + 1}`)
      slots.push({
        slotId: `locver:${locSlotId}:${verId}`,
        slotType: 'location_version',
        parentId: locSlotId,
        parentName: locName,
        name: `${locName} — ${String(ver.label || ver.name || `State ${vIdx + 1}`)}`,
        description: String(ver.description || ''),
        referenceImageUrl: ver.imageUrl || ver.referenceImage || null,
        needsClientPhoto: !(ver.imageUrl || ver.referenceImage),
        clientDecision: 'pending',
      })
    })
  })

  const objRefs = Array.isArray(refs.objectReferences) ? refs.objectReferences : []
  objRefs.forEach((prop: any, idx: number) => {
    slots.push({
      slotId: String(prop.id || `prop-${idx + 1}`),
      slotType: 'prop',
      name: String(prop.name || `Prop ${idx + 1}`),
      description: String(prop.description || ''),
      referenceImageUrl: prop.imageUrl || prop.referenceImage || null,
      needsClientPhoto: !(prop.imageUrl || prop.referenceImage),
      ...(realEstate ? { propertyCategory: 'home_feature' as const } : {}),
      clientDecision: 'pending',
    })
  })

  if (slots.length === 0) {
    slots.push(
      {
        slotId: 'char-1',
        slotType: 'character',
        name: 'Primary Subject / Cast',
        description: 'Upload portrait or family photos across key eras.',
        referenceImageUrl: null,
        needsClientPhoto: true,
        clientDecision: 'pending',
      },
      {
        slotId: 'loc-1',
        slotType: 'location',
        name: 'Featured Location / Property',
        description: 'Upload room, exterior, or milestone setting photos.',
        referenceImageUrl: null,
        needsClientPhoto: true,
        clientDecision: 'pending',
      },
      {
        slotId: 'prop-1',
        slotType: 'prop',
        name: 'Featured Keepsake / Product',
        description: 'Upload close-up photos of meaningful objects or brand assets.',
        referenceImageUrl: null,
        needsClientPhoto: true,
        clientDecision: 'pending',
      }
    )
  }

  return slots
}

/**
 * Extracts Guided Teleprompter / Memory Prompt Cards from the project's script scenes
 * or intake resonating beats so memoir subjects have crystal-clear cues when recording
 * live scene intros or spoken story voiceovers on their phone.
 */
export function extractScenePromptCardsFromProject(
  project: Pick<Project, 'metadata'>
): ContinuityScenePromptCard[] {
  const md = ((project.metadata || {}) as Record<string, any>)
  const vp = ((md.visionPhase || {}) as Record<string, any>)
  const scenes: any[] =
    (Array.isArray(vp?.script?.script?.scenes) && vp.script.script.scenes) ||
    (Array.isArray(vp?.script?.scenes) && vp.script.scenes) ||
    (Array.isArray(vp?.scenes) && vp.scenes) ||
    []

  const cards: ContinuityScenePromptCard[] = []

  if (scenes.length > 0) {
    scenes.slice(0, 12).forEach((scene: any, idx: number) => {
      const sceneNum = Number(scene?.sceneNumber || idx + 1)
      const sceneId = String(scene?.id || scene?.sceneId || `scene-${sceneNum}`)
      const heading = String(scene?.heading || scene?.title || `Chapter ${sceneNum}`).trim()
      const narration = String(scene?.narration || scene?.voiceover || '').trim()
      const visual = String(scene?.visualDescription || scene?.action || scene?.summary || '').trim()
      const cueSource = narration || visual || `Share a short 15-second memory introducing "${heading}".`
      const promptCue = cueSource.length > 240 ? `${cueSource.slice(0, 237).trim()}...` : cueSource

      cards.push({
        sceneId,
        sceneNumber: sceneNum,
        title: heading.slice(0, 100),
        promptCue,
        eraOrSetting: scene?.location || scene?.setting || undefined,
        suggestedDurationSec: narration ? Math.min(35, Math.max(10, Math.round(narration.split(/\s+/).length / 2.2))) : 20,
        deliveryFormatHint: 'live_subject_intro',
      })
    })
    return cards
  }

  // Fallback to Film Treatment / Client Intake beats before full script exists
  const intakeBeats: any[] =
    (Array.isArray(md.clientOrder?.resonatingBeats) && md.clientOrder.resonatingBeats) ||
    (Array.isArray(md.filmTreatmentVariant?.beats) && md.filmTreatmentVariant.beats) ||
    []

  intakeBeats.slice(0, 10).forEach((beat: any, idx: number) => {
    const title = String(beat?.title || beat?.beat_title || `Memory ${idx + 1}`).trim()
    const summary = String(beat?.summary || beat?.description || '').trim()
    const era = beat?.eraOrAge || beat?.settingHint || undefined
    cards.push({
      sceneId: String(beat?.id || `beat-${idx + 1}`),
      sceneNumber: idx + 1,
      title: title.slice(0, 100),
      promptCue:
        summary.slice(0, 240) ||
        `In your own words, tell the story of "${title}" as if sharing it with family.`,
      eraOrSetting: era ? String(era).slice(0, 80) : undefined,
      suggestedDurationSec: 20,
      deliveryFormatHint: beat?.deliveryFormatHint || 'live_subject_intro',
    })
  })

  return cards
}

export async function getActiveContinuitySessionForProject(
  projectId: string,
  origin: string
): Promise<{
  session: CollabSession
  payload: ContinuitySessionPayload
  shareUrl: string
} | null> {
  await ensureProducerPlatformSchema()
  const rows = await CollabSession.findAll({
    where: {
      project_id: projectId,
      status: 'active',
    },
    order: [['created_at', 'DESC']],
    limit: 15,
  })
  const now = new Date()
  for (const row of rows) {
    const expiresAt = (row as { expires_at?: Date | null }).expires_at
    if (expiresAt && new Date(expiresAt) < now) continue
    const p = row.payload as Record<string, unknown> | null
    if (isContinuityPayload(p)) {
      const shareUrl = `${origin}/share/continuity/${row.token}?lang=${encodeURIComponent(
        p.locale || 'en'
      )}`
      return { session: row, payload: p, shareUrl }
    }
  }
  return null
}

export async function createOrUpdateContinuityPortalLink(input: {
  project: Project
  ownerUserId: string
  ownerDisplayName?: string
  clientMode?: boolean
  allowUploads?: boolean
  allowVoiceCapture?: boolean
  allowVideoClips?: boolean
  locale?: string
  maxRounds?: number
  clientGroupSlug?: string
  expiresInDays?: number
  origin: string
  /** Phase 1E: `'host_enrollment'` adds Front + ±45° + Voice Calibration QR slots for a podcast host */
  portalMode?: 'standard' | 'host_enrollment'
  hostEnrollmentCharacterId?: string
  hostEnrollmentCharacterName?: string
}): Promise<{
  token: string
  sessionId: string
  url: string
  qrPayloadUrl?: string
  clientMode: boolean
  allowUploads: boolean
  allowVoiceCapture: boolean
  allowVideoClips: boolean
  portalMode: 'standard' | 'host_enrollment'
  hostEnrollmentCharacterId?: string
  approvalStatus: ContinuitySessionPayload['approvalStatus']
  slots: ContinuityPortalSlot[]
}> {
  await ensureProducerPlatformSchema()
  const clientMode = input.clientMode === true
  const profile = await getOrCreateProducerProfile(input.ownerUserId)

  if (clientMode && !profile.commercial_addendum_accepted_at) {
    throw new Error(
      'COMMERCIAL_ADDENDUM_REQUIRED: Accept the Commercial Producer Addendum in Producer Settings before creating white-label B2B2C client continuity links.'
    )
  }

  const projectMd = ((input.project.metadata || {}) as Record<string, any>)
  const projectLocaleFallback =
    projectMd.clientOrder?.locale ||
    projectMd.storyLocale ||
    'en'
  const locale = resolveClientPortalLocale(input.locale || projectLocaleFallback)
  const brandSnapshot: BrandProfileSnapshot = clientMode
    ? toBrandProfileSnapshot(profile, input.ownerDisplayName || 'Studio Producer')
    : {
        brandName: profile.brand_name?.trim() || input.ownerDisplayName || 'SceneFlow Studio',
        logoUrl: profile.brand_logo_url || undefined,
        primaryColor: profile.primary_color || '#06b6d4',
        hideSceneFlowBranding: false,
      }
  const maxRounds = Math.min(
    10,
    Math.max(1, Math.round(input.maxRounds ?? profile.default_max_rounds ?? 3))
  )
  const allowUploads = input.allowUploads !== false
  const defaultVideoClips = inferDefaultAllowVideoClips(input.project)
  const allowVoiceCapture = input.allowVoiceCapture !== false
  const allowVideoClips =
    input.allowVideoClips !== undefined ? Boolean(input.allowVideoClips) : defaultVideoClips
  const freshSlots = extractContinuitySlotsFromProject(input.project)
  const portalMode: 'standard' | 'host_enrollment' =
    input.portalMode === 'host_enrollment' ? 'host_enrollment' : 'standard'
  const vpChars = Array.isArray(projectMd.visionPhase?.characters)
    ? (projectMd.visionPhase.characters as Array<Record<string, any>>)
    : []
  const resolvedHostChar =
    portalMode === 'host_enrollment'
      ? vpChars.find(
          (c) => String(c.id || '') === String(input.hostEnrollmentCharacterId || '')
        ) || vpChars[0]
      : undefined
  const hostCharId =
    portalMode === 'host_enrollment'
      ? String(input.hostEnrollmentCharacterId || resolvedHostChar?.id || 'host_primary').trim()
      : undefined
  const hostCharName =
    portalMode === 'host_enrollment'
      ? String(input.hostEnrollmentCharacterName || resolvedHostChar?.name || 'Podcast Host').trim()
      : undefined
  const enrollmentSlots: ContinuityPortalSlot[] =
    portalMode === 'host_enrollment' && hostCharId && hostCharName
      ? buildHostEnrollmentPortalSlots({
          characterId: hostCharId,
          characterName: hostCharName,
          existingBundle: (resolvedHostChar?.hostIdentityBundle ||
            null) as Partial<HostIdentityBundle> | null,
          includeFullBodyWardrobe: true,
        })
      : []
  const existingSlotIds = new Set(enrollmentSlots.map((s) => s.slotId))
  const combinedFreshSlots: ContinuityPortalSlot[] =
    portalMode === 'host_enrollment'
      ? [...enrollmentSlots, ...freshSlots.filter((s) => !existingSlotIds.has(s.slotId))]
      : freshSlots
  const freshPromptCards = extractScenePromptCardsFromProject(input.project)
  const realEstateFlag = isRealEstateProject(input.project)
  const existingDeliveryMode: PropertyTourDeliveryModePreference | undefined =
    projectMd.clientOrder?.tourDeliveryMode === 'full_motion_video'
      ? 'full_motion_video'
      : projectMd.clientOrder?.tourDeliveryMode === 'stills_audio'
        ? 'stills_audio'
        : realEstateFlag
          ? 'stills_audio'
          : undefined

  const existing = await getActiveContinuitySessionForProject(input.project.id, input.origin)
  if (existing) {
    const p = existing.payload
    const prevBySlot = new Map(p.slots.map((s) => [s.slotId, s]))
    const mergedSlots = combinedFreshSlots.map((slot) => {
      const prev = prevBySlot.get(slot.slotId)
      return prev
        ? {
            ...slot,
            clientDecision: prev.clientDecision,
            clientNote: prev.clientNote,
          }
        : slot
    })
    const effectiveClientMode = input.clientMode !== undefined ? clientMode : Boolean(p.clientMode)
    const effectiveAllowUploads =
      input.allowUploads !== undefined ? allowUploads : p.allowUploads !== false
    const effectiveAllowVoiceCapture =
      input.allowVoiceCapture !== undefined
        ? Boolean(input.allowVoiceCapture)
        : portalMode === 'host_enrollment'
          ? true
          : p.allowVoiceCapture !== false
    const effectiveAllowVideoClips =
      input.allowVideoClips !== undefined
        ? Boolean(input.allowVideoClips)
        : p.allowVideoClips !== undefined
          ? Boolean(p.allowVideoClips)
          : defaultVideoClips

    const effectivePortalMode =
      input.portalMode !== undefined ? portalMode : (p.portalMode ?? 'standard')
    const effectiveHostCharId = hostCharId || p.hostEnrollmentCharacterId

    const nextPayload: ContinuitySessionPayload = {
      ...p,
      projectTitle: input.project.title || p.projectTitle,
      clientMode: effectiveClientMode,
      allowUploads: effectiveAllowUploads,
      allowVoiceCapture: effectiveAllowVoiceCapture,
      allowVideoClips: effectiveAllowVideoClips,
      locale,
      maxRounds,
      brandProfileSnapshot: brandSnapshot,
      clientGroupSlug: input.clientGroupSlug || p.clientGroupSlug,
      slots: mergedSlots,
      scenePromptCards: freshPromptCards,
      isRealEstate: realEstateFlag || Boolean(p.isRealEstate),
      portalMode: effectivePortalMode,
      ...(effectiveHostCharId ? { hostEnrollmentCharacterId: effectiveHostCharId } : {}),
      ...(effectivePortalMode === 'host_enrollment' ? { hostGroomingPrepRequired: true } : {}),
      ...(existingDeliveryMode || p.tourDeliveryMode
        ? { tourDeliveryMode: p.tourDeliveryMode || existingDeliveryMode }
        : {}),
    }
    await existing.session.update({
      payload: nextPayload as unknown as Record<string, unknown>,
    })
    const baseUrl = `${input.origin}/share/continuity/${existing.session.token}?lang=${encodeURIComponent(locale)}`
    const qrPayloadUrl =
      effectivePortalMode === 'host_enrollment'
        ? buildHostEnrollmentQrUrl({
            origin: input.origin,
            token: existing.session.token,
            locale,
            characterId: effectiveHostCharId,
          })
        : undefined
    return {
      token: existing.session.token,
      sessionId: existing.session.id,
      url: qrPayloadUrl || baseUrl,
      ...(qrPayloadUrl ? { qrPayloadUrl } : {}),
      clientMode: effectiveClientMode,
      allowUploads: effectiveAllowUploads,
      allowVoiceCapture: effectiveAllowVoiceCapture,
      allowVideoClips: effectiveAllowVideoClips,
      portalMode: effectivePortalMode,
      ...(effectiveHostCharId ? { hostEnrollmentCharacterId: effectiveHostCharId } : {}),
      approvalStatus: nextPayload.approvalStatus,
      slots: mergedSlots,
    }
  }

  const token = crypto.randomBytes(24).toString('base64url')
  const days = Math.min(90, Math.max(1, Math.round(input.expiresInDays ?? 30)))
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000)

  const payload: ContinuitySessionPayload = {
    type: 'continuity',
    projectId: input.project.id,
    projectTitle: input.project.title || 'Project',
    clientMode,
    allowUploads,
    allowVoiceCapture: portalMode === 'host_enrollment' ? true : allowVoiceCapture,
    allowVideoClips,
    locale,
    maxRounds,
    roundsUsed: 0,
    approvalStatus: 'pending_review',
    clientGroupSlug: input.clientGroupSlug?.trim() || undefined,
    brandProfileSnapshot: brandSnapshot,
    slots: combinedFreshSlots,
    scenePromptCards: freshPromptCards,
    isRealEstate: realEstateFlag,
    portalMode,
    ...(hostCharId ? { hostEnrollmentCharacterId: hostCharId } : {}),
    ...(portalMode === 'host_enrollment' ? { hostGroomingPrepRequired: true } : {}),
    ...(existingDeliveryMode ? { tourDeliveryMode: existingDeliveryMode } : {}),
  }

  const created = await CollabSession.create({
    project_id: input.project.id,
    owner_user_id: input.ownerUserId,
    token,
    status: 'active',
    expires_at: expiresAt,
    payload: payload as unknown as Record<string, unknown>,
  })

  const qrPayloadUrl =
    portalMode === 'host_enrollment'
      ? buildHostEnrollmentQrUrl({
          origin: input.origin,
          token,
          locale,
          characterId: hostCharId,
        })
      : undefined

  return {
    token,
    sessionId: created.id,
    url: qrPayloadUrl || `${input.origin}/share/continuity/${token}?lang=${encodeURIComponent(locale)}`,
    ...(qrPayloadUrl ? { qrPayloadUrl } : {}),
    clientMode,
    allowUploads,
    allowVoiceCapture: payload.allowVoiceCapture !== false,
    allowVideoClips,
    portalMode,
    ...(hostCharId ? { hostEnrollmentCharacterId: hostCharId } : {}),
    approvalStatus: payload.approvalStatus,
    slots: combinedFreshSlots,
  }
}

export async function submitContinuityClientReview(input: {
  token: string
  reviewerName: string
  slotDecisions: Array<{
    slotId: string
    decision: 'approved' | 'revision_requested'
    note?: string
  }>
  generalNotes?: string
  pronunciationNotes?: string
  baseUrl?: string
}): Promise<
  | {
      ok: true
      approvalStatus: 'approved' | 'changes_requested'
      roundsUsed: number
      maxRounds: number
      expressPipeline?: {
        deliveryTier: 'express_cinema_4k' | 'full_motion_cinema'
        releaseMode: 'supervised_pm_release' | 'full_autopilot'
        pipelineStatus: string
        screeningRoomUrl?: string
        customerEmailSent: boolean
      }
    }
  | {
      ok: false
      status: number
      error: string
    }
> {
  const resolved = await resolveActiveContinuitySession(input.token)
  if (!resolved) {
    return { ok: false, status: 404, error: 'Continuity link not found or expired' }
  }
  const { session, payload } = resolved

  const isClientContinuity = payload.clientMode !== false
  const consent = await getLatestCustomerConsent(session.id)
  if (isClientContinuity && !consent) {
    return {
      ok: false,
      status: 403,
      error: 'CONSENT_REQUIRED: Customer consent attestation is required',
    }
  }

  const reviewerLabel =
    input.reviewerName.trim() || consent?.customer_name || 'Reviewer'

  const hasRevisionRequest = input.slotDecisions.some(
    (d) => d.decision === 'revision_requested'
  )

  if (isClientContinuity && hasRevisionRequest && payload.roundsUsed >= payload.maxRounds) {
    return {
      ok: false,
      status: 409,
      error: 'ROUND_LIMIT_REACHED: Included continuity revision rounds have been completed.',
    }
  }

  const allNotes = [
    input.generalNotes || '',
    input.pronunciationNotes || '',
    ...input.slotDecisions.map((d) => d.note || ''),
  ].join(' ')
  const quarantine = evaluateCustomerTextQuarantine(allNotes)
  if (quarantine.status === 'flagged') {
    return {
      ok: false,
      status: 422,
      error: quarantine.reason || 'Review notes flagged by safety filter',
    }
  }

  const decisionMap = new Map(input.slotDecisions.map((d) => [d.slotId, d]))
  const updatedSlots = payload.slots.map((slot) => {
    const incoming = decisionMap.get(slot.slotId)
    if (!incoming) return slot
    return {
      ...slot,
      clientDecision: incoming.decision,
      clientNote: incoming.note ? incoming.note.slice(0, 1000) : slot.clientNote,
    }
  })

  const nextApprovalStatus = hasRevisionRequest ? 'changes_requested' : 'approved'
  const nextRoundsUsed = hasRevisionRequest ? payload.roundsUsed + 1 : payload.roundsUsed
  const trimmedPronunciation =
    typeof input.pronunciationNotes === 'string' && input.pronunciationNotes.trim()
      ? input.pronunciationNotes.trim().slice(0, 1200)
      : payload.pronunciationNotes

  const nextPayload: ContinuitySessionPayload = {
    ...payload,
    roundsUsed: nextRoundsUsed,
    approvalStatus: nextApprovalStatus,
    lastReviewerName: reviewerLabel,
    lastReviewedAt: new Date().toISOString(),
    generalNotes: input.generalNotes ? input.generalNotes.slice(0, 1500) : payload.generalNotes,
    ...(trimmedPronunciation ? { pronunciationNotes: trimmedPronunciation } : {}),
    slots: updatedSlots,
  }

  await session.update({
    payload: nextPayload as unknown as Record<string, unknown>,
  })

  let expressPipelineResult:
    | {
        deliveryTier: 'express_cinema_4k' | 'full_motion_cinema'
        releaseMode: 'supervised_pm_release' | 'full_autopilot'
        pipelineStatus: string
        screeningRoomUrl?: string
        customerEmailSent: boolean
      }
    | undefined

  const project = await Project.findByPk(session.project_id).catch(() => null)
  if (project) {
    const md = ((project.metadata || {}) as Record<string, unknown>)
    const co = ((md.clientOrder || {}) as Record<string, unknown>)
    if (co.isClientProject || payload.clientMode || co.pmSupportRequested) {
      await project.update({
        metadata: {
          ...md,
          clientOrder: {
            ...co,
            isClientProject: Boolean(co.isClientProject || payload.clientMode),
            ...(trimmedPronunciation ? { pronunciationNotes: trimmedPronunciation } : {}),
            stage:
              nextApprovalStatus === 'approved'
                ? 'continuity_approved'
                : 'continuity_changes_requested',
            actionState: 'action_required',
          },
        },
      })
    }

    if (nextApprovalStatus === 'approved') {
      try {
        const { handleExpressContinuityApproved } = await import(
          '@/lib/export/expressCinemaPipeline'
        )
        expressPipelineResult = await handleExpressContinuityApproved({
          project,
          ownerUserId: session.owner_user_id,
          reviewerName: reviewerLabel,
          pronunciationNotes: trimmedPronunciation,
          preferredProductionStyle: payload.preferredProductionStyle,
          baseUrl: input.baseUrl,
        })
      } catch (expressErr) {
        console.warn('[continuityPortalService] Express pipeline handoff warning:', expressErr)
      }
    }
  }

  try {
    const noteSummary = updatedSlots
      .filter((s) => s.clientDecision === 'revision_requested' && s.clientNote)
      .map((s) => `${s.name}: ${s.clientNote}`)
      .slice(0, 2)
      .join(' · ')

    await notifyUser({
      userId: session.owner_user_id,
      projectId: session.project_id,
      type:
        nextApprovalStatus === 'approved'
          ? 'client_stage_approved'
          : 'client_feedback_received',
      title:
        nextApprovalStatus === 'approved'
          ? 'Continuity Approved'
          : 'Continuity Revision Notes Submitted',
      message:
        nextApprovalStatus === 'approved'
          ? `${reviewerLabel} approved all Continuity references. Ready for Cinema Film & Video Production!`
          : `${reviewerLabel} requested Continuity updates${noteSummary ? ` (${noteSummary})` : ''}.`,
      sendEmail: true,
      metadata: {
        projectId: session.project_id,
        source: 'continuity',
        stage: 'continuity',
        openPath: `/dashboard/workflow/vision/${session.project_id}?openLibrary=1`,
      },
    })
  } catch (err) {
    console.warn('[continuityPortalService] notify warning:', err)
  }

  return {
    ok: true,
    approvalStatus: nextApprovalStatus,
    roundsUsed: nextRoundsUsed,
    maxRounds: payload.maxRounds,
    ...(expressPipelineResult ? { expressPipeline: expressPipelineResult } : {}),
  }
}

/**
 * Pure helper applying a promoted Continuity submission into `project.metadata`.
 * Exported so unit tests can verify exact mutation semantics across all slot types
 * (character, wardrobe, location, location_version, prop, character_voice, live_video, story_audio).
 */
export function applyPromotedSubmissionToProjectMetadata(
  rawMetadata: Record<string, any> | null | undefined,
  submission: {
    id?: string
    slot_id: string
    slot_type: ContinuitySlotType
    slot_name: string
    blob_url: string
    caption?: string | null
    customer_name?: string | null
    metadata?: ClientAssetSubmissionMetadata | null
  }
): Record<string, any> {
  const md = { ...(rawMetadata || {}) }
  const vp = { ...(md.visionPhase || {}) }
  const subMeta = (submission.metadata || {}) as ClientAssetSubmissionMetadata

  if (submission.slot_type === 'character') {
    const chars = Array.isArray(vp.characters) ? vp.characters.map((c: any) => ({ ...c })) : []
    const idx = chars.findIndex((c: any) => String(c.id || '') === submission.slot_id)
    const photoStoryPatch: Record<string, any> = {}
    if (subMeta.photoVoiceNoteUrl) photoStoryPatch.photoVoiceNoteUrl = subMeta.photoVoiceNoteUrl
    if (subMeta.photoVoiceNoteTranscript) {
      photoStoryPatch.photoVoiceNoteTranscript = subMeta.photoVoiceNoteTranscript
    }
    if (subMeta.archivalDisplayMode) {
      photoStoryPatch.archivalDisplayMode = subMeta.archivalDisplayMode
    }
    if (idx >= 0) {
      chars[idx].referenceImage = submission.blob_url
      chars[idx].imageUrl = submission.blob_url
      Object.assign(chars[idx], photoStoryPatch)
    } else {
      chars.push({
        id: submission.slot_id,
        name: submission.slot_name,
        description: submission.caption || subMeta.photoVoiceNoteTranscript || '',
        referenceImage: submission.blob_url,
        imageUrl: submission.blob_url,
        ...photoStoryPatch,
      })
    }
    vp.characters = chars
  } else if (submission.slot_type === 'host_angle') {
    const parsedAngle = parseHostAngleSlotId(submission.slot_id)
    const targetCharId =
      subMeta.targetCharacterId || parsedAngle?.characterId || submission.slot_id
    const chars = Array.isArray(vp.characters) ? vp.characters.map((c: any) => ({ ...c })) : []
    const idx = chars.findIndex((c: any) => String(c.id || '') === targetCharId)
    const baseChar =
      idx >= 0
        ? chars[idx]
        : {
            id: targetCharId,
            name: submission.slot_name.split('—')[0]?.trim() || submission.slot_name,
            description: submission.caption || '',
          }
    const mergedChar = mergeHostEnrollmentSubmissionIntoCharacter(baseChar, submission)
    if (idx >= 0) {
      chars[idx] = mergedChar
    } else {
      chars.push(mergedChar)
    }
    vp.characters = chars
  } else if (submission.slot_type === 'character_voice') {
    // slot_id may be `voice:<charId>` or `<charId>`
    const targetCharId =
      subMeta.targetCharacterId ||
      (submission.slot_id.startsWith('voice:')
        ? submission.slot_id.slice('voice:'.length)
        : submission.slot_id)
    const chars = Array.isArray(vp.characters) ? vp.characters.map((c: any) => ({ ...c })) : []
    const idx = chars.findIndex((c: any) => String(c.id || '') === targetCharId)
    const dna = subMeta.acousticVoiceDna || null
    const voicePatch: Record<string, any> = {
      voiceReferenceAudioUrl: subMeta.extractedAudioUrl || submission.blob_url,
      voiceOriginalMediaUrl: submission.blob_url,
      voiceConsentAudioUrl: subMeta.consentAudioBlobUrl || undefined,
      voiceReferenceSliceWavUrl: subMeta.referenceSliceWavUrl || undefined,
      voiceTranscript: subMeta.transcript || undefined,
      voiceLanguageCode: subMeta.languageCode || 'en-US',
      voiceCloneStatus: subMeta.voiceCloneStatus || (subMeta.googleVoiceCloningKey ? 'minted' : 'tier2_dna_ready'),
    }
    if (dna) {
      voicePatch.voiceAcousticDna = dna
      voicePatch.voiceDesignPrompt = dna.voiceDesignPrompt
      voicePatch.veoVoiceCue = dna.veoVoiceCue
      voicePatch.voiceDescription = dna.summary || dna.voiceDesignPrompt
      voicePatch.vocalAttributes = dna.vocalAttributes
    }
    if (subMeta.googleVoiceCloningKey) {
      voicePatch.googleVoiceCloningKey = subMeta.googleVoiceCloningKey
      voicePatch.voiceProvider = 'google'
      voicePatch.voiceId = subMeta.googleVoiceCloningKey
      voicePatch.voiceName = `${submission.slot_name} (Custom Voice)`
    } else if (dna?.recommendedGeminiBaseVoice) {
      voicePatch.voiceProvider = 'google'
      voicePatch.voiceId = dna.recommendedGeminiBaseVoice
      voicePatch.voiceName = `${submission.slot_name} (Voice DNA)`
    }

    let targetIdx = idx
    if (idx >= 0) {
      chars[idx] = { ...chars[idx], ...voicePatch }
    } else {
      targetIdx = chars.length
      chars.push({
        id: targetCharId,
        name: submission.slot_name,
        description: submission.caption || '',
        ...voicePatch,
      })
    }
    // Keep Phase 1E HostIdentityBundle synchronized when voice consent/calibration arrives
    if (
      chars[targetIdx]?.hostIdentityBundle ||
      subMeta.hostGroomingChecklist ||
      subMeta.consentAudioBlobUrl ||
      subMeta.referenceSliceWavUrl
    ) {
      chars[targetIdx] = mergeHostEnrollmentSubmissionIntoCharacter(chars[targetIdx], submission)
    }
    if (dna) {
      const propagated = propagateEraVoiceDnaToSiblingCharacters(chars, targetIdx, dna)
      vp.characters = propagated.characters
    } else {
      vp.characters = chars
    }
  } else if (submission.slot_type === 'live_video' || submission.slot_type === 'story_audio') {
    const refs = { ...(vp.references || {}) }
    const existingClips = Array.isArray(refs.clientMediaClips)
      ? refs.clientMediaClips.map((c: any) => ({ ...c }))
      : []
    const clipId = submission.id || submission.slot_id
    const nextClip = {
      id: clipId,
      slotId: submission.slot_id,
      slotType: submission.slot_type,
      title: submission.slot_name,
      usageIntent:
        subMeta.usageIntent ||
        (submission.slot_type === 'live_video' ? 'live_intro' : 'reenactment_vo'),
      mediaKind: subMeta.mediaKind || (submission.slot_type === 'live_video' ? 'video' : 'audio'),
      mediaUrl: submission.blob_url,
      extractedAudioUrl: subMeta.extractedAudioUrl || (submission.slot_type === 'story_audio' ? submission.blob_url : null),
      referenceSliceWavUrl: subMeta.referenceSliceWavUrl || null,
      consentAudioBlobUrl: subMeta.consentAudioBlobUrl || null,
      durationSeconds: subMeta.durationSeconds ?? null,
      aspectOrientation: subMeta.aspectOrientation ?? null,
      transcript: subMeta.transcript || null,
      chapters: Array.isArray(subMeta.chapters) ? subMeta.chapters : null,
      bestVoiceSliceWindow: subMeta.bestVoiceSliceWindow || null,
      linkedSceneId: subMeta.linkedSceneId || null,
      linkedSceneNumber: subMeta.linkedSceneNumber ?? null,
      linkedSceneTitle: subMeta.linkedSceneTitle || null,
      acousticVoiceDna: subMeta.acousticVoiceDna || null,
      googleVoiceCloningKey: subMeta.googleVoiceCloningKey || null,
      targetCharacterId: subMeta.targetCharacterId || null,
      customerName: submission.customer_name || null,
      caption: submission.caption || null,
      promotedAt: new Date().toISOString(),
    }
    const existingIdx = existingClips.findIndex((c: any) => String(c.id || '') === clipId)
    if (existingIdx >= 0) {
      existingClips[existingIdx] = nextClip
    } else {
      existingClips.unshift(nextClip)
    }
    refs.clientMediaClips = existingClips
    vp.references = refs

    // "Record Once, Unlock Everything": if linked to a character and Acoustic DNA / clone was extracted,
    // also enrich that character's voice fields when not already locked with a custom clone.
    if (subMeta.targetCharacterId && (subMeta.acousticVoiceDna || subMeta.googleVoiceCloningKey)) {
      const chars = Array.isArray(vp.characters) ? vp.characters.map((c: any) => ({ ...c })) : []
      const cIdx = chars.findIndex((c: any) => String(c.id || '') === subMeta.targetCharacterId)
      if (cIdx >= 0) {
        const current = chars[cIdx]
        if (subMeta.acousticVoiceDna && !current.voiceAcousticDna) {
          current.voiceAcousticDna = subMeta.acousticVoiceDna
          current.voiceDesignPrompt = subMeta.acousticVoiceDna.voiceDesignPrompt
          current.veoVoiceCue = subMeta.acousticVoiceDna.veoVoiceCue
          current.voiceDescription = current.voiceDescription || subMeta.acousticVoiceDna.summary
        }
        if (subMeta.extractedAudioUrl && !current.voiceReferenceAudioUrl) {
          current.voiceReferenceAudioUrl = subMeta.extractedAudioUrl
        }
        if (subMeta.googleVoiceCloningKey && !current.googleVoiceCloningKey) {
          current.googleVoiceCloningKey = subMeta.googleVoiceCloningKey
          current.voiceProvider = 'google'
          current.voiceId = subMeta.googleVoiceCloningKey
        }
        chars[cIdx] = current
        vp.characters = chars
      }
    }
  } else if (submission.slot_type === 'wardrobe') {
    // slot_id format: `wardrobe:<charId>:<wardrobeId>`
    const parts = submission.slot_id.split(':')
    const charId = parts[1] || ''
    const wardrobeId = parts.slice(2).join(':') || submission.slot_id
    const chars = Array.isArray(vp.characters) ? vp.characters.map((c: any) => ({ ...c })) : []
    const cIdx = chars.findIndex((c: any) => String(c.id || '') === charId)
    if (cIdx >= 0) {
      const wardrobes = Array.isArray(chars[cIdx].wardrobes)
        ? chars[cIdx].wardrobes.map((w: any) => ({ ...w }))
        : []
      const wIdx = wardrobes.findIndex((w: any) => String(w.id || '') === wardrobeId)
      if (wIdx >= 0) {
        wardrobes[wIdx].previewImageUrl = submission.blob_url
        wardrobes[wIdx].fullBodyUrl = submission.blob_url
        wardrobes[wIdx].combinedCharacterRefUrl = undefined
      } else {
        wardrobes.push({
          id: wardrobeId,
          name: submission.slot_name,
          description: submission.caption || '',
          previewImageUrl: submission.blob_url,
          fullBodyUrl: submission.blob_url,
        })
      }
      chars[cIdx].wardrobes = wardrobes
      vp.characters = chars
    }
  } else if (submission.slot_type === 'location' || submission.slot_type === 'location_version') {
    const refs = { ...(vp.references || {}) }
    const locRefs = Array.isArray(refs.locationReferences)
      ? refs.locationReferences.map((r: any) => ({ ...r }))
      : []

    if (submission.slot_type === 'location') {
      const idx = locRefs.findIndex((r: any) => String(r.id || '') === submission.slot_id)
      if (idx >= 0) {
        locRefs[idx].imageUrl = submission.blob_url
        locRefs[idx].referenceImage = submission.blob_url
      } else {
        locRefs.push({
          id: submission.slot_id,
          name: submission.slot_name,
          description: submission.caption || '',
          imageUrl: submission.blob_url,
          referenceImage: submission.blob_url,
        })
      }
      // Keep legacy `sceneReferences` synced if a matching entry exists
      if (Array.isArray(refs.sceneReferences)) {
        refs.sceneReferences = refs.sceneReferences.map((sr: any) =>
          String(sr?.id || '') === submission.slot_id
            ? { ...sr, imageUrl: submission.blob_url, referenceImage: submission.blob_url }
            : sr
        )
      }
    } else {
      // `locver:<locId>:<verId>`
      const parts = submission.slot_id.split(':')
      const locId = parts[1] || ''
      const verId = parts.slice(2).join(':') || submission.slot_id
      const lIdx = locRefs.findIndex((r: any) => String(r.id || '') === locId)
      if (lIdx >= 0) {
        const versions = Array.isArray(locRefs[lIdx].versions)
          ? locRefs[lIdx].versions.map((v: any) => ({ ...v }))
          : []
        const vIdx = versions.findIndex((v: any) => String(v.id || '') === verId)
        if (vIdx >= 0) {
          versions[vIdx].imageUrl = submission.blob_url
          versions[vIdx].referenceImage = submission.blob_url
        } else {
          versions.push({
            id: verId,
            label: submission.slot_name,
            description: submission.caption || '',
            imageUrl: submission.blob_url,
          })
        }
        locRefs[lIdx].versions = versions
      }
    }

    refs.locationReferences = locRefs
    vp.references = refs
  } else {
    const refs = { ...(vp.references || {}) }
    const objRefs = Array.isArray(refs.objectReferences)
      ? refs.objectReferences.map((r: any) => ({ ...r }))
      : []
    const idx = objRefs.findIndex((r: any) => String(r.id || '') === submission.slot_id)
    if (idx >= 0) {
      objRefs[idx].imageUrl = submission.blob_url
      objRefs[idx].referenceImage = submission.blob_url
    } else {
      objRefs.push({
        id: submission.slot_id,
        name: submission.slot_name,
        description: submission.caption || '',
        imageUrl: submission.blob_url,
        referenceImage: submission.blob_url,
      })
    }
    refs.objectReferences = objRefs
    vp.references = refs
  }

  // If a promoted archival photo carries a recorded voice story ("Tell the story behind this photo"),
  // also register that voice note in `clientMediaClips` so producers can drop it onto a scene as VO.
  if (
    subMeta.photoVoiceNoteUrl &&
    submission.slot_type !== 'character_voice' &&
    submission.slot_type !== 'live_video' &&
    submission.slot_type !== 'story_audio'
  ) {
    const refs = { ...(vp.references || {}) }
    const existingClips = Array.isArray(refs.clientMediaClips)
      ? refs.clientMediaClips.map((c: any) => ({ ...c }))
      : []
    const noteClipId = `photo-note:${submission.id || submission.slot_id}`
    const noteClip = {
      id: noteClipId,
      slotId: submission.slot_id,
      slotType: 'story_audio',
      title: `${submission.slot_name} — Photo Story`,
      usageIntent: 'reenactment_vo',
      mediaKind: 'audio',
      mediaUrl: subMeta.photoVoiceNoteUrl,
      extractedAudioUrl: subMeta.photoVoiceNoteUrl,
      sourcePhotoUrl: submission.blob_url,
      archivalDisplayMode: subMeta.archivalDisplayMode || 'ai_reference',
      durationSeconds: subMeta.photoVoiceNoteDurationSec ?? null,
      transcript: subMeta.photoVoiceNoteTranscript || submission.caption || null,
      customerName: submission.customer_name || null,
      promotedAt: new Date().toISOString(),
    }
    const existingIdx = existingClips.findIndex((c: any) => String(c.id || '') === noteClipId)
    if (existingIdx >= 0) existingClips[existingIdx] = noteClip
    else existingClips.unshift(noteClip)
    refs.clientMediaClips = existingClips
    vp.references = refs
  }

  md.visionPhase = vp
  return md
}

/**
 * Promotes a clean Customer-uploaded continuity photo into the Project's
 * Continuity Library (`visionPhase`) using a row-locked transaction and optionally
 * saves it to the Producer's reusable `ReferenceAsset` vault.
 */
export async function promoteCustomerSubmissionToContinuity(input: {
  submissionId: string
  ownerUserId: string
  saveToReusableVault?: boolean
  clientGroupSlug?: string
}): Promise<
  | { ok: true; blobUrl: string; referenceAssetId?: string }
  | { ok: false; status: number; error: string }
> {
  await ensureProducerPlatformSchema()
  const submission = await ClientAssetSubmission.findByPk(input.submissionId)
  if (!submission || submission.owner_user_id !== input.ownerUserId) {
    return { ok: false, status: 404, error: 'Submission not found' }
  }
  if (submission.quarantine_status === 'flagged') {
    return {
      ok: false,
      status: 422,
      error: 'Flagged quarantine submissions cannot be promoted into studio continuity',
    }
  }

  const updatedOk = await sequelize.transaction(async (transaction) => {
    const project = await Project.findByPk(submission.project_id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!project) return false
    const nextMetadata = applyPromotedSubmissionToProjectMetadata(
      (project.metadata || {}) as Record<string, any>,
      {
        id: submission.id,
        slot_id: submission.slot_id,
        slot_type: submission.slot_type,
        slot_name: submission.slot_name,
        blob_url: submission.blob_url,
        caption: submission.caption,
        customer_name: submission.customer_name,
        metadata: submission.metadata || null,
      }
    )
    await project.update({ metadata: nextMetadata }, { transaction })
    return true
  })

  if (!updatedOk) {
    return { ok: false, status: 404, error: 'Project not found' }
  }

  // Also refresh active Continuity session slot preview image / voice state if present
  try {
    const active = await CollabSession.findByPk(submission.collab_session_id)
    if (active && isContinuityPayload(active.payload as Record<string, unknown>)) {
      const p = active.payload as unknown as ContinuitySessionPayload
      const subMeta = (submission.metadata || {}) as ClientAssetSubmissionMetadata
      const nextSlots = p.slots.map((s) => {
        if (submission.slot_type === 'character_voice') {
          const targetId =
            subMeta.targetCharacterId ||
            (submission.slot_id.startsWith('voice:')
              ? submission.slot_id.slice('voice:'.length)
              : submission.slot_id)
          if (s.slotId === targetId) {
            return {
              ...s,
              hasVoiceProfile: true,
              voiceSummary: subMeta.acousticVoiceDna?.summary || s.voiceSummary || null,
              voiceProvider: subMeta.googleVoiceCloningKey ? 'google-clone' : 'google-dna',
            }
          }
          return s
        }
        return s.slotId === submission.slot_id
          ? { ...s, referenceImageUrl: submission.blob_url, needsClientPhoto: false }
          : s
      })
      await active.update({
        payload: { ...p, slots: nextSlots } as unknown as Record<string, unknown>,
      })
    }
  } catch {
    // Non-fatal preview sync
  }

  let referenceAssetId: string | undefined
  if (input.saveToReusableVault !== false) {
    try {
      const slug = (input.clientGroupSlug || submission.customer_name || 'client')
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 48)
      const assetKind =
        submission.slot_type === 'character' || submission.slot_type === 'character_voice'
          ? 'character'
          : submission.slot_type === 'wardrobe'
            ? 'wardrobe'
            : submission.slot_type === 'location' || submission.slot_type === 'location_version'
              ? 'location'
              : 'prop'
      const subMeta = (submission.metadata || {}) as ClientAssetSubmissionMetadata
      const extraTag =
        submission.slot_type === 'character_voice'
          ? 'client-voice'
          : submission.slot_type === 'live_video'
            ? 'client-video'
            : submission.slot_type === 'story_audio'
              ? 'client-audio'
              : 'client-upload'
      const createdAsset = await createReferenceAsset({
        userId: input.ownerUserId,
        kind: assetKind,
        name: submission.slot_name,
        description:
          subMeta.acousticVoiceDna?.summary ||
          submission.caption ||
          `Uploaded by ${submission.customer_name}`,
        referenceImageUrl:
          submission.slot_type === 'character_voice' ||
          submission.slot_type === 'live_video' ||
          submission.slot_type === 'story_audio'
            ? undefined
            : submission.blob_url,
        tags: [`client:${slug || 'client'}`, extraTag],
        originProjectId: submission.project_id,
        attributes: {
          sourceSubmissionId: submission.id,
          customerName: submission.customer_name,
          mediaUrl: submission.blob_url,
          extractedAudioUrl: subMeta.extractedAudioUrl || undefined,
          acousticVoiceDna: subMeta.acousticVoiceDna || undefined,
          googleVoiceCloningKey: subMeta.googleVoiceCloningKey || undefined,
        } as any,
      })
      referenceAssetId = createdAsset.id
    } catch (vaultErr) {
      console.warn('[continuityPortalService] ReferenceAsset vault save skipped:', vaultErr)
    }
  }

  await submission.update({
    approval_status: 'promoted',
    promoted_reference_asset_id: referenceAssetId || null,
  })

  return {
    ok: true,
    blobUrl: submission.blob_url,
    referenceAssetId,
  }
}
