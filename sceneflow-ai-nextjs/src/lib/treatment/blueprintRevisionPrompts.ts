import type { BlueprintAudienceRecommendation } from '@/lib/types/audienceResonance'
import type { BlueprintChangePlan, BlueprintFixSection } from './blueprintRevisionTypes'
import {
  inferTargetedSections,
  MAX_BEATS,
  MAX_INTENT_CHARS,
  SECTION_FIELDS,
} from './blueprintRevisionTypes'
import { strictJsonPromptSuffix } from '@/lib/safeJson'
import {
  type ContentIntent,
  getIntentCouplingRules,
  getIntentRevisionGuardrail,
  resolveContentIntent,
} from '@/lib/content/contentIntent'
import { buildProperNounGlossary, localeDirective } from '@/lib/prompts/localeDirective'
import {
  buildRuntimeLockPromptDirective,
  resolveRuntimeLock,
} from './duration'

const MAX_SYNOPSIS = 1200
/**
 * Beats are the section most often rewritten, so the model has to see the real
 * synopsis it is revising. At 120 it received stubs and could not preserve detail.
 */
const MAX_BEAT_SYNOPSIS = 600
const MAX_CHAR_DESC = 200
const MAX_REC_TEXT = 220
const MAX_RECS_IN_PROMPT = 12

/**
 * How to read the creator's typed direction.
 *
 * Without this the model treats terse direction as a complete specification and
 * satisfies it the cheapest way available — trimming beats, thinning characters
 * and shortening runtime — which reads as the revision degrading the blueprint.
 */
export const CREATOR_DIRECTION_IS_INTENT = `
CREATOR DIRECTION IS INTENT, NOT A SPECIFICATION:
- The direction describes the outcome the creator wants. You own the craft decisions.
- Never satisfy direction by shortening, flattening, or simplifying. If the direction is
  terse, infer the fuller creative goal and execute that at full quality.
- Never reduce beat count, character depth, or runtime unless the creator explicitly
  asked for a shorter production.
- If literal wording would produce a weaker blueprint, honor the intent and solve the
  craft problem instead.
`

export const CROSS_SECTION_COUPLING_RULES = `
MANDATORY CROSS-SECTION BALANCE (you MUST reconcile dependent sections when applying changes):
- character_descriptions (roles, relationships, arcs) → also update synopsis, protagonist, antagonist, and affected beats
- logline / genre / stakes changes → also update synopsis, beats pacing, and tone alignment
- beats structure changes → also update synopsis and total duration coherence
- tone / themes changes → also update visual_style, mood_references, and beat emotional tone
Never change one narrative layer in isolation when the user intent affects story logic.
`

export function getCouplingRulesForIntent(contentIntent?: ContentIntent): string {
  return getIntentCouplingRules(contentIntent ?? 'fiction')
}

/** Compact JSON for prompts (avoids pretty-print memory spikes). */
export function compactJson(value: unknown): string {
  return JSON.stringify(value)
}

function truncateStr(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  return value.length <= max ? value : `${value.slice(0, max)}…`
}

