import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { resolveCreatorCreditForSession } from '@/lib/user/creatorCredit'
import { strictJsonPromptSuffix, safeParseJsonFromText } from '@/lib/safeJson'
import { analyzeDuration, normalizeDuration } from '@/lib/treatment/duration'
import { buildTreatmentPrompt } from '@/lib/treatment/prompts'
import {
  type ContentIntent,
  resolveBlueprintProductionFormat,
  resolveContentIntentFromMetadata,
  resolveProductionFormat,
} from '@/lib/content/contentIntent'
import { getSeriesProductionProfile } from '@/config/series/productionFormats'
import { autoDetectFilmStructure } from '@/lib/treatment/filmStructure'
import { getGeminiProductModel } from '@/lib/config/modelConfig'
import { BEAT_STRUCTURES, type BeatStructureKey } from '@/lib/treatment/structures'
import { repairTreatment } from '@/lib/treatment/validate'
import {
  DEFAULT_ART_STYLE,
  DEFAULT_ASPECT_RATIO,
  getArtStylePresetName,
  isBlueprintAspectRatio,
  resolveVariantArtStyle,
} from '@/lib/treatment/blueprintFoundation'
import { generateText } from '@/lib/vertexai/gemini'
import { resolveFilmScoreBible } from '@/lib/audio/scoreBible'
import { resolveStoryLocale, resolveExistingContentStoryLocale } from '@/i18n/server/storyLocale'
import { loadContinuityContextForProject } from '@/lib/series/continuityContext'
import { bindTreatmentToLibrary, type SeriesLibraryLock } from '@/lib/series/bindLibraryAssets'
import { extractFallbackPropsFromSceneDescriptions } from '@/lib/blueprint/blueprintContinuity'
import { DEFAULT_BLUEPRINT_TONE } from '@/lib/blueprint/regenerateDefaults'
import { loadProjectReferenceCatalog } from '@/lib/referenceLibrary/catalogLoader'
import { formatReferenceCatalogForPrompt } from '@/lib/referenceLibrary/projection'
import { loadBlueprintARFromMetadata, type AudienceDefinition } from '@/lib/types/audienceResonance'
import { enforceEnsembleFamilyConsistency } from '@/lib/character/characterFamily'
import { sanitizeBlueprintCharactersAndBeats } from '@/lib/character/ageStageContinuity'
import { enforceNameEntropyOnTreatment } from '@/lib/character/nameEntropyGuard'
import { attachContinuityManifestToTreatment } from '@/lib/blueprint/continuityManifest'
import {
  buildCreativeEntropySeed,
  formatEntropyDirectiveBlock,
  isSparseSynopsis,
  loadRecentUserCharacterNames,
} from '@/lib/treatment/creativeEntropy'
import {
  auditFirstTakeReadiness,
  runShowrunnerPreCompilation,
  type ShowrunnerPitchTake,
} from '@/lib/treatment/showrunnerPipeline'
import { isAdminEmail } from '@/lib/adminUtils'
import {
  buildCharacterLocalizationPromptBlock,
  composeStandingAppearanceFromAttributes,
  inferLocaleDefaultEthnicityHint,
  isMinimalAppearanceDescription,
} from '@/lib/character/characterIntelligence'
import Project from '@/models/Project'
import {
  buildProductionStrategyPromptBlock,
  normalizeProductionStrategy,
  resolveProductionStrategyFromMetadata,
  type ProductionStrategyProfile,
} from '@/lib/production/productionStrategy'

// Vercel function configuration - must match vercel.json
export const maxDuration = 300 // 5 minutes for complex Blueprint generation

interface FilmTreatmentRequest {
  input: string
  coreConcept?: {
    input_title: string
    input_synopsis: string
    core_themes: string[]
    narrative_structure: string
  }
  targetAudience?: string
  keyMessage?: string
  tone?: string
  genre?: string
  duration?: number
  platform?: string
  format?: string
  contentIntent?: ContentIntent
  targetMinutes?: number  // Legacy, kept for backward compatibility
  // 'auto' (or omitted) means advisory-only scope: the story/illustration
  // decides its own length and beats are NOT rescaled to a fixed target.
  filmType?: 'auto'|'micro_short'|'short_film'|'featurette'|'feature_length'|'epic'
  rigor?: 'fast'|'balanced'|'thorough'
  beatStructure?: BeatStructureKey
  variants?: number // default 1 when explicit settings, else 3
  userName?: string  // User's name for "Created By" field
  hasExplicitSettings?: boolean
  /** Language the treatment should be authored in; resolved server-side if omitted. */
  storyLocale?: string
  projectId?: string
  seriesId?: string
  /** 'auto' (default) runs Showrunner Room stages 1-2 for sparse fiction inputs; 'skip' compiles directly */
  firstTakeMode?: 'auto' | 'skip'
  /** Optional Stage 1 Director's Take selected interactively by the creator */
  chosenTake?: ShowrunnerPitchTake
  /** Optional unified creator production strategy (Full Motion, Smart 4K Express, AI Hybrid, Live Studio + AI Hybrid). */
  productionStrategy?: ProductionStrategyProfile
  /** Dev-only: override thinking budget for A/B validation (NODE_ENV=development only) */
  debugThinkingBudget?: number
}

type RigorMode = 'fast' | 'balanced' | 'thorough'

/**
 * The treatment JSON carries character_descriptions (19 fields per character),
 * scene_descriptions, and the beat sheet. At the 8192 default the response was
 * cut off before `beats`, which parses cleanly but arrives empty.
 */
const TREATMENT_MAX_OUTPUT_TOKENS = 16384

function getThinkingBudgetForRigor(rigor: RigorMode): number {
  switch (rigor) {
    case 'fast': return 0
    case 'balanced': return 256
    case 'thorough':
    default: return 1024
  }
}

function resolveThinkingBudget(rigor: RigorMode, debugOverride?: number): number {
  if (process.env.NODE_ENV === 'development' && debugOverride !== undefined) {
    return debugOverride
  }
  return getThinkingBudgetForRigor(rigor)
}

function shouldUseSyntheticCoreConcept(
  rigor: RigorMode,
  genre?: string,
  tone?: string,
  targetAudience?: string,
  hasExplicitSettings?: boolean
): boolean {
  if (!genre || !tone) return false
  const allThreeSettings = !!(genre && tone && targetAudience)
  if (rigor === 'fast') return true
  if (rigor === 'balanced') return allThreeSettings
  // thorough: synthetic when user provided full explicit settings
  return !!hasExplicitSettings && allThreeSettings
}

