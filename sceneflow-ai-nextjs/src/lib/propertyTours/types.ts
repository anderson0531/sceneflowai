/**
 * Interactive Property Explorer — Core Data Schema & Types
 *
 * Architecture:
 * - PropertyTour = Standalone white-label listing container (hosted at /tour/[slug] & embeddable via iframe)
 * - PropertyRoom = Physical space (Exterior, Kitchen, Great Room, Primary Suite, Pool Terrace, etc.)
 * - PropertyPerspective = 4 cardinal camera perspectives (N, E, S, W) anchored to agent smartphone photos
 * - PropertyVariantAsset = Cross-angle locked AI plates (Design Style × Lighting × Lifestyle) + optional motion loop
 */

export type CompassDirection = 'N' | 'E' | 'S' | 'W'
export const COMPASS_DIRECTIONS: readonly CompassDirection[] = ['N', 'E', 'S', 'W'] as const

export type PropertyTourStatus = 'draft' | 'published' | 'paused' | 'archived'
export type PropertyHostingTier = 'standard' | 'cinema' | 'enterprise'
export type PropertyTourDeliveryMode = 'stills_audio' | 'full_motion_video'

export interface PropertyTourDeliveryModeSpec {
  id: PropertyTourDeliveryMode
  label: string
  shortLabel: string
  badge: string
  turnaroundLabel: string
  creditsPerRoomEstimate: number
  description: string
}

export const PROPERTY_TOUR_DELIVERY_MODES: readonly PropertyTourDeliveryModeSpec[] = [
  {
    id: 'stills_audio',
    label: 'Stills + Audio Only',
    shortLabel: 'Stills + Audio',
    badge: 'Lower Cost · Faster Delivery',
    turnaroundLabel: 'Same-Day (2–4 hrs)',
    creditsPerRoomEstimate: 120,
    description:
      '4K architectural stills with smooth Ken Burns camera drift, instant N/E/S/W & filter toggles, full multilingual narration & music — zero motion-video render cost.',
  },
  {
    id: 'full_motion_video',
    label: 'Full Motion Video',
    shortLabel: 'Full Motion Video',
    badge: 'Cinematic 4K Motion',
    turnaroundLabel: '24–48 hrs (PM Directed)',
    creditsPerRoomEstimate: 480,
    description:
      'Full-motion 4K AI camera flythroughs, 90° cardinal gimbal pan transitions, and in-scene lip-synced agent clips alongside interactive room filters.',
  },
] as const

export type PropertyRoomType =
  | 'exterior'
  | 'foyer'
  | 'living'
  | 'kitchen'
  | 'dining'
  | 'primary_suite'
  | 'bedroom'
  | 'bathroom'
  | 'backyard_pool'
  | 'office'
  | 'amenity'
  | 'neighborhood'
  | 'schools'
  | 'other'

export type PropertyStyleId =
  | 'as_is'
  | 'vacant_declutter'
  | 'modern_coastal'
  | 'warm_transitional'
  | 'chefs_remodel'
  | 'luxury_contemporary'
  | 'scandinavian_minimal'
  | 'mediterranean_villa'
  | 'japandi_zen'
  | 'old_money_estate'

/**
 * Compliance & feature-gating profile for MLS / California AB 723 / NAR Article 12 alignment:
 * - 'mls_strict': Reality-first default (As-Is 360° + Decor-Only Virtual Staging & Declutter;
 *   hides structural remodels, additions, and AI event people by default).
 * - 'renovation_showcase': Reality-first default + unlocks conceptual Remodel & Addition layers.
 * - 'developer_precon': Unlocks all visualization modes (pre-construction & lifestyle marketing).
 */
export type PropertyComplianceMode = 'mls_strict' | 'renovation_showcase' | 'developer_precon'

export type Property360LayerTier =
  | 'as_is'
  | 'declutter'
  | 'virtual_staging'
  | 'remodel_concept'

export interface PropertyRoomArchitecturalLedger {
  sameRoomVerified: boolean
  confidenceScore: number
  suggestedOrder?: CompassDirection[]
  warnings: string[]
  roomShapeSummary: string
  flooringMaterial: string
  ceilingDescription: string
  windowAndViewSummary: string
  permanentFixtures: string[]
  existingFurnitureSummary: string
  recommendedSeamWall?: CompassDirection
}

export interface PropertyRoom360DecorLayer {
  id: string
  style: PropertyStyleId
  lighting: PropertyLightingId
  tier: Property360LayerTier
  label: string
  /** Optional localized display labels by language code (EN / ES / JA / TH) */
  labelsByLanguage?: Partial<Record<PropertyLanguageCode, string>>
  /** 4096×2048 2:1 WebP panorama safe for universal mobile/desktop WebGL MAX_TEXTURE_SIZE */
  panoramaUrl: string
  /** Optional archival 8K equirectangular master */
  master8kUrl?: string | null
  previewThumbUrl?: string | null
  /** Optional binary PNG structural preservation mask (white=decor zone, black=locked architecture) */
  structuralMaskUrl?: string | null
  seamHealed: boolean
  seamL1Delta?: number | null
  isVirtuallyModified: boolean
  /** MLS / AB 723 compliant disclosure copy (e.g. "Virtually Staged · Decor Only") */
  disclosureLabel: string
  /** Optional localized MLS / AB 723 disclosure copy by language code */
  disclosureByLanguage?: Partial<Record<PropertyLanguageCode, string>>
  customPrompt?: string | null
  creditsUsed?: number
  generatedAt: string
}

export interface PropertyRoom360Hotspot {
  id: string
  type: 'portal' | 'feature'
  /** Azimuth in degrees (-180..180, 0 = center of 0° front wall) */
  yawDeg: number
  /** Elevation in degrees (-68..68, 0 = horizon) */
  pitchDeg: number
  label: string
  /** Optional localized portal/feature labels by language code (EN / ES / JA / TH) */
  labelsByLanguage?: Partial<Record<PropertyLanguageCode, string>>
  /** Destination room ID when type === 'portal' */
  targetRoomId?: string
  /** Initial camera yaw in degrees upon entering targetRoomId */
  targetEntryYawDeg?: number
  /** Optional real walkthrough or FTV doorway bridge video played on portal transition */
  transitionVideoUrl?: string | null
  /** Optional highlight ID in room.highlights when type === 'feature' */
  highlightId?: string
}

export interface PropertyRoom360Keyframe {
  timeSec: number
  yawDeg: number
  pitchDeg: number
  fov: number
  /** Optional decor layer ID to smoothly crossfade into at this narration timestamp */
  decorLayerId?: string | null
}

export type PropertyAutoPrepPresetId =
  | 'mls_hdr_prep'
  | 'blue_sky_replace'
  | 'day_to_dusk'
  | 'declutter_still'

export interface PropertyAutoPreppedPhoto {
  id: string
  direction: CompassDirection
  preset: PropertyAutoPrepPresetId
  label: string
  originalUrl: string
  enhancedUrl: string
  disclosureLabel: string
  isVirtuallyModified: boolean
  creditsUsed?: number
  generatedAt: string
}

export type PropertyLivingExperiencePresetId =
  | 'family_gathering'
  | 'sunset_cocktail_party'
  | 'private_dinner'
  | 'morning_coffee'
  | 'home_office'
  | 'weekend_relaxation'

