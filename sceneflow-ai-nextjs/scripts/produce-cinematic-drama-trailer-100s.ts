#!/usr/bin/env npx tsx
/**
 * 100-Second (10-Clip) Cinematic Drama Trailer Producer
 * "The White City Current: Phase Balance" — Official SceneFlow Showcase Trailer
 *
 * Architecture:
 *  - 10 × 10.0s true 1080p motion clips via Gemini Omni 1.2 Flash (Vertex Interactions API)
 *    using locked cast, location, and prop reference sheets from Project 00000000-0000-4000-8000-000000000003.
 *  - Includes a two-clip high-octane nocturnal Chicago car-chase action sequence (Clips 05 & 06).
 *  - Bespoke 100-second continuous hybrid orchestral trailer score via Vertex Lyria 3 Pro.
 *  - Character-differentiated VO & dialogue mastered across all 7 supported trailer locales
 *    (en, es, pt, hi, zh, ar, th) with sample-accurate placement and sidechain-ducked M&E bed.
 *  - Outputs all 14 broadcast web assets in public/videos/cinematic-drama-trailer{,-es,-pt,-hi,-zh,-ar,-th}.{mp4,webm}
 *
 * Usage:
 *   npx tsx scripts/produce-cinematic-drama-trailer-100s.ts --step clips --concurrency 3
 *   npx tsx scripts/produce-cinematic-drama-trailer-100s.ts --step clips --clip 5 --force
 *   npx tsx scripts/produce-cinematic-drama-trailer-100s.ts --step score
 *   npx tsx scripts/produce-cinematic-drama-trailer-100s.ts --step vo
 *   npx tsx scripts/produce-cinematic-drama-trailer-100s.ts --step assemble
 *   npx tsx scripts/produce-cinematic-drama-trailer-100s.ts --step all
 */

import * as dotenv from 'dotenv'
import { execFileSync, spawnSync } from 'child_process'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

dotenv.config({ path: join(ROOT, '.env.local') })
dotenv.config({ path: join(ROOT, '.env.vercel.local') })

import {
  generateVideoWithVeo,
  waitForVideoCompletion,
  downloadVideoFile,
} from '../src/lib/gemini/videoClient'
import {
  LYRIA_3_PRO_MODEL,
  buildLyria3Prompt,
  callLyria3,
} from '../src/lib/audio/lyriaClient'
import { getVertexAIAuthToken } from '../src/lib/vertexai/client'
import { synthesizeElevenLabsMp3 } from '../src/lib/elevenlabs/textToSpeech'
import { synthesizeGeminiFlashMp3 } from '../src/lib/tts/geminiFlashTts'

const FFMPEG = join(ROOT, 'node_modules/ffmpeg-static/ffmpeg')
const WORK_DIR = join(ROOT, 'tmp/cinematic-drama-100s')
const CLIPS_DIR = join(WORK_DIR, 'clips')
const NORM_DIR = join(WORK_DIR, 'norm')
const QA_DIR = join(WORK_DIR, 'qa-frames')
const SCORE_DIR = join(WORK_DIR, 'score')
const VO_DIR = join(WORK_DIR, 'vo')
const MIX_DIR = join(WORK_DIR, 'mix')
const OUT_DIR = join(ROOT, 'public/videos')

export type TrailerLocaleId = 'en' | 'es' | 'pt' | 'hi' | 'zh' | 'ar' | 'th'
const ALL_LOCALES: readonly TrailerLocaleId[] = ['en', 'es', 'pt', 'hi', 'zh', 'ar', 'th'] as const

const CLIP_DURATION_SEC = 10
const TOTAL_DURATION_SEC = 100

// Locked studio reference library from Project 00000000-0000-4000-8000-000000000003
const REFS = {
  NADIA:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/projects/00000000-0000-4000-8000-000000000003/references/characters/enhanced-char-1796539520094.png',
  VANE:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/projects/00000000-0000-4000-8000-000000000003/references/characters/enhanced-char-1796539716226.png',
  MATEO:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/projects/00000000-0000-4000-8000-000000000003/references/characters/enhanced-char-bp-3-1796540575864.png',
  MARCUS:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/projects/00000000-0000-4000-8000-000000000003/references/characters/enhanced-char-bp-4-1796540049122.png',
  THORNE:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/projects/00000000-0000-4000-8000-000000000003/references/characters/enhanced-char-bp-5-1796540149088.png',
  LOC_DISPATCH:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/projects/00000000-0000-4000-8000-000000000003/references/scenes/location-white-city-substation---dispatch-control-room-1796543308468.png',
  LOC_CONVERTER:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/projects/00000000-0000-4000-8000-000000000003/references/scenes/location-white-city-substation---1908-rotary-converter-hall-1796543336672.png',
  LOC_YARD:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/projects/00000000-0000-4000-8000-000000000003/references/scenes/location-white-city-substation---transformer-yard-1796543148136.png',
  LOC_TUNNELS:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/projects/00000000-0000-4000-8000-000000000003/references/scenes/location-white-city-substation---utility-cable-tunnels-1796543053348.png',
  PROP_KNIFE_SWITCH:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/references/objects/prop/1908-triple-pole-manual-knife-switch-1796551558139.png',
  PROP_SYNCHROSCOPE:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/references/objects/prop/mechanical-synchroscope---rotary-tie-breaker-dial-1796560464124.png',
  PROP_TOUGHPAD:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/references/objects/prop/vane-s-encrypted-dual-satellite-toughpad-1796560490929.png',
} as const

const STYLE_LOCK =
  'Photorealistic 35mm theatrical cinema cinematography, full-bleed 16:9 widescreen framing with no letterbox bars, shallow depth of field, natural film grain, warm 3200K amber tungsten sodium highlights contrasting against sub-zero cyan-slate blizzard shadows and violet-teal electromagnetic arc glow.'

const AUDIO_RULE =
  'AUDIO DIRECTION: Rich diegetic cinematic sound effects and realistic ambient foley only. Strictly NO spoken dialogue, NO human speech, NO voiceover, NO background music, NO on-screen text, titles, subtitles, or watermarks.'

interface RefEntry {
  url: string
  referenceType: 'asset' | 'style'
  label: string
}

interface ClipSpec {
  clipNumber: number
  slug: string
  title: string
  prompt: string
  negativePrompt: string
  refs: RefEntry[]
  /** Volume multiplier for native clip foley/SFX in the M&E bed */
  sfxGain: number
}

