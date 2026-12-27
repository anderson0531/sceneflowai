import { z } from 'zod'
import {
  BLUEPRINT_ASPECT_RATIOS,
  DEFAULT_ART_STYLE,
  DEFAULT_ASPECT_RATIO,
  mapLegacyVisualStyle,
} from '@/lib/treatment/blueprintFoundation'
import {
  parseScriptCraftNotes,
  parseScriptCraftPriorities,
} from '@/lib/script/scriptCraftPrompt'

/**
 * Film-treatment JSON sometimes uses strings for protagonist/antagonist; Gemini sometimes returns
 * structured objects ({ name, goal, flaw, description }). Coerce to the single string the UI expects.
 */
export function coerceTreatmentCharacterField(value: unknown): string | undefined {
  if (value == null) return undefined
  if (typeof value === 'string') {
    const t = value.trim()
    return t.length ? t : undefined
  }
  if (typeof value === 'object' && !Array.isArray(value)) {
    const o = value as Record<string, unknown>
    const name = o.name != null ? String(o.name).trim() : ''
    const goal = o.goal != null ? String(o.goal).trim() : ''
    const flaw = o.flaw != null ? String(o.flaw).trim() : ''
    const description = o.description != null ? String(o.description).trim() : ''
    const role = o.role != null ? String(o.role).trim() : ''
    const headline = name || role || 'Character'
    const details = [role && role !== name ? role : '', goal, flaw, description].filter(Boolean).join('. ')
    const out = details ? `${headline}: ${details}` : headline !== 'Character' ? headline : ''
    return out.length ? out : undefined
  }
  return undefined
}

const BeatSchema = z.object({
  title: z.string().min(1).catch('Beat'),
  eraOrAge: z.string().optional(),
  characters: z.array(z.string()).optional(),
  intent: z.string().optional(),
  synopsis: z.string().optional(),
  minutes: z.coerce.number().min(0.25).catch(1),
})

const DecisionSchema = z.object({
  decision: z.string(),
  why: z.string(),
  impact: z.string(),
})

