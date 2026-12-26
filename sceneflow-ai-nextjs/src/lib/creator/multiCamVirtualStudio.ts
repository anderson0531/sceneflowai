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
    bestUseCase: 'Two-host conversational cross-cutting and counter-arguments',
    defaultPackIncluded: false,
  },
}

export const DEFAULT_THREE_CAM_PACK: VirtualCameraAngleId[] = [
  'wide_desk',
  'tight_closeup',
  'side_45_left',
]

export function buildMultiCamHostPlatePrompt(params: {
  angle: VirtualCameraAngleId
  hasStudioLocation: boolean
  hasAnchorPlate: boolean
  directionNote?: string
}): string {
  const spec = VIRTUAL_CAMERA_ANGLES[params.angle] ?? VIRTUAL_CAMERA_ANGLES.medium_closeup
  return [
    `Photorealistic 16:9 cinema studio photograph of the EXACT real person from Reference [1] captured on ${spec.camLabel}, framed as a ${spec.framingDirective}.`,
    params.hasAnchorPlate
      ? 'This is a simultaneous second-camera angle inside the EXACT same studio shoot as Reference [2]: match the exact room architecture, background props, practical light placement, key-light color temperature, wardrobe, hairstyle, and color grade identically.'
      : params.hasStudioLocation
        ? 'Seamlessly place and physically relight the person from Reference [1] inside the exact studio environment shown in Reference [2], matching room color temperature, soft 45-degree studio key light, subtle practical rim light on hair and shoulders, and optical f/2.0 background depth separation.'
        : 'Clean modern dark-wood acoustic podcast studio background with warm practical accent lights and realistic optical f/2.0 bokeh.',
    'Strictly preserve the real person’s exact facial geometry, eyes, natural skin pores and texture, hairstyle, and exact clothing from Reference [1] — zero AI beautification, zero cartoon stylization, zero face alteration.',
    params.directionNote ? `Direction notes: ${params.directionNote}.` : '',
    'Shot on real digital cinema camera, razor-sharp focus on eyes, authentic broadcast color science, zero text, zero graphics, zero watermarks.',
  ]
    .filter(Boolean)
    .join(' ')
}
