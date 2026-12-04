import {
  findArtStylePreset,
  type ArtStyleMedium,
} from '@/lib/artStyle/globalArtStyle'
import {
  resolveVariantArtStyleSpec,
  resolveVariantAspectRatio,
} from '@/lib/treatment/blueprintFoundation'
import {
  parseScriptCraftNotes,
  parseScriptCraftPriorities,
  type ScriptCraftPriority,
} from '@/lib/script/scriptCraftPrompt'

const MEDIUM_LABELS: Record<ArtStyleMedium, string> = {
  'live-action': 'Cinematic Live-Action',
  '3d-animation': '3D Animation / CGI',
  '2d-animation': '2D Animation',
  painterly: 'Painterly Illustration',
  'graphic-illustration': 'Graphic Illustration',
  'mixed-media': 'Mixed Media',
}

export type BlueprintToneSummary = {
  artStyleLabel: string
  aspectRatio: string
  toneSummary: string
  visualStyleDescription: string
  paletteAndLighting: string
  themes: string[]
  moodReferences: string[]
  scriptCraftPriorities: ScriptCraftPriority[]
  scriptCraftNotes: string
}

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function looksTruncatedTitle(text: string): boolean {
  return text.endsWith('…') || text.endsWith('...')
}

function normalizeForCompare(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function isRedundantWith(candidate: string, existingParts: string[]): boolean {
  const norm = normalizeForCompare(candidate)
  if (!norm) return true
  return existingParts.some((part) => {
    const pNorm = normalizeForCompare(part)
    return pNorm === norm || pNorm.includes(norm)
  })
}

function toStringList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => (typeof item === 'string' ? item.trim() : String(item ?? '').trim()))
      .filter(Boolean)
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  }
  return []
}

/**
 * Resolves all Tone & Style Blueprint fields into a clean, complete,
 * untruncated presentation model for both Studio (TreatmentCard) and
 * Shared Blueprint links (BlueprintReviewSection).
 */
export function resolveBlueprintToneSummary(
  variant: Record<string, unknown> | null | undefined,
  localized?: {
    tone?: string
    toneDescription?: string
    visualStyle?: string
    style?: string
    themes?: string[]
    moodReferences?: string[]
    scriptCraftNotes?: string
  }
): BlueprintToneSummary {
  const v = variant || {}
  const spec = resolveVariantArtStyleSpec(v)
  const preset = spec.presetId && spec.presetId !== 'custom'
    ? findArtStylePreset(spec.presetId)
    : findArtStylePreset(spec.title)

  // Never render an auto-truncated "...…" string as the Art Style label.
  const artStyleLabel =
    preset?.name ||
    (spec.title && !looksTruncatedTitle(spec.title) ? spec.title : '') ||
    MEDIUM_LABELS[spec.medium] ||
    'Cinematic Live-Action'

  const aspectRatio = resolveVariantAspectRatio(v)

  // Tone & Atmosphere: combine tone + tone_description without repeating identical/substring text.
  const rawTone = clean(localized?.tone ?? v.tone)
  const rawToneDesc = clean(localized?.toneDescription ?? v.tone_description)
  const toneParts: string[] = []
  if (rawToneDesc) toneParts.push(rawToneDesc)
  if (rawTone && !isRedundantWith(rawTone, toneParts)) {
    // If rawTone is a short tag/phrase (e.g. "Noir Thriller") and rawToneDesc is prose, lead with the tag.
    if (toneParts.length > 0 && rawTone.length < rawToneDesc.length) {
      toneParts.unshift(rawTone)
    } else {
      toneParts.push(rawTone)
    }
  }
  const toneSummary = toneParts.join('\n\n')

  // Visual Style & Cinematography: preserve the full untruncated visual prose.
  const rawVisualStyle = clean(localized?.visualStyle ?? v.visual_style)
  const rawStyle = clean(localized?.style ?? v.style)
  const rawArtStyleField = clean(v.artStyle)
  const specPrompt = clean(spec.stylePrompt)
  const isDefaultPresetPrompt = Boolean(preset && specPrompt === preset.promptSuffix)

  const visualParts: string[] = []
  const labelNorm = normalizeForCompare(artStyleLabel)

  for (const candidate of [
    rawVisualStyle,
    !isDefaultPresetPrompt ? specPrompt : '',
    rawStyle,
    // If artStyle itself holds a rich custom prose description (not a preset id/name), include it in full.
    rawArtStyleField && !findArtStylePreset(rawArtStyleField) && rawArtStyleField.length > 24
      ? rawArtStyleField
      : '',
  ]) {
    if (!candidate) continue
    if (normalizeForCompare(candidate) === labelNorm) continue
    if (!isRedundantWith(candidate, visualParts)) {
      visualParts.push(candidate)
    }
  }

  // If no custom prose exists beyond a preset, surface the preset's descriptive look so the card is informative.
  if (visualParts.length === 0 && preset?.description) {
    visualParts.push(preset.description)
  }

  const paletteAndLighting = clean(spec.paletteAndLighting)
  const themes = localized?.themes ?? toStringList(v.themes)
  const moodReferences = localized?.moodReferences ?? toStringList(v.mood_references)
  const scriptCraftPriorities = parseScriptCraftPriorities(v.scriptCraft)
  const scriptCraftNotes = parseScriptCraftNotes(
    localized?.scriptCraftNotes ?? v.scriptCraftNotes
  )

  return {
    artStyleLabel,
    aspectRatio,
    toneSummary,
    visualStyleDescription: visualParts.join('\n\n'),
    paletteAndLighting,
    themes,
    moodReferences,
    scriptCraftPriorities,
    scriptCraftNotes,
  }
}
