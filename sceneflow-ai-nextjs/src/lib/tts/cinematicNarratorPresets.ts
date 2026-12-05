import type { GeminiVoiceGender } from '@/lib/tts/geminiVoiceCatalog'

export interface CinematicNarratorPreset {
  id: string
  displayName: string
  gender: GeminiVoiceGender
  /** Hidden Gemini base voice — never shown as a star name. */
  voiceId: string
  profile: string
}

export const CINEMATIC_NARRATOR_PRESETS: CinematicNarratorPreset[] = [
  {
    id: 'warm-documentary',
    displayName: 'Warm Documentary',
    gender: 'male',
    voiceId: 'gemini-Algenib',
    profile:
      'Captivating, animated cinematic storyteller. Rich resonant warmth with expressive pitch inflection and dramatic filmic dynamics—build tension through suspense, accelerate with vivid energy in action, swell boldly at climactic turns, and soften with genuine intimacy in quiet moments.',
  },
  {
    id: 'dark-thriller',
    displayName: 'Dark Thriller',
    gender: 'male',
    voiceId: 'gemini-Charon',
    profile:
      'Riveting, atmospheric thriller narrator. Close-mic dramatic gravity, taut suspenseful pauses, ominous downward inflections, and surging intensity as danger escalates—keep the audience gripping the edge of their seat.',
  },
  {
    id: 'epic-adventure',
    displayName: 'Epic Adventure',
    gender: 'male',
    voiceId: 'gemini-Fenrir',
    profile:
      'Bold, electrifying cinematic adventure narrator. Expansive theatrical energy, soaring heroic lift on turning points, propulsive urgency during action, and commanding climax resonance.',
  },
  {
    id: 'intimate-storyteller',
    displayName: 'Intimate Storyteller',
    gender: 'female',
    voiceId: 'gemini-Kore',
    profile:
      'Expressive, deeply human storyteller. Warm midrange with animated emotional color, tender vulnerability in quiet scenes, and compelling dramatic swells when the stakes rise.',
  },
  {
    id: 'authoritative-documentary',
    displayName: 'Authoritative Documentary',
    gender: 'female',
    voiceId: 'gemini-Achernar',
    profile:
      'Commanding, vivid prestige-cinema narrator. Crisp diction with strong dramatic inflection, magnetic authority, and dynamic emotional weight that brings every scene to life.',
  },
  {
    id: 'lyrical-drama',
    displayName: 'Lyrical Drama',
    gender: 'female',
    voiceId: 'gemini-Zephyr',
    profile:
      'Passionate, lyrical dramatic narrator. Poetic cadence with sweeping pitch contour, aching emotional depth in heartbreak, and luminous theatrical lift in moments of triumph.',
  },
]

export const DEFAULT_CINEMATIC_NARRATOR = CINEMATIC_NARRATOR_PRESETS[0]

export function getCinematicNarratorPreset(
  idOrVoiceId: string | undefined
): CinematicNarratorPreset | undefined {
  if (!idOrVoiceId) return undefined
  return CINEMATIC_NARRATOR_PRESETS.find(
    (preset) => preset.id === idOrVoiceId || preset.voiceId === idOrVoiceId
  )
}

export function getNarratorPresetsByGender(gender: GeminiVoiceGender): CinematicNarratorPreset[] {
  return CINEMATIC_NARRATOR_PRESETS.filter((preset) => preset.gender === gender)
}