export function trimVariantForPrompt(variant: Record<string, unknown>): Record<string, unknown> {
  const beats = Array.isArray(variant.beats)
    ? (variant.beats as Array<Record<string, unknown>>).slice(0, MAX_BEATS).map((b, i) => ({
        title: b.title || `Beat ${i + 1}`,
        ...(b.eraOrAge ? { eraOrAge: truncateStr(b.eraOrAge, 60) } : {}),
        ...(Array.isArray(b.characters) && b.characters.length > 0
          ? { characters: (b.characters as unknown[]).map((c) => String(c || '').trim()).filter(Boolean).slice(0, 8) }
          : {}),
        intent: truncateStr(b.intent, 80),
        minutes: b.minutes || 0,
        synopsis: truncateStr(b.synopsis, MAX_BEAT_SYNOPSIS),
      }))
    : variant.beats

  const characters = Array.isArray(variant.character_descriptions)
    ? (variant.character_descriptions as Array<Record<string, unknown>>)
        .slice(0, 12)
        .map((c) => ({
          name: c.name,
          role: c.role,
          ...(c.age !== undefined ? { age: c.age } : {}),
          ...(c.gender ? { gender: c.gender } : {}),
          ...(c.ethnicity ? { ethnicity: c.ethnicity } : {}),
          ...(c.appearance ? { appearance: truncateStr(c.appearance, 180) } : {}),
          description: truncateStr(c.description, MAX_CHAR_DESC),
          externalGoal: truncateStr(c.externalGoal, 80),
          internalNeed: truncateStr(c.internalNeed, 80),
          fatalFlaw: truncateStr(c.fatalFlaw, 80),
        }))
    : variant.character_descriptions

  const scenes = Array.isArray(variant.scene_descriptions)
    ? (variant.scene_descriptions as Array<Record<string, unknown>>)
        .slice(0, 8)
        .map((s) => ({
          name: s.name,
          type: s.type,
          location: truncateStr(s.location, 160),
          atmosphere: truncateStr(s.atmosphere, 120),
          furniture_props: truncateStr(s.furniture_props, 120),
        }))
    : variant.scene_descriptions

  const props = Array.isArray(variant.prop_descriptions)
    ? (variant.prop_descriptions as Array<Record<string, unknown>>)
        .slice(0, 8)
        .map((p) => ({
          name: p.name,
          category: p.category,
          description: truncateStr(p.description, 160),
          significance: truncateStr(p.significance, 120),
          importance: p.importance,
        }))
    : variant.prop_descriptions

  return {
    title: truncateStr(variant.title, 200),
    logline: truncateStr(variant.logline, 400),
    genre: variant.genre,
    format_length: variant.format_length,
    target_audience: truncateStr(variant.target_audience, 200),
    synopsis: truncateStr(variant.synopsis || variant.content, MAX_SYNOPSIS),
    setting: truncateStr(variant.setting, 300),
    protagonist: truncateStr(variant.protagonist, 300),
    antagonist: truncateStr(variant.antagonist, 300),
    tone_description: truncateStr(variant.tone_description || variant.tone, 300),
    visual_style: truncateStr(variant.visual_style, 300),
    themes: variant.themes,
    mood_references: Array.isArray(variant.mood_references)
      ? (variant.mood_references as string[]).slice(0, 6)
      : variant.mood_references,
    beats,
    character_descriptions: characters,
    scene_descriptions: scenes,
    prop_descriptions: props,
    total_duration_seconds: variant.total_duration_seconds,
    estimatedDurationMinutes: variant.estimatedDurationMinutes,
  }
}

export function trimRecommendationsForPrompt(
  recs: BlueprintAudienceRecommendation[]
): BlueprintAudienceRecommendation[] {
  return recs.slice(0, MAX_RECS_IN_PROMPT).map((r) => ({
    ...r,
    text: truncateStr(r.text, MAX_REC_TEXT),
    title: r.title ? truncateStr(r.title, 120) : r.title,
  }))
}

export function buildRecommendationIntentBlock(
  recs: BlueprintAudienceRecommendation[]
): string {
  const trimmed = trimRecommendationsForPrompt(recs)
  if (!trimmed.length) return ''
  return trimmed
    .map((r) => {
      const impact =
        r.impactSections?.length && r.impactSections.length > 0
          ? ` [also reconcile: ${r.impactSections.join(', ')}]`
          : ''
      return `- ${r.title || 'Fix'} (${r.fixSection}${impact}, −${r.pointsDeducted} pts): ${r.text}`
    })
    .join('\n')
}

function pickVariantFields(
  variant: Record<string, unknown>,
  fields: string[]
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const field of fields) {
    if (variant[field] !== undefined) out[field] = variant[field]
  }
  return out
}

/** Infer plan from audience resonance recommendations (skips planner LLM when possible). */
export function inferPlanFromRecommendations(
  recs: BlueprintAudienceRecommendation[],
  intentText: string
): BlueprintChangePlan | null {
  if (!recs.length) return null

  const fixSections = recs
    .map((r) => r.fixSection)
    .filter((s): s is BlueprintFixSection => Boolean(s))

  if (fixSections.length === 0) return null

  const uniqueSections = [...new Set(fixSections)]

  if (uniqueSections.length === 1) {
    return inferPlanFromFocus(uniqueSections[0], intentText)
  }

  const sections = new Set<BlueprintFixSection>(uniqueSections)
  if (sections.has('characters')) {
    sections.add('story')
    sections.add('beats')
  }
  if (sections.has('story')) {
    sections.add('beats')
  }
  if (sections.has('beats')) {
    sections.add('story')
  }

  return {
    primaryGoal: truncateStr(intentText, 300) || 'Apply audience resonance recommendations',
    sectionsToUpdate: [...sections],
    crossSectionDependencies: recs
      .flatMap((r) => r.impactSections ?? [])
      .filter((s): s is BlueprintFixSection =>
        ['core', 'story', 'tone', 'beats', 'characters'].includes(s)
      ),
    preserveConstraints: ['Preserve title unless user requests a rename'],
    coherenceActions: [`Reconcile ${[...sections].join(', ')} from resonance fixes`],
  }
}

