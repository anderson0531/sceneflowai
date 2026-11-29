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
import { buildDeepDiveDemoSpaces, DEMO_ROOM_HIGHLIGHTS } from './demoDeepContent'
import {
  buildDemoAudioApiUrl,
  DEMO_PERSPECTIVE_NARRATION,
  DEMO_ROOM_THAI_NARRATION,
  type DemoRoomKey,
} from './tourNarration'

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
 * Build cross-angle locked architectural prompt for a room wall (N, E, S, W).
 * When generating E/S/W after the Anchor (N), explicitly locks materials, flooring,
 * paint palette, and light direction to Reference Image #2 (the approved Anchor plate).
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

  const compassNames: Record<CompassDirection, string> = {
    N: 'North wall (primary hero perspective)',
    E: 'East wall (90° clockwise from North)',
    S: 'South wall (180° opposite North)',
    W: 'West wall (90° counter-clockwise from North)',
  }

  const lines: string[] = [
    `Architectural luxury real estate photograph of the ${args.room.name} (${compassNames[args.direction]}).`,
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
      'ARCHITECTURAL GROUNDING (Reference Image 1 = real property photo): Strictly preserve the exact room geometry, window placements, ceiling height, walls, structural columns, doorways, and camera perspective from Reference Image 1. Do NOT invent non-existent rooms, move structural walls, or warp proportions.'
    )
  }

  if (!args.isAnchor && args.hasAnchorReference) {
    lines.push(
      `CROSS-ANGLE CONTINUITY LOCK (Reference Image 2 = approved ${args.room.anchorDirection} Anchor view of this exact same room): Match the exact flooring wood/stone material, wall paint tone, cabinetry finish, countertop stone veining, hardware metal finish, and lighting color temperature from Reference Image 2 so rotating N -> E -> S -> W feels like standing inside one continuous real room.`
    )
  }

  if (args.room.description?.trim()) {
    lines.push(`ROOM CONTEXT: ${args.room.description.trim()}`)
  }

  if (args.customInstructions?.trim()) {
    lines.push(`ADDITIONAL DIRECTIVE: ${args.customInstructions.trim()}`)
  }

  lines.push(
    'CAMERA & QUALITY: Shot on 24mm tilt-shift architectural lens, straight verticals, photorealistic editorial real estate photography, ultra-sharp textures, zero watermarks, zero text overlays, zero fisheye distortion.'
  )

  return lines.join('\n')
}

export function buildPropertyTourUrls(slug: string, baseUrl?: string): {
  shareUrl: string
  embedUrl: string
  iframeCode: string
} {
  const origin = (baseUrl || 'https://sceneflowai.studio').replace(/\/$/, '')
  const shareUrl = `${origin}/tour/${encodeURIComponent(slug)}`
  const embedUrl = `${shareUrl}?embed=1`
  const iframeCode = `<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:16px;"><iframe src="${embedUrl}" title="Interactive Property Tour" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;" allow="fullscreen; autoplay" allowfullscreen loading="lazy"></iframe></div>`
  return { shareUrl, embedUrl, iframeCode }
}