export interface PropertyRoom360LivingExperience {
  id: string
  category: 'family' | 'entertaining' | 'private_enjoyment' | 'community'
  eventId?: PropertyEventId
  label: string
  labelsByLanguage?: Partial<Record<PropertyLanguageCode, string>>
  summary?: string
  summaryByLanguage?: Partial<Record<PropertyLanguageCode, string>>
  /** Active motion video vignette (Veo / Production Stage MP4) grounded directly to this room */
  videoUrl: string
  posterUrl?: string | null
  narrationByLanguage?: Partial<Record<PropertyLanguageCode, PropertyRoomLocalizedTrack>>
  disclosureLabel?: string
  disclosureByLanguage?: Partial<Record<PropertyLanguageCode, string>>
}

export interface PropertyRoom360Pack {
  captureMode: 'four_photo_nb3' | 'native_360_upload'
  /** Verified As-Is 2:1 equirectangular 4K WebP built strictly from real room capture */
  asIsMasterUrl: string | null
  asIsApprovedAt?: string | null
  seamHealed?: boolean
  seamL1Delta?: number | null
  architecturalLedger?: PropertyRoomArchitecturalLedger | null
  initialYawDeg?: number
  decorLayers: PropertyRoom360DecorLayer[]
  hotspots: PropertyRoom360Hotspot[]
  tourKeyframes?: PropertyRoom360Keyframe[]
  /** Active Living Experience motion video vignettes (family, parties, private enjoyment) grounded to this 360° room */
  livingExperiences?: PropertyRoom360LivingExperience[]
  /** AI Auto-Prepped 2D MLS Photos (HDR, Blue Sky, Day-to-Dusk, Virtual Declutter) keeping originals intact */
  autoPreppedPhotos?: PropertyAutoPreppedPhoto[]
}

export type PropertyLightingId = 'daylight' | 'golden_hour' | 'twilight'

export type PropertyLifestyleId =
  | 'architectural'
  | 'quiet_morning'
  | 'entertaining'
  | 'family_gathering'

export type PropertyEventId =
  | 'none'
  | 'family_gathering'
  | 'cocktail_party'
  | 'private_dinner'
  | 'holiday_celebration'

export type PropertyAdditionId =
  | 'none'
  | 'wine_cellar_bar'
  | 'outdoor_kitchen'
  | 'infinity_pool'
  | 'glass_sunroom'
  | 'adu_casita'

export type CorePropertyLanguageCode = 'en' | 'es' | 'ja' | 'th'

export type PropertyLanguageCode =
  | 'en'
  | 'es'
  | 'ja'
  | 'th'
  | 'zh'
  | 'ar'
  | 'fr'
  | 'de'
  | 'ko'
  | 'pt'
  | 'ru'

export type PropertyGuideMode = 'off' | 'narration' | 'agent_sync'

export interface PropertyRoomLocalizedTrack {
  script: string
  audioUrl?: string | null
  videoUrl?: string | null
  posterImageUrl?: string | null
}

export interface PropertyMusicTrack {
  id: string
  label: string
  mood: string
  audioUrl: string | null
}

export type PropertyCurrencyCode =
  | 'USD'
  | 'THB'
  | 'EUR'
  | 'JPY'
  | 'GBP'
  | 'SGD'
  | 'AED'
  | 'CNY'
  | 'KRW'
  | 'BRL'
  | 'RUB'

export interface PropertyFloorPlanRoomNode {
  roomId: string
  label: string
  roomType: PropertyRoomType
  /** Normalized SVG coordinates on a 0..100 blueprint grid */
  x: number
  y: number
  w: number
  h: number
  approxSqft?: number | null
  level?: string
}

export interface PropertyFloorPlan {
  levelLabel: string
  isIllustrative: boolean
  disclosureLabel: string
  rooms: PropertyFloorPlanRoomNode[]
  connections: Array<{ fromRoomId: string; toRoomId: string }>
  source: 'ai_vision' | 'deterministic_blueprint'
  generatedAt: string
}

export type PropertyNeighborhoodCategory =
  | 'schools'
  | 'transit'
  | 'dining'
  | 'parks'
  | 'healthcare'
  | 'lifestyle'

export interface PropertyNeighborhoodPlace {
  id: string
  name: string
  category: PropertyNeighborhoodCategory
  distanceLabel: string
  walkMinutes?: number | null
  driveMinutes?: number | null
  note: string
}

export interface PropertyNeighborhoodProfile {
  headline: string
  summary: string
  summaryByLanguage?: Partial<Record<PropertyLanguageCode, string>>
  walkScore?: number | null
  transitScore?: number | null
  diningScore?: number | null
  schoolsScore?: number | null
  places: PropertyNeighborhoodPlace[]
  generatedAt: string
}

export interface PropertySocialReelShot {
  id: string
  roomId: string
  roomName: string
  durationSec: number
  mediaType: 'video' | 'image'
  mediaUrl: string
  overlayHeadline: string
  overlaySubtext: string
  captionLine: string
  panDirection: 'left' | 'right' | 'zoom_in'
}

export interface PropertySocialReelSpec {
  aspectRatio: '9:16'
  language: PropertyLanguageCode
  totalDurationSec: number
  title: string
  captionCopy: string
  hashtags: string[]
  srtSubtitles: string
  audioUrl: string | null
  shots: PropertySocialReelShot[]
  generatedAt: string
}

export interface PropertyTourAnalyticsSummary {
  totalViews: number
  uniqueSessions: number
  avgDwellSeconds: number
  totalLeads: number
  conciergeQuestionsCount: number
  designMyRoomCount: number
  livingClipsPlayed: number
  roomHeatmap: Array<{
    roomId: string
    roomName: string
    views: number
    avgDwellSec: number
  }>
  topDecorStyles: Array<{
    styleId: string
    label: string
    toggles: number
  }>
  languageBreakdown: Array<{
    language: PropertyLanguageCode
    sessions: number
    pct: number
  }>
  recentQuestions: Array<{
    question: string
    language: string
    createdAt: string
  }>
  isSamplePreview?: boolean
}

export interface PropertySpecs {
  priceUsd?: number | null
  /** Optional native listing currency for non-USD markets (e.g. THB for Thailand condos/villas) */
  currency?: PropertyCurrencyCode | null
  /** Optional native listing price in `currency` (used directly before FX fallback to priceUsd) */
  priceAmount?: number | null
  beds?: number | null
  baths?: number | null
  sqft?: number | null
  /** Optional native metric floor area in m² / ตร.ม. (standard across APAC, Thailand, Europe, Japan) */
  areaSqm?: number | null
  lotSize?: string | null
  yearBuilt?: number | null
  propertyType?: string | null
  /** Global property reference / portal listing ID (replaces US-only MLS assumption) */
  listingRef?: string | null
  /** Legacy alias for North American MLS reference numbers */
  mlsNumber?: string | null
  /** Optional ownership tenure (e.g. Freehold / Chanote โฉนด, Foreign Quota, Leasehold) */
  tenure?: string | null
  /** Optional unit floor level (e.g. Floor 28 — common for Bangkok/APAC condos) */
  floorLevel?: string | null
  /** Delivery mode mirror for JSONB persistence without Postgres ALTER TABLE */
  deliveryMode?: PropertyTourDeliveryMode | null
  /** MLS / AB 723 compliance profile stored in JSONB without SQL migration */
  complianceMode?: PropertyComplianceMode | null
  /** Optional linked SceneFlow Blueprint & Production Stage project ID (for ~15-min multilingual social video & Living Experiences) */
  linkedBlueprintProjectId?: string | null
  /** Optional rendered 16:9 Master Social Video URL (YouTube / Facebook / Zillow) exported from Production Stage */
  masterSocialVideoUrl?: string | null
  /** Interactive 2D architectural schematic floor plan synced with 360° room jumps */
  floorPlan?: PropertyFloorPlan | null
  /** Auto-populated AI Neighborhood & Commute Intelligence cards */
  neighborhoodProfile?: PropertyNeighborhoodProfile | null
  /** Optional HOA / Property Tax / School / Pet Policy quick facts for the AI Property Concierge */
  hoaMonthlyUsd?: number | null
  propertyTaxAnnualUsd?: number | null
  parkingSummary?: string | null
  petPolicy?: string | null
  rentalPolicy?: string | null
}

