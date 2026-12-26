/**
 * Pillar 1: Editorial Packaging Lab (Anti-Cartoon / Anti-AI-Slop YouTube CTR Engine)
 *
 * Core Philosophy:
 * Most AI thumbnail tools substitute craft for cartoonish, plastic-skinned AI slop
 * with garbled letters and neon glow strokes. Pro creators (MKBHD, Veritasium,
 * Colin & Samir, Johnny Harris, Diary of a CEO) win CTR through:
 *  1. Authentic 2K editorial photography (real creator face, real lens physics, ZERO AI text)
 *  2. Separate razor-sharp vector typography (0–4 power words max, NEVER repeating the title)
 *  3. Intentional negative space + bottom-right duration-badge (`12:42`) collision safety
 *  4. Real mobile YouTube feed legibility testing (168×94px glance test)
 */

export type PackagingArchetypeId =
  | 'documentary_authority'
  | 'editorial_contrast'
  | 'intimate_cinema'

export type PackagingTypographyStyleId =
  | 'mkbhd_clean'
  | 'editorial_serif'
  | 'documentary_heavy'
  | 'cinema_minimal'

export type PackagingTextPlacement = 'left' | 'right' | 'bottom_left'

export interface PackagingArchetypeSpec {
  id: PackagingArchetypeId
  label: string
  referenceStyle: string
  description: string
  recommendedPlacement: PackagingTextPlacement
  photoDirective: string
}

export const PACKAGING_ARCHETYPES: Record<PackagingArchetypeId, PackagingArchetypeSpec> = {
  documentary_authority: {
    id: 'documentary_authority',
    label: 'Documentary Authority',
    referenceStyle: 'MKBHD / Veritasium / Johnny Harris',
    description:
      'Crisp 50mm studio portrait on the right third with clean dark negative space on the left for bold editorial text.',
    recommendedPlacement: 'left',
    photoDirective:
      'Composed on the right third of the 16:9 frame leaving clean uncluttered dark negative space across the left 45% of the image. Confident, intelligent, focused expression looking directly into the lens—calm human intrigue, NOT exaggerated shock. Directional soft 45-degree studio key light, subtle cool-warm color separation against a softly defocused real studio backdrop.',
  },
  editorial_contrast: {
    id: 'editorial_contrast',
    label: 'Editorial Contrast',
    referenceStyle: 'Vox / Cleo Abram / Modern Tech Review',
    description:
      'High-clarity subject paired with a strong visual contrast cue in the environment, crisp natural lighting, zero clutter.',
    recommendedPlacement: 'left',
    photoDirective:
      'High-clarity editorial magazine portrait composed cleanly off-center with deliberate visual tension in the background lighting (subtle warm practical tungsten vs cool ambient shadow). Natural authentic expression of curiosity or quiet conviction, crisp 50mm f/1.8 lens depth, uncluttered framing with breathing room on the opposite third.',
  },
  intimate_cinema: {
    id: 'intimate_cinema',
    label: 'Intimate Cinema Close-Up',
    referenceStyle: 'Diary of a CEO / Colin & Samir',
    description:
      'Moody 85mm close-up portrait with tactile skin detail, warm practical studio glow, and unmistakable human presence.',
    recommendedPlacement: 'right',
    photoDirective:
      'Intimate 85mm f/1.4 cinema close-up portrait positioned cleanly on the left third leaving soft dark defocused acoustic studio depth across the right third. Thoughtful, candid, high-trust human gaze with catchlights in the eyes, tactile natural skin texture, warm subtle key light and moody studio shadow.',
  },
}

export interface PackagingTypographySpec {
  id: PackagingTypographyStyleId
  label: string
  fontFamily: string
  fontWeight: string
  uppercase: boolean
  letterSpacingEm: number
  textColor: string
  accentColor: string
  scrimColor: string
}

export const PACKAGING_TYPOGRAPHY_STYLES: Record<
  PackagingTypographyStyleId,
  PackagingTypographySpec
> = {
  mkbhd_clean: {
    id: 'mkbhd_clean',
    label: 'Clean Tech Sans (MKBHD)',
    fontFamily: '"Inter", "Helvetica Neue", Arial, sans-serif',
    fontWeight: '800',
    uppercase: false,
    letterSpacingEm: -0.03,
    textColor: '#FFFFFF',
    accentColor: '#EF4444',
    scrimColor: 'rgba(6, 8, 14, 0.72)',
  },
  documentary_heavy: {
    id: 'documentary_heavy',
    label: 'Documentary Broadcast',
    fontFamily: '"Montserrat", "Arial Black", sans-serif',
    fontWeight: '900',
    uppercase: true,
    letterSpacingEm: -0.02,
    textColor: '#F8FAFC',
    accentColor: '#F59E0B',
    scrimColor: 'rgba(5, 7, 12, 0.78)',
  },
  editorial_serif: {
    id: 'editorial_serif',
    label: 'Editorial Magazine Serif',
    fontFamily: '"Georgia", "Lora", serif',
    fontWeight: '700',
    uppercase: false,
    letterSpacingEm: -0.015,
    textColor: '#FFFBEB',
    accentColor: '#FBBF24',
    scrimColor: 'rgba(10, 8, 6, 0.74)',
  },
  cinema_minimal: {
    id: 'cinema_minimal',
    label: 'Minimal Cinema',
    fontFamily: '"Inter", system-ui, sans-serif',
    fontWeight: '700',
    uppercase: true,
    letterSpacingEm: 0.08,
    textColor: '#F1F5F9',
    accentColor: '#22D3EE',
    scrimColor: 'rgba(2, 6, 23, 0.68)',
  },
}

