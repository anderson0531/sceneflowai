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

function collectText(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') return item.trim()
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>
          return [rec.title, rec.intent, rec.synopsis, rec.settingHint, rec.name]
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            .join(' ')
        }
        return ''
      })
      .filter(Boolean)
      .join(' ')
  }
  return ''
}

function countRegexHits(text: string, patterns: readonly RegExp[]): number {
  if (!text) return 0
  let hits = 0
  for (const re of patterns) {
    re.lastIndex = 0
    const matches = text.match(re)
    if (matches) hits += matches.length
  }
  return hits
}

const MOOD_SCORING_LEXICONS: Record<ChapterMusicMood, readonly RegExp[]> = {
  luxury_ambient: [
    /\b(real\s*estate|property\s*tour|property\s*showcase|hospitality|resort|luxury\s*(?:home|estate|living|residence|villa|penthouse|property)|villa|penthouse|architectural\s*tour|oceanfront|waterfront\s*(?:estate|residence|home)|mansion|coastal\s*estate|estate\s*tour|open\s*house|listing\s*video)\b/gi,
    /(inmobiliaria|bienes\s*ra[ií]ces|im[oó]veis|immobilier|luxusimmobilie|不動産|房产)/gi,
  ],
  thriller_scifi: [
    /\b(thriller|sci-?fi|science\s*fiction|cyberpunk|cyber\w*|noir|suspense\w*|mystery|horror|espionage|conspiracy|dystopian|heist|subterranean|blackout|surveillance|assassination|murder|detective|crime\s*(?:drama|thriller)|psychological|paranormal|supernatural|apocalyp\w*|post[- ]apocalyptic|alien|space\s*station|ai\s*uprising|hacker|protocol|covert|sabotage|tension|tense|sinister|ominous|foreboding|dark\s+(?:thriller|noir|mystery|conspiracy|dystopi\w*|sci-?fi|horror|crime|secret\w*|underworld))\b/gi,
    /(suspenso|ciencia\s*ficci[oó]n|fic[cç][aã]o\s*cient[ií]fica|policier|krimi|科幻|悬疑|スリラー|스릴러|ระทึกขวัญ)/gi,
  ],
  documentary: [
    /\b(documentary|docuseries|docu-?drama|biopic|biography|historical\s*(?:documentary|account|chronicle|archive)|true\s*crime|investigative|journalism|explainer|educational|corporate\s*training|training\s*(?:video|module|film)|case\s*study|behind\s*the\s*scenes|nature\s*(?:film|series|doc)|wildlife|non[- ]?fiction|chronicle|reportage|keynote|lecture|academic|research)\b/gi,
    /(documental|document[aá]rio|documentaire|dokumentarfilm|纪录片|ドキュメンタリー|다큐멘터리|สารคดี)/gi,
  ],
  epic_adventure: [
    /\b(adventure|epic|fantasy|action\s*(?:adventure|film|movie|hero|epic)?|quest|heroic|myth\w*|legend\w*|western|expedition|space\s*opera|odyssey|sword|dragon|kingdom|empire|voyage|frontier|superhero|war\s*epic|battlefield|treasure\s*hunt|explorer|wilderness\s*survival)\b/gi,
    /(aventura|fantas[ií]a|[eé]pico|aventure|abenteuer|冒险|奇幻|冒険|모험|ผจญภัย)/gi,
  ],
  intimate_warm: [
    /\b(memoir|family\s*(?:memoir|story|history|tribute|film|legacy|reunion|drama)|romance|romantic|love\s*story|coming\s*of\s*age|heartfelt|tender|wedding|anniversary|tribute|birthday\s*tribute|memorial|nostalgic|nostalgia|intimate|warmth|warm\s*(?:and\s*)?(?:heartfelt|family|human)|grandparent|grandmother|grandfather|grandma|grandpa|mother|father|childhood|hometown|letters\s*home|legacy\s*film|generations|heirloom|personal\s*story|slice\s*of\s*life)\b/gi,
    /(familia|fam[ií]lia|memorias|rom[aá]ntic\w*|souvenir|famille|familie|家庭|回忆录|家族|가족|ครอบครัว)/gi,
  ],
  upbeat_modern: [
    /\b(comed\w*|rom-?com|sitcom|humor\w*|witty|satir\w*|life\s*coach\w*|coaching|playful|feel[- ]good|motivational|self[- ]help|podcast|talk\s*show|startup|entrepreneur\w*|marketing|commercial|brand\s*(?:story|film|anthem)|product\s*(?:launch|demo)|promo\s*video|lifestyle|how[- ]to|tutorial|vlog|creator\s*economy|social\s*media\s*campaign|upbeat|lighthearted|quirky|cheerful)\b/gi,
    /(comedia|com[eé]dia|com[eé]die|kom[oö]die|喜剧|コメディ|코미디|ตลก)/gi,
  ],
  prestige_drama: [
    /\b(prestige\s*drama|drama|dramatic|character\s*study|indie\s*drama|psychological\s*drama|legal\s*drama|medical\s*drama|period\s*drama|literary|arthouse|cinema|tragedy|redemption|moral\s*dilemma|ambition|prestige)\b/gi,
    /(drama|drame|剧情|ドラマ|드라마|ดราม่า)/gi,
  ],
}

