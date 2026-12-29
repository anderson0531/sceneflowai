/**
 * Pillar 2: Multi-Cam Virtual Studio
 *
 * Generates matched 2K multi-camera angles (Cam A Wide Desk, Cam B Tight Close-Up,
 * Cam C 45° Side Angle) from ONE real 2K creator photo locked inside the exact same
 * Continuity Studio Set, lighting direction, wardrobe, and lens color science.
 */

export type VirtualCameraAngleId =
  | 'wide_desk'
  | 'medium_closeup'
  | 'tight_closeup'
  | 'side_45_left'
  | 'side_45_right'

export interface VirtualCameraAngleSpec {
  id: VirtualCameraAngleId
  camLabel: string
  shortLabel: string
  lensSpec: string
  framingDirective: string
  /** Explicit eye-line guidance so 45° B-cams look off-axis instead of snapping back to the lens (T8). */
  eyelineDirective: string
  bestUseCase: string
  defaultPackIncluded: boolean
}

export const VIRTUAL_CAMERA_ANGLES: Record<VirtualCameraAngleId, VirtualCameraAngleSpec> = {
  wide_desk: {
    id: 'wide_desk',
    camLabel: 'Cam A · Wide Studio',
    shortLabel: 'Wide Desk (35mm)',
    lensSpec: '35mm cinema prime, f/2.2, waist-up podcast desk framing',
    framingDirective:
      'waist-up wide podcast studio camera (35mm cinema prime lens, f/2.2), showing the host comfortably seated behind the studio desk with full acoustic set environment visible, relaxed open posture looking directly into the main lens',
    eyelineDirective: 'looking directly into the main A-cam lens with relaxed open posture',
    bestUseCase: 'Opening hooks, resets, and chapter transitions',
    defaultPackIncluded: true,
  },
  medium_closeup: {
    id: 'medium_closeup',
    camLabel: 'Cam A · Primary MCU',
    shortLabel: 'Medium Close-Up (50mm)',
    lensSpec: '50mm cinema prime, f/2.0, chest-up broadcast framing',
    framingDirective:
      'chest-up medium close-up broadcast presenter camera (50mm cinema prime lens, f/2.0, eyes on upper third), looking directly into the camera lens with natural relaxed authority',
    eyelineDirective: 'looking directly into the primary camera lens with natural relaxed authority',
    bestUseCase: 'Primary narrative & core explanation beats',
    defaultPackIncluded: false,
  },
  tight_closeup: {
    id: 'tight_closeup',
    camLabel: 'Cam B · Tight Close-Up',
    shortLabel: 'Close-Up (85mm)',
    lensSpec: '85mm portrait cinema prime, f/1.8, head-and-shoulders',
    framingDirective:
      'intimate tight head-and-shoulders close-up camera (85mm portrait cinema prime lens, f/1.8 shallow optical background blur), direct eye contact into the lens for high-emphasis emotional points',
    eyelineDirective: 'maintaining direct eye contact into the portrait lens for high-emphasis points',
    bestUseCase: 'Key takeaways, emotional punchlines, and emphasis cuts',
    defaultPackIncluded: true,
  },
  side_45_left: {
    id: 'side_45_left',
    camLabel: 'Cam C · 45° Side Angle',
    shortLabel: '45° Angle (50mm)',
    lensSpec: '50mm cinema prime, f/2.0, 35-45 degree off-axis documentary angle',
    framingDirective:
      'cinematic 35-to-45-degree off-axis second-camera studio angle from camera-left (50mm cinema prime lens, f/2.0), capturing the host in a three-quarter documentary podcast angle speaking naturally toward the primary conversation axis with rich depth separation across the studio room',
    eyelineDirective:
      'speaking naturally toward the off-camera primary lens to camera-right (not looking directly into this B-cam lens)',
    bestUseCase: 'Podcast B-cam cuts, storytelling turns, and pattern interrupts',
    defaultPackIncluded: true,
  },
  side_45_right: {
    id: 'side_45_right',
    camLabel: 'Cam D · 45° Right Angle',
    shortLabel: '45° Right (50mm)',
    lensSpec: '50mm cinema prime, f/2.0, 35-45 degree camera-right angle',
    framingDirective:
      'cinematic 35-to-45-degree off-axis second-camera studio angle from camera-right (50mm cinema prime lens, f/2.0), capturing the host in a balanced three-quarter documentary angle with identical studio lighting and depth separation',
    eyelineDirective:
      'speaking naturally toward the off-camera primary conversation axis to camera-left (not looking directly into this B-cam lens)',
    bestUseCase: 'Two-host conversational cross-cutting and counter-arguments',
    defaultPackIncluded: false,
  },
}

