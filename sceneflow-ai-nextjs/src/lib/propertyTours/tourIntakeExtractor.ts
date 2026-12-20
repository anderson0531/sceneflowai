/**
 * Automated True-Space 360° Property Tour Intake — MLS Copy Extraction & Blueprint Builder
 *
 * Mirrors SceneFlow's Blueprint Intake philosophy:
 * - Zero-friction paste of any MLS / Zillow / Redfin listing text (or quick sample preset)
 * - Fast deterministic parser (`parseMlsListingDeterministic`) that ALWAYS succeeds offline
 * - Optional Gemini structured extraction (`extractMlsListingWithGemini`) that enriches room
 *   descriptions, architectural deep-dive spotlights, and localized EN/ES/JA/TH narration scripts
 * - Auto-selects the right-sized pricing scope from $150K 4-room condos up to $10M luxury estates
 * - Converts extracted rooms into full `PropertyRoom[]` blueprints with eye-level 360° keyframes
 *   and adjacent doorway portal links ready for batch 4-photo upload and 1-click 360° synthesis.
 */

import { generateText } from '@/lib/vertexai/gemini'
import {
  DEFAULT_360_FOV_DEG,
  DEFAULT_360_PITCH_DEG,
} from './camera360Math'
import {
  TOUR_PRICING_PRESETS,
  buildInitialRoomsForCount,
  normalizeTourPricingConfig,
  type TourPricingConfig,
  type TourPricingPresetId,
} from './tourPricingCalculator'
import {
  createDefaultRoom,
  type PropertyComplianceMode,
  type PropertyLanguageCode,
  type PropertyRoom,
  type PropertyRoom360Hotspot,
  type PropertyRoomHighlight,
  type PropertyRoomType,
  type PropertySpecs,
  type PropertyStyleId,
} from './types'

export interface IntakeExtractedRoom {
  id: string
  name: string
  roomType: PropertyRoomType
  description: string
  narrationEn: string
  narrationByLanguage?: Partial<Record<PropertyLanguageCode, string>>
  highlights: Array<{
    title: string
    summary: string
    category: PropertyRoomHighlight['category']
  }>
}

export interface ExtractedPropertyTourIntake {
  title: string
  propertyAddress: string
  propertySpecs: PropertySpecs
  listingSummary: string
  complianceMode: PropertyComplianceMode
  recommendedPresetId: TourPricingPresetId
  recommendedStyles: PropertyStyleId[]
  rooms: IntakeExtractedRoom[]
  deepDiveHighlights: Array<{
    id: string
    roomIndex: number
    title: string
    summary: string
    category: PropertyRoomHighlight['category']
    enabled: boolean
  }>
}

