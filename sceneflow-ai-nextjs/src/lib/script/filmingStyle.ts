/**
 * Global Filming Style & Shot Grammar contract for Production Stage.
 *
 * Configured in Audience Resonance (alongside Target Audience), persisted on
 * `project.metadata.visionPhase.filmingStyle`, and honored end-to-end across:
 *   1. Audience Resonance analysis (`scenePass.ts` + `synthesisPass.ts`)
 *   2. Scene Director batch revision (`revise-scene/route.ts`)
 *   3. Scene Direction co-generation (`generateDirection.ts`)
 *   4. Still Director shot optimization (`direct-scene-shots/route.ts` + `beat-still-director-fallback.ts`)
 *
 * Includes a deterministic cross-scene shot geography analyzer so rules like
 * "Establishing shot on location change" fire accurately across parallel workers
 * and chunked AR passes without false positives on continuation scenes.
 */

import type { ProductionProfileId } from '@/lib/script/audienceResonance/contentProfiles'

export type FilmingStylePresetId =
  | 'cinematic_coverage'
  | 'intimate_drama'
  | 'kinetic_thriller'
  | 'documentary_memoir'
  | 'training_explainer'
  | 'property_showcase'
  | 'custom'

export type EstablishingShotPolicy =
  | 'on_location_change'
  | 'first_visit_only'
  | 'minimal_in_media_res'

export type CameraMovementStyle =
  | 'locked_composed'
  | 'fluid_cinematic'
  | 'handheld_intimate'
  | 'dynamic_kinetic'

export type CoveragePattern =
  | 'balanced_progression'
  | 'close_intimate'
  | 'wide_tableau'
  | 'presenter_broll'

export type VisualPunctuationRule =
  | 'reaction_shots'
  | 'detail_inserts'
  | 'motivated_transitions'
  | 'breathing_beats'

export type LensGrammar =
  | 'natural_35mm_50mm'
  | 'anamorphic_widescreen'
  | 'telephoto_compressed'
  | 'wide_environmental'

export interface GlobalFilmingStyle {
  presetId: FilmingStylePresetId
  establishingShots: EstablishingShotPolicy
  cameraMovement: CameraMovementStyle
  coveragePattern: CoveragePattern
  visualPunctuation: VisualPunctuationRule[]
  lensGrammar: LensGrammar
  customNotes?: string
  updatedAt?: string
}

export interface FilmingStylePresetSpec {
  id: Exclude<FilmingStylePresetId, 'custom'>
  label: string
  shortLabel: string
  summary: string
  config: Omit<GlobalFilmingStyle, 'presetId' | 'customNotes' | 'updatedAt'>
}

export const FILMING_STYLE_PRESETS: Record<
  Exclude<FilmingStylePresetId, 'custom'>,
  FilmingStylePresetSpec
> = {
  cinematic_coverage: {
    id: 'cinematic_coverage',
    label: 'Classic Cinematic Coverage',
    shortLabel: 'Cinematic',
    summary:
      'Establishing wide on location shifts, progressing naturally from master/two-shot to singles, close-ups, and selective inserts.',
    config: {
      establishingShots: 'on_location_change',
      cameraMovement: 'fluid_cinematic',
      coveragePattern: 'balanced_progression',
      visualPunctuation: ['reaction_shots', 'detail_inserts', 'motivated_transitions'],
      lensGrammar: 'anamorphic_widescreen',
    },
  },
  intimate_drama: {
    id: 'intimate_drama',
    label: 'Intimate Character Drama',
    shortLabel: 'Intimate',
    summary:
      'Tighter framing, lingering silent reactions, subtle handheld breathing, and emotional close-ups with minimal wide resets.',
    config: {
      establishingShots: 'first_visit_only',
      cameraMovement: 'handheld_intimate',
      coveragePattern: 'close_intimate',
      visualPunctuation: ['reaction_shots', 'breathing_beats'],
      lensGrammar: 'telephoto_compressed',
    },
  },
  kinetic_thriller: {
    id: 'kinetic_thriller',
    label: 'Kinetic Thriller & Action',
    shortLabel: 'Kinetic',
    summary:
      'Dynamic tracking and push-ins, urgent coverage shifts, sharp object inserts, and motivated visual match/J-cut transitions.',
    config: {
      establishingShots: 'on_location_change',
      cameraMovement: 'dynamic_kinetic',
      coveragePattern: 'balanced_progression',
      visualPunctuation: ['detail_inserts', 'motivated_transitions', 'reaction_shots'],
      lensGrammar: 'anamorphic_widescreen',
    },
  },
  documentary_memoir: {
    id: 'documentary_memoir',
    label: 'Documentary & Memoir',
    shortLabel: 'Documentary',
    summary:
      'Environment-first B-roll establishing shots on place/era shifts, naturalistic framing, meaningful artifact inserts, and reflective breathing beats.',
    config: {
      establishingShots: 'on_location_change',
      cameraMovement: 'locked_composed',
      coveragePattern: 'presenter_broll',
      visualPunctuation: ['detail_inserts', 'breathing_beats'],
      lensGrammar: 'natural_35mm_50mm',
    },
  },
  training_explainer: {
    id: 'training_explainer',
    label: 'Training & Explainer',
    shortLabel: 'Training',
    summary:
      'Steady, distraction-free presenter framing paired with clear demonstration cutaways and detail inserts on every key step.',
    config: {
      establishingShots: 'first_visit_only',
      cameraMovement: 'locked_composed',
      coveragePattern: 'presenter_broll',
      visualPunctuation: ['detail_inserts'],
      lensGrammar: 'natural_35mm_50mm',
    },
  },
  property_showcase: {
    id: 'property_showcase',
    label: 'Architectural & Property Showcase',
    shortLabel: 'Architectural',
    summary:
      'Smooth gliding wide establishing shots on every room/zone change, spatial architectural immersion, and hero finish detail inserts.',
    config: {
      establishingShots: 'on_location_change',
      cameraMovement: 'fluid_cinematic',
      coveragePattern: 'wide_tableau',
      visualPunctuation: ['detail_inserts', 'motivated_transitions'],
      lensGrammar: 'wide_environmental',
    },
  },
}

