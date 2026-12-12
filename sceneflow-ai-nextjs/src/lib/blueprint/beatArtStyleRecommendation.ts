import { artStylePresets, type ArtStylePreset } from '@/constants/artStylePresets'
import {
  type ArtStyleSpec,
  buildArtStyleSpecFromValue,
  findArtStylePreset,
  isArtStyleSpecLike,
  normalizeArtStyleSpec,
  serializeArtStyleValue,
} from '@/lib/artStyle/globalArtStyle'
import { getArtStyleNegativeTerms, getArtStylePromptSuffix } from '@/lib/vision/artStyle'

export type BeatArtStyleRecommendation = {
  styleId: string
  styleName: string
  reason: string
}

export interface ResolvedBeatArtStyle {
  styleId: string
  styleName: string
  promptSuffix: string
  negativeTerms: string
  isPhotorealistic: boolean
  spec?: ArtStyleSpec
  source:
    | 'request_override'
    | 'blueprint_spec'
    | 'blueprint_preset'
    | 'storyline_recommendation'
}

/**
 * Recommends the most effective visual art style for a Blueprint storyline
 * based on its genre, tone, visual style, and premise.
 *
 * Defaults to `photorealistic` (Cinematic Live-Action) for dramatic, thriller,
 * documentary, memoir, commercial, and real-world stories so beat stills never
 * accidentally fall back to a cartoon or sketch look.
 */
