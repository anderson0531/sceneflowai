/**
 * Captions for Gemini Pro stills. Each plate is the text part immediately
 * before its image: "The next image is the identity of person [1]."
 *
 * The token matches the instruction (`person [1]`, `prop [1]`, `location [1]`).
 * A short physical descriptor may follow the sentence. Shot rules stay in the task.
 */

import { buildIdentityPromptToken } from '@/lib/imagen/promptOptimizer'
import { buildIdentityTraitsClause } from '@/lib/imagen/identityTraitsClause'
import { isPictureProp, PICTURE_PROP_OBJECT_DESCRIPTOR } from '@/lib/imagen/pictureProp'
import { formatConsistentWardrobeDescription } from '@/lib/character/characterReferenceAssembly'
import { formatWardrobeLegendClause } from '@/lib/imagen/structuredStillPrompt'
import { toCharacterPromptAlias } from '@/lib/character/characterPromptAlias'
import { formatNextImageCaption } from '@/lib/vision/referenceImageBinding'
import {
  formatLocationScaleDescriptor,
  hasExplicitLocationScale,
  type LocationCanonicalScale,
} from '@/lib/imagen/locationScaleClause'
import { extractPropScalePhrase, formatPropScaleDescriptor } from '@/lib/imagen/propScaleClause'

export const PAIR_DESCRIPTOR_WORD_CAP = 52
export const CHARACTER_PAIR_DESCRIPTOR_WORD_CAP = 68

export type InterleavedReferencePairRole =
  | 'IDENTITY'
  | 'WARDROBE'
  | 'PROP'
  | 'LOCATION'
  | 'CHARACTER'

export interface InterleavedPairCharacter {
  name: string
  promptToken?: string
  subjectOrdinal?: number
  appearanceDescription?: string | null
  visionDescription?: string | null
  hairStyle?: string
  hairColor?: string
  height?: string | null
  gender?: string | null
  wardrobeDescription?: string | null
  defaultWardrobe?: string | null
  appearance?: string | null
  wardrobe?: string | null
}

export interface InterleavedPairPlate {
  imageUrl: string
  name?: string
  characterName?: string
  refRole?: string
  role?: string
  propName?: string
  locationName?: string
  promptToken?: string
  propDescription?: string
  propDimensions?: string
  locationDescription?: string
  canonicalScale?: Partial<LocationCanonicalScale>
  subjectOrdinal?: number
}

const SCALE_ESSAY_PATTERN =
  /do not enlarge|set-piece scale|handheld \/ real-world|furniture \/ set-piece|not a second wide subject|environment plate/i

