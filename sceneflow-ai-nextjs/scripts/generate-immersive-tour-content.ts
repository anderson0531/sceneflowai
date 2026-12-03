#!/usr/bin/env tsx
/**
 * SceneFlow Immersive Tour™ — Unified Deep Content, Studio Thai Audio & In-Scene Agent Sync Pipeline
 *
 * Powers the full 8-space, 24-deep-dive-chapter Malibu Oceanfront Estate demo across EN / ES / JA / TH:
 *   Spaces (8):
 *     1. aerial          — Coastal Aerial & Arrival
 *     2. great-room      — Oceanfront Great Room
 *     3. kitchen         — Chef's Kitchen Remodel
 *     4. primary-suite   — Primary Ocean Suite
 *     5. terrace         — Infinity Pool & Guest Casita Terrace
 *     6. features        — Home Features & Smart Systems (Wine Vault, Wellness Spa, 16 kW Solar/Lutron)
 *     7. neighborhood    — Neighborhood & Beaches (Point Dume/Zuma, Country Mart/Nobu, Trails, LAX)
 *     8. schools         — Top Schools & Community (SMMUSD 9/10 K-12, Pepperdine, Bluffs Park)
 *
 *   Deep-Dive Feature Chapters (24 = 3 per space × 8 spaces × 4 languages = 96 localized audio chapters)
 *   In-Scene Agent Sync Video Matrix (8 spaces × 4 languages = 32 lip-synced MP4 slots)
 *
 * Modes:
 *   --mode=audit
 *       Displays complete coverage inventory & API credential readiness across all 8 spaces × 4 languages.
 *
 *   --mode=thai-audition
 *       Synthesizes side-by-side studio Thai review MP3s in `public/media/property-tours/demo/thai-audition/`:
 *         - Google Gemini 2.5 Pro TTS (`gemini-2.5-pro-tts`, `th-TH`, native Bangkok Thai director prompt)
 *         - Google Cloud Chirp 3 HD (`th-TH-Chirp3-HD-Aoede`)
 *
 *   --mode=plates [--spaces=features,neighborhood,schools] [--upload-blob] [--force] [--dry-run]
 *       Generates bespoke photorealistic 16:9 2K plates via Vertex Gemini Image for the deep-dive spaces
 *       (office, features, neighborhood, schools) and auto-registers them in `src/lib/propertyTours/demoMediaUrls.ts`.
 *
 *   --mode=bespoke-upgrades [--spaces=...] [--clip-duration=8] [--upload-blob] [--force] [--dry-run]
 *       Generates bespoke plates (Vertex Gemini Image) and 8s motion clips (Vertex Veo 3.1 / Direct Kling)
 *       to replace reused stock/room visuals.
 *
 *   --mode=audio [--langs=th,en,es,ja] [--spaces=...] [--thai-engine=gemini-pro|chirp3]
 *                [--voice-engine=gemini|chirp3] [--include-highlights] [--include-walls] [--upload-blob] [--force] [--dry-run]
 *       Synthesizes GCP studio-grade room narration, agent sync audio, deep-dive highlight chapters, and/or
 *       N/E/S/W cardinal wall narrations, uploads to Vercel Blob CDN, and updates `demoMediaUrls.ts`.
 *
 *   --mode=agent-sync [--langs=th,es,ja,en] [--spaces=...] [--thai-engine=gemini-pro|chirp3]
 *                     [--generate-base-veo] [--reuse-presenter-base=great-room] [--upload-blob] [--force] [--dry-run]
 *       Produces missing In-Scene Agent Sync MP4s across all 9 spaces × 4 languages:
 *         - Renders missing EN base Veo 3.1 presenter clips (`--generate-base-veo`) via GCP Vertex AI using Elena Vance's
 *           reference portrait + space keyframe, OR reuses an existing room's EN presenter base (`--reuse-presenter-base`).
 *         - Runs audio-driven lip-sync via Direct Kling API (`KLING_ACCESS_KEY`/`KLING_SECRET_KEY`) using GCP studio audio.
 *
 *   --mode=all
 *       Runs `plates` -> `audio` (with `--include-highlights`) -> `agent-sync`.
 *
 * Examples:
 *   npm run tour:content -- --mode=audit
 *   npm run tour:content -- --mode=thai-audition
 *   npm run tour:content -- --mode=audio --langs=th --include-highlights --thai-engine=gemini-pro --upload-blob
 *   npm run tour:content -- --mode=plates --spaces=office,features,neighborhood,schools --upload-blob
 *   npm run tour:content -- --mode=agent-sync --langs=th --generate-base-veo --upload-blob
 */

import * as dotenv from 'dotenv'
import fs from 'node:fs'
import path from 'node:path'
import { DEMO_MEDIA_URLS, getOptionalDemoMediaUrl } from '../src/lib/propertyTours/demoMediaUrls'
import {
  DEMO_ROOM_HIGHLIGHTS,
  type ExtendedDemoRoomKey,
} from '../src/lib/propertyTours/demoDeepContent'
import { buildPublicDemoPropertyTourDTO } from '../src/lib/propertyTours/hostingPolicy'
import {
  DEMO_PERSPECTIVE_NARRATION,
  DEMO_ROOM_KEY_TO_ID,
} from '../src/lib/propertyTours/tourNarration'
import { synthesizeGeminiFlashMp3 } from '../src/lib/tts/geminiFlashTts'
import { synthesizeGoogleChirp3Mp3 } from '../src/lib/tts/googleChirp3Tts'
import { getVertexAIAuthToken } from '../src/lib/vertexai/client'
import { generateVertexImage } from '../src/lib/vertexai/vertexImageClient'
import {
  downloadVideoFile,
  generateVideoWithVeo,
  waitForVideoCompletion,
} from '../src/lib/gemini/videoClient'
import { hasDirectKlingCredentials } from '../src/lib/kling/config'
import {
  runKlingLipSync,
  runKlingOmniImage,
  runKlingVideo,
} from '../src/lib/kling/klingDirectClient'
import type { CompassDirection, PropertyLanguageCode } from '../src/lib/propertyTours/types'

// Load environment credentials cleanly (matching Next.js precedence)
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env.development.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env.production.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env.vercel.local') })

const ALL_SPACES: readonly ExtendedDemoRoomKey[] = [
  'aerial',
  'great-room',
  'kitchen',
  'primary-suite',
  'office',
  'terrace',
  'features',
  'neighborhood',
  'schools',
] as const

const DEEP_DIVE_PLATE_SPACES = ['office', 'features', 'neighborhood', 'schools'] as const
type DeepDivePlateSpace = (typeof DEEP_DIVE_PLATE_SPACES)[number]

const ALL_LANGS: readonly PropertyLanguageCode[] = ['en', 'es', 'ja', 'th'] as const
const NON_ANCHOR_DIRS: readonly Exclude<CompassDirection, 'N'>[] = ['E', 'S', 'W'] as const

type RunMode =
  | 'audit'
  | 'thai-audition'
  | 'plates'
  | 'bespoke-upgrades'
  | 'audio'
  | 'overview-clips'
  | 'agent-sync'
  | 'all'
type ThaiEngine = 'gemini-pro' | 'chirp3'
type GeneralVoiceEngine = 'gemini' | 'chirp3'

const GEMINI_LOCALE_BY_LANG: Record<PropertyLanguageCode, string> = {
  en: 'en-US',
  es: 'es-ES',
  ja: 'ja-JP',
  th: 'th-TH',
}

const GEMINI_DIRECTOR_NOTES_BY_LANG: Record<PropertyLanguageCode, string> = {
  en: 'Warm, articulate luxury architectural real estate advisor; calm consultative tone, crisp pacing, welcoming elegance.',
  es: 'Asesora inmobiliaria de lujo cálida y profesional; español natural y elegante, ritmo pausado y cercano.',
  ja: '洗練された高級不動産アドバイザー。落ち着いた丁寧で温かみのある日本語、自然な抑揚と聞き取りやすい間合い。',
  th: 'คุณคือที่ปรึกษาอสังหาริมทรัพย์ระดับลักชัวรีชาวไทย พูดภาษาไทยสำเนียงกรุงเทพฯ ที่เป็นธรรมชาติ นุ่มนวล อบอุ่น มีระดับ ออกเสียงวรรณยุกต์ทั้งห้าเสียงชัดเจน จังหวะการพูดสบายๆ น่าฟัง ไม่เร่งรีบ และไม่มีสำเนียงต่างชาติ',
}

/**
 * Bespoke photorealistic plate prompts for the 4 deep-dive spaces (16 viewpoints)
 * when running `--mode=plates`.
 *
 * Continuity architecture:
 * - `anchorMode: 'room-360'` (e.g., `office`): Single enclosed room rendered as a true 360°
 *   continuity sequence. View `N` (0° Base Anchor) is generated FIRST without references, then
 *   passed as **Reference Image 1** into `E` (+90° Right), `S` (180° Opposite), and `W` (-90° Left)
 *   using camera-relative rotation prompts (never abstract cardinal compass labels) so flooring,
 *   ceiling beams, plaster finish, window mullions, and daylight direction remain locked.
 * - `anchorMode: 'estate-palette'` (e.g., `features`, `neighborhood`, `schools`): Distinct zones
 *   across the estate / community that share consistent California coastal golden-hour color grade
 *   and architectural palette.
 */
interface DeepDivePlateSpec {
  filename: string
  rotationLabel: '0° Base Anchor' | '+90° Right' | '180° Opposite' | '-90° Left'
  anchorMode: 'room-360' | 'estate-palette'
  prompt: string
}

const DEEP_DIVE_PLATE_PROMPTS: Record<
  DeepDivePlateSpace,
  Record<CompassDirection, DeepDivePlateSpec>
