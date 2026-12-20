/**
 * Composable True-Space 360° Property Tour Pricing & Scope Engine
 *
 * Prices tours transparently from a $150K 4-room condo (~$5 compute) up to a $10M luxury
 * estate with feature deep-dives, multilingual narration, and cloned agent walkthroughs.
 *
 * All unit rates map directly to SceneFlow's metered SceneCredit ledger ($1.00 = 100 credits):
 * - As-Is 360° room synthesis + automatic seam heal: 60 cr ($0.60/room)
 * - Pixel-locked 360° decor layer (Declutter / Staging): 30 cr ($0.30/layer)
 * - Feature Deep-Dive spotlight (visual closeup + script): 30 cr ($0.30/deep-dive)
 * - Studio Chirp 3 HD narration track: 10 cr ($0.10/room/language)
 * - Cloned Agent Voice narration setup: 120 cr ($1.20/listing)
 * - Cloned Agent Video PiP walkthrough clip: 150 cr ($1.50/featured room)
 * - Optional 4K motion aerial or doorway clip: 150 cr ($1.50/clip)
 * - Buyer 360° WebGL playback & decor switching: 0 cr (unlimited views)
 */

import { CREDIT_VALUE_USD, IMAGE_CREDITS } from '@/lib/credits/creditCosts'
import { EXTRA_ACTIVE_LISTING_MONTHLY_CREDITS } from './hostingPolicy'
import {
  createDefaultRoom,
  type PropertyRoom,
  type PropertyRoomType,
} from './types'

export type TourAgentWalkthroughMode = 'none' | 'voice_clone' | 'video_pip'

export type TourPricingPresetId =
  | 'condo_starter'
  | 'family_home'
  | 'architectural_residence'
  | 'luxury_estate'

export interface TourPricingConfig {
  /** Number of 360° rooms / spaces reconstructed from 4 clockwise smartphone photos each (1–14) */
  roomCount: number
  /** Extra pixel-locked 360° decor layers per room beyond verified As-Is (0–4; e.g. Declutter + Staging styles) */
  decorLayersPerRoom: number
  /** Number of interactive architectural / upgrade / neighborhood Feature Deep-Dives (0–16) */
  deepDiveCount: number
  /** Number of studio Chirp 3 HD narration languages (1–8; e.g. EN, ES, JA, TH...) */
  languageCount: number
  /** Optional listing-agent voice clone or full cloned-agent video PiP walkthrough */
  agentWalkthrough: TourAgentWalkthroughMode
  /** Optional 4K full-motion aerial approach or spatial doorway walkthrough clips (0–8) */
  motionClipCount: number
}

export interface TourPricingLineItem {
  id:
    | 'rooms_360'
    | 'decor_layers'
    | 'deep_dives'
    | 'languages'
    | 'agent_walkthrough'
    | 'motion_clips'
  label: string
  detail: string
  credits: number
  usd: number
}

export interface TourPricingQuote {
  config: TourPricingConfig
  totalCredits: number
  computeUsd: number
  creditsPerRoomAvg: number
  computeUsdPerRoomAvg: number
  featuredAgentVideoRooms: number
  lineItems: TourPricingLineItem[]
  /** Comparable traditional Matterport/LiDAR + staging + video crew cost band */
  traditionalLowUsd: number
  traditionalHighUsd: number
  savingsVsTraditionalPct: number
  /** Suggested white-label VSP client retail & net margin (excluding optional PM labor) */
  suggestedClientRetailUsd: number
  estimatedGrossProfitUsd: number
  grossMarginPct: number
  /** Typical Video Memoir compute reference (~$45 / 4,500 cr) for image-first vs full-video clarity */
  typicalVideoMemoirUsd: number
  ratioVsVideoMemoirLabel: string
  turnaroundLabel: string
  monthlyExtraHostingCredits: number
  monthlyExtraHostingUsd: number
  buyerPlaybackCostLabel: string
}

