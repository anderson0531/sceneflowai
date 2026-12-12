/**
 * Genre- & Tone-Matched Background Music for Blueprint Share & Studio Chapter Narration
 *
 * Selects a compelling, studio-mastered cinematic instrumental score from a Blueprint's
 * genre, tone, and visual style, builds a bespoke instrumental Lyria prompt for
 * creator-triggered share audio generation, and resolves the client playback
 * source (creator-generated Lyria MP3 > curated studio-mastered cinematic MP3 library).
 */

export type ChapterMusicMood =
  | 'upbeat_modern'
  | 'thriller_scifi'
  | 'prestige_drama'
  | 'documentary'
  | 'epic_adventure'
  | 'intimate_warm'
  | 'luxury_ambient'

export const CHAPTER_MUSIC_MOOD_ORDER: readonly ChapterMusicMood[] = [
  'upbeat_modern',
  'epic_adventure',
  'documentary',
  'intimate_warm',
  'luxury_ambient',
  'prestige_drama',
  'thriller_scifi',
] as const

/**
 * Curated library of studio-mastered instrumental cinematic scores hosted on
 * SceneFlow's Vercel Blob CDN. Every mood maps to a distinct full-production MP3
 * score so playback never falls back to browser oscillator drones.
 */
export const CURATED_CINEMATIC_SCORE_URLS: Record<ChapterMusicMood, string> = {
  upbeat_modern:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/Uplifting%20Acoustic%20Commercial%20Track.mp3',
  epic_adventure:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/Triumphant%20Electronic%20Cinematic%20Media%20Anthem.mp3',
  documentary:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/Cinematic%20Documentary%20Score%20Composition.mp3',
  intimate_warm:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/Nostalgic%20Family%20Memoir%20Orchestral%20Score%20%281%29.mp3',
  luxury_ambient:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/Luxury%20Real%20Estate%20Cinematic%20Score.mp3',
  prestige_drama:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/Modern%20Electronic%20Orchestral%20Score.mp3',
  thriller_scifi:
    'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/Percussive%20Beat-Driven%20Instrumental%20Track.mp3',
}

export interface ChapterMusicProfile {
  mood: ChapterMusicMood
  label: string
  /** Studio-mastered curated cinematic MP3 underscore URL for this mood. */
  staticTrackUrl: string
  /** Target playback volume for MP3 underscore under narration (0–1). */
  mp3Volume: number
  /** Reference dynamic gain scale used by computeDynamicMusicLevels. */
  synthGain: number
  /** Reference tempo in BPM for dynamic pacing calculations. */
  bpm: number
  /** Reference melodic energy weight (0–1). */
  arpeggioGain: number
  /** Reference filter brightness (Hz) for dynamic level curves. */
  filterCutoffHz: number
  /** Reference breathing rate (Hz). */
  lfoRateHz: number
  /** Harmonic chord progression reference (Hz). */
  chordsHz: ReadonlyArray<readonly number[]>
  /** Root bass notes reference (Hz). */
  bassHz: readonly number[]
  /** Prompt phrasing used when generating a bespoke Lyria instrumental score. */
  lyriaStyleBrief: string
}

