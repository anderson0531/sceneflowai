/**
 * Phase 1E: QR "Groom Once" Mobile Enrollment & HostIdentityBundle Service
 *
 * Benchmarks (Flow Avatar T1, T3, T8):
 * - Literal appearance fidelity (zero wax-skin smoothing even at 85mm ECU) means creators
 *   should groom ONCE for a 30-second scan and lock that broadcast look for an entire season.
 * - Capturing Front (0°) + Left/Right Three-Quarter (±45°) plates alongside a clean 24kHz
 *   mono WAV (Chirp 3 consent + warm conversational podcast calibration) powers BOTH:
 *     - Horizon 1 (Live GA Vertex): Multi-Cam Studio plates + Chirp 3 / Audio Reference voice
 *     - Horizon 2 (Vertex Omni 1.3+ EAP): Drop-in native Avatar conditioning token without re-scan.
 */

import type {
  AcousticVoiceDnaPayload,
  ClientAssetSubmissionMetadata,
  ContinuitySlotType,
} from '@/models/ClientAssetSubmission'
import type {
  DarkKeyStudioPresetId,
  VirtualCameraAngleId,
} from '@/lib/creator/multiCamVirtualStudio'
import { DEFAULT_HOST_STUDIO_PRESET_ID } from '@/lib/creator/multiCamVirtualStudio'

export type HostEnrollmentAngle = 'front_0' | 'left_45' | 'right_45'

export const HOST_ENROLLMENT_ANGLES: readonly HostEnrollmentAngle[] = [
  'front_0',
  'left_45',
  'right_45',
] as const

/** Ambient room noise threshold (dBFS) above which room echo/hum degrades voice clone warmth. */
export const HOST_AMBIENT_NOISE_MAX_DBFS = -42

export interface HostGroomingPrepChecklist {
  /** Hair, beard/shave, skin, and neutral collar are camera-ready for the entire season. */
  groomingConfirmed: boolean
  /** Even, soft front-facing lighting with zero window backlight or harsh half-face shadows. */
  lightingConfirmed: boolean
  /** Quiet room (no AC hum, fan, or heavy echo) for warm close-mic vocal enrollment. */
  quietRoomConfirmed: boolean
  /** Optional measured ambient noise floor from Web Audio mic check (e.g. -52 dBFS). */
  ambientNoiseDbfs?: number | null
  /** ISO timestamp when creator acknowledged the mandatory pre-scan checklist. */
  acknowledgedAt: string
}

export interface HostGroomingPrepItem {
  id: 'groomingConfirmed' | 'lightingConfirmed' | 'quietRoomConfirmed'
  title: string
  guidance: string
  whyItMatters: string
}

export const HOST_GROOMING_PREP_ITEMS: readonly HostGroomingPrepItem[] = [
  {
    id: 'groomingConfirmed',
    title: 'Groom once for the whole season',
    guidance:
      'Style your hair, trim facial hair, and wear a clean neutral collar. Avoid distracting hats or tinted glasses unless they are part of your permanent on-air look.',
    whyItMatters:
      'Our engine preserves real skin texture, pores, and whiskers with broadcast fidelity (zero artificial airbrushing)—prep once now and skip camera prep for every future episode.',
  },
  {
    id: 'lightingConfirmed',
    title: 'Soft, even front-facing light',
    guidance:
      'Face a soft window or diffused studio key light. Avoid bright windows directly behind you or harsh shadows across one half of your face.',
    whyItMatters:
      'Balanced front exposure allows seamless relighting inside dark-wood and charcoal virtual podcast studios across all camera angles.',
  },
  {
    id: 'quietRoomConfirmed',
    title: 'Dead-quiet room & natural podcast voice',
    guidance:
      'Turn off fans/AC, hold the phone 8–10 inches away, and read the calibration prompt in your warm, expressive on-air podcast voice—not a flat monotone.',
    whyItMatters:
      'Warm conversational vocal enrollment unlocks dynamic energy, natural pauses, and subtle chuckles across future episodes.',
  },
] as const

export interface HostCalibrationScript {
  languageCode: string
  /** Guided warm conversational lines combining digits + natural podcast phrasing (~15s). */
  script: string
  coachingTip: string
}