export interface TourPricingPreset {
  id: TourPricingPresetId
  label: string
  shortLabel: string
  propertyPriceBand: string
  badge: string
  summary: string
  config: TourPricingConfig
}

export const TOUR_PRICING_LIMITS = {
  minRooms: 1,
  maxRooms: 14,
  minDecorLayersPerRoom: 0,
  maxDecorLayersPerRoom: 4,
  minDeepDives: 0,
  maxDeepDives: 16,
  minLanguages: 1,
  maxLanguages: 8,
  minMotionClips: 0,
  maxMotionClips: 8,
} as const

export const TOUR_PRICING_UNIT_CREDITS = {
  /** Matches synthesize-360 route floorCredits (IMAGE_CREDITS.SCENE_REFERENCE * 2 = 60 cr) */
  asIs360PerRoom: IMAGE_CREDITS.SCENE_REFERENCE * 2,
  /** Matches generate-decor-360 route floorCredits (IMAGE_CREDITS.SCENE_REFERENCE = 30 cr) */
  decor360PerLayer: IMAGE_CREDITS.SCENE_REFERENCE,
  /** Architectural / upgrade Feature Deep-Dive spotlight plate + copy */
  deepDiveHighlight: IMAGE_CREDITS.SCENE_REFERENCE,
  /** Chirp 3 HD studio narration audio per room per language */
  narrationPerRoomPerLanguage: 10,
  /** One-time Cloned Agent Voice narration setup per tour */
  agentVoiceCloneFlat: 120,
  /** Lip-synced Cloned Agent Video PiP walkthrough clip per featured room */
  agentVideoPipPerFeaturedRoom: 150,
  /** Optional 4K AI motion aerial or doorway transition clip */
  motionClipEach: 150,
  /** Monthly hosting beyond tier-included active listing slots */
  extraMonthlyHostingCredits: EXTRA_ACTIVE_LISTING_MONTHLY_CREDITS,
} as const

export const TOUR_CALCULATOR_LANGUAGE_OPTIONS: ReadonlyArray<{
  code: string
  label: string
}> = [
  { code: 'EN', label: 'English' },
  { code: 'ES', label: 'Spanish' },
  { code: 'JA', label: 'Japanese' },
  { code: 'TH', label: 'Thai' },
  { code: 'ZH', label: 'Mandarin' },
  { code: 'FR', label: 'French' },
  { code: 'DE', label: 'German' },
  { code: 'PT', label: 'Portuguese' },
] as const

export const TOUR_PRICING_PRESETS: readonly TourPricingPreset[] = [
  {
    id: 'condo_starter',
    label: '$150K–$350K Condo / Starter Home',
    shortLabel: '$150K Condo',
    propertyPriceBand: '$150K–$350K',
    badge: 'Accessible Entry · ~$5',
    summary:
      '4 True-Space 360° rooms from smartphone photos with Virtual Declutter + 1 designer style and English narration. Zero LiDAR rig.',
    config: {
      roomCount: 4,
      decorLayersPerRoom: 2,
      deepDiveCount: 0,
      languageCount: 1,
      agentWalkthrough: 'none',
      motionClipCount: 0,
    },
  },
  {
    id: 'family_home',
    label: '$400K–$1.5M Single-Family Home',
    shortLabel: 'Family Home',
    propertyPriceBand: '$400K–$1.5M',
    badge: 'Most Popular',
    summary:
      '6 True-Space 360° spaces, live Before/After declutter & staging curtain, 4 feature deep-dives, bilingual narration, and cloned agent voice.',
    config: {
      roomCount: 6,
      decorLayersPerRoom: 2,
      deepDiveCount: 4,
      languageCount: 2,
      agentWalkthrough: 'voice_clone',
      motionClipCount: 0,
    },
  },
  {
    id: 'architectural_residence',
    label: '$1.5M–$4M Architectural Residence',
    shortLabel: 'Architectural',
    propertyPriceBand: '$1.5M–$4M',
    badge: 'Flagship 4-Lang',
    summary:
      '6 spaces with 3 decor layers each, 6 feature deep-dives, 4 international languages (EN/ES/JA/TH), cloned agent voice, and 2 aerial/motion clips.',
    config: {
      roomCount: 6,
      decorLayersPerRoom: 3,
      deepDiveCount: 6,
      languageCount: 4,
      agentWalkthrough: 'voice_clone',
      motionClipCount: 2,
    },
  },
  {
    id: 'luxury_estate',
    label: '$4M–$10M+ Luxury Estate',
    shortLabel: '$10M Estate',
    propertyPriceBand: '$4M–$10M+',
    badge: 'Full Cloned Agent',
    summary:
      '10 expansive 360° spaces, 3 decor layers each, 10 deep-dive highlights, 4 international languages, cloned agent video PiP walkthrough, and 4 motion clips.',
    config: {
      roomCount: 10,
      decorLayersPerRoom: 3,
      deepDiveCount: 10,
      languageCount: 4,
      agentWalkthrough: 'video_pip',
      motionClipCount: 4,
    },
  },
] as const

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.max(min, Math.min(max, Math.round(value)))
}

