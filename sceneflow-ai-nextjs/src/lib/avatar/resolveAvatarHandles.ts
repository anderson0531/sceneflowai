/**
 * Verified @handle Prompt Resolver & Wardrobe-Override Orchestration Engine.
 *
 * Intercepts `@handle` tokens (e.g. `@me`, `@cohost`, `@elena`) in SceneFlow
 * scripts, beat prompts, Clip Director instructions, and still prompts before
 * dispatching to Omni 1.2 Flash / Veo 3.1 / Nano Banana 3:
 *  - Expands each verified `@handle` into structured `person [N]` tokens and
 *    attaches the enrolled multi-angle facial plates (`front_0`, `left_45`, `right_45`).
 *  - **Wardrobe-Override Intelligence:** When the prompt specifies a new outfit
 *    (e.g. "@me wearing a medieval spacesuit"), automatically DROPS the stored
 *    neutral `full_body_wardrobe` still and sends ONLY the 3 clean face angles
 *    so the video/image model renders the new outfit without fighting the neutral still.
 *  - Enforces `MAX_GEMINI_CHARACTER_PLATES = 4` across multi-host shots (`@me` + `@cohost`)
 *    so faces never blend.
 *  - Auto-injects `"no subtitles, no on-screen captions"` (and `"no background music"`
 *    when scoring separately in SceneFlow's Audio Mixer).
 *  - Binds the enrolled voice reference WAV & cloned voice ID + logs a structured
 *    redacted audit payload without requiring manual file attachment.
 */

import {
  isVerifiedAvatarBundle,
  type HostEnrollmentAngle,
  type HostIdentityBundle,
} from '@/lib/continuity/hostEnrollmentService'
import { normalizeAvatarHandle } from '@/lib/avatar/avatarHandlePolicy'
import { MAX_GEMINI_CHARACTER_PLATES } from '@/lib/vision/referenceLimits'
import { formatNextImageCaption } from '@/lib/vision/referenceImageBinding'

export interface AvatarHandleCandidate {
  id?: string | null
  libraryAssetId?: string | null
  name?: string | null
  avatarHandle?: string | null
  referenceImage?: string | null
  voiceId?: string | null
  hostIdentityBundle?: Partial<HostIdentityBundle> | null
}

export interface ResolvedAvatarPlate {
  angle: HostEnrollmentAngle
  url: string
  label: string
  role: 'identity' | 'wardrobe'
  type: 'character'
  characterName: string
  handle: string
}

export interface ResolvedAvatarHandleEntry {
  handle: string
  characterId: string
  libraryAssetId: string | null
  displayName: string
  personOrdinal: number
  personToken: string
  verified: boolean
  wardrobeOverrideDropped: boolean
  wardrobeOverrideCue: string | null
  attachedPlates: ResolvedAvatarPlate[]
  voiceRef: {
    referenceSliceWavUrl: string | null
    googleVoiceCloningKey: string | null
    elevenLabsVoiceId: string | null
    consentId: string | null
  }
}

export interface ResolvedAvatarHandlePayload {
  originalPrompt: string
  resolvedPrompt: string
  negativePrompt: string
  detectedHandles: string[]
  resolvedHandles: ResolvedAvatarHandleEntry[]
  referenceImages: ResolvedAvatarPlate[]
  primaryAudioReference: {
    url: string
    mimeType: string
    handle: string
    consentId: string | null
  } | null
  unresolvedHandles: string[]
  rejectedUnverifiedHandles: Array<{ handle: string; reason: string }>
  auditLog: {
    resolvedHandles: string[]
    attachedImageUrls: string[]
    plateCount: number
    wardrobeOverrideDropped: boolean
    primaryAudioReferenceUrl: string | null
    voiceBindings: Array<{
      handle: string
      hasWavRef: boolean
      hasChirp3Key: boolean
      hasElevenLabsId: boolean
      consentId: string | null
    }>
    negativeGuardrailsAdded: string[]
  }
}

