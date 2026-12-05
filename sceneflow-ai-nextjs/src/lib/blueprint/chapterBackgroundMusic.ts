/**
 * Genre- & Tone-Matched Background Music for Blueprint Share Chapter Narration
 *
 * Selects an appropriate cinematic underscore profile from a Blueprint's genre,
 * tone, and visual style, builds a bespoke instrumental Lyria prompt for
 * creator-triggered share audio generation, and resolves the client playback
 * source (creator-generated Lyria MP3 > static ambient track > warm Web Audio
 * cinematic underscore bed).
 */

export type ChapterMusicMood =
  | 'thriller_scifi'
  | 'prestige_drama'
  | 'documentary'
  | 'epic_adventure'
  | 'intimate_warm'
  | 'luxury_ambient'

export interface ChapterMusicProfile {
  mood: ChapterMusicMood
  label: string
  /** Optional static public MP3 bed for moods with curated audio assets. */
  staticTrackUrl?: string
  /** Target playback volume for MP3 underscore under narration (0–1). */
  mp3Volume: number
  /** Target master gain for Web Audio synthesized cinematic pad under narration. */
  synthGain: number
  /** Low-pass filter cutoff (Hz) kept below vocal presence band (1kHz–4kHz). */
  filterCutoffHz: number
  /** Slow filter breathing LFO rate (Hz). */
  lfoRateHz: number
  /** 3-step chord progression (Hz) for subtle harmonic motion across chapters. */
  chordsHz: ReadonlyArray<readonly number[]>
  /** Root bass pedal notes (Hz) paired with each chord step. */
  bassHz: readonly number[]
  /** Prompt phrasing used when generating a bespoke Lyria instrumental score. */
  lyriaStyleBrief: string
}

const CHAPTER_MUSIC_PROFILES: Record<ChapterMusicMood, ChapterMusicProfile> = {
  thriller_scifi: {
    mood: 'thriller_scifi',
    label: 'Atmospheric Thriller Score',
    mp3Volume: 0.17,
    synthGain: 0.11,
    filterCutoffHz: 540,
    lfoRateHz: 0.08,
    // Dm9 -> Bbmaj7/D -> Asus4 (dark, tense, cinematic sci-fi thriller)
    chordsHz: [
      [146.83, 174.61, 220.0, 261.63, 329.63],
      [146.83, 174.61, 233.08, 293.66, 329.63],
      [146.83, 164.81, 220.0, 293.66, 329.63],
    ],
    bassHz: [73.42, 58.27, 55.0],
    lyriaStyleBrief:
      'Dramatic sci-fi thriller film score, pulsing deep analog synth bass, rising cinematic string swells, tense percussive momentum, dark atmospheric suspense with emotional lift beneath dramatic voiceover narration',
  },
  epic_adventure: {
    mood: 'epic_adventure',
    label: 'Cinematic Adventure Score',
    mp3Volume: 0.18,
    synthGain: 0.11,
    filterCutoffHz: 680,
    lfoRateHz: 0.1,
    // D5/9 -> Cmaj9 -> Gsus2 (expansive, heroic Dorian lift)
    chordsHz: [
      [146.83, 220.0, 293.66, 329.63],
      [130.81, 196.0, 246.94, 293.66],
      [196.0, 220.0, 293.66, 392.0],
    ],
    bassHz: [73.42, 65.41, 98.0],
    lyriaStyleBrief:
      'Sweeping cinematic adventure film score, soaring orchestral strings, heroic French horn swells, driving cinematic percussion pulse, dynamic builds and emotional peaks crafted for dramatic storytelling narration',
  },
  documentary: {
    mood: 'documentary',
    label: 'Documentary Underscore',
    mp3Volume: 0.17,
    synthGain: 0.1,
    filterCutoffHz: 640,
    lfoRateHz: 0.07,
    // Am9 -> Fmaj7 -> Cmaj9 (thoughtful, investigative, grounded prestige doc)
    chordsHz: [
      [110.0, 164.81, 196.0, 246.94, 261.63],
      [174.61, 220.0, 261.63, 329.63],
      [130.81, 196.0, 246.94, 293.66],
    ],
    bassHz: [55.0, 87.31, 65.41],
    lyriaStyleBrief:
      'Compelling prestige documentary film score, expressive piano motifs, swelling cello and violin ensemble, building investigative momentum and emotional drama beneath cinematic narration',
  },
  intimate_warm: {
    mood: 'intimate_warm',
    label: 'Warm Emotional Score',
    mp3Volume: 0.18,
    synthGain: 0.1,
    filterCutoffHz: 700,
    lfoRateHz: 0.06,
    // Ebmaj7 -> Cm9 -> Abmaj7 (tender, human, nostalgic warmth)
    chordsHz: [
      [155.56, 196.0, 233.08, 293.66],
      [130.81, 155.56, 196.0, 233.08, 293.66],
      [103.83, 155.56, 207.65, 246.94],
    ],
    bassHz: [77.78, 65.41, 103.83],
    lyriaStyleBrief:
      'Deeply moving cinema underscore, expressive soaring strings and heartfelt felt piano, sweeping emotional swells and tender vulnerability crafted to evoke emotion beneath voiceover narration',
  },
  luxury_ambient: {
    mood: 'luxury_ambient',
    label: 'Ambient Lounge Score',
    staticTrackUrl: '/media/property-tours/demo/music-twilight-lounge.mp3',
    mp3Volume: 0.16,
    synthGain: 0.09,
    filterCutoffHz: 720,
    lfoRateHz: 0.06,
    // Fmaj9 -> Dm9 -> Bbmaj7
    chordsHz: [
      [174.61, 220.0, 261.63, 329.63],
      [146.83, 174.61, 220.0, 261.63],
      [116.54, 174.61, 220.0, 293.66],
    ],
    bassHz: [87.31, 73.42, 58.27],
    lyriaStyleBrief:
      'Refined luxury cinematic underscore, lush warm synth pads, uplifting modern lounge grooves, inspiring harmonic blooms beneath expressive voiceover narration',
  },
  prestige_drama: {
    mood: 'prestige_drama',
    label: 'Cinematic Drama Score',
    mp3Volume: 0.17,
    synthGain: 0.1,
    filterCutoffHz: 620,
    lfoRateHz: 0.075,
    // Cm9 -> Abmaj7 -> Gm7 (evocative, prestige cinema strings/pads)
    chordsHz: [
      [130.81, 155.56, 196.0, 233.08, 293.66],
      [103.83, 155.56, 207.65, 261.63],
      [98.0, 146.83, 196.0, 233.08],
    ],
    bassHz: [65.41, 51.91, 49.0],
    lyriaStyleBrief:
      'Sweeping prestige cinema drama score, expressive string ensemble, resonant cello surges, emotional crescendos and dramatic tension designed to elevate cinematic storytelling narration',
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
    'Strictly instrumental cinematic film score, zero vocals, zero lyrics, rich orchestral dynamics with expressive emotional swells and driving momentum suitable beneath dramatic voiceover narration.',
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
 * Resolve the background music playback source for Blueprint Share chapter narration:
 * 1. Creator-generated Lyria underscore (`chapterMusicUrl`) if present.
 * 2. Curated static ambient MP3 track if the mood provides one (`luxury_ambient`).
 * 3. Instant zero-latency Web Audio cinematic pad underscore matched to genre/tone.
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