export function recommendArtStyleForStoryline(
  variant: Record<string, unknown> | null | undefined
): BeatArtStyleRecommendation {
  const getPreset = (id: string): ArtStylePreset =>
    findArtStylePreset(id) ||
    artStylePresets.find((p) => p.id === id) ||
    artStylePresets[0]!

  if (!variant || typeof variant !== 'object') {
    const preset = getPreset('photorealistic')
    return {
      styleId: preset.id,
      styleName: preset.name,
      reason: 'Best default for dramatic realism and cinematic pitch decks.',
    }
  }

  // Respect an explicit preset already locked on the Blueprint if it's a valid preset ID
  const explicitRaw = typeof variant.artStyle === 'string' ? variant.artStyle.trim() : ''
  const explicitPreset = explicitRaw ? findArtStylePreset(explicitRaw) : undefined

  const haystack = [
    variant.genre,
    variant.tone,
    variant.tone_description,
    variant.visual_style,
    variant.style,
    variant.artStyle,
    variant.logline,
    variant.contentIntent,
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
    .toLowerCase()

  // 1. Explicit non-photorealistic animation / stylized genres
  if (/\b(?:anime|manga|shonen|seinen|cel[- ]shad)/i.test(haystack)) {
    const preset = getPreset('anime-90s')
    return {
      styleId: preset.id,
      styleName: preset.name,
      reason: 'Matches anime/cel-shaded visual language and expressive line work.',
    }
  }

  if (/\b(?:ghibli|watercolor\s+animation|whimsical\s+hand[- ]drawn)/i.test(haystack)) {
    const preset = getPreset('ghibli')
    return {
      styleId: preset.id,
      styleName: preset.name,
      reason: 'Captures painterly, hand-drawn warmth and atmospheric worldbuilding.',
    }
  }

  if (/\b(?:pixar|family\s+animat|kids\s+animat|cartoon\s+comedy|animated\s+comedy)/i.test(haystack)) {
    const preset = getPreset('pixar')
    return {
      styleId: preset.id,
      styleName: preset.name,
      reason: 'Ideal for expressive 3D character acting and stylized animated storytelling.',
    }
  }

  if (
    /\b(?:3d\s+animat|stylized\s+3d|cgi\s+series|animated\s+series|dieselpunk|arcane|spider[- ]verse)/i.test(
      haystack
    )
  ) {
    const preset = getPreset('cinematic-3d')
    return {
      styleId: preset.id,
      styleName: preset.name,
      reason: 'Best for stylized 3D worlds with tactile lighting and consistent character models.',
    }
  }

  if (/\b(?:comic\s+book|graphic\s+novel|halftone|ink\s+noir)/i.test(haystack)) {
    const preset = getPreset('comic-book')
    return {
      styleId: preset.id,
      styleName: preset.name,
      reason: 'Matches bold graphic-novel framing and high-contrast ink aesthetics.',
    }
  }

  if (/\b(?:explainer|motion\s+graphics|infographic|flat\s+vector|saas\s+product\s+demo)/i.test(haystack)) {
    const preset = getPreset('flat-vector')
    return {
      styleId: preset.id,
      styleName: preset.name,
      reason: 'Keeps diagrams, concepts, and explainer beats clean and legible.',
    }
  }

  if (/\b(?:storyboard\s+sketch|rough\s+animatic|pencil\s+sketch)/i.test(haystack)) {
    const preset = getPreset('storyboard')
    return {
      styleId: preset.id,
      styleName: preset.name,
      reason: 'Preserves traditional greyscale storyboard framing for early pre-vis.',
    }
  }

  // If the creator explicitly locked a preset on the variant, honor it
  if (explicitPreset) {
    return {
      styleId: explicitPreset.id,
      styleName: explicitPreset.name,
      reason: `Matches your Blueprint's locked ${explicitPreset.name} art style.`,
    }
  }

  // 2. Default to Cinematic Live-Action (photorealistic) for drama, thriller,
  // sci-fi live-action, documentary, memoir, commercial, real estate, etc.
  const photo = getPreset('photorealistic')
  if (/\b(?:documentary|memoir|biography|historical|period|true\s+story)/i.test(haystack)) {
    return {
      styleId: photo.id,
      styleName: photo.name,
      reason: 'Photorealistic cinematography grounds historical, documentary, and memoir chapters.',
    }
  }
  if (/\b(?:thriller|conspiracy|drama|mystery|crime|noir|action|horror|sci[- ]fi)/i.test(haystack)) {
    return {
      styleId: photo.id,
      styleName: photo.name,
      reason: 'Live-action 35mm cinematography delivers maximum tension and emotional realism.',
    }
  }

  return {
    styleId: photo.id,
    styleName: photo.name,
    reason: 'Photorealistic live-action film stills deliver the strongest visual proof.',
  }
}

export function isPhotorealisticBeatStyle(styleId: string | null | undefined): boolean {
  const normalized = (styleId || '').trim().toLowerCase()
  return (
    !normalized ||
    normalized === 'photorealistic' ||
    normalized === 'realistic' ||
    normalized === 'live-action' ||
    normalized === 'cinematic'
  )
}

function buildResolvedFromSpec(
  rawSpec: Partial<ArtStyleSpec>,
  source: ResolvedBeatArtStyle['source']
): ResolvedBeatArtStyle {
  const spec = normalizeArtStyleSpec(rawSpec)
  const serialized = serializeArtStyleValue(spec)
  const preset = spec.presetId && spec.presetId !== 'custom' ? findArtStylePreset(spec.presetId) : undefined
  const styleId = preset?.id || serialized || 'photorealistic'
  const isPhotoreal = spec.medium === 'live-action'
  const promptSuffix =
    spec.stylePrompt?.trim() ||
    preset?.promptSuffix ||
    getArtStylePromptSuffix(styleId)
  const negativeTerms =
    Array.isArray(spec.negativeTerms) && spec.negativeTerms.length > 0
      ? spec.negativeTerms.join(', ')
      : getArtStyleNegativeTerms(styleId)

  return {
    styleId,
    styleName: spec.title || preset?.name || styleId,
    promptSuffix,
    negativeTerms,
    isPhotorealistic: isPhotoreal,
    spec,
    source,
  }
}

function buildResolvedFromValue(
  value: string,
  source: ResolvedBeatArtStyle['source']
): ResolvedBeatArtStyle {
  const trimmed = value.trim()
  const preset = findArtStylePreset(trimmed)
  if (preset) {
    return {
      styleId: preset.id,
      styleName: preset.name,
      promptSuffix: getArtStylePromptSuffix(preset.id),
      negativeTerms: getArtStyleNegativeTerms(preset.id),
      isPhotorealistic: isPhotorealisticBeatStyle(preset.id),
      source,
    }
  }
  const spec = buildArtStyleSpecFromValue(trimmed)
  return buildResolvedFromSpec(spec, source)
}

/**
 * Resolve the effective visual art style for Blueprint beat illustrations.
 *
 * Precedence:
 * 1. Explicit request override (`requestedArtStyleSpec` or non-'auto'/'blueprint' `requestedArtStyle`)
 * 2. Blueprint's explicit art style (`variant.artStyleSpec`, `variant.artStyle`, or `projectMetadata.artStyleSpec`/`artStyle`)
 * 3. Storyline recommendation fallback when no art style is set on the Blueprint
 */
export function resolveEffectiveBeatArtStyle(
  variant: Record<string, unknown> | null | undefined,
  options?: {
    requestedArtStyle?: string | null
    requestedArtStyleSpec?: unknown
    projectMetadata?: Record<string, unknown> | null
  }
): ResolvedBeatArtStyle {
  if (isArtStyleSpecLike(options?.requestedArtStyleSpec)) {
    return buildResolvedFromSpec(options.requestedArtStyleSpec, 'request_override')
  }

  const reqStyleRaw =
    typeof options?.requestedArtStyle === 'string' ? options.requestedArtStyle.trim() : ''
  const reqStyleLower = reqStyleRaw.toLowerCase()
  if (reqStyleRaw && reqStyleLower !== 'auto' && reqStyleLower !== 'blueprint') {
    return buildResolvedFromValue(reqStyleRaw, 'request_override')
  }

  // Respect explicit Blueprint ArtStyleSpec (custom or confirmed preset)
  if (variant && isArtStyleSpecLike(variant.artStyleSpec)) {
    return buildResolvedFromSpec(variant.artStyleSpec, 'blueprint_spec')
  }

  // Respect explicit Blueprint artStyle string (preset ID or custom style description)
  const variantArtStyle =
    variant && typeof variant.artStyle === 'string' ? variant.artStyle.trim() : ''
  if (variantArtStyle) {
    return buildResolvedFromValue(variantArtStyle, 'blueprint_preset')
  }

  // Fallback to project-level metadata art style (e.g. inherited from Series or Vision)
  const meta = options?.projectMetadata
  if (meta && isArtStyleSpecLike(meta.artStyleSpec)) {
    return buildResolvedFromSpec(meta.artStyleSpec, 'blueprint_spec')
  }
  const metaArtStyle = meta && typeof meta.artStyle === 'string' ? meta.artStyle.trim() : ''
  if (metaArtStyle) {
    return buildResolvedFromValue(metaArtStyle, 'blueprint_preset')
  }

  const recommendation = recommendArtStyleForStoryline(variant)
  return buildResolvedFromValue(recommendation.styleId, 'storyline_recommendation')
}