/** Match `@handle` tokens while ignoring email addresses (character before `@` cannot be alphanumeric/._-). */
const HANDLE_TOKEN_RE = /(^|[\s([{"',;:!?\-])(@[a-z][a-z0-9_]{1,23})(?=$|[\s)\]}'",.;:!?])/gi

/**
 * Explicit clothing / outfit override patterns.
 * When matched, the stored neutral `full_body_wardrobe` plate is dropped automatically
 * and ONLY the 3 clean facial angle plates are dispatched.
 */
const WARDROBE_OVERRIDE_PATTERNS: readonly RegExp[] = [
  /\b(?:wearing|dressed\s+in|clad\s+in|sporting|changed\s+into|putting\s+on|in\s+a\s+new\s+outfit)\b[^.,;!?]{0,60}/i,
  /\boutfit\s+change\b/i,
  /\bin\s+(?:a|an|his|her|their)\s+(?:[a-z0-9-]+\s+){0,3}(?:tuxedo|suit|blazer|jacket|trench\s+coat|overcoat|coat|spacesuit|space\s+suit|armor|armour|uniform|dress|gown|hoodie|sweater|cardigan|t-shirt|tee|polo|shirt|blouse|costume|robe|kimono|vest|jersey|scrubs|lab\s+coat|flight\s+suit|wetsuit|jumpsuit|overalls|cape|cloak|parka|raincoat|poncho|tracksuit|flannel|denim|leather|swimsuit|kimono|hanbok|sari|kaftan)\b/i,
]

const TIGHT_CLOSEUP_RE =
  /\b(?:extreme\s+close[- ]?up|close[- ]?up|ecu|tight\s+cu|headshot|macro\s+face)\b/i

export function extractAvatarHandlesFromText(text: string): string[] {
  if (!text || !text.includes('@')) return []
  const found: string[] = []
  const seen = new Set<string>()
  HANDLE_TOKEN_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = HANDLE_TOKEN_RE.exec(text)) !== null) {
    const normalized = normalizeAvatarHandle(match[2])
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized)
      found.push(normalized)
    }
  }
  return found
}

export function detectWardrobeOverrideInPrompt(prompt: string): {
  hasOverride: boolean
  matchedCue: string | null
} {
  if (!prompt?.trim()) return { hasOverride: false, matchedCue: null }
  for (const re of WARDROBE_OVERRIDE_PATTERNS) {
    const match = re.exec(prompt)
    if (match) {
      return { hasOverride: true, matchedCue: match[0].trim() }
    }
  }
  return { hasOverride: false, matchedCue: null }
}

function appendGuardrailTerms(
  existingNegative: string | undefined,
  requiredTerms: string[]
): { combined: string; added: string[] } {
  const existingParts = (existingNegative || '')
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean)
  const existingLower = new Set(existingParts.map((s) => s.toLowerCase()))
  const added: string[] = []
  for (const term of requiredTerms) {
    const lower = term.toLowerCase()
    if (!existingLower.has(lower)) {
      existingParts.push(term)
      existingLower.add(lower)
      added.push(term)
    }
  }
  return { combined: existingParts.join(', '), added }
}

function plateAngleDescription(angle: HostEnrollmentAngle): string {
  switch (angle) {
    case 'front_0':
      return 'front 0° eye-level facial likeness'
    case 'left_45':
      return 'left 45° three-quarter facial likeness'
    case 'right_45':
      return 'right 45° three-quarter facial likeness'
    case 'full_body_wardrobe':
      return 'neutral full-body proportions & default wardrobe'
  }
}

function buildPlateLabel(
  personToken: string,
  angle: HostEnrollmentAngle,
  wardrobeOverrideDropped: boolean
): string {
  if (angle === 'full_body_wardrobe') {
    return `${formatNextImageCaption({ role: 'wardrobe', token: personToken })} (${plateAngleDescription(angle)})`
  }
  const suffix = wardrobeOverrideDropped
    ? `${plateAngleDescription(angle)} — face & hair identity ONLY; follow prompt for outfit/clothing`
    : plateAngleDescription(angle)
  return `${formatNextImageCaption({ role: 'identity', token: personToken })} (${suffix})`
}

function replaceHandleTokensInPrompt(
  prompt: string,
  replacements: Map<string, string>
): string {
  if (replacements.size === 0) return prompt
  HANDLE_TOKEN_RE.lastIndex = 0
  return prompt.replace(HANDLE_TOKEN_RE, (fullMatch, prefix: string, token: string) => {
    const norm = normalizeAvatarHandle(token)
    if (!norm) return fullMatch
    const replacement = replacements.get(norm)
    if (!replacement) return fullMatch
    return `${prefix}${replacement}`
  })
}

export interface ResolveAvatarHandlesArgs {
  prompt: string
  candidates: AvatarHandleCandidate[]
  negativePrompt?: string
  /** When true (default), injects "no background music" so SceneFlow Audio Mixer scores cleanly. */
  separateScoreActive?: boolean
  /** Omit full-body wardrobe plate on tight ECU/close-ups naturally. */
  isTightCloseUp?: boolean
  /** Human character plate ceiling across all resolved handles (default 4 per Vertex Gemini guardrail). */
  maxHumanPlates?: number
  /** Starting ordinal for `person [N]` tokens when non-handle characters are already attached. */
  startingPersonOrdinal?: number
  /** Optional directional camera hint ('left' | 'right' | 'front') to prioritize matching 45° plate when budget is tight. */
  cameraAngleHint?: 'front' | 'left' | 'right'
}