export interface PropertyBranding {
  agencyName?: string | null
  logoUrl?: string | null
  primaryColor?: string | null
  hideSceneFlowBranding?: boolean
  agentName?: string | null
  agentTitle?: string | null
  agentPhone?: string | null
  agentEmail?: string | null
  /** Optional LINE ID or LINE Official Account URL (primary messaging channel in Thailand & Japan) */
  agentLineId?: string | null
  /** Optional WhatsApp phone/link (primary global messaging channel across APAC, EU, LatAm, MENA) */
  agentWhatsapp?: string | null
  agentPhotoUrl?: string | null
  ctaLabel?: string | null
  ctaUrl?: string | null
  disclosureText?: string | null
}

export interface PropertyVariantAsset {
  id: string
  style: PropertyStyleId
  lighting: PropertyLightingId
  lifestyle: PropertyLifestyleId
  event?: PropertyEventId
  addition?: PropertyAdditionId
  imageUrl: string
  motionVideoUrl?: string | null
  /** Optional Nano Banana 3 seamless 2:1 equirectangular 360° room panorama (4K/8K upscaled) */
  panorama360Url?: string | null
  /** Optional Nano Banana 3 pixel-aligned metric depth map for 2.5D/3D room parallax */
  depthMapUrl?: string | null
  /** Optional Nano Banana 3 direct 8K upscaled master plate */
  master8kUrl?: string | null
  isVirtuallyModified: boolean
  promptSummary?: string
  generatedAt: string
  creditsUsed?: number
}

export interface PropertyPerspective {
  direction: CompassDirection
  label?: string
  originalImageUrl: string | null
  variants: PropertyVariantAsset[]
  /** Optional pre-rendered 4s FTV camera pan to clockwise neighbor (N->E, E->S, S->W, W->N) */
  transitionToNextVideoUrl?: string | null
  /** Optional view-specific localized narration for this cardinal perspective (N/E/S/W) */
  narrationByLanguage?: Partial<Record<PropertyLanguageCode, PropertyRoomLocalizedTrack>>
}

export type PropertyRoomHighlightCategory =
  | 'architecture'
  | 'feature'
  | 'appliance'
  | 'smart_home'
  | 'neighborhood'
  | 'school'
  | 'roi'

export interface PropertyRoomHighlight {
  id: string
  category: PropertyRoomHighlightCategory
  badge: string
  /** Optional cardinal wall to rotate toward when the buyer selects this deep-dive chapter */
  targetDirection?: CompassDirection
  /** Optional visual scene presets to activate so the stage immediately shows the described feature */
  targetStyle?: PropertyStyleId
  targetEvent?: PropertyEventId
  targetAddition?: PropertyAdditionId
  targetLighting?: PropertyLightingId
  /** Optional flag to open the Before/After Compare slider automatically (e.g. Kitchen Remodel ROI) */
  openCompare?: boolean
  titleByLanguage: Partial<Record<PropertyLanguageCode, string>> & { en: string }
  summaryByLanguage: Partial<Record<PropertyLanguageCode, string>> & { en: string }
  narrationByLanguage: Partial<Record<PropertyLanguageCode, PropertyRoomLocalizedTrack>> & {
    en: PropertyRoomLocalizedTrack
  }
}

export interface PropertyRoomOverviewClip {
  id: string
  label: string
  direction: CompassDirection
  imageUrl: string
  videoUrl?: string | null
  durationSec?: number
}

export interface PropertyRoom {
  id: string
  name: string
  roomType: PropertyRoomType
  orderIndex: number
  description?: string
  renovationEstimateUsd?: number | null
  anchorDirection: CompassDirection
  perspectives: Record<CompassDirection, PropertyPerspective>
  narrationAudioUrl?: string | null
  narrationScript?: string | null
  /** Localized voiceover narration (English, Spanish, Japanese, Thai) */
  narrationByLanguage?: Partial<Record<PropertyLanguageCode, PropertyRoomLocalizedTrack>>
  /** Localized in-scene agent lip-sync presenter tracks (video + fallback poster + audio) */
  agentSyncByLanguage?: Partial<Record<PropertyLanguageCode, PropertyRoomLocalizedTrack>>
  /** Interactive deep-dive feature, amenity, neighborhood & school chapters inside this space */
  highlights?: PropertyRoomHighlight[]
  /** Optional 3-to-10 architectural room-panning clips sequenced across this space's 30s-60s overview */
  overviewClips?: PropertyRoomOverviewClip[]
  /** Target overview duration in seconds (typically 30s-60s) before live media metadata overrides it */
  overviewTargetDurationSec?: number
  /** Optional room-level Nano Banana 3 seamless 2:1 equirectangular 360° room view (4K/8K) */
  panorama360Url?: string | null
  /** Optional room-level Nano Banana 3 metric depth map for 3D depth parallax */
  depthMapUrl?: string | null
  /** First-class True-Space 360° Room Pack (As-Is Reality Master + pixel-locked decor layers + 3D portals + keyframes) */
  room360?: PropertyRoom360Pack | null
  /** Optional real uploaded walkthrough/exterior video clip for this space */
  realIntroVideoUrl?: string | null
  /** Optional real on-camera listing agent walkthrough clip (replaces AI avatar when provided) */
  realAgentVideoUrl?: string | null
}

export interface PropertyTourDTO {
  id: string
  userId: string
  producerProfileId: string | null
  slug: string
  title: string
  propertyAddress: string | null
  propertySpecs: PropertySpecs
  status: PropertyTourStatus
  hostingTier: PropertyHostingTier
  /** Delivery format: Stills + Audio Only (lower cost, faster) vs Full Motion Video */
  deliveryMode?: PropertyTourDeliveryMode
  monthlyHostingCredits: number
  publishedAt: string | null
  hostingRenewedAt: string | null
  branding: PropertyBranding
  defaultRoomId: string | null
  availableStyles: PropertyStyleId[]
  availableLighting: PropertyLightingId[]
  availableLifestyles: PropertyLifestyleId[]
  availableEvents?: PropertyEventId[]
  availableAdditions?: PropertyAdditionId[]
  availableLanguages?: PropertyLanguageCode[]
  musicTracks?: PropertyMusicTrack[]
  rooms: PropertyRoom[]
  viewCount: number
  leadCount: number
  totalGenerationCredits: number
  createdAt: string
  updatedAt: string
}

