/**
 * Film Score Bible & Leitmotif Registry (SceneFlow Cinema Engine)
 *
 * Defines a single coherent sonic identity for an entire longform production:
 *  - Shared sonic palette (ensemble, harmonic world, BPM range)
 *  - Named character/thematic leitmotifs reused across scenes
 *  - Deliberate silence philosophy (where music drops out to heighten drama)
 *
 * Consumed by:
 *  - Blueprint treatment compiler (`validate.ts`, `prompts.ts`)
 *  - Script Gen V2 (`generate-script-v2/route.ts`) for emotionally cohesive `musicCues[]`
 *  - Composer's Spotting Engine (`lyriaClient.ts`, `lyriaPromptAdapter.ts`, `elevenlabs/music/route.ts`)
 *  - Music Cue Director (`music-cue-director-fallback.ts`)
 */

export type SpottedPhaseRole =
  | 'establish'
  | 'tension_bed'
  | 'turn_swell'
  | 'climax_hit'
  | 'silence_drop'
  | 'release_tail'

export interface SpottedMusicPhase {
  /** 0-based beat offset inside the cue this phase starts on. */
  beatOffset: number
  /** Dramatic scoring role for this timed section. */
  role: SpottedPhaseRole
  /** Pure musical direction (instrumentation, dynamics, articulation — zero plot/character names). */
  direction: string
  /** Optional relative weight / share of cue duration. */
  durationShare?: number
  /** Optional explicit offset from cue start in seconds. */
  offsetSec?: number
  /** Optional explicit duration in seconds. */
  durationSec?: number
}

export interface FilmScoreLeitmotif {
  /** Short name (e.g., "Protagonist Theme", "Conspiracy Pulse", "Memory Motif"). */
  name: string
  /** Character, faction, or thematic force this motif represents. */
  subject: string
  /** Pure musical DNA (instrument, interval/harmony, tempo feel — no plot prose). */
  musicalSignature?: string
  /** Signature solo/ensemble instruments (Blueprint schema form). */
  instruments?: string
  /** Emotional/harmonic signature (Blueprint schema form). */
  harmonicMood?: string
  /** How the motif mutates across acts (optional). */
  evolution?: string
}

export interface FilmScoreBible {
  /** Core instrumental ensemble & sonic texture for the entire film. */
  sonicPalette: string
  /** Harmonic color and tempo band (e.g., "D minor modal, 68–84 BPM"). */
  keyAndTempo: string
  /** Emotional arc across acts (e.g., "intimate solo strings → driving hybrid brass → quiet solo resolution"). */
  emotionalProgression?: string
  /** Explicit rule for where music drops to dead silence to maximize tension. */
  silenceRule: string
  /** 2–4 recurring musical motifs woven across scenes. */
  leitmotifs: FilmScoreLeitmotif[]
}