export const HOST_CALIBRATION_SCRIPT_BY_LOCALE: Record<string, HostCalibrationScript> = {
  en: {
    languageCode: 'en-US',
    script:
      'Welcome back to the studio! Today we are testing clear voice calibration: one, two, three, four, five, six, seven, eight, nine, ten. When your audio sounds warm, natural, and unmistakably you, your audience stays locked in from the very first second.',
    coachingTip:
      'Speak as if welcoming your listeners on episode one—warm, slightly energized, with a brief smile on the last sentence.',
  },
  es: {
    languageCode: 'es-ES',
    script:
      '¡Bienvenidos de nuevo al estudio! Hoy calibramos la voz con claridad: uno, dos, tres, cuatro, cinco, seis, siete, ocho, nueve, diez. Cuando tu audio suena cálido y natural, tu audiencia se queda conectada desde el primer segundo.',
    coachingTip:
      'Habla con energía cálida y natural como al abrir un episodio real, evitando un tono monótono.',
  },
  pt: {
    languageCode: 'pt-BR',
    script:
      'Bem-vindos de volta ao estúdio! Hoje estamos calibrando a voz com clareza: um, dois, três, quatro, cinco, seis, sete, oito, nove, dez. Quando o áudio soa natural e envolvente, sua audiência permanece conectada desde o primeiro segundo.',
    coachingTip:
      'Fale com energia natural e acolhedora como na abertura de um episódio real.',
  },
  fr: {
    languageCode: 'fr-FR',
    script:
      "Bienvenue dans le studio ! Aujourd'hui nous calibrons la voix avec précision : un, deux, trois, quatre, cinq, six, sept, huit, neuf, dix. Quand votre voix sonne chaleureuse et naturelle, votre audience reste captivée dès la première seconde.",
    coachingTip:
      'Parlez avec une énergie naturelle et chaleureuse, comme au début de votre émission.',
  },
  de: {
    languageCode: 'de-DE',
    script:
      'Willkommen zurück im Studio! Heute kalibrieren wir eine klare Stimme: eins, zwei, drei, vier, fünf, sechs, sieben, acht, neun, zehn. Wenn deine Stimme warm und authentisch klingt, bleibt dein Publikum ab der ersten Sekunde dabei.',
    coachingTip:
      'Sprich lebendig und natürlich wie in einer echten Podcast-Folge, nicht monoton.',
  },
}

export function getHostCalibrationScriptForLocale(
  localeOrLang?: string | null
): HostCalibrationScript {
  const base = (localeOrLang || 'en').trim().toLowerCase().split(/[-_]/)[0] || 'en'
  return HOST_CALIBRATION_SCRIPT_BY_LOCALE[base] || HOST_CALIBRATION_SCRIPT_BY_LOCALE.en
}

export interface HostIdentityBundle {
  hostId: string
  characterId: string
  displayName: string
  enrollmentVersion: number
  enrollmentGroomingAckAt?: string | null
  groomingChecklist?: HostGroomingPrepChecklist | null
  plates: {
    front0DegUrl?: string | null
    left45DegUrl?: string | null
    right45DegUrl?: string | null
    enrollmentVideoUrl?: string | null
  }
  voice: {
    locale: string
    consentAudioBlobUrl?: string | null
    referenceSliceWavUrl?: string | null
    googleVoiceCloningKey?: string | null
    elevenLabsVoiceId?: string | null
    acousticVoiceDna?: AcousticVoiceDnaPayload | null
  }
  /** Provider-abstracted native Avatar identity handles (Horizon 2 Vertex Omni 1.3+ EAP). */
  nativeAvatar?: {
    provider: 'vertex_omni_avatar' | 'kling_avatar' | 'none'
    consentVerifiedToken?: string | null
    tokenExpiresAt?: string | null
    supportedLanguages: string[]
  }
  defaults: {
    studioLocationRefId?: string | null
    studioPresetId: DarkKeyStudioPresetId
    wardrobeRefId?: string | null
    preferredMicProp: 'none' | 'low_boom_sm7b' | 'hidden_lav'
  }
  updatedAt: string
}

export interface HostGroomingValidationResult {
  valid: boolean
  missingChecks: Array<'groomingConfirmed' | 'lightingConfirmed' | 'quietRoomConfirmed'>
  noiseWarning: string | null
}