/**
 * Infer a change plan from free-form user direction (skips planner LLM).
 * Defaults to story-only when no section keywords match.
 */
export function inferPlanFromUserIntent(userIntent: string): BlueprintChangePlan | null {
  const trimmed = userIntent.trim()
  if (!trimmed) return null

  const sections = new Set<BlueprintFixSection>(inferTargetedSections(trimmed))

  if (sections.size === 0) {
    return {
      primaryGoal: truncateStr(trimmed, 300),
      sectionsToUpdate: ['story'],
      crossSectionDependencies: [],
      preserveConstraints: ['Preserve title unless user requests a rename'],
      coherenceActions: ['Revise story per user direction'],
    }
  }

  if (sections.has('characters')) {
    sections.add('story')
    sections.add('beats')
  }
  if (sections.has('story')) {
    sections.add('beats')
  }
  if (sections.has('beats')) {
    sections.add('story')
  }
  if (sections.has('core')) {
    sections.add('story')
  }

  return {
    primaryGoal: truncateStr(trimmed, 300),
    sectionsToUpdate: [...sections],
    crossSectionDependencies: [],
    preserveConstraints: ['Preserve title unless user requests a rename'],
    coherenceActions: [`Revise ${[...sections].join(', ')} per user direction`],
  }
}

export const ALL_BLUEPRINT_SECTIONS: BlueprintFixSection[] = [
  'core',
  'story',
  'tone',
  'beats',
  'characters',
]

/** Skip planner LLM call when user scoped a single section or requested full-blueprint regeneration. */
export function inferPlanFromFocus(
  focusScope: BlueprintFixSection | 'all' | undefined,
  intentText: string
): BlueprintChangePlan | null {
  if (!focusScope) return null

  if (focusScope === 'all') {
    return {
      primaryGoal:
        truncateStr(intentText, 300) ||
        'Regenerate blueprint considering baseline and new direction',
      sectionsToUpdate: [...ALL_BLUEPRINT_SECTIONS],
      crossSectionDependencies: [
        'Reconcile Core, Story, Continuity (Cast, Locations, Props), Beats, and Tone holistically against the baseline blueprint, new direction, and target audience',
      ],
      preserveConstraints: [
        'Preserve baseline elements not affected by the new direction',
        'Preserve character, location, and prop names unless user requests a rename',
      ],
      coherenceActions: [
        'Regenerate blueprint considering baseline and new direction across Core, Story, Continuity, Beats, and Tone',
      ],
    }
  }

  const sections = new Set<BlueprintFixSection>([focusScope])
  if (focusScope === 'characters') {
    sections.add('story')
    sections.add('beats')
  } else if (focusScope === 'story') {
    sections.add('beats')
    if (intentText.toLowerCase().includes('character')) sections.add('characters')
  } else if (focusScope === 'beats') {
    sections.add('story')
  } else if (focusScope === 'core') {
    sections.add('story')
  } else if (focusScope === 'tone') {
    sections.add('story')
  }

  return {
    primaryGoal: truncateStr(intentText, 300) || 'Apply focused blueprint revision',
    sectionsToUpdate: [...sections],
    crossSectionDependencies: [],
    preserveConstraints: ['Preserve title unless user requests a rename'],
    coherenceActions: [`Reconcile ${[...sections].join(', ')} for coherence`],
  }
}

export function buildPlannerPrompt(
  variant: Record<string, unknown>,
  userIntent: string,
  recs: BlueprintAudienceRecommendation[],
  focusScope?: BlueprintFixSection | 'all',
  contentIntent?: ContentIntent,
  seriesContextBlock?: string
): string {
  const intent = contentIntent ?? resolveContentIntent(String(variant.genre || ''))
  const trimmed = trimVariantForPrompt(variant)
  const recBlock = buildRecommendationIntentBlock(recs)
  const couplingRules = getCouplingRulesForIntent(intent)
  const intentGuard = getIntentRevisionGuardrail(intent)
  const runtimeLock = resolveRuntimeLock(variant, userIntent)
  const runtimeLockBlock = buildRuntimeLockPromptDirective(
    runtimeLock,
    Array.isArray(variant.beats) ? variant.beats.length : undefined
  )

  return `You are a ${intent === 'fiction' ? 'film development editor' : 'content development editor'} planning a BALANCED blueprint revision.

The user provides DIRECTION only — your job is to plan which blueprint sections must change together so the content stays coherent.
${CREATOR_DIRECTION_IS_INTENT}
${intentGuard}${runtimeLockBlock ? `\n${runtimeLockBlock}` : ''}${seriesContextBlock ? `\n\n${seriesContextBlock}` : ''}

CURRENT BLUEPRINT (summary):
${compactJson(trimmed)}

CREATOR DIRECTION (INTENT):
${truncateStr(userIntent, MAX_INTENT_CHARS) || '(See audience resonance recommendations below)'}

${recBlock ? `AUDIENCE RESONANCE RECOMMENDATIONS TO ADDRESS:\n${recBlock}\n` : ''}
${focusScope && focusScope !== 'all' ? `USER FOCUS SCOPE: ${focusScope} (still apply cross-section coupling where needed)\n` : ''}

${couplingRules}

Return ONLY valid JSON:
{
  "primaryGoal": "<one sentence>",
  "sectionsToUpdate": ["core"|"story"|"tone"|"beats"|"characters"],
  "crossSectionDependencies": ["<why section A requires updating section B>"],
  "preserveConstraints": ["<what must NOT change unless user asked>"],
  "coherenceActions": ["<concrete balancing actions you will take in the rewrite>"]
}
${strictJsonPromptSuffix}`
}