export const DEFAULT_THREE_CAM_PACK: VirtualCameraAngleId[] = [
  'wide_desk',
  'tight_closeup',
  'side_45_left',
]

/**
 * Benchmarked intentional Multi-Cam rotation for consecutive 10s Reference/Avatar host beats (T8 + T9):
 * alternating angles eliminates identical-angle Frame-0 jump-cut distortion while preserving identical
 * voice, wardrobe, and dark-key studio set.
 */
export const PODCAST_MULTI_CAM_ROTATION: readonly VirtualCameraAngleId[] = [
  'medium_closeup',
  'side_45_left',
  'tight_closeup',
  'wide_desk',
]

/**
 * Select the next podcast camera angle guaranteeing `nextAngle !== previousAngle` for non-EXT cuts.
 */
export function selectNextHostCameraAngle(
  previousAngle: VirtualCameraAngleId | null | undefined,
  beatIndex: number,
  rotation: readonly VirtualCameraAngleId[] = PODCAST_MULTI_CAM_ROTATION
): VirtualCameraAngleId {
  const safeRotation = rotation.length > 0 ? rotation : PODCAST_MULTI_CAM_ROTATION
  const preferred = safeRotation[Math.abs(beatIndex) % safeRotation.length]
  if (!previousAngle || preferred !== previousAngle) return preferred
  return safeRotation[(Math.abs(beatIndex) + 1) % safeRotation.length]
}

/**
 * Dark-key / low-key acoustic podcast studio presets calibrated from T1 vs. T2 benchmark:
 * bright/white studio backdrops create unrealistic contrast seams on scanned host avatars,
 * whereas dark-wood / charcoal low-key sets with warm practical rim light blend seamlessly at 5/5.
 */
export type DarkKeyStudioPresetId =
  | 'dark_acoustic_walnut'
  | 'charcoal_broadcast_loft'
  | 'warm_library_den'
  | 'midnight_creator_desk'

export interface DarkKeyStudioPreset {
  id: DarkKeyStudioPresetId
  label: string
  description: string
  /** Target mean background luminance (0..1); <= 0.42 blends best with cloned hosts */
  estimatedLuminance: number
  recommendedForHostClone: true
  lightingSpec: string
  promptDirective: string
}

export const DARK_KEY_STUDIO_PRESETS: Record<DarkKeyStudioPresetId, DarkKeyStudioPreset> = {
  dark_acoustic_walnut: {
    id: 'dark_acoustic_walnut',
    label: 'Dark Acoustic Walnut (Default)',
    description: 'Rich walnut slat acoustic panels, warm tungsten practicals, deep f/2.0 studio bokeh.',
    estimatedLuminance: 0.24,
    recommendedForHostClone: true,
    lightingSpec: 'Soft 45-degree warm studio key light with subtle tungsten hair/shoulder rim light',
    promptDirective:
      'modern dark-wood walnut slat acoustic podcast studio with soft warm practical accent lights, subtle tungsten rim light on hair and shoulders, and rich shallow optical f/2.0 bokeh',
  },
  charcoal_broadcast_loft: {
    id: 'charcoal_broadcast_loft',
    label: 'Charcoal Broadcast Loft',
    description: 'Matte charcoal sound-treated panels, subtle slate/amber practicals, crisp cinema depth.',
    estimatedLuminance: 0.21,
    recommendedForHostClone: true,
    lightingSpec: 'Balanced neutral-warm studio key light with crisp hair separation rim light',
    promptDirective:
      'sleek low-key matte charcoal acoustic broadcast podcast loft with soft amber practical lamps, subtle cyan edge accent in deep bokeh, and balanced soft 45-degree studio key lighting',
  },
  warm_library_den: {
    id: 'warm_library_den',
    label: 'Warm Library Podcast Den',
    description: 'Dark mahogany bookshelves in soft optical blur with warm practical desk lamp glow.',
    estimatedLuminance: 0.27,
    recommendedForHostClone: true,
    lightingSpec: 'Soft golden-warm key light matching practical bookshelf lamps',
    promptDirective:
      'intimate low-key dark mahogany bookshelf podcast study with warm amber practical desk lamps and creamy shallow f/1.8 depth of field',
  },
  midnight_creator_desk: {
    id: 'midnight_creator_desk',
    label: 'Midnight Creator Desk',
    description: 'Dark modern home creator studio with subtle cyan & warm tungsten rim lights (T4 verified).',
    estimatedLuminance: 0.22,
    recommendedForHostClone: true,
    lightingSpec: 'Soft front-45 key light paired with subtle cyan and warm tungsten rim separation',
    promptDirective:
      'sleek low-key dark modern home podcast studio with subtle cyan and warm tungsten practical rim lights and smooth dark acoustic background bokeh',
  },
}