export const SAMPLE_MLS_LISTINGS: ReadonlyArray<{
  id: string
  label: string
  badge: string
  text: string
}> = [
  {
    id: 'condo-185k',
    label: '$185K 2BR Condo',
    badge: '4 Rooms · ~$5 Compute',
    text: `Bright & Move-In Ready 2-Bedroom Urban Condo — 412 Maple Grove Ave #304, Columbus, OH 43215
Listed at $185,000 | 2 Beds | 2 Baths | 1,040 Sq Ft | Built 2006 | Condominium

Welcome home to a sun-filled third-floor corner condo steps from cafés, parks, and downtown transit. Open-concept Living Room features engineered oak floors, tall south-facing windows, and a cozy dining alcove. Updated Kitchen boasts quartz countertops, stainless steel appliances, and breakfast bar seating. Spacious Primary Bedroom Suite includes a walk-in closet and tiled en-suite bath. Step outside onto the Private Covered Balcony overlooking mature courtyard trees. Low HOA includes covered parking and fitness studio.`,
  },
  {
    id: 'family-725k',
    label: '$725K Family Home',
    badge: '6 Rooms · Bilingual',
    text: `Updated Craftsman Family Home with Sunlit Backyard — 1842 Cedar Ridge Ln, Austin, TX 78704
Listed at $725,000 | 4 Beds | 3 Baths | 2,480 Sq Ft | Built 2018 | Single Family Residence

Thoughtfully remodeled two-story residence on a quiet tree-lined street. Inviting Exterior & Covered Front Porch lead into a bright Open Living & Hearth Room with wide-plank white oak flooring and recessed lighting. Chef's Kitchen offers a waterfall quartz center island, 36-inch gas range, and walk-in pantry. Tranquil Primary Bedroom Suite overlooks the backyard live oaks with a double-vanity spa bath. Includes a dedicated Home Office / Guest Suite and a fenced Backyard Patio with pergola and outdoor dining space. Recent 2024 solar roof + EV charger in garage.`,
  },
  {
    id: 'estate-4500k',
    label: '$4.5M Coastal Estate',
    badge: '8+ Rooms · Luxury',
    text: `Modern Architectural Foothill & Oceanview Estate — 2840 Willow Creek Terrace, Santa Barbara, CA 93105
Listed at $4,500,000 | 5 Beds | 5.5 Baths | 4,680 Sq Ft | Built 2022 | Luxury Estate

Private gated residence blending indoor-outdoor California architecture with panoramic mountain and ocean glimpses. Dramatic Entry Foyer opens to a vaulted Great Room with pale European oak beams, painted brick hearth, and tri-panel matte-black glass sliders. Showpiece Chef's Kitchen features rift-cut white oak millwork, honed quartzite waterfall island, commercial range, and sunlit breakfast nook. Vaulted Primary Bedroom Suite offers private French doors to the garden and a limestone Primary Spa Bath. Additional Executive Home Office, Guest Suite, Formal Dining Gallery, and Covered Cedar Loggia & Limestone Courtyard with built-in outdoor kitchen and mature live oaks.`,
  },
] as const