> = {
  office: {
    N: {
      filename: 'plate-office-n.jpg',
      rotationLabel: '0° Base Anchor',
      anchorMode: 'room-360',
      prompt:
        'Base Anchor Plate (0° hero viewpoint): Ultra-photorealistic 16:9 architectural real estate photograph of a luxury oceanfront Remote Executive Office inside a modern coastal Malibu estate. Camera positioned at the exact center of the room at eye level (1.5m), looking straight ahead across a floating 9-foot rift-cut white oak executive desk with sleek minimal dual-monitor workstation toward floor-to-ceiling matte-black bronze-framed Fleetwood panoramic glass overlooking the Pacific Ocean. Wide-plank natural white oak flooring running left-to-right, exposed Western Red Cedar ceiling beams, warm alabaster lime-plaster side walls, warm golden coastal morning daylight entering from the panoramic window ahead. Shot on 24mm tilt-shift architectural lens, dead-straight vertical lines, Architectural Digest editorial quality, zero people, zero text or watermarks.',
    },
    E: {
      filename: 'plate-office-e.jpg',
      rotationLabel: '+90° Right',
      anchorMode: 'room-360',
      prompt:
        'Using Reference Image 1 as the exact same room and architectural continuity anchor, keep the camera standing in the exact same center spot at eye level (1.5m) and rotate the camera 90 degrees to the right (+90° clockwise). The right edge of Reference Image 1 (right end of the floating rift-cut white oak desk, floor-to-ceiling matte-black Fleetwood ocean window wall, wide-plank white oak floor boards, and exposed Western Red Cedar ceiling beams) continues seamlessly onto the left edge of this frame. Primary warm coastal daylight now enters from the left window wall. Centered on the newly revealed wall ahead is a bespoke floor-to-ceiling fluted American walnut library wall and broadcast-ready video conference backdrop with recessed warm 97-CRI LED shelf illumination, curated architectural books and ceramic sculptures, tailored cognac leather executive chair in the left foreground, and brushed brass Lutron keypad on warm alabaster lime-plaster wall. Exact same material palette, wood grain, ceiling height, and daylight grade as Reference Image 1. Shot on 24mm tilt-shift architectural lens, dead-straight verticals, zero people, zero text or watermarks.',
    },
    S: {
      filename: 'plate-office-s.jpg',
      rotationLabel: '180° Opposite',
      anchorMode: 'room-360',
      prompt:
        'Using Reference Image 1 as the exact same room and architectural continuity anchor, keep the camera standing in the exact same center spot at eye level (1.5m) and rotate the camera 180 degrees directly opposite Reference Image 1 (90 degrees to the right of the fluted walnut library wall). The floor-to-ceiling Pacific ocean glass from Reference Image 1 is now directly behind the camera, casting soft, even frontal coastal daylight across the opposite wall. Match the exact wide-plank natural white oak flooring, exposed Western Red Cedar ceiling beams, warm alabaster lime-plaster walls, and matte-black bronze trim from Reference Image 1. The edge of the fluted walnut library wall wraps neatly along the far left corner; the main wall ahead features double-laminated acoustic matte-black steel-and-glass pocket entry doors (STC-58), a quiet cognac leather reading lounge chair, and a recessed Taj Mahal quartzite refreshment alcove with plumbed built-in espresso machine and under-counter beverage chiller. Shot on 24mm tilt-shift architectural lens, dead-straight verticals, zero people, zero text or watermarks.',
    },
    W: {
      filename: 'plate-office-w.jpg',
      rotationLabel: '-90° Left',
      anchorMode: 'room-360',
      prompt:
        'Using Reference Image 1 as the exact same room and architectural continuity anchor, keep the camera standing in the exact same center spot at eye level (1.5m) and rotate the camera 90 degrees to the left (-90° counter-clockwise from Reference Image 1). The left edge of Reference Image 1 (left end of the floating rift-cut white oak desk, corner of the matte-black Fleetwood ocean window wall, wide-plank white oak floor boards, and exposed Western Red Cedar ceiling beams) continues seamlessly onto the right edge of this frame. Primary warm coastal daylight enters from the ocean glass on the right. Ahead, matte-black corner-retracting Fleetwood glass sliders open wide onto a private cantilevered teak blufftop thinking balcony suspended over the Malibu Pacific coastline with two minimalist teak lounge chairs and tranquil ocean horizon. Exact same architectural finishes and lighting grade as Reference Image 1. Shot on 24mm tilt-shift architectural lens, dead-straight verticals, zero people, zero text or watermarks.',
    },
  },
  features: {
    N: {
      filename: 'plate-features-n.jpg',
      rotationLabel: '0° Base Anchor',
      anchorMode: 'estate-palette',
      prompt:
        'Ultra-photorealistic 16:9 architectural real estate photograph of a custom 500-bottle floor-to-ceiling frameless glass climate-controlled wine vault and bookmatched Taj Mahal quartzite tasting wet bar inside a modern coastal Malibu estate. Warm rift-cut white oak racking, recessed LED museum lighting, unlacquered brass fixtures, wide-plank white oak floors, exposed Western Red Cedar ceiling beams. Shot on 24mm tilt-shift lens, dead-straight verticals, editorial Architectural Digest style, zero text or watermarks.',
    },
    E: {
      filename: 'plate-features-e.jpg',
      rotationLabel: '+90° Right',
      anchorMode: 'estate-palette',
      prompt:
        'Ultra-photorealistic 16:9 architectural photograph matching the exact modern coastal Malibu estate palette (warm alabaster plaster, wide-plank white oak, exposed Western Red Cedar beams, matte-black bronze glass frames): a private indoor-outdoor luxury home wellness sanctuary featuring a panoramic Western Red Cedar Finnish sauna with glass wall, dark basalt cold-plunge tub, and sunlit coastal fitness studio opening onto ocean-breeze olive landscaping. Warm golden hour light, 24mm tilt-shift architectural lens, dead-straight verticals, zero text.',
    },
    S: {
      filename: 'plate-features-s.jpg',
      rotationLabel: '180° Opposite',
      anchorMode: 'estate-palette',
      prompt:
        'Ultra-photorealistic 16:9 twilight architectural photograph of the same modern Malibu coastal estate exterior (Western Red Cedar soffits, warm plaster, matte-black bronze glazing) showcasing an architectural low-profile solar roof array integrated seamlessly into cedar eaves, glowing Lutron warm architectural landscape lighting, illuminated zero-edge infinity pool, and discreet wall-mounted smart home battery glass enclosure. Editorial photography, 24mm tilt-shift lens, zero text.',
    },
    W: {
      filename: 'plate-features-w.jpg',
      rotationLabel: '-90° Left',
      anchorMode: 'estate-palette',
      prompt:
        'Ultra-photorealistic 16:9 interior architectural detail photograph matching the exact modern Malibu estate palette: a luxury oceanfront gallery corridor with towering 14-foot matte-black bronze-anodized Fleetwood marine-grade glass pocket sliders, acoustic double-glazed Pacific views, bespoke Lutron brushed brass keypad on warm alabaster plaster wall, wide-plank white oak flooring, and concealed linear HVAC diffusers. Crisp daylight, 24mm tilt-shift lens, dead-straight verticals, zero text.',
    },
  },
  neighborhood: {
    N: {
      filename: 'plate-neighborhood-n.jpg',
      rotationLabel: '0° Base Anchor',
      anchorMode: 'estate-palette',
      prompt:
        'Ultra-photorealistic golden-hour coastal aerial photograph of Malibu Point Dume and Zuma Beach sandy cove with turquoise Pacific surf, scenic private blufftop footpath winding down to uncrowded golden sand, dramatic coastal cliffs, and warm California sunlight. Editorial drone photography, zero text or watermarks.',
    },
    E: {
      filename: 'plate-neighborhood-e.jpg',
      rotationLabel: '+90° Right',
      anchorMode: 'estate-palette',
      prompt:
        'Ultra-photorealistic golden-hour lifestyle architectural photograph of an upscale Malibu coastal village courtyard inspired by Malibu Country Mart with olive trees, cedar pergolas, boutique luxury shops, artisanal coffee patio, and oceanfront sunset dining ambiance. Matching warm California coastal golden-hour grade, editorial travel & real estate photography, zero text or logos.',
    },
    S: {
      filename: 'plate-neighborhood-s.jpg',
      rotationLabel: '180° Opposite',
      anchorMode: 'estate-palette',
      prompt:
        'Ultra-photorealistic warm coastal landscape photograph of a scenic coastal ridge trailhead in the Santa Monica Mountains above Malibu looking down across sunlit green canyons toward the sparkling blue Pacific Ocean. Matching warm California coastal daylight grade, editorial nature & real estate photography, zero text.',
    },
    W: {
      filename: 'plate-neighborhood-w.jpg',
      rotationLabel: '-90° Left',
      anchorMode: 'estate-palette',
      prompt:
        'Ultra-photorealistic golden-hour photograph looking down scenic Pacific Coast Highway curving beside the sparkling Malibu oceanfront toward Santa Monica Bay in the distance, palm silhouettes, serene luxury coastal lifestyle drive. Matching warm golden-hour color grade, editorial photography, zero text.',
    },
  },
  schools: {
    N: {
      filename: 'plate-schools-n.jpg',
      rotationLabel: '0° Base Anchor',
      anchorMode: 'estate-palette',
      prompt:
        'Ultra-photorealistic sunlit architectural photograph of a prestigious, modern California coastal elementary school campus in Malibu with open-air timber courtyards, lush native gardens, bright glass-walled STEM classrooms, and mountain backdrop under clear blue skies. Warm welcoming daylight, editorial photography, zero text or readable signage.',
    },
    E: {
      filename: 'plate-schools-e.jpg',
      rotationLabel: '+90° Right',
      anchorMode: 'estate-palette',
      prompt:
        'Ultra-photorealistic architectural photograph of a modern coastal Malibu high school STEM and marine science campus overlooking the Pacific hills, featuring contemporary glass learning pavilions, sun-drenched athletic fields, and manicured eucalyptus trees. Bright coastal daylight, editorial photography, zero text.',
    },
    S: {
      filename: 'plate-schools-s.jpg',
      rotationLabel: '180° Opposite',
      anchorMode: 'estate-palette',
      prompt:
        'Ultra-photorealistic golden-hour panoramic photograph of a hillside Mediterranean-modern coastal California university campus overlooking the Pacific Ocean in Malibu, terraced green lawns, palm-lined walkways, and serene ocean horizon. Editorial real estate neighborhood photography, zero text.',
    },
    W: {
      filename: 'plate-schools-w.jpg',
      rotationLabel: '-90° Left',
      anchorMode: 'estate-palette',
      prompt:
        'Ultra-photorealistic warm afternoon photograph of a manicured coastal Malibu blufftop community park overlooking the Pacific Ocean with green grass fields, shaded cedar picnic pavilions, coastal walking paths, and golden sunset glow over the water. Editorial photography, zero text.',
    },
  },
}

interface BespokeUpgradeSpec {
  space: ExtendedDemoRoomKey
  plateFilename: string
  clipFilename: string
  anchorPlateRelativePath?: string
  platePrompt: string
  clipPrompt: string
}