export interface RewriterPromptOptions {
  /** Fields already revised in an earlier sequential pass. */
  partialPatch?: Record<string, unknown>
  /** When false, omit narrative_reasoning from the output schema (intermediate passes). */
  includeNarrativeReasoning?: boolean
  /** Language the creator authors in; the revision must come back in it. */
  storyLocale?: string
  /** Canonical Series Bible & tone lock when revising an episode belonging to a Series. */
  seriesContextBlock?: string
}

export function buildRewriterPrompt(
  variant: Record<string, unknown>,
  plan: BlueprintChangePlan,
  userIntent: string,
  recs: BlueprintAudienceRecommendation[],
  contentIntent?: ContentIntent,
  options: RewriterPromptOptions = {}
): string {
  const { partialPatch, includeNarrativeReasoning = true, storyLocale, seriesContextBlock } = options
  const intent = contentIntent ?? resolveContentIntent(String(variant.genre || ''))
  const trimmed = trimVariantForPrompt(variant)
  const allFields = new Set<string>()
  for (const section of plan.sectionsToUpdate) {
    const fields = SECTION_FIELDS[section as BlueprintFixSection]
    if (fields) fields.forEach((f) => allFields.add(f))
  }
  if (plan.sectionsToUpdate.includes('characters')) {
    ;['synopsis', 'protagonist', 'antagonist', 'beats'].forEach((f) => allFields.add(f))
  }
  if (plan.sectionsToUpdate.includes('story')) {
    allFields.add('beats')
  }

  const allowedFields = [...allFields]
  const isFullBlueprintScope =
    plan.sectionsToUpdate.length >= ALL_BLUEPRINT_SECTIONS.length ||
    allowedFields.length >= Object.keys(trimmed).length
  const scopedBlueprint = isFullBlueprintScope ? null : pickVariantFields(trimmed, allowedFields)
  const partialBlock =
    partialPatch && Object.keys(partialPatch).length > 0
      ? `\nPARTIAL REVISION SO FAR (preserve these; build on them):\n${compactJson(pickVariantFields(partialPatch, allowedFields))}\n`
      : ''
  const recBlock = buildRecommendationIntentBlock(recs)
  const couplingRules = getCouplingRulesForIntent(intent)
  const intentGuard = getIntentRevisionGuardrail(intent)
  const runtimeLock = resolveRuntimeLock(variant, userIntent)
  const runtimeLockBlock = buildRuntimeLockPromptDirective(
    runtimeLock,
    Array.isArray(variant.beats) ? variant.beats.length : undefined
  )
  // A revision must come back in the language the creator is reading, or each
  // pass drags the blueprint back toward English one section at a time.
  const languageBlock = localeDirective(storyLocale, {
    properNouns: buildProperNounGlossary(
      { characters: (variant.character_descriptions as any[]) ?? [] },
      [String(variant.title ?? '')]
    ),
  })
  const reasoningSchema = includeNarrativeReasoning
    ? `Include "narrative_reasoning" object:
{
  "narrative_reasoning": {
    "user_adjustments": "<summary of what changed and why, for the creator>",
    "key_decisions": [{"decision": "...", "why": "...", "impact": "..."}]
  },
  ...modified blueprint fields...
}`
    : `Return ONLY modified blueprint fields (no narrative_reasoning on this pass).`

  return `You are an expert ${intent === 'fiction' ? 'film treatment editor' : 'content blueprint editor'} regenerating a production blueprint by considering the BASELINE BLUEPRINT and the creator's NEW DIRECTION.

CRITICAL RULES:
- Regenerate the blueprint holistically considering both the BASELINE BLUEPRINT and the NEW DIRECTION (including any updated target audience).
- You are REPLACING content, NOT appending. Return complete new values for each field you change.
- Apply the change plan and cross-section coupling across Core, Story, Continuity (Cast, Locations, Props), Beats, and Tone so the blueprint reads as one coherent document.
- Preserve baseline elements that are still coherent with the new direction, and do NOT change fields outside the allowed list unless coupling requires it.
- Beat "minutes" MUST sum to the target runtime. Let the beat count follow from that
  target and the pacing the story needs (up to ${MAX_BEATS} beats) — do NOT keep the
  existing beat count when the runtime changes.
${runtimeLockBlock ? `- ${runtimeLockBlock}\n` : ''}- Every beat you return MUST include title, intent, minutes, a 1-3 sentence synopsis, "characters" (exact individual character names featured in that beat — NEVER plural/group names), and "eraOrAge" when beats span distinct eras or life stages.
- When returning "beats", return the COMPLETE ordered array, not just changed entries.
- character_descriptions, scene_descriptions, prop_descriptions: preserve existing participant, location, and prop NAMES unless the creator explicitly requests a rename or replacement. Every character MUST be a single individual (NEVER a group like "Friends" or "Neighbors") and MUST preserve each individual's accurate "ethnicity", "gender", and "appearance" matching their biographical description (NEVER copy another character's ethnicity across unrelated individuals). When a person appears across multiple distinct ages/decades (>= 10 years apart), model them as separate "Full Name (Age NN)" entries (e.g. "John Miller (Age 16)", "John Miller (Age 32)", "John Miller (Age 62)") rather than outfits on one character.
- Return ONLY fields you modify — do not echo unchanged fields.
- Emit JSON keys in section order so progress streams cleanly: Core (title, logline, genre, format_length, target_audience) -> Story (synopsis, setting, protagonist, antagonist) -> Continuity (character_descriptions, scene_descriptions, prop_descriptions) -> Beats (beats, estimatedDurationMinutes, total_duration_seconds) -> Tone (tone_description, visual_style, themes, mood_references) -> narrative_reasoning.
${CREATOR_DIRECTION_IS_INTENT}
${intentGuard}${runtimeLockBlock ? `\n${runtimeLockBlock}` : ''}${seriesContextBlock ? `\n\n${seriesContextBlock}` : ''}

CHANGE PLAN:
${compactJson(plan)}

NEW DIRECTION (CREATOR INTENT):
${truncateStr(userIntent, MAX_INTENT_CHARS)}
${recBlock ? `\nRECOMMENDATIONS:\n${recBlock}` : ''}

ALLOWED FIELDS TO RETURN (include all you modify): ${allowedFields.join(', ')}

BASELINE BLUEPRINT (full context):
${compactJson(trimmed)}
${scopedBlueprint ? `\nCURRENT VALUES (allowed fields only):\n${compactJson(scopedBlueprint)}\n` : ''}${partialBlock}
${couplingRules}
${languageBlock}
Return ONLY a JSON object with the modified fields (subset of allowed fields). ${reasoningSchema}
${strictJsonPromptSuffix}`
}