const TreatmentSchema = z.object({
  title: z.string().optional(),
  logline: z.string().optional(),
  genre: z.string().optional(),
  format_length: z.string().optional(),
  target_audience: z.string().optional(),
  audience: z.string().optional(),
  synopsis: z.string().optional(),
  setting: z.string().optional(),
  protagonist: z.preprocess(coerceTreatmentCharacterField, z.string().optional()),
  antagonist: z.preprocess(coerceTreatmentCharacterField, z.string().optional()),
  themes: z
    .union([z.array(z.string()), z.string()])
    .transform((v) => (Array.isArray(v) ? v : v ? [v] : []))
    .catch([] as string[]),
  beats: z
    .union([z.array(BeatSchema), z.any()])
    .transform((v) => (Array.isArray(v) ? v : []))
    .catch([] as z.infer<typeof BeatSchema>[]),
  visual_style: z.string().optional(),
  artStyle: z.string().optional(),
  aspectRatio: z.enum(['16:9', '9:16', '1:1', '4:3']).optional(),
  style: z.string().optional(),
  tone_description: z.string().optional(),
  tone: z.string().optional(),
  scriptCraft: z
    .unknown()
    .optional()
    .transform((v) => {
      const parsed = parseScriptCraftPriorities(v)
      return parsed.length ? parsed : undefined
    }),
  scriptCraftNotes: z
    .unknown()
    .optional()
    .transform((v) => {
      const notes = parseScriptCraftNotes(v)
      return notes || undefined
    }),
  mood_references: z.array(z.string()).optional(),
  character_descriptions: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().optional(),
        role: z.string().optional(),
        subject: z.string().optional(),
        age: z.union([z.string(), z.number()]).optional(),
        ageRange: z.string().optional(),
        gender: z.string().optional(),
        ethnicity: z.string().optional(),
        keyFeature: z.string().optional(),
        hairStyle: z.string().optional(),
        hairColor: z.string().optional(),
        eyeColor: z.string().optional(),
        expression: z.string().optional(),
        build: z.string().optional(),
        defaultWardrobe: z.string().optional(),
        wardrobeAccessories: z.string().optional(),
        appearance: z.string().optional(),
        description: z.string().optional(),
        voiceDescription: z.string().optional(),
        voiceFingerprint: z.string().optional(),
        samePersonGroupId: z.string().optional(),
        familyRelationships: z.array(z.any()).optional(),
        image_prompt: z.string().optional(),
        imagePrompt: z.string().optional(),
        referenceImage: z.string().nullable().optional(),
        libraryCharacterId: z.string().optional(),
        libraryAssetId: z.string().optional(),
        isNew: z.boolean().optional(),
        // Psychological depth fields
        externalGoal: z.string().optional(),
        internalNeed: z.string().optional(),
        fatalFlaw: z.string().optional(),
        arcStartingState: z.string().optional(),
        arcShift: z.string().optional(),
        arcEndingState: z.string().optional(),
      })
    )
    .optional(),
  scene_descriptions: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().optional(),
        type: z.string().optional(),
        location: z.string().optional(),
        atmosphere: z.string().optional(),
        furniture_props: z.string().optional(),
        description: z.string().optional(),
        referenceImage: z.string().nullable().optional(),
        libraryLocationId: z.string().optional(),
        libraryAssetId: z.string().optional(),
        isNew: z.boolean().optional(),
      })
    )
    .optional(),
  prop_descriptions: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().optional(),
        category: z.string().optional(),
        description: z.string().optional(),
        significance: z.string().optional(),
        importance: z.string().optional(),
        referenceImage: z.string().nullable().optional(),
        libraryPropId: z.string().optional(),
        libraryAssetId: z.string().optional(),
        isNew: z.boolean().optional(),
      })
    )
    .optional(),
  props: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().optional(),
        category: z.string().optional(),
        description: z.string().optional(),
        significance: z.string().optional(),
        importance: z.string().optional(),
        referenceImage: z.string().nullable().optional(),
        libraryPropId: z.string().optional(),
        libraryAssetId: z.string().optional(),
        isNew: z.boolean().optional(),
      })
    )
    .optional(),
  
  // Narrative reasoning fields (REQUIRED by prompt but optional in schema for backwards compatibility)
  character_focus: z.string().optional(),
  key_decisions: z.array(DecisionSchema).optional(),
  story_strengths: z.string().optional(),
  user_adjustments: z.string().optional(),

  // Preserved structural, hook, audio, and Score Bible fields (previously stripped by Zod)
  opening_hook: z.string().optional(),
  act_breakdown: z.any().optional(),
  audio_direction: z.string().optional(),
  broll_suggestions: z.union([z.array(z.string()), z.string()]).optional(),
  film_treatment: z.string().optional(),
  cta: z.string().optional(),
  learning_objectives: z.union([z.array(z.string()), z.string()]).optional(),
  scoreBible: z
    .object({
      sonicPalette: z.string().optional(),
      keyAndTempo: z.string().optional(),
      emotionalProgression: z.string().optional(),
      silenceRule: z.string().optional(),
      leitmotifs: z
        .array(
          z.object({
            name: z.string(),
            subject: z.string().optional(),
            musicalSignature: z.string().optional(),
            instruments: z.string().optional(),
            harmonicMood: z.string().optional(),
            evolution: z.string().optional(),
          })
        )
        .optional(),
    })
    .optional(),
})

export type RepairedTreatment = z.infer<typeof TreatmentSchema>

export function repairTreatment(input: unknown): RepairedTreatment {
  const parsed = TreatmentSchema.parse(input)
  if (!parsed.target_audience && parsed.audience) {
    parsed.target_audience = String(parsed.audience)
  }
  if (!parsed.visual_style && parsed.style) {
    parsed.visual_style = parsed.style
  }
  if (!parsed.artStyle) {
    parsed.artStyle = mapLegacyVisualStyle(parsed.visual_style) ?? DEFAULT_ART_STYLE
  }
  if (!parsed.aspectRatio || !BLUEPRINT_ASPECT_RATIOS.includes(parsed.aspectRatio)) {
    parsed.aspectRatio = DEFAULT_ASPECT_RATIO
  }
  return parsed
}