const BESPOKE_UPGRADE_SPECS: readonly BespokeUpgradeSpec[] = [
  {
    space: 'primary-suite',
    plateFilename: 'plate-primary-suite-e.jpg',
    clipFilename: 'clip-primary-suite-e.mp4',
    anchorPlateRelativePath: 'public/images/property-tours/demo/primary-suite-ocean.jpg',
    platePrompt:
      'Rotate camera +90 degrees right inside the exact same Malibu oceanfront Primary Ocean Suite architectural style: minimalist honed limestone fireplace hearth wall, warm wide-plank European white oak floors, twin boucle lounge chairs by floor-to-ceiling ocean glass, tranquil coastal daylight, zero text.',
    clipPrompt:
      'Slow steady architectural gimbal pan across the Primary Ocean Suite limestone fireplace hearth and serene reading lounge overlooking the sunlit Malibu oceanfront, zero people, zero text.',
  },
  {
    space: 'primary-suite',
    plateFilename: 'plate-primary-suite-s.jpg',
    clipFilename: 'clip-primary-suite-s.mp4',
    anchorPlateRelativePath: 'public/images/property-tours/demo/primary-suite-ocean.jpg',
    platePrompt:
      'Turn camera 180 degrees opposite inside the Primary Ocean Suite sanctuary leading through bespoke rift-sawn white oak walk-in dressing closets into a tranquil heated travertine primary spa bath featuring a sculptural freestanding soaking tub, dual monolithic stone vanity, and framed Pacific ocean horizon window. Ultra-photorealistic editorial photography, zero text.',
    clipPrompt:
      'Gentle forward architectural glide from the custom oak dressing gallery into the sunlit Primary Spa Bath overlooking a sculpted soaking tub and ocean window, zero people, zero text.',
  },
  {
    space: 'primary-suite',
    plateFilename: 'plate-primary-suite-w.jpg',
    clipFilename: 'clip-primary-suite-w.mp4',
    anchorPlateRelativePath: 'public/images/property-tours/demo/primary-suite-ocean.jpg',
    platePrompt:
      'Rotate camera -90 degrees left out onto the Primary Ocean Suite private cantilevered western balcony overlooking the shimmering Malibu coastline and blufftop cypress trees in golden morning sunlight, frameless glass balustrade and warm travertine deck, zero text.',
    clipPrompt:
      'Slow cinematic architectural pan along the Primary Suite cantilevered glass balcony revealing sweeping west Malibu coastline views in warm coastal light, zero people, zero text.',
  },
  {
    space: 'terrace',
    plateFilename: 'plate-terrace-outdoor-kitchen.jpg',
    clipFilename: 'clip-terrace-addition-outdoor_kitchen.mp4',
    anchorPlateRelativePath: 'public/images/property-tours/demo/pool-n-twilight.jpg',
    platePrompt:
      'Transform a sunlit golden-hour zone beside the exact same Malibu oceanfront pool terrace into a custom Western Red Cedar louvered pergola housing an architectural Outdoor Chef Kitchen: honed waterfall Taj Mahal quartzite island, built-in Wolf stainless steel grill, sunken limestone barstools, and Pacific ocean horizon directly behind, zero text.',
    clipPrompt:
      'Gentle gimbal orbit showcasing the new cedar pergola and built-in Taj Mahal quartzite Outdoor Chef Kitchen glowing softly at golden hour beside the Pacific cliffside terrace, zero people, zero text.',
  },
  {
    space: 'great-room',
    plateFilename: 'plate-great-room-n-japandi.jpg',
    clipFilename: 'clip-great-room-redesign-japandi-custom.mp4',
    anchorPlateRelativePath: 'public/images/property-tours/demo/great-room-n-coastal.jpg',
    platePrompt:
      'Preserve the exact 14-foot retractable glass pocket sliders, white oak plank floor geometry, exposed ceiling beam grid, and Pacific ocean horizon of the reference Great Room, while restaging ALL interior furnishings in Organic Japandi Zen aesthetic: low-profile natural hinoki timber sofa in raw warm linen, sculptural travertine coffee table, woven paper floor lanterns, ceramic tea vessel, tranquil daylight, zero text.',
    clipPrompt:
      'Slow calm architectural gimbal glide across the Organic Japandi Zen Great Room with natural timber sofa, travertine table, and wide-open 14-foot ocean sliders framing gentle Pacific waves, zero people, zero text.',
  },
  {
    space: 'primary-suite',
    plateFilename: 'plate-primary-suite-japandi.jpg',
    clipFilename: 'clip-primary-suite-japandi.mp4',
    anchorPlateRelativePath: 'public/images/property-tours/demo/primary-suite-ocean.jpg',
    platePrompt:
      'Preserve the exact oceanfront glass slider window frame, ocean view horizon, and architectural shell of the reference Primary Ocean Suite while transforming furnishings into serene Organic Japandi Zen sanctuary: low platform hinoki oak bed frame, textured beige bouclé bedding, soft linen drapery panels, minimalist ceramic bedside sconces, tranquil morning daylight, zero text.',
    clipPrompt:
      'Smooth tranquil gimbal push-in through the Organic Japandi Primary Ocean Suite toward the open Pacific Ocean glass balcony in soft morning light, zero people, zero text.',
  },
]

function getFlag(argv: string[], name: string): string | undefined {
  const prefix = `--${name}=`
  const found = argv.find((a) => a.startsWith(prefix))
  return found ? found.slice(prefix.length) : undefined
}

// ============================================================================
// GCP STUDIO AUDIO SYNTHESIS ENGINES (Gemini Pro/Flash TTS + Google Chirp 3 HD)
// ============================================================================

async function synthGeminiStudio(
  script: string,
  lang: PropertyLanguageCode,
  isAgent: boolean,
  modelName?: string
): Promise<Buffer> {
  return synthesizeGeminiFlashMp3({
    text: script,
    voiceId: isAgent ? 'gemini-Aoede' : 'gemini-Kore',
    languageCode: GEMINI_LOCALE_BY_LANG[lang],
    directorNotes: GEMINI_DIRECTOR_NOTES_BY_LANG[lang],
    audioType: isAgent ? 'dialogue' : 'narration',
    modelName: modelName || (lang === 'th' ? 'gemini-2.5-pro-tts' : undefined),
    timeoutMs: 45_000,
  })
}

async function synthChirp3(script: string, lang: PropertyLanguageCode): Promise<Buffer> {
  return synthesizeGoogleChirp3Mp3(script, lang, { speakingRate: 0.95 })
}