export interface PropertyOptionPreset<T extends string> {
  id: T
  label: string
  shortLabel: string
  promptGuidance: string
}

export const PROPERTY_STYLE_PRESETS: readonly PropertyOptionPreset<PropertyStyleId>[] = [
  {
    id: 'as_is',
    label: 'Original (As-Is)',
    shortLabel: 'Original',
    promptGuidance: 'Preserve original architecture, finishes, and existing furnishings exactly; subtle clean photographic exposure only.',
  },
  {
    id: 'vacant_declutter',
    label: 'Virtual Declutter (Empty)',
    shortLabel: 'Decluttered',
    promptGuidance: 'Virtual declutter only: cleanly remove movable furniture, clutter, boxes, personal items, and loose rugs while faithfully reconstructing the underlying existing flooring, baseboards, and walls. Keep ALL walls, windows, doors, exterior views, ceiling, and permanent fixtures 100% unchanged.',
  },
  {
    id: 'modern_coastal',
    label: 'Modern Coastal',
    shortLabel: 'Coastal',
    promptGuidance: 'Modern coastal virtual staging decor: airy organic linen sectional sofa, light woven jute rug, pale oak coffee table, coastal ceramic accents, minimal linen drapery, warm brass table lamps. Preserve existing walls, windows, ceiling, and architectural layout.',
  },
  {
    id: 'warm_transitional',
    label: 'Warm Transitional',
    shortLabel: 'Transitional',
    promptGuidance: 'Warm transitional virtual staging decor: tailored neutral upholstered seating, walnut accent tables, textured wool area rug, framed neutral artwork, sculptural bronze floor and table lamps. Preserve existing walls, windows, ceiling, and architectural layout.',
  },
  {
    id: 'chefs_remodel',
    label: "Chef's Remodel",
    shortLabel: 'Remodel',
    promptGuidance: 'Conceptual architectural remodel vision: waterfall quartzite island, custom inset rift-sawn oak cabinetry, integrated panel-ready appliances, statement architectural lighting, bespoke millwork while preserving structural window openings and room footprint.',
  },
  {
    id: 'luxury_contemporary',
    label: 'Luxury Contemporary',
    shortLabel: 'Contemporary',
    promptGuidance: 'Luxury contemporary virtual staging decor: low-profile Italian designer modular seating, travertine plinth coffee table, monochrome gallery art, crisp architectural floor lamps, refined minimalist accessories. Preserve existing walls, windows, and layout.',
  },
  {
    id: 'scandinavian_minimal',
    label: 'Scandinavian Minimal',
    shortLabel: 'Scandi',
    promptGuidance: 'Scandinavian minimal virtual staging decor: light birch and bouclé lounge seating, soft cream textured rug, warm ceramic vessels, clean uncluttered surfaces, soft natural linen curtains. Preserve existing architecture, flooring, and window views.',
  },
  {
    id: 'mediterranean_villa',
    label: 'Mediterranean Villa',
    shortLabel: 'Villa',
    promptGuidance: 'Mediterranean villa virtual staging decor: slipcovered warm ivory linen seating, rustic reclaimed wood tables, woven terracotta and natural fiber textiles, potted indoor olive tree, hammered bronze accents. Preserve existing structural walls and windows.',
  },
  {
    id: 'japandi_zen',
    label: 'Organic Japandi',
    shortLabel: 'Japandi',
    promptGuidance: 'Organic Japandi virtual staging decor: low-profile sculptural pale oak furniture, natural bouclé and linen cushions, textured handmade ceramic pottery, woven neutral rug, serene uncluttered minimalist styling. Preserve existing room architecture and windows.',
  },
  {
    id: 'old_money_estate',
    label: 'European Estate',
    shortLabel: 'European',
    promptGuidance: 'Timeless European estate virtual staging decor: tailored velvet and heirloom linen seating, antique brass accents, classical framed oil art, marble-topped side tables, hand-knotted muted Persian rug. Preserve existing structural architecture and windows.',
  },
] as const

export function getPropertyStyleTier(style: PropertyStyleId): Property360LayerTier {
  if (style === 'as_is') return 'as_is'
  if (style === 'vacant_declutter') return 'declutter'
  if (style === 'chefs_remodel') return 'remodel_concept'
  return 'virtual_staging'
}

export function getDefaultDisclosureForTier(tier: Property360LayerTier): string {
  switch (tier) {
    case 'as_is':
      return 'Verified Real Capture · Unaltered Property Geometry'
    case 'declutter':
      return 'Virtually Decluttered · Existing Architecture Unchanged'
    case 'remodel_concept':
      return 'Conceptual Renovation Vision · Architectural Remodel Preview'
    case 'virtual_staging':
    default:
      return 'Virtually Staged · Decor & Furnishings Only · Structure Unchanged'
  }
}

export interface RoomSourcePhotoEntry {
  direction: CompassDirection
  clockwiseIndex: number
  angleLabel: string
  label: string
  url: string
}

const CLOCKWISE_ANGLE_LABELS: Record<CompassDirection, string> = {
  N: '0° Front (Hero)',
  E: '+90° Right Wall',
  S: '180° Rear Wall',
  W: '-90° Left Wall',
}

/**
 * Extract the ordered list of real uploaded customer source photos for a room
 * (used for 4-photo -> 360° synthesis and California AB 723 / MLS original photo inspection).
 */
export function getRoomSourcePhotos(room: PropertyRoom | undefined | null): RoomSourcePhotoEntry[] {
  if (!room?.perspectives) return []
  const result: RoomSourcePhotoEntry[] = []
  COMPASS_DIRECTIONS.forEach((dir, idx) => {
    const p = room.perspectives[dir]
    if (p?.originalImageUrl) {
      result.push({
        direction: dir,
        clockwiseIndex: idx,
        angleLabel: CLOCKWISE_ANGLE_LABELS[dir],
        label: p.label || CLOCKWISE_ANGLE_LABELS[dir],
        url: p.originalImageUrl,
      })
    }
  })
  return result
}

/**
 * Resolve the active 360° panorama layer for a room given buyer toggles,
 * preferring first-class `room.room360` layers with full fallback to legacy `panorama360Url`.
 */
