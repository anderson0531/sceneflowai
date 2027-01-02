import { NextRequest, NextResponse } from 'next/server'
import { QueryTypes } from 'sequelize'
import { sequelize } from '../../../../config/database'
import { isDemoProjectId } from '@/lib/demo/uiSandboxProject'
import { withTimeout } from '@/lib/utils/retry'
import { generateTextCacheAware } from '@/lib/vertexai/gemini'
import { GEMINI_PRODUCT_MODELS, getGeminiTextModel } from '@/lib/config/modelConfig'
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
  buildBeatDirectionKlingLaneFieldRules,
  buildScriptKlingActionEscalationBlock,
} from '@/lib/script/klingActionDirectives'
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

// Pro-tier revision with fallback ladder fits cleanly inside the 300s Vercel limit.
export const maxDuration = 300
export const runtime = 'nodejs'

const REVISION_DB_CONTEXT_TIMEOUT_MS = 8_000
/** Leave a 45s cushion for finalization and clean HTTP error JSON before Vercel's 300s SIGKILL. */
const REVISION_ROUTE_SOFT_DEADLINE_MS = 255_000
const REVISION_PRIMARY_TIMEOUT_MS = 95_000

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

interface ProjectRevisionContext {
  loaded: boolean
  sourceLocale?: string
  seriesId?: string
  scriptCraftBlock: string
  storedFilmingStyle: GlobalFilmingStyle | null
  storedScenes: Array<Record<string, unknown>>
  boundAssetsBlock: string
}

interface ProjectedRevisionContextRow {
  series_id?: string | null
  source_locale?: string | null
  ft_script_craft?: unknown
  ft_script_craft_notes?: string | null
  selected_treatment_id?: string | null
  treatment_variants?: Array<{ id?: string; scriptCraft?: unknown; scriptCraftNotes?: unknown }> | null
  filming_style?: unknown
  location_refs?: Array<Record<string, any>> | null
  object_refs?: Array<Record<string, any>> | null
  scene_headings?: Array<Record<string, unknown>> | null
}

/**
 * Single projected SQL read for scene-revision context (typically <3 KB over the wire
 * instead of detoasting multi-MB `metadata` including `visionPhase.production` twice).
 * Bounded by `REVISION_DB_CONTEXT_TIMEOUT_MS` so DB contention can never steal the
 * Gemini time budget.
 */