export function validateHostGroomingChecklist(
  checklist?: Partial<HostGroomingPrepChecklist> | null
): HostGroomingValidationResult {
  const missingChecks: HostGroomingValidationResult['missingChecks'] = []
  if (!checklist?.groomingConfirmed) missingChecks.push('groomingConfirmed')
  if (!checklist?.lightingConfirmed) missingChecks.push('lightingConfirmed')
  if (!checklist?.quietRoomConfirmed) missingChecks.push('quietRoomConfirmed')

  let noiseWarning: string | null = null
  if (
    typeof checklist?.ambientNoiseDbfs === 'number' &&
    Number.isFinite(checklist.ambientNoiseDbfs) &&
    checklist.ambientNoiseDbfs > HOST_AMBIENT_NOISE_MAX_DBFS
  ) {
    noiseWarning = `Ambient room noise (${Math.round(checklist.ambientNoiseDbfs)} dBFS) is louder than the recommended ${HOST_AMBIENT_NOISE_MAX_DBFS} dBFS ceiling. Quiet the room for cleaner voice cloning.`
  }

  return {
    valid: missingChecks.length === 0,
    missingChecks,
    noiseWarning,
  }
}

export interface HostEnrollmentReadiness {
  scorePct: number
  isReadyForBasicHost: boolean
  isReadyForMultiCam: boolean
  isReadyForVoiceClone: boolean
  isReadyForNativeAvatar: boolean
  missingItems: string[]
}

export function computeHostEnrollmentReadiness(
  bundle?: Partial<HostIdentityBundle> | null
): HostEnrollmentReadiness {
  const missingItems: string[] = []
  const hasGroomingAck = Boolean(bundle?.enrollmentGroomingAckAt)
  const hasFront = Boolean(bundle?.plates?.front0DegUrl?.trim())
  const hasLeft45 = Boolean(bundle?.plates?.left45DegUrl?.trim())
  const hasRight45 = Boolean(bundle?.plates?.right45DegUrl?.trim())
  const hasVoiceSample = Boolean(
    bundle?.voice?.referenceSliceWavUrl?.trim() ||
      bundle?.voice?.googleVoiceCloningKey?.trim() ||
      bundle?.voice?.acousticVoiceDna
  )
  const hasConsent = Boolean(
    bundle?.voice?.consentAudioBlobUrl?.trim() || bundle?.voice?.googleVoiceCloningKey?.trim()
  )
  const hasNativeToken = Boolean(bundle?.nativeAvatar?.consentVerifiedToken?.trim())

  if (!hasGroomingAck) missingItems.push('Camera-ready grooming & lighting checklist')
  if (!hasFront) missingItems.push('Front eye-level (0°) headshot')
  if (!hasLeft45) missingItems.push('Left 45° three-quarter headshot (Cam C B-Cam)')
  if (!hasRight45) missingItems.push('Right 45° three-quarter headshot (Cam D / Two-Host)')
  if (!hasVoiceSample) missingItems.push('Warm podcast voice calibration recording')
  if (!hasConsent) missingItems.push('Spoken voice cloning consent recording')

  const weights = [
    hasGroomingAck ? 10 : 0,
    hasFront ? 30 : 0,
    hasLeft45 ? 15 : 0,
    hasRight45 ? 10 : 0,
    hasVoiceSample ? 20 : 0,
    hasConsent ? 15 : 0,
  ]
  const scorePct = weights.reduce((a, b) => a + b, 0)

  return {
    scorePct,
    isReadyForBasicHost: hasFront && hasVoiceSample,
    isReadyForMultiCam: hasFront && hasLeft45 && hasRight45,
    isReadyForVoiceClone: hasVoiceSample && hasConsent,
    isReadyForNativeAvatar:
      hasNativeToken || (hasGroomingAck && hasFront && hasLeft45 && hasRight45 && hasVoiceSample && hasConsent),
    missingItems,
  }
}

export function buildHostAngleSlotId(characterId: string, angle: HostEnrollmentAngle): string {
  return `host_angle:${characterId}:${angle}`
}

export function parseHostAngleSlotId(
  slotId: string
): { characterId: string; angle: HostEnrollmentAngle } | null {
  const match = /^host_angle:([^:]+):(front_0|left_45|right_45)$/.exec((slotId || '').trim())
  if (!match) return null
  return {
    characterId: match[1],
    angle: match[2] as HostEnrollmentAngle,
  }
}