const CLIP_SPECS: readonly ClipSpec[] = [
  {
    clipNumber: 1,
    slug: '01-blackout-dispatch',
    title: 'Solar Storm Blackout & Dispatch Control',
    prompt: `${STYLE_LOCK} Continuous dramatic two-beat cinematic shot in winter night Chicago. Starts with a sweeping aerial push through swirling snow under a shimmering violet-green geomagnetic aurora as skyscrapers along the frozen Chicago River lose power block by block in cascading electrical flashes, then cuts smoothly into the dimly lit White City Substation Dispatch Control Room. Nadia Koury (Lebanese-American woman, dark curls tied back, navy FR utility jacket, dielectric safety glasses) stands tense before glowing banks of amber-red analog meters and oscillating waveform monitors as warning beacons sweep across her focused face. ${AUDIO_RULE} Sound effects: howling winter blizzard wind, distant booming transformer blackout relays, deep 60Hz sub-bass electrical hum, sharp electronic control-room alert pulses.`,
    negativePrompt:
      'letterbox bars, black bars, text overlay, subtitles, watermark, cartoon, anime, spoken words, music',
    refs: [
      { url: REFS.NADIA, referenceType: 'asset', label: 'Nadia Koury (protagonist)' },
      { url: REFS.LOC_DISPATCH, referenceType: 'asset', label: 'White City Substation Dispatch Control Room' },
    ],
    sfxGain: 0.45,
  },
  {
    clipNumber: 2,
    slug: '02-faraday-protocol',
    title: 'Julian Vane — The Faraday Protocol',
    prompt: `${STYLE_LOCK} Slow, tense dolly tracking shot inside a sleek, cold glass-and-concrete executive command suite high above a darkened Chicago skyline in a snowstorm. Julian Vane (Anglo-American man in his mid-40s, razor-parted silvering hair, tailored charcoal wool overcoat over black thermal knitwear) stands calmly at a rain-and-snow-streaked panoramic window, tapping an illuminated rugged satellite toughpad that casts cold cyan-blue telemetry reflections across his face. In the shadowed background, corporate operations chief Derrick Thorne (broad-shouldered African-American man, dark winter utility parka, coiled radio earpiece) steps forward and touches his earpiece with quiet precision. ${AUDIO_RULE} Sound effects: muffled high-altitude winter storm wind against thick skyscraper glass, crisp electronic toughpad confirmation chimes, heavy mechanical relay lock clicks.`,
    negativePrompt:
      'letterbox bars, black bars, readable text, subtitles, watermark, cartoon, smiling, spoken dialogue, music',
    refs: [
      { url: REFS.VANE, referenceType: 'asset', label: 'Julian Vane (executive)' },
      { url: REFS.THORNE, referenceType: 'asset', label: 'Derrick Thorne (operations chief)' },
      { url: REFS.PROP_TOUGHPAD, referenceType: 'asset', label: 'Encrypted dual-satellite toughpad' },
    ],
    sfxGain: 0.40,
  },
  {
    clipNumber: 3,
    slug: '03-crew-defiance',
    title: 'Nadia Assembles the Crew (In-Scene Sync Dialogue)',
    prompt: `${STYLE_LOCK} Single continuous urgent medium three-shot inside the warm amber-lit industrial substation relay mezzanine, slow steady Steadicam push-in. A single flat white architectural substation blueprint is ALREADY lying flat on the bare steel workbench from 0.0s—completely clean steel surface with NO loose wrenches, NO hand tools, and NO objects appearing or disappearing. Center frame: Nadia Koury (Lebanese-American woman, dark curls tied back, navy FR utility jacket, clear dielectric safety glasses) leans forward with fierce urgency, resting both palms flat on the paper blueprint as she looks intently between Marcus Alvarez (left, 50s Mexican-American man, graying mustache, orange coveralls, thick spectacles, holding a small brass key) and Mateo Silva (right, 20s Mexican-American man, yellow Carhartt storm parka, white hardhat with headlamp, listening intently and nodding firmly). Nadia speaks directly on-camera with natural, crisp, photorealistic lip-sync in English: "Mercy General has forty-two minutes of backup power left. We reach the 1908 converter hall and bypass Vane by hand." AUDIO DIRECTION: Crisp, urgent, realistic in-scene spoken English dialogue by Nadia Koury matching her exact lip movement, over very subtle quiet industrial substation hum. Strictly NO background music, NO narration, NO other speakers, NO subtitles, NO on-screen text.`,
    negativePrompt:
      'letterbox bars, black bars, wrenches, pliers, hand tools, objects appearing out of nowhere, morphing objects, text overlay, subtitles, watermark, cartoon, background music, narrator',
    refs: [
      { url: REFS.NADIA, referenceType: 'asset', label: 'Nadia Koury (speaking protagonist)' },
      { url: REFS.MARCUS, referenceType: 'asset', label: 'Marcus Alvarez' },
      { url: REFS.MATEO, referenceType: 'asset', label: 'Mateo Silva' },
    ],
    sfxGain: 0.0,
  },
  {
    clipNumber: 4,
    slug: '04-transformer-yard-breakout',
    title: 'Transformer Yard Breakout',
    prompt: `${STYLE_LOCK} Single continuous, unbroken 10-second Steadicam tracking shot with ZERO cuts and ZERO camera axis flips at night inside the blizzard-swept 345kV outdoor electrical transformer yard. Bright cyan-violet electrical corona arcs crackle high overhead across ceramic insulators while snow and steam blow across the yard. Parked stationary on the right half of the frame—strictly angled front-three-quarter facing SCREEN RIGHT with bright white headlights pointing RIGHT and amber rooftop lightbar flashing—is a rugged matte-dark-blue municipal 4x4 utility pickup truck. From 0.0s to 5.0s, Nadia Koury (navy FR jacket), Marcus Alvarez (orange coveralls), and Mateo Silva (yellow storm parka) sprint continuously from frame-left directly to the parked truck facing screen-right and climb rapidly inside through the open driver-side front and rear doors, slamming the doors shut while the truck remains strictly facing screen-right the entire time. From 5.0s to 10.0s, the camera pans smoothly rightward as the dark-blue 4x4 truck accelerates cleanly STRAIGHT FORWARD TOWARD SCREEN RIGHT throwing white snow spray behind its rear wheels, while two matte-black corporate SUVs burst through the snowy iron perimeter gate on the far left background and chase in the EXACT SAME LEFT-TO-RIGHT DIRECTION. CRITICAL CONTINUITY RULE: Single continuous take, no cuts, the truck NEVER changes direction or flips orientation—its front hood and headlights point strictly toward screen-right for all 10 seconds. ${AUDIO_RULE} Sound effects: high-voltage transformer arc crackles, howling snowstorm wind, boots crunching snow, heavy pickup truck doors slamming shut, powerful diesel V8 engine roaring as tires spin on snow.`,
    negativePrompt:
      'letterbox bars, black bars, cut, jump cut, truck flipping direction, truck facing left, reversing vehicle, morphing truck, teleporting people, text overlay, subtitles, watermark, cartoon, spoken words, music',
    refs: [
      { url: REFS.LOC_YARD, referenceType: 'asset', label: '345kV Transformer Yard' },
      { url: REFS.NADIA, referenceType: 'asset', label: 'Nadia Koury' },
      { url: REFS.MATEO, referenceType: 'asset', label: 'Mateo Silva' },
    ],
    sfxGain: 0.55,
  },
  {
    clipNumber: 5,
    slug: '05-lower-wacker-car-chase',
    title: 'Car Action #1 — Lower Wacker Drive Pursuit',
    prompt: `${STYLE_LOCK} Single continuous, ultra-realistic Hollywood car-chase tracking shot filmed from a low-angle Russian-arm camera car driving steadily BACKWARD ahead of the pursuing vehicles down Chicago's straight, wet subterranean concrete roadway (Lower Wacker Drive) lined with massive square concrete pillars and glowing warm sodium-vapor ceiling lights. A rugged dark-navy municipal 4x4 pickup truck with flashing amber rooftop beacon races STRAIGHT FORWARD TOWARD THE CAMERA at high speed, weaving cleanly between two lanes around concrete pillars while throwing realistic sprays of wet road mist. Directly behind the pickup truck and driving in the EXACT SAME FORWARD DIRECTION toward the camera, two sleek matte-black pursuit SUVs with bright white LED headlights accelerate tightly in formation, headlights reflecting off the wet dark asphalt. CRITICAL PHYSICS RULE: All three vehicles face forward with headlights toward the camera and move strictly forward in the same direction for the entire 10 seconds—no spinouts, no 180-degree turns, no reversing vehicles. ${AUDIO_RULE} Sound effects: deep roaring turbo-diesel pickup and twin-turbo V8 SUV engines accelerating hard through a concrete underpass, wet tire hiss and brief rubber chirp on slick asphalt, echoing tunnel wind rush.`,
    negativePrompt:
      'letterbox bars, black bars, car driving backwards, reversing vehicle, facing opposite directions, spinout, 180 degree turn, crash, fire, explosion, text, subtitles, watermark, cartoon, CGI video game look, spoken words, music',
    refs: [],
    sfxGain: 0.65,
  },
  {
    clipNumber: 6,
    slug: '06-bridge-drift-escape',
    title: 'Car Action #2 — Snow Bridge Run & Tunnel Escape',
    prompt: `${STYLE_LOCK} Grounded, ultra-realistic two-beat nocturnal winter pursuit sequence in Chicago with strict real-world vehicle physics. Beat 1 (0.0s–3.5s): Tight intense interior cab shot of Nadia Koury (Lebanese-American woman, dark curls tied back, navy FR utility jacket) gripping the steering wheel firmly with both hands, eyes locked forward on the snowy road as passing amber bridge lights and falling snow streak across the windshield. Beat 2 (3.5s–10.0s): Smooth high-speed rear-three-quarter chase camera following strictly BEHIND the rugged dark-navy municipal 4x4 utility pickup truck (red taillights glowing, amber rooftop strobe flashing) as it accelerates STRAIGHT FORWARD AWAY FROM THE CAMERA across a snow-covered Chicago steel truss bridge, kicking up realistic plumes of white powder snow, then taking a sweeping right-hand exit ramp cleanly straight down into an illuminated concrete substation entrance tunnel while a pursuing black SUV brakes hard behind it in the snow. CRITICAL PHYSICS RULE: The utility truck always moves strictly forward—no 180-degree spins, no reversing, no sudden direction flips. ${AUDIO_RULE} Sound effects: tires gripping snowy steel bridge deck, deep turbo-diesel acceleration downshift, rushing winter wind, echoing engine roar entering the concrete tunnel.`,
    negativePrompt:
      'letterbox bars, black bars, car driving backwards, reversing truck, 180 degree spin, facing wrong way, teleporting vehicle, fire, explosion, crash debris, text, subtitles, watermark, cartoon, spoken words, music',
    refs: [
      { url: REFS.NADIA, referenceType: 'asset', label: 'Nadia Koury driving' },
    ],
    sfxGain: 0.65,
  },
  {
    clipNumber: 7,
    slug: '07-rotary-converter-cathedral',
    title: 'The 1908 Rotary Converter Hall',
    prompt: `${STYLE_LOCK} Sudden awe-inspiring cinematic calm. Slow, reverent Steadicam reveal drifting into the monumental cathedral-like 1908 Rotary Converter Hall—soaring arched industrial brick, massive antique cast-iron synchronous generators, gleaming copper busbars, and floating dust motes illuminated by warm golden halogen work lamps. Marcus Alvarez (50s, graying mustache, orange coveralls, thick glasses) stands beside Nadia Koury (navy FR jacket, dusted with melted snow) in front of the antique mahogany-and-copper 1908 triple-pole manual knife switch. Close detail glides across the glowing brass mechanical synchroscope dial whose black indicator needle trembles steadily toward twelve o'clock. ${AUDIO_RULE} Sound effects: deep cavernous subterranean stillness, resonant low hum of massive sleeping copper coils, steady metallic mechanical ticking of the brass synchroscope dial.`,
    negativePrompt:
      'letterbox bars, black bars, text overlay, subtitles, watermark, cartoon, spoken dialogue, music',
    refs: [
      { url: REFS.LOC_CONVERTER, referenceType: 'asset', label: '1908 Rotary Converter Hall' },
      { url: REFS.MARCUS, referenceType: 'asset', label: 'Marcus Alvarez' },
      { url: REFS.PROP_SYNCHROSCOPE, referenceType: 'asset', label: 'Mechanical Synchroscope Dial' },
    ],
    sfxGain: 0.42,
  },
  {
    clipNumber: 8,
    slug: '08-bulkhead-breach',
    title: 'Subterranean Conduit Race',
    prompt: `${STYLE_LOCK} Grounded, photorealistic two-beat thriller sequence inside subterranean concrete utility tunnels. Beat 1 (0.0s–4.5s): Tight front-facing Steadicam tracking backward ahead of corporate operations chief Derrick Thorne (broad-shouldered African-American man, dark winter utility parka, radio earpiece) and two dark-coated security officers as they stride briskly STRAIGHT TOWARD THE CAMERA down a narrow steam-filled concrete utility tunnel illuminated by pulsing red emergency wall lamps and white backlit corridor haze—faces clearly visible facing forward the entire time. Beat 2 (4.5s–10.0s): Dynamic cut to young electrical apprentice Mateo Silva (Mexican-American, high-visibility insulated yellow Carhartt storm parka, white hardhat with headlamp, clear safety face visor) standing firmly on an industrial steel catwalk; he lifts a long yellow fiberglass high-voltage hot-stick and physically clamps its heavy copper jaw directly onto a thick solid overhead horizontal copper busbar, producing a brief, sharp, photorealistic shower of warm white-blue electrical contact sparks directly at the metal clamp touchpoint. ${AUDIO_RULE} Sound effects: brisk heavy boots striding down wet concrete tunnel, echoing metallic conduit hum, firm mechanical clamp snap onto copper busbar, realistic crisp electrical contact crackle.`,
    negativePrompt:
      'letterbox bars, black bars, walking away from camera, back of head, distorted face, extra limbs, floating lightning in mid-air, cartoon purple electricity, text overlay, subtitles, watermark, weapons, firearms, spoken dialogue, music',
    refs: [
      { url: REFS.LOC_TUNNELS, referenceType: 'asset', label: 'Utility Cable Tunnels' },
      { url: REFS.THORNE, referenceType: 'asset', label: 'Derrick Thorne' },
      { url: REFS.MATEO, referenceType: 'asset', label: 'Mateo Silva' },
    ],
    sfxGain: 0.58,
  },
  {
    clipNumber: 9,
    slug: '09-phase-lock-climax',
    title: 'Climax — Phase Lock at Twelve O’Clock',
    prompt: `${STYLE_LOCK} Grounded, ultra-realistic Christopher Nolan practical-effects climax inside the 1908 Rotary Converter Hall—strict real-world mechanical physics and authentic cinematography, ZERO CGI neon rings or cartoon sparks. Beat 1 (0.0s–2.2s): Crisp macro close-up of the antique brass mechanical synchroscope dial as the black needle glides steadily and locks dead-center at twelve o'clock (0). Beat 2 (2.2s–6.2s): Heroic medium two-shot of Nadia Koury (dark curls, navy FR utility jacket, safety glasses) on the left and Marcus Alvarez (50s, graying mustache, orange coveralls, safety glasses) on the right standing side-by-side in front of a heavy vertical slate electrical switchboard fitted with ONE sturdy horizontal mahogany crossbar handle hinged to three massive copper knife-switch blades. Both grip the solid wooden crossbar naturally with gloved hands and pull it smoothly and heavily STRAIGHT DOWNWARD together in one decisive, physically weighted downward throw until the copper blades seat firmly into the heavy brass jaws, emitting a brief realistic flash of bright warm white-amber arc light across their faces and safety glasses. Beat 3 (6.2s–10.0s): Sweeping wide camera pullback inside the monumental vaulted brick 1908 Rotary Converter Hall as rows of warm golden industrial overhead tungsten lamps flare brightly to full power one after another down the hall and realistic white steam rises around the massive cast-iron rotary generators spinning smoothly to life. ${AUDIO_RULE} Sound effects: crisp brass synchroscope tick, heavy mechanical iron-and-copper switch THUD slamming into locked jaws, brief electric contact snap, deep resonant bass hum of colossal cast-iron turbines spinning up to synchronous 60Hz power.`,
    negativePrompt:
      'letterbox bars, black bars, morphing lever, weird hands, extra fingers, glowing purple neon rings, ceiling fireworks, cartoon sparks, magic aura, mannequin pose, text overlay, subtitles, watermark, spoken words, music',
    refs: [
      { url: REFS.NADIA, referenceType: 'asset', label: 'Nadia Koury' },
      { url: REFS.MARCUS, referenceType: 'asset', label: 'Marcus Alvarez' },
      { url: REFS.LOC_CONVERTER, referenceType: 'asset', label: '1908 Rotary Converter Hall' },
    ],
    sfxGain: 0.62,
  },
  {
    clipNumber: 10,
    slug: '10-chicago-awakens-finale',
    title: 'Chicago Awakens — Aerial Finale',
    prompt: `${STYLE_LOCK} Breathtaking IMAX-scale soaring aerial helicopter pullback rising high above the historic domed White City Substation and gliding backward across the frozen Chicago River, glowing steel bridges, and towering downtown skyscrapers against icy Lake Michigan at night. Wave after breathtaking wave, entire city districts, hospital towers, avenues, and bridges ignite brilliantly in warm golden-amber light beneath clearing cobalt-violet northern lights skies. Smooth, steady majestic camera hold over the radiant illuminated Chicago skyline for the final four seconds with clean dark-blue starry sky in the upper-center frame. ${AUDIO_RULE} Sound effects: distant rushing winter air high above the city, gentle resonant harmonic hum of an entire metropolis awakening with power.`,
    negativePrompt:
      'letterbox bars, black bars, text, title card, words, letters, watermark, logo, cartoon, spoken words, music',
    refs: [],
    sfxGain: 0.35,
  },
] as const