export const PUBLIC_DEMO_TOUR_SLUGS = ['demo', 'malibu-oceanfront-demo'] as const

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
): Record<PropertyLanguageCode, PropertyRoomLocalizedTrack> {
  const scripts = DEMO_PERSPECTIVE_NARRATION[roomKey][dir]
  const perspUrl = (lang: PropertyLanguageCode) =>
    getOptionalDemoMediaUrl(`persp-${roomKey}-${dir.toLowerCase()}-${lang}.mp3`) ||
    buildDemoAudioApiUrl({ roomKey, lang, mode: 'narration', view: dir })
  return {
    en: {
      script: scripts.en,
      audioUrl: perspUrl('en'),
    },
    es: {
      script: scripts.es,
      audioUrl: perspUrl('es'),
    },
    ja: {
      script: scripts.ja,
      audioUrl: perspUrl('ja'),
    },
    th: {
      script: scripts.th,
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

  // Live Vercel Blob CDN In-Scene Agent Sync Videos (8 spaces × 4 languages = 32 slots; resolves automatically as each MP4 is registered in DEMO_MEDIA_URLS)
  const agentSyncVideo = (roomKey: DemoRoomKey, lang: PropertyLanguageCode): string | null =>
    getOptionalDemoMediaUrl(`agent-sync-${roomKey}-${lang}.mp4`)

  const thaiRoomAudio = (roomKey: DemoRoomKey, mode: 'narration' | 'agent'): string =>
    getOptionalDemoMediaUrl(`${mode === 'agent' ? 'agent' : 'narration'}-${roomKey}-th.mp3`) ||
    getOptionalDemoMediaUrl(`narration-${roomKey}-th.mp3`) ||
    buildDemoAudioApiUrl({ roomKey, lang: 'th', mode })

  return [
    {
      id: 'room-aerial-demo',
      name: 'Coastal Aerial & Arrival',
      roomType: 'exterior',
      orderIndex: 0,
      description: 'Drone-like golden-hour coastal approach showcasing cliffside positioning, infinity pool cantilever, and private arrival court.',
      renovationEstimateUsd: null,
      anchorDirection: 'N',
      narrationAudioUrl: getDemoMediaUrl('narration-aerial-en.mp3'),
      narrationScript:
        'Welcome to 742 Oceanfront Terrace in Malibu — a 6,240 square foot coastal estate perched on 0.68 acres above the Pacific. Take an hour to explore every room, compass angle, architectural redesign, and expansion possibility at your own pace.',
      narrationByLanguage: {
        en: {
          script:
            'Welcome to 742 Oceanfront Terrace in Malibu — a 6,240 square foot coastal estate perched on 0.68 acres above the Pacific. Take an hour to explore every room, compass angle, architectural redesign, and expansion possibility at your own pace.',
          audioUrl: getDemoMediaUrl('narration-aerial-en.mp3'),
        },
        es: {
          script:
            'Bienvenidos a 742 Oceanfront Terrace en Malibú: una residencia costera de 580 metros cuadrados sobre un lote privilegiado frente al Pacífico. Tómese el tiempo que desee para explorar cada espacio, rediseño arquitectónico y opción de ampliación.',
          audioUrl: getDemoMediaUrl('narration-aerial-es.mp3'),
        },
        ja: {
          script:
            'マリブの742オーシャンフロント・テラスへようこそ。約580平米の邸宅と太平洋を望む希少な敷地を、ご自身のペースで心ゆくまでご探索ください。すべてのAIビジュアライゼーションは実際の物件写真と寸法に基づいています。',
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
          audioUrl: getDemoMediaUrl('narration-aerial-en.mp3'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('aerial', 'en'),
        },
        es: {
          script:
            'Bienvenidos a 742 Oceanfront Terrace en Malibú: una residencia costera de 580 metros cuadrados frente al Pacífico. Explore cada espacio, rediseño y ampliación a su propio ritmo.',
          audioUrl: getDemoMediaUrl('narration-aerial-es.mp3'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('aerial', 'es'),
        },
        ja: {
          script:
            'マリブの742オーシャンフロント・テラスへようこそ。太平洋を望む希少な邸宅を、ご自身のペースで心ゆくまでご探索ください。',
          audioUrl: getDemoMediaUrl('narration-aerial-ja.mp3'),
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
          originalImageUrl: aerialApproach,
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
          originalImageUrl: aerialApproach,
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
      description: 'Panoramic coastal living room with 14-foot glass sliders, white oak plank floors, and exposed cedar beams.',
      renovationEstimateUsd: 42000,
      anchorDirection: 'N',
      narrationAudioUrl: getDemoMediaUrl('narration-great-room-en.mp3'),
      narrationScript:
        'Welcome to the Oceanfront Great Room. Rotate across all four cardinal walls, drag Compare to inspect the vacant original structure against our Modern Coastal redesign, or switch to Events and Additions to experience a sunset cocktail reception, Sunday family gathering, or custom glass wine cellar.',
      narrationByLanguage: {
        en: {
          script:
            'Welcome to the Oceanfront Great Room. Rotate across all four cardinal walls, drag Compare to inspect the vacant original structure against our Modern Coastal redesign, or switch to Events and Additions to experience a sunset cocktail reception, Sunday family gathering, or custom glass wine cellar.',
          audioUrl: getDemoMediaUrl('narration-great-room-en.mp3'),
        },
        es: {
          script:
            'Bienvenidos al Gran Salón frente al océano. Gire por las cuatro orientaciones, deslice Comparar para ver el espacio original frente al rediseño Costero Moderno, o active Eventos y Adiciones para imaginar una recepción al atardecer, una reunión familiar o una cava de vinos de vidrio.',
          audioUrl: getDemoMediaUrl('narration-great-room-es.mp3'),
        },
        ja: {
          script:
            'オーシャンフロント・グレートルームへようこそ。東西南北の4方向を自由に回転し、比較スライダーで空室状態とモダンコースタルのリデザインを比較したり、イベントや増築タブから家族の集まり、サンセットパーティー、ガラス張りワインバーをプレビューできます。',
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
          audioUrl: getDemoMediaUrl('narration-great-room-en.mp3'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('great-room', 'en'),
        },
        es: {
          script:
            'Bienvenidos a 742 Oceanfront Terrace. Observen cómo estos ventanales de cuatro metros integran el océano Pacífico al salón principal. Usen los controles inferiores para explorar rediseños, eventos privados o una cava acristalada, basados en las dimensiones reales.',
          audioUrl: getDemoMediaUrl('narration-great-room-es.mp3'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('great-room', 'es'),
        },
        ja: {
          script:
            '742オーシャンフロント・テラスへようこそ。高さ4メートルのガラス扉の向こうに、太平洋が広がります。下のコントローラーから、リデザインやパーティー、ワインバー増築をご自身のペースでご体験ください。',
          audioUrl: getDemoMediaUrl('narration-great-room-ja.mp3'),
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
              imageUrl: greatRoomNCoastal,
              motionVideoUrl: clipGrJapandi,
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
          originalImageUrl: greatRoomNOriginal,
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
          originalImageUrl: greatRoomNOriginal,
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
          originalImageUrl: greatRoomNOriginal,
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
      description: 'Compare the dated cherry/granite existing kitchen against a bespoke Taj Mahal quartzite & rift-cut oak remodel.',
      renovationEstimateUsd: 95000,
      anchorDirection: 'N',
      narrationAudioUrl: getDemoMediaUrl('narration-kitchen-en.mp3'),
      narrationScript:
        "Step into the kitchen, where discerning buyers unlock the strongest immediate equity. Drag the Compare slider to transform the original cherry cabinetry into a bespoke Chef's Remodel featuring bookmatched Taj Mahal quartzite and rift-cut white oak—preserving every structural wall.",
      narrationByLanguage: {
        en: {
          script:
            "Step into the kitchen, where discerning buyers unlock the strongest immediate equity. Drag the Compare slider to transform the original cherry cabinetry into a bespoke Chef's Remodel featuring bookmatched Taj Mahal quartzite and rift-cut white oak—preserving every structural wall.",
          audioUrl: getDemoMediaUrl('narration-kitchen-en.mp3'),
        },
        es: {
          script:
            'Entre a la cocina, donde los compradores visionarios obtienen el mayor retorno de valor. Deslice el comparador para transformar los gabinetes originales en una remodelación de chef con cuarcita Taj Mahal y roble blanco, manteniendo intacta la estructura real.',
          audioUrl: getDemoMediaUrl('narration-kitchen-es.mp3'),
        },
        ja: {
          script:
            'キッチンでは比較スライダーを動かすことで、構造壁や窓の配置をそのまま保ちながら、既存の設備からタージマハル・クォーツァイトのアイランドを備えたシェフ仕様リモデルへと刷新した姿をご確認いただけます。',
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
          audioUrl: getDemoMediaUrl('narration-kitchen-en.mp3'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('kitchen', 'en'),
        },
        es: {
          script:
            'Entre a la cocina, donde los compradores visionarios obtienen el mayor retorno de valor. Deslice el comparador para transformar los gabinetes originales en una remodelación de chef con cuarcita Taj Mahal y roble blanco.',
          audioUrl: getDemoMediaUrl('narration-kitchen-es.mp3'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('kitchen', 'es'),
        },
        ja: {
          script:
            'キッチンでは比較スライダーを動かすことで、構造壁や窓の配置をそのまま保ちながら、シェフ仕様リモデルへと刷新した姿をご確認いただけます。',
          audioUrl: getDemoMediaUrl('narration-kitchen-ja.mp3'),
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
          originalImageUrl: kitchenNOriginal,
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
          originalImageUrl: kitchenNOriginal,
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
          originalImageUrl: kitchenNOriginal,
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
      description: 'Retractable oceanfront glass walls opening onto a private cliffside sunrise balcony with wide-plank white oak and exposed cedar beams.',
      renovationEstimateUsd: 52000,
      anchorDirection: 'N',
      narrationAudioUrl: getDemoMediaUrl('narration-primary-suite-en.mp3'),
      narrationScript:
        'Wake up above the Pacific in the Primary Ocean Suite. Retractable black-framed glass doors open onto a private cantilevered terrace, while wide-plank white oak and exposed cedar ceiling beams create effortless resort calm.',
      narrationByLanguage: {
        en: {
          script:
            'Wake up above the Pacific in the Primary Ocean Suite. Retractable black-framed glass doors open onto a private cantilevered terrace, while wide-plank white oak and exposed cedar ceiling beams create effortless resort calm.',
          audioUrl: getDemoMediaUrl('narration-primary-suite-en.mp3'),
        },
        es: {
          script:
            'Despierte sobre el Pacífico en la Suite Principal. Sus puertas retráctiles de cristal se abren hacia una terraza privada frente al mar, mientras el roble blanco y las vigas de cedro crean una serenidad incomparable de resort.',
          audioUrl: getDemoMediaUrl('narration-primary-suite-es.mp3'),
        },
        ja: {
          script:
            '太平洋の朝日で目覚めるプライマリー・オーシャンスイートです。全開するガラス扉の先にはプライベートテラスが広がり、ホワイトオークの床とシダー材の梁が極上の安らぎをもたらします。',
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
          audioUrl: getDemoMediaUrl('narration-primary-suite-en.mp3'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('primary-suite', 'en'),
        },
        es: {
          script:
            'Despierte sobre el Pacífico en la Suite Principal con privacidad acústica total respecto al área social, brisa marina matutina y vistas despejadas al acantilado.',
          audioUrl: getDemoMediaUrl('narration-primary-suite-es.mp3'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('primary-suite', 'es'),
        },
        ja: {
          script:
            '太平洋の朝日で目覚めるプライマリー・オーシャンスイートはリビング棟から静かに独立しており、毎朝穏やかな海風と絶景に包まれて目覚めることができます。',
          audioUrl: getDemoMediaUrl('narration-primary-suite-ja.mp3'),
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
          originalImageUrl: greatRoomNOriginal,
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
              imageUrl: primarySuiteOcean,
              motionVideoUrl: clipPrimarySuite,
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
          originalImageUrl: greatRoomNOriginal,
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
              imageUrl: greatRoomECoastal,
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
          originalImageUrl: greatRoomSCoastal,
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
              imageUrl: greatRoomSCoastal,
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
          originalImageUrl: aerialApproach,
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
              imageUrl: aerialApproach,
              motionVideoUrl: clipAerialApproach,
              isVirtuallyModified: true,
              promptSummary: 'Sweeping west coastline perspective from private bluff terrace',
              generatedAt: now,
              creditsUsed: 30,
            },
          ],
        },
      },
    },
    {
      id: 'room-terrace-demo',
      name: 'Infinity Pool & Guest Casita Terrace',
      roomType: 'backyard_pool',
      orderIndex: 4,
      description: 'Zero-edge oceanfront pool deck with sunken cedar firepit lounge and optional detached Guest Casita / ADU.',
      renovationEstimateUsd: 125000,
      anchorDirection: 'N',
      narrationAudioUrl: getDemoMediaUrl('narration-terrace-en.mp3'),
      narrationScript:
        'Step out onto the zero-edge infinity terrace. At twilight, underwater lighting meets the Pacific horizon around a sunken cedar firepit. Toggle Guest Casita under Additions to preview a detached glass-walled ADU and outdoor chef kitchen.',
      narrationByLanguage: {
        en: {
          script:
            'Step out onto the zero-edge infinity terrace. At twilight, underwater lighting meets the Pacific horizon around a sunken cedar firepit. Toggle Guest Casita under Additions to preview a detached glass-walled ADU and outdoor chef kitchen.',
          audioUrl: getDemoMediaUrl('narration-terrace-en.mp3'),
        },
        es: {
          script:
            'Salga a la terraza de la piscina infinita. Al atardecer, la iluminación subacuática y el fogón de cedro crean un lounge privado de primer nivel. Active Casita de Invitados en Adiciones para visualizar un pabellón acristalado independiente con cocina exterior.',
          audioUrl: getDemoMediaUrl('narration-terrace-es.mp3'),
        },
        ja: {
          script:
            'インフィニティプール・テラスへお進みください。トワイライトには水面を照らす光とシダー材のファイヤーピットが特別な空間を演出します。増築タブからゲストカシータを選ぶと、独立型ガラス張りADUとアウトドアキッチンの将来プランをご確認いただけます。',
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
          audioUrl: getDemoMediaUrl('narration-terrace-en.mp3'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('terrace', 'en'),
        },
        es: {
          script:
            'Salga a la terraza de la piscina infinita. Active Casita de Invitados en Adiciones para visualizar un pabellón acristalado independiente frente al Pacífico.',
          audioUrl: getDemoMediaUrl('narration-terrace-es.mp3'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: agentSyncVideo('terrace', 'es'),
        },
        ja: {
          script:
            'インフィニティプール・テラスでは、増築タブから独立型ガラス張りゲストカシータ（ADU）の将来プランをご確認いただけます。',
          audioUrl: getDemoMediaUrl('narration-terrace-ja.mp3'),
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
          originalImageUrl: greatRoomNOriginal,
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
              imageUrl: additionAduCasita,
              motionVideoUrl: clipTerraceAdu,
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
          originalImageUrl: greatRoomNOriginal,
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
          originalImageUrl: greatRoomNOriginal,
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