async function synthesizeStudioAudio(args: {
  script: string
  lang: PropertyLanguageCode
  isAgent: boolean
  thaiEngine: ThaiEngine
  generalEngine: GeneralVoiceEngine
}): Promise<{ buffer: Buffer; provider: string }> {
  if (args.lang === 'th') {
    const order: ThaiEngine[] =
      args.thaiEngine === 'chirp3' ? ['chirp3', 'gemini-pro'] : ['gemini-pro', 'chirp3']

    let lastErr: unknown = null
    for (const eng of order) {
      try {
        if (eng === 'gemini-pro') {
          try {
            const buffer = await synthGeminiStudio(args.script, 'th', args.isAgent, 'gemini-2.5-pro-tts')
            return { buffer, provider: 'gemini-2.5-pro-tts' }
          } catch {
            const buffer = await synthGeminiStudio(args.script, 'th', args.isAgent, 'gemini-2.5-flash-tts')
            return { buffer, provider: 'gemini-2.5-flash-tts' }
          }
        }
        const buffer = await synthChirp3(args.script, 'th')
        return { buffer, provider: 'google-chirp3-hd' }
      } catch (err) {
        lastErr = err
        console.warn(`    ⚠ GCP Thai engine ${eng} failed, trying next fallback:`, err instanceof Error ? err.message : err)
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('All GCP Thai studio TTS engines failed')
  }

  // EN / ES / JA (100% GCP)
  if (args.generalEngine === 'chirp3') {
    try {
      const buffer = await synthChirp3(args.script, args.lang)
      return { buffer, provider: 'google-chirp3-hd' }
    } catch {
      const buffer = await synthGeminiStudio(args.script, args.lang, args.isAgent)
      return { buffer, provider: 'gemini-studio-tts' }
    }
  }
  try {
    const buffer = await synthGeminiStudio(args.script, args.lang, args.isAgent)
    return { buffer, provider: 'gemini-studio-tts' }
  } catch {
    const buffer = await synthChirp3(args.script, args.lang)
    return { buffer, provider: 'google-chirp3-hd' }
  }
}

// ============================================================================
// VERCEL BLOB CDN UPLOAD & AUTO-REGISTRATION IN demoMediaUrls.ts
// ============================================================================

const runtimeRegisteredUrls: Record<string, string> = { ...DEMO_MEDIA_URLS }

function getLiveDemoMediaUrl(filename: string): string | null {
  return runtimeRegisteredUrls[filename] ?? getOptionalDemoMediaUrl(filename)
}

async function uploadBufferToVercelBlob(
  filename: string,
  buffer: Buffer,
  contentType: string
): Promise<string> {
  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    throw new Error('BLOB_READ_WRITE_TOKEN is not set')
  }
  const { put } = await import('@vercel/blob')
  const blob = await put(`property-tours/demo/${filename}`, buffer, {
    access: 'public',
    contentType,
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60 * 60 * 24 * 365,
  })
  runtimeRegisteredUrls[filename] = blob.url
  return blob.url
}

function flushDemoMediaUrlsRegistry(newEntries: Record<string, string>): void {
  if (Object.keys(newEntries).length === 0) return
  const filePath = path.resolve(process.cwd(), 'src/lib/propertyTours/demoMediaUrls.ts')
  const merged: Record<string, string> = { ...DEMO_MEDIA_URLS, ...runtimeRegisteredUrls, ...newEntries }
  const sortedKeys = Object.keys(merged).sort()
  const lines = sortedKeys.map((k) => `  '${k}': '${merged[k]}',`).join('\n')
  const content = `/**
 * Public Vercel Blob CDN URLs for SceneFlow Immersive Tour™ Demo Media
 *
 * Includes:
 * - In-Scene Agent Sync presenter videos across spaces & languages (EN / ES / JA / TH)
 * - Veo 3 architectural aerial, N->E->S->W pan, redesign, event & addition motion clips
 * - Studio EN / ES / JA / TH room narrations, 24 deep-dive feature chapters & cardinal walls
 * - Bespoke Gemini Image plates, buyer lifestyle recommendations & ambient background music
 *
 * Hosted on Vercel Blob CDN (100% Vercel-native, zero git repo bloat, zero marginal AI playback cost).
 */
export const DEMO_MEDIA_URLS: Record<string, string> = {
${lines}
}

export function getDemoMediaUrl(filename: string): string {
  return DEMO_MEDIA_URLS[filename] || \`/media/property-tours/demo/\${filename}\`
}

/**
 * Returns the live Vercel Blob CDN URL if the asset has been pre-rendered and registered
 * in \`DEMO_MEDIA_URLS\`, or \`null\` otherwise (allowing clean fallback to portrait + TTS audio).
 */
export function getOptionalDemoMediaUrl(filename: string): string | null {
  return DEMO_MEDIA_URLS[filename] ?? null
}
`
  fs.writeFileSync(filePath, content, 'utf8')
  console.log(`\n✓ Updated src/lib/propertyTours/demoMediaUrls.ts (${sortedKeys.length} registered CDN assets)`)
}

// ============================================================================
// VEO 3.1 BASE PRESENTER GENERATOR & FAL AUDIO-DRIVEN LIP-SYNC
// ============================================================================

let vertexBillingDisabled = false
let vertexOmniUnavailable = false

async function runVertexVideoWithOmniFallback(
  prompt: string,
  options: Parameters<typeof generateVideoWithVeo>[1],
  label: string
): Promise<Buffer | null> {
  if (vertexBillingDisabled) return null

  const attempts: Array<{ preferOmni: boolean; resolution: '1080p' | '720p'; tag: string }> =
    vertexOmniUnavailable
      ? [{ preferOmni: false, resolution: '720p', tag: 'Veo 3.1' }]
      : [
          { preferOmni: true, resolution: '1080p', tag: 'Gemini Omni 1.2 Flash (1080p)' },
          { preferOmni: false, resolution: '720p', tag: 'Veo 3.1 (720p)' },
        ]

  for (const attempt of attempts) {
    try {
      const requestedDuration = attempt.preferOmni
        ? options?.durationSeconds ?? 8
        : (options?.durationSeconds ?? 8) >= 10
          ? 8
          : (options?.durationSeconds ?? 8)
      console.log(`    ↳ Submitting GCP ${attempt.tag} job [${label}]...`)
      const start = await generateVideoWithVeo(prompt, {
        ...options,
        resolution: attempt.resolution,
        durationSeconds: requestedDuration,
        preferOmni: attempt.preferOmni,
      })
      if (start.status !== 'FAILED' && start.operationName) {
        console.log(`    ↳ Polling operation ${start.operationName}...`)
        const done = await waitForVideoCompletion(start.operationName, 360, 10)
        if (done.status === 'COMPLETED' && done.videoUrl) {
          const downloaded = await downloadVideoFile(done.videoUrl)
          if (downloaded && downloaded.byteLength > 1024) {
            return downloaded
          }
        } else if (done.error) {
          console.warn(`    ⚠ ${attempt.tag} failed [${label}]: ${done.error.slice(0, 180)}`)
          if (attempt.preferOmni && /quota|entitled|allowlist|interactions|not found|404|403/i.test(done.error)) {
            vertexOmniUnavailable = true
          }
        }
      } else if (start.error) {
        console.warn(`    ⚠ ${attempt.tag} submit error [${label}]: ${start.error.slice(0, 180)}`)
        if (/BILLING_DISABLED/i.test(start.error)) {
          vertexBillingDisabled = true
          return null
        }
        if (attempt.preferOmni && /quota|entitled|allowlist|interactions|not found|404|403/i.test(start.error)) {
          vertexOmniUnavailable = true
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (/BILLING_DISABLED/i.test(msg)) {
        vertexBillingDisabled = true
        return null
      }
      if (attempt.preferOmni && /quota|entitled|allowlist|interactions|not found|404|403/i.test(msg)) {
        vertexOmniUnavailable = true
      }
      console.warn(`    ⚠ ${attempt.tag} unavailable [${label}]: ${msg.slice(0, 180)}`)
    }
  }
  return null
}

interface StudioPlateReference {
  buffer: Buffer
  mimeType: string
  name: string
}

async function generateStudioPlate(
  prompt: string,
  opts?: { referenceImages?: StudioPlateReference[] }
): Promise<{
  buffer: Buffer
  mimeType: string
  provider: string
}> {
  const refs = opts?.referenceImages ?? []

  // 1. Try Vertex Gemini Image first (production default — natively supports multi-ref continuity)
  if (!vertexBillingDisabled) {
    try {
      const result = await generateVertexImage({
        prompt,
        aspectRatio: '16:9',
        imageSize: '2K',
        modelTier: 'designer',
        ...(refs.length > 0
          ? {
              referenceImages: refs.map((r) => ({
                base64Image: r.buffer.toString('base64'),
                mimeType: r.mimeType,
                name: r.name,
              })),
            }
          : {}),
      })
      return {
        buffer: Buffer.from(result.imageBase64, 'base64'),
        mimeType: result.mimeType || 'image/jpeg',
        provider: `vertex:${result.modelId}${refs.length > 0 ? ':ref-locked' : ''}`,
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (/BILLING_DISABLED|403/i.test(msg)) {
        vertexBillingDisabled = true
      }
      console.warn(
        '    ⚠ Vertex Gemini Image unavailable, falling back to Google AI Studio / Fal:',
        msg.slice(0, 160)
      )
    }
  }

  // 2. Fallback: Google AI Studio Gemini Image (`GEMINI_API_KEY`) — attaches reference inlineData first
  const geminiKey =
    process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_GEMINI_API_KEY?.trim()
  if (geminiKey) {
    for (const model of ['gemini-2.5-flash-image', 'gemini-3-pro-image-preview']) {
      try {
        const parts: Array<
          | { text: string }
          | { inlineData: { mimeType: string; data: string } }
        > = [
          ...refs.map((r) => ({
            inlineData: {
              mimeType: r.mimeType || 'image/jpeg',
              data: r.buffer.toString('base64'),
            },
          })),
          { text: prompt },
        ]
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: {
                responseModalities: ['IMAGE'],
                imageConfig: { aspectRatio: '16:9' },
              },
            }),
          }
        )
        if (res.ok) {
          const data = (await res.json()) as {
            candidates?: Array<{
              content?: {
                parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }>
              }
            }>
          }
          const part = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)
          if (part?.inlineData?.data) {
            return {
              buffer: Buffer.from(part.inlineData.data, 'base64'),
              mimeType: part.inlineData.mimeType || 'image/jpeg',
              provider: `gemini-studio:${model}${refs.length > 0 ? ':ref-locked' : ''}`,
            }
          }
        } else {
          const errText = await res.text().catch(() => '')
          console.warn(`    ⚠ Gemini AI Studio (${model}) HTTP ${res.status}: ${errText.slice(0, 160)}`)
        }
      } catch (err) {
        console.warn(`    ⚠ Gemini AI Studio (${model}) error:`, err instanceof Error ? err.message : err)
      }
    }
  }

  // 3. Fallback: Direct Kling Omni Image (klingai.com — zero Fal middleware)
  if (hasDirectKlingCredentials()) {
    try {
      const refDataUris = refs.map(
        (r) => `data:${r.mimeType || 'image/jpeg'};base64,${r.buffer.toString('base64')}`
      )
      const imgBuf = await runKlingOmniImage({
        prompt,
        imageList: refDataUris.length > 0 ? refDataUris.map((image) => ({ image })) : undefined,
        resolution: '2k',
        aspectRatio: '16:9',
      })
      return {
        buffer: imgBuf,
        mimeType: 'image/jpeg',
        provider: `kling-direct:omni-image${refs.length > 0 ? ':ref-locked' : ''}`,
      }
    } catch (err) {
      console.warn('    ⚠ Direct Kling Omni Image error:', err instanceof Error ? err.message : err)
    }
  }

  // 4. Fallback: OpenAI gpt-image-1
  const openAiKey = process.env.OPENAI_API_KEY?.trim()
  if (openAiKey) {
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${openAiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-image-1',
        prompt,
        size: '1536x1024',
        quality: 'high',
        output_format: 'jpeg',
      }),
    })
    if (res.ok) {
      const data = (await res.json()) as { data?: Array<{ b64_json?: string; url?: string }> }
      const item = data.data?.[0]
      if (item?.b64_json) {
        return {
          buffer: Buffer.from(item.b64_json, 'base64'),
          mimeType: 'image/jpeg',
          provider: 'openai:gpt-image-1',
        }
      }
      if (item?.url) {
        const imgRes = await fetch(item.url)
        if (imgRes.ok) {
          return {
            buffer: Buffer.from(await imgRes.arrayBuffer()),
            mimeType: 'image/jpeg',
            provider: 'openai:gpt-image-1',
          }
        }
      }
    }
  }

  throw new Error('All studio plate image generators failed (Vertex, Gemini AI Studio, Direct Kling, OpenAI)')
}

async function generatePresenterCompositeImage(args: {
  spaceName: string
  anchorPlatePath: string
}): Promise<Buffer | null> {
  const presenterLocalPath = path.resolve(
    process.cwd(),
    'public/images/property-tours/demo/agent-elena-presenter.jpg'
  )
  if (!fs.existsSync(presenterLocalPath)) return null

  const presenterBuf = fs.readFileSync(presenterLocalPath)
  let sceneBuf: Buffer | null = null
  let sceneMime = 'image/jpeg'
  if (args.anchorPlatePath.startsWith('http')) {
    const res = await fetch(args.anchorPlatePath)
    if (res.ok) {
      sceneMime = (res.headers.get('content-type') || 'image/jpeg').split(';')[0]
      sceneBuf = Buffer.from(await res.arrayBuffer())
    }
  } else {
    const absScene = path.resolve(process.cwd(), 'public', args.anchorPlatePath.replace(/^\//, ''))
    if (fs.existsSync(absScene)) {
      sceneBuf = fs.readFileSync(absScene)
    }
  }
  if (!sceneBuf) return null

  const compositePrompt = `Photorealistic 16:9 editorial video still placing the exact real estate advisor from Image 1 (Elena Vance, wearing her exact tailored cream coastal blazer and natural warm expression) standing in medium framing in the right-center foreground of the architectural setting in Image 2 (${args.spaceName} at 742 Oceanfront Terrace, Malibu). Match the ambient California lighting, crisp architectural depth of field, and natural shadow falloff so she looks genuinely filmed on location. Looking warmly into the camera lens, zero text or watermarks.`

  // 1. Primary: GCP Vertex Gemini Image (multi-ref lock: Elena portrait + target space plate)
  if (!vertexBillingDisabled) {
    try {
      const vResult = await generateVertexImage({
        prompt: compositePrompt,
        aspectRatio: '16:9',
        imageSize: '2K',
        modelTier: 'designer',
        referenceImages: [
          {
            base64Image: presenterBuf.toString('base64'),
            mimeType: 'image/jpeg',
            name: 'agent-elena-presenter.jpg',
          },
          {
            base64Image: sceneBuf.toString('base64'),
            mimeType: sceneMime,
            name: `${args.spaceName}-plate.jpg`,
          },
        ],
      })
      if (vResult?.imageBase64) {
        console.log(`    ✓ Composited Elena Vance into [${args.spaceName}] via Vertex Gemini Image`)
        return Buffer.from(vResult.imageBase64, 'base64')
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (/BILLING_DISABLED|403/i.test(msg)) {
        vertexBillingDisabled = true
      }
      console.warn('    ⚠ Vertex Gemini composite warning:', msg.slice(0, 160))
    }
  }

  // 2. Secondary: Direct Kling Omni Image (if Vertex failed and Direct Kling credentials exist)
  if (hasDirectKlingCredentials()) {
    try {
      const buf = await runKlingOmniImage({
        prompt: `Photorealistic 16:9 editorial real estate video still of advisor Elena Vance in her exact tailored cream blazer standing naturally in medium framing inside ${args.spaceName} at 742 Oceanfront Terrace, Malibu. Warm poised smile, looking directly into the camera lens, matching ambient California lighting, zero text or watermarks.`,
        imageList: [
          { image: `data:image/jpeg;base64,${presenterBuf.toString('base64')}` },
          { image: `data:${sceneMime};base64,${sceneBuf.toString('base64')}` },
        ],
        resolution: '2k',
        aspectRatio: '16:9',
      })
      console.log(`    ✓ Composited Elena Vance into [${args.spaceName}] via Direct Kling Omni Image`)
      return buf
    } catch (err) {
      console.warn(
        '    ⚠ Direct Kling composite warning:',
        err instanceof Error ? err.message.slice(0, 160) : err
      )
    }
  }

  // 3. Fallback: Google AI Studio Gemini Image
  const geminiKey =
    process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_GEMINI_API_KEY?.trim()
  if (!geminiKey) return null

  const presenterB64 = presenterBuf.toString('base64')
  const sceneB64 = sceneBuf.toString('base64')
  const prompt = `Photorealistic 16:9 editorial video still placing the exact real estate advisor from Image 1 (Elena Vance, wearing her exact tailored cream coastal blazer and natural warm expression) standing in medium framing in the right-center foreground of the architectural setting in Image 2 (${args.spaceName} at 742 Oceanfront Terrace, Malibu). Match the ambient California lighting, crisp architectural depth of field, and natural shadow falloff so she looks genuinely filmed on location. Looking warmly into the camera lens, zero text or watermarks.`

  for (const model of ['gemini-2.5-flash-image', 'gemini-3-pro-image-preview']) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { inlineData: { mimeType: 'image/jpeg', data: presenterB64 } },
                  { inlineData: { mimeType: sceneMime, data: sceneB64 } },
                  { text: prompt },
                ],
              },
            ],
            generationConfig: {
              responseModalities: ['IMAGE'],
              imageConfig: { aspectRatio: '16:9' },
            },
          }),
        }
      )
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{
            content?: {
              parts?: Array<{ inlineData?: { data?: string } }>
            }
          }>
        }
        const b64 = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data
        if (b64) return Buffer.from(b64, 'base64')
      }
    } catch {
      /* try next model */
    }
  }
  return null
}