// ============================================================================
// 7-LOCALE MULTILINGUAL CHARACTER VO & DIALOGUE SCRIPT (10 CUES · 100s)
// ============================================================================

type SpeakerRole = 'NARRATOR' | 'VANE' | 'NADIA' | 'MATEO' | 'MARCUS'

const ELEVENLABS_VOICES: Record<SpeakerRole, string> = {
  NARRATOR: 'pNInz6obpgDQGcFmaJgB', // Adam — deep cinema trailer narrator
  VANE: 'VR6AewLTigWG4xSOukaG',     // Arnold — cold authoritative antagonist
  NADIA: 'EXAVITQu4vr4xnSDxMaL',    // Sarah — urgent commanding female lead
  MATEO: 'ErXwobaYiN019PkySvjV',    // Antoni — energetic young apprentice
  MARCUS: 'TxGEqnHWrfWFTfGW9XjX',   // Josh — warm seasoned veteran baritone
}

const GEMINI_FALLBACK_VOICES: Record<SpeakerRole, string> = {
  NARRATOR: 'Charon',
  VANE: 'Fenrir',
  NADIA: 'Kore',
  MATEO: 'Puck',
  MARCUS: 'Orus',
}

interface TrailerCue {
  clipNumber: number
  speaker: SpeakerRole
  startSec: number
  maxDurSec: number
  textByLocale: Record<TrailerLocaleId, string>
}