interface FilmTreatmentItem {
  // Legacy minimal fields (backward-compatible)
  film_treatment: string
  visual_style: string
  tone_description: string
  target_audience: string

  // Structured attributes
  title?: string
  logline?: string
  genre?: string
  /** Production format shown as "Format", e.g. podcast or education. */
  format?: string
  /** Runtime string, despite the name. Kept for the duration consumers. */
  format_length?: string
  author_writer?: string
  date?: string

  synopsis?: string
  setting?: string
  protagonist?: string
  antagonist?: string
  act_breakdown?: {
    act1?: string
    act2?: string
    act3?: string
  }

  tone?: string
  style?: string
  themes?: string[] | string
  mood_references?: string[]

  character_descriptions?: Array<{
    name: string
    description: string
    image_prompt?: string
  }>
  // Duration-aware additions
  estimatedDurationMinutes?: number
  beats?: Array<{ title: string; intent?: string; minutes: number; synopsis?: string }>
  total_duration_seconds?: number
  
  // Narrative reasoning
  narrative_reasoning?: {
    character_focus: string
    key_decisions: Array<{
      decision: string
      why: string
      impact: string
    }>
    story_strengths: string
    user_adjustments: string
  }
}

interface FilmTreatmentResponse {
  success: boolean
  data: FilmTreatmentItem
  variants?: Array<{ id: string; label: string; } & FilmTreatmentItem>
  message: string
}

interface CoreConceptData {
  input_title: string
  input_synopsis: string
  core_themes: string[]
  narrative_structure: string
}

// =============================================================================
// HELPER FUNCTIONS FOR SYNTHETIC CORE CONCEPT (Optimization)
// =============================================================================
// When user provides explicit settings, we can build a core concept without LLM

function extractTitleFromInput(input: string): string {
  // If this is a structured Series Episode brief from buildEpisodeBlueprintBrief,
  // prefer the "Episode N: <Title>" line over the leading "Series: <Series Title>" line.
  const episodeMatch = input.match(/^Episode\s+\d+\s*:\s*(.+)$/im)
  if (episodeMatch?.[1]?.trim()) {
    return episodeMatch[1].trim()
  }
  // Try to extract a title from the first line or sentence
  const firstLine = input.split('\n')[0].trim()
  if (firstLine.length > 0 && firstLine.length < 100) {
    // If first line looks like a title (short, no periods)
    if (!firstLine.includes('.') && firstLine.length < 60) {
      return firstLine
    }
  }
  // Fall back to first few words
  const words = input.split(/\s+/).slice(0, 5).join(' ')
  return words.length > 50 ? words.slice(0, 50) + '...' : words
}

function extractThemesFromGenreTone(genre: string, tone: string): string[] {
  const genreThemes: Record<string, string[]> = {
    'drama': ['personal growth', 'conflict', 'relationships'],
    'thriller': ['suspense', 'danger', 'survival'],
    'horror': ['fear', 'isolation', 'the unknown'],
    'comedy': ['humor', 'relationships', 'absurdity'],
    'sci-fi': ['technology', 'humanity', 'the future'],
    'romance': ['love', 'connection', 'vulnerability'],
    'action': ['heroism', 'justice', 'sacrifice'],
    'fantasy': ['magic', 'destiny', 'good vs evil'],
    'mystery': ['truth', 'deception', 'justice'],
    'documentary': ['authenticity', 'discovery', 'human experience']
  }
  
  const toneThemes: Record<string, string[]> = {
    'dark': ['moral ambiguity', 'consequence'],
    'gritty': ['realism', 'hardship'],
    'light': ['hope', 'optimism'],
    'comedic': ['irony', 'levity'],
    'inspirational': ['triumph', 'perseverance'],
    'suspenseful': ['tension', 'anticipation'],
    'dramatic': ['emotion', 'transformation']
  }
  
  const themes = new Set<string>()
  
  // Add genre themes
  const genreKey = genre.toLowerCase()
  if (genreThemes[genreKey]) {
    genreThemes[genreKey].forEach(t => themes.add(t))
  }
  
  // Add tone themes (match partial)
  Object.keys(toneThemes).forEach(key => {
    if (tone.toLowerCase().includes(key)) {
      toneThemes[key].forEach(t => themes.add(t))
    }
  })
  
  return Array.from(themes).slice(0, 4) // Return up to 4 themes
}

/**
 * Map a scope bucket to its target minutes.
 *
 * These must stay the midpoints of the bands SCOPE_OPTIONS shows in
 * BlueprintReimaginDialog. They had drifted below them — "Short (5-30 min)"
 * generated 10 and "Featurette (30-60 min)" generated 25 — so picking a scope
 * produced a shorter blueprint than the label promised.
 */
function getFilmTypeMinutes(filmType?: string): number {
  switch (filmType) {
    case 'micro_short': return 3     // Brief: under 5 min
    case 'short_film': return 17     // Short: 5-30 min
    case 'featurette': return 45     // Featurette: 30-60 min
    case 'feature_length': return 90 // Feature: 60-120 min
    case 'epic': return 150          // Epic: 120-180 min
    default: return 45               // Unknown bucket: assume long-form
  }
}

// A scope is "auto" (advisory only) when the user has not pinned an explicit
// duration bucket or target. In auto mode we still keep a soft reference length
// for downstream defaults, but we do NOT rescale beats or force a runtime.
function isAutoScope(filmType?: string, targetMinutes?: number): boolean {
  if (targetMinutes && targetMinutes > 0) return false
  return !filmType || filmType === 'auto'
}

// Human-readable advisory band used only as loose guidance in the prompt.
function getAdvisoryScopeLabel(contentIntent: ContentIntent): string {
  switch (contentIntent) {
    case 'informational':
      return 'as long as needed to explain and illustrate the material clearly — typically 30 minutes or more; do not pad or rush'
    case 'commercial':
      return 'as concise as the message allows while still proving the value — do not pad'
    case 'conversational':
      return 'the natural length of a well-paced conversation on this topic — typically 30 minutes or more'
    case 'fiction':
    default:
      return 'the length the story needs to establish, develop, and pay off its arc — for a fiction production that is normally 30 to 60 minutes or longer; do not compress or pad'
  }
}