export function buildBalanceMicroPassPrompt(
  variant: Record<string, unknown>,
  plan: BlueprintChangePlan,
  partialDraft: Record<string, unknown>,
  missingSections: BlueprintFixSection[],
  contentIntent?: ContentIntent
): string {
  const intent = contentIntent ?? resolveContentIntent(String(variant.genre || ''))
  const fields: string[] = []
  for (const s of missingSections) {
    const f = SECTION_FIELDS[s]
    if (f) fields.push(...f)
  }

  const trimmed = trimVariantForPrompt(variant)
  const scopedOriginal = pickVariantFields(trimmed, fields)
  const scopedPartial = pickVariantFields(partialDraft, fields)

  return `The blueprint revision is incomplete. These sections still need reconciliation: ${missingSections.join(', ')}.

CHANGE PLAN: ${compactJson(plan)}

PARTIAL REVISION (relevant fields only):
${compactJson(scopedPartial)}

ORIGINAL (relevant fields only):
${compactJson(scopedOriginal)}

Update ONLY these fields to balance the blueprint: ${fields.join(', ')}
${getCouplingRulesForIntent(intent)}
${getIntentRevisionGuardrail(intent)}
Return ONLY JSON with those fields. Do not repeat unchanged content.
${strictJsonPromptSuffix}`
}
