/**
 * Scene-Emotion & Dramatic Arc Direction for Blueprint Narration & Background Music
 *
 * Pure, client-safe module (no Node / Vertex imports) shared between:
 * - Blueprint Storyboard Player (Studio preview + Share playback)
 * - Blueprint Share Review inline chapter player
 * - `/api/tts/blueprint` server synthesis route
 * - `generateShareSectionAudio` server pre-generation & Studio cache hydration
 *
 * Analyzes each chapter/beat (or Blueprint text block) for its emotional intent
 * and story-arc placement so:
 * 1. The narrator voice is animated, dramatic, and inflected to match the scene.
 * 2. The background score dynamically swells for climax and action scenes and
 *    pulls back with warmth for intimate beats.
 */

export type BlueprintSceneEmotion =
  | 'climax'
  | 'action'
  | 'suspense'
  | 'revelation'
  | 'heartbreak'
  | 'triumph'
  | 'intimate'
  | 'wonder'

export interface ChapterMusicDynamics {
  emotion: BlueprintSceneEmotion
  /** Dramatic intensity from 0.0 (whisper quiet) to 1.0 (peak climax). */
  intensity: number
  /** Volume multiplier relative to the mood profile's base mp3Volume / synthGain. */
  volumeMultiplier: number
  /** Additional crescendo multiplier added as the chapter builds toward its peak. */
  crescendoBoost: number
  /** Low-pass filter multiplier for Web Audio synth brightness. */
  filterMultiplier: number
  /** Filter LFO rate multiplier for expressive orchestral movement. */
  lfoMultiplier: number
  /** Rhythmic bass/ostinato pulse intensity (0 = off, 1 = full urgent drive). */
  pulseIntensity: number
  /** Tempo in BPM for the rhythmic tension/action pulse. */
  pulseBpm: number
  /** Upper string/brass harmonic shimmer lift (0 = off, 1 = soaring climax). */
  shimmerIntensity: number
  /** Harmonic chord progression step speed in milliseconds. */
  chordStepMs: number
  /** Smooth transition ramp time in seconds when entering this scene. */
  rampSec: number
}

export interface BlueprintSceneEmotionalProfile {
  emotion: BlueprintSceneEmotion
  intensity: number
  /** Actor-facing Gemini-TTS scene performance direction (English steers all TTS locales). */
  sceneDirection: string
  /** Targeted short delivery cues for Gemini-TTS acting brief expansion. */
  deliveryCues: string[]
  /** Real-time music automation target for ChapterMusicPlayer. */
  musicDynamics: ChapterMusicDynamics
}

export interface BlueprintBeatEmotionInput {
  title?: string
  synopsis?: string
  intent?: string
  impact?: string
  eraOrAge?: string
  settingHint?: string
}

export interface BlueprintTreatmentContext {
  genre?: unknown
  tone?: unknown
  tone_description?: unknown
  title?: unknown
  logline?: unknown
  setting?: unknown
}