const TRAILER_CUES: readonly TrailerCue[] = [
  {
    clipNumber: 1,
    speaker: 'NARRATOR',
    startSec: 1.1,
    maxDurSec: 7.4,
    textByLocale: {
      en: "When a solar storm plunges Chicago into darkness, the blackout isn't an accident. Someone weaponized the grid.",
      es: 'Cuando una tormenta solar sume a Chicago en la oscuridad, el apagón no es un accidente. Alguien convirtió la red en un arma.',
      pt: 'Quando uma tempestade solar mergulha Chicago na escuridão, o apagão não é um acidente. Alguém transformou a rede em arma.',
      hi: 'जब एक सौर तूफ़ान शिकागो को अंधेरे में डुबो देता है, तो यह ब्लैकआउट कोई हादसा नहीं। किसी ने ग्रिड को हथियार बना दिया है।',
      zh: '当太阳风暴将芝加哥推入黑暗，这场大停电绝非意外。有人把整座电网变成了武器。',
      ar: 'حين تُغرق عاصفة شمسية شيكاغو في الظلام، لا يكون الانقطاع صدفة. لقد حوّل أحدهم الشبكة إلى سلاح.',
      th: 'เมื่อพายุสุริยะผลักชิคาโกสู่ความมืด ไฟดับครั้งนี้ไม่ใช่อุบัติเหตุ มีใครบางคนเปลี่ยนโครงข่ายไฟฟ้าให้กลายเป็นอาวุธ',
    },
  },
  {
    clipNumber: 2,
    speaker: 'VANE',
    startSec: 11.2,
    maxDurSec: 7.4,
    textByLocale: {
      en: 'Initiate the Faraday Protocol. Divert hospital feeders to the private vaults—and keep Nadia Koury out of that substation.',
      es: 'Inicien el Protocolo Faraday. Desvíen la energía de los hospitales a las bóvedas privadas y mantengan a Nadia Koury fuera de esa subestación.',
      pt: 'Iniciem o Protocolo Faraday. Desviem a energia dos hospitais para os cofres privados e mantenham Nadia Koury fora daquela subestação.',
      hi: 'फैराडे प्रोटोकॉल शुरू करो। अस्पतालों की बिजली निजी वॉल्ट्स की ओर मोड़ो—और नादिया कोरी को उस सबस्टेशन से दूर रखो।',
      zh: '启动法拉第协议。将医院供电切换至私人数据库，绝不能让娜迪亚·库里踏进那座变电站。',
      ar: 'فعّلوا بروتوكول فاراداي. حوّلوا طاقة المستشفيات إلى الخزائن الخاصة، وأبقوا نادية خوري خارج تلك المحطة.',
      th: 'เริ่มโปรโตคอลฟาราเดย์ ผันไฟจากโรงพยาบาลไปยังห้องนิรภัยเอกชน และกันนาเดีย คูรีให้ออกห่างจากสถานีไฟฟ้านั้น',
    },
  },
  {
    clipNumber: 3,
    speaker: 'NADIA',
    startSec: 21.0,
    maxDurSec: 7.4,
    textByLocale: {
      en: 'Mercy General has forty-two minutes of backup power left. We reach the 1908 converter hall and bypass Vane by hand.',
      es: 'Al hospital Mercy General le quedan cuarenta y dos minutos de respaldo. Llegaremos a la sala de mil novecientos ocho y anularemos a Vane a mano.',
      pt: 'O Hospital Mercy General só tem quarenta e dois minutos de bateria. Vamos à sala de mil novecentos e oito e derrubamos Vane manualmente.',
      hi: 'मर्सी जनरल के पास केवल बयालीस मिनट की बैकअप बिजली बची है। हम उन्नीस सौ आठ के कन्वर्टर हॉल पहुंचेंगे और वेन को अपने हाथों से रोकेंगे।',
      zh: '仁慈总医院的备用电源只剩四十二分钟。我们冲进一九零八年变流大厅，亲手绕过维恩的封锁。',
      ar: 'أمام مستشفى ميرسي جنرال اثنتان وأربعون دقيقة فقط من الطاقة الاحتياطية. سنصل إلى قاعة عام ألف وتسعمئة وثمانية ونتجاوز فين يدوياً.',
      th: 'โรงพยาบาลเมอร์ซีเจเนอรัลเหลือไฟสำรองแค่สี่สิบสองนาที เราจะบุกไปห้องเครื่องปี 1908 แล้วสับระบบข้ามเวนด้วยมือเปล่า',
    },
  },
  {
    clipNumber: 4,
    speaker: 'NARRATOR',
    startSec: 31.2,
    maxDurSec: 7.2,
    textByLocale: {
      en: 'One utility crew against a private security force—racing a forty-two-minute countdown across a freezing city.',
      es: 'Una cuadrilla eléctrica contra un ejército privado, corriendo contra una cuenta regresiva de cuarenta y dos minutos en una ciudad helada.',
      pt: 'Uma equipe elétrica contra uma força privada, correndo contra uma contagem regressiva de quarenta e dois minutos numa cidade congelada.',
      hi: 'एक निजी सुरक्षा बल के ख़िलाफ़ एक यूटिलिटी टीम—जमते शहर में बयालीस मिनट की उल्टी गिनती से दौड़।',
      zh: '一支电力抢修队对抗私人武装，在冰封之城与四十二分钟的倒计时生死竞速。',
      ar: 'طاقم طوارئ واحد في مواجهة قوة أمنية خاصة، في سباق مع عدّ تنازلي من اثنتين وأربعين دقيقة عبر مدينة متجمّدة.',
      th: 'ทีมช่างไฟเพียงหนึ่งทีมปะทะกองกำลังเอกชน แข่งกับเวลานับถอยหลังสี่สิบสองนาทีท่ามกลางเมืองที่กำลังเยือกแข็ง',
    },
  },
  {
    clipNumber: 5,
    speaker: 'MATEO',
    startSec: 41.8,
    maxDurSec: 5.8,
    textByLocale: {
      en: 'Two armored SUVs closing fast on Lower Wacker! Hold on—brace for the ramp!',
      es: '¡Dos camionetas blindadas nos alcanzan en Lower Wacker! ¡Agárrense para la rampa!',
      pt: 'Dois blindados colando atrás na Lower Wacker! Segurem firme para a rampa!',
      hi: 'लोअर वैकर पर दो बख्तरबंद गाड़ियाँ तेज़ी से करीब आ रही हैं! संभल जाओ—रैंप आ रहा है!',
      zh: '两辆装甲车在下瓦克大道紧追不舍！抓紧了，准备冲上引桥！',
      ar: 'سيارتان مصفّحتان تقتربان بسرعة في نفق واكر السفلي! تمسّكوا جيداً عند المنحدر!',
      th: 'รถหุ้มเกราะสองคันกำลังจี้ติดมาบนโลว์เออร์แวกเกอร์! เกาะให้แน่น—เตรียมรับแรงกระแทก!',
    },
  },
  {
    clipNumber: 6,
    speaker: 'NADIA',
    startSec: 51.0,
    maxDurSec: 6.2,
    textByLocale: {
      en: "Kill the headlights! I'm taking the ice bridge straight into the lower intake tunnel!",
      es: '¡Apaga las luces! ¡Voy a cruzar el puente helado directo al túnel de toma inferior!',
      pt: 'Apaga os faróis! Vou atravessar a ponte congelada direto para o túnel inferior!',
      hi: 'हेडलाइट्स बंद करो! मैं बर्फीले पुल से सीधे निचली टनल में उतर रही हूँ!',
      zh: '关掉车灯！我要冲过冰桥，直接杀进地下进水隧道！',
      ar: 'أطفئ المصابيح! سأعبر الجسر الجليدي مباشرة نحو نفق المحطة السفلي!',
      th: 'ดับไฟหน้าเลย! ฉันจะดริฟต์ข้ามสะพานน้ำแข็งพุ่งเข้าอุโมงค์ใต้ดินเดี๋ยวนี้!',
    },
  },
  {
    clipNumber: 7,
    speaker: 'MARCUS',
    startSec: 61.4,
    maxDurSec: 7.4,
    textByLocale: {
      en: 'My grandfather wired this iron in nineteen-oh-eight. Throw it out of phase and the vault blows. On twelve... we hold.',
      es: 'Mi abuelo cableó este hierro en mil novecientos ocho. Si fallamos la fase, la bóveda estalla. A las doce... resistimos.',
      pt: 'Meu avô ligou este ferro em mil novecentos e oito. Se errarmos a fase, tudo explode. Às doze... a gente segura.',
      hi: 'मेरे दादा ने उन्नीस सौ आठ में यह लोहा जोड़ा था। एक चूक हुई तो पूरा हॉल उड़ जाएगा। ठीक बारह पर... हम थामेंगे।',
      zh: '我祖父在一九零八年亲手架设了这台巨机。相位差一毫，整座大厅都会炸毁。指针到十二点，我们顶住。',
      ar: 'جدّي مدّ هذه الأسلاك عام ألف وتسعمئة وثمانية. أي خطأ في الطور سيفجّر القاعة. عند الثانية عشرة... نصمد.',
      th: 'ปู่ฉันเดินสายเครื่องเหล็กนี้ไว้ตั้งแต่ปี 1908 ถ้าสับผิดเฟสห้องนี้ระเบิดแน่ เมื่อเข็มชี้เลขสิบสอง... เราต้องเอาให้อยู่',
    },
  },
  {
    clipNumber: 8,
    speaker: 'NARRATOR',
    startSec: 71.2,
    maxDurSec: 7.2,
    textByLocale: {
      en: 'No digital overrides. No second chances. Three miles of live copper—and one heartbeat to synchronize a city.',
      es: 'Sin controles digitales. Sin segundas oportunidades. Cinco kilómetros de cobre vivo y un solo latido para sincronizar una ciudad.',
      pt: 'Sem comandos digitais. Sem segunda chance. Cinco quilômetros de cobre energizado e um só batimento para sincronizar a cidade.',
      hi: 'कोई डिजिटल कंट्रोल नहीं। कोई दूसरा मौका नहीं। तीन मील ज़िंदा तांबा—और पूरे शहर को जोड़ने के लिए बस एक धड़कन।',
      zh: '没有数字遥控，没有第二次机会。三英里高压铜缆，只凭一次心跳让整座城市重回同步。',
      ar: 'بلا تحكّم رقمي. بلا فرصة ثانية. ثلاثة أميال من النحاس المشحون، ونبضة واحدة لإعادة التوازن للمدينة.',
      th: 'ไม่มีระบบดิจิทัลช่วย ไม่มีโอกาสครั้งที่สอง ทองแดงไฟแรงสูงสามไมล์ กับจังหวะหัวใจเดียวที่จะเชื่อมทั้งเมืองกลับคืนมา',
    },
  },
  {
    clipNumber: 9,
    speaker: 'NADIA',
    startSec: 81.2,
    maxDurSec: 5.5,
    textByLocale: {
      en: 'Locked at sixty hertz—Marcus, THROW IT NOW!',
      es: '¡Sincronizado a sesenta hercios! ¡Marcus, ACTÍVALO AHORA!',
      pt: 'Sincronizado em sessenta hertz! Marcus, PUXA AGORA!',
      hi: 'साठ हर्ट्ज़ पर लॉक हो गया—मार्कस, अभी स्विच गिराओ!',
      zh: '六十赫兹精准锁定！马库斯，就是现在，合闸！',
      ar: 'متزامن عند ستين هرتز—ماركوس، اسحب القاطع الآن!',
      th: 'ล็อกที่หกสิบเฮิรตซ์แล้ว—มาร์คัส สับสวิตช์เลยตอนนี้!',
    },
  },
  {
    clipNumber: 10,
    speaker: 'NARRATOR',
    startSec: 91.2,
    maxDurSec: 7.5,
    textByLocale: {
      en: 'The White City Current. One locked cast. Cinema without limits. Directed from script to screen in SceneFlow.',
      es: 'The White City Current. Un elenco fiel. Cine sin límites. Dirigido del guion a la pantalla en SceneFlow.',
      pt: 'The White City Current. Um elenco fiel. Cinema sem limites. Dirigido do roteiro à tela no SceneFlow.',
      hi: 'द व्हाइट सिटी करंट। एक सटीक कास्ट। असीमित सिनेमा। स्क्रिप्ट से स्क्रीन तक, सीनफ़्लो में निर्देशित।',
      zh: '《白城电流》。角色始终如一，电影想象无界。在 SceneFlow 从剧本直达银幕。',
      ar: 'تيار المدينة البيضاء. طاقم متماسك بلا انحراف. سينما بلا حدود. من النص إلى الشاشة في سين فلو.',
      th: 'เดอะ ไวท์ ซิตี้ เคอร์เรนต์ นักแสดงคมชัดไร้เพี้ยน ภาพยนตร์ไร้ขีดจำกัด กำกับตั้งแต่บทจนถึงจอในซีนโฟลว์',
    },
  },
] as const