const GENRE_SCORE_PRESETS: Array<{
  pattern: RegExp
  bible: Omit<FilmScoreBible, 'leitmotifs'> & { leitmotifs: FilmScoreLeitmotif[] }
}> = [
  {
    pattern: /\b(thriller|mystery|noir|crime|espionage|detective|suspense)\b/i,
    bible: {
      sonicPalette:
        'Chamber low strings, muted felt piano, dark analog sub-bass pulse, bowed metallic percussion',
      keyAndTempo: 'D minor modal, 66–88 BPM',
      emotionalProgression:
        'Sparse ticking tension beds → creeping staccato ostinatos → sharp low-brass stingers and sudden silence drops',
      silenceRule:
        'Drop all underscore to dead silence immediately before an irreversible lie, betrayal, or reveal lands.',
      leitmotifs: [
        {
          name: 'Investigation Pulse',
          subject: 'Pursuit of hidden truth',
          musicalSignature: 'Muted pizzicato cello ostinato with soft ticking rhythmic sub-pulse',
        },
        {
          name: 'Threat Motif',
          subject: 'Antagonist pressure and danger',
          musicalSignature: 'Sustained low contrabass drone with bowed metal harmonics and tense minor seconds',
        },
        {
          name: 'Cost of Truth',
          subject: 'Personal vulnerability and fallout',
          musicalSignature: 'Sparse solo felt piano in low register over warm sustained viola',
        },
      ],
    },
  },
  {
    pattern: /\b(sci[-\s]?fi|science\s+fiction|cyberpunk|space|dystop|futur)/i,
    bible: {
      sonicPalette:
        'Hybrid warm analog synthesizers, deep sub-bass swells, solo cello, shimmering harmonic glass pads',
      keyAndTempo: 'C minor / Dorian, 72–96 BPM',
      emotionalProgression:
        'Vast atmospheric awe → pulsing modular tension → soaring brass-synth swells on breakthroughs',
      silenceRule:
        'Cut low-frequency synth beds abruptly to room tone during intimate human confessions.',
      leitmotifs: [
        {
          name: 'Horizon Theme',
          subject: 'Scale, wonder, and discovery',
          musicalSignature: 'Wide analog pad swells with arpeggiated warm synth and sustained cello',
        },
        {
          name: 'System Anomaly',
          subject: 'Technological dread and ticking clock',
          musicalSignature: 'Pulsing modular bass arpeggio with taut tremolo strings',
        },
        {
          name: 'Human Heartbeat',
          subject: 'Human connection amid technology',
          musicalSignature: 'Intimate solo cello and warm felt piano chords',
        },
      ],
    },
  },
  {
    pattern: /\b(horror|supernatural|gothic|ghost|haunt)/i,
    bible: {
      sonicPalette:
        'Detuned upright piano, scraping sul ponticello strings, sub-bass rumble, sparse hollow percussion',
      keyAndTempo: 'Atonal / F# minor, 54–76 BPM',
      emotionalProgression:
        'Near-inaudible dread textures → suffocating rising clusters → sudden percussive shock stinger → eerie vacuum',
      silenceRule:
        'Use prolonged quiet room tone before every scare or reveal; never telegraph danger with nonstop music.',
      leitmotifs: [
        {
          name: 'Dread Bed',
          subject: 'Unseen presence',
          musicalSignature: 'Low sub-bass rumble with bowed metallic scrapes and fragile high violin harmonic',
        },
        {
          name: 'Fractured Memory',
          subject: 'Haunted past',
          musicalSignature: 'Slow detuned solo upright piano with long dark reverb tail',
        },
      ],
    },
  },
  {
    pattern: /\b(action|adventure|heist|war|epic|fantasy)\b/i,
    bible: {
      sonicPalette:
        'Full cinematic strings, bold French horns, taiko and frame-drum percussion, agile acoustic/electric bass',
      keyAndTempo: 'E minor / G minor, 88–124 BPM',
      emotionalProgression:
        'Measured low-string tension → percussive momentum build → brass climax → resonant string resolution',
      silenceRule:
        'Pull percussion out cleanly on character sacrifice or tactical decision moments before the climax hits.',
      leitmotifs: [
        {
          name: 'Momentum Engine',
          subject: 'Pursuit and escalating stakes',
          musicalSignature: 'Driving spiccato strings with layered low tom percussion and crisp rhythmic pulse',
        },
        {
          name: 'Heroic Resolve',
          subject: 'Earned courage and turning point',
          musicalSignature: 'Soaring French horn melody over swelling full orchestral strings',
        },
      ],
    },
  },
  {
    pattern: /\b(documentary|memoir|biography|historical|education|training|podcast|creator)\b/i,
    bible: {
      sonicPalette:
        'Warm acoustic felt piano, intimate chamber strings, subtle upright bass, light brushed textures',
      keyAndTempo: 'G major / E minor, 74–94 BPM',
      emotionalProgression:
        'Reflective sparse beds → gentle rhythmic forward motion on insights → warm swelling chords on emotional payoffs',
      silenceRule:
        'Leave direct testimony, key quotes, and difficult admissions completely dry for maximum authenticity.',
      leitmotifs: [
        {
          name: 'Reflection Theme',
          subject: 'Memory and human story',
          musicalSignature: 'Warm solo felt piano with delicate sustained cello harmonics',
        },
        {
          name: 'Discovery Pulse',
          subject: 'Connecting evidence and forward insight',
          musicalSignature: 'Gentle muted acoustic guitar and soft marimba pulse with airy strings',
        },
      ],
    },
  },
]

const DEFAULT_DRAMA_SCORE_BIBLE: FilmScoreBible = {
  sonicPalette:
    'Intimate chamber strings, solo cello, warm felt piano, subtle low-end atmospheric swell',
  keyAndTempo: 'A minor / C major, 68–86 BPM',
  emotionalProgression:
    'Restrained acoustic intimacy → swelling low strings on conflict turns → earned lyrical warmth on resolution',
  silenceRule:
    'Leave tense dialogue exchanges dry; enter music on the emotional turn or drop abruptly to silence before a devastating line.',
  leitmotifs: [
    {
      name: 'Character Theme',
      subject: 'Protagonist interior journey',
      musicalSignature: 'Sparse warm felt piano with lyrical solo cello counter-line',
    },
    {
      name: 'Fracture Motif',
      subject: 'Unspoken conflict and rising stakes',
      musicalSignature: 'Sustained low viola and cello tension notes with subtle pulsing bass',
    },
    {
      name: 'Release Theme',
      subject: 'Acceptance, revelation, or emotional breakthrough',
      musicalSignature: 'Swelling warm string ensemble resolving into open major harmony',
    },
  ],
}