export function normalizeTourPricingConfig(
  input: Partial<TourPricingConfig> | null | undefined
): TourPricingConfig {
  const defaults = TOUR_PRICING_PRESETS[0].config
  const agentMode: TourAgentWalkthroughMode =
    input?.agentWalkthrough === 'voice_clone' ||
    input?.agentWalkthrough === 'video_pip' ||
    input?.agentWalkthrough === 'none'
      ? input.agentWalkthrough
      : defaults.agentWalkthrough

  return {
    roomCount: clampInt(
      input?.roomCount ?? defaults.roomCount,
      TOUR_PRICING_LIMITS.minRooms,
      TOUR_PRICING_LIMITS.maxRooms
    ),
    decorLayersPerRoom: clampInt(
      input?.decorLayersPerRoom ?? defaults.decorLayersPerRoom,
      TOUR_PRICING_LIMITS.minDecorLayersPerRoom,
      TOUR_PRICING_LIMITS.maxDecorLayersPerRoom
    ),
    deepDiveCount: clampInt(
      input?.deepDiveCount ?? defaults.deepDiveCount,
      TOUR_PRICING_LIMITS.minDeepDives,
      TOUR_PRICING_LIMITS.maxDeepDives
    ),
    languageCount: clampInt(
      input?.languageCount ?? defaults.languageCount,
      TOUR_PRICING_LIMITS.minLanguages,
      TOUR_PRICING_LIMITS.maxLanguages
    ),
    agentWalkthrough: agentMode,
    motionClipCount: clampInt(
      input?.motionClipCount ?? defaults.motionClipCount,
      TOUR_PRICING_LIMITS.minMotionClips,
      TOUR_PRICING_LIMITS.maxMotionClips
    ),
  }
}

/**
 * Compute deterministic credit, USD compute, traditional savings, and white-label VSP
 * margin breakdown for any True-Space 360° Property Tour configuration.
 */