async function generateBaseVeoPresenterClip(args: {
  space: ExtendedDemoRoomKey
  spaceName: string
  anchorPlatePath: string
  scriptEn: string
}): Promise<{ buffer: Buffer; hasAudio: boolean }> {
  const presenterLocalPath = path.resolve(
    process.cwd(),
    'public/images/property-tours/demo/agent-elena-presenter.jpg'
  )
  const presenterB64 = fs.existsSync(presenterLocalPath)
    ? `data:image/jpeg;base64,${fs.readFileSync(presenterLocalPath).toString('base64')}`
    : undefined

  let sceneRef: string | undefined
  if (args.anchorPlatePath.startsWith('http')) {
    sceneRef = args.anchorPlatePath
  } else {
    const absScene = path.resolve(process.cwd(), 'public', args.anchorPlatePath.replace(/^\//, ''))
    if (fs.existsSync(absScene)) {
      sceneRef = `data:image/jpeg;base64,${fs.readFileSync(absScene).toString('base64')}`
    }
  }

  const prompt = [
    `Medium architectural shot of warm luxury real estate advisor Elena Vance standing naturally inside the ${args.spaceName} at 742 Oceanfront Terrace, Malibu.`,
    `She speaks calmly directly to the camera with subtle, poised hand gestures and warm eye contact, dressed in refined cream coastal blazer tailoring.`,
    `Spoken context: "${args.scriptEn.slice(0, 220)}"`,
    `Steady tripod architectural cinema framing, soft California daylight, zero text overlays, straight vertical lines.`,
  ].join(' ')

  // 1. Try GCP Gemini Omni 1.2 Flash (1080p) -> automatic Vertex Veo 3.1 fallback
  const refImages: Array<{ base64Image?: string; imageUrl?: string; referenceType: 'asset' }> = []
  if (presenterB64) refImages.push({ base64Image: presenterB64, referenceType: 'asset' })
  if (sceneRef) {
    refImages.push(
      sceneRef.startsWith('http')
        ? { imageUrl: sceneRef, referenceType: 'asset' }
        : { base64Image: sceneRef, referenceType: 'asset' }
    )
  }
  const vertexVideoBuf = await runVertexVideoWithOmniFallback(
    prompt,
    {
      aspectRatio: '16:9',
      durationSeconds: 10,
      quality: 'fast',
      personGeneration: 'allow_adult',
      referenceImages: refImages.length > 0 ? refImages : undefined,
    },
    args.space
  )
  if (vertexVideoBuf) {
    return { buffer: vertexVideoBuf, hasAudio: true }
  }

  // 2. Fallback: Composite Elena into the space + animate 10s talking presenter clip via Direct Kling API
  if (!hasDirectKlingCredentials()) {
    throw new Error(
      `No video generator available for base clip [${args.space}] (Vertex Veo failed and KLING_ACCESS_KEY/KLING_SECRET_KEY are not set)`
    )
  }

  console.log(`    ↳ Compositing Elena Vance into [${args.space}] keyframe...`)
  const compositeBuf = await generatePresenterCompositeImage({
    spaceName: args.spaceName,
    anchorPlatePath: args.anchorPlatePath,
  })
  const startFrameBuf = compositeBuf || fs.readFileSync(presenterLocalPath)
  const startDataUri = `data:image/jpeg;base64,${startFrameBuf.toString('base64')}`

  console.log(`    ↳ Rendering 10s base presenter video via Direct Kling API (klingDirectClient)...`)
  const mp4Buf = await runKlingVideo({
    prompt: `Warm luxury real estate advisor speaking naturally and calmly directly to the camera inside ${args.spaceName}, subtle poised hand gestures, gentle head movement, natural blinking, steady architectural tripod camera, zero text.`,
    startFrame: startDataUri,
    duration: 10,
    aspectRatio: '16:9',
    quality: 'pro',
    generateAudio: false,
  })
  return { buffer: mp4Buf, hasAudio: false }
}

async function runDirectKlingLipSync(args: {
  baseVideoUrl: string
  audioUrl: string
}): Promise<Buffer> {
  if (!hasDirectKlingCredentials()) {
    throw new Error(
      'Direct Kling credentials (KLING_ACCESS_KEY + KLING_SECRET_KEY or KLING_API_KEY) are not set — required for audio-driven lip-sync'
    )
  }
  return runKlingLipSync(args.baseVideoUrl, args.audioUrl)
}

// ============================================================================
// MODE HANDLERS
// ============================================================================

function runAudit(spaces: ExtendedDemoRoomKey[], langs: PropertyLanguageCode[]): void {
  console.log('================================================================================')
  console.log(' SceneFlow Immersive Tour™ — 9-Space Deep Content & Thai/Agent-Sync Audit')
  console.log('================================================================================\n')

  const credStatus = [
    ['GOOGLE_APPLICATION_CREDENTIALS_JSON (Vertex Pro TTS / Veo 3.1 / Gemini Image)', Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON?.trim())],
    ['GOOGLE_API_KEY (Cloud TTS / Chirp 3 HD)', Boolean(process.env.GOOGLE_API_KEY?.trim())],
    ['GOOGLE_GEMINI_API_KEY (Gemini Studio TTS / Image)', Boolean((process.env.GOOGLE_GEMINI_API_KEY || process.env.GEMINI_API_KEY)?.trim())],
    ['KLING Direct (KLING_ACCESS_KEY+KLING_SECRET_KEY or KLING_API_KEY)', hasDirectKlingCredentials()],
    ['BLOB_READ_WRITE_TOKEN (Vercel Blob CDN)', Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim())],
  ] as const

  console.log('Credentials:')
  for (const [label, ok] of credStatus) {
    console.log(`  ${ok ? '✓' : '✗'} ${label}`)
  }

  let roomNarrReady = 0
  let roomNarrTotal = 0
  let agentAudioReady = 0
  let agentAudioTotal = 0
  let agentVideoReady = 0
  let agentVideoTotal = 0
  let highlightReady = 0
  let highlightTotal = 0
  let wallReady = 0
  let wallTotal = 0
  let bespokePlatesReady = 0
  let bespokePlatesTotal = 0

  console.log('\nSpace Matrix (CDN Registered Assets):')
  console.log('Space            | Narr (EN/ES/JA/TH) | Agent MP3       | Agent Video MP4 | Deep-Dives | Plates')
  console.log('-----------------|--------------------|-----------------|-----------------|------------|-------')

  for (const space of spaces) {
    const narrFlags = langs
      .map((l) => {
        roomNarrTotal++
        const ok = Boolean(getLiveDemoMediaUrl(`narration-${space}-${l}.mp3`))
        if (ok) roomNarrReady++
        return ok ? l.toUpperCase() : '--'
      })
      .join('/')

    const agentAudioFlags = langs
      .map((l) => {
        agentAudioTotal++
        const ok = Boolean(
          getLiveDemoMediaUrl(`agent-${space}-${l}.mp3`) ||
            (l !== 'th' && getLiveDemoMediaUrl(`narration-${space}-${l}.mp3`))
        )
        if (ok) agentAudioReady++
        return ok ? l.toUpperCase() : '--'
      })
      .join('/')

    const agentVidFlags = langs
      .map((l) => {
        agentVideoTotal++
        const ok = Boolean(getLiveDemoMediaUrl(`agent-sync-${space}-${l}.mp4`))
        if (ok) agentVideoReady++
        return ok ? l.toUpperCase() : '--'
      })
      .join('/')

    const highlights = DEMO_ROOM_HIGHLIGHTS[space] || []
    let spHlReady = 0
    for (const hl of highlights) {
      for (const l of langs) {
        highlightTotal++
        if (getLiveDemoMediaUrl(`highlight-${hl.id}-${l}.mp3`)) {
          highlightReady++
          spHlReady++
        }
      }
    }

    for (const d of NON_ANCHOR_DIRS) {
      for (const l of langs) {
        wallTotal++
        if (getLiveDemoMediaUrl(`persp-${space}-${d.toLowerCase()}-${l}.mp3`)) {
          wallReady++
        }
      }
    }

    let plateSummary = 'bundled'
    if ((DEEP_DIVE_PLATE_SPACES as readonly string[]).includes(space)) {
      let spPlates = 0
      for (const dir of ['n', 'e', 's', 'w']) {
        bespokePlatesTotal++
        if (getLiveDemoMediaUrl(`plate-${space}-${dir}.jpg`)) {
          bespokePlatesReady++
          spPlates++
        }
      }
      plateSummary = `${spPlates}/4 CDN`
    }

    console.log(
      `${space.padEnd(16)} | ${narrFlags.padEnd(18)} | ${agentAudioFlags.padEnd(15)} | ${agentVidFlags.padEnd(15)} | ${`${spHlReady}/${highlights.length * langs.length}`.padEnd(10)} | ${plateSummary}`
    )
  }

  console.log('\nTotals:')
  console.log(`  • Room Overview Narrations:  ${roomNarrReady}/${roomNarrTotal}`)
  console.log(`  • Agent Sync Audio Tracks:   ${agentAudioReady}/${agentAudioTotal}`)
  console.log(`  • Agent Sync Lip-Sync MP4s:  ${agentVideoReady}/${agentVideoTotal}`)
  console.log(`  • Deep-Dive Highlights (27): ${highlightReady}/${highlightTotal}`)
  console.log(`  • Cardinal Wall Audio (E/S/W): ${wallReady}/${wallTotal}`)
  console.log(`  • Bespoke Deep-Dive Plates:  ${bespokePlatesReady}/${bespokePlatesTotal} (fallbacks active until generated)`)

  console.log('\nRecommended Next Commands (100% GCP + Direct Kling):')
  console.log('  1) Generate bespoke visual upgrades (Vertex Gemini Image + Vertex Veo 3.1 / Direct Kling):')
  console.log('     npm run tour:content -- --mode=bespoke-upgrades --upload-blob')
  console.log('  2) Generate GCP studio audio across all 9 spaces (Gemini Pro/Flash TTS -> Chirp3-HD):')
  console.log('     npm run tour:content -- --mode=audio --langs=en,es,ja,th --include-highlights --include-walls --thai-engine=gemini-pro --upload-blob')
  console.log('  3) Generate 3-to-10 architectural room-panning clips per space (Vertex Veo 3.1 / Direct Kling):')
  console.log('     npm run tour:content -- --mode=overview-clips --clips-per-space=6 --clip-duration=8 --upload-blob')
  console.log('  4) Render & publish In-Scene Agent Sync videos (Vertex Veo 3.1 base + Direct Kling lip-sync):')
  console.log('     npm run tour:content -- --mode=agent-sync --langs=en,es,ja,th --generate-base-veo --upload-blob')
}

