/**
 * Verified Cast Avatar Policy, Quality Gates, Anti-Impersonation & Wardrobe-Override Guardrails.
 *
 * Pure, deterministic helpers shared across QR Cast Avatar capture, biometric verification,
 * Scene/Shot Direction reference resolution, and the Continuity Library.
 */

import { getGoogleVoiceCloneConsentForLocale } from '@/lib/continuity/voiceConsentScripts'

/** High-res mobile capture quality floors (rejects grainy low-res thumbnails/webcams). */
export const MIN_AVATAR_PLATE_SHORT_EDGE_PX = 720
export const MIN_AVATAR_PLATE_BYTES = 35_000
export const MAX_AVATAR_PLATE_ASPECT_SKEW = 2.4

/**
 * First-line deterministic anti-impersonation blocklist for prominent public figures,
 * political officeholders, and A-list celebrities (paired with multimodal VLM screening
 * inside `biometricVerificationService.ts`).
 */
const BLOCKED_PUBLIC_FIGURE_PATTERNS: readonly RegExp[] = [
  /\b(?:donald\s+trump|joe\s+biden|barack\s+obama|kamala\s+harris|elon\s+musk|taylor\s+swift|beyonce|beyoncé|oprah\s+winfrey|tom\s+cruise|scarlett\s+johansson|brad\s+pitt|angelina\s+jolie|leonardo\s+dicaprio|morgan\s+freeman|dwayne\s+johnson|keanu\s+reeves|jennifer\s+lawrence|robert\s+downey|chris\s+hemsworth|zendaya|timothee\s+chalamet|timothée\s+chalamet|mrbeast|jimmy\s+donaldson|joe\s+rogan|mark\s+zuckerberg|jeff\s+bezos|bill\s+gates|sam\s+altman|sundar\s+pichai|satya\s+nadella|vladimir\s+putin|xi\s+jinping|pope\s+francis|king\s+charles)\b/i,
]

const LIVENESS_CODE_WORDS = [
  'STUDIO',
  'CAMERA',
  'CINEMA',
  'DIRECT',
  'LENS',
  'FRAME',
  'SCRIPT',
  'REEL',
  'STAGE',
  'VOICE',
  'LIGHT',
  'FOCUS',
] as const

/**
 * Explicit clothing / outfit override patterns in Scene Direction or Shot Direction.
 * When matched, the stored neutral `full_body_wardrobe` still is automatically dropped
 * and ONLY the 3 clean facial angle plates are dispatched so the model renders the new
 * outfit cleanly without fighting the neutral wardrobe photo.
 */
const WARDROBE_OVERRIDE_PATTERNS: readonly RegExp[] = [
  /\b(?:wearing|dressed\s+in|clad\s+in|sporting|changed\s+into|putting\s+on|in\s+a\s+new\s+outfit)\b[^.,;!?]{0,60}/i,
  /\boutfit\s+change\b/i,
  /\bin\s+(?:a|an|his|her|their)\s+(?:[a-z0-9-]+\s+){0,3}(?:tuxedo|suit|blazer|jacket|trench\s+coat|overcoat|coat|spacesuit|space\s+suit|armor|armour|uniform|dress|gown|hoodie|sweater|cardigan|t-shirt|tee|polo|shirt|blouse|costume|robe|kimono|vest|jersey|scrubs|lab\s+coat|flight\s+suit|wetsuit|jumpsuit|overalls|cape|cloak|parka|raincoat|poncho|tracksuit|flannel|denim|leather|swimsuit|hanbok|sari|kaftan)\b/i,
]

export interface CastAvatarSafetyCheckResult {
  allowed: boolean
  reason?: string
  code?: 'public_figure_blocked'
}

/**
 * Deterministic policy check rejecting obvious public-figure / celebrity impersonation
 * attempts on Cast Avatar names before multimodal screening runs.
 */
export function checkCastAvatarSafetyPolicy(args: {
  displayName?: string | null
}): CastAvatarSafetyCheckResult {
  const nameToCheck = (args.displayName || '').trim()
  if (nameToCheck) {
    for (const pattern of BLOCKED_PUBLIC_FIGURE_PATTERNS) {
      if (pattern.test(nameToCheck)) {
        return {
          allowed: false,
          code: 'public_figure_blocked',
          reason:
            'Public figures and celebrities cannot be enrolled as Cast Avatars under SceneFlow biometric and right-of-publicity policy.',
        }
      }
    }
  }

  return { allowed: true }
}