export interface HostEnrollmentPortalSlotSpec {
  slotId: string
  slotType: ContinuitySlotType
  name: string
  parentId: string
  parentName: string
  role: string
  description: string
  referenceImageUrl?: string | null
  needsClientPhoto: boolean
  hostEnrollmentAngle?: HostEnrollmentAngle
  hasVoiceProfile?: boolean
}

/**
 * Build the structured 3-angle visual + voice calibration slots for the mobile QR enrollment UI.
 */
export function buildHostEnrollmentPortalSlots(params: {
  characterId: string
  characterName: string
  existingBundle?: Partial<HostIdentityBundle> | null
}): HostEnrollmentPortalSlotSpec[] {
  const { characterId, characterName, existingBundle } = params
  const plates = existingBundle?.plates
  const hasVoice = Boolean(
    existingBundle?.voice?.googleVoiceCloningKey ||
      existingBundle?.voice?.referenceSliceWavUrl ||
      existingBundle?.voice?.acousticVoiceDna
  )

  return [
    {
      slotId: buildHostAngleSlotId(characterId, 'front_0'),
      slotType: 'host_angle',
      name: `${characterName} — Front (0° Eye-Level)`,
      parentId: characterId,
      parentName: characterName,
      role: 'host_front_0',
      description:
        'Look directly into the camera lens at eye level with soft even front lighting and a natural relaxed expression.',
      referenceImageUrl: plates?.front0DegUrl || null,
      needsClientPhoto: !plates?.front0DegUrl,
      hostEnrollmentAngle: 'front_0',
    },
    {
      slotId: buildHostAngleSlotId(characterId, 'left_45'),
      slotType: 'host_angle',
      name: `${characterName} — Left 45° Three-Quarter (Cam C)`,
      parentId: characterId,
      parentName: characterName,
      role: 'host_left_45',
      description:
        'Turn your head ~45° to your left so your cheekbone, nose profile, and jawline are clearly captured for podcast B-cam cuts.',
      referenceImageUrl: plates?.left45DegUrl || null,
      needsClientPhoto: !plates?.left45DegUrl,
      hostEnrollmentAngle: 'left_45',
    },
    {
      slotId: buildHostAngleSlotId(characterId, 'right_45'),
      slotType: 'host_angle',
      name: `${characterName} — Right 45° Three-Quarter (Cam D)`,
      parentId: characterId,
      parentName: characterName,
      role: 'host_right_45',
      description:
        'Turn your head ~45° to your right for two-host cross-cuts and reverse B-cam continuity.',
      referenceImageUrl: plates?.right45DegUrl || null,
      needsClientPhoto: !plates?.right45DegUrl,
      hostEnrollmentAngle: 'right_45',
    },
    {
      slotId: `voice:${characterId}`,
      slotType: 'character_voice',
      name: `${characterName} — Voice Consent & Warm Calibration`,
      parentId: characterId,
      parentName: characterName,
      role: 'host_voice',
      description:
        'Record the brief spoken consent line plus the 15-second warm podcast calibration script in a quiet room.',
      referenceImageUrl: plates?.front0DegUrl || null,
      needsClientPhoto: false,
      hasVoiceProfile: hasVoice,
    },
  ]
}

export function buildHostEnrollmentQrUrl(params: {
  origin: string
  token: string
  locale?: string
  characterId?: string
}): string {
  const base = params.origin.replace(/\/+$/, '')
  const search = new URLSearchParams()
  search.set('mode', 'host_enrollment')
  if (params.locale?.trim()) search.set('lang', params.locale.trim())
  if (params.characterId?.trim()) search.set('host', params.characterId.trim())
  return `${base}/share/continuity/${encodeURIComponent(params.token)}?${search.toString()}`
}

/**
 * Pick the highest-fidelity enrolled host plate for a given Multi-Cam Virtual Studio angle
 * (falls back gracefully to `front0DegUrl` if side plates aren't captured yet).
 */
