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
      'Professional, engaging storyteller with warm midrange clarity. Use natural human rhythm and clear storytelling emphasis on pivotal details, character stakes, and turning points—lively and expressive while staying composed and articulate.',
  },
  {
    id: 'dark-thriller',
    displayName: 'Dark Thriller',
    gender: 'male',
    voiceId: 'gemini-Charon',
    profile:
      'Poised, gripping suspense storyteller. Grounded low resonance, measured narrative pacing, clean pauses around unanswered questions, and crisp vocal emphasis as stakes escalate—engaging without melodrama.',
  },
  {
    id: 'epic-adventure',
    displayName: 'Epic Adventure',
    gender: 'male',
    voiceId: 'gemini-Fenrir',
    profile:
      'Energetic, confident adventure storyteller. Forward-moving storytelling cadence, vivid vocal stress on key action details and turning points, and uplifting warmth through resolution.',
  },
  {
    id: 'intimate-storyteller',
    displayName: 'Intimate Storyteller',
    gender: 'female',
    voiceId: 'gemini-Kore',
    profile:
      'Expressive, deeply human storyteller. Warm, conversational presence with genuine emotional nuance, unhurried rhythm in reflective beats, and clear vocal emphasis when the stakes rise.',
  },
  {
    id: 'authoritative-documentary',
    displayName: 'Authoritative Documentary',
    gender: 'female',
    voiceId: 'gemini-Achernar',
    profile:
      'Polished, authoritative storyteller and narrator. Crisp articulation, assured narrative poise, and purposeful storytelling emphasis that keeps every beat clear and compelling.',
  },
  {
    id: 'lyrical-drama',
    displayName: 'Lyrical Drama',
    gender: 'female',
    voiceId: 'gemini-Zephyr',
    profile:
      'Articulate, expressive literary storyteller. Graceful cadence, thoughtful pauses, empathetic emotional weight, and warm upward inflection on moments of clarity and triumph.',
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