const LYRIA_SCORE_BODY =
  'Epic 100-second theatrical Hollywood sci-fi action thriller trailer score, 108 BPM, D minor resolving triumphantly to D major. ' +
  '0:00-0:20 brooding solo close-mic cello, dark felt piano, and ominous sub-bass pulse building tension. ' +
  '0:20-0:40 urgent staccato string ostinato, pulsing analog synth bass, and metallic industrial percussion escalating stakes. ' +
  '0:40-1:00 EXPLOSIVE high-octane car chase action cue with thundering taiko war drums, relentless brass horn stabs, distorted hybrid bass hits, and driving frantic cello/viola runs. ' +
  '1:00-1:10 sudden emotional cinematic breather with solo mournful cello and delicate warm piano harmonics. ' +
  '1:10-1:28 relentless massive trailer riser with accelerating snare/taiko percussion, shrieking high strings, and mammoth brass braaams building toward an earth-shattering climax hit at 1:25. ' +
  '1:28-1:40 soaring heroic emotional D-major full symphony orchestra triumph with French horns, sweeping strings, and a warm lingering final piano and cello resonance fading smoothly to silence at 1:40. Pure instrumental orchestral hybrid underscore only, strictly no vocals or lyrics.'

// ============================================================================
// HELPERS
// ============================================================================

function ensureDirs() {
  for (const d of [WORK_DIR, CLIPS_DIR, NORM_DIR, QA_DIR, SCORE_DIR, VO_DIR, MIX_DIR, OUT_DIR]) {
    mkdirSync(d, { recursive: true })
  }
}

function runFfmpeg(args: string[], label: string) {
  const res = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', ...args], {
    stdio: 'inherit',
  })
  if (res.status !== 0) {
    throw new Error(`ffmpeg failed (${label}) with exit code ${res.status}`)
  }
}

function probeDurationSec(filePath: string): number {
  const res = spawnSync(FFMPEG, ['-i', filePath], { encoding: 'utf8' })
  const stderr = res.stderr || ''
  const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
  if (!match) return 0
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
}

function hasAudioStream(filePath: string): boolean {
  const res = spawnSync(FFMPEG, ['-i', filePath], { encoding: 'utf8' })
  return /Stream #\d+:\d+.*Audio:/.test(res.stderr || '')
}

// ============================================================================
// STEP 1: GENERATE 10 × 10s CLIPS (GEMINI OMNI 1.2 FLASH)
// ============================================================================

async function generateSingleClip(spec: ClipSpec, force: boolean): Promise<void> {
  const outPath = join(CLIPS_DIR, `${spec.slug}.mp4`)
  if (!force && existsSync(outPath) && statSync(outPath).size > 200_000) {
    const dur = probeDurationSec(outPath)
    console.log(`[Clip ${spec.clipNumber}/10] Cached (${dur.toFixed(1)}s, ${(statSync(outPath).size / 1e6).toFixed(1)} MB): ${spec.slug}`)
    return
  }

  const runAttempt = async (attemptRefs: RefEntry[], attemptLabel: string) => {
    console.log(
      `\n[Clip ${spec.clipNumber}/10] Submitting "${spec.title}" (${attemptLabel}, 10s 1080p Omni, ${attemptRefs.length} refs)...`
    )
    const init = await generateVideoWithVeo(spec.prompt, {
      preferOmni: true,
      durationSeconds: 10,
      resolution: '1080p',
      aspectRatio: '16:9',
      quality: 'premium',
      negativePrompt: spec.negativePrompt,
      personGeneration: 'allow_adult',
      referenceImages: attemptRefs.map((r) => ({
        imageUrl: r.url,
        referenceType: r.referenceType,
        label: r.label,
      })),
    })

    if (init.status === 'FAILED') {
      return init
    }
    if (init.status === 'COMPLETED') {
      return init
    }
    if (!init.operationName) {
      return { status: 'FAILED' as const, error: `Clip ${spec.clipNumber} missing operationName` }
    }
    console.log(`[Clip ${spec.clipNumber}/10] Polling operation ${init.operationName.slice(0, 60)}...`)
    return waitForVideoCompletion(init.operationName, 480, 8)
  }

  const startMs = Date.now()
  let finalResult = await runAttempt(spec.refs, 'primary')

  if (
    finalResult.status === 'FAILED' &&
    /prohibited_content|reputational|responsible ai/i.test(finalResult.error || '') &&
    spec.refs.length > 0
  ) {
    // Retry keeping only non-character (location/prop) refs, or pure T2V if all refs were portraits
    const nonCharRefs = spec.refs.filter((r) => !r.url.includes('/references/characters/'))
    console.warn(
      `[Clip ${spec.clipNumber}/10] RAI filter triggered with portrait refs — retrying with ${nonCharRefs.length} non-portrait refs...`
    )
    finalResult = await runAttempt(nonCharRefs, 'rai-safe-retry')
  }

  if (finalResult.status !== 'COMPLETED' || !finalResult.videoUrl) {
    throw new Error(`Clip ${spec.clipNumber} failed: ${finalResult.error || 'no videoUrl'}`)
  }

  const videoBuf = await downloadVideoFile(finalResult.videoUrl)
  if (!videoBuf || videoBuf.length < 50_000) {
    throw new Error(`Clip ${spec.clipNumber} download returned empty/small buffer`)
  }

  writeFileSync(outPath, videoBuf)
  const dur = probeDurationSec(outPath)
  const elapsed = ((Date.now() - startMs) / 1000).toFixed(1)
  console.log(
    `[Clip ${spec.clipNumber}/10] DONE in ${elapsed}s -> ${spec.slug}.mp4 (${dur.toFixed(2)}s, ${(videoBuf.length / 1e6).toFixed(2)} MB)`
  )

  // Extract midpoint QA frame right away
  const qaFrame = join(QA_DIR, `${spec.slug}-mid.jpg`)
  runFfmpeg(
    ['-y', '-ss', String(Math.min(5, Math.max(1, dur / 2))), '-i', outPath, '-frames:v', '1', '-q:v', '3', qaFrame],
    `qa-frame-${spec.clipNumber}`
  )
}