export function resolveHostPlateForCameraAngle(
  bundle: Partial<HostIdentityBundle> | null | undefined,
  angle: VirtualCameraAngleId
): string | null {
  if (!bundle?.plates) return null
  if (angle === 'side_45_left') {
    return bundle.plates.left45DegUrl || bundle.plates.front0DegUrl || null
  }
  if (angle === 'side_45_right') {
    return bundle.plates.right45DegUrl || bundle.plates.front0DegUrl || null
  }
  return bundle.plates.front0DegUrl || bundle.plates.left45DegUrl || bundle.plates.right45DegUrl || null
}

/**
 * Pure helper merging a promoted mobile QR host enrollment submission (`host_angle` or
 * `character_voice`) into a character record's `hostIdentityBundle`.
 */
export function mergeHostEnrollmentSubmissionIntoCharacter(
  character: Record<string, unknown>,
  submission: {
    slot_id: string
    slot_type: ContinuitySlotType
    blob_url: string
    metadata?: ClientAssetSubmissionMetadata | null
  },
  nowIso: string = new Date().toISOString()
): Record<string, unknown> {
  const subMeta = (submission.metadata || {}) as ClientAssetSubmissionMetadata
  const charId = String(character.id || subMeta.targetCharacterId || '').trim()
  const charName = String(character.name || 'Podcast Host').trim()
  const existing = (character.hostIdentityBundle || {}) as Partial<HostIdentityBundle>
  const existingRefImage =
    typeof character.referenceImage === 'string' ? character.referenceImage : null

  const nextBundle: HostIdentityBundle = {
    hostId: existing.hostId || `host_${charId || 'primary'}`,
    characterId: charId,
    displayName: existing.displayName || charName,
    enrollmentVersion: (existing.enrollmentVersion || 0) + 1,
    enrollmentGroomingAckAt:
      subMeta.hostGroomingChecklist?.acknowledgedAt ||
      existing.enrollmentGroomingAckAt ||
      null,
    groomingChecklist: subMeta.hostGroomingChecklist || existing.groomingChecklist || null,
    plates: {
      front0DegUrl: existing.plates?.front0DegUrl || existingRefImage || null,
      left45DegUrl: existing.plates?.left45DegUrl || null,
      right45DegUrl: existing.plates?.right45DegUrl || null,
      enrollmentVideoUrl:
        subMeta.enrollmentVideoUrl || existing.plates?.enrollmentVideoUrl || null,
    },
    voice: {
      locale: subMeta.languageCode || existing.voice?.locale || 'en-US',
      consentAudioBlobUrl:
        subMeta.consentAudioBlobUrl || existing.voice?.consentAudioBlobUrl || null,
      referenceSliceWavUrl:
        subMeta.referenceSliceWavUrl || existing.voice?.referenceSliceWavUrl || null,
      googleVoiceCloningKey:
        subMeta.googleVoiceCloningKey || existing.voice?.googleVoiceCloningKey || null,
      elevenLabsVoiceId: existing.voice?.elevenLabsVoiceId || null,
      acousticVoiceDna: subMeta.acousticVoiceDna || existing.voice?.acousticVoiceDna || null,
    },
    nativeAvatar: existing.nativeAvatar || {
      provider: 'none',
      consentVerifiedToken: null,
      tokenExpiresAt: null,
      supportedLanguages: ['en'],
    },
    defaults: {
      studioLocationRefId: existing.defaults?.studioLocationRefId || null,
      studioPresetId: existing.defaults?.studioPresetId || DEFAULT_HOST_STUDIO_PRESET_ID,
      wardrobeRefId: existing.defaults?.wardrobeRefId || null,
      preferredMicProp: existing.defaults?.preferredMicProp || 'none',
    },
    updatedAt: nowIso,
  }

  const nextChar: Record<string, unknown> = { ...character }

  if (submission.slot_type === 'host_angle') {
    const parsed = parseHostAngleSlotId(submission.slot_id)
    const angle = subMeta.hostEnrollmentAngle || parsed?.angle || 'front_0'
    if (angle === 'front_0') {
      nextBundle.plates.front0DegUrl = submission.blob_url
      nextChar.referenceImage = submission.blob_url
      nextChar.imageUrl = submission.blob_url
    } else if (angle === 'left_45') {
      nextBundle.plates.left45DegUrl = submission.blob_url
    } else if (angle === 'right_45') {
      nextBundle.plates.right45DegUrl = submission.blob_url
    }
  }

  nextChar.hostIdentityBundle = nextBundle
  return nextChar
}