export const ESTABLISHING_POLICY_META: Record<
  EstablishingShotPolicy,
  { label: string; shortLabel: string; directive: string }
> = {
  on_location_change: {
    label: 'On Location / Time Shift',
    shortLabel: 'Est. on Loc Change',
    directive:
      'Open with a clear Establishing Wide Shot whenever the scene shifts to a new location or distinct time of day. Skip establishing shots on CONTINUOUS / SAME / split continuation scenes in the same space.',
  },
  first_visit_only: {
    label: 'First Visit Only',
    shortLabel: 'Est. First Visit',
    directive:
      'Open with an Establishing Wide Shot the FIRST time a location appears in the script to ground spatial geography; on return visits to an already-established location, enter directly into character action or closer framing.',
  },
  minimal_in_media_res: {
    label: 'Minimal (In Media Res)',
    shortLabel: 'In Media Res',
    directive:
      'Avoid conventional exterior/wide establishing beats; enter scenes in media res on immediate character action, tactile detail, or close-up emotion.',
  },
}

export const CAMERA_MOVEMENT_META: Record<
  CameraMovementStyle,
  { label: string; directive: string }
> = {
  locked_composed: {
    label: 'Locked & Composed',
    directive:
      'Prefer tripod-locked, disciplined architectural framing; motivate any camera pan, tilt, or slow push-in strictly by a major reveal or subject shift.',
  },
  fluid_cinematic: {
    label: 'Fluid Dolly / Push-In',
    directive:
      'Use motivated dolly push-ins, smooth steadicam glides, and gentle reframing to build emotional momentum and reveal spatial depth.',
  },
  handheld_intimate: {
    label: 'Handheld Intimate',
    directive:
      'Use organic, subtle handheld shoulder movement that breathes with the performer and heightens immediacy and vulnerability.',
  },
  dynamic_kinetic: {
    label: 'Dynamic Tracking',
    directive:
      'Use energetic tracking shots, brisk push-ins, foreground-wipe reveals, and kinetic reframing to sustain momentum and urgency.',
  },
}

export const COVERAGE_PATTERN_META: Record<
  CoveragePattern,
  { label: string; directive: string }
> = {
  balanced_progression: {
    label: 'Wide → Medium → Close Funnel',
    directive:
      'Progress coverage cleanly from spatial orientation (Wide/Master) into interpersonal framing (Medium/Two-Shot/OTS) and tighten into Close-Ups at the scene’s emotional or informational turn.',
  },
  close_intimate: {
    label: 'Intimate / Close-Heavy',
    directive:
      'Favor Medium Close-Ups, Close-Ups, and tactile Extreme Close-Ups that stay locked to faces, hands, and micro-expressions rather than pulling back to wide masters.',
  },
  wide_tableau: {
    label: 'Wide Tableau Staging',
    directive:
      'Favor held Wide and Medium-Wide compositions where character blocking, architectural geometry, and foreground/background depth tell the story inside the frame.',
  },
  presenter_broll: {
    label: 'Host + Cutaway / B-Roll Weave',
    directive:
      'Alternate clean medium-close presenter/subject framing with purposeful B-roll, environment cutaways, and demonstration visuals so no extended stretch becomes a static talking head.',
  },
}