export async function POST(request: NextRequest) {
  const requestStartMs = Date.now()
  try {
    const body: FilmTreatmentRequest = await request.json()
    const { input, targetAudience, keyMessage, tone, genre, duration, platform } = body
    const session = await getServerSession(authOptions)
    // Read the creator credit from the database rather than the session: the JWT
    // is only populated at sign-in, so a profile edit would not be reflected.
    // Empty means "no real name on file", and downstream credits omit rather than
    // print a login id.
    const userName = await resolveCreatorCreditForSession(session, body.userName)
    let { coreConcept } = body
    const rigor: RigorMode = body.rigor || 'thorough'
    const thinkingBudget = resolveThinkingBudget(rigor, body.debugThinkingBudget)
    
    // Check if explicit settings were provided (enables optimizations)
    const hasExplicitSettings = !!body.hasExplicitSettings || !!(genre && tone && targetAudience)
    
    const requestedVariants = body.variants ?? 1
    const variantsCount = Math.max(1, Math.min(requestedVariants, 5))
    
    console.log(`[Film Treatment] rigor=${rigor} thinkingBudget=${thinkingBudget} variants=${variantsCount}${hasExplicitSettings ? ' (explicit settings)' : ''}`)
    
    const requestedFilmType = body.filmType && body.filmType !== 'auto' ? body.filmType : undefined
    const format = body.format || resolveProductionFormat(genre) || 'short_film'
    const blueprintFormat = resolveBlueprintProductionFormat(format)
    const contentIntent: ContentIntent = resolveContentIntentFromMetadata({
      contentIntent: body.contentIntent,
      format,
      genre,
    })

    // Scope mode: when the user leaves scope on "Auto" (or omits it), duration is
    // advisory only. Beats are shaped by the story, not rescaled to a target.
    const autoScope = isAutoScope(body.filmType, body.targetMinutes)
    // Prefer an explicit bucket/target; otherwise parse any duration mentioned in
    // the input purely as a soft reference (0 = unknown, story decides).
    const targetMinutes = requestedFilmType
      ? getFilmTypeMinutes(requestedFilmType)
      : (body.targetMinutes || (autoScope ? analyzeDuration(input, 0) : analyzeDuration(input, 20)))

    // Cap duration at 180 minutes (3 hours) as reasonable maximum
    const MAX_DURATION_MINUTES = 180
    const cappedTargetMinutes = Math.min(targetMinutes || 0, MAX_DURATION_MINUTES)
    const advisoryScopeLabel = getAdvisoryScopeLabel(contentIntent)

    if (targetMinutes > MAX_DURATION_MINUTES) {
      console.warn(`[Film Treatment] Duration ${targetMinutes}min exceeds maximum ${MAX_DURATION_MINUTES}min, capping to ${MAX_DURATION_MINUTES}min`)
    }
    console.log(`[Film Treatment] scopeMode=${autoScope ? 'auto (advisory)' : 'fixed'} targetMinutes=${cappedTargetMinutes || 'story-driven'}`)

    if (!input) {
      return NextResponse.json({ success: false, message: 'Input content is required' }, { status: 400 })
    }

    // Vertex AI doesn't require API key check - uses service account credentials

    const coreConceptStartMs = Date.now()
    if (!coreConcept) {
      const useSynthetic =
        rigor === 'fast' ||
        shouldUseSyntheticCoreConcept(rigor, genre, tone, targetAudience, hasExplicitSettings)
      if (useSynthetic) {
        const effectiveGenre =
          genre ||
          (contentIntent === 'fiction'
            ? 'drama'
            : getSeriesProductionProfile(format)?.label || 'documentary')
        const effectiveTone = tone || 'professional'
        console.log(`[Film Treatment] Building synthetic core concept (rigor=${rigor}, skipping LLM extraction)`)
        const narrativeStructure =
          contentIntent === 'fiction'
            ? 'three_act'
            : contentIntent === 'informational'
              ? blueprintFormat === 'documentary' || blueprintFormat === 'news'
                ? 'Documentary Structure'
                : 'Instructional Structure'
              : contentIntent === 'commercial'
                ? 'Problem-Solution-Proof-CTA'
                : 'Segment Flow'
        coreConcept = {
          input_title: extractTitleFromInput(input),
          input_synopsis: input.slice(0, 2500),
          core_themes: extractThemesFromGenreTone(effectiveGenre, effectiveTone),
          narrative_structure: narrativeStructure,
        }
      } else {
        coreConcept = await analyzeCoreConcept(input, { targetAudience, keyMessage, tone, genre, duration }, thinkingBudget)
      }
    }
    const coreConceptMs = Date.now() - coreConceptStartMs

    // Auto-detect film structure if not explicitly provided
    let effectiveBeatStructure = body.beatStructure
    let autoDetectedStructure: { structure: BeatStructureKey; confidence: number; reason: string } | null = null
    
    if (!effectiveBeatStructure) {
      autoDetectedStructure = autoDetectFilmStructure(input, coreConcept, format, cappedTargetMinutes || 20, contentIntent)
      effectiveBeatStructure = autoDetectedStructure.structure
      console.log(`[Film Treatment] Auto-detected structure: ${effectiveBeatStructure} (confidence: ${autoDetectedStructure.confidence}, reason: ${autoDetectedStructure.reason})`)
    }

    // A is the hint used whenever variantsCount is 1. Non-fiction must not be
    // steered into a character-driven fictional treatment.
    const variantConfigs: Array<{ id: string; label: string; styleHint: string }> = (
      contentIntent === 'fiction'
        ? [
            { id: 'A', label: 'A', styleHint: 'Cinematic, high-tension, subtext-driven character drama with escalating moral stakes, sharp polarity turns, and evocative visual-musical storytelling' },
            { id: 'B', label: 'B', styleHint: 'Atmospheric, emotionally resonant, intimate human stakes with tactile period/world texture and quiet suspense' },
            { id: 'C', label: 'C', styleHint: 'Bold, kinetic, high-contrast thriller rhythm with relentless dramatic irony and visceral set pieces' },
          ]
        : [
            { id: 'A', label: 'A', styleHint: 'Factual and concrete. Hosts and narrators present the stated subject, and illustrations depict those events. Do not invent a fictional plot.' },
            { id: 'B', label: 'B', styleHint: 'Clear explanatory pace. Evidence and illustration before the takeaway. No invented drama.' },
            { id: 'C', label: 'C', styleHint: 'Direct and specific. Real subjects and places. No fictional antagonist or fatal flaw.' },
          ]
    ).slice(0, variantsCount)

    const isExistingProject = body.projectId && !body.projectId.startsWith('new-project')
    const { storyLocale, properNouns, source: storyLocaleSource } = isExistingProject
      ? await resolveExistingContentStoryLocale({
          explicit: body.storyLocale,
          projectId: body.projectId,
          seriesId: body.seriesId,
        })
      : await resolveStoryLocale({
          explicit: body.storyLocale,
          projectId: body.projectId,
          seriesId: body.seriesId,
          userIdOrEmail: session?.user?.id || session?.user?.email,
        })
    if (storyLocale !== 'en') {
      console.log(
        `[Film Treatment] authoring in ${storyLocale} (source=${storyLocaleSource}, ${properNouns.length} protected names)`
      )
    }

    const {
      buildArtStyleSpecFromValue,
      isArtStyleSpecLike,
      resolveProjectArtStyleSpec,
      resolveSeriesArtStyleSpec,
      serializeArtStyleValue,
    } = await import('@/lib/artStyle/globalArtStyle')

    const bodyArtStyle = (body as any).artStyle || (body as any).visualStyle
    const bodyArtStyleSpec = isArtStyleSpecLike((body as any).artStyleSpec)
      ? (body as any).artStyleSpec
      : undefined
    const bodyAspectRatio = (body as any).aspectRatio
    let effectiveArtStyleSpec = bodyArtStyle || bodyArtStyleSpec
      ? buildArtStyleSpecFromValue(bodyArtStyle, bodyArtStyleSpec)
      : buildArtStyleSpecFromValue(DEFAULT_ART_STYLE)
    const lockedAspectRatio = isBlueprintAspectRatio(bodyAspectRatio) ? bodyAspectRatio : DEFAULT_ASPECT_RATIO

    let seriesContinuityBlock = ''
    let referenceCatalogBlock = ''
    let lockedLibrary: SeriesLibraryLock | undefined
    let resolvedAudienceDefinition: AudienceDefinition | null = null
    let seriesSettingHint = ''
    let resolvedProductionStrategy = normalizeProductionStrategy(body.productionStrategy)
    if (isExistingProject && session?.user?.id && body.projectId) {
      try {
        const project = await Project.findByPk(body.projectId)
        if (project?.user_id === session.user.id) {
          if (!resolvedProductionStrategy) {
            resolvedProductionStrategy = resolveProductionStrategyFromMetadata(project.metadata)
          }
          const arState = loadBlueprintARFromMetadata((project.metadata || null) as Record<string, unknown> | null)
          if (arState.audienceDefinition) {
            resolvedAudienceDefinition = arState.audienceDefinition
          }
          // Enforce Series Consistency Lock if this Blueprint belongs to a Series!
          const linkedSeriesId =
            project.series_id || (project.metadata as any)?.seriesId || body.seriesId
          if (linkedSeriesId) {
            const SeriesModel = (await import('@/models/Series')).default
            const linkedSeries = await SeriesModel.findByPk(linkedSeriesId)
            if (linkedSeries) {
              if (!resolvedProductionStrategy) {
                resolvedProductionStrategy = resolveProductionStrategyFromMetadata(linkedSeries.metadata)
              }
              if (!resolvedAudienceDefinition && (linkedSeries.metadata as any)?.audienceDefinition) {
                resolvedAudienceDefinition = (linkedSeries.metadata as any).audienceDefinition
              }
              if (linkedSeries.production_bible?.setting) {
                seriesSettingHint = linkedSeries.production_bible.setting
              }
              effectiveArtStyleSpec = {
                ...resolveSeriesArtStyleSpec({
                  seriesId: linkedSeriesId,
                  seriesTitle: linkedSeries.title,
                  metadata: linkedSeries.metadata,
                  productionBible: linkedSeries.production_bible,
                }),
                confirmed: true,
                source: 'series',
                lockedBySeriesId: linkedSeriesId,
                lockedBySeriesTitle: linkedSeries.title,
              }
            } else {
              effectiveArtStyleSpec = resolveProjectArtStyleSpec(project.metadata)
            }
          } else if (!bodyArtStyle && !bodyArtStyleSpec) {
            effectiveArtStyleSpec = resolveProjectArtStyleSpec(project.metadata)
          }
          const continuityCtx = await loadContinuityContextForProject(project)
          if (continuityCtx) {
            seriesContinuityBlock = continuityCtx.continuityPromptBlock
            lockedLibrary = continuityCtx.lockedLibrary
          }
          const catalog = await loadProjectReferenceCatalog(body.projectId, session.user.id)
          if (
            catalog.characters.length +
              catalog.locations.length +
              catalog.props.length >
            0
          ) {
            referenceCatalogBlock = formatReferenceCatalogForPrompt(catalog)
          }
        }
      } catch (err) {
        console.warn('[Film Treatment] Failed to load reference catalog:', err)
      }
    }

    const localizationBlock =
      contentIntent === 'fiction'
        ? buildCharacterLocalizationPromptBlock({
            setting: seriesSettingHint || input.slice(0, 600),
            targetAudience,
            audienceDefinition: resolvedAudienceDefinition,
            storyLocale,
          })
        : ''

    const lockedArtStyle = serializeArtStyleValue(effectiveArtStyleSpec)

    // Load recent creator cast names for cross-project name diversity + run Showrunner Room Stages 1-2
    // when generating fresh fiction from a sparse synopsis (or with an interactive chosenTake).
    const recentProjectNames =
      contentIntent === 'fiction' && !lockedLibrary
        ? await loadRecentUserCharacterNames(session?.user?.id)
        : []

    let creativeBriefBlock = ''
    let showrunnerMeta: Record<string, unknown> | undefined
    // Only skip Showrunner Room when the creator pasted a full screenplay or detailed multi-beat sheet (>400 words with scene headings/acts).
    // Clarified synopses (often 130-260 words) still benefit enormously from Showrunner cast/conflict forging.
    const hasExplicitScreenplayOrBeatSheet =
      /\b(?:INT\.|EXT\.|ACT\s+[I1]|SCENE\s+1|BEAT\s+1)\b/i.test(input) &&
      input.trim().split(/\s+/).length >= 180
    const shouldRunShowrunnerRoom =
      contentIntent === 'fiction' &&
      !lockedLibrary &&
      rigor !== 'fast' &&
      body.firstTakeMode !== 'skip' &&
      (Boolean(body.chosenTake) || isSparseSynopsis(input) || !hasExplicitScreenplayOrBeatSheet)

    if (shouldRunShowrunnerRoom) {
      try {
        console.log('[Film Treatment] Running Showrunner Room Stages 1-2 for First-Take originality...')
        const pre = await runShowrunnerPreCompilation({
          input,
          genre,
          tone,
          targetAudience,
          format,
          recentProjectNames,
          chosenTake: body.chosenTake,
          projectId: body.projectId,
          userId: session?.user?.id,
          isAdmin: Boolean(session?.user?.email && isAdminEmail(session.user.email)),
        })
        creativeBriefBlock = pre.creativeBriefBlock
        showrunnerMeta = {
          seedId: pre.entropySeed.seedId,
          selectedTakeTitle: pre.selectedTake.workingTitle,
          selectedTakeAngle: pre.selectedTake.angleLabel,
          castForged: pre.bible.cast.length,
          locationsForged: pre.bible.locations.length,
        }
      } catch (srErr) {
        console.warn('[Film Treatment] Showrunner pre-compilation fallback to entropy directive:', srErr)
      }
    }

    if (!creativeBriefBlock && contentIntent === 'fiction' && !lockedLibrary) {
      const entropySeed = buildCreativeEntropySeed({
        input,
        genre,
        tone,
        recentProjectNames,
      })
      creativeBriefBlock = formatEntropyDirectiveBlock(entropySeed)
    }

    const strategyBriefBlock = buildProductionStrategyPromptBlock(resolvedProductionStrategy)
    if (strategyBriefBlock) {
      creativeBriefBlock = creativeBriefBlock
        ? `${creativeBriefBlock}\n\n${strategyBriefBlock}`
        : strategyBriefBlock
    }

    const context = { 
      targetAudience, 
      keyMessage, 
      tone, 
      genre, 
      duration, 
      platform, 
      format, 
      contentIntent,
      artStyle: lockedArtStyle,
      artStyleSpec: effectiveArtStyleSpec,
      aspectRatio: lockedAspectRatio,
      visualStyle:
        effectiveArtStyleSpec.presetId && effectiveArtStyleSpec.presetId !== 'custom'
          ? getArtStylePresetName(lockedArtStyle)
          : effectiveArtStyleSpec.stylePrompt || effectiveArtStyleSpec.title,
      targetMinutes: cappedTargetMinutes, 
      autoScope,
      advisoryScopeLabel,
      beatStructure: effectiveBeatStructure, 
      userName,
      hasExplicitSettings,
      rigor,
      thinkingBudget,
      storyLocale,
      properNouns,
      seriesContinuityBlock,
      referenceCatalogBlock,
      lockedLibrary,
      localizationBlock,
      creativeBriefBlock,
      recentProjectNames,
      showrunnerMeta,
      projectId: body.projectId,
      userId: session?.user?.id,
      audienceDefinition: resolvedAudienceDefinition,
    }

    const variantsStartMs = Date.now()
    const variantResults = await Promise.all(
      variantConfigs.map(async (cfg) => {
        const v = await generateFilmTreatment(input, coreConcept!, { ...context, variantStyle: cfg.styleHint })
        return {
          id: cfg.id,
          label: cfg.label,
          ...v,
          beats: v.beats,
          estimatedDurationMinutes: v.estimatedDurationMinutes,
          total_duration_seconds: v.total_duration_seconds,
        }
      })
    )
    const variantsMs = Date.now() - variantsStartMs
    const totalMs = Date.now() - requestStartMs

    console.log('[Film Treatment] timing', {
      coreConceptMs,
      variantsMs,
      variantCount: variantsCount,
      rigor,
      thinkingBudget,
      totalMs,
    })

    const includeDebugTiming = request.headers.get('x-debug-timing') === '1'
    const responseData = {
      success: true,
      data: variantResults[0],
      variants: variantResults,
      storyLocale,
      message: 'Film treatment variants generated successfully',
      ...(autoDetectedStructure && {
        autoDetectedStructure: {
          structure: autoDetectedStructure.structure,
          label: BEAT_STRUCTURES[autoDetectedStructure.structure]?.label,
          confidence: autoDetectedStructure.confidence,
          reason: autoDetectedStructure.reason
        }
      }),
      ...(includeDebugTiming && {
        debug: {
          timing: { coreConceptMs, variantsMs, variantCount: variantsCount, rigor, thinkingBudget, totalMs },
        },
      }),
    }

    return NextResponse.json(responseData)

  } catch (error) {
    console.error('❌ Film Treatment Error:', error)
    return NextResponse.json({
      success: false,
      message: 'Failed to generate film treatment'
    }, { status: 500 })
  }
}