export const DEFAULT_HOST_STUDIO_PRESET_ID: DarkKeyStudioPresetId = 'dark_acoustic_walnut'

/** Background luminance ceiling (0..1) above which bright walls create contrast seams on host avatars (T2). */
export const STUDIO_BRIGHT_WALL_LUMINANCE_THRESHOLD = 0.68

export interface StudioLuminanceCheckResult {
  meanLuminance: number
  isTooBrightForHostClone: boolean
  severity: 'optimal' | 'caution' | 'warning'
  warningMessage: string | null
}

/**
 * Evaluate a custom uploaded studio backdrop's mean luminance (0..1) against the T1/T2
 * dark-key contrast guardrail.
 */
export function evaluateStudioBackdropLuminance(
  meanLuminance: number
): StudioLuminanceCheckResult {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(meanLuminance) ? meanLuminance : 0.25))
  if (clamped > STUDIO_BRIGHT_WALL_LUMINANCE_THRESHOLD) {
    return {
      meanLuminance: clamped,
      isTooBrightForHostClone: true,
      severity: 'warning',
      warningMessage:
        'High-key bright walls can create unrealistic foreground contrast edges with cloned hosts. Dark-wood or low-key acoustic backgrounds blend most seamlessly.',
    }
  }
  if (clamped > 0.5) {
    return {
      meanLuminance: clamped,
      isTooBrightForHostClone: false,
      severity: 'caution',
      warningMessage:
        'Mid-bright backdrop detected; ensure warm practical rim lighting matches host exposure.',
    }
  }
  return {
    meanLuminance: clamped,
    isTooBrightForHostClone: false,
    severity: 'optimal',
    warningMessage: null,
  }
}

/** T2-verified boom microphone positioning that keeps the windscreen clear of mouth, lips, and beard. */
export const HOST_BOOM_MIC_CLEARANCE_DIRECTIVE =
  'matte-black broadcast boom microphone positioned low at lower-chest height and slightly off-axis, completely clear of the mouth and jawline'

export function buildMultiCamHostPlatePrompt(params: {
  angle: VirtualCameraAngleId
  hasStudioLocation: boolean
  hasAnchorPlate: boolean
  studioPresetId?: DarkKeyStudioPresetId
  includeBoomMic?: boolean
  shortsSafeZone?: boolean
  directionNote?: string
}): string {
  const spec = VIRTUAL_CAMERA_ANGLES[params.angle] ?? VIRTUAL_CAMERA_ANGLES.medium_closeup
  const preset =
    DARK_KEY_STUDIO_PRESETS[params.studioPresetId ?? DEFAULT_HOST_STUDIO_PRESET_ID] ??
    DARK_KEY_STUDIO_PRESETS.dark_acoustic_walnut
  return [
    `Photorealistic 16:9 cinema studio photograph of the EXACT real person from Reference [1] captured on ${spec.camLabel}, framed as a ${spec.framingDirective}.`,
    params.hasAnchorPlate
      ? 'This is a simultaneous second-camera angle inside the EXACT same studio shoot as Reference [2]: match the exact room architecture, background props, practical light placement, key-light color temperature, wardrobe, hairstyle, and color grade identically.'
      : params.hasStudioLocation
        ? 'Seamlessly place and physically relight the person from Reference [1] inside the exact studio environment shown in Reference [2], matching room color temperature, soft 45-degree studio key light, subtle practical rim light on hair and shoulders, and optical f/2.0 background depth separation.'
        : `Clean ${preset.promptDirective}.`,
    params.includeBoomMic ? `Include a ${HOST_BOOM_MIC_CLEARANCE_DIRECTIVE}.` : '',
    params.shortsSafeZone
      ? 'Keep head and shoulders cleanly centered with generous horizontal margins for crisp vertical 9:16 crop.'
      : '',
    'Strictly preserve the real person’s exact facial geometry, eyes, natural skin pores and texture, hairstyle, and exact clothing from Reference [1] — zero AI beautification, zero cartoon stylization, zero face alteration.',
    params.directionNote ? `Direction notes: ${params.directionNote}.` : '',
    'Shot on real digital cinema camera, razor-sharp focus on eyes, authentic broadcast color science, zero text, zero graphics, zero watermarks.',
  ]
    .filter(Boolean)
    .join(' ')
}

