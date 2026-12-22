import { NextRequest, NextResponse } from 'next/server'
import Project from '../../../../models/Project'
import { sequelize } from '../../../../config/database'
import { generateTextCacheAware } from '@/lib/vertexai/gemini'
import { getGeminiTextModel } from '@/lib/config/modelConfig'
import { logCacheEvent } from '@/lib/vertexai/cacheObservability'
import { safeParseJsonFromText, strictJsonPromptSuffix } from '@/lib/safeJson'
import {
  formatMusicForPrompt,
  formatSfxForPrompt,
  normalizePreserveElements,
  type PreserveElementInput,
} from '@/lib/audio/cleanupAudio'
import { getSceneBeats } from '@/lib/script/beatMigration'
import {
  formatBeatsForRevisionPrompt,
  finalizeFlatRevisedScene,
  finalizeStructuredRevisedScene,
  isStructuredRevisionResponse,
} from '@/lib/script/structuredSceneRevision'
import { attachCoGeneratedSceneDirection } from '@/lib/sceneGeneration/attachRevisedSceneDirection'
import { resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import { localeDirective } from '@/lib/prompts/localeDirective'
import { DIALOGUE_PERFORMANCE_DIRECTION_RULES } from '@/lib/prompts/dialoguePerformanceDirection'
import { classifyAiError } from '@/lib/errors/aiErrorClassification'
import { buildPolicySafePhrasingRules } from '@/lib/generation/policySafePhrasing'
import {
  buildRevisionBeatVolumeBlock,
  buildScriptCraftPromptBlock,
} from '@/lib/script/scriptCraftPrompt'
import {
  analyzeScriptShotGeography,
  analyzeSingleSceneGeography,
  buildFilmingStyleRevisionPromptBlock,
  normalizeFilmingStyle,
  readFilmingStyleFromMetadata,
  type GlobalFilmingStyle,
} from '@/lib/script/filmingStyle'
import { MAX_BEATS_PER_SCENE, splitRevisedScene } from '@/lib/script/sceneDecomposition'
import {
  clampSceneBeatTarget,
  hasStoredSceneBeatTarget,
  resolveSceneTargetBeatCount,
} from '@/lib/script/sceneBeatTarget'
import {
  analyzeSceneFor15sConsolidation,
  build15sBeatConsolidationPromptBlock,
  buildDefault15sConsolidationInstruction,
  CONSOLIDATION_15S_MAX_WORDS_PER_SPOKEN_BEAT,
} from '@/lib/script/sceneBeatConsolidation'

// Pro-tier revision with medium thinking can exceed the previous 120s ceiling.
export const maxDuration = 300
export const runtime = 'nodejs'

interface SceneRevisionRequest {
  projectId: string
  sceneIndex: number
  currentScene: any
  revisionMode: 'recommendations' | 'instruction' | 'hybrid'
  selectedRecommendations?: (string | { text: string; category?: string; impact?: 'structural' | 'polish' })[]
  customInstruction?: string
  /** Target audience profile + optional user direction */
  targetDemographic?: string
  /** Optional creator global filming style override (falls back to persisted project metadata). */
  filmingStyle?: GlobalFilmingStyle | null
  preserveElements?: PreserveElementInput[]
  revisionDepth?: 'light' | 'moderate' | 'deep' // light=polish, moderate=rewrite, deep=restructure
  /**
   * Beats this scene should be written to, overriding the script-wide target.
   * Clamped server-side; omit to resolve from the scene, which reads a stored
   * choice first and falls back low for title and credits scenes.
   */
  targetBeatCount?: number
  /**
   * When true, relaxes the Scene Director beat-count floor so legacy ~8–10s beat scenes
   * consolidate into richer ~15s Omni 1.2 Flash shots while preserving 100% of dialogue and plot.
   */
  consolidateFor15s?: boolean
  context: {
    characters: any[]
    previousScene?: any
    nextScene?: any
    /** Logline/premise so edits stay consistent with the overall story. */
    logline?: string
    /** Script title, for tone. */
    scriptTitle?: string
  }
}

/** Neighbour context beyond the heading, so edits can honour what surrounds them. */
function formatNeighbourScene(scene: any, label: string): string {
  if (!scene) return `${label}: None`
  const parts = [`${label}: ${scene.heading || 'Untitled'}`]
  if (scene.action) parts.push(`  Action: ${String(scene.action).slice(0, 400)}`)
  const dialogue = (scene.dialogue || [])
    .slice(0, 3)
    .map((d: any) => `    ${d?.character || 'UNKNOWN'}: ${String(d?.line || d?.text || '').slice(0, 160)}`)
    .join('\n')
  if (dialogue) parts.push(`  Dialogue:\n${dialogue}`)
  return parts.join('\n')
}

async function loadProjectRevisionContext(projectId: string): Promise<{
  scriptCraftBlock: string
  storedFilmingStyle: GlobalFilmingStyle | null
  storedScenes: Array<Record<string, unknown>>
  boundAssetsBlock: string
}> {
  try {
    await sequelize.authenticate()
    const project = await Project.findByPk(projectId)
    const metadata = ((project as { metadata?: Record<string, unknown> } | null)?.metadata ||
      {}) as Record<string, unknown>
    const fromFoundation = metadata.filmTreatmentVariant
    const variants = metadata.treatmentVariants
    const selectedId = metadata.selectedTreatmentId
    const fromVariants = Array.isArray(variants)
      ? variants.find((item) => item && typeof item === 'object' && (item as { id?: string }).id === selectedId) ||
        variants[0]
      : undefined
    const treatment =
      fromFoundation && typeof fromFoundation === 'object'
        ? fromFoundation
        : fromVariants && typeof fromVariants === 'object'
          ? fromVariants
          : undefined
    const visionPhase = (metadata.visionPhase ?? {}) as Record<string, unknown>
    const storedScript = (visionPhase.script ?? {}) as Record<string, unknown>
    const nestedScript = (storedScript.script ?? {}) as Record<string, unknown>
    const storedScenes = Array.isArray(nestedScript.scenes)
      ? (nestedScript.scenes as Array<Record<string, unknown>>)
      : Array.isArray(storedScript.scenes)
        ? (storedScript.scenes as Array<Record<string, unknown>>)
        : []
    const refs = (visionPhase.references ?? {}) as Record<string, unknown>
    const locRefs = Array.isArray(refs.locationReferences)
      ? (refs.locationReferences as Array<Record<string, any>>)
      : []
    const objRefs = Array.isArray(refs.objectReferences)
      ? (refs.objectReferences as Array<Record<string, any>>)
      : []
    const assetLines: string[] = []
    if (locRefs.length > 0) {
      assetLines.push(
        `Locations: ${locRefs
          .slice(0, 12)
          .map((l) => {
            const name = String(l?.location || l?.name || '').trim()
            const desc = String(l?.description || l?.atmosphere || '').trim().slice(0, 80)
            return name ? (desc ? `${name} (${desc})` : name) : ''
          })
          .filter(Boolean)
          .join('; ')}`
      )
    }
    if (objRefs.length > 0) {
      assetLines.push(
        `Key Props: ${objRefs
          .slice(0, 14)
          .map((o) => {
            const name = String(o?.name || '').trim()
            const desc = String(o?.description || '').trim().slice(0, 80)
            return name ? (desc ? `${name} (${desc})` : name) : ''
          })
          .filter(Boolean)
          .join('; ')}`
      )
    }
    const boundAssetsBlock =
      assetLines.length > 0
        ? `\nBOUND PROJECT LOCATIONS & KEY PROPS (keep exact names in beatDirection.keyProps and staging):\n${assetLines.map((l) => `- ${l}`).join('\n')}\n`
        : ''
    return {
      scriptCraftBlock: buildScriptCraftPromptBlock(
        treatment as { scriptCraft?: unknown; scriptCraftNotes?: unknown }
      ),
      storedFilmingStyle: readFilmingStyleFromMetadata(metadata),
      storedScenes,
      boundAssetsBlock,
    }
  } catch (error) {
    console.warn('[Scene Revision] Could not load Blueprint scriptCraft / filmingStyle:', error)
    return { scriptCraftBlock: '', storedFilmingStyle: null, storedScenes: [], boundAssetsBlock: '' }
  }
}

/** Character voice/role/wardrobe detail, so rewritten dialogue and blocking stay consistent. */
function formatCharacterProfiles(characters: any[]): string {
  if (!characters?.length) return 'No characters'
  return characters
    .map((c: any) => {
      const bits = [c?.name || 'UNKNOWN']
      if (c?.role) bits.push(`role: ${c.role}`)
      if (c?.description) bits.push(`description: ${String(c.description).slice(0, 240)}`)
      const wardrobe = c?.defaultWardrobe || c?.wardrobeDescription
      if (wardrobe) bits.push(`wardrobe: ${String(wardrobe).slice(0, 160)}`)
      const voice = c?.voiceFingerprint || c?.voiceDescription || c?.voiceProfile || c?.personality
      if (voice) {
        bits.push(`voice: ${String(voice).slice(0, 200)}`)
      }
      return `- ${bits.join(' | ')}`
    })
    .join('\n')
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as SceneRevisionRequest & {
      characters?: any[]
      previousScene?: any
      nextScene?: any
      logline?: string
      scriptTitle?: string
    }
    const {
      projectId,
      sceneIndex,
      currentScene,
      revisionMode,
      selectedRecommendations = [],
      customInstruction = '',
      targetDemographic = '',
      filmingStyle: rawFilmingStyle,
      preserveElements = [],
      revisionDepth = 'moderate', // Default to moderate (substantive rewrite)
      targetBeatCount,
      consolidateFor15s = false,
      context: rawContext,
    } = body

    const context = {
      characters: Array.isArray(rawContext?.characters)
        ? rawContext.characters
        : Array.isArray(body.characters)
          ? body.characters
          : [],
      previousScene: rawContext?.previousScene ?? body.previousScene ?? undefined,
      nextScene: rawContext?.nextScene ?? body.nextScene ?? undefined,
      logline: rawContext?.logline ?? body.logline ?? undefined,
      scriptTitle: rawContext?.scriptTitle ?? body.scriptTitle ?? undefined,
    }

    if (!projectId || sceneIndex === undefined || !currentScene) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      )
    }

    // A chosen density wins. A stored scene target stays in force. With neither,
    // the story decides length — do not fall back to the script-wide target.
    const explicitTargetBeats = clampSceneBeatTarget(targetBeatCount) ?? undefined
    const targetBeats =
      explicitTargetBeats ??
      (!consolidateFor15s && hasStoredSceneBeatTarget(currentScene)
        ? resolveSceneTargetBeatCount(currentScene)
        : undefined)

    // Consolidating beats requires structural merging, so upgrade light Polish to moderate.
    const effectiveRevisionDepth: 'light' | 'moderate' | 'deep' =
      consolidateFor15s && revisionDepth === 'light' ? 'moderate' : revisionDepth

    console.log(
      '[Scene Revision] Revising scene:',
      sceneIndex,
      'mode:',
      revisionMode,
      consolidateFor15s ? '(consolidateFor15s=true)' : ''
    )

    // The instruction arrives in the creator's language and the rewrite replaces
    // dialogue and narration wholesale, so the revision has to come back in the
    // language the script is written in.
    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, {
      projectId,
    })

    // Generate revised scene based on mode
    const revised = await generateRevisedScene({
      projectId,
      currentScene,
      sceneIndex,
      revisionMode,
      selectedRecommendations,
      customInstruction,
      targetDemographic,
      filmingStyle: normalizeFilmingStyle(rawFilmingStyle),
      preserveElements,
      revisionDepth: effectiveRevisionDepth,
      targetBeats,
      consolidateFor15s: Boolean(consolidateFor15s),
      context,
      languageBlock: localeDirective(storyLocale, { properNouns })
    })
    const { revisedScene, continuationScenes } = splitRevisedScene(revised)

    return NextResponse.json({
      success: true,
      revisedScene,
      continuationScenes,
      generatedAt: new Date().toISOString()
    })
  } catch (error: any) {
    console.error('[Scene Revision] Error:', error)
    const classified = classifyAiError(error)
    return NextResponse.json(
      {
        error: classified.message,
        code: classified.code,
        details: classified.details,
      },
      { status: classified.status }
    )
  }
}