/** Generate a randomized liveness code (e.g. "STUDIO-4819") for spoken consent verification. */
export function generateAvatarVerificationCode(): string {
  const word = LIVENESS_CODE_WORDS[Math.floor(Math.random() * LIVENESS_CODE_WORDS.length)]
  const digits = String(1000 + Math.floor(Math.random() * 9000))
  return `${word}-${digits}`
}

/**
 * Build the combined spoken liveness + right-of-publicity + Google Chirp 3 consent script.
 * Speaking this exact phrase on microphone proves live human presence and unlocks both
 * SceneFlow biometric verification and Google Cloud Chirp 3 Instant Custom Voice compliance.
 */
export function buildAvatarLivenessConsentPhrase(args: {
  actorName: string
  verificationCode: string
  locale?: string | null
}): {
  languageCode: string
  verificationCode: string
  chirp3ConsentLine: string
  livenessLine: string
  fullScript: string
} {
  const chirp = getGoogleVoiceCloneConsentForLocale(args.locale)
  const cleanName = args.actorName.trim() || 'the enrolled cast member'
  const livenessLine = `My name is ${cleanName}, I am over 18 years old, and I authorize SceneFlow to use my likeness and voice as a Cast Avatar. Verification code: ${args.verificationCode}.`
  return {
    languageCode: chirp.languageCode,
    verificationCode: args.verificationCode,
    chirp3ConsentLine: chirp.script,
    livenessLine,
    fullScript: `${livenessLine} ${chirp.script}`,
  }
}

export interface AvatarPlateQualityReport {
  width: number
  height: number
  bytes: number
  passed: boolean
  reason?: string
}

/**
 * Validate mobile QR face/wardrobe capture meets minimum resolution & file density
 * required for high-fidelity likeness preservation across Scene & Shot Direction.
 */
export function validateAvatarPlateQuality(args: {
  width: number
  height: number
  bytes: number
}): AvatarPlateQualityReport {
  const width = Math.max(0, Math.round(args.width || 0))
  const height = Math.max(0, Math.round(args.height || 0))
  const bytes = Math.max(0, Math.round(args.bytes || 0))
  const shortEdge = Math.min(width, height)
  const longEdge = Math.max(width, height)
  const aspectSkew = shortEdge > 0 ? longEdge / shortEdge : 99

  if (shortEdge < MIN_AVATAR_PLATE_SHORT_EDGE_PX) {
    return {
      width,
      height,
      bytes,
      passed: false,
      reason: `Photo resolution (${width}×${height}) is too low for likeness lock. Retake with your mobile camera at ${MIN_AVATAR_PLATE_SHORT_EDGE_PX}p or higher.`,
    }
  }

  if (bytes < MIN_AVATAR_PLATE_BYTES) {
    return {
      width,
      height,
      bytes,
      passed: false,
      reason: `Image is overly compressed (${Math.round(bytes / 1024)} KB). Retake in even lighting without heavy compression.`,
    }
  }

  if (aspectSkew > MAX_AVATAR_PLATE_ASPECT_SKEW) {
    return {
      width,
      height,
      bytes,
      passed: false,
      reason: `Image aspect ratio (${width}×${height}) is too narrow or panoramic. Hold your phone vertically or horizontally at standard framing.`,
    }
  }

  return { width, height, bytes, passed: true }
}

/**
 * Detect whether a Scene Direction or Shot Direction description specifies a new outfit
 * so the Continuity Library neutral wardrobe still is dropped and only the 3 clean face
 * angles are sent to the model.
 */
export function detectWardrobeOverrideInPrompt(directionText: string): {
  hasOverride: boolean
  matchedCue: string | null
} {
  if (!directionText?.trim()) return { hasOverride: false, matchedCue: null }
  for (const re of WARDROBE_OVERRIDE_PATTERNS) {
    const match = re.exec(directionText)
    if (match) {
      return { hasOverride: true, matchedCue: match[0].trim() }
    }
  }
  return { hasOverride: false, matchedCue: null }
}

/**
 * Append clean negative guardrails (no burned-in subtitles/captions, and no background music
 * when scoring separately in SceneFlow's Audio Mixer) without duplicating existing terms.
 */
export function appendAvatarNegativeGuardrails(args: {
  existingNegative?: string | null
  separateScoreActive?: boolean
}): { combined: string; added: string[] } {
  const requiredTerms = ['no subtitles', 'no on-screen captions']
  if (args.separateScoreActive !== false) {
    requiredTerms.push('no background music', 'no soundtrack')
  }
  const existingParts = (args.existingNegative || '')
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