async function generateFilmTreatment(
  input: string,
  coreConcept: CoreConceptData,
  context: any,
  attempt: number = 1
): Promise<FilmTreatmentItem> {
  const maxAttempts = 2 // Allow 1 retry
  const autoScope = !!context?.autoScope
  // Soft reference length only; in auto scope this is NOT enforced on the beats.
  const targetMinutes = context?.targetMinutes || 20
  
  // Add stricter JSON formatting instruction on retry
  const retryHint = attempt > 1 
    ? '\n\nCRITICAL: The previous response was incomplete or malformed. Return the COMPLETE JSON object, including a non-empty "beats" array. Keep character_descriptions and scene_descriptions concise so the JSON finishes within the output limit. Ensure ALL arrays use commas between elements, ALL strings are properly escaped, and NO control characters exist in strings.'
    : ''
  
  const prompt = buildTreatmentPrompt({
    input,
    coreConcept,
    format: context?.format || 'short_film',
    targetMinutes,
    autoScope,
    advisoryScopeLabel: context?.advisoryScopeLabel,
    styleHint: context?.variantStyle,
    context,
    beatStructure: context?.beatStructure ? { label: BEAT_STRUCTURES[context.beatStructure as BeatStructureKey]?.label, beats: (BEAT_STRUCTURES[context.beatStructure as BeatStructureKey]?.beats || []).map(b => ({ title: b.title })) } : null,
    persona: (context as any)?.persona ?? null,
    hasExplicitSettings: context?.hasExplicitSettings,
    contentIntent: context?.contentIntent,
    rigor: context?.rigor || 'thorough',
    storyLocale: context?.storyLocale,
    properNouns: context?.properNouns,
    seriesContinuityBlock: context?.seriesContinuityBlock,
    referenceCatalogBlock: context?.referenceCatalogBlock,
    localizationBlock: context?.localizationBlock,
    creativeBriefBlock: context?.creativeBriefBlock,
  }) + retryHint + strictJsonPromptSuffix

  const thinkingBudget = context?.thinkingBudget ?? getThinkingBudgetForRigor(context?.rigor || 'thorough')
  const thinkingLevel =
    context?.rigor === 'fast'
      ? 'minimal'
      : context?.rigor === 'balanced'
        ? 'medium'
        : 'high'
  // Stage 3 compilation uses 0.45 when Showrunner Room already locked the creative leaps,
  // or 0.65 for direct generation so we never collapse into temperature 0.3 boilerplate.
  const compilationTemperature = context?.showrunnerMeta ? 0.45 : 0.65
  console.log(`[Film Treatment] Calling Vertex AI Gemini (thinkingLevel=${thinkingLevel}, temp=${compilationTemperature})...`)
  
  const generation = await generateText(prompt, {
    model: getGeminiProductModel('blueprint'),
    temperature: compilationTemperature,
    topP: 0.95,
    responseMimeType: 'application/json',
    maxOutputTokens: TREATMENT_MAX_OUTPUT_TOKENS,
    thinkingBudget,
    thinkingLevel,
    surface: 'blueprint',
    projectId: context?.projectId,
    userId: context?.userId,
  })

  if (!generation?.text) {
    throw new Error('No response from Vertex AI Gemini')
  }

  const generatedText = generation.text
  const finishReason = generation.finishReason
  if (finishReason && finishReason !== 'STOP') {
    console.warn(
      `[Film Treatment] Response finished with ${finishReason} (${generatedText.length} chars) — tail fields such as beats may be missing`
    )
  }

  try {
    const parsedRaw = safeParseJsonFromText(generatedText)
    const parsed = repairTreatment(parsedRaw)
    
    const beats = Array.isArray(parsed.beats) ? parsed.beats : []

    // `beats` is emitted near the end of the requested JSON, after the verbose
    // character_descriptions array. A response cut off at the output limit still
    // parses (the tail is repaired away), so an empty array here means the beat
    // sheet was lost rather than that the story has no beats.
    if (beats.length === 0) {
      if (attempt < maxAttempts) {
        console.warn(
          `[Film Treatment] No beats returned on attempt ${attempt} (finishReason=${finishReason ?? 'unknown'}), retrying...`
        )
        return generateFilmTreatment(input, coreConcept, context, attempt + 1)
      }
      console.error(
        `[Film Treatment] No beats after ${attempt} attempts (finishReason=${finishReason ?? 'unknown'}) — returning treatment without a beat sheet`
      )
    }
    const rawBeats = beats.map((b: any) => ({ title: b.title || 'Segment', summary: b.intent || '', minutes: Number(b.minutes) || 1 }))
    // In auto scope, KEEP the model's own beat pacing (story decides length).
    // In fixed scope, rescale beats so they sum to the user-selected target.
    const normalizedBeats = autoScope
      ? rawBeats
      : normalizeDuration(rawBeats, targetMinutes)
    const filmTreatmentText = (parsed as any).film_treatment || parsed.synopsis || 'Comprehensive film treatment'
    
    // Calculate total duration from beats (in seconds)
    const totalDurationSeconds = normalizedBeats.reduce((sum: number, b: any) => sum + ((b.minutes || 1) * 60), 0)
    // Duration is DERIVED from the beats the model actually wrote in auto scope,
    // and equals the user's target in fixed scope.
    const estimatedMinutes = autoScope
      ? Math.max(1, Math.round(totalDurationSeconds / 60))
      : targetMinutes
    
    // Prepare the result object
    const result = {
      // Legacy minimal
      film_treatment: filmTreatmentText,
      visual_style: parsed.visual_style || parsed.style || context?.visualStyle || getArtStylePresetName(context?.artStyle || DEFAULT_ART_STYLE),
      artStyle: context?.artStyle || DEFAULT_ART_STYLE,
      ...(context?.artStyleSpec ? { artStyleSpec: context.artStyleSpec } : {}),
      aspectRatio: context?.aspectRatio || DEFAULT_ASPECT_RATIO,
      tone_description: parsed.tone_description || parsed.tone || context?.tone || DEFAULT_BLUEPRINT_TONE,
      target_audience: parsed.target_audience || 'General audience',

      // Structured
      title: parsed.title,
      logline: parsed.logline,
      genre: parsed.genre,
      // The production format the UI shows as "Format", e.g. podcast or education.
      // Distinct from format_length, which is a runtime despite its name.
      format: context?.format || 'short_film',
      format_length: `${totalDurationSeconds} seconds`,
      // Empty when the account has no real name; consumers omit the credit
      // rather than print a placeholder or a login id.
      author_writer: context?.userName || '',
      date: new Date().toLocaleString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      }),

      synopsis: parsed.synopsis,
      setting: parsed.setting,
      protagonist: parsed.protagonist,
      antagonist: parsed.antagonist,
      act_breakdown: (parsed as any).act_breakdown,

      tone: parsed.tone || context?.tone || DEFAULT_BLUEPRINT_TONE,
      style: parsed.style,
      themes: parsed.themes,
      mood_references: parsed.mood_references,

      character_descriptions: Array.isArray((parsed as any).character_descriptions)
        ? ((parsed as any).character_descriptions as any[]).map((c: any) => ({
            ...(c?.id ? { id: String(c.id) } : {}),
            name: String(c?.name || ''),
            role: String(c?.role || 'supporting'),
            subject: String(c?.subject || c?.name || ''),
            ...(c?.age !== undefined && String(c.age).trim() ? { age: String(c.age).trim() } : {}),
            ...(c?.ageRange ? { ageRange: String(c.ageRange) } : {}),
            ...(c?.gender ? { gender: String(c.gender) } : {}),
            ethnicity: String(c?.ethnicity || ''),
            keyFeature: String(c?.keyFeature || ''),
            hairStyle: String(c?.hairStyle || ''),
            hairColor: String(c?.hairColor || ''),
            eyeColor: String(c?.eyeColor || ''),
            expression: String(c?.expression || ''),
            build: String(c?.build || ''),
            defaultWardrobe: String(c?.defaultWardrobe || ''),
            wardrobeAccessories: String(c?.wardrobeAccessories || ''),
            ...(c?.appearance ? { appearance: String(c.appearance) } : {}),
            description: String(c?.description || ''),
            ...(c?.voiceFingerprint ? { voiceFingerprint: String(c.voiceFingerprint) } : {}),
            ...(c?.voiceDescription ? { voiceDescription: String(c.voiceDescription) } : {}),
            ...(c?.samePersonGroupId ? { samePersonGroupId: String(c.samePersonGroupId) } : {}),
            ...(Array.isArray(c?.familyRelationships) ? { familyRelationships: c.familyRelationships } : {}),
            ...(c?.externalGoal ? { externalGoal: String(c.externalGoal) } : {}),
            ...(c?.internalNeed ? { internalNeed: String(c.internalNeed) } : {}),
            ...(c?.fatalFlaw ? { fatalFlaw: String(c.fatalFlaw) } : {}),
            ...(c?.arcStartingState ? { arcStartingState: String(c.arcStartingState) } : {}),
            ...(c?.arcShift ? { arcShift: String(c.arcShift) } : {}),
            ...(c?.arcEndingState ? { arcEndingState: String(c.arcEndingState) } : {}),
            ...(c?.libraryCharacterId ? { libraryCharacterId: String(c.libraryCharacterId) } : {}),
            ...(c?.libraryAssetId ? { libraryAssetId: String(c.libraryAssetId) } : {}),
            ...(typeof c?.isNew === 'boolean' ? { isNew: c.isNew } : {}),
            imagePrompt: c?.imagePrompt || c?.image_prompt ? String(c.imagePrompt || c.image_prompt) : undefined,
            referenceImage: c?.referenceImage || null,
            generating: false,
            version: 1,
            lastModified: new Date().toISOString(),
          }))
        : undefined,
      
      scene_descriptions: Array.isArray((parsed as any).scene_descriptions)
        ? ((parsed as any).scene_descriptions as any[]).map((s: any) => ({
            ...(s?.id ? { id: String(s.id) } : {}),
            name: String(s?.name || ''),
            type: String(s?.type || 'INT'),
            location: String(s?.location || s?.description || ''),
            atmosphere: String(s?.atmosphere || ''),
            furniture_props: String(s?.furniture_props || ''),
            ...(s?.description ? { description: String(s.description) } : {}),
            ...(s?.referenceImage ? { referenceImage: String(s.referenceImage) } : {}),
            ...(s?.libraryLocationId ? { libraryLocationId: String(s.libraryLocationId) } : {}),
            ...(s?.libraryAssetId ? { libraryAssetId: String(s.libraryAssetId) } : {}),
            ...(typeof s?.isNew === 'boolean' ? { isNew: s.isNew } : {}),
          }))
        : undefined,

      prop_descriptions: (() => {
        const rawProps = Array.isArray((parsed as any).prop_descriptions)
          ? ((parsed as any).prop_descriptions as any[])
          : Array.isArray((parsed as any).props)
            ? ((parsed as any).props as any[])
            : []
        if (rawProps.length > 0) {
          return rawProps.map((p: any) => ({
            ...(p?.id ? { id: String(p.id) } : {}),
            name: String(p?.name || ''),
            category: String(p?.category || 'prop'),
            description: String(p?.description || ''),
            ...(p?.significance ? { significance: String(p.significance) } : {}),
            importance: String(p?.importance || 'medium'),
            ...(p?.referenceImage ? { referenceImage: String(p.referenceImage) } : {}),
            ...(p?.libraryPropId ? { libraryPropId: String(p.libraryPropId) } : {}),
            ...(p?.libraryAssetId ? { libraryAssetId: String(p.libraryAssetId) } : {}),
            ...(typeof p?.isNew === 'boolean' ? { isNew: p.isNew } : {}),
          }))
        }
        const fallback = extractFallbackPropsFromSceneDescriptions((parsed as any).scene_descriptions)
        return fallback.length > 0 ? fallback : undefined
      })(),
      
      // Embed summarized beats and estimate
      beats: normalizedBeats.map((b: any, i: number) => ({
        title: beats[i]?.title || b.title,
        ...(beats[i]?.eraOrAge ? { eraOrAge: String(beats[i].eraOrAge) } : {}),
        ...(Array.isArray(beats[i]?.characters) && beats[i].characters.length > 0
          ? { characters: beats[i].characters.map((ch: any) => String(ch || '').trim()).filter(Boolean) }
          : {}),
        intent: beats[i]?.intent,
        minutes: b.minutes,
        synopsis: beats[i]?.synopsis
      })),
      estimatedDurationMinutes: estimatedMinutes,
      total_duration_seconds: totalDurationSeconds,
      ...((parsed as any).opening_hook ? { opening_hook: String((parsed as any).opening_hook) } : {}),
      ...((parsed as any).audio_direction ? { audio_direction: String((parsed as any).audio_direction) } : {}),
      scoreBible: resolveFilmScoreBible({
        scoreBible: (parsed as any).scoreBible,
        genre: parsed.genre || context?.genre,
        tone: parsed.tone || context?.tone,
        format: context?.format,
        characters: Array.isArray((parsed as any).character_descriptions)
          ? (parsed as any).character_descriptions
          : undefined,
      }),
      ...(context?.contentIntent === 'fiction'
        ? { scriptCraft: ['subtext', 'visualFirst', 'characterDepth'] }
        : {}),
      
      // Narrative reasoning - now flattened at root level
      narrative_reasoning: {
        character_focus: String((parsed as any).character_focus || 'Not provided by AI'),
        key_decisions: Array.isArray((parsed as any).key_decisions) 
          ? ((parsed as any).key_decisions as any[]).map((d: any) => ({
              decision: String(d.decision || ''),
              why: String(d.why || ''),
              impact: String(d.impact || '')
            }))
          : [],
        story_strengths: String((parsed as any).story_strengths || 'Not provided by AI'),
        user_adjustments: String((parsed as any).user_adjustments || 'Regenerate the treatment to see AI reasoning')
      }
    }
    
    const locked = context?.lockedLibrary as SeriesLibraryLock | undefined
    const bound = locked ? bindTreatmentToLibrary(result as any, locked) : result

    // Enforce individual-only cast, split multi-decade age spans into separate `(Age NN)` characters,
    // and highlight era-matched individual characters on every beat (critical for Video Memoirs & Fiction).
    if (
      (Array.isArray((bound as any).character_descriptions) &&
        (bound as any).character_descriptions.length > 0) ||
      (Array.isArray((bound as any).beats) && (bound as any).beats.length > 0)
    ) {
      const sanitized = sanitizeBlueprintCharactersAndBeats({
        characters: Array.isArray((bound as any).character_descriptions)
          ? (bound as any).character_descriptions
          : [],
        beats: Array.isArray((bound as any).beats) ? (bound as any).beats : [],
      })
      if (Array.isArray((bound as any).character_descriptions)) {
        ;(bound as any).character_descriptions = sanitized.characters
      }
      if (Array.isArray((bound as any).beats)) {
        ;(bound as any).beats = sanitized.beats
      }
    }

    if (
      Array.isArray((bound as any).character_descriptions) &&
      (bound as any).character_descriptions.length > 0
    ) {
      const defaultEth = inferLocaleDefaultEthnicityHint({
        setting: (bound as any).setting || input.slice(0, 600),
        targetAudience: (bound as any).target_audience || context?.targetAudience,
        audienceDefinition: context?.audienceDefinition || null,
        locations: Array.isArray((bound as any).scene_descriptions)
          ? (bound as any).scene_descriptions
          : undefined,
      })
      const familyConsistent = enforceEnsembleFamilyConsistency(
        (bound as any).character_descriptions,
        { defaultLocaleEthnicity: defaultEth }
      )
      ;(bound as any).character_descriptions = familyConsistent.map((c: any) => {
        const existingLook = typeof c.appearance === 'string' ? c.appearance.trim() : ''
        const composedLook = isMinimalAppearanceDescription(existingLook)
          ? composeStandingAppearanceFromAttributes(c, familyConsistent) || existingLook
          : existingLook
        return {
          ...c,
          ...(composedLook ? { appearance: composedLook } : {}),
        }
      })
    }

    // Stage 4A: Deterministic Name Entropy Guard (skip if Series Bible locked cast)
    let guardedBound: any = bound
    if (!locked && context?.contentIntent === 'fiction') {
      const entropyResult = enforceNameEntropyOnTreatment(bound as any, {
        userInput: input,
        recentProjectNames: Array.isArray(context?.recentProjectNames)
          ? context.recentProjectNames
          : [],
      })
      guardedBound = entropyResult.treatment
      if (entropyResult.report.remapped && entropyResult.report.remapped.length > 0) {
        console.log(
          '[Film Treatment] Name Entropy Guard remapped:',
          entropyResult.report.remapped
        )
      }
    }

    // Stage 4B: Attach Canonical Continuity Manifest (char_01, loc_01, prop_01 + voiceFingerprints)
    const { treatment: manifested } = attachContinuityManifestToTreatment(guardedBound)

    // Stage 4C: First-Take Quality & Continuity Readiness Audit
    const readiness = auditFirstTakeReadiness(manifested, {
      userInput: input,
      requestedTone: context?.tone,
      recentProjectNames: Array.isArray(context?.recentProjectNames)
        ? context.recentProjectNames
        : [],
      targetMinutes: context?.targetMinutes || 30,
    })
    ;(manifested as any).firstTakeReadiness = readiness
    if (context?.showrunnerMeta) {
      ;(manifested as any).showrunnerMeta = context.showrunnerMeta
    }

    Object.assign(bound as any, manifested)

    console.log('[Film Treatment] narrative_reasoning fields present:', !!((parsed as any).character_focus || (parsed as any).story_strengths))
    if ((parsed as any).character_focus || (parsed as any).story_strengths) {
      console.log('[Film Treatment] narrative_reasoning data:', JSON.stringify({
        character_focus: (parsed as any).character_focus,
        key_decisions: (parsed as any).key_decisions,
        story_strengths: (parsed as any).story_strengths,
        user_adjustments: (parsed as any).user_adjustments
      }, null, 2))
    }
    
    return bound as FilmTreatmentItem
    
  } catch (parseError: any) {
    // Retry on JSON parse errors if attempts remaining
    if (attempt < maxAttempts) {
      console.warn(`[Film Treatment] JSON parse failed on attempt ${attempt}, retrying...`)
      return generateFilmTreatment(input, coreConcept, context, attempt + 1)
    }
    
    // Log the error with context
    console.error('[Film Treatment] JSON parse failed after all attempts:', {
      error: parseError.message,
      attempt,
      textPreview: generatedText.substring(0, 500)
    })
    throw parseError
  }
}