const EMOTION_LEXICONS: Record<BlueprintSceneEmotion, RegExp[]> = {
  climax: [
    /\b(climax|showdown|final\s+(?:stand|battle|confrontation|showdown|reckoning|choice|moment|act|push|hour)|point\s+of\s+no\s+return|all[- ]or[- ]nothing|doomsday|catastroph\w*|meltdown|detonat\w*|apocalyp\w*|collaps\w*|explod\w*|explosion|ultimate\s+(?:test|sacrifice|price|confrontation|reckoning)|everything\s+(?:shatters|collides|burns|hangs|on\s+the\s+line)|last\s+(?:chance|stand|breath|resort)|breaking\s+point|crescendo|eruption|annihilat\w*|cataclysm\w*|overthrow|decisive\s+clash|reckoning)\b/gi,
    /\b(shatter\w*|obliterat\w*|inferno|critical\s+mass|zero\s+hour|brink\s+of|total\s+blackout|grid\s+failure|cascade\s+failure|life\s+or\s+death|fate\s+of\s+the)\b/gi,
  ],
  action: [
    /\b(action|chase|chasing|pursuit|pursue|escape|escaping|flee|fleeing|fight|fighting|battle|combat|ambush|assault|sprint\w*|race\s+against|crash\w*|collision|breach\w*|storm\w*|firefight|gunfire|sword|strike|strikes|struck|intercept\w*|dodge\w*|surge|surging|overload\w*|rush\w*|raid|heist|breakout|escape\s+attempt|high[- ]speed|explosive|chaos|mayhem|frantic|relentless|scramble\w*|launch\w*|impact|ramming|blaze|blazing)\b/gi,
    /\b(arc\w*|lethal|sparks?|sirens?|alarm\w*|lockdown|counterattack|tactical|maneuver|evade|evading|accelerate\w*|desperate\s+run|charging|hurtling|plummet\w*)\b/gi,
  ],
  suspense: [
    /\b(suspense|tension|tense|countdown|t[- ]minus|ticking|infiltrat\w*|surveillance|stalk\w*|paranoi\w*|dread|ominous|sinister|lurk\w*|shadow\w*|trap|trapped|hidden\s+(?:threat|danger|load|agenda)|conspiracy|suspect\w*|warning|eerie|creeping|haunt\w*|secretly|covert|silent\s+alarm|blackout|sabotage|unseen|watching|whispered\s+warning|edge\s+of|unease|foreboding|danger|threaten\w*)\b/gi,
    /\b(corridor|vault|subterranean|midnight|darkness|encrypted|trace|anomaly|malfunction|protocol|cover[- ]up|wiretap|mole|double[- ]cross)\b/gi,
  ],
  revelation: [
    /\b(reveal\w*|revelation|twist|uncover\w*|discover\w*|truth|secret|unmask\w*|betray\w*|shocking|stunning|realize\w*|realization|exposed|exposing|identity|mastermind|awakens?|turning\s+point|plot\s+twist|confession|truth\s+comes\s+out|epiphany|unravel\w*|clue|breakthrough\s+discovery|hidden\s+past|double\s+agent)\b/gi,
    /\b(nothing\s+is\s+what|was\s+behind\s+it|all\s+along|real\s+architect|impossible\s+truth|bombshell)\b/gi,
  ],
  heartbreak: [
    /\b(heartbreak\w*|grief|grieving|loss|sacrifice\w*|farewell|goodbye|mourn\w*|death|dies|dying|dead|traged\w*|tragic|despair|devastat\w*|shattered\s+heart|tears?|weep\w*|funeral|aftermath|broken|alone|abandon\w*|betrayed|regret|sorrow|hollow|fallen|cost\s+of|price\s+paid|bleeding|collapse\s+into\s+grief)\b/gi,
    /\b(too\s+late|cannot\s+save|couldn't\s+save|slipping\s+away|last\s+words|empty\s+room|silence\s+falls)\b/gi,
  ],
  triumph: [
    /\b(triumph\w*|victory|victorious|prevail\w*|redeem\w*|redemption|reunit\w*|reunion|breakthrough|freedom|free\s+at\s+last|dawn|sunrise|soaring|hope\s+returns|heroic|saved|saves|rescue\w*|overcome\w*|celebrat\w*|restore\w*|reborn|rebirth|new\s+beginning|emerges\s+stronger|stands\s+tall|legacy|peace\s+at\s+last|light\s+returns)\b/gi,
    /\b(against\s+all\s+odds|power\s+restored|city\s+lights\s+up|horizon\s+brightens|applause|crowned|unbroken)\b/gi,
  ],
  intimate: [
    /\b(intimate|quiet|quietly|tender|gentle|gently|whisper\w*|memory|memories|childhood|confide\w*|embrace\w*|stillness|warmth|reflect\w*|reflection|letter|promise|family|home|hearth|lullaby|solitude|vulnerable|vulnerability|softly|heartfelt|bond\w*|forgiveness|reconcil\w*|touch|breath|morning\s+light|epilogue)\b/gi,
    /\b(just\s+the\s+two|in\s+silence|hand\s+in\s+hand|quiet\s+moment|looking\s+back|shared\s+smile)\b/gi,
  ],
  wonder: [
    /\b(wonder|awe|majestic|vast|ancient|horizon|journey\s+begins|opens\s+on|prologue|world\s+of|arrival|arrives|expedition|magic\w*|marvel\w*|enchant\w*|cosmos|galaxy|cathedral|vista|panorama|unfolds|introduction|establishes|blueprint|vision|genesis|awakening|curiosity)\b/gi,
    /\b(first\s+glimpse|stretches\s+across|towers\s+above|glittering|luminous|uncharted)\b/gi,
  ],
}

const MUSIC_DYNAMICS_PRESETS: Record<BlueprintSceneEmotion, ChapterMusicDynamics> = {
  climax: {
    emotion: 'climax',
    intensity: 0.96,
    volumeMultiplier: 2.0,
    crescendoBoost: 0.48,
    filterMultiplier: 2.65,
    lfoMultiplier: 3.0,
    pulseIntensity: 0.95,
    pulseBpm: 122,
    shimmerIntensity: 1.0,
    chordStepMs: 4200,
    rampSec: 0.65,
  },
  action: {
    emotion: 'action',
    intensity: 0.88,
    volumeMultiplier: 1.78,
    crescendoBoost: 0.42,
    filterMultiplier: 2.25,
    lfoMultiplier: 2.6,
    pulseIntensity: 0.85,
    pulseBpm: 112,
    shimmerIntensity: 0.68,
    chordStepMs: 4800,
    rampSec: 0.7,
  },
  triumph: {
    emotion: 'triumph',
    intensity: 0.8,
    volumeMultiplier: 1.62,
    crescendoBoost: 0.36,
    filterMultiplier: 2.1,
    lfoMultiplier: 1.8,
    pulseIntensity: 0.2,
    pulseBpm: 92,
    shimmerIntensity: 0.92,
    chordStepMs: 6200,
    rampSec: 0.95,
  },
  revelation: {
    emotion: 'revelation',
    intensity: 0.76,
    volumeMultiplier: 1.48,
    crescendoBoost: 0.36,
    filterMultiplier: 1.85,
    lfoMultiplier: 2.1,
    pulseIntensity: 0.42,
    pulseBpm: 88,
    shimmerIntensity: 0.62,
    chordStepMs: 5800,
    rampSec: 0.85,
  },
  suspense: {
    emotion: 'suspense',
    intensity: 0.68,
    volumeMultiplier: 1.3,
    crescendoBoost: 0.32,
    filterMultiplier: 1.42,
    lfoMultiplier: 1.9,
    pulseIntensity: 0.56,
    pulseBpm: 76,
    shimmerIntensity: 0.24,
    chordStepMs: 6800,
    rampSec: 1.0,
  },
  heartbreak: {
    emotion: 'heartbreak',
    intensity: 0.58,
    volumeMultiplier: 1.22,
    crescendoBoost: 0.24,
    filterMultiplier: 1.25,
    lfoMultiplier: 1.15,
    pulseIntensity: 0.0,
    pulseBpm: 62,
    shimmerIntensity: 0.45,
    chordStepMs: 8800,
    rampSec: 1.35,
  },
  wonder: {
    emotion: 'wonder',
    intensity: 0.48,
    volumeMultiplier: 1.06,
    crescendoBoost: 0.18,
    filterMultiplier: 1.32,
    lfoMultiplier: 1.2,
    pulseIntensity: 0.0,
    pulseBpm: 72,
    shimmerIntensity: 0.38,
    chordStepMs: 8500,
    rampSec: 1.2,
  },
  intimate: {
    emotion: 'intimate',
    intensity: 0.32,
    volumeMultiplier: 0.82,
    crescendoBoost: 0.1,
    filterMultiplier: 0.88,
    lfoMultiplier: 0.85,
    pulseIntensity: 0.0,
    pulseBpm: 60,
    shimmerIntensity: 0.08,
    chordStepMs: 10500,
    rampSec: 1.5,
  },
}

const EMOTION_VOICE_DIRECTIVES: Record<
  BlueprintSceneEmotion,
  { direction: string; cues: string[] }
> = {
  climax: {
    direction:
      'STORYTELLING EMPHASIS (HIGH STAKES) — Deliver with focused urgency and clear, decisive vocal emphasis on the turning point. Keep the voice composed, articulate, and engaging while elevating energy, tightening pace slightly into the pivotal moment, and landing the decisive phrase with weight and clarity.',
    cues: ['engaging', 'focused', 'emphatic'],
  },
  action: {
    direction:
      'STORYTELLING EMPHASIS (MOMENTUM) — Keep an energetic, forward-moving storytelling cadence. Emphasize active verbs and concrete physical details with crisp articulation and lively pitch movement so the momentum feels vivid and engaging without rushing or over-acting.',
    cues: ['engaging', 'energetic', 'crisp'],
  },
  suspense: {
    direction:
      'STORYTELLING EMPHASIS (TENSION) — Draw the listener in with focused, measured storytelling cadence. Slow slightly around key unanswered questions and subtle clues, using clean pauses and steady, poised inflection to build curiosity and tension naturally.',
    cues: ['engaging', 'measured', 'poised'],
  },
  revelation: {
    direction:
      'STORYTELLING EMPHASIS (TURNING POINT) — Build clear narrative curiosity, take a clean conversational pause right before the reveal, and place crisp vocal emphasis on the unexpected truth so the turning point lands unmistakably.',
    cues: ['engaging', 'expressive', 'emphatic'],
  },
  heartbreak: {
    direction:
      'STORYTELLING EMPHASIS (EMOTIONAL WEIGHT) — Speak with genuine empathy, warmth, and unhurried pacing. Let key emotional phrases carry gentle emphasis and natural breathing room so the human cost resonates authentically.',
    cues: ['warm', 'heartfelt', 'measured'],
  },
  triumph: {
    direction:
      'STORYTELLING EMPHASIS (RESOLUTION & LIFT) — Bring bright, uplifting energy and warm conviction to the delivery. Emphasize the breakthrough with an encouraging upward inflection and a confident, satisfying close.',
    cues: ['engaging', 'uplifting', 'warm'],
  },
  intimate: {
    direction:
      'STORYTELLING EMPHASIS (REFLECTIVE) — Use a warm, conversational, close storytelling tone. Give personal details and quiet reflections gentle vocal emphasis and unhurried rhythm so the moment feels authentic and personal.',
    cues: ['warm', 'conversational', 'heartfelt'],
  },
  wonder: {
    direction:
      'STORYTELLING EMPHASIS (OPENING & DISCOVERY) — Welcome the listener into the story with bright curiosity and an inviting, polished storyteller presence. Highlight evocative setting and premise details with expressive emphasis and natural flow.',
    cues: ['engaging', 'curious', 'expressive'],
  },
}

function cleanStr(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function countPatternMatches(text: string, patterns: RegExp[]): number {
  let hits = 0
  for (const pattern of patterns) {
    pattern.lastIndex = 0
    const matches = text.match(pattern)
    if (matches) hits += matches.length
  }
  return hits
}

function sanitizeVocalTone(value: string): string {
  return value
    .replace(/\b(?:wide[- ]?screen\s+)?(?:cinematic|theatrical|filmic)\b/gi, '')
    .replace(/\s*[,·/|]+\s*[,·/|]+/g, ', ')
    .replace(/^[\s,·/|]+|[\s,·/|]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function buildGenreToneCue(treatment?: BlueprintTreatmentContext | null): string {
  if (!treatment) return ''
  const genre = cleanStr(treatment.genre)
  const tone = sanitizeVocalTone(cleanStr(treatment.tone || treatment.tone_description))
  if (!genre && !tone) return ''
  const parts = [genre ? `Genre: ${genre}` : '', tone ? `Tone: ${tone}` : ''].filter(Boolean)
  return `Reflect the story tone (${parts.join(' · ')}) subtly through natural storytelling inflection.`
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function resolveEmotionFromScores(
  scores: Record<BlueprintSceneEmotion, number>,
  fallback: BlueprintSceneEmotion
): { emotion: BlueprintSceneEmotion; topScore: number } {
  const priorityOrder: BlueprintSceneEmotion[] = [
    'climax',
    'action',
    'revelation',
    'suspense',
    'heartbreak',
    'triumph',
    'intimate',
    'wonder',
  ]
  let best: BlueprintSceneEmotion = fallback
  let bestScore = 0
  for (const emotion of priorityOrder) {
    const score = scores[emotion]
    if (score > bestScore) {
      bestScore = score
      best = emotion
    }
  }
  return { emotion: bestScore > 0 ? best : fallback, topScore: bestScore }
}

/**
 * Analyze a single Blueprint chapter / beat for its dramatic emotion,
 * Gemini-TTS acting direction, and real-time music automation dynamics.
 */
export function analyzeBeatEmotion(
  beat: BlueprintBeatEmotionInput | Record<string, unknown> | null | undefined,
  beatIndex = 0,
  totalBeats = 1,
  treatment?: BlueprintTreatmentContext | Record<string, unknown> | null
): BlueprintSceneEmotionalProfile {
  const raw = (beat || {}) as Record<string, unknown>
  const title = cleanStr(raw.title)
  const intent = cleanStr(raw.intent)
  const synopsis = cleanStr(raw.synopsis)
  const impact = cleanStr(raw.impact)
  const eraOrAge = cleanStr(raw.eraOrAge)
  const settingHint = cleanStr(raw.settingHint)

  // Title, intent, and impact carry stronger dramatic signal than background description
  const primaryText = [title, intent, impact].filter(Boolean).join(' ')
  const bodyText = [synopsis, eraOrAge, settingHint].filter(Boolean).join(' ')

  const scores: Record<BlueprintSceneEmotion, number> = {
    climax: 0,
    action: 0,
    suspense: 0,
    revelation: 0,
    heartbreak: 0,
    triumph: 0,
    intimate: 0,
    wonder: 0,
  }

  for (const emotion of Object.keys(EMOTION_LEXICONS) as BlueprintSceneEmotion[]) {
    const patterns = EMOTION_LEXICONS[emotion]
    scores[emotion] += countPatternMatches(primaryText, patterns) * 2.2
    scores[emotion] += countPatternMatches(bodyText, patterns) * 1.15
  }

  // Story-arc structural awareness across multi-chapter blueprints
  const safeTotal = Math.max(1, totalBeats)
  const safeIdx = Math.max(0, Math.min(safeTotal - 1, beatIndex))
  const arcRatio = safeTotal > 1 ? safeIdx / (safeTotal - 1) : 0.5
  const isClimaxZone = safeTotal >= 4 && arcRatio >= 0.72 && arcRatio <= 0.93
  const isMidpointZone = safeTotal >= 4 && arcRatio >= 0.42 && arcRatio <= 0.58
  const isFinalBeat = safeTotal >= 3 && safeIdx === safeTotal - 1
  const isOpeningBeat = safeIdx === 0

  if (isClimaxZone) {
    // Late Act III naturally climbs toward peak dramatic stakes
    scores.climax += 2.1
    if (scores.action > 0) scores.climax += 1.2
    if (scores.suspense > 0) scores.climax += 0.8
  } else if (isMidpointZone) {
    scores.revelation += 0.9
    scores.suspense += 0.7
  } else if (isOpeningBeat) {
    scores.wonder += 1.0
  } else if (isFinalBeat) {
    // Final resolution chapter shouldn't get stuck on climax unless climax cues dominate
    if (scores.triumph > 0) scores.triumph += 1.4
    if (scores.intimate > 0) scores.intimate += 1.2
    if (scores.heartbreak > 0) scores.heartbreak += 1.0
  }

  // Genre/tone nudges when a chapter has light emotional cues
  const genreTone = [
    cleanStr((treatment as Record<string, unknown> | undefined)?.genre),
    cleanStr((treatment as Record<string, unknown> | undefined)?.tone),
    cleanStr((treatment as Record<string, unknown> | undefined)?.tone_description),
  ]
    .join(' ')
    .toLowerCase()

  const fallbackEmotion: BlueprintSceneEmotion = isClimaxZone
    ? 'climax'
    : isFinalBeat
      ? /\b(tragic|noir|dark|bleak)\b/.test(genreTone)
        ? 'heartbreak'
        : 'triumph'
      : /\b(action|adventure|superhero|war|heist)\b/.test(genreTone) && !isOpeningBeat
        ? 'action'
        : /\b(thriller|horror|mystery|noir|sci-?fi|suspense|crime)\b/.test(genreTone)
          ? 'suspense'
          : /\b(romance|memoir|family|intimate)\b/.test(genreTone)
            ? 'intimate'
            : 'wonder'

  const { emotion, topScore } = resolveEmotionFromScores(scores, fallbackEmotion)
  const baseDynamics = MUSIC_DYNAMICS_PRESETS[emotion]

  // Modulate intensity slightly with story-arc elevation and keyword density
  const arcLift = isClimaxZone ? 0.06 : isMidpointZone ? 0.03 : 0
  const densityLift = Math.min(0.06, topScore * 0.008)
  const intensity = clamp01(baseDynamics.intensity + arcLift + densityLift)
  const intensityScale = baseDynamics.intensity > 0 ? intensity / baseDynamics.intensity : 1

  const musicDynamics: ChapterMusicDynamics = {
    ...baseDynamics,
    intensity: Math.round(intensity * 100) / 100,
    volumeMultiplier:
      Math.round(baseDynamics.volumeMultiplier * (0.94 + 0.06 * intensityScale) * 100) / 100,
    crescendoBoost: Math.round(baseDynamics.crescendoBoost * intensityScale * 100) / 100,
  }

  const voicePreset = EMOTION_VOICE_DIRECTIVES[emotion]
  const genreCue = buildGenreToneCue(treatment as BlueprintTreatmentContext | null | undefined)
  const pacingCue =
    'Introduce any chapter heading clearly with a brief natural pause before continuing into the story, and land the closing sentence with crisp storytelling emphasis.'

  const sceneDirection = [voicePreset.direction, genreCue, pacingCue].filter(Boolean).join(' ')

  return {
    emotion,
    intensity: musicDynamics.intensity,
    sceneDirection,
    deliveryCues: [...voicePreset.cues],
    musicDynamics,
  }
}

/**
 * Analyze freeform Blueprint narration text (synopsis, full pitch, section audio,
 * or narrative reasoning) for expressive, animated Gemini-TTS performance direction.
 */
export function analyzeNarrationTextEmotion(
  text: string,
  context?: {
    section?: string
    genre?: string
    tone?: string
    treatment?: BlueprintTreatmentContext | Record<string, unknown> | null
  }
): BlueprintSceneEmotionalProfile {
  const cleanText = (text || '').trim()
  const scores: Record<BlueprintSceneEmotion, number> = {
    climax: 0,
    action: 0,
    suspense: 0,
    revelation: 0,
    heartbreak: 0,
    triumph: 0,
    intimate: 0,
    wonder: 0,
  }

  for (const emotion of Object.keys(EMOTION_LEXICONS) as BlueprintSceneEmotion[]) {
    scores[emotion] = countPatternMatches(cleanText, EMOTION_LEXICONS[emotion])
  }

  const treatment: BlueprintTreatmentContext | undefined =
    context?.treatment ||
    (context?.genre || context?.tone
      ? { genre: context.genre, tone: context.tone }
      : undefined)

  const genreTone = [
    cleanStr(context?.genre ?? treatment?.genre),
    cleanStr(context?.tone ?? treatment?.tone ?? treatment?.tone_description),
  ]
    .join(' ')
    .toLowerCase()

  const fallback: BlueprintSceneEmotion = /\b(action|adventure|epic|war)\b/.test(genreTone)
    ? 'action'
    : /\b(thriller|horror|mystery|noir|sci-?fi|suspense)\b/.test(genreTone)
      ? 'suspense'
      : /\b(romance|memoir|family|heartfelt)\b/.test(genreTone)
        ? 'intimate'
        : 'wonder'

  const { emotion } = resolveEmotionFromScores(scores, fallback)
  const baseDynamics = MUSIC_DYNAMICS_PRESETS[emotion]
  const voicePreset = EMOTION_VOICE_DIRECTIVES[emotion]
  const genreCue = buildGenreToneCue(treatment)

  const arcGuidance =
    context?.section === 'beats' || cleanText.length > 360
      ? 'Guide the listener smoothly across the narrative arc—open with inviting curiosity, bring clear storytelling emphasis and forward energy to rising stakes and turning points, and let key realizations land with natural pauses.'
      : 'Use engaging storytelling emphasis, clear stress on pivotal imagery and stakes, and natural conversational cadence so the narration captivates effortlessly.'

  const sceneDirection = [voicePreset.direction, genreCue, arcGuidance].filter(Boolean).join(' ')

  return {
    emotion,
    intensity: baseDynamics.intensity,
    sceneDirection,
    deliveryCues: [...voicePreset.cues],
    musicDynamics: { ...baseDynamics },
  }
}

export interface BlueprintNarrationDirectionInput {
  text: string
  beatContext?: BlueprintBeatEmotionInput & {
    index?: number
    totalBeats?: number
    genre?: string
    tone?: string
  }
  treatment?: BlueprintTreatmentContext | Record<string, unknown> | null
  section?: string
  genre?: string
  tone?: string
  userDirectorNotes?: string
  explicitSceneDirection?: string
  explicitDeliveryCues?: string[]
}

/**
 * Resolve unified dramatic TTS direction (voice profile, sceneDirection, deliveryCues)
 * deterministically across Studio preview, Share pre-generation, and `/api/tts/blueprint`.
 */
export function buildBlueprintNarrationPromptParts(input: BlueprintNarrationDirectionInput): {
  directorNotes?: string
  sceneDirection: string
  deliveryCues: string[]
  profile: BlueprintSceneEmotionalProfile
} {
  const treatment: BlueprintTreatmentContext | Record<string, unknown> | null =
    input.treatment ||
    (input.beatContext?.genre || input.beatContext?.tone || input.genre || input.tone
      ? {
          genre: input.beatContext?.genre ?? input.genre,
          tone: input.beatContext?.tone ?? input.tone,
        }
      : null)

  const profile = input.beatContext
    ? analyzeBeatEmotion(
        input.beatContext,
        input.beatContext.index ?? 0,
        input.beatContext.totalBeats ?? 1,
        treatment
      )
    : analyzeNarrationTextEmotion(input.text, {
        section: input.section,
        genre: input.genre,
        tone: input.tone,
        treatment,
      })

  const explicitScene = input.explicitSceneDirection?.trim()
  const sceneDirection = explicitScene || profile.sceneDirection
  const deliveryCues =
    Array.isArray(input.explicitDeliveryCues) && input.explicitDeliveryCues.length > 0
      ? input.explicitDeliveryCues
      : profile.deliveryCues

  const userNotes = input.userDirectorNotes?.trim()

  return {
    directorNotes: userNotes || undefined,
    sceneDirection,
    deliveryCues,
    profile,
  }
}

/** Default resting music dynamics when no chapter is actively playing. */
export const DEFAULT_CHAPTER_MUSIC_DYNAMICS: ChapterMusicDynamics = {
  ...MUSIC_DYNAMICS_PRESETS.wonder,
}