async function runThaiAudition(outDir: string, dryRun: boolean): Promise<void> {
  const auditionDir = path.join(outDir, 'thai-audition')
  fs.mkdirSync(auditionDir, { recursive: true })
  const tour = buildPublicDemoPropertyTourDTO('demo')
  const greatRoom = tour.rooms.find((r) => r.id === DEMO_ROOM_KEY_TO_ID['great-room'])!
  const sampleScript = greatRoom.narrationByLanguage?.th?.script || ''

  console.log('====================================================================')
  console.log(' Studio Thai Voice Audition (Great Room — GCP Broadcast Engines)')
  console.log('====================================================================')
  console.log(`Script:\n  ${sampleScript}\n`)

  const candidates: Array<{ id: ThaiEngine; filename: string; label: string }> = [
    {
      id: 'gemini-pro',
      filename: 'great-room-th-gemini-2.5-pro.mp3',
      label: 'Google Gemini 2.5 Pro TTS (th-TH, native Thai director prompt)',
    },
    {
      id: 'chirp3',
      filename: 'great-room-th-chirp3-hd.mp3',
      label: 'Google Cloud Chirp 3 HD (th-TH-Chirp3-HD-Aoede)',
    },
  ]

  for (const c of candidates) {
    const target = path.join(auditionDir, c.filename)
    if (dryRun) {
      console.log(`  [DRY-RUN] ${c.filename} — ${c.label}`)
      continue
    }
    try {
      const buf =
        c.id === 'gemini-pro'
          ? await synthGeminiStudio(sampleScript, 'th', true, 'gemini-2.5-pro-tts')
          : await synthChirp3(sampleScript, 'th')
      fs.writeFileSync(target, buf)
      console.log(`  ✓ ${c.filename} (${Math.round(buf.length / 1024)} KB) — ${c.label}`)
    } catch (err) {
      console.warn(`  ⚠ ${c.id} unavailable:`, err instanceof Error ? err.message : err)
    }
  }
  console.log(`\nListen & compare files in:\n  ${auditionDir}`)
}

async function runPlatesMode(args: {
  spaces: ExtendedDemoRoomKey[]
  outDir: string
  uploadBlob: boolean
  force: boolean
  dryRun: boolean
}): Promise<Record<string, string>> {
  const plateSpaces = args.spaces.filter((s): s is DeepDivePlateSpace =>
    (DEEP_DIVE_PLATE_SPACES as readonly string[]).includes(s)
  )
  const targetSpaces: DeepDivePlateSpace[] =
    plateSpaces.length > 0 ? plateSpaces : [...DEEP_DIVE_PLATE_SPACES]

  const platesDir = path.join(args.outDir, 'plates')
  fs.mkdirSync(platesDir, { recursive: true })
  const uploaded: Record<string, string> = {}

  console.log('====================================================================')
  console.log(` Bespoke Visual Plates (360° Reference-Locked Continuity) — ${targetSpaces.join(', ')}`)
  console.log('====================================================================')

  for (const space of targetSpaces) {
    const dirMap = DEEP_DIVE_PLATE_PROMPTS[space]
    let baseAnchorRef: StudioPlateReference | undefined

    for (const dir of ['N', 'E', 'S', 'W'] as const) {
      const spec = dirMap[dir]
      const isBaseAnchor = dir === 'N'
      const useAnchorRef = !isBaseAnchor && spec.anchorMode === 'room-360'
      const anchorFilename = dirMap.N.filename
      const localPath = path.join(platesDir, spec.filename)
      const existing = getLiveDemoMediaUrl(spec.filename)

      if (existing && !args.force) {
        console.log(`  [EXISTS] ${spec.filename} (${spec.rotationLabel})`)
        if (isBaseAnchor && spec.anchorMode === 'room-360') {
          if (fs.existsSync(localPath)) {
            baseAnchorRef = {
              buffer: fs.readFileSync(localPath),
              mimeType: 'image/jpeg',
              name: spec.filename,
            }
          } else if (!args.dryRun) {
            try {
              const res = await fetch(existing)
              if (res.ok) {
                baseAnchorRef = {
                  buffer: Buffer.from(await res.arrayBuffer()),
                  mimeType: res.headers.get('content-type') || 'image/jpeg',
                  name: spec.filename,
                }
              }
            } catch {
              // Ignore download failure for already-existing anchor if subsequent plates also exist
            }
          }
        }
        continue
      }

      if (args.dryRun) {
        const refTag = useAnchorRef ? ` [REF-LOCKED to ${anchorFilename}]` : ''
        console.log(`  [DRY-RUN PLATE] ${spec.filename} (${space} · ${spec.rotationLabel})${refTag}`)
        continue
      }

      // If generating a rotated view while the anchor was skipped/existed only locally, load it now
      if (useAnchorRef && !baseAnchorRef) {
        const anchorLocalPath = path.join(platesDir, anchorFilename)
        if (fs.existsSync(anchorLocalPath)) {
          baseAnchorRef = {
            buffer: fs.readFileSync(anchorLocalPath),
            mimeType: 'image/jpeg',
            name: anchorFilename,
          }
        }
      }

      const refNote =
        useAnchorRef && baseAnchorRef ? ` [ref-locked to ${baseAnchorRef.name}]` : ''
      console.log(`  ▶ Generating ${spec.filename} (${spec.rotationLabel})${refNote}...`)
      const result = await generateStudioPlate(spec.prompt, {
        referenceImages: useAnchorRef && baseAnchorRef ? [baseAnchorRef] : undefined,
      })
      const buf = result.buffer
      fs.writeFileSync(localPath, buf)
      console.log(`  ✓ Saved ${spec.filename} (${Math.round(buf.length / 1024)} KB, ${result.provider})`)

      if (isBaseAnchor && spec.anchorMode === 'room-360') {
        baseAnchorRef = {
          buffer: buf,
          mimeType: result.mimeType || 'image/jpeg',
          name: spec.filename,
        }
      }

      if (args.uploadBlob) {
        const url = await uploadBufferToVercelBlob(spec.filename, buf, result.mimeType || 'image/jpeg')
        uploaded[spec.filename] = url
        flushDemoMediaUrlsRegistry(uploaded)
        console.log(`    ↳ Uploaded -> ${url}`)
      }
    }
  }
  return uploaded
}

async function runAudioMode(args: {
  spaces: ExtendedDemoRoomKey[]
  langs: PropertyLanguageCode[]
  thaiEngine: ThaiEngine
  generalEngine: GeneralVoiceEngine
  includeHighlights: boolean
  includeWalls: boolean
  outDir: string
  uploadBlob: boolean
  force: boolean
  dryRun: boolean
}): Promise<Record<string, string>> {
  const tour = buildPublicDemoPropertyTourDTO('demo')
  const uploaded: Record<string, string> = {}

  interface AudioJob {
    filename: string
    lang: PropertyLanguageCode
    script: string
    isAgent: boolean
    label: string
  }

  const jobs: AudioJob[] = []
  for (const space of args.spaces) {
    const room = tour.rooms.find((r) => r.id === DEMO_ROOM_KEY_TO_ID[space])
    if (!room) continue

    for (const lang of args.langs) {
      const narrScript = room.narrationByLanguage?.[lang]?.script?.trim()
      if (narrScript) {
        jobs.push({
          filename: `narration-${space}-${lang}.mp3`,
          lang,
          script: narrScript,
          isAgent: false,
          label: `Room Overview (${space}/${lang})`,
        })
      }

      const agentScript = room.agentSyncByLanguage?.[lang]?.script?.trim()
      if (agentScript && (lang === 'th' || agentScript !== narrScript)) {
        jobs.push({
          filename: `agent-${space}-${lang}.mp3`,
          lang,
          script: agentScript,
          isAgent: true,
          label: `Agent Dialogue (${space}/${lang})`,
        })
      }

      if (args.includeHighlights) {
        for (const hl of room.highlights || []) {
          const hlScript = hl.narrationByLanguage?.[lang]?.script?.trim()
          if (hlScript) {
            jobs.push({
              filename: `highlight-${hl.id}-${lang}.mp3`,
              lang,
              script: hlScript,
              isAgent: false,
              label: `Deep-Dive Highlight (${hl.id}/${lang})`,
            })
          }
        }
      }

      if (args.includeWalls) {
        for (const dir of NON_ANCHOR_DIRS) {
          const wallScript = DEMO_PERSPECTIVE_NARRATION[space]?.[dir]?.[lang]?.trim()
          if (wallScript) {
            jobs.push({
              filename: `persp-${space}-${dir.toLowerCase()}-${lang}.mp3`,
              lang,
              script: wallScript,
              isAgent: false,
              label: `Cardinal Wall (${space}/${dir}/${lang})`,
            })
          }
        }
      }
    }
  }

  const pending = jobs.filter((j) => args.force || !getLiveDemoMediaUrl(j.filename))

  console.log('====================================================================')
  console.log(` Studio Audio Synthesis — ${pending.length} pending (${jobs.length - pending.length} already on CDN)`)
  console.log(` Thai Engine: ${args.thaiEngine} | EN/ES/JA Engine: ${args.generalEngine}`)
  console.log('====================================================================')

  for (const job of pending) {
    if (args.dryRun) {
      const engLabel = job.lang === 'th' ? args.thaiEngine : args.generalEngine
      console.log(`  [DRY-RUN ${engLabel}] ${job.filename} (${job.label}) -> "${job.script.slice(0, 56)}..."`)
      continue
    }
    const { buffer, provider } = await synthesizeStudioAudio({
      script: job.script,
      lang: job.lang,
      isAgent: job.isAgent,
      thaiEngine: args.thaiEngine,
      generalEngine: args.generalEngine,
    })
    const localPath = path.join(args.outDir, job.filename)
    fs.writeFileSync(localPath, buffer)
    console.log(`  ✓ ${job.filename} (${Math.round(buffer.length / 1024)} KB, ${provider})`)

    if (args.uploadBlob) {
      const url = await uploadBufferToVercelBlob(job.filename, buffer, 'audio/mpeg')
      uploaded[job.filename] = url
      flushDemoMediaUrlsRegistry(uploaded)
      console.log(`    ↳ Uploaded -> ${url}`)
    }
  }

  return uploaded
}