async function generateRevisedScene({
  projectId,
  currentScene,
  sceneIndex,
  revisionMode,
  selectedRecommendations,
  customInstruction,
  targetDemographic,
  filmingStyle: requestFilmingStyle,
  preserveElements,
  revisionDepth,
  targetBeats,
  consolidateFor15s = false,
  context,
  languageBlock = ''
}: {
  projectId: string
  currentScene: any
  sceneIndex: number
  revisionMode: string
  selectedRecommendations: (string | { text: string; category?: string; impact?: 'structural' | 'polish' })[]
  customInstruction: string
  targetDemographic: string
  filmingStyle?: GlobalFilmingStyle | null
  preserveElements: PreserveElementInput[]
  revisionDepth: 'light' | 'moderate' | 'deep'
  /** Set only when the author picked a coverage density or the scene stored one. */
  targetBeats?: number
  /** When true, consolidates legacy ~8-10s beats down into richer 15s Omni shots. */
  consolidateFor15s?: boolean
  context: any
  languageBlock?: string
}): Promise<any> {
  // Normalize recommendations to extract text and categorize by impact
  const structuralRecs: string[] = []
  const polishRecs: string[] = []
  
  selectedRecommendations.forEach(rec => {
    if (typeof rec === 'string') {
      // Legacy string format - assume moderate impact
      structuralRecs.push(rec)
    } else {
      const text = rec.text
      if (rec.impact === 'structural') {
        structuralRecs.push(text)
      } else {
        polishRecs.push(text)
      }
    }
  })

  const currentBeats = getSceneBeats(currentScene)
  const consolidationAnalysis = consolidateFor15s
    ? analyzeSceneFor15sConsolidation(currentScene, sceneIndex)
    : null
  const consolidationTargetBeats = consolidateFor15s
    ? (targetBeats ?? consolidationAnalysis?.targetBeats ?? currentBeats.length)
    : undefined

  // Build the revision instruction based on mode and depth
  let revisionInstruction = ''
  
  const depthGuidance = (consolidateFor15s
    ? {
        light: `CONSOLIDATE the scene's ${currentBeats.length} legacy beats into ~${consolidationTargetBeats} cohesive 15-second shots by absorbing redundant speaker micro-action beats into dialogue blocking and merging fragmented micro-action cuts. Preserve 100% of spoken meaning and plot turns.`,
        moderate: `REWRITE AND CONSOLIDATE this scene from ${currentBeats.length} legacy ~10s beats into ~${consolidationTargetBeats} cohesive 15-second shots while addressing any selected recommendations or notes. Absorb speaker micro-action beats into adjacent dialogue beats' blocking, merge consecutive same-speaker fragments (<= ${CONSOLIDATION_15S_MAX_WORDS_PER_SPOKEN_BEAT} words), and merge adjacent micro-action cuts — while preserving 100% of spoken meaning, alternating speaker turns, and plot progression. Stay at or under ${MAX_BEATS_PER_SCENE} beats whenever spoken turns allow.`,
        deep: `COMPLETELY RESTRUCTURE AND CONSOLIDATE this scene from ${currentBeats.length} legacy beats into ~${consolidationTargetBeats} rich 15-second cinematic shots. Transform pacing and staging for unhurried 15s takes while preserving every story turn and dramatic revelation. Stay at or under ${MAX_BEATS_PER_SCENE} beats whenever spoken turns allow.`,
      }
    : typeof targetBeats === 'number'
      ? {
          light: 'Make targeted polish edits. Keep the core structure and flow intact. Focus on wording refinements. Hold the beat count roughly where it is.',
          moderate: `REWRITE the scene to fully address each issue. Make substantive changes to dialogue, action, and flow—not just surface-level rewording. Add, remove, and reorder beats as needed. Where the story needs more room, work toward the ~${targetBeats}-beat target for this scene. If the composition needs more than ${MAX_BEATS_PER_SCENE} beats, return every beat; the system splits the overflow into the next scene.`,
          deep: `COMPLETELY RESTRUCTURE this scene. Rewrite from scratch if necessary to achieve the goals. Transform the dialogue, pacing, and visual storytelling. Do not be constrained by the original structure—reimagine how this scene should unfold. A restructure is free to depart from the original beat count: write to the ~${targetBeats}-beat target for this scene. If the composition needs more than ${MAX_BEATS_PER_SCENE} beats, return every beat; the system splits the overflow into the next scene. Do not compress the scene to stay under that limit.`,
        }
      : {
          light: 'Make targeted polish edits. Keep the core structure and flow intact. Focus on wording refinements. Hold the beat count roughly where it is.',
          moderate: `REWRITE the scene to fully address each issue. Make substantive changes to dialogue, action, and flow—not just surface-level rewording. Add, remove, and reorder beats as the story needs. Do not chase a beat-count target. If the composition needs more than ${MAX_BEATS_PER_SCENE} beats, return every beat; the system splits the overflow into the next scene.`,
          deep: `COMPLETELY RESTRUCTURE this scene. Rewrite from scratch if necessary to achieve the goals. Transform the dialogue, pacing, and visual storytelling. Do not be constrained by the original structure—reimagine how this scene should unfold. A restructure is free to depart from the original beat count. Coverage follows the story, not a quota. If the composition needs more than ${MAX_BEATS_PER_SCENE} beats, return every beat; the system splits the overflow into the next scene.`,
        })[revisionDepth]

  const storytellingPreservationBlock = consolidateFor15s
    ? `STORYTELLING & 15s CONSOLIDATION FIDELITY (MANDATORY):
- Preserve ALL narrative context, plot progression, character motivations, world-building, spoken meaning, and emotional stakes while consolidating from ${currentBeats.length} legacy beats down to ~${consolidationTargetBeats} cohesive 15-second shots.
- Never delete story-critical dialogue or revelations: consolidate by folding standalone speaker micro-action beats into adjacent dialogue beats' beatDirection, merging consecutive same-speaker short fragments (<= ${CONSOLIDATION_15S_MAX_WORDS_PER_SPOKEN_BEAT} words), and combining adjacent micro-action cuts in the same setup.
- Never merge two DIFFERENT speakers into one dialogue beat — keep alternating speaker exchanges as distinct dialogue beats.
- Beat count reduction IS expected here: actively consolidate redundant/fragmented beats toward ~${consolidationTargetBeats} beats (keeping <= ${MAX_BEATS_PER_SCENE} beats when spoken turns allow so the scene does not split unnecessarily).`
    : `STORYTELLING & NARRATIVE PRESERVATION (MANDATORY):
- Address each selected recommendation with substantive improvements while preserving ALL narrative context, plot progression, character motivations, world-building, and emotional stakes.
- Keep unaffected beats intact: beats that are not implicated by the selected recommendations should keep their existing beatId, dialogue, narration, and story detail. Do NOT gut, compress, or rewrite unaffected exchanges just to make the entire scene look different.
- Never make the scene light on storytelling: when replacing on-the-nose exposition with subtext or converting "telling" narration into visual action, ensure the audience still clearly understands what is happening, why it matters, and what is at stake. Never strip story-critical narration or dialogue without conveying that full narrative information through rich dialogue and action beats.
- Preserve or expand beat count (minimum ${currentBeats.length} beats): do NOT reduce the scene below its current ${currentBeats.length} beats or collapse multiple dialogue/story turns into fewer beats. If a recommendation asks to tighten a redundant moment, replace weak filler with stronger dramatic turns, character reactions, or visual storytelling beats so the scene retains at least ${currentBeats.length} beats and its full dramatic runtime.`
  
  const effectiveCustomInstruction =
    customInstruction.trim() ||
    (consolidateFor15s
      ? buildDefault15sConsolidationInstruction({
          currentBeatCount: currentBeats.length,
          targetBeats: consolidationTargetBeats ?? currentBeats.length,
        })
      : '')

  if (revisionMode === 'recommendations' && selectedRecommendations.length > 0) {
    const allRecs = [...structuralRecs, ...polishRecs]
    revisionInstruction = `REWRITE this scene to address these specific issues:

${allRecs.map((r, i) => `${i + 1}. ${r}`).join('\n')}

${depthGuidance}

For each recommendation, make the necessary STRUCTURAL or CONTENT changes on the affected beats. Do NOT make superficial rewording that leaves the underlying problem intact.

${storytellingPreservationBlock}`
  } else if (revisionMode === 'instruction' && effectiveCustomInstruction) {
    revisionInstruction = consolidateFor15s
      ? `${effectiveCustomInstruction}\n\n${depthGuidance}\n\n${storytellingPreservationBlock}`
      : `${effectiveCustomInstruction}\n\n${depthGuidance}`
  } else if (revisionMode === 'hybrid') {
    const allRecs = [...structuralRecs, ...polishRecs]
    revisionInstruction = `REWRITE this scene to address these issues:\n\n${allRecs.map((r, i) => `${i + 1}. ${r}`).join('\n')}\n\nAdditional instruction: ${effectiveCustomInstruction}\n\n${depthGuidance}\n\n${storytellingPreservationBlock}`
  } else {
    revisionInstruction = `Rewrite the scene for better storytelling and audience engagement.\n\n${depthGuidance}`
  }

  // Add preservation instructions
  const normalizedPreserve = normalizePreserveElements(preserveElements)
  const preserveInstructions = normalizedPreserve.map((element) => {
    switch (element) {
      case 'dialogueBeats':
        return 'Keep the existing dialogue lines unchanged'
      case 'actionBeats':
        return 'Keep the existing action/visual description and sound effects unchanged'
      case 'music':
        return 'Keep the existing music specification unchanged'
      case 'sceneDirection':
        return 'Keep the existing scene direction unchanged (do not rewrite blocking or camera notes)'
      case 'beatDirection':
        return 'Preserve each kept beat\'s existing beatDirection fields verbatim (castInFrame, shotType, cameraAngle, cameraMovement, blocking, emotion, gaze, keyProps, propInteraction, lightingAccent, frozenMoment, audioCue, transition); only add beatDirection for NEW beats'
      case 'beatFrames':
        return 'Do not alter storyboard frame references (handled separately after revision)'
      default:
        return ''
    }
  }).filter(Boolean).join('. ')

  const dialogueText = currentScene.dialogue?.map((d: any) => `${d.character}: ${d.line || d.text || ''}`).join('\n') || 'No dialogue'
  const characterNames = context.characters?.map((c: any) => c.name).join(', ') || 'No characters'
  const characterProfiles = formatCharacterProfiles(context.characters)
  const beatsText = formatBeatsForRevisionPrompt(currentBeats)
  const { scriptCraftBlock, storedFilmingStyle, storedScenes, boundAssetsBlock } =
    await loadProjectRevisionContext(projectId)
  const effectiveFilmingStyle = requestFilmingStyle ?? storedFilmingStyle
  const sceneGeography = effectiveFilmingStyle
    ? storedScenes.length > sceneIndex && sceneIndex >= 0
      ? analyzeScriptShotGeography(
          storedScenes.map((s, idx) => (idx === sceneIndex ? currentScene : s)),
          effectiveFilmingStyle
        )[sceneIndex] ?? null
      : analyzeSingleSceneGeography(
          currentScene,
          context.previousScene,
          sceneIndex,
          effectiveFilmingStyle
        )
    : null
  const filmingStyleBlock = buildFilmingStyleRevisionPromptBlock(
    effectiveFilmingStyle,
    sceneGeography
  )

    // ── Cache-aware prompt splitting ──
    // Cacheable context: scene data, formatting rules, dialogue tags, constraints
    // These are heavy content parts that remain stable during iterative revisions.
    const audienceContext = targetDemographic?.trim()
      ? `\nTARGET AUDIENCE:\n${targetDemographic.trim()}\nRewrite this scene so it resonates more strongly with this audience.\n\n`
      : ''

    const cacheableContext = `${audienceContext}CURRENT SCENE (structured beats timeline — edit this directly):
Heading: ${currentScene.heading || 'Untitled Scene'}

BEATS (${currentBeats.length} in the current scene${typeof targetBeats === 'number' ? `, target ${targetBeats}` : ''}; ordered timeline — keep beatId for kept/edited beats, omit for new beats, drop removed beats):
${beatsText}

Legacy flat fields (derived from beats — do not output these separately):
Scene Description: ${currentScene.visualDescription || 'No dedicated scene description'}
Action: ${currentScene.action || 'No action description'}
Narration: ${currentScene.narration || 'No narration'}
Dialogue:
${dialogueText}
Music: ${formatMusicForPrompt(currentScene.music)}
SFX: ${formatSfxForPrompt(currentScene.sfx)}

STORY CONTEXT:
${context.scriptTitle ? `Title: ${context.scriptTitle}` : ''}
${context.logline ? `Logline: ${context.logline}` : ''}

CHARACTERS (keep every rewritten line true to these):
${characterProfiles}
${boundAssetsBlock}
SURROUNDING SCENES (do not rewrite these — use them to keep continuity, avoid
repeating beats they already cover, and set up what comes next):
${formatNeighbourScene(context.previousScene, 'Previous Scene')}
${formatNeighbourScene(context.nextScene, 'Next Scene')}
${scriptCraftBlock}${filmingStyleBlock}
CRITICAL: Maintain EXACT character names from the character list (${characterNames}). Do not abbreviate or modify names.

WHAT SUBSTANTIVE REWRITING MEANS:
✓ RESTRUCTURE dialogue: reorder lines, combine redundant exchanges, split long speeches, add/remove beats
✓ REWRITE dialogue content: change what characters actually SAY, not just how they say it
✓ ADD subtext: replace on-the-nose dialogue with indirect, layered communication
✓ SHOW don't tell: replace narration explaining emotions with visual action beats
✓ CONDENSE or EXPAND: adjust scene pacing by adding or removing content
✓ TRANSFORM delivery: change a character's approach entirely (e.g., dismissive → subtly manipulative)

WHAT COSMETIC POLISHING IS (AVOID THIS):
✗ Keeping the same dialogue with slightly different words ("I understand" → "I appreciate")
✗ Keeping the same structure with minor adjective swaps
✗ Adding flourishes without changing substance
✗ Rewording narration that explains emotions instead of removing it

SCOPE GUARDRAILS - WHAT YOU CANNOT CHANGE:
✗ Do NOT introduce new named characters (existing characters may be deepened)
✗ Do NOT rewrite neighboring scenes
✗ Do NOT change this scene's plot function — keep the same story job this scene performs

You MAY add, remove, or reorder beats; expand character moments; clarify action; change line count; and deepen existing characters.

If the revision instructions require a new named character, a different plot outcome, or rewriting another scene, you must respond with an error JSON instead:
{
  "error": "OUT_OF_SCOPE",
  "message": "The requested changes require script-level edits. Please revise the script itself to: [explain what needs to change at script level]",
  "suggestion": "For scene-level improvements, try: [suggest appropriate scene-level changes]"
}

${DIALOGUE_PERFORMANCE_DIRECTION_RULES}

DIALOGUE NEGATIVE CONSTRAINTS (DO NOT DO THESE):
- ❌ Do NOT create dialogue lines that only contain stage directions without spoken words
- ❌ Do NOT put action/movement descriptions in the dialogue "line" field
- ❌ WRONG: {"character": "ALEX", "line": "[shaky breath] [Alex retrieves the cufflink]"} ← This is a stage direction, NOT dialogue!
- ❌ WRONG: {"character": "JOHN", "line": "[He walks to the door]"} ← This belongs in "action" field!
- ✅ CORRECT: {"character": "ALEX", "line": "[shaky breath, defeated] I found it... the cufflink."}
- ✅ CORRECT: Action description in "action" field + spoken words in dialogue "line"

If a character performs an action without speaking, put it in the "action" field, NOT as a dialogue entry.

REWRITE REQUIREMENTS:
1. Make SUBSTANTIVE changes that address the recommendations—not surface-level rewording
2. Use EXACT character names as provided - no abbreviations or variations
3. Keep the scene's role in the plot consistent with the overall script
4. RESTRUCTURE dialogue order, beats, and flow when needed to fix pacing issues
5. REPLACE on-the-nose dialogue with subtext-rich alternatives
6. CONVERT "telling" narration to "showing" through visual action beats
7. Make dialogue natural and character-appropriate with EMOTIONAL TAGS
8. The rewritten scene may be shorter OR longer than the original if that serves the story — ${
  consolidateFor15s
    ? `consolidate toward ~${consolidationTargetBeats} cohesive 15-second beats rather than preserving the legacy ${currentBeats.length}-beat count`
    : typeof targetBeats === 'number'
      ? `land near the ~${targetBeats}-beat target set for this scene rather than mirroring the original length`
      : 'let the story decide the length rather than mirroring the original or aiming at a beat count'
}

Output the REWRITTEN scene as JSON with this exact structure:
{
  "beats": [
    {
      "beatId": "existing-id",
      "kind": "action",
      "actionDescription": "Visual beat description",
      "beatDirection": {"castInFrame": [], "coveragePurpose": "pay off the journal in her hand", "lensEnergy": "handheld drift that settles", "spatialRelationship": "journal large in the foreground, door soft behind", "cameraMovement": "handheld drift", "blocking": "one-clause blocking", "gaze": "toward the door", "keyProps": ["Water-damaged leather journal"], "propInteraction": "grip in left hand", "frozenMoment": "One-sentence still.", "audioCue": "core thrum swells", "transition": "CUT"}
    },
    {
      "beatId": "existing-id",
      "kind": "dialogue",
      "character": "CHARACTER NAME",
      "line": "[emotion] One sentence of dialogue",
      "voiceDirection": "1-2 sentences of actor-facing direction for this take.",
      "beatDirection": {"castInFrame": ["CHARACTER NAME"], "coveragePurpose": "isolate the confession", "lensEnergy": "hold", "spatialRelationship": "clean single on speaker, off-camera eyeline", "blocking": "speaker leans forward, shoulders squared", "emotion": "guarded honesty", "gaze": "angled slightly off-camera", "frozenMoment": "Speaker mid-word.", "transition": "CUT"}
    },
    {
      "kind": "narration",
      "character": "NARRATOR",
      "line": "[calm] Narration line",
      "beatDirection": {"castInFrame": [], "coveragePurpose": "hold the place under the narration", "lensEnergy": "slow drift", "spatialRelationship": "landscape fills the frame, no people", "cameraMovement": "slow drift", "blocking": "on-screen subject continues silent action", "frozenMoment": "Landscape hold under narration.", "transition": "CUT"}
    }
  ],
  "music": "Music specification or empty string",
  "sfx": ["Sound effect 1", "Sound effect 2"]
}

${
  consolidateFor15s
    ? build15sBeatConsolidationPromptBlock({
        currentBeatCount: currentBeats.length,
        targetBeats: consolidationTargetBeats ?? currentBeats.length,
        maxBeats: MAX_BEATS_PER_SCENE,
      })
    : typeof targetBeats === 'number'
      ? buildRevisionBeatVolumeBlock(targetBeats)
      : `COVERAGE (STORY DECIDES LENGTH):
• Write as many beats as the scene needs to land. Do not aim for a beat count and do not cut the scene to look shorter.
• Never condense, shorten, or paraphrase quoted dialogue. A long line continues across later beats.
• Each beat needs a cinematic reason: coveragePurpose, lensEnergy, and spatialRelationship. A shot scale is optional.
• Intervening action beats only when they add NEW visual information.`
}

STRUCTURED BEATS RULES:
- Return the FULL ordered beats[] array for the revised scene (${
  consolidateFor15s
    ? `consolidate from ${currentBeats.length} legacy beats down to ~${consolidationTargetBeats} cohesive 15-second beats; keep <= ${MAX_BEATS_PER_SCENE} beats whenever dialogue turns allow`
    : typeof targetBeats === 'number'
      ? `~${targetBeats} beats is the target for this scene; if the composition exceeds ${MAX_BEATS_PER_SCENE} beats, return every beat and the system splits the overflow into the next scene`
      : 'as many beats as the story needs; if that exceeds the technical per-scene limit, return every beat and the system splits the overflow into the next scene'
}).
- Keep beatId for beats you keep or edit; omit beatId for new beats; remove beats that should be deleted.
- Every beat MUST include a complete, production-ready "beatDirection" object with coveragePurpose, lensEnergy, spatialRelationship, castInFrame, shotType, cameraAngle, cameraMovement, blocking, frozenMoment (a concrete 1-sentence start-frame visual description), and transition (one of CUT|CONTINUE|DISSOLVE|FADE|MATCH_CUT), plus emotion and gaze when castInFrame is non-empty, keyProps (subset of scene Key Props) and propInteraction when props are handled, lightingAccent, and audioCue.
- "castInFrame" is REQUIRED on every beat and is the only thing that decides who appears on camera: the character names visible in THIS beat, spelled as in the scene's character list, or [] for a frame with no people in it. Never NARRATOR. Omit emotion and gaze when castInFrame is [].
- Enforce shot-to-shot continuity and polish across all beats in the scene: maintain consistent spatial axis/eyelines, carry prop, wardrobe, and posture state forward into subsequent shots without redundant re-actions, and ensure every shot's beatDirection is complete so no secondary Shot Direction pass is needed.
- When you keep a beat verbatim and its existing beatDirection is already complete, you MAY reuse its prior beatDirection unchanged. When a kept beat lacks complete beatDirection fields (such as frozenMoment, shotType, or blocking) or when you rewrite a beat, author complete beatDirection fields matching the beat content.
- ${
  consolidateFor15s
    ? `1–2 natural sentences per spoken line (target ~14–22 words, max ~${CONSOLIDATION_15S_MAX_WORDS_PER_SPOKEN_BEAT} words so a 15-second clip breathes naturally).`
    : 'One sentence per spoken line (dialogue/narration).'
}
- Do NOT emit sceneDirection, storyboard images, or frame URLs.
- Action beats use kind "action" with actionDescription only.
- Dialogue beats use kind "dialogue" with character + line.
- Narration beats use kind "narration" with character "NARRATOR" unless narrator is already a dialogue character.
- Intervening action beats must add NEW visual information (insert, cutaway, geography, non-speaker reaction) — do NOT clone the speaker's blocking from an adjacent dialogue beat into a separate action frame.
- When instructions name Shot N or Beat N, edit that numbered shot (and its beatDirection) to restore continuity. Carry prop, wardrobe, and spatial state forward into later shots — do not re-pick-up an object a character already holds, and do not reset blocking that the previous shot established.

${buildPolicySafePhrasingRules()}

REMEMBER: ALL dialogue/narration lines must include compact [emotion] tags at the beginning AND a voiceDirection acting brief.

CRITICAL SUCCESS CRITERIA:
- A successful rewrite will have DIFFERENT dialogue content, not just different wording
- A successful rewrite will have STRUCTURAL changes (line order, beat placement, etc.)
- ${
  consolidateFor15s
    ? `15s consolidation MUST reduce redundant micro-beats (targeting ~${consolidationTargetBeats} beats from ${currentBeats.length}) by folding speaker micro-actions into dialogue beats and merging adjacent micro-cuts while keeping 100% of spoken meaning and dramatic turns`
    : `If the recommendation says "condense" the affected beats should carry FEWER or tighter dialogue lines — condensing tightens the writing inside beats, it is not an instruction to cut the scene's beat count`
}
- If the recommendation says "add subtext" the result should have INDIRECT dialogue
- Do NOT return a scene that could be described as "the same with minor polish"`

    // User delta: only the revision instruction changes between iterative calls
    const userPrompt = `REWRITE INSTRUCTIONS:
${revisionInstruction}

BEAT COUNT: this scene currently has ${currentBeats.length} beats. ${
      consolidateFor15s
        ? `15s BEAT CONSOLIDATION IS ACTIVE: refactor these ${currentBeats.length} legacy ~10s beats down to ~${consolidationTargetBeats} cohesive 15-second shots (keeping total beats <= ${MAX_BEATS_PER_SCENE} whenever alternating speaker turns allow so the scene stays whole without splitting). Absorb standalone speaker micro-action beats into dialogue beats' beatDirection and merge adjacent micro-cuts — while preserving 100% of dialogue meaning, distinct speaker turns, and plot points.`
        : typeof targetBeats === 'number'
          ? `The target is ~${targetBeats}. ${MAX_BEATS_PER_SCENE} beats is a technical per-scene limit, not a reason to cut: if the honest composition runs past it, keep writing and the system splits the overflow into the next scene. ${
              currentBeats.length < targetBeats
                ? 'It sits under the target, so treat that gap as room you are free to use — not a length to preserve.'
                : currentBeats.length > targetBeats
                  ? 'It sits over the target. Change what the beats contain. Remove a beat only when it adds nothing an audience will feel. Do not trim the scene to fit a number.'
                  : 'It is already at the target, so change what the beats contain. Add or remove beats only when the story needs it.'
            }`
          : `Story decides the length. Do not pad toward a number and do not cut beats just to make the scene shorter. Maintain at least the current ${currentBeats.length} beats so the scene does not lose narrative weight or runtime. If the composition exceeds the technical per-scene limit, keep writing; the system splits the overflow into the next scene.`
    }