/**
 * Strict anti-AI-slop / anti-cartoon negative prompt enforced on EVERY editorial base photo.
 */
export const ANTI_SLOP_THUMBNAIL_NEGATIVE_PROMPT =
  'text, letters, words, typography, numbers, watermark, logo, cartoon, comic, illustration, 3d render, Pixar, anime, neon glow outline around person, white cutout sticker border, exaggerated screaming open mouth, shocked clickbait face, plastic airbrushed skin, waxy face, oversaturated HDR, cluttered collage, flying emojis, red arrows, deformed hands'

/**
 * Build a strictly photographic 2K editorial prompt with ZERO AI text.
 * Typography is always composited separately as crisp vector graphics.
 */
export function buildEditorialThumbnailPhotoPrompt(params: {
  archetype: PackagingArchetypeId
  episodeConcept: string
  hasRealHostPhoto: boolean
  hasStudioReference: boolean
  visualPropHint?: string
}): string {
  const spec = PACKAGING_ARCHETYPES[params.archetype] ?? PACKAGING_ARCHETYPES.documentary_authority
  return [
    params.hasRealHostPhoto
      ? 'Authentic 16:9 editorial cinema photograph of the EXACT real person from Reference [1] — shot on a full-frame Sony FX3 / ARRI Alexa camera with real optical glass.'
      : 'Authentic 16:9 editorial documentary photograph shot on a full-frame cinema camera with real optical glass.',
    spec.photoDirective,
    params.hasStudioReference
      ? 'Match the real studio architecture, lighting palette, and atmosphere from Reference [2] with deep realistic f/1.8 optical bokeh.'
      : '',
    params.episodeConcept
      ? `Editorial story atmosphere (express strictly through lighting, posture, and environment—NEVER with text): ${params.episodeConcept}.`
      : '',
    params.visualPropHint
      ? `Subtle authentic physical foreground/desk cue: ${params.visualPropHint}.`
      : '',
    'CRITICAL REALISM RULES: Preserve exact natural human skin pores, eye geometry, hairline, and realistic fabric texture. Zero AI beautification, zero cartoon shading, zero neon outline cutouts, zero exaggerated YouTube shock faces, and ABSOLUTELY ZERO text, letters, numbers, or graphic overlays anywhere in the frame.',
  ]
    .filter(Boolean)
    .join(' ')
}

export interface PackagingHeuristicReport {
  wordCount: number
  isTooWordy: boolean
  overlapRatio: number
  isRedundantWithTitle: boolean
  collidesWithDurationBadge: boolean
  warnings: string[]
  score: number
}

/**
 * Instant deterministic pro-YouTube packaging checks (runs live on every keystroke).
 */
export function evaluatePackagingHeuristics(params: {
  videoTitle: string
  thumbnailHeadline: string
  placement: PackagingTextPlacement
  hasRealHostPhoto: boolean
}): PackagingHeuristicReport {
  const thumbWords = params.thumbnailHeadline
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean)
  const titleWords = new Set(
    params.videoTitle
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter((w) => w.length > 2)
  )

  const wordCount = thumbWords.length
  const isTooWordy = wordCount > 4
  const meaningfulThumbWords = thumbWords.filter((w) => w.length > 2)
  const overlapCount = meaningfulThumbWords.filter((w) => titleWords.has(w)).length
  const overlapRatio =
    meaningfulThumbWords.length > 0 ? overlapCount / meaningfulThumbWords.length : 0
  const isRedundantWithTitle = meaningfulThumbWords.length > 0 && overlapRatio >= 0.6
  // Bottom-right is always occupied by YouTube's duration pill ("12:42")
  const collidesWithDurationBadge = false // left, right (upper/mid), and bottom_left are kept clear

  const warnings: string[] = []
  let score = 92

  if (isTooWordy) {
    warnings.push(
      `Thumbnail text has ${wordCount} words — top creators cap at 2–4 punchy words for the 0.5-second mobile glance test.`
    )
    score -= 18
  }
  if (isRedundantWithTitle) {
    warnings.push(
      'Thumbnail text repeats your video title. Make the thumbnail add intrigue or tension instead of echoing the title.'
    )
    score -= 20
  }
  if (params.videoTitle.trim().length > 65) {
    warnings.push(
      `Title is ${params.videoTitle.trim().length} characters — YouTube mobile truncates after ~55–60 characters.`
    )
    score -= 10
  }
  if (!params.hasRealHostPhoto) {
    warnings.push(
      'No real 2K host photo anchored — uploading a real photo eliminates the generic AI-generated look.'
    )
    score -= 15
  }

  return {
    wordCount,
    isTooWordy,
    overlapRatio: Math.round(overlapRatio * 100) / 100,
    isRedundantWithTitle,
    collidesWithDurationBadge,
    warnings,
    score: Math.max(25, Math.min(100, score)),
  }
}