/**
 * Resolve all `@handle` tokens in a prompt against Continuity Library + Project verified cast.
 * Pure, deterministic, zero network calls (suitable for both backend dispatch and UI live preview).
 */
export function resolveAvatarHandlesInPrompt(
  args: ResolveAvatarHandlesArgs
): ResolvedAvatarHandlePayload {
  const detectedHandles = extractAvatarHandlesFromText(args.prompt)
  const separateScoreActive = args.separateScoreActive !== false
  const maxHumanPlates = Math.max(1, args.maxHumanPlates ?? MAX_GEMINI_CHARACTER_PLATES)
  const isTightCloseUp =
    args.isTightCloseUp ?? TIGHT_CLOSEUP_RE.test(args.prompt || '')
  const wardrobeOverride = detectWardrobeOverrideInPrompt(args.prompt || '')

  // Index candidates by normalized handle (preferring verified bundles if duplicates exist)
  const byHandle = new Map<string, AvatarHandleCandidate>()
  for (const cand of args.candidates || []) {
    const handle =
      normalizeAvatarHandle(cand.avatarHandle) ||
      normalizeAvatarHandle(cand.hostIdentityBundle?.avatarHandle)
    if (!handle) continue
    const prev = byHandle.get(handle)
    if (!prev || isVerifiedAvatarBundle(cand.hostIdentityBundle)) {
      byHandle.set(handle, cand)
    }
  }

  const resolvedHandles: ResolvedAvatarHandleEntry[] = []
  const unresolvedHandles: string[] = []
  const rejectedUnverifiedHandles: Array<{ handle: string; reason: string }> = []
  const replacements = new Map<string, string>()

  const verifiedMatches: Array<{ handle: string; candidate: AvatarHandleCandidate; bundle: Partial<HostIdentityBundle> }> = []

  for (const handle of detectedHandles) {
    const cand = byHandle.get(handle)
    if (!cand) {
      unresolvedHandles.push(handle)
      continue
    }
    const bundle = cand.hostIdentityBundle
    if (!isVerifiedAvatarBundle(bundle)) {
      rejectedUnverifiedHandles.push({
        handle,
        reason:
          bundle?.biometricStatus === 'deleted'
            ? `${handle} biometric profile was permanently deleted.`
            : bundle?.biometricStatus === 'rejected'
              ? `${handle} failed biometric consent/safety verification.`
              : `${handle} has not completed QR multi-angle + spoken consent verification yet.`,
      })
      continue
    }
    verifiedMatches.push({ handle, candidate: cand, bundle: bundle! })
  }

  // Allocate human plate budget cleanly across matched handles (max 4 total human plates)
  const handleCount = verifiedMatches.length
  const perHandlePlateBudget =
    handleCount <= 1
      ? maxHumanPlates
      : Math.max(1, Math.floor(maxHumanPlates / handleCount))

  const allPlates: ResolvedAvatarPlate[] = []
  let primaryAudioReference: ResolvedAvatarHandlePayload['primaryAudioReference'] = null
  let ordinal = args.startingPersonOrdinal ?? 1

  for (const { handle, candidate, bundle } of verifiedMatches) {
    const personOrdinal = ordinal++
    const personToken = `person [${personOrdinal}]`
    const displayName = String(
      candidate.name || bundle.displayName || handle.slice(1)
    ).trim()
    const characterId = String(
      candidate.id || bundle.characterId || candidate.libraryAssetId || handle
    ).trim()
    const libraryAssetId =
      candidate.libraryAssetId || bundle.libraryAssetId || null

    const platesObj = bundle.plates || {}
    const orderedFaceCandidates: Array<{ angle: 'front_0' | 'left_45' | 'right_45'; url?: string | null }> =
      args.cameraAngleHint === 'left'
        ? [
            { angle: 'left_45', url: platesObj.left45DegUrl },
            { angle: 'front_0', url: platesObj.front0DegUrl },
            { angle: 'right_45', url: platesObj.right45DegUrl },
          ]
        : args.cameraAngleHint === 'right'
          ? [
              { angle: 'right_45', url: platesObj.right45DegUrl },
              { angle: 'front_0', url: platesObj.front0DegUrl },
              { angle: 'left_45', url: platesObj.left45DegUrl },
            ]
          : [
              { angle: 'front_0', url: platesObj.front0DegUrl },
              { angle: 'left_45', url: platesObj.left45DegUrl },
              { angle: 'right_45', url: platesObj.right45DegUrl },
            ]

    const validFacePlates = orderedFaceCandidates.filter(
      (p): p is { angle: 'front_0' | 'left_45' | 'right_45'; url: string } =>
        Boolean(p.url && p.url.trim())
    )
    const hasStoredWardrobe = Boolean(platesObj.fullBodyWardrobeUrl?.trim())

    // Core rule:
    // - If prompt overrides outfit/clothing -> DROP full_body_wardrobe and send ONLY the 3 clean face angles!
    // - If tight close-up -> skip full_body_wardrobe naturally.
    // - Otherwise, attach face angles + full_body_wardrobe (if space remains in plate budget).
    const wardrobeOverrideDropped = hasStoredWardrobe && wardrobeOverride.hasOverride
    const includeWardrobePlate =
      hasStoredWardrobe && !wardrobeOverride.hasOverride && !isTightCloseUp

    const selected: ResolvedAvatarPlate[] = []
    const faceSlotsAllowed = includeWardrobePlate
      ? Math.max(1, perHandlePlateBudget - 1)
      : perHandlePlateBudget

    for (const fp of validFacePlates.slice(0, faceSlotsAllowed)) {
      selected.push({
        angle: fp.angle,
        url: fp.url.trim(),
        label: buildPlateLabel(personToken, fp.angle, wardrobeOverrideDropped),
        role: 'identity',
        type: 'character',
        characterName: displayName,
        handle,
      })
    }

    if (includeWardrobePlate && platesObj.fullBodyWardrobeUrl?.trim() && selected.length < perHandlePlateBudget) {
      selected.push({
        angle: 'full_body_wardrobe',
        url: platesObj.fullBodyWardrobeUrl.trim(),
        label: buildPlateLabel(personToken, 'full_body_wardrobe', false),
        role: 'wardrobe',
        type: 'character',
        characterName: displayName,
        handle,
      })
    }

    allPlates.push(...selected)
    replacements.set(handle, personToken)

    const wavUrl = bundle.voice?.referenceSliceWavUrl?.trim() || null
    const chirpKey = bundle.voice?.googleVoiceCloningKey?.trim() || null
    const elevenId =
      bundle.voice?.elevenLabsVoiceId?.trim() ||
      (typeof candidate.voiceId === 'string' && candidate.voiceId.trim() ? candidate.voiceId.trim() : null)
    const consentId = bundle.consent?.voiceConsentId || null

    if (!primaryAudioReference && wavUrl) {
      primaryAudioReference = {
        url: wavUrl,
        mimeType: wavUrl.toLowerCase().endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav',
        handle,
        consentId,
      }
    }

    resolvedHandles.push({
      handle,
      characterId,
      libraryAssetId,
      displayName,
      personOrdinal,
      personToken,
      verified: true,
      wardrobeOverrideDropped,
      wardrobeOverrideCue: wardrobeOverrideDropped ? wardrobeOverride.matchedCue : null,
      attachedPlates: selected,
      voiceRef: {
        referenceSliceWavUrl: wavUrl,
        googleVoiceCloningKey: chirpKey,
        elevenLabsVoiceId: elevenId,
        consentId,
      },
    })
  }

  const resolvedPrompt = replaceHandleTokensInPrompt(args.prompt || '', replacements)

  // Always apply clean subtitle/caption guardrails when handles resolve; also exclude music when scoring separately
  const requiredGuardrails =
    resolvedHandles.length > 0
      ? separateScoreActive
        ? ['no subtitles', 'no on-screen captions', 'no background music']
        : ['no subtitles', 'no on-screen captions']
      : []

  const { combined: negativePrompt, added: negativeGuardrailsAdded } = appendGuardrailTerms(
    args.negativePrompt,
    requiredGuardrails
  )

  return {
    originalPrompt: args.prompt || '',
    resolvedPrompt,
    negativePrompt,
    detectedHandles,
    resolvedHandles,
    referenceImages: allPlates,
    primaryAudioReference,
    unresolvedHandles,
    rejectedUnverifiedHandles,
    auditLog: {
      resolvedHandles: resolvedHandles.map((h) => h.handle),
      attachedImageUrls: allPlates.map((p) => p.url),
      plateCount: allPlates.length,
      wardrobeOverrideDropped: resolvedHandles.some((h) => h.wardrobeOverrideDropped),
      primaryAudioReferenceUrl: primaryAudioReference?.url || null,
      voiceBindings: resolvedHandles.map((h) => ({
        handle: h.handle,
        hasWavRef: Boolean(h.voiceRef.referenceSliceWavUrl),
        hasChirp3Key: Boolean(h.voiceRef.googleVoiceCloningKey),
        hasElevenLabsId: Boolean(h.voiceRef.elevenLabsVoiceId),
        consentId: h.voiceRef.consentId,
      })),
      negativeGuardrailsAdded,
    },
  }
}