export function normalizeFilmScoreBible(raw: unknown): FilmScoreBible | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const sonicPalette = typeof obj.sonicPalette === 'string' ? obj.sonicPalette.trim() : ''
  const keyAndTempo = typeof obj.keyAndTempo === 'string' ? obj.keyAndTempo.trim() : ''
  const silenceRule = typeof obj.silenceRule === 'string' ? obj.silenceRule.trim() : ''
  const emotionalProgression =
    typeof obj.emotionalProgression === 'string' ? obj.emotionalProgression.trim() : undefined

  const leitmotifs: FilmScoreLeitmotif[] = Array.isArray(obj.leitmotifs)
    ? (obj.leitmotifs as unknown[])
        .map((item): FilmScoreLeitmotif | null => {
          if (!item || typeof item !== 'object') return null
          const row = item as Record<string, unknown>
          const name = typeof row.name === 'string' ? row.name.trim() : ''
          const subject = typeof row.subject === 'string' ? row.subject.trim() : ''
          const instruments = typeof row.instruments === 'string' ? row.instruments.trim() : ''
          const harmonicMood = typeof row.harmonicMood === 'string' ? row.harmonicMood.trim() : ''
          const evolution = typeof row.evolution === 'string' ? row.evolution.trim() : ''
          const musicalSignature =
            (typeof row.musicalSignature === 'string' && row.musicalSignature.trim()) ||
            [instruments, harmonicMood].filter(Boolean).join(', ')
          if (!name || !musicalSignature) return null
          return {
            name,
            subject: subject || name,
            musicalSignature,
            ...(instruments ? { instruments } : {}),
            ...(harmonicMood ? { harmonicMood } : {}),
            ...(evolution ? { evolution } : {}),
          }
        })
        .filter((x): x is FilmScoreLeitmotif => x !== null)
        .slice(0, 5)
    : []

  if (!sonicPalette && leitmotifs.length === 0) return null
  return {
    sonicPalette: sonicPalette || DEFAULT_DRAMA_SCORE_BIBLE.sonicPalette,
    keyAndTempo: keyAndTempo || DEFAULT_DRAMA_SCORE_BIBLE.keyAndTempo,
    ...(emotionalProgression ? { emotionalProgression } : {}),
    silenceRule: silenceRule || DEFAULT_DRAMA_SCORE_BIBLE.silenceRule,
    leitmotifs: leitmotifs.length > 0 ? leitmotifs : DEFAULT_DRAMA_SCORE_BIBLE.leitmotifs,
  }
}

/**
 * Resolve a project's Film Score Bible from persisted metadata/treatment or derive a
 * genre-grounded default so every project has unified musical DNA from day one.
 */
export function resolveFilmScoreBible(args: {
  scoreBible?: unknown
  genre?: string | null
  tone?: string | null
  format?: string | null
  characters?: Array<{ name?: string; role?: string }> | null
}): FilmScoreBible {
  const existing = normalizeFilmScoreBible(args.scoreBible)
  if (existing) return existing

  const combined = `${args.genre || ''} ${args.tone || ''} ${args.format || ''}`.trim()
  const basePreset =
    GENRE_SCORE_PRESETS.find((preset) => preset.pattern.test(combined))?.bible ??
    DEFAULT_DRAMA_SCORE_BIBLE

  const protagonist = Array.isArray(args.characters)
    ? args.characters.find((c) => /protagonist|lead|hero|host/i.test(String(c?.role || ''))) ??
      args.characters[0]
    : undefined
  const protagName = typeof protagonist?.name === 'string' ? protagonist.name.trim() : ''

  return {
    ...basePreset,
    leitmotifs: basePreset.leitmotifs.map((m, idx) =>
      idx === 0 && protagName
        ? {
            ...m,
            name: `${protagName} Motif`,
            subject: `${protagName} — ${m.subject}`,
          }
        : { ...m }
    ),
  }
}

/**
 * Format the Film Score Bible as a concise prompt block for Script Gen V2,
 * Scene Revision, and Music Cue Director.
 */
export function formatScoreBiblePromptBlock(bible: FilmScoreBible | null | undefined): string {
  if (!bible) return ''
  const motifLines = bible.leitmotifs
    .map((m) => {
      const sig =
        m.musicalSignature ||
        [m.instruments, m.harmonicMood].filter(Boolean).join(', ')
      return `  • ${m.name} (${m.subject}): ${sig}`
    })
    .join('\n')

  return [
    '=== FILM SCORE BIBLE (SHARED SONIC IDENTITY — HONOR ACROSS ALL SCENES) ===',
    `• Sonic Palette: ${bible.sonicPalette}`,
    `• Key & Tempo Band: ${bible.keyAndTempo}`,
    ...(bible.emotionalProgression
      ? [`• Emotional Score Arc: ${bible.emotionalProgression}`]
      : []),
    `• Silence Philosophy: ${bible.silenceRule}`,
    '• Recurring Leitmotifs (weave these instruments/textures rather than inventing random styles):',
    motifLines,
  ].join('\n')
}