async function runAgentSyncMode(args: {
  spaces: ExtendedDemoRoomKey[]
  langs: PropertyLanguageCode[]
  thaiEngine: ThaiEngine
  generalEngine: GeneralVoiceEngine
  generateBaseVeo: boolean
  reusePresenterBase?: ExtendedDemoRoomKey
  outDir: string
  uploadBlob: boolean
  force: boolean
  dryRun: boolean
}): Promise<Record<string, string>> {
  const tour = buildPublicDemoPropertyTourDTO('demo')
  const uploaded: Record<string, string> = {}

  console.log('====================================================================')
  console.log(' SceneFlow Immersive Tour™ — 32-Slot In-Scene Agent Sync Matrix')
  console.log('====================================================================')

  interface SyncJob {
    space: ExtendedDemoRoomKey
    lang: PropertyLanguageCode
    filename: string
  }

  const pending: SyncJob[] = []
  for (const space of args.spaces) {
    for (const lang of args.langs) {
      const filename = `agent-sync-${space}-${lang}.mp4`
      if (args.force || !getLiveDemoMediaUrl(filename)) {
        pending.push({ space, lang, filename })
      } else {
        console.log(`  [EXISTS] ${filename}`)
      }
    }
  }

  console.log(`\nPending Agent Sync videos: ${pending.length}`)
  for (const job of pending) {
    const baseKey = `agent-sync-${job.space}-en.mp4`
    const ownBase = getLiveDemoMediaUrl(baseKey)
    const fallbackBase = args.reusePresenterBase
      ? getLiveDemoMediaUrl(`agent-sync-${args.reusePresenterBase}-en.mp4`)
      : null
    const baseStatus = ownBase
      ? 'OWN BASE READY'
      : args.generateBaseVeo
        ? 'WILL RENDER BASE (Veo 3.1)'
        : fallbackBase
          ? `REUSE BASE (${args.reusePresenterBase})`
          : 'NEEDS --generate-base-veo'

    const audioUrl =
      getLiveDemoMediaUrl(`agent-${job.space}-${job.lang}.mp3`) ||
      getLiveDemoMediaUrl(`narration-${job.space}-${job.lang}.mp3`)
    const audioStatus = audioUrl
      ? 'CDN READY'
      : `WILL SYNTH (${job.lang === 'th' ? args.thaiEngine : args.generalEngine})`

    console.log(`  • ${job.filename.padEnd(36)} | base: ${baseStatus.padEnd(28)} | audio: ${audioStatus}`)
  }

  if (args.dryRun) {
    console.log('\n[DRY-RUN] No paid video/lip-sync calls executed.')
    return uploaded
  }

  for (const job of pending) {
    const room = tour.rooms.find((r) => r.id === DEMO_ROOM_KEY_TO_ID[job.space])
    if (!room) continue

    // 1. Resolve or generate base presenter clip for this space
    const enSyncedFilename = `agent-sync-${job.space}-en.mp4`
    const silentBaseFilename = `agent-base-${job.space}.mp4`
    let baseVideoUrl =
      getLiveDemoMediaUrl(enSyncedFilename) || getLiveDemoMediaUrl(silentBaseFilename)

    if (!baseVideoUrl && args.generateBaseVeo) {
      const anchorPlate = room.perspectives.N.variants[0]?.imageUrl || room.perspectives.N.originalImageUrl
      const scriptEn =
        room.agentSyncByLanguage?.en?.script || room.narrationByLanguage?.en?.script || room.description || room.name
      const { buffer: baseMp4, hasAudio } = await generateBaseVeoPresenterClip({
        space: job.space,
        spaceName: room.name,
        anchorPlatePath: anchorPlate,
        scriptEn,
      })
      const savedBaseName = hasAudio ? enSyncedFilename : silentBaseFilename
      fs.writeFileSync(path.join(args.outDir, savedBaseName), baseMp4)
      console.log(`  ✓ Rendered base presenter clip ${savedBaseName} (${(baseMp4.length / (1024 * 1024)).toFixed(2)} MB)`)

      if (args.uploadBlob) {
        baseVideoUrl = await uploadBufferToVercelBlob(savedBaseName, baseMp4, 'video/mp4')
        uploaded[savedBaseName] = baseVideoUrl
        flushDemoMediaUrlsRegistry(uploaded)
        console.log(`    ↳ Uploaded base -> ${baseVideoUrl}`)
      }
      // If the current job itself was EN and the base already has native EN audio, move to next job
      if (job.lang === 'en' && hasAudio) {
        continue
      }
    }

    if (!baseVideoUrl && args.reusePresenterBase) {
      baseVideoUrl = getLiveDemoMediaUrl(`agent-sync-${args.reusePresenterBase}-en.mp4`)
    }

    if (!baseVideoUrl) {
      console.warn(
        `  ⚠ Skipping ${job.filename}: missing base presenter clip ${enSyncedFilename}. Re-run with --generate-base-veo or --reuse-presenter-base=great-room.`
      )
      continue
    }

    // 2. Resolve or synthesize & upload studio audio track for this space/lang
    const preferredAudioFilename = `agent-${job.space}-${job.lang}.mp3`
    let audioUrl =
      getLiveDemoMediaUrl(preferredAudioFilename) ||
      getLiveDemoMediaUrl(`narration-${job.space}-${job.lang}.mp3`)

    if (!audioUrl) {
      const script =
        room.agentSyncByLanguage?.[job.lang]?.script?.trim() ||
        room.narrationByLanguage?.[job.lang]?.script?.trim()
      if (!script) {
        console.warn(`  ⚠ Skipping ${job.filename}: no localized script found`)
        continue
      }
      console.log(`  ↳ Synthesizing studio audio ${preferredAudioFilename}...`)
      const { buffer, provider } = await synthesizeStudioAudio({
        script,
        lang: job.lang,
        isAgent: true,
        thaiEngine: args.thaiEngine,
        generalEngine: args.generalEngine,
      })
      fs.writeFileSync(path.join(args.outDir, preferredAudioFilename), buffer)
      console.log(`    ✓ ${preferredAudioFilename} (${Math.round(buffer.length / 1024)} KB, ${provider})`)
      audioUrl = await uploadBufferToVercelBlob(preferredAudioFilename, buffer, 'audio/mpeg')
      uploaded[preferredAudioFilename] = audioUrl
    }

    // 3. Run Direct Kling audio-driven lip-sync onto the presenter base video
    console.log(`  ▶ Lip-syncing ${job.filename} via Direct Kling API (klingDirectClient)...`)
    const mp4Buf = await runDirectKlingLipSync({ baseVideoUrl, audioUrl })
    fs.writeFileSync(path.join(args.outDir, job.filename), mp4Buf)
    console.log(`  ✓ Rendered ${job.filename} (${(mp4Buf.length / (1024 * 1024)).toFixed(2)} MB)`)

    if (args.uploadBlob) {
      const cdnUrl = await uploadBufferToVercelBlob(job.filename, mp4Buf, 'video/mp4')
      uploaded[job.filename] = cdnUrl
      flushDemoMediaUrlsRegistry(uploaded)
      console.log(`    ↳ Uploaded -> ${cdnUrl}`)
    }
  }

  return uploaded
}