async function analyzeCoreConcept(
  input: string,
  context: any,
  thinkingBudget: number = 1024
): Promise<CoreConceptData> {
  const prompt = `CRITICAL INSTRUCTIONS: Analyze the input and extract ONLY the core concept. Avoid copying text.

INPUT:
${input}

CONTEXT:
- Target Audience: ${context?.targetAudience || 'General'}
- Key Message: ${context?.keyMessage || 'Not specified'}
- Tone: ${context?.tone || 'Professional'}
- Genre: ${context?.genre || 'Documentary'}
- Duration: ${context?.duration || 60} seconds

Respond with valid JSON only:
{
  "input_title": "Descriptive title",
  "input_synopsis": "Brief overview (≤50 words)",
  "core_themes": ["Theme 1", "Theme 2"],
  "narrative_structure": "3-Act Structure"
}` + strictJsonPromptSuffix

  console.log('[Film Treatment] Analyzing core concept with Vertex AI Gemini...')

  const result = await generateText(prompt, {
    model: getGeminiProductModel('blueprint'),
    temperature: 0.3,
    topP: 0.9,
    responseMimeType: 'application/json',
    thinkingBudget,
  })

  if (!result?.text) {
    throw new Error('No response from Vertex AI Gemini (core concept)')
  }

  const generatedText = result.text
  const parsed = safeParseJsonFromText(generatedText)
  return {
    input_title: parsed.input_title || 'Core Concept',
    input_synopsis: parsed.input_synopsis || 'Brief overview of the concept',
    core_themes: Array.isArray(parsed.core_themes) ? parsed.core_themes : ['General'],
    narrative_structure: parsed.narrative_structure || '3-Act Structure'
  }
}