export function resolveRoom360ActiveLayer(
  room: PropertyRoom | undefined | null,
  selection: {
    style: PropertyStyleId
    lighting?: PropertyLightingId
    showOriginal?: boolean
    activeLayerId?: string | null
  },
  fallbackVariantPanoramaUrl?: string | null
): {
  panoramaUrl: string | null
  asIsPanoramaUrl: string | null
  activeLayer: PropertyRoom360DecorLayer | null
  allLayers: PropertyRoom360DecorLayer[]
  isOriginal: boolean
  isVirtuallyModified: boolean
  disclosureLabel: string
} {
  if (!room) {
    return {
      panoramaUrl: null,
      asIsPanoramaUrl: null,
      activeLayer: null,
      allLayers: [],
      isOriginal: true,
      isVirtuallyModified: false,
      disclosureLabel: getDefaultDisclosureForTier('as_is'),
    }
  }

  const pack = room.room360
  const layers = pack?.decorLayers ?? []
  const asIsLayer = layers.find((l) => l.tier === 'as_is' || l.style === 'as_is') ?? null
  const asIsPanoramaUrl = pack?.asIsMasterUrl || asIsLayer?.panoramaUrl || null

  // Build synthetic As-Is layer if asIsMasterUrl exists without an explicit decorLayers entry
  const allLayers: PropertyRoom360DecorLayer[] = [...layers]
  if (asIsPanoramaUrl && !asIsLayer) {
    allLayers.unshift({
      id: `${room.id}-as-is-master`,
      style: 'as_is',
      lighting: 'daylight',
      tier: 'as_is',
      label: 'Real Room (As-Is)',
      panoramaUrl: asIsPanoramaUrl,
      seamHealed: Boolean(pack?.seamHealed),
      seamL1Delta: pack?.seamL1Delta ?? null,
      isVirtuallyModified: false,
      disclosureLabel: getDefaultDisclosureForTier('as_is'),
      generatedAt: pack?.asIsApprovedAt || new Date(0).toISOString(),
    })
  }

  if (selection.showOriginal || selection.style === 'as_is') {
    const resolvedAsIs = allLayers.find((l) => l.tier === 'as_is' || l.style === 'as_is') ?? null
    if (resolvedAsIs) {
      return {
        panoramaUrl: resolvedAsIs.panoramaUrl,
        asIsPanoramaUrl: resolvedAsIs.panoramaUrl,
        activeLayer: resolvedAsIs,
        allLayers,
        isOriginal: true,
        isVirtuallyModified: false,
        disclosureLabel: resolvedAsIs.disclosureLabel,
      }
    }
  }

  if (selection.activeLayerId) {
    const byId = allLayers.find((l) => l.id === selection.activeLayerId)
    if (byId) {
      return {
        panoramaUrl: byId.panoramaUrl,
        asIsPanoramaUrl,
        activeLayer: byId,
        allLayers,
        isOriginal: byId.tier === 'as_is' || !byId.isVirtuallyModified,
        isVirtuallyModified: byId.isVirtuallyModified,
        disclosureLabel: byId.disclosureLabel,
      }
    }
  }

  // Exact style + lighting match
  const exact = allLayers.find(
    (l) =>
      l.style === selection.style &&
      (!selection.lighting || l.lighting === selection.lighting)
  )
  if (exact) {
    return {
      panoramaUrl: exact.panoramaUrl,
      asIsPanoramaUrl,
      activeLayer: exact,
      allLayers,
      isOriginal: exact.tier === 'as_is' || !exact.isVirtuallyModified,
      isVirtuallyModified: exact.isVirtuallyModified,
      disclosureLabel: exact.disclosureLabel,
    }
  }

  // Style-only match
  const byStyle = allLayers.find((l) => l.style === selection.style)
  if (byStyle) {
    return {
      panoramaUrl: byStyle.panoramaUrl,
      asIsPanoramaUrl,
      activeLayer: byStyle,
      allLayers,
      isOriginal: byStyle.tier === 'as_is' || !byStyle.isVirtuallyModified,
      isVirtuallyModified: byStyle.isVirtuallyModified,
      disclosureLabel: byStyle.disclosureLabel,
    }
  }

  // Fallback to As-Is master, then legacy variant / room panorama360Url
  if (asIsPanoramaUrl) {
    const masterLayer = allLayers[0] ?? null
    return {
      panoramaUrl: asIsPanoramaUrl,
      asIsPanoramaUrl,
      activeLayer: masterLayer,
      allLayers,
      isOriginal: true,
      isVirtuallyModified: false,
      disclosureLabel: masterLayer?.disclosureLabel ?? getDefaultDisclosureForTier('as_is'),
    }
  }

  const legacyUrl = fallbackVariantPanoramaUrl || room.panorama360Url || null
  if (legacyUrl) {
    return {
      panoramaUrl: legacyUrl,
      asIsPanoramaUrl: null,
      activeLayer: null,
      allLayers,
      isOriginal: false,
      isVirtuallyModified: true,
      disclosureLabel: getDefaultDisclosureForTier('virtual_staging'),
    }
  }

  return {
    panoramaUrl: null,
    asIsPanoramaUrl: null,
    activeLayer: null,
    allLayers: [],
    isOriginal: true,
    isVirtuallyModified: false,
    disclosureLabel: getDefaultDisclosureForTier('as_is'),
  }
}

export const PROPERTY_EVENT_PRESETS: readonly PropertyOptionPreset<PropertyEventId>[] = [
  {
    id: 'none',
    label: 'No Event',
    shortLabel: 'Quiet Space',
    promptGuidance: 'Empty of people; pure architectural staging without event activity.',
  },
  {
    id: 'family_gathering',
    label: 'Family Gathering',
    shortLabel: 'Family Gathering',
    promptGuidance: 'Warm Sunday multi-generational family gathering relaxing naturally across the seating and hearth, golden sunlight, joyful authentic everyday home life.',
  },
  {
    id: 'cocktail_party',
    label: 'Sunset Cocktail Party',
    shortLabel: 'Cocktail Party',
    promptGuidance: 'Upscale twilight cocktail party with stylishly dressed guests mingling with champagne flutes, warm candlelit surfaces, glowing recessed and patio lights, effortless luxury hosting.',
  },
  {
    id: 'private_dinner',
    label: 'Private Chef Dinner',
    shortLabel: 'Chef Dinner',
    promptGuidance: 'Intimate private chef dinner party around a beautifully set long table with tapered candles, crystal stemware, floral runner, and guests enjoying evening conversation.',
  },
  {
    id: 'holiday_celebration',
    label: 'Holiday Celebration',
    shortLabel: 'Holiday Party',
    promptGuidance: 'Elegant tastefully decorated holiday celebration with warm white garlands, glowing fireplace, champagne toast, and festive architectural warmth.',
  },
] as const

export interface PropertyAdditionPreset extends PropertyOptionPreset<PropertyAdditionId> {
  estimatedCostUsd?: number
  estimatedCostMinUsd?: number
  estimatedCostMaxUsd?: number
  estimatedCostRange?: string
}