export interface BuildHostPodcastVideoPromptParams {
  hostToken: string
  angle: VirtualCameraAngleId
  spokenDialogue: string
  vocalDirection?: string
  hasStudioLocationRef: boolean
  hasWardrobeRef?: boolean
  studioPresetId?: DarkKeyStudioPresetId
  includeBoomMic?: boolean
  shortsSafeZone?: boolean
  /** Optional physical gesture/prop cue — automatically bound to dialogue timing (T13). */
  gestureCue?: string
  /** Optional T12 two-host banter mode (host + contrasting character-ref co-host). */
  coHost?: {
    description: string
    replyLine: string
    voiceContrastCue?: string
  }
}

/**
 * Compile a complete benchmark-calibrated Triple-Stack podcast video prompt
 * (Host Identity + Dark-Key Studio Location Ref + Episode Wardrobe Ref + optional Co-Host).
 */
export function buildHostPodcastVideoPrompt(params: BuildHostPodcastVideoPromptParams): string {
  const spec = VIRTUAL_CAMERA_ANGLES[params.angle] ?? VIRTUAL_CAMERA_ANGLES.medium_closeup
  const preset =
    DARK_KEY_STUDIO_PRESETS[params.studioPresetId ?? DEFAULT_HOST_STUDIO_PRESET_ID] ??
    DARK_KEY_STUDIO_PRESETS.dark_acoustic_walnut

  const studioClause = params.hasStudioLocationRef
    ? 'inside the exact dark-toned studio environment from the studio location reference image, matching room color temperature and warm practical rim lighting'
    : `in a ${preset.promptDirective}`

  const wardrobeClause = params.hasWardrobeRef
    ? `${params.hostToken} wears the exact outfit from the wardrobe reference photo,`
    : ''

  const micClause = params.includeBoomMic
    ? `with a ${HOST_BOOM_MIC_CLEARANCE_DIRECTIVE}`
    : ''

  const safeZoneClause = params.shortsSafeZone
    ? 'Centered framing with clean horizontal breathing room on left and right for vertical 9:16 reframing.'
    : ''

  const delivery =
    params.vocalDirection?.trim() ||
    'warm, engaging conversational podcast cadence with natural vocal inflection and micro-pauses'

  const gestureClause = params.gestureCue?.trim()
    ? `${params.gestureCue.trim()} (sync the hand gestures and visual beats directly with the spoken dialogue)`
    : ''

  if (params.coHost) {
    const coVoice = params.coHost.voiceContrastCue?.trim() || 'distinct contrasting natural voice'
    return [
      `Static locked-off two-shot medium framing (35mm cinema prime, f/2.2) across a podcast studio table ${studioClause} ${micClause}.`,
      `On camera-left, ${wardrobeClause || `${params.hostToken} sits naturally,`} looking toward a co-host seated on camera-right (${params.coHost.description}).`,
      `First, ${params.hostToken} speaks warmly in a ${delivery}: "${params.spokenDialogue.trim()}"`,
      `The co-host reacts naturally and replies in a ${coVoice}: "${params.coHost.replyLine.trim()}"`,
      'Clean dry podcast studio dialogue audio only, no background music, no room echo.',
    ]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  }

  return [
    `Static locked-off ${spec.camLabel} (${spec.lensSpec}) of ${params.hostToken} ${studioClause} ${micClause}.`,
    safeZoneClause,
    `${wardrobeClause} ${params.hostToken} is ${spec.eyelineDirective}, ${gestureClause ? `${gestureClause}, ` : ''}speaking in a ${delivery}: "${params.spokenDialogue.trim()}"`,
    'Clean dry close-mic studio vocal audio only, no background music, no score, no room echo.',
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}