const CHAPTER_MUSIC_PROFILES: Record<ChapterMusicMood, ChapterMusicProfile> = {
  upbeat_modern: {
    mood: 'upbeat_modern',
    label: 'Upbeat & Inspiring Score',
    staticTrackUrl: CURATED_CINEMATIC_SCORE_URLS.upbeat_modern,
    mp3Volume: 0.18,
    synthGain: 0.12,
    bpm: 108,
    arpeggioGain: 0.34,
    filterCutoffHz: 940,
    lfoRateHz: 0.16,
    chordsHz: [
      [261.63, 293.66, 329.63, 392.0, 523.25],
      [196.0, 246.94, 293.66, 329.63, 392.0],
      [220.0, 261.63, 329.63, 392.0, 493.88],
      [174.61, 220.0, 261.63, 329.63, 392.0],
    ],
    bassHz: [130.81, 98.0, 110.0, 87.31],
    lyriaStyleBrief:
      'Upbeat, energetic, feel-good modern cinematic underscore, bright plucked acoustic guitar and warm electric piano grooves, crisp light rhythmic percussion, optimistic melodic hooks and compelling forward momentum crafted for engaging narration',
  },
  epic_adventure: {
    mood: 'epic_adventure',
    label: 'Cinematic Adventure Score',
    staticTrackUrl: CURATED_CINEMATIC_SCORE_URLS.epic_adventure,
    mp3Volume: 0.18,
    synthGain: 0.12,
    bpm: 112,
    arpeggioGain: 0.32,
    filterCutoffHz: 860,
    lfoRateHz: 0.14,
    chordsHz: [
      [293.66, 329.63, 369.99, 440.0, 587.33],
      [220.0, 277.18, 329.63, 369.99, 440.0],
      [246.94, 293.66, 369.99, 440.0, 554.37],
      [196.0, 246.94, 293.66, 369.99, 440.0],
    ],
    bassHz: [146.83, 110.0, 123.47, 98.0],
    lyriaStyleBrief:
      'Uplifting sweeping cinematic adventure score, soaring bright orchestral strings, energetic rhythmic marimba and percussion pulse, heroic French horn lift and compelling momentum crafted for inspiring storytelling narration',
  },
  documentary: {
    mood: 'documentary',
    label: 'Modern Documentary Groove',
    staticTrackUrl: CURATED_CINEMATIC_SCORE_URLS.documentary,
    mp3Volume: 0.17,
    synthGain: 0.11,
    bpm: 104,
    arpeggioGain: 0.31,
    filterCutoffHz: 840,
    lfoRateHz: 0.12,
    chordsHz: [
      [261.63, 329.63, 392.0, 493.88, 587.33],
      [196.0, 246.94, 293.66, 329.63, 392.0],
      [164.81, 246.94, 293.66, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63, 392.0],
    ],
    bassHz: [130.81, 98.0, 82.41, 87.31],
    lyriaStyleBrief:
      'Compelling, energetic modern documentary underscore, crisp rhythmic marimba and felt piano arpeggios, bright pizzicato strings, inquisitive forward pulse and uplifting momentum beneath engaging voiceover narration',
  },
  intimate_warm: {
    mood: 'intimate_warm',
    label: 'Warm Uplifting Score',
    staticTrackUrl: CURATED_CINEMATIC_SCORE_URLS.intimate_warm,
    mp3Volume: 0.17,
    synthGain: 0.11,
    bpm: 98,
    arpeggioGain: 0.28,
    filterCutoffHz: 860,
    lfoRateHz: 0.11,
    chordsHz: [
      [196.0, 246.94, 293.66, 369.99, 440.0],
      [293.66, 329.63, 369.99, 440.0, 587.33],
      [164.81, 246.94, 293.66, 392.0, 493.88],
      [261.63, 329.63, 392.0, 493.88, 587.33],
    ],
    bassHz: [98.0, 146.83, 82.41, 130.81],
    lyriaStyleBrief:
      'Heartwarming, sunlit, uplifting cinema underscore, gentle acoustic guitar fingerpicking, hopeful bright felt piano melodies, warm radiant string swells crafted to inspire beneath expressive narration',
  },
  luxury_ambient: {
    mood: 'luxury_ambient',
    label: 'Sunlit Coastal Lounge',
    staticTrackUrl: CURATED_CINEMATIC_SCORE_URLS.luxury_ambient,
    mp3Volume: 0.17,
    synthGain: 0.11,
    bpm: 102,
    arpeggioGain: 0.29,
    filterCutoffHz: 880,
    lfoRateHz: 0.12,
    chordsHz: [
      [174.61, 220.0, 261.63, 329.63, 392.0],
      [261.63, 329.63, 392.0, 493.88, 587.33],
      [196.0, 246.94, 293.66, 329.63, 392.0],
      [146.83, 220.0, 261.63, 329.63, 440.0],
    ],
    bassHz: [87.31, 130.81, 98.0, 146.83],
    lyriaStyleBrief:
      'Uplifting, sunlit luxury architectural lounge score, bright electric piano grooves, breezy modern percussive rhythm, aspirational harmonic blooms beneath expressive voiceover narration',
  },
  prestige_drama: {
    mood: 'prestige_drama',
    label: 'Compelling Modern Cinema',
    staticTrackUrl: CURATED_CINEMATIC_SCORE_URLS.prestige_drama,
    mp3Volume: 0.17,
    synthGain: 0.11,
    bpm: 100,
    arpeggioGain: 0.3,
    filterCutoffHz: 840,
    lfoRateHz: 0.12,
    chordsHz: [
      [174.61, 220.0, 261.63, 329.63, 392.0],
      [261.63, 329.63, 392.0, 493.88, 587.33],
      [196.0, 246.94, 293.66, 329.63, 440.0],
      [220.0, 261.63, 329.63, 392.0, 493.88],
    ],
    bassHz: [87.31, 130.81, 98.0, 110.0],
    lyriaStyleBrief:
      'Compelling, uplifting modern cinema underscore, rhythmic bright piano ostinato, warm soaring string ensemble, crisp forward energy and inspiring emotional lift designed to captivate beneath storytelling narration',
  },
  thriller_scifi: {
    mood: 'thriller_scifi',
    label: 'Propulsive Sci-Fi Pulse',
    staticTrackUrl: CURATED_CINEMATIC_SCORE_URLS.thriller_scifi,
    mp3Volume: 0.17,
    synthGain: 0.11,
    bpm: 108,
    arpeggioGain: 0.3,
    filterCutoffHz: 680,
    lfoRateHz: 0.14,
    chordsHz: [
      [146.83, 220.0, 261.63, 329.63, 440.0],
      [174.61, 220.0, 261.63, 329.63, 440.0],
      [261.63, 329.63, 392.0, 493.88, 587.33],
      [196.0, 261.63, 293.66, 392.0, 440.0],
    ],
    bassHz: [73.42, 87.31, 130.81, 98.0],
    lyriaStyleBrief:
      'Sleek, propulsive sci-fi thriller score, crisp rhythmic synth arpeggios, tight energetic pulse, soaring modern string lifts and compelling high-stakes momentum beneath dramatic voiceover narration',
  },
}