export const VISUAL_PUNCTUATION_META: Record<
  VisualPunctuationRule,
  { label: string; directive: string }
> = {
  reaction_shots: {
    label: 'Reaction Shots',
    directive:
      'Include dedicated silent listener reaction beats at pivotal reveals or emotional turns so the audience feels impact on the receiver’s face.',
  },
  detail_inserts: {
    label: 'Detail / Object Inserts',
    directive:
      'Use crisp Insert / ECU beats on meaningful props, hands, screens, documents, or physical clues to anchor subtext and visual proof.',
  },
  motivated_transitions: {
    label: 'Motivated Transitions',
    directive:
      'Design intentional visual or audio exits/entrances between scenes (match cuts, sound-lead J-cuts, or lingering visual echoes) rather than abrupt hard cuts.',
  },
  breathing_beats: {
    label: 'Breathing Beats',
    directive:
      'Allow brief, quiet visual beats without dialogue or voiceover after major turns so emotion or insight lands before moving on.',
  },
}

export const LENS_GRAMMAR_META: Record<
  LensGrammar,
  { label: string; directive: string }
> = {
  natural_35mm_50mm: {
    label: 'Natural (35mm–50mm)',
    directive:
      'Natural human-eye perspective (35mm–50mm equivalent) with balanced depth and clean environmental context.',
  },
  anamorphic_widescreen: {
    label: 'Anamorphic Widescreen',
    directive:
      'Cinematic widescreen framing with layered foreground/midground depth, subtle horizontal falloff, and strong negative space.',
  },
  telephoto_compressed: {
    label: 'Telephoto Shallow DOF',
    directive:
      'Compressed telephoto framing (75mm–100mm) isolating faces against softly blurred backgrounds for emotional intimacy.',
  },
  wide_environmental: {
    label: 'Wide Environmental (24mm)',
    directive:
      'Expansive wide-angle lens (24mm–28mm) emphasizing architectural scale, spatial lines, and clear geography.',
  },
}

const VALID_PRESETS = new Set<string>([
  ...Object.keys(FILMING_STYLE_PRESETS),
  'custom',
])
const VALID_ESTABLISHING = new Set<string>(Object.keys(ESTABLISHING_POLICY_META))
const VALID_CAMERA = new Set<string>(Object.keys(CAMERA_MOVEMENT_META))
const VALID_COVERAGE = new Set<string>(Object.keys(COVERAGE_PATTERN_META))
const VALID_PUNCTUATION = new Set<string>(Object.keys(VISUAL_PUNCTUATION_META))
const VALID_LENS = new Set<string>(Object.keys(LENS_GRAMMAR_META))

export function createFilmingStyleFromPreset(
  presetId: Exclude<FilmingStylePresetId, 'custom'>,
  customNotes?: string
): GlobalFilmingStyle {
  const preset = FILMING_STYLE_PRESETS[presetId] ?? FILMING_STYLE_PRESETS.cinematic_coverage
  return {
    presetId: preset.id,
    establishingShots: preset.config.establishingShots,
    cameraMovement: preset.config.cameraMovement,
    coveragePattern: preset.config.coveragePattern,
    visualPunctuation: [...preset.config.visualPunctuation],
    lensGrammar: preset.config.lensGrammar,
    ...(customNotes?.trim() ? { customNotes: customNotes.trim() } : {}),
  }
}

export function defaultFilmingStyleForProfile(
  profileId?: ProductionProfileId
): GlobalFilmingStyle {
  switch (profileId) {
    case 'training_education':
    case 'creator_podcast':
      return createFilmingStyleFromPreset('training_explainer')
    case 'video_memoir':
    case 'documentary':
      return createFilmingStyleFromPreset('documentary_memoir')
    case 'real_estate_tour':
      return createFilmingStyleFromPreset('property_showcase')
    case 'commercial_demo':
      return createFilmingStyleFromPreset('kinetic_thriller')
    case 'animated_comedy':
    case 'cinematic_drama':
    default:
      return createFilmingStyleFromPreset('cinematic_coverage')
  }
}