async function loadProjectRevisionContext(projectId: string): Promise<ProjectRevisionContext> {
  const empty: ProjectRevisionContext = {
    loaded: false,
    scriptCraftBlock: '',
    storedFilmingStyle: null,
    storedScenes: [],
    boundAssetsBlock: '',
  }
  if (!projectId || projectId.startsWith('new-project') || isDemoProjectId(projectId)) {
    return empty
  }
  try {
    const rows = await withTimeout(
      sequelize.query<ProjectedRevisionContextRow>(
        `
        SELECT
          series_id,
          metadata->'i18n'->>'sourceLocale' AS source_locale,
          metadata->'filmTreatmentVariant'->'scriptCraft' AS ft_script_craft,
          metadata->'filmTreatmentVariant'->>'scriptCraftNotes' AS ft_script_craft_notes,
          metadata->>'selectedTreatmentId' AS selected_treatment_id,
          CASE
            WHEN metadata->'filmTreatmentVariant' IS NOT NULL THEN NULL
            ELSE (
              SELECT jsonb_agg(
                jsonb_build_object(
                  'id', elem->>'id',
                  'scriptCraft', elem->'scriptCraft',
                  'scriptCraftNotes', elem->>'scriptCraftNotes'
                )
                ORDER BY ord
              )
              FROM jsonb_array_elements(
                CASE
                  WHEN jsonb_typeof(metadata->'treatmentVariants') = 'array'
                    THEN metadata->'treatmentVariants'
                  ELSE '[]'::jsonb
                END
              ) WITH ORDINALITY AS tv(elem, ord)
            )
          END AS treatment_variants,
          COALESCE(metadata->'visionPhase'->'filmingStyle', metadata->'filmingStyle') AS filming_style,
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'location', elem->>'location',
                'name', elem->>'name',
                'description', left(COALESCE(elem->>'description', ''), 120),
                'atmosphere', left(COALESCE(elem->>'atmosphere', ''), 120)
              )
              ORDER BY ord
            )
            FROM jsonb_array_elements(
              CASE
                WHEN jsonb_typeof(metadata->'visionPhase'->'references'->'locationReferences') = 'array'
                  THEN metadata->'visionPhase'->'references'->'locationReferences'
                ELSE '[]'::jsonb
              END
            ) WITH ORDINALITY AS t(elem, ord)
            WHERE ord <= 12
          ) AS location_refs,
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'name', elem->>'name',
                'description', left(COALESCE(elem->>'description', ''), 120)
              )
              ORDER BY ord
            )
            FROM jsonb_array_elements(
              CASE
                WHEN jsonb_typeof(metadata->'visionPhase'->'references'->'objectReferences') = 'array'
                  THEN metadata->'visionPhase'->'references'->'objectReferences'
                ELSE '[]'::jsonb
              END
            ) WITH ORDINALITY AS t(elem, ord)
            WHERE ord <= 14
          ) AS object_refs,
          (
            SELECT jsonb_agg(jsonb_build_object('heading', elem->'heading') ORDER BY ord)
            FROM jsonb_array_elements(
              CASE
                WHEN jsonb_typeof(metadata->'visionPhase'->'script'->'script'->'scenes') = 'array'
                  THEN metadata->'visionPhase'->'script'->'script'->'scenes'
                WHEN jsonb_typeof(metadata->'visionPhase'->'script'->'scenes') = 'array'
                  THEN metadata->'visionPhase'->'script'->'scenes'
                ELSE '[]'::jsonb
              END
            ) WITH ORDINALITY AS s(elem, ord)
          ) AS scene_headings
        FROM projects
        WHERE id = :id
        LIMIT 1
        `,
        { replacements: { id: projectId }, type: QueryTypes.SELECT }
      ),
      REVISION_DB_CONTEXT_TIMEOUT_MS,
      'Scene Revision DB context'
    )
    const row = rows[0]
    if (!row) return { ...empty, loaded: true }

    const hasFoundation =
      (row.ft_script_craft !== undefined && row.ft_script_craft !== null) ||
      Boolean(row.ft_script_craft_notes)
    const variants = Array.isArray(row.treatment_variants) ? row.treatment_variants : []
    const fromVariants =
      variants.find((item) => item && item.id === row.selected_treatment_id) || variants[0]
    const treatment = hasFoundation
      ? { scriptCraft: row.ft_script_craft, scriptCraftNotes: row.ft_script_craft_notes }
      : fromVariants

    const storedScenes = Array.isArray(row.scene_headings) ? row.scene_headings : []
    const locRefs = Array.isArray(row.location_refs) ? row.location_refs : []
    const objRefs = Array.isArray(row.object_refs) ? row.object_refs : []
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
      loaded: true,
      sourceLocale: typeof row.source_locale === 'string' && row.source_locale.trim() ? row.source_locale.trim() : undefined,
      seriesId: typeof row.series_id === 'string' && row.series_id.trim() ? row.series_id.trim() : undefined,
      scriptCraftBlock: buildScriptCraftPromptBlock(
        treatment as { scriptCraft?: unknown; scriptCraftNotes?: unknown }
      ),
      storedFilmingStyle: readFilmingStyleFromMetadata({ filmingStyle: row.filming_style }),
      storedScenes,
      boundAssetsBlock,
    }
  } catch (error) {
    console.warn('[Scene Revision] Could not load Blueprint scriptCraft / filmingStyle:', error)
    return empty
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
  const requestStartedAt = Date.now()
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

    // Single lightweight projected DB lookup (<= 8s cap) shared by story locale
    // resolution and prompt context — eliminates two duplicate full-row TOAST reads.
    const projectContext = await loadProjectRevisionContext(projectId)

    // The instruction arrives in the creator's language and the rewrite replaces
    // dialogue and narration wholesale, so the revision has to come back in the
    // language the script is written in.
    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, {
      ...(projectContext.sourceLocale ? { explicit: projectContext.sourceLocale } : {}),
      ...(projectContext.seriesId ? { seriesId: projectContext.seriesId } : {}),
      projectId: undefined,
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
      projectContext,
      requestStartedAt,
      signal: req.signal,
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
    if (req.signal?.aborted || error?.name === 'AbortError') {
      console.log('[Scene Revision] Request cancelled by client')
      return NextResponse.json(
        { error: 'Scene revision cancelled', code: 'cancelled' },
        { status: 499 }
      )
    }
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
  projectContext,
  requestStartedAt = Date.now(),
  signal,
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
  projectContext?: ProjectRevisionContext
  requestStartedAt?: number
  signal?: AbortSignal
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
- Beat count serves the dramatic arc: when a recommendation calls to tighten sagging pacing or cut filler, remove dead beats cleanly so tension rises; when a recommendation calls to expand a rushed turn or add a reaction/establishing beat, add beats freely without padding.`
  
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
        return 'Preserve each kept beat\'s existing beatDirection fields verbatim (omit beatDirection on kept beats matching an existing beatId — the server restores it verbatim; only emit beatDirection for NEW beats)'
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
    projectContext ?? (await loadProjectRevisionContext(projectId))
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

    // Avoid duplicating the entire dialogue/action/narration corpus when structured beats[]
    // already carry every line and direction — cuts input tokens on 15–25+ beat scenes.
    const sceneAudioAndFallbackBlock =
      currentBeats.length > 0
        ? `Scene Audio & Overview (do not output flat action/dialogue separately):
Scene Description: ${currentScene.visualDescription || 'No dedicated scene description'}
Music: ${formatMusicForPrompt(currentScene.music)}
SFX: ${formatSfxForPrompt(currentScene.sfx)}`
        : `Legacy flat fields (derived from beats — do not output these separately):
Scene Description: ${currentScene.visualDescription || 'No dedicated scene description'}
Action: ${currentScene.action || 'No action description'}
Narration: ${currentScene.narration || 'No narration'}
Dialogue:
${dialogueText}
Music: ${formatMusicForPrompt(currentScene.music)}
SFX: ${formatSfxForPrompt(currentScene.sfx)}`

    const cacheableContext = `${audienceContext}CURRENT SCENE (structured beats timeline — edit this directly):
Heading: ${currentScene.heading || 'Untitled Scene'}

BEATS (${currentBeats.length} in the current scene${typeof targetBeats === 'number' ? `, target ${targetBeats}` : ''}; ordered timeline — keep beatId for kept/edited beats, omit for new beats, drop removed beats):
${beatsText}

${sceneAudioAndFallbackBlock}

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
  "musicCues": [
    {"beatStart": 1, "beatEnd": 2, "intent": "rising dread before the reveal", "motif": "Optional Score Bible leitmotif", "description": "Cinematic orchestral score, ominous mood, low strings and pulse, slow tempo", "entry": "fade", "exit": "hard", "phases": [{"beatOffset": 0, "role": "tension_bed", "direction": "sparse low cello drone"}, {"beatOffset": 1, "role": "turn_swell", "direction": "swelling strings cutting to silence"}]}
  ],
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
- ${
  normalizedPreserve.includes('beatDirection')
    ? 'PRESERVE BEAT DIRECTION ACTIVE: For every kept beat (matching an existing beatId), OMIT "beatDirection" — the server restores the original beatDirection verbatim. Only emit "beatDirection" on NEW beats.'
    : 'When you keep a beat verbatim (unchanged content, non-deep rewrite) and its existing beatDirection already has frozenMoment, shotType, and blocking, OMIT "beatDirection" so the server preserves it verbatim and keeps output compact. When a kept beat lacks complete beatDirection fields, or when you rewrite, merge/consolidate, or add a beat, author a crisp, complete beatDirection (1 concise phrase per field; omit null or empty optional fields).'
}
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

${buildScriptKlingActionEscalationBlock()}

KLING BEAT DIRECTION FIELDS (when creating or upgrading [Action / Kling 4.5] or [Creative / Kling] beats):
${buildBeatDirectionKlingLaneFieldRules()}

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
          : `Story decides the length. Do not pad toward a number and do not strip dramatic substance — tighten filler beats when recommendations ask to sharpen pacing, and expand turns or reactions when recommendations ask for deeper resonance. If the composition exceeds the technical per-scene limit, keep writing; the system splits the overflow into the next scene.`
    }

${preserveInstructions ? `PRESERVATION REQUIREMENTS: ${preserveInstructions}` : ''}
${languageBlock}
Now rewrite the scene following all the rules, constraints, and formatting requirements provided in the context above.${strictJsonPromptSuffix}`

    // System instruction for the screenwriter persona
    const systemInstruction = `You are a professional screenwriter REWRITING a scene. Your task is to make SUBSTANTIVE changes—not cosmetic polishing. When recommendations call for change, CHANGE THE ACTUAL CONTENT, not just the wording. You are creatively unbound. Compose the exact number of shots necessary to seamlessly illustrate the scene. If that composition exceeds ${MAX_BEATS_PER_SCENE} beats, return every beat; the system splits the overflow into sequential scenes that share cast, location, time of day, and environment.`

    // Empirical Vertex benchmarks show `gemini-4-neon` exceeds 45-110s when emitting
    // 14+ dense beatDirection JSON objects, whereas `gemini-4-hydrogen` (Gen-4 fast)
    // completes a full 15-beat JSON rewrite in ~35s. Keep standard scenes on Neon Pro
    // and route high-volume / 15s consolidation scenes to Gen-4 Hydrogen directly.
    const useHighThroughputGen4 = consolidateFor15s || currentBeats.length >= 14
    const revisionModel = useHighThroughputGen4
      ? GEMINI_PRODUCT_MODELS.gen4Fast
      : getGeminiTextModel('pro')
    const revisionThinkingLevel: 'low' | 'medium' =
      revisionDepth === 'light' || useHighThroughputGen4
        ? 'low'
        : 'medium'
    const elapsedBeforeLlmMs = Date.now() - requestStartedAt
    const totalLlmBudgetMs = Math.max(
      45_000,
      REVISION_ROUTE_SOFT_DEADLINE_MS - elapsedBeforeLlmMs
    )
    const primaryTimeoutMs = Math.min(REVISION_PRIMARY_TIMEOUT_MS, totalLlmBudgetMs)
    console.log(
      `[Scene Revision] Calling ${revisionModel} (cache-aware, zone: script_doctor, beats=${currentBeats.length}, depth=${revisionDepth}, thinking=${revisionThinkingLevel}, timeout=${primaryTimeoutMs}ms, totalBudget=${totalLlmBudgetMs}ms)...`
    )
    const _startTime = Date.now()
    const result = await generateTextCacheAware(userPrompt, {
      cacheZone: 'script_doctor',
      sceneflowProjectId: projectId,
      systemInstruction,
      cacheContextParts: [{ text: cacheableContext }],
      model: revisionModel,
      temperature: 0.7,
      // On Gemini 3/4 the thinking budget shares maxOutputTokens. A composition
      // that needs a scene split carries beatDirection on every beat, so the
      // JSON has to fit the full unbound beat list before the server splits it.
      maxOutputTokens: 65536,
      thinkingLevel: revisionThinkingLevel,
      responseMimeType: 'application/json',
      timeoutMs: primaryTimeoutMs,
      totalTimeoutMs: totalLlmBudgetMs,
      maxRetries: 1,
      maxRetryAfterMs: 12000,
      cacheTtlMinutes: 60,
      ...(signal ? { signal } : {}),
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
      skipDirection: revisionDepth !== 'deep',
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
    skipDirection: revisionDepth !== 'deep',
  })
}