export const PROPERTY_ADDITION_PRESETS: readonly PropertyAdditionPreset[] = [
  {
    id: 'none',
    label: 'Existing Footprint',
    shortLabel: 'Existing',
    promptGuidance: 'No structural additions; preserve existing room footprint and boundaries.',
  },
  {
    id: 'wine_cellar_bar',
    label: '+ Glass Wine Wall & Bar',
    shortLabel: '+ Wine Bar (Est. $40K–$60K)',
    estimatedCostUsd: 48000,
    estimatedCostMinUsd: 40000,
    estimatedCostMaxUsd: 60000,
    estimatedCostRange: 'Est. $40K–$60K',
    promptGuidance: 'Architectural addition: floor-to-ceiling frameless glass climate-controlled wine cellar wall with backlit oak racking alongside a stone wet bar and unlacquered brass fixtures.',
  },
  {
    id: 'outdoor_kitchen',
    label: '+ Pergola & Outdoor Kitchen',
    shortLabel: '+ Outdoor Kitchen (Est. $55K–$85K)',
    estimatedCostUsd: 68000,
    estimatedCostMinUsd: 55000,
    estimatedCostMaxUsd: 85000,
    estimatedCostRange: 'Est. $55K–$85K',
    promptGuidance: 'Architectural addition: custom cedar slatted pergola shading a built-in stainless grill island, quartzite bar seating, pizza oven, and warm string lighting.',
  },
  {
    id: 'glass_sunroom',
    label: '+ Glass Sunroom Pavilion',
    shortLabel: '+ Glass Sunroom (Est. $80K–$120K)',
    estimatedCostUsd: 95000,
    estimatedCostMinUsd: 80000,
    estimatedCostMaxUsd: 120000,
    estimatedCostRange: 'Est. $80K–$120K',
    promptGuidance: 'Architectural addition: steel-and-glass conservatory sunroom extension with skylights and retractable pocket doors blending interior living into the garden.',
  },
  {
    id: 'infinity_pool',
    label: '+ Infinity Pool & Fire Lounge',
    shortLabel: '+ Pool & Firepit (Est. $110K–$150K)',
    estimatedCostUsd: 125000,
    estimatedCostMinUsd: 110000,
    estimatedCostMaxUsd: 150000,
    estimatedCostRange: 'Est. $110K–$150K',
    promptGuidance: 'Architectural addition: zero-edge infinity pool and integrated spa with glowing underwater lighting, travertine coping, and sunken cedar firepit lounge.',
  },
  {
    id: 'adu_casita',
    label: '+ Detached Guest Casita / ADU',
    shortLabel: '+ Guest Casita (Est. $165K–$220K)',
    estimatedCostUsd: 185000,
    estimatedCostMinUsd: 165000,
    estimatedCostMaxUsd: 220000,
    estimatedCostRange: 'Est. $165K–$220K',
    promptGuidance: 'Architectural addition: sleek detached modern coastal Guest Casita / ADU pavilion with cedar soffits, retractable black-framed glass walls, and private lounge terrace.',
  },
] as const

export const PROPERTY_AUTO_PREP_PRESETS: readonly {
  id: PropertyAutoPrepPresetId
  label: string
  shortLabel: string
  description: string
  disclosureLabel: string
  isVirtuallyModified: boolean
  promptGuidance: string
}[] = [
  {
    id: 'mls_hdr_prep',
    label: 'MLS Auto-HDR & Cleanup',
    shortLabel: 'Auto-HDR Prep',
    description: 'Straightens vertical lines, balances bright window exposure, lifts dark shadows, and removes cords/trash/personal clutter while keeping the real room 100% intact.',
    disclosureLabel: 'Photo Enhanced · Lighting & Clutter Cleanup',
    isVirtuallyModified: true,
    promptGuidance:
      'Architectural MLS photo enhancement: straighten tilted vertical wall and doorframe lines, apply balanced natural HDR exposure pulling detail into bright windows and dark corners, clean white balance, remove unsightly floor cords, trash cans, tissue boxes, and minor countertop clutter while preserving every permanent wall, floor, window, exterior view, and main furniture piece identically.',
  },
  {
    id: 'blue_sky_replace',
    label: 'Sunny Blue Sky Replace',
    shortLabel: 'Blue Sky',
    description: 'Replaces overcast/grey skies with crisp natural blue sky and soft sunlight while keeping rooflines, trees, and architecture untouched.',
    disclosureLabel: 'Photo Enhanced · Sky Replacement',
    isVirtuallyModified: true,
    promptGuidance:
      'Replace only the overcast or blown-out exterior sky with a crisp natural sunny blue sky with light wispy clouds and matching natural sunlight balance. Preserve all rooflines, gutters, trees, landscaping, siding, driveways, and architectural structures pixel-for-pixel.',
  },
  {
    id: 'day_to_dusk',
    label: 'Day-to-Dusk Twilight',
    shortLabel: 'Day-to-Dusk',
    description: 'Transforms daytime exterior captures into magazine-grade golden-hour twilight with warm glowing interior windows.',
    disclosureLabel: 'Digitally Enhanced · Virtual Twilight',
    isVirtuallyModified: true,
    promptGuidance:
      'Convert this daytime architectural exterior into a photorealistic magazine-grade dusk twilight photograph with deep sapphire-and-amber sunset sky, warm golden interior lighting glowing naturally through every window, and subtle exterior sconce illumination. Lock every architectural facade line, roof, window frame, and tree identically.',
  },
  {
    id: 'declutter_still',
    label: '2D MLS Virtual Declutter',
    shortLabel: '2D Declutter',
    description: 'Removes messy tenant furniture and boxes from raw 2D listing stills to reveal clean floors, walls, and spacious proportions.',
    disclosureLabel: 'Virtually Decluttered · Empty Room Visualization',
    isVirtuallyModified: true,
    promptGuidance:
      'Virtually declutter and empty this room of all movable furniture, boxes, clothes, clutter, and personal items so buyers see clean floors, baseboards, walls, windows, and true room proportions. Keep all permanent architectural walls, cabinetry, appliances, lighting fixtures, doors, windows, and outdoor views 100% unchanged.',
  },
] as const

export const PROPERTY_LIVING_EXPERIENCE_PRESETS: readonly {
  id: PropertyLivingExperiencePresetId
  category: PropertyRoom360LivingExperience['category']
  eventId?: PropertyEventId
  label: string
  shortLabel: string
  summary: string
  veoPrompt: string
}[] = [
  {
    id: 'family_gathering',
    category: 'family',
    eventId: 'family_gathering',
    label: 'Family Gathering',
    shortLabel: 'Family Gathering',
    summary: 'Warm multi-generational family conversation and relaxed indoor-outdoor flow grounded to this exact room.',
    veoPrompt:
      'Warm sunlit real estate lifestyle motion video anchored strictly to this exact room architecture, walls, flooring, ceiling, and windows. A welcoming multi-generational family gathers happily together chatting and smiling comfortably in the space. Gentle slow architectural camera push-in, natural realistic daylight, photorealistic cinema quality, zero text or watermarks.',
  },
  {
    id: 'sunset_cocktail_party',
    category: 'entertaining',
    eventId: 'cocktail_party',
    label: 'Sunset Cocktail Party',
    shortLabel: 'Cocktail Party',
    summary: 'Golden-hour entertaining vignette with small groups of friends enjoying drinks in this exact space.',
    veoPrompt:
      'Golden-hour luxury real estate entertaining video anchored strictly to this exact room architecture, walls, ceiling, and windows. A stylish small group of friends in evening casual attire mingle warmly holding wine glasses as warm sunset sunlight pours through the windows. Smooth subtle handheld cinema glide, photorealistic, zero text or watermarks.',
  },
  {
    id: 'private_dinner',
    category: 'entertaining',
    eventId: 'private_dinner',
    label: 'Private Evening Dinner',
    shortLabel: 'Private Dinner',
    summary: 'Intimate evening cooking and candlelit entertaining grounded to the room cabinetry and lighting.',
    veoPrompt:
      'Intimate evening lifestyle video anchored strictly to this exact room architecture, cabinetry, countertops, and layout. A couple and close friends prepare a gourmet dinner together, pouring wine and laughing softly under warm pendant lighting. Gentle slow dolly motion, natural realism, zero text or watermarks.',
  },
  {
    id: 'morning_coffee',
    category: 'private_enjoyment',
    label: 'Morning Coffee Enjoyment',
    shortLabel: 'Morning Coffee',
    summary: 'Peaceful sunlit morning coffee moment highlighting light, calm, and everyday livability.',
    veoPrompt:
      'Peaceful morning lifestyle motion video anchored strictly to this exact space, railing/windows, flooring, and view. A resident relaxes quietly sipping a warm mug of morning coffee as gentle golden sunrise light shifts across the room and trees sway lightly outside. Slow calm cinema push-in, photorealistic, zero text or watermarks.',
  },
  {
    id: 'home_office',
    category: 'private_enjoyment',
    label: 'Sunlit Remote Work Flow',
    shortLabel: 'Work From Home',
    summary: 'Calm executive work-from-home atmosphere showcasing daylight and acoustic tranquility.',
    veoPrompt:
      'Calm sunlit work-from-home lifestyle video anchored strictly to this exact room architecture, windows, and flooring. A remote professional works serenely with a laptop and coffee cup in soft natural daylight streaming through the window. Slow smooth architectural pan, photorealistic, zero text or watermarks.',
  },
  {
    id: 'weekend_relaxation',
    category: 'family',
    label: 'Weekend Living Motion',
    shortLabel: 'Weekend Living',
    summary: 'Relaxed everyday weekend enjoyment showing real comfort and natural scale.',
    veoPrompt:
      'Authentic sunlit weekend living video anchored strictly to this exact room architecture, windows, flooring, and layout. A smiling couple relaxes comfortably on the sofa with warm coffee mugs chatting effortlessly in bright natural afternoon light. Gentle slow cinema glide, photorealistic, zero text or watermarks.',
  },
] as const