${preserveInstructions ? `PRESERVATION REQUIREMENTS: ${preserveInstructions}` : ''}
${languageBlock}
Now rewrite the scene following all the rules, constraints, and formatting requirements provided in the context above.${strictJsonPromptSuffix}`

    // System instruction for the screenwriter persona
    const systemInstruction = `You are a professional screenwriter REWRITING a scene. Your task is to make SUBSTANTIVE changes—not cosmetic polishing. When recommendations call for change, CHANGE THE ACTUAL CONTENT, not just the wording. You are creatively unbound. Compose the exact number of shots necessary to seamlessly illustrate the scene. If that composition exceeds ${MAX_BEATS_PER_SCENE} beats, return every beat; the system splits the overflow into sequential scenes that share cast, location, time of day, and environment.`

    const revisionModel = getGeminiTextModel('pro')
    console.log(`[Scene Revision] Calling ${revisionModel} (cache-aware, zone: script_doctor)...`)
    const _startTime = Date.now()
    const result = await generateTextCacheAware(userPrompt, {
      cacheZone: 'script_doctor',
      sceneflowProjectId: projectId,
      systemInstruction,
      cacheContextParts: [{ text: cacheableContext }],
      model: revisionModel,
      temperature: 0.7,
      // On Gemini 3 the thinking budget shares maxOutputTokens. A composition
      // that needs a scene split carries beatDirection on every beat, so the
      // JSON has to fit the full unbound beat list before the server splits it.
      maxOutputTokens: 65536,
      thinkingLevel: 'medium',
      responseMimeType: 'application/json',
      timeoutMs: 110000,
      maxRetries: 1,
      maxRetryAfterMs: 12000,
      cacheTtlMinutes: 60
    })

    if (result.usedCache) {
      console.log('[Scene Revision] ✅ Used cached context, cache:', result.cacheEntry?.cacheId)
    } else {
      console.log('[Scene Revision] Cache not used (first call or below threshold)')
    }

    // Fire-and-forget cache observability
    logCacheEvent({
      zone: 'script_doctor',
      projectId,
      cacheHit: result.usedCache ?? false,
      cacheId: result.cacheEntry?.cacheId,
      model: result.modelId ?? revisionModel,
      usageMetadata: result.usageMetadata,
      taskType: 'scene_revision',
      duration: Date.now() - _startTime,
      success: true,
    }).catch(() => {})


  console.log('[Scene Revision] Response received, finishReason:', result.finishReason, 'length:', result.text?.length || 0)

  if (result.downgraded) {
    console.error(
      `[Scene Revision] Ran on ${result.modelId} after falling back from ${result.requestedModelId}`
    )
  }

  if (result.finishReason === 'SAFETY') {
    throw new Error('Scene revision blocked by safety filters. Try rephrasing your direction.')
  }
  if (result.finishReason === 'MAX_TOKENS') {
    throw new Error('Scene revision response was truncated. Try a shorter direction or fewer changes at once.')
  }

  const revisedText = result.text
  if (!revisedText) {
    throw new Error('No revised scene generated from Gemini')
  }

  let parsed: any
  try {
    parsed = safeParseJsonFromText(revisedText)
  } catch (parseError) {
    console.error('[Scene Revision] JSON parse error:', parseError)
    throw new Error(
      'Failed to parse revised scene from AI response. Try again or simplify your direction.'
    )
  }

  if (parsed?.error === 'OUT_OF_SCOPE') {
    throw new Error(
      typeof parsed.message === 'string'
        ? parsed.message
        : 'The requested changes are outside scene-level edit scope.'
    )
  }

  const shouldSkipDirectionHash =
    revisionDepth !== 'light' && !normalizedPreserve.includes('sceneDirection')

  if (isStructuredRevisionResponse(parsed)) {
    console.log(
      `[Scene Revision] Using structured beats response: ${currentBeats.length} beats in, ${parsed.beats.length} out (target ${targetBeats}, split above ${MAX_BEATS_PER_SCENE}, depth ${revisionDepth}${consolidateFor15s ? `, consolidate15s=${consolidationTargetBeats}` : ''})`
    )
    const finalized = finalizeStructuredRevisedScene(
      parsed,
      currentScene,
      preserveElements,
      context,
      { revisionDepth, targetBeats, skipDirectionHash: shouldSkipDirectionHash }
    )
    if (consolidateFor15s) {
      delete finalized.navigationSecondsPerBeat
    }
    return attachCoGeneratedSceneDirection({
      finalizedScene: finalized,
      currentScene,
      context,
      sceneIndex,
      preserveElements,
      filmingStyle: effectiveFilmingStyle,
      skipDirection: true,
    })
  }

  console.warn('[Scene Revision] Structured beats missing — falling back to flat-field merge')
  const finalized = finalizeFlatRevisedScene(
    parsed,
    currentScene,
    preserveElements,
    context,
    { revisionDepth, targetBeats, skipDirectionHash: shouldSkipDirectionHash }
  )
  if (consolidateFor15s) {
    delete finalized.navigationSecondsPerBeat
  }
  return attachCoGeneratedSceneDirection({
    finalizedScene: finalized,
    currentScene,
    context,
    sceneIndex,
    preserveElements,
    filmingStyle: effectiveFilmingStyle,
    skipDirection: true,
  })
}