export function calculatePropertyTourQuote(
  rawConfig: Partial<TourPricingConfig>
): TourPricingQuote {
  const config = normalizeTourPricingConfig(rawConfig)
  const u = TOUR_PRICING_UNIT_CREDITS

  const rooms360Credits = config.roomCount * u.asIs360PerRoom
  const totalDecorLayers = config.roomCount * config.decorLayersPerRoom
  const decorLayersCredits = totalDecorLayers * u.decor360PerLayer
  const deepDivesCredits = config.deepDiveCount * u.deepDiveHighlight
  const languagesCredits =
    config.roomCount * config.languageCount * u.narrationPerRoomPerLanguage

  const featuredAgentVideoRooms =
    config.agentWalkthrough === 'video_pip'
      ? Math.min(config.roomCount, Math.max(2, Math.ceil(config.roomCount * 0.4)))
      : 0

  const agentWalkthroughCredits =
    config.agentWalkthrough === 'none'
      ? 0
      : config.agentWalkthrough === 'voice_clone'
        ? u.agentVoiceCloneFlat
        : u.agentVoiceCloneFlat + featuredAgentVideoRooms * u.agentVideoPipPerFeaturedRoom

  const motionClipsCredits = config.motionClipCount * u.motionClipEach

  const toUsd = (credits: number) => Number((credits * CREDIT_VALUE_USD).toFixed(2))

  const lineItems: TourPricingLineItem[] = [
    {
      id: 'rooms_360',
      label: `As-Is 360° Rooms (${config.roomCount})`,
      detail: `${config.roomCount} rooms × ${u.asIs360PerRoom} cr (4-photo NB3 synthesis + seam heal)`,
      credits: rooms360Credits,
      usd: toUsd(rooms360Credits),
    },
    {
      id: 'decor_layers',
      label: `360° Decor Layers (${totalDecorLayers})`,
      detail:
        config.decorLayersPerRoom === 0
          ? 'As-Is capture only (0 virtual staging layers)'
          : `${config.roomCount} rooms × ${config.decorLayersPerRoom} style${config.decorLayersPerRoom === 1 ? '' : 's'} × ${u.decor360PerLayer} cr`,
      credits: decorLayersCredits,
      usd: toUsd(decorLayersCredits),
    },
    {
      id: 'deep_dives',
      label: `Feature Deep-Dives (${config.deepDiveCount})`,
      detail:
        config.deepDiveCount === 0
          ? 'Optional architectural & upgrade callouts'
          : `${config.deepDiveCount} spotlight${config.deepDiveCount === 1 ? '' : 's'} × ${u.deepDiveHighlight} cr`,
      credits: deepDivesCredits,
      usd: toUsd(deepDivesCredits),
    },
    {
      id: 'languages',
      label: `Multilingual Audio (${config.languageCount} lang${config.languageCount === 1 ? '' : 's'})`,
      detail: `${config.roomCount} rooms × ${config.languageCount} Chirp 3 HD track${config.languageCount === 1 ? '' : 's'} × ${u.narrationPerRoomPerLanguage} cr`,
      credits: languagesCredits,
      usd: toUsd(languagesCredits),
    },
    {
      id: 'agent_walkthrough',
      label:
        config.agentWalkthrough === 'video_pip'
          ? `Cloned Agent Video PiP (${featuredAgentVideoRooms} rooms)`
          : config.agentWalkthrough === 'voice_clone'
            ? 'Cloned Agent Voice Narration'
            : 'Studio Host Voiceover',
      detail:
        config.agentWalkthrough === 'video_pip'
          ? `Voice clone (${u.agentVoiceCloneFlat} cr) + ${featuredAgentVideoRooms} hero room video PiP clips`
          : config.agentWalkthrough === 'voice_clone'
            ? 'Listing agent voice clone narrates all rooms'
            : 'Included studio voice narration (no cloning add-on)',
      credits: agentWalkthroughCredits,
      usd: toUsd(agentWalkthroughCredits),
    },
    {
      id: 'motion_clips',
      label: `Optional 4K Motion Clips (${config.motionClipCount})`,
      detail:
        config.motionClipCount === 0
          ? 'Pure image-first 360° (lowest cost & fastest delivery)'
          : `${config.motionClipCount} aerial / doorway motion clip${config.motionClipCount === 1 ? '' : 's'} × ${u.motionClipEach} cr`,
      credits: motionClipsCredits,
      usd: toUsd(motionClipsCredits),
    },
  ]

  const totalCredits = lineItems.reduce((sum, item) => sum + item.credits, 0)
  const computeUsd = toUsd(totalCredits)
  const creditsPerRoomAvg = Math.round(totalCredits / config.roomCount)
  const computeUsdPerRoomAvg = Number((computeUsd / config.roomCount).toFixed(2))

  // Traditional alternative estimate (LiDAR/Matterport photographer + per-photo virtual staging + video crew + multilingual VO)
  const traditionalLowUsd = Math.round(
    180 +
      config.roomCount * 35 +
      totalDecorLayers * 20 +
      config.deepDiveCount * 25 +
      Math.max(0, config.languageCount - 1) * 120 +
      (config.agentWalkthrough === 'video_pip' ? 650 : config.agentWalkthrough === 'voice_clone' ? 150 : 0) +
      config.motionClipCount * 180
  )
  const traditionalHighUsd = Math.round(traditionalLowUsd * 1.65)
  const savingsVsTraditionalPct = Math.min(
    99,
    Math.max(50, Math.round(((traditionalLowUsd - computeUsd) / Math.max(1, traditionalLowUsd)) * 100))
  )

  // Suggested white-label VSP client retail pricing scaled proportionally to scope
  const rawSuggestedRetail =
    79 +
    config.roomCount * 14 +
    config.decorLayersPerRoom * config.roomCount * 5 +
    config.deepDiveCount * 12 +
    Math.max(0, config.languageCount - 1) * 45 +
    (config.agentWalkthrough === 'video_pip' ? 240 : config.agentWalkthrough === 'voice_clone' ? 60 : 0) +
    config.motionClipCount * 65
  // Round cleanly to nearest $10 minus $1 (e.g. $149, $299, $799)
  const suggestedClientRetailUsd = Math.max(99, Math.round(rawSuggestedRetail / 50) * 50 - 1)
  const estimatedGrossProfitUsd = Number(Math.max(0, suggestedClientRetailUsd - computeUsd).toFixed(2))
  const grossMarginPct = Math.round((estimatedGrossProfitUsd / Math.max(1, suggestedClientRetailUsd)) * 100)

  // Image-first 360° vs typical full-motion Video Memoir (~$45 compute)
  const typicalVideoMemoirUsd = 45
  const ratioVsVideoMemoirLabel =
    computeUsd <= 12
      ? `${Math.max(3, Math.round(typicalVideoMemoirUsd / Math.max(1, computeUsd)))}× lower compute than a Video Memoir`
      : computeUsd < typicalVideoMemoirUsd
        ? `${Math.round(((typicalVideoMemoirUsd - computeUsd) / typicalVideoMemoirUsd) * 100)}% lower compute than a Video Memoir`
        : 'Full cinema-grade luxury production suite'

  const turnaroundLabel =
    config.motionClipCount > 0 || config.agentWalkthrough === 'video_pip'
      ? '45–90 min (automated + motion renders)'
      : config.roomCount <= 5 && config.deepDiveCount <= 2
        ? '10–15 min automated'
        : '20–35 min automated'

  return {
    config,
    totalCredits,
    computeUsd,
    creditsPerRoomAvg,
    computeUsdPerRoomAvg,
    featuredAgentVideoRooms,
    lineItems,
    traditionalLowUsd,
    traditionalHighUsd,
    savingsVsTraditionalPct,
    suggestedClientRetailUsd,
    estimatedGrossProfitUsd,
    grossMarginPct,
    typicalVideoMemoirUsd,
    ratioVsVideoMemoirLabel,
    turnaroundLabel,
    monthlyExtraHostingCredits: u.extraMonthlyHostingCredits,
    monthlyExtraHostingUsd: toUsd(u.extraMonthlyHostingCredits),
    buyerPlaybackCostLabel: '$0 / unlimited views',
  }
}