export function isChapterMusicMood(value: unknown): value is ChapterMusicMood {
  return typeof value === 'string' && value in CHAPTER_MUSIC_PROFILES
}

export function getChapterMusicProfile(mood: ChapterMusicMood): ChapterMusicProfile {
  return CHAPTER_MUSIC_PROFILES[mood] ?? CHAPTER_MUSIC_PROFILES.prestige_drama
}

/**
 * Infer the most appropriate cinematic underscore mood from a Blueprint
 * treatment's genre, tone, setting, visual style, and intent.
 */
export function resolveChapterMusicMood(
  treatment?: Record<string, unknown> | null
): ChapterMusicMood {
  if (!treatment || typeof treatment !== 'object') {
    return 'prestige_drama'
  }

  if (
    Boolean(treatment.isRealEstateTour) ||
    treatment.contentIntent === 'real_estate'
  ) {
    return 'luxury_ambient'
  }

  const combined = [
    treatment.genre,
    treatment.tone,
    treatment.tone_description,
    treatment.visual_style,
    treatment.setting,
    treatment.logline,
    treatment.title,
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
    .toLowerCase()

  if (!combined) return 'prestige_drama'

  if (
    /\b(real\s*estate|property\s*tour|hospitality|resort|luxury\s*home|villa|penthouse|architectural\s*tour)\b/.test(
      combined
    )
  ) {
    return 'luxury_ambient'
  }

  if (
    /\b(comed\w*|sitcom|humor\w*|witty|satir\w*|life\s*coach\w*|coaching|mentor\w*|uplift\w*|upbeat|playful|feel[- ]good|motivational|self[- ]help|podcast|talk\s*show|startup|entrepreneur|marketing|commercial|brand\s*story|lifestyle|how[- ]to|tutorial)\b/.test(
      combined
    )
  ) {
    return 'upbeat_modern'
  }

  if (
    /\b(thriller|sci-?fi|science\s*fiction|noir|suspense|mystery|horror|cyber|espionage|conspiracy|dystopian|heist|dark|protocol|subterranean|blackout|tension)\b/.test(
      combined
    )
  ) {
    return 'thriller_scifi'
  }

  if (
    /\b(documentary|docuseries|biography|biopic|historical|true\s*crime|investigative|journalism|explainer|educational|science|nature)\b/.test(
      combined
    )
  ) {
    return 'documentary'
  }

  if (
    /\b(adventure|epic|fantasy|action|quest|heroic|myth|western|expedition|space\s*opera)\b/.test(
      combined
    )
  ) {
    return 'epic_adventure'
  }

  if (
    /\b(romance|romantic|family|memoir|coming\s*of\s*age|heartfelt|tender|wedding|tribute|nostalgic|warm|intimate)\b/.test(
      combined
    )
  ) {
    return 'intimate_warm'
  }

  return 'prestige_drama'
}

/**
 * Build a tailored instrumental film underscore prompt for creator-triggered
 * Blueprint Share audio generation (Lyria 3).
 */
export function buildBlueprintChapterMusicPrompt(
  treatment?: Record<string, unknown> | null
): { mood: ChapterMusicMood; prompt: string } {
  const mood = resolveChapterMusicMood(treatment)
  const profile = getChapterMusicProfile(mood)
  const genre = typeof treatment?.genre === 'string' ? treatment.genre.trim() : ''
  const tone = typeof treatment?.tone === 'string' ? treatment.tone.trim() : ''
  const setting = typeof treatment?.setting === 'string' ? treatment.setting.trim() : ''

  const contextParts = [
    genre ? `Genre: ${genre}.` : '',
    tone ? `Tone: ${tone}.` : '',
    setting ? `Setting atmosphere: ${setting.slice(0, 140)}.` : '',
  ].filter(Boolean)

  const prompt = [
    profile.lyriaStyleBrief + '.',
    ...contextParts,
    'Strictly instrumental cinematic film score, zero vocals, zero lyrics, upbeat compelling energy, bright melodic movement and clean headroom beneath voiceover narration.',
  ].join(' ')

  return { mood, prompt }
}

export type ResolvedChapterMusicSource =
  | {
      mode: 'url'
      url: string
      mood: ChapterMusicMood
      label: string
      profile: ChapterMusicProfile
    }
  | {
      mode: 'synth'
      mood: ChapterMusicMood
      label: string
      profile: ChapterMusicProfile
    }

/**
 * Resolve the background music playback source for Blueprint Share & Studio chapter narration:
 * 1. Creator-generated Lyria underscore (`chapterMusicUrl`) if present.
 * 2. Curated studio-mastered cinematic MP3 score matched to the Blueprint's mood
 *    (all 7 moods resolve directly to real studio MP3 tracks — never oscillator drones).
 */
export function resolveShareChapterMusicSource(params: {
  chapterMusicUrl?: string | null
  chapterMusicMood?: string | null
  treatment?: Record<string, unknown> | null
}): ResolvedChapterMusicSource {
  const mood: ChapterMusicMood = isChapterMusicMood(params.chapterMusicMood)
    ? params.chapterMusicMood
    : resolveChapterMusicMood(params.treatment)
  const profile = getChapterMusicProfile(mood)

  const customUrl =
    typeof params.chapterMusicUrl === 'string' && params.chapterMusicUrl.trim()
      ? params.chapterMusicUrl.trim()
      : null

  if (customUrl) {
    return {
      mode: 'url',
      url: customUrl,
      mood,
      label: profile.label,
      profile,
    }
  }

  if (profile.staticTrackUrl) {
    return {
      mode: 'url',
      url: profile.staticTrackUrl,
      mood,
      label: profile.label,
      profile,
    }
  }

  return {
    mode: 'synth',
    mood,
    label: profile.label,
    profile,
  }
}