export function normalizeFilmingStyle(raw: unknown): GlobalFilmingStyle | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const presetId: FilmingStylePresetId =
    typeof obj.presetId === 'string' && VALID_PRESETS.has(obj.presetId)
      ? (obj.presetId as FilmingStylePresetId)
      : 'custom'
  const fallback =
    presetId !== 'custom'
      ? FILMING_STYLE_PRESETS[presetId].config
      : FILMING_STYLE_PRESETS.cinematic_coverage.config

  const establishingShots: EstablishingShotPolicy =
    typeof obj.establishingShots === 'string' && VALID_ESTABLISHING.has(obj.establishingShots)
      ? (obj.establishingShots as EstablishingShotPolicy)
      : fallback.establishingShots

  const cameraMovement: CameraMovementStyle =
    typeof obj.cameraMovement === 'string' && VALID_CAMERA.has(obj.cameraMovement)
      ? (obj.cameraMovement as CameraMovementStyle)
      : fallback.cameraMovement

  const coveragePattern: CoveragePattern =
    typeof obj.coveragePattern === 'string' && VALID_COVERAGE.has(obj.coveragePattern)
      ? (obj.coveragePattern as CoveragePattern)
      : fallback.coveragePattern

  const visualPunctuation: VisualPunctuationRule[] = Array.isArray(obj.visualPunctuation)
    ? Array.from(
        new Set(
          obj.visualPunctuation.filter(
            (v): v is VisualPunctuationRule =>
              typeof v === 'string' && VALID_PUNCTUATION.has(v)
          )
        )
      )
    : [...fallback.visualPunctuation]

  const lensGrammar: LensGrammar =
    typeof obj.lensGrammar === 'string' && VALID_LENS.has(obj.lensGrammar)
      ? (obj.lensGrammar as LensGrammar)
      : fallback.lensGrammar

  const customNotes =
    typeof obj.customNotes === 'string' && obj.customNotes.trim()
      ? obj.customNotes.trim().slice(0, 600)
      : undefined

  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? obj.updatedAt : undefined

  return {
    presetId,
    establishingShots,
    cameraMovement,
    coveragePattern,
    visualPunctuation,
    lensGrammar,
    ...(customNotes ? { customNotes } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  }
}

export function readFilmingStyleFromMetadata(
  metadata: Record<string, unknown> | null | undefined
): GlobalFilmingStyle | null {
  if (!metadata || typeof metadata !== 'object') return null
  const visionPhase = metadata.visionPhase as Record<string, unknown> | undefined
  return (
    normalizeFilmingStyle(visionPhase?.filmingStyle) ??
    normalizeFilmingStyle(metadata.filmingStyle)
  )
}

export function summarizeFilmingStyleBadge(style: GlobalFilmingStyle | null | undefined): string {
  if (!style) return 'Filming style'
  const presetLabel =
    style.presetId !== 'custom' && FILMING_STYLE_PRESETS[style.presetId]
      ? FILMING_STYLE_PRESETS[style.presetId].shortLabel
      : 'Custom'
  const estLabel = ESTABLISHING_POLICY_META[style.establishingShots]?.shortLabel
  return estLabel ? `${presetLabel} · ${estLabel}` : presetLabel
}

// ============================================================================
// Deterministic Cross-Scene Shot Geography & Style Audit
// ============================================================================

export interface ParsedSceneHeading {
  raw: string
  intExt: 'INT' | 'EXT' | 'INT/EXT' | ''
  locationKey: string
  locationLabel: string
  timeOfDay: string
  isContinuousTime: boolean
}

export interface SceneShotGeography {
  sceneIndex: number
  sceneNumber: number
  heading: string
  locationKey: string
  locationLabel: string
  timeOfDay: string
  locationChangedFromPrev: boolean
  timeShiftFromPrev: boolean
  isFirstVisitToLocation: boolean
  isContinuationScene: boolean
  opensWithEstablishingShot: boolean
  requiresEstablishingShot: boolean
  missingEstablishingShot: boolean
  hasUnwantedEstablishingShot: boolean
  beatCount: number
  distinctShotTypes: string[]
  /** Concise deterministic audit note for prompts & UI preview. */
  auditSignal: string | null
}

