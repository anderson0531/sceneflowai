/**
 * Property Tours — White-Label Hosting Monetization, Prompt Builder & Embed Helpers
 *
 * Dual monetization model:
 * 1. One-time creation credits (escrow-metered Gemini 3 Pro 2K plates + optional FTV motion transitions)
 * 2. Recurring monthly active-listing hosting: each tier includes active published listing slots;
 *    active listings above plan quota bill `EXTRA_ACTIVE_LISTING_MONTHLY_CREDITS` (150 cr/mo = $1.50/mo)
 *    while agencies retail white-label interactive hosting to brokerages at $29–$99/mo per listing.
 */

import {
  PROPERTY_ADDITION_PRESETS,
  PROPERTY_EVENT_PRESETS,
  PROPERTY_LIFESTYLE_PRESETS,
  PROPERTY_LIGHTING_PRESETS,
  PROPERTY_STYLE_PRESETS,
  PROPERTY_TOUR_DELIVERY_MODES,
  type CompassDirection,
  type CorePropertyLanguageCode,
  type PropertyAdditionId,
  type PropertyEventId,
  type PropertyLanguageCode,
  type PropertyLifestyleId,
  type PropertyLightingId,
  type PropertyRoom,
  type PropertyRoomLocalizedTrack,
  type PropertyStyleId,
  type PropertyTourDeliveryMode,
  type PropertyTourDTO,
} from './types'
import { getDemoMediaUrl, getOptionalDemoMediaUrl } from './demoMediaUrls'
import {
  buildDeepDiveDemoSpaces,
  buildRemoteExecutiveOfficeSpace,
  DEMO_ROOM_HIGHLIGHTS,
} from './demoDeepContent'
import {
  buildDemoAudioApiUrl,
  DEMO_PERSPECTIVE_NARRATION,
  DEMO_ROOM_THAI_NARRATION,
  type DemoRoomKey,
} from './tourNarration'
import {
  buildFlagshipShowcaseTourDTO,
  FLAGSHIP_TOUR_SLUGS,
  isFlagshipTourSlug,
} from './flagshipShowcase'
import {
  buildCondoShowcaseTourDTO,
  CONDO_TOUR_SLUGS,
  isCondoTourSlug,
} from './condoShowcase'

export const EXTRA_ACTIVE_LISTING_MONTHLY_CREDITS = 150 // $1.50/mo face value per extra active listing

export function estimatePropertyTourCredits(
  roomCount: number,
  deliveryMode: PropertyTourDeliveryMode
): {
  deliveryMode: PropertyTourDeliveryMode
  estimatedCredits: number
  estimatedComputeUsd: number
  turnaroundLabel: string
} {
  const safeRooms = Math.max(1, Math.round(roomCount))
  const spec =
    PROPERTY_TOUR_DELIVERY_MODES.find((m) => m.id === deliveryMode) ??
    PROPERTY_TOUR_DELIVERY_MODES[0]
  const estimatedCredits = safeRooms * spec.creditsPerRoomEstimate
  return {
    deliveryMode: spec.id,
    estimatedCredits,
    estimatedComputeUsd: Number((estimatedCredits * 0.01).toFixed(2)),
    turnaroundLabel: spec.turnaroundLabel,
  }
}

export const INCLUDED_ACTIVE_LISTINGS_BY_TIER: Record<string, number> = {
  free: 1,
  explorer: 1,
  trial: 1,
  hobbyist: 2,
  starter: 5,
  pro: 15,
  studio: 60,
  enterprise: 9999,
}

export function getIncludedActiveListingSlots(tierName?: string | null): number {
  const key = (tierName || 'explorer').trim().toLowerCase()
  return INCLUDED_ACTIVE_LISTINGS_BY_TIER[key] ?? 1
}

