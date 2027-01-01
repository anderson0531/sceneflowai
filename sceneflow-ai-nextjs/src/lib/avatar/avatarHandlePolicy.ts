/**
 * Verified @handle Avatar Policy, Quality Gates & Anti-Impersonation Guardrails.
 *
 * Pure, deterministic helpers shared across enrollment APIs, biometric verification,
 * the Continuity Library, and the @handle prompt resolver.
 */

import { getGoogleVoiceCloneConsentForLocale } from '@/lib/continuity/voiceConsentScripts'

export const AVATAR_HANDLE_REGEX = /^@[a-z][a-z0-9_]{1,23}$/

/** High-res mobile capture quality floors (rejects grainy low-res thumbnails/webcams). */
export const MIN_AVATAR_PLATE_SHORT_EDGE_PX = 720
export const MIN_AVATAR_PLATE_BYTES = 35_000
export const MAX_AVATAR_PLATE_ASPECT_SKEW = 2.4

const RESERVED_SYSTEM_HANDLES = new Set([
  'admin',
  'system',
  'sceneflow',
  'support',
  'moderator',
  'everyone',
  'all',
  'here',
  'channel',
  'narrator_system',
  'google',
  'vertex',
  'omni',
])

/**
 * First-line deterministic anti-impersonation blocklist for prominent public figures,
 * political officeholders, and A-list celebrities (paired with multimodal VLM screening
 * inside `biometricVerificationService.ts`).
 */
const BLOCKED_PUBLIC_FIGURE_PATTERNS: readonly RegExp[] = [
  /\b(?:donald\s+trump|joe\s+biden|barack\s+obama|kamala\s+harris|elon\s+musk|taylor\s+swift|beyonce|beyoncé|oprah\s+winfrey|tom\s+cruise|scarlett\s+johansson|brad\s+pitt|angelina\s+jolie|leonardo\s+dicaprio|morgan\s+freeman|dwayne\s+johnson|keanu\s+reeves|jennifer\s+lawrence|robert\s+downey|chris\s+hemsworth|zendaya|timothee\s+chalamet|timothée\s+chalamet|mrbeast|jimmy\s+donaldson|joe\s+rogan|mark\s+zuckerberg|jeff\s+bezos|bill\s+gates|sam\s+altman|sundar\s+pichai|satya\s+nadella|vladimir\s+putin|xi\s+jinping|pope\s+francis|king\s+charles)\b/i,
]

const BLOCKED_PUBLIC_FIGURE_HANDLES = new Set([
  'trump',
  'donaldtrump',
  'biden',
  'joebiden',
  'obama',
  'barackobama',
  'elonmusk',
  'taylorswift',
  'beyonce',
  'oprah',
  'tomcruise',
  'scarlettjohansson',
  'bradpitt',
  'morganfreeman',
  'keanureeves',
  'mrbeast',
  'joerogan',
  'zuckerberg',
  'sundarpichai',
  'samaltman',
])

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
 * Normalize user input into a canonical lowercase `@handle` (e.g. `"Me"` -> `"@me"`,
 * `"Co-Host Alex"` -> `"@co_host_alex"`). Returns `null` if invalid.
 */
export function normalizeAvatarHandle(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null
  const stripped = raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!stripped) return null
  const candidate = `@${stripped}`
  return AVATAR_HANDLE_REGEX.test(candidate) ? candidate : null
}

export interface HandleSafetyCheckResult {
  allowed: boolean
  normalizedHandle: string | null
  reason?: string
  code?: 'invalid_handle' | 'reserved_handle' | 'public_figure_blocked'
}

/**
 * Deterministic policy check rejecting malformed handles, reserved system handles,
 * and obvious public-figure/celebrity impersonation attempts.
 */
export function checkHandleSafetyPolicy(args: {
  handle?: string | null
  displayName?: string | null
}): HandleSafetyCheckResult {
  const normalizedHandle = args.handle ? normalizeAvatarHandle(args.handle) : null
  if (args.handle && !normalizedHandle) {
    return {
      allowed: false,
      normalizedHandle: null,
      code: 'invalid_handle',
      reason: 'Handle must start with a letter and use 2–24 letters, numbers, or underscores (e.g., @me or @cohost).',
    }
  }

  if (normalizedHandle) {
    const bare = normalizedHandle.slice(1)
    if (RESERVED_SYSTEM_HANDLES.has(bare)) {
      return {
        allowed: false,
        normalizedHandle,
        code: 'reserved_handle',
        reason: `The handle ${normalizedHandle} is reserved by SceneFlow.`,
      }
    }
    const collapsed = bare.replace(/_/g, '')
    if (BLOCKED_PUBLIC_FIGURE_HANDLES.has(collapsed)) {
      return {
        allowed: false,
        normalizedHandle,
        code: 'public_figure_blocked',
        reason:
          'Public figures and celebrities cannot be enrolled as avatars. Enroll only your own likeness or consenting private talent with written release.',
      }
    }
  }

  const nameToCheck = (args.displayName || '').trim()
  if (nameToCheck) {
    for (const pattern of BLOCKED_PUBLIC_FIGURE_PATTERNS) {
      if (pattern.test(nameToCheck)) {
        return {
          allowed: false,
          normalizedHandle,
          code: 'public_figure_blocked',
          reason:
            'Public figures and celebrities cannot be enrolled as avatars under SceneFlow biometric and right-of-publicity policy.',
        }
      }
    }
  }

  return {
    allowed: true,
    normalizedHandle,
  }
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
  avatarHandle?: string | null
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
  const cleanName = args.actorName.trim() || 'the enrolled speaker'
  const handleSuffix = args.avatarHandle ? ` as ${args.avatarHandle}` : ''
  const livenessLine = `My name is ${cleanName}, I am over 18 years old, and I authorize SceneFlow to use my likeness and voice${handleSuffix}. Verification code: ${args.verificationCode}.`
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
 * required for high-fidelity Omni 1.2 Flash / Nano Banana likeness preservation.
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