const ABBREVIATION_PERIOD_RE =
  /\b(?:INT|EXT)\.\s*\/\s*(?:INT|EXT)\.|(?:\b(?:Dr|Mr|Mrs|Ms|Prof|Sgt|Lt|Capt|Col|Gen|Rev|Hon|St|Jr|Sr|ft|in|cm|mm|No|vs|etc|INT|EXT)\.)|(?<=^|[\s(])[A-Z]\./gi

export function clipPairDescriptor(
  text: string,
  wordCap: number = 18
): string {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return ''
  // Protect honorifics, initials, unit abbreviations, and INT./EXT. headings
  // (e.g. "Dr. Elena Vance", "6 ft.", "INT. VAULT") so they do not prematurely truncate.
  const protectedText = normalized.replace(ABBREVIATION_PERIOD_RE, (m) =>
    m.replace(/\./g, '\u0000')
  )
  const first = (
    protectedText.split(/(?<=[a-zA-Z0-9)"'])\s*[.!?](?:\s+|$)/)[0]?.trim() || ''
  ).replace(/\u0000/g, '.')
  if (!first) return ''
  const words = first.split(/\s+/).filter(Boolean)
  if (words.length <= wordCap) return first
  const sliced = words.slice(0, wordCap)
  while (sliced.length > 6) {
    const lastRaw = sliced[sliced.length - 1]
    const lastClean = lastRaw
      .replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '')
      .toLowerCase()
    const prevRaw = sliced[sliced.length - 2] ?? ''
    if (
      /^(?:a|an|the|and|or|with|without|over|under|beneath|in|on|of|for|to|from|by|at|into)$/i.test(
        lastClean
      ) ||
      (/[,;]$/.test(prevRaw) && !/[.,;!?]$/.test(lastRaw))
    ) {
      sliced.pop()
      continue
    }
    break
  }
  return sliced.join(' ').replace(/[.;,\s]+$/g, '').trim()
}

export function formatInterleavedReferencePair(args: {
  role: InterleavedReferencePairRole
  token: string
  descriptor: string
}): string {
  const role =
    args.role === 'IDENTITY'
      ? 'identity'
      : args.role === 'WARDROBE'
        ? 'wardrobe'
        : args.role === 'CHARACTER'
          ? 'character'
          : args.role === 'PROP'
            ? 'prop'
            : 'location'
  const descriptorCap =
    args.role === 'CHARACTER' ? CHARACTER_PAIR_DESCRIPTOR_WORD_CAP : PAIR_DESCRIPTOR_WORD_CAP
  return formatNextImageCaption({
    role,
    token: args.token,
    descriptor: clipPairDescriptor(args.descriptor, descriptorCap),
  })
}

function libraryKindToken(
  promptToken: string | undefined,
  kind: 'person' | 'prop' | 'location'
): string | undefined {
  const token = promptToken?.replace(/\s+/g, ' ').trim()
  if (!token) return undefined
  return new RegExp(`^${kind} \\[\\d+\\]$`, 'i').test(token) ? token : undefined
}

function personTokenFor(
  characterName: string,
  character: InterleavedPairCharacter | undefined,
  subjectOrdinal: number | undefined,
  assigned: Map<string, string>
): string {
  const existing = assigned.get(characterName)
  if (existing) return existing

  const token =
    libraryKindToken(character?.promptToken, 'person') ||
    (character?.subjectOrdinal != null
      ? buildIdentityPromptToken(character.subjectOrdinal)
      : undefined) ||
    (subjectOrdinal != null ? buildIdentityPromptToken(subjectOrdinal) : undefined) ||
    buildIdentityPromptToken(assigned.size + 1)

  assigned.set(characterName, token)
  return token
}

function findCharacter(
  name: string | undefined,
  characters: InterleavedPairCharacter[]
): InterleavedPairCharacter | undefined {
  const needle = (name || '').trim()
  if (!needle) return undefined
  const lower = needle.toLowerCase()
  return characters.find((character) => {
    const full = character.name.trim()
    if (!full) return false
    if (full === needle || lower.includes(full.toLowerCase())) return true
    return lower.includes(toCharacterPromptAlias(full).toLowerCase())
  })
}

function normalizeCaptionSubSentences(text: string): string {
  const protectedText = text.replace(ABBREVIATION_PERIOD_RE, (m) =>
    m.replace(/\./g, '\u0000')
  )
  return protectedText
    .replace(/(?<=[a-zA-Z0-9)"'])\.\s+/g, '; ')
    .replace(/\u0000/g, '.')
    .replace(/[.;,\s]+$/g, '')
    .trim()
}

function identityDescriptor(
  characterName: string,
  character: InterleavedPairCharacter | undefined
): string {
  const traits = buildIdentityTraitsClause({
    appearanceDescription: character?.appearanceDescription || character?.appearance,
    visionDescription: character?.visionDescription,
    hairStyle: character?.hairStyle,
    hairColor: character?.hairColor,
    height: character?.height,
    gender: character?.gender,
  })
  const base = traits
    ? `Facial reference for ${characterName}: ${traits}`
    : `Facial reference for ${characterName}`
  return `${base}; clone exact 1:1 craniofacial bone structure and likeness from this photo`
}

function characterCompositeDescriptor(
  characterName: string,
  character: InterleavedPairCharacter | undefined
): string {
  const traits = buildIdentityTraitsClause({
    appearanceDescription: character?.appearanceDescription || character?.appearance,
    visionDescription: character?.visionDescription,
    hairStyle: character?.hairStyle,
    hairColor: character?.hairColor,
    height: character?.height,
    gender: character?.gender,
    wordCap: 10,
  })
  const rawOutfit = formatConsistentWardrobeDescription(
    {
      description:
        character?.wardrobeDescription || character?.defaultWardrobe || character?.wardrobe,
    },
    undefined,
    { wordCap: 24 }
  )
  const outfit = rawOutfit ? normalizeCaptionSubSentences(rawOutfit) : undefined
  const detailParts = [traits, outfit].filter(Boolean)
  const detail = detailParts.length > 0 ? `: ${detailParts.join('; ')}` : ''
  return `Use primary face close-up for exact 1:1 facial identity and inset full-body figure for wardrobe of ${characterName}${detail}`
}

function wardrobeDescriptor(character: InterleavedPairCharacter | undefined): string {
  const clause = formatWardrobeLegendClause(
    character?.wardrobeDescription || character?.defaultWardrobe || character?.wardrobe
  )
  const normalized = clause ? normalizeCaptionSubSentences(clause) : ''
  return normalized ? `Outfit reference: ${normalized}` : 'Outfit reference: full-body wardrobe'
}

function objectDescriptor(
  propName: string,
  description?: string | null,
  dimensions?: string | null
): string {
  if (isPictureProp(propName, description)) return PICTURE_PROP_OBJECT_DESCRIPTOR
  const cleanDescription =
    description && !SCALE_ESSAY_PATTERN.test(description) ? description : null
  const usable = cleanDescription ? clipPairDescriptor(cleanDescription, 14) : ''
  const hasExplicitScale = Boolean(
    dimensions?.trim() || extractPropScalePhrase(cleanDescription, propName, dimensions)
  )
  const scale = hasExplicitScale
    ? formatPropScaleDescriptor(cleanDescription, propName, dimensions)
    : ''
  const base = usable ? `Object reference: ${usable}` : `Object reference: ${propName}`
  if (scale && !base.toLowerCase().includes(scale.toLowerCase())) {
    return `${base} (${scale})`
  }
  return base
}

function environmentDescriptor(
  locationName: string,
  description?: string | null,
  canonicalScale?: Partial<LocationCanonicalScale> | null,
  options?: { hasCharacters?: boolean }
): string {
  const cleanDescription =
    description && !SCALE_ESSAY_PATTERN.test(description) ? description : null
  const usable = cleanDescription ? clipPairDescriptor(cleanDescription, 12) : ''
  const explicitScale = hasExplicitLocationScale(
    cleanDescription,
    locationName,
    canonicalScale
  )
  const scale = explicitScale
    ? formatLocationScaleDescriptor(cleanDescription, locationName, canonicalScale, options)
    : ''
  const base = usable
    ? `Environment reference: ${usable}`
    : `Environment reference: ${locationName}`
  if (scale && !base.toLowerCase().includes(scale.toLowerCase())) {
    return `${base} (${scale})`
  }
  return base
}

function plateRole(plate: InterleavedPairPlate): InterleavedReferencePairRole | null {
  if (plate.refRole === 'identity') return 'IDENTITY'
  if (plate.refRole === 'wardrobe') return 'WARDROBE'
  if (plate.refRole === 'wardrobe-diptych') return 'CHARACTER'
  if (plate.propName) return 'PROP'
  if (plate.locationName || plate.role === 'location') return 'LOCATION'
  return inferInterleavedPairRoleFromLabel(plate.name || '')
}

export function inferInterleavedPairRoleFromLabel(
  name: string
): InterleavedReferencePairRole | null {
  const lower = name.toLowerCase()
  if (/\bcharacter reference\b/.test(lower)) return 'CHARACTER'
  if (/\bwardrobe\b/.test(lower) && !/\bidentity\b/.test(lower)) return 'WARDROBE'
  if (/\bidentity\b/.test(lower)) return 'IDENTITY'
  if (/\bprop\b/.test(lower)) return 'PROP'
  if (/\blocation\b/.test(lower)) return 'LOCATION'
  return null
}

/**
 * Caption attached plates in send order. Tokens are role-stable and 1-based
 * among sent people/props/locations — identity and wardrobe of one subject
 * share `person [1]`; the first prop is `prop [1]` even when it is image 3.
 */
export function buildInterleavedReferencePairCaptions(
  plates: InterleavedPairPlate[],
  characterReferences: InterleavedPairCharacter[] = []
): Array<{ imageUrl: string; name: string }> {
  const personTokens = new Map<string, string>()
  let nextProp = 0
  let nextLocation = 0
  const hasPersonPlates =
    characterReferences.length > 0 ||
    plates.some((plate) => {
      const r = plateRole(plate)
      return r === 'IDENTITY' || r === 'WARDROBE' || r === 'CHARACTER'
    })

  return plates.map((plate) => {
    const role = plateRole(plate)
    if (!role) {
      return { imageUrl: plate.imageUrl, name: plate.name || '' }
    }

    if (role === 'IDENTITY' || role === 'WARDROBE' || role === 'CHARACTER') {
      const characterName = plate.characterName || findCharacter(plate.name, characterReferences)?.name
      if (!characterName) {
        return { imageUrl: plate.imageUrl, name: plate.name || '' }
      }
      const character = findCharacter(characterName, characterReferences)
      const token = personTokenFor(
        characterName,
        character,
        plate.subjectOrdinal,
        personTokens
      )
      const descriptor =
        role === 'WARDROBE'
          ? wardrobeDescriptor(character)
          : role === 'CHARACTER'
            ? characterCompositeDescriptor(characterName, character)
            : identityDescriptor(characterName, character)
      return {
        imageUrl: plate.imageUrl,
        name: formatInterleavedReferencePair({ role, token, descriptor }),
      }
    }

    if (role === 'PROP') {
      nextProp += 1
      const propName = plate.propName || plate.name || 'Prop'
      const token =
        libraryKindToken(plate.promptToken, 'prop') || `prop [${nextProp}]`
      return {
        imageUrl: plate.imageUrl,
        name: formatInterleavedReferencePair({
          role,
          token,
          descriptor: objectDescriptor(propName, plate.propDescription, plate.propDimensions),
        }),
      }
    }

    nextLocation += 1
    const locationName = plate.locationName || plate.name || 'Location'
    const token =
      libraryKindToken(plate.promptToken, 'location') || `location [${nextLocation}]`
    return {
      imageUrl: plate.imageUrl,
      name: formatInterleavedReferencePair({
        role,
        token,
        descriptor: environmentDescriptor(
          locationName,
          plate.locationDescription,
          plate.canonicalScale,
          { hasCharacters: hasPersonPlates }
        ),
      }),
    }
  })
}

/**
 * Recaption a loosely labeled segment-frame list (Char_ aliases, `Prop:`)
 * into interleaved pair tags without changing send order.
 */
export function applyInterleavedPairCaptionsToNamedImages(
  images: Array<{ imageUrl: string; name: string }>,
  lookup?: {
    characters?: InterleavedPairCharacter[]
    objects?: Array<{ name: string; description?: string; dimensions?: string }>
    locations?: Array<{
      name: string
      description?: string
      canonicalScale?: Partial<LocationCanonicalScale>
    }>
  }
): Array<{ imageUrl: string; name: string }> {
  const characters = lookup?.characters ?? []
  const objects = lookup?.objects ?? []
  const locations = lookup?.locations ?? []

  const plates: InterleavedPairPlate[] = images.map((image) => {
    const role = inferInterleavedPairRoleFromLabel(image.name)
    const character = findCharacter(image.name, characters)
    const object = objects.find((item) =>
      image.name.toLowerCase().includes(item.name.toLowerCase())
    )
    const location = locations.find((item) =>
      image.name.toLowerCase().includes(item.name.toLowerCase())
    )
    return {
      imageUrl: image.imageUrl,
      name: image.name,
      characterName: character?.name,
      refRole:
        role === 'IDENTITY'
          ? 'identity'
          : role === 'WARDROBE'
            ? 'wardrobe'
            : role === 'CHARACTER'
              ? 'wardrobe-diptych'
              : undefined,
      propName: role === 'PROP' ? object?.name || image.name.replace(/^prop:\s*/i, '').trim() : undefined,
      propDescription: object?.description,
      propDimensions: object?.dimensions,
      locationName: role === 'LOCATION' ? location?.name || undefined : undefined,
      locationDescription: location?.description,
      canonicalScale: location?.canonicalScale,
      role: role === 'LOCATION' ? 'location' : undefined,
    }
  })

  return buildInterleavedReferencePairCaptions(plates, characters).map((caption, index) => ({
    imageUrl: caption.imageUrl,
    name: caption.name || images[index]?.name || '',
  }))
}