export const PROPERTY_LANGUAGE_PRESETS: readonly {
  code: PropertyLanguageCode
  label: string
  nativeLabel: string
  speechLang: string
  edgeVoice: string
  regionTag: string
  rtl?: boolean
}[] = [
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    speechLang: 'en-US',
    edgeVoice: 'en-US-AriaNeural',
    regionTag: 'US · UK · AU',
  },
  {
    code: 'es',
    label: 'Spanish',
    nativeLabel: 'Español',
    speechLang: 'es-ES',
    edgeVoice: 'es-ES-ElviraNeural',
    regionTag: 'ES · LATAM',
  },
  {
    code: 'ja',
    label: 'Japanese',
    nativeLabel: '日本語',
    speechLang: 'ja-JP',
    edgeVoice: 'ja-JP-NanamiNeural',
    regionTag: 'JP',
  },
  {
    code: 'th',
    label: 'Thai',
    nativeLabel: 'ภาษาไทย',
    speechLang: 'th-TH',
    edgeVoice: 'th-TH-PremwadeeNeural',
    regionTag: 'TH · APAC',
  },
  {
    code: 'zh',
    label: 'Mandarin Chinese',
    nativeLabel: '中文',
    speechLang: 'zh-CN',
    edgeVoice: 'zh-CN-XiaoxiaoNeural',
    regionTag: 'CN · HK · SG',
  },
  {
    code: 'ar',
    label: 'Arabic',
    nativeLabel: 'العربية',
    speechLang: 'ar-AE',
    edgeVoice: 'ar-AE-FatimaNeural',
    regionTag: 'UAE · MENA',
    rtl: true,
  },
  {
    code: 'fr',
    label: 'French',
    nativeLabel: 'Français',
    speechLang: 'fr-FR',
    edgeVoice: 'fr-FR-DeniseNeural',
    regionTag: 'FR · CH · CA',
  },
  {
    code: 'de',
    label: 'German',
    nativeLabel: 'Deutsch',
    speechLang: 'de-DE',
    edgeVoice: 'de-DE-KatjaNeural',
    regionTag: 'DE · AT · CH',
  },
  {
    code: 'ko',
    label: 'Korean',
    nativeLabel: '한국어',
    speechLang: 'ko-KR',
    edgeVoice: 'ko-KR-SunHiNeural',
    regionTag: 'KR',
  },
  {
    code: 'pt',
    label: 'Portuguese',
    nativeLabel: 'Português',
    speechLang: 'pt-BR',
    edgeVoice: 'pt-BR-FranciscaNeural',
    regionTag: 'PT · BR',
  },
  {
    code: 'ru',
    label: 'Russian',
    nativeLabel: 'Русский',
    speechLang: 'ru-RU',
    edgeVoice: 'ru-RU-SvetlanaNeural',
    regionTag: 'RU · CIS',
  },
] as const

export const PROPERTY_LIGHTING_PRESETS: readonly PropertyOptionPreset<PropertyLightingId>[] = [
  {
    id: 'daylight',
    label: 'Bright Daylight',
    shortLabel: 'Daylight',
    promptGuidance: 'Crisp natural mid-morning sunlight streaming through windows, clean airy color balance, soft realistic architectural shadows.',
  },
  {
    id: 'golden_hour',
    label: 'Golden Hour',
    shortLabel: 'Golden Hour',
    promptGuidance: 'Warm late-afternoon golden-hour sun casting rich amber light beams across floors and walls, soft inviting luxury glow.',
  },
  {
    id: 'twilight',
    label: 'Blue-Hour Twilight',
    shortLabel: 'Twilight',
    promptGuidance: 'Dramatic blue-hour twilight sky outside with warm 2700K architectural interior lighting, glowing sconces, illuminated landscape and pool water.',
  },
] as const

export const PROPERTY_LIFESTYLE_PRESETS: readonly PropertyOptionPreset<PropertyLifestyleId>[] = [
  {
    id: 'architectural',
    label: 'Architectural Clean',
    shortLabel: 'Architectural',
    promptGuidance: 'Magazine-grade architectural photography with no people; staged furniture, fresh botanicals, spotless surfaces.',
  },
  {
    id: 'quiet_morning',
    label: 'Quiet Morning',
    shortLabel: 'Morning',
    promptGuidance: 'Lived-in luxury morning ambiance: artisan coffee service on counter, open architectural book, sunlit linens, peaceful serene atmosphere.',
  },
  {
    id: 'entertaining',
    label: 'Evening Entertaining',
    shortLabel: 'Entertaining',
    promptGuidance: 'Upscale twilight entertaining ambiance: softly lit dinner table or outdoor lounge with warm candlelight, glassware, glowing fire feature, inviting celebration mood.',
  },
  {
    id: 'family_gathering',
    label: 'Family Living',
    shortLabel: 'Family',
    promptGuidance: 'Warm welcoming multi-generational home atmosphere: cozy throws, set dining table, warm illuminated living spaces evoking effortless everyday comfort.',
  },
] as const

export const PROPERTY_ROOM_TYPE_LABELS: Record<PropertyRoomType, string> = {
  exterior: 'Exterior & Curb Appeal',
  foyer: 'Entry & Foyer',
  living: 'Great Room / Living',
  kitchen: 'Kitchen',
  dining: 'Dining Room',
  primary_suite: 'Primary Suite',
  bedroom: 'Bedroom',
  bathroom: 'Primary Bath / Spa',
  backyard_pool: 'Backyard & Pool Terrace',
  office: 'Home Office / Studio',
  amenity: 'Home Features & Smart Systems',
  neighborhood: 'Neighborhood & Amenities',
  schools: 'Schools & Community',
  other: 'Additional Space',
}