const CONTINUATION_TIME_RE = /\b(CONTINUOUS|SAME|SAME TIME|MOMENTS LATER|CONT'D|CONTD)\b/i
const ESTABLISHING_SHOT_RE =
  /\b(establishing|wide\s+establishing|extreme\s+wide|aerial|drone|bird'?s[- ]eye|master\s+wide|wide\s+shot\s+of\s+the\s+(?:exterior|building|street|room|hall|landscape|city|house|harbor|office))\b/i
const WIDE_SHOT_TYPE_RE = /\b(establishing|extreme\s+wide|ews|wide\s+shot|aerial|drone)\b/i
const SPLIT_CONTINUATION_RE = /\(\s*(?:part\s*[2-9]|cont(?:inued)?\.?)\s*\)|\bscene\s+\d+[b-z]\b/i
const TITLE_OR_CREDITS_RE = /\b(title\s*card|opening\s*titles?|end\s*credits?|closing\s*credits?|black\s*screen|fade\s*in\s*title)\b/i

export function parseSceneHeading(rawHeading: unknown): ParsedSceneHeading {
  const raw =
    typeof rawHeading === 'string'
      ? rawHeading.trim()
      : rawHeading && typeof rawHeading === 'object' && typeof (rawHeading as { text?: unknown }).text === 'string'
        ? String((rawHeading as { text: string }).text).trim()
        : ''

  if (!raw) {
    return {
      raw: '',
      intExt: '',
      locationKey: '',
      locationLabel: '',
      timeOfDay: '',
      isContinuousTime: false,
    }
  }

  let rest = raw
  let intExt: ParsedSceneHeading['intExt'] = ''
  const intExtMatch = rest.match(/^(INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\/E\.?|INT\.?|EXT\.?)\s+/i)
  if (intExtMatch) {
    const token = intExtMatch[1]!.toUpperCase()
    if (token.includes('/')) intExt = 'INT/EXT'
    else if (token.startsWith('INT')) intExt = 'INT'
    else if (token.startsWith('EXT')) intExt = 'EXT'
    rest = rest.slice(intExtMatch[0].length).trim()
  }

  // Split trailing time-of-day after " - " or " — "
  let locationPart = rest
  let timeOfDay = ''
  const dashParts = rest.split(/\s+[-–—]\s+/)
  if (dashParts.length >= 2) {
    timeOfDay = dashParts[dashParts.length - 1]!.trim()
    locationPart = dashParts.slice(0, -1).join(' - ').trim()
  }

  const cleanedLabel = locationPart
    .replace(/\(\s*(?:part\s*[a-z0-9]+|cont(?:inued)?\.?)\s*\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()

  const locationKey = cleanedLabel
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return {
    raw,
    intExt,
    locationKey,
    locationLabel: cleanedLabel || raw,
    timeOfDay: timeOfDay.toUpperCase(),
    isContinuousTime: CONTINUATION_TIME_RE.test(timeOfDay) || CONTINUATION_TIME_RE.test(raw),
  }
}

export function detectOpeningEstablishingShot(scene: Record<string, unknown> | null | undefined): boolean {
  if (!scene || typeof scene !== 'object') return false
  if (scene.establishingShot || scene.hasEstablishingShot === true) return true

  const beats = Array.isArray(scene.beats) ? (scene.beats as Array<Record<string, unknown>>) : []
  const firstBeat = beats[0]
  if (firstBeat && typeof firstBeat === 'object') {
    if (firstBeat.beatRole === 'establishing') return true
    const dir = (firstBeat.beatDirection ?? {}) as Record<string, unknown>
    const shotType = typeof dir.shotType === 'string' ? dir.shotType : ''
    const purpose = typeof dir.coveragePurpose === 'string' ? dir.coveragePurpose : ''
    const frozenMoment = typeof dir.frozenMoment === 'string' ? dir.frozenMoment : ''
    const beatAction =
      typeof firstBeat.actionDescription === 'string'
        ? firstBeat.actionDescription
        : typeof firstBeat.action === 'string'
          ? firstBeat.action
          : ''
    const beatSummary = typeof firstBeat.visualDescription === 'string' ? firstBeat.visualDescription : ''
    if (WIDE_SHOT_TYPE_RE.test(shotType)) return true
    if (/\bestablish/i.test(purpose)) return true
    if (ESTABLISHING_SHOT_RE.test(`${beatAction} ${frozenMoment} ${beatSummary}`)) return true
  }

  const sceneDir = (scene.sceneDirection ?? {}) as Record<string, unknown>
  const beatCoverage = Array.isArray(sceneDir.beatCoverage)
    ? (sceneDir.beatCoverage as Array<Record<string, unknown>>)
    : []
  const firstCov = beatCoverage[0]
  if (firstCov && typeof firstCov === 'object') {
    const covShot = typeof firstCov.shotType === 'string' ? firstCov.shotType : ''
    const covPurpose = typeof firstCov.coveragePurpose === 'string' ? firstCov.coveragePurpose : ''
    if (WIDE_SHOT_TYPE_RE.test(covShot) || /\bestablish/i.test(covPurpose)) return true
  }

  const action = typeof scene.action === 'string' ? scene.action.slice(0, 260) : ''
  const visual = typeof scene.visualDescription === 'string' ? scene.visualDescription.slice(0, 260) : ''
  return ESTABLISHING_SHOT_RE.test(`${action} ${visual}`)
}

export function analyzeScriptShotGeography(
  scenes: Array<Record<string, unknown>>,
  style?: GlobalFilmingStyle | null
): SceneShotGeography[] {
  const seenLocations = new Set<string>()
  const results: SceneShotGeography[] = []
  let prevParsed: ParsedSceneHeading | null = null

  for (let i = 0; i < scenes.length; i++) {
    const scene = (scenes[i] ?? {}) as Record<string, unknown>
    const parsed = parseSceneHeading(scene.heading)
    const isTitleOrCredits = TITLE_OR_CREDITS_RE.test(parsed.raw)

    const beats = Array.isArray(scene.beats) ? (scene.beats as Array<Record<string, unknown>>) : []
    const distinctShotTypes = Array.from(
      new Set(
        beats
          .map((b) => {
            const dir = (b?.beatDirection ?? {}) as Record<string, unknown>
            return typeof dir.shotType === 'string' ? dir.shotType.trim() : ''
          })
          .filter(Boolean)
      )
    )

    const sameLocationAsPrev = Boolean(
      prevParsed &&
        parsed.locationKey &&
        prevParsed.locationKey &&
        parsed.locationKey === prevParsed.locationKey
    )

    const isContinuationScene =
      Boolean(prevParsed) &&
      (parsed.isContinuousTime ||
        SPLIT_CONTINUATION_RE.test(parsed.raw) ||
        (sameLocationAsPrev && (!parsed.timeOfDay || parsed.timeOfDay === prevParsed!.timeOfDay)))

    const locationChangedFromPrev =
      i === 0 ? Boolean(parsed.locationKey) : Boolean(parsed.locationKey) && !sameLocationAsPrev

    const timeShiftFromPrev =
      Boolean(prevParsed && parsed.timeOfDay && prevParsed.timeOfDay) &&
      !parsed.isContinuousTime &&
      parsed.timeOfDay !== prevParsed!.timeOfDay

    const isFirstVisitToLocation = Boolean(parsed.locationKey) && !seenLocations.has(parsed.locationKey)
    if (parsed.locationKey) {
      seenLocations.add(parsed.locationKey)
    }

    const opensWithEstablishingShot = detectOpeningEstablishingShot(scene)

    let requiresEstablishingShot = false
    if (!isTitleOrCredits && style) {
      if (style.establishingShots === 'on_location_change') {
        requiresEstablishingShot =
          !isContinuationScene && (locationChangedFromPrev || timeShiftFromPrev)
      } else if (style.establishingShots === 'first_visit_only') {
        requiresEstablishingShot = !isContinuationScene && isFirstVisitToLocation
      }
    }

    const missingEstablishingShot = requiresEstablishingShot && !opensWithEstablishingShot
    const hasUnwantedEstablishingShot =
      !isTitleOrCredits &&
      style?.establishingShots === 'minimal_in_media_res' &&
      opensWithEstablishingShot

    let auditSignal: string | null = null
    if (missingEstablishingShot) {
      const reason =
        i === 0
          ? `opening scene at "${parsed.locationLabel}"`
          : locationChangedFromPrev
            ? `location changes from "${prevParsed?.locationLabel || 'previous scene'}" to "${parsed.locationLabel}"${isFirstVisitToLocation ? ' (first visit)' : ''}`
            : `time shifts from ${prevParsed?.timeOfDay || 'earlier'} to ${parsed.timeOfDay} at "${parsed.locationLabel}"`
      auditSignal = `Needs opening Establishing Wide Shot (${reason}); Beat 1 currently does not establish the space.`
    } else if (hasUnwantedEstablishingShot) {
      auditSignal = `Creator prefers Minimal / In Media Res entries — trim or tighten the opening establishing shot into immediate character action.`
    } else if (isContinuationScene && style?.establishingShots !== 'minimal_in_media_res') {
      auditSignal = `Continuation of "${parsed.locationLabel}" — do NOT insert a redundant establishing shot.`
    }

    results.push({
      sceneIndex: i,
      sceneNumber: i + 1,
      heading: parsed.raw || `Scene ${i + 1}`,
      locationKey: parsed.locationKey,
      locationLabel: parsed.locationLabel,
      timeOfDay: parsed.timeOfDay,
      locationChangedFromPrev,
      timeShiftFromPrev,
      isFirstVisitToLocation,
      isContinuationScene,
      opensWithEstablishingShot,
      requiresEstablishingShot,
      missingEstablishingShot,
      hasUnwantedEstablishingShot,
      beatCount: beats.length,
      distinctShotTypes,
      auditSignal,
    })

    if (!isTitleOrCredits && parsed.locationKey) {
      prevParsed = parsed
    }
  }

  return results
}

/**
 * Computes a single scene's geography when only `currentScene` + `previousScene`
 * are available (e.g., standalone revise-scene calls).
 */
export function analyzeSingleSceneGeography(
  currentScene: Record<string, unknown>,
  previousScene: Record<string, unknown> | undefined,
  sceneIndex: number,
  style?: GlobalFilmingStyle | null
): SceneShotGeography {
  if (previousScene) {
    const pair = analyzeScriptShotGeography([previousScene, currentScene], style)
    return {
      ...pair[1]!,
      sceneIndex,
      sceneNumber: sceneIndex + 1,
    }
  }
  const single = analyzeScriptShotGeography([currentScene], style)
  return {
    ...single[0]!,
    sceneIndex,
    sceneNumber: sceneIndex + 1,
  }
}

// ============================================================================
// Prompt Builders (AR Analysis, Scene Revision, Scene Direction, Still Director)
// ============================================================================

function formatGlobalStyleRulesLines(style: GlobalFilmingStyle): string[] {
  const presetName =
    style.presetId !== 'custom' && FILMING_STYLE_PRESETS[style.presetId]
      ? FILMING_STYLE_PRESETS[style.presetId].label
      : 'Custom Filming Style'

  const lines: string[] = [
    `- Active Style Preset: ${presetName}`,
    `- Establishing Shots (${ESTABLISHING_POLICY_META[style.establishingShots].label}): ${ESTABLISHING_POLICY_META[style.establishingShots].directive}`,
    `- Coverage Progression (${COVERAGE_PATTERN_META[style.coveragePattern].label}): ${COVERAGE_PATTERN_META[style.coveragePattern].directive}`,
    `- Camera Movement (${CAMERA_MOVEMENT_META[style.cameraMovement].label}): ${CAMERA_MOVEMENT_META[style.cameraMovement].directive}`,
    `- Lens / Framing Grammar (${LENS_GRAMMAR_META[style.lensGrammar].label}): ${LENS_GRAMMAR_META[style.lensGrammar].directive}`,
  ]

  if (style.visualPunctuation.length > 0) {
    lines.push('- Visual Punctuation Rules:')
    for (const rule of style.visualPunctuation) {
      const meta = VISUAL_PUNCTUATION_META[rule]
      if (meta) lines.push(`  • ${meta.label}: ${meta.directive}`)
    }
  }

  if (style.customNotes?.trim()) {
    lines.push(`- Creator Cinematography Note: ${style.customNotes.trim()}`)
  }

  return lines
}

/**
 * Prompt block for AR `scenePass.ts` (includes deterministic per-scene audit flags).
 */
export function buildFilmingStyleARPromptBlock(
  style: GlobalFilmingStyle | null | undefined,
  chunkGeography?: SceneShotGeography[]
): string {
  if (!style) return ''

  const lines: string[] = [
    '\nGLOBAL FILMING STYLE & SHOT GRAMMAR (CREATOR POLICY — AUDIT EACH SCENE AGAINST THESE RULES):',
    ...formatGlobalStyleRulesLines(style),
  ]

  const flagged = (chunkGeography || []).filter((g) => Boolean(g.auditSignal))
  if (flagged.length > 0) {
    lines.push(
      '\nDETERMINISTIC SHOT-GEOGRAPHY AUDIT FOR THIS CHUNK (authoritative cross-scene facts):'
    )
    for (const geo of flagged) {
      lines.push(`- Scene ${geo.sceneNumber} (${geo.heading}): ${geo.auditSignal}`)
    }
    lines.push(
      'When a scene is flagged above as missing a required Establishing Wide Shot (or having an unwanted one), include a concise, actionable recommendation prefixed with "[Filming Style]" explaining the exact beat/shot adjustment needed. Do NOT suggest adding an establishing shot on scenes marked as continuations.'
    )
  }

  return `${lines.join('\n')}\n`
}

/**
 * Cross-script summary block for AR `synthesisPass.ts`.
 */
export function buildFilmingStyleSynthesisBlock(
  style: GlobalFilmingStyle | null | undefined,
  fullGeography?: SceneShotGeography[]
): string {
  if (!style) return ''
  const geo = fullGeography || []
  const missingCount = geo.filter((g) => g.missingEstablishingShot).length
  const requiredCount = geo.filter((g) => g.requiresEstablishingShot).length
  const unwantedCount = geo.filter((g) => g.hasUnwantedEstablishingShot).length

  const lines: string[] = [
    '\nGLOBAL FILMING STYLE CONTRACT:',
    ...formatGlobalStyleRulesLines(style),
  ]

  if (geo.length > 0) {
    if (style.establishingShots === 'minimal_in_media_res') {
      lines.push(
        `- Script-Wide Shot Audit: ${unwantedCount} of ${geo.length} scene(s) open with a conventional establishing shot despite the creator's "In Media Res" preference.`
      )
    } else if (requiredCount > 0) {
      const covered = requiredCount - missingCount
      lines.push(
        `- Script-Wide Establishing Coverage: ${covered}/${requiredCount} location/time-shift scene(s) open with an establishing wide shot (${missingCount} missing).`
      )
    }
  }

  return `${lines.join('\n')}\n`
}

/**
 * Prompt block for `revise-scene/route.ts` and `generateDirection.ts`.
 */
export function buildFilmingStyleRevisionPromptBlock(
  style: GlobalFilmingStyle | null | undefined,
  sceneGeography?: SceneShotGeography | null
): string {
  if (!style) return ''

  const lines: string[] = [
    '\n=== GLOBAL FILMING STYLE & SHOT GRAMMAR (HONOR IN BEATS & DIRECTION) ===',
    ...formatGlobalStyleRulesLines(style),
  ]

  if (sceneGeography?.auditSignal) {
    lines.push(`\nTHIS SCENE'S SHOT-GEOGRAPHY DIRECTIVE: ${sceneGeography.auditSignal}`)
    if (sceneGeography.missingEstablishingShot) {
      lines.push(
        'ACTION: Add a concise opening Establishing Wide Shot beat (Beat 1) with beatDirection.shotType = "Wide Establishing Shot" and clear environmental/spatial action before cutting into character coverage. Keep all subsequent story beats intact.'
      )
    }
  }

  lines.push(
    'Encode these rules into beat action, beatDirection.shotType, beatDirection.cameraMovement, and sceneDirection.camera without removing story dialogue or plot turns.'
  )

  return `${lines.join('\n')}\n`
}

/**
 * Compact downstream directive for Still Director (`beat-still-director-fallback.ts`).
 */
export function buildFilmingStyleStillDirectorBlock(
  style: GlobalFilmingStyle | null | undefined
): string {
  if (!style) return ''
  return [
    'GLOBAL FILMING STYLE CONTRACT (preserve this project shot grammar):',
    ...formatGlobalStyleRulesLines(style),
    'Preserve opening Wide Establishing Shots where present; do not collapse an establishing wide beat into a generic medium shot.',
  ].join('\n')
}

/**
 * Builds deterministic revision instructions for one-click "Apply Filming Style"
 * in the Scene Director Agent.
 */
export function buildFilmingStyleSceneRecommendation(
  style: GlobalFilmingStyle,
  geo: SceneShotGeography
): string[] {
  const recs: string[] = []
  if (geo.missingEstablishingShot && geo.auditSignal) {
    recs.push(`[Filming Style] ${geo.auditSignal}`)
  } else if (geo.hasUnwantedEstablishingShot && geo.auditSignal) {
    recs.push(`[Filming Style] ${geo.auditSignal}`)
  }

  const presetLabel =
    style.presetId !== 'custom' && FILMING_STYLE_PRESETS[style.presetId]
      ? FILMING_STYLE_PRESETS[style.presetId].label
      : 'Custom Filming Style'
  const punctuationLabels = style.visualPunctuation
    .map((p) => VISUAL_PUNCTUATION_META[p]?.label)
    .filter(Boolean)

  recs.push(
    `[Filming Style] Align this scene's beat coverage, camera movement (${CAMERA_MOVEMENT_META[style.cameraMovement].label}), lens grammar (${LENS_GRAMMAR_META[style.lensGrammar].label}), and coverage progression (${COVERAGE_PATTERN_META[style.coveragePattern].label}) to "${presetLabel}"${
      punctuationLabels.length > 0 ? `, incorporating ${punctuationLabels.join(', ')} where narratively earned` : ''
    }.`
  )

  if (style.customNotes?.trim()) {
    recs.push(`[Filming Style Note] ${style.customNotes.trim()}`)
  }

  return recs
}