const MOOD_TIEBREAK_ORDER: readonly ChapterMusicMood[] = [
  'luxury_ambient',
  'intimate_warm',
  'documentary',
  'thriller_scifi',
  'epic_adventure',
  'upbeat_modern',
  'prestige_drama',
] as const

interface MoodScoringResult {
  mood: ChapterMusicMood
  topScore: number
}

function scoreChapterMusicMood(
  treatment?: Record<string, unknown> | null
): MoodScoringResult {
  if (!treatment || typeof treatment !== 'object') {
    return { mood: 'prestige_drama', topScore: 0 }
  }

  if (
    Boolean(treatment.isRealEstateTour) ||
    treatment.contentIntent === 'real_estate'
  ) {
    return { mood: 'luxury_ambient', topScore: 100 }
  }

  const scores: Record<ChapterMusicMood, number> = {
    upbeat_modern: 0,
    thriller_scifi: 0,
    prestige_drama: 0,
    documentary: 0,
    epic_adventure: 0,
    intimate_warm: 0,
    luxury_ambient: 0,
  }

  // Authoritative contentIntent hints
  const contentIntent =
    typeof treatment.contentIntent === 'string'
      ? treatment.contentIntent.trim().toLowerCase()
      : ''
  if (contentIntent) {
    if (/(documentary|educational|training|explainer|news|corporate)/.test(contentIntent)) {
      scores.documentary += 10
    } else if (/(commercial|marketing|promo|brand|social|lifestyle)/.test(contentIntent)) {
      scores.upbeat_modern += 10
    } else if (/(memoir|tribute|family|wedding|legacy|biography)/.test(contentIntent)) {
      scores.intimate_warm += 10
    }
  }

  // Weighted text buckets so primary genre anchors the score and body prose refines it
  const genreText = collectText(treatment.genre).toLowerCase()
  const toneAndThemeText = [
    collectText(treatment.tone),
    collectText(treatment.tone_description),
    collectText(treatment.themes),
    collectText(treatment.mood_references),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  const pitchText = [
    collectText(treatment.title),
    collectText(treatment.logline),
    collectText(treatment.visual_style),
    collectText(treatment.setting),
    collectText(treatment.visionStatement),
    collectText(treatment.intendedImpact),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  const beatsSample = Array.isArray(treatment.beats) ? treatment.beats.slice(0, 8) : []
  const storyBodyText = [
    collectText(treatment.synopsis),
    collectText(beatsSample),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  const hasAnyText = Boolean(genreText || toneAndThemeText || pitchText || storyBodyText)
  if (!hasAnyText && !contentIntent) {
    return { mood: 'prestige_drama', topScore: 0 }
  }

  for (const mood of MOOD_TIEBREAK_ORDER) {
    const patterns = MOOD_SCORING_LEXICONS[mood]
    scores[mood] += countRegexHits(genreText, patterns) * 6.0
    scores[mood] += countRegexHits(toneAndThemeText, patterns) * 3.0
    scores[mood] += countRegexHits(pitchText, patterns) * 1.6
    scores[mood] += countRegexHits(storyBodyText, patterns) * 0.7
  }

  let bestMood: ChapterMusicMood = 'prestige_drama'
  let bestScore = 0
  for (const mood of MOOD_TIEBREAK_ORDER) {
    if (scores[mood] > bestScore) {
      bestScore = scores[mood]
      bestMood = mood
    }
  }

  return { mood: bestScore > 0 ? bestMood : 'prestige_drama', topScore: bestScore }
}

/**
 * Returns true when the treatment contains explicit genre, tone, intent, or story
 * keywords that confidently select a story-matched background score.
 */
export function hasStoryMusicSignals(treatment?: Record<string, unknown> | null): boolean {
  return scoreChapterMusicMood(treatment).topScore > 0
}

/**
 * Infer the most appropriate cinematic underscore mood from a Blueprint
 * treatment's genre, tone, themes, setting, visual style, synopsis, beats, and intent.
 */
export function resolveChapterMusicMood(
  treatment?: Record<string, unknown> | null
): ChapterMusicMood {
  return scoreChapterMusicMood(treatment).mood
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
  /** Explicit viewer/creator dropdown override (always takes precedence over inferred story mood). */
  explicitMoodOverride?: ChapterMusicMood | null
  treatment?: Record<string, unknown> | null
}): ResolvedChapterMusicSource {
  const customUrl =
    typeof params.chapterMusicUrl === 'string' && params.chapterMusicUrl.trim()
      ? params.chapterMusicUrl.trim()
      : null

  const storyScored = scoreChapterMusicMood(params.treatment)
  const mood: ChapterMusicMood = isChapterMusicMood(params.explicitMoodOverride)
    ? params.explicitMoodOverride
    : customUrl && isChapterMusicMood(params.chapterMusicMood)
      ? params.chapterMusicMood
      : storyScored.topScore > 0
        ? storyScored.mood
        : isChapterMusicMood(params.chapterMusicMood)
          ? params.chapterMusicMood
          : storyScored.mood
  const profile = getChapterMusicProfile(mood)

  if (customUrl && !params.explicitMoodOverride) {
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