export function matchTourPricingPreset(config: TourPricingConfig): TourPricingPresetId | null {
  for (const preset of TOUR_PRICING_PRESETS) {
    const p = preset.config
    if (
      p.roomCount === config.roomCount &&
      p.decorLayersPerRoom === config.decorLayersPerRoom &&
      p.deepDiveCount === config.deepDiveCount &&
      p.languageCount === config.languageCount &&
      p.agentWalkthrough === config.agentWalkthrough &&
      p.motionClipCount === config.motionClipCount
    ) {
      return preset.id
    }
  }
  return null
}

const DEFAULT_ROOM_SCAFFOLD_ORDER: ReadonlyArray<{
  name: string
  roomType: PropertyRoomType
  description: string
}> = [
  {
    name: 'Living / Great Room',
    roomType: 'living',
    description: 'Upload 4 clockwise eye-level photos (N, E, S, W) from the center of the main living area.',
  },
  {
    name: 'Kitchen & Dining',
    roomType: 'kitchen',
    description: 'Upload 4 clockwise eye-level photos capturing island, cabinetry, appliances, and dining sightlines.',
  },
  {
    name: 'Primary Bedroom Suite',
    roomType: 'primary_suite',
    description: 'Upload 4 clockwise eye-level photos capturing bed wall, windows, ceiling height, and en-suite entry.',
  },
  {
    name: 'Balcony / Patio / Outdoor',
    roomType: 'backyard_pool',
    description: 'Upload 4 clockwise eye-level photos of balcony, courtyard, yard, or terrace views.',
  },
  {
    name: 'Exterior & Curb Appeal',
    roomType: 'exterior',
    description: 'Capture front elevation, entry approach, driveway, and architectural facade.',
  },
  {
    name: 'Guest Bedroom / Flex Office',
    roomType: 'bedroom',
    description: 'Upload 4 clockwise photos to showcase true room scale and virtual staging versatility.',
  },
  {
    name: 'Primary Spa Bath',
    roomType: 'bathroom',
    description: 'Capture vanity millwork, shower/tub finishes, and natural lighting.',
  },
  {
    name: 'Formal Dining / Lounge',
    roomType: 'dining',
    description: 'Capture entertaining flow, lighting fixtures, and connection to adjacent spaces.',
  },
  {
    name: 'Home Office / Study',
    roomType: 'office',
    description: 'Showcase dedicated remote-work space or convert a bonus room with Virtual Staging.',
  },
  {
    name: 'Entry Foyer & Gallery',
    roomType: 'foyer',
    description: 'Capture arrival sightlines and spatial transitions into the main floor.',
  },
  {
    name: 'Bonus / Media Room',
    roomType: 'amenity',
    description: 'Capture secondary lounge, gym, wine room, or recreation area.',
  },
  {
    name: 'Neighborhood & Amenities',
    roomType: 'neighborhood',
    description: 'Highlight building amenities, walkable cafes, parks, or coastal proximity.',
  },
  {
    name: 'Secondary Suite 3',
    roomType: 'bedroom',
    description: 'Upload 4 clockwise eye-level photos for full 360° room coverage.',
  },
  {
    name: 'Secondary Suite 4',
    roomType: 'bedroom',
    description: 'Upload 4 clockwise eye-level photos for full 360° room coverage.',
  },
]

/**
 * Auto-scaffold realistic room slots matching the chosen tour room count (1–14).
 * E.g. 4 rooms = Condo core (Living, Kitchen, Primary Bedroom, Balcony/Patio).
 */
export function buildInitialRoomsForCount(
  roomCount: number,
  idPrefix: string = 'room'
): PropertyRoom[] {
  const safeCount = clampInt(roomCount, TOUR_PRICING_LIMITS.minRooms, TOUR_PRICING_LIMITS.maxRooms)
  const rooms: PropertyRoom[] = []
  for (let i = 0; i < safeCount; i++) {
    const template = DEFAULT_ROOM_SCAFFOLD_ORDER[i] ?? {
      name: `Room ${i + 1}`,
      roomType: 'other' as PropertyRoomType,
      description: 'Upload 4 clockwise eye-level photos (N, E, S, W) from the center of the room.',
    }
    rooms.push(
      createDefaultRoom({
        id: `${idPrefix}-${i + 1}`,
        name: template.name,
        roomType: template.roomType,
        orderIndex: i,
        description: template.description,
      })
    )
  }
  return rooms
}