export function getCurrentBillingMonth(now: Date = new Date()): string {
  const year = now.getUTCFullYear()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${year}-${month}`
}

export function slugifyPropertyTitle(title: string, suffix?: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'property-tour'
  return suffix ? `${base}-${suffix}` : base
}

/**
 * Build cross-angle locked 360° architectural prompt for a room viewpoint.
 *
 * Uses camera-relative rotation from the Base Anchor Plate (`0° Base`, `90° right`, `180° opposite`,
 * `90° left`) rather than abstract compass labels alone, because image models understand relative
 * camera turns and frame-edge continuity far more accurately than cardinal North/East/South/West.
 *
 * Supports both workflows:
 * 1. Existing Property (`hasOriginalPhoto = true`): Grounds geometry in Reference Image 1 (real room photo)
 *    and locks materials/lighting to Reference Image 2 (approved Base Anchor plate).
 * 2. Pre-Construction / Visualization (`hasOriginalPhoto = false`, `hasAnchorReference = true`):
 *    Rotates the virtual camera 90° right / 180° opposite / 90° left directly from the Base Anchor plate
 *    so all 4 viewpoints form one continuous, physically consistent 360° room.
 */
export function buildPropertyPerspectivePrompt(args: {
  room: PropertyRoom
  direction: CompassDirection
  style: PropertyStyleId
  lighting: PropertyLightingId
  lifestyle: PropertyLifestyleId
  event?: PropertyEventId
  addition?: PropertyAdditionId
  isAnchor: boolean
  hasOriginalPhoto: boolean
  hasAnchorReference: boolean
  customInstructions?: string
}): string {
  const stylePreset =
    PROPERTY_STYLE_PRESETS.find((s) => s.id === args.style) ?? PROPERTY_STYLE_PRESETS[1]
  const lightingPreset =
    PROPERTY_LIGHTING_PRESETS.find((l) => l.id === args.lighting) ?? PROPERTY_LIGHTING_PRESETS[0]
  const lifestylePreset =
    PROPERTY_LIFESTYLE_PRESETS.find((ls) => ls.id === args.lifestyle) ?? PROPERTY_LIFESTYLE_PRESETS[0]
  const eventPreset = args.event && args.event !== 'none'
    ? PROPERTY_EVENT_PRESETS.find((e) => e.id === args.event)
    : undefined
  const additionPreset = args.addition && args.addition !== 'none'
    ? PROPERTY_ADDITION_PRESETS.find((a) => a.id === args.addition)
    : undefined

  // Compute camera rotation strictly relative to the room's anchor view (0° / +90° R / 180° / -90° L)
  const orderedDirs: CompassDirection[] = ['N', 'E', 'S', 'W']
  const anchorIdx = Math.max(0, orderedDirs.indexOf(args.room.anchorDirection ?? 'N'))
  const dirIdx = Math.max(0, orderedDirs.indexOf(args.direction))
  const relativeSteps = (dirIdx - anchorIdx + 4) % 4

  const cameraRelativeSpecs: Record<
    number,
    { summary: string; continuityCue: string }
  > = {
    0: {
      summary: 'View 1 — Base Anchor Perspective (0° straight ahead, primary hero framing)',
      continuityCue:
        'Establish the room’s signature flooring plank direction, ceiling beams/height, wall plaster tone, window mullion profile, and primary daylight direction.',
    },
    1: {
      summary: 'View 2 — Rotate camera 90 degrees to the right (+90° clockwise from the Base Anchor plate)',
      continuityCue:
        'Stand in the exact same center spot and rotate the camera 90 degrees to the right from the Base Anchor plate: the right edge of the Base Anchor view continues seamlessly onto the left edge of this frame, with primary window daylight entering from the left.',
    },
    2: {
      summary: 'View 3 — Turn camera 180 degrees directly opposite the Base Anchor plate',
      continuityCue:
        'Stand in the exact same center spot and turn the camera 180 degrees directly opposite the Base Anchor plate (looking back toward the rear/entry wall): primary window daylight from the Base Anchor plate is now directly behind the camera illuminating this wall cleanly.',
    },
    3: {
      summary: 'View 4 — Rotate camera 90 degrees to the left (-90° counter-clockwise from the Base Anchor plate)',
      continuityCue:
        'Stand in the exact same center spot and rotate the camera 90 degrees to the left from the Base Anchor plate: the left edge of the Base Anchor view continues seamlessly onto the right edge of this frame, with primary window daylight entering from the right.',
    },
  }

  const camSpec = cameraRelativeSpecs[relativeSteps] ?? cameraRelativeSpecs[0]

  const lines: string[] = [
    `Architectural luxury real estate photograph of the ${args.room.name} (${camSpec.summary}).`,
    `CAMERA PERSPECTIVE & 360° CONTINUITY: ${camSpec.continuityCue}`,
    `REDESIGN STYLE (${stylePreset.label}): ${stylePreset.promptGuidance}`,
    `LIGHTING (${lightingPreset.label}): ${lightingPreset.promptGuidance}`,
    `LIFESTYLE STAGING (${lifestylePreset.label}): ${lifestylePreset.promptGuidance}`,
  ]

  if (eventPreset) {
    lines.push(`LIVE EVENT SCENARIO (${eventPreset.label}): ${eventPreset.promptGuidance}`)
  }

  if (additionPreset) {
    lines.push(`ARCHITECTURAL ADDITION (${additionPreset.label}): ${additionPreset.promptGuidance}`)
  }

  if (args.hasOriginalPhoto) {
    lines.push(
      'ARCHITECTURAL GROUNDING (Reference Image 1 = real property photo of this wall): Strictly preserve the exact room geometry, window placements, ceiling height, walls, structural columns, doorways, and camera perspective from Reference Image 1. Do NOT invent non-existent rooms, move structural walls, or warp proportions.'
    )
  }

  if (!args.isAnchor && args.hasAnchorReference) {
    const anchorRefLabel = args.hasOriginalPhoto ? 'Reference Image 2' : 'Reference Image 1'
    lines.push(
      `CROSS-ANGLE CONTINUITY LOCK (${anchorRefLabel} = approved Base Anchor view of this exact same room): Rotate the camera cleanly relative to ${anchorRefLabel} (${camSpec.summary}). Match the exact flooring wood/stone material and plank direction, ceiling height and beam spacing, wall paint/plaster tone, cabinetry finish, countertop stone veining, hardware metal finish, and lighting color temperature from ${anchorRefLabel} so turning left and right across all four 90° viewpoints feels like standing inside one continuous real room.`
    )
  }

  if (args.room.description?.trim()) {
    lines.push(`ROOM CONTEXT: ${args.room.description.trim()}`)
  }

  if (args.customInstructions?.trim()) {
    lines.push(`ADDITIONAL DIRECTIVE: ${args.customInstructions.trim()}`)
  }

  lines.push(
    'CAMERA & QUALITY: Shot on 24mm tilt-shift architectural lens at identical eye-level tripod height (~5 ft / 1.5m), straight verticals, photorealistic editorial real estate photography, ultra-sharp textures, zero watermarks, zero text overlays, zero fisheye distortion.'
  )

  return lines.join('\n')
}

/**
 * Build a Nano Banana 3 seamless 360° × 180° equirectangular room panorama prompt (`2:1` aspect).
 * Engineered for VR/web 360° room orbiters and optional 4K/8K direct upscaling.
 */
export function buildProperty360EquirectangularPrompt(args: {
  room: PropertyRoom
  style: PropertyStyleId
  lighting: PropertyLightingId
  lifestyle: PropertyLifestyleId
  event?: PropertyEventId
  addition?: PropertyAdditionId
  hasReferencePlates: boolean
  customInstructions?: string
}): string {
  const stylePreset =
    PROPERTY_STYLE_PRESETS.find((s) => s.id === args.style) ?? PROPERTY_STYLE_PRESETS[1]
  const lightingPreset =
    PROPERTY_LIGHTING_PRESETS.find((l) => l.id === args.lighting) ?? PROPERTY_LIGHTING_PRESETS[0]
  const lifestylePreset =
    PROPERTY_LIFESTYLE_PRESETS.find((ls) => ls.id === args.lifestyle) ?? PROPERTY_LIFESTYLE_PRESETS[0]
  const eventPreset =
    args.event && args.event !== 'none'
      ? PROPERTY_EVENT_PRESETS.find((e) => e.id === args.event)
      : undefined
  const additionPreset =
    args.addition && args.addition !== 'none'
      ? PROPERTY_ADDITION_PRESETS.find((a) => a.id === args.addition)
      : undefined

  const lines: string[] = [
    `Full 360-degree × 180-degree seamless equirectangular VR architectural panorama of the ${args.room.name}, captured from a single centered tripod at eye level (~5 ft / 1.5m).`,
    'PROJECTION & SEAM ALIGNMENT: Exact 2:1 equirectangular spherical projection with a strictly level horizon along the exact vertical centerline (50% height). The left border (0°) and right border (360°) MUST wrap seamlessly with continuous wall lines, ceiling moldings, flooring planks, and lighting so there is zero visible vertical seam in an interactive 360° viewer.',
    `REDESIGN STYLE (${stylePreset.label}): ${stylePreset.promptGuidance}`,
    `LIGHTING (${lightingPreset.label}): ${lightingPreset.promptGuidance}`,
    `LIFESTYLE STAGING (${lifestylePreset.label}): ${lifestylePreset.promptGuidance}`,
  ]

  if (eventPreset) {
    lines.push(`LIVE EVENT SCENARIO (${eventPreset.label}): ${eventPreset.promptGuidance}`)
  }
  if (additionPreset) {
    lines.push(`ARCHITECTURAL ADDITION (${additionPreset.label}): ${additionPreset.promptGuidance}`)
  }
  if (args.hasReferencePlates) {
    lines.push(
      'ARCHITECTURAL GROUNDING: Match the exact room geometry, flooring planks, cabinetry, wall materials, window placements, and furniture from the attached reference views of this room, projecting them faithfully across the full 360° interior without duplicating walls or hallucinating impossible corridors.'
    )
  }
  if (args.room.description?.trim()) {
    lines.push(`ROOM CONTEXT: ${args.room.description.trim()}`)
  }
  if (args.customInstructions?.trim()) {
    lines.push(`ADDITIONAL DIRECTIVE: ${args.customInstructions.trim()}`)
  }

  lines.push(
    'OUTPUT QUALITY: Ultra-sharp photorealistic architectural photography, crisp clean zenith (ceiling) and nadir (floor) with no tripod visible, natural balanced HDR exposure, zero text, zero logos, zero watermarks.'
  )

  return lines.join('\n')
}

export interface PropertyPortalCompatibilityEntry {
  platform: string
  region: string
  tour360Support: 'yes_unbranded' | 'yes_direct' | 'partner_gated' | 'direct_channels'
  tour360Badge: string
  video15MinBadge: string
  recommendedLinkMode: 'unbranded' | 'branded'
  notes: string
}

export const GLOBAL_PORTAL_COMPATIBILITY_MATRIX: readonly PropertyPortalCompatibilityEntry[] = [
  {
    platform: 'Zillow + US/CA MLS',
    region: 'North America',
    tour360Support: 'yes_unbranded',
    tour360Badge: 'Yes · Unbranded MLS URL',
    video15MinBadge: 'Unbranded YouTube/Vimeo via MLS',
    recommendedLinkMode: 'unbranded',
    notes: 'Paste the ?unbranded=1 link into your MLS Virtual Tour field; syndicates cleanly into Zillow Facts & Features without agent branding penalties.',
  },
  {
    platform: 'Realtor.com & Redfin',
    region: 'United States',
    tour360Support: 'yes_unbranded',
    tour360Badge: 'Yes · Prominent VR Badge',
    video15MinBadge: 'YouTube / Vimeo URLs Supported',
    recommendedLinkMode: 'unbranded',
    notes: 'Ingests unbranded MLS Virtual Tour & YouTube video URLs automatically; Realtor.com Pro Dashboard also supports direct URL submission.',
  },
  {
    platform: 'Rightmove & Zoopla',
    region: 'United Kingdom',
    tour360Support: 'yes_direct',
    tour360Badge: 'Yes · HTTPS Popup / Tab',
    video15MinBadge: 'Native YouTube / Vimeo Embed',
    recommendedLinkMode: 'branded',
    notes: 'Add HTTPS tour URLs via Rightmove Plus, ZooplaPro, or CRM feeds; YouTube & Vimeo 15-min walkthroughs embed natively.',
  },
  {
    platform: 'PropertyGuru / DDproperty',
    region: 'SE Asia (SG · TH · MY · VN)',
    tour360Support: 'yes_direct',
    tour360Badge: 'Yes · AgentNet Property Link',
    video15MinBadge: 'Yes · Property-Focused Video',
    recommendedLinkMode: 'unbranded',
    notes: 'Accepts property-focused 360° & video links (no generic agency self-promotion). Use EN / TH / ZH multilingual audio.',
  },
  {
    platform: 'realestate.com.au',
    region: 'Australia',
    tour360Support: 'yes_direct',
    tour360Badge: 'Yes · CRM / Media Feed Tab',
    video15MinBadge: 'Yes · Gallery Video Tab',
    recommendedLinkMode: 'unbranded',
    notes: 'Reality-First As-Is default + clear virtual staging disclosure aligns with Australian ACCC truth-in-advertising standards.',
  },
  {
    platform: 'Idealista / Bayut / SUUMO',
    region: 'EU · UAE (Dubai) · Japan',
    tour360Support: 'partner_gated',
    tour360Badge: 'Portal Whitelist + Agency Microsite',
    video15MinBadge: 'YouTube + WhatsApp / LINE Direct',
    recommendedLinkMode: 'branded',
    notes: 'Where portals gate custom iframes (SUUMO/Bayut TruVR), top VSPs distribute Branded 360° tours directly via WhatsApp, LINE, YouTube & QR flyers.',
  },
  {
    platform: 'YouTube · Meta · WhatsApp · LINE · Brokerage Sites',
    region: 'Global (Zero Gatekeepers)',
    tour360Support: 'direct_channels',
    tour360Badge: '100% Branded + Lead Capture + AI Concierge',
    video15MinBadge: 'Native 15-Min Multilingual Upload + 9:16 Reels',
    recommendedLinkMode: 'branded',
    notes: 'Publish the 15-min multilingual video on YouTube + 9:16 Reels on TikTok/IG/FB and pin the Branded 360° Tour + AI Concierge URL.',
  },
] as const

export function buildPropertyTourUrls(slug: string, baseUrl?: string): {
  shareUrl: string
  unbrandedUrl: string
  embedUrl: string
  unbrandedEmbedUrl: string
  iframeCode: string
  unbrandedIframeCode: string
} {
  const origin = (baseUrl || 'https://sceneflowai.studio').replace(/\/$/, '')
  const shareUrl = `${origin}/tour/${encodeURIComponent(slug)}`
  const unbrandedUrl = `${shareUrl}?unbranded=1`
  const embedUrl = `${shareUrl}?embed=1`
  const unbrandedEmbedUrl = `${shareUrl}?embed=1&unbranded=1`
  const iframeCode = `<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:16px;"><iframe src="${embedUrl}" title="Interactive Property Tour" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;" allow="fullscreen; autoplay" allowfullscreen loading="lazy"></iframe></div>`
  const unbrandedIframeCode = `<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:16px;"><iframe src="${unbrandedEmbedUrl}" title="Interactive Property Tour (Unbranded MLS)" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;" allow="fullscreen; autoplay" allowfullscreen loading="lazy"></iframe></div>`
  return {
    shareUrl,
    unbrandedUrl,
    embedUrl,
    unbrandedEmbedUrl,
    iframeCode,
    unbrandedIframeCode,
  }
}

export const PUBLIC_DEMO_TOUR_SLUGS = [
  'demo',
  'malibu-oceanfront-demo',
  ...FLAGSHIP_TOUR_SLUGS,
  ...CONDO_TOUR_SLUGS,
] as const

export {
  isFlagshipTourSlug,
  buildFlagshipShowcaseTourDTO,
  isCondoTourSlug,
  buildCondoShowcaseTourDTO,
}

export function isPublicDemoTourSlug(slug: string): boolean {
  const normalized = (slug || '').trim().toLowerCase()
  return (PUBLIC_DEMO_TOUR_SLUGS as readonly string[]).includes(normalized)
}

/**
 * Creates a rich, immediately playable Interactive Demo Property Tour using
 * bundled photorealistic architectural plates in `/images/property-tours/demo/`
 * so buyers & agencies can test N/E/S/W compass navigation, Before/After slider,
 * and Style/Lighting toggles with ZERO login and ZERO database dependency.
 */
function buildDemoPerspectiveNarrationMap(
  roomKey: DemoRoomKey,
  dir: Exclude<CompassDirection, 'N'>
): Partial<Record<PropertyLanguageCode, PropertyRoomLocalizedTrack>> {
  const scripts = DEMO_PERSPECTIVE_NARRATION[roomKey][dir]
  const perspUrl = (lang: CorePropertyLanguageCode) =>
    getOptionalDemoMediaUrl(`persp-${roomKey}-${dir.toLowerCase()}-${lang}.mp3`) ||
    buildDemoAudioApiUrl({ roomKey, lang, mode: 'narration', view: dir })
  return {
    en: {
      script: scripts.en,
      audioUrl: perspUrl('en'),
    },
    es: {
      script: scripts.es ?? scripts.en,
      audioUrl: perspUrl('es'),
    },
    ja: {
      script: scripts.ja ?? scripts.en,
      audioUrl: perspUrl('ja'),
    },
    th: {
      script: scripts.th ?? scripts.en,
      audioUrl: perspUrl('th'),
    },
  }
}

export function buildSampleDemoRooms(): PropertyRoom[] {
  const now = new Date().toISOString()

  const aerialApproach = '/images/property-tours/demo/aerial-coastal-approach.jpg'
  const primarySuiteOcean = '/images/property-tours/demo/primary-suite-ocean.jpg'
  const greatRoomNOriginal = '/images/property-tours/demo/great-room-n-original.jpg'
  const greatRoomNCoastal = '/images/property-tours/demo/great-room-n-coastal.jpg'
  const greatRoomECoastal = '/images/property-tours/demo/great-room-e-coastal.jpg'
  const greatRoomSCoastal = '/images/property-tours/demo/great-room-s-coastal.jpg'
  const greatRoomWCoastal = '/images/property-tours/demo/great-room-w-coastal.jpg'
  const greatRoomEventParty = '/images/property-tours/demo/great-room-event-party.jpg'
  const greatRoomEventFamily = '/images/property-tours/demo/great-room-event-family.jpg'
  const additionWineBar = '/images/property-tours/demo/addition-wine-bar.jpg'
  const additionAduCasita = '/images/property-tours/demo/addition-adu-cabana.jpg'
  const agentPresenterPoster = '/images/property-tours/demo/agent-elena-presenter.jpg'
  const kitchenNOriginal = '/images/property-tours/demo/kitchen-n-original.jpg'
  const kitchenNRemodel = '/images/property-tours/demo/kitchen-n-remodel.jpg'
  const poolNTwilight = '/images/property-tours/demo/pool-n-twilight.jpg'

  // Live Vercel Blob CDN Veo 3 Motion Clips & Stitched In-Scene Agent Sync Videos
  const clipAerialApproach = getDemoMediaUrl('clip-aerial-approach-golden.mp4')
  const clipCurbAppeal = getDemoMediaUrl('clip-curb-appeal-arrival.mp4')
  const clipAerialToGreatRoom = getDemoMediaUrl('clip-aerial-to-great-room.mp4')
  const clipGrNtoE = getDemoMediaUrl('clip-great-room-n-to-e.mp4')
  const clipGrEtoS = getDemoMediaUrl('clip-great-room-e-to-s.mp4')
  const clipGrStoW = getDemoMediaUrl('clip-great-room-s-to-w.mp4')
  const clipGrWtoN = getDemoMediaUrl('clip-great-room-w-to-n.mp4')
  const clipGrCoastal = getDemoMediaUrl('clip-great-room-redesign-coastal.mp4')
  const clipGrJapandi = getDemoMediaUrl('clip-great-room-redesign-japandi.mp4')
  const clipGrParty = getDemoMediaUrl('clip-great-room-event-cocktail_party.mp4')
  const clipGrFamily = getDemoMediaUrl('clip-great-room-event-family_gathering.mp4')
  const clipGrWineBar = getDemoMediaUrl('clip-great-room-addition-wine_cellar_bar.mp4')
  const clipKitchenRemodel = getDemoMediaUrl('clip-kitchen-redesign-remodel.mp4')
  const clipKitchenDinner = getDemoMediaUrl('clip-kitchen-event-private_dinner.mp4')
  const clipPrimarySuite = getDemoMediaUrl('clip-primary-suite-morning.mp4')
  const clipTerracePool = getDemoMediaUrl('clip-terrace-addition-infinity_pool.mp4')
  const clipTerraceAdu = getDemoMediaUrl('clip-terrace-addition-adu_casita.mp4')

  // Optional bespoke visual overrides (resolve automatically from CDN when generated; fall back gracefully until then)
  const greatRoomNJapandi = getOptionalDemoMediaUrl('plate-great-room-n-japandi.jpg') || greatRoomNCoastal
  const clipGrJapandiCustom = getOptionalDemoMediaUrl('clip-great-room-redesign-japandi-custom.mp4') || clipGrJapandi
  const primarySuiteNJapandi = getOptionalDemoMediaUrl('plate-primary-suite-japandi.jpg') || primarySuiteOcean
  const clipPrimarySuiteJapandi = getOptionalDemoMediaUrl('clip-primary-suite-japandi.mp4') || clipPrimarySuite
  const primarySuiteE = getOptionalDemoMediaUrl('plate-primary-suite-e.jpg') || greatRoomECoastal
  const primarySuiteS = getOptionalDemoMediaUrl('plate-primary-suite-s.jpg') || greatRoomSCoastal
  const primarySuiteW = getOptionalDemoMediaUrl('plate-primary-suite-w.jpg') || aerialApproach
  const clipPrimarySuiteE = getOptionalDemoMediaUrl('clip-primary-suite-e.mp4')
  const clipPrimarySuiteS = getOptionalDemoMediaUrl('clip-primary-suite-s.mp4')
  const clipPrimarySuiteW = getOptionalDemoMediaUrl('clip-primary-suite-w.mp4') || clipAerialApproach
  const additionOutdoorKitchen = getOptionalDemoMediaUrl('plate-terrace-outdoor-kitchen.jpg') || additionAduCasita
  const clipTerraceOutdoorKitchen =
    getOptionalDemoMediaUrl('clip-terrace-addition-outdoor_kitchen.mp4') || clipTerraceAdu

  // Live Vercel Blob CDN In-Scene Agent Sync Videos (9 spaces × 4 languages = 36 slots; resolves automatically as each MP4 is registered in DEMO_MEDIA_URLS)
  const agentSyncVideo = (roomKey: DemoRoomKey, lang: PropertyLanguageCode): string | null =>
    getOptionalDemoMediaUrl(`agent-sync-${roomKey}-${lang}.mp4`)

  const roomTrackAudio = (
    roomKey: DemoRoomKey,
    lang: PropertyLanguageCode,
    mode: 'narration' | 'agent'
  ): string => {
    if (mode === 'agent') {
      return (
        getOptionalDemoMediaUrl(`agent-${roomKey}-${lang}.mp3`) ||
        buildDemoAudioApiUrl({ roomKey, lang, mode: 'agent' })
      )
    }
    return (
      getOptionalDemoMediaUrl(`narration-${roomKey}-${lang}.mp3`) ||
      buildDemoAudioApiUrl({ roomKey, lang, mode: 'narration' })
    )
  }

  const thaiRoomAudio = (roomKey: DemoRoomKey, mode: 'narration' | 'agent'): string =>
    roomTrackAudio(roomKey, 'th', mode)

  return [
    {
      id: 'room-aerial-demo',
      name: 'Coastal Aerial & Arrival',
      roomType: 'exterior',
      orderIndex: 0,
      overviewTargetDurationSec: 45,
      description: 'Drone-like golden-hour coastal approach showcasing cliffside positioning, infinity pool cantilever, and private arrival court.',
      renovationEstimateUsd: null,
      anchorDirection: 'N',
      narrationAudioUrl: getDemoMediaUrl('narration-aerial-en.mp3'),
      narrationScript:
        'Welcome to 742 Oceanfront Terrace in Malibu — a newly reimagined 6,240-square-foot coastal architectural estate perched on 0.68 private acres directly above the Pacific bluff. As we pan across the grounds, notice first along the North bluff edge the zero-edge cantilevered infinity pool and deeded four-minute private trail descending to uncrowded golden sand. Turning East reveals the double-gated cedar and blackened-steel motor court with coastal olive groves, a three-car garage, and dual eighty-amp EV chargers. Facing South exposes the clean architectural axis linking the arrival gallery straight through the Great Room to the horizon, while the West exposure captures unobstructed California sunsets year-round across the illuminated twilight deck.',
      narrationByLanguage: {
        en: {
          script:
            'Welcome to 742 Oceanfront Terrace in Malibu — a newly reimagined 6,240-square-foot coastal architectural estate perched on 0.68 private acres directly above the Pacific bluff. As we pan across the grounds, notice first along the North bluff edge the zero-edge cantilevered infinity pool and deeded four-minute private trail descending to uncrowded golden sand. Turning East reveals the double-gated cedar and blackened-steel motor court with coastal olive groves, a three-car garage, and dual eighty-amp EV chargers. Facing South exposes the clean architectural axis linking the arrival gallery straight through the Great Room to the horizon, while the West exposure captures unobstructed California sunsets year-round across the illuminated twilight deck.',
          audioUrl: getDemoMediaUrl('narration-aerial-en.mp3'),
        },
        es: {
          script:
            'Bienvenidos a 742 Oceanfront Terrace en Malibú: una residencia costera arquitectónica de 580 metros cuadrados sobre 0.68 acres privados frente al acantilado del Pacífico. Al recorrer el terreno, observe al Norte el borde de la piscina infinita en voladizo y el sendero privado de cuatro minutos hacia la playa. Al Este se despliega el patio de llegada con doble portón en cedro y acero, olivos costeros, garaje para tres autos y cargadores eléctricos dobles. Al Sur destaca el eje abierto que une la entrada con el Gran Salón y el océano, mientras la orientación Oeste regala atardeceres despejados sobre la cubierta iluminada todo el año.',
          audioUrl: getDemoMediaUrl('narration-aerial-es.mp3'),
        },
        ja: {
          script:
            'マリブの742オーシャンフロント・テラスへようこそ。太平洋の崖上0.68エーカーの希少なプライベート敷地に佇む約580平米の海辺の邸宅です。北面には太平洋へと溶け込むインフィニティプールと、砂浜へ徒歩4分の専用小道を備えます。東面は二重ゲート付きの静かな車寄せ、オリーブ植栽、3台収容ガレージとEV充電器2基を完備。南面は玄関からグレートルームへ視線が一直線に抜ける開放軸を描き、西面からは一年を通してカリフォルニアのサンセットを堪能できます。',
          audioUrl: getDemoMediaUrl('narration-aerial-ja.mp3'),
        },
        th: {
          script: DEMO_ROOM_THAI_NARRATION.aerial.narration,
          audioUrl: thaiRoomAudio('aerial', 'narration'),
        },
      },
      agentSyncByLanguage: {
        en: {
          script:
            'Welcome to your private, buyer-controlled walkthrough of 742 Oceanfront Terrace — over an hour of interactive spaces at your fingertips. Explore redesigns, additions, and live lifestyle visions at your own pace, every concept grounded in real photos and exact dimensions.',
          audioUrl: roomTrackAudio('aerial', 'en', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('aerial', 'en'),
        },
        es: {
          script:
            'Bienvenidos a 742 Oceanfront Terrace en Malibú: una residencia costera de 580 metros cuadrados frente al Pacífico. Explore cada espacio, rediseño y ampliación a su propio ritmo.',
          audioUrl: roomTrackAudio('aerial', 'es', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('aerial', 'es'),
        },
        ja: {
          script:
            'マリブの742オーシャンフロント・テラスへようこそ。太平洋を望む希少な邸宅を、ご自身のペースで心ゆくまでご探索ください。',
          audioUrl: roomTrackAudio('aerial', 'ja', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('aerial', 'ja'),
        },
        th: {
          script: DEMO_ROOM_THAI_NARRATION.aerial.agentSync,
          audioUrl: thaiRoomAudio('aerial', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('aerial', 'th'),
        },
      },
      highlights: DEMO_ROOM_HIGHLIGHTS.aerial,
      perspectives: {
        N: {
          direction: 'N',
          label: 'North — Golden-Hour Drone Approach & Ocean Bluff',
          originalImageUrl: aerialApproach,
          transitionToNextVideoUrl: clipAerialToGreatRoom,
          variants: [
            {
              id: 'var-aer-n-golden',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: aerialApproach,
              motionVideoUrl: clipAerialApproach,
              isVirtuallyModified: true,
              promptSummary: 'Drone-like golden-hour coastal aerial approach overlooking Malibu bluff & infinity pool',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-aer-n-twilight',
              style: 'modern_coastal',
              lighting: 'twilight',
              lifestyle: 'entertaining',
              event: 'none',
              addition: 'infinity_pool',
              imageUrl: poolNTwilight,
              motionVideoUrl: clipTerracePool,
              isVirtuallyModified: true,
              promptSummary: 'Twilight architectural exterior & illuminated infinity edge',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-aer-n-adu',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'adu_casita',
              imageUrl: additionAduCasita,
              motionVideoUrl: clipTerraceAdu,
              isVirtuallyModified: true,
              promptSummary: 'Aerial lot expansion: Detached Guest Casita / ADU Pool Pavilion (Est. $165K–$220K concept)',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
        E: {
          direction: 'E',
          label: 'East — Curb Appeal & Private Arrival Court',
          originalImageUrl: additionAduCasita,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildDemoPerspectiveNarrationMap('aerial', 'E'),
          variants: [
            {
              id: 'var-aer-e-casita',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: additionAduCasita,
              motionVideoUrl: clipCurbAppeal,
              isVirtuallyModified: true,
              promptSummary: 'Residential street curb appeal & private architectural arrival court',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
        S: {
          direction: 'S',
          label: 'South — Seamless Aerial-to-Great-Room Entry',
          originalImageUrl: greatRoomSCoastal,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildDemoPerspectiveNarrationMap('aerial', 'S'),
          variants: [
            {
              id: 'var-aer-s-entry',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: greatRoomSCoastal,
              motionVideoUrl: clipAerialToGreatRoom,
              isVirtuallyModified: true,
              promptSummary: 'Continuous drone glide descending directly into the oceanfront Great Room',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
        W: {
          direction: 'W',
          label: 'West — Sunset Pacific Horizon & Twilight Deck',
          originalImageUrl: poolNTwilight,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildDemoPerspectiveNarrationMap('aerial', 'W'),
          variants: [
            {
              id: 'var-aer-w-twilight',
              style: 'modern_coastal',
              lighting: 'twilight',
              lifestyle: 'entertaining',
              event: 'none',
              addition: 'none',
              imageUrl: poolNTwilight,
              motionVideoUrl: clipTerracePool,
              isVirtuallyModified: true,
              promptSummary: 'West sunset orientation overlooking Pacific horizon',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
      },
    },
    {
      id: 'room-great-room-demo',
      name: 'Oceanfront Great Room',
      roomType: 'living',
      orderIndex: 1,
      overviewTargetDurationSec: 50,
      description: 'Panoramic coastal living room with 14-foot glass sliders, white oak plank floors, and exposed cedar beams.',
      renovationEstimateUsd: 42000,
      anchorDirection: 'N',
      panorama360Url: getDemoMediaUrl('pano-great-room-coastal-360.webp'),
      narrationAudioUrl: getDemoMediaUrl('narration-great-room-en.mp3'),
      narrationScript:
        'Step into the Oceanfront Great Room — the architectural centerpiece of the residence. Starting along the North panoramic glass wall, fourteen-foot motorized Fleetwood pocket sliders retract completely into the structure at the touch of a Lutron keypad, merging the wide-plank white oak lounge with the infinity terrace and Pacific horizon. As the camera pans East, take in the floor-to-ceiling honed French limestone hearth, rift-cut oak built-ins, and pre-plumbed entertaining niche engineered for a custom 400-bottle glass wine wall. Turning South reveals the sculptural floating white oak staircase and double-height gallery foyer, while the West sightline sweeps effortlessly across the open dining pavilion into the Chef Kitchen — comfortably hosting thirty-five guests or quiet family evenings.',
      narrationByLanguage: {
        en: {
          script:
            'Step into the Oceanfront Great Room — the architectural centerpiece of the residence. Starting along the North panoramic glass wall, fourteen-foot motorized Fleetwood pocket sliders retract completely into the structure at the touch of a Lutron keypad, merging the wide-plank white oak lounge with the infinity terrace and Pacific horizon. As the camera pans East, take in the floor-to-ceiling honed French limestone hearth, rift-cut oak built-ins, and pre-plumbed entertaining niche engineered for a custom 400-bottle glass wine wall. Turning South reveals the sculptural floating white oak staircase and double-height gallery foyer, while the West sightline sweeps effortlessly across the open dining pavilion into the Chef Kitchen — comfortably hosting thirty-five guests or quiet family evenings.',
          audioUrl: getDemoMediaUrl('narration-great-room-en.mp3'),
        },
        es: {
          script:
            'Entre al Gran Salón frente al océano, el corazón arquitectónico de la residencia. En el muro Norte, ventanales motorizados Fleetwood de cuatro metros se ocultan por completo dentro del muro, fusionando los pisos de roble blanco con la terraza infinita. Al girar al Este destaca la chimenea de piedra caliza francesa de piso a techo, carpintería de roble a medida y espacio preinstalado para una cava de vinos acristalada de 400 botellas. Al Sur se alza la escalera flotante escultórica y el vestíbulo de doble altura, mientras hacia el Oeste fluye la vista hacia el comedor abierto y la cocina de chef para recibir cómodamente a treinta y cinco invitados.',
          audioUrl: getDemoMediaUrl('narration-great-room-es.mp3'),
        },
        ja: {
          script:
            '邸宅の中心となるオーシャンフロント・グレートルームへお進みください。北面には電動で壁内に完全収納される高さ4メートルのFleetwood大型ガラス扉を採用し、幅広ホワイトオーク床とインフィニティテラスをシームレスに繋ぎます。東面には床から天井まで伸びるライムストーン暖炉、特注オーク造作棚、400本収容ワインセラー増設対応のエンターテインメント壁面を配置。南面の彫刻的なフローティング階段から西面のオープンダイニング・キッチンへと抜ける開放動線で、35名規模のレセプションにも余裕で対応します。',
          audioUrl: getDemoMediaUrl('narration-great-room-ja.mp3'),
        },
        th: {
          script: DEMO_ROOM_THAI_NARRATION['great-room'].narration,
          audioUrl: thaiRoomAudio('great-room', 'narration'),
        },
      },
      agentSyncByLanguage: {
        en: {
          script:
            'Standing here in the Great Room, notice how fourteen-foot pocket sliders erase the boundary between interior and ocean. Use Compare to inspect the vacant original room, or preview a sunset cocktail party, family gathering, or wine wall.',
          audioUrl: roomTrackAudio('great-room', 'en', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('great-room', 'en'),
        },
        es: {
          script:
            'Bienvenidos a 742 Oceanfront Terrace. Observen cómo estos ventanales de cuatro metros integran el océano Pacífico al salón principal. Usen los controles inferiores para explorar rediseños, eventos privados o una cava acristalada, basados en las dimensiones reales.',
          audioUrl: roomTrackAudio('great-room', 'es', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('great-room', 'es'),
        },
        ja: {
          script:
            '742オーシャンフロント・テラスへようこそ。高さ4メートルのガラス扉の向こうに、太平洋が広がります。下のコントローラーから、リデザインやパーティー、ワインバー増築をご自身のペースでご体験ください。',
          audioUrl: roomTrackAudio('great-room', 'ja', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('great-room', 'ja'),
        },
        th: {
          script: DEMO_ROOM_THAI_NARRATION['great-room'].agentSync,
          audioUrl: thaiRoomAudio('great-room', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('great-room', 'th'),
        },
      },
      highlights: DEMO_ROOM_HIGHLIGHTS['great-room'],
      perspectives: {
        N: {
          direction: 'N',
          label: 'North — Panoramic Ocean & Infinity Pool View',
          originalImageUrl: greatRoomNOriginal,
          transitionToNextVideoUrl: clipGrNtoE,
          variants: [
            {
              id: 'var-gr-n-coastal-day',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: greatRoomNCoastal,
              motionVideoUrl: clipGrCoastal,
              isVirtuallyModified: true,
              promptSummary: 'Modern Coastal Luxury staging preserving exact glass sliders, oak planks, and Pacific horizon',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-gr-n-japandi-day',
              style: 'japandi_zen',
              lighting: 'daylight',
              lifestyle: 'quiet_morning',
              event: 'none',
              addition: 'none',
              imageUrl: greatRoomNJapandi,
              motionVideoUrl: clipGrJapandiCustom,
              isVirtuallyModified: true,
              promptSummary: 'Organic Japandi Zen architectural redesign preserving exact oceanfront glass sliders & oak floor',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-gr-n-event-party',
              style: 'modern_coastal',
              lighting: 'twilight',
              lifestyle: 'entertaining',
              event: 'cocktail_party',
              addition: 'none',
              imageUrl: greatRoomEventParty,
              motionVideoUrl: clipGrParty,
              isVirtuallyModified: true,
              promptSummary: 'Sunset Cocktail Party with guests mingling near open oceanfront glass sliders',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-gr-n-event-family',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'family_gathering',
              event: 'family_gathering',
              addition: 'none',
              imageUrl: greatRoomEventFamily,
              motionVideoUrl: clipGrFamily,
              isVirtuallyModified: true,
              promptSummary: 'Warm Sunday multi-generational Family Gathering in sunlit Oceanfront Great Room',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-gr-n-add-winebar',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'wine_cellar_bar',
              imageUrl: additionWineBar,
              motionVideoUrl: clipGrWineBar,
              isVirtuallyModified: true,
              promptSummary: 'Architectural Addition (Est. $40K–$60K concept): Floor-to-ceiling glass wine cellar & Taj Mahal quartzite wet bar',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-gr-n-add-adu',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'adu_casita',
              imageUrl: additionAduCasita,
              motionVideoUrl: clipTerraceAdu,
              isVirtuallyModified: true,
              promptSummary: 'Architectural Addition (Est. $165K–$220K concept): Detached glass-wall Poolside Guest Casita / ADU Pavilion',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-gr-n-add-pool',
              style: 'modern_coastal',
              lighting: 'twilight',
              lifestyle: 'entertaining',
              event: 'none',
              addition: 'infinity_pool',
              imageUrl: poolNTwilight,
              motionVideoUrl: clipTerracePool,
              isVirtuallyModified: true,
              promptSummary: 'Architectural Addition (Est. $110K–$150K concept): Zero-edge Infinity Pool & sunken cedar firepit terrace',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-gr-n-coastal-twilight',
              style: 'modern_coastal',
              lighting: 'twilight',
              lifestyle: 'entertaining',
              event: 'none',
              addition: 'none',
              imageUrl: poolNTwilight,
              motionVideoUrl: clipTerracePool,
              isVirtuallyModified: true,
              promptSummary: 'Twilight entertaining view opening directly onto illuminated oceanfront terrace',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
        E: {
          direction: 'E',
          label: 'East — Limestone Fireplace & Built-In Oak Shelving',
          originalImageUrl: greatRoomECoastal,
          transitionToNextVideoUrl: clipGrEtoS,
          narrationByLanguage: buildDemoPerspectiveNarrationMap('great-room', 'E'),
          variants: [
            {
              id: 'var-gr-e-coastal-day',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: greatRoomECoastal,
              isVirtuallyModified: true,
              promptSummary: 'Cross-angle locked East wall matching North white oak planks & exposed cedar beams',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-gr-e-event-family',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'family_gathering',
              event: 'family_gathering',
              addition: 'none',
              imageUrl: greatRoomEventFamily,
              motionVideoUrl: clipGrFamily,
              isVirtuallyModified: true,
              promptSummary: 'Family Gathering around the lit limestone fireplace',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-gr-e-add-winebar',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'wine_cellar_bar',
              imageUrl: additionWineBar,
              motionVideoUrl: clipGrWineBar,
              isVirtuallyModified: true,
              promptSummary: 'Glass Wine Cellar & Wet Bar Addition on East entertaining wall',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
        S: {
          direction: 'S',
          label: 'South — Floating Staircase & Sculptural Foyer',
          originalImageUrl: greatRoomSCoastal,
          transitionToNextVideoUrl: clipGrStoW,
          narrationByLanguage: buildDemoPerspectiveNarrationMap('great-room', 'S'),
          variants: [
            {
              id: 'var-gr-s-coastal-day',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: greatRoomSCoastal,
              isVirtuallyModified: true,
              promptSummary: 'Cross-angle locked South foyer wall with matching custom white oak millwork',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-gr-s-event-party',
              style: 'modern_coastal',
              lighting: 'twilight',
              lifestyle: 'entertaining',
              event: 'cocktail_party',
              addition: 'none',
              imageUrl: greatRoomEventParty,
              motionVideoUrl: clipGrParty,
              isVirtuallyModified: true,
              promptSummary: 'Evening cocktail party flow from foyer into great room',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
        W: {
          direction: 'W',
          label: 'West — Open Dining & Chef Kitchen Sightline',
          originalImageUrl: greatRoomWCoastal,
          transitionToNextVideoUrl: clipGrWtoN,
          narrationByLanguage: buildDemoPerspectiveNarrationMap('great-room', 'W'),
          variants: [
            {
              id: 'var-gr-w-coastal-day',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: greatRoomWCoastal,
              isVirtuallyModified: true,
              promptSummary: 'Cross-angle locked West sightline into dining room and quartzite kitchen island',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-gr-w-event-dinner',
              style: 'modern_coastal',
              lighting: 'twilight',
              lifestyle: 'entertaining',
              event: 'private_dinner',
              addition: 'none',
              imageUrl: greatRoomWCoastal,
              motionVideoUrl: clipKitchenDinner,
              isVirtuallyModified: true,
              promptSummary: 'Private Chef Dinner Party across the open dining pavilion & waterfall island',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-gr-w-add-winebar',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'wine_cellar_bar',
              imageUrl: additionWineBar,
              motionVideoUrl: clipGrWineBar,
              isVirtuallyModified: true,
              promptSummary: 'Glass Wine Cellar & Brass Wet Bar flanking the dining room',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
      },
    },
    {
      id: 'room-kitchen-demo',
      name: "Chef's Kitchen Remodel",
      roomType: 'kitchen',
      orderIndex: 2,
      overviewTargetDurationSec: 45,
      description: 'Compare the dated cherry/granite existing kitchen against a bespoke Taj Mahal quartzite & rift-cut oak remodel.',
      renovationEstimateUsd: 95000,
      anchorDirection: 'N',
      panorama360Url: getDemoMediaUrl('pano-kitchen-remodel-360.webp'),
      narrationAudioUrl: getDemoMediaUrl('narration-kitchen-en.mp3'),
      narrationScript:
        "Step into the Chef's Kitchen, where discerning buyers and investors unlock the strongest immediate equity. Anchoring the North view is a twelve-foot bookmatched Taj Mahal quartzite waterfall island framed by rift-cut white oak inset cabinetry, unlacquered brass hardware, and seating for six. Tucked behind seamless pocket millwork sits a dedicated butler's scullery equipped with panel-ready Sub-Zero refrigeration, a forty-eight-inch Wolf dual-fuel range, and twin Miele dishwashers. Panning East connects directly across the dining table so hosts remain part of every conversation; South frames the limestone fireplace; and West opens straight onto the oceanfront pool deck. Drag Compare anytime to inspect the unaltered existing kitchen with zero structural walls moved.",
      narrationByLanguage: {
        en: {
          script:
            "Step into the Chef's Kitchen, where discerning buyers and investors unlock the strongest immediate equity. Anchoring the North view is a twelve-foot bookmatched Taj Mahal quartzite waterfall island framed by rift-cut white oak inset cabinetry, unlacquered brass hardware, and seating for six. Tucked behind seamless pocket millwork sits a dedicated butler's scullery equipped with panel-ready Sub-Zero refrigeration, a forty-eight-inch Wolf dual-fuel range, and twin Miele dishwashers. Panning East connects directly across the dining table so hosts remain part of every conversation; South frames the limestone fireplace; and West opens straight onto the oceanfront pool deck. Drag Compare anytime to inspect the unaltered existing kitchen with zero structural walls moved.",
          audioUrl: getDemoMediaUrl('narration-kitchen-en.mp3'),
        },
        es: {
          script:
            'Entre a la Cocina de Chef, el espacio que genera mayor retorno de valor inmediato. Al Norte protagoniza una isla en cascada de 3.6 metros en cuarcita Taj Mahal con veta continua, gabinetes a medida en roble blanco y herrajes de latón natural. Detrás se oculta una despensa de apoyo con refrigeración Sub-Zero, estufa Wolf de 48 pulgadas y dos lavavajillas Miele. Al Este la vista conecta con el comedor abierto, al Sur con la chimenea de piedra caliza y al Oeste con la terraza frente al mar. Deslice Comparar para ver el estado original sin mover ningún muro estructural.',
          audioUrl: getDemoMediaUrl('narration-kitchen-es.mp3'),
        },
        ja: {
          script:
            '資産価値を大きく引き上げるシェフ仕様キッチンをご覧ください。北面の中央には長さ3.6mのタージマハル・クォーツァイト製ウォーターフォールアイランドと特注ホワイトオーク収納、真鍮金具を配置。背後にはSub-Zero冷蔵庫、48インチWolfレンジ、Miele食洗機2台を備えた独立パントリーを隠しています。東面のダイニング、南面の暖炉、西面のオーシャンテラスへ滑らかに繋がる導線を保ちながら、比較スライダーで構造壁を一切動かさずに刷新できるビフォー・アフターをご確認いただけます。',
          audioUrl: getDemoMediaUrl('narration-kitchen-ja.mp3'),
        },
        th: {
          script: DEMO_ROOM_THAI_NARRATION.kitchen.narration,
          audioUrl: thaiRoomAudio('kitchen', 'narration'),
        },
      },
      agentSyncByLanguage: {
        en: {
          script:
            "Discerning buyers look past older cabinetry to see immediate equity right here in the kitchen. Drag the Compare slider to preview our illustrative Chef's Remodel concept—transformed completely with zero structural walls moved.",
          audioUrl: roomTrackAudio('kitchen', 'en', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('kitchen', 'en'),
        },
        es: {
          script:
            'Entre a la cocina, donde los compradores visionarios obtienen el mayor retorno de valor. Deslice el comparador para transformar los gabinetes originales en una remodelación de chef con cuarcita Taj Mahal y roble blanco.',
          audioUrl: roomTrackAudio('kitchen', 'es', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('kitchen', 'es'),
        },
        ja: {
          script:
            'キッチンでは比較スライダーを動かすことで、構造壁や窓の配置をそのまま保ちながら、シェフ仕様リモデルへと刷新した姿をご確認いただけます。',
          audioUrl: roomTrackAudio('kitchen', 'ja', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('kitchen', 'ja'),
        },
        th: {
          script: DEMO_ROOM_THAI_NARRATION.kitchen.agentSync,
          audioUrl: thaiRoomAudio('kitchen', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('kitchen', 'th'),
        },
      },
      highlights: DEMO_ROOM_HIGHLIGHTS.kitchen,
      perspectives: {
        N: {
          direction: 'N',
          label: 'North — Waterfall Quartzite Center Island',
          originalImageUrl: kitchenNOriginal,
          transitionToNextVideoUrl: null,
          variants: [
            {
              id: 'var-k-n-remodel-day',
              style: 'chefs_remodel',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: kitchenNRemodel,
              motionVideoUrl: clipKitchenRemodel,
              isVirtuallyModified: true,
              promptSummary: "Chef's Remodel: bookmatched Taj Mahal quartzite island, rift-cut oak cabinetry, unlacquered brass",
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-k-n-coastal-day',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: kitchenNRemodel,
              motionVideoUrl: clipKitchenRemodel,
              isVirtuallyModified: true,
              promptSummary: 'Modern Coastal kitchen remodel preserving exact window and island geometry',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-k-n-add-winebar',
              style: 'chefs_remodel',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'wine_cellar_bar',
              imageUrl: additionWineBar,
              motionVideoUrl: clipGrWineBar,
              isVirtuallyModified: true,
              promptSummary: 'Kitchen Extension (Est. $40K–$60K concept): Illuminated floor-to-ceiling wine wall & brass wet bar',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-k-n-event-dinner',
              style: 'chefs_remodel',
              lighting: 'twilight',
              lifestyle: 'entertaining',
              event: 'private_dinner',
              addition: 'none',
              imageUrl: greatRoomWCoastal,
              motionVideoUrl: clipKitchenDinner,
              isVirtuallyModified: true,
              promptSummary: 'Private Chef Dinner Party across the candlelit dining pavilion & waterfall island',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-k-n-event-party',
              style: 'chefs_remodel',
              lighting: 'twilight',
              lifestyle: 'entertaining',
              event: 'cocktail_party',
              addition: 'none',
              imageUrl: greatRoomEventParty,
              motionVideoUrl: clipGrParty,
              isVirtuallyModified: true,
              promptSummary: 'Evening Cocktail Party entertaining flow from kitchen island to terrace',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
        E: {
          direction: 'E',
          label: 'East — Open Dining & Living Transition',
          originalImageUrl: greatRoomWCoastal,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildDemoPerspectiveNarrationMap('kitchen', 'E'),
          variants: [
            {
              id: 'var-k-e-remodel-day',
              style: 'chefs_remodel',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: greatRoomWCoastal,
              motionVideoUrl: clipKitchenDinner,
              isVirtuallyModified: true,
              promptSummary: 'Cross-angle locked East kitchen-to-dining sightline',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
        S: {
          direction: 'S',
          label: 'South — Hearth & Great Room View',
          originalImageUrl: greatRoomECoastal,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildDemoPerspectiveNarrationMap('kitchen', 'S'),
          variants: [
            {
              id: 'var-k-s-remodel-day',
              style: 'chefs_remodel',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: greatRoomECoastal,
              isVirtuallyModified: true,
              promptSummary: 'Cross-angle locked South view toward limestone fireplace',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
        W: {
          direction: 'W',
          label: 'West — Ocean Terrace Access',
          originalImageUrl: greatRoomNCoastal,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildDemoPerspectiveNarrationMap('kitchen', 'W'),
          variants: [
            {
              id: 'var-k-w-remodel-day',
              style: 'chefs_remodel',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: greatRoomNCoastal,
              motionVideoUrl: clipGrCoastal,
              isVirtuallyModified: true,
              promptSummary: 'Cross-angle locked West view opening to ocean terrace',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
      },
    },
    {
      id: 'room-primary-suite-demo',
      name: 'Primary Ocean Suite',
      roomType: 'primary_suite',
      orderIndex: 3,
      overviewTargetDurationSec: 45,
      description: 'Retractable oceanfront glass walls opening onto a private cliffside sunrise balcony with wide-plank white oak and exposed cedar beams.',
      renovationEstimateUsd: 52000,
      anchorDirection: 'N',
      narrationAudioUrl: getDemoMediaUrl('narration-primary-suite-en.mp3'),
      narrationScript:
        'Wake up suspended above the Pacific in the Primary Ocean Suite, acoustically separated into its own serene coastal wing. Facing North, corner-retracting black-framed glass walls open directly onto a private cantilevered sunrise balcony framed by wide-plank white oak floors and warm exposed cedar ceiling beams. Panning East reveals a private honed limestone fireplace and sunlit lounge reading corner tailored for quiet mornings. Turning South leads through a private art gallery into dual boutique walk-in dressing closets and a spa-caliber primary bath featuring radiant heated travertine slabs, steam shower, and an ocean-view soaking tub — while the West exposure sweeps along the elevated Malibu coastline.',
      narrationByLanguage: {
        en: {
          script:
            'Wake up suspended above the Pacific in the Primary Ocean Suite, acoustically separated into its own serene coastal wing. Facing North, corner-retracting black-framed glass walls open directly onto a private cantilevered sunrise balcony framed by wide-plank white oak floors and warm exposed cedar ceiling beams. Panning East reveals a private honed limestone fireplace and sunlit lounge reading corner tailored for quiet mornings. Turning South leads through a private art gallery into dual boutique walk-in dressing closets and a spa-caliber primary bath featuring radiant heated travertine slabs, steam shower, and an ocean-view soaking tub — while the West exposure sweeps along the elevated Malibu coastline.',
          audioUrl: getDemoMediaUrl('narration-primary-suite-en.mp3'),
        },
        es: {
          script:
            'Despierte suspendido sobre el Pacífico en la Suite Principal, aislada acústicamente en su propia ala privada. Al Norte, los ventanales retráctiles de esquina se abren a un balcón privado frente al mar, acompañados por pisos de roble blanco y vigas de cedro. Girando al Este encontrará una chimenea privada de piedra caliza y un sereno rincón de lectura. Al Sur, una galería privada conduce a dos vestidores tipo boutique y un baño spa con piedra travertino con calefacción radiante, ducha de vapor y bañera con vista al océano, mientras el Oeste domina el acantilado costero de Malibú.',
          audioUrl: getDemoMediaUrl('narration-primary-suite-es.mp3'),
        },
        ja: {
          script:
            'リビング棟から音環境を静かに切り離したプライマリー・オーシャンスイートへようこそ。北面のコーナー全開放ガラス扉からは太平洋の朝日を望む専用バルコニーが広がり、ホワイトオークの床とシダー材の梁が極上の落ち着きをもたらします。東面にはプライベート暖炉と読書ラウンジを配置。南面のギャラリー廊下の先には2つの特注ウォークインクローゼットと床暖房付きトラバーチン石材のスパバスルームを備え、西面からはマリブ海岸線の絶景を一望できます。',
          audioUrl: getDemoMediaUrl('narration-primary-suite-ja.mp3'),
        },
        th: {
          script: DEMO_ROOM_THAI_NARRATION['primary-suite'].narration,
          audioUrl: thaiRoomAudio('primary-suite', 'narration'),
        },
      },
      agentSyncByLanguage: {
        en: {
          script:
            'Wake up above the Pacific in the Primary Ocean Suite — retractable oceanfront glass walls, private cantilevered balcony, and serene acoustic separation from the entertaining wing.',
          audioUrl: roomTrackAudio('primary-suite', 'en', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('primary-suite', 'en'),
        },
        es: {
          script:
            'Despierte sobre el Pacífico en la Suite Principal con privacidad acústica total respecto al área social, brisa marina matutina y vistas despejadas al acantilado.',
          audioUrl: roomTrackAudio('primary-suite', 'es', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('primary-suite', 'es'),
        },
        ja: {
          script:
            '太平洋の朝日で目覚めるプライマリー・オーシャンスイートはリビング棟から静かに独立しており、毎朝穏やかな海風と絶景に包まれて目覚めることができます。',
          audioUrl: roomTrackAudio('primary-suite', 'ja', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('primary-suite', 'ja'),
        },
        th: {
          script: DEMO_ROOM_THAI_NARRATION['primary-suite'].agentSync,
          audioUrl: thaiRoomAudio('primary-suite', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('primary-suite', 'th'),
        },
      },
      highlights: DEMO_ROOM_HIGHLIGHTS['primary-suite'],
      perspectives: {
        N: {
          direction: 'N',
          label: 'North — Private Ocean Balcony & Sunrise View',
          originalImageUrl: primarySuiteOcean,
          transitionToNextVideoUrl: null,
          variants: [
            {
              id: 'var-ps-n-coastal-day',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'quiet_morning',
              event: 'none',
              addition: 'none',
              imageUrl: primarySuiteOcean,
              motionVideoUrl: clipPrimarySuite,
              isVirtuallyModified: true,
              promptSummary: 'Modern Coastal Primary Ocean Suite with private sunrise Pacific balcony',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-ps-n-japandi',
              style: 'japandi_zen',
              lighting: 'daylight',
              lifestyle: 'quiet_morning',
              event: 'none',
              addition: 'none',
              imageUrl: primarySuiteNJapandi,
              motionVideoUrl: clipPrimarySuiteJapandi,
              isVirtuallyModified: true,
              promptSummary: 'Organic Japandi serene morning sanctuary overlooking the Pacific',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
        E: {
          direction: 'E',
          label: 'East — Limestone Hearth & Lounge Reading Corner',
          originalImageUrl: primarySuiteE,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildDemoPerspectiveNarrationMap('primary-suite', 'E'),
          variants: [
            {
              id: 'var-ps-e-hearth',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'quiet_morning',
              event: 'none',
              addition: 'none',
              imageUrl: primarySuiteE,
              motionVideoUrl: clipPrimarySuiteE,
              isVirtuallyModified: true,
              promptSummary: 'Suite lounge hearth wall in matching limestone & white oak',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
        S: {
          direction: 'S',
          label: 'South — Private Gallery & Dressing Entry',
          originalImageUrl: primarySuiteS,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildDemoPerspectiveNarrationMap('primary-suite', 'S'),
          variants: [
            {
              id: 'var-ps-s-entry',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: primarySuiteS,
              motionVideoUrl: clipPrimarySuiteS,
              isVirtuallyModified: true,
              promptSummary: 'Private architectural gallery hallway leading into primary suite',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
        W: {
          direction: 'W',
          label: 'West — Coastal Bluff & Terrace Overlook',
          originalImageUrl: primarySuiteW,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildDemoPerspectiveNarrationMap('primary-suite', 'W'),
          variants: [
            {
              id: 'var-ps-w-bluff',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'quiet_morning',
              event: 'none',
              addition: 'none',
              imageUrl: primarySuiteW,
              motionVideoUrl: clipPrimarySuiteW,
              isVirtuallyModified: true,
              promptSummary: 'Sweeping west coastline perspective from private bluff terrace',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
      },
    },
    buildRemoteExecutiveOfficeSpace(now),
    {
      id: 'room-terrace-demo',
      name: 'Infinity Pool & Guest Casita Terrace',
      roomType: 'backyard_pool',
      orderIndex: 5,
      overviewTargetDurationSec: 46,
      description: 'Zero-edge oceanfront pool deck with sunken cedar firepit lounge and optional detached Guest Casita / ADU.',
      renovationEstimateUsd: 125000,
      anchorDirection: 'N',
      narrationAudioUrl: getDemoMediaUrl('narration-terrace-en.mp3'),
      narrationScript:
        'Step out onto the zero-edge infinity terrace — an expansive resort deck perched above the Pacific on two-thirds of an acre of rare level oceanfront land. Facing North, the fifty-two-foot heated saltwater infinity pool with Baja sun shelf and integrated jetted spa blurs directly into the twilight horizon. Panning East reveals the level poolside expansion pad zoned for a detached 650-square-foot glass-walled Guest Casita or ADU pavilion — toggle Additions to inspect this concept live. Looking South connects seamlessly straight back into the Chef Kitchen serving island, while the West deck wraps around a sunken Western Red Cedar firepit, motorized louvered dining pergola, and marine-grade outdoor kitchen built for sunset entertaining.',
      narrationByLanguage: {
        en: {
          script:
            'Step out onto the zero-edge infinity terrace — an expansive resort deck perched above the Pacific on two-thirds of an acre of rare level oceanfront land. Facing North, the fifty-two-foot heated saltwater infinity pool with Baja sun shelf and integrated jetted spa blurs directly into the twilight horizon. Panning East reveals the level poolside expansion pad zoned for a detached 650-square-foot glass-walled Guest Casita or ADU pavilion — toggle Additions to inspect this concept live. Looking South connects seamlessly straight back into the Chef Kitchen serving island, while the West deck wraps around a sunken Western Red Cedar firepit, motorized louvered dining pergola, and marine-grade outdoor kitchen built for sunset entertaining.',
          audioUrl: getDemoMediaUrl('narration-terrace-en.mp3'),
        },
        es: {
          script:
            'Salga a la terraza de la piscina infinita, una cubierta estilo resort sobre dos tercios de acre frente al Pacífico. Al Norte, la piscina climatizada de agua salada de 16 metros con spa integrado y luces subacuáticas se funde con el horizonte. Al Este destaca la plataforma nivelada ideal para una Casita de Invitados acristalada de 60 metros cuadrados — active Adiciones para visualizarla. Al Sur la vista vuelve directo a la cocina de chef, y al Oeste disfrute el fogón hundido de cedro, la pérgola motorizada y la cocina exterior marina bajo las estrellas.',
          audioUrl: getDemoMediaUrl('narration-terrace-es.mp3'),
        },
        ja: {
          script:
            '希少な海沿い平坦地に広がるインフィニティプール・テラスへお進みください。北面には全長16mの温水塩水インフィニティプールとジャグジースパが広がり、夕暮れには水面が太平洋と溶け合います。東面は独立型ガラス張りゲストカシータ（ADU）を増築できるゆとりの拡張エリア。南面はシェフキッチンとサービングバーへ直結し、西面にはシダー材のファイヤーピット、電動ルーバーパーゴラ、耐塩害アウトドアキッチンを備えています。',
          audioUrl: getDemoMediaUrl('narration-terrace-ja.mp3'),
        },
        th: {
          script: DEMO_ROOM_THAI_NARRATION.terrace.narration,
          audioUrl: thaiRoomAudio('terrace', 'narration'),
        },
      },
      agentSyncByLanguage: {
        en: {
          script:
            'Over two-thirds of an acre of level oceanfront land gives this estate extraordinary long-term expansion upside. Toggle Additions below to preview an illustrative detached glass Guest Casita—ideal for family, a private studio, or coastal guests.',
          audioUrl: roomTrackAudio('terrace', 'en', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('terrace', 'en'),
        },
        es: {
          script:
            'Salga a la terraza de la piscina infinita. Active Casita de Invitados en Adiciones para visualizar un pabellón acristalado independiente frente al Pacífico.',
          audioUrl: roomTrackAudio('terrace', 'es', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('terrace', 'es'),
        },
        ja: {
          script:
            'インフィニティプール・テラスでは、増築タブから独立型ガラス張りゲストカシータ（ADU）の将来プランをご確認いただけます。',
          audioUrl: roomTrackAudio('terrace', 'ja', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('terrace', 'ja'),
        },
        th: {
          script: DEMO_ROOM_THAI_NARRATION.terrace.agentSync,
          audioUrl: thaiRoomAudio('terrace', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('terrace', 'th'),
        },
      },
      highlights: DEMO_ROOM_HIGHLIGHTS.terrace,
      perspectives: {
        N: {
          direction: 'N',
          label: 'North — Infinity Edge, Firepit & Pacific Sunset',
          originalImageUrl: poolNTwilight,
          transitionToNextVideoUrl: null,
          variants: [
            {
              id: 'var-t-n-coastal-twilight',
              style: 'modern_coastal',
              lighting: 'twilight',
              lifestyle: 'entertaining',
              event: 'none',
              addition: 'none',
              imageUrl: poolNTwilight,
              motionVideoUrl: clipTerracePool,
              isVirtuallyModified: true,
              promptSummary: 'Twilight infinity pool deck with glowing underwater lights, cedar firepit & pergola dining',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-t-n-add-pool',
              style: 'modern_coastal',
              lighting: 'twilight',
              lifestyle: 'entertaining',
              event: 'none',
              addition: 'infinity_pool',
              imageUrl: poolNTwilight,
              motionVideoUrl: clipTerracePool,
              isVirtuallyModified: true,
              promptSummary: 'Architectural Addition (Est. $110K–$150K concept): Zero-edge Infinity Pool & sunken cedar firepit terrace',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-t-n-add-adu',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'adu_casita',
              imageUrl: additionAduCasita,
              motionVideoUrl: clipTerraceAdu,
              isVirtuallyModified: true,
              promptSummary: 'Architectural Addition (Est. $165K–$220K concept): Detached Glass Guest Casita / ADU Pool Pavilion & Outdoor Kitchen',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-t-n-add-outdoor-kitchen',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'entertaining',
              event: 'none',
              addition: 'outdoor_kitchen',
              imageUrl: additionOutdoorKitchen,
              motionVideoUrl: clipTerraceOutdoorKitchen,
              isVirtuallyModified: true,
              promptSummary: 'Architectural Addition (Est. $55K–$80K concept): Cedar Pergola & Built-In Outdoor Chef Kitchen',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-t-n-event-party',
              style: 'modern_coastal',
              lighting: 'twilight',
              lifestyle: 'entertaining',
              event: 'cocktail_party',
              addition: 'none',
              imageUrl: greatRoomEventParty,
              motionVideoUrl: clipGrParty,
              isVirtuallyModified: true,
              promptSummary: 'Sunset Cocktail Party flowing seamlessly from Great Room to Infinity Terrace',
              generatedAt: now,
              creditsUsed: 30,
            },
            {
              id: 'var-t-n-coastal-day',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: poolNTwilight,
              motionVideoUrl: clipTerracePool,
              isVirtuallyModified: true,
              promptSummary: 'Oceanfront infinity pool terrace & outdoor entertaining lounge',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
        E: {
          direction: 'E',
          label: 'East — Detached Guest Casita / ADU Pad',
          originalImageUrl: additionAduCasita,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildDemoPerspectiveNarrationMap('terrace', 'E'),
          variants: [
            {
              id: 'var-t-e-coastal-day',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: additionAduCasita,
              motionVideoUrl: clipTerraceAdu,
              isVirtuallyModified: true,
              promptSummary: 'Poolside Guest Casita & Outdoor Lounge Pavilion',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
        S: {
          direction: 'S',
          label: 'South — Chef Kitchen & Serving Bar',
          originalImageUrl: kitchenNOriginal,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildDemoPerspectiveNarrationMap('terrace', 'S'),
          variants: [
            {
              id: 'var-t-s-coastal-day',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: kitchenNRemodel,
              motionVideoUrl: clipKitchenRemodel,
              isVirtuallyModified: true,
              promptSummary: 'Direct sightline back to interior entertaining kitchen',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
        W: {
          direction: 'W',
          label: 'West — Sunset Coastal Lounge',
          originalImageUrl: poolNTwilight,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildDemoPerspectiveNarrationMap('terrace', 'W'),
          variants: [
            {
              id: 'var-t-w-coastal-twilight',
              style: 'modern_coastal',
              lighting: 'twilight',
              lifestyle: 'entertaining',
              event: 'none',
              addition: 'none',
              imageUrl: poolNTwilight,
              motionVideoUrl: clipTerracePool,
              isVirtuallyModified: true,
              promptSummary: 'Sunset firepit & twilight horizon deck',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
      },
    },
    ...buildDeepDiveDemoSpaces(now),
  ]
}

/**
 * Full zero-DB, zero-login PropertyTourDTO used by `/property-tours` and `/tour/demo`.
 * Supports both `'stills_audio'` (lower cost & faster delivery — 4K stills + narration/music)
 * and `'full_motion_video'` (full-motion 4K video clips & transitions).
 */
export function buildPublicDemoPropertyTourDTO(
  slug: string = 'demo',
  deliveryMode: PropertyTourDeliveryMode = 'full_motion_video'
): PropertyTourDTO {
  if (isFlagshipTourSlug(slug)) {
    return buildFlagshipShowcaseTourDTO(slug)
  }
  if (isCondoTourSlug(slug)) {
    return buildCondoShowcaseTourDTO(slug)
  }
  const now = new Date().toISOString()
  const rawRooms = buildSampleDemoRooms()
  const rooms: PropertyRoom[] =
    deliveryMode === 'stills_audio'
      ? rawRooms.map((room) => ({
          ...room,
          perspectives: {
            N: {
              ...room.perspectives.N,
              transitionToNextVideoUrl: null,
              variants: room.perspectives.N.variants.map((v) => ({ ...v, motionVideoUrl: null })),
            },
            E: {
              ...room.perspectives.E,
              transitionToNextVideoUrl: null,
              variants: room.perspectives.E.variants.map((v) => ({ ...v, motionVideoUrl: null })),
            },
            S: {
              ...room.perspectives.S,
              transitionToNextVideoUrl: null,
              variants: room.perspectives.S.variants.map((v) => ({ ...v, motionVideoUrl: null })),
            },
            W: {
              ...room.perspectives.W,
              transitionToNextVideoUrl: null,
              variants: room.perspectives.W.variants.map((v) => ({ ...v, motionVideoUrl: null })),
            },
          },
          agentSyncByLanguage: room.agentSyncByLanguage
            ? Object.fromEntries(
                Object.entries(room.agentSyncByLanguage).map(([lang, track]) => [
                  lang,
                  track ? { ...track, videoUrl: null } : track,
                ])
              )
            : undefined,
        }))
      : rawRooms
  return {
    id: 'public-demo-malibu-742',
    userId: 'public-demo',
    producerProfileId: null,
    slug,
    title: '742 Oceanfront Terrace — Modern Coastal Estate',
    propertyAddress: '742 Oceanfront Terrace, Malibu, CA 90265',
    propertySpecs: {
      currency: 'USD',
      priceAmount: 8450000,
      priceUsd: 8450000,
      beds: 5,
      baths: 6.5,
      sqft: 6240,
      areaSqm: 580,
      lotSize: '2,750 m² (0.68 Acres)',
      yearBuilt: 2024,
      listingRef: 'PC-26-841920',
      mlsNumber: '26-841920',
      tenure: 'Freehold',
      propertyType: 'Oceanfront Architectural Estate',
      deliveryMode,
    },
    status: 'published',
    hostingTier: deliveryMode === 'full_motion_video' ? 'cinema' : 'standard',
    deliveryMode,
    monthlyHostingCredits: EXTRA_ACTIVE_LISTING_MONTHLY_CREDITS,
    publishedAt: now,
    hostingRenewedAt: now,
    branding: {
      agencyName: 'Pacific Crest Luxury Estates',
      logoUrl: null,
      primaryColor: '#06b6d4',
      agentName: 'Elena Vance',
      agentTitle: 'Senior Property Advisor · International Estates',
      agentEmail: 'elena@pacificcrestestates.example',
      agentPhone: '+1 (310) 555-0194',
      agentLineId: '@pacificcrest',
      agentWhatsapp: '+13105550194',
      agentPhotoUrl: null,
      ctaLabel: 'Schedule Private Viewing',
      ctaUrl: null,
      hideSceneFlowBranding: false,
      disclosureText:
        'AI-Enhanced Visualization · Grounded in Actual Property Photos & Dimensions',
    },
    defaultRoomId: rooms[1]?.id ?? rooms[0].id,
    availableStyles: ['as_is', 'modern_coastal', 'chefs_remodel', 'japandi_zen', 'old_money_estate'],
    availableLighting: ['daylight', 'golden_hour', 'twilight'],
    availableLifestyles: ['architectural', 'quiet_morning', 'entertaining', 'family_gathering'],
    availableEvents: ['none', 'family_gathering', 'cocktail_party', 'private_dinner', 'holiday_celebration'],
    availableAdditions: ['none', 'wine_cellar_bar', 'outdoor_kitchen', 'infinity_pool', 'adu_casita'],
    availableLanguages: ['en', 'es', 'ja', 'th'],
    musicTracks: [
      {
        id: 'coastal_ambient',
        label: 'Coastal Acoustic',
        mood: 'Warm daytime architectural guitar & ocean breeze pad',
        audioUrl: getDemoMediaUrl('music-coastal-ambient.mp3'),
      },
      {
        id: 'twilight_lounge',
        label: 'Twilight Lounge',
        mood: 'Deep sunset piano & warm Rhodes chords for evening entertaining',
        audioUrl: getDemoMediaUrl('music-twilight-lounge.mp3'),
      },
      {
        id: 'morning_zen',
        label: 'Morning Zen',
        mood: 'Peaceful minimalist piano & soft cello harmonics for Primary Suite & Japandi',
        audioUrl: getDemoMediaUrl('music-morning-zen.mp3'),
      },
    ],
    rooms,
    viewCount: 1428,
    leadCount: 27,
    totalGenerationCredits: 360,
    createdAt: now,
    updatedAt: now,
  }
}