const ROOM_MATCH_CATALOG: ReadonlyArray<{
  roomType: PropertyRoomType
  defaultName: string
  pattern: RegExp
  fallbackDesc: string
}> = [
  {
    roomType: 'living',
    defaultName: 'Living / Great Room',
    pattern: /\b(great room|living room|living area|family room|hearth room|main living)\b/i,
    fallbackDesc: 'Primary living area with natural daylight, flooring continuity, and sightlines.',
  },
  {
    roomType: 'kitchen',
    defaultName: 'Kitchen & Dining',
    pattern: /\b(chef'?s? kitchen|updated kitchen|kitchen|breakfast nook|dining alcove|island)\b/i,
    fallbackDesc: 'Kitchen layout showcasing cabinetry, countertops, appliances, and dining connection.',
  },
  {
    roomType: 'primary_suite',
    defaultName: 'Primary Bedroom Suite',
    pattern: /\b(primary (?:bedroom|suite)|master (?:bedroom|suite)|owner'?s? suite)\b/i,
    fallbackDesc: 'Primary bedroom suite highlighting room dimensions, natural light, and en-suite access.',
  },
  {
    roomType: 'backyard_pool',
    defaultName: 'Balcony / Patio / Outdoor',
    pattern: /\b(balcony|patio|courtyard|loggia|backyard|terrace|deck|pool|outdoor living)\b/i,
    fallbackDesc: 'Private outdoor living area, balcony, or garden courtyard.',
  },
  {
    roomType: 'exterior',
    defaultName: 'Exterior & Curb Appeal',
    pattern: /\b(exterior|curb appeal|front porch|facade|gated residence|front elevation)\b/i,
    fallbackDesc: 'Arrival elevation, entry approach, and architectural exterior.',
  },
  {
    roomType: 'office',
    defaultName: 'Home Office / Flex Room',
    pattern: /\b(home office|executive.*office|study|den|flex room|bonus room)\b/i,
    fallbackDesc: 'Dedicated work-from-home office or flexible bonus space.',
  },
  {
    roomType: 'bathroom',
    defaultName: 'Primary Spa Bath',
    pattern: /\b(spa bath|primary bath|en-?suite bath|double-vanity|soaking tub)\b/i,
    fallbackDesc: 'Primary bathroom finishes, vanity millwork, and natural light.',
  },
  {
    roomType: 'bedroom',
    defaultName: 'Guest Bedroom Suite',
    pattern: /\b(guest suite|guest bedroom|secondary bedroom|second bedroom)\b/i,
    fallbackDesc: 'Secondary bedroom suite with generous natural light and storage.',
  },
  {
    roomType: 'dining',
    defaultName: 'Formal Dining Room',
    pattern: /\b(formal dining|dining gallery|dining room)\b/i,
    fallbackDesc: 'Dedicated dining space for entertaining and family gatherings.',
  },
  {
    roomType: 'foyer',
    defaultName: 'Entry Foyer & Gallery',
    pattern: /\b(entry foyer|foyer|grand entry)\b/i,
    fallbackDesc: 'Arrival foyer framing interior sightlines.',
  },
]

const HIGHLIGHT_PATTERNS: ReadonlyArray<{
  pattern: RegExp
  title: string
  category: PropertyRoomHighlight['category']
  roomTypeHint: PropertyRoomType
}> = [
  {
    pattern: /\b(quartz(?:ite)?|marble|granite)\s+(?:waterfall\s+)?(?:countertops?|island)\b/i,
    title: 'Stone Countertops & Center Island',
    category: 'appliance',
    roomTypeHint: 'kitchen',
  },
  {
    pattern: /\b(stainless steel|commercial|36-?inch|pro(?:fessional)?)\s+(?:appliances?|range|gas range)\b/i,
    title: 'Chef-Grade Kitchen Appliances',
    category: 'appliance',
    roomTypeHint: 'kitchen',
  },
  {
    pattern: /\b(white oak|engineered oak|hardwood|wide-?plank)\s+(?:floors?|flooring|beams?)\b/i,
    title: 'Architectural Oak Flooring & Millwork',
    category: 'architecture',
    roomTypeHint: 'living',
  },
  {
    pattern: /\b(vaulted|cathedral|exposed|oak)\s+(?:ceiling|beams?|ridge)\b/i,
    title: 'Vaulted Ceiling & Structural Beams',
    category: 'architecture',
    roomTypeHint: 'living',
  },
  {
    pattern: /\b(solar|ev charger|tankless|new roof|hvac|smart home)\b/i,
    title: 'Modern Energy & Smart Home Upgrades',
    category: 'upgrade',
    roomTypeHint: 'exterior',
  },
  {
    pattern: /\b(walk-?in closet|double-?vanity|limestone.*bath|spa bath)\b/i,
    title: 'Primary Suite Storage & Spa Bath',
    category: 'feature',
    roomTypeHint: 'primary_suite',
  },
  {
    pattern: /\b(built-?in.*(?:grill|kitchen)|pergola|outdoor dining|fire ?pit|pool)\b/i,
    title: 'Indoor-Outdoor Entertaining & Patio',
    category: 'feature',
    roomTypeHint: 'backyard_pool',
  },
  {
    pattern: /\b(caf[eé]s?|parks?|transit|walkable|hoa|fitness studio|oceanview|mountain)\b/i,
    title: 'Location, Views & Neighborhood Amenities',
    category: 'neighborhood',
    roomTypeHint: 'backyard_pool',
  },
]

function parsePriceUsd(raw: string): number | undefined {
  // Handle "$4.5M", "$2.45M", "$185,000", "$725K"
  const millionsMatch = raw.match(/\$\s*(\d+(?:\.\d+)?)\s*[mM]\b/)
  if (millionsMatch) {
    const val = Math.round(parseFloat(millionsMatch[1]) * 1_000_000)
    if (Number.isFinite(val) && val > 10_000) return val
  }
  const thousandsMatch = raw.match(/\$\s*(\d+(?:\.\d+)?)\s*[kK]\b/)
  if (thousandsMatch) {
    const val = Math.round(parseFloat(thousandsMatch[1]) * 1_000)
    if (Number.isFinite(val) && val > 10_000) return val
  }
  const exactMatch = raw.match(/\$\s*(\d{1,3}(?:,\d{3})+|\d{5,8})/)
  if (exactMatch) {
    const val = parseInt(exactMatch[1].replace(/,/g, ''), 10)
    if (Number.isFinite(val) && val > 10_000) return val
  }
  return undefined
}

function extractSentenceAround(text: string, pattern: RegExp): string | null {
  const sentences = text
    .replace(/\r?\n+/g, '. ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const hit = sentences.find((s) => pattern.test(s))
  return hit ? hit.slice(0, 220) : null
}

function inferRecommendedPreset(
  priceUsd: number | undefined,
  roomCount: number,
  propertyType?: string
): TourPricingPresetId {
  const isCondo = /condo|townhome|apartment|loft/i.test(propertyType || '')
  if ((priceUsd != null && priceUsd <= 375_000) || (isCondo && roomCount <= 5)) {
    return 'condo_starter'
  }
  if (priceUsd != null && priceUsd >= 3_500_000) {
    return 'luxury_estate'
  }
  if (priceUsd != null && priceUsd >= 1_500_000) {
    return 'architectural_residence'
  }
  if (roomCount <= 4) return 'condo_starter'
  if (roomCount >= 9) return 'luxury_estate'
  return 'family_home'
}

/**
 * Instant, deterministic MLS listing parser that works cleanly with zero network dependencies.
 * Always produces a valid, well-structured room list, specs, deep-dives, and EN narration scripts.
 */
export function parseMlsListingDeterministic(rawText: string): ExtractedPropertyTourIntake {
  const cleaned = (rawText || '').trim()
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const firstLine = lines[0] || 'True-Space 360° Property Showcase'
  const priceUsd = parsePriceUsd(cleaned)
  const bedsMatch = cleaned.match(/\b(\d{1,2})\s*(?:beds?|bedrooms?|br\b|bd\b)/i)
  const bathsMatch = cleaned.match(/\b(\d{1,2}(?:\.\d)?)\s*(?:baths?|bathrooms?|ba\b)/i)
  const sqftMatch = cleaned.match(/\b(\d{1,3}(?:,\d{3})+|\d{3,5})\s*(?:sq\.?\s*ft\.?|sqft|sf\b)/i)
  const yearMatch = cleaned.match(/\b(?:built|year built)[:\s]*((?:19|20)\d{2})\b/i)

  const propertyType = /\bcondominium\b|\bcondo\b/i.test(cleaned)
    ? 'Condominium'
    : /\btownhome\b|\btownhouse\b/i.test(cleaned)
      ? 'Townhome'
      : /\bestate\b|\bvilla\b|\bpenthouse\b/i.test(cleaned)
        ? 'Luxury Estate'
        : 'Single Family Residence'

  // Try extracting US-style street address (e.g., "412 Maple Grove Ave #304, Columbus, OH 43215")
  const addressMatch = cleaned.match(
    /\b(\d{1,6}\s+[A-Za-z0-9.\s]+?(?:Ave|St|Street|Rd|Road|Dr|Drive|Ln|Lane|Blvd|Way|Ct|Court|Terrace|Ter|Pl|Place|Cir|Circle|Pkwy|Hwy)(?:\s*#?\s*[A-Za-z0-9-]+)?(?:,\s*[A-Za-z\s]+,\s*[A-Z]{2}(?:\s+\d{5})?)?)\b/
  )
  const propertyAddress = addressMatch ? addressMatch[1].trim() : ''

  // Derive concise title from first line (stripping address after em-dash if present)
  let title = firstLine.replace(/\s*[—–|-]\s*\d+.*$/, '').trim()
  if (title.length < 6) {
    title = propertyAddress || `${bedsMatch ? `${bedsMatch[1]}-Bed ` : ''}${propertyType} 360° Tour`
  }
  title = title.slice(0, 110)

  const propertySpecs: PropertySpecs = {
    priceUsd,
    beds: bedsMatch ? parseInt(bedsMatch[1], 10) : undefined,
    baths: bathsMatch ? parseFloat(bathsMatch[1]) : undefined,
    sqft: sqftMatch ? parseInt(sqftMatch[1].replace(/,/g, ''), 10) : undefined,
    yearBuilt: yearMatch ? parseInt(yearMatch[1], 10) : undefined,
    propertyType,
    complianceMode: 'mls_strict',
  }

  // Match rooms mentioned in listing copy
  const detectedRooms: IntakeExtractedRoom[] = []
  for (const spec of ROOM_MATCH_CATALOG) {
    if (spec.pattern.test(cleaned)) {
      const sentence = extractSentenceAround(cleaned, spec.pattern) || spec.fallbackDesc
      // Refine Balcony vs Courtyard vs Patio label based on actual copy
      let roomName = spec.defaultName
      if (spec.roomType === 'backyard_pool') {
        if (/\bbalcony\b/i.test(cleaned)) roomName = 'Private Balcony'
        else if (/\bloggia|courtyard\b/i.test(cleaned)) roomName = 'Courtyard & Covered Loggia'
        else if (/\bpool\b/i.test(cleaned)) roomName = 'Pool Terrace & Backyard'
        else roomName = 'Backyard Patio & Outdoor'
      }
      detectedRooms.push({
        id: `intake-room-${detectedRooms.length + 1}`,
        name: roomName,
        roomType: spec.roomType,
        description: sentence,
        narrationEn: `Welcome to the ${roomName}. ${sentence} Drag to explore the full eye-level 360-degree view or preview Virtual Declutter and Staging while keeping the real room geometry locked.`,
        highlights: [],
      })
    }
  }

  // Guarantee at least the 4 core rooms (Living, Kitchen, Primary Suite, Outdoor/Balcony)
  if (detectedRooms.length < 4) {
    const fallbackRooms = buildInitialRoomsForCount(4, 'intake-room')
    for (const fb of fallbackRooms) {
      if (detectedRooms.length >= 4) break
      if (!detectedRooms.some((r) => r.roomType === fb.roomType)) {
        detectedRooms.push({
          id: `intake-room-${detectedRooms.length + 1}`,
          name: fb.name,
          roomType: fb.roomType,
          description: fb.description || 'Eye-level 360° room reconstruction from 4 clockwise photos.',
          narrationEn: `Step inside the ${fb.name}. Orbit 360 degrees at natural eye level and compare the verified As-Is room directly against Virtual Declutter and Designer Staging.`,
          highlights: [],
        })
      }
    }
  }

  const finalRooms = detectedRooms.slice(0, 12)
  const recommendedPresetId = inferRecommendedPreset(priceUsd, finalRooms.length, propertyType)

  // Extract architectural / upgrade Feature Deep-Dives
  const deepDiveHighlights: ExtractedPropertyTourIntake['deepDiveHighlights'] = []
  for (const hp of HIGHLIGHT_PATTERNS) {
    if (hp.pattern.test(cleaned)) {
      const sentence = extractSentenceAround(cleaned, hp.pattern) || hp.title
      const targetIdx = Math.max(
        0,
        finalRooms.findIndex((r) => r.roomType === hp.roomTypeHint)
      )
      deepDiveHighlights.push({
        id: `dd-${deepDiveHighlights.length + 1}`,
        roomIndex: targetIdx,
        title: hp.title,
        summary: sentence,
        category: hp.category,
        // For starter condos, leave deep-dives optional/unchecked by default to keep ~$5 entry cost
        enabled: recommendedPresetId !== 'condo_starter' || deepDiveHighlights.length < 2,
      })
    }
  }

  const recommendedStyles: PropertyStyleId[] =
    recommendedPresetId === 'condo_starter'
      ? ['vacant_declutter', 'modern_coastal']
      : recommendedPresetId === 'family_home'
        ? ['vacant_declutter', 'warm_transitional']
        : ['vacant_declutter', 'modern_coastal', 'japandi_zen']

  const listingSummary =
    lines.slice(1).join(' ').slice(0, 280) || `${title} — True-Space 360° Interactive Tour`

  return {
    title,
    propertyAddress,
    propertySpecs,
    listingSummary,
    complianceMode: 'mls_strict',
    recommendedPresetId,
    recommendedStyles,
    rooms: finalRooms,
    deepDiveHighlights,
  }
}

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim()
  const fence = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  return fence ? fence[1].trim() : trimmed
}

const VALID_ROOM_TYPES = new Set<PropertyRoomType>([
  'exterior',
  'foyer',
  'living',
  'kitchen',
  'dining',
  'primary_suite',
  'bedroom',
  'bathroom',
  'backyard_pool',
  'office',
  'amenity',
  'neighborhood',
  'schools',
  'other',
])

const VALID_HIGHLIGHT_CATEGORIES = new Set<PropertyRoomHighlight['category']>([
  'architecture',
  'appliance',
  'view',
  'upgrade',
  'feature',
  'neighborhood',
])

/**
 * Gemini-powered MLS listing extraction with automatic deterministic fallback.
 * Extracts listing metadata, rooms, feature deep-dives, and natural EN narration scripts.
 */
export async function extractMlsListingWithGemini(
  rawText: string,
  options?: { languages?: PropertyLanguageCode[]; preferAi?: boolean }
): Promise<{
  extracted: ExtractedPropertyTourIntake
  recommendedScope: TourPricingConfig
  usedAi: boolean
}> {
  const fallback = parseMlsListingDeterministic(rawText)
  const requestedLangs: PropertyLanguageCode[] =
    options?.languages && options.languages.length > 0 ? options.languages : ['en']

  const buildScopeFromExtracted = (ext: ExtractedPropertyTourIntake): TourPricingConfig => {
    const preset =
      TOUR_PRICING_PRESETS.find((p) => p.id === ext.recommendedPresetId) ??
      TOUR_PRICING_PRESETS[0]
    const enabledDeepDives = ext.deepDiveHighlights.filter((d) => d.enabled).length
    return normalizeTourPricingConfig({
      ...preset.config,
      roomCount: ext.rooms.length,
      decorLayersPerRoom: Math.max(1, Math.min(4, ext.recommendedStyles.length)),
      deepDiveCount: enabledDeepDives,
      languageCount: Math.max(requestedLangs.length, preset.config.languageCount),
    })
  }

  if (options?.preferAi === false || rawText.trim().length < 24) {
    return {
      extracted: fallback,
      recommendedScope: buildScopeFromExtracted(fallback),
      usedAi: false,
    }
  }

  const prompt = [
    'You are a Real Estate Architectural Tour Producer for SceneFlow True-Space 360°.',
    'Extract a structured 360° room blueprint from the MLS listing text below.',
    'STRICT MLS / CALIFORNIA AB 723 COMPLIANCE: Only describe real architectural attributes stated in the listing. Never invent rooms, pools, or ocean views not in the text.',
    'Return ONLY valid JSON matching this exact shape:',
    JSON.stringify({
      title: 'Concise property title (max 80 chars)',
      propertyAddress: 'Full street address if present, else empty string',
      priceUsd: 185000,
      beds: 2,
      baths: 2,
      sqft: 1040,
      yearBuilt: 2006,
      propertyType: 'Condominium | Townhome | Single Family Residence | Luxury Estate',
      listingSummary: '1-2 sentence accurate summary',
      rooms: [
        {
          name: 'Living / Great Room',
          roomType: 'living',
          description: 'Concise factual room description grounded in listing text',
          narrationEn:
            'Warm, natural 2-sentence buyer walkthrough voiceover (30-45 words) inviting the buyer to explore the verified 360° room and compare Virtual Declutter or Staging.',
        },
      ],
      deepDiveHighlights: [
        {
          roomIndex: 0,
          title: 'Short upgrade/feature title',
          summary: '1 sentence factual highlight',
          category: 'architecture | appliance | view | upgrade | feature | neighborhood',
        },
      ],
    }),
    `Valid roomType values: ${Array.from(VALID_ROOM_TYPES).join(', ')}.`,
    'Keep room count proportional to the property (4 rooms for a condo/starter home, 5-7 for a family home, 8-10 for an estate).',
    '',
    'MLS LISTING TEXT:',
    rawText.slice(0, 6000),
  ].join('\n')

  try {
    const res = await generateText(prompt, {
      temperature: 0.2,
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
      timeoutMs: 20000,
    })
    const parsed = JSON.parse(stripJsonCodeFence(res.text || '')) as Record<string, any>
    if (!parsed || !Array.isArray(parsed.rooms) || parsed.rooms.length === 0) {
      throw new Error('Empty rooms array from Gemini intake extraction')
    }

    const aiRooms: IntakeExtractedRoom[] = parsed.rooms
      .slice(0, 12)
      .map((r: any, idx: number) => {
        const rawType = String(r?.roomType || 'other') as PropertyRoomType
        const roomType: PropertyRoomType = VALID_ROOM_TYPES.has(rawType) ? rawType : 'other'
        const name = String(r?.name || `Room ${idx + 1}`).trim().slice(0, 80)
        const description = String(
          r?.description || 'Eye-level 360° room reconstruction from 4 clockwise photos.'
        )
          .trim()
          .slice(0, 320)
        const narrationEn = String(
          r?.narrationEn ||
            `Welcome to the ${name}. ${description} Drag to inspect the real room in 360 degrees or preview Virtual Declutter and Staging.`
        )
          .trim()
          .slice(0, 480)
        return {
          id: `intake-room-${idx + 1}`,
          name,
          roomType,
          description,
          narrationEn,
          highlights: [],
        }
      })

    const priceUsd =
      typeof parsed.priceUsd === 'number' && parsed.priceUsd > 10_000
        ? Math.round(parsed.priceUsd)
        : fallback.propertySpecs.priceUsd
    const propertyType = String(parsed.propertyType || fallback.propertySpecs.propertyType || '')
    const recommendedPresetId = inferRecommendedPreset(priceUsd, aiRooms.length, propertyType)

    const aiDeepDives: ExtractedPropertyTourIntake['deepDiveHighlights'] = Array.isArray(
      parsed.deepDiveHighlights
    )
      ? parsed.deepDiveHighlights.slice(0, 12).map((d: any, idx: number) => {
          const catRaw = String(d?.category || 'feature') as PropertyRoomHighlight['category']
          const category = VALID_HIGHLIGHT_CATEGORIES.has(catRaw) ? catRaw : 'feature'
          const roomIndex = Math.max(
            0,
            Math.min(aiRooms.length - 1, Math.round(Number(d?.roomIndex ?? 0)))
          )
          return {
            id: `dd-${idx + 1}`,
            roomIndex,
            title: String(d?.title || `Highlight ${idx + 1}`).trim().slice(0, 90),
            summary: String(d?.summary || '').trim().slice(0, 260),
            category,
            enabled: recommendedPresetId !== 'condo_starter' || idx < 2,
          }
        })
      : fallback.deepDiveHighlights

    const extracted: ExtractedPropertyTourIntake = {
      title: String(parsed.title || fallback.title).trim().slice(0, 110),
      propertyAddress: String(parsed.propertyAddress ?? fallback.propertyAddress)
        .trim()
        .slice(0, 240),
      propertySpecs: {
        priceUsd,
        beds:
          typeof parsed.beds === 'number' && parsed.beds > 0
            ? parsed.beds
            : fallback.propertySpecs.beds,
        baths:
          typeof parsed.baths === 'number' && parsed.baths > 0
            ? parsed.baths
            : fallback.propertySpecs.baths,
        sqft:
          typeof parsed.sqft === 'number' && parsed.sqft > 100
            ? Math.round(parsed.sqft)
            : fallback.propertySpecs.sqft,
        yearBuilt:
          typeof parsed.yearBuilt === 'number' && parsed.yearBuilt > 1800
            ? Math.round(parsed.yearBuilt)
            : fallback.propertySpecs.yearBuilt,
        propertyType: propertyType || fallback.propertySpecs.propertyType,
        complianceMode: 'mls_strict',
      },
      listingSummary: String(parsed.listingSummary || fallback.listingSummary)
        .trim()
        .slice(0, 320),
      complianceMode: 'mls_strict',
      recommendedPresetId,
      recommendedStyles: fallback.recommendedStyles,
      rooms: aiRooms,
      deepDiveHighlights: aiDeepDives,
    }

    return {
      extracted,
      recommendedScope: buildScopeFromExtracted(extracted),
      usedAi: true,
    }
  } catch (err) {
    console.warn('[tourIntakeExtractor] Gemini extraction fell back to deterministic parser:', err)
    return {
      extracted: fallback,
      recommendedScope: buildScopeFromExtracted(fallback),
      usedAi: false,
    }
  }
}

/**
 * Convert extracted intake rooms + enabled Feature Deep-Dives into full `PropertyRoom[]`
 * blueprints with eye-level 360° walkthrough keyframes and adjacent spatial doorway portals.
 */
export function buildTourRoomBlueprintsFromIntake(args: {
  rooms: IntakeExtractedRoom[]
  deepDiveHighlights?: ExtractedPropertyTourIntake['deepDiveHighlights']
  idPrefix?: string
}): PropertyRoom[] {
  const prefix = args.idPrefix || 'room'
  const built: PropertyRoom[] = args.rooms.map((r, idx) => {
    const id = `${prefix}-${idx + 1}`
    const room = createDefaultRoom({
      id,
      name: r.name.trim() || `Room ${idx + 1}`,
      roomType: r.roomType,
      orderIndex: idx,
      description: r.description,
    })

    const roomHighlights: PropertyRoomHighlight[] = (args.deepDiveHighlights || [])
      .filter((dd) => dd.enabled && dd.roomIndex === idx)
      .map((dd, hIdx) => ({
        id: `hl-${id}-${hIdx + 1}`,
        category: dd.category,
        badge: 'MLS Feature Deep-Dive',
        targetDirection: 'N',
        targetStyle: 'as_is',
        titleByLanguage: { en: dd.title },
        summaryByLanguage: { en: dd.summary },
        narrationByLanguage: { en: { script: dd.summary } },
      }))

    room.highlights = roomHighlights
    room.narrationByLanguage = {
      en: {
        script: r.narrationEn,
        audioUrl: null,
      },
      ...(r.narrationByLanguage?.es
        ? { es: { script: r.narrationByLanguage.es, audioUrl: null } }
        : {}),
      ...(r.narrationByLanguage?.ja
        ? { ja: { script: r.narrationByLanguage.ja, audioUrl: null } }
        : {}),
      ...(r.narrationByLanguage?.th
        ? { th: { script: r.narrationByLanguage.th, audioUrl: null } }
        : {}),
    }

    room.room360 = {
      captureMode: 'four_photo_nb3',
      asIsMasterUrl: null,
      decorLayers: [],
      hotspots: [],
      tourKeyframes: [
        { timeSec: 0, yawDeg: 0, pitchDeg: DEFAULT_360_PITCH_DEG, fov: DEFAULT_360_FOV_DEG },
        { timeSec: 9, yawDeg: 90, pitchDeg: -2, fov: DEFAULT_360_FOV_DEG - 2 },
        { timeSec: 18, yawDeg: 180, pitchDeg: -2, fov: DEFAULT_360_FOV_DEG - 2 },
        { timeSec: 27, yawDeg: -90, pitchDeg: -2, fov: DEFAULT_360_FOV_DEG },
        { timeSec: 32, yawDeg: 0, pitchDeg: DEFAULT_360_PITCH_DEG, fov: DEFAULT_360_FOV_DEG },
      ],
    }
    return room
  })

  // Auto-link sequential rooms with sensible default spatial doorway portals (editable in Studio)
  for (let i = 0; i < built.length; i++) {
    const hotspots: PropertyRoom360Hotspot[] = []
    if (i + 1 < built.length) {
      const next = built[i + 1]
      hotspots.push({
        id: `portal-${built[i].id}-to-${next.id}`,
        type: 'portal',
        yawDeg: 42,
        pitchDeg: -5,
        label: `Walk Into ${next.name}`,
        targetRoomId: next.id,
        targetEntryYawDeg: 0,
      })
    }
    if (i > 0) {
      const prev = built[i - 1]
      hotspots.push({
        id: `portal-${built[i].id}-to-${prev.id}`,
        type: 'portal',
        yawDeg: -135,
        pitchDeg: -5,
        label: `Return to ${prev.name}`,
        targetRoomId: prev.id,
        targetEntryYawDeg: 0,
      })
    }
    if (built[i].room360) {
      built[i].room360!.hotspots = hotspots
    }
  }

  return built
}