async function renderI2VClipFromPlate(args: {
  plateUrlOrPath: string
  clipFilename: string
  prompt: string
  clipDurationSec: 5 | 8 | 10
  outDir: string
  uploadBlob: boolean
}): Promise<{ mp4Buf: Buffer; cdnUrl?: string }> {
  let startFrame = args.plateUrlOrPath
  if (!args.plateUrlOrPath.startsWith('http')) {
    const abs = path.isAbsolute(args.plateUrlOrPath)
      ? args.plateUrlOrPath
      : path.resolve(process.cwd(), 'public', args.plateUrlOrPath.replace(/^\//, ''))
    const buf = fs.readFileSync(abs)
    startFrame = `data:image/jpeg;base64,${buf.toString('base64')}`
  }

  // 1. Primary: GCP Gemini Omni 1.2 Flash (1080p) -> automatic Vertex Veo 3.1 fallback
  const requestedDuration = args.clipDurationSec >= 10 ? 10 : args.clipDurationSec <= 5 ? 6 : 8
  console.log(`  ▶ Rendering ${args.clipFilename} (${requestedDuration}s) via GCP Omni 1.2 Flash / Veo 3.1 I2V...`)
  let mp4Buf = await runVertexVideoWithOmniFallback(
    args.prompt,
    {
      aspectRatio: '16:9',
      durationSeconds: requestedDuration,
      quality: 'fast',
      personGeneration: 'dont_allow',
      startFrame,
    },
    args.clipFilename
  )

  // 2. Fallback: Direct Kling API (klingai.com — zero Fal middleware)
  if (!mp4Buf) {
    if (!hasDirectKlingCredentials()) {
      throw new Error(
        `No I2V video generator available for ${args.clipFilename} (Vertex Veo unavailable & KLING_ACCESS_KEY/KLING_SECRET_KEY not set)`
      )
    }
    console.log(`  ▶ Rendering ${args.clipFilename} via Direct Kling API (klingDirectClient)...`)
    mp4Buf = await runKlingVideo({
      prompt: args.prompt,
      startFrame,
      duration: args.clipDurationSec === 10 ? 10 : 5,
      aspectRatio: '16:9',
      quality: 'pro',
      generateAudio: false,
    })
  }

  fs.writeFileSync(path.join(args.outDir, args.clipFilename), mp4Buf)
  console.log(`  ✓ Rendered ${args.clipFilename} (${(mp4Buf.length / (1024 * 1024)).toFixed(2)} MB)`)

  let cdnUrl: string | undefined
  if (args.uploadBlob) {
    cdnUrl = await uploadBufferToVercelBlob(args.clipFilename, mp4Buf, 'video/mp4')
    flushDemoMediaUrlsRegistry({ [args.clipFilename]: cdnUrl })
    console.log(`    ↳ Uploaded -> ${cdnUrl}`)
  }
  return { mp4Buf, cdnUrl }
}

async function runBespokeUpgradesMode(args: {
  spaces: ExtendedDemoRoomKey[]
  clipDurationSec: 5 | 8 | 10
  outDir: string
  uploadBlob: boolean
  force: boolean
  dryRun: boolean
}): Promise<Record<string, string>> {
  const targets = BESPOKE_UPGRADE_SPECS.filter((s) => args.spaces.includes(s.space))
  const platesDir = path.join(args.outDir, 'plates')
  fs.mkdirSync(platesDir, { recursive: true })
  const uploaded: Record<string, string> = {}

  console.log('====================================================================')
  console.log(` Bespoke Visual Upgrades (Replacing Reused Stock/Room Clips) — ${targets.length} scenes`)
  console.log('====================================================================')

  for (const spec of targets) {
    const localPlatePath = path.join(platesDir, spec.plateFilename)
    let plateSource: string | null = getLiveDemoMediaUrl(spec.plateFilename)
    if (!plateSource && fs.existsSync(localPlatePath) && !args.force) {
      plateSource = localPlatePath
    }

    if (!plateSource || args.force) {
      if (args.dryRun) {
        console.log(`  [DRY-RUN PLATE] ${spec.plateFilename} (${spec.space})`)
      } else {
        const refs: StudioPlateReference[] = []
        if (spec.anchorPlateRelativePath) {
          const anchorAbs = path.resolve(process.cwd(), spec.anchorPlateRelativePath)
          if (fs.existsSync(anchorAbs)) {
            refs.push({
              buffer: fs.readFileSync(anchorAbs),
              mimeType: 'image/jpeg',
              name: path.basename(anchorAbs),
            })
          }
        }
        const generated = await generateStudioPlate(spec.platePrompt, {
          referenceImages: refs.length > 0 ? refs : undefined,
        })
        fs.writeFileSync(localPlatePath, generated.buffer)
        plateSource = localPlatePath
        console.log(`  ✓ Saved ${spec.plateFilename} (${Math.round(generated.buffer.length / 1024)} KB, ${generated.provider})`)
        if (args.uploadBlob) {
          const cdnUrl = await uploadBufferToVercelBlob(
            spec.plateFilename,
            generated.buffer,
            generated.mimeType || 'image/jpeg'
          )
          uploaded[spec.plateFilename] = cdnUrl
          plateSource = cdnUrl
          flushDemoMediaUrlsRegistry(uploaded)
        }
      }
    } else {
      console.log(`  [EXISTS PLATE] ${spec.plateFilename}`)
    }

    if (!args.force && getLiveDemoMediaUrl(spec.clipFilename)) {
      console.log(`  [EXISTS CLIP] ${spec.clipFilename}`)
      continue
    }

    if (args.dryRun) {
      console.log(`  [DRY-RUN CLIP ${args.clipDurationSec}s] ${spec.clipFilename} <- ${spec.plateFilename}`)
      continue
    }

    if (plateSource) {
      const { cdnUrl } = await renderI2VClipFromPlate({
        plateUrlOrPath: plateSource,
        clipFilename: spec.clipFilename,
        prompt: spec.clipPrompt,
        clipDurationSec: args.clipDurationSec,
        outDir: args.outDir,
        uploadBlob: args.uploadBlob,
      })
      if (cdnUrl) {
        uploaded[spec.clipFilename] = cdnUrl
      }
    }
  }

  return uploaded
}

async function runOverviewClipsMode(args: {
  spaces: ExtendedDemoRoomKey[]
  clipsPerSpace: number
  clipDurationSec: 5 | 8 | 10
  outDir: string
  uploadBlob: boolean
  force: boolean
  dryRun: boolean
}): Promise<Record<string, string>> {
  const tour = buildPublicDemoPropertyTourDTO('demo')
  const uploaded: Record<string, string> = {}
  const targetClipsPerSpace = Math.min(10, Math.max(3, args.clipsPerSpace))

  console.log('====================================================================')
  console.log(
    ` 30s-60s Room-Panning Overview Clips (${targetClipsPerSpace} clips × ${args.clipDurationSec}s = ${targetClipsPerSpace * args.clipDurationSec}s/space)`
  )
  console.log('====================================================================')

  for (const space of args.spaces) {
    const room = tour.rooms.find((r) => r.id === DEMO_ROOM_KEY_TO_ID[space])
    if (!room) continue

    const dirs: CompassDirection[] = ['N', 'E', 'S', 'W']
    for (let idx = 0; idx < targetClipsPerSpace; idx++) {
      const dir = dirs[idx % dirs.length]
      const persp = room.perspectives[dir]
      const plateUrl = persp?.variants?.[0]?.imageUrl || persp?.originalImageUrl
      if (!plateUrl) continue

      const filename = `clip-${space}-overview-${String(idx + 1).padStart(2, '0')}-${dir.toLowerCase()}.mp4`
      if (!args.force && getLiveDemoMediaUrl(filename)) {
        console.log(`  [EXISTS] ${filename}`)
        continue
      }

      const panMotion =
        idx % 2 === 0
          ? 'slow steady architectural gimbal pan left-to-right'
          : 'gentle forward architectural dolly glide'
      const prompt = `Cinematic 4K luxury architectural real estate walkthrough of ${room.name} (${persp.label || dir}) at 742 Oceanfront Terrace, Malibu: ${panMotion}, straight vertical architectural lines, natural coastal California lighting, zero people, zero text overlays.`

      if (args.dryRun) {
        console.log(
          `  [DRY-RUN CLIP ${args.clipDurationSec}s] ${filename} (${space}/${dir}) <- ${plateUrl}`
        )
        continue
      }

      const { cdnUrl } = await renderI2VClipFromPlate({
        plateUrlOrPath: plateUrl,
        clipFilename: filename,
        prompt,
        clipDurationSec: args.clipDurationSec,
        outDir: args.outDir,
        uploadBlob: args.uploadBlob,
      })
      if (cdnUrl) {
        uploaded[filename] = cdnUrl
      }
    }
  }

  return uploaded
}

async function main() {
  const argv = process.argv.slice(2)
  const mode = (getFlag(argv, 'mode') as RunMode) || 'audit'
  const thaiEngine = (getFlag(argv, 'thai-engine') as ThaiEngine) || 'gemini-pro'
  const generalEngine = (getFlag(argv, 'voice-engine') as GeneralVoiceEngine) || 'gemini'
  const clipsPerSpace = Number(getFlag(argv, 'clips-per-space') || '6')
  const rawClipDur = Number(getFlag(argv, 'clip-duration') || '8')
  const clipDurationSec: 5 | 8 | 10 = rawClipDur >= 10 ? 10 : rawClipDur <= 5 ? 5 : 8
  const uploadBlob = argv.includes('--upload-blob')
  const dryRun = argv.includes('--dry-run')
  const force = argv.includes('--force')
  const includeHighlights = argv.includes('--include-highlights') || mode === 'all'
  const includeWalls = argv.includes('--include-walls')
  const generateBaseVeo = argv.includes('--generate-base-veo')
  const reuseBaseRaw = getFlag(argv, 'reuse-presenter-base')
  const reusePresenterBase =
    reuseBaseRaw && (ALL_SPACES as readonly string[]).includes(reuseBaseRaw)
      ? (reuseBaseRaw as ExtendedDemoRoomKey)
      : undefined

  const spacesArg = getFlag(argv, 'spaces') || getFlag(argv, 'rooms') || ALL_SPACES.join(',')
  const spaces = spacesArg
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is ExtendedDemoRoomKey => (ALL_SPACES as readonly string[]).includes(s))

  const langsArg = getFlag(argv, 'langs') || ALL_LANGS.join(',')
  const langs = langsArg
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is PropertyLanguageCode => (ALL_LANGS as readonly string[]).includes(s))

  const outDir = path.resolve(process.cwd(), 'public/media/property-tours/demo')
  fs.mkdirSync(outDir, { recursive: true })

  if (mode === 'audit') {
    runAudit(spaces, langs)
    return
  }

  if (mode === 'thai-audition') {
    await runThaiAudition(outDir, dryRun)
    return
  }

  const allUploaded: Record<string, string> = {}

  if (mode === 'plates' || mode === 'all') {
    const res = await runPlatesMode({ spaces, outDir, uploadBlob, force, dryRun })
    Object.assign(allUploaded, res)
  }

  if (mode === 'bespoke-upgrades' || mode === 'all') {
    const res = await runBespokeUpgradesMode({
      spaces,
      clipDurationSec,
      outDir,
      uploadBlob,
      force,
      dryRun,
    })
    Object.assign(allUploaded, res)
  }

  if (mode === 'overview-clips') {
    const res = await runOverviewClipsMode({
      spaces,
      clipsPerSpace,
      clipDurationSec,
      outDir,
      uploadBlob,
      force,
      dryRun,
    })
    Object.assign(allUploaded, res)
  }

  if (mode === 'audio' || mode === 'all') {
    const res = await runAudioMode({
      spaces,
      langs,
      thaiEngine,
      generalEngine,
      includeHighlights,
      includeWalls,
      outDir,
      uploadBlob,
      force,
      dryRun,
    })
    Object.assign(allUploaded, res)
  }

  if (mode === 'agent-sync' || mode === 'all') {
    const res = await runAgentSyncMode({
      spaces,
      langs,
      thaiEngine,
      generalEngine,
      generateBaseVeo,
      reusePresenterBase,
      outDir,
      uploadBlob,
      force,
      dryRun,
    })
    Object.assign(allUploaded, res)
  }

  if (uploadBlob && !dryRun && Object.keys(allUploaded).length > 0) {
    flushDemoMediaUrlsRegistry(allUploaded)
  }
}

main().catch((err) => {
  console.error('[generate-immersive-tour-content] Fatal error:', err)
  process.exit(1)
})