export function createEmptyPerspectives(): Record<CompassDirection, PropertyPerspective> {
  return {
    N: { direction: 'N', label: 'North View (Anchor)', originalImageUrl: null, variants: [], transitionToNextVideoUrl: null },
    E: { direction: 'E', label: 'East View', originalImageUrl: null, variants: [], transitionToNextVideoUrl: null },
    S: { direction: 'S', label: 'South View', originalImageUrl: null, variants: [], transitionToNextVideoUrl: null },
    W: { direction: 'W', label: 'West View', originalImageUrl: null, variants: [], transitionToNextVideoUrl: null },
  }
}

export function createDefaultRoom(args: {
  id: string
  name: string
  roomType: PropertyRoomType
  orderIndex: number
  description?: string
  renovationEstimateUsd?: number | null
}): PropertyRoom {
  return {
    id: args.id,
    name: args.name,
    roomType: args.roomType,
    orderIndex: args.orderIndex,
    description: args.description,
    renovationEstimateUsd: args.renovationEstimateUsd ?? null,
    anchorDirection: 'N',
    perspectives: createEmptyPerspectives(),
    narrationAudioUrl: null,
    narrationScript: null,
  }
}

export function getNextClockwiseDirection(dir: CompassDirection): CompassDirection {
  const idx = COMPASS_DIRECTIONS.indexOf(dir)
  return COMPASS_DIRECTIONS[(idx + 1) % COMPASS_DIRECTIONS.length]
}

export function getPrevClockwiseDirection(dir: CompassDirection): CompassDirection {
  const idx = COMPASS_DIRECTIONS.indexOf(dir)
  return COMPASS_DIRECTIONS[(idx - 1 + COMPASS_DIRECTIONS.length) % COMPASS_DIRECTIONS.length]
}

/**
 * Resolve the best matching asset URL for a room perspective given active toggles.
 */
export function resolvePerspectiveAsset(
  perspective: PropertyPerspective | undefined,
  selection: {
    style: PropertyStyleId
    lighting: PropertyLightingId
    lifestyle: PropertyLifestyleId
    event?: PropertyEventId
    addition?: PropertyAdditionId
    showOriginal?: boolean
  }
): {
  imageUrl: string | null
  motionVideoUrl: string | null
  variant: PropertyVariantAsset | null
  isOriginal: boolean
  isVirtuallyModified: boolean
} {
  if (!perspective) {
    return {
      imageUrl: null,
      motionVideoUrl: null,
      variant: null,
      isOriginal: true,
      isVirtuallyModified: false,
    }
  }

  const wantedEvent: PropertyEventId = selection.event ?? 'none'
  const wantedAddition: PropertyAdditionId = selection.addition ?? 'none'

  if (selection.showOriginal) {
    if (perspective.originalImageUrl) {
      return {
        imageUrl: perspective.originalImageUrl,
        motionVideoUrl: null,
        variant: null,
        isOriginal: true,
        isVirtuallyModified: false,
      }
    }
  }

  // 0a. If user actively toggled a specific Architectural Addition, prioritize exact addition variant
  if (wantedAddition !== 'none') {
    const exactAddition = perspective.variants.find(
      (v) => (v.addition ?? 'none') === wantedAddition
    )
    if (exactAddition) {
      return {
        imageUrl: exactAddition.imageUrl,
        motionVideoUrl: exactAddition.motionVideoUrl ?? null,
        variant: exactAddition,
        isOriginal: false,
        isVirtuallyModified: exactAddition.isVirtuallyModified,
      }
    }
  }

  // 0b. If user actively toggled an Event (Family Gathering, Cocktail Party, etc.), prioritize exact event variant
  if (wantedEvent !== 'none') {
    const exactEvent = perspective.variants.find(
      (v) => (v.event ?? 'none') === wantedEvent
    )
    if (exactEvent) {
      return {
        imageUrl: exactEvent.imageUrl,
        motionVideoUrl: exactEvent.motionVideoUrl ?? null,
        variant: exactEvent,
        isOriginal: false,
        isVirtuallyModified: exactEvent.isVirtuallyModified,
      }
    }
  }

  if (selection.style === 'as_is' && wantedAddition === 'none' && wantedEvent === 'none') {
    const exactAsIs = perspective.variants.find(
      (v) =>
        v.style === 'as_is' &&
        v.lighting === selection.lighting &&
        v.lifestyle === selection.lifestyle &&
        (v.event ?? 'none') === 'none' &&
        (v.addition ?? 'none') === 'none'
    )
    if (exactAsIs) {
      return {
        imageUrl: exactAsIs.imageUrl,
        motionVideoUrl: exactAsIs.motionVideoUrl ?? null,
        variant: exactAsIs,
        isOriginal: false,
        isVirtuallyModified: exactAsIs.isVirtuallyModified,
      }
    }
    if (perspective.originalImageUrl) {
      return {
        imageUrl: perspective.originalImageUrl,
        motionVideoUrl: null,
        variant: null,
        isOriginal: true,
        isVirtuallyModified: false,
      }
    }
  }

  // Prefer base (non-event, non-addition) variants when user selected no event & no addition
  const baseVariants = perspective.variants.filter(
    (v) => (v.event ?? 'none') === 'none' && (v.addition ?? 'none') === 'none'
  )
  const pool = baseVariants.length > 0 ? baseVariants : perspective.variants

  // 1. Exact match on Style + Lighting + Lifestyle
  const exact = pool.find(
    (v) =>
      v.style === selection.style &&
      v.lighting === selection.lighting &&
      v.lifestyle === selection.lifestyle
  )
  if (exact) {
    return {
      imageUrl: exact.imageUrl,
      motionVideoUrl: exact.motionVideoUrl ?? null,
      variant: exact,
      isOriginal: false,
      isVirtuallyModified: exact.isVirtuallyModified,
    }
  }

  // 2. Match Style + Lighting (any lifestyle)
  const styleLighting = pool.find(
    (v) => v.style === selection.style && v.lighting === selection.lighting
  )
  if (styleLighting) {
    return {
      imageUrl: styleLighting.imageUrl,
      motionVideoUrl: styleLighting.motionVideoUrl ?? null,
      variant: styleLighting,
      isOriginal: false,
      isVirtuallyModified: styleLighting.isVirtuallyModified,
    }
  }

  // 3. Match Style only
  const styleOnly = pool.find((v) => v.style === selection.style)
  if (styleOnly) {
    return {
      imageUrl: styleOnly.imageUrl,
      motionVideoUrl: styleOnly.motionVideoUrl ?? null,
      variant: styleOnly,
      isOriginal: false,
      isVirtuallyModified: styleOnly.isVirtuallyModified,
    }
  }

  // 4. Fallback to first generated variant or original photo
  if (pool[0]) {
    const first = pool[0]
    return {
      imageUrl: first.imageUrl,
      motionVideoUrl: first.motionVideoUrl ?? null,
      variant: first,
      isOriginal: false,
      isVirtuallyModified: first.isVirtuallyModified,
    }
  }

  return {
    imageUrl: perspective.originalImageUrl,
    motionVideoUrl: null,
    variant: null,
    isOriginal: true,
    isVirtuallyModified: false,
  }
}