async function runClipsStep(onlyClips: number[] | null, concurrency: number, force: boolean) {
  const targets =
    onlyClips && onlyClips.length > 0
      ? CLIP_SPECS.filter((c) => onlyClips.includes(c.clipNumber))
      : [...CLIP_SPECS]
  if (targets.length === 0) throw new Error(`Invalid --clip/--clips filter`)

  const queue = [...targets]
  const failures: Array<{ clip: number; error: string }> = []

  async function worker() {
    while (queue.length > 0) {
      const next = queue.shift()
      if (!next) break
      try {
        await generateSingleClip(next, force)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        console.error(`[Clip ${next.clipNumber}/10] ERROR:`, msg)
        failures.push({ clip: next.clipNumber, error: msg })
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, targets.length) }, () => worker())
  await Promise.all(workers)

  if (failures.length > 0) {
    throw new Error(`Failed clips: ${failures.map((f) => `#${f.clip} (${f.error})`).join('; ')}`)
  }
}

type NativeSyncLocale = 'en' | 'es' | 'zh'
const NATIVE_SYNC_LOCALES: readonly NativeSyncLocale[] = ['en', 'es', 'zh'] as const

const CLIP3_SYNC_DIALOGUE: Record<NativeSyncLocale, { langLabel: string; line: string }> = {
  en: {
    langLabel: 'English',
    line: 'Mercy General has forty-two minutes of backup power left. We reach the 1908 converter hall and bypass Vane by hand.',
  },
  es: {
    langLabel: 'Spanish',
    line: 'Mercy General solo tiene cuarenta y dos minutos de energía. Llegaremos a la sala de mil novecientos ocho y anularemos a Vane a mano.',
  },
  zh: {
    langLabel: 'Mandarin Chinese',
    line: '仁慈总医院只剩四十二分钟备用电源。我们冲进一九零八年变流大厅，亲手绕过维恩的封锁。',
  },
}

function buildClip3SyncSpec(locale: NativeSyncLocale): ClipSpec {
  const { langLabel, line } = CLIP3_SYNC_DIALOGUE[locale]
  return {
    clipNumber: 3,
    slug: `03-crew-defiance-${locale}`,
    title: `Nadia Assembles the Crew (In-Scene Sync Dialogue · ${langLabel})`,
    prompt: `${STYLE_LOCK} Single continuous urgent medium three-shot inside the warm amber-lit industrial substation relay mezzanine, slow steady Steadicam push-in. A single flat white architectural substation blueprint is ALREADY lying flat on the bare steel workbench from 0.0s—completely clean bare steel table surface with NO loose wrenches, NO hand tools, and NO objects appearing or disappearing. Center frame: Nadia Koury (Lebanese-American woman, dark curls tied back, navy FR utility jacket, clear dielectric safety glasses) leans forward with fierce urgency, resting both palms flat on the paper blueprint as she looks intently between Marcus Alvarez (left, 50s Mexican-American man, graying mustache, orange coveralls, thick spectacles, holding a small brass key) and Mateo Silva (right, 20s Mexican-American man, yellow Carhartt storm parka, white hardhat with headlamp, listening intently and nodding firmly). Nadia speaks directly on-camera with natural, crisp, photorealistic lip-sync in ${langLabel}: "${line}" AUDIO DIRECTION: Crisp, urgent, realistic in-scene spoken ${langLabel} dialogue by Nadia Koury matching her exact lip movement, over very subtle quiet industrial substation hum. Strictly NO background music, NO narration, NO other speakers, NO subtitles, NO on-screen text.`,
    negativePrompt:
      'letterbox bars, black bars, wrenches, pliers, hand tools, objects appearing out of nowhere, morphing objects, text overlay, subtitles, watermark, cartoon, background music, narrator',
    refs: [
      { url: REFS.NADIA, referenceType: 'asset', label: 'Nadia Koury (speaking protagonist)' },
      { url: REFS.MARCUS, referenceType: 'asset', label: 'Marcus Alvarez' },
      { url: REFS.MATEO, referenceType: 'asset', label: 'Mateo Silva' },
    ],
    sfxGain: 0.0,
  }
}

async function runSyncClipsStep(concurrency: number, force: boolean) {
  const clip4Spec = CLIP_SPECS.find((c) => c.clipNumber === 4)!
  const targets: ClipSpec[] = [
    clip4Spec,
    buildClip3SyncSpec('en'),
    buildClip3SyncSpec('es'),
    buildClip3SyncSpec('zh'),
  ]
  const queue = [...targets]
  const failures: Array<{ slug: string; error: string }> = []

  async function worker() {
    while (queue.length > 0) {
      const next = queue.shift()
      if (!next) break
      try {
        await generateSingleClip(next, force)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        console.error(`[SyncClip ${next.slug}] ERROR:`, msg)
        failures.push({ slug: next.slug, error: msg })
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, () => worker()))
  if (failures.length > 0) {
    throw new Error(`Failed sync clips: ${failures.map((f) => `${f.slug} (${f.error})`).join('; ')}`)
  }
}

// ============================================================================
// STEP 2: BESPOKE 100-SECOND LYRIA 3 PRO ORCHESTRAL HYBRID SCORE
// ============================================================================

async function runScoreStep(force: boolean) {
  const scoreMp3 = join(SCORE_DIR, 'lyria-100s.mp3')
  if (!force && existsSync(scoreMp3) && statSync(scoreMp3).size > 200_000) {
    console.log(`[Score] Cached (${probeDurationSec(scoreMp3).toFixed(1)}s): ${scoreMp3}`)
    return
  }

  const projectId = process.env.VERTEX_PROJECT_ID
  if (!projectId) throw new Error('VERTEX_PROJECT_ID not set')

  console.log(`\n[Score] Generating 100-second bespoke trailer score with ${LYRIA_3_PRO_MODEL}...`)
  const token = await getVertexAIAuthToken()
  const prompt = buildLyria3Prompt(LYRIA_SCORE_BODY, 102)
  const result = await callLyria3({
    prompt,
    model: LYRIA_3_PRO_MODEL,
    projectId,
    accessToken: token,
    timeoutMs: 240_000,
  })

  if (!result.ok) {
    throw new Error(`Lyria 3 Pro failed (status ${result.status}): ${result.body.slice(0, 400)}`)
  }

  const buf = Buffer.from(result.base64Data, 'base64')
  const rawExt = result.mimeType.includes('wav') ? 'wav' : 'mp3'
  const rawPath = join(SCORE_DIR, `lyria-raw.${rawExt}`)
  writeFileSync(rawPath, buf)
  const dur = probeDurationSec(rawPath)
  console.log(`[Score] Lyria returned ${dur.toFixed(2)}s (${(buf.length / 1e6).toFixed(2)} MB, ${result.mimeType})`)

  // Standardize to clean 48kHz stereo MP3 spanning exact 100s (loop-crossfade tail if slightly shorter)
  if (dur >= TOTAL_DURATION_SEC - 1) {
    runFfmpeg(
      ['-y', '-i', rawPath, '-t', String(TOTAL_DURATION_SEC), '-ar', '48000', '-ac', '2', '-b:a', '256k', scoreMp3],
      'score-trim'
    )
  } else {
    runFfmpeg(
      [
        '-y',
        '-stream_loop',
        '-1',
        '-i',
        rawPath,
        '-t',
        String(TOTAL_DURATION_SEC),
        '-ar',
        '48000',
        '-ac',
        '2',
        '-b:a',
        '256k',
        scoreMp3,
      ],
      'score-pad'
    )
  }
  console.log(`[Score] Mastered 100s score -> ${scoreMp3}`)
}

// ============================================================================
// STEP 3: SYNTHESIZE 7-LOCALE CHARACTER-LOCKED VO & DIALOGUE (70 CUES)
// ============================================================================

async function synthesizeCueAudio(
  locale: TrailerLocaleId,
  cue: TrailerCue,
  force: boolean
): Promise<string> {
  const dir = join(VO_DIR, locale)
  mkdirSync(dir, { recursive: true })
  const outPath = join(dir, `cue-${String(cue.clipNumber).padStart(2, '0')}.mp3`)
  if (!force && existsSync(outPath) && statSync(outPath).size > 4_000) {
    return outPath
  }

  const text = cue.textByLocale[locale]
  let buf: Buffer | null = null

  // Try ElevenLabs Multilingual first for dramatic theatrical delivery
  if (process.env.ELEVENLABS_API_KEY) {
    try {
      buf = await synthesizeElevenLabsMp3({
        text,
        voiceId: ELEVENLABS_VOICES[cue.speaker],
        modelId: 'eleven_multilingual_v2',
        stability: cue.speaker === 'NARRATOR' ? 0.55 : 0.42,
        similarityBoost: 0.78,
        style: cue.speaker === 'NARRATOR' ? 0.35 : 0.55,
        useSpeakerBoost: true,
        timeoutMs: 45_000,
      })
    } catch (err) {
      console.warn(
        `[VO ${locale} #${cue.clipNumber}] ElevenLabs failed (${err instanceof Error ? err.message.slice(0, 100) : err}), falling back to Gemini Flash TTS...`
      )
    }
  }

  // Fallback: Gemini Flash TTS (Vertex AI — supports all 7 languages cleanly!)
  if (!buf) {
    const styleNote =
      cue.speaker === 'NARRATOR'
        ? 'Speak like a resonant Hollywood movie trailer narrator—measured, tense, cinematic authority.'
        : cue.speaker === 'VANE'
          ? 'Speak with ice-cold corporate menace, surgical calm, understated power.'
          : cue.speaker === 'NADIA'
            ? 'Speak with urgent, commanding conviction and high-stakes determination.'
            : cue.speaker === 'MATEO'
              ? 'Speak urgently and breathlessly over intense car chase adrenaline.'
              : 'Speak as a warm, seasoned veteran electrical lineman with steady gravelly gravitas.'
    buf = await synthesizeGeminiFlashMp3({
      text,
      voiceName: GEMINI_FALLBACK_VOICES[cue.speaker],
      languageCode: locale,
      prompt: styleNote,
    })
  }

  writeFileSync(outPath, buf)
  return outPath
}

async function runVoStep(force: boolean) {
  console.log('\n[VO] Synthesizing 70 character-locked cues across 7 locales (en, es, pt, hi, zh, ar, th)...')
  for (const locale of ALL_LOCALES) {
    let generated = 0
    for (const cue of TRAILER_CUES) {
      await synthesizeCueAudio(locale, cue, force)
      generated++
    }
    console.log(`[VO] Locale "${locale}": ${generated}/10 cues ready.`)
  }
}

// ============================================================================
// STEP 4: RENDER CRISP CINEMA END-TITLE OVERLAY PNG (TRANSPARENT ALPHA)
// ============================================================================

function renderEndTitleOverlayPng(outPath: string) {
  const fonts: readonly [string, string][] = [
    ['/System/Library/Fonts/Supplemental/Georgia Bold.ttf', 'SFGeorgiaBold'],
    ['/System/Library/Fonts/Supplemental/Georgia.ttf', 'SFGeorgia'],
    ['/System/Library/Fonts/Avenir Next.ttc', 'SFAvenir'],
  ]
  for (const [p, alias] of fonts) {
    if (existsSync(p)) {
      try {
        GlobalFonts.registerFromPath(p, alias)
      } catch {
        /* ignore duplicate */
      }
    }
  }

  const W = 1920
  const H = 1080
  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, W, H)

  // Subtle radial dark vignette behind upper-center typography for razor-sharp contrast over lit skyline
  const grad = ctx.createRadialGradient(W / 2, H * 0.44, 60, W / 2, H * 0.44, 760)
  grad.addColorStop(0, 'rgba(5, 10, 20, 0.72)')
  grad.addColorStop(0.55, 'rgba(5, 10, 20, 0.36)')
  grad.addColorStop(1, 'rgba(5, 10, 20, 0.0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  // Eyebrow
  ctx.font = '600 24px SFAvenir, sans-serif'
  ctx.fillStyle = 'rgba(125, 211, 252, 0.92)'
  ctx.letterSpacing = '8px'
  ctx.fillText('A SCENEFLOW ORIGINAL SERIES', W / 2, H * 0.34)

  // Main Title
  ctx.save()
  ctx.shadowColor = 'rgba(56, 189, 248, 0.55)'
  ctx.shadowBlur = 28
  ctx.font = '700 84px SFGeorgiaBold, serif'
  ctx.fillStyle = '#F8FAFC'
  ctx.letterSpacing = '6px'
  ctx.fillText('THE WHITE CITY CURRENT', W / 2, H * 0.435)
  ctx.restore()

  // Thin luminous cyan-amber divider line
  const lineGrad = ctx.createLinearGradient(W * 0.34, 0, W * 0.66, 0)
  lineGrad.addColorStop(0, 'rgba(56, 189, 248, 0)')
  lineGrad.addColorStop(0.5, 'rgba(251, 191, 36, 0.9)')
  lineGrad.addColorStop(1, 'rgba(56, 189, 248, 0)')
  ctx.fillStyle = lineGrad
  ctx.fillRect(W * 0.34, H * 0.495, W * 0.32, 2)

  // Subtitle
  ctx.font = '600 30px SFAvenir, sans-serif'
  ctx.fillStyle = 'rgba(253, 224, 71, 0.94)'
  ctx.letterSpacing = '10px'
  ctx.fillText('PHASE BALANCE', W / 2, H * 0.545)

  // Studio tag
  ctx.font = '500 22px SFAvenir, sans-serif'
  ctx.fillStyle = 'rgba(226, 232, 240, 0.88)'
  ctx.letterSpacing = '4px'
  ctx.fillText('DIRECTED & PRODUCED WITH SCENEFLOW STUDIO', W / 2, H * 0.615)

  writeFileSync(outPath, canvas.toBuffer('image/png'))
}

// ============================================================================
// STEP 5: ASSEMBLE 100s MASTER VIDEO + 7 LOCALIZED DUBS (.MP4 & .WEBM)
// ============================================================================

function normalizeClipFile(rawPath: string, normPath: string, clipNumber: number, sfxGain: number) {
  if (!existsSync(rawPath)) {
    throw new Error(`Missing clip ${clipNumber}: ${rawPath}`)
  }
  const dur = probeDurationSec(rawPath)
  const audioPresent = hasAudioStream(rawPath)

  const padSec = dur < CLIP_DURATION_SEC ? Math.max(0, CLIP_DURATION_SEC - dur + 0.2) : 0
  const vfParts = [
    clipNumber === 1
      ? 'scale=2190:1232:force_original_aspect_ratio=increase'
      : 'scale=2000:1126:force_original_aspect_ratio=increase',
    'crop=1920:1080',
    'fps=24',
    'format=yuv420p',
  ]
  if (padSec > 0.05) {
    vfParts.push(`tpad=stop_mode=clone:stop_duration=${padSec.toFixed(2)}`)
  }
  if (clipNumber === 1) {
    vfParts.push('fade=t=in:st=0:d=0.6')
  }
  if (clipNumber === 10) {
    vfParts.push('fade=t=out:st=8.9:d=1.1')
  }

  const args = ['-y', '-i', rawPath]
  const useSilence = !audioPresent || sfxGain <= 0
  if (useSilence) {
    args.push('-f', 'lavfi', '-t', String(CLIP_DURATION_SEC), '-i', 'anullsrc=r=48000:cl=stereo')
  }

  const af = useSilence
    ? 'anull'
    : `highpass=f=45,volume=${sfxGain.toFixed(2)},apad=whole_dur=${CLIP_DURATION_SEC},atrim=0:${CLIP_DURATION_SEC},afade=t=in:st=0:d=0.12,afade=t=out:st=9.82:d=0.18`

  args.push(
    '-t',
    String(CLIP_DURATION_SEC),
    '-vf',
    vfParts.join(','),
    '-map',
    '0:v:0',
    '-map',
    useSilence ? '1:a:0' : '0:a:0',
    '-af',
    af,
    '-c:v',
    'libx264',
    '-preset',
    'fast',
    '-crf',
    '16',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'pcm_s16le',
    '-ar',
    '48000',
    '-ac',
    '2',
    normPath
  )

  console.log(`[Normalize] Clip ${clipNumber}/10 (${dur.toFixed(2)}s -> 10.00s, sfxGain=${sfxGain}) -> ${normPath.split('/').pop()}`)
  runFfmpeg(args, `norm-${clipNumber}`)
}

function encodeWebH264(inputPath: string, outPath: string, label: string, extraFilter?: { png: string; startSec: number; endSec: number }) {
  if (extraFilter) {
    runFfmpeg(
      [
        '-y',
        '-i',
        inputPath,
        '-loop',
        '1',
        '-t',
        '70',
        '-i',
        extraFilter.png,
        '-filter_complex',
        `[1:v]format=rgba,fade=t=in:st=${extraFilter.startSec}:d=0.8:alpha=1,fade=t=out:st=${extraFilter.endSec}:d=1.0:alpha=1[ov];[0:v][ov]overlay=0:0:shortest=1[vout]`,
        '-map',
        '[vout]',
        '-an',
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '23',
        '-maxrate',
        '2.8M',
        '-bufsize',
        '5.6M',
        '-pix_fmt',
        'yuv420p',
        '-g',
        '48',
        '-movflags',
        '+faststart',
        outPath,
      ],
      label
    )
    return
  }
  runFfmpeg(
    [
      '-y',
      '-i',
      inputPath,
      '-an',
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '23',
      '-maxrate',
      '2.8M',
      '-bufsize',
      '5.6M',
      '-pix_fmt',
      'yuv420p',
      '-g',
      '48',
      '-movflags',
      '+faststart',
      outPath,
    ],
    label
  )
}

function encodeWebVp9(inputPath: string, outPath: string, label: string) {
  runFfmpeg(
    [
      '-y',
      '-i',
      inputPath,
      '-an',
      '-c:v',
      'libvpx-vp9',
      '-b:v',
      '2.1M',
      '-maxrate',
      '2.8M',
      '-bufsize',
      '5.6M',
      '-crf',
      '33',
      '-row-mt',
      '1',
      '-cpu-used',
      '5',
      '-deadline',
      'good',
      '-pix_fmt',
      'yuv420p',
      outPath,
    ],
    label
  )
}

function buildSegmentedMastersAndMeBed(): {
  silentMp4BySyncLocale: Record<NativeSyncLocale, string>
  silentWebmBySyncLocale: Record<NativeSyncLocale, string>
  clip3NativeWavByLocale: Record<NativeSyncLocale, string>
  meBedWav: string
} {
  // 1. Normalize shared clips (1, 2, 4..10)
  const sharedNorms: Record<number, string> = {}
  for (const spec of CLIP_SPECS) {
    if (spec.clipNumber === 3) continue
    const rawPath = join(CLIPS_DIR, `${spec.slug}.mp4`)
    const normPath = join(NORM_DIR, `${spec.slug}.mp4`)
    normalizeClipFile(rawPath, normPath, spec.clipNumber, spec.sfxGain)
    sharedNorms[spec.clipNumber] = normPath
  }

  // 2. Normalize all 3 native lip-synced Clip 03 variants (en, es, zh) + extract their clean native dialogue WAVs
  const clip3NormByLocale = {} as Record<NativeSyncLocale, string>
  const clip3NativeWavByLocale = {} as Record<NativeSyncLocale, string>
  for (const syncLoc of NATIVE_SYNC_LOCALES) {
    const rawPath = join(CLIPS_DIR, `03-crew-defiance-${syncLoc}.mp4`)
    const normPath = join(NORM_DIR, `03-crew-defiance-${syncLoc}.mp4`)
    normalizeClipFile(rawPath, normPath, 3, 0.0)
    clip3NormByLocale[syncLoc] = normPath

    const wavOut = join(MIX_DIR, `clip3-native-dialogue-${syncLoc}.wav`)
    runFfmpeg(
      [
        '-y',
        '-i',
        rawPath,
        '-t',
        String(CLIP_DURATION_SEC),
        '-vn',
        '-af',
        'aresample=48000,aformat=channel_layouts=stereo,highpass=f=80,acompressor=threshold=-18dB:ratio=2.8:attack=10:release=140,apad=whole_dur=10,atrim=0:10,afade=t=in:st=0:d=0.12,afade=t=out:st=9.82:d=0.18',
        '-c:a',
        'pcm_s16le',
        '-ar',
        '48000',
        '-ac',
        '2',
        wavOut,
      ],
      `extract-clip3-dialogue-${syncLoc}`
    )
    clip3NativeWavByLocale[syncLoc] = wavOut
  }

  // 3. Build universal 100s SFX bus (Clip 03 silent in M&E bed so zero voice bleed!)
  const fullOrderForSfx = [
    sharedNorms[1],
    sharedNorms[2],
    clip3NormByLocale.en,
    sharedNorms[4],
    sharedNorms[5],
    sharedNorms[6],
    sharedNorms[7],
    sharedNorms[8],
    sharedNorms[9],
    sharedNorms[10],
  ]
  const sfxConcatTxt = join(NORM_DIR, 'concat-sfx.txt')
  writeFileSync(sfxConcatTxt, fullOrderForSfx.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n') + '\n')
  const sfxWav = join(MIX_DIR, 'sfx-bus-100s.wav')
  runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', sfxConcatTxt, '-vn', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', sfxWav], 'extract-sfx')

  const scoreMp3 = join(SCORE_DIR, 'lyria-100s.mp3')
  if (!existsSync(scoreMp3)) {
    throw new Error(`Missing Lyria score: ${scoreMp3}. Run --step score first.`)
  }
  const meBedWav = join(MIX_DIR, 'me-bed-100s.wav')
  console.log('\n[Assemble] Mixing universal 100s M&E bed (clip-native SFX + Lyria 3 Pro score, Clip 03 speech-clean)...')
  runFfmpeg(
    [
      '-y',
      '-i',
      sfxWav,
      '-i',
      scoreMp3,
      '-filter_complex',
      `[0:a]acompressor=threshold=-16dB:ratio=3:attack=15:release=180,volume=0.85[sfx];` +
        `[1:a]volume=0.52,afade=t=in:st=0:d=0.6,afade=t=out:st=97.6:d=2.4[mus];` +
        `[sfx][mus]amix=inputs=2:duration=first:dropout_transition=2:normalize=0,alimiter=limit=0.92[me]`,
      '-map',
      '[me]',
      '-t',
      String(TOTAL_DURATION_SEC),
      '-c:a',
      'pcm_s16le',
      '-ar',
      '48000',
      '-ac',
      '2',
      meBedWav,
    ],
    'me-bed-mix'
  )

  // 4. Encode shared pre (0-20s) and post (30-100s with end-title card at 65.4-69.9s) ONCE in H.264 & VP9
  const preList = join(NORM_DIR, 'pre.txt')
  writeFileSync(preList, [sharedNorms[1], sharedNorms[2]].map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n') + '\n')
  const preRaw = join(MIX_DIR, 'seg-pre-raw.mkv')
  runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', preList, '-c', 'copy', preRaw], 'concat-pre')

  const postList = join(NORM_DIR, 'post.txt')
  writeFileSync(
    postList,
    [sharedNorms[4], sharedNorms[5], sharedNorms[6], sharedNorms[7], sharedNorms[8], sharedNorms[9], sharedNorms[10]]
      .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
      .join('\n') + '\n'
  )
  const postRaw = join(MIX_DIR, 'seg-post-raw.mkv')
  runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', postList, '-c', 'copy', postRaw], 'concat-post')

  const titlePng = join(MIX_DIR, 'end-title-overlay.png')
  renderEndTitleOverlayPng(titlePng)

  const preH264 = join(MIX_DIR, 'seg-pre-h264.mp4')
  const postH264 = join(MIX_DIR, 'seg-post-h264.mp4')
  const preVp9 = join(MIX_DIR, 'seg-pre-vp9.webm')
  const postVp9 = join(MIX_DIR, 'seg-post-vp9.webm')

  console.log('[Encode] Encoding shared pre (0–20s) and post (30–100s + end title) in H.264 and VP9 once...')
  encodeWebH264(preRaw, preH264, 'pre-h264')
  encodeWebH264(postRaw, postH264, 'post-h264', { png: titlePng, startSec: 65.4, endSec: 68.9 })
  encodeWebVp9(preH264, preVp9, 'pre-vp9')
  encodeWebVp9(postH264, postVp9, 'post-vp9')

  // 5. Encode each 10s Clip 03 lip-sync variant (en, es, zh) and splice instant -c copy masters!
  const silentMp4BySyncLocale = {} as Record<NativeSyncLocale, string>
  const silentWebmBySyncLocale = {} as Record<NativeSyncLocale, string>

  for (const syncLoc of NATIVE_SYNC_LOCALES) {
    const c3H264 = join(MIX_DIR, `seg-clip3-${syncLoc}-h264.mp4`)
    const c3Vp9 = join(MIX_DIR, `seg-clip3-${syncLoc}-vp9.webm`)
    console.log(`[Encode] Encoding 10s in-scene lip-sync Clip 03 (${syncLoc}) in H.264 + VP9...`)
    encodeWebH264(clip3NormByLocale[syncLoc], c3H264, `c3-h264-${syncLoc}`)
    encodeWebVp9(c3H264, c3Vp9, `c3-vp9-${syncLoc}`)

    const mp4List = join(MIX_DIR, `master-h264-${syncLoc}.txt`)
    writeFileSync(mp4List, [preH264, c3H264, postH264].map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n') + '\n')
    const masterMp4 = join(MIX_DIR, `master-video-100s-${syncLoc}.mp4`)
    runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', mp4List, '-c', 'copy', '-movflags', '+faststart', masterMp4], `splice-h264-${syncLoc}`)

    const webmList = join(MIX_DIR, `master-vp9-${syncLoc}.txt`)
    writeFileSync(webmList, [preVp9, c3Vp9, postVp9].map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n') + '\n')
    const masterWebm = join(MIX_DIR, `master-video-100s-${syncLoc}.webm`)
    runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', webmList, '-c', 'copy', masterWebm], `splice-vp9-${syncLoc}`)

    silentMp4BySyncLocale[syncLoc] = masterMp4
    silentWebmBySyncLocale[syncLoc] = masterWebm
  }

  return { silentMp4BySyncLocale, silentWebmBySyncLocale, clip3NativeWavByLocale, meBedWav }
}

function mixLocaleAudio(
  locale: TrailerLocaleId,
  meBedWav: string,
  clip3NativeWavByLocale: Record<NativeSyncLocale, string>
): string {
  const outWav = join(MIX_DIR, `master-audio-${locale}.wav`)
  const inputs: string[] = ['-y', '-i', meBedWav]
  const filterParts: string[] = []
  const cueLabels: string[] = []
  const isNativeSync = (NATIVE_SYNC_LOCALES as readonly string[]).includes(locale)

  for (let i = 0; i < TRAILER_CUES.length; i++) {
    const cue = TRAILER_CUES[i]
    const inputIdx = i + 1
    const lbl = `v${i}`

    if (cue.clipNumber === 3 && isNativeSync) {
      // Use real lip-synced in-scene dialogue directly from Omni Clip 03 (starts at exact 20.00s!)
      const nativeWav = clip3NativeWavByLocale[locale as NativeSyncLocale]
      inputs.push('-i', nativeWav)
      filterParts.push(
        `[${inputIdx}:a]aresample=48000,aformat=channel_layouts=stereo,volume=1.45,adelay=20000|20000[${lbl}]`
      )
      cueLabels.push(`[${lbl}]`)
      continue
    }

    const cuePath = join(VO_DIR, locale, `cue-${String(cue.clipNumber).padStart(2, '0')}.mp3`)
    if (!existsSync(cuePath)) {
      throw new Error(`Missing VO cue: ${cuePath}. Run --step vo first.`)
    }
    const dur = probeDurationSec(cuePath)
    inputs.push('-i', cuePath)

    let tempoFilter = ''
    if (dur > cue.maxDurSec) {
      const ratio = Math.min(1.22, Math.max(1.0, dur / cue.maxDurSec))
      tempoFilter = `atempo=${ratio.toFixed(3)},`
    }

    const delayMs = Math.round(cue.startSec * 1000)
    const gain = cue.speaker === 'NARRATOR' ? '1.35' : '1.42'
    filterParts.push(
      `[${inputIdx}:a]aresample=48000,aformat=channel_layouts=stereo,${tempoFilter}highpass=f=75,volume=${gain},adelay=${delayMs}|${delayMs}[${lbl}]`
    )
    cueLabels.push(`[${lbl}]`)
  }

  filterParts.push(
    `${cueLabels.join('')}amix=inputs=${TRAILER_CUES.length}:duration=longest:dropout_transition=0:normalize=0,apad=whole_dur=${TOTAL_DURATION_SEC},atrim=0:${TOTAL_DURATION_SEC},asplit=2[vo_mix][vo_sc]`
  )
  filterParts.push(
    `[0:a][vo_sc]sidechaincompress=threshold=0.022:ratio=4.5:attack=25:release=360:makeup=1[me_ducked]`
  )
  filterParts.push(
    `[me_ducked][vo_mix]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[aout]`
  )

  console.log(
    `[Mix] Mixing 100s broadcast audio for locale "${locale}" (${isNativeSync ? 'NATIVE LIP-SYNC Clip 03 + studio VO' : 'full studio dub'}, -14 LUFS)...`
  )
  runFfmpeg(
    [
      ...inputs,
      '-filter_complex',
      filterParts.join(';'),
      '-map',
      '[aout]',
      '-t',
      String(TOTAL_DURATION_SEC),
      '-c:a',
      'pcm_s16le',
      '-ar',
      '48000',
      '-ac',
      '2',
      outWav,
    ],
    `mix-audio-${locale}`
  )
  return outWav
}

function runAssembleStep() {
  const { silentMp4BySyncLocale, silentWebmBySyncLocale, clip3NativeWavByLocale, meBedWav } =
    buildSegmentedMastersAndMeBed()

  for (const locale of ALL_LOCALES) {
    const audioWav = mixLocaleAudio(locale, meBedWav, clip3NativeWavByLocale)
    const videoKey: NativeSyncLocale =
      locale === 'es' ? 'es' : locale === 'zh' ? 'zh' : 'en'
    const silentMasterMp4 = silentMp4BySyncLocale[videoKey]
    const silentMasterWebm = silentWebmBySyncLocale[videoKey]

    const suffix = locale === 'en' ? '' : `-${locale}`
    const mp4Dest = join(OUT_DIR, `cinematic-drama-trailer${suffix}.mp4`)
    const webmDest = join(OUT_DIR, `cinematic-drama-trailer${suffix}.webm`)

    runFfmpeg(
      [
        '-y',
        '-i',
        silentMasterMp4,
        '-i',
        audioWav,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-movflags',
        '+faststart',
        '-shortest',
        mp4Dest,
      ],
      `mux-mp4-${locale}`
    )

    runFfmpeg(
      [
        '-y',
        '-i',
        silentMasterWebm,
        '-i',
        audioWav,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'copy',
        '-c:a',
        'libopus',
        '-b:a',
        '128k',
        '-shortest',
        webmDest,
      ],
      `mux-webm-${locale}`
    )

    console.log(
      `[Publish] ${locale} (video=${videoKey}): MP4 ${(statSync(mp4Dest).size / 1e6).toFixed(1)} MB | WebM ${(statSync(webmDest).size / 1e6).toFixed(1)} MB | dur=${probeDurationSec(mp4Dest).toFixed(2)}s`
    )
  }

  runFfmpeg(
    ['-y', '-ss', '97.2', '-i', join(OUT_DIR, 'cinematic-drama-trailer.mp4'), '-frames:v', '1', '-q:v', '2', join(QA_DIR, 'final-endcard.jpg')],
    'qa-endcard'
  )
  console.log('\nALL 14 CINEMATIC TRAILER MASTER FILES COMPLETE (100.0s, 10 clips, EN/ES/ZH native lip-sync Clip 03 + 4 dubbed locales)!')
}

// ============================================================================
// MAIN CLI
// ============================================================================

async function main() {
  ensureDirs()
  const argv = process.argv.slice(2)
  const get = (flag: string) => {
    const idx = argv.indexOf(flag)
    return idx >= 0 ? argv[idx + 1] : undefined
  }
  const step = (get('--step') || 'all').toLowerCase()
  const onlyClips = get('--clips')
    ? get('--clips')!
        .split(',')
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isFinite(n) && n > 0)
    : get('--clip')
      ? [Number(get('--clip'))]
      : null
  const concurrency = Math.max(1, Number(get('--concurrency') || '3'))
  const force = argv.includes('--force')

  if (step === 'clips' || step === 'all') {
    await runClipsStep(onlyClips, concurrency, force)
  }
  if (step === 'sync-clips' || step === 'all') {
    await runSyncClipsStep(concurrency, force)
  }
  if (step === 'score' || step === 'all') {
    await runScoreStep(force)
  }
  if (step === 'vo' || step === 'all') {
    await runVoStep(force)
  }
  if (step === 'assemble' || step === 'all') {
    runAssembleStep()
  }
}

main().catch((err) => {
  console.error('\n[FATAL]', err)
  process.exit(1)
})
